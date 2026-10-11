"""The 'director': turns a topic or a lesson into a storyboard that reads like a professionally made explainer.

Pipeline (each stage is a separate LLM call or a deterministic check, so failures are caught instead of rendered):
  1. plan      learning objective, hook, one idea per scene, and a visual (layout) chosen from what each idea IS
  2. write     full scene JSON: narration that points at what is on screen, concrete examples, keywords in reveal order
  3. lint      deterministic rules: text length, layout data complete, no repeated layouts, recap last, pacing budget
  4. critique  an LLM judge scores the storyboard on a rubric and lists concrete fixes
  5. revise    at most ONE targeted rewrite from the lint + critique findings, kept only if it is not worse; then
               a per-scene repair for broken layout data, then safe fallbacks. About 4 LLM calls per video.
"""
import json, os, re, time, inspect

LAYOUTS = ["definition", "flow", "diagram", "steps", "timeline", "table", "compare", "bignumber", "bars", "layers", "code", "tokens", "quote", "recap", "bullets",
           "venn", "pie", "equation", "mythfact", "quiz", "analogy", "spectrum", "linechart", "branch", "cards"]
MOODS = ["happy", "curious", "excited", "calm"]
# the mascot's poses come from the installed sprites, so a new GIF is picked up automatically
try: POSES = list(json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "public", "mascot", "index.json"))))
except OSError: POSES = ["idle", "explain", "happy"]
POSE_HELP = {"idle": "neutral, listening", "explain": "open palm, explaining an idea", "happy": "friendly wave: hellos and good news", "idea": "finger up + lightbulb: an aha",
             "listen": "hand at ear: a question or someone speaking", "thinking": "hand on chin: pondering a problem", "write": "writing: notes, code, steps",
             "point_right": "points to the right", "point_left": "points to the left", "point_up": "points up (at the title or something above)",
             "point_down": "points down (at something below)", "thumbs_up": "approval, it worked", "cheer": "celebrating a win or the finale",
             "surprised": "shock at a surprising fact", "worried": "concern: a pitfall or common mistake", "sad": "failure, something lost", "angry": "frustration: a bug or a wrong approach",
             "sleepy": "boring or slow"}
ICONS = ["brain", "book", "spark", "gear", "chat"]

# what each layout needs on the scene object (flat fields)
SPEC = {
    "definition": '"term": the word being defined (max 3 words), "meaning": one plain sentence (max 14 words), "example": optional, max 8 words',
    "flow": '"nodes": 3-4 labels in order, max 2 words each; optional "labels": a short caption under each card; optional "arrows": a few words on each arrow saying what travels between cards',
    "diagram": '"kind": "hub" (one centre connected to parts) or "cycle" (a loop), "center": centre label (max 2 words), "nodes": 3-6 labels, max 2 words each',
    "steps": '"steps": 3-4 labels in order, max 3 words each',
    "timeline": '"events": 3-4 objects {"when": max 2 words, "what": max 4 words}',
    "table": '"columns": 2-3 column headers, max 2 words each; "rows": 2-4 arrays [row label, cell, cell...] with exactly one cell per column; a cell is "yes", "no" or max 3 words; "highlight": index of the column to emphasise',
    "compare": '"left": {"title","items":[2-3 short]}, "right": {"title","items":[2-3 short]} (use "table" instead when comparing several attributes)',
    "bignumber": '"value": short string like "175B" or "3x", "label": max 5 words',
    "bars": '"prompt": chart title, 3-5 words, "options": 3-4 objects {"word","p"} (p are numbers, ideally summing to 100), "note": 2-3 words naming what the tallest bar means',
    "layers": '"layers": 3-6 labels, top to bottom, max 3 words each; optional "note": 2-4 words about the stack',
    "code": '"code": 2-4 lines of real code (max 28 chars each), "output": what it prints (max 20 chars) or ""',
    "tokens": '"tokens": 4-6 pieces of a sample text that re-form it when joined with "" (put leading spaces inside pieces)',
    "quote": '"quote": one memorable line, max 8 words',
    "recap": '"takeaways": exactly 3 short sentences, max 6 words each',
    "bullets": '"bullets": 2-3 parallel facts, max 4 words each',
    "venn": '"sets": 2-3 labels (max 2 words each), "overlap": what they share (max 3 words), optional "notes": one 1-3 word note per set about what only it has',
    "pie": '"prompt": chart title (3-6 words), "slices": 2-5 objects {"label": max 2 words, "p": number} (shares of one whole, ideally summing to 100)',
    "equation": '"terms": 2-4 objects {"t": a term or symbol (max 2 words), "note": what it means (max 3 words)}, "ops": the operators between terms, e.g. ["=", "×"] (one fewer than terms), optional "highlight": index of the key term',
    "mythfact": '"myth": a common wrong belief (max 10 words), "fact": the truth (max 10 words)',
    "quiz": '"question": max 9 words, "options": 3 short answers (max 5 words each), "answer": 0-based index of the right one. The narration asks the question and ends with "pause and guess" (the answer is circled on screen after a short pause); the NEXT scene\'s narration opens by confirming it',
    "analogy": '"a": the new idea (max 3 words), "b": a familiar everyday thing it is like (max 3 words), "because": why they match (max 9 words)',
    "spectrum": '"low": left end label (max 2 words), "high": right end label (max 2 words), "marks": 2-5 objects {"label": max 2 words, "at": 0-1 position}',
    "linechart": '"prompt": chart title (3-6 words), "points": 3-7 objects {"x": time label (max 2 words), "y": number, "label": optional short value text like "2B"}, "note": 2-4 words about the trend',
    "branch": '"question": a yes/no decision (max 6 words), "yes": what happens if yes (max 5 words), "no": what happens if no (max 5 words)',
    "cards": '"cards": 2-4 objects {"title": max 3 words, "text": max 8 words}',
}
CHOOSE = """The video is a hand-drawn sketchnote explainer on a plain black canvas. Choose each scene's visual from what the idea IS (show, don't tell):
 analogy = a new idea next to a familiar thing (great early, to make it click) | venn = what two or three things share and where they differ
 pie = parts of one whole | linechart = a trend or growth over time | equation = a formula or rule with named parts
 mythfact = correct a common misconception | quiz = check understanding mid-video (the viewer guesses, then the answer is circled)
 spectrum = things placed on a scale (slow..fast, simple..complex) | branch = a yes/no decision and its two outcomes | cards = 2-4 parallel ideas, each with a short explanation
 definition = introduces a term (term, plain meaning, example) | flow = a process with 3-4 stages and what moves between them
 diagram = parts around a hub, or a loop/cycle | steps = a procedure the viewer could follow | timeline = things in time order
 table = several things compared on several attributes (ticks and crosses) | compare = two things side by side
 bignumber = one striking statistic | bars = a chart: probabilities, shares, rankings | layers = a stack (network layers, architecture)
 code = anything about code | tokens = how text is split (language topics only) | quote = one memorable line (good for the hook)
 recap = the final scene | bullets = LAST RESORT, at most one scene. Prefer table / diagram / flow / bars over bullets: viewers understand pictures faster than lists."""

MASCOT = """The presenter is a pixel-art tutor (a bearded man with glasses) who stands in a bottom corner and ACTS OUT the lesson. Direct him:
 - "side": "left" or "right": the corner he stands in. The drawing fills the opposite side, so to point at it he uses point_right (when he is on the left) or point_left (on the right).
 - "beats": 2-4 objects {"at": 0-1, "pose": ...} where "at" is how far through the narration the pose starts (first beat at 0), so he reacts to what is being said:
   hook -> surprised or happy; a question -> listen or thinking; naming something on screen -> point_right/left/up/down AT THE MOMENT it is named; code or steps -> write;
   an insight -> idea; a pitfall -> worried; success -> thumbs_up; the finale -> cheer then thumbs_up. Do not repeat the same pose twice in a row.
 Poses: """ + "; ".join(f"{k} = {POSE_HELP.get(k, k)}" for k in POSES) + """.
 Make him feel alive: change pose when the topic of the sentence changes. He walks: switching "side" between scenes makes him stroll across the screen during the transition, so switch sides
 at least once or twice per video (keep one side within a scene), and when he points at the drawing he takes a step towards it."""

STYLE = """Professional explainer rules (think Kurzgesagt, 3Blue1Brown, TED-Ed):
 - Scene 1 is a HOOK: open with a question or a surprising fact in the first sentence. No "Hello" or "Welcome".
 - ONE idea per scene. Concrete example BEFORE the abstract rule. Use one analogy that stays consistent across scenes.
 - Narration names what the viewer sees ("see the box...", "notice the three steps") so voice and visuals lock together.
 - Plain words for a 12 year old, contractions, active voice, no filler, no emojis, no markdown.
 - Voice of the tutor: a kind, cheerful friend sitting next to the learner. Warm and encouraging ("let's", "you've got this"), never stern, bossy or sarcastic.
 - Teach visually: label every element, show comparisons as a table, show relationships as a diagram, show change as a flow or chart.
 - "accent": ONE word copied from the title that carries the point (it is drawn in orange).
 - Write for the EAR: it is spoken by a warm narrator. Talk to "you". Mix short punchy sentences with longer ones. Questions pull the viewer in.
 - Every scene after the first opens with a bridge from the last one ("So...", "But here's the catch:", "Now picture...", "That's why...") so it plays as ONE story, not a list of slides.
 - Build a curiosity gap: the hook raises a question that later scenes answer; pay it off explicitly.
 - Use specific numbers, names and everyday comparisons instead of vague words ("a lot", "very", "things"). Never say "in this video" or "let's dive in".
 - Narration and visuals do different jobs: the screen shows the labels, the voice explains WHY. Do not read the on-screen text aloud word for word.
 - When there are 4+ scenes, include one interaction scene (quiz or mythfact) before the recap.
 - The last scene is a recap with three takeaways that calls back to the hook, ending on a confident closing line.
 - "keywords": 1-3 words copied EXACTLY from the narration, in the order the matching visual appears."""


def need(s, *keys):
    return all(s.get(k) for k in keys)


def complete(s):
    L = s.get("layout")
    ok = {"bullets": need(s, "bullets"), "flow": need(s, "nodes"), "bignumber": need(s, "value", "label"),
          "compare": need(s, "left", "right"), "steps": need(s, "steps"), "tokens": need(s, "tokens"),
          "bars": need(s, "prompt", "options"), "quote": need(s, "quote"), "code": need(s, "code"),
          "definition": need(s, "term", "meaning"), "recap": need(s, "takeaways"), "diagram": need(s, "nodes"), "timeline": need(s, "events"),
          "table": need(s, "columns", "rows"), "layers": need(s, "layers"),
          "venn": need(s, "sets", "overlap"), "pie": need(s, "slices"), "equation": need(s, "terms"), "mythfact": need(s, "myth", "fact"),
          "quiz": need(s, "question", "options"), "analogy": need(s, "a", "b"), "spectrum": need(s, "low", "high", "marks"),
          "linechart": need(s, "points"), "branch": need(s, "question", "yes", "no"), "cards": need(s, "cards")}.get(L, False)
    if not ok: return False
    if L == "compare": return all(isinstance(s[k], dict) and s[k].get("title") and s[k].get("items") for k in ("left", "right"))
    if L == "bars": return all(isinstance(o, dict) and "word" in o and "p" in o for o in s["options"])
    if L == "flow": return 2 <= len(s["nodes"]) <= 5
    if L == "diagram": return 3 <= len(s["nodes"]) <= 6
    if L == "layers": return 2 <= len(s["layers"]) <= 6
    if L == "timeline": return all(isinstance(e, dict) and e.get("when") and e.get("what") for e in s["events"]) and 2 <= len(s["events"]) <= 5
    if L == "table":
        c = s["columns"]; return isinstance(c, list) and 2 <= len(c) <= 3 and 1 <= len(s["rows"]) <= 5 and all(isinstance(r, list) and len(r) == len(c) + 1 for r in s["rows"])
    if L in ("steps", "recap"): return 2 <= len(s["steps" if L == "steps" else "takeaways"]) <= 5
    if L == "venn": return 2 <= len(s["sets"]) <= 3
    if L == "pie": return 2 <= len(s["slices"]) <= 5 and all(isinstance(o, dict) and o.get("label") and o.get("p", 0) > 0 for o in s["slices"])
    if L == "equation": return 2 <= len(s["terms"]) <= 4 and all(isinstance(t, dict) and t.get("t") for t in s["terms"])
    if L == "quiz": return 2 <= len(s["options"]) <= 4 and 0 <= s.get("answer", 0) < len(s["options"])
    if L == "spectrum": return 2 <= len(s["marks"]) <= 5 and all(isinstance(m, dict) and m.get("label") for m in s["marks"])
    if L == "linechart": return 3 <= len(s["points"]) <= 8 and all(isinstance(p, dict) and "x" in p and isinstance(p.get("y"), (int, float)) for p in s["points"])
    if L == "cards": return 2 <= len(s["cards"]) <= 4 and all(isinstance(c, dict) and c.get("title") for c in s["cards"])
    return True


def norm(s):
    """Normalise what Gemini returns: un-nest layout data, coerce types, clamp lengths."""
    L = s.get("layout")
    if isinstance(s.get(L), dict): s.update(s.pop(L))
    if isinstance(s.get("keywords"), str): s["keywords"] = [k.strip() for k in s["keywords"].split(",") if k.strip()]
    s["keywords"] = [k for k in s.get("keywords") or [] if isinstance(k, str)]
    if L == "code":
        s["code"] = [str(x) for x in s["code"]] if isinstance(s.get("code"), list) else str(s.get("code") or "").split("\n")
        s["output"] = str(s.get("output") or "")
    txt = lambda x: str(next((x[k] for k in ("label", "name", "text", "title", "node") if isinstance(x, dict) and k in x), x))
    for k in ("bullets", "takeaways", "nodes", "steps", "layers", "columns", "labels", "arrows"):
        if isinstance(s.get(k), list): s[k] = [txt(x) for x in s[k]][:6]
    if L == "bars" and isinstance(s.get("options"), list):
        for o in s["options"]:
            if isinstance(o, dict):
                try: o["p"] = float(o["p"])
                except (TypeError, ValueError): o["p"] = 0
    num = lambda v: float(re.sub(r"[^0-9.\-]", "", str(v)) or 0)
    for k, f in (("slices", "p"), ("points", "y"), ("marks", "at")):
        for o in s.get(k) if isinstance(s.get(k), list) else []:
            if isinstance(o, dict) and f in o:
                try: o[f] = float(o[f])
                except (TypeError, ValueError): o[f] = num(o[f])
    for k in ("sets", "notes", "options"):
        if isinstance(s.get(k), list): s[k] = [txt(x) for x in s[k]][:5]
    if L == "quiz":
        a = s.get("answer", 0)
        if isinstance(a, str) and not a.strip().isdigit():
            a = "ABCD".index(a.strip()[:1].upper()) if a.strip()[:1].upper() in "ABCD" and len(a.strip()) == 1 else next((k for k, o in enumerate(s.get("options") or []) if o.lower() == a.lower()), 0)
        try: s["answer"] = int(a)
        except (TypeError, ValueError): s["answer"] = 0
    if L == "equation" and isinstance(s.get("terms"), list):
        s["terms"] = [t if isinstance(t, dict) else {"t": str(t)} for t in s["terms"]]
        s["ops"] = [str(o) for o in s.get("ops") or []]
    if L == "table" and isinstance(s.get("rows"), list):
        cols = s.get("columns") if isinstance(s.get("columns"), list) else []
        rows = []
        for r in s["rows"]:
            if isinstance(r, dict): r = [r.get("label", "")] + [r.get(c, "") for c in cols]   # {"label":..,"<col>":..} form
            if isinstance(r, list) and cols: rows.append(([str(c) for c in r] + ["-"] * len(cols))[:len(cols) + 1])
        s["rows"] = rows[:5]
    if s.get("kind") not in ("hub", "cycle"): s["kind"] = "hub"
    clean = lambda w: str(w).lower().strip(".,!?'\"")
    t = s.get("title") or ""
    if not any(clean(w) == clean(s.get("accent", "")) for w in t.split()): s["accent"] = t.split()[-1] if t.split() else ""
    if s.get("layout") not in SPEC:                       # the writer invented a layout name: infer a real one from the data it gave
        s["layout"] = ("definition" if s.get("term") else "quote" if s.get("quote") else "recap" if s.get("takeaways") else "table" if s.get("columns")
                       else "diagram" if s.get("center") else "flow" if s.get("nodes") else "steps" if s.get("steps") else "layers" if s.get("layers")
                       else "bignumber" if s.get("value") else "quiz" if s.get("question") and s.get("options") else "bars" if s.get("options") else "code" if s.get("code")
                       else "mythfact" if s.get("myth") else "venn" if s.get("sets") else "pie" if s.get("slices") else "equation" if s.get("terms")
                       else "analogy" if s.get("a") and s.get("b") else "linechart" if s.get("points") else "spectrum" if s.get("marks") else "cards" if s.get("cards") else s.get("layout"))
    s["side"] = "right" if s.get("side") == "right" else "left"
    beats = []
    for b in s.get("beats") or []:
        try: at, pose = float(b["at"]), str(b["pose"])
        except (KeyError, TypeError, ValueError): continue
        if pose == ("point_left" if s["side"] == "left" else "point_right"):    # pointing off-screen, away from the drawing
            pose = "point_right" if s["side"] == "left" else "point_left"
        if pose in POSES: beats.append({"at": max(0.0, min(0.95, at)), "pose": pose})
    beats.sort(key=lambda b: b["at"])
    if beats: beats[0]["at"] = 0.0
    s["beats"] = [b for k, b in enumerate(beats) if not k or b["pose"] != beats[k - 1]["pose"]]
    s["mood"] = s.get("mood") if s.get("mood") in MOODS else "happy"
    s["icon"] = s.get("icon") if s.get("icon") in ICONS else "spark"
    def plain(v):                                          # the LLM sometimes adds *emphasis*: it would be shown and spoken
        # ...and copies style notes into labels ("Pitch (Orange)") because the prompt says accents are drawn in orange
        if isinstance(v, str): return re.sub(r"\s*\((?:orange|red|green|blue|yellow|purple|pink|gr[ae]y|highlighted?|bold|accent)\)", "", v.replace("*", ""), flags=re.I)
        if isinstance(v, list): return [plain(x) for x in v]
        if isinstance(v, dict): return {k: plain(x) for k, x in v.items()}
        return v
    for k in list(s):
        if k != "code": s[k] = plain(s[k])
    s["title"] = str(s.get("title") or "").strip()
    s["narration"] = str(s.get("narration") or "").strip()
    return s


class Director:
    def __init__(self, client, topic, source, seconds, n, budget_fn, log=print):
        self.c, self.topic, self.source, self.seconds, self.n, self.budget, self.log = client, topic, source, seconds, n, budget_fn, log
        self.report = {"plan": None, "rounds": []}

    # ---- LLM plumbing -------------------------------------------------------------------------------------
    def _json(self, prompt, thinking=None):
        cfg = {"response_mime_type": "application/json"}
        if thinking is not None: cfg["thinking_config"] = {"thinking_budget": thinking}
        for _ in range(3):                                   # Gemini occasionally returns broken JSON
            t = time.time()
            r = self.c.models.generate_content(model="gemini-2.5-flash", contents=prompt, config=cfg)
            self.log(f"  [{inspect.stack()[1].function}] {time.time() - t:.1f}s")
            try: return json.loads(r.text)
            except json.JSONDecodeError: self.log("bad JSON from Gemini, retrying")
        raise SystemExit("Gemini kept returning bad JSON")

    def _ctx(self):
        src = f"\nSOURCE LESSON (stay faithful to its facts, examples and order; condense, never invent):\n{self.source}\n" if self.source else ""
        return f"Topic: {self.topic}\n{src}"

    # ---- 1. plan ------------------------------------------------------------------------------------------
    def plan(self):
        p = self._json(f'''You are the director of a {self.seconds:.0f}-second explainer video starring Ben, a friendly pixel-art tutor.
{self._ctx()}
{CHOOSE}
{STYLE}
Plan the storyboard. Return ONLY JSON:
{{"objective": "what the viewer can do/explain after watching", "hook": "the opening question or surprising fact",
  "analogy": "one consistent analogy for the whole video",
  "scenes": [{{"beat": "hook|explain|example|recap", "idea": "the ONE idea of this scene", "layout": one of {LAYOUTS}, "why": "why this layout fits the idea"}}]}}
Exactly {self.n} scenes. First beat = hook, last = recap with layout "recap". No two consecutive scenes share a layout. Use at least {min(self.n, 4)} different layouts.''')
        self.report["plan"] = p
        return p

    # ---- 2. write -----------------------------------------------------------------------------------------
    def write(self, plan, speed=1.0):
        w = self.budget(speed)
        schema = "\n".join(f"  {k}: {v}" for k, v in SPEC.items())
        scenes = self._json(f'''You are the director of a {self.seconds:.0f}-second explainer video starring Ben, a friendly pixel-art tutor.
{self._ctx()}
{STYLE}
{MASCOT}
STORYBOARD (follow it; keep each scene's layout):
{json.dumps(plan, indent=1)}
Return ONLY JSON {{"scenes":[...]}}, exactly {self.n} scenes. Every scene has:
 "title": 2-4 words, "layout": EXACTLY one of {LAYOUTS}, as in the storyboard, "mood": one of {MOODS}, "icon": one of {ICONS},
 "side": "left" or "right", "beats": [{{"at":0,"pose":...}}, ...],
 "narration": 2-3 spoken sentences (bridge in, explain, land the point), AT MOST {w} spoken words in total (this sets the video length),
 "keywords": 1-3 words copied exactly from the narration,
 "bullets": 2-3 phrases, max 4 words each (always required: it is the safety net),
 plus the layout's fields as FLAT fields on the scene object (never nested under the layout name):
{schema}''')["scenes"]
        return [norm(s) for s in scenes]

    # ---- 3. lint (deterministic) --------------------------------------------------------------------------
    def lint(self, scenes, speed=1.0):
        w, issues = self.budget(speed), {}
        add = lambda i, m: issues.setdefault(i, []).append(m)
        for i, s in enumerate(scenes):
            L = s.get("layout")
            if L not in SPEC: add(i, f'unknown layout {L!r}; use one of {LAYOUTS}'); continue
            if not complete(s): add(i, f'layout "{L}" is missing or has invalid data; it needs {SPEC[L]}')
            if len(s["title"].split()) > 4: add(i, "title is longer than 4 words")
            nw = len(s["narration"].split())
            if nw > w * 1.2: add(i, f"narration has {nw} words; it must be at most {w}")
            if nw < w * 0.55: add(i, f"narration has only {nw} words; aim for about {w}")
            if i and L == scenes[i - 1].get("layout"): add(i, f'layout "{L}" repeats the previous scene; pick a different one')
            if L == "bullets" and sum(1 for x in scenes if x.get("layout") == "bullets") > 1 and i != next(k for k, x in enumerate(scenes) if x.get("layout") == "bullets"):
                add(i, '"bullets" is a last resort and is already used; choose a more visual layout')
            if len(s.get("beats") or []) < 2: add(i, "the mascot needs 2-4 beats (pose changes) that react to the narration")
            if len({b["pose"] for b in s.get("beats") or []}) == 1 and len(s.get("beats") or []) > 1: add(i, "the mascot beats all use the same pose")
            for b in s.get("bullets") or []:
                if len(str(b).split()) > 5: add(i, f'bullet "{b}" is longer than 5 words')
        cap = max(2, -(-len(scenes) // 3))
        for L in {s.get("layout") for s in scenes}:
            idx = [k for k, s in enumerate(scenes) if s.get("layout") == L]
            if L != "recap" and len(idx) > cap:
                for k in idx[cap:]: add(k, f'layout "{L}" is used {len(idx)} times (max {cap}); show this idea with a different visual (table, diagram, flow, bars, timeline, layers, definition...)')
        if scenes and scenes[-1].get("layout") != "recap": add(len(scenes) - 1, 'the last scene must use layout "recap" with 3 takeaways')
        if len({s.get("layout") for s in scenes}) < min(len(scenes), 3): add(0, "use at least 3 different layouts across the video")
        return issues

    def autofix(self, scenes):
        """Mechanical repairs that need no LLM."""
        for s in scenes:
            low = s["narration"].lower()
            s["keywords"] = [k for k in s["keywords"] if k.lower() in low][:3]
            if len(s["title"].split()) > 4: s["title"] = " ".join(s["title"].split()[:4])
            if isinstance(s.get("bullets"), list): s["bullets"] = s["bullets"][:3]
            b = s.get("beats") or [{"at": 0.0, "pose": "explain"}]
            if len(b) < 2:                                    # one pose for a whole scene looks frozen: point at the drawing halfway
                at_it = "point_right" if s["side"] == "left" else "point_left"
                b.append({"at": 0.45, "pose": at_it if b[0]["pose"] != at_it else "explain"})
            s["beats"] = b
        return scenes

    # ---- 4. critique (LLM judge) --------------------------------------------------------------------------
    def critique(self, scenes):
        slim = [{k: v for k, v in s.items() if k not in ("env", "words", "audio", "audioFrames")} for s in scenes]
        return self._json(f'''You are a strict video producer reviewing an explainer storyboard before it is rendered.
{self._ctx()}
STORYBOARD:
{json.dumps(slim, indent=1)}
Score each 1-5 (5 = broadcast quality): hook (grabs in 3 seconds), clarity (one idea per scene, easy to follow),
visual_fit (each layout truly matches its content), narration_visual_match (voice names what is on screen),
pacing (no scene overloaded), accuracy (facts correct{' and faithful to the source' if self.source else ''}), flow_and_recap,
spoken_quality (sounds natural read aloud: bridges between scenes, varied rhythm, no robotic lists, no reading the screen word for word), engagement (curiosity gap, a question or quiz, a vivid analogy).
Return ONLY JSON {{"scores": {{"hook":n,"clarity":n,"visual_fit":n,"narration_visual_match":n,"pacing":n,"accuracy":n,"flow_and_recap":n,"spoken_quality":n,"engagement":n}},
 "fixes": [{{"scene": 0-based index, "problem": "...", "fix": "specific rewrite instruction"}}]}}. List only fixes that clearly matter (max 5).''')

    # ---- 5. revise ----------------------------------------------------------------------------------------
    def revise(self, scenes, issues, critique, speed=1.0):
        slim = [{k: v for k, v in s.items() if k not in ("env", "words", "audio", "audioFrames")} for s in scenes]
        schema = "\n".join(f"  {k}: {v}" for k, v in SPEC.items())
        found = [f"scene {i}: {m}" for i, ms in sorted(issues.items()) for m in ms] + [f"scene {f.get('scene')}: {f.get('problem')} -> {f.get('fix')}" for f in (critique or {}).get("fixes", [])]
        out = self._json(f'''You are the director revising a storyboard. Fix ONLY the problems listed; leave everything else exactly as is.
{self._ctx()}
{STYLE}
{MASCOT}
Layout data fields (flat on the scene):
{schema}
Narration must be at most {self.budget(speed)} spoken words per scene.
PROBLEMS:
{chr(10).join(found)}
CURRENT STORYBOARD:
{json.dumps(slim, indent=1)}
Return ONLY JSON {{"scenes":[...]}} with all {self.n} scenes.''')["scenes"]
        return [norm(s) for s in out]

    # ---- orchestration ------------------------------------------------------------------------------------
    def repair(self, s, speed=1.0):
        """Re-ask for ONE scene whose layout data is broken (cheaper and more reliable than a whole-video revision)."""
        L = s.get("layout")
        slim = {k: v for k, v in s.items() if k not in ("env", "words", "audio", "audioFrames")}
        out = self._json(f'''This scene of an explainer video has invalid data for its layout "{L}". Return ONLY the corrected scene as a JSON object.
Keep title, narration, side, beats and keywords unless they are the problem. The "{L}" layout needs these FLAT fields: {SPEC.get(L, "")}
SCENE: {json.dumps(slim)}''')
        if isinstance(out, dict) and "scene" in out and isinstance(out["scene"], dict): out = out["scene"]
        return norm({**s, **out}) if isinstance(out, dict) else s

    def _quality(self, scores, issues):
        return sum(v for v in scores.values() if isinstance(v, (int, float))) - 2 * sum(len(v) for v in issues.values())

    def direct(self, plan=None, speed=1.0):
        """plan -> write -> ONE review (LLM critique + free lint) -> at most ONE revision -> free checks. ~4 LLM calls per video."""
        plan = plan or self.plan()
        scenes = self.autofix(self.write(plan, speed))
        issues, crit = self.lint(scenes, speed), self.critique(scenes)
        scores = crit.get("scores", {})
        self.log(f"review: lint issues={sum(len(v) for v in issues.values())} scores={scores}")
        self.report["rounds"].append({"issues": {str(k): v for k, v in issues.items()}, "scores": scores, "fixes": crit.get("fixes", [])})
        best = (0, scenes)
        if issues or crit.get("fixes") or any(isinstance(v, (int, float)) and v <= 3 for v in scores.values()):
            try:
                new = self.revise(scenes, issues, crit, speed)
                if len(new) == self.n:
                    new = self.autofix(new)
                    after = self.lint(new, speed)                  # free check: keep the revision only if it is not worse
                    if sum(len(v) for v in after.values()) <= sum(len(v) for v in issues.values()):
                        best = (1, new)
                    self.log(f"revision: lint issues {sum(len(v) for v in issues.values())} -> {sum(len(v) for v in after.values())}, {'kept' if best[0] else 'discarded'}")
            except (SystemExit, KeyError, TypeError): self.log("revision failed, keeping the first draft")
        scenes = best[1]
        for i, s in enumerate(scenes):                        # broken layout data: one targeted repair, then a safe fallback
            if not complete(s):
                self.log(f"scene {i}: repairing layout {s.get('layout')!r}: {json.dumps({k: s.get(k) for k in ('nodes', 'columns', 'rows', 'events', 'layers', 'center')})[:300]}")
                try: scenes[i] = s = self.autofix([self.repair(s, speed)])[0]
                except (SystemExit, KeyError, TypeError): pass
            if not complete(s):
                self.log(f"scene {i}: layout {s.get('layout')!r} still incomplete, falling back to bullets"); s["layout"] = "bullets"
            s["bullets"] = s.get("bullets") or s.get("keywords") or [s["title"]]
        return scenes
