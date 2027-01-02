/**
 * Buildings that are worth a look: which of them is close to the hole, how large it is as a whole, and which way it
 * looks. The camera steps back for it, see lens.ts, and can go around it, see tour.ts in the renderer.
 *
 * In a real city most of them are made of many things that fall one by one. Which of them belong together is known
 * from the map, so the size of the whole is known before all of it has been loaded.
 */
import { ARCH, type ArchKey } from './archetypes';
import { corners, type Box } from './framing';
import { RealPlan, type Mark } from './plan/real';
import { CH } from './terrain';
import { State, type Obj, type World } from './world';

/** Buildings of several parts have a name of their own, all others that of their kind. */
export type SightName = 'duomo' | 'niklaas' | 'baafs' | 'michiels' | 'belfort' | 'castle' | 'meathall' | 'giuliano' | 'montalto' | 'francesco' | 'mazzini' | 'malta' | 'prefettura' | 'gallery' | 'leoni' | 'carmine' | 'poste' | 'antonio' | 'caterina' | 'salvatore' | 'cristo' | 'cittadella' | 'rigoletto';

/** A building as a whole. */
export interface Sight extends Box {
  /** The same building has the same one for as long as it stands. */
  id: string;
  name: SightName | null;
  kind: ArchKey;
}

/** What a building of several parts is called, the part that it is known by, and what else belongs to it. */
const WHOLES: readonly { name: SightName; heart: ArchKey; parts: RegExp; spread?: number }[] = [
  { name: 'duomo', heart: 'duomofront', parts: /^duomo/ },
  { name: 'giuliano', heart: 'giulianocross', parts: /^giuliano/ },
  { name: 'montalto', heart: 'montaltofront', parts: /^montalto/ },
  { name: 'francesco', heart: 'francescoapse', parts: /^francesco/ },
  // The garden is known by the rockwork in its middle: a box around all of it would keep the camera far away from anyone who plays in it.
  { name: 'mazzini', heart: 'rockgrotto', parts: /^rockgrotto$/ },
  { name: 'malta', heart: 'maltachurch', parts: /^malta/ },
  { name: 'prefettura', heart: 'prefettfront', parts: /^prefett/ },
  { name: 'gallery', heart: 'galleriafront', parts: /^galler/ },
  { name: 'leoni', heart: 'leonifront', parts: /^leoni/ },
  { name: 'carmine', heart: 'carminecross', parts: /^carmine/ },
  { name: 'poste', heart: 'postefront', parts: /^poste/ },
  { name: 'antonio', heart: 'antonionave', parts: /^antonio/ },
  { name: 'caterina', heart: 'caterinadome', parts: /^caterina/ },
  { name: 'salvatore', heart: 'salvatoredome', parts: /^salvatore/ },
  { name: 'cristo', heart: 'cristore', parts: /^(cristo(re|stair|climb)|matagrifone)/ },
  // The middle of the fortress only: its walls are so long that the camera would stay far away from anyone who plays there.
  { name: 'cittadella', heart: 'polveriera', parts: /^(polveriera|rovina)$/, spread: 90 },
  // The hull stays when the bow is left out, so the wreck is known by it.
  { name: 'rigoletto', heart: 'rigopoppa', parts: /^rigo/, spread: 60 },
  { name: 'niklaas', heart: 'niklaasfront', parts: /^(niklaas|gothic)/ },
  { name: 'baafs', heart: 'baafstower', parts: /^(baafs|gothic)/ },
  { name: 'michiels', heart: 'gothicstump', parts: /^gothic/ },
  { name: 'belfort', heart: 'gentbelfry', parts: /^(gentbelfry|clothhall)$/ },
  { name: 'castle', heart: 'countsgate', parts: /^counts/ },
  { name: 'meathall', heart: 'meatgable', parts: /^meat/ },
];
/** Single ones, in real cities and in all others. */
const SINGLE: ReadonlySet<ArchKey> = new Set<ArchKey>([
  'orion', 'catalani', 'alemanna', 'zancafront', 'harbourtower', 'masonhouse', 'grainhouse', 'spijker', 'tollhouse', 'measurers', 'skippers', 'unfreeskippers', 'cityhallbay', 'posttower', 'fishgate',
  'church', 'onionchurch', 'chapel', 'keep', 'belfry', 'towngate', 'windmill', 'cuckoohouse', 'altarino',
  // Trees that are older than the houses around them.
  'banyan',
]);

/** So close to the hole a building has to be, in metres from its walls and in radii of the hole, and so far away it is left again. */
export const NEAR = { in: 14, out: 24, radii: 2, more: 3 } as const;
/** Another one takes its place only when it is so many metres closer. */
const RATHER = 5;
/** Seconds between two looks around. */
const LOOK = 0.25;
/** A building of which less than this share stands is a ruin, and nobody steps back for that. */
const RUIN = 0.4;
/** Parts of a building are never further than this from the one it is known by. */
const SPREAD = 130;

interface Part {
  key: ArchKey;
  x: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface Building extends Pick<Sight, 'id' | 'name' | 'kind' | 'front'> {
  parts: Part[];
}

const partOf = ([key, x, z, turn, wide, high]: Mark): Part => ({ key, x, z, yaw: (turn * Math.PI) / 180, sx: wide, sy: high, sz: wide });

/** The buildings among what was put into the map of a real city by hand. */
export function buildings(marks: readonly Mark[]): Building[] {
  const out: Building[] = [];
  const hearts: { x: number; z: number; parts: RegExp; spread: number; of: Building }[] = [];
  for (const m of marks) {
    const whole = WHOLES.find((w) => w.heart === m[0]);
    // Two gables of the same hall are one building.
    if (!whole || out.some((b) => b.name === whole.name)) continue;
    const of: Building = { id: whole.name, name: whole.name, kind: m[0], front: partOf(m).yaw, parts: [] };
    out.push(of);
    hearts.push({ x: m[1], z: m[2], parts: whole.parts, spread: whole.spread ?? SPREAD, of });
  }
  for (const m of marks) {
    let least = SPREAD;
    let home: Building | null = null;
    for (const h of hearts) {
      const d = Math.hypot(h.x - m[1], h.z - m[2]);
      if (d >= least || d >= h.spread || !h.parts.test(m[0])) continue;
      least = d;
      home = h.of;
    }
    if (home) home.parts.push(partOf(m));
    else if (SINGLE.has(m[0])) out.push({ id: `${m[0]} ${m[1]} ${m[2]}`, name: null, kind: m[0], front: partOf(m).yaw, parts: [partOf(m)] });
  }
  return out;
}

/** The box around all parts, in the direction of the front. */
export function boxOf({ id, name, kind, front }: Building, parts: readonly Part[], ground: (x: number, z: number) => number): Sight {
  const [sin, cos] = [Math.sin(front), Math.cos(front)];
  const points: number[] = [];
  let [u0, u1, v0, v1, low, high] = [Infinity, -Infinity, Infinity, -Infinity, Infinity, -Infinity];
  for (const { key, x, z, yaw, sx, sy, sz } of parts) {
    const { w, h, d } = ARCH[key];
    const [c, s] = [Math.abs(Math.cos(yaw - front)), Math.abs(Math.sin(yaw - front))];
    const du = (w * sx * c + d * sz * s) / 2;
    const dv = (w * sx * s + d * sz * c) / 2;
    const u = x * cos - z * sin;
    const v = x * sin + z * cos;
    u0 = Math.min(u0, u - du);
    u1 = Math.max(u1, u + du);
    v0 = Math.min(v0, v - dv);
    v1 = Math.max(v1, v + dv);
    const y = ground(x, z);
    low = Math.min(low, y);
    high = Math.max(high, y + h * sy);
    corners(points, x, z, yaw, (w * sx) / 2, (d * sz) / 2, y, y + h * sy);
  }
  const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
  return { id, name, kind, front, x: u * cos + v * sin, z: v * cos - u * sin, wide: (u1 - u0) / 2, deep: (v1 - v0) / 2, low, high, points };
}

/** Metres between a place and the walls, 0 inside. */
export function apart(s: Sight, x: number, z: number): number {
  const [sin, cos] = [Math.sin(s.front), Math.cos(s.front)];
  const [dx, dz] = [x - s.x, z - s.z];
  return Math.hypot(Math.max(0, Math.abs(dx * cos - dz * sin) - s.wide), Math.max(0, Math.abs(dx * sin + dz * cos) - s.deep));
}

export class Sights {
  /** The one that the hole is near. */
  now: Sight | null = null;
  private wait = 0;
  private readonly known: Building[] | null;
  private readonly ground = (x: number, z: number): number => this.world.land.surface(x, z);

  constructor(private readonly world: World) {
    const { plan } = world;
    this.known = plan instanceof RealPlan ? buildings(plan.map.landmarks) : null;
  }

  update(dt: number, h: { x: number; z: number; r: number }): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = LOOK;
    const from = NEAR.in + h.r * NEAR.radii;
    const until = NEAR.out + h.r * NEAR.more;
    let best: Sight | null = null;
    let least = Infinity;
    for (const s of this.around(h.x, h.z, until)) {
      const mine = s.id === this.now?.id;
      const d = apart(s, h.x, h.z);
      if (d > (mine ? until : from)) continue;
      const far = mine ? d - RATHER : d;
      if (far < least) {
        least = far;
        best = s;
      }
    }
    this.now = best;
  }

  private around(x: number, z: number, reach: number): Sight[] {
    if (!this.known) return this.loose(x, z, reach);
    const close = ({ key, x: px, z: pz, sx }: Part): boolean => Math.hypot(px - x, pz - z) < reach + (ARCH[key].w + ARCH[key].d) * sx;
    return this.known.flatMap((b) => (b.parts.some(close) ? (this.whole(b) ?? []) : []));
  }

  /** Single buildings among the things that are loaded. */
  private loose(x: number, z: number, reach: number): Sight[] {
    const out: Sight[] = [];
    const far = reach + 12;
    for (let cx = Math.floor((x - far) / CH); cx <= Math.floor((x + far) / CH); cx++) {
      for (let cz = Math.floor((z - far) / CH); cz <= Math.floor((z + far) / CH); cz++) {
        for (const o of this.world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH)?.objs ?? []) {
          if (!o || !SINGLE.has(o.arch.key) || o.state !== State.Still) continue;
          const { key } = o.arch;
          const yaw = yawOf(o);
          const parts = [{ key, x: o.x, z: o.z, yaw, sx: o.sx, sy: o.sy, sz: o.sz }];
          out.push(boxOf({ id: `${key} ${o.x} ${o.z}`, name: null, kind: key, front: yaw, parts }, parts, this.ground));
        }
      }
    }
    return out;
  }

  /** What still stands of a building, or null when that is not worth a look. What is not loaded counts as standing. */
  private whole(b: Building): Sight | null {
    const left = b.parts.filter((p) => this.stands(p));
    const bulk = (list: readonly Part[]): number => list.reduce((n, { key, sx, sy, sz }) => n + ARCH[key].w * sx * ARCH[key].h * sy * ARCH[key].d * sz, 0);
    return bulk(left) < bulk(b.parts) * RUIN ? null : boxOf(b, left, this.ground);
  }

  private stands(p: Part): boolean {
    if (this.world.gone(p.key, p.x, p.z)) return false;
    const c = this.world.chunkAt(p.x, p.z);
    return !c || c.objs.some((o) => o?.arch.key === p.key && o.state === State.Still && Math.abs(o.x - p.x) + Math.abs(o.z - p.z) < 1);
  }
}

/** The yaw of something that stands upright. */
const yawOf = (o: Obj): number => 2 * Math.atan2(o.qy, o.qw);
