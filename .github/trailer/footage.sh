#!/usr/bin/env bash
# Real flight footage for the trailer, as numbered frames the stage shows one by one.
# Sources are the website's own clips (recorded in Microsoft Flight Simulator).
# Usage: footage.sh <website folder> <out folder>
set -euo pipefail
SITE="$1"; OUT="$2"; V="$SITE/assets/video"
mkdir -p "$OUT"/{a,b,c,d}
SHARP="scale=2560:-2:flags=lanczos,unsharp=5:5:0.6:5:5:0.0,eq=contrast=1.04:saturation=1.06"
# a: rear three-quarter of the A350 above the clouds (letterboxed source: picture rows 137-943)
ffmpeg -loglevel error -y -ss 0.6 -t 4.0 -i "$V/glidepath-trailer.mp4" -vf "crop=1920:806:0:137,$SHARP,fps=30" -q:v 3 "$OUT/a/%04d.jpg"
# b: side-on above the clouds
ffmpeg -loglevel error -y -ss 0.2 -t 4.0 -i "$V/hero3.mp4" -vf "$SHARP,fps=30" -q:v 3 "$OUT/b/%04d.jpg"
# c: the A350 sliding past the clouds, slowed to fill 4 s, behind the logo (the source has broken frames at 6.95-7.4 s, where it cuts)
ffmpeg -loglevel error -y -ss 4.3 -t 2.6 -i "$V/hero3.mp4" -vf "setpts=1.54*PTS,framerate=fps=30:interp_start=0:interp_end=255:scene=100,$SHARP" -q:v 3 "$OUT/c/%04d.jpg"
# d: the rest of that pass, slowed to fill 8 s, behind the end card
ffmpeg -loglevel error -y -ss 8.8 -t 5.8 -i "$V/hero3.mp4" -vf "setpts=1.39*PTS,framerate=fps=30:interp_start=0:interp_end=255:scene=100,$SHARP" -q:v 3 "$OUT/d/%04d.jpg"
node -e 'const fs=require("fs"),p=process.argv[1];const o={};for(const s of "abcd")o[s]=fs.readdirSync(p+"/"+s).length;fs.writeFileSync(p+"/count.json",JSON.stringify(o));console.log("footage frames",o)' "$OUT"
