/**
 * What stands in an amusement park: a car park beside the road, a gate with booths, a broad avenue with stalls, and
 * the rides around it. The place itself is in funfair.ts.
 */
import { atan2 } from '../../core/exact';
import { ARCH, type ArchKey } from '../archetypes';
import { parked } from '../fleet';
import { Act } from '../folk';
import type { Item, Lot } from './fill';
import { ABOARD, COASTER, DEEP, FUSE, HALF, STOP, WAY, WHEEL, WHEELS, home, posts, siteOf, type Fair } from './funfair';
import { SURFACE } from './ground';
import { Plot } from './plot';

const WHITE = 0xffffff;
const ASPHALT = 0x6a6e78;
const LINE = 0xf3efe2;
const PAVING = 0xe0cfae;
const TURF = 0x86bd5c;
const RED = 0xd9483b;
const TEAL = 0x3f8f9d;
const YELLOW = 0xf0b63c;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const STALLS = [RED, TEAL, YELLOW, 0x6a4c93] as const;
const LEAVES = [0x5f9e4a, 0x79b052, 0x4b8a55] as const;

/** The middle of the lane between the two rows of cars, how wide it is, and how long the cars stand. */
const LANE = 9;
const AISLE = 6.4;
const BAY = 5;
/** Where the fence and the gate are, and the edges of the avenue. */
const FENCE = 18.6;
const AVENUE = [23.6, 38.4] as const;
/** The path of the wheel through the avenue: nobody stands in the middle of it for long. */
const FREE = 3;

/** Lays everything out. The rest of the block is left to whoever comes next. */
export function layFair(l: Lot, q: Fair): void {
  const { rng } = l;
  const ahead = q.side > 0;
  const p = new Plot(l, q.x, q.z, q.dx, q.dz, HALF * 2, DEEP, q.verge, q.line, ahead, ahead ? q.s : q.line.length - q.s);
  /** Puts something down that has its own place here, so that nobody has to ask for room. */
  const put = (key: ArchKey, a: number, b: number, fa: number, fb: number, tint: number = WHITE, more: Partial<Item> = {}): Item => {
    const [x, z] = siteOf(q, a, b);
    l.put(key, x, z, atan2(q.dx * fa - q.dz * fb, q.dz * fa + q.dx * fb), tint);
    return Object.assign(l.out[l.out.length - 1]!, more);
  };
  p.pad(-HALF, HALF, 0, DEEP, SURFACE.grass, TURF, 0);

  // Beside the road everybody parks, in two rows with a lane between them.
  const [near, far] = [LANE - AISLE / 2, LANE + AISLE / 2];
  const end = HALF - 4;
  p.pad(-WAY / 2, WAY / 2, 0, near, SURFACE.asphalt, ASPHALT);
  p.pad(-end, end, near, far, SURFACE.asphalt, ASPHALT);
  p.drive(0, WAY, [0, 0, 0, LANE, -end + 1, LANE, end - 1, LANE, 0, LANE], 'both', { surface: SURFACE.asphalt, colour: ASPHALT });
  for (const [b, look] of [[near - BAY / 2, -1], [far + BAY / 2, 1]] as const) {
    for (const s of [-1, 1]) {
      const [a0, a1] = [WAY / 2 + 1, end];
      p.pad(Math.min(s * a0, s * a1), Math.max(s * a0, s * a1), b - BAY / 2, b + BAY / 2, SURFACE.asphalt, ASPHALT);
      for (let a = a0 + 0.3; a < a1; a += 3) {
        // In front of the ticket booths people queue.
        if (look > 0 && Math.abs(a + 1.5 - 8) < 2.8) continue;
        p.pad(s * a - 0.06, s * a + 0.06, b - BAY / 2 + 0.3, b + BAY / 2 - 0.3, SURFACE.asphalt, LINE, 2);
        if (a + 3 < a1) {
          const [key, tint] = parked(rng, 'visit');
          p.car('fun', rng.next(), key, s * (a + 1.5), b, rng.chance(0.7) ? look : -look, tint);
        }
      }
    }
  }
  // From the cars to the gate, and through it.
  p.pad(-3.6, 3.6, far, AVENUE[0], SURFACE.paving, PAVING);
  put('fairgate', 0, FENCE, 0, -1, RED);
  for (const s of [-1, 1]) {
    put('ticketbooth', s * 8, FENCE + 0.6, 0, -1, YELLOW);
    p.someone(s * 8 - 0.4, FENCE - 1.4, 0, 1, rng.pick(CLOTHES), { act: Act.Talk, day: true });
    p.someone(s * 8 + 0.5, FENCE - 1.9, 0, 1, rng.pick(CLOTHES), { act: Act.Free, held: 'phone', day: true });
  }
  const { w } = ARCH.fence;
  for (let a = 9.4 + w / 2; a < HALF - 1; a += w) for (const s of [-1, 1]) put('fence', s * a, FENCE, 0, -1);
  for (let a = -HALF + 1 + w / 2; a < HALF - 1; a += w) put('fence', a, DEEP - 0.8, 0, 1);
  for (let b = FENCE + 0.4 + w / 2; b < DEEP - 2.4; b += w) for (const s of [-1, 1]) put('fence', s * (HALF - 1), b, s, 0);

  // The avenue, which the wheel looks along.
  p.pad(-HALF + 2, HALF - 2, AVENUE[0], AVENUE[1], SURFACE.paving, PAVING);
  // The front of the wheel looks away from the road: that is the side on which it will come down.
  for (const [key, a, b] of WHEELS) put(key, a, b, 0, b < WHEEL[1] ? -1 : 1, key === 'wheelframe' ? 0xf2efe6 : WHITE, key === 'ferriswheel' ? { riders: ABOARD } : {});
  put('ticketbooth', WHEEL[0] + 9, WHEEL[1] - 6, 0, 1, TEAL);
  for (const [k, a] of [-24, -17.6, -11.2, 11.2, 17.6, 24, 30.4, 36.8, 43.2].entries()) {
    if (rng.chance(0.12)) continue;
    put('fairstall', a, AVENUE[0] - 1.6, 0, 1, STALLS[k % 4]);
    for (const s of [-1, 1]) if (rng.chance(0.55)) p.someone(a + s * 0.9, AVENUE[0] + 0.7, 0, -1, rng.pick(CLOTHES), { act: s > 0 ? Act.Point : Act.Rest, day: true });
  }
  put('balloonstand', -7.4, AVENUE[0] + 2, 0, 1, YELLOW);
  put('balloonstand', 21, AVENUE[1] - 1.4, 0, -1, TEAL);
  put('icekiosk', -11.4, AVENUE[1] + 1.6, 0, -1, 0xf2a7b8);
  put('foodtruck', 16, AVENUE[1] + 1.6, 1, 0, YELLOW);
  for (const a of [-25, -3.4, 2.8, 27, 47]) {
    put('bench', a, AVENUE[1] - 0.6, 0, -1);
    if (rng.chance(0.6)) p.someone(a - 0.35, AVENUE[1] - 0.6, 0, -1, rng.pick(CLOTHES), { act: Act.Sit, held: 'icecream', day: true });
    put('bin', a + 1.7, AVENUE[1] - 0.6, 0, -1);
  }
  for (const a of [-28, -14, 7, 33, 49]) for (const b of [AVENUE[0] + 0.5, AVENUE[1] - 0.5]) p.put('lamp', a, b, 0, b > WHEEL[1] ? -1 : 1);
  const [lo, mid, hi] = [AVENUE[0] + 1.6, WHEEL[1], AVENUE[1] - 1.8];
  for (let k = 0; k < 24; k++) {
    const b = k % 2 ? rng.range(lo, mid - FREE) : rng.range(mid + FREE, hi);
    p.linger(rng.range(-27, 50), b, rng.range(-1, 1), rng.range(-1, 1), rng.pick(CLOTHES), { act: rng.pick([Act.Free, Act.Free, Act.Talk, Act.Point, Act.Film]), held: rng.pick(['none', 'balloon', 'icecream', 'none', 'film'] as const), day: k > 9 });
  }

  // Behind it the rides.
  put('coaster', ...COASTER, 0, 1);
  l.boxes.pop();
  for (const t of posts) {
    const it = put('coasterpost', t.a, t.b, 0, 1, TEAL);
    it.sy = (t.h - 0.3) / ARCH.coasterpost.h;
  }
  for (const [k, c] of home.entries()) {
    put('coastercar', c.a, c.b, c.fa, c.fb, k % 2 ? YELLOW : RED, { y: c.y, riders: 4 });
    l.boxes.pop();
  }
  // Now nobody else gets a place under it.
  const [x, z] = siteOf(q, ...COASTER);
  l.boxes.push({ x, z, ux: q.dx, uz: q.dz, hw: ARCH.coaster.w / 2, hd: ARCH.coaster.d / 2 });
  for (let k = 0; k < 6; k++) p.someone(COASTER[0] - 5 + k * 1.3, AVENUE[1] + 2.2 + (k % 2) * 0.5, 0.4, 1, rng.pick(CLOTHES), { act: k % 3 ? Act.Free : Act.Talk, day: k > 2 });
  put('carousel', -4, 48, 0, -1, WHITE, { riders: 5 });
  put('swingship', 9.4, 51, 0, -1, WHITE, { riders: 8 });
  put('droptower', 16.4, 61, 0, -1, WHITE, { riders: 8 });
  put('fusebox', ...FUSE, 0, -1);
  p.put('stopsign', FUSE[0] + 1.3, FUSE[1], 0, -1);
  for (const [a, b] of [[-11.4, 61], [-4, 61.4], [3.4, 61], [-12.6, 53.4]] as const) p.put('tree', a, b, 0, 1, rng.pick(LEAVES), rng.range(0.85, 1.05));
  for (const [a, b] of [[-9.6, 42.6], [2.4, 42.6], [12.8, 45]] as const) p.put('flowers', a, b, 0, 1, rng.pick([0xf2b8c6, 0xf4d35e, WHITE]));

  // A lawn at the end of the avenue, where people have their lunch. Nothing large stands on it.
  for (const [a, b] of [[26.4, 43.4], [33.4, 47.8], [40.6, 42.8], [44.6, 50.6], [28.4, 52.4]] as const) {
    p.put('picnic', a, b, rng.range(-1, 1), 1, rng.pick([RED, TEAL, YELLOW]));
    if (rng.chance(0.75)) p.someone(a + 1.95, b, -1, 0.2, rng.pick(CLOTHES), { act: Act.Talk, day: true });
    if (rng.chance(0.75)) p.someone(a - 1.95, b + 0.3, 1, 0, rng.pick(CLOTHES), { act: Act.Chat, day: true });
  }
  for (const [a, b] of [[24, 61], [31, 62], [38, 61], [45, 62], [51, 58], [51.4, 48]] as const) p.put('tree', a, b, 0, 1, rng.pick(LEAVES), rng.range(0.85, 1.1));
  p.put('balloonstand', STOP + 14.6, 41.4, 0, -1, RED);
  p.close();
}
