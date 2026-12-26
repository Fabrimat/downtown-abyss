"""Measures a recording made by record.js, as it is and through a small phone speaker.

usage: judge.py IN.f32
"""
import sys

import numpy as np

import lib


def main():
    x = np.fromfile(sys.argv[1], np.float32).reshape(-1, 2).astype(float)
    for name, y in (('as it is', x), ('phone', lib.phone(x))):
        m = y.mean(axis=1)
        print(f'{name:9}{len(y) / lib.SR:5.0f} s {lib.lufs(y):6.1f} LUFS, loudest 3 s {lib.loudest(y, 3):6.1f}, peak {lib.true_peak(y):5.1f} dBTP, at full scale {int((np.abs(y) >= 0.999).sum())} samples, '
              f'<200 {lib.share(m, 0, 200) * 100:.0f}%, >5k {lib.share(m, 5000, 24000) * 100:.0f}%, lone steps {lib.clicks(y)}')
    print('every ten seconds:', ', '.join(f'{lib.lufs(x[t * lib.SR: (t + 10) * lib.SR]):.1f}' for t in range(0, len(x) // lib.SR - 9, 10)))
    lib.write(sys.argv[1].replace('.f32', '.wav'), np.clip(x, -1, 1))


main()
