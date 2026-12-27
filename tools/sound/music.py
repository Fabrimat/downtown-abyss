"""Renders the piece in scores.py, layer by layer, as loops without a seam.

usage: music.py OUT

Every note that rings past the last bar is added to the first one, and so is the room, so the end runs into the beginning
as if the band had never stopped. Also reads the score for notes that rub against each other.
"""
import json
import sys

import numpy as np

import band
import lib
from scores import LAYERS, PIECE

# Loudness each layer is brought to, in LUFS over the whole loop.
LEVEL = {'base': -27.0, 'calm': -24.5, 'size': -27.5, 'danger': -26.0, 'night': -27.5}
# Corner of the high pass: every layer leaves the lowest part to the one that needs it.
CUT = {'base': 45, 'calm': 110, 'size': 38, 'danger': 80, 'night': 90}


def render(piece):
    n = piece.samples
    out = {}
    for li, layer in enumerate(LAYERS):
        rng = np.random.default_rng(100 + li)
        y = np.zeros(n)
        for i, k in enumerate(x for x in piece.notes if x.layer == layer):
            at = int(piece.seconds(k.at))
            held = (piece.seconds(k.at + k.length) - at) / lib.SR
            if k.pitch is None:
                x = band.hit(k.inst, i + int(rng.integers(3)), 2 ** (rng.uniform(-0.4, 0.4) / 12))
            else:
                x = band.note(k.inst, k.pitch, held, int(rng.integers(4)))
                at -= int(band.pitched(k.inst)[3] * lib.SR)
            # Nobody plays like a clock: a few milliseconds and half a decibel either way.
            at += int(rng.normal(0, 0.0035) * lib.SR)
            x = x * lib.amp(k.gain + rng.normal(0, 0.6))
            add(y, x, at % n)
        y = circular(y, CUT[layer])
        y = lib.room(y, 0.5, 0.16, seed=11 + li, circular=True)
        y *= lib.amp(LEVEL[layer] - loop_lufs(y))
        out[layer] = tame(y)
    return out


def add(y, x, at):
    first = min(len(x), len(y) - at)
    y[at: at + first] += x[:first]
    y[: len(x) - first] += x[first:]


def circular(y, lo):
    """High pass for a loop: filters three turns and keeps the middle one."""
    k = len(y)
    pad = lib.SR
    z = np.concatenate([y[-pad:], y, y[:pad]])
    return lib.band(z, lo, 11000)[pad: pad + k]


def loop_lufs(y):
    return lib.lufs(np.concatenate([y, y[: lib.SR]]))


def tame(y):
    """Takes down single notes that stick out, over the seam too."""
    pad = lib.SR
    z = np.concatenate([y[-pad:], y, y[:pad]])
    z = lib.compress(z, -21, 2.2, 0.008, 0.15)
    z = lib.limit(z, -6)
    return z[pad: pad + len(y)]


def rubs(piece, layers=LAYERS):
    """Pairs of notes that sound together and lie a semitone, major seventh or minor ninth apart. Drums have no pitch here."""
    ns = [k for k in piece.notes if k.pitch is not None and k.layer in layers]
    spans = [(piece.seconds(k.at) / lib.SR, piece.seconds(k.at + k.length) / lib.SR, k) for k in ns]
    spans.sort(key=lambda s: s[0])
    total, bad, found = 0.0, 0.0, {}
    for i, (a0, a1, a) in enumerate(spans):
        for b0, b1, b in spans[i + 1:]:
            if b0 >= a1:
                break
            over = min(a1, b1) - b0
            if over <= 0.02:
                continue
            total += over
            d = abs(a.pitch - b.pitch)
            if d in (1, 11, 13):
                bad += over
                if over > 0.3:
                    bar = int(b.at // piece.unit) + 1
                    found.setdefault((bar, a.layer, b.layer, d), over)
    return bad / total, found


def outside(piece):
    """Part of the sounding time of the tune spent on notes that are not in the chord, and how long the longest of them is."""
    out = all_ = longest = 0.0
    for k in piece.notes:
        if k.layer != 'calm' or k.pitch is None:
            continue
        s = (piece.seconds(k.at + k.length) - piece.seconds(k.at)) / lib.SR
        root, notes = piece.chord(int(k.at // piece.unit), k.at % piece.unit)
        all_ += s
        if (k.pitch - root) % 12 not in {(n - root) % 12 for n in notes} | {0}:
            out += s
            longest = max(longest, s)
    return out / all_, longest


def main():
    folder = sys.argv[1]
    p = PIECE()
    layers = render(p)
    info = dict(title=p.title, about=p.about, bpm=60 * lib.SR / p.beat, bars=p.bars, seconds=p.samples / lib.SR, samples=p.samples)
    json.dump(info, open(f'{folder}/music.json', 'w'), indent=1)
    print(f'\n{p.title}: {info["bpm"]:.0f} bpm, {p.bars} bars, {info["seconds"]:.2f} s, {len(p.notes)} notes')
    rows = []
    for k, y in layers.items():
        assert len(y) == p.samples
        lib.write(f'{folder}/music-{k}.wav', y)
        s, jump = lib.seam(y)
        rows.append(lib.report(k, y))
        print(f'  {k:7} {loop_lufs(y):6.1f} LUFS, peak {lib.true_peak(y):5.1f} dBTP, seam {s:4.2f} of its surroundings, step {jump:4.0f} dB, clicks {lib.clicks(y)}, phone {lib.lufs(lib.phone(y)):6.1f} LUFS')
    lib.table(rows)
    for name, use in (('all layers', LAYERS), ('calm day', ('base', 'calm')), ('night', ('base', 'night')), ('large', ('base', 'calm', 'size')), ('danger', ('base', 'size', 'danger'))):
        part, found = rubs(p, use)
        print(f'  {name:10} {part * 100:4.1f}% of note pairs rub; longer than 0.3 s: ' + (', '.join(f'bar {b} {x}/{y} {d} ({o:.2f} s)' for (b, x, y, d), o in list(found.items())[:12]) or 'none'))
    o, l = outside(p)
    print(f'  tune: {o * 100:.0f}% of the time off the chord, longest {l:.2f} s')
    for name, use in (('calm day', ('base', 'calm')), ('all', LAYERS)):
        m = sum(layers[k] for k in use)
        print(f'  mix {name}: {loop_lufs(m):.1f} LUFS, peak {lib.true_peak(m):.1f} dBTP')


main()
