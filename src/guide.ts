/**
 * What the first runs explain, one thing at a time and by doing it. This file only decides what
 * is to be learned next and when it has been learned. It never stops the game, and how a step
 * looks is up to the interface.
 */

/** What a step wants the player to look at or to touch. */
export type Pointer = 'hole' | 'fits' | 'level' | 'fullness' | 'gulp' | 'map' | 'cards' | 'chain' | 'stamps' | 'threat' | 'place' | 'permit';

/** What the guide can see of a run. All counts are since the run began. */
export interface Scene {
  /** Seconds played. */
  time: number;
  /** Metres the player has steered. */
  moved: number;
  /** Things that were eaten, and how often something larger began to fit. */
  eaten: number;
  larger: number;
  /** Things in sight that fit. */
  fits: number;
  /** 0 to 100. */
  hunger: number;
  gulps: number;
  /** Things in sight that a gulp would reach, but the hole alone would not. */
  reach: number;
  /** Times the map was opened. */
  maps: number;
  level: number;
  /** Mutation cards are on the table, and how often they were taken or left there. */
  cards: boolean;
  chosen: number;
  /** Different kinds in the chain. */
  variety: number;
  /** Stamps on the file, and times the case file was opened. */
  stamps: number;
  files: number;
  /** A crew of the Department that is about to do something. */
  threat: 'none' | 'mixer' | 'lid' | 'crawler' | 'tender';
  /** The hole is on water. */
  afloat: boolean;
  /** A burning building in sight. */
  fire: boolean;
  /** Permits stamped in this run. */
  permits: number;
}

export type StepId =
  | 'move' | 'eat' | 'signs' | 'grow' | 'hunger' | 'gulp' | 'map' | 'cards' | 'chain'
  | 'stamp' | 'mixer' | 'lid' | 'crawler' | 'tender' | 'water' | 'fire' | 'permit';

export interface Step {
  id: StepId;
  /** Where to look. */
  at: Pointer;
  /** Belongs to the first run and comes in its place. The others come whenever there is a reason. */
  core: boolean;
  /** Whether there is a reason to show it now. */
  when(s: Scene): boolean;
  /** Whether the player has done it. `from` is what the run looked like when the step was shown. */
  done(s: Scene, from: Scene): boolean;
  /** Seconds until it goes away by itself. What was not done is only shown again if `again` says so. */
  limit: number;
  again?: boolean;
  needs?: 'hunger' | 'cards';
}

/** Seconds a step can be read at least, and the rest between two of them. */
const LEAST = 2.2;
const REST = 1.6;
/** Times a step that was not done is shown, over all runs. */
const TRIES = 2;
/** Metres that count as having steered. */
const STEERED = 6;

/** Core steps in their order, then the others by importance. */
export const STEPS: readonly Step[] = [
  { id: 'move', at: 'hole', core: true, limit: Infinity, when: () => true, done: (s) => s.moved > STEERED },
  { id: 'eat', at: 'fits', core: true, limit: Infinity, when: (s) => s.fits > 0, done: (s, f) => s.eaten >= f.eaten + 2 },
  { id: 'signs', at: 'fits', core: true, limit: 9, when: (s) => s.fits > 0, done: (s, f) => s.eaten >= f.eaten + 3 },
  { id: 'hunger', at: 'fullness', core: true, limit: 9, needs: 'hunger', when: (s) => s.hunger < 88, done: (s, f) => s.eaten >= f.eaten + 3 },
  { id: 'gulp', at: 'gulp', core: true, limit: 14, again: true, when: (s) => s.reach > 0, done: (s, f) => s.gulps > f.gulps },
  { id: 'grow', at: 'level', core: true, limit: 12, when: (s) => s.eaten >= 8, done: (s, f) => s.larger > f.larger || s.level > f.level },
  { id: 'chain', at: 'chain', core: true, limit: 10, when: (s) => s.variety > 1, done: (s, f) => s.variety > Math.max(2, f.variety) },
  // The game rests behind the cards, so there is all the time in the world.
  { id: 'cards', at: 'cards', core: true, limit: Infinity, needs: 'cards', when: (s) => s.cards, done: (s, f) => s.chosen > f.chosen },
  { id: 'map', at: 'map', core: true, limit: 14, again: true, when: (s) => s.time > 70, done: (s, f) => s.maps > f.maps },

  { id: 'lid', at: 'threat', core: false, limit: 7, when: (s) => s.threat === 'lid', done: () => false },
  { id: 'crawler', at: 'threat', core: false, limit: 7, when: (s) => s.threat === 'crawler', done: () => false },
  { id: 'tender', at: 'threat', core: false, limit: 7, when: (s) => s.threat === 'tender', done: () => false },
  { id: 'mixer', at: 'threat', core: false, limit: 7, when: (s) => s.threat === 'mixer', done: () => false },
  { id: 'stamp', at: 'stamps', core: false, limit: 10, when: (s) => s.stamps > 0, done: (s, f) => s.files > f.files },
  { id: 'water', at: 'place', core: false, limit: 8, when: (s) => s.afloat, done: (s) => !s.afloat },
  { id: 'fire', at: 'place', core: false, limit: 8, when: (s) => s.fire, done: (s) => !s.fire },
  { id: 'permit', at: 'permit', core: false, limit: 7, when: (s) => s.permits > 0, done: () => false },
];

const CARDS = STEPS.find((s) => s.id === 'cards')!;
const KNOWN: ReadonlySet<string> = new Set(STEPS.map((s) => s.id));

/** What a save remembers: how often each step was shown, and OVER for a step that is learned. Empty is the very beginning. */
export type Learned = Record<string, number>;
const OVER = 9;

export function parseLearned(data: unknown): Learned {
  const out: Learned = {};
  if (typeof data !== 'object' || data === null) return out;
  for (const [id, n] of Object.entries(data)) if (KNOWN.has(id) && typeof n === 'number' && n > 0) out[id] = Math.min(OVER, Math.floor(n));
  return out;
}

/** What two devices have learned together. */
export function joinLearned(a: Learned, b: Learned): Learned {
  const out = { ...a };
  for (const [id, n] of Object.entries(b)) out[id] = Math.max(n, out[id] ?? 0);
  return out;
}

export interface GuideOptions {
  /** Whether hunger and mutation cards are part of this run. */
  hunger: boolean;
  cards: boolean;
}

export class Guide {
  /** What is explained right now. */
  step: Step | null = null;
  private age = 0;
  private rest = 0.8;
  private from: Scene | null = null;

  constructor(
    /** Belongs to the save and is changed in place. */
    readonly learned: Learned,
    private readonly options: GuideOptions,
  ) {}

  private over(s: Step): boolean {
    return (this.learned[s.id] ?? 0) >= OVER;
  }

  private possible(s: Step): boolean {
    return !s.needs || this.options[s.needs];
  }

  /** Everything has been explained that this kind of run can explain. */
  get finished(): boolean {
    return STEPS.every((s) => this.over(s) || !this.possible(s));
  }

  /** The things that nobody can play without are still ahead. */
  get early(): boolean {
    return STEPS.some((s) => s.core && !this.over(s) && this.possible(s));
  }

  /** True when what is shown has changed. */
  update(dt: number, s: Scene): boolean {
    const { step } = this;
    if (!step) {
      this.rest -= dt;
      // Cards do not wait, or they would be gone.
      if (this.rest > 0 && !s.cards) return false;
      const next = this.next(s);
      if (!next) return false;
      this.step = next;
      this.age = 0;
      this.from = { ...s };
      this.learned[next.id] = (this.learned[next.id] ?? 0) + 1;
      return true;
    }
    this.age += dt;
    const done = step.done(s, this.from!);
    if (step === CARDS) return done || !s.cards ? this.close(true) : false;
    if (done && this.age >= LEAST) return this.close(true);
    // The cards take the place of whatever can wait. That comes back later.
    if (s.cards && !this.over(CARDS) && this.possible(CARDS)) {
      this.learned[step.id]!--;
      return this.close(false);
    }
    if (this.age < step.limit) return false;
    return this.close(!step.again || this.learned[step.id]! >= TRIES);
  }

  /** The first step that is left and has a reason. */
  private next(s: Scene): Step | null {
    if (s.cards) return this.over(CARDS) || !this.possible(CARDS) ? null : CARDS;
    for (const t of STEPS) {
      if (this.over(t) || !this.possible(t)) continue;
      if (t.when(s)) return t;
      // Nobody can learn anything else before moving and eating.
      if (t.id === 'move' || t.id === 'eat') return null;
    }
    return null;
  }

  private close(over: boolean): true {
    if (over) this.learned[this.step!.id] = OVER;
    this.step = null;
    this.from = null;
    this.rest = REST;
    return true;
  }

  /** The player knows all that. */
  skip(): void {
    for (const s of STEPS) this.learned[s.id] = OVER;
    this.step = null;
  }
}
