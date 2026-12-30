/** Finds the next place of a kind, from the hole outwards. Reads only the plan, so nothing has to be loaded there. */
import type { ArchKey } from '../sim/archetypes';
import { ride } from '../sim/plan/streets';
import type { Area } from '../sim/plan/face';
import type { Line } from '../sim/plan/net';
import type { OddKey } from '../sim/plan/oddities';
import { CH } from '../sim/terrain';
import type { World } from '../sim/world';

export type At = readonly [x: number, z: number];

/** Metres around the hole that are searched, one after the other, and squares for single things. */
const REACHES = [700, 1600, 3200, 5000];
const SQUARES = 45;
/** Fields in every direction in which a motorway is looked for, and the kinds of places that lie so far away. */
const FIELDS = 14;
const FAR: ReadonlySet<string> = new Set(['motorway', 'expressway', 'overpass', 'junction']);
/** So close to a place that was shown before, it is still the same one. */
const SAME = 90;
/** Milliseconds after which a search gives up. */
const PATIENCE = 4000;

const area = (a: Area) => (w: World, x: number, z: number, reach: number): At[] =>
  faces(w, x, z, reach).flatMap((f) =>
    f.net.blocks
      .filter((b) => f.area.get(b.id) === a)
      .map((b): At => {
        let [sx, sz] = [0, 0];
        for (let k = 0; k < b.pts.length; k += 2) {
          sx += b.pts[k]!;
          sz += b.pts[k + 1]!;
        }
        return [(sx * 2) / b.pts.length, (sz * 2) / b.pts.length];
      }),
  );

function faces(w: World, x: number, z: number, reach: number) {
  return w.plan.around(x - reach, z - reach, x + reach, z + reach);
}
const lines = (w: World, x: number, z: number, reach: number): Line[] => [...new Set(faces(w, x, z, reach).flatMap((f) => f.net.lines))];

/** At the road in front of something that a town is proud of. */
const odd = (kind: OddKey) => (w: World, x: number, z: number, reach: number): At[] => faces(w, x, z, reach).flatMap((f) => f.net.blocks.flatMap((b): At[] => (b.odd?.kind === kind ? [[b.odd.x, b.odd.z]] : [])));

/** Beside the middle of a line, so that the hole does not begin with it. */
const beside = (l: Line, s = l.length / 2, off = l.half + 6): At => {
  const [x, z] = ride(l, 1, s, off);
  return [x, z];
};

const mid = (test: (w: World, l: Line) => boolean) => (w: World, x: number, z: number, reach: number): At[] =>
  lines(w, x, z, reach)
    .filter((l) => test(w, l))
    .map((l) => beside(l));

/** Nodes where this holds, a little to the south of them. */
const node = (test: (kinds: Record<Line['kind'], number>, n: Line['a'], w: World) => boolean) => (w: World, x: number, z: number, reach: number): At[] =>
  [...new Set(lines(w, x, z, reach).flatMap((l) => [l.a, l.b]))]
    .filter((n) => {
      const kinds = { link: 0, street: 0, lane: 0, route: 0, edge: 0, rail: 0, river: 0, shore: 0, open: 0, fast: 0, ramp: 0 };
      for (const l of n.lines) kinds[l.kind]++;
      return test(kinds, n, w);
    })
    .map((n): At => [n.x + 2, n.z + 9]);

/** Motorways are far apart. Where they run is known without building anything, so only the closest fields of theirs are built. */
const along = (rank: 'motorway' | 'expressway' | null, find: Finder): Finder => (w, x, z) => {
  const { macro } = w.plan;
  const [i, j] = macro.nearest(x, z);
  const all: [number, number, number][] = [];
  for (let a = i - FIELDS; a <= i + FIELDS; a++) {
    for (let b = j - FIELDS; b <= j + FIELDS; b++) {
      const joined = (): boolean => [macro.link(a, b, false), macro.link(a + 1, b, true), macro.link(a, b + 1, false), macro.link(a, b, true)].some((l) => l.fast?.joined);
      if (macro.highways.passes(a, b).some((p) => (rank ? p.rank === rank : joined()))) all.push([a, b, dist(macro.centre(a, b), x, z)]);
    }
  }
  all.sort((p, q) => p[2] - q[2]);
  const out: At[] = [];
  for (const [a, b] of all.slice(0, 12)) {
    out.push(...find(w, ...macro.centre(a, b), 10));
    if (out.length > 7) break;
  }
  return out;
};

type Finder = (w: World, x: number, z: number, reach: number) => At[];

/** Found in the plan of the roads, the railways and the blocks. */
const LARGE = {
  station: ['Station', (w, x, z, reach) => lines(w, x, z, reach).flatMap((l) => {
    const s = w.cutter.stop(l);
    return s === null ? [] : [beside(l, s, 12)];
  })],
  crossing: ['Level crossing', node((k, n, w) => k.rail === 2 && k.link + k.street + k.lane > 0 && w.cutter.junction(n).rail)],
  buffers: ['End of a railway', node((k) => k.rail === 1)],
  turning: ['End of a road', node((k) => k.street + k.lane === 1 && k.link === 0 && k.rail === 0)],
  motorway: ['Motorway', along('motorway', mid((_, l) => l.fast === 'motorway'))],
  expressway: ['Expressway', along('expressway', mid((_, l) => l.fast === 'expressway'))],
  overpass: ['Motorway over a road', along(null, node((k) => k.fast === 2 && k.link === 2))],
  junction: ['Motorway junction', along(null, node((k) => k.ramp > 0 && k.link === 2))],
  climb: ['Mountain road', mid((_, l) => l.climb === true)],
  river: ['River', (w, x, z, reach) => lines(w, x, z, reach).filter((l) => l.kind === 'river').map((l) => beside(l, l.length / 2, 0))],
  shore: ['Shore', mid((_, l) => l.kind === 'shore')],
  downtown: ['Downtown', area('downtown')],
  oldtown: ['Old town', area('oldtown')],
  suburbs: ['Suburbs', area('suburbs')],
  village: ['Village', area('village')],
  industrial: ['Industry', area('industrial')],
  harbour: ['Harbour', area('harbour')],
  fishing: ['Fishing village', area('fishing')],
  beach: ['Beach', area('beach')],
  park: ['Park', area('park')],
  forest: ['Forest', area('forest')],
  mountain: ['Mountain', area('mountain')],
  dam: ['Dam', area('dam')],
  funfair: ['Amusement park', area('funfair')],
  launch: ['Launch site', area('launch')],
  mall: ['Large shopping centre', area('mall')],
  bureau: ['Headquarters of the Department', area('bureau')],
  branch: ['Branch office of the Department', area('branch')],
  stadium: ['Stadium', area('stadium')],
  zoo: ['Zoo', area('zoo')],
  wool: ['Ball of wool', odd('wool')],
  cuckoo: ['Cuckoo clock', odd('cuckoo')],
  domino: ['Row of dominoes', odd('domino')],
  pan: ['Frying pan', odd('pan')],
  gnome: ['Garden gnomes', odd('gnome')],
  topsy: ['House on its roof', odd('topsy')],
  tiny: ['Smallest museum', odd('tiny')],
  water: ['Open water', area('water')],
} satisfies Record<string, [string, Finder]>;

/** Single things, looked up square by square. */
const SMALL = {
  farm: ['Farm', 'barn'],
  church: ['Church', 'church'],
  windmill: ['Windmill', 'windmill'],
  camp: ['Camp', 'tent'],
  lighthouse: ['Lighthouse', 'lighthouse'],
  ferry: ['Ferry terminal', 'ferryhall'],
  port: ['Port with cranes', 'gantry'],
  marina: ['Marina', 'yacht'],
  busstop: ['Bus stop', 'busstop'],
  tramstop: ['Tram stop', 'tramshelter'],
  lights: ['Traffic lights', 'signal'],
  skyscraper: ['Skyscraper', 'spire'],
} satisfies Record<string, [string, ArchKey]>;

export type Place = keyof typeof LARGE | keyof typeof SMALL;
export const PLACES = Object.fromEntries([...Object.entries(LARGE), ...Object.entries(SMALL)].map(([k, v]) => [k, v[0]]).sort((a, b) => a[1]!.localeCompare(b[1]!))) as Readonly<Record<Place, string>>;

const dist = (a: At, x: number, z: number): number => Math.hypot(a[0] - x, a[1] - z);

export class Search {
  /** Places that were shown already, by kind. */
  private readonly shown = new Map<Place, At[]>();
  /** The seed of the city they are in. */
  private city: number | null = null;
  /** The last search ended because it took too long, not because there is nothing. */
  late = false;

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** The closest one that was not shown yet, or null if there is no other one within reach. */
  next(w: World, kind: Place, x: number, z: number): At | null {
    this.late = false;
    if (w.seed !== this.city) this.shown.clear();
    this.city = w.seed;
    const until = this.now() + PATIENCE;
    const old =this.shown.get(kind) ?? [];
    const fresh = (p: At): boolean => old.every((o) => dist(o, p[0], p[1]) > SAME);
    const found = kind in SMALL ? this.thing(w, SMALL[kind as keyof typeof SMALL][1], x, z, fresh, until) : this.large(w, LARGE[kind as keyof typeof LARGE][1], x, z, fresh, until, FAR.has(kind));
    if (found) this.shown.set(kind, [...old, found]);
    // The next search begins again with the closest one. Also when the time was up: it would be up again at the same spot.
    else this.shown.delete(kind);
    return found;
  }

  private large(w: World, find: Finder, x: number, z: number, fresh: (p: At) => boolean, until: number, far: boolean): At | null {
    for (const reach of REACHES) {
      if ((this.late = this.now() > until)) return null;
      const near = find(w, x, z, reach)
        .filter((p) => (far || dist(p, x, z) <= reach) && fresh(p))
        .sort((a, b) => dist(a, x, z) - dist(b, x, z));
      if (near[0]) return near[0];
    }
    return null;
  }

  private thing(w: World, key: ArchKey, x: number, z: number, fresh: (p: At) => boolean, until: number): At | null {
    const [i, j] = [Math.floor(x / CH), Math.floor(z / CH)];
    for (let r = 0; r <= SQUARES; r++) {
      let best: At | null = null;
      for (let a = -r; a <= r; a++) {
        if ((this.late = this.now() > until)) return best;
        // Only the rim of the square.
        for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : Math.max(1, 2 * r)) {
          for (const it of w.cutter.cut(i + a, j + b).items) {
            const p: At = [it.x + 2, it.z + it.arch.d / 2 + 6];
            if (it.arch.key === key && fresh(p) && (!best || dist(p, x, z) < dist(best, x, z))) best = p;
          }
        }
      }
      if (best) return best;
    }
    return null;
  }
}
