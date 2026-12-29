/** A car park along the front of a large place: a way in from the road, and two rows of cars with a lane between them. */
import type { Rng } from '../../core/rng';
import { parked } from '../fleet';
import type { Crowd } from './crowds';
import { SURFACE } from './ground';
import type { Plot } from './plot';

const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
/** The middle of the lane between the two rows, how wide it is, and how long the cars stand. */
const LANE = 9;
const AISLE = 6.4;
const BAY = 5;
/** Half of what such another way takes. */
const ASIDE = 2.2;
/** Metres from the road to behind the second row, where the rest of the place begins, and to the end of the lane, where a path may go on. */
export const CARS_END = LANE + AISLE / 2 + BAY;
export const LANE_END = LANE + AISLE / 2;

/**
 * `end` is half of its width, `way` the width of the way in, and `when` says at which hours it is how full.
 * `through`: another way leads from the lane to the back there, and nobody parks on it.
 */
export function layCars(p: Plot, rng: Rng, end: number, way: number, when: Crowd, through = NaN): void {
  const [near, far] = [LANE - AISLE / 2, LANE_END];
  p.pad(-way / 2, way / 2, 0, near, SURFACE.asphalt, ASPHALT);
  p.pad(-end, end, near, far, SURFACE.asphalt, ASPHALT);
  p.drive(0, way, [0, 0, 0, LANE, -end + 1, LANE, end - 1, LANE, 0, LANE], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  for (const [b, look] of [[near - BAY / 2, -1], [far + BAY / 2, 1]] as const) {
    for (const s of [-1, 1]) {
      const [a0, a1] = [way / 2 + 1, end];
      p.pad(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), b - BAY / 2, b + BAY / 2, SURFACE.asphalt, ASPHALT);
      for (let a = a0 + 0.3; a < a1; a += 3) {
        if (b > LANE && Math.abs(s * a + s * 1.5 - through) < 1.5 + ASIDE) continue;
        p.pad(s * a - 0.06, s * a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
        if (a + 3 < a1) {
          const [key, tint] = parked(rng, 'visit');
          p.car(when, rng.next(), key, s * (a + 1.5), b, rng.chance(0.7) ? look : -look, tint);
        }
      }
    }
  }
}
