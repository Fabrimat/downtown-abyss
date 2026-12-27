import type { ArchKey, Category } from '../sim/archetypes';
import { deepen, matterOf, MATTER, rung, sizeOf, weight, type Cue, type Group } from './cues';

/** Where a sound comes from: `side` from -1 (left edge of the view) to 1, `far` 0 at the hole and 1 at the edge of the view. */
export interface Where {
  side?: number;
  far?: number;
  /** Multiplies the speed, and so the pitch. */
  rate?: number;
  /** Extra level in dB. */
  gain?: number;
  /** A certain take instead of the next one. */
  take?: number;
}

export interface Voice {
  readonly id: number;
  readonly name: string;
  readonly take: number;
  readonly at: number;
  readonly ends: number;
  readonly rate: number;
  /** Final level in dB, before the volume settings. */
  readonly gain: number;
  readonly pan: number;
  readonly bus: Cue['bus'];
  /** Voices that have to be faded out to make room for it. */
  readonly drop: readonly number[];
}

interface Live {
  id: number;
  group: Group;
  rank: number;
  at: number;
  ends: number;
  duck: number;
}

export interface Limits {
  readonly room: Readonly<Record<Group, number>>;
  readonly voices: number;
}

/** Beyond this many view widths nothing is heard. */
const REACH = 1.6;
/** How fast the feeling of a crowd fades, in seconds, and how much quieter it makes each sound at most, in dB. */
const COOL = 1.4;
const HUSH = 9;

/**
 * Decides which sounds are really played, how loud, how high and from which side.
 *
 * A hole in a busy street can swallow thirty things in a second. Playing thirty sounds is noise, so every group has a few
 * places, important sounds take the place of unimportant ones, and the more there is going on the quieter each one becomes.
 * It has no clock and no chance of its own: both are handed in, so the same moments always give the same result.
 */
export class Director {
  private live: Live[] = [];
  private readonly last = new Map<string, number>();
  private readonly turn = new Map<string, number>();
  private heat = 0;
  private heated = 0;
  private next = 1;

  constructor(
    cues: Readonly<Record<string, Cue>>,
    limits: Limits,
    /** Seconds of each take. */
    lengths: (name: string) => readonly number[],
    random: () => number = Math.random,
  ) {
    this.cues = cues;
    this.limits = limits;
    this.lengths = lengths;
    this.random = random;
  }

  private readonly cues: Readonly<Record<string, Cue>>;
  private readonly limits: Limits;
  private readonly lengths: (name: string) => readonly number[];
  private readonly random: () => number;

  /** The voice to start, or null when it is better left out. */
  ask(name: string, now: number, where: Where = {}): Voice | null {
    const cue = this.cues[name];
    const takes = this.lengths(name);
    const far = where.far ?? 0;
    if (!cue || takes.length === 0 || far > REACH) return null;
    if (now - (this.last.get(name) ?? -1e9) < cue.gap) return null;

    this.live = this.live.filter((v) => v.ends > now);
    const drop: number[] = [];
    for (const [pool, most] of [
      [this.live.filter((v) => v.group === cue.group), this.limits.room[cue.group]],
      [this.live, this.limits.voices],
    ] as const) {
      if (pool.filter((v) => !drop.includes(v.id)).length < most) continue;
      // The least important one gives way, or an equal one that has said most of what it had to say.
      const out = pool.reduce((a, b) => (b.rank < a.rank || (b.rank === a.rank && b.at < a.at) ? b : a));
      if (out.rank > cue.rank || (out.rank === cue.rank && now - out.at < 0.6 * (out.ends - out.at))) return null;
      drop.push(out.id);
    }

    this.heat *= Math.exp(-(now - this.heated) / COOL);
    this.heated = now;
    const hush = cue.crowd ? HUSH * (1 - Math.exp(-this.heat / 9)) : 0;
    if (cue.crowd) this.heat += 1;

    const take = where.take ?? this.pick(name, takes.length);
    const rate = (where.rate ?? 1) * 2 ** (((this.random() * 2 - 1) * cue.vary) / 12);
    const gain = cue.gain + (where.gain ?? 0) + (this.random() * 2 - 1) * cue.sway - hush - 14 * Math.min(far, REACH) ** 1.5;
    const ends = now + takes[take]! / rate;
    const id = this.next++;
    this.live = this.live.filter((v) => !drop.includes(v.id));
    this.live.push({ id, group: cue.group, rank: cue.rank, at: now, ends, duck: cue.duck });
    this.last.set(name, now);
    return { id, name, take, at: now, ends, rate, gain, pan: Math.max(-0.8, Math.min(0.8, (where.side ?? 0) * 0.8)), bus: cue.bus, drop };
  }

  /** A different take from the last one. */
  private pick(name: string, n: number): number {
    const before = this.turn.get(name) ?? -1;
    const take = n === 1 ? 0 : before < 0 ? Math.floor(this.random() * n) : (before + 1 + Math.floor(this.random() * (n - 1))) % n;
    this.turn.set(name, take);
    return take;
  }

  /** How far music and ambience should step back right now, in dB. */
  duck(now: number): number {
    let most = 0;
    for (const v of this.live) if (v.ends - 0.15 > now) most = Math.max(most, v.duck);
    return most;
  }

  count(now: number): number {
    return this.live.filter((v) => v.ends > now).length;
  }

  reset(): void {
    this.live = [];
    this.last.clear();
    this.heat = 0;
  }
}

export interface Bite {
  key: ArchKey;
  cat: Category;
  /** Hole radius it needs, and how much of the hole it fills, 0 to 1. */
  need: number;
  ratio: number;
  chain: number;
  /** People who went down with it. */
  people: number;
}

/** Everything that is heard when one thing goes down: the throat, what it was made of, who was in it, and the chain. */
export function swallow(d: Director, now: number, b: Bite, where: Where = {}): Voice[] {
  const w = weight(b.need, b.ratio);
  const size = sizeOf(w);
  const rate = deepen(w);
  const matter = matterOf(b.key, b.cat);
  const note = rung(b.chain);
  return [
    d.ask(`eat-${size}`, now, { ...where, rate }),
    matter && d.ask(MATTER[matter][size], now, { ...where, rate }),
    b.people > 0 ? d.ask(b.people > 3 ? 'people-many' : 'people', now, where) : null,
    note >= 0 ? d.ask('chain', now, { take: note }) : null,
  ].filter((v) => v !== null);
}
