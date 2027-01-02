/**
 * Slow motion for a great moment: the clock is slowed and then comes back, the rules are not touched.
 * `rate` is the speed of the game meanwhile, `hold` the seconds of real time at that speed, `back` the seconds to
 * come back softly after them.
 */
export const SLOW = {
  /** An office of the Department comes down. */
  office: { rate: 0.38, hold: 0.32, back: 0 },
  /** The desk of the boss is eaten. */
  desk: { rate: 0.3, hold: 0.3, back: 0.15 },
  /** A great building comes down, weakened from inside. Monuments later. */
  collapse: { rate: 0.33, hold: 0.6, back: 0.4 },
} as const;

export type SlowKind = keyof typeof SLOW;

export class SlowMotion {
  private kind: SlowKind | null = null;
  private age = 0;

  /** A shorter one does not cut off a longer one. */
  start(kind: SlowKind): void {
    if (this.kind && this.left(this.kind, this.age) >= this.left(kind, 0)) return;
    this.kind = kind;
    this.age = 0;
  }

  /** How fast the game runs for the next `real` seconds: 1 is as ever. */
  step(real: number): number {
    if (!this.kind) return 1;
    const { rate, hold, back } = SLOW[this.kind];
    const t = back > 0 ? Math.min(1, Math.max(0, (this.age - hold) / back)) : this.age < hold ? 0 : 1;
    const speed = rate + (1 - rate) * t * t * (3 - 2 * t);
    this.age += real;
    if (this.age >= hold + back) this.kind = null;
    return speed;
  }

  stop(): void {
    this.kind = null;
  }

  private left(kind: SlowKind, age: number): number {
    return SLOW[kind].hold + SLOW[kind].back - age;
  }
}
