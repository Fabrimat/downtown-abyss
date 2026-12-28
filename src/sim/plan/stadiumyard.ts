/**
 * What stands at a stadium: a car park beside the road, a square in front of the gates, and the stands around the pitch,
 * sector by sector, each with its piece of the wall behind it. The place is in stadium.ts. Whoever plays comes later,
 * see `sim/stadium.ts`.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../archetypes';
import { parked } from '../fleet';
import { Act } from '../folk';
import type { Item, Lot } from './fill';
import { SURFACE } from './ground';
import { Plot } from './plot';
import { siteOf, yawAt } from './site';
import { BOARDS, DEEP, FIELD, GATES, GOALS, GRASS, GUESTS, HALF, MASTS, MID, SECTOR, SHELLS, STANDS, WALL, WAY, type Spot, type Stadium } from './stadium';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const PAVING = 0xdccfb6;
const CONCRETE = 0xc4c1b8;
const MOWN = [0x6fb04e, 0x7fbe5a] as const;
/** The colours of those at home and of their guests. */
export const HOME = 0xd9483b;
export const AWAY = 0x3f8f9d;
const YELLOW = 0xf0b63c;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;

/** How many people sit in a sector, for the count. */
export const SEATS = 40;

/** The middle of the lane between the two rows of cars, how wide it is, and how long the cars stand. */
const LANE = 9;
const AISLE = 6.4;
const BAY = 5;
/** Half as wide as a painted line. */
const THIN = 0.1;

export function layStadium(l: Lot, q: Stadium): void {
  const { rng } = l;
  const ahead = q.side > 0;
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, HALF * 2, DEEP, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  const put = (key: ArchKey, { a, b, fa, fb }: Spot, tint: number = WHITE, more: Partial<Item> = {}): void => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, yawAt(q, fa, fb), tint);
    Object.assign(l.out[l.out.length - 1]!, more);
  };
  p.pad(-HALF, HALF, 0, DEEP, SURFACE.grass, 0x86bd5c, 0);

  // Beside the road everybody parks, in two rows with a lane between them.
  const [near, far] = [LANE - AISLE / 2, LANE + AISLE / 2];
  const end = HALF - 1;
  p.pad(-WAY / 2, WAY / 2, 0, near, SURFACE.asphalt, ASPHALT);
  p.pad(-end, end, near, far, SURFACE.asphalt, ASPHALT);
  p.drive(0, WAY, [0, 0, 0, LANE, -end + 1, LANE, end - 1, LANE, 0, LANE], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  for (const [b, look] of [[near - BAY / 2, -1], [far + BAY / 2, 1]] as const) {
    for (const s of [-1, 1]) {
      const [a0, a1] = [WAY / 2 + 1, end];
      p.pad(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), b - BAY / 2, b + BAY / 2, SURFACE.asphalt, ASPHALT);
      for (let a = a0 + 0.3; a < a1; a += 3) {
        p.pad(s * a - 0.06, s * a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
        // On the day of a match hardly a space is left.
        if (a + 3 < a1 && rng.chance(0.82)) {
          const [key, tint] = parked(rng, 'visit');
          p.put(key, s * (a + 1.5), b, 0, rng.chance(0.7) ? look : -look, tint);
        }
      }
    }
  }

  // The square in front of the gates.
  const back = far + BAY;
  const front = MID - GRASS[1] - SECTOR[1] - WALL;
  p.pad(-3.6, 3.6, far, back, SURFACE.paving, PAVING);
  p.pad(-end, end, back, front, SURFACE.paving, PAVING);

  // The ground under the stands and in the corners, and the grass in the middle, mown in stripes.
  const [ga, gb] = GRASS;
  const [wide, rear] = [ga + SECTOR[1] + WALL, MID + gb + SECTOR[1] + WALL];
  p.pad(-wide, wide, front, MID - gb, SURFACE.concrete, CONCRETE);
  p.pad(-wide, wide, MID + gb, rear, SURFACE.concrete, CONCRETE);
  for (const s of [-1, 1]) p.pad(Math.min(s * ga, s * wide), Math.max(s * ga, s * wide), MID - gb, MID + gb, SURFACE.concrete, CONCRETE);
  for (let k = 0; k < 8; k++) p.pad(-ga + k * 8, -ga + (k + 1) * 8, MID - gb, MID + gb, SURFACE.turf, MOWN[k % 2]!);
  const mark = (a0: number, a1: number, b0: number, b1: number): void => p.pad(a0, a1, MID + b0, MID + b1, SURFACE.turf, LINE, 2);
  const [fa, fb] = FIELD;
  for (const b of [-fb, fb]) mark(-fa - THIN, fa + THIN, b - THIN, b + THIN);
  for (const a of [-fa, 0, fa]) mark(a - THIN, a + THIN, -fb + THIN, fb - THIN);
  for (const s of [-1, 1]) {
    for (const [reach, half] of [[7, 7.5], [2.6, 4]] as const) {
      const a = s * (fa - reach);
      mark(a - THIN, a + THIN, -half, half);
      for (const b of [-half, half]) mark(Math.min(a + s * THIN, s * (fa - THIN)), Math.max(a + s * THIN, s * (fa - THIN)), b - THIN, b + THIN);
    }
    mark(s * (fa - 5) - 0.2, s * (fa - 5) + 0.2, -0.2, 0.2);
  }
  mark(-0.35, 0.35, -0.35, 0.35);
  const n = 18;
  const ring = (k: number, r: number): [number, number] => p.at(Math.cos((k / n) * TAU) * r, MID + Math.sin((k / n) * TAU) * r);
  for (let k = 0; k < n; k++) l.pads.push({ layer: 2, pts: [...ring(k, 4.6 - THIN), ...ring(k, 4.6 + THIN), ...ring(k + 1, 4.6 + THIN), ...ring(k + 1, 4.6 - THIN)], surface: SURFACE.turf, colour: LINE });

  for (const [k, s] of STANDS.entries()) put('stand', s, GUESTS.has(k) ? AWAY : HOME, { riders: SEATS });
  for (const [k, s] of SHELLS.entries()) put('stadiumwall', s, GUESTS.has(k) ? AWAY : HOME);
  for (const s of GOALS) put('goal', s);
  for (const s of MASTS) put('stadiummast', s);
  for (const s of BOARDS) put('matchboard', s, YELLOW);
  for (const s of GATES) put('stadiumgate', s, HOME);
  // Where there is no wall there is a fence.
  for (const s of [-1, 1]) {
    for (const b of [25.2, 29.2, 33.2, 69.2, 73.2, 77.2]) put('fence', { a: s * (wide - 0.1), b, fa: s, fb: 0 });
    for (const a of [34.2, 38.2]) put('fence', { a: s * a, b: rear - 0.1, fa: 0, fb: 1 });
    // Those who may play later sit beside the pitch.
    put('bench', { a: s * 5, b: MID - gb + 1.3, fa: 0, fb: 1 });
    for (const e of [-0.45, 0.45]) p.someone(s * 5 + e, MID - gb + 1.3, 0, 1, s < 0 ? HOME : AWAY, { role: s < 0 ? 'home' : 'guest', act: Act.Sit, held: 'none' });
  }

  // Before they go in, people buy something that they will wave or spill.
  const row = back + 1.7;
  for (const s of [-1, 1]) {
    put('ticketbooth', { a: s * 29.6, b: front - 1.2, fa: 0, fb: -1 }, YELLOW);
    p.put('fairstall', s * 21, front - 1.5, 0, -1, s < 0 ? HOME : AWAY);
    p.put('foodtruck', s * 11.5, front - 1.7, 0, -1, s < 0 ? YELLOW : HOME);
    p.put('balloonstand', s * 26, front - 1, 0, -1, s < 0 ? HOME : AWAY);
    p.put('bench', s * 6, front - 0.6, 0, -1);
    p.put('bin', s * 7.7, front - 0.6, 0, -1);
    for (const a of [3, 16, 31]) p.put('lamp', s * a, back + 0.5, 0, 1);
    for (const a of [9.5, 23.5]) p.put('tree', s * a, back + 0.9, 0, 1, rng.pick(LEAVES), rng.range(0.7, 0.8));
    for (const e of [-0.6, 0.5]) p.someone(s * 29.6 + e, front - 3 - Math.abs(e), 0, 1, rng.pick(CLOTHES), { act: e < 0 ? Act.Talk : Act.Chat, day: true });
    for (let k = 0; k < 9; k++) p.linger(s * rng.range(8, 40), rng.range(row, front - 2.8), rng.range(-1, 1), rng.range(-0.4, 1), rng.pick(CLOTHES), { act: rng.pick([Act.Free, Act.Talk, Act.Point, Act.Film]), held: rng.pick(['none', 'balloon', 'none', 'icecream', 'film'] as const), day: k > 3 });
  }
  p.close();
}

