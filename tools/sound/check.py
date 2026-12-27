"""Checks the finished effects against the rules they have to keep, and says so when one is broken.

usage: check.py EFFECTS
"""
import json
import sys

import numpy as np

import lib

FAMILIES = {'throat': 'eat-{}', 'metal': 'metal-{}', 'wood': 'wood-{}', 'glass': 'glass-{}', 'stone': 'stone-{}', 'leaves': 'leaf-{}'}
# Slowest and fastest a take of each size is played: see deepen() in src/audio/cues.ts.
ENDS = (2 ** (2.5 / 12), 2 ** (-2.5 / 12))


def middle(x):
    """The frequency with as much audible energy below as above, on a speaker that starts at 200 Hz."""
    y = lib.k_weight(lib.band(x, 200, 9000))
    p = np.abs(np.fft.rfft(y, 1 << 17)) ** 2
    return float(np.fft.rfftfreq(1 << 17, 1 / lib.SR)[np.searchsorted(np.cumsum(p), p.sum() / 2)])


def main():
    folder = sys.argv[1]
    e = json.load(open(f'{folder}/effects.json'))
    bad = []
    print('Pitch by size, the middle of the audible energy in Hz:')
    for name, pattern in FAMILIES.items():
        row = []
        for s in 'sml':
            k = pattern.format(s)
            m = float(np.exp(np.mean([np.log(middle(lib.read(f'{folder}/{k}-{i}.wav'))) for i in range(e[k]['takes'])])))
            row.append(m)
        print(f'  {name:9}', '  '.join(f'{s} {m * ENDS[0]:5.0f} to {m * ENDS[1]:5.0f}' for s, m in zip(('small', 'medium', 'large'), row)))
        if not row[0] > row[1] > row[2]:
            bad.append(f'{name}: larger is not lower')
    rows = [r for v in e.values() for r in v['rows']]
    single = [r for r in rows if not r['loop']]
    loops = [r for r in rows if r['loop']]
    loud = np.array([r['loud'] for r in single])
    phone = sorted(single, key=lambda r: r['phone'] - r['loud'])
    high = sorted(single, key=lambda r: -r['high'])
    print(f'Loudness of {len(single)} single takes: {loud.min():.1f} to {loud.max():.1f} LUFS momentary, half of them within {np.percentile(loud, 25):.1f} and {np.percentile(loud, 75):.1f}')
    print(f'Highest true peak {max(r["peak"] for r in rows):.1f} dBTP')
    print('Lose most on a phone speaker:', ', '.join(f'{r["name"]} {r["phone"] - r["loud"]:.0f} dB' for r in phone[:6]))
    print('Most energy above 5 kHz:', ', '.join(f'{r["name"]} {r["high"] * 100:.0f}%' for r in high[:6]))
    print(f'Loop points: worst {max(r["seam"] for r in loops):.2f} of the steps around it (1 would be the first to stand out)')
    bad += [f'{r["name"]}: peak {r["peak"]:.1f}' for r in rows if r['peak'] > -1.5]
    bad += [f'{r["name"]}: starts or ends with a jump' for r in single if max(r['start'], r['end']) > -60]
    bad += [f'{r["name"]}: seam {r["seam"]:.2f}' for r in loops if r['seam'] > 1]
    bad += [f'{r["name"]}: {r["high"] * 100:.0f}% above 5 kHz' for r in rows if r['high'] > 0.4]
    print('\n'.join(['Not right:'] + bad) if bad else 'All rules kept')
    sys.exit(bool(bad))


main()
