/**
 * Keeps books about how long pictures take, and writes them up as a short report. Knows nothing
 * about the page: it gets numbers and gives back text. The report is in English in every language,
 * because it is made to be sent to whoever works on the game. The settings say so.
 */

/** What stays the same while a stretch of play is measured. Anything else begins a new stretch. */
export interface Scene {
  level: string;
  light: string;
  /** Pixels of the city. */
  width: number;
  height: number;
  /** Pixels of the city per pixel of the page. */
  ratio: number;
  /** Who has chosen the level. */
  by: 'automatic' | 'by hand' | 'fixed';
}

/** What the game did in a picture that may have cost the next ones. */
export type Act = 'saving' | 'vibration';

export interface Device {
  version: string;
  card: string;
  browser: string;
  screen: string;
  /** Processor cores, and gigabytes of memory if the browser tells. */
  cores: number;
  memory: number | null;
  /** What an app around the game knows, one line each. */
  host?: readonly string[];
}

/** Seconds after a change that are left out: programs are made, and memory is filled. */
const SETTLE = 3;
/** Longer pauses are another tab, not a slow picture. */
const PAUSE = 1000;
const WORST = 10;
/** Steps of the histogram in milliseconds, and where it ends. */
const STEP = 0.25;
const STEPS = 1000;
/** Seconds that a minute needs to count when the first is compared with the last. */
const WHOLE = 45;

/** Ends of the classes of lengths in milliseconds: one step of a screen with 120, 90 and 60 per second, and two and three steps at 60. */
const LENGTHS = [9.7, 13.5, 19.5, 26, 36, Infinity];
/** A picture is uneven if it differs by so many milliseconds from the one before. */
const UNEVEN = 3;

class Mean {
  sum = 0;
  n = 0;

  add(v: number): void {
    this.sum += v;
    this.n++;
  }

  get value(): number {
    return this.n ? this.sum / this.n : 0;
  }
}

class Minute {
  readonly frame = new Mean();
  readonly card = new Mean();
}

class Stretch {
  readonly frame = new Mean();
  readonly cpu = new Mean();
  readonly card = new Mean();
  readonly minutes: Minute[] = [];
  readonly slowest: { ms: number; at: number }[] = [];
  private readonly steps = new Uint32Array(STEPS + 1);
  private settle = SETTLE;
  private before = 0;
  private uneven = 0;
  /** How long the two pictures after something took, and how often it happened. */
  readonly after = new Map<Act, { times: number; longest: number; readonly frame: Mean; left: number }>();
  /** Seconds played, without those that were left out. */
  time = 0;

  constructor(readonly scene: Scene) {}

  add(ms: number, cpu: number): void {
    if (this.settle > 0) {
      this.settle -= ms / 1000;
      return;
    }
    for (const a of this.after.values()) {
      if (a.left === 0) continue;
      // The first time that comes in is the one before it.
      if (--a.left > 1) continue;
      a.frame.add(ms);
      a.longest = Math.max(a.longest, ms);
    }
    if (this.before > 0 && Math.abs(ms - this.before) > UNEVEN) this.uneven++;
    this.before = ms;
    this.minute().frame.add(ms);
    this.time += ms / 1000;
    this.frame.add(ms);
    this.cpu.add(cpu);
    this.steps[Math.min(STEPS, Math.floor(ms / STEP))]!++;
    if (this.slowest.length < WORST || ms > this.slowest[WORST - 1]!.ms) {
      this.slowest.push({ ms, at: this.time });
      this.slowest.sort((a, b) => b.ms - a.ms);
      this.slowest.length = Math.min(WORST, this.slowest.length);
    }
  }

  did(what: Act): void {
    if (this.settle > 0) return;
    let a = this.after.get(what);
    if (!a) this.after.set(what, (a = { times: 0, longest: 0, frame: new Mean(), left: 0 }));
    a.times++;
    a.left = 3;
  }

  /** How many of a hundred pictures were as long as each class of LENGTHS allows. */
  get lengths(): number[] {
    const n = LENGTHS.map(() => 0);
    this.steps.forEach((count, k) => (n[LENGTHS.findIndex((most) => (k + 0.5) * STEP < most)]! += count));
    return n.map((v) => (v / this.frame.n) * 100);
  }

  /** How many of a hundred pictures were clearly longer or shorter than the one before. That is what stutter looks like, at any speed. */
  get unevenness(): number {
    return (this.uneven / this.frame.n) * 100;
  }

  /** Time on the graphics card. It is known some pictures later. */
  addCard(ms: number): void {
    if (this.settle > 0) return;
    this.card.add(ms);
    this.minute().card.add(ms);
  }

  private minute(): Minute {
    const k = Math.floor(this.time / 60);
    while (this.minutes.length <= k) this.minutes.push(new Minute());
    return this.minutes[k]!;
  }

  /** So many of a hundred pictures were at least this quick. */
  share(percent: number): number {
    let left = Math.ceil((this.frame.n * percent) / 100);
    let k = 0;
    while (k < STEPS && (left -= this.steps[k]!) > 0) k++;
    return (k + 1) * STEP;
  }

  /** How much slower the last whole minute was than the first, in percent. Null before there are two. */
  get drift(): number | null {
    const whole = this.minutes.filter((m) => (m.frame.sum / 1000) >= WHOLE);
    const first = whole[0];
    const last = whole[whole.length - 1];
    if (!first || !last || first === last) return null;
    // The time between pictures follows the screen. The card tells more, if it can be asked.
    const by = (m: Minute): number => (first.card.n && last.card.n ? m.card.value : m.frame.value);
    return (by(last) / by(first) - 1) * 100;
  }
}

const ms = (v: number): string => v.toFixed(1);
const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class Timing {
  private readonly stretches: Stretch[] = [];
  private now: Stretch | null = null;
  private stops = 0;

  /** One picture: milliseconds since the last one, and those that the processor worked on it. */
  add(frame: number, cpu: number, s: Scene): void {
    if (!(frame > 0) || frame > PAUSE) return;
    const was = this.now?.scene;
    if (!was || was.level !== s.level || was.light !== s.light || was.width !== s.width || was.height !== s.height || was.by !== s.by) this.stretches.push((this.now = new Stretch({ ...s })));
    this.now!.add(frame, cpu);
  }

  /** Call it in the picture in which it happens, before `add`. */
  did(what: Act): void {
    this.now?.did(what);
  }

  addCard(time: number): void {
    this.now?.addCard(time);
  }

  /** The graphics card has given up and come back. */
  stopped(): void {
    this.stops++;
    this.now = null;
  }

  get empty(): boolean {
    return this.stretches.every((s) => s.frame.n === 0);
  }

  report(d: Device): string {
    const out = ['Downtown Abyss, frame times', '', `Version: ${d.version}`, `Card: ${d.card}`, `Browser: ${d.browser}`, `Screen: ${d.screen}`, `Processor cores: ${d.cores}${d.memory ? `, memory: ${d.memory} GB or more` : ''}`, ...(d.host ?? [])];
    if (this.stops) out.push(`The graphics card stopped and came back: ${this.stops}`);
    for (const s of this.stretches) {
      if (s.frame.n === 0) continue;
      const { level, light, width, height, ratio, by } = s.scene;
      out.push('', `${level} (${by}), ${light} light, ${width} x ${height}, pixel ratio ${ratio.toFixed(2)}, ${clock(s.time)} played`);
      out.push(`  Between pictures: ${ms(s.frame.value)} ms on average (${Math.round(1000 / s.frame.value)} per second), 95 of 100 within ${ms(s.share(95))} ms, 99 of 100 within ${ms(s.share(99))} ms`);
      out.push(`  Uneven: ${ms(s.unevenness)} % of the pictures were over ${UNEVEN} ms longer or shorter than the one before`);
      out.push(`  Lengths: ${s.lengths.map((v, k) => `${LENGTHS[k] === Infinity ? `longer ${ms(v)}` : `up to ${LENGTHS[k]} ms ${ms(v)}`} %`).join(', ')}`);
      for (const [what, a] of s.after) if (a.frame.n > 0) out.push(`  Right after ${what} (${a.times} times): ${ms(a.frame.value)} ms on average, ${ms(a.longest)} ms at the longest`);
      out.push(`  Processor: ${ms(s.cpu.value)} ms`);
      out.push(`  Graphics card: ${s.card.n ? `${ms(s.card.value)} ms` : 'this browser does not tell'}`);
      out.push(`  Slowest: ${s.slowest.map((w) => `${ms(w.ms)} ms at ${clock(w.at)}`).join(', ')}`);
      out.push(`  Minute by minute: ${s.minutes.filter((m) => m.frame.n).map((m) => ms(m.frame.value) + (m.card.n ? ` (card ${ms(m.card.value)})` : '')).join(', ')}`);
      const { drift } = s;
      out.push(`  Over time: ${drift === null ? 'too short to tell, it takes two minutes' : drift > 8 ? `${Math.round(drift)} percent slower at the end than at the beginning` : drift < -8 ? `${Math.round(-drift)} percent faster at the end than at the beginning` : 'as fast at the end as at the beginning'}`);
    }
    out.push('', 'The time between pictures is never shorter than the screen allows. How hard the device works is shown by the times of processor and graphics card.', '');
    return out.join('\n');
  }
}
