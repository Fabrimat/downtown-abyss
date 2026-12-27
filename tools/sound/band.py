"""The town band: plays notes with recorded instruments.

Reads single note recordings of two CC0 libraries (see docs/sound-credits.md), works out the exact pitch of each one and
plays any note by changing the speed of the nearest recording. Both have to be in the folder instruments
here, or in the one DA_INSTRUMENTS points to.
"""
import functools
import glob
import math
import os
import re

import numpy as np

import lib

INST = os.environ.get('DA_INSTRUMENTS', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'instruments'))
OFFICE = os.path.abspath(os.environ.get('DA_EFFECTS', os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../shots/work/fx')))
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
STRUCK = 'VCSL/Idiophones/Struck Idiophones/'
DRUMS = 'VCSL/Membranophones/Struck Membranophones/'

# name: (files, how the note ends in seconds, longest useful length, brightness above 3 kHz in dB)
PITCHED = {
    'tuba': ('VSCO-2-CE/Brass/Tuba/stac/*_v2_rr[12]_*.wav', 0.10, 1.2, 0),
    'tuba-long': ('VSCO-2-CE/Brass/Tuba/sus/*_v2_*.wav', 0.12, 4, 0),
    'bassoon': ('VSCO-2-CE/Woodwinds/Bassoon/stac/*_v2_*.wav', 0.08, 1, 0),
    'bassoon-long': ('VSCO-2-CE/Woodwinds/Bassoon/sus/*_v1_*.wav', 0.12, 4, 0),
    'clarinet': ('VSCO-2-CE/Woodwinds/Clarinet/stac/*_v2_*.wav', 0.07, 1, -2),
    'clarinet-long': ('VSCO-2-CE/Woodwinds/Clarinet/susLong/*_v2_*.wav', 0.10, 5, -2),
    'horn': ('VSCO-2-CE/Brass/F Horn/stac/*_v1_rr1*.wav', 0.10, 1.2, 0),
    'mute': ('VSCO-2-CE/Brass/Trumpet/straightM-sus/*_v1_*.wav', 0.07, 4, -5),
    'viola': ('VSCO-2-CE/Strings/Viola Section/pizz/*_v1_*.wav', 0.20, 1.5, -2),
    'violin': ('VSCO-2-CE/Strings/Violin Section/Pizz/*_v1_*.wav', 0.20, 1.5, -3),
    'cello': ('VSCO-2-CE/Strings/Cello Section/pizzT/*_v1_RR1.wav', 0.25, 1.8, 0),
    'bass': ('VSCO-2-CE/Strings/Solo Contrabass/Pizz/*_v1_rr1.wav', 0.20, 1.8, 0),
    'tremolo': ('VSCO-2-CE/Strings/Cello Section/trem/*_v1_*.wav', 0.25, 5, -4),
    'glock': (STRUCK + 'Glockenspiel/glock_medium_*.wav', 0.5, 2.0, -6),
    'marimba': (STRUCK + 'Marimba/*_med_*.wav', 0.3, 2.0, 0),
    'vibes': (STRUCK + 'Vibraphone/Soft Mallets/*_v1_*.wav', 0.5, 3.5, -3),
    'chimes': (STRUCK + 'Hand Chimes/*.wav', 0.6, 3.5, -4),
}

# name: (files, longest length)
UNPITCHED = {
    'bass-drum': (DRUMS + 'Bass Drum 1/BDrumNew_hit_v3_*.wav', 0.7),
    'snare': (DRUMS + 'Snare Drum, Modern 1/Snare2_HitSN_v5_*.wav', 0.3),
    'snare-soft': (DRUMS + 'Snare Drum, Modern 1/Snare2_HitSN_v3_*.wav', 0.25),
    'snare-roll': (DRUMS + 'Snare Drum, Modern 1/Snare2_rollSN_v2_*.wav', 2.4),
    'frame': (DRUMS + 'Frame Drum/HDrumL_HitMuted_v2_*.wav', 0.6),
    'woodblock': (STRUCK + 'Woodblock/wood_click_pp_*.wav', 0.2),
    'triangle': (STRUCK + 'Triangles/Triangle3_HitM_v1_*.wav', 0.8),
    'cymbal': (STRUCK + 'Suspended Cymbal 1/susCymb1_hit_pp1.wav', 1.8),
    # Office machines, prepared by effects.py.
    'type': (os.path.join(OFFICE, 'type-*.wav'), 0.25),
    'ding': (os.path.join(OFFICE, 'ding-*.wav'), 1.6),
    'stamp': (os.path.join(OFFICE, 'stamp-*.wav'), 0.4),
}


def midi(name):
    """'C#4' to 61, with middle C as C4."""
    m = re.fullmatch(r'([A-G])([#b]*)(-?\d)', name)
    if not m:
        raise ValueError(name)
    return NAMES[m[1]] + m[2].count('#') - m[2].count('b') + 12 * (int(m[3]) + 1)


def hz(m):
    return 440 * 2 ** ((m - 69) / 12)


def pitch(x, near, octave=None, sr=lib.SR):
    """Exact pitch in semitones: the octave from the waveform repeating itself (unless known), the cents from the partials."""
    a = int(0.06 * sr)
    seg = x[a: a + int(0.35 * sr)]
    if len(seg) < 8000:
        seg = x[: int(0.4 * sr)]
    seg = seg - seg.mean()
    n = 1 << 17
    spec = np.abs(np.fft.rfft(seg * np.hanning(len(seg)), n))
    ac = np.fft.irfft(np.abs(np.fft.rfft(seg, n)) ** 2)
    best = []
    for k in (-1, 0, 1, 2) if octave is None else (octave,):
        m = near + 12 * k
        if octave is None and not 20 <= m <= 110:
            continue
        lag = sr / hz(m)
        lo, hi = int(lag * 0.955), int(lag * 1.045) + 2
        best.append((float(ac[lo:hi].max() / ac[0]), m))
    top = max(b for b, _ in best)
    # The shortest period that repeats nearly as well as the best one is the real one.
    m = max(m for b, m in best if b > top * 0.93)
    est = []
    for h in range(1, 6):
        f = hz(m) * h
        i0, i1 = int(f * 0.965 * n / sr), int(f * 1.035 * n / sr) + 1
        if i1 >= len(spec):
            break
        i = i0 + int(np.argmax(spec[i0:i1]))
        a_, b_, c_ = np.log(spec[i - 1: i + 2] + 1e-12)
        i = i + 0.5 * (a_ - c_) / (a_ - 2 * b_ + c_ - 1e-12)
        est.append((12 * math.log2(i * sr / n / h / 440) + 69, spec[int(i)]))
    # Struck bars have partials that are no multiples: only trust what agrees with the first.
    lead = max(est[:2], key=lambda e: e[1])[0] if est[0][1] < 0.1 * max(e[1] for e in est) else est[0][0]
    good = [(e, w) for e, w in est if abs(e - lead) < 0.2]
    return sum(e * w for e, w in good) / sum(w for _, w in good)


@functools.lru_cache(maxsize=None)
def pitched(name):
    pattern, release, longest, bright = PITCHED[name]
    files = sorted(glob.glob(os.path.join(INST, pattern)))
    if not files:
        raise FileNotFoundError(pattern)
    out, takes, guess, late = {}, [], [], []
    for f in files:
        x = lib.read(f)
        env = lib.envelope(x, 0.005)
        on = int(np.argmax(env > env.max() * 0.08))
        x = x[max(0, on - 96): on + int((longest + 0.4) * lib.SR)]
        m = re.findall(r'(?:^|[_ ])([A-G]#?\d)(?=[_.])', os.path.basename(f))
        near = midi(m[0])
        start = lib.envelope(x[: int(0.25 * lib.SR)], 0.01)
        late.append(np.argmax(start > start.max() * 0.5) / lib.SR)
        guess.append(round((pitch(x, near) - near) / 12))
        if bright:
            x = lib.shelf(x, 3000, bright)
        # One loudness for the whole instrument, so a scale is even; the ear is less sensitive low down.
        x = x * lib.amp(-24 - lib.loudest(x[: int(0.6 * lib.SR)], 0.2))
        takes.append((x, near))
    # Libraries count octaves differently, but each instrument does so in one way: the majority is right.
    octave = max(set(guess), key=guess.count)
    for x, near in takes:
        out.setdefault(round(pitch(x, near, octave), 2), []).append(x)
    # How long the player needs to speak: notes are started that much earlier.
    return sorted(out.items()), release, longest, min(0.06, float(np.median(late)))


@functools.lru_cache(maxsize=None)
def unpitched(name):
    pattern, longest = UNPITCHED[name]
    takes = []
    for f in sorted(glob.glob(os.path.join(INST, pattern))):
        x = lib.read(f)
        env = lib.envelope(x, 0.003)
        on = int(np.argmax(env > env.max() * 0.1))
        x = lib.fade(x[max(0, on - 96): on + int(longest * lib.SR)], 0.001, longest * 0.4)
        takes.append(x * lib.amp(-24 - lib.loudest(x, 0.2)))
    if not takes:
        print('missing instrument:', name, flush=True)
        return [np.zeros(480)]
    return takes


def note(name, m, seconds, take=0):
    """One note. `m` is a midi number, `seconds` how long it is held."""
    zones, release, longest, _ = pitched(name)
    p, takes = min(zones, key=lambda z: abs(z[0] - m))
    x = takes[take % len(takes)]
    x = lib.speed(x, 2 ** ((m - p) / 12))
    n = int((min(seconds, longest) + release) * lib.SR)
    return lib.fade(x[:n], 0.002, min(release, len(x[:n]) / lib.SR * 0.6))


def hit(name, take=0, rate=1.0):
    takes = unpitched(name)
    return lib.speed(takes[take % len(takes)], rate)


if __name__ == '__main__':
    out = {}
    for k in PITCHED:
        zones, _, _, late = pitched(k)
        ps = [p for p, _ in zones]
        off = [abs(p - round(p)) * 100 for p in ps]
        print(f'{k:15} {len(ps):3} notes from {min(ps):6.2f} to {max(ps):6.2f}, largest gap {max(np.diff(ps)) if len(ps) > 1 else 0:4.1f}, off tune by up to {max(off):3.0f} cents before correction, speaks after {late * 1000:.0f} ms')
        out[k] = ps
    for k in UNPITCHED:
        print(k, len(unpitched(k)), end='; ')
