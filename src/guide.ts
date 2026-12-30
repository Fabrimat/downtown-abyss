/**
 * What the first runs explain, one thing at a time and by doing it. This file only decides what
 * is to be learned next and when it has been learned. It never stops the game, and how a step
 * looks is up to the interface.
 */
import type { Pointer } from './ui/guide';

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
  /** Mutation cards are on the table. */
  cards: boolean;
  /** Different kinds in the chain. */
  variety: number;
  /** Stamps on the file, and times the case file was opened. */
  stamps: number;
  files: number;
  /** A crew of the Department that is about to do something. */
  threat: 'none' | 'mixer' | 'lid' | 'crawler' | 'tender';
  /** Somebody who counts for the file sees the hole, so the eye on the folder is open. */
  seen: boolean;
  /** The hole is on water. */
  afloat: boolean;
  /** A burning building in sight. */
  fire: boolean;
  /** Permits stamped in this run. */
  permits: number;
}

export type StepId =
  | 'move' | 'eat' | 'signs' | 'grow' | 'hunger' | 'gulp' | 'map' | 'cards' | 'chain'
  | 'stamp' | 'seen' | 'mixer' | 'lid' | 'crawler' | 'tender' | 'water' | 'fire' | 'permit';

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
  /** Whether the player does it without having been told. Then it is never shown. */
  known?(s: Scene): boolean;
  /** Seconds until it goes away by itself. With `again` it comes back, until it is done. */
  limit: number;
  again?: boolean;
  /** Cannot wait: it takes the place of what can, and is gone with its reason. */
  urgent?: boolean;
  needs?: keyof GuideOptions;
}

/** Seconds a step can be read at least, and the rest between two of them. */
const LEAST = 2.2;
const REST = 1.6;
/** Seconds until such a step comes back within the same run. */
const LATER = 60;
/** Metres that count as having steered. */
const STEERED = 6;

/** Core steps in their order, then the others by importance. */
export const STEPS: readonly Step[] = [
  { id: 'move', at: 'hole', core: true, limit: Infinity, when: () => true, done: (s) => s.moved > STEERED, known: (s) => s.moved > STEERED },
  { id: 'eat', at: 'fits', core: true, limit: Infinity, when: (s) => s.fits > 0, done: (s, f) => s.eaten >= f.eaten + 2, known: (s) => s.eaten >= 3 },
  { id: 'signs', at: 'fits', core: true, limit: Infinity, needs: 'marks', when: (s) => s.fits > 0, done: (s, f) => s.eaten >= f.eaten + 3 },
  { id: 'hunger', at: 'fullness', core: true, limit: Infinity, needs: 'hunger', when: (s) => s.hunger < 88, done: (s, f) => s.eaten >= f.eaten + 3 },
  { id: 'gulp', at: 'gulp', core: true, limit: 20, again: true, when: (s) => s.reach > 0, done: (s, f) => s.gulps > f.gulps, known: (s) => s.gulps > 1 },
  { id: 'grow', at: 'level', core: true, limit: 20, again: true, when: (s) => s.eaten >= 8, done: (s, f) => s.larger > f.larger || s.level > f.level },
  { id: 'chain', at: 'chain', core: true, limit: 20, again: true, when: (s) => s.variety > 1, done: (s, f) => s.variety > Math.max(2, f.variety), known: (s) => s.variety > 3 },
  // The game rests behind the cards, so there is all the time in the world.
  { id: 'cards', at: 'cards', core: true, limit: Infinity, needs: 'cards', when: (s) => s.cards, done: (s) => !s.cards },
  { id: 'map', at: 'map', core: true, limit: 20, again: true, when: (s) => s.time > 70, done: (s, f) => s.maps > f.maps, known: (s) => s.maps > 0 },

  { id: 'lid', at: 'threat', core: false, limit: 7, urgent: true, when: (s) => s.threat === 'lid', done: () => false },
  { id: 'crawler', at: 'threat', core: false, limit: 7, urgent: true, when: (s) => s.threat === 'crawler', done: () => false },
  { id: 'tender', at: 'threat', core: false, limit: 7, urgent: true, when: (s) => s.threat === 'tender', done: () => false },
  { id: 'mixer', at: 'threat', core: false, limit: 7, urgent: true, when: (s) => s.threat === 'mixer', done: () => false },
  { id: 'stamp', at: 'stamps', core: false, limit: 10, when: (s) => s.stamps > 0, done: (s, f) => s.files > f.files, known: (s) => s.files > 0 },
  { id: 'seen', at: 'stamps', core: false, limit: 8, when: (s) => s.seen, done: (s) => !s.seen },
  { id: 'water', at: 'place', core: false, limit: 8, when: (s) => s.afloat, done: (s) => !s.afloat },
  { id: 'fire', at: 'place', core: false, limit: 8, when: (s) => s.fire, done: (s) => !s.fire },
  { id: 'permit', at: 'permit', core: false, limit: 7, when: (s) => s.permits > 0, done: () => false },
];

const [MOVE, EAT, CARDS] = (['move', 'eat', 'cards'] as const).map((id) => STEPS.find((s) => s.id === id)!) as [Step, Step, Step];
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

/** What somebody has learned who has played before there was anything to learn. */
export const veteran = (): Learned => Object.fromEntries(STEPS.map((s) => [s.id, OVER]));

export interface GuideOptions {
  /** Whether hunger and mutation cards are part of this run, and whether the signs on things that fit are on. */
  hunger: boolean;
  cards: boolean;
  marks: boolean;
}

export class Guide {
  /** What is explained right now. */
  step: Step | null = null;
  private age = 0;
  private rest = 0.8;
  private from: Scene | null = null;
  /** When a step went away that was not done. */
  private readonly missed = new Map<StepId, number>();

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

  /** Moving and eating are learned. Nobody can learn anything else before that. */
  get basic(): boolean {
    return this.over(MOVE) && this.over(EAT);
  }

  /** Whether an urgent step can come out right now, or is out already. Nothing takes the place of the cards or of another urgent one. */
  tells(id: StepId): boolean {
    const step = STEPS.find((s) => s.id === id)!;
    const now = this.step;
    return this.basic && !this.over(step) && this.possible(step) && (!now || now === step || (now !== CARDS && !now.urgent));
  }

  /** True when what is shown has changed. `seen` is false while something else stands in its place: nobody can read it then. */
  update(dt: number, s: Scene, seen = true, hints = 1): boolean {
    const { step } = this;
    for (const t of STEPS) if (t !== step && t.known?.(s)) this.learned[t.id] = OVER;
    if (!step) {
      this.rest -= dt * hints;
      const next = this.next(s);
      // Cards do not wait, or they would be gone. Neither does a lid.
      if (!next || (this.rest > 0 && next !== CARDS && !next.urgent)) return false;
      this.step = next;
      this.age = 0;
      this.from = { ...s };
      // However often it was shown: only doing it makes it learned.
      this.learned[next.id] = Math.min(OVER - 1, (this.learned[next.id] ?? 0) + 1);
      return true;
    }
    if (seen) this.age += dt / hints;
    if (step === CARDS) return s.cards ? false : this.close(true);
    // Those take the place of whatever can wait. That comes back later.
    const sooner = this.sooner(s);
    if (sooner && (sooner === CARDS || !step.urgent)) return this.giveBack();
    if (step.urgent && !step.when(s)) return this.age >= LEAST ? this.close(true) : this.giveBack();
    // Done while something else covered it: then it need not come out again.
    if (step.done(s, this.from!) && (this.age >= LEAST || !seen)) return this.close(true);
    if (this.age < step.limit) return false;
    // Nobody has learned it yet, so it is shown again later. Meanwhile the others get their turn.
    if (step.again) this.missed.set(step.id, s.time);
    return this.close(!step.again);
  }

  /** What cannot wait, if there is something of that kind. */
  private sooner(s: Scene): Step | null {
    // The game rests behind the cards, so nothing else is urgent.
    if (s.cards) return this.over(CARDS) || !this.possible(CARDS) ? null : CARDS;
    if (!this.basic) return null;
    for (const t of STEPS) if (t.urgent && !this.over(t) && this.possible(t) && t.when(s)) return t;
    return null;
  }

  /** The first step that is left and has a reason. */
  private next(s: Scene): Step | null {
    const sooner = this.sooner(s);
    if (sooner || s.cards) return sooner;
    for (const t of STEPS) {
      if (this.over(t) || !this.possible(t) || s.time < (this.missed.get(t.id) ?? -Infinity) + LATER) continue;
      if (t.when(s)) return t;
      if (t === MOVE || t === EAT) return null;
    }
    return null;
  }

  /** Ends a step that hardly anybody can have read, as if it had not been shown. */
  private giveBack(): true {
    this.learned[this.step!.id]!--;
    return this.close(false);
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
    Object.assign(this.learned, veteran());
    this.step = null;
  }
}
