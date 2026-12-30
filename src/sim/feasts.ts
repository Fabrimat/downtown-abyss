/**
 * What the events of the year put into the city: April has visitors, July has rockets, and at the end of October there
 * is the Long Night. All of it is something to look at. Whatever of it goes down the hole is worth nothing, only the
 * museum writes it down, so that a run is the same with it and without it.
 *
 * The plan and the seasons know nothing of it. It comes after everything else in a chunk, on ground that is free
 * anyway, so whatever was there before keeps its number and its place.
 */
import { Rng, hash } from '../core/rng';
import { ARCH, type ArchKey } from './archetypes';
import type { Feast } from './calendar';
import { Act } from './folk';
import type { Cutter, Item, Tile } from './plan/chunk';
import type { Area } from './plan/face';
import { ROOM, clear, crowned } from './seasonal';
import { CH } from './terrain';

/** In how many chunks of such an area there is something, 0 to 1. */
const SHARE: Readonly<Partial<Record<Area, number>>> = { park: 0.85, suburbs: 0.45, village: 0.45, meadow: 0.45, walled: 0.35, alpine: 0.35, downtown: 0.35, oldtown: 0.3, school: 0.4, shore: 0.3 };
/** And from the edges of the chunk: nobody asks what stands on the other side. */
const INSET = 5;
/** Places looked at in one chunk. */
const TRIES = 16;
/** Metres from the trunk of a tree. Open ground without one may be a pitch or a field. */
const FROM = 3;
const TO = 7;
/** So many metres in front of a house stay free: somebody may bring something to its door. */
export const DOORSTEP = 14;
/** From one of two things to the other, and from there to those who watch. */
const BESIDE = 3.4;
const WATCH = [2.5, 3.1] as const;

/** The two things of each event. The second one is not always there. */
const THINGS: Readonly<Record<Feast, readonly [ArchKey, ArchKey]>> = { visits: ['wokdish', 'starpost'], launches: ['cardrocket', 'stargazer'], night: ['moonlantern', 'broomrack'] };
const TINTS: Readonly<Record<Feast, readonly number[]>> = { visits: [0x9fd8b8, 0xf2b07c, 0xb9a7e0], launches: [0xd9574a, 0x3a7ca5, 0xf0b63c], night: [0xf0a030, 0x8a5aa8, 0x3f8f86] };

/** Is it in front of this house, where the doors are? */
export function onDoorstep(it: Item, x: number, z: number, r: number): boolean {
  if (it.arch.cat !== 'buildings') return false;
  const [dx, dz, sin, cos] = [x - it.x, z - it.z, Math.sin(it.yaw), Math.cos(it.yaw)];
  const across = Math.abs(dx * cos - dz * sin) - (it.arch.w * it.sx) / 2 - r;
  const along = dx * sin + dz * cos;
  return across < 0 && along > 0 && along < (it.arch.d * it.sz) / 2 + DOORSTEP + r;
}

/** What the event adds to one chunk. `season`: what the season has put there. */
export function furnishFeast(data: Tile, cutter: Cutter, feast: Feast, season: readonly Item[]): Item[] {
  const out: Item[] = [];
  const share = SHARE[data.area] ?? 0;
  const [cx, cz] = [data.cx, data.cz];
  const rng = new Rng(hash(cutter.plan.seed, cx, cz, 64));
  if (!rng.chance(share)) return out;
  const trees = data.items.filter(crowned);
  if (trees.length === 0) return out;
  const free = (x: number, z: number, r: number): boolean => {
    const [u, v] = [x - cx * CH, z - cz * CH];
    if (u < INSET || v < INSET || u > CH - INSET || v > CH - INSET) return false;
    if (!clear(data.items, season, x, z, r)) return false;
    if (data.items.some((it) => onDoorstep(it, x, z, r))) return false;
    // Animals walk about, and machines need all of their ground.
    if (data.items.some((it) => it.roam !== undefined && Math.hypot(it.x - x, it.z - z) < it.roam + r + 2)) return false;
    if (cutter.onPath(x, z) > 0) return false;
    const area = cutter.open(x, z, r);
    return area !== null && SHARE[area] !== undefined;
  };
  const put = (key: ArchKey, x: number, z: number, yaw: number, tint: number, folk?: Item['folk']): void => void out.push({ arch: ARCH[key], x, z, yaw, sx: 1, sy: 1, sz: 1, tint, keepsake: true, ...(folk && { folk }) });
  const [one, two] = THINGS[feast];
  const tints = TINTS[feast];
  for (let k = 0; k < TRIES && out.length === 0; k++) {
    const tree = rng.pick(trees);
    const a = rng.range(0, 6.283);
    const d = rng.range(FROM, TO);
    const x = tree.x + Math.cos(a) * d;
    const z = tree.z + Math.sin(a) * d;
    // Towards the camera, more or less.
    const yaw = rng.range(-0.6, 0.6);
    const tint = rng.pick(tints);
    const both = rng.chance(0.6);
    const first = rng.chance(0.5);
    if (!free(x, z, ROOM)) continue;
    const main = both || first ? one : two;
    put(main, x, z, yaw, tint);
    if (both) {
      const side = first ? 1 : -1;
      const [px, pz] = [x + side * BESIDE * Math.cos(yaw), z - side * BESIDE * Math.sin(yaw)];
      if (free(px, pz, ROOM)) put(two, px, pz, yaw + side * -0.25, rng.pick(tints));
    }
    if (feast !== 'launches' || main !== one) continue;
    // Those who have come to see it start. It never does.
    WATCH.forEach((far, j) => {
      const b = yaw + (j === 0 ? 0.35 : -0.45);
      const [px, pz] = [x + Math.sin(b) * far, z + Math.cos(b) * far];
      if (free(px, pz, 0.4) && out.every((it) => it.arch.key === one || Math.hypot(it.x - px, it.z - pz) > 1.9)) put('person', px, pz, b + Math.PI, 0xffffff, { act: j === 0 ? Act.Point : Act.Rest, held: 'none', day: true });
    });
  }
  return out;
}
