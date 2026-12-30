/** The numbers that make the game: growth, hunger, chains, levels and attention. No side effects. */
import { clamp } from '../core/math';
import { CATEGORIES, type Category } from './archetypes';

export const START_RADIUS = 0.85;
export const GROWTH_BASE = 8;
export const GROWTH_POWER = 0.29;
/** Growth slows down past this radius, so the camera never leaves the city behind. */
export const SOFT_CAP = 13;

export function radiusForMass(mass: number): number {
  const r = START_RADIUS * Math.pow(1 + mass / GROWTH_BASE, GROWTH_POWER);
  return r <= SOFT_CAP ? r : SOFT_CAP + 9 * (1 - Math.exp(-(r - SOFT_CAP) / 22));
}

/** Growth slows down past the soft cap, and never gets further than this. */
export const LARGEST = SOFT_CAP + 9;

/** The mass that makes a hole this large. */
export function massForRadius(radius: number): number {
  const r = radius <= SOFT_CAP ? radius : SOFT_CAP - 22 * Math.log(1 - (Math.min(radius, LARGEST - 0.01) - SOFT_CAP) / 9);
  return GROWTH_BASE * Math.max(0, Math.pow(r / START_RADIUS, 1 / GROWTH_POWER) - 1);
}

/** Mass gained for an object that needs a hole of this radius. */
export function massOf(need: number, worth = 1): number {
  return 3 * Math.pow(need, 1.7) * worth;
}

/** Nobody is a crumb: a person always counts as at least this fraction of the hole. */
export const PERSON_RATIO = 0.12;

export function canSwallow(need: number, radius: number, bite = 1): boolean {
  return need <= radius * bite;
}

/** Percentage points of hunger restored. Crumbs stop being food as the hole grows. */
export function feedOf(need: number, radius: number, worth = 1): number {
  const ratio = clamp(need / radius, 0, 1.2);
  return clamp(9.5 * Math.pow(ratio, 1.7) * Math.sqrt(worth), 0, 30);
}

/** A hole that stays as it is gets used to itself: every mutation it goes without slows its hunger by this much. */
const STEADY = 0.05;
export const steady = (without: number): number => 1 / (1 + STEADY * without);

/**
 * What hunger comes close to in a long run, per second: in the middle of plenty, and where there is
 * nothing. A town gives about 10 a second to who eats what lies ahead, and 3 to 4 to who just goes straight on. More of it is in larder.ts.
 */
export const FEAST = 11;
export const FAST = 1.2;
/** Seconds that make the middle of plenty ask for one more. Where there is nothing it takes twice as long. */
const LONGER = 1200;

/**
 * Percentage points of hunger lost per second. It always rises, but ever more slowly, because what
 * a street offers does not grow with the clock either. `plenty`, 0 to 1, is what there is to eat around.
 */
export function drainRate(seconds: number, drain = 1, night = 0, plenty = 1): number {
  const wish = 1.9 + seconds / 115 + (seconds / 460) ** 2 + (seconds / 900) ** 3;
  const top = FAST + (FEAST - FAST) * plenty + (seconds / LONGER) * (0.5 + 0.5 * plenty);
  return (wish / Math.cbrt(1 + (wish / top) ** 3)) * drain * (1 + 0.2 * night);
}

/** Total mass needed to reach a level. Level 1 is where a run starts. */
export function massForLevel(level: number): number {
  return level <= 1 ? 0 : 15 * Math.pow(level - 1, 3);
}

export function speedFor(radius: number, speed = 1): number {
  return (6.2 + 1.15 * radius) * speed;
}

/** How a slope changes the speed. `grade` is metres up per metre travelled, negative downhill. */
export function climb(grade: number): number {
  return grade > 0 ? Math.max(0.5, 1 - 1.15 * grade) : Math.min(1.4, 1 - 0.9 * grade);
}

export function scoreFor(need: number, worth: number, multiplier: number): number {
  return Math.max(1, Math.round(10 * massOf(need, worth))) * multiplier;
}

/** Seconds a starving hole survives before it closes. */
export const CLOSING_TIME = 6;
/** Without hunger: seconds until a hole of any size is shovelled shut when nothing falls into it. */
export const FILL_TIME = 540;
/** How much of that a bite undoes, for each percentage point of hunger that it would restore. */
export const DIG = 0.02;
/** A bite that the hole went for undoes at least this much, or a tiny one that is hardly ever moved would lose. */
export const DIG_LEAST = 0.3;
/** Seconds after a move or a gulp in which a bite counts as gone for. */
export const DIG_TIME = 4;
/** Radius at which there is no hole left to speak of. */
export const SHUT = 0.35;

/** The radius that is left when this part of the hole, 0 to 1, is filled in. Slow at first: what still has its size can still eat. */
export const filledRadius = (r: number, filled: number): number => r - (r - SHUT) * filled * filled;

/** Different categories in one chain that make a square meal. */
export const SQUARE_MEAL = 5;

/**
 * A chain grows with every bite taken before the timer runs out. The multiplier is the
 * number of different categories in it, so a varied diet beats a big pile of the same.
 */
export class Chain {
  count = 0;
  mask = 0;
  timer = 0;
  /** Seconds the timer started from. */
  span = 1;
  /** When the time is up, the chain loses one kind and gets this many seconds more. 0 ends it. */
  linger = 0;

  get variety(): number {
    let n = 0;
    for (let m = this.mask; m; m &= m - 1) n++;
    return n;
  }

  get multiplier(): number {
    return Math.max(1, this.variety);
  }

  has(cat: Category): boolean {
    return (this.mask & (1 << CATEGORIES.indexOf(cat))) !== 0;
  }

  /** Adds a bite. Returns true when it completes a square meal. */
  bite(cat: Category, need: number, radius: number, window: number): boolean {
    // Crumbs neither start nor extend a chain once the hole has outgrown them. People always do.
    if (cat !== 'people' && need < radius * 0.09) return false;
    this.count++;
    this.mask |= 1 << CATEGORIES.indexOf(cat);
    this.timer = this.span = window;
    return this.variety >= SQUARE_MEAL;
  }

  tick(dt: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer > 0) return;
    if (this.linger > 0 && this.variety > 1) {
      this.mask &= this.mask - 1;
      this.timer = this.span = this.linger;
    } else this.reset();
  }

  reset(): void {
    this.count = 0;
    this.mask = 0;
    this.timer = 0;
  }
}

/** Attention of the Department of Subsidence, 0 to 5. */
export function attentionGain(cat: Category, need: number, radius: number): number {
  const size = clamp(need / radius, 0, 1);
  const weight: Record<Category, number> = { street: 0.012, people: 0.03, animals: 0.012, nature: 0.012, vehicles: 0.045, rail: 0.08, buildings: 0.06, civic: 0.1 };
  return weight[cat] * (0.3 + size * 0.7);
}

/** How fast the clock runs that keeps the file from getting thin: while somebody has the hole in sight, and while nobody does. */
export const CLOCK = { seen: 1.3, unseen: 0.5 };

/** `seconds` are those of that clock. */
export function attentionDecay(attention: number, seconds: number, night: number, dt: number): number {
  const floor = Math.min(2.2, seconds / 150);
  const next = attention - dt * (0.02 + 0.03 * night + attention * 0.017);
  // Below its usual level, for example after a closed case, it creeps back up.
  return clamp(Math.max(next, Math.min(floor, attention + dt * 0.03)), 0, 5);
}
