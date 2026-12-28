/**
 * What a big harbour is made of, and where. Every port has one frame of its own: it begins where the
 * coast crosses the link between two sites, `a` runs along the quay and `v` out to sea. face.ts draws
 * a straight quay of 300 m to both sides with two piers on each. Seen from the town, or mirrored:
 *
 *   breakwater ====   ==========   |   ==========   ====
 *   fishing pier   |  ferry pier  basin  container pier | container pier
 *   marina         |  small boats  tugs  ships          | ships    bulk quay
 *
 * This is a list of wishes. What stands on land is placed by the block it falls into, and what floats
 * by the water, and both leave out whatever does not fit there. So a river, a road or a bent quay only
 * costs the things that would be in the way.
 *
 * Some ports have a container terminal instead of the container piers and the bulk quay: 400 m of straight
 * quay with nothing in front of it, a strip of 36 m for the cranes, stacks up to the siding, and sheds from
 * there to the road.
 */
import { mod } from '../../core/math';
import { hash, Rng } from '../../core/rng';
import { AFLOAT, ARCH, type ArchKey } from '../archetypes';
import { paint, parked } from '../fleet';
import { Act } from '../folk';
import { CH } from '../terrain';
import type { Item } from './fill';
import { FERRY, LANDING, STRAIGHT } from './ferries';
import { TERMINAL, type Quay } from './macro';
import type { Plan } from './plan';
import type { Pts } from './shape';

/** Half of the length of the quay, and how far everything reaches from the middle. */
export const FRONT = 300;
const WIDE = 330;
const OUT = 215;
const BACK = 36;
/** The piers of face.ts: the edges of both on one side, and their length. */
const NEAR = 46;
const FAR = 176;
const PIER = 54;
const LONG = 96;
/** The middle of the piers that lorries come to, seen from the side of the containers. See gates.ts. */
export const PIERS = { containers: [NEAR + PIER / 2, FAR + PIER / 2], fish: -FAR - PIER / 2 } as const;
/** Docks on a pier for containers, in a gap between their rows: metres out, from the middle of the lane, where the gap begins and ends, and the one where somebody stands already. */
export const PIER_DOCKS = { at: [43.6, 47.4], off: 8, from: 31.4, to: 59.6, full: [-1, 47.4] } as const;
/** How far a container crane reaches out over the ships. */
export const REACH_OUT = 8;
/** The same for a large one. */
export const OVER_SHIPS = 22;
/** Behind the quay of a terminal only cranes and lanes have a place, for this many metres. */
export const STRIP = 36;
/** The middle of each block of containers. The lane beside it stays free, this many metres further inland. */
export const STACKS = [-53, -79, -105, -131] as const;
export const STACK_LANE = 8.1;

const BOXES = [0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a, 0xe8e2d2, 0xe07f3a] as const;
/** Height of a stack of containers, a hair less than another, because the colours in it follow from that: see `ownNumber` in season.ts. */
const unlike = (a: number, v: number): number => 0.985 + 0.015 * mod(a * 0.377 + v * 0.619, 1);
const HULLS = [0xd9574a, 0x2f7fa8, 0x4aa38a, 0xe07f3a] as const;
const PAINT = [0xf2efe6, 0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a] as const;
const YACHTS = [0xffffff, 0xf2efe6, 0x2f4f6f, 0xf2efe6, 0xb9e0e6] as const;
const CRANES = [0xe07f3a, 0x2f7fa8, 0xd9483b] as const;

export interface Spot {
  key: ArchKey;
  x: number;
  z: number;
  /** Which way it looks. */
  fx: number;
  fz: number;
  tint: number;
  scale: number;
  /** Taller or lower than others of its kind, on the same plot. */
  high?: number;
  /** A machine that drives this far to and fro, at most TETHER of animals.ts. */
  roam?: number;
  folk?: Item['folk'];
  riders?: number;
}

/** Everything in one port. Things on the water are sorted by chunk. */
export interface Port {
  quay: Quay;
  ashore: readonly Spot[];
  afloat: ReadonlyMap<number, readonly Spot[]>;
  /** Where the ferry lies that comes and goes, and which way is out to sea. */
  berth: Mooring;
  /** The middle of the place where cars wait for it, from the end of their road to the edge. */
  apron: Pts;
}

export interface Mooring {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** The ferry needs this much room to both sides of its way, for this many metres. */
const PASSAGE = 9;
export const CROSSING = 330;

/** Is this place in the way of the ferry? */
export function crossing(b: Mooring, x: number, z: number, by = 0): boolean {
  const s = (x - b.x) * b.dx + (z - b.z) * b.dz;
  return s > -ARCH.ferry.d / 2 && s < CROSSING && Math.abs((x - b.x) * b.dz - (z - b.z) * b.dx) < PASSAGE + by;
}

const chunkOf = (x: number, z: number): number => Math.floor(x / CH) * 67108864 + Math.floor(z / CH);

export class Ports {
  private readonly known = new Map<number, Port>();

  constructor(private readonly plan: Plan) {}

  /** The port whose quays, basins or breakwater are around this place, if there is one. */
  at(x: number, z: number): Port | null {
    return this.near(x, z, 0);
  }

  private near(x: number, z: number, by: number): Port | null {
    const { macro } = this.plan;
    const q = macro.quay(x, z);
    if (q && within(q, x, z, by)) return this.get(q);
    const l = macro.jetty(x, z);
    return l && within(l, x, z, by) ? this.get(l) : null;
  }

  /** The port that a rectangle may touch, or come closer to than `by` metres. */
  around(x0: number, z0: number, x1: number, z1: number, by = 0): Port | null {
    return this.near((x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) / 2 + by);
  }

  get(q: Quay): Port {
    let p = this.known.get(q.id);
    if (!p) this.known.set(q.id, (p = build(q, this.plan.seed)));
    return p;
  }
}

/** Does this place belong to the port? `by` metres more on all sides. */
export function within(q: Quay, x: number, z: number, by = 0): boolean {
  const a = (x - q.x) * q.ux + (z - q.z) * q.uz;
  const v = (x - q.x) * q.vx + (z - q.z) * q.vz;
  if (v >= OUT + by) return false;
  if (q.jetty === LANDING) return a * -q.hand > -20 - by && a * -q.hand < STRAIGHT + by && v > -BACK - by;
  // The side of a terminal reaches further along the coast, and inland up to its road.
  if (a * q.large > 0) return a * q.large < TERMINAL.quay + 30 + by && v > -TERMINAL.deep - by;
  return Math.abs(a) < WIDE + by && v > -BACK - by;
}

/** Is this the ground of a container terminal, `by` metres inside its borders? */
export function wharf(q: Quay, x: number, z: number, by = 0): boolean {
  if (!q.large) return false;
  const a = ((x - q.x) * q.ux + (z - q.z) * q.uz) * q.large;
  const v = (x - q.x) * q.vx + (z - q.z) * q.vz;
  return a > by && a < TERMINAL.quay - by && v < -by && v > -TERMINAL.deep + by;
}

function build(q: Quay, seed: number): Port {
  const rng = new Rng(hash(seed, q.id % 4294967296, Math.floor(q.id / 4294967296), 960));
  // Containers on one side, passengers and fish on the other.
  const { hand, jetty } = q;
  rng.next();
  const ashore: Spot[] = [];
  const afloat = new Map<number, Spot[]>();
  const add = (key: ArchKey, a: number, v: number, fa: number, fv: number, tint = 0xffffff, scale = 1, more: Partial<Spot> = {}): void => {
    const u = a * hand;
    const fu = fa * hand;
    const s: Spot = { key, x: q.x + q.ux * u + q.vx * v, z: q.z + q.uz * u + q.vz * v, fx: q.ux * fu + q.vx * fv, fz: q.uz * fu + q.vz * fv, tint, scale, ...more };
    if (!AFLOAT.has(key)) return void ashore.push(s);
    const k = chunkOf(s.x, s.z);
    const list = afloat.get(k);
    if (list) list.push(s);
    else afloat.set(k, [s]);
  };
  const crew = (n: number, a: number, v: number, wa: number, wv: number, role: 'builder' | 'fisher'): void => {
    for (let k = 0; k < n; k++) add('person', a + rng.range(-wa, wa), v + rng.range(-wv, wv), rng.range(-1, 1), rng.range(-1, 1), 0xf08a2c, 1, { folk: { act: rng.chance(0.5) ? Act.Use : Act.Rest, role, day: role === 'fisher' } });
  };
  /** Mooring posts along the edge of a pier, where nothing larger stands. */
  const bollards = (m: number): void => {
    for (const e of [-1, 1]) for (let v = 6; v < LONG; v += 10) add('bollard', m + e * (PIER / 2 - 0.9), v, e, 0, 0x3b4148);
  };
  const lamps = (m: number, at: number): void => {
    for (let v = 12; v < LONG; v += 28) for (const e of [-1, 1]) add('lamp', m + e * at, v, -e, 0);
  };

  /** Ships on both sides, cranes that reach over them, and stacks on both sides of the lane for the lorries. */
  const containers = (m: number): void => {
    const coat = rng.pick(CRANES);
    for (const e of [-1, 1]) {
      for (const v of [24, 66]) {
        const at = v + rng.range(-5, 5);
        // No two are quite as high, and so each of them works at its own time: see `ownNumber` in season.ts.
        add('gantry', m + e * (PIER / 2 + REACH_OUT - ARCH.gantry.d / 2), at, e, 0, coat, 1, { high: 0.97 + 0.03 * ((at * 7.7) % 1) });
        if (rng.chance(0.78)) add('freighter', m + e * (PIER / 2 + 5.2), v, 0, rng.chance(0.5) ? 1 : -1, rng.pick(HULLS), 1, { riders: 2 + rng.int(4) });
      }
    }
    // In the passage across, past the docks.
    add('stacker', m + 7.9, 55.6 + rng.range(-0.8, 0.8), 1, 0, 0xf0b63c);
    add('stacker', m - 7.9, 55.6 + rng.range(-0.8, 0.8), -1, 0, 0xe07f3a);
    for (const c of [-1, 1]) {
      for (let v = 7; v < LONG - 3; v += 7) {
        if (v > PIER_DOCKS.from && v < PIER_DOCKS.to) continue;
        const roll = rng.next();
        if (roll < 0.6) add('containers', m + c * 4.7, v, 1, 0, rng.pick(BOXES), 1, { high: unlike(m + c * 4.7, v) });
        else if (roll < 0.86) add('container', m + c * 3.4, v, 1, 0, rng.pick(BOXES));
        if (rng.chance(0.7)) add('container', m + c * 9, v, 1, 0, rng.pick(BOXES));
      }
    }
    add('truck', m + PIER_DOCKS.full[0] * PIER_DOCKS.off, PIER_DOCKS.full[1], -PIER_DOCKS.full[0], 0, paint(rng, 'truck'));
    crew(5, m, 45, 11, 38, 'builder');
    bollards(m);
  };

  /** Somebody who waits for the ship, and does nothing else there. The others find something to do: see folk.ts. */
  const passenger = (k: number): Partial<Spot> => ({ folk: { act: k % 2 ? Act.Use : Act.Rest, held: k % 2 ? 'none' : 'bag' } });

  /** Four lanes of cars from the end of the road to the ramp, all of them early. The last metres stay clear. */
  const queue = (m: number, stop: number, tip: number): void => {
    add('linkspan', m, tip - ARCH.linkspan.d / 2 - 0.8, 0, 1);
    for (const c of [-5.4, -1.8, 1.8, 5.4]) {
      // `v` is the bumper of the next one, whatever its length.
      for (let v = tip - 15 - rng.int(2) * 7; v > stop + 19; v -= 2) {
        if (rng.chance(0.3)) {
          v -= 5;
          continue;
        }
        const [key, tint] = parked(rng, 'ferry');
        v -= ARCH[key].d;
        if (v > stop + 17) add(key, m + c, v + ARCH[key].d / 2, 0, 1, tint);
      }
    }
    // At both ends of the row there is room for those who drive off the ship, past it and out on the road: see boarding.ts.
    for (const c of [-9, 9]) for (let v = stop + 18; v < tip - 15; v += 7) add('cone', m + c, v, 0, 1);
  };

  const ferries = (m: number): void => {
    queue(m, FERRY.stop, LONG);
    if (rng.chance(0.6)) add('ferry', m + PIER / 2 + 4.8, 38, 0, -1, 0xd9574a, 1, { riders: 8 });
    // Beside the road that comes from the town.
    add('ferryhall', m - 18.5, 14, 1, 0, 0xf2efe6);
    for (let v = 6; v < 24; v += 5.5) add('bench', m + 13, v, -1, 0);
    add('kiosk', m + 18, 12, -1, 0, 0xd9574a);
    // Past the benches, or these would stand between them and the line for the ship, and near enough to see it land.
    for (let k = 0; k < 9; k++) add('person', m + rng.range(11.5, 18), rng.range(27, 50), rng.range(-1, 1), 1, rng.pick(PAINT), 1, k < 5 ? passenger(k) : {});
    lamps(m, 19);
    bollards(m);
  };

  /** Only a ferry comes here: its lanes, a place to buy a ticket, and people who wait. */
  const landing = (): void => {
    const { mid, wide, out, stop } = LANDING;
    const m = -mid;
    queue(m, stop, out);
    add('kiosk', m + 12, stop + 14, -1, 0, 0xd9574a);
    for (const v of [26, 34]) add('bench', m + 12.6, v, -1, 0);
    for (let v = 24; v < out; v += 24) for (const e of [-1, 1]) add('lamp', m + e * (wide / 2 - 1.4), v, -e, 0);
    for (let v = 6; v < out; v += 10) for (const e of [-1, 1]) add('bollard', m + e * (wide / 2 - 0.7), v + 3, e, 0, 0x3b4148);
    for (const e of [-1, 1]) add('beacon', m + e * (wide / 2 - 1.6), out - 1.8, 0, 1, e > 0 ? 0x3f9a5f : 0xd9483b);
    for (let k = 0; k < 5; k++) add('person', m + rng.range(10.6, 13), rng.range(36, 54), rng.range(-1, 1), 1, rng.pick(PAINT), 1, k < 3 ? passenger(k) : {});
  };

  const u = -jetty.mid * hand;
  const v = jetty.out + 1.6 + ARCH.ferry.d / 2;
  const place = (a: number, o: number): [number, number] => [q.x + q.ux * a + q.vx * o, q.z + q.uz * a + q.vz * o];
  const [bx, bz] = place(u, v);
  const berth = { x: bx, z: bz, dx: q.vx, dz: q.vz };
  const apron: Pts = [...place(u, jetty.stop + 8), ...place(u, jetty.out)];
  if (jetty === LANDING) {
    landing();
    return { quay: q, ashore, afloat, berth, apron };
  }

  const fishing = (m: number): void => {
    add('fishhall', m, 16, 0, -1, 0x7fb6c9);
    add('icehouse', m + 14, 34, -1, 0, 0xf2efe6);
    add('smokehouse', m - 15, 34, 1, 0, 0xb5654a);
    for (const e of [-1, 1]) {
      for (let v = 10; v < LONG - 4; v += 14) {
        if (rng.chance(0.75)) add('trawler', m + e * (PIER / 2 + 2.8), v + rng.range(-1.2, 1.2), 0, rng.chance(0.6) ? 1 : -1, rng.pick(PAINT), 1, { riders: rng.int(3) });
        const at = m + e * (PIER / 2 - 4.5);
        for (let k = 0; k < 3; k++) {
          const what = rng.pick(['nets', 'pots', 'fishbox', 'fishbox', 'nets'] as const);
          add(what, at + rng.range(-1.5, 1.5), v + k * 3.4 + rng.range(-0.5, 0.5), e, rng.range(-0.3, 0.3), what === 'nets' ? rng.pick([0x3f8f86, 0xe07f3a, 0x4a6fa5]) : 0xffffff);
        }
      }
    }
    for (let v = 46; v < 90; v += 9) for (const c of [-6, 6]) if (rng.chance(0.8)) add('netrack', m + c, v, 0, 1, rng.pick([0x3f8f86, 0x5b6f8a, 0xe07f3a]));
    add('van', m + 6, 36, -1, 0, 0xf2efe6);
    // At the end of the pier they fish with a rod instead.
    for (let k = 0; k < 6; k++) add('person', m - 20 + k * 7 + rng.range(-1, 1), LONG - 1.1, 0, 1, 0xf0b63c, 1, { folk: { act: Act.Fish, role: 'fisher', held: 'rod', day: true } });
    crew(6, m, 45, 18, 36, 'fisher');
    lamps(m, 17);
    bollards(m);
  };

  /** One pontoon out from the quay, with boats on both sides. */
  const pontoon = (a: number, long: number): void => {
    for (let k = 0; k < long; k++) {
      const v = 6.8 + k * 12.1;
      add('pontoon', a, v, 0, 1);
      for (const e of [-1, 1]) {
        const roll = rng.next();
        if (roll < 0.62) add('yacht', a + e * 3.2, v, 0, rng.chance(0.7) ? 1 : -1, rng.pick(YACHTS), rng.range(0.85, 1), { riders: rng.int(3) });
        else if (roll < 0.9) add('boat', a + e * 2.7, v, 0, rng.chance(0.5) ? 1 : -1, rng.pick(PAINT), 0.9);
      }
    }
  };

  /** A ship of 120 m in its sections, its middle at `a`, and three cranes between its bridge and its bow. */
  const liner = (a: number, coat: number, there: boolean): void => {
    const way = rng.chance(0.5) ? 1 : -1;
    const hull = rng.pick(HULLS);
    // Another height for each of them, or all would work at the same time: see `ownNumber` in season.ts.
    for (const o of [-27, 0, 27]) add('quaycrane', a + way * o + rng.range(-3, 3), OVER_SHIPS - ARCH.quaycrane.d / 2, 0, 1, coat, 1, { high: rng.range(0.97, 1) });
    if (!there) return;
    (['shipstern', 'shipmid', 'shipmid', 'shipmid', 'shipbow'] as const).forEach((key, k) => {
      // The middle ones look the same from both ends, but not their cargo.
      const turn = k === 2 ? -way : way;
      add(key, a + way * (k - 2) * ARCH.shipmid.d, 13, turn, 0, hull, 1, key === 'shipstern' ? { riders: 9 + rng.int(8) } : {});
    });
  };

  /** Cranes for two large ships and a small one, of which at least one large ship is there, and behind the strip four blocks of containers with a lane for trucks along each. */
  const terminal = (): void => {
    const { quay } = TERMINAL;
    const coat = rng.pick(CRANES);
    liner(122, coat, true);
    liner(262, coat, rng.chance(0.75));
    add('gantry', 351, REACH_OUT - ARCH.gantry.d / 2, 0, 1, coat, 1, { high: rng.range(0.97, 1) });
    if (rng.chance(0.85)) add('freighter', 351, 5.2, rng.chance(0.5) ? 1 : -1, 0, rng.pick(HULLS), 1, { riders: 2 + rng.int(4) });
    for (let a = 46; a < quay; a += 12) add('bollard', a, -0.9, 0, 1, 0x3b4148);
    // To and fro behind the legs of the cranes, each on its own part of the lane.
    for (let a = 80; a < quay - 30; a += 70) add('straddle', a + rng.range(-8, 8), -33, rng.chance(0.5) ? 1 : -1, 0, coat, 1, { roam: 22 });
    const yard = rng.pick(CRANES);
    for (const v of STACKS) {
      // Three of the four parts of a block have a crane. It stands in a gap as wide as two rows, and a way through ends each part.
      const idle = rng.int(4);
      for (let part = 0; part < 4; part++) {
        const at = part === idle ? -1 : 3 + rng.int(6);
        for (let n = 0; n < 12; n++) {
          const a = 25 + (part * 13 + n) * 7;
          if (n === at) add('yardcrane', a + 3.5, v, 0, 1, yard, 1, { high: rng.range(0.97, 1) });
          if (n === at || n === at + 1) continue;
          // Rows lie across the block, towards the sea. Where one is missing somebody has begun a new one.
          const own = { high: unlike(a, v) };
          if (rng.chance(0.88)) add('boxbay', a, v + 1.85, rng.chance(0.5) ? 1 : -1, 0, rng.pick(BOXES), 1, own);
          else add('containers', a, v + 1.85, 0, 1, rng.pick(BOXES), 1, own);
        }
      }
      for (let a = 50 + rng.range(0, 50); a < quay - 30; a += rng.range(45, 90)) {
        // They wait beside the lane, never in it.
        if (rng.chance(0.7)) add('truck', a, v - 13, 1, 0, paint(rng, 'truck'));
        else add('stacker', a, v - 13, rng.chance(0.5) ? 1 : -1, 0, rng.chance(0.5) ? 0xf0b63c : 0xe07f3a);
      }
      for (let a = 34; a < quay; a += 70) add('lamp', a, v - 13, 0, 1);
      crew(4, quay / 2, v - 8.5, quay / 2 - 20, 1.5, 'builder');
    }
    add('lighthouse', quay - 6, -6, 1, 0, 0xd9483b);
  };

  // Lights at the ends of the piers first: nothing may take their place.
  add('beacon', -NEAR - 2.2, LONG - 2.2, 0, 1, 0xd9483b);
  add('beacon', -FAR - PIER + 2.2, LONG - 2.2, 0, 1, 0xd9483b);
  if (q.large) terminal();
  else {
    add('lighthouse', FAR + PIER - 4.6, LONG - 4.6, 1, 0, 0xd9483b);
    add('beacon', NEAR + 2.2, LONG - 2.2, 0, 1, 0x3f9a5f);
    for (const m of PIERS.containers) containers(m);
  }
  ferries(-NEAR - PIER / 2);
  fishing(PIERS.fish);

  // The basin in the middle: the harbour office, and tugs that wait for work.
  add('harbourmaster', 24, -9, 0, 1, 0xf2efe6);
  for (const a of [-30, -18, 18, 30]) if (rng.chance(0.8)) add('tug', a, 3, rng.chance(0.5) ? 1 : -1, 0, rng.pick([0xd9574a, 0x2f7fa8, 0x4aa38a]), 1, { riders: 1 + rng.int(3) });
  for (let a = -40; a <= 40; a += 8) add('bollard', a, -0.9, 0, 1, 0x3b4148);
  for (const a of [-12, -5, 5]) add('bench', a, -4, 0, 1);

  // Two pontoons for small boats between the ferry and the fishing pier.
  pontoon(-NEAR - PIER - 24, 3);
  pontoon(-FAR + 22, 3);

  // The marina, with its lift and the boats that are out of the water.
  for (const a of [-245, -261, -277, -293]) pontoon(a, 3);
  add('boatlift', -269, -5, 0, 1, 0x2f7fa8);
  for (let a = -298; a < -236; a += 5.4) if (Math.abs(a + 269) > 6 && rng.chance(0.75)) add('cradle', a, -13, 0, 1, rng.pick(PAINT));
  add('beachbar', -240, -8, 0, 1, 0x3f8f86);
  for (const a of [-248, -253]) add('table', a, -4, 0, 1, 0xd9574a);

  if (!q.large) {
    // The bulk quay: barges, tanks and an old crane.
    for (const a of [246, 262, 278, 294]) if (rng.chance(0.7)) add('barge', a, 3.4, rng.chance(0.5) ? 1 : -1, 0, rng.pick(HULLS), 1, { riders: 1 });
    for (const a of [250, 284]) add('crane', a, -5.6, 0, 1, rng.pick(CRANES));
    for (const a of [240, 262, 271, 296]) add(rng.chance(0.5) ? 'tank' : 'silo', a, -14, 0, 1, rng.pick([0xe8e2d2, 0xb9d3d6, 0xf0c98a]));
    // Lorries at the edge and behind the tanks, clear of the people in between.
    add('tanker', 251, -18.4, 0, 1, paint(rng, 'tanker'));
    add('tipper', 267, -3, 1, 0, paint(rng, 'tipper'));
    crew(4, 262, -9, 30, 4, 'builder');
    // A ship at the quay between the container piers, and work in front of it.
    add('freighter', (NEAR + PIER + FAR) / 2, 5.2, 1, 0, rng.pick(HULLS), 1, { riders: 4 });
    for (const a of [116, 158]) add('crane', a, -5.6, 0, 1, rng.pick(CRANES));
    crew(4, (NEAR + PIER + FAR) / 2, -8, 26, 5, 'builder');
  }

  // The breakwater, bent towards the shore at both ends. Ships come in through the gaps, and large ones need all of their side.
  const deep = (a: number): number => LONG + 88 - Math.max(0, Math.abs(a) - 200) * 0.45;
  for (const e of q.large ? [-1] : [-1, 1]) {
    for (let a = 44; a < FRONT + 6; a += Math.abs(a) > 200 ? 11.6 : 12.7) {
      // The ferry goes straight out between two of them.
      if (Math.abs(a * e + NEAR + PIER / 2) > 18) add('mole', a * e, deep(a), 1, a > 200 ? -0.45 * e : 0, 0xa9a49a, 1);
    }
  }
  return { quay: q, ashore, afloat, berth, apron };
}
