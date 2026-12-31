/**
 * What stands inside a building. Written by hand and the same in every one of its kind, so that one bit a thing is
 * enough to remember what has gone. Metres, x to the right and z towards the camera, the middle of the hall at 0, 0.
 */
import type { ArchKey } from '../archetypes';
import type { THINGS } from './numbers';

export type ThingKind = keyof typeof THINGS;

export interface Spot {
  x: number;
  z: number;
}

export interface Rect {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** `turn` 1: a quarter turn, `a` and `b` change places. */
export interface Thing {
  kind: ThingKind;
  x: number;
  z: number;
  turn: 0 | 1;
}

export interface Floor {
  w: number;
  d: number;
  start: Spot;
  /** A gap in the wall at the camera's side: its middle and half its width. */
  door: (Spot & { half: number }) | null;
  /** A room of glass that stays shut until enough of the hall is gone. */
  vault: Rect | null;
  things: readonly Thing[];
}

/** Things are numbered through all floors. A new `layout` number forgets what had gone, but not that it was weakened. */
export interface Interior {
  id: 'foundry';
  layout: number;
  floors: readonly Floor[];
}

function foundry(): Floor {
  const things: Thing[] = [];
  const put = (kind: ThingKind, x: number, z: number): void => {
    things.push({ kind, x, z, turn: 0 });
  };
  for (const z of [-6, 2, 10]) {
    // The start is in the last row, which stays clear around it.
    for (let x = -24; x <= 24; x += 3) if (z !== 10 || Math.abs(x) > 3) put('belt', x, z);
  }
  for (const x of [-24, -12, 12, 24]) put('furnace', x, -17);
  for (const x of [-18, -6, 6, 18]) put('press', x, -2);
  for (const x of [-27, -23, -19, 19, 23, 27]) for (const z of [15, 19]) put('desk', x, z);
  for (const x of [-29, 29]) for (const z of [-10, -6, 2, 6, 10]) put('shelf', x, z);
  for (const z of [6, -10, -13]) {
    for (let k = 0; k < 10; k++) {
      const x = (-260 + 57 * k) / 10;
      // Two would stand in the boss's office: they are by the door.
      if (z === -13 && (k === 4 || k === 5)) put('crate', k === 4 ? -10 : 10, 17);
      else put('crate', x, z);
    }
  }
  put('sprayer', 0, -9);
  put('boss', 0, -18);
  for (const x of [-5, 5]) put('cabinet', x, -18);
  return {
    w: 64,
    d: 44,
    start: { x: 0, z: 13 },
    door: { x: 0, z: 22, half: 2.5 },
    vault: { x0: -7, z0: -21, x1: 7, z1: -12 },
    things,
  };
}

export const FOUNDRY: Interior = { id: 'foundry', layout: 1, floors: [foundry()] };

export const INTERIORS: Partial<Record<ArchKey, Interior>> = { corkworks: FOUNDRY };
