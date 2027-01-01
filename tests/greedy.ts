/**
 * A visitor for the tests of the foundry: goes for the nearest thing, the heavier ones first among equals, and for
 * everything in turn. It aims without fault and knows where all of it is, so a person is slower. Round the courts,
 * the recesses and the closed office it goes by their corners, the shortest way.
 */
import { tuning } from '../src/sim/difficulty';
import { FOUNDRY } from '../src/sim/inside/layout';
import { INSIDE, THINGS } from '../src/sim/inside/numbers';
import { SHELL, type Corner } from '../src/sim/inside/plan';
import { Room, type RoomEvent, type Visitor } from '../src/sim/inside/room';

const DT = 1 / 30;
const floor = FOUNDRY.floors[0]!;
const things = floor.things;
const { x0, x1, z0, z1 } = floor.vault!;
export const inVault = (t: { x: number; z: number }): boolean => t.x > x0 && t.x < x1 && t.z > z0 && t.z < z1;

type Line = readonly [Corner, Corner];
const walls: readonly Line[] = SHELL.flat().map(({ a, b }) => [a, b]);
const office: readonly Line[] = [[[x0, z0], [x0, z1]], [[x0, z1], [x1, z1]], [[x1, z1], [x1, z0]]];
/** The corners that point into the building, a little before each of them. */
const turns: readonly Corner[] = [
  ...SHELL.flatMap((ring) =>
    ring.flatMap((s, i) => {
      const n = ring[(i + 1) % ring.length]!;
      if (s.nx * (n.b[0] - n.a[0]) + s.nz * (n.b[1] - n.a[1]) > -1e-6) return [];
      const long = Math.hypot(s.nx + n.nx, s.nz + n.nz);
      return [[s.b[0] + ((s.nx + n.nx) / long) * 3.4, s.b[1] + ((s.nz + n.nz) / long) * 3.4] as const];
    }),
  ),
  [x0 - 4, z1 + 4],
  [x1 + 4, z1 + 4],
];

const side = (p: Corner, q: Corner, x: number, z: number): number => (q[0] - p[0]) * (z - p[1]) - (q[1] - p[1]) * (x - p[0]);
const free = (a: Corner, b: Corner, lines: readonly Line[]): boolean =>
  !lines.some(([p, q]) => side(p, q, ...a) * side(p, q, ...b) < 0 && side(a, b, ...p) * side(a, b, ...q) < 0);

/** From `a` to `b`: how far it is, and where to go first. */
function route(a: Corner, b: Corner, shut: boolean): { far: number; first: Corner } {
  const lines = shut ? [...walls, ...office] : walls;
  const gap = (p: Corner, q: Corner): number => Math.hypot(q[0] - p[0], q[1] - p[1]);
  if (free(a, b, lines)) return { far: gap(a, b), first: b };
  const nodes = turns.map((at) => ({ at, far: free(a, at, lines) ? gap(a, at) : Infinity, first: at, done: false }));
  let best = { far: Infinity, first: b };
  for (;;) {
    const n = nodes.filter((q) => !q.done).reduce((p, q) => (q.far < p.far ? q : p), { at: b, far: Infinity, first: b, done: true });
    if (n.far >= best.far) return best;
    n.done = true;
    if (free(n.at, b, lines)) {
      const far = n.far + gap(n.at, b);
      // Right at the corner already: on to what comes after it.
      if (far < best.far) best = { far, first: gap(a, n.first) < 1 ? b : n.first };
    }
    for (const q of nodes) {
      const far = n.far + gap(n.at, q.at);
      if (!q.done && far < q.far && free(n.at, q.at, lines)) Object.assign(q, { far, first: gap(a, n.first) < 1 ? q.at : n.first });
    }
  }
}

export interface Visit {
  sixty: number;
  time: number;
  weak: boolean;
  /** The longest time without anything, up to nine tenths. */
  dry: number;
  /** The longest time without a new area, a new kind or a thing of weight 6 and more, up to sixty percent, and in all. */
  dull: number;
  dullest: number;
}

export function visit(most = 400): Visit {
  const room = new Room(FOUNDRY, 1);
  const me: Visitor = room.admit();
  const seen = new Set<string>();
  let target = -1;
  let sixty = 0;
  let [last, dry, news, dull, dullest] = [0, 0, 0, 0, 0];
  const tell = (what: string, large: boolean): void => {
    if (seen.has(what) && !large) return;
    seen.add(what);
    dullest = Math.max(dullest, room.time - news);
    if (!sixty) dull = dullest;
    news = room.time;
  };
  const on = (e: RoomEvent, i: number): void => {
    if (room.share < 0.9) dry = Math.max(dry, room.time - last);
    last = room.time;
    if (e === 'eaten') tell(things[i]!.kind, THINGS[things[i]!.kind].w >= 6);
  };
  const where = (i: number): Corner => [room.xs[i]!, room.zs[i]!];
  while (room.share < 0.9999 && room.time < most) {
    const here: Corner = [me.x, me.z];
    if (target < 0 || room.gone[target]) {
      let best = Infinity;
      things.forEach((t, i) => {
        if (room.gone[i] || (!room.open && inVault(t))) return;
        const { w, hold } = THINGS[t.kind];
        const cost = (far: number): number => (far / INSIDE.speed + hold) / w ** 0.25;
        const to = where(i);
        // The way is never shorter than the straight line.
        if (cost(Math.hypot(to[0] - me.x, to[1] - me.z)) >= best) return;
        const d = cost(route(here, to, !room.open).far);
        if (d < best) [best, target] = [d, i];
      });
    }
    const { first } = route(here, where(target), !room.open);
    const d = Math.hypot(first[0] - me.x, first[1] - me.z) || 1;
    me.ix = (first[0] - me.x) / d;
    me.iz = (first[1] - me.z) / d;
    // Not out by the door before all of it is eaten: past it at a distance.
    const { door } = floor;
    const soon = (at: number, v: number): number => at + v * 0.13;
    if (door && Math.min(Math.abs(me.x - door.x), Math.abs(soon(me.x, me.vx) - door.x)) < door.half + 0.3 && soon(me.z, me.vz) > door.z - me.r - 0.5) me.iz = -1;
    room.update(DT, [me], tuning.normal, on);
    tell(`in ${floor.areas!.find((a) => me.x > a.x0 && me.x < a.x1 && me.z > a.z0 && me.z < a.z1 && inside(a.outline, me.x, me.z))?.id ?? 'way'}`, false);
    if (!sixty && room.share >= INSIDE.open) sixty = room.time;
  }
  if (room.time >= most) console.log(`stuck at ${here(me)} of ${me.r.toFixed(2)} m, wants ${things[target]!.kind} ${where(target).join()}, first ${route([me.x, me.z], where(target), !room.open).first.join()}, share ${room.share.toFixed(3)}, out ${me.out}`);
  return { sixty, time: room.time, weak: room.weak, dry, dull, dullest };
}

const here = (me: Visitor): string => `${me.x.toFixed(1)}, ${me.z.toFixed(1)}`;

const inside = (o: readonly Corner[], x: number, z: number): boolean =>
  o.reduce((on, [ax, az], i) => {
    const [bx, bz] = o[(i + 1) % o.length]!;
    return az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax ? !on : on;
  }, false);
