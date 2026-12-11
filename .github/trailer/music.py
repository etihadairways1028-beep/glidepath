"""Original trailer score for Glidepath, synthesised from scratch (no samples, no licences).

64 s at 120 BPM (one bar = 2 s), D minor, cut to the trailer's shots:
  0-8   cold open: dark pad, low drone, ticking clock, riser into
  8     HIT (logo)
  8-20  pad + pulsing bass, arpeggio from 12
  20-32 full groove (kick, clap, hats, bass, arp)
  32-44 montage: bigger, a hit on every cut (every 2 s), fills
  44-46 break + riser
  46    HIT (Bridge), groove 46-54, rise 54-56
  56    final HIT, ring out to 64
Usage: python3 music.py out.wav
"""
import sys
import numpy as np
from scipy.signal import fftconvolve, butter, sosfilt

SR = 48000
DUR = 64.0
N = int(SR * DUR)
rng = np.random.default_rng(7)
L = np.zeros(N)
R = np.zeros(N)


def t_(sec):
    return np.arange(int(sec * SR)) / SR


def add(sig, at, pan=0.0, gain=1.0):
    """Mix a mono signal in at a time, with equal-power pan (-1 left .. 1 right)."""
    i = int(at * SR)
    if i >= N:
        return
    s = sig[: N - i] * gain
    a = (pan + 1) * np.pi / 4
    L[i:i + len(s)] += s * np.cos(a)
    R[i:i + len(s)] += s * np.sin(a)


def add2(l, r, at, gain=1.0):
    i = int(at * SR)
    n = min(len(l), N - i)
    L[i:i + n] += l[:n] * gain
    R[i:i + n] += r[:n] * gain


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def saw(f, t, harm=24, bright=1.0):
    """Band-limited saw by adding harmonics, with a soft roll-off (bright < 1 = darker)."""
    out = np.zeros_like(t)
    for k in range(1, harm + 1):
        if f * k > SR / 2 - 1000:
            break
        out += np.sin(2 * np.pi * f * k * t) / k * np.exp(-(k - 1) * (1 - bright) * 0.35)
    return out


def lp(x, fc, order=2):
    sos = butter(order, min(fc, SR / 2 - 100) / (SR / 2), btype="low", output="sos")
    return sosfilt(sos, x)


def hp(x, fc, order=2):
    sos = butter(order, fc / (SR / 2), btype="high", output="sos")
    return sosfilt(sos, x)


def bp(x, lo, hi, order=2):
    sos = butter(order, [lo / (SR / 2), hi / (SR / 2)], btype="band", output="sos")
    return sosfilt(sos, x)


def env(n, a=0.01, d=0.2, s=0.7, r=0.3, total=None):
    total = total or n / SR
    t = np.arange(n) / SR
    e = np.ones(n) * s
    e = np.where(t < a, t / max(a, 1e-4), e)
    e = np.where((t >= a) & (t < a + d), 1 - (1 - s) * (t - a) / max(d, 1e-4), e)
    rel_start = total - r
    e = np.where(t > rel_start, e * np.clip((total - t) / max(r, 1e-4), 0, 1), e)
    return e


# ---------- chords (D minor: Dm  Bb  F  C), one chord per 2 bars (4 s) ----------
CHORDS = [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]]  # MIDI notes
ROOTS = [38, 34, 41, 36]


def chord_at(sec):
    return int(sec // 4) % 4


# ---------- pad: detuned saws, filter opening over the trailer ----------
def pad_section(start, end, level, cutoff0, cutoff1):
    for c in range(int(start // 4), int(np.ceil(end / 4))):
        s0 = max(start, c * 4.0)
        s1 = min(end, c * 4.0 + 4.0)
        if s1 <= s0:
            continue
        n = int((s1 - s0 + 0.6) * SR)
        t = np.arange(n) / SR
        notes = CHORDS[c % 4] + [CHORDS[c % 4][0] + 12]
        l = np.zeros(n)
        r = np.zeros(n)
        for m in notes:
            for d, side in ((-0.09, 0), (0.0, 2), (0.09, 1)):
                v = saw(hz(m) * 2 ** (d / 12), t, harm=18, bright=0.55)
                if side in (0, 2):
                    l += v
                if side in (1, 2):
                    r += v
        frac = (s0 - start) / max(1e-3, end - start)
        fc = cutoff0 + (cutoff1 - cutoff0) * frac
        e = env(n, a=0.35, d=0.1, s=1.0, r=0.6)
        add2(lp(l, fc) * e, lp(r, fc) * e, s0, gain=level / len(notes))


pad_section(0, 8, 0.09, 500, 900)
pad_section(8, 20, 0.11, 900, 2200)
pad_section(20, 44, 0.08, 2200, 3200)
pad_section(46, 56, 0.09, 1800, 3400)
pad_section(56, 64, 0.12, 3000, 1200)

# ---------- low drone in the cold open ----------
t = t_(8.4)
drone = (np.sin(2 * np.pi * hz(26) * t) + 0.5 * np.sin(2 * np.pi * hz(38) * t + 0.3 * np.sin(2 * np.pi * 0.2 * t)))
drone *= np.clip(t / 3.0, 0, 1) * np.clip((8.4 - t) / 0.4, 0, 1)
add(drone, 0, gain=0.22)

# ---------- ticking clock (cold open, 8ths) ----------
for k in range(16):
    tick = hp(rng.standard_normal(int(0.03 * SR)), 5000) * np.exp(-np.arange(int(0.03 * SR)) / (0.004 * SR))
    add(tick, k * 0.5, pan=-0.3 if k % 2 else 0.3, gain=0.10 + 0.05 * (k / 16))


# ---------- drums ----------
def kick(gain=1.0):
    n = int(0.5 * SR)
    t = np.arange(n) / SR
    f = 45 + 95 * np.exp(-t * 30)
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t * 7)
    click = hp(rng.standard_normal(n), 3000) * np.exp(-t * 300) * 0.3
    return np.tanh(1.6 * (body + click)) * gain


def clap(gain=1.0):
    n = int(0.35 * SR)
    t = np.arange(n) / SR
    nz = bp(rng.standard_normal(n), 900, 5000)
    e = np.exp(-t * 18) + 0.6 * np.exp(-np.maximum(t - 0.012, 0) * 40) * (t > 0.012) + 0.5 * np.exp(-np.maximum(t - 0.024, 0) * 40) * (t > 0.024)
    return nz * e * 0.5 * gain


def hat(open_=False, gain=1.0):
    n = int((0.25 if open_ else 0.06) * SR)
    t = np.arange(n) / SR
    return hp(rng.standard_normal(n), 7000) * np.exp(-t * (14 if open_ else 70)) * 0.25 * gain


def tom(midi, gain=1.0):
    n = int(0.4 * SR)
    t = np.arange(n) / SR
    f = hz(midi) * (1 + 0.6 * np.exp(-t * 25))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * gain


def groove(start, end, hats16=True, intensity=1.0):
    b = start
    while b < end - 1e-6:
        beat = round((b - start) / 0.5)
        add(kick(), b, gain=0.55 * intensity)
        if beat % 2 == 1:
            add(clap(), b, pan=0.05, gain=0.55 * intensity)
        for s in range(4 if hats16 else 2):
            tt = b + s * (0.5 / (4 if hats16 else 2))
            add(hat(open_=(s == 2 and not hats16)), tt, pan=0.35, gain=(0.55 if s % 2 else 0.35) * intensity)
        b += 0.5


groove(20, 32)
groove(32, 44, intensity=1.15)
groove(46, 54, intensity=1.1)
# half-time kick pulse while the iPad shot builds
for b in np.arange(12, 20, 1.0):
    add(kick(), b, gain=0.35)

# tom fills into each section
for st in (19.0, 31.0, 43.0, 53.0):
    for i, m in enumerate([50, 47, 45, 43, 41, 38, 38, 36]):
        add(tom(m), st + i * 0.125, pan=(i - 4) / 6, gain=0.4)


# ---------- bass: 8th-note pulse on the chord root, ducked like a sidechain ----------
def bass(start, end, gain):
    b = start
    while b < end - 1e-6:
        n = int(0.25 * SR)
        t = np.arange(n) / SR
        root = ROOTS[chord_at(b)]
        v = lp(saw(hz(root), t, harm=10, bright=0.6), 700) + 0.6 * np.sin(2 * np.pi * hz(root - 12) * t)
        e = np.clip(t / 0.03, 0, 1) * np.exp(-t * 6)
        add(v * e, b, gain=gain)
        b += 0.25


bass(8, 20, 0.16)
bass(20, 44, 0.20)
bass(46, 56, 0.20)


# ---------- arpeggio: plucked 16ths through a stereo echo ----------
def arp(start, end, octave, gain):
    pattern = [0, 1, 2, 3, 2, 1, 2, 3]
    k = 0
    b = start
    out_l = np.zeros(int((end - start + 2) * SR))
    out_r = np.zeros_like(out_l)
    while b < end - 1e-6:
        notes = CHORDS[chord_at(b)] + [CHORDS[chord_at(b)][0] + 12]
        m = notes[pattern[k % 8]] + 12 * octave
        n = int(0.22 * SR)
        t = np.arange(n) / SR
        v = lp(saw(hz(m), t, harm=14, bright=0.8), 2600 + 900 * np.sin(k * 0.21)) * np.exp(-t * 16)
        i = int((b - start) * SR)
        out_l[i:i + n] += v
        out_r[i:i + n] += v
        k += 1
        b += 0.125
    # dotted-8th ping-pong echo
    d = int(0.375 * SR)
    l2, r2 = out_l.copy(), out_r.copy()
    for rep in range(1, 5):
        g = 0.45 ** rep
        src = out_l if rep % 2 else out_r
        tgt = r2 if rep % 2 else l2
        tgt[d * rep:] += src[: len(src) - d * rep] * g
    add2(l2, r2, start, gain=gain)


arp(12, 20, 1, 0.07)
arp(20, 32, 1, 0.08)
arp(32, 44, 2, 0.07)
arp(46, 56, 1, 0.08)


# ---------- risers and impacts ----------
def riser(length, gain):
    n = int(length * SR)
    t = np.arange(n) / SR
    x = rng.standard_normal(n)
    out = np.zeros(n)
    seg = int(0.05 * SR)
    for i in range(0, n, seg):
        fc = 300 + 9000 * (i / n) ** 2
        chunk = x[max(0, i - 2000):i + seg]
        y = bp(chunk, max(80, fc * 0.6), min(SR / 2 - 200, fc * 1.4))
        out[i:i + seg] = y[-len(out[i:i + seg]):]
    tone = np.sin(2 * np.pi * np.cumsum(110 * 2 ** (3 * t / length)) / SR) * 0.3
    return (out + tone) * (t / length) ** 2 * gain


def hit(gain=1.0, length=4.0):
    n = int(length * SR)
    t = np.arange(n) / SR
    boom = np.sin(2 * np.pi * np.cumsum(30 + 60 * np.exp(-t * 6)) / SR) * np.exp(-t * 1.6)
    braam = np.zeros(n)
    for m in (26, 38, 45, 50):
        braam += saw(hz(m), t, harm=30, bright=0.9) * (1 / (1 + (m - 26) / 12))
    braam = lp(braam, 1400) * np.exp(-t * 1.1) * np.clip(t / 0.02, 0, 1)
    crash = hp(rng.standard_normal(n), 2500) * np.exp(-t * 1.8) * 0.25
    return np.tanh(1.3 * (boom * 0.9 + braam * 0.35 + crash)) * gain


def small_hit(gain=1.0):
    n = int(1.2 * SR)
    t = np.arange(n) / SR
    boom = np.sin(2 * np.pi * np.cumsum(40 + 50 * np.exp(-t * 10)) / SR) * np.exp(-t * 4)
    sw = hp(rng.standard_normal(n), 3000) * np.exp(-t * 6) * 0.2
    return (boom + sw) * gain


add(riser(4.0, 0.35), 4.0)
add(hit(0.9), 8.0)
add(riser(4.0, 0.25), 16.0)
for c in np.arange(32, 44, 2.0):
    add(small_hit(), c, gain=0.45)
add(riser(2.0, 0.4), 44.0)
add(hit(0.85), 46.0)
add(riser(2.0, 0.45), 54.0)
add(hit(1.0, 8.0), 56.0)

# ---------- final: sustained chord swelling then fading ----------
t = t_(8.0)
final = np.zeros_like(t)
for m in (38, 50, 57, 62, 65):
    final += saw(hz(m), t, harm=16, bright=0.5)
final = lp(final, 1600) * np.clip(t / 0.3, 0, 1) * np.exp(-t * 0.35)
add(final, 56.0, gain=0.05)

# ---------- reverb (synthetic hall), master ----------
ir_n = int(2.8 * SR)
ir_t = np.arange(ir_n) / SR
irl = rng.standard_normal(ir_n) * np.exp(-ir_t * 2.4)
irr = rng.standard_normal(ir_n) * np.exp(-ir_t * 2.4)
irl, irr = lp(irl, 6000), lp(irr, 6000)
irl /= np.sqrt(np.sum(irl ** 2))
irr /= np.sqrt(np.sum(irr ** 2))
wl = fftconvolve(L, irl)[:N]
wr = fftconvolve(R, irr)[:N]
ml = L + 0.28 * wl
mr = R + 0.28 * wr
ml, mr = hp(ml, 28), hp(mr, 28)
# gentle glue: soft clip, then normalise to -1 dBFS peak
peak = max(np.max(np.abs(ml)), np.max(np.abs(mr)))
ml, mr = np.tanh(1.2 * ml / peak) , np.tanh(1.2 * mr / peak)
fade = np.ones(N)
fn = int(2.5 * SR)
fade[-fn:] = np.linspace(1, 0, fn) ** 2
ml *= fade
mr *= fade
peak = max(np.max(np.abs(ml)), np.max(np.abs(mr)))
g = 10 ** (-1 / 20) / peak
out = np.stack([ml * g, mr * g], axis=1)
pcm = (np.clip(out, -1, 1) * 32767).astype("<i2")

import wave
with wave.open(sys.argv[1] if len(sys.argv) > 1 else "music.wav", "wb") as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
print("music:", DUR, "s")
