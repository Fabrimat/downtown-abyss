/**
 * What stands at a dam: a car park with a view beside the road, the way down into the gorge, the turbine house at the
 * foot of the wall, and the wall with everything that holds it up. The place itself is in dam.ts.
 */
import { atan2 } from '../../core/exact';
import { ARCH, type ArchKey } from '../archetypes';
import { parked } from '../fleet';
import { Act } from '../folk';
import { FLOOR, FOOT, HEAD, HOUSE, REALM, RIM, THICK, WAY, gorge, ledge, partsOf, spotOf, type Dam } from './dam';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { Plot } from './plot';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const PAVING = 0xd2cabb;
const GRAVEL = 0xcdbb94;
const CONCRETE = [0xc9c5ba, 0xbfbab0] as const;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const HIVIS = [0xf08a2c, 0xf4d35e] as const;
const STONES = [0xa9a49a, 0x98938a, 0xb9b4aa] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;
/** The sides of the gorge, from the top down, and the heights between which each colour lies. */
const ROCK = [0xb3a488, 0x978974, 0x7a6f62] as const;
const ROCK_AT = [-1.2, -4.2, -7.6, FLOOR + 0.1] as const;

/** The middle of the lane between the two rows of cars, and how wide it is. */
const LANE = 14;
const AISLE = 6.4;
const BAY = 5;

/** Lays everything out. The rest of the block is left to whoever comes next. */
export function layDam(l: Lot, q: Dam): void {
  const { rng } = l;
  const ahead = q.side > 0;
  const inset = l.inset(q.line) + 0.6;
  const from = ahead ? q.s : q.line.length - q.s;
  const p = new Plot(l, ...spotOf(q, 0, inset), q.dx, q.dz, REALM * 2, q.deep - inset, inset - q.line.half, q.line, ahead, from);
  /** Puts something down at a place in the frame of the dam. Everything has its own place here, so nobody asks for room. */
  const put = (key: ArchKey, a: number, d: number, fa: number, fd: number, tint: number = WHITE, y = 0, scale = 1): Item => {
    const [x, z] = spotOf(q, a, d);
    l.put(key, x, z, atan2(q.dx * fa - q.dz * fd, q.dz * fa + q.dx * fd), tint, scale);
    const it = l.out[l.out.length - 1]!;
    if (y !== 0) it.y = y;
    return it;
  };
  const head = HEAD - 2 - inset;

  // Beside the road: asphalt with two rows of cars on the left, and a terrace with a view on the right.
  p.pad(-RIM, RIM, 0, head, SURFACE.paving, PAVING, 0);
  const lane = LANE - AISLE / 2;
  p.pad(-WAY / 2, WAY / 2, 0, lane, SURFACE.asphalt, ASPHALT);
  p.pad(-RIM + 1, 12, lane, lane + AISLE, SURFACE.asphalt, ASPHALT);
  p.pad(-WAY / 2, WAY / 2, lane + AISLE, head, SURFACE.asphalt, ASPHALT);
  p.drive(0, WAY, [0, 0, 0, LANE, -RIM + 2, LANE, 8, LANE, 0, LANE, 0, head], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  for (const [b, look] of [[lane - BAY / 2, -1], [lane + AISLE + BAY / 2, 1]] as const) {
    p.pad(-RIM + 1, -WAY / 2 - 1, b - BAY / 2, b + BAY / 2, SURFACE.asphalt, ASPHALT);
    for (let a = -RIM + 1.4; a < -WAY / 2 - 0.9; a += 3) {
      p.pad(a - 0.06, a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
      if (a + 3 < -WAY / 2 - 0.9) {
        const [key, tint] = parked(rng, 'visit');
        p.car('leisure', rng.next(), key, a + 1.5, b, rng.chance(0.7) ? look : -look, tint);
      }
    }
  }
  p.put('cabin', 18, 6, 0, 1, 0xb98a5e);
  p.put('icekiosk', 8.4, 6.6, 0, 1, 0xf2a7b8);
  for (const [a, b] of [[15, 14], [19.4, 15.2], [23.6, 13.4]] as const) {
    p.put('table', a, b, 0, 1, rng.pick([0xd9574a, 0x2f7fa8, 0xf0b63c]));
    if (rng.chance(0.7)) p.someone(a + 1.3, b, -1, 0, rng.pick(CLOTHES), { act: Act.Sit, day: true });
  }
  for (const a of [-20, -11, 9, 16, 23]) {
    p.put('spyglass', a, head - 1.2, 0, 1, 0x3a7ca5);
    if (rng.chance(0.75)) p.someone(a, head - 2.1, 0, 1, rng.pick(CLOTHES), { role: 'tourist', act: Act.Point, day: true });
  }
  for (const [a, b] of [[12.4, 9.6], [26.4, 9.6]] as const) p.put('planter', a, b, 0, -1, rng.pick(LEAVES));
  p.put('bench', 20, head - 3.6, 0, 1);
  p.put('bench', 12.6, head - 3.6, 0, 1);
  p.put('bin', 5.4, 9, 0, -1);

  // A fence keeps everybody out of the gorge, but for the way down.
  const { w } = ARCH.railing;
  for (let a = WAY / 2 + 0.6 + w / 2; a < RIM; a += w) for (const s of [-1, 1]) put('railing', s * a, HEAD - 1.4, 0, -1, 0xe9e2d2);
  // On either side it ends right at the winch house, so its pieces are a little longer or shorter.
  const [d0, d1] = [HEAD - 0.8, q.deep - 7.3];
  const pieces = Math.round((d1 - d0) / w);
  const long = (d1 - d0) / pieces;
  for (let k = 0; k < pieces; k++) for (const s of [-1, 1]) put('railing', s * (RIM + 1.1), d0 + (k + 0.5) * long, s, 0, 0xe9e2d2).sx = long / w;
  for (const s of [-1, 1]) {
    put('sirenmast', s * (RIM + 3.4), HEAD + 2, 0, -1);
    put('sirenmast', s * (RIM + 3.4), q.deep - 12, 0, -1);
  }

  // Down in the gorge.
  const pave = (a0: number, a1: number, d0: number, d1: number, surface: (typeof SURFACE)[keyof typeof SURFACE], colour: number, layer: 0 | 1 | 2 = 1): void => p.pad(a0, a1, d0 - inset, d1 - inset, surface, colour, layer);
  // Bare rock on its sides, darker the deeper, so that one sees from above how far down it goes.
  // The bands follow the ground, in short pieces where it winds the most.
  const last = q.deep - THICK;
  for (const s of [-1, 1] as const) {
    let d0 = HEAD;
    let from = ROCK_AT.map((y) => ledge(q, y, d0, s));
    while (d0 < last) {
      const d1 = Math.min(last, d0 + (d0 < FOOT + 6 ? 2.5 : 5));
      const to = ROCK_AT.map((y) => ledge(q, y, d1, s));
      for (let k = 0; k < ROCK_AT.length; k++) {
        // The deepest one is the floor itself.
        const [o0, o1, i0, i1] = [from[k]!, to[k]!, from[k + 1] ?? 0, to[k + 1] ?? 0];
        if (o0 - i0 + o1 - i1 < 0.1) continue;
        const pts = ([[i0, d0], [o0, d0], [o1, d1], [i1, d1]] as const).flatMap(([a, d]) => spotOf(q, s * a, d));
        l.pads.push({ layer: 0, pts: s > 0 ? pts : [6, 7, 4, 5, 2, 3, 0, 1].map((i) => pts[i]!), surface: SURFACE.loose, colour: ROCK[k] ?? GRAVEL });
      }
      d0 = d1;
      from = to;
    }
  }
  pave(-WAY / 2, WAY / 2, HEAD - 2, FOOT, SURFACE.asphalt, ASPHALT);
  const house = q.deep - HOUSE;
  for (const s of [-1, 1]) put('transformer', s * 8.4, house - 7.6, 0, -1);
  for (const [a, d, t] of [[-3.4, house - 7, 0], [3.4, house - 6.6, 1]] as const) {
    const it = put('person', a, d, 0, -1, HIVIS[t]);
    it.folk = { role: 'builder', act: t ? Act.Talk : Act.Point, day: true };
    l.boxes.pop();
  }
  if (house - 15 > FOOT) put('van', 5.4, house - 13, 1, 0, 0xf0b038);
  // What has rolled down over the years, and what grows where it is damp.
  for (let d = HEAD + 14; d < q.deep - 7; d += 4.6) {
    for (const s of [-1, 1]) {
      const a = 12 + rng.range(0, 9);
      if (gorge(q, a, d) > -2.6) continue;
      const roll = rng.next();
      if (roll < 0.34) put('rock', s * a, d, rng.range(-1, 1), 1, rng.pick(STONES), 0, rng.range(0.6, 1.2));
      else if (roll < 0.72) put('bush', s * a, d, 0, 1, rng.pick(LEAVES), 0, rng.range(0.7, 1.2));
      else if (roll < 0.9) put('pine', s * a, d, 0, 1, 0x3e7a5a, 0, rng.range(0.55, 0.85));
    }
  }

  // The wall, in three pieces: the outer two stand as deep as the one in the middle.
  for (const [key, a, d] of partsOf(q)) {
    if (key === 'damwall') put(key, a, d, 0, -1, WHITE, FLOOR - gorge(q, a, d));
    else if (key === 'buttress') put(key, a, d, 0, -1, rng.pick(CONCRETE));
    else if (key === 'winchhouse') put(key, a, d, -Math.sign(a), 0, 0xf2efe6);
    else put(key, a, d, 0, -1, 0xe6c79c);
  }
  if (q.steeple) put('steeple', ...q.steeple, 0.3, 1);

  p.close();
}
