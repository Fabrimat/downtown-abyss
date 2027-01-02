"""Cuts, layers and levels every effect and every ambience loop.

usage: effects.py OUT [name...]

Each entry below names a sound, how many takes it has and what they are made of. Numbers of six digits are clips listed in
sources.json, read from the folder clips here or from DA_CLIPS; the instruments are those of band.py. Everything leaves here at the same loudness, so that how loud a sound is
in the game is decided in one place only (src/audio/cues.ts).
"""
import functools
import glob
import json
import os
import sys

import numpy as np

import band
import lib

CLIPS = os.environ.get('DA_CLIPS', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clips'))
SR = lib.SR
LOUD = -20.0
MAKE = {}
used = set()


def cue(name, kind='recorded', loop=False, loud=LOUD):
    def wrap(f):
        MAKE[name] = (f, kind, loop, loud)
        return f

    return wrap


# Reading


@functools.lru_cache(maxsize=40)
def raw(k):
    x = lib.read(f'{CLIPS}/{k}.wav')
    return x - x.mean()


def cut(k, start=0.0, length=None, rate=1.0, lo=60, hi=None, out=0.06, into=0.003):
    """A piece of a clip, levelled to a common loudness, so gains in the recipes compare like with like."""
    used.add(str(k))
    x = raw(k)
    a = int(max(0, start) * SR)
    x = x[a: a + int(length * SR)] if length else x[a:]
    x = lib.fade(x, into, min(out, len(x) / SR * 0.5))
    x = lib.speed(x, rate)
    x = lib.band(np.pad(x, (0, 480)), lo, hi)
    return x * lib.amp(-20 - lib.loudest(x))


@functools.lru_cache(maxsize=40)
def _sample(pattern):
    f = sorted(glob.glob(os.path.join(band.INST, 'VCSL', pattern)))
    if not f:
        raise FileNotFoundError(pattern)
    return lib.read(f[0])


def lab(pattern, length, rate=1.0, start=0.0, lo=60, hi=None, out=0.1):
    """The same for an unpitched instrument."""
    x = lib.trim(_sample(pattern))
    x = x[int(start * SR): int((start + length) * SR)]
    x = lib.band(np.pad(lib.speed(lib.fade(x, 0.002, min(out, length * 0.5)), rate), (0, 480)), lo, hi)
    return x * lib.amp(-20 - lib.loudest(x))


def play(*notes, wet=0.12):
    """A phrase for the band: (instrument, note or None, start, length, gain)."""
    parts = []
    for i, (inst, n, at, length, g) in enumerate(notes):
        x = band.hit(inst, i) if n is None else band.note(inst, band.midi(n), length, i)
        early = 0 if n is None else band.pitched(inst)[3]
        parts.append((x, max(0, at + 0.06 - early), g + 4))
    y = lib.room(lib.mix(*parts), 0.45, wet)
    return y[int(0.03 * SR):]


def thump(rate=1.0, take=0, hi=2500):
    """The weight under large things. Reaches up far enough to be felt on a phone."""
    return cut(400997, (0.21, 3.07, 6.02, 8.77, 11.07)[take % 5], 0.8, rate, 45, hi, 0.4)


def glide(x, start, end):
    """Tape that slows down or speeds up on the way."""
    n = len(x)
    r = np.geomspace(start, end, n)
    pos = np.cumsum(r)
    pos = pos[pos < n - 2]
    return np.interp(pos, np.arange(n), x)


def bend(x, hi, db_):
    return lib.shelf(x, hi, db_)


mix = lib.mix

# Swallowing, first part: the throat.

POPS = (0.68, 2.08, 3.46, 5.43, 8.87, 11.85)
GULPS = (0.10, 0.92, 1.89, 2.79, 3.74, 4.76, 5.69)


@cue('eat-s')
def eat_s():
    return [mix((cut(434143, POPS[i] - 0.004, 0.2, r, 700), 0, 0), (cut(166317, 0.19, 0.16, r * 0.9, 700), 0.03, -9)) for i, r in ((0, 2.1), (1, 1.95), (2, 2.0), (4, 2.15))]


@cue('eat-m')
def eat_m():
    return [mix((cut(434143, POPS[i] - 0.004, 0.24, r * 0.9, 330, 1500), 0, 0), (thump(1.5, t, 700), 0.01, -9), (cut(166320, 0.27, 0.17, 0.5, 200, 1500), 0.05, -11)) for i, r, t in ((0, 1.0, 0), (3, 0.94, 1), (4, 1.05, 2))]


@cue('eat-l')
def eat_l():
    return [mix((cut(434143, POPS[i] - 0.004, 0.3, r, 260, 1500), 0, 1), (thump(1.0, t, 900), 0.015, -7), (cut(418853, GULPS[g], 0.34, 0.45, 220, 800), 0.09, -2)) for i, r, t, g in ((1, 0.62, 0, 4), (2, 0.56, 1, 6), (5, 0.6, 4, 2))]


# Swallowing, second part: what it was made of.


@cue('metal-s')
def metal_s():
    return [cut(398988, 0, 0.13, 0.95, 150, 9000), cut(398984, 0, 0.45, 0.95, 150, 9000), cut(398983, 0, 0.27, 0.9, 150, 9000), cut(398982, 0, 0.25, 0.9, 150, 9000)]


@cue('metal-m')
def metal_m():
    return [mix((bend(cut(340494, a, 0.34, 0.82, 90, 8000, 0.2), 4000, -5), 0, 0), (bend(cut(340493, b, 0.5, 0.8, 90, 7000, 0.3), 3000, -5), 0.03, -5), (cut(398984, 0.0, 0.4, 0.7, 200, 6000), 0.08, -9))
            for a, b in ((0.10, 0.80), (0.48, 1.99), (0.82, 3.69))]


@cue('metal-l')
def metal_l():
    return [mix((cut(48980, 0.02, 1.05, r, 50, 6000, 0.5), 0, 0), (cut(340496, a, 0.55, 0.6, 60, 5000, 0.3), 0.12, -4), (cut(386213, 0, 0.5, 0.75, 120, 6000), 0.3, -8), (thump(0.85, t), 0, -3))
            for r, a, t in ((0.78, 0.51, 0), (0.70, 2.19, 3))]


@cue('wood-s')
def wood_s():
    return [mix((cut(k, 0, 0.18, r, 120), 0, 0), (cut(164472, 0.15, 0.13, q, 250, 9000), 0.012, -7)) for k, r, q in ((406273, 1.1, 1.3), (406277, 1.0, 1.15), (406271, 1.1, 1.4))]


@cue('wood-m')
def wood_m():
    return [mix((cut(386222, a, 0.6, 0.78, 90, 8000, 0.25), 0, 0), (cut(400653, b, 0.35, 0.75, 200, 7000), 0.07, -7)) for a, b in ((0.39, 5.82), (2.99, 8.40), (8.92, 10.08))]


@cue('wood-l')
def wood_l():
    return [mix((cut(386222, a, 0.7, 0.62, 60, 7000, 0.35), 0, 0), (cut(400653, b, 0.75, 0.62, 150, 6000, 0.3), 0.1, -5), (thump(0.9, t), 0.02, -2)) for a, b, t in ((5.98, 5.38, 1), (14.99, 9.78, 2))]


@cue('glass-s')
def glass_s():
    return [bend(x, 4000, -6) for x in (cut(401619, 0.06, 0.4, 0.78, 300, 7000, 0.2), cut(378285, 1.235, 0.5, 1.0, 300, 9000, 0.25), cut(401619, 1.38, 0.45, 0.82, 300, 7000, 0.2))]


@cue('glass-m')
def glass_m():
    return [bend(mix((cut(389793, a, 0.45, 0.85, 150, 9000, 0.2), 0, 0), (cut(401619, b, 0.6, 0.8, 300, 8000, 0.3), 0.05, -7)), 5000, -6) for a, b in ((0.76, 0.06), (1.38, 1.38), (0.12, 0.60))]


@cue('glass-l')
def glass_l():
    return [bend(mix((cut(245410, 0, 1.3, r, 80, 5000, 0.7), 0, 0), (cut(389793, a, 0.45, 0.5, 100, 5000, 0.2), 0.02, -3), (thump(0.9, t), 0, -1)), 1500, -7) for r, a, t in ((0.5, 0.76, 0), (0.45, 1.38, 3))]


@cue('stone-s')
def stone_s():
    return [mix((cut(204110, a, 0.22, 1.05, 200, 8000), 0, 0), (cut(389692, h, 0.1, 0.8, 300, 8000), 0, -5)) for a, h in ((1.11, 0.42), (1.57, 0.9), (2.32, 1.4))]


@cue('stone-m')
def stone_m():
    return [mix((cut(204110, a, 0.5, 0.72, 90, 6500, 0.2), 0, 0), (cut(391882, b, 0.26, 0.75, 70, 5000), 0.0, -3)) for a, b in ((0.42, 1.03), (2.5, 3.36), (2.93, 5.41))]


@cue('stone-l')
def stone_l():
    return [mix((cut(386145, 0.02, 0.7, r, 60, 5500, 0.3), 0.04, 0), (cut(204110, a, 0.75, 0.5, 60, 4500, 0.4), 0.22, -3), (thump(0.8, t), 0, 0), (cut(391882, b, 0.55, 0.55, 60, 3500, 0.3), 0.5, -7))
            for r, a, t, b in ((0.55, 0.4, 0, 1.0), (0.5, 2.05, 2, 4.2), (0.6, 2.5, 4, 7.15))]


@cue('leaf-s')
def leaf_s():
    return [bend(x, 5000, -6) for x in (cut(106130, 0.14, 0.36, 1.05, 250, 9000, 0.15), cut(178615, 0.05, 0.42, 1.0, 300, 9000, 0.15), cut(347557, 4.0, 0.34, 1.0, 300, 9000, 0.15, 0.04))]


@cue('leaf-m')
def leaf_m():
    return [bend(mix((cut(106130, a, 0.7, r, 150, 8000, 0.3), 0, 0), (cut(164472, 0.15, 0.2, 0.8, 200, 7000), 0.06, -2)), 4500, -6) for a, r in ((0.08, 0.8), (0.2, 0.7))]


@cue('leaf-l')
def leaf_l():
    return [bend(mix((cut(106130, 0.05, 1.0, r, 100, 7000, 0.4), 0.1, 0), (cut(400653, a, 0.6, 0.55, 120, 6000, 0.3), 0, -1), (cut(164472, 0.15, 0.25, 0.55, 100, 5000), 0.02, 0), (thump(1.0, t), 0.1, -5)), 4000, -6)
            for r, a, t in ((0.6, 5.80, 1), (0.55, 8.38, 3))]


@cue('soft-s')
def soft_s():
    return [bend(mix((cut(426815, a, 0.3, 0.85, 250, 7000, 0.15, 0.02), 0, 0), (cut(389665, 0.53, 0.25, 1.3, 80, 3000), 0.02, -3)), 4000, -5) for a in (0.8, 1.9, 2.8)]


@cue('water-s')
def water_s():
    return [cut(164595, 0.90, 0.4, 1.1, 150, 9000, 0.2), cut(398038, 0.03, 0.4, 1.1, 150, 9000, 0.2), cut(406757, 0.03, 0.4, 0.9, 150, 7000, 0.2)]


@cue('water-l')
def water_l():
    return [mix((cut(404829, 0.03, 0.8, 0.7, 80, 7000, 0.4), 0, 0), (cut(417992, a, 1.3, 0.75, 100, 6000, 0.8, 0.1), 0.15, -5), (thump(1.0, t), 0, -6)) for a, t in ((0.3, 1), (0.6, 4))]


@cue('people')
def people():
    return [
        cut(343962, 0.03, 0.5, 1.45, 200, 9000, 0.12), cut(400356, 0.18, 0.8, 1.7, 250, 8000, 0.2), bend(cut(365517, 0.30, 0.34, 1.0, 300, 4500, 0.08), 3000, -8), cut(414213, 0.47, 0.36, 1.25, 200, 8000, 0.1),
        cut(343962, 0.03, 0.8, 1.7, 200, 9000, 0.12), cut(400356, 0.18, 0.9, 1.45, 250, 8000, 0.25), bend(cut(365517, 1.68, 0.36, 0.95, 300, 4500, 0.08), 3000, -8),
    ]


@cue('people-many')
def people_many():
    return [cut(333412, 0.05, 1.3, 1.2, 200, 7000, 0.5), cut(124022, 0.75, 1.3, 1.15, 200, 7000, 0.6), cut(124022, 8.2, 1.2, 1.2, 200, 7000, 0.6)]


@cue('scream')
def scream():
    return [cut(124022, a, 0.9, r, 300, 7000, 0.5, 0.05) for a, r in ((2.0, 1.3), (5.3, 1.25), (11.2, 1.35))]


@cue('bonk')
def bonk():
    return [mix((lab('Idiophones/Struck Idiophones/Woodblock/wood_click_mp.wav', 0.25, r, 0, 200, 6000), 0, 0), (cut(365517, a, 0.3, 1.5, 400, 7000, 0.08), 0.09, -7)) for r, a in ((0.8, 0.30), (0.68, 1.68))]


@cue('gasp')
def gasp():
    # Taken aback, not in pain.
    takes = ((232472, 3.54, 0.42, 0.95), (171942, 3.86, 0.42, 1.0), (232472, 4.58, 0.36, 1.0), (171942, 9.17, 0.44, 1.05), (188209, 0.24, 0.42, 0.92), (232472, 6.72, 0.42, 1.0))
    return [bend(cut(k, a, n, r, 220, 7000, 0.12, 0.01), 3000, -7) for k, a, n, r in takes]


@cue('tumble')
def tumble():
    # Somebody sits down harder than they wanted to.
    return [bend(mix((cut(k, a, 0.36, r, 70, 4500, 0.15), 0, 0), (cut(426815, b, 0.25, 0.9, 250, 5000, 0.12, 0.02), 0.05, -7)), 2500, -5) for k, a, r, b in ((346692, 0.46, 1.0, 0.8), (346693, 0.78, 0.95, 1.9), (346694, 0.46, 1.05, 2.8), (346695, 0.61, 1.0, 1.9))]


@cue('clatter')
def clatter():
    return [bend(cut(k, a, n, r, 250, 8000, 0.12, 0.002), 4000, -6) for k, a, n, r in ((249538, 0.35, 0.42, 1.0), (197472, 0.19, 0.42, 0.9), (249538, 0.35, 0.42, 1.2), (197472, 0.19, 0.42, 0.75))]


@cue('woof')
def woof():
    return [bend(cut(k, a, n, r, 180, 6000, 0.08, 0.005), 3000, -7) for k, a, n, r in ((413544, 0.01, 0.38, 0.9), (400576, 7.83, 0.25, 1.0), (400576, 9.12, 0.95, 1.0), (413544, 0.01, 1.0, 1.0))]


@cue('photo')
def photo():
    return [bend(cut(k, a, n, 1.0, 300, 8000, 0.05, 0.002), 4500, -7) for k, a, n in ((398412, 0.0, 0.3), (403069, 0.0, 0.29), (412543, 0.18, 0.2))]


# The edge of the hole.


@cue('scrape')
def scrape():
    return [bend(mix((cut(340510, 0.1, 0.85, r, 120, 5000, 0.35, 0.08), 0, 0), (cut(204110, a, 0.6, 0.8, 150, 5000, 0.3, 0.05), 0.15, -5)), 3000, -5) for r, a in ((0.6, 0.4), (0.7, 2.0))]


@cue('tip-wood')
def tip_wood():
    return [cut(159645, a, n, r, 100, 6000, 0.2, 0.02) for a, n, r in ((0.58, 0.75, 0.7), (4.18, 0.55, 0.62), (5.26, 0.75, 0.66))]


@cue('tip-metal')
def tip_metal():
    return [bend(cut(399449, a, n, r, 90, 5000, 0.4, 0.03), 2500, -4) for a, n, r in ((0.02, 1.2, 0.85), (0.75, 1.3, 0.72))]


@cue('grow')
def grow():
    return [bend(mix((cut(330247, 0.3, 1.0, r, 150, 5000, 0.4, 0.05), 0, 0), (thump(0.9, t), 0.75 / r * 0.9, -3)), 3000, -6) for r, t in ((1.0, 1), (0.85, 3))]


# Level up, in F like the music.


@cue('level', 'instruments')
def level():
    n = []
    for i, (a, b, c) in enumerate((('C4', 'E4', 'G4'), ('C4', 'E4', 'G4'), ('F4', 'A4', 'C5'))):
        at, long = (0, 0.13, 0.26)[i], (0.09, 0.09, 0.75)[i]
        n += [('mute', a, at, long, -3), ('mute', b, at, long, -2), ('mute', c, at, long, 0), ('tuba', ('C2', 'C2', 'F2')[i], at, long, -1)]
    n += [('glock', 'F6', 0.26, 0.7, -6), ('glock', 'C6', 0.39, 0.6, -9), ('glock', 'A6', 0.52, 0.7, -8), ('bass-drum', None, 0.26, 0.5, -3), ('triangle', None, 0.26, 0.6, -13)]
    return [play(*n)]


# Cards, stamps, paper.


@cue('stamp')
def stamp():
    return [mix((cut(433598, a, 0.07, 0.9, 200, 5000), 0, -9), (cut(386226, 0, 0.4, r, 70, 3500, 0.25), 0.075, 0), (cut(427393, 0.17, 0.25, r * 1.1, 100, 4000), 0.075, -3)) for a, r in ((0.0, 1.0), (0.13, 0.93))]


# The office of the boss. Made from nothing but sine waves and noise, and the same every time.


def bell(note, long, gain=0.0):
    t = np.arange(int(long * SR)) / SR
    f = 440 * 2 ** ((note - 69) / 12)
    x = sum(a * np.sin(2 * np.pi * f * k * t) * np.exp(-t * d) for k, a, d in ((1, 1, 4.5), (2.76, 0.45, 8), (5.4, 0.18, 14), (0.5, 0.25, 5)))
    return lib.fade(x, 0.003, 0.08) * lib.amp(-14 + gain)


def hiss(long, lo, hi, decay, seed, gain=0.0):
    x = np.random.default_rng(seed).standard_normal(int(long * SR))
    x = lib.band(x, lo, hi) * np.exp(-np.arange(len(x)) / SR * decay)
    return lib.fade(x, 0.001, 0.01) * lib.amp(-20 + gain)


def boom(start, end, long, gain=0.0):
    t = np.arange(int(long * SR)) / SR
    f = end + (start - end) * np.exp(-t * 12)
    return lib.fade(np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 6), 0.002, 0.08) * lib.amp(-8 + gain)


@cue('unlock', 'synthesized')
def unlock():
    """Two clicks of a lock, the clunk of its bolt, and four bells going up."""
    lock = [(hiss(0.06, 1500, 7000, 80, 1), 0.0, -2), (hiss(0.08, 900, 5000, 60, 2), 0.11, 0), (boom(260, 110, 0.3), 0.12, -3)]
    return [mix(*lock, *((bell(n, 1.1 if i == 3 else 0.5), 0.3 + i * 0.11, -4 + i) for i, n in enumerate((72, 76, 79, 84))))]


@cue('desk-eaten', 'synthesized')
def desk_eaten():
    """A deep gulp of a blow, paper in the air, three stamps, and a high chord that stays."""
    paper = [(hiss(0.09, 1200, 8000, 35, 10 + i), 0.08 + i * 0.047 + (i * 7 % 5) * 0.011, -4 - i * 0.4) for i in range(22)]
    stamps = [(mix((boom(190, 60, 0.25), 0, 0), (hiss(0.07, 200, 2500, 50, 40 + i), 0, -2)), at, -3) for i, at in enumerate((0.32, 0.5, 0.68))]
    chord = [(bell(n, 1.3), 0.85 + i * 0.03, -1) for i, n in enumerate((65, 69, 72, 77, 81))]
    return [mix((boom(150, 45, 0.7), 0, -5), *paper, *stamps, *chord)]


@cue('cards')
def cards():
    return [bend(cut(412550, 1.42, 0.62, 0.95, 300, 8000, 0.08, 0.03), 5000, -7)]


@cue('paper')
def paper():
    return [bend(x, 5000, -7) for x in (cut(390876, 0.12, 0.3, 0.9, 300, 8000, 0.1), cut(426815, 0.55, 0.32, 0.9, 300, 8000, 0.15, 0.03), cut(390876, 1.78, 0.35, 0.85, 300, 8000, 0.1))]


@cue('notice')
def notice():
    x = [(bend(cut(406241, a, 0.12, 1.0, 200, 7000), 4000, -4), i * 0.1, -2 * (i == 1)) for i, a in enumerate((3.52, 4.66, 5.82))]
    return [mix(*x, (bend(cut(426815, 2.4, 0.25, 0.9, 300, 7000, 0.12, 0.04), 4000, -5), 0.25, -8))]


@cue('type')
def type_():
    return [bend(cut(406241, a, 0.14, 1.0, 180, 8000), 4500, -4) for a in (3.525, 4.665, 5.825, 6.175, 7.375)]


@cue('ding')
def ding():
    """Both bells tuned to C, so that they agree with the band, and without their piercing upper partial."""
    return [cut(406243, 0.01, 1.0, 0.6127, 300, 3000, 0.6), cut(433596, 0.01, 1.1, 0.841, 300, 3000, 0.6)]


@cue('click')
def click():
    return [bend(cut(348239, 0.0, 0.16, r, 200, 6000, 0.05), 3500, -5) for r in (0.8, 0.86)]


@cue('back')
def back():
    return [bend(cut(348239, 0.0, 0.18, 0.62, 150, 5000, 0.05), 3000, -4)]


@cue('slide')
def slide():
    return [bend(cut(433598, 0.12, 0.09, 1.1, 300, 6000, 0.03), 3500, -5)]


# Gulp, and one for when nothing is left to give.


def suck(length, a, b, start=0.0):
    """Air going in: somebody blowing up a balloon, played backwards so that it swells."""
    x = lib.band(raw(347387)[int((5.2 + start) * SR): int((5.2 + start + length * 1.6) * SR)][::-1], 150, 5000)
    used.add('347387')
    x = glide(x, a, b)[: int(length * SR)]
    n = len(x)
    x = x * np.linspace(0, 1, n) ** 1.6
    x = lib.fade(x, 0.02, 0.03)
    return x * lib.amp(-20 - lib.loudest(x))


@cue('gulp')
def gulp():
    return [mix((suck(0.34, 0.55, 1.1, s), 0, -4), (cut(418853, GULPS[g], 0.36, 0.62), 0.30, 0), (thump(1.1, t), 0.34, -2), (cut(222879, d, 0.35, 0.8, 120, 4000, 0.2), 0.50, -8))
            for s, g, t, d in ((0, 4, 0, 11.0), (0.3, 6, 1, 12.6), (0.6, 2, 3, 14.1))]


@cue('gulp-empty')
def gulp_empty():
    return [mix((suck(0.16, 0.5, 0.7, 0.1), 0, -5), (cut(209576, a, 0.1, 0.6, 100, 4000), 0.14, 0)) for a in (0.52, 0.33)]


# Chain, square meal, hunger.


@cue('chain', 'instruments')
def chain():
    return [play(('violin', n, 0, 0.14, 0), ('marimba', n, 0, 0.16, -5), wet=0.08)[: int(0.5 * SR)] for n in ('F4', 'G4', 'A4', 'C5', 'D5', 'F5', 'G5', 'A5')]


@cue('meal', 'instruments')
def meal():
    n = []
    for at, chord, low, long in ((0, ('A3', 'C4', 'F4'), 'F2', 0.12), (0.2, ('Bb3', 'D4', 'F4'), 'Bb2', 0.12), (0.4, ('Bb3', 'E4', 'G4'), 'C2', 0.12), (0.6, ('A3', 'F4', 'A4'), 'F2', 0.8)):
        n += [('clarinet-long' if long > 0.5 else 'clarinet', flat(c), at, long, -3 + i) for i, c in enumerate(chord)] + [('tuba', flat(low), at, long, 0), ('horn', flat(chord[0]), at, long, -4)]
    n += [('snare', None, 0, 0.1, -10), ('snare', None, 0.3, 0.1, -13), ('snare', None, 0.4, 0.1, -10), ('bass-drum', None, 0.6, 0.6, -2), ('cymbal', None, 0.6, 1.2, -9), ('glock', 'F6', 0.6, 0.8, -8), ('glock', 'A6', 0.75, 0.8, -9), ('glock', 'C7', 0.9, 0.8, -10)]
    return [play(*n)]


def flat(n):
    return {'Bb2': 'A#2', 'Bb3': 'A#3', 'Eb4': 'D#4'}.get(n, n)


@cue('hunger')
def hunger():
    """A stomach that has an opinion."""
    return [mix((lib.fade(glide(cut(222879, a, 0.7, 0.55, 90, 2500, 0.3, 0.05), 0.8, 1.2), 0.03, 0.2), 0, 0), (cut(209576, b, 0.14, 0.42, 200, 2500), 0.35, 1)) for a, b in ((11.6, 0.30), (13.3, 0.52), (16.0, 0.30))]


@cue('heart', 'instruments')
def heart():
    """Two muffled drum strokes. The skin of the drum is what a phone can still play."""
    a = lib.speed(band.hit('frame', 0), 0.8)
    b = lib.speed(band.hit('frame', 1), 0.72)
    x = mix((a, 0, 0), (b, 0.21, -3))
    return [lib.bell(lib.band(x, 45, 2500), 620, 7, 0.8)]


# The Department.


@cue('mixer', loop=True)
def mixer():
    x = bend(lib.band(raw(323783), 70, 5000), 2500, -5)
    used.add('323783')
    return [lib.loop(x, 4.0, 0.6, start=5.0)]


@cue('pour')
def pour():
    return [mix((cut(417786, 0.3, 1.5, 0.6, 90, 3000, 0.9, 0.15), 0, 0), (cut(148972, 0.16, 0.3, 0.6, 100, 3500), 0.3, -4), (cut(204110, 0.4, 1.0, 0.7, 150, 3000, 0.5, 0.1), 0.2, -9))]


@cue('splat')
def splat():
    return [mix((cut(148972, 0.17, 0.3, r, 80, 5000, 0.12), 0, 0), (cut(402402, 0.02, 0.25, r, 90, 4500, 0.1), 0.01, -2), (thump(1.3, t), 0, -4)) for r, t in ((0.75, 0), (0.65, 2), (0.85, 4))]


@cue('fall', 'synthesis')
def fall():
    """Something flat and heavy comes down whistling: a sine with breath in it is what this sound is."""
    n = int(1.6 * SR)
    t = np.arange(n) / SR
    f = 1500 * (380 / 1500) ** ((t / 1.6) ** 1.3) * (1 + 0.006 * np.sin(2 * np.pi * 5.5 * t))
    ph = 2 * np.pi * np.cumsum(f) / SR
    breath = lib.band(np.random.default_rng(3).standard_normal(n), 600, 2600) * 0.05
    x = (np.sin(ph) + 0.12 * np.sin(2 * ph) + breath * np.sin(ph * 0.5)) * np.minimum(1, t / 0.12) * (0.35 + 0.65 * t / 1.6)
    return [lib.room(lib.fade(x * 0.2, 0.02, 0.05), 0.4, 0.15)]


@cue('cuckoo', 'synthesis')
def cuckoo():
    """Two small wooden pipes, one after the other: hollow, so mostly without the even overtones, and with a puff at the start."""
    def pipe(f, length, seed):
        t = np.arange(int(length * SR)) / SR
        hum = np.sin(2 * np.pi * f * t) + 0.05 * np.sin(4 * np.pi * f * t) + 0.16 * np.sin(6 * np.pi * f * t)
        puff = np.random.default_rng(seed).standard_normal(len(t)) * (0.04 + 0.25 * np.exp(-t / 0.012))
        return (hum + puff * np.sin(2 * np.pi * f * t)) * np.minimum(1, t / 0.012) * np.minimum(1, (length - t) / 0.05)

    x = np.zeros(int(0.37 * SR))
    for f, at, length, seed in ((659.3, 0, 0.13, 1), (523.3, 0.155, 0.2, 2)):
        y = pipe(f, length, seed)
        k = int(at * SR)
        x[k: k + len(y)] += y
    return [x * 0.2]


GONG = 'Idiophones/Struck Idiophones/Gong 1/gong_2_f.wav'


@cue('lid-hit')
def lid_hit():
    return [mix((cut(48980, 0.02, 1.05, 0.85, 60, 6000, 0.5), 0, 0), (lab(GONG, 1.8, 1.5, 0, 120, 5000, 1.2), 0, -3), (thump(0.8, 0), 0, 0), (cut(340493, 0.8, 0.5, 0.55, 90, 5000, 0.3), 0.02, -5))]


@cue('lid-miss')
def lid_miss():
    return [mix((cut(400866, 1.71, 0.65, 0.9, 60, 6000, 0.3), 0, 0), (cut(340496, 0.51, 0.55, 0.75, 90, 5000, 0.3), 0.02, -3), (cut(340496, 1.07, 0.5, 0.85, 90, 5000, 0.3), 0.28, -10), (cut(204110, 0.4, 0.5, 0.7, 150, 5000, 0.3), 0.08, -9))]


@cue('helicopter', loop=True)
def helicopter():
    x = bend(lib.band(raw(181071), 60, 7000), 3500, -4)
    used.add('181071')
    return [lib.loop(x, 0.038 * 80, 0.304, start=6.0)]


@cue('siren')
def siren():
    x = cut(262278, 0.3, 5.2, 1.0, 200, 5000, 2.2, 0.8)
    return [x]


@cue('stake')
def stake():
    """A post that goes into the ground at once."""
    return [mix((cut(340493, a, 0.3, r, 120, 5000, 0.15), 0, 0), (cut(164472, 0.15, 0.2, 0.8, 200, 6000), 0, -4), (thump(1.5, t, 900), 0, -7)) for a, r, t in ((0.8, 1.3, 1), (2.49, 1.2, 3), (0.8, 1.15, 4))]


@cue('links')
def links():
    """A heavy chain runs out."""
    return [bend(mix((cut(386173, 0.03, 0.8, 1.0, 150, 7000, 0.3), 0, 0), (cut(386213, 0, 0.7, 1.05, 200, 6000, 0.3), 0.35, -4), (cut(386173, 0.03, 0.7, 0.85, 150, 6000, 0.4), 0.7, -5)), 3500, -5)]


@cue('plop')
def plop():
    """The plug, in the wrong drain or out of it."""
    return [mix((cut(434143, POPS[i] - 0.004, 0.3, 0.42, 90, 3500), 0, 2), (thump(0.9, i), 0.01, -3), (cut(164595, 0.1, 0.8, 0.8, 150, 6000, 0.5), 0.08, -6)) for i in (0, 3)]


def wail(inst, low, high, each, soft):
    """Two notes in turn, played by the band, three times round."""
    x = play(*[(inst, high if k % 2 else low, k * each, each * 0.98, 0) for k in range(9)], wet=0.25)
    # Before the cut: a filter that starts at the loop point would be heard there.
    x = bend(x, 2500, soft)
    # In the middle of a note, where nothing starts.
    return lib.loop(x, each * 6, each * 0.3, start=each * 1.35)


@cue('siren-high', loop=True)
def siren_high():
    return [wail('mute', 'A4', 'D5', 0.46, -3)]


@cue('siren-low', loop=True)
def siren_low():
    return [wail('horn', 'F3', 'A#3', 0.62, -5)]


@cue('hooked')
def hooked():
    twang = glide(np.pad(band.note('cello', band.midi('C3'), 0.6), (0, 4000)), 0.75, 1.35)
    return [mix((cut(386173, 0.03, 0.7, 0.9, 150, 7000, 0.3), 0, 0), (twang, 0.42, 6), (cut(340493, 2.49, 0.45, 1.0, 200, 6000, 0.3), 0.42, -7))]


@cue('strain')
def strain():
    return [bend(cut(399449, 0.75, 0.9, r, 120, 5000, 0.3, 0.05), 2500, -3) for r in (1.15, 1.3)]


@cue('snap')
def snap():
    twang = glide(np.pad(band.note('cello', band.midi('G3'), 0.8), (0, 4000)), 1.5, 0.5)
    return [bend(mix((lab('Idiophones/Struck Idiophones/Slapstick/slapstick_rr2.wav', 0.3, 0.8, 0, 150, 7000), 0, 0), (twang, 0.02, 6), (cut(386213, 0, 0.5, 0.9, 200, 6000), 0.12, -7)), 4000, -5)]


@cue('crunch')
def crunch():
    return [mix((cut(398764, a, 0.4, 0.5, 120, 6000, 0.2), 0, 0), (cut(405633, 0.55, 0.32, r, 90, 5000, 0.15), 0, 0), (cut(164472, 0.15, 0.2, 0.6, 100, 5000), 0.05, -2), (thump(1.1, t), 0.02, -4)) for a, r, t in ((0.02, 0.6, 0), (0.63, 0.55, 2), (0.82, 0.65, 4))]


@cue('crash')
def crash():
    return [mix((cut(48980, 0.02, 1.05, r, 50, 6500, 0.4), 0, 0), (cut(245410, 0, 1.2, 0.8, 200, 7000, 0.7), 0.06, -8), (cut(340494, 0.10, 1.5, 0.7, 90, 6000, 0.6), 0.18, -5), (cut(386213, 0, 0.6, 0.7, 120, 6000), 0.55, -7), (thump(0.7, 0), 0, 0),
                (cut(204110, 2.0, 1.4, 0.6, 90, 4500, 0.9), 0.35, -9), (thump(0.8, 3), 0.42, -6)) for r in (0.7,)]


@cue('win', 'instruments')
def win():
    n = []
    for at, notes, low, long in ((0, ('C4', 'F4', 'A4'), 'F2', 0.14), (0.24, ('C4', 'F4', 'A4'), 'F2', 0.08), (0.36, ('D4', 'F4', 'A#4'), 'A#1', 0.2), (0.62, ('E4', 'G4', 'C5'), 'C2', 0.2), (0.9, ('F4', 'A4', 'C5'), 'F2', 1.1)):
        n += [('mute', c, at, long, -3 + i) for i, c in enumerate(notes)] + [('tuba-long' if long > 0.5 else 'tuba', low, at, long, 0), ('horn', notes[0], at, min(long, 0.5), -4)]
        n += [('snare', None, at, 0.1, -10)]
    n += [('bass-drum', None, 0.9, 0.7, -1), ('cymbal', None, 0.9, 1.6, -7), ('clarinet-long', 'F5', 0.9, 1.0, -4), ('glock', 'F6', 0.9, 1.0, -8), ('glock', 'C7', 1.05, 1.0, -9), ('snare-roll', None, 0.62, 0.3, -9)]
    return [play(*n)]


@cue('rumble')
def rumble():
    return [mix((thump(0.6, t, 1800), 0, 0), (cut(386145, 0.02, 0.7, 0.4, 70, 2500, 0.6, 0.1), 0, -2), (cut(391882, a, 1.0, 0.6, 70, 2500, 0.6), 0.1, -4)) for t, a in ((2, 1.0), (4, 5.1))]


@cue('closed', 'instruments and recorded')
def closed():
    """Filled in. A short march downstairs, a lid, a stamp."""
    n = [('bassoon-long', 'C4', 0, 0.3, 0), ('bassoon-long', 'B3', 0.36, 0.3, 0), ('bassoon-long', 'A#3', 0.72, 0.3, 0), ('bassoon-long', 'A3', 1.08, 0.9, 0),
         ('tuba', 'F2', 0, 0.3, 0), ('tuba', 'E2', 0.36, 0.3, 0), ('tuba', 'D#2', 0.72, 0.3, 0), ('tuba-long', 'D2', 1.08, 0.9, 0),
         ('clarinet-long', 'F4', 0, 0.3, -4), ('clarinet-long', 'E4', 0.36, 0.3, -4), ('clarinet-long', 'D#4', 0.72, 0.3, -4), ('clarinet-long', 'D4', 1.08, 0.9, -4)]
    return [mix((play(*n), 0, 2), (cut(400866, 1.71, 0.65, 0.7, 50, 4000, 0.3), 2.05, 2), (thump(0.7, 0), 2.05, 2), (band.hit('stamp'), 2.75, 4))]


@cue('dawn', 'instruments and recorded')
def dawn():
    bell = 'Idiophones/Struck Idiophones/Tubular Bells 1/chimes_C4_p*.wav'
    return [mix((lab(bell, 2.6, 0.6674, 0, 100, 5000, 2.0), 0, 0), (lab(bell, 2.6, 0.891, 0, 100, 5000, 2.0), 0.75, -2), (cut(431746, 1.66, 0.85, 0.95, 1200, 8000, 0.1, 0.02), 1.4, -9))]


# The street.


@cue('horn')
def horn():
    return [bend(x, 3000, -8) for x in (
        cut(331540, 1.80, 0.42, 0.95, 200, 6000, 0.12), cut(331542, 5.85, 0.62, 1.0, 200, 6000, 0.1), cut(431841, 1.82, 0.65, 1.0, 200, 6000, 0.12), cut(164626, 0.83, 0.5, 1.06, 200, 6000, 0.12), cut(331542, 1.43, 0.42, 0.88, 200, 6000, 0.12))]


@cue('toot')
def toot():
    """The horn of a food truck."""
    return [bend(cut(397807, 0.18, 0.4, 0.9, 300, 7000, 0.15), 4000, -8)]


@cue('brake')
def brake():
    return [bend(x, 3500, -8) for x in (cut(104026, 0.05, 0.95, 0.8, 250, 6000, 0.4), cut(367439, 2.25, 1.1, 0.75, 250, 6000, 0.4, 0.05), cut(178889, 0.7, 0.9, 0.8, 250, 6000, 0.4, 0.05))]


@cue('car')
def car():
    return [cut(233471, 4.9, 3.0, 1.0, 90, 6000, 1.4, 0.8), cut(237338, 8.5, 2.9, 1.0, 90, 6000, 1.4, 0.8), cut(411841, 3.3, 3.0, 1.0, 90, 6000, 1.4, 0.8)]


@cue('engine', loop=True)
def engine():
    """A bus or a lorry, close by."""
    x = bend(lib.band(raw(379383), 70, 3500), 1800, -4)
    used.add('379383')
    return [lib.loop(x, 0.218 * 10, 0.436, start=1.0)]


@cue('air')
def air():
    return [bend(x, 4000, -9) for x in (cut(393663, 0.84, 0.75, 1.0, 200, 7000, 0.35), cut(379368, 0.05, 0.31, 0.7, 200, 7000, 0.15, 0.02))]


@cue('doors')
def doors():
    return [cut(379372, 1.44, 0.5, 0.9, 120, 6000, 0.15)]


@cue('train', loop=True)
def train():
    x = bend(lib.band(raw(417660), 60, 5500), 2500, -5)
    used.add('417660')
    return [lib.loop(x, 0.3 * 12, 0.45, start=4.5)]


@cue('train-horn')
def train_horn():
    w = 'Aerophones/Edge-blown Aerophones/Train Whistle, Toy/Main_TrainLow_'
    return [lab(w + 'Double-001.wav', 1.6, 0.62, 0, 150, 6000, 0.3), lab(w + 'Sus-001.wav', 1.3, 0.62, 0, 150, 6000, 0.4)]


@cue('tram-bell', 'instruments')
def tram_bell():
    """A foot on the pedal under the cab: twice when it leaves, once when somebody is in its way."""
    x = lab('Idiophones/Struck Idiophones/Hand Bells, Nepalese/HB_1.wav', 1.1, 0.78, 0, 300, 5500, 0.8)
    return [bend(mix((x, 0, 0), (x, 0.24, -2)), 3000, -6), bend(x, 3000, -6)]


@cue('steam')
def steam():
    return [bend(cut(407394, 4.72, 0.62, 0.8, 300, 6000, 0.2, 0.02), 3000, -6)]


@cue('crossing', loop=True)
def crossing():
    x = bend(lib.band(raw(200338), 400, 6000), 2500, -8)
    used.add('200338')
    return [lib.loop(x, 0.467 * 4, 0.12, start=2.0)]


# Ambience.


@cue('city', loop=True)
def city():
    x = bend(lib.band(raw(184609), 60, 2600), 700, -6)
    used.add('184609')
    return [lib.loop(x, 8.0, 2.0, start=2.0)]


@cue('crowd', loop=True)
def crowd():
    x = bend(lib.band(raw(244947), 180, 4500), 2500, -4)
    used.add('244947')
    return [lib.loop(lib.compress(x, -30, 3), 8.0, 1.5, start=2.0)]


@cue('cheer')
def cheer():
    return [cut(340965, 0.3, 1.6, 1.0, 200, 6000, 0.8, 0.15)]


@cue('stands', loop=True)
def stands():
    """Full stands: many pieces of a short cheer on top of each other, each at a pitch of its own, over people talking."""
    n = 8 * SR
    x = np.zeros(n)
    rng = np.random.default_rng(12)
    for i in range(44):
        rate = rng.uniform(0.72, 1.06)
        g = lib.speed(cut(340965, rng.uniform(0.15, 0.5), 1.4, 1.0, 160, 4500), rate)
        g = lib.fade(g, 0.5, 0.6) * lib.amp(rng.uniform(-5, 0))
        # What runs over the end goes on at the beginning, so there is no seam.
        at = np.arange(len(g)) + int((i + rng.uniform(0, 0.9)) / 44 * n)
        np.add.at(x, at % n, g)
    x *= lib.amp(-20 - lib.lufs(x))
    y = lib.loop(lib.band(raw(244947), 180, 3500), 8.0, 1.5, start=2.0)
    used.add('244947')
    return [x + y * lib.amp(-27 - lib.lufs(y))]


@cue('wind', loop=True)
def wind():
    x = bend(lib.band(raw(371719), 80, 4000), 1500, -3)
    used.add('371719')
    return [lib.loop(x, 8.0, 2.0, start=1.0)]


@cue('water', loop=True)
def water():
    x = bend(lib.band(raw(88169), 150, 6000), 3500, -5)
    used.add('88169')
    return [lib.loop(lib.compress(x, -38, 3), 4.4, 1.2, start=0.2)]


@cue('night', loop=True)
def night():
    x = bend(lib.band(raw(429181), 250, 7000), 3500, -4)
    used.add('429181')
    return [lib.loop(x, 6.0, 1.5, start=6.0)]


@cue('bird')
def bird():
    return [bend(cut(431746, a, n, r, 1400, 8000, 0.08, 0.02), 5000, -4) for a, n, r in ((0.04, 0.85, 0.95), (1.66, 0.8, 0.9), (2.75, 0.95, 1.0), (5.78, 0.9, 0.92), (7.56, 0.95, 0.9))]


@cue('cricket')
def cricket():
    # One chirp, and the short rows that they come in.
    def row(rate, n, gap):
        x = cut(341855, 0.53, 0.2, rate, 2200, 9000, 0.03, 0.004)
        return bend(mix(*((x, k * gap, -1.5 * (k % 2)) for k in range(n))), 6000, -5)

    return [row(1.0, 3, 0.26), row(1.06, 4, 0.24), row(0.95, 2, 0.28)]


@cue('crow')
def crow():
    return [bend(cut(389609, a, n, r, 500, 6500, 0.12, 0.02), 3500, -5) for a, n, r in ((2.54, 0.42, 0.95), (3.26, 0.42, 1.0), (4.07, 0.38, 0.9))]


@cue('owl')
def owl():
    return [cut(398734, 1.40, 0.75, 1.0, 280, 1500, 0.2, 0.03), cut(398734, 2.36, 1.25, 1.0, 280, 1500, 0.2, 0.03)]


@cue('gull')
def gull():
    return [cut(331685, a, n, 1.0, 900, 7000, 0.1, 0.02) for a, n in ((10.24, 0.9), (13.26, 0.95), (19.42, 0.7))]


@cue('ship')
def ship():
    return [bend(lib.room(cut(377496, 1.16, 1.4, 0.55, 100, 2500, 0.3, 0.05), 0.8, 0.25), 1200, -5)]


# The country.


@cue('moo')
def moo():
    return [bend(cut(k, a, n, r, 90, 5000, 0.25, 0.04), 2200, -7) for k, a, n, r in ((233130, 0.75, 1.9, 0.95), (233127, 0.68, 1.6, 0.9), (233129, 0.04, 1.6, 1.05))]


@cue('baa')
def baa():
    return [bend(cut(k, a, n, r, 200, 6000, 0.15, 0.04), 3500, -5) for k, a, n, r in ((414541, 1.5, 1.35, 1.0), (414541, 3.28, 1.1, 1.05), (28326, 0.08, 1.05, 1.0))]


@cue('oink')
def oink():
    return [bend(cut(k, a, n, r, 120, 5500, 0.08, 0.01), 3000, -6) for k, a, n, r in ((233183, 0.68, 0.65, 0.95), (233183, 0.28, 0.24, 1.0), (233171, 0.25, 0.8, 0.9))]


@cue('cluck')
def cluck():
    return [bend(cut(118960, a, n, r, 300, 6500, 0.1, 0.02), 4000, -5) for a, n, r in ((1.0, 0.75, 1.0), (2.2, 1.1, 1.0), (2.85, 0.75, 1.08))]


@cue('neigh')
def neigh():
    return [bend(cut(149024, 3.36, 2.0, 0.97, 250, 6500, 0.4, 0.03), 3500, -6), bend(cut(149024, 5.48, 1.35, 0.95, 250, 6500, 0.25, 0.03), 3500, -6)]


@cue('fire', loop=True)
def fire():
    x = bend(lib.band(raw(363092), 120, 7000), 4000, -4)
    used.add('363092')
    return [lib.loop(lib.compress(x, -34, 2.5), 4.0, 0.8, start=1.0)]


def finish(x, loop, loud):
    if not loop:
        x = lib.trim(x, -52, 0.002, 0.03)
        x = lib.fade(x, 0.002, 0.03)
    for _ in range(3):
        level_ = lib.lufs(np.tile(x, 3)) if loop else lib.loudest(x)
        x = x * lib.amp(loud - level_)
        if lib.true_peak(x) > -2:
            z = np.concatenate([x, x, x]) if loop else x
            z = lib.limit(z, -2.2)
            x = z[len(x): 2 * len(x)] if loop else z
    return x


def main():
    out = sys.argv[1]
    only = sys.argv[2:]
    # The office machines are instruments of the band too, so they come first. These are their clips.
    OFFICE = dict(type=('406241',), ding=('406243', '433596'), stamp=('386226', '427393', '433598'))
    names = [n for n in ('type', 'ding', 'stamp') if n in MAKE] + [n for n in MAKE if n not in ('type', 'ding', 'stamp')]
    listing = json.load(open(f'{out}/effects.json')) if only and os.path.exists(f'{out}/effects.json') else {}
    rows = []
    for name in names:
        if only and name not in only:
            continue
        f, kind, loop, loud = MAKE[name]
        used.clear()
        takes = f()
        for b in f.__code__.co_consts:
            if isinstance(b, str):
                used.update(OFFICE.get(b, ()))
        for i, x in enumerate(takes):
            x = finish(x, loop, loud)
            lib.write(f'{out}/{name}-{i}.wav', x)
            r = lib.report(f'{name}-{i}', np.tile(x, 2) if loop else x)
            r['loop'] = loop
            if loop:
                r['seam'], _ = lib.seam(x)
            rows.append(r)
        listing[name] = dict(takes=len(takes), kind=kind, loop=loop, sources=sorted(used), seconds=[round(r['seconds'] / (2 if loop else 1), 3) for r in rows[-len(takes):]], rows=rows[-len(takes):])
    json.dump(listing, open(f'{out}/effects.json', 'w'), indent=1, default=float)
    lib.table(rows)
    for r in rows:
        if r['loop']:
            print(f'{r["name"]}: seam {r["seam"]:.2f} of its surroundings')
    print(len(rows), 'takes', round(sum(sum(v['seconds']) for v in listing.values())), 'seconds')


main()
