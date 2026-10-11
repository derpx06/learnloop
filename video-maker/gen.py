"""LearnLoop video maker: script + voice generator.
usage: python gen.py --classroom stage-XXXX [--seconds 60] [--scenes 7]
       python gen.py --topic "How AI Works" [--seconds 20] [--scenes 4]
Gemini (Vertex, ADC) writes a layout-rich script from the classroom's content, the voice (ElevenLabs if
TTS_ELEVENLABS_API_KEY is set in ../.env.local, else Google Cloud TTS) speaks it with per-word timings,
ffmpeg/numpy measure loudness for lip-sync, and everything lands in lecture.json for Remotion."""
import argparse, json, time, http.client, base64, subprocess as sp, os, re, html, urllib.request, shutil
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from google import genai
from director import Director

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument("--classroom"); ap.add_argument("--topic", default="How AI Language Models Work")
ap.add_argument("--scene", help="with --classroom: make the video for this one scene only (length follows how much it says)")
ap.add_argument("--seconds", type=float); ap.add_argument("--scenes", type=int)
ap.add_argument("--revoice", action="store_true", help="re-record the voice for the existing lecture.json (no new script)")
ap.add_argument("--rate", type=float, help="speaking rate for --revoice (default: the rate saved in lecture.json)")
A = ap.parse_args()
FPS, START, PAD, TR = 30, 8, 12, 15          # TR = transition frames between scenes


def env(name):
    if os.environ.get(name): return os.environ[name]
    try:
        for line in open(os.path.join(HERE, "..", ".env.local")):
            if line.startswith(name + "="): return line.split("=", 1)[1].strip()
    except OSError: pass


P = env("GOOGLE_CLOUD_PROJECT") or "project-a8a3562f-1df6-48a5-b5b"
c = genai.Client(vertexai=True, project=P, location="us-central1")
EL_KEY = env("TTS_ELEVENLABS_API_KEY")
EL_VOICE = env("VIDEO_VOICE_ID") or "bIHbv24MWmeRgasZH58o"   # Will: young, warm, friendly male; fits the cheerful pixel tutor (picked over George/Liam/Chris/Eric)


def classroom_source(stage_id, scene_id=None):
    """Title + on-slide text + spoken narration of every scene (or of one), straight from the app's Postgres."""
    q = f"""select json_build_object('name', (select name from document_stages where id='{stage_id}'), 'scenes',
      (select json_agg(json_build_object('title', data->>'title', 'type', data->>'type',
        'speech', (select string_agg(a->>'text', ' ') from jsonb_array_elements(data->'actions') a where a->>'type'='speech'),
        'text', (select string_agg(regexp_replace(e->>'content', '<[^>]+>', ' ', 'g'), ' | ')
                 from jsonb_array_elements(data->'content'->'canvas'->'elements') e where e->>'type'='text')) order by scene_order)
       from document_scenes where stage_id='{stage_id}'{f" and id='{scene_id}'" if scene_id else ''}))"""
    out = sp.check_output(["psql", env("DATABASE_URL"), "-At", "-c", q], text=True)
    d = json.loads(out)
    if not d["scenes"]: raise SystemExit("scene not found")
    body = "\n".join(f"SCENE {i + 1} ({s['type']}): {s['title']}\n  on-slide: {html.unescape(s.get('text') or '')}\n  spoken: {s.get('speech') or ''}"
                     for i, s in enumerate(d["scenes"]))
    words = sum(len((s.get("speech") or "").split()) for s in d["scenes"])
    title = f'{d["name"]}: {d["scenes"][0]["title"]}' if scene_id else d["name"]
    return title, body, words


if A.classroom:
    for v in (A.classroom, A.scene or "x"):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", v): raise SystemExit("invalid id")   # they go into SQL
    TOPIC, SOURCE, SPOKEN = classroom_source(A.classroom, A.scene)
else:
    TOPIC, SOURCE, SPOKEN = A.topic, "", 0
if A.scene:   # one scene: the video replaces the slide, so it says at least as much — its narration's length (~2.5 words/s), 45-90 s
    SECONDS = A.seconds or max(45, min(90, round(SPOKEN / 2.5)))
    N = A.scenes or (4 if SECONDS < 55 else 5 if SECONDS < 70 else 6 if SECONDS < 82 else 7)
else:
    SECONDS, N = A.seconds or 20, A.scenes or 4


def words_budget(speed):
    frames = (SECONDS * FPS + (N - 1) * TR) / N - START - PAD
    return max(6, int(frames / FPS * 2.2 * speed))   # ~2.2 spoken words/s for the narration voice


tok = sp.check_output(["gcloud", "auth", "application-default", "print-access-token"], text=True).strip()


def post(url, body, headers):
    req = urllib.request.Request(url, json.dumps(body).encode(), headers)
    for k in range(4):                                # TTS endpoints drop connections now and then
        try: return json.load(urllib.request.urlopen(req, timeout=90))
        except (OSError, http.client.HTTPException):
            if k == 3: raise
            time.sleep(2 * (k + 1))                    # backs off further when parallel requests hit a rate limit


def tts_eleven(text, rate, prev="", nxt=""):
    body = {"text": text, "model_id": "eleven_multilingual_v2",   # highest-quality ElevenLabs model that returns word timings
            "voice_settings": {"speed": max(0.7, min(1.2, rate)), "stability": 0.55, "similarity_boost": 0.75, "style": 0.15, "use_speaker_boost": True}}
    if prev: body["previous_text"] = prev[-300:]          # context so prosody flows between scenes
    if nxt: body["next_text"] = nxt[:300]
    r = post(f"https://api.elevenlabs.io/v1/text-to-speech/{EL_VOICE}/with-timestamps?output_format=mp3_44100_128",
             body, {"xi-api-key": EL_KEY, "Content-Type": "application/json"})
    al = r["alignment"]; words, cur, start = [], "", None
    for ch, t in zip(al["characters"], al["character_start_times_seconds"]):
        if ch.isspace():
            if cur: words.append({"w": cur, "f": round(start * FPS)}); cur = ""
        else:
            if not cur: start = t
            cur += ch
    if cur: words.append({"w": cur, "f": round(start * FPS)})
    return base64.b64decode(r["audio_base64"]), words


def tts_google(text, rate):
    ws = text.split()
    ssml = "<speak>" + " ".join(f'<mark name="w{j}"/>{html.escape(w)}' for j, w in enumerate(ws)) + "</speak>"
    r = post("https://texttospeech.googleapis.com/v1beta1/text:synthesize",
             {"input": {"ssml": ssml}, "voice": {"languageCode": "en-US", "name": "en-US-Neural2-D"},
              "audioConfig": {"audioEncoding": "MP3", "speakingRate": rate}, "enableTimePointing": ["SSML_MARK"]},
             {"Authorization": f"Bearer {tok}", "x-goog-user-project": P, "Content-Type": "application/json"})
    t = {p["markName"]: p["timeSeconds"] for p in r.get("timepoints", [])}
    words = [{"w": w, "f": round(t[f"w{j}"] * FPS)} for j, w in enumerate(ws) if f"w{j}" in t]
    return base64.b64decode(r["audioContent"]), (words if len(words) == len(ws) else [])


def tts(text, rate, prev="", nxt=""):
    if EL_KEY:
        try: return tts_eleven(text, rate, prev, nxt)
        except Exception as e: print("ElevenLabs failed, using Google voice:", e)
    return tts_google(text, rate)


# every run records into its own folder and lecture.json points at it, so an interrupted run can never leave
# the voice of one script playing under the text of another
RUN = time.strftime("%Y%m%d-%H%M%S")

def build(scenes, rate):
    os.makedirs(os.path.join(HERE, "public/audio", RUN), exist_ok=True)
    def one(i):                                           # scenes are voiced in parallel; prosody context is text, so order does not matter
        s = scenes[i]
        mp3 = os.path.join(HERE, f"public/audio/{RUN}/s{i}.mp3")
        audio, s["words"] = tts(s["narration"], rate, scenes[i - 1]["narration"] if i else "", scenes[i + 1]["narration"] if i + 1 < len(scenes) else "")
        raw = mp3 + ".raw.mp3"; open(raw, "wb").write(audio)
        # master the voice: rumble filter, gentle compression, broadcast loudness (-16 LUFS)
        sp.check_call(["ffmpeg", "-v", "error", "-y", "-i", raw, "-af", "highpass=f=70,acompressor=threshold=-20dB:ratio=3:attack=5:release=80,loudnorm=I=-16:TP=-1.5:LRA=7",
                       "-ar", "44100", "-b:a", "192k", mp3]); os.remove(raw)
        pcm = np.frombuffer(sp.check_output(["ffmpeg", "-v", "error", "-i", mp3, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"]), dtype=np.int16).astype(float)
        n = int(16000 / FPS)
        e = [float(np.sqrt(np.mean(pcm[j:j + n] ** 2))) for j in range(0, len(pcm), n)]
        m = max(e) or 1
        s["env"] = [round(x / m, 2) for x in e]; s["audioFrames"] = len(e); s["audio"] = f"audio/{RUN}/s{i}.mp3"
    # ponytail: 3 parallel voice requests fits ElevenLabs' smaller plans; raise VIDEO_TTS_JOBS on a bigger plan
    with ThreadPoolExecutor(int(os.environ.get("VIDEO_TTS_JOBS", 3))) as ex: list(ex.map(one, range(len(scenes))))
    return sum(s["audioFrames"] + START + PAD for s in scenes) - (len(scenes) - 1) * TR


def save(scenes, meta_extra, report=None):
    out = os.path.join(HERE, "lecture.json")
    json.dump({"meta": {"fps": FPS, "start": START, "pad": PAD, "tr": TR, **meta_extra}, "director": report or {}, "scenes": scenes}, open(out + ".tmp", "w"))
    os.replace(out + ".tmp", out)                         # atomic: the renderer never sees a half-written file
    for d in os.listdir(os.path.join(HERE, "public/audio")):   # old runs: Remotion copies all of public/ into every render
        if d != RUN: shutil.rmtree(os.path.join(HERE, "public/audio", d), ignore_errors=True)


if A.revoice:
    old = json.load(open(os.path.join(HERE, "lecture.json")))
    rate = A.rate or old["meta"].get("rate", 1.0)
    total = build(old["scenes"], rate)
    save(old["scenes"], {**{k: v for k, v in old["meta"].items() if k not in ("fps", "start", "pad", "tr")}, "rate": rate}, old.get("director"))
    print(f"re-voiced {len(old['scenes'])} scenes at rate {rate:.2f}: {total / FPS:.1f}s")
    raise SystemExit

D = Director(c, TOPIC, SOURCE, SECONDS, N, words_budget)
plan = D.plan()
print("objective:", plan.get("objective")); print("hook:", plan.get("hook"))
scenes = D.direct(plan)                                  # one pass; length is fine-tuned by speaking rate below
rate = 1.0
total = build(scenes, rate)
print(f"draft length: {total / FPS:.1f}s (target {SECONDS:.0f}s)")
if abs(total / FPS - SECONDS) > SECONDS * 0.12:          # re-speak only when clearly off: the natural pace sounds best
    rate = max(0.9, min(1.15, (total / FPS) / SECONDS))
    total = build(scenes, rate)
    print(f"speaking rate {rate:.2f} -> {total / FPS:.1f}s")
save(scenes, {"topic": TOPIC, "rate": rate}, D.report)
for i, s in enumerate(scenes):
    print(i, s["layout"], s["mood"], s["title"], round(s["audioFrames"] / FPS, 1), "s", "words✓" if s["words"] else "words✗")
print("video seconds:", round(total / FPS, 1))
