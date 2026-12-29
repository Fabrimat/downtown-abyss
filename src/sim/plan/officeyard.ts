/**
 * What stands at the places of the Department: behind the same fence and the same car park a motor pool, a heliport or a
 * foundry for corks, and in the middle of the city the headquarters with its two wings, its archive and its tower. The
 * places are in offices.ts.
 */
import { ARCH, type ArchKey } from '../archetypes';
import { paint, parked } from '../fleet';
import { Act } from '../folk';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { KEYS, PARTS, sizeOf, type Office } from './offices';
import { Plot } from './plot';
import { siteOf, yawAt } from './site';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const CONCRETE = 0xbcb8ae;
const PAVE = 0xd8d0c0;
/** The ground of the headquarters, as in ground.ts, a little darker than what is laid out in front of the stairs. */
const SLABS = 0xb9b0a2;
const TURF = 0x93b866;
const YELLOW = 0xf0b63c;
const NAVY = 0x3b4a6b;
const GREENS = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
/** Suits for the desks, and what those wear who go out. */
const SUITS = [0x3b4a6b, 0x54697c, 0x6b5b73, 0x8d95a3] as const;
const OVERALLS = [0xf08a2c, 0xf4d35e, 0xf2efe6] as const;

/** Where the fence is, the middle of the lane, half of its width, and how long and wide the spaces beside it are. */
const FENCE = 0.6;
const LANE = 7.4;
const AISLE = 3.2;
const BAY = 4.8;
const SPACE = 2.9;
/** Where the car park ends. */
const EDGE = LANE + AISLE + BAY;

export function layOffice(l: Lot, q: Office): void {
  const { rng } = l;
  const { half, deep, way } = sizeOf(q);
  const ahead = q.side > 0;
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, half * 2, deep, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  const put = (key: ArchKey, a: number, b: number, fa: number, fb: number, tint: number = WHITE, more: Partial<Item> = {}): Item => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, yawAt(q, fa, fb), tint);
    return Object.assign(l.out[l.out.length - 1]!, more);
  };
  if (q.branch) p.pad(-half, half, 0, deep, SURFACE.grass, TURF, 0);
  else p.pad(-half, half, 0, deep, SURFACE.paving, SLABS, 0);

  // In from the road, and along one lane with spaces on its far side. The branch offices go on into their yard.
  const reach = half - 2.6;
  const yard = q.branch !== null;
  p.pad(-way / 2, way / 2, 0, LANE, SURFACE.asphalt, ASPHALT);
  p.pad(-half + 1, half - 1, LANE - AISLE, EDGE, SURFACE.asphalt, ASPHALT);
  if (yard) p.pad(-half + 1, half - 1, EDGE, deep - 1.2, SURFACE.concrete, CONCRETE);
  const lane = [0, 0, 0, LANE, -reach, LANE, reach, LANE];
  p.drive(0, way, yard ? [...lane, 0, LANE, 0, EDGE + 3] : lane, 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  const b = LANE + AISLE + BAY / 2;
  // At the headquarters the outer ones belong to its own vehicles.
  const many = q.branch ? Math.floor((half - 2 - (way / 2 + 1)) / SPACE) : 5;
  for (const s of [-1, 1]) {
    for (let k = 0; k <= many; k++) {
      const a = s * (way / 2 + 1 + k * SPACE);
      p.pad(a - 0.06, a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
    }
    // In the last one a car could not turn.
    for (let k = 0; k < many - 1; k++) {
      const a = s * (way / 2 + 1 + (k + 0.5) * SPACE);
      const [drawn, colour] = parked(rng, 'visit');
      const [key, tint] = ARCH[drawn].w > 1.9 || ARCH[drawn].d > 4.6 ? (['sedan', paint(rng, 'sedan')] as const) : ([drawn, colour] as const);
      const there = rng.chance(q.branch ? 0.5 : 0.75) && p.put(key, a, b, 0, rng.chance(0.7) ? 1 : -1, tint, 1, 0.02);
      p.stand('space', a, b, 0, 1, BAY, 2, !!there);
    }
  }

  // The fence in front, and whoever sits beside the way in and looks at everybody's papers.
  const { w } = ARCH.fence;
  for (let a = way / 2 + 4.6 + w / 2; a < half - 0.6 - w / 2; a += w) for (const s of [-1, 1]) put('fence', s * a, FENCE, 0, -1);
  for (let c = 2 + w / 2; c < deep - 1; c += w) for (const s of [-1, 1]) put('fence', s * (half - 0.4), c, s, 0);
  for (let a = -half + 1 + w / 2; a < half - 1; a += w) put('fence', a, deep - 0.4, 0, 1);
  put('guardhut', -way / 2 - 2.4, 2.2, 1, 0, YELLOW);
  p.someone(way / 2 + 1.4, 2.4, -1, -0.4, NAVY, { act: Act.Rest });
  for (const s of [-1, 1]) p.put('lamp', s * (half - 6), 2.4, 0, 1, WHITE, 1, 0.02);

  if (q.branch === null) headquarters(p, put, l);
  else {
    p.need(put(KEYS[q.branch], ...PARTS.branch, 0, -1));
    if (q.branch === 'motorpool') motorpool(p, put, l);
    else if (q.branch === 'heliport') heliport(p, put, l);
    else foundry(p, l);
    for (let k = 0; k < 7; k++) p.linger(rng.range(-half + 3, half - 3), rng.range(EDGE + 1.4, EDGE + 5), rng.range(-1, 1), rng.range(-1, 1), rng.pick(OVERALLS), { act: rng.pick([Act.Use, Act.Talk, Act.Rest, Act.Free]), held: rng.pick(['none', 'none', 'parcel', 'coffee'] as const), day: k > 2 });
  }
  p.close();
}

type Put = (key: ArchKey, a: number, b: number, fa: number, fb: number, tint?: number) => Item;

/** The mixers in a row, and what they are filled with. */
function motorpool(p: Plot, put: Put, l: Lot): void {
  for (const a of [5.4, 10.2]) put('silo', a, 33.4, 0, -1);
  for (const a of [15, 18.6]) p.put('mixer', a, 27.4, 0, -1);
  p.put('mixer', 10.6, 25, 0.5, -1);
  for (const [a, b] of [[14.4, 34.6], [15.9, 34.6], [17.4, 34.6], [15.2, 33.2]] as const) p.put('pallet', a, b, 0, 1);
  p.put('sandpile', 19.4, 34, 0, 1, WHITE, 0.8);
  for (const a of [1, 1.9, 2.8]) p.put('cone', a, 28, 0, 1);
  for (let k = 0; k < 3; k++) p.put('barrel', -21.4, 22 + k, 0, 1, l.rng.pick([YELLOW, NAVY]));
}

/** Two round places to land on, one of them taken. */
function heliport(p: Plot, put: Put, l: Lot): void {
  for (const [a, b] of [[4.8, 29.4], [16, 24.6]] as const) {
    // Painted on the concrete: there is no room for one more layer of ground.
    p.ring(a, b, 4.4, 5, SURFACE.concrete, YELLOW);
    p.pad(a - 1.9, a - 1.2, b - 2.4, b + 2.4, SURFACE.concrete, YELLOW, 2);
    p.pad(a + 1.2, a + 1.9, b - 2.4, b + 2.4, SURFACE.concrete, YELLOW, 2);
    p.pad(a - 1.2, a + 1.2, b - 0.35, b + 0.35, SURFACE.concrete, YELLOW, 2);
  }
  put('chopper', 16, 24.6, 0.3, -1);
  p.put('windsock', 11.4, 35.4, 1, 0);
  p.put('lid', 12.4, 32.6, 0, 1, YELLOW, 1.3);
  p.put('lid', 15.4, 33.4, 0, 1, YELLOW, 1.3);
  for (const [a, b] of [[20.4, 34], [20.4, 32.6], [19, 34]] as const) p.put('gasbottle', a, b, 0, 1, l.rng.pick([YELLOW, NAVY]));
  p.someone(9.6, 21, 1, 0.4, OVERALLS[0], { act: Act.Point });
}

/** Corks of every size, waiting for a hole that fits. */
function foundry(p: Plot, l: Lot): void {
  for (const [a, b, s] of [[4.4, 34, 1.25], [9.4, 33.8, 1.05], [13.8, 34, 0.9], [17.4, 34.2, 0.75], [20.2, 34.4, 0.55]] as const) p.put('bigcork', a, b, 0, -1, WHITE, s);
  p.put('truck', 18.4, 25.4, 0, -1, paint(l.rng, 'truck'));
  for (let k = 0; k < 4; k++) p.put('woodpile', 5 + (k % 2) * 4.4, 24 + Math.floor(k / 2) * 3, 0, 1);
  p.put('bigcork', 13.8, 28.4, 0, -1, WHITE, 0.7);
  for (const [a, b] of [[1.4, 27], [1.4, 28.4]] as const) p.put('crate', a, b, 0, 1);
}

/** On the rest of the block one takes a number: counters with a queue, bicycles in rows, and somebody who sells the forms. */
export function waitingArea(l: Lot): void {
  const { rng } = l;
  /** Somewhere with so many metres around it, and the front along the houses or across. */
  const free = (r: number, lay: (x: number, z: number, fx: number, fz: number) => void): void => {
    for (let t = 0; t < 60; t++) {
      const [x, z] = [rng.range(l.x0, l.x1), rng.range(l.z0, l.z1)];
      if (l.room(x, z) < r) continue;
      const [fx, fz] = rng.pick([[1, 0], [-1, 0], [0, 1], [0, -1]] as const);
      lay(x, z, fx, fz);
      return;
    }
  };
  for (let n = 0; n < 2; n++) {
    free(7, (x, z, fx, fz) => {
      if (!l.place('ticketbooth', x - fx * 4, z - fz * 4, fx, fz, n ? NAVY : YELLOW)) return;
      const long = 5 + rng.int(5);
      for (let k = 0; k < long; k++) {
        const d = -2.1 + k * 0.9;
        const off = rng.range(-0.15, 0.15);
        if (l.place('person', x + fx * d - fz * off, z + fz * d + fx * off, -fx, -fz, rng.pick(SUITS), 1, 1, 1, 0.02)) l.out[l.out.length - 1]!.folk = { act: Act.Free, day: k > 2, held: rng.pick(['none', 'parcel', 'phone'] as const) };
      }
      for (const s of [-1, 1]) l.place('bench', x - fz * s * 2.6, z + fx * s * 2.6, -fx, -fz, WHITE);
    });
  }
  for (let n = 0; n < 3; n++) {
    free(5, (x, z, fx, fz) => {
      for (let k = -3; k <= 3; k++) if (rng.chance(0.8)) l.place('bike', x + fz * k * 0.8, z - fx * k * 0.8, fz, -fx, rng.pick([YELLOW, NAVY, WHITE, 0xd9483b]), 1, 1, 1, 0.02);
    });
  }
  free(5, (x, z, fx, fz) => {
    if (!l.place('kiosk', x, z, fx, fz, YELLOW)) return;
    l.place('table', x + fx * 3.4 + fz * 2.4, z + fz * 3.4 - fx * 2.4, fx, fz, NAVY);
  });
}

/**
 * The wings close around a square with the stamp that decides everything. Behind it the stairs go up to the archive, and
 * behind that stands the tower.
 */
function headquarters(p: Plot, put: Put, l: Lot): void {
  const { rng } = l;
  p.pad(-13.6, 13.6, EDGE, 22.8, SURFACE.paving, PAVE);
  p.pad(-3, 3, LANE + AISLE, EDGE, SURFACE.paving, PAVE, 2);
  put('bigstamp', 0, 19, 0, -1);
  p.ring(0, 19, 2.7, 3.1, SURFACE.paving, YELLOW);
  p.ring(0, 19, 3.3, 3.5, SURFACE.paving, NAVY);
  for (const [key, a, b] of PARTS.bureau) {
    const it = put(key, a, b, 0, -1);
    // Nobody has an appointment any more once the tower is gone.
    if (key === 'hqtower') p.need(it);
  }
  for (const s of [-1, 1]) {
    for (const a of [5.4, 8.4, 11.4]) p.put('flagpole', s * a, 21.8, 0, -1, a === 8.4 ? NAVY : YELLOW);
    for (const a of [6.6, 11.6]) p.put('planter', s * a, 19.6, 0, -1, rng.pick(GREENS));
    p.put('bench', s * 9.1, 19.6, 0, -1);
    p.put('lamp', s * 12.8, 16.4, 0, -1, WHITE, 1, 0.02);
    // What has just come back from the last hole, and what goes out to the next one.
    for (const a of [19.4, 23]) put('mixer', s * a, 14.5, 0, -1);
    put('crawler', s * 26.6, 13.1, 0, -1);
    for (const a of [10, 16, 22]) p.put('planter', s * a, 2.3, 0, -1, rng.pick(GREENS));
    // Behind the wings the only green, for the break.
    p.pad(s > 0 ? 14 : -30.4, s > 0 ? 30.4 : -14, 46, 53, SURFACE.grass, TURF);
    for (const [a, b] of [[16.6, 49.8], [21.4, 49], [26.2, 50]] as const) p.put('tree', s * a, b, 0, 1, rng.pick(GREENS), rng.range(0.9, 1.1));
  }
  for (let k = 0; k < 18; k++) p.linger(rng.range(-12.6, 12.6), rng.range(EDGE + 0.6, 22.2), rng.range(-1, 1), rng.range(-1, 1), rng.pick(SUITS), { act: rng.pick([Act.Use, Act.Talk, Act.Free, Act.Rest]), held: rng.pick(['none', 'coffee', 'parcel'] as const), day: k > 3 });
}
