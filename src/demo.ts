/**
 * Shows how to steer while nobody does: the stick, keys, a mouse or a gamepad goes through the directions, and
 * the hole follows. It gives way to the player at once, and comes back when nothing happens for a while.
 * How it looks is in ui/acting.ts.
 */
import type { Act } from './keys';
import type { Hand } from './ui/steps';

/** One moment of the show. */
export interface Moment {
  /** Whether the glass, the button or the stick is held. */
  down: boolean;
  /** Where it is pushed, length at most 1. */
  x: number;
  z: number;
  /** The key that is down. */
  key: Act | null;
  /** 0 to 1: how far it has come in. */
  here: number;
}

/** Seconds: it comes in, touches the glass, goes to each side and rests there, goes round once, lets go, and is away for a moment. */
const COMES = 0.5;
const TOUCHES = 0.4;
const GOES = 0.3;
const RESTS = 0.6;
const ROUND = 2.4;
const LEAVES = 0.5;
const AWAY = 0.7;
/** The sides in the order in which the stick goes to them. */
const SIDES: readonly [Act, number, number][] = [['up', 0, -1], ['right', 1, 0], ['down', 0, 1], ['left', -1, 0]];
/** All sides, the round, and back to the middle. */
const PUSHED = SIDES.length * (GOES + RESTS) + ROUND + GOES;
const TURN = COMES + TOUCHES + PUSHED + LEAVES + AWAY;
/** Keys: each is held, and let go for a moment. */
const HOLD = 0.8;
const GAP = 0.3;
const WAYS: readonly [Act, number, number][] = [['right', 1, 0], ['down', 0, 1], ['left', -1, 0], ['up', 0, -1]];
const KEYS = COMES + WAYS.length * (HOLD + GAP) + AWAY;
/** With less movement: seconds for each of the still pictures. */
const STILL = 1.8;

const soft = (t: number): number => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** How long one showing takes. */
export const lasts = (by: Hand, calm: boolean): number => (calm ? STILL * (WAYS.length + 1) : by === 'keys' ? KEYS : TURN);

/** What is to be seen `t` seconds into a showing. */
export function momentOf(by: Hand, t: number, calm: boolean): Moment {
  const none: Moment = { down: false, x: 0, z: 0, key: null, here: 1 };
  if (calm) {
    // First what it is, then each direction.
    const way = (by === 'keys' ? WAYS : SIDES)[Math.floor(t / STILL) - 1];
    return way ? { ...none, down: true, key: way[0], x: way[1], z: way[2] } : none;
  }
  if (by === 'keys') {
    const at = t - COMES;
    const way = WAYS[Math.floor(at / (HOLD + GAP))];
    return way && at >= 0 && at % (HOLD + GAP) < HOLD ? { ...none, down: true, key: way[0], x: way[1], z: way[2] } : none;
  }
  if (t < COMES) return { ...none, here: soft(t / COMES) };
  const at = t - COMES - TOUCHES;
  if (at < 0) return { ...none, down: true };
  if (at < PUSHED) return { ...none, down: true, ...pushed(at) };
  return { ...none, here: 1 - soft((at - PUSHED) / LEAVES) };
}

/** Where the stick is, `t` seconds after it was touched. */
function pushed(t: number): { x: number; z: number } {
  const k = Math.floor(t / (GOES + RESTS));
  const side = SIDES[k];
  if (side) {
    const [, x, z] = side;
    const [, fx, fz] = SIDES[k - 1] ?? [null, 0, 0];
    const by = soft((t - k * (GOES + RESTS)) / GOES);
    return { x: fx + (x - fx) * by, z: fz + (z - fz) * by };
  }
  // Once round with the clock, from the left and back there, and then to the middle.
  const at = t - SIDES.length * (GOES + RESTS);
  const a = Math.PI * (1 + 2 * Math.min(1, at / ROUND));
  const out = 1 - soft((at - ROUND) / GOES);
  return { x: Math.cos(a) * out, z: Math.sin(a) * out };
}

/** Seconds without the player until it is shown again. */
const PATIENCE = 3;

/** Whoever sits at a mouse has keys as well, and sees both in turn: the keys twice, then the mouse. */
export const desk = (hand: Hand): boolean => hand === 'keys' || hand === 'mouse';

export class Demo {
  /** What is to be seen now, or null. */
  now: Moment | null = null;
  /** What it is shown with. */
  by: Hand = 'touch';
  /** Whether the hole follows the show, and not the player. */
  steers = false;
  /** Whether somebody is being shown something, also when the hole stays where it is. */
  shows = false;
  private t = 0;
  private turns = 0;
  private quiet = PATIENCE;
  private hand: Hand | null = null;

  stop(): void {
    this.now = null;
    this.steers = this.shows = false;
    this.t = 0;
    this.quiet = PATIENCE;
  }

  private turn(hand: Hand): Hand {
    return !desk(hand) ? hand : this.turns % 3 === 2 ? 'mouse' : 'keys';
  }

  /** `on` while there is something to show, and `busy` while the player steers. True while the show steers the hole. */
  update(dt: number, on: boolean, busy: boolean, hand: Hand, calm: boolean): boolean {
    if (!on) {
      this.stop();
      return false;
    }
    this.quiet = busy ? 0 : this.quiet + dt;
    if (this.quiet < PATIENCE) {
      this.t = 0;
      this.steers = this.shows = false;
      // The drawn keys stay, and go down with those of the player. Everything else would be in the way.
      if (hand === 'keys') this.by = hand;
      this.now = hand === 'keys' ? { down: false, x: 0, z: 0, key: null, here: 1 } : null;
      return false;
    }
    if (hand !== this.hand && !(this.hand && desk(hand) && desk(this.hand))) this.t = this.turns = 0;
    else this.t += dt;
    this.hand = hand;
    this.shows = true;
    this.by = this.turn(hand);
    if (this.t >= lasts(this.by, calm)) {
      this.t = 0;
      this.turns++;
      this.by = this.turn(hand);
    }
    this.now = momentOf(this.by, this.t, calm);
    // With less movement the city stays where it is, too.
    this.steers = !calm;
    return this.steers;
  }
}
