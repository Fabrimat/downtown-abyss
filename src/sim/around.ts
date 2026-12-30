/**
 * Several holes in one city. Whatever moves looks at the hole that is closest to it, and only goes
 * away where it is far from all of them. Whoever plays alone has one, and then nothing in here chooses.
 */
import type { Lens } from './lens';
import type { Obj } from './world';

/** A hole, and how far the city lives around it. */
interface Place {
  readonly x: number;
  readonly z: number;
  readonly r: number;
  readonly range: number;
}

/** What is told to everything that moves. `all` is only there when the city has several holes, and this one is among them. */
export interface Around<E> extends Place {
  readonly all?: readonly E[] | undefined;
}

/** Somebody who is in the city: their hole, and what they see. */
export interface Eye {
  x: number;
  z: number;
  r: number;
  vx: number;
  vz: number;
  readonly lens: Lens;
  /** How many mixers the Department wants to have after this hole. */
  wanted?: number;
  /** Is the big operation on there? */
  siege?: boolean;
  /** Highly wanted, and not left alone just now. */
  high?: boolean;
  /** Nothing is heard of its page. */
  away?: boolean;
}

/** The one whose rim is closest to a place. */
export function nearest<E extends Around<E>>(env: E, x: number, z: number, all: readonly E[] | undefined = env.all): E {
  if (!all) return env;
  let best = env;
  let least = Infinity;
  for (const e of all) {
    const d = Math.hypot(x - e.x, z - e.z) - e.r;
    if (d < least) [best, least] = [e, d];
  }
  return best;
}

/** Does it hold for all of them? */
export function forAll<E extends { readonly all?: readonly E[] | undefined }>(env: E, holds: (e: E) => boolean): boolean {
  return env.all ? env.all.every(holds) : holds(env);
}

/** One in so many comes to whoever is next instead: where there is only water nobody can, and it would stay the emptiest for ever. */
const OTHERS = 3;
let asked = 0;

/** The one with the emptiest streets around it: there the next one comes. */
export function emptiest<E extends Around<E>>(env: E, list: readonly { readonly active: boolean; readonly obj: Obj }[]): E {
  const { all } = env;
  if (!all || all.length < 2) return env;
  if (++asked % OTHERS === 0) return all[(asked / OTHERS) % all.length]!;
  let best = env;
  let least = Infinity;
  for (const e of all) {
    let n = 0;
    for (const { active, obj } of list) if (active && Math.hypot(obj.x - e.x, obj.z - e.z) < e.range * 1.1) n++;
    const full = n / (e.range * e.range);
    if (full < least) [best, least] = [e, full];
  }
  return best;
}

/** How much of the city around each of them is not around one of those before it, from 0 to 1. */
export function shares(all: readonly Place[]): number[] {
  return all.map((e, k) => {
    let own = 1;
    for (const o of all.slice(0, k)) own = Math.min(own, Math.hypot(e.x - o.x, e.z - o.z) / (e.range + o.range));
    return own;
  });
}
