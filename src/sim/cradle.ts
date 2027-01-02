/**
 * Where exactly a run begins: close to the corner that was planned for it, but with nothing over the opening or at its
 * rim, so that the first bite is the choice of the player.
 *
 * It asks only the plan, with the things of every season in it, and never what happens to be there right now. So a
 * city has one such place, whatever the time of the year and however often it is started.
 */
import { cos, hypot, sin } from '../core/exact';
import type { Taken } from './frozen';
import type { Cutter, Item, Tile } from './plan/chunk';
import { away } from './plan/shape';
import { ROADS } from './plan/net';
import { dress } from './seasonal';
import { SEASONS } from './seasons';
import { CH } from './terrain';

/** Radius for which there has to be room: more than the opening has at the start, also behind the title and with a gift. */
export const CRADLE = 1.5;
/** Metres beyond that to what could go down, and to what is too large for it. */
const APART = 0.5;
const BESIDE = 0.25;
/** From its middle to the asphalt, more than the radius behind the title page, and to the tracks. */
const KERB = 1.5;
const TRACKS = 4;
/** Animals walk about, and need more room. */
const STRAY = 3;
/** Metres from the planned place up to which it looks, and from one ring to the next. */
const FAR = 24;
const RING = 0.75;
/** Not into a yard behind the houses: a road is never further away than this. */
const NEAR = 11;
/** Nothing whose middle is further away than this covers the ground here. */
export const SPAN = 26;
/** What needs a hole of more than this stays where it is, if there is no place without anything. */
const SMALL = 1.2;

export interface Cradle {
  x: number;
  z: number;
  /** What is left out there, in the form in which a run remembers what was eaten. */
  without: Taken[];
  /** The chunks that it has looked at. The city around it needs them next. */
  cut: Tile[];
}

interface Standing {
  it: Item;
  tile: Tile;
  index: number;
}

/** Metres from a point to the ground that something covers. 0 over it. */
function apart(it: Item, x: number, z: number): number {
  const dx = x - it.x;
  const dz = z - it.z;
  const s = sin(it.yaw);
  const c = cos(it.yaw);
  return hypot(Math.max(0, Math.abs(dx * c - dz * s) - (it.arch.w * it.sx) / 2), Math.max(0, Math.abs(dx * s + dz * c) - (it.arch.d * it.sz) / 2));
}

const small = (it: Item): boolean => it.arch.need < SMALL;

/** `ready` are chunks that somebody has cut already. */
export function cradle(cutter: Cutter, x: number, z: number, ready: readonly Tile[] = []): Cradle {
  const { land } = cutter;
  const tiles = new Map<string, Standing[]>();
  const cut: Tile[] = [];
  /** Everything that stands in a chunk in any season, with its number there. */
  const standing = (i: number, j: number): Standing[] => {
    const key = `${i} ${j}`;
    let all = tiles.get(key);
    if (!all) {
      const tile = ready.find((q) => q.cx === i && q.cz === j) ?? cutter.cut(i, j);
      cut.push(tile);
      const first = tile.items.length;
      all = tile.items.flatMap((it, index) => (it.mark ? [] : [{ it, tile, index }]));
      // Snow may lie in winter or not, and each has things of its own.
      for (const season of SEASONS) for (const date of season === 'spring' ? (['spring', 'winter'] as const) : [season]) dress(tile, cutter, season, date).forEach((it, k) => all!.push({ it, tile, index: first + k }));
      tiles.set(key, all);
    }
    return all;
  };
  /** Off the road, on level ground, and not behind the houses. */
  const firm = (px: number, pz: number): boolean => {
    if (cutter.areaAt(px, pz) === null || !land.firm(px, pz)) return false;
    let road = Infinity;
    for (const l of cutter.lines(px, pz)) {
      const d = away(l.pts, px, pz) - l.half;
      if (d < (l.kind === 'rail' ? TRACKS : KERB)) return false;
      if (ROADS[l.kind]) road = Math.min(road, d);
    }
    return road < NEAR;
  };
  /** What is in the way there. Null if something large is. */
  const inTheWay = (px: number, pz: number): Standing[] | null => {
    const out: Standing[] = [];
    for (let i = Math.floor((px - SPAN) / CH); i <= Math.floor((px + SPAN) / CH); i++) {
      for (let j = Math.floor((pz - SPAN) / CH); j <= Math.floor((pz + SPAN) / CH); j++) {
        for (const s of standing(i, j)) {
          const room = CRADLE + (small(s.it) ? APART : BESIDE) + (s.it.arch.cat === 'animals' ? STRAY + (s.it.roam ?? 0) : 0);
          if (apart(s.it, px, pz) >= room) continue;
          if (!small(s.it)) return null;
          out.push(s);
        }
      }
    }
    return out;
  };

  let best: { x: number; z: number; out: Standing[] } | null = null;
  for (let r = 0; r <= FAR; r += RING) {
    const n = Math.max(1, Math.round(r * 5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      const px = x + cos(a) * r;
      const pz = z + sin(a) * r;
      if (!firm(px, pz)) continue;
      const out = inTheWay(px, pz);
      if (!out || (best && out.length >= best.out.length)) continue;
      best = { x: px, z: pz, out };
      if (out.length === 0) return { x: px, z: pz, without: [], cut };
    }
  }
  // Nowhere: the few small things at the best place are not there in this run.
  if (!best) return { x, z, without: [], cut };
  const without = new Map<Tile, Uint8Array>();
  for (const { tile, index } of best.out) {
    // Room for everything that stands in that chunk: later the run writes down there what it eats.
    const bits = without.get(tile) ?? new Uint8Array((Math.max(...standing(tile.cx, tile.cz).map((s) => s.index)) >> 3) + 1);
    bits[index >> 3]! |= 1 << (index & 7);
    without.set(tile, bits);
  }
  return { x: best.x, z: best.z, without: [...without].map(([tile, bits]) => [tile.cx, tile.cz, bits]), cut };
}
