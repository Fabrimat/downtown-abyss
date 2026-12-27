/** Deterministic hashing and random numbers. Everything in the city derives from these. */

function mix(h: number): number {
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Hash of a seed and up to three integers, as an unsigned 32 bit integer. */
export function hash(seed: number, a: number, b = 0, c = 0): number {
  let h = Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995;
  h = mix(h ^ Math.imul(a | 0, 0x27d4eb2f));
  h = mix(h ^ Math.imul(b | 0, 0x165667b1) ^ 0x3c6ef372);
  h = mix(h ^ Math.imul(c | 0, 0x1b873593) ^ 0x1f83d9ab);
  return h;
}

/** Same as `hash`, mapped to [0, 1). */
export function hash01(seed: number, a: number, b = 0, c = 0): number {
  return hash(seed, a, b, c) / 4294967296;
}

/** Small, fast sequential generator (mulberry32). */
export class Rng {
  private s: number;

  constructor(seed: number) {
    this.s = seed | 0;
  }

  /** Where it stands in its sequence. Set again, it goes on from there. */
  get state(): number {
    return this.s;
  }

  set state(s: number) {
    this.s = s | 0;
  }

  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }

  int(n: number): number {
    return Math.floor(this.next() * n);
  }

  chance(p: number): boolean {
    return this.next() < p;
  }

  pick<T>(items: readonly T[]): T {
    return items[this.int(items.length)]!;
  }
}

/** Turns free text into a seed. */
export function seedFromText(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return mix(h) & 0x7fffffff;
}

/** The same city for the same name, in capitals or not, on any keyboard and in any language. */
export const seedOfCity = (name: string): number => seedFromText(name.toLowerCase().normalize('NFC'));
