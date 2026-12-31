/* eslint-disable @typescript-eslint/no-unused-vars -- what it will need, so that its callers are written already */
/** The machine that guards the boss's office. For now it only stands there. */
import type { Source } from '../difficulty';
import type { Room, RoomEvent, Visitor } from './room';

export class Sprayer {
  phase: 'rest' | 'warn' | 'spray' = 'rest';
  /** Seconds in this phase. */
  t = 0;
  /** Which way it looks. */
  yaw = 0;

  update(
    _dt: number,
    _room: Room,
    _visitors: readonly Visitor[],
    _tuning: Source['tuning'],
    _on: (e: RoomEvent, thing: number, who: Visitor) => void,
  ): void {}
}
