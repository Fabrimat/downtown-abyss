"""The music, as notes.

One original piece for a small town band. It has five layers of exactly the same length and tempo over the same harmony, so
the game can fade any of them in and out:

  base    always there: plucked bass, plucked chords, office noises
  calm    the tune
  size    tuba, horn and bass drum, for a hole that has put on weight
  danger  a snare, a nagging bassoon and muted trumpet calls
  night   soft mallets and a sleepy clarinet

Melodies are written as "note:length" in eighths, bar by bar, with "r" for a rest. Accompaniment is worked out from the chords
by the small functions at the end.
"""
from dataclasses import dataclass, field

from band import midi

LAYERS = ('base', 'calm', 'size', 'danger', 'night')

# Chord: bass note, then the notes played on the off beats.
CHORDS = {
    'F': ('F2', 'A3 C4 F4'), 'F/C': ('C2', 'A3 C4 F4'), 'F7/A': ('A1', 'A3 Eb4 F4'), 'D7/F#': ('F#2', 'A3 C4 D4'), 'D7': ('D2', 'A3 C4 F#4'),
    'Gm': ('G2', 'Bb3 D4 G4'), 'C7': ('C2', 'G3 Bb3 E4'), 'A7': ('A1', 'G3 C#4 E4'), 'Dm': ('D2', 'A3 D4 F4'), 'G7': ('G2', 'G3 B3 F4'),
    'Bb': ('Bb1', 'Bb3 D4 F4'), 'Bdim': ('B1', 'Ab3 D4 F4'), 'Bbm6': ('Bb1', 'G3 Db4 F4'),
}


@dataclass
class Note:
    layer: str
    inst: str
    pitch: float | None
    at: float
    length: float
    gain: float = 0.0


@dataclass
class Piece:
    title: str
    about: str
    beat: int  # samples in one beat at 48 kHz, so that every bar is a whole number of samples
    beats: int  # in a bar
    chords: list  # one entry for each bar: chord names, evenly spread over the bar
    swing: float = 0.5
    notes: list = field(default_factory=list)

    @property
    def unit(self):
        return self.beats * 2

    @property
    def bars(self):
        return len(self.chords)

    @property
    def samples(self):
        return self.beat * self.beats * self.bars

    def chord(self, bar, eighth=0):
        names = self.chords[bar % self.bars]
        c = CHORDS[names[min(len(names) - 1, int(eighth * len(names) / self.unit))]]
        return midi_flat(c[0]), [midi_flat(n) for n in c[1].split()]

    def play(self, layer, inst, pitch, bar, eighth, length, gain=0.0):
        self.notes.append(Note(layer, inst, pitch, bar * self.unit + eighth, length, gain))

    def tune(self, layer, inst, text, first=1, gain=0.0, up=0, short=1.0):
        """Reads bars separated by '|'. `first` is the number of the first bar, counted from 1 as on paper."""
        for i, bar in enumerate(text.split('|')):
            at = 0.0
            for word in bar.split():
                name, length = word.split(':')
                if name != 'r':
                    # Held notes come from held recordings, and the first beat of a bar carries a little more weight.
                    held = f'{inst}-long' if inst in ('clarinet', 'bassoon', 'oboe') and float(length) >= 2 else inst
                    accent = 1.0 if at == 0 else 0.4 if at == self.unit / 2 else -0.8 if at % 2 else 0
                    self.play(layer, held, midi_flat(name) + up, first - 1 + i, at, float(length) * short, gain + accent)
                at += float(length)
            if abs(at - self.unit) > 1e-6:
                raise ValueError(f'{self.title}: bar {first + i} has {at} eighths')

    def seconds(self, eighth):
        """Position in samples, with the second eighth of each beat late if the piece swings."""
        beat, half = divmod(eighth, 2)
        s = self.swing * 2
        return (beat + (half / 2 * s if half <= 1 else s / 2 + (half - 1) * (1 - s / 2))) * self.beat


def midi_flat(name):
    if len(name) == 3 and name[1] == 'b':
        return midi(name[0] + name[2]) - 1
    return midi(name)


def lead(p, bar):
    """A semitone next to the coming bass note, from the side the line comes from."""
    now, nxt = p.chord(bar, p.unit - 1)[0], p.chord(bar + 1)[0]
    return nxt + (1 if nxt < now else -1)


def fifth(p, bar, eighth):
    """A second bass note that belongs to the chord."""
    root, notes = p.chord(bar, eighth)
    low = sorted((n - root) % 12 for n in notes if (n - root) % 12 in (6, 7, 5, 8))
    return root + (low[0] - 12 if low and root + low[0] > 45 else low[0] if low else 0)


def office_hours():
    p = Piece(
        'Office Hours', 'A polite two-step for clarinet and bassoon in F. The clerk tiptoes, the Department answers.', 30000, 4,
        [['F'], ['D7/F#'], ['Gm'], ['C7'], ['F'], ['A7'], ['Dm'], ['G7', 'C7'],
         ['Bb'], ['Bdim'], ['F/C'], ['D7'], ['Gm'], ['Bbm6'], ['F/C'], ['C7'],
         ['F'], ['D7/F#'], ['Gm'], ['C7'], ['F', 'F7/A'], ['Bb', 'Bdim'], ['F/C', 'C7'], ['F']],
    )
    p.tune('calm', 'clarinet', '''
        C5:1 C#5:1 D5:1 F5:1 r:1 D5:1 C5:2 | A4:1 C5:1 r:1 A4:1 F#4:2 r:2 | D5:1 D#5:1 E5:1 G5:1 r:1 E5:1 D5:2 | Bb4:1 D5:1 r:1 Bb4:1 G4:2 r:2 |
        F5:1 r:1 F5:1 G5:1 A5:2 F5:2 | E5:1 r:1 E5:1 G5:1 C#5:2 r:2 | D5:1 E5:1 F5:1 A5:1 G#5:1 A5:1 F5:1 D5:1 | D5:1 B4:1 G4:1 B4:1 C5:2 r:2''')
    p.tune('calm', 'bassoon', '''
        D3:3 C3:1 Bb2:2 F3:2 | Ab3:3 G3:1 F3:2 D3:2 | C3:2 F3:1 A3:1 C4:3 r:1 | A3:1 r:1 F#3:1 r:1 D3:2 r:2 |
        Bb3:3 A3:1 G3:2 D3:2 | G3:3 F3:1 Db3:2 r:2 | A3:2 C4:2 A3:1 F3:1 C3:2 | Bb3:1 r:1 G3:1 r:1 E3:1 r:1 C3:2''', 9, 2)
    p.tune('calm', 'clarinet', '''
        r:8 | r:8 | r:6 A4:1 C5:1 | r:4 A4:1 C5:1 F#5:1 r:1 | r:8 | r:4 Db5:1 F5:1 G5:1 r:1 | r:6 F5:1 A5:1 | r:4 G4:1 A4:1 Bb4:1 B4:1''', 9, -1)
    p.tune('calm', 'clarinet', '''
        C5:1 C#5:1 D5:1 F5:1 r:1 D5:1 C5:2 | A4:1 C5:1 F#5:1 A5:1 r:1 F#5:1 D5:2 | D5:1 D#5:1 E5:1 G5:1 r:1 E5:1 D5:2 | Bb4:1 D5:1 E5:1 G5:1 Bb5:1 r:1 G5:1 E5:1 |
        F5:1 r:1 A5:1 F5:1 Eb5:2 C5:1 A4:1 | D5:1 F5:1 Bb5:1 F5:1 Ab5:2 F5:1 D5:1 | C5:1 F5:1 A5:1 F5:1 G5:1 E5:1 Bb4:1 E5:1 | F5:1 r:1 C5:1 r:1 F4:1 r:3''', 17)
    # The glockenspiel only underlines the ends of phrases.
    p.tune('calm', 'glock', 'r:6 C6:2 | r:4 F#5:2 r:2 | r:6 D6:2 | r:4 G5:2 r:2 | r:4 A6:2 r:2 | r:4 C#6:2 r:2 | r:8 | r:4 C6:2 r:2', 1, -9)
    p.tune('calm', 'glock', 'r:6 C6:2 | r:6 D6:2 | r:6 D6:2 | r:4 Bb6:1 r:3 | r:2 A6:1 r:1 Eb6:2 r:2 | r:2 Bb6:1 r:1 Ab6:2 r:2 | r:2 A6:1 r:1 G6:1 r:3 | F6:1 r:1 C6:1 r:1 F6:1 r:3', 17, -9)
    for b in range(p.bars):
        for e in (0, 4):
            root, notes = p.chord(b, e)
            second = fifth(p, b, e) if e and len(p.chords[b]) == 1 else root
            p.play('base', 'bass', second, b, e, 1.6)
            p.play('base', 'bassoon', second + 12, b, e, 0.7, -8)
            for k, n in enumerate(notes):
                p.play('base', 'viola', n, b, e + 2, 0.9, -7 - k * 0.5)
                p.play('base', 'violin', n + 12, b, e + 2, 0.7, -12)
            p.play('size', 'tuba', second if second >= 34 else second + 12, b, e, 1.8, 0)
            p.play('size', 'bass-drum', None, b, e, 1, -5)
            for n in notes[1:]:
                p.play('size', 'horn', n, b, e + 2, 0.8, -7)
        if b % 2:
            p.play('size', 'tuba', lead(p, b), b, 7, 0.8, -3)
        p.play('base', 'woodblock', None, b, 3, 1, -13)
        p.play('base', 'woodblock', None, b, 7, 1, -15)
        danger_march(p, b)
        night_mallets(p, b, [0, 2, 1, 2])
    office(p, stamps=(23,), dings=(7, 15), typing=(1, 3, 9, 11, 17, 19))
    calls(p, {2: 'C5', 4: 'E5', 8: 'E5', 10: 'F5', 12: 'F#5', 16: 'G5', 18: 'C5', 20: 'E5', 23: 'Bb4'})
    p.tune('night', 'clarinet-long', '''
        A3:8 | F#3:8 | G3:8 | E3:8 | A3:8 | G3:8 | F3:8 | F3:4 E3:4 | D3:8 | F3:8 | F3:8 | F#3:8 | G3:8 | G3:8 | A3:8 | G3:8 | A3:8 | F#3:8 | G3:8 | E3:8 | F3:8 | F3:8 | F3:4 E3:4 | F3:6 r:2''', 1, -6)
    return p


def danger_march(p, b):
    """Bassoon and frame drum on every eighth, a snare that marches, and a step towards the next chord at the end."""
    for e in range(p.unit):
        root, notes = p.chord(b, e)
        low = root + 12
        tone = low if e % 4 != 3 else min(notes, key=lambda n: abs(n - (low + 7)))
        if e == p.unit - 1 and b % 2:
            tone = p.chord(b + 1)[0] + 11
        p.play('danger', 'bassoon', tone, b, e, 0.6, -5 if e % 2 else -2)
    for e in range(0, p.unit, 2):
        p.play('danger', 'snare' if e % 4 == 2 else 'snare-soft', None, b, e, 1, -8 if e % 4 == 2 else -11)
    p.play('danger', 'snare-soft', None, b, p.unit - 1, 1, -13)
    if b % 4 == 3:
        for e in (p.unit - 3, p.unit - 2.5, p.unit - 1.5):
            p.play('danger', 'snare-soft', None, b, e, 0.5, -13)
    p.play('danger', 'frame', None, b, 0, 1, -5)
    low = [n - 12 for n in p.chord(b)[1]][0]
    if len(p.chords[b]) == 1:
        p.play('danger', 'tremolo', low + 12, b, 0, p.unit - 0.3, -12)
    else:
        for e in (0, p.unit // 2):
            p.play('danger', 'tremolo', p.chord(b, e)[1][0], b, e, p.unit / 2 - 0.3, -12)


def night_mallets(p, b, order):
    step = p.unit // len(order)
    for i, k in enumerate(order):
        n = p.chord(b, i * step)[1][k] + 12
        p.play('night', 'vibes', n, b, i * step, step * 1.6, -4 if i == 0 else -7)
    if b % 4 == 0:
        p.play('night', 'chimes', p.chord(b)[1][1] + 24, b, 1, 5, -13)


def calls(p, bars):
    """Two short notes and a long one on the muted trumpet, at the end of a phrase."""
    for bar, name in bars.items():
        m = midi_flat(name)
        for e, n in ((p.unit - 4, 0.6), (p.unit - 3, 0.6), (p.unit - 2, 1.6)):
            p.play('danger', 'mute', m, bar - 1, e, n, -3)


def office(p, stamps, dings, typing):
    """Recorded office machines, quietly in the rhythm."""
    for b in typing:
        for e, g in ((p.unit - 4, 0), (p.unit - 3.5, -3), (p.unit - 3, -1), (p.unit - 2, 0), (p.unit - 1, -3)):
            p.play('base', 'type', None, b, e, 1, -13 + g)
    for b in dings:
        p.play('base', 'ding', None, b, p.unit - 2, 1, -14)
    for b in stamps:
        p.play('base', 'stamp', None, b, p.unit - 2, 1, -7)


PIECE = office_hours
