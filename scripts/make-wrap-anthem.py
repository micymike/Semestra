#!/usr/bin/env python3
"""Synthesize the Semestra Wrap anthem: a triumphant ~18s loop (deterministic).

Chord pads + pumping bass + sparkling arp + drums + a bar-8 lift into the
loop point. Seeded RNG, so re-running produces the identical file.
Output: assets/sounds/wrap-anthem.wav (22050 Hz mono 16-bit, click-free loop).
"""
import numpy as np
from pathlib import Path

SR = 22050
BPM = 104
BEAT = 60.0 / BPM
BAR = 4 * BEAT
CHORDS = [  # (name, root midi, triad semitone offsets) — 8 bars
    ("C", 48, (0, 4, 7)), ("Em", 52, (0, 3, 7)),
    ("F", 53, (0, 4, 7)), ("G", 55, (0, 4, 7)),
    ("C", 48, (0, 4, 7)), ("Em", 52, (0, 3, 7)),
    ("F", 53, (0, 4, 7)), ("G", 55, (0, 4, 7)),
]
DUR = 8 * BAR
N = int(DUR * SR)
rng = np.random.default_rng(7)


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def at_time(sec):
    return int(sec * SR)


def add(buf, sig, start):
    i = at_time(start)
    j = min(N, i + len(sig))
    if j > i:
        buf[i:j] += sig[: j - i]


def lowpass(x, alpha):
    y = np.empty_like(x)
    acc = 0.0
    for n in range(len(x)):
        acc += alpha * (x[n] - acc)
        y[n] = acc
    return y


def saw(freq, n, detune_cents=0.0):
    f = freq * 2 ** (detune_cents / 1200)
    phase = np.cumsum(np.full(n, 2 * np.pi * f / SR))
    return 2 * (phase / (2 * np.pi) % 1) - 1


def sine(freq, n):
    return np.sin(2 * np.pi * freq * np.arange(n) / SR)


def exp_decay(n, tau):
    return np.exp(-np.arange(n) / (tau * SR))


mix = np.zeros(N)

# --- Pads: detuned soft saws, one chord per bar, overlapping releases ---
for bar, (_name, root, triad) in enumerate(CHORDS):
    t0 = bar * BAR
    n = at_time(BAR + 0.25)
    chord = np.zeros(n)
    for off in (*triad, 12):
        f = midi(root + 12 + off)
        chord += saw(f, n, 4) + saw(f, n, -4)
    chord = lowpass(chord / 8, 0.06)
    env = np.ones(n)
    a = at_time(0.35)
    env[:a] = np.linspace(0, 1, a)
    env[-at_time(0.25):] *= np.linspace(1, 0, at_time(0.25))
    add(mix, chord * env * 0.12, t0)

# --- Bass: pumping eighth notes under each chord root ---
eighth = BEAT / 2
for bar, (_name, root, _triad) in enumerate(CHORDS):
    for k in range(8):
        t0 = bar * BAR + k * eighth
        n = at_time(eighth * 0.95)
        f = midi(root - 12)
        tri = 2 * np.abs(2 * (np.arange(n) * f / SR % 1) - 1) - 1
        note = (sine(f, n) + 0.3 * tri) * exp_decay(n, 0.16) * 0.24
        add(mix, note, t0)

# --- Kicks on quarters, snare on 2 & 4, hats on offbeats ---
for bar in range(8):
    for beat in range(4):
        t0 = bar * BAR + beat * BEAT
        n = at_time(0.30)
        f = 110 * np.exp(-np.arange(n) / (0.05 * SR)) + 42
        kick = np.sin(2 * np.pi * np.cumsum(f) / SR) * exp_decay(n, 0.09) * 0.45
        add(mix, kick, t0)
        if beat in (1, 3):
            m = at_time(0.20)
            noise = rng.standard_normal(m)
            snare = (noise - lowpass(noise, 0.35)) * exp_decay(m, 0.05) * 0.30
            snare += sine(190, m) * exp_decay(m, 0.04) * 0.15
            add(mix, snare, t0)
    for k in range(4):
        t0 = bar * BAR + k * BEAT + BEAT / 2
        m = at_time(0.05)
        noise = rng.standard_normal(m)
        hat = (noise - lowpass(noise, 0.55)) * exp_decay(m, 0.012) * 0.16
        add(mix, hat, t0)

# --- Sparkle arp: 16ths over two octaves of chord tones + echo ---
arp = np.zeros(N)
for bar, (_name, root, triad) in enumerate(CHORDS):
    tones = [root + 24 + o for o in (*triad, 12, 16, 19)]
    pattern = [0, 2, 4, 2, 1, 3, 5, 3, 0, 2, 4, 5, 3, 2, 1, 0]
    for step, idx in enumerate(pattern):
        t0 = bar * BAR + step * BEAT / 4
        n = at_time(0.14)
        f = midi(tones[idx])
        pluck = np.sign(sine(f, n)) * exp_decay(n, 0.045) * 0.16
        add(arp, pluck, t0)
echo = np.zeros(N)
d = int(0.75 * BEAT * SR)
echo[d:] = arp[:-d] * 0.32
mix += arp + echo

# --- Chime motif on each bar start ---
for bar, (_name, root, _triad) in enumerate(CHORDS):
    for j, off in enumerate((24, 31)):
        n = at_time(0.6)
        f = midi(root + off)
        chime = (sine(f, n) + 0.4 * sine(f * 2, n)) * exp_decay(n, 0.18) * 0.10
        add(mix, chime, bar * BAR + j * 0.12)

# --- Bar 8 lift: snare roll + riser into the loop point ---
t8 = 7 * BAR
for s in range(16):
    m = at_time(0.09)
    noise = rng.standard_normal(m)
    hit = (noise - lowpass(noise, 0.35)) * exp_decay(m, 0.03) * (0.08 + 0.014 * s)
    add(mix, hit, t8 + s * BEAT / 4)
rn = at_time(2 * BAR)
riser = rng.standard_normal(rn)
sweep = np.linspace(0.02, 0.5, rn)
acc, out = 0.0, np.empty(rn)
for n in range(rn):
    acc += sweep[n] * (riser[n] - acc)
    out[n] = riser[n] - acc
out *= np.linspace(0, 1, rn) ** 2 * 0.16
add(mix, out, 8 * BAR - 2 * BAR)

# --- Master: glue, normalize, click-free loop edges ---
mix = np.tanh(mix * 1.1)
mix /= max(np.abs(mix).max(), 1e-6)
mix *= 0.72
edge = at_time(0.03)
mix[:edge] *= np.linspace(0, 1, edge)
mix[-edge:] *= np.linspace(1, 0, edge)

out = Path(__file__).resolve().parent.parent / "assets" / "sounds" / "wrap-anthem.wav"
out.parent.mkdir(parents=True, exist_ok=True)
import wave
with wave.open(str(out), "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes((mix * 32767).astype(np.int16).tobytes())
print(f"wrote {out} ({out.stat().st_size / 1024:.0f} KB, {DUR:.2f}s)")
