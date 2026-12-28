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
 */
import { hash, Rng } from '../../core/rng';
import { AFLOAT, ARCH, type ArchKey } from '../archetypes';
import { paint, parked } from '../fleet';
import { Act } from '../folk';
import { CH } from '../terrain';
import type { Item } from './fill';
import type { Quay } from './macro';
import type { Plan } from './plan';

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
/** How far a container crane reaches out over the ships. */
export const REACH_OUT = 8;

const BOXES = [0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a, 0xe8e2d2, 0xe07f3a] as const;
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
  folk?: Item['folk'];
  riders?: number;
}

/** Everything in one port. Things on the water are sorted by chunk. */
export interface Port {
  quay: Quay;
  ashore: readonly Spot[];
  afloat: ReadonlyMap<number, readonly Spot[]>;
  /** Where the ferry lies that comes and goes, and which way is out to sea. */
  berth: Berth;
}

export interface Berth {
  x: number;
  z: number;
  dx: number;
  dz: number;
}

/** The ferry needs this much room to both sides of its way, for this many metres. */
const PASSAGE = 9;
export const CROSSING = 330;

/** Is this place in the way of the ferry? */
export function crossing(b: Berth, x: number, z: number, by = 0): boolean {
  const s = (x - b.x) * b.dx + (z - b.z) * b.dz;
  return s > -ARCH.ferry.d / 2 && s < CROSSING && Math.abs((x - b.x) * b.dz - (z - b.z) * b.dx) < PASSAGE + by;
}

const chunkOf = (x: number, z: number): number => Math.floor(x / CH) * 67108864 + Math.floor(z / CH);

export class Ports {
  private readonly known = new Map<number, Port>();

  constructor(private readonly plan: Plan) {}

  /** The port whose quays, basins or breakwater are around this place, if there is one. */
  at(x: number, z: number): Port | null {
    const q = this.plan.macro.quay(x, z);
    return q && within(q, x, z) ? this.get(q) : null;
  }

  /** The port that a rectangle may touch, or come closer to than `by` metres. */
  around(x0: number, z0: number, x1: number, z1: number, by = 0): Port | null {
    const x = (x0 + x1) / 2;
    const z = (z0 + z1) / 2;
    const q = this.plan.macro.quay(x, z);
    return q && within(q, x, z, Math.hypot(x1 - x0, z1 - z0) / 2 + by) ? this.get(q) : null;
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
  return Math.abs(a) < WIDE + by && v > -BACK - by && v < OUT + by;
}

function build(q: Quay, seed: number): Port {
  const rng = new Rng(hash(seed, q.id % 4294967296, Math.floor(q.id / 4294967296), 960));
  // Containers on one side, passengers and fish on the other.
  const hand = rng.chance(0.5) ? 1 : -1;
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

  /** Ships on both sides, cranes that reach over them, and stacks with an aisle between. */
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
    add('stacker', m, 22 + rng.range(-6, 6), 0, 1, 0xf0b63c);
    add('stacker', m, 70 + rng.range(-6, 6), 0, -1, 0xe07f3a);
    for (const c of [-1, 1]) {
      for (let v = 7; v < LONG - 3; v += 7) {
        if (Math.abs(v - 45) < 5) continue;
        const roll = rng.next();
        if (roll < 0.6) add('containers', m + c * 4.7, v, 1, 0, rng.pick(BOXES));
        else if (roll < 0.86) add('container', m + c * 3.4, v, 1, 0, rng.pick(BOXES));
        if (rng.chance(0.7)) add('container', m + c * 9, v, 1, 0, rng.pick(BOXES));
      }
    }
    add('truck', m - 6, 45, 1, 0, paint(rng, 'truck'));
    crew(5, m, 45, 11, 38, 'builder');
    bollards(m);
  };

  const ferries = (m: number): void => {
    add('linkspan', m, LONG - ARCH.linkspan.d / 2 - 0.8, 0, 1);
    if (rng.chance(0.6)) add('ferry', m + PIER / 2 + 4.8, 38, 0, -1, 0xd9574a, 1, { riders: 8 });
    add('ferryhall', m - 9, 22, 1, 0, 0xf2efe6);
    // Lanes of cars, all of them early.
    for (const c of [-3.4, 0, 3.4]) {
      // `v` is the bumper of the next one, whatever its length.
      for (let v = 81 - rng.int(2) * 6; v > 44; v -= 1.4) {
        if (rng.chance(0.2)) {
          v -= 4.6;
          continue;
        }
        const [key, tint] = parked(rng, 'ferry');
        v -= ARCH[key].d;
        if (v > 40) add(key, m + c, v + ARCH[key].d / 2, 0, 1, tint);
      }
      for (let v = 40; v < 82; v += 7) if (c !== 0) add('cone', m + c * 1.9, v, 0, 1);
    }
    for (let v = 12; v < 34; v += 5.5) add('bench', m + 4, v, 1, 0);
    add('kiosk', m + 14, 20, -1, 0, 0xd9574a);
    for (let k = 0; k < 9; k++) add('person', m + rng.range(5, 12), rng.range(8, 40), rng.range(-1, 1), 1, rng.pick(PAINT));
    lamps(m, 19);
    bollards(m);
  };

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
    add('van', m, 34, 1, 0, 0xf2efe0);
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

  // Lights at the ends of the piers first: nothing may take their place.
  const tip = LONG - 4.6;
  add('lighthouse', FAR + PIER - 4.6, tip, 1, 0, 0xd9483b);
  add('beacon', NEAR + 2.2, LONG - 2.2, 0, 1, 0x3f9a5f);
  add('beacon', -NEAR - 2.2, LONG - 2.2, 0, 1, 0xd9483b);
  add('beacon', -FAR - PIER + 2.2, LONG - 2.2, 0, 1, 0xd9483b);

  containers(NEAR + PIER / 2);
  containers(FAR + PIER / 2);
  ferries(-NEAR - PIER / 2);
  fishing(-FAR - PIER / 2);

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

  // The breakwater, bent towards the shore at both ends. Ships come in through the gaps.
  const deep = (a: number): number => LONG + 88 - Math.max(0, Math.abs(a) - 200) * 0.45;
  for (const e of [-1, 1]) {
    for (let a = 44; a < FRONT + 6; a += Math.abs(a) > 200 ? 11.6 : 12.7) {
      // The ferry goes straight out between two of them.
      if (Math.abs(a * e + NEAR + PIER / 2) > 18) add('mole', a * e, deep(a), 1, a > 200 ? -0.45 * e : 0, 0xa9a49a, 1);
    }
  }
  const u = -(NEAR + PIER / 2) * hand;
  const v = LONG + 1.6 + ARCH.ferry.d / 2;
  return { quay: q, ashore, afloat, berth: { x: q.x + q.ux * u + q.vx * v, z: q.z + q.uz * u + q.vz * v, dx: q.vx, dz: q.vz } };
}
