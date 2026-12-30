/**
 * What stands on and along a motorway: bridges over whatever crosses it, and the rails at its edges.
 *
 * A bridge is made of piers with a span on each, like the letter T. The span lies on its own pier and on nothing else,
 * so it comes down when the pier goes, and the next one stays. Hills keep away from crossings (see land.ts), so every
 * deck lies `HIGH` metres above level ground.
 */
import { FOOT, HIGH, PLATFORM, SPAN, crosser, gapOf, opens, valley } from './earth';
import type { Line, Node } from './net';
import { AISLE, BACK, ISLAND, KERB, OUT, PART, PUMPS, SEAT as CHAIR, at, gantry, house, luck, places, seats, toll } from './rest';
import { Act } from '../folk';
import type { Item } from './fill';
import { along, type Pts } from './shape';
import { WALK } from './streets';

/** From the middle of the motorway to the middle of a carriageway, and half of its width. */
export const CARRIAGE = 6.6;
export const WIDE = 5.7;
/** Middles of the lanes, from the middle of the motorway: the fast one, the one for lorries, and the hard shoulder. */
export const LANES = [3.2, 6.9] as const;
export const SHOULDER = 10.3;
/** Thickness of a deck. Its surface lies on `HIGH`. */
export const DECK = 0.9;
/** From the mouth of a tunnel to the middle of the gallery there. */
export const GALLERY = 11;
/** Metres of a rail, and from the middle to where the outer ones stand. */
const RAIL = 8;
const EDGE = PLATFORM - 0.6;

/** One pier with its span. Metres from what is crossed. */
export interface Part {
  pier: number;
  from: number;
  to: number;
}

/** Half of a bridge, from what is crossed to the road on the dam. */
export interface Half {
  /** The first one stands beside what is crossed. A viaduct has more. */
  parts: readonly Part[];
  /** Where the deck ends and the abutment begins, and where its slab goes over into the road. */
  deck: number;
  end: number;
}

/**
 * The dam ends in an abutment. The land is only measured every few metres, so it has its full height a little further
 * back than the dam, and a slab carries the road as far as that. The dam cannot be eaten, and neither can its end.
 */
const SLAB = 11;
/** The same in the model. */
const BUILT = 9;
/** Not worth it where two bridges almost touch. */
const LEAST = 4;
/** In the model: from its middle to where the deck ends, and from its foot to the road. */
export const SEAT = 2.8;
export const TALL = 5;

const ended = (parts: readonly Part[], deck: number, most: number): Half => ({ parts, deck, end: deck + (most - deck < LEAST ? 0 : Math.min(SLAB, most - deck)) });

/** The bridge at one end of a line, or null if nothing crosses there. */
export function half(l: Line, start: boolean): Half | null {
  const n: Node = start ? l.a : l.b;
  const motorway = n.lines.some((q) => q.fast === 'motorway');
  // Below a motorway an expressway stays on the ground.
  if (motorway && l.fast === 'expressway') return null;
  const c = crosser(n, motorway ? 'motorway' : 'expressway');
  if (!c) return null;
  const [, , ux, uz] = along(l.pts, start ? 0 : l.length);
  const [, , vx, vz] = along(c.pts, c.a === n ? 0 : c.length);
  // Whatever crosses at an angle takes more of the way, and most of it at one of the edges.
  const sin = Math.max(0.5, Math.abs(ux * vz - uz * vx));
  const most = l.length / 2;
  const end = (gapOf(c) + FOOT + PLATFORM * Math.abs(ux * vx + uz * vz)) / sin;
  const pier = Math.max((c.half + (c.kind === 'link' || c.kind === 'street' ? WALK : 0.6) + 0.9) / sin, end / 2);
  const first = Math.min(Math.max(end, pier * 2), most);
  const parts: Part[] = [{ pier: Math.min(pier, most), from: 0, to: first }];
  const far = valley(n);
  if (far <= first + 1) return ended(parts, first, most);
  const k = Math.max(1, Math.round((far - first) / SPAN));
  const long = (far - first) / k;
  for (let q = 0; q < k; q++) parts.push({ pier: first + (q + 0.5) * long, from: first + q * long, to: first + (q + 1) * long });
  return ended(parts, far, most);
}

/** Is this place along a line on a bridge? */
export function bridged(l: Line, s: number): boolean {
  const a = half(l, true);
  if (a && s < a.end) return true;
  const b = half(l, false);
  return b !== null && s > l.length - b.end;
}

const ROCKS = [0xb7b0a2, 0xa8a194, 0xc2bbae] as const;
const NEEDLES = [0x3e7a5a, 0x4a8a5c, 0x356b52] as const;
/** What grows around the mouth of a tunnel: metres into the mountain and to the side, size and colour. */
const WILD: readonly (readonly ['crag' | 'rock' | 'pine', number, number, number, number])[] = [
  ['crag', 2, 17.4, 0.75, ROCKS[0]], ['crag', 9, 17.8, 1.05, ROCKS[1]], ['crag', 17, 17.6, 1.2, ROCKS[2]],
  ['crag', 3, -17.4, 0.85, ROCKS[2]], ['crag', 11, -18, 1.15, ROCKS[0]], ['crag', 19, -17.4, 1.05, ROCKS[1]],
  ['rock', -4, 17.2, 1.1, ROCKS[1]], ['rock', -5, -18, 0.9, ROCKS[0]], ['crag', 27.5, 5, 0.9, ROCKS[1]], ['crag', 28.5, -8, 1.1, ROCKS[0]],
  ['pine', 5, 24, 0.95, NEEDLES[0]], ['pine', 14, 25, 1.15, NEEDLES[1]], ['pine', 22, 22, 0.9, NEEDLES[2]], ['pine', 9, 31, 1.05, NEEDLES[2]],
  ['pine', 4, -25, 1.1, NEEDLES[1]], ['pine', 13, -24, 0.9, NEEDLES[2]], ['pine', 21, -26, 1.15, NEEDLES[0]], ['pine', 10, -32, 1, NEEDLES[0]],
  ['pine', 31, -1.5, 1, NEEDLES[0]], ['pine', 33, 11, 1.15, NEEDLES[1]], ['pine', 35, -13, 0.95, NEEDLES[2]], ['pine', 40, 4, 1.1, NEEDLES[2]],
];

export interface Stand {
  key: 'roadpier' | 'roadspan' | 'abutment' | 'crashrail' | 'jersey' | 'gallery' | 'signbridge' | 'tollgate' | 'servicehouse' | 'grillhall' | 'grillwing' | 'roadmast' | 'fuelroof' | 'pump' | 'priceboard' | 'truck' | 'tanker' | 'coach' | 'transporter' | 'car' | 'estate' | 'van' | 'sedan' | 'mini' | 'suv' | 'lamp' | 'table' | 'planter' | 'menuboard' | 'bin' | 'person' | 'crag' | 'rock' | 'pine';
  tint?: number;
  /** How large it is, if not as usual. */
  size?: number;
  x: number;
  z: number;
  /** Direction of travel there. */
  dx: number;
  dz: number;
  /** Length, as a share of the model. */
  long: number;
  /** A span lies on the pier before it in the list, so high above level ground. */
  y?: number;
  on?: boolean;
  /** Where the road is that it stands on, if the ground below it is already higher. */
  foot?: [number, number];
  /** What somebody does there. */
  folk?: Item['folk'];
}

export function spans(l: Line): Stand[] {
  const out: Stand[] = [];
  const put = (key: Stand['key'], pts: Pts, s: number, o: number, long: number, y?: number): void => {
    const [x, z, dx, dz] = along(pts, s);
    const f = o < 0 ? -1 : 1;
    const it: Stand = { key, x: x - dz * o, z: z + dx * o, dx: dx * f, dz: dz * f, long };
    if (y !== undefined) {
      it.y = y;
      it.on = true;
    }
    out.push(it);
  };
  if (l.tunnel) {
    for (const n of [l.a, l.b]) {
      if (!opens(n)) continue;
      const [x, z] = along(l.pts, n === l.a ? 0 : l.length);
      // Its front looks at those who drive in.
      for (const side of [-1, 1]) {
        put('gallery', l.pts, n === l.a ? GALLERY : l.length - GALLERY, side * CARRIAGE, 1);
        const it = out[out.length - 1]!;
        const f = n === l.a ? -1 : 1;
        const [, , dx, dz] = along(l.pts, n === l.a ? GALLERY : l.length - GALLERY);
        Object.assign(it, { dx: dx * f, dz: dz * f, foot: [x, z] });
      }
      for (const [key, into, o, size, tint] of WILD) {
        const [u, v, dx, dz] = along(l.pts, n === l.a ? 0 : l.length);
        const f = n === l.a ? 1 : -1;
        out.push({ key, x: u + dx * f * into - dz * o, z: v + dz * f * into + dx * o, dx: ((into * 7) % 5) - 2, dz: ((o * 3) % 5) + 0.5, long: size, size, tint });
      }
    }
    return out;
  }
  const a = half(l, true);
  const b = half(l, false);
  for (const [h, start] of [[a, true], [b, false]] as const) {
    if (!h) continue;
    const at = (d: number): number => (start ? d : l.length - d);
    for (const { pier, from, to } of h.parts) {
      // Both belong to one square of the city, so not even the last digit may differ.
      const mid = Math.abs((from + to) / 2 - pier) < 0.01 ? pier : (from + to) / 2;
      for (const side of [-1, 1]) {
        put('roadpier', l.pts, at(pier), side * CARRIAGE, 1);
        put('roadspan', l.pts, at(mid), side * CARRIAGE, (to - from) / SPAN, HIGH - DECK);
      }
    }
    if (h.end > h.deck) {
      // One for both carriageways. Its front looks at what is crossed.
      const long = (h.end - h.deck) / BUILT;
      const [x, z, dx, dz] = along(l.pts, at(h.deck + SEAT * long));
      const f = start ? -1 : 1;
      out.push({ key: 'abutment', x, z, dx: dx * f, dz: dz * f, long, y: HIGH - TALL });
    }
  }
  // Rails along both edges, and concrete in the middle. A gap is left where a ramp comes in.
  const from = a ? a.end : ramped(l.a) || opens(l.a) ? 3 : 0;
  const to = l.length - (b ? b.end : opens(l.b) ? 3 : 0);
  const n = Math.floor((to - from) / RAIL);
  for (let k = 0; k < n; k++) {
    const s = from + ((k + 0.5) * (to - from)) / n;
    put('jersey', l.pts, s, 0, (to - from) / n / RAIL);
    if (l.service && s > OUT[0] - 4 && s < BACK[1] + 4) continue;
    for (const side of [-1, 1]) if (!mouth(l, s, side)) put('crashrail', l.pts, s, side * EDGE, (to - from) / n / RAIL);
  }
  // Where a motorway ends, concrete stands across it.
  for (const n of l.last ? [l.a, l.b] : []) {
    if (n.lines.some((q) => q !== l && q.kind === 'fast')) continue;
    const [x, z, dx, dz] = along(l.pts, n === l.a ? 1 : l.length - 1);
    for (const o of [-8.4, 0, 8.4]) out.push({ key: 'jersey', x: x - dz * o, z: z + dx * o, dx: -dz, dz: dx, long: 1 });
  }
  return out;
}

/** Signs, toll gates and service areas. */
export function extras(l: Line): Stand[] {
  const out: Stand[] = [];
  const put = (key: Stand['key'], s: number, o: number, turn: 'on' | 'back' | 'in' | 'out', tint?: number): void => {
    const [x, z, dx, dz] = along(l.pts, s);
    const f = o < 0 ? -1 : 1;
    // On: as one drives on that side. In: it looks at the motorway.
    const [tx, tz] = turn === 'on' ? [dx * f, dz * f] : turn === 'back' ? [-dx * f, -dz * f] : turn === 'in' ? [dz * f, -dx * f] : [-dz * f, dx * f];
    out.push({ key, x: x - dz * o, z: z + dx * o, dx: tx, dz: tz, long: 1, ...(tint === undefined ? {} : { tint }) });
  };
  if (l.kind === 'ramp') {
    const s = toll(l);
    if (s >= 0) put('tollgate', s, 0.001, 'on');
    return out;
  }
  for (const dir of [1, -1]) {
    const s = gantry(l, dir);
    if (s >= 0) put('signbridge', s, dir * CARRIAGE, 'back', l.fast === 'motorway' ? GREEN : BLUE);
  }
  if (!l.service) return out;
  for (const side of [1, -1]) station(l, side, out);
  return out;
}

/** One half of a service area. The other one never looks the same: its spaces are the other way round, its awnings have another colour. */
function station(l: Line, side: number, out: Stand[]): void {
  /** Something at a place of this half. `fu` and `fo`: where it looks, along the road and away from it. */
  const put = (key: Stand['key'], u: number, o: number, fu: number, fo: number, tint?: number, folk?: Item['folk'], long = 1): void => {
    const [x, z, dx, dz] = at(l, side, u, o);
    out.push({ key, x, z, dx: dx * fu - dz * fo, dz: dz * fu + dx * fo, long, ...(tint === undefined ? {} : { tint }), ...(folk ? { folk } : {}) });
  };
  const pick = <V>(of: readonly V[], salt: number): V => of[Math.floor(luck(l, side, salt) * of.length)]!;
  const brand = BRANDS[(Math.floor(luck(l, 0, 1) * BRANDS.length) + (side > 0 ? 0 : 2)) % BRANDS.length]!;
  const h = house(l, side);
  // By the end of the house where the terrace is.
  const beside = (d: number): number => h.end + h.t * d;

  put('priceboard', 3 - l.length / 2, EDGE + 1.6, -1, 0, brand);
  put('fuelroof', PUMPS, ISLAND, 0, -1, brand);
  for (const d of [-3.4, 3.4]) put('pump', PUMPS + d, ISLAND, 0, -1, brand);
  // Concrete between the lane and the hard shoulder, and light over both lanes.
  for (let u = -48; u <= 48; u += 8) put('jersey', u, EDGE + 1, 1, 0);
  for (const u of [-58, -28, 2, 32, 52]) put('lamp', u, EDGE + 1.9, 0, 1);
  places(l, side).forEach((p, k) => {
    if (p.taken) put(p.taken, p.u, p.o, p.fu, p.fo, pick(PAINTS, 100 + k));
  });

  if (h.grand) {
    for (const k of [-1, 0, 1] as const) put(k === 0 ? 'grillhall' : 'grillwing', h.mid + k * PART, h.o, 0, -1, brand);
    put('roadmast', h.mid - h.t * (h.half + 4.5), h.o - 1, 0, -1, brand);
  } else put('servicehouse', h.mid, h.o, 0, -1, brand);

  // The terrace. Who sits there has been there for a while, everybody else comes and goes, see stopover.ts.
  const all = seats(l, side);
  for (let k = 0; k < all.length; k += 2) put('table', all[k]!.u, all[k]!.o, 0, -1, brand);
  all.forEach((s, k) => {
    if (s.taken) put('person', s.u + s.f * CHAIR, s.o, -s.f, 0, pick(CLOTHES, 130 + k), { act: Act.Sit, day: k % 3 > 0 });
  });
  for (const d of h.grand ? [2, 4, 6, 12, 14, 16] : [2, 4, 6, 12]) put('planter', beside(d), KERB + 1.6, 0, -1);
  put('menuboard', beside(AISLE + 1.3), KERB + 1.2, 0, -1);
  put('bin', beside(AISLE - 1.6), KERB + 2, 0, -1);
  put('person', beside(11.2), 44.6, -h.t, 0, 0xf4efe2, { role: 'waiter', act: Act.Use, held: 'plate' });
  if (luck(l, side, 2) < 0.7) put('person', h.mid - h.t * 2, KERB + 1.4, 0, 1, pick(CLOTHES, 3), { act: Act.Use, held: 'coffee', day: true });
}

const GREEN = 0x2f7d4f;
const CLOTHES = [0xe4574c, 0x2f8f9d, 0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55] as const;
const BLUE = 0x2f62a8;
const BRANDS = [0xd9574a, 0x3f8f86, 0xf0b63c, 0x4a74c9] as const;
const PAINTS = [0xf4efe2, 0xc9443a, 0x3f6f9a, 0x8a929c, 0x2f343d, 0xe0a83c] as const;

const ramped = (n: Node): boolean => n.lines.some((q) => q.kind === 'ramp');

/** Does a ramp come in close to this place on this side? It takes its time to get here, so the rail has a long gap. */
function mouth(l: Line, s: number, side: number): boolean {
  const [x, z, dx, dz] = along(l.pts, s);
  for (const n of [l.a, l.b]) {
    for (const r of n.lines) {
      if (r.kind !== 'ramp') continue;
      for (let d = 0; d < r.length; d += 6) {
        const [px, pz] = along(r.pts, r.a === n ? d : r.length - d);
        const o = (px - x) * -dz + (pz - z) * dx;
        if (o * side > 0 && o * side < EDGE + 5 && Math.abs((px - x) * dx + (pz - z) * dz) < RAIL) return true;
        if (o * side > EDGE + 8) break;
      }
    }
  }
  return false;
}
