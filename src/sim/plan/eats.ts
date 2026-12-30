/** Restaurants, their terraces and the people on them. */
import { atan2, cos, sin } from '../../core/exact';
import type { Rng } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { FIGURE } from '../eateries';
import { Act } from '../folk';
import { carpark } from './carparks';
import type { Area } from './face';
import { CLOTHES, type Item, type Lot } from './fill';
import { centroid } from './shape';

/** The colour of the terrace belongs to the kitchen: from above that is what it is known by. */
const CLOTH: Readonly<Partial<Record<ArchKey, number>>> = {
  pizzeria: 0xe0483a,
  trattoria: 0x5f9e4a,
  bakery: 0xe9a86a,
  cafe: 0x3f8f86,
  gelateria: 0xf7a8bd,
  burgerbar: 0xf0b23a,
  kebabhouse: 0xf08a2c,
  sushibar: 0x35507a,
  noodlebar: 0xb8324a,
  taqueria: 0x2fa8b8,
};
const STALLS = [0xd9574a, 0x3f8f86, 0xf0b63c, 0x2f7fa8, 0xf4d9a0] as const;
const SCOOTERS = [0xe4574c, 0x4aa38a, 0xf0b23a] as const;
const WHITE = 0xffffff;

/** Where which kitchen feels at home, and which part of the buildings there is a restaurant. */
const LOCAL: Readonly<Partial<Record<Area, readonly [share: number, keys: readonly ArchKey[]]>>> = {
  oldtown: [0.05, ['trattoria', 'cafe', 'bakery', 'gelateria', 'pizzeria']],
  downtown: [0.12, ['noodlebar', 'sushibar', 'kebabhouse', 'burgerbar', 'cafe', 'taqueria']],
  suburbs: [0.02, ['pizzeria', 'bakery', 'burgerbar', 'diner']],
  village: [0.05, ['inn', 'bakery', 'inn', 'cafe', 'farmshop']],
  fishing: [0.06, ['fishgrill', 'cafe', 'fishgrill']],
  harbour: [0.1, ['fishgrill', 'diner']],
  industrial: [0.08, ['diner', 'burgerbar', 'kebabhouse']],
};
/** Everything a food quarter offers. */
const OFFER: readonly ArchKey[] = ['pizzeria', 'trattoria', 'bakery', 'cafe', 'gelateria', 'burgerbar', 'kebabhouse', 'sushibar', 'noodlebar', 'taqueria'];

/** Now and then a restaurant takes the place of a house or a shop. */
export function eatery(rng: Rng, area: Area): ArchKey | null {
  const local = LOCAL[area];
  return local && rng.chance(local[0]) ? rng.pick(local[1]) : null;
}

/** Puts a sign on the roof of what was just built, if it has one and the block still may. */
export function figure(l: Lot): void {
  const host = l.out[l.out.length - 1]!;
  const f = FIGURE[host.arch.key];
  if (!f || l.figures < 1) return;
  // Hardly any pizzeria has one: only some of those among many other kitchens.
  if (f.key === 'pizzasign' && (l.area !== 'food' || l.block.id % 5 > 1)) return;
  l.figures--;
  const [s, c] = [sin(host.yaw), cos(host.yaw)];
  l.put(f.key, host.x + c * f.x + s * f.z, host.z - s * f.x + c * f.z, host.yaw, WHITE, 1, 1, 1, false);
  Object.assign(l.out[l.out.length - 1]!, { y: f.y, on: true });
}

/** Street after street of kitchens with tables in front, and a garden with long tables behind them. */
export function food(l: Lot): void {
  const { rng } = l;
  carpark(l);
  let deck: ArchKey[] = [];
  const next = (w: number): ArchKey | null => {
    if (deck.length === 0) deck = shuffled(rng);
    const k = deck.findIndex((key) => ARCH[key].w <= w);
    return k < 0 ? null : deck.splice(k, 1)[0]!;
  };
  const folk = (x: number, z: number, fx: number, fz: number, what: Item['folk'], tint: number = rng.pick(CLOTHES)): void => {
    // At night one half goes home, the other half has another one.
    const day = rng.chance(0.4);
    // Whoever stands needs room of their own: around a corner there may be the tables of somebody else.
    if (what?.act === Act.Sit) l.put('person', x, z, atan2(fx, fz), tint, 1, 1, 1, false);
    else if (!l.place('person', x, z, fx, fz, tint, 1, 1, 1, 0.02)) return;
    l.out[l.out.length - 1]!.folk = { ...what, ...(day ? { day: true } : {}) };
  };
  /** A table and whoever sits at it. */
  const table = (x: number, z: number, fx: number, fz: number, tint: number, long = false): boolean => {
    if (!l.place(long ? 'beertable' : 'table', x, z, fx, fz, tint, 1, 1, 1, 0.05)) return false;
    // To the left of the direction it looks.
    const [ux, uz] = [fz, -fx];
    if (long) {
      for (const [u, v] of [[-0.75, 0.72], [0.1, 0.72], [0.85, 0.72], [-0.6, -0.72], [0.2, -0.72], [0.8, -0.72]] as const) {
        if (rng.chance(0.5)) folk(x + ux * u + fx * v, z + uz * u + fz * v, -fx * Math.sign(v), -fz * Math.sign(v), { act: Act.Sit });
      }
    } else for (const s of [-1, 1]) if (rng.chance(0.62)) folk(x + ux * s * 0.78, z + uz * s * 0.78, -ux * s, -uz * s, { act: Act.Sit });
    return true;
  };

  l.front((place, left) => {
    const key = next(left + 1);
    if (!key) return 3;
    const { w, d } = ARCH[key];
    const [x, z, fx, fz] = place(w / 2, 4.3 + d / 2);
    if (!l.place(key, x, z, fx, fz, rng.pick(l.walls), 1, 1, 1, 0)) {
      deck.push(key);
      return 2.5;
    }
    figure(l);
    const cloth = CLOTH[key] ?? WHITE;
    // Lights along the kerb, tables below them, and one place left open for the door.
    const [gx, gz] = place(w / 2, 0.35);
    l.place('garland', gx, gz, fx, fz, WHITE, Math.min(1, w / 8.4), 1, 1, 0);
    const door = w * 0.83;
    for (let u = 1.2; u < w - 1; u += 2.5) {
      if (Math.abs(u - door) < 1.5) continue;
      const [tx, tz] = place(u, 2.1);
      table(tx, tz, fx, fz, cloth);
    }
    const [bx, bz] = place(door - 1.3, 1.3);
    l.place('menuboard', bx, bz, fx, fz, WHITE, 1, 1, 1, 0);
    if (key === 'pizzeria') {
      for (const u of [w - 0.2, w + 0.8]) {
        const [sx, sz] = place(u, 1.6);
        l.place('delivery', sx, sz, fx, fz, rng.pick(SCOOTERS), 1, 1, 1, 0.05);
      }
    }
    // Somebody carries the plates, and the cook gets some air.
    const [cx, cz] = place(door - 0.4, 3.45);
    folk(cx, cz, fx, fz, rng.chance(0.55) ? { role: 'cook', act: Act.Rest, held: 'none' } : { role: 'waiter', act: Act.Use, held: 'plate' });
    if (rng.chance(0.6)) {
      const [ax, az] = place(rng.range(1.5, w * 0.6), 3.3);
      folk(ax, az, -fx, -fz, { role: 'waiter', act: Act.Use, held: 'plate' });
    }
    // The queue, for whoever makes it to go.
    if (rng.chance(0.45)) {
      for (let k = 0; k < 2 + rng.int(3); k++) {
        const [qx, qz] = place(door + (rng.next() - 0.5) * 0.3, 2.6 - k * 0.85);
        folk(qx, qz, -fx, -fz, { act: k % 2 ? Act.Use : Act.Free });
      }
    }
    return w + rng.range(0.6, 2.2);
  });

  // The garden behind the houses.
  const [cx, cz] = centroid(l.block.pts);
  const turn = rng.range(0, 3.14);
  const [fx, fz] = [sin(turn), cos(turn)];
  l.place(rng.chance(0.5) ? 'brewery' : 'fountain', cx, cz, fx, fz, rng.pick(l.walls));
  // A few old trees for the shade: the tables go around them.
  l.scatter('bigtree', 3, [0x6fa04c, 0x88ad55], 0.7, 0.85);
  for (let v = -20; v <= 20; v += 3.4) {
    for (let u = -20; u <= 20; u += 3.4) {
      const [x, z] = [cx + fz * u + fx * v, cz - fx * u + fz * v];
      if (Math.round(v / 3.4) % 3 === 0) {
        if (Math.round(u / 3.4) % 3 === 0) l.place('garland', x, z, fx, fz, WHITE, 1, 1, 1, 0.1);
      } else if (rng.chance(0.7)) table(x, z, fx, fz, WHITE, true);
    }
  }
  l.scatter('foodtruck', 1, [0xf4b942, 0xe98a6b, 0x3f8f86], 1, 1, 0.8);
  l.scatter('marketstall', 3, STALLS, 0.9, 1.05, 0.6);
  l.scatter('tree', 5, [0x6fa04c, 0xd9a441, 0x88ad55], 0.8, 1.05);
  l.scatter('barrel', 4, [0x9d6b45]);
  l.scatter('person', 9, CLOTHES);
}

function shuffled(rng: Rng): ArchKey[] {
  const out = [...OFFER];
  for (let k = out.length - 1; k > 0; k--) {
    const n = rng.int(k + 1);
    [out[k], out[n]] = [out[n]!, out[k]!];
  }
  return out;
}
