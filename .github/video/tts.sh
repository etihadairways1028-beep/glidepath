#!/usr/bin/env bash
# Narration with Piper (free, open-source neural voice). Writes OUT/vo/<scene>.wav and durations.json.
set -euo pipefail
V="$(cd "$(dirname "$0")" && pwd)"; mkdir -p "$OUT/vo" /tmp/voice
VOICE=$(python3 -c "import json;print(json.load(open('$V/narration.json'))['voice'])")
LANGDIR=$(echo "$VOICE" | cut -d- -f1); SPK=$(echo "$VOICE" | cut -d- -f2); Q=$(echo "$VOICE" | cut -d- -f3)
BASE="https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/${LANGDIR%%_*}/$LANGDIR/$SPK/$Q/$VOICE"
curl -fsSL -o /tmp/voice/v.onnx "$BASE.onnx"; curl -fsSL -o /tmp/voice/v.onnx.json "$BASE.onnx.json"
python3 - "$V/narration.json" "$OUT/vo" <<'PY'
import json, subprocess, sys
scenes = json.load(open(sys.argv[1]))["scenes"]; out = sys.argv[2]; dur = {}
for s in scenes:
    wav = f"{out}/{s['id']}.raw.wav"
    subprocess.run(["piper", "--model", "/tmp/voice/v.onnx", "--output_file", wav, "--length_scale", "1.02", "--sentence_silence", "0.28"], input=s["say"].encode(), check=True)
    # Gentle polish: trim edge silence, a touch of warmth, 48 kHz.
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", wav, "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,highpass=f=70,lowshelf=g=2:f=180,acompressor=threshold=-20dB:ratio=2.5:attack=5:release=80", "-ar", "48000", f"{out}/{s['id']}.wav"], check=True)
    d = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f"{out}/{s['id']}.wav"]).decode().strip())
    dur[s["id"]] = round(d, 3); print(s["id"], d)
json.dump(dur, open(f"{out}/durations.json", "w"), indent=1)
PY
