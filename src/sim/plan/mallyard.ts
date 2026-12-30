/**
 * What stands at the shopping centre: a car park with two lanes, the building behind it in pieces, what is inside its
 * hall, and the yard at its side where the goods arrive. The place is in mall.ts.
 */
import { ARCH, type ArchKey } from '../archetypes';
import { paint, parked } from '../fleet';
import { Act } from '../folk';
import { ranks } from './crowds';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { BACK, BOARD, BROAD, DEEP, EAVES, FIELD, FIELDS, FOUNTAIN, FRONT, GATE, HALF, HALL, LANES, POST, POSTS, REACH, SHELL, SHOP, SHOPS, WAY, YARD, type Mall } from './mall';
import { Plot } from './plot';
import { siteOf, yawAt } from './site';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const PAVE = 0xd8d0c0;
const TILES = 0xe9dfc9;
const DARKER = 0xd2bf9c;
const CONCRETE = 0xbcb8ae;
const TURF = 0x93b866;
const GREENS = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const BRANDS = [0xd9574a, 0x2f7fa8, 0xe0862c, 0x3f8f86, 0x8a5aa8, 0xf0b63c] as const;

/** Half of the width of a lane, how long the cars stand, and how wide a space is. */
const AISLE = 3.2;
const BAY = 4.8;
const SPACE = 2.9;
/** Where the first one beside the way in begins, and how many there are from there to the end of the lane. */
const FIRST = 6.7;
const SPACES = 13;
/** Which of them are green instead: the last one, where a car could not turn, and one with a tree in the middle. */
const ISLANDS: ReadonlySet<number> = new Set([6, SPACES - 1]);
/** The lane of the yard, and where the building begins. */
const DOCK = 41.5;
const FRONT_EDGE = HALL - BROAD - SHOP - 0.2;

export function layMall(l: Lot, q: Mall): void {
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

  // In from the road, along the two lanes to the spaces, and past the building to the yard.
  const [near, far] = LANES;
  p.pad(-WAY / 2, WAY / 2, 0, near, SURFACE.asphalt, ASPHALT);
  p.pad(-45, 45, 0.7, far + AISLE, SURFACE.asphalt, ASPHALT);
  p.pad(...YARD, far + AISLE, DEEP - 1.4, SURFACE.concrete, CONCRETE);
  p.drive(0, WAY, [0, 0, 0, near, -REACH, near, REACH, near, 0, near, 0, far, -REACH, far, DOCK, far, DOCK, 62], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  // Beside the road there is a strip of green with trees. Whoever comes out onto the road has to see it, so the first one stands back.
  for (const s of [-1, 1]) {
    const [a0, a1] = [s * FIRST, s * (FIRST + SPACES * SPACE)];
    p.pad(Math.min(a0, a1), Math.max(a0, a1), near - AISLE - BAY + 0.6, near - AISLE - 0.2, SURFACE.grass, TURF, 2);
    for (let k = 2; k < SPACES; k += 3) p.put('tree', s * (FIRST + (k + 0.5) * SPACE), near - AISLE - BAY / 2, 0, 1, rng.pick(GREENS), 0.7, 0.02);
  }
  const rows = [
    [near + AISLE + BAY / 2, 1],
    [far - AISLE - BAY / 2, -1],
  ] as const;
  for (const [b, look] of rows) {
    for (const s of [-1, 1]) {
      for (let k = 0; k <= SPACES; k++) {
        const a = s * (FIRST + k * SPACE);
        p.pad(a - 0.06, a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
      }
      const rank = ranks(rng, SPACES);
      for (let k = 0; k < SPACES; k++) {
        const a = s * (FIRST + (k + 0.5) * SPACE);
        if (ISLANDS.has(k)) {
          p.pad(a - SPACE / 2 + 0.2, a + SPACE / 2 - 0.2, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.grass, TURF, 2);
          p.put('tree', a, b, 0, 1, rng.pick(GREENS), 0.7, 0.02);
          continue;
        }
        const [drawn, colour] = parked(rng, 'visit');
        // Anything larger would stand in the way of whoever turns into the next space.
        const [key, tint] = ARCH[drawn].w > 1.9 || ARCH[drawn].d > 4.6 ? (['sedan', paint(rng, 'sedan')] as const) : ([drawn, colour] as const);
        const there = p.car('shop', rank[k]!, key, a, b, rng.chance(0.7) ? look : -look, tint);
        p.stand('space', a, b, 0, look, BAY, 2, there);
      }
    }
  }
  // Across the second lane on foot.
  for (let k = 0; k < 6; k++) p.pad(-2.7 + k, -2.2 + k, far - AISLE + 0.2, far + AISLE - 0.2, SURFACE.asphalt, LINE, 2);

  // The pavement in front of the building.
  p.pad(-43, 31, far + AISLE, FRONT_EDGE, SURFACE.paving, PAVE);
  for (const a of [-39, -27, -15, 9, 21]) p.put('bench', a, 31.4, 0, -1);
  for (const a of [-33, -21, 15, 27]) p.put('planter', a, 31.3, 0, -1, rng.pick(GREENS));
  for (let k = 0; k < 5; k++) p.under('trolley', -9.6 + k * 0.85, 31.6, 0, 1, BRANDS[0]);
  for (const a of [-41.6, -18, 18]) p.put('lamp', a, 28.6, 0, -1, WHITE, 1, 0.02);
  for (const a of [4.4, 5.4]) p.put('bike', a, 31.4, 0, 1, rng.pick(BRANDS), 1, 0.02);
  p.put('pylon', 5.4, 0.55, 0, -1, BRANDS[0], 1, 0.02);

  // The one way in from the car park is between the towers, where one is out of sight a few steps further in.
  p.door(FIELDS[GATE], FRONT - ARCH.mallgate.d / 2 - 0.5, 0, 1, 4);

  // The building: shops, the way in, both ends, and the glass on its posts.
  const inner = [HALL - BROAD, HALL + BROAD] as const;
  // One floor for all of it, which is still there when a shop is not.
  p.pad(FIELDS[0] - FIELD / 2 - 0.5, FIELDS[5] + FIELD / 2 + 0.5, FRONT_EDGE, BACK + SHOP / 2 + 0.1, SURFACE.paving, TILES);
  for (const a of FIELDS) p.pad(a - 3, a + 3, HALL - 3, HALL + 3, SURFACE.paving, DARKER, 2);
  const brand = rng.int(BRANDS.length);
  SHOPS.forEach(([key, a, b, look], k) => put(key, a, b, 0, look, BRANDS[(brand + k * 2) % BRANDS.length]!));
  for (const [key, a, b, fa, fb] of SHELL) {
    const it = put(key, a, b, fa, fb, BRANDS[0]);
    // Nobody comes to shop where there is no way in any more.
    if (key === 'mallgate') p.need(it);
  }
  for (const a of FIELDS) {
    for (const b of POSTS) put('glasspost', a + POST, b, 0, 1);
    put('glassroof', a, HALL, 0, 1, WHITE, { y: EAVES });
    // It is over everybody's head.
    l.boxes.pop();
  }

  // What one finds inside. Everybody meets at the fountain.
  put('mallfountain', ...FOUNTAIN, 0, 1);
  put('saleboard', ...BOARD, 0, -1, BRANDS[0]);
  for (const [k, look] of [[1, 1], [5, -1]] as const) put('escalator', FIELDS[k]!, HALL + look * 3.4, look, 0);
  put('podium', FIELDS[0], HALL, 0, 1);
  for (const a of [-14.4, -9.6]) put('table', a, HALL + 0.6, 0, 1, rng.pick(BRANDS));
  for (const [a, b] of [[-30, 46], [-30, 52], [-18, 52], [-5.6, 45.6], [-5.6, 52.4], [5.6, 45.6], [5.6, 52.4], [18, 46]] as const) put('palmpot', a, b, 0, 1, rng.pick(GREENS));
  for (const [a, b, look] of [[-3.6, 45.6, 1], [3.4, 45.6, 1], [-3.6, 52.6, -1], [3.4, 52.6, -1], [9, 52.8, -1], [-27, 45.6, 1]] as const) put('bench', a, b, 0, look);
  for (const [a, b] of [[-21, 45.6], [8, 45.4], [19.6, 52.4], [-32, 53.6]] as const) put('bin', a, b, 0, 1);
  for (const [a, b] of [[-33, 45.2], [-14.4, 45], [-10.4, 53.2], [14.6, 45.2], [23, 53.4]] as const) put('clothesrack', a, b, rng.chance(0.5) ? 1 : 0, 1, rng.pick(CLOTHES));
  for (let k = 0; k < 12; k++) p.put(rng.chance(0.5) ? 'bag' : 'boxes', rng.range(-40, 28), rng.range(inner[0] + 1.4, inner[1] - 1.4), rng.range(-1, 1), 1, rng.pick(BRANDS), 1, 0.3);
  for (const a of [-14.4, -9.6]) for (const s of [-1, 1]) p.someone(a + s * 0.86, HALL + 0.6, -s, 0, rng.pick(CLOTHES), { act: Act.Sit });
  for (let k = 0; k < 24; k++) {
    p.linger(rng.range(-41, 29), rng.range(inner[0] + 1, inner[1] - 1), rng.range(-1, 1), rng.range(-1, 1), rng.pick(CLOTHES), { act: rng.pick([Act.Use, Act.Talk, Act.Free, Act.Point]), held: rng.pick(['bag', 'groceries', 'none', 'coffee', 'icecream'] as const), day: k > 8 });
  }
  for (let k = 0; k < 6; k++) p.linger(rng.range(-30, 24), rng.range(28.8, 30.4), rng.chance(0.5) ? 1 : -1, 0, rng.pick(CLOTHES), { act: Act.Use, held: rng.chance(0.6) ? 'groceries' : 'bag', day: k > 1 });

  // The yard: trucks with their backs to the store, and what they have brought.
  const gate = FIELDS[5] + FIELD / 2;
  for (const [b, key] of [[BACK + 2, 'truck'], [BACK - 2, 'van']] as const) p.put(key, gate + 4.6, b, 1, 0, paint(rng, key));
  for (const [a, b] of [[33, 53], [33, 51.4], [34.6, 53.2]] as const) p.put('pallet', a, b, 0, 1);
  for (const [a, b] of [[33, 47], [34.4, 47], [33.2, 45.4]] as const) p.put('crate', a, b, rng.range(-0.2, 0.2), 1);
  for (const [a, b] of [[33, 40], [33, 38.6], [33, 37.2]] as const) p.put('bin', a, b, 1, 0);
  p.someone(35.6, 49.6,-1, 0.3, 0xf08a2c, { act: Act.Use, held: 'parcel' });
  p.someone(36.2, 45.8,-1, 0, 0xf4d35e, { act: Act.Rest, day: true });
  for (const [a, b] of [[45, 34], [45, 50], [-45, 34], [-45, 46], [-45, 58]] as const) p.put('lamp', a, b, a < 0 ? 1 : -1, 0, WHITE, 1, 0.02);
  for (const b of [38, 42, 50, 54, 62]) p.put('tree', -45, b, 0, 1, rng.pick(GREENS), 0.85, 0.02);
  p.close();
}
