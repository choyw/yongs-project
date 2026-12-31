#!/usr/bin/env python3
"""Synthesises the score for the film from scratch (numpy only). 80 BPM, D minor, one chord per 3 s bar."""
import numpy as np, wave, sys
SR = 48000
DUR = 88.0
N = int(SR * DUR)
BEAT = 0.75
BAR = 3.0
rng = np.random.default_rng(7)

def mtof(m): return 440.0 * 2 ** ((m - 69) / 12)
def buf(): return np.zeros((2, N + SR * 8))
def add(dst, sig, t0, pan=0.0, gain=1.0):
    i = int(t0 * SR)
    if i >= dst.shape[1]: return
    n = min(len(sig), dst.shape[1] - i)
    l = np.cos((pan + 1) * np.pi / 4); r = np.sin((pan + 1) * np.pi / 4)
    dst[0, i:i + n] += sig[:n] * l * gain; dst[1, i:i + n] += sig[:n] * r * gain
def tt(d): return np.arange(int(d * SR)) / SR
def env_adsr(n, a, r):
    e = np.ones(n); na = max(1, int(a * SR)); nr = max(1, int(r * SR))
    na = min(na, n); nr = min(nr, n)
    e[:na] *= 0.5 - 0.5 * np.cos(np.pi * np.arange(na) / na)
    e[-nr:] *= 0.5 + 0.5 * np.cos(np.pi * np.arange(nr) / nr)
    return e
def fft_filter(x, fn):
    X = np.fft.rfft(x, axis=-1); f = np.fft.rfftfreq(x.shape[-1], 1 / SR)
    return np.fft.irfft(X * fn(f), n=x.shape[-1], axis=-1)
def lp(f, fc, order=2): return 1 / np.sqrt(1 + (f / fc) ** (2 * order))
def hp(f, fc, order=2): return 1 - 1 / np.sqrt(1 + (f / fc) ** (2 * order)) if fc > 0 else 1

# ---------- voices
def pad(m, d, bright=1.0, a=1.3, r=1.8):
    t = tt(d + r); f = mtof(m); s = np.zeros_like(t)
    for det, ph in ((-0.0045, 0.0), (0.0, 1.3), (0.0052, 2.1)):
        for h in range(1, 9):
            if f * h > 9000: break
            s += np.sin(2 * np.pi * f * h * (1 + det) * t + ph * h) / h ** (1.9 - 0.75 * bright)
    s *= 1 + 0.12 * np.sin(2 * np.pi * 0.21 * t + m)
    return s * env_adsr(len(t), a, r) * 0.2
def bell(m, d=3.0, amp=1.0):
    t = tt(d); f = mtof(m)
    mod = np.sin(2 * np.pi * f * 3.01 * t) * 1.6 * np.exp(-t * 4.0)
    s = np.sin(2 * np.pi * f * t + mod) * np.exp(-t * 1.6) + 0.3 * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-t * 3.5)
    s[:96] *= np.linspace(0, 1, 96)
    return s * amp * 0.35
def pluck(m, d=0.9, amp=1.0, bright=1.0):
    t = tt(d); f = mtof(m); s = np.zeros_like(t)
    for h in range(1, 8):
        if f * h > 10000: break
        s += np.sin(2 * np.pi * f * h * t) / h ** (1.6 - 0.5 * bright) * np.exp(-t * (3.5 + 2.2 * h))
    s[:48] *= np.linspace(0, 1, 48)
    return s * amp * 0.4
def bassn(m, d, amp=1.0):
    t = tt(d); f = mtof(m)
    s = np.sin(2 * np.pi * f * t) + 0.35 * np.sin(4 * np.pi * f * t) + 0.12 * np.sin(6 * np.pi * f * t)
    s = np.tanh(s * 1.3)
    e = np.exp(-t * 2.2) * env_adsr(len(t), 0.008, 0.06)
    return s * e * amp * 0.5
def kick(amp=1.0):
    t = tt(0.5); ph = 2 * np.pi * (46 * t + 115 / 28 * (1 - np.exp(-t * 28)))
    s = np.sin(ph) * np.exp(-t * 7.5); s[:24] *= np.linspace(0, 1, 24)
    click = rng.standard_normal(len(t)) * np.exp(-t * 400) * 0.25
    return (s + click) * amp
def noise_hit(d, decay, lo, hi, amp=1.0):
    n = rng.standard_normal(int(d * SR))
    n = fft_filter(n, lambda f: hp(f, lo, 3) * lp(f, hi, 3))
    return n * np.exp(-tt(d) * decay) * amp
def lead(m, d, amp=1.0):
    t = tt(d + 0.6); f = mtof(m)
    vib = 1 + 0.004 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t / 0.5, 0, 1)
    ph = 2 * np.pi * np.cumsum(f * vib) / SR
    s = np.sin(ph) + 0.33 * np.sin(2 * ph) + 0.15 * np.sin(3 * ph) + 0.06 * np.sin(5 * ph)
    return s * env_adsr(len(t), 0.06, 0.6) * amp * 0.22
def riser(d, amp=1.0, f0=300, f1=9000):
    n = rng.standard_normal((2, int(d * SR))); t = tt(d); out = np.zeros_like(n)
    K = 6
    for k in range(K):  # crossfade between static band-passes to fake a sweep
        fc = f0 * (f1 / f0) ** (k / (K - 1))
        b = fft_filter(n, lambda f: hp(f, fc * 0.6, 2) * lp(f, fc * 1.4, 2))
        w = np.clip(1 - np.abs(t / d * (K - 1) - k), 0, 1)
        out += b * w
    return out * (t / d) ** 2.2 * amp

# ---------- harmony
CH = {  # pad voicing, bass root, arp tones
    'Dm': ([50, 57, 62, 65, 69, 76], 38, [62, 69, 74, 77, 76, 81, 77, 74]),
    'Bb': ([46, 53, 62, 65, 69, 74], 34, [58, 65, 70, 74, 77, 81, 77, 74]),
    'F':  ([53, 60, 65, 69, 72, 79], 41, [65, 72, 77, 81, 79, 84, 81, 77]),
    'C':  ([48, 55, 64, 67, 72, 74], 36, [60, 67, 72, 76, 74, 79, 76, 72]),
    'D':  ([50, 57, 62, 66, 69, 76], 38, [62, 69, 74, 78, 81, 86, 81, 78]),
}
PROG = ['Dm', 'Bb', 'F', 'C']
def chord_at(bar): return PROG[(bar - 3) % 4]

dry = buf(); wet = buf(); drums = buf(); padb = buf()

# --- 0..9 s: the void
t = tt(9.2)
drone = (np.sin(2 * np.pi * mtof(26) * t) * 0.5 + np.sin(2 * np.pi * mtof(38) * t) * 0.22 + 0.06 * np.sin(2 * np.pi * mtof(45) * t))
drone *= np.clip(t / 5, 0, 1) ** 1.5 * (1 - np.clip((t - 8.2) / 0.25, 0, 1)) * 0.5
add(dry, drone, 0.0)
for tb, m, a in ((2.6, 74, 0.9), (4.1, 81, 0.6), (5.6, 77, 0.7), (6.7, 86, 0.45), (7.45, 74, 0.5)):
    add(wet, bell(m, 4, a), tb, pan=rng.uniform(-0.5, 0.5))
    add(dry, bell(m, 4, a * 0.4), tb)
r = riser(3.2, 0.10, 200, 7000) * (1 - np.clip((tt(3.2) - 3.05) / 0.12, 0, 1))
wet[:, int(5.1 * SR):int(5.1 * SR) + r.shape[1]] += r * 0.8; dry[:, int(5.1 * SR):int(5.1 * SR) + r.shape[1]] += r * 0.5

# --- impacts
def impact(t0, amp=1.0):
    t = tt(4.0)
    sub = np.sin(2 * np.pi * (30 * t + 40 / 3 * (1 - np.exp(-t * 3)))) * np.exp(-t * 1.5)
    add(dry, np.tanh(sub * 1.5) * 0.85 * amp, t0)
    nb = noise_hit(3.0, 2.4, 30, 2500, 0.5 * amp)
    add(dry, nb, t0, -0.2); add(wet, noise_hit(3.0, 3.0, 200, 9000, 0.35 * amp), t0, 0.2)
impact(9.0, 1.0); impact(57.0, 0.9); impact(24.0, 0.45); impact(80.4, 0.4)

# --- pads through the whole piece (bar 3 .. 26), level automation below
for bar in range(3, 27):
    name = chord_at(bar); notes = CH[name][0]; t0 = bar * BAR
    if bar >= 26: notes = CH['Dm'][0]
    br = 1.0 if (9 <= t0 < 21 or 57 <= t0 < 72) else 0.6
    for i, m in enumerate(notes):
        add(padb, pad(m, BAR, br), t0 - 0.35, pan=(i / 5 - 0.5) * 1.3, gain=0.8 if i else 1.0)
# final D major (picardy) under the title
for i, m in enumerate(CH['D'][0]):
    add(padb, pad(m, 5.5, 0.7, a=1.6, r=3.0), 80.4 - 0.3, pan=(i / 5 - 0.5) * 1.3)
add(wet, bell(74, 5, 0.9), 80.4); add(wet, bell(78, 5, 0.6), 81.15, 0.3); add(wet, bell(81, 5, 0.55), 81.9, -0.3); add(wet, bell(86, 6, 0.5), 83.4, 0.1)
add(dry, bell(74, 5, 0.3), 80.4)

# --- sunrise swell (24 s)
r = riser(2.9, 0.07, 400, 10000); i0 = int(21.1 * SR); wet[:, i0:i0 + r.shape[1]] += r
for m, d in ((81, 0.0), (77, 0.375), (84, 0.75), (89, 1.5)): add(wet, bell(m, 5, 0.8), 24.0 + d, pan=rng.uniform(-.6, .6))
# sparse bells in the nebula / planet sections
for bar in range(3, 10):
    arp = CH[chord_at(bar)][2]; t0 = bar * BAR
    for k, st in enumerate((0, 1.5, 2.25) if bar < 7 else (0.75, 2.25)):
        add(wet, bell(arp[(k * 3 + bar) % 8] + (12 if k == 1 else 0), 3.5, 0.55), t0 + st, pan=rng.uniform(-.7, .7))

# --- arpeggio: enters with the sea (bar 10), brightens in the city
for bar in range(10, 24):
    arp = CH[chord_at(bar)][2]; t0 = bar * BAR
    city = bar >= 19; mount = 15 <= bar < 19
    steps = 16 if city else 8
    for s in range(steps):
        tn = t0 + s * (BAR / steps)
        m = arp[s % 8] + (12 if city and s % 4 == 2 else 0)
        vel = (1.0 if s % (steps // 4) == 0 else 0.62) * (0.5 + 0.5 * min(1, (bar - 10) / 2 + 0.3))
        sig = pluck(m, 0.9, vel * (0.85 if city else 1.0), 1.0 if city else 0.55 + 0.2 * mount)
        pan = 0.55 * (1 if s % 2 else -1)
        add(dry, sig, tn, pan, 0.55); add(wet, sig, tn, -pan, 0.5)
        add(wet, sig, tn + 0.5625, -pan, 0.28); add(wet, sig, tn + 1.125, pan, 0.14)   # dotted-eighth echoes

# --- bass
for bar in range(10, 24):
    root = CH[chord_at(bar)][1]; t0 = bar * BAR
    if bar < 15:
        add(dry, bassn(root, 2.8, 0.8) * env_adsr(int(2.8 * SR), 0.05, 1.2), t0)
    else:
        for s in range(8):
            m = root + (12 if s in (3, 7) and bar >= 19 else 0)
            add(dry, bassn(m, 0.36, 1.0 if s % 2 == 0 else 0.75), t0 + s * 0.375)

# --- drums
kicks = []
for bar in range(12, 24):
    t0 = bar * BAR
    if bar < 15: pat = [0, 2]                      # soft pulse on the sea
    elif bar < 19: pat = [0, 1.5, 2, 3] if bar % 2 else [0, 2, 3.5]
    else: pat = [0, 1, 2, 3]
    for b in pat:
        tk = t0 + b * BEAT; kicks.append(tk)
        add(drums, kick(0.55 if bar < 15 else 0.9), tk)
    if bar >= 15:
        for b in (1, 3):                           # back-beat
            sn = noise_hit(0.5, 16, 900, 6000, 0.30 if bar < 19 else 0.42) + 0.25 * np.sin(2 * np.pi * 185 * tt(0.5)) * np.exp(-tt(0.5) * 22)
            add(drums, sn, t0 + b * BEAT, 0.05); add(wet, sn, t0 + b * BEAT, -0.1, 0.35)
        steps = 16 if bar >= 19 else 8
        for s in range(steps):
            a = (0.16 if s % (steps // 4) == 0 else 0.09) * (1.5 if (steps == 16 and s % 4 == 2) else 1)
            add(drums, noise_hit(0.12, 55 if s % 4 != 2 else 28, 7000, 16000, a), t0 + s * BAR / steps, 0.35 * (1 if s % 2 else -1))
    if bar in (14, 18):                            # tom/noise fill into the next section
        for q in range(6):
            add(drums, kick(0.35 + 0.08 * q) * 0.8, t0 + 1.5 + q * 0.25)
for t0, d in ((42.0, 3.0), (54.0, 3.0), (69.6, 2.4)):
    r = riser(d, 0.09, 500, 12000); i0 = int(t0 * SR); wet[:, i0:i0 + r.shape[1]] += r; dry[:, i0:i0 + r.shape[1]] += r * 0.4

# --- lead melody over the city (two passes of the progression, second an octave figure)
MEL = {'Dm': [(0, 69, 1.5), (1.5, 74, 1.5), (3, 77, .5), (3.5, 76, .5)],
       'Bb': [(0, 74, 1.5), (1.5, 77, 1.5), (3, 81, .5), (3.5, 79, .5)],
       'F':  [(0, 72, 1.5), (1.5, 77, 1.5), (3, 81, .5), (3.5, 79, .5)],
       'C':  [(0, 76, 1.5), (1.5, 79, 1.0), (2.5, 76, .75), (3.25, 74, .75)]}
for bar in range(19, 24):
    for b, m, d in MEL[chord_at(bar)]:
        sig = lead(m + (12 if bar >= 23 else 0), d * BEAT, 1.0)
        add(dry, sig, bar * BAR + b * BEAT, 0.0, 0.7); add(wet, sig, bar * BAR + b * BEAT, 0.0, 0.8)
# a quieter pre-echo of the theme over the mountains
for bar in range(17, 19):
    for b, m, d in MEL[chord_at(bar)]:
        add(wet, lead(m, d * BEAT, 0.55), bar * BAR + b * BEAT)

# ---------- automation and mix
T = np.arange(dry.shape[1]) / SR
def curve(points):
    xs, ys = zip(*points); return np.interp(T, xs, ys)
pad_lvl = curve([(0, 0), (8.9, 0), (9.0, 1.0), (20, 0.8), (22, 0.32), (23.9, 0.36), (24.1, 0.8), (30, 0.6), (45, 0.8), (57, 1.0), (72, 0.95), (74, 0.6), (80, 0.5), (81, 0.8), (85, 0.5), (88, 0.0)])
duck = np.ones_like(T)
for tk in kicks:
    i = int(tk * SR); n = int(0.4 * SR)
    duck[i:i + n] = np.minimum(duck[i:i + n], 1 - 0.45 * np.exp(-np.arange(n) / SR * 9))
padb *= pad_lvl * duck
padb = fft_filter(padb, lambda f: hp(f, 90, 2) * lp(f, 6500, 2))
drums = fft_filter(drums, lambda f: hp(f, 28, 2))

# reverb: decaying stereo noise convolved in the frequency domain
def reverb(x, secs=4.2, damp=6000):
    n = int(secs * SR); t = np.arange(n) / SR
    ir = rng.standard_normal((2, n)) * np.exp(-t * 6.9 / secs) * np.clip(t / 0.012, 0, 1)
    ir = fft_filter(ir, lambda f: lp(f, damp, 1) * hp(f, 180, 1)); ir /= np.sqrt((ir ** 2).sum(axis=1, keepdims=True))
    L = x.shape[1] + n; nf = 1 << (L - 1).bit_length()
    y = np.fft.irfft(np.fft.rfft(x, nf) * np.fft.rfft(ir, nf), nf)[:, :x.shape[1]]
    return y
send = wet + 0.55 * padb + 0.12 * drums + 0.25 * dry
rv = reverb(send)
mix = dry * 0.9 + padb * 0.9 + drums * 0.8 + wet * 0.35 + rv * 0.5
# the held breath before the bang
gate = np.ones_like(T); i0, i1 = int(8.3 * SR), int(9.0 * SR)
gate[i0:i1] = np.linspace(1, 0.05, i1 - i0) ** 2
mix *= gate
mix = mix[:, :N]
fade = np.ones(N); nf = int(3.0 * SR); fade[-nf:] = np.linspace(1, 0, nf) ** 1.5; fade[:int(0.5 * SR)] = np.linspace(0, 1, int(0.5 * SR))
mix *= fade
# master tone: clear some low-mid mud, open the top
mix = fft_filter(mix, lambda f: hp(f, 24, 2) * (1 - 0.32 * np.exp(-(np.log2((f + 1) / 320)) ** 2 / 0.9)) * (1 + 0.9 * (1 - lp(f, 4500, 1))))
mix /= np.abs(mix).max() / 1.15           # gentle drive into the soft clipper
mix = np.tanh(mix) ; mix *= 0.89 / np.abs(mix).max()
out = sys.argv[1] if len(sys.argv) > 1 else 'out/soundtrack.wav'
with wave.open(out, 'wb') as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
    w.writeframes((mix.T * 32767).astype('<i2').tobytes())
rms = lambda a, b: 20 * np.log10(np.sqrt((mix[:, int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9)
for a, b, nm in ((0, 8.3, 'void'), (8.4, 9, 'breath'), (9, 21, 'nebula'), (21, 30, 'planet'), (30, 45, 'ocean'), (45, 57, 'mountain'), (57, 72, 'city'), (72, 81, 'pullback'), (81, 88, 'end')):
    print(f'{nm:9s} rms {rms(a, b):6.1f} dBFS')
