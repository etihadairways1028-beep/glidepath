"""Records the copilot's lines with Kokoro (Apache-2.0) and writes small MP3s plus a manifest.
Usage: python record.py lines.json out_dir"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from kokoro import KPipeline

jobs = json.load(open(sys.argv[1]))
out = sys.argv[2]
pipes = {}
manifest = {"engine": "Kokoro-82M (Apache-2.0)", "rev": os.environ.get("GITHUB_RUN_NUMBER", "1"), "voices": {}}
for job in jobs:
    v = job["voice"]
    lang = v["lang"]
    if lang not in pipes:
        pipes[lang] = KPipeline(lang_code=lang)
    pipe = pipes[lang]
    d = os.path.join(out, v["id"])
    os.makedirs(d, exist_ok=True)
    have = {}
    for line in job["lines"]:
        chunks = [a for _, _, a in pipe(line["say"], voice=v["kokoro"], speed=v["speed"])]
        if not chunks:
            print("nothing for", line["text"]); continue
        audio = np.concatenate([c.numpy() if hasattr(c, "numpy") else c for c in chunks]).astype(np.float32)
        # Same loudness for every line: RMS to about -18 dBFS, peaks kept under -1 dBFS.
        rms = float(np.sqrt(np.mean(audio ** 2))) or 1e-6
        audio = audio * min(0.126 / rms, 0.89 / (float(np.max(np.abs(audio))) or 1e-6))
        with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as f:
            sf.write(f.name, audio, 24000)
            wav = f.name
        mp3 = os.path.join(d, line["id"] + ".mp3")
        trim = "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse,apad=pad_dur=0.04"
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-i", wav, "-af", trim, "-ac", "1", "-ar", "24000", "-b:a", "40k", mp3], check=True)
        os.unlink(wav)
        have[line["id"]] = line["text"]
    manifest["voices"][v["id"]] = sorted(have.keys())
    print(v["id"], len(have), "lines")
json.dump(manifest, open(os.path.join(out, "manifest.json"), "w"))
