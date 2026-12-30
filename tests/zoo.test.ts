/** The zoo: a place that fits, a way in from the road, and animals that find the way out, whichever fence goes first. */
import { describe, expect, test } from 'vitest';
import type { ArchKey } from '../src/sim/archetypes';
import { WORLD } from '../src/save';
import { JOB } from '../src/sim/folk';
import { parseFrozen, type Frozen } from '../src/sim/frozen';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import { room } from '../src/sim/plan/drives';
import { Land } from '../src/sim/plan/land';
import { ROADS } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { away, inside, type Pts } from '../src/sim/plan/shape';
import { localOf, siteOf, type Site } from '../src/sim/plan/site';
import { AROUND, ASIDE, DEEP, EDGE, FRONT, GATE_HALF, HALF, HOUSE, INSIDE, PENS, REAR, SERVICE_AT, WALL, WAY, fenceOf, wayOut, type Piece, type Spot } from '../src/sim/plan/zoo';
import { CH } from '../src/sim/terrain';
import { State, type Obj } from '../src/sim/world';
import type { ZooEvent } from '../src/sim/zoo';
import { massFor } from './places';

const SEEDS = (process.env.SEEDS ?? '1,2,3,5,7,11').split(',').map(Number);
const N = 3;

interface Found {
  seed: number;
  q: Site;
  pts: Pts;
  land: Land;
  cutter: Cutter;
}

const all: Found[] = [];
for (const seed of SEEDS) {
  const plan = new Plan(seed);
  const land = new Land(plan);
  const cutter = new Cutter(plan, land);
  for (let i = -N - 1; i <= N; i++) for (let j = -N - 1; j <= N; j++) for (const b of plan.face(i, j).net.blocks) if (b.zoo) all.push({ seed, q: b.zoo, pts: b.pts, land, cutter });
}
const name = ({ seed, q }: Found): string => `city ${seed} at ${q.x.toFixed(0)},${q.z.toFixed(0)}`;

type Placed = Item & { a: number; b: number };

/** Everything in the chunks that the site reaches, with its place in the frame of the site. */
function things({ q, cutter }: Found): Placed[] {
  const out: Placed[] = [];
  const done = new Set<string>();
  // In small steps: the site may touch a chunk with no more than a corner.
  for (let a = -HALF - 1; a <= HALF + 1; a += 2) {
    for (let b = -10; b <= DEEP + 2; b += 2) {
      const [x, z] = siteOf(q, a, b);
      const [cx, cz] = [Math.floor(x / CH), Math.floor(z / CH)];
      if (done.has(`${cx},${cz}`)) continue;
      done.add(`${cx},${cz}`);
      for (const it of cutter.cut(cx, cz).items) {
        const [u, v] = localOf(q, it.x, it.z);
        if (Math.abs(u) < HALF && v > -8 && v < DEEP) out.push({ ...it, a: u, b: v });
      }
    }
  }
  return out;
}

const WALLS: ReadonlySet<ArchKey> = new Set(WALL.map((w) => w.key));
const PIECES = PENS.reduce((n, p) => n + fenceOf(p).length, 0);

describe('the plan of the zoo', () => {
  test('there are some, and never two close to each other', () => {
    console.info(`${all.length} zoos in ${SEEDS.length} cities: ${SEEDS.map((s) => all.filter((f) => f.seed === s).length).join(', ')}, the nearest at ${SEEDS.map((s) => Math.min(...all.filter((f) => f.seed === s).map((f) => Math.hypot(f.q.x, f.q.z))).toFixed(0)).join(', ')} m`);
    expect(all.length).toBeGreaterThanOrEqual(SEEDS.length / 2);
    for (const f of all) for (const g of all) if (f !== g && f.seed === g.seed) expect(Math.hypot(f.q.x - g.q.x, f.q.z - g.q.z), name(f)).toBeGreaterThan(1000);
  });

  test('lies inside its block, on level ground', () => {
    for (const f of all) {
      for (let a = -HALF; a <= HALF; a += 4) {
        for (let b = 0; b <= DEEP; b += 4) {
          const [x, z] = siteOf(f.q, a, b);
          expect(inside(f.pts, x, z), `${name(f)}: ${a},${b}`).toBe(true);
          expect(Math.abs(f.land.ground(x, z)), `${name(f)}: ${a},${b}`).toBeLessThan(0.05);
        }
      }
    }
  });

  test('has a way in from a road that is there, clear of crossings and stops', () => {
    for (const f of all) {
      const { line, side, s } = f.q;
      expect(ROADS[line.kind], name(f)).toBeTruthy();
      expect(room(line, side, s, WAY), name(f)).toBe(true);
    }
  });

  test('everything is there, and nothing stands in a fence or in the gate', () => {
    for (const f of all) {
      const list = things(f);
      const count = (k: ArchKey): number => list.filter((it) => it.arch.key === k).length;
      expect(count('zoofence'), name(f)).toBe(PIECES);
      expect(count('zoogate'), name(f)).toBe(1);
      expect(count('birdhouse'), name(f)).toBe(1);
      for (const p of PENS) expect(count(p.beast), `${name(f)}: ${p.beast}`).toBe(p.n);
      expect(list.filter((it) => it.folk?.role === 'zookeeper').length, name(f)).toBe(10);
      expect(list.filter((it) => it.arch.cat === 'vehicles' && it.b < FRONT - 4).length, name(f)).toBeGreaterThan(12);
      for (const it of list) if (it.arch.key !== 'zoogate' && it.arch.cat !== 'people') expect(Math.abs(it.a) < GATE_HALF - 1 && Math.abs(it.b - FRONT) < 2, `${name(f)}: ${it.arch.key} in the gate`).toBe(false);
    }
  });

  test('the wall is all there, without a gap, and nothing stands in it', () => {
    for (const f of all) {
      const list = things(f);
      const pieces = list.filter((it) => WALLS.has(it.arch.key));
      expect(pieces.length, name(f)).toBe(WALL.length);
      expect(pieces.filter((it) => it.arch.key === 'zooservice').length).toBe(1);
      // Around it in small steps: every place belongs to a piece, except between the towers of the gate.
      const covered = (a: number, b: number): boolean => pieces.some((it) => {
        const [x, z] = siteOf(f.q, a, b);
        const [c, s] = [Math.cos(it.yaw), Math.sin(it.yaw)];
        const [dx, dz] = [x - it.x, z - it.z];
        return Math.abs(dx * c - dz * s) < (it.arch.w * it.sx) / 2 + 0.01 && Math.abs(dx * s + dz * c) < 0.2;
      });
      for (let a = -EDGE; a <= EDGE; a += 0.1) {
        if (Math.abs(a) > 6.2) expect(covered(a, FRONT), `${name(f)}: front at ${a.toFixed(1)}`).toBe(true);
        expect(covered(a, REAR), `${name(f)}: back at ${a.toFixed(1)}`).toBe(true);
      }
      for (let b = FRONT + 0.4; b <= REAR - 0.4; b += 0.1) for (const s of [-1, 1]) expect(covered(s * EDGE, b), `${name(f)}: side at ${b.toFixed(1)}`).toBe(true);
      for (const it of list) {
        if (WALLS.has(it.arch.key) || it.arch.key === 'zoogate' || it.arch.key === 'tree' || it.arch.key === 'poplar') continue;
        const r = Math.min(it.arch.w * it.sx, it.arch.d * it.sz) / 2;
        const [u, v] = [Math.abs(it.a), it.b];
        const off = v > FRONT && v < REAR ? Math.min(Math.abs(u - EDGE), v - FRONT + (u < 6.2 ? 99 : 0), REAR - v) : u < EDGE + 1 ? Math.min(Math.abs(v - FRONT) + (u < 6.2 ? 99 : 0), Math.abs(v - REAR)) : 99;
        expect(off, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)} in the wall`).toBeGreaterThan(0.3 + r - 0.12);
      }
      // Nobody parks in front of the gate of the keepers.
      for (const it of list) if (it.arch.cat === 'vehicles' && it.b > 12) expect(Math.abs(it.a - SERVICE_AT), `${name(f)}: ${it.arch.key} on the drive`).toBeGreaterThan(2 + (it.arch.w * it.sx) / 2);
    }
  });

  test('every keeper has a clear way to the avenue', () => {
    for (const f of all) {
      for (const it of things(f)) {
        if (it.folk?.role !== 'zookeeper') continue;
        const [a0, a1] = [Math.min(0, it.a), Math.max(0, it.a)];
        for (const o of PENS) expect(a1 > o.a0 && a0 < o.a1 && it.b > o.b0 && it.b < o.b1, `${name(f)}: ${it.a.toFixed(1)},${it.b.toFixed(1)} through ${o.beast}`).toBe(false);
        expect(a1 > HOUSE[0] - 7 && Math.abs(it.b - HOUSE[1]) < 8, `${name(f)}: ${it.a.toFixed(1)},${it.b.toFixed(1)} through the glass house`).toBe(false);
      }
    }
  });

  test('every animal has room to walk, and stays behind its fence', () => {
    for (const f of all) {
      for (const it of things(f)) {
        const pen = PENS.find((p) => p.beast === it.arch.key);
        if (!pen) continue;
        const half = (it.arch.d * it.sz) / 2;
        const free = Math.min(it.a - pen.a0, pen.a1 - it.a, it.b - pen.b0, pen.b1 - it.b);
        expect(it.roam, `${name(f)}: ${it.arch.key} at ${it.a.toFixed(1)},${it.b.toFixed(1)}`).toBeGreaterThan(0.3);
        expect(it.roam! + half, `${name(f)}: ${it.arch.key}`).toBeLessThan(free + 0.05);
      }
    }
  });

  /** Every place on a way in small steps, without its first piece, which leads through the gap itself. */
  function* steps(way: readonly (readonly [number, number])[]): Generator<[number, number]> {
    for (let k = 1; k < way.length; k++) {
      const [[a0, b0], [a1, b1]] = [way[k - 1]!, way[k]!];
      const n = Math.max(1, Math.ceil(Math.hypot(a1 - a0, b1 - b0) / 0.5));
      for (let t = 0; t <= n; t++) yield [a0 + ((a1 - a0) * t) / n, b0 + ((b1 - b0) * t) / n];
    }
  }
  const through = (o: (typeof PENS)[number], a: number, b: number): boolean => a > o.a0 - 1 && a < o.a1 + 1 && b > o.b0 - 1 && b < o.b1 + 1;

  test('from everywhere inside the wall there is a way to the road, whichever pieces of the wall are gone', () => {
    for (const holes of [[], [WALL[0]!], [WALL[30]!, WALL[50]!], [...WALL]]) {
      for (let a = -EDGE; a <= EDGE; a += 0.7) {
        for (let b = FRONT; b <= REAR; b += 0.7) {
          const way = wayOut({ a, b, fa: 0, fb: 0 }, holes);
          expect(way.every(([u, v]) => Math.abs(u) < HALF && v >= 0 && v < DEEP), `from ${a.toFixed(1)},${b.toFixed(1)}: ${way.join(' ')}`).toBe(true);
          expect(way.at(-1)).toEqual([0, 0]);
          expect(Math.hypot(way[0]![0] - a, way[0]![1] - b)).toBeLessThan(7);
        }
      }
    }
  });

  test('some are closer to a gap in the wall than to the gate, and their way is free', () => {
    let used = 0;
    for (const hole of WALL) {
      for (const p of PENS) {
        const s = fenceOf(p)[3]!;
        const way = wayOut(s, [hole]);
        expect(way.at(-1)).toEqual([0, 0]);
        const by = way.some(([a, b]) => a === hole.a && b === hole.b);
        if (by) used++;
        for (const [a, b] of steps(way)) {
          for (const o of PENS) expect(through(o, a, b), `${p.beast} by ${hole.a.toFixed(0)},${hole.b.toFixed(0)}: through ${o.beast} at ${a.toFixed(1)},${b.toFixed(1)}`).toBe(false);
          // Through the wall only where it is open.
          const inWall = b > FRONT - 0.3 && b < REAR + 0.3 && Math.abs(a) < EDGE + 0.3 && (Math.abs(Math.abs(a) - EDGE) < 0.3 || Math.abs(b - FRONT) < 0.3 || Math.abs(b - REAR) < 0.3);
          if (inWall) expect(by && Math.hypot(a - hole.a, b - hole.b) < 1.9 ? 0 : Math.abs(a), `${p.beast} by ${hole.a.toFixed(0)},${hole.b.toFixed(0)}: in the wall at ${a.toFixed(1)},${b.toFixed(1)}`).toBeLessThan(GATE_HALF - 1);
        }
      }
    }
    expect(used).toBeGreaterThan(40);
    // The gate stays the closest one for whoever lives beside it.
    expect(wayOut(fenceOf(PENS[1]!).find((s) => s.fa > 0)!, [WALL.find((w) => w.fb > 0)!])).toEqual(wayOut(fenceOf(PENS[1]!).find((s) => s.fa > 0)!));
  });

  test('from every piece of a fence there is a way out that crosses no other one', () => {
    for (const p of PENS) {
      for (const s of fenceOf(p)) {
        const way: [number, number][] = [[s.a - s.fa * 2, s.b - s.fb * 2], ...wayOut(s)];
        expect(way.at(-1)).toEqual([0, 0]);
        for (let k = 1; k < way.length; k++) {
          const [[a0, b0], [a1, b1]] = [way[k - 1]!, way[k]!];
          const n = Math.ceil(Math.hypot(a1 - a0, b1 - b0) / 0.5);
          for (let t = 0; t <= n; t++) {
            const [a, b] = [a0 + ((a1 - a0) * t) / n, b0 + ((b1 - b0) * t) / n];
            // The first piece leads through the gap itself.
            if (k > 1) for (const o of PENS) expect(a > o.a0 - 1 && a < o.a1 + 1 && b > o.b0 - 1 && b < o.b1 + 1, `${p.beast} from ${s.a},${s.b}: through ${o.beast} at ${a.toFixed(1)},${b.toFixed(1)}`).toBe(false);
            expect(Math.abs(a - HOUSE[0]) < 7 && Math.abs(b - HOUSE[1]) < 8, `${p.beast}: through the glass house`).toBe(false);
            expect(Math.abs(a), p.beast).toBeLessThan(EDGE - 1);
            expect(b, p.beast).toBeLessThan(REAR - 1);
            if (Math.abs(b - FRONT) < 0.6) expect(Math.abs(a), p.beast).toBeLessThan(GATE_HALF - 1);
          }
        }
      }
    }
  });
});

const DT = 1 / 30;

/** A hole at a zoo, which stays where it is put. */
class Visit {
  readonly game: Game;
  readonly said: { e: ZooEvent; n: number }[] = [];
  readonly q: Site;
  t = 0;

  constructor(readonly f: Found, readonly r = 1, public a = 0, public b = 10, relaxed = false, from?: Frozen) {
    this.q = f.q;
    const [x, z] = siteOf(f.q, a, b);
    this.game = new Game({ seed: f.seed, x, z, mass: massFor(r), mode: relaxed ? 'sated' : 'hungry', from, hooks: { ...NO_HOOKS, zoo: (e, _x, _z, n) => void this.said.push({ e, n }) } });
    this.game.range = 150;
    this.game.prepare();
  }

  step(dt = DT): void {
    const { game } = this;
    game.mass = massFor(this.r);
    game.hunger = 90;
    game.attention = Math.min(game.attention, 1);
    [game.hole.x, game.hole.z] = siteOf(this.q, this.a, this.b);
    game.hole.vx = game.hole.vz = 0;
    game.update(dt, 0, 0);
    if (game.choice) game.choose(game.choice[0]!);
    this.t += dt;
  }

  wait(seconds: number, each: () => void = () => undefined, dt = DT): void {
    for (const end = this.t + seconds; this.t < end; ) {
      this.step(dt);
      each();
    }
  }

  get beasts(): Obj[] {
    return this.game.zoo.out.filter((w) => !w.keeper).map((w) => w.obj);
  }

  find(key: ArchKey, s: Pick<Spot, 'a' | 'b'>): Obj | null | undefined {
    const [x, z] = siteOf(this.q, s.a, s.b);
    return this.game.world.chunkAt(x, z)?.objs.find((o) => o?.arch.key === key && Math.hypot(o.x - x, o.z - z) < 0.1);
  }

  take(key: ArchKey, s: Pick<Spot, 'a' | 'b'>): void {
    const o = this.find(key, s);
    expect(o, `${key} at ${s.a},${s.b}`).toBeTruthy();
    this.game.world.destroy(o!);
  }
}

const first = SEEDS.map((s) => all.find((f) => f.seed === s)).filter((f): f is Found => f !== undefined).slice(0, 2);

describe.each(first.map((f) => [name(f), f] as const))('the zoo of %s', { timeout: 400_000 }, (_, f) => {
  test('nobody gets out as long as all fences stand', () => {
    const v = new Visit(f);
    v.wait(12);
    expect(v.game.zoo.out.length).toBe(0);
    expect(v.said).toEqual([]);
  });

  test.each(PENS.map((p, k) => [p.beast, k] as const))('a gap in the fence of the %s lets all of them out to the road, with keepers behind them', (beast, k) => {
    const v = new Visit(f);
    v.wait(1);
    const pen = PENS[k]!;
    const fence = fenceOf(pen);
    v.take('zoofence', fence[(k * 7 + 3) % fence.length]!);
    v.wait(1);
    expect(v.said.map((s) => s.e)).toEqual(['out']);
    expect(v.said[0]!.n).toBeGreaterThan(0);
    expect(v.beasts.length).toBe(pen.n);
    expect(v.beasts.every((o) => o.arch.key === beast)).toBe(true);
    const keepers = v.game.zoo.out.filter((w) => w.keeper);
    expect(keepers.length).toBe(2);
    expect(keepers.every((w) => w.obj.job === JOB.zookeeper)).toBe(true);
    // How far everybody is from the next road, once they have had the time.
    const late = beast === 'penguin' ? 95 : beast === 'flamingo' ? 60 : 45;
    v.wait(late, () => {
      for (const w of v.game.zoo.out) expect(Number.isFinite(w.obj.x + w.obj.z + w.obj.y)).toBe(true);
    });
    for (const w of v.game.zoo.out) if (!w.keeper) {
      expect(w.way.length, `${beast} still on the paths`).toBe(0);
      expect(away(w.line!.pts, w.obj.x, w.obj.z), `${beast} away from the road`).toBeLessThan(w.line!.half + 4);
    }
    expect(v.said.length).toBe(1);
  });

  test('through a gap in the wall next to them they leave there, and not through the gate', () => {
    const v = new Visit(f);
    v.wait(1);
    const hole = WALL.filter((w) => w.fb < 0).reduce((x: Piece, y: Piece) => (Math.abs(y.a - 36) < Math.abs(x.a - 36) ? y : x));
    v.take(hole.key, hole);
    v.take('zoofence', fenceOf(PENS[3]!).find((s) => s.fb < 0 && s.a > 34)!);
    let gate = 0;
    let gap = 0;
    v.wait(30, () => {
      for (const o of v.beasts) {
        const [a, b] = localOf(v.q, o.x, o.z);
        if (Math.abs(b - FRONT) > 0.6) continue;
        if (Math.abs(a) < GATE_HALF) gate++;
        else {
          gap++;
          expect(Math.abs(a - hole.a)).toBeLessThan(2.2);
        }
      }
    });
    expect(gap).toBeGreaterThan(0);
    expect(gate).toBe(0);
  });

  test('nobody walks through the wall, however frightened', () => {
    const v = new Visit(f, 1, -30, INSIDE);
    v.wait(1);
    // Lions on the paths, and all visitors on their feet.
    v.take('zoofence', fenceOf(PENS[4]!)[0]!);
    const near: Obj[] = [];
    for (const c of v.game.world.chunks.values()) for (const o of c.objs) {
      if (!o || o.arch.cat !== 'people') continue;
      const [a, b] = localOf(v.q, o.x, o.z);
      if (Math.abs(a) < EDGE && b > FRONT && b < REAR) near.push(o);
    }
    for (const o of near) v.game.people.startle(o);
    const was = new Map<Obj, [a: number, b: number, within: boolean]>();
    let walked = 0;
    v.wait(45, () => {
      for (const o of [...near, ...v.game.zoo.out.map((w) => w.obj)]) {
        const [a, b] = localOf(v.q, o.x, o.z);
        const within = Math.abs(a) < EDGE && b > FRONT && b < REAR;
        const p = was.get(o);
        // Whoever is far away all of a sudden is somebody else: the city uses its people again.
        if (p?.[2] && !within && Math.hypot(a - p[0], b - p[1]) < 2) {
          walked++;
          expect(Math.abs(a), `${o.arch.key} at ${a.toFixed(1)},${b.toFixed(1)}`).toBeLessThan(6.3);
          expect(Math.abs(b - FRONT)).toBeLessThan(1);
        }
        was.set(o, [a, b, within]);
      }
    });
    expect(near.length).toBeGreaterThan(8);
    expect(walked).toBeGreaterThan(0);
    console.info(`${near.length} visitors and keepers, ${walked} of all went through the gate`);
  });

  // On their way along the wall, in front of a corner, at a fence, and in the gate. Holes of all sizes, and long steps as on a slow phone.
  test.each([
    [AROUND - 1, 40, 1.2, DT], [AROUND, INSIDE + 1, 1.2, 0.05], [-AROUND + 1, 50, 3, DT], [-AROUND, 60, 1.2, DT], [ASIDE - 1, 60, 1.2, 0.05], [-2, FRONT, 1.2, DT], [2.5, FRONT + 1, 1.2, 0.05], [0, FRONT + 6, 4, DT], [-ASIDE, 46, 5, 0.05],
  ])('a hole at %f,%f of %f m pushes nobody through anything, in steps of %f s, and when it leaves nobody stays behind', (a, b, r, dt) => {
    const v = new Visit(f, r, a, b);
    v.wait(1);
    for (const p of PENS) {
      // The closest one that the hole has not had by itself.
      const fence = fenceOf(p).filter((s) => v.find('zoofence', s) && Math.hypot(s.a - a, s.b - b) > r + 2);
      if (fence.length === 0) continue;
      v.take('zoofence', fence.reduce((s, t) => (Math.hypot(t.a - a, t.b - b) < Math.hypot(s.a - a, s.b - b) ? t : s)));
    }
    v.wait(0.5);
    // Everything that stands, as a line: the walls, the fences, and the glass house and the towers of the gate from side to side and from front to back.
    const lines = [
      ...WALL.map((s) => ({ ...s, key: s.key as ArchKey, half: 2 * s.long })),
      ...PENS.flatMap(fenceOf).map((s) => ({ ...s, key: 'zoofence' as ArchKey, half: 2 })),
      ...([[6.4, 0, 1], [7.8, 1, 0]] as const).map(([half, fa, fb]) => ({ key: 'birdhouse' as ArchKey, a: HOUSE[0], b: HOUSE[1], fa, fb, half })),
    ];
    const towers = [-5.3, 5.3];
    const last = new Map<Obj, [a: number, b: number]>();
    let close = 0;
    const within = (): number => v.game.zoo.out.filter((w) => !w.keeper).map((w) => localOf(v.q, w.obj.x, w.obj.z)).filter(([u, t]) => Math.abs(u) < EDGE && t > FRONT && t < REAR).length;
    const look = (): void => {
      for (const { obj } of v.game.zoo.out) {
        const [u, t] = localOf(v.q, obj.x, obj.z);
        const [u0, t0] = last.get(obj) ?? [u, t];
        last.set(obj, [u, t]);
        if (Math.hypot(u - v.a, t - v.b) < r + 4) close++;
        const at = `${obj.arch.key} from ${u0.toFixed(2)},${t0.toFixed(2)} to ${u.toFixed(2)},${t.toFixed(2)}`;
        for (const l of lines) {
          if (Math.abs(u - l.a) > 9 || Math.abs(t - l.b) > 9) continue;
          const out = (u - l.a) * l.fa + (t - l.b) * l.fb;
          const was = (u0 - l.a) * l.fa + (t0 - l.b) * l.fb;
          const along = Math.abs((u - l.a) * l.fb - (t - l.b) * l.fa);
          if (along > l.half || out * was > 0 || !v.find(l.key, l)) continue;
          expect.fail(`${at} through ${l.key} at ${l.a},${l.b}`);
        }
        for (const c of towers) if (v.find('zoogate', { a: 0, b: FRONT })) expect(Math.abs(u - c) < 1.1 && Math.abs(t - FRONT) < 0.8, `${at} in a tower`).toBe(false);
        // Nobody is somewhere else all of a sudden.
        expect(Math.hypot(u - u0, t - t0), at).toBeLessThan(1.2);
      }
    };
    v.wait(15, look, dt);
    // Now it goes away, out of the picture of those who are still here.
    [v.a, v.b] = [0, -14];
    // The penguins do not hurry for long.
    for (let n = 0; n < 10 && (n < 3 || within() > 0); n++) v.wait(12, look, dt);
    const here = v.game.zoo.out.filter((w) => !w.keeper).map((w) => localOf(v.q, w.obj.x, w.obj.z));
    const gone = here.filter(([u, t]) => Math.abs(u) > EDGE || t < FRONT || t > REAR).length;
    console.info(`hole at ${a},${b}: ${(close * dt).toFixed(0)} s close to it, ${gone} of ${here.length} are outside`);
    expect(close).toBeGreaterThan(0);
    expect(here.filter(([u, t]) => Math.abs(u) < EDGE && t > FRONT && t < REAR).map((h) => h.map((n) => n.toFixed(1)).join()), 'still inside').toEqual([]);
  });

  test('whoever waits at the road sees them come', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('zoofence', fenceOf(PENS[6]!).at(-1)!);
    v.wait(0.5);
    [v.a, v.b] = [30, 3];
    let near = Infinity;
    v.wait(25, () => {
      for (const o of v.beasts) near = Math.min(near, Math.hypot(...localOf(v.q, o.x, o.z)));
    });
    expect(near).toBeLessThan(6);
  });

  test.each([0, 3, 6])('those of enclosure %i walk on from one crossing to the next, cars wait for them, and nobody is thrown about', (k) => {
    const v = new Visit(f);
    v.wait(1);
    v.take('zoofence', fenceOf(PENS[k]!)[2]!);
    v.wait(1);
    const herd = [...v.beasts];
    expect(herd.length).toBe(PENS[k]!.n);
    const lines = new Set<unknown>();
    const last = new Map(herd.map((o) => [o, { x: o.x, z: o.z, t: v.t }]));
    let longest = 0;
    let waited = 0;
    let thrown = 0;
    // Whoever has got out to bring something may run away from them, and after a while others push the empty van out of their way.
    const left = new Set<Obj>();
    const { traffic } = v.game;
    const { shove } = traffic;
    traffic.shove = (o, vx, vz) => {
      if (o.state === State.Still) left.add(o);
      shove(o, vx, vz);
    };
    v.wait(150, () => {
      for (const w of v.game.zoo.out) if (w.line) lines.add(w.line);
      for (const o of v.beasts) {
        const p = last.get(o)!;
        if (Math.hypot(o.x - p.x, o.z - p.z) > 3) last.set(o, { x: o.x, z: o.z, t: v.t });
        else longest = Math.max(longest, v.t - p.t);
      }
      for (const c of v.game.traffic.cars) if (c.active && c.v < 0.5 && v.beasts.some((o) => Math.hypot(o.x - c.obj.x, o.z - c.obj.z) < 9)) waited += DT;
      for (const b of v.game.bodies.list) if (b.active && b.obj.arch.cat === 'vehicles' && b.obj.need > 1 && !left.has(b.obj) && herd.some((o) => Math.hypot(o.x - b.obj.x, o.z - b.obj.z) < 6)) thrown++;
    });
    console.info(`${PENS[k]!.beast}: ${lines.size} roads, cars waited ${waited.toFixed(0)} s, the longest rest ${longest.toFixed(1)} s, ${thrown} cars thrown`);
    expect(lines.size).toBeGreaterThan(2);
    expect(longest).toBeLessThan(25);
    expect(waited).toBeGreaterThan(0);
    expect(thrown).toBe(0);
  });

  test('a car stops for an elephant in front of it, and is not thrown away by one that runs into it', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('zoofence', fenceOf(PENS[0]!)[2]!);
    v.wait(1);
    const w = v.game.zoo.out.find((w) => !w.keeper)!;
    const { cars } = v.game.traffic;
    const quick = (): (typeof cars)[number] | undefined => cars.find((c) => c.active && c.v > 5 && c.turn < 0 && c.crash <= 0 && c.obj.need > 1.4 && c.obj.need < 2.4);
    const until = (): NonNullable<ReturnType<typeof quick>> => {
      for (let t = 0; t < 40 && !quick(); t += DT) v.step();
      return quick()!;
    };
    // It stands still, 14 m ahead.
    const c = until();
    const [x, z] = [c.box.x + c.box.fx * 14, c.box.z + c.box.fz * 14];
    let slowest = Infinity;
    v.wait(5, () => {
      [w.obj.x, w.obj.z, w.vx, w.vz] = [x, z, 0, 0];
      slowest = Math.min(slowest, c.v);
    });
    expect(slowest).toBeLessThan(0.5);
    expect(c.active).toBe(true);
    // And now it comes from the front, as fast as nothing here runs.
    const d = until();
    const { obj } = d;
    [w.obj.x, w.obj.z] = [d.box.x + d.box.fx * 3, d.box.z + d.box.fz * 3];
    [w.vx, w.vz] = [-d.box.fx * 12, -d.box.fz * 12];
    // Far from the hole it may be cleared away at once, and its place in the list goes to another one.
    let crash = 0;
    v.wait(1, () => {
      if (d.active && d.obj === obj) crash = Math.max(crash, d.crash);
    });
    expect(crash).toBeGreaterThan(0);
    expect(v.game.bodies.list.some((b) => b.active && b.obj === obj)).toBe(false);
  });

  test('every enclosure has somebody who comes after its animals, also the last one', () => {
    const v = new Visit(f);
    v.wait(1);
    const seen = new Set<Obj>();
    for (const p of PENS) {
      const before = seen.size;
      v.take('zoofence', fenceOf(p)[1]!);
      v.wait(1, () => {
        for (const w of v.game.zoo.out) if (w.keeper) seen.add(w.obj);
      });
      expect(seen.size, p.beast).toBeGreaterThan(before);
    }
  });

  test('an enclosure without animals counts without a word, and those who are out can be eaten', () => {
    const v = new Visit(f, 4, -13, 34);
    v.wait(1);
    const penguins = (): number => [...v.game.world.chunks.values()].reduce((n, c) => n + c.herd.filter((i) => c.objs[i]?.arch.key === 'penguin').length, 0);
    for (const c of v.game.world.chunks.values()) for (const i of c.herd) if (c.objs[i]?.arch.key === 'kangaroo') v.game.world.destroy(c.objs[i]!);
    v.take('zoofence', fenceOf(PENS[5]!)[0]!);
    v.wait(1);
    expect(v.said.map((s) => s.e)).toEqual(['empty']);
    expect(penguins()).toBeLessThan(8);
    // Right at the gate, where all lions have to pass.
    [v.a, v.b] = [0, 10];
    v.wait(1);
    v.take('zoofence', fenceOf(PENS[4]!)[0]!);
    v.wait(0.5);
    const lions = [...v.beasts];
    expect(lions.length).toBe(4);
    const eaten = v.game.counts.animals;
    v.wait(40, () => {
      const o = lions.find((o) => v.beasts.includes(o));
      if (o) [v.a, v.b] = localOf(v.q, o.x, o.z);
    });
    expect(v.beasts.length).toBe(0);
    expect(v.game.counts.animals).toBeGreaterThanOrEqual(eaten + 4);
  });

  test('all fences and the glass house at once: birds in the air, one message each, and nobody is left', () => {
    const v = new Visit(f);
    v.wait(1);
    for (const p of PENS) v.take('zoofence', fenceOf(p)[0]!);
    v.take('birdhouse', { a: HOUSE[0], b: HOUSE[1] });
    v.wait(1);
    expect(v.said.filter((s) => s.e === 'out').length).toBe(PENS.length);
    expect(v.said.filter((s) => s.e === 'birds').length).toBe(1);
    expect(v.said.filter((s) => s.e === 'all').length).toBe(1);
    expect(v.game.zoo.birds.length).toBeGreaterThan(8);
    v.wait(50);
    expect(v.game.zoo.birds.length).toBe(0);
    expect(v.said.length).toBe(PENS.length + 2);
  });

  test.each([1, 4, 9, 22])('a hole of %f m that crosses the whole place eats and never stops anything', (r) => {
    const v = new Visit(f, r, 0, 4);
    v.wait(1);
    for (const [a, b] of [[0, 46], [-37, 34], [-37, 60], [13, 60], [37, 60], [37, 34], [0, 30]] as const) {
      const [a0, b0] = [v.a, v.b];
      for (let k = 1; k <= 60; k++) {
        [v.a, v.b] = [a0 + ((a - a0) * k) / 60, b0 + ((b - b0) * k) / 60];
        v.step();
      }
      v.wait(1);
    }
    for (const w of v.game.zoo.out) expect(Number.isFinite(w.obj.x + w.obj.z)).toBe(true);
    if (r >= 4) expect(v.game.counts.animals).toBeGreaterThan(5);
    if (r >= 9) expect(v.said.some((s) => s.e === 'birds')).toBe(true);
    v.wait(20);
  });

  test('a relaxed run has the same zoo', () => {
    const v = new Visit(f, 1, 0, 10, true);
    v.wait(1);
    expect(v.game.zoo.release(v.game.hole)).toBe(true);
    v.wait(1);
    expect(v.beasts.length).toBeGreaterThan(2);
  });

  test('a run that is put away does not tell of an open enclosure again', () => {
    const v = new Visit(f);
    v.wait(1);
    v.take('zoofence', fenceOf(PENS[4]!)[1]!);
    v.wait(2);
    const again = new Visit(f, 1, v.a, v.b, false, parseFrozen(JSON.parse(JSON.stringify(v.game.freeze(WORLD))), WORLD)!);
    again.wait(4);
    expect(again.said).toEqual([]);
  });
});
