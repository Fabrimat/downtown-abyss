/**
 * Gives the people of the plan something to do: they sit on benches and logs, queue at stalls,
 * stand together and talk, play or work. Pure like the rest of the plan. It draws its luck from the
 * places of things and not from the lot, so that nothing else in the city changes.
 */
import { cos, hypot, sin } from '../../core/exact';
import { hash01 } from '../../core/rng';
import { ARCH, type ArchKey } from '../archetypes';
import { Act, type Role } from '../folk';
import type { Area } from './face';
import type { Item } from './fill';
import { Nearby } from './nearby';

/** Seats of a bench, a table, a log: to the left of its middle, in front of it, and which way they look. */
const PLACES: Readonly<Partial<Record<ArchKey, readonly (readonly [number, number, number])[]>>> = {
  // Under the roof of a stop in Messina.
  straittramshelter: [
    [-0.15, -0.14, 0],
    [-1.1, -0.14, 0],
  ],
  bench: [
    [0.45, 0.1, 0],
    [-0.45, 0.1, 0],
  ],
  table: [
    [0.78, 0, -Math.PI / 2],
    [-0.78, 0.1, Math.PI / 2],
  ],
  deckchair: [[0, 0.1, 0]],
  log: [
    [0.85, 0, 0],
    [-0.75, 0, 0],
  ],
};
/** What people sit on. */
export const SEATS: ReadonlySet<ArchKey> = new Set(Object.keys(PLACES) as ArchKey[]);
/** Where people queue: how far in front of the middle, and to which side it is open. */
const COUNTERS: Readonly<Partial<Record<ArchKey, readonly [number, number]>>> = { stall: [1.75, 0], kiosk: [1.85, 0], marketstall: [1.85, 0], icekiosk: [1.8, 0], flowerkiosk: [1.9, 0],foodtruck: [1.95, Math.PI / 2] };

const luck = (seed: number, it: Item, salt: number): number => hash01(seed, Math.round(it.x * 4), Math.round(it.z * 4), 750 + salt);

/** Moves somebody to a place next to a thing: metres to its left and in front of it. */
function move(p: Item, to: Item, left: number, front: number, turn: number): void {
  const s = sin(to.yaw);
  const c = cos(to.yaw);
  p.x = to.x + (left * c + front * s) * to.sx;
  p.z = to.z + (-left * s + front * c) * to.sz;
  p.yaw = to.yaw + turn;
  // A bench on a platform: one sits on it from up there.
  if (to.y !== undefined) p.y = to.y;
}

/** Has somebody sat down on this seat before? Restaurants bring their own guests. */
function occupied(items: readonly Item[], to: Item, [left, front]: readonly [number, number, number]): boolean {
  const s = sin(to.yaw);
  const c = cos(to.yaw);
  const x = to.x + left * c + front * s;
  const z = to.z - left * s + front * c;
  return items.some((q) => Math.abs(q.x - x) < 0.5 && Math.abs(q.z - z) < 0.5 && q.arch.cat === 'people' && q.folk?.act === Act.Sit);
}

/** Does somebody who stands here stand in this thing, or right beside it? */
function blocks(it: Item, x: number, z: number): boolean {
  const { arch } = it;
  const dx = x - it.x;
  const dz = z - it.z;
  // Nearly all of them are far away, and that is told without a root.
  const far = (arch.w * it.sx + arch.d * it.sz) / 2 + 0.31;
  if (dx > far || dx < -far || dz > far || dz < -far) return false;
  const r = hypot(arch.w * it.sx, arch.d * it.sz) / 2 + 0.3;
  if (dx * dx + dz * dz > r * r) return false;
  const s = sin(it.yaw);
  const c = cos(it.yaw);
  return Math.abs(dx * c - dz * s) < (arch.w * it.sx) / 2 + 0.3 && Math.abs(dx * s + dz * c) < (arch.d * it.sz) / 2 + 0.3;
}

/** Tells whether there is room for somebody to stand at a place. Only people may move meanwhile. */
function standing(items: readonly Item[]): (x: number, z: number, but: readonly Item[]) => boolean {
  const people = items.filter((it) => it.arch.cat === 'people');
  const still = new Nearby(items.filter((it) => it.arch.cat !== 'people').map((it) => ({ it, x: it.x, z: it.z, hw: (it.arch.w * it.sx) / 2, hd: (it.arch.d * it.sz) / 2 })));
  return (x, z, but) => !still.some(x, z, 0.31, (q) => blocks(q.it, x, z)) && !people.some((it) => blocks(it, x, z) && !but.includes(it));
}

/** The people of one block. Nobody is added: whoever is there finds a place, except for those who have one. `free` says where nobody drives or parks. */
export function* settleIn(items: Item[], area: Area, seed: number, free: (x: number, z: number) => boolean = () => true): Generator<undefined, void> {
  const folk = items.filter((it) => it.arch.cat === 'people' && !it.folk);
  if (folk.length === 0) return;
  const fire = items.find((it) => it.arch === ARCH.campfire);
  const idle: Item[] = [];
  for (const p of folk) {
    if (p.arch === ARCH.farmer) p.folk = { act: luck(seed, p, 0) < 0.7 ? Act.Hoe : Act.Rest, held: 'hoe', day: true };
    else idle.push(p);
  }
  if (fire) {
    // Whoever is at the fire sits down on the logs, as long as there is room.
    const near = idle.filter((p) => hypot(p.x - fire.x, p.z - fire.z) < 2.4);
    const logs = items.filter((it) => it.arch === ARCH.log && hypot(it.x - fire.x, it.z - fire.z) < 3);
    for (const p of near) {
      idle.splice(idle.indexOf(p), 1);
      p.folk = { role: 'tourist', act: Act.Rest, held: luck(seed, p, 1) < 0.4 ? 'coffee' : 'none' };
    }
    for (const seat of PLACES.log!) {
      for (const log of logs) {
        const p = near.pop();
        if (!p) break;
        move(p, log, ...seat);
        p.folk!.act = Act.Sit;
      }
    }
  }
  const seated = items.filter((it) => it.arch.cat === 'people' && it.folk?.act === Act.Sit);
  const clear = standing(items);
  // Half of them at most: some have to stand around.
  let seats = Math.ceil(idle.length * 0.45);
  // A hill can have thousands of people. Each check can visit all of them.
  // Pause between seats, counters or groups, keeping the same order and the same crowd.
  let visits = 0;
  for (const it of items) {
    const places = PLACES[it.arch.key];
    if (!places || it.arch === ARCH.log || seats <= 0) continue;
    if (++visits % 24 === 0) yield;
    places.forEach((seat, k) => {
      if (seats <= 0 || luck(seed, it, 2 + k) > 0.6 || occupied(seated, it, seat)) return;
      const p = idle.pop();
      if (!p) return;
      seats--;
      move(p, it, ...seat);
      p.folk = { act: Act.Sit, day: true };
      seated.push(p);
    });
  }
  for (const it of items) {
    const counter = COUNTERS[it.arch.key];
    if (!counter || idle.length < 2) continue;
    if (++visits % 24 === 0) yield;
    const [far, side] = counter;
    const n = Math.floor(luck(seed, it, 4) * 3.4);
    for (let k = 0; k < n && idle.length > 1; k++) {
      const p = idle[idle.length - 1]!;
      const [x, z] = [p.x, p.z];
      const d = far + k * 0.85;
      // Not quite in line.
      const off = (luck(seed, p, 5) - 0.5) * 0.3;
      if (side) move(p, it, d, -0.4 + off, -side);
      else move(p, it, off, d, Math.PI);
      if (!free(p.x, p.z) || !clear(p.x, p.z, [p])) {
        [p.x, p.z] = [x, z];
        break;
      }
      idle.pop();
      p.folk = { act: Act.Free, day: true };
    }
  }
  while (idle.length > 0) {
    if (++visits % 24 === 0) yield;
    const p = idle.pop()!;
    const roll = luck(seed, p, 6);
    const role: Role | undefined = area === 'industrial' || area === 'harbour' ? 'builder' : undefined;
    const alone = (): void => {
      if (role && luck(seed, p, 7) < 0.3) p.folk = { role: 'cleaner', act: Act.Sweep, day: true };
      else p.folk = { ...(role ? { role } : {}), act: luck(seed, p, 7) < 0.6 ? Act.Use : Act.Rest };
    };
    if (p.arch === ARCH.jogger || roll > 0.85 || idle.length === 0) {
      alone();
      continue;
    }
    const n = roll < 0.55 ? 1 : 2;
    const play = area === 'park' && luck(seed, p, 8) < 0.45;
    const group = [p];
    const [cx, cz] = [p.x + sin(p.yaw) * (n === 1 ? 0.55 : 0.75), p.z + cos(p.yaw) * (n === 1 ? 0.55 : 0.75)];
    for (let k = 1; k <= n && idle.length > 0; k++) {
      const q = idle[idle.length - 1]!;
      const a = p.yaw + Math.PI + (k * Math.PI * 2) / (n + 1);
      const r = n === 1 ? 0.55 : 0.75;
      const x = cx + sin(a) * r;
      const z = cz + cos(a) * r;
      if (!free(x, z) || !clear(x, z, [p, q])) break;
      idle.pop();
      q.x = x;
      q.z = z;
      q.yaw = a + Math.PI;
      group.push(q);
    }
    if (group.length === 1) alone();
    else group.forEach((q, k) => (q.folk = play ? { role: 'pupil', act: Act.Dance, held: 'none', day: true } : { ...(role ? { role } : {}), act: k === 0 ? Act.Talk : Act.Chat }));
  }
}

/** Somebody who sits on the first place of a bench or of a shelter, or on its other one. */
export function sitter(on: Item, place: 0 | 1, tint: number): Item {
  const p: Item = { arch: ARCH.person, x: 0, z: 0, yaw: 0, sx: 1, sy: 1, sz: 1, tint, folk: { act: Act.Sit, day: true } };
  move(p, on, ...PLACES[on.arch.key]![place]!);
  return p;
}

/** A few of the benches and tables along a street are taken. There are very many seats, and everybody more is a meal more. */
export function takeSeats(items: Item[], seed: number, guests: readonly Item[] = []): void {
  for (let i = items.length - 1; i >= 0; i--) {
    const it = items[i]!;
    const places = PLACES[it.arch.key];
    if (!places || it.arch === ARCH.log) continue;
    places.forEach((seat, k) => {
      if (luck(seed, it, 2 + k) > (it.arch === ARCH.table ? 0.035 : 0.015) || occupied(guests, it, seat)) return;
      const p: Item = { arch: ARCH.person, x: 0, z: 0, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0xf4b942, folk: { act: Act.Sit, day: true } };
      move(p, it, ...seat);
      items.push(p);
    });
  }
}
