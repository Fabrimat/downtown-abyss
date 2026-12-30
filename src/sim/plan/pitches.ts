/** A camp site: a barrier and a hut at the road, lanes with numbered pitches, and whatever a week outdoors needs. */
import { cos, sin } from '../../core/exact';
import { paint } from '../fleet';
import { Act } from '../folk';
import type { Lot } from './fill';
import { SURFACE } from './ground';
import { largest, type Plot } from './plot';

const PAINT = [0x4aa38a, 0xe98a3c, 0x2f7fa8, 0xd9574a, 0xf0b23a, 0x8c6bb1] as const;
const CLOTH = [0xe98a3c, 0x2f8f9d, 0xd9574a, 0x6f9f4a, 0xf0c04a] as const;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x5b8e55] as const;
const GRAVEL = 0xcdbb94;
const LAWN = 0x8fbe62;
/** Metres between two lanes, half of the width of one, and along a lane from one pitch to the next. */
const LANE = 23;
const HALF = 2.5;
const PITCH = 8.6;
/** Where the first pitch begins, behind the hut. */
const FIRST = 17;

export function pitches(l: Lot): boolean {
  const p = largest(l, 74, 72, 0.6, () => [[0, HALF * 2]]);
  if (!p) return false;
  const { rng } = l;
  const { wide, deep } = p;
  const lanes = wide >= LANE * 2 + 21 ? [-LANE, 0, LANE] : wide >= LANE + 21 ? [-LANE / 2, LANE / 2] : [0];
  const end = deep - 11;
  p.pad(-wide / 2, wide / 2, 0, deep, SURFACE.grass, LAWN, 0);
  // From the road up to the first lanes, and along the front of them.
  p.pad(-HALF, HALF, 0, FIRST - 3, SURFACE.loose, GRAVEL);
  // Up every lane and back again, and over to the next one.
  p.drive(0, HALF * 2, [0, 0, 0, FIRST - 4, ...lanes.flatMap((a) => [a, FIRST - 4, a, end - 1, a, FIRST - 4])], 'both', { surface: SURFACE.loose, colour: GRAVEL });
  p.pad(lanes[0]! - HALF, lanes[lanes.length - 1]! + HALF, FIRST - 6, FIRST - 2, SURFACE.loose, GRAVEL);
  for (const a of lanes) p.pad(a - HALF, a + HALF, FIRST - 3, end, SURFACE.loose, GRAVEL);

  p.put('campbar', 0, 2.2, 0, -1);
  p.put('reception', 8.6, 5.2, -0.5, -1, 0xffffff);
  p.put('sign', -3.6, 1.4, 0, -1);
  for (const a of [-7, 15.5]) p.put('garland', a, 8, 0, -1, 0xffffff, 1, 0);
  p.put('icecart', 3.4, 8.8, -1, 0, 0xf2a7b8);
  p.someone(6.4, 1.6, -1, 0, rng.pick(CLOTHES), { act: Act.Point, day: true });
  p.put('washhouse', lanes.length === 2 ? 0 : wide / 4 + 3, deep - 4, 0, -1, 0xf4e3c1);
  playground(p, -wide / 2 + 8, 5.5);
  circle(p, lanes.length === 2 ? -wide / 4 - 5 : -wide / 4, deep - 5.4);

  let n = 1;
  for (const a of lanes) for (let b = FIRST + 3.4; b < end - 3; b += PITCH) for (const side of [-1, 1]) if (Math.abs(a + side * 11) < wide / 2) pitch(p, a, b, side, n++);
  // Gas for the stoves stands in one place, close together. That is allowed, on paper.
  for (let k = 0; k < 5; k++) p.put('gasbottle', 12.6 + k * 0.55, 3.2 + (k % 2) * 0.5, 0, -1, k % 2 ? 0x2f7fa8 : 0xd9574a, 1, 0);
  p.close();
  l.scatter('person', 5, CLOTHES);
  l.scatter('tree', 5, [0x6fa04c, 0x79b052, 0x4b8a55], 0.8, 1.1);
  return true;
}

/** One pitch beside a lane. Whoever stays there parks with the nose to the lane. */
function pitch(p: Plot, a: number, b: number, side: number, n: number): void {
  const { rng } = p.lot;
  const at = (out: number): number => a + side * out;
  p.put('powerpost', at(3), b - 3.3, -side, 0);
  p.put('pitchsign', at(3), b + 2.9, -side, 0);
  const roll = rng.next();
  if (roll < 0.14) return;
  const cloth = rng.pick(CLOTH);
  // Seen from the driver's seat the door is on the left hand side, which is where the awning goes.
  const door = side;
  const home = 6.9;
  const park = (key: 'motorhome' | 'campervan' | 'caravan', half: number): void => {
    const v = p.put(key, at(home), b - door * 1.4, -side, 0, key === 'caravan' ? paint(rng, key) : rng.pick(PAINT));
    if (!v) return;
    v.riders = rng.int(3);
    p.put('awning', at(home + 0.4), b - door * 1.4 + door * (half + 1.22), 0, door, cloth, 1, 0);
  };
  const outside = (): void => {
    const row = b + door * 3.1;
    p.put('table', at(home - 1.8), row, 0, 1, cloth, 0.9, 0);
    for (const o of [0.6, 1.9]) if (rng.chance(0.75)) {
      const chair = p.put('deckchair', at(home + o), row, 0, door, rng.pick(CLOTH), 1, 0);
      if (chair && rng.chance(0.6)) p.someone(at(home + o), row, 0, door, rng.pick(CLOTHES), { role: 'tourist', act: Act.Sit, day: true });
    }
    if (rng.chance(0.4)) {
      const g = p.put('grill', at(home - 3.4), row, 0, 1);
      if (g) p.someone(at(home - 3.4), row - door * 0.75, 0, door, rng.pick(CLOTHES), { act: Act.Use, held: 'none' });
    }
    if (rng.chance(0.5)) p.put('gasbottle', at(home + 3.2), b - door * 2.9, 0, 1, rng.pick([0x2f7fa8, 0xd9574a]), 1, 0);
    if (rng.chance(0.4)) p.put('coolbox', at(home + 3), row - door * 0.6, 0, 1, rng.pick(PAINT), 1, 0);
  };
  if (roll < 0.42) park('motorhome', 1.2);
  else if (roll < 0.6) park('campervan', 1.05);
  else if (roll < 0.76) {
    park('caravan', 1.1);
    p.put('car', at(home - 1.5), b + door * 5.1, -side, 0, paint(rng, 'car'), 1, 0);
  } else if (roll < 0.88) {
    const t = p.put('bigtent', at(home + 0.4), b - door * 1.4, -side, 0, cloth);
    if (t) t.riders = rng.int(3);
  } else {
    for (const o of [0, 3.7]) p.put('tent', at(home - 1.6 + o), b - door * 1.6, 0, 1, rng.pick(CLOTH));
    p.put('bike', at(home + 2), b + 1.3, 0, 1, rng.pick(PAINT));
  }
  outside();
  if (n % 5 === 0) p.put('washline', at(home + 1), b + door * 4.1, 0, 1, 0xf2b8c6, 0.9, 0);
  if (n % 6 === 2) p.put('canoe', at(home + 4.4), b, 0, 1, rng.pick(PAINT));
}

function playground(p: Plot, a: number, b: number): void {
  p.pad(a - 6.4, a + 6.4, b - 4.6, b + 4.6, SURFACE.loose, 0xe6d3a0);
  p.put('playtower', a - 3, b, 0, -1, 0xe4574c);
  p.put('swing', a + 2, b + 2, 0, -1, 0x2f7fa8);
  p.put('trampoline', a + 3, b - 2.2, 0, 1, 0xf4b942);
  for (const [u, v] of [[0, -1.6], [0.9, 0.4], [-0.6, 3.4]] as const) p.someone(a + u, b + v, u, 1, 0xf4b942, { role: 'pupil', act: Act.Dance, held: 'none', day: true });
  p.put('bench', a, b - 4, 0, 1);
}

/** A fire for everybody, with logs all around. */
function circle(p: Plot, a: number, b: number): void {
  const { rng } = p.lot;
  if (!p.put('campfire', a, b, 0, 1)) return;
  for (let k = 0; k < 4; k++) {
    const t = (k * Math.PI) / 2 + 0.4;
    const [u, v] = [cos(t), sin(t)];
    if (!p.put('log', a + u * 2.4, b + v * 2.4, -u, -v, 0xa9744a, 0.7, 0)) continue;
    for (const s of [-0.55, 0.55]) if (rng.chance(0.75)) p.someone(a + u * 2.4 - v * s, b + v * 2.4 + u * s, -u, -v, rng.pick(CLOTHES), { role: 'tourist', act: Act.Sit, held: rng.chance(0.4) ? 'coffee' : 'none' });
  }
}
