#!/usr/bin/env bash
# End-to-end smoke test for a deployed LearnLoop server. Run it ON the server, from the app directory:
#   bash scripts/server-check.sh [base-url]          (default http://127.0.0.1:3000, behind Caddy)
#   bash scripts/server-check.sh [base-url] --video  (also renders a 1-frame video still: proves Chromium + Remotion)
# Prints one PASS/FAIL line per check and exits non-zero if anything failed. Never prints secret values.
set -uo pipefail
cd "$(dirname "$0")/.."
BASE="${1:-http://127.0.0.1:3000}"; VIDEO="${2:-}"
FAILS=0
pass() { printf '  \033[32mPASS\033[0m %s\n' "$1"; }
fail() { printf '  \033[31mFAIL\033[0m %s  -> %s\n' "$1" "$2"; FAILS=$((FAILS + 1)); }
check() { local name="$1"; shift; local out; if out=$("$@" 2>&1); then pass "$name"; else fail "$name" "$(echo "$out" | tail -1 | cut -c1-160)"; fi; }
# environment the app runs with: .env.local, then the systemd EnvironmentFile if there is one
set -a; [ -f .env.local ] && . ./.env.local; [ -f /home/manas/native.env ] && . /home/manas/native.env; set +a
code() { curl -s -o /dev/null -w '%{http_code}' -m 30 "$BASE$1"; }
expect() { local got; got=$(code "$1"); [ "$got" = "$2" ] || { echo "HTTP $got, expected $2"; return 1; }; }

# right after `systemctl restart` Next.js needs a few seconds before it listens: wait up to 60s
for _ in $(seq 60); do [ "$(code /login)" != 000 ] && break; sleep 1; done
echo "== app ($BASE)"
check "service is active"                    systemctl is-active --quiet vortexa.service
check "/login renders (200)"                 expect /login 200
check "/signup renders (200)"                expect /signup 200
check "/ redirects to sign-in (307)"         expect / 307
for p in /api/stages /api/server-providers /api/generate-classroom/capabilities /api/export-video/capability; do
  check "$p refuses anonymous callers (401, not 500)" expect "$p" 401
done
check "/api/health says ok"                  bash -c "curl -s -m 30 '$BASE/api/health' | grep -q '\"status\":\"ok\"'"
check "health: TTS available"                bash -c "curl -s -m 30 '$BASE/api/health' | grep -q '\"tts\":true'"

echo "== database"
check "DATABASE_URL is set"                  test -n "${DATABASE_URL:-}"
check "postgres answers"                     psql "${DATABASE_URL:-}" -Atc 'select 1'
check "classrooms table readable"            psql "${DATABASE_URL:-}" -Atc 'select count(*) from document_stages'

echo "== AI (Vertex Gemini)"
REF="${VERTEX_OAUTH_REF:-}"; CRED="${REF#vertex-oauth-file:}"
check "VERTEX_OAUTH_REF names a credential file" test -n "$CRED" -a "$CRED" != "$REF"
check "credential file exists"               test -f "$CRED"
check "credential is an authorized_user login" python3 -c "import json,sys; sys.exit(json.load(open('$CRED')).get('type') != 'authorized_user')"
check "Gemini answers through Vertex"        bash -c '
  P="${GOOGLE_CLOUD_PROJECT:-}"; T=$(gcloud auth application-default print-access-token 2>/dev/null) || { echo "no ADC token"; exit 1; }
  curl -s -m 60 -X POST -H "Authorization: Bearer $T" -H "Content-Type: application/json" \
    "https://us-central1-aiplatform.googleapis.com/v1/projects/$P/locations/us-central1/publishers/google/models/gemini-2.5-flash:generateContent" \
    -d "{\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"reply ok\"}]}]}" | grep -q candidates || { echo "Vertex refused (check credential / scopes)"; exit 1; }'
check "ElevenLabs key is set"                test -n "${TTS_ELEVENLABS_API_KEY:-}"

echo "== video maker (video-maker/)"
for t in chromium ffmpeg psql gcloud flock; do check "$t installed" command -v "$t"; done
check "node packages installed (remotion)"   test -x video-maker/node_modules/.bin/remotion
check "python venv (google-genai, numpy)"    video-maker/.venv/bin/python -c 'import google.genai, numpy'
check "mascot frames present"                test -f video-maker/public/mascot/explain/0.png
check "director self-check"                  bash -c 'cd video-maker && .venv/bin/python test_director.py'
if [ "$VIDEO" = "--video" ]; then
  check "renders a video still (Chromium + Remotion)" bash -c '
    cd video-maker && [ -f lecture.json ] || { echo "no lecture.json yet: generate one video first"; exit 1; }
    npx remotion still src/index.jsx Lecture /tmp/learnloop-still.png --frame=30 --browser-executable="${CHROMIUM:-/usr/bin/chromium}" >/tmp/learnloop-still.log 2>&1 && test -s /tmp/learnloop-still.png'
fi

echo; [ "$FAILS" = 0 ] && echo "ALL CHECKS PASSED" || echo "$FAILS CHECK(S) FAILED"
exit "$FAILS"
