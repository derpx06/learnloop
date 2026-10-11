#!/usr/bin/env bash
# usage: ./make.sh out.mp4   (after gen.py has written lecture.json)
set -e
cd "$(dirname "$0")"
npx remotion render src/index.jsx Lecture raw.mp4 --concurrency="${VIDEO_CONCURRENCY:-2}" --browser-executable="${CHROMIUM:-/usr/bin/chromium}" > render.log 2>&1
# final master: voice + sfx + pad to -16 LUFS, video stream copied untouched
mkdir -p "$(dirname "$1")"
ffmpeg -v error -y -i raw.mp4 -c:v copy -af "loudnorm=I=-16:TP=-1.5:LRA=9" -c:a aac -b:a 192k "$1"
rm -f raw.mp4
