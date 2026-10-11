#!/usr/bin/env bash
# Make the explainer video for one scene of a LearnLoop classroom.   usage: ./run.sh <stage-id> <scene-id>
# Writes out/<stage>__<scene>.mp4, progress in out/<job>.json ({status: queued|running|ready|failed, step}) and a log in out/<job>.log.
set -uo pipefail
cd "$(dirname "$0")"
ID="$1"; SCENE="$2"
[[ "$ID" =~ ^[A-Za-z0-9_-]{1,80}$ && "$SCENE" =~ ^[A-Za-z0-9_-]{1,80}$ ]] || { echo "invalid id" >&2; exit 2; }
JOB="${ID}__${SCENE}"
mkdir -p out
status() { printf '{"status":"%s","step":"%s","updatedAt":%s}\n' "$1" "$2" "$(date +%s)" > "out/$JOB.json.tmp" && mv "out/$JOB.json.tmp" "out/$JOB.json"; }
status queued "waiting for the video maker"
# ponytail: one video at a time, because lecture.json/public are shared; give each job its own data dir if parallel renders matter
exec 9>.lock; flock 9
set -a; [ -f ../.env.local ] && . ../.env.local; set +a
PY="${VIDEO_PYTHON:-$( [ -x .venv/bin/python ] && echo .venv/bin/python || echo python3 )}"
status running "writing the script and recording the voice"
if "$PY" gen.py --classroom "$ID" --scene "$SCENE" > "out/$JOB.log" 2>&1; then
  status running "rendering the video"
  if ./make.sh "out/$JOB.part.mp4" >> "out/$JOB.log" 2>&1 && mv "out/$JOB.part.mp4" "out/$JOB.mp4"; then status ready "done"; exit 0; fi
fi
status failed "see video-maker/out/$JOB.log"; exit 1
