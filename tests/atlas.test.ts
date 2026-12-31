/** The map must show the city that is really there. */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { distance } from '../src/lang';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { FARE, MARGIN, PLAYED, Survey, appetite, cover, arrival, heading, worthPainting, type Sheet } from '../src/sim/atlas';
import { Game, TRAIL, Trail } from '../src/sim/game';
import { Cutter, type Tile } from '../src/sim/plan/chunk';
import { AREAS, type Area } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { PLATFORM_AT } from '../src/sim/plan/rails';
import { PIECE } from '../src/sim/plan/yards';
import { away, inside } from '../src/sim/plan/shape';
import { SPORTS, sportOf } from '../src/sim/plan/stadium';
import { CH } from '../src/sim/terrain';
import { stadiums, things } from './arena';

/** Middles of squares of chunks: the origin, both sides of zero and far away. */
const PLACES = [
  [0, 0],
  [-38, 58],
  [400, -700],
] as const;

function city(seed: number): { plan: Plan; land: Land; cutter: Cutter; survey: Survey } {
  // At Christmas, when there is one kind of area more.
  const plan = new Plan(seed, true);
  const land = new Land(plan);
  return { plan, land, cutter: new Cutter(plan, land), survey: new Survey(seed, true) };
}

/** All sheets of a square of chunks. */
function sheets(survey: Survey, cx: number, cz: number, r: number): Sheet[] {
  const x = cx * CH;
  const z = cz * CH;
  const reach = (r + 2) * CH;
  while (!survey.prepare(x, z, reach, 1000, () => performance.now()));
  const out = survey.sheets(x - r * CH, z - r * CH, x + r * CH, z + r * CH);
  expect(out).not.toBeNull();
  return out!;
}

describe('the map and the streets', () => {
  it('agree about what there is in the middle of every chunk', () => {
    const seen = new Set<Area>();
    for (const seed of [7, 1234]) {
      const { cutter, survey } = city(seed);
      for (const [px, pz] of PLACES) {
        for (let cx = px - 6; cx < px + 6; cx++) {
          for (let cz = pz - 6; cz < pz + 6; cz++) {
            const x = (cx + 0.5) * CH;
            const z = (cz + 0.5) * CH;
            const area = survey.at(x, z);
            const at = `${seed}: ${cx}, ${cz}`;
            expect(cutter.cut(cx, cz).area, at).toBe(area);
            expect(cutter.areaAt(x, z), at).toBe(area === 'water' || area === 'shore' ? null : area);
            seen.add(area);
          }
        }
      }
    }
    expect(seen.size).toBeGreaterThan(6);
  });

  it('agree about where the water is', () => {
    let wet = 0;
    for (const seed of [7, 1234]) {
      const { plan, land, survey } = city(seed);
      for (let i = -60; i < 60; i++) {
        for (let j = -60; j < 60; j++) {
          const x = i * 47;
          const z = j * 47;
          const water = survey.at(x, z) === 'water';
          const at = `${seed}: ${x}, ${z}`;
          if (water) {
            // Away from the edge, where the ground between two nodes may still be dry.
            if ([[10, 0], [-10, 0], [0, 10], [0, -10]].every(([a, b]) => survey.at(x + a!, z + b!) === 'water')) {
              expect(land.ground(x, z), at).toBeLessThan(0);
              wet++;
            }
          } else if (land.ground(x, z) < -0.5) {
            // Beaches, quays and the beds of rivers go down as well, all of them beside a line.
            const beside = plan.around(x, z, x, z).some((f) => plan.lines(f).some((l) => (l.kind === 'river' || l.kind === 'shore') && away(l.pts, x, z) < l.half + 22));
            expect(beside, at).toBe(true);
          }
        }
      }
    }
    expect(wet).toBeGreaterThan(50);
  });

  it('show stations exactly where platforms are cut', () => {
    let stations = 0;
    for (const seed of [7, 1234]) {
      const { cutter, survey } = city(seed);
      const r = 14;
      const shown = sheets(survey, 0, 0, r).flatMap((s) => s.stations);
      const platforms: [number, number][] = [];
      for (let cx = -r; cx < r; cx++) {
        for (let cz = -r; cz < r; cz++) {
          const t = cutter.cut(cx, cz);
          for (const p of t.platforms) platforms.push([t.items[p.item]!.x, t.items[p.item]!.z]);
        }
      }
      // Opposite each other, or in a large station one behind the other: half of a platform further along.
      const beside = (d: number): boolean => Math.abs(d - PLATFORM_AT) < 0.1 || Math.abs(d - Math.hypot(PLATFORM_AT, PIECE / 2)) < 0.5;
      for (const [x, z] of platforms) {
        expect(
          shown.some(([a, b]) => beside(Math.hypot(a - x, b - z))),
          `${seed}: platform at ${x.toFixed(0)},${z.toFixed(0)} is not on the map`,
        ).toBe(true);
      }
      for (const [x, z] of shown) {
        // Well inside the square that was cut.
        if (Math.max(Math.abs(x), Math.abs(z)) > (r - 1) * CH) continue;
        stations++;
        const near = platforms.filter(([a, b]) => beside(Math.hypot(a - x, b - z)));
        expect(near, `${seed}: station at ${x.toFixed(0)},${z.toFixed(0)}`).toHaveLength(2);
      }
    }
    expect(stations).toBeGreaterThan(0);
  });

  it('finish every tile that can be seen, at every scale', () => {
    // Width, height, middle and pixels per chunk: a phone and a large screen.
    for (const [w, h, mid, scale] of [[412, 860, 318, 7], [412, 860, 318, 17], [1300, 900, 450, 7], [1300, 900, 450, 17], [412, 860, 318, 60]] as const) {
      for (const [x, z] of [[0, 0], [1700, -900]] as const) {
        const { survey } = city(7);
        const c = cover(x, z, w, h, mid, scale);
        while (!survey.prepare(x, z, c.reach, 1000, () => performance.now(), c.deep));
        const m = c.n * CH;
        for (let tz = Math.floor(c.z0); tz <= Math.floor(c.z1); tz++) {
          for (let tx = Math.floor(c.x0); tx <= Math.floor(c.x1); tx++) {
            const s = survey.sheets(tx * m - MARGIN, tz * m - MARGIN, (tx + 1) * m + MARGIN, (tz + 1) * m + MARGIN);
            expect(s === null, `tile ${tx},${tz} at ${scale} from ${x},${z}`).toBe(false);
          }
        }
      }
    }
  }, 120_000);

  it('put a name only where its area is', () => {
    let named = 0;
    for (const seed of [7, 99]) {
      const survey = new Survey(seed);
      for (const sheet of sheets(survey, 0, 0, 30)) {
        for (const n of sheet.names) {
          expect(survey.at(n.x, n.z), `${seed}: ${n.x.toFixed(0)}, ${n.z.toFixed(0)}`).toBe(n.area);
          named++;
        }
      }
    }
    expect(named).toBeGreaterThan(10);
  });
});

describe('the work of the map', () => {
  const now = (): number => performance.now();
  const view = cover(0, 0, 412, 860, 318, 17);
  const all = (survey: Survey, x = 0): void => {
    while (!survey.prepare(x, 0, view.reach, 1000, now, view.deep));
  };

  it('plans nothing that the run has planned already', () => {
    const run = new Plan(7);
    run.around(-1700, -1700, 1700, 1700);
    const survey = new Survey(7, false, run.again(), run);
    all(survey);
    expect(survey.work.drawn).toBeGreaterThan(0);
    expect(survey.work.planned).toBe(0);
  });

  it('draws nothing twice, and only what is new after a move', () => {
    const survey = new Survey(7);
    all(survey);
    const first = { ...survey.work };
    all(survey);
    expect(survey.work).toEqual(first);
    all(survey, 2000);
    all(survey);
    const there = survey.work.drawn;
    expect(survey.work.planned).toBe(there);
    all(survey, 2000);
    expect(survey.work.drawn).toBe(there);
  });

  it('knows which part of a tile is drawn', () => {
    const survey = new Survey(7);
    const box = [-900, -900, 900, 900] as const;
    const none = survey.under(...box);
    expect(none.have).toEqual([]);
    expect(none.missing).toBeGreaterThan(0);
    all(survey);
    const { have, missing } = survey.under(...box);
    expect(missing).toBe(0);
    expect(have.length).toBe(none.missing);
    expect(new Set(have.map((h) => h[0])).size).toBe(have.length);
  });

  it('paints a tile only a few times, however the sheets arrive', () => {
    const survey = new Survey(7);
    const box = [-900, -900, 900, 900] as const;
    let clock = 0;
    let parts = 0;
    let paints = 0;
    const has = new Set<number>();
    // One step of drawing in each picture, as on a very slow machine.
    for (let done = false; !done; ) {
      done = survey.prepare(0, 0, 900, 1, () => clock++);
      const { have, missing } = survey.under(...box);
      const news = have.filter(([k]) => !has.has(k));
      if (missing === 0) break;
      if (!worthPainting(parts, news.length, missing, news.length > 0, false)) continue;
      parts++;
      paints++;
      for (const [k] of news) has.add(k);
    }
    // And once more as a whole.
    expect(paints + 1).toBeLessThanOrEqual(3);
    expect(paints).toBeGreaterThan(0);
  });

  it('paints the first colours at once, and nothing that cannot be seen', () => {
    expect(worthPainting(0, 1, 30, true, true)).toBe(true);
    expect(worthPainting(0, 5, 30, false, false)).toBe(false);
    expect(worthPainting(1, 3, 4, true, false)).toBe(false);
    expect(worthPainting(1, 4, 4, true, false)).toBe(true);
    expect(worthPainting(1, 4, 4, true, true)).toBe(false);
  });

  it('lists a wide view again without building anything', () => {
    // The widest view of a large screen: zoomed out all the way.
    const plan = new Plan(7);
    plan.cells(-7000, -4500, 7000, 4500);
    const link = vi.spyOn(plan.macro, 'link');
    plan.cells(-7000, -4500, 7000, 4500);
    expect(link).not.toHaveBeenCalled();
    link.mockRestore();
  });
});

/** Chunks that hold each thing, and chunks looked at, by area. */
const found = new Map<string, number>();
const chunks = new Map<Area, number>();

function count(t: Tile): void {
  chunks.set(t.area, (chunks.get(t.area) ?? 0) + 1);
  for (const key of new Set(t.items.map((i) => i.arch.key))) found.set(`${t.area}:${key}`, (found.get(`${t.area}:${key}`) ?? 0) + 1);
}

const share = (area: Area, key: ArchKey): number => (found.get(`${area}:${key}`) ?? 0) / (chunks.get(area) ?? 1);

/** Whole mountains, from foot to top: around the start there is only their foot. */
function mountains(): void {
  for (const seed of [1, 2, 3]) {
    const { plan, cutter } = city(seed);
    let done = false;
    for (let r = 2; r < 12 && !done; r++) {
      for (let i = -r; i <= r && !done; i++) {
        for (let j = -r; j <= r && !done; j++) {
          const m = Math.max(Math.abs(i), Math.abs(j)) === r ? plan.macro.massif(i, j) : null;
          if (!m) continue;
          done = true;
          const n = Math.ceil(m.r / CH);
          for (let a = -n; a <= n; a++) {
            for (let b = -n; b <= n; b++) {
              const t = cutter.cut(Math.floor(m.x / CH) + a, Math.floor(m.z / CH) + b);
              if (t.area === 'mountain') count(t);
            }
          }
        }
      }
    }
  }
}

const STATIONS: ReadonlySet<Area> = new Set<Area>(['power', 'wind', 'solar']);
/** Chunks looked at for every area. A region has one or two power stations, and three kinds share them. */
const enough = (a: Area): number => (STATIONS.has(a) ? 80 : 120);

/** The other areas, from many cities. */
function lowland(): void {
  /** The most that one city may give. */
  const SHARE = 30;
  const more = (): boolean => AREAS.some((a) => a !== 'mountain' && a !== 'stadium' && (chunks.get(a) ?? 0) < enough(a));
  for (let seed = 1; seed <= 40 && more(); seed++) {
      const { plan, cutter } = city(seed);
      /** What the survey would say, on the plan that the chunks are cut from. */
      const at = (x: number, z: number): Area => {
        for (const f of plan.around(x, z, x, z)) for (const b of f.net.blocks) if (inside(b.pts, x, z)) return f.area.get(b.id) ?? 'fields';
        return 'fields';
      };
      const here = new Map<Area, number>();
      // Many cities have no zoo, so every square of the few there are is looked at.
      const zoos = plan.around(-48 * CH, -48 * CH, 48 * CH, 48 * CH).flatMap((f) => f.net.blocks.filter((b) => b.zoo).map((b) => b.pts));
      for (const pts of zoos) {
        const [xs, zs] = [0, 1].map((k) => pts.filter((_, i) => i % 2 === k).map((v) => Math.floor(v / CH))) as [number[], number[]];
        for (let cx = Math.min(...xs); cx <= Math.max(...xs); cx++) {
          for (let cz = Math.min(...zs); cz <= Math.max(...zs); cz++) {
            if ((cx + cz) % 2 === 0 || (here.get('zoo') ?? 0) >= SHARE || (chunks.get('zoo') ?? 0) >= enough('zoo') || at((cx + 0.5) * CH, (cz + 0.5) * CH) !== 'zoo') continue;
            here.set('zoo', (here.get('zoo') ?? 0) + 1);
            count(cutter.cut(cx, cz));
          }
        }
      }
      for (let cx = -48; cx < 48; cx++) {
        for (let cz = -48; cz < 48; cz++) {
          const area = at((cx + 0.5) * CH, (cz + 0.5) * CH);
          // Spread out, except for the power stations: there are few of each kind.
          if ((cx + cz) % 2 !== 0 && !STATIONS.has(area)) continue;
          if (area === 'mountain' || area === 'stadium' || (here.get(area) ?? 0) >= SHARE || (chunks.get(area) ?? 0) >= enough(area)) continue;
          here.set(area, (here.get(area) ?? 0) + 1);
          count(cutter.cut(cx, cz));
        }
      }
  }
}

describe('what an area has to offer', () => {
  beforeAll(() => {
    mountains();
    lowland();
  }, 400_000);

  // Moving things are placed by the traffic, the crowd, the match and the water instead.
  const roaming = new Set(['person', 'matchball', 'javelin', 'baseball', 'puck', 'gridball', 'courtball', 'tennisball', 'worker', 'jogger', 'car', 'taxi', 'truck', 'boat', 'barge', 'trawler', 'ferry', 'freighter']);

  it('is really found there', () => {
    const rare: string[] = [];
    for (const area of AREAS) {
      if (area === 'stadium') continue;
      const n = chunks.get(area) ?? 0;
      expect(n, `chunks of ${area}`).toBeGreaterThan(enough(area) - 20);
      for (const [key] of FARE[area]) {
        if (roaming.has(key)) continue;
        if (share(area, key) <= 0.03) rare.push(`${key} in ${area}: ${(share(area, key) * 100).toFixed(1)} % of ${n}`);
      }
    }
    expect(rare).toEqual([]);
  });

  it('is found in the stadium of every sport', () => {
    const all = stadiums([13, 8, 9, 7, 1, 2, 0]);
    expect(new Set(all.map((f) => sportOf(f.seed)))).toEqual(new Set(SPORTS));
    for (const f of all) {
      const there = new Set(things(f).map((it) => it.arch.key));
      const sport = sportOf(f.seed);
      expect(PLAYED[sport].map((d) => d[0]).filter((key) => !roaming.has(key) && !there.has(key)), sport).toEqual([]);
    }
  });

  it('gets easier with size, never harder', () => {
    const rank = { hard: 0, fair: 1, easy: 2 };
    for (const d of AREAS) {
      let last = 0;
      for (let r = 0.5; r < 40; r *= 1.1) {
        const a = appetite(d, r);
        expect(rank[a.grade]).toBeGreaterThanOrEqual(last);
        last = rank[a.grade];
        expect(a.fits.length + a.tooBig.length).toBeGreaterThan(0);
      }
      expect(last).toBe(2);
    }
    expect(appetite('downtown', 1).grade).toBe('hard');
    expect(ARCH[FARE.suburbs[0]![0]].need).toBeLessThan(1);
  });
});

describe('finding the way', () => {
  it('names directions with north up', () => {
    expect([heading(1, 0), heading(0, 1), heading(-1, 0), heading(0, -1), heading(1, -1), heading(-1, 1)]).toEqual(['east', 'south', 'west', 'north', 'northeast', 'southwest']);
  });

  it('writes distances that are easy to read', () => {
    expect([4, 14, 994, 996, 1234, 9949, 9951, 25_400].map(distance)).toEqual(['0 m', '10 m', '990 m', '1.0 km', '1.2 km', '9.9 km', '10 km', '25 km']);
    expect(arrival(1)).toBe(14);
    expect(arrival(20)).toBeGreaterThan(20);
  });

  it('remembers where the hole has been, within limits', () => {
    const g = new Game({ seed: 7, x: -30, z: 10 });
    g.prepare();
    for (let k = 0; k < 400; k++) g.update(1 / 20, 1, 0);
    expect(g.trail.has(-1, 0)).toBe(true);
    expect(g.trail.has(Math.floor(g.hole.x / CH), Math.floor(g.hole.z / CH))).toBe(true);
    expect(g.trail.has(-3, 0)).toBe(false);
    const t = new Trail();
    for (let k = 0; k < TRAIL + 500; k++) t.mark(k - 200_000, -k);
    expect(t.size).toBe(TRAIL);
    expect(t.has(-200_000, 0)).toBe(false);
    expect(t.has(-200_000 + TRAIL + 499, -TRAIL - 499)).toBe(true);
  });
});
