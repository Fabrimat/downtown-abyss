/**
 * What stands at a launch site: a gate with a guard, a car park for the visitors and the place from which they look, the
 * hall where rockets are put together, a broad way out to the pad, and there the rocket. The place is in launch.ts.
 */
import { ARCH, type ArchKey } from '../archetypes';
import { parked } from '../fleet';
import { Act } from '../folk';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { ARMS, BUTTON, DEEP, HALF, HALL, HOSES, ROCKET, TALL, TANKS, TOWER, TRACKWAY, WAY, type Launchpad } from './launch';
import { Plot } from './plot';
import { siteOf, yawAt } from './site';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const CONCRETE = 0xc4c1b8;
const SCORCHED = 0x7d7a76;
const GRAVEL = 0xcdbb96;
const TURF = 0x9ab865;
const RED = 0xd9483b;
const TEAL = 0x3f8f9d;
const YELLOW = 0xf0b63c;
const PAINT = [0xe9e6de, 0x2f3c4f, 0xc8443c, 0x3a7ca5, 0xf0b23a, 0x6fae9a] as const;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
/** What the people who work here wear. */
const OVERALLS = [0xf08a2c, 0xf2efe6, 0xf4d35e] as const;

/** Where the fence is, the middle of the lane between the cars, how wide it is, and how long the cars stand. */
const FENCE = 2.4;
const LANE = 14.4;
const AISLE = 6.4;
const BAY = 5;
/** Half of the width of the pad, and of the way to it. */
const PAD = 13;
const BROAD = 5.2;

export function layPad(l: Lot, q: Launchpad): void {
  const { rng } = l;
  const ahead = q.side > 0;
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, HALF * 2, DEEP, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  const put = (key: ArchKey, a: number, b: number, fa: number, fb: number, tint: number = WHITE, more: Partial<Item> = {}): Item => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, yawAt(q, fa, fb), tint);
    return Object.assign(l.out[l.out.length - 1]!, more);
  };
  p.pad(-HALF, HALF, 0, DEEP, SURFACE.grass, TURF, 0);

  // In through the gate, and then to the cars on one side or to the bunker on the other.
  const [near, far] = [LANE - AISLE / 2, LANE + AISLE / 2];
  p.pad(-WAY / 2, WAY / 2, 0, near, SURFACE.asphalt, ASPHALT);
  p.pad(-54, 11, near, far, SURFACE.asphalt, ASPHALT);
  p.pad(-WAY / 2, WAY / 2, far, TRACKWAY - BROAD, SURFACE.asphalt, ASPHALT);
  p.drive(0, WAY, [0, 0, 0, LANE, -52, LANE, 9, LANE, 0, LANE, 0, TRACKWAY - 7], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  for (const [b, look] of [[near - BAY / 2, -1], [far + BAY / 2, 1]] as const) {
    const [a0, a1] = [-54, -WAY / 2 - 5];
    p.pad(a0, a1, b - BAY / 2, b + BAY / 2, SURFACE.asphalt, ASPHALT);
    for (let a = a0 + 0.2; a < a1; a += 3) {
      p.pad(a - 0.06, a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
      if (a + 3 < a1 && rng.chance(0.45)) {
        const [key, tint] = rng.chance(0.2) ? (['campervan', rng.pick(PAINT)] as const) : parked(rng, 'visit');
        p.put(key, a + 1.5, b, 0, rng.chance(0.7) ? look : -look, tint);
      }
    }
  }
  put('sitehut', -7.4, 5.2, 1, 0, TEAL);
  p.someone(-5.2, 3.4, 1, -0.4, 0x2f3c4f, { act: Act.Rest });
  p.put('sign', 5.4, 1.2, 0, -1);
  const { w } = ARCH.fence;
  for (let a = WAY / 2 + 1.4 + w / 2; a < HALF - 1; a += w) for (const s of [-1, 1]) put('fence', s * a, FENCE, 0, -1);
  for (let a = -HALF + 1 + w / 2; a < HALF - 1; a += w) put('fence', a, DEEP - 0.8, 0, 1);
  for (let b = FENCE + 0.6 + w / 2; b < DEEP - 2.4; b += w) for (const s of [-1, 1]) put('fence', s * (HALF - 1), b, s, 0);

  // The pad. Whatever the engines have touched is black.
  const [ra, rb] = ROCKET;
  p.pad(ra - PAD, ra + PAD, rb - PAD, rb + PAD, SURFACE.concrete, CONCRETE);
  p.pad(ra - 5.4, ra + 4.4, rb - 4.6, rb + 4.6, SURFACE.concrete, SCORCHED, 2);
  put('rocket', ra, rb, -1, 0);
  put('launchtower', ...TOWER, -1, 0, RED);
  for (const [a, b, y] of ARMS) {
    put('launcharm', a, b, -1, 0, YELLOW, { y });
    // They are over everybody's head.
    l.boxes.pop();
  }
  // Two tanks, each with its hose.
  for (const [a, b] of TANKS) put('fueltank', a, b, 0, 1);
  for (const [a, b] of HOSES) {
    put('fuelhose', a, b, -(ra - a), -(rb - b), 0xf2efe6);
    l.boxes.pop();
  }
  for (const [a, b] of [[ra - 11, rb - 11], [ra + 11, rb + 11], [ra - 11, rb + 11]] as const) put('floodlight', a, b, ra - a, rb - b);
  for (const [a, b] of [[24, 38], [22.4, 57.6], [36, 58.4], [45.4, 45.4]] as const) for (let k = 0; k < 2; k++) p.put('cone', a + k * 1.3, b, 0, 1);
  for (const [a, b] of [[43.6, 52], [44.8, 53.4], [43.4, 55]] as const) p.put('barrel', a, b, 0, 1, rng.pick([TEAL, YELLOW, RED]));

  // The hall, with its doors towards the rocket, and the broad way between the two.
  put('assemblyhall', ...HALL, 1, 0);
  p.pad(HALL[0] + 8, ra - PAD, TRACKWAY - BROAD, TRACKWAY + BROAD, SURFACE.loose, GRAVEL);
  put('rocketcarrier', HALL[0] + 14, TRACKWAY, 1, 0, YELLOW);
  for (const [a, b] of [[-50, 34], [-46, 34], [-41.6, 34.4]] as const) p.put('crate', a, b, rng.range(-1, 1), 1, 0xffffff);
  p.put('radardish', -52, 72, 1, -0.6);
  p.put('radardish', -40, 74, 1, -0.4, WHITE, 0.8);

  // The bunker, and in front of it what nobody should touch.
  p.pad(11, 28, far - 0.2, 31.6, SURFACE.concrete, CONCRETE);
  put('bunker', 23, 25, 0, 1, TEAL);
  put('launchbutton', ...BUTTON, -1, 0);
  p.someone(BUTTON[0] - 1.6, BUTTON[1] + 0.9, 1, -0.3, OVERALLS[1], { act: Act.Point });
  p.someone(BUTTON[0] - 1.7, BUTTON[1] - 1, 1, 0.4, OVERALLS[0], { act: Act.Rest });
  put('bench', 13, 29.6, 0, 1);

  // From here one sees it best. A rope keeps everybody behind the line.
  p.pad(-30, -6, 60, 76, SURFACE.paving, 0xe0cfae);
  put('grandstand', -17, 73, 0.7, -0.7);
  put('launchboard', -5.4, 70.4, -1, -0.5);
  for (const [a, b] of [[-10, 61.4], [-13, 61], [-7.4, 62.4]] as const) p.put('spyglass', a, b, 1, -0.4, TEAL);
  p.put('icekiosk', -29, 63, 1, 0, 0xf2a7b8);
  p.put('balloonstand', -24, 61.6, 0, -1, RED);
  for (let k = 0; k < 16; k++) p.linger(rng.range(-26, -7), rng.range(61.6, 66.4), 1, rng.range(-0.6, -0.1), rng.pick(CLOTHES), { act: rng.pick([Act.Film, Act.Point, Act.Free, Act.Talk]), held: rng.pick(['none', 'film', 'icecream', 'balloon', 'camera'] as const), day: k > 7 });
  for (let k = 0; k < 7; k++) p.linger(ra + rng.range(-10, 6), rb + (k % 2 ? 1 : -1) * rng.range(6.4, 11), rng.range(-1, 1), rng.range(-1, 1), rng.pick(OVERALLS), { act: rng.pick([Act.Use, Act.Talk, Act.Rest]), day: k > 3 });
  for (const [a, b] of [[8, 60], [14, 74], [30, 74], [47, 72], [54, 58], [-36, 24.6], [54, 12], [40, 8], [30, 10]] as const) p.put('tree', a, b, 0, 1, rng.pick([0x5f9e4a, 0x79b052, 0x4b8a55]), rng.range(0.85, 1.1));
  for (const [a, b] of [[-5.6, 22], [5.6, 34], [-5.6, 40], [-30, 55.6], [-10, 55.6], [10, 55.6]] as const) p.put('lamp', a, b, 0, b > TRACKWAY ? -1 : 1);

  // Where the rocket comes down if it falls over, only people may be.
  const [x, z] = siteOf(q, ra - TALL / 2, rb);
  l.boxes.push({ x, z, ux: q.dx, uz: q.dz, hw: TALL / 2, hd: BROAD });
  p.close();
}
