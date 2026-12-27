"""Shared helpers of the sound tools: reading and writing files, simple processing, and measuring.

Needs Python 3.12 with numpy and scipy. Nothing in here is part of the game.
"""
import math
import os
import struct

import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48000


def read(path, sr=SR, stereo=False):
    """A wav file as float samples at `sr`, mixed to one channel unless asked otherwise."""
    rate, x = wavfile.read(path)
    if x.dtype == np.uint8:
        x = (x.astype(np.float64) - 128) / 128
    elif x.dtype == np.int16:
        x = x / 32768.0
    elif x.dtype == np.int32:
        x = x / 2147483648.0
    else:
        x = x.astype(np.float64)
    if x.ndim == 1:
        x = x[:, None]
    if stereo:
        x = x if x.shape[1] == 2 else np.repeat(x[:, :1], 2, axis=1)
    else:
        x = x.mean(axis=1)
    if rate != sr:
        g = math.gcd(rate, sr)
        x = signal.resample_poly(x, sr // g, rate // g, axis=0)
    return x


def write(path, x, sr=SR):
    """16 bit wav. Never clips silently."""
    peak = float(np.max(np.abs(x))) if len(x) else 0.0
    if peak > 1.0:
        raise ValueError(f'{path} would clip: {peak:.2f}')
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    rng = np.random.default_rng(1)
    dither = (rng.random(x.shape) - rng.random(x.shape)) / 32768.0
    quiet = np.abs(x) < 1e-9
    y = np.where(quiet, 0, x * 32767.0 / 32768.0 + dither)
    wavfile.write(path, sr, np.clip(np.round(y * 32768), -32768, 32767).astype(np.int16))


def db(v):
    return 20 * math.log10(max(float(v), 1e-9))


def amp(d):
    return 10 ** (d / 20)


# Processing


def band(x, lo=None, hi=None, sr=SR, order=2):
    """High pass at `lo` and low pass at `hi`, both without phase shift."""
    if lo:
        x = signal.sosfiltfilt(signal.butter(order, lo, 'high', fs=sr, output='sos'), x, axis=0)
    if hi and hi < sr / 2:
        x = signal.sosfiltfilt(signal.butter(order, hi, 'low', fs=sr, output='sos'), x, axis=0)
    return x


def shelf(x, freq, gain_db, sr=SR, high=True):
    """A gentle first order tilt above (or below) `freq`."""
    b, a = signal.butter(1, freq, 'high' if high else 'low', fs=sr)
    return x + (amp(gain_db) - 1) * signal.lfilter(b, a, x, axis=0)


def bell(x, freq, gain_db, q=1.0, sr=SR):
    a_ = 10 ** (gain_db / 40)
    w = 2 * math.pi * freq / sr
    al = math.sin(w) / (2 * q)
    b = [1 + al * a_, -2 * math.cos(w), 1 - al * a_]
    a = [1 + al / a_, -2 * math.cos(w), 1 - al / a_]
    return signal.lfilter(np.array(b) / a[0], np.array(a) / a[0], x, axis=0)


def fade(x, t_in=0.002, t_out=0.03, sr=SR):
    """Raised cosine at both ends, so nothing starts or stops with a jump."""
    x = x.copy()
    n = min(int(t_in * sr), len(x) // 2)
    m = min(int(t_out * sr), len(x) // 2)
    shape = (lambda k: 0.5 - 0.5 * np.cos(np.pi * np.arange(k) / k))
    if n:
        w = shape(n)
        x[:n] *= w if x.ndim == 1 else w[:, None]
    if m:
        w = shape(m)[::-1]
        x[-m:] *= w if x.ndim == 1 else w[:, None]
    return x


def speed(x, factor):
    """Played `factor` times as fast: higher and shorter, as with a tape."""
    if abs(factor - 1) < 1e-4:
        return x
    n = int(len(x) / factor)
    if factor > 1:
        x = signal.sosfiltfilt(signal.butter(6, min(0.98, 0.95 / factor), output='sos'), x, axis=0)
    # Cubic interpolation is enough for material that has little left near the top.
    pos = np.arange(n) * factor
    i = np.clip(pos.astype(int), 1, len(x) - 3)
    f = pos - i
    a, b, c, d = x[i - 1], x[i], x[i + 1], x[i + 2]
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))


def trim(x, floor_db=-45, pre=0.003, post=0.05, sr=SR):
    """Cuts silence at both ends, relative to the loudest moment."""
    env = envelope(x, 0.004, sr)
    on = np.nonzero(env > env.max() * amp(floor_db))[0]
    if not len(on):
        return x
    return x[max(0, on[0] - int(pre * sr)): min(len(x), on[-1] + int(post * sr))]


def envelope(x, win=0.01, sr=SR):
    n = max(1, int(win * sr))
    return np.sqrt(np.maximum(0, signal.fftconvolve(x * x, np.ones(n) / n, mode='same')))


def onsets(x, sr=SR, gap=0.15, rise_db=12, floor_db=-30):
    """Starts of separate events in a recording with several takes."""
    e = envelope(x, 0.008, sr)
    slow = envelope(x, 0.12, sr)
    top = e.max()
    out, last = [], -10**9
    lag = int(0.03 * sr)
    for i in range(lag, len(x), int(0.002 * sr)):
        if e[i] > top * amp(floor_db) and e[i] > amp(rise_db) * max(slow[max(0, i - 3 * lag)] * 0.7, top * 1e-4) and i - last > gap * sr:
            out.append(i - int(0.004 * sr))
            last = i
        elif e[i] > top * 0.3 and last > 0 and i - last < gap * sr:
            pass
    return out


def limit(x, ceiling_db=-1.5, sr=SR, release=0.06):
    """A soft look-ahead limiter that works on true peaks."""
    up = signal.resample_poly(x, 4, 1, axis=0)
    mag = np.abs(up) if up.ndim == 1 else np.abs(up).max(axis=1)
    mag = mag[: len(x) * 4].reshape(-1, 4).max(axis=1)
    need = np.minimum(1.0, amp(ceiling_db) / np.maximum(mag, 1e-9))
    if need.min() >= 1:
        return x
    look = int(0.004 * sr)
    from scipy.ndimage import minimum_filter1d

    g = minimum_filter1d(need, 2 * look + 1)
    a = math.exp(-1 / (release * sr))
    # Fast down, slow up, then smoothed over the look-ahead time.
    out = np.empty_like(g)
    cur = 1.0
    for i, v in enumerate(g):
        cur = v if v < cur else v + (cur - v) * a
        out[i] = cur
    w = np.hanning(look + 2)[1:-1]
    out = np.convolve(np.pad(out, look, mode='edge'), w / w.sum(), mode='same')[look:-look]
    return x * (out if x.ndim == 1 else out[:, None])


def compress(x, thr_db=-20, ratio=3.0, attack=0.004, release=0.12, sr=SR):
    e = np.abs(x) if x.ndim == 1 else np.abs(x).max(axis=1)
    lv = 20 * np.log10(np.maximum(envelope(e, 0.005, sr), 1e-6))
    want = np.minimum(0, (thr_db - lv) * (1 - 1 / ratio))
    # The control signal is slow, so it can be followed in steps of one millisecond.
    hop = sr // 1000
    w = want[::hop]
    at, rl = math.exp(-0.001 / attack), math.exp(-0.001 / release)
    g, cur = np.empty_like(w), 0.0
    for i, v in enumerate(w):
        c = at if v < cur else rl
        cur = v + (cur - v) * c
        g[i] = cur
    gain = 10 ** (np.interp(np.arange(len(want)), np.arange(len(w)) * hop, g) / 20)
    return x * (gain if x.ndim == 1 else gain[:, None])


def loop(x, seconds, overlap, sr=SR, start=0.0):
    """Cuts a seamless loop: the end is mixed into the beginning with equal power."""
    n, v, s = int(seconds * sr), int(overlap * sr), int(start * sr)
    if s + n + v > len(x):
        raise ValueError(f'too short for this loop: {len(x) / sr:.1f} s')
    y = x[s: s + n].copy()
    t = np.linspace(0, np.pi / 2, v)
    a, b = np.sin(t), np.cos(t)
    if x.ndim == 2:
        a, b = a[:, None], b[:, None]
    y[:v] = y[:v] * a + x[s + n: s + n + v] * b
    return y


def room(x, seconds=0.35, wet=0.12, sr=SR, seed=5, lo=250, hi=5200, circular=False):
    """A small, soft room out of filtered noise with a natural decay."""
    rng = np.random.default_rng(seed)
    n = int(seconds * sr)
    t = np.arange(n) / sr
    ir = band(rng.standard_normal(n), lo, hi, sr) * np.exp(-6.9 * t / seconds)
    ir[: int(0.008 * sr)] *= np.linspace(0, 1, int(0.008 * sr))
    ir /= np.sqrt(np.sum(ir * ir))
    if circular:
        k = len(x)
        h = np.zeros(k)
        h[: min(n, k)] = ir[: min(n, k)]
        return x + wet * np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(h), k)
    y = np.zeros(len(x) + n - 1)
    y[: len(x)] = x
    return y + wet * signal.fftconvolve(x, ir, mode='full')


def mix(*parts, sr=SR):
    """Adds (samples, start in seconds, gain in dB) together."""
    n = max(int(at * sr) + len(x) for x, at, _ in parts)
    out = np.zeros(n)
    for x, at, g in parts:
        i = int(at * sr)
        out[i: i + len(x)] += x * amp(g)
    return out


# Measuring


def k_weight(x, sr=SR):
    """ITU-R BS.1770 weighting, computed for any sample rate."""
    f0, g, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = math.tan(math.pi * f0 / sr)
    vh = 10 ** (g / 20)
    vb = vh ** 0.4996667741545416
    a0 = 1 + k / q + k * k
    b = [(vh + vb * k / q + k * k) / a0, 2 * (k * k - vh) / a0, (vh - vb * k / q + k * k) / a0]
    a = [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0]
    x = signal.lfilter(b, a, x, axis=0)
    f0, q = 38.13547087602444, 0.5003270373238773
    k = math.tan(math.pi * f0 / sr)
    a0 = 1 + k / q + k * k
    return signal.lfilter([1, -2, 1], [1, 2 * (k * k - 1) / a0, (1 - k / q + k * k) / a0], x, axis=0)


def _blocks(x, win, sr, hop=0.1):
    y = k_weight(x, sr)
    p = y * y if y.ndim == 1 else (y * y).sum(axis=1)
    n, h = int(win * sr), int(hop * sr)
    if len(p) < n:
        p = np.pad(p, (0, n - len(p)))
    c = np.concatenate([[0], np.cumsum(p)])
    i = np.arange(0, len(p) - n + 1, h)
    return (c[i + n] - c[i]) / n


def lufs(x, sr=SR):
    """Integrated loudness with both gates."""
    b = _blocks(x, 0.4, sr)
    lk = -0.691 + 10 * np.log10(np.maximum(b, 1e-12))
    k = b[lk > -70]
    if not len(k):
        return -99.0
    rel = -0.691 + 10 * math.log10(k.mean()) - 10
    k = b[(lk > -70) & (lk > rel)]
    return -0.691 + 10 * math.log10(k.mean())


def loudest(x, win=0.4, sr=SR):
    """Loudest window. For a sound shorter than the window the rest counts as silence, much as the ear does."""
    return -0.691 + 10 * math.log10(max(_blocks(x, win, sr, 0.01).max(), 1e-12))


def true_peak(x):
    return db(np.abs(signal.resample_poly(x, 4, 1, axis=0)).max())


def share(x, lo, hi, sr=SR):
    """Part of the energy between two frequencies, 0 to 1."""
    if x.ndim == 2:
        x = x.mean(axis=1)
    f, p = signal.welch(x, sr, nperseg=min(4096, len(x)))
    return float(p[(f >= lo) & (f < hi)].sum() / max(p.sum(), 1e-20))


def centroid(x, sr=SR):
    if x.ndim == 2:
        x = x.mean(axis=1)
    f, p = signal.welch(x, sr, nperseg=min(4096, len(x)))
    p = np.sqrt(p)
    return float((f * p).sum() / max(p.sum(), 1e-20))


def edges(x):
    """Jump from silence at the start and at the end, in dB below full scale."""
    m = x if x.ndim == 1 else x[:, 0]
    return db(abs(m[0])), db(abs(m[-1]))


def seam(x, sr=SR):
    """How much the step across the loop point sticks out, compared with the steps next to it.

    Returns the ratio of the largest second difference at the seam to the 99.9th percentile nearby; up to about 1 is inaudible.
    """
    m = x if x.ndim == 1 else x.mean(axis=1)
    w = int(0.05 * sr)
    r = np.concatenate([m[-w:], m[:w]])
    d2 = np.abs(np.diff(r, 2))
    at = d2[w - 3: w + 2].max()
    rest = np.concatenate([d2[: w - 8], d2[w + 8:]])
    return float(at / max(np.percentile(rest, 99.9), 1e-7)), db(abs(m[0] - m[-1]))


def clicks(x, sr=SR):
    """Lone steps inside a sound: second differences far above everything within 5 ms around them."""
    m = x if x.ndim == 1 else x.mean(axis=1)
    d = np.abs(np.diff(m, 2))
    if len(d) < 1000:
        return 0
    from scipy.ndimage import maximum_filter1d

    w = int(0.0025 * sr)
    left = maximum_filter1d(np.concatenate([np.zeros(w + 4), d[: -(w + 4)]]), w)
    right = maximum_filter1d(np.concatenate([d[w + 4:], np.zeros(w + 4)]), w)
    near = np.maximum(left, right)
    hit = (d > 0.02) & (d > 8 * near)
    return int(np.count_nonzero(np.diff(np.concatenate([[0], hit.astype(int)])) == 1))


def phone(x, sr=SR):
    """A small phone speaker: nothing below about 500 Hz or above 8 kHz, and the compression phones add."""
    y = signal.sosfilt(signal.butter(4, 500, 'high', fs=sr, output='sos'), x, axis=0)
    y = signal.sosfilt(signal.butter(3, 8000, 'low', fs=sr, output='sos'), y, axis=0)
    y = compress(y, -22, 2.5, 0.005, 0.1, sr)
    return y


def report(name, x, sr=SR):
    p = phone(x, sr)
    a, b = edges(x)
    return {
        'name': name, 'seconds': len(x) / sr, 'loud': loudest(x, sr=sr), 'peak': true_peak(x), 'low': share(x, 0, 200, sr), 'mid': share(x, 200, 5000, sr),
        'high': share(x, 5000, sr / 2, sr), 'centre': centroid(x, sr), 'start': a, 'end': b, 'clicks': clicks(x, sr), 'phone': loudest(p, sr=sr),
    }


def table(rows):
    print(f'{"name":28}{"sec":>6}{"LUFSm":>8}{"dBTP":>7}{"<200":>6}{"mid":>6}{">5k":>6}{"centre":>8}{"start":>7}{"end":>7}{"click":>6}{"phone":>8}')
    for r in rows:
        print(f'{r["name"][:27]:28}{r["seconds"]:6.2f}{r["loud"]:8.1f}{r["peak"]:7.1f}{r["low"] * 100:6.0f}{r["mid"] * 100:6.0f}{r["high"] * 100:6.0f}{r["centre"]:8.0f}'
              f'{r["start"]:7.0f}{r["end"]:7.0f}{r["clicks"]:6d}{r["phone"]:8.1f}')


def f32(path):
    d = open(path, 'rb').read()
    return np.array(struct.unpack(f'<{len(d) // 4}f', d))
