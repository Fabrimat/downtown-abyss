/** Every sound is synthesised here. No samples, no files. */
import { clamp } from '../core/math';

const SCALE = [0, 2, 4, 7, 9] as const;
const note = (semitone: number, base = 220): number => base * Math.pow(2, semitone / 12);

/** Four bar loop: root of each bar and the chord above it, in semitones from A. */
const CHORDS = [
  [0, 3, 7, 10],
  [5, 9, 12, 15],
  [-2, 2, 5, 9],
  [3, 7, 10, 14],
] as const;

/** Minor and restless, for when they bring the cork. */
const DIRE = [
  [0, 3, 6, 10],
  [1, 5, 8, 12],
  [0, 3, 6, 9],
  [-1, 3, 6, 11],
] as const;

export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private fx!: GainNode;
  private music!: GainNode;
  private noise!: AudioBuffer;
  private cityGain!: GainNode;
  private sound = 0.8;
  private tune = 0.5;
  private step = 0;
  private nextAt = 0;
  private timer = 0;
  private playing = false;
  private busy = 0;
  private lastPop = 0;
  private lastScream = 0;
  private lastBell = 0;
  private lastPerson = 0;
  /** 0 calm, 1 hunted. */
  tension = 0;
  night = 0;
  /** The final operation is on: other chords, and a drum. */
  siege = false;

  /** Must be called from a user gesture. Safe to call often. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.build(new AudioContext({ latencyHint: 'interactive' }));
      } catch {
        return;
      }
    }
    if (this.ctx?.state !== 'running') this.ctx?.resume().catch(() => undefined);
  }

  private build(ctx: AudioContext): void {
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 5;
    comp.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.connect(comp);
    this.fx = ctx.createGain();
    this.music = ctx.createGain();
    this.fx.connect(this.master);
    this.music.connect(this.master);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // Distant city: a low rumble that thins out at night.
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 220;
    this.cityGain = ctx.createGain();
    this.cityGain.gain.value = 0;
    src.connect(lp).connect(this.cityGain).connect(this.fx);
    src.start();
    this.volumes(this.sound, this.tune);
  }

  volumes(sound: number, music: number): void {
    this.sound = sound;
    this.tune = music;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.fx.gain.setTargetAtTime(sound * 0.9, t, 0.05);
    this.music.gain.setTargetAtTime(music * 0.5, t, 0.1);
  }

  /** Starts or stops the music and the city. */
  run(on: boolean): void {
    this.playing = on;
    if (!this.ctx) return;
    this.cityGain.gain.setTargetAtTime(on ? 0.16 : 0.03, this.ctx.currentTime, 0.4);
    if (on && !this.timer) {
      this.nextAt = this.ctx.currentTime + 0.1;
      this.timer = window.setInterval(() => this.schedule(), 90);
    }
    if (!on && this.timer) {
      clearInterval(this.timer);
      this.timer = 0;
    }
  }

  suspend(): void {
    this.ctx?.suspend().catch(() => undefined);
  }

  resume(): void {
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
  }

  private tone(type: OscillatorType, from: number, to: number, time: number, gain: number, at = 0, out: AudioNode = this.fx, attack = 0.005): void {
    const ctx = this.ctx;
    if (!ctx || this.busy > 28) return;
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, from), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + time);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + time + 0.02);
    this.busy++;
    o.onended = () => {
      this.busy--;
      g.disconnect();
    };
  }

  private hiss(type: BiquadFilterType, from: number, to: number, time: number, gain: number, at = 0, q = 0.8, out: AudioNode = this.fx): void {
    const ctx = this.ctx;
    if (!ctx || this.busy > 28) return;
    const t = ctx.currentTime + at;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + time);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(gain, t + Math.min(0.03, time * 0.2));
    g.gain.exponentialRampToValueAtTime(0.0001, t + time);
    s.connect(f).connect(g).connect(out);
    s.start(t, Math.random());
    s.stop(t + time + 0.02);
    this.busy++;
    s.onended = () => {
      this.busy--;
      g.disconnect();
    };
  }

  /** A bite. Bigger things land lower; chains climb a pentatonic scale. */
  swallow(ratio: number, chain: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPop < 0.035) return;
    this.lastPop = now;
    const n = Math.min(chain, 14);
    const semi = SCALE[n % 5]! + 12 * Math.floor(n / 5);
    const size = clamp(ratio, 0, 1);
    const f = note(semi, 420 - 250 * size);
    this.tone('sine', f * 1.7, f * 0.8, 0.1 + 0.12 * size, 0.2 + 0.12 * size);
    if (size > 0.45) {
      this.tone('triangle', 130 - 50 * size, 38, 0.25 + 0.35 * size, 0.42 * size, 0.02);
      this.hiss('lowpass', 900, 120, 0.25 + 0.4 * size, 0.28 * size);
    }
  }

  /** A tiny voice going round the bend. A full bus is a small choir. */
  person(n: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastPerson < 0.07) return;
    this.lastPerson = now;
    for (let k = 0; k < Math.min(n, 4); k++) {
      const f = 560 + Math.random() * 380;
      const at = k * 0.055;
      this.tone('triangle', f, f * 1.7, 0.09, 0.13, at);
      this.tone('triangle', f * 1.7, f * 0.45, 0.2, 0.11, at + 0.08);
    }
  }

  /** Bumper meets pedestrian, as heard in a cartoon. */
  bonk(): void {
    this.tone('sine', 520, 170, 0.12, 0.2);
    this.tone('triangle', 240, 900, 0.32, 0.06, 0.05);
  }

  /** One annoyed driver. */
  beep(): void {
    this.tone('square', 392, 390, 0.12, 0.018);
    this.tone('square', 494, 492, 0.12, 0.018);
  }

  gulp(ok: boolean): void {
    if (!ok) {
      this.tone('sine', 150, 110, 0.09, 0.12);
      return;
    }
    this.hiss('bandpass', 260, 1500, 0.55, 0.42, 0, 1.6);
    this.tone('sine', 90, 210, 0.45, 0.3);
  }

  meal(): void {
    [0, 4, 7, 12, 16].forEach((s, i) => this.tone('triangle', note(s, 440), note(s, 440), 0.3, 0.2, i * 0.07));
    this.tone('sine', 110, 110, 0.6, 0.25);
  }

  level(): void {
    [0, 7, 12].forEach((s, i) => this.tone('triangle', note(s, 330), note(s, 330), 0.4, 0.18, i * 0.09));
  }

  pick(): void {
    this.tone('square', 520, 780, 0.07, 0.06);
    this.hiss('highpass', 2000, 4000, 0.06, 0.12);
  }

  /** Rubber stamp on paper. */
  stamp(): void {
    this.hiss('lowpass', 700, 90, 0.12, 0.5);
    this.tone('sine', 140, 60, 0.12, 0.35);
  }

  splat(): void {
    this.hiss('lowpass', 1400, 200, 0.22, 0.4);
    this.tone('sine', 190, 60, 0.18, 0.25);
  }

  whistle(): void {
    this.tone('sine', 1900, 420, 1.7, 0.09);
  }

  clang(hit: boolean): void {
    for (const f of [220, 347, 521, 803]) this.tone('square', f, f * 0.98, hit ? 0.9 : 0.5, 0.07);
    this.tone('sine', 90, 34, 0.5, 0.5);
    this.hiss('lowpass', 2400, 200, 0.3, 0.35);
  }

  /** Two slow sweeps over the rooftops. */
  siren(): void {
    for (let k = 0; k < 2; k++) {
      this.tone('sawtooth', 300, 640, 1.1, 0.07, k * 2.1, this.fx, 0.2);
      this.tone('sawtooth', 640, 300, 1.1, 0.07, k * 2.1 + 1, this.fx, 0.05);
    }
  }

  /** A cable going taut. */
  hooked(): void {
    this.tone('sawtooth', 90, 420, 0.4, 0.12);
    this.tone('triangle', 660, 880, 0.35, 0.2, 0.12);
    this.hiss('bandpass', 500, 2600, 0.35, 0.25, 0, 3);
  }

  snap(): void {
    this.hiss('highpass', 5200, 1500, 0.1, 0.5);
    this.tone('triangle', 900, 180, 0.35, 0.2);
  }

  /** Teeth through a very large cork. */
  crunch(): void {
    for (let k = 0; k < 4; k++) this.hiss('bandpass', 1500 - k * 220, 420, 0.09, 0.5, k * 0.055, 1.4);
    this.tone('sine', 150, 48, 0.3, 0.5);
  }

  crash(big: boolean): void {
    this.hiss('lowpass', 2600, 70, big ? 1.7 : 1, 0.75);
    this.tone('sine', 110, 26, big ? 1.4 : 0.8, 0.7);
    for (const f of [196, 311, 466]) this.tone('square', f, f * 0.6, 0.6, 0.05, 0.05);
    [0, 5, 9, 12].forEach((s, i) => this.tone('triangle', note(s, 392), note(s, 392), 0.35, 0.18, 0.35 + i * 0.09));
  }

  rumble(): void {
    this.hiss('lowpass', 130, 60, 0.8, 0.7);
    this.tone('sine', 52, 34, 0.7, 0.4);
  }

  scream(n: number): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastScream < 0.25) return;
    this.lastScream = now;
    for (let k = 0; k < Math.min(n, 3); k++) {
      const f = 620 + Math.random() * 520;
      this.tone('sawtooth', f, f * 1.45, 0.16, 0.022, k * 0.07 + Math.random() * 0.05);
    }
  }

  horn(): void {
    this.tone('square', 330, 328, 0.22, 0.03);
    this.tone('square', 415, 412, 0.22, 0.03);
  }

  trainHorn(): void {
    for (const f of [277, 330, 415]) this.tone('sawtooth', f, f * 0.98, 1.1, 0.035, 0, this.fx, 0.08);
  }

  bell(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBell < 0.5) return;
    this.lastBell = now;
    this.tone('triangle', 1180, 1170, 0.28, 0.035);
  }

  heartbeat(): void {
    this.tone('sine', 70, 40, 0.16, 0.6);
    this.tone('sine', 62, 36, 0.18, 0.45, 0.19);
  }

  closed(): void {
    this.tone('sawtooth', 220, 40, 1.4, 0.16);
    this.hiss('lowpass', 800, 60, 1.5, 0.5);
    this.tone('sine', 60, 30, 0.6, 0.6, 1.25);
  }

  /** Lounge music for a sinkhole: bass, brushed noise and a wooden melody that never repeats exactly. */
  private schedule(): void {
    const ctx = this.ctx;
    if (!ctx || !this.playing || this.tune <= 0 || ctx.state !== 'running') return;
    const beat = 60 / (this.siege ? 138 : 92 + 26 * this.tension) / 2;
    if (this.nextAt < ctx.currentTime) this.nextAt = ctx.currentTime + 0.05;
    while (this.nextAt < ctx.currentTime + 0.25) {
      const at = this.nextAt - ctx.currentTime;
      const s = this.step % 8;
      const chord = (this.siege ? DIRE : CHORDS)[Math.floor(this.step / 8) % 4]!;
      const swing = s % 2 ? beat * 0.16 : 0;
      if (s === 0 || s === 3 || (s === 6 && this.tension > 0.3)) this.tone('triangle', note(chord[0], 55), note(chord[0], 55), 0.36, 0.5, at + swing, this.music);
      if (s === 5) this.tone('triangle', note(chord[2], 55), note(chord[2], 55), 0.25, 0.36, at + swing, this.music);
      if (this.siege) {
        // A marching bass and a drum on two and four.
        this.tone('sawtooth', note(chord[0], 55), note(chord[0], 55), 0.12, 0.16, at, this.music);
        if (s % 4 === 2) this.hiss('bandpass', 900, 500, 0.14, 0.34, at, 0.8, this.music);
        if (s % 4 === 0) this.tone('sine', 120, 42, 0.16, 0.6, at, this.music);
      }
      if (s % 2 === 1 || this.tension > 0.6) this.hiss('highpass', 6500, 7500, 0.05, 0.06, at + swing, 0.7, this.music);
      if (s === 2 || s === 6) this.hiss('bandpass', 1700, 1300, 0.09, 0.12, at + swing, 0.9, this.music);
      if (Math.random() < 0.42 - 0.18 * this.night) {
        const n = chord[Math.floor(Math.random() * 4)]! + (Math.random() < 0.35 ? 12 : 0);
        const f = note(n, 440);
        this.tone('sine', f, f, 0.3, 0.16, at + swing, this.music);
        this.tone('sine', f * 4, f * 4, 0.05, 0.04, at + swing, this.music);
      }
      if (s === 0 && Math.floor(this.step / 8) % 2 === 0) for (const c of chord) this.tone('sine', note(c, 220), note(c, 220), beat * 7, 0.045, at, this.music, 0.2);
      this.step++;
      this.nextAt += beat;
    }
  }
}
