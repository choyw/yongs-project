#!/usr/bin/env bash
# Renders the whole film in parallel chunks, then muxes picture and score.
set -euo pipefail
cd "$(dirname "$0")"
JOBS=${JOBS:-4}; CHUNK=${CHUNK:-60}; FRAMES=$(node -e "console.log(require('./timeline.js').FRAMES)")
mkdir -p out/seg
seq 0 "$CHUNK" $((FRAMES - 1)) | xargs -P "$JOBS" -I{} bash -c '
  a={}; b=$((a + '"$CHUNK"')); [ $b -gt '"$FRAMES"' ] && b='"$FRAMES"'
  f=$(printf "out/seg/s%05d.mkv" $a)
  [ -f "$f.done" ] || { node render.js range $a $b "$f" && touch "$f.done"; }'
ls out/seg/*.mkv | sort | sed "s|^|file '$PWD/|;s|$|'|" > out/list.txt
[ -f out/soundtrack.wav ] || python3 audio.py out/soundtrack.wav
ffmpeg -y -loglevel error -f concat -safe 0 -i out/list.txt -i out/soundtrack.wav \
  -vf "pad=1920:1080:0:(oh-ih)/2:black,format=yuv420p" -c:v libx264 -preset slow -crf 17 -tune grain -profile:v high -level 4.2 \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 -movflags +faststart -c:a aac -b:a 320k -shortest out/from_light_to_light.mp4
echo "wrote out/from_light_to_light.mp4"
