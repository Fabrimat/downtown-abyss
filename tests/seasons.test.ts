import { describe, expect, it } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { defaultSave, parseSave } from '../src/save';
import { ARCH } from '../src/sim/archetypes';
import { Game, NO_HOOKS } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { paved } from '../src/sim/plan/ground';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { away, centroid } from '../src/sim/plan/shape';
import { ROOM, dress } from '../src/sim/seasonal';
import { SEASON_LENGTH, SEASONS, SNOW_FADE, newWeather, nextSeason, seasonAt, snowAt, weatherAt, yearOf, type Weather } from '../src/sim/seasons';
import { CH, WATER } from '../src/sim/terrain';
import { tintOf } from '../src/ui/map';

it('keeps spring blossom on street and apple trees and off the large crowns', () => {
  for (const key of ['bigtree', 'planetree', 'poplar', 'tree', 'appletree', 'banyan', 'umbrellapine'] as const) {
    const { geometry } = buildModel(key);
    const fx = geometry.getAttribute('aFx');
    const tints = new Set<number>();
    for (let i = 0; i < fx.count; i++) tints.add(fx.getX(i));
    geometry.dispose();
    expect(tints.has(3), key).toBe(key === 'tree' || key === 'appletree');
    expect(tints.has(9), key).toBe(key === 'bigtree' || key === 'planetree' || key === 'poplar');
  }
});

const flat = (w: Weather): number[] => [w.leaf, w.fresh, w.blossom, w.fall, w.bloom, w.petals, w.litter, w.snow, w.ice, w.cold, w.heat, w.crop, w.young, w.stubble, w.fruit, ...w.air];

function city(seed: number): { plan: Plan; land: Land; cutter: Cutter } {
  const plan = new Plan(seed);
  const land = new Land(plan);
  return { plan, land, cutter: new Cutter(plan, land) };
}

/** The middle of the closest lake, or of the closest sea. */
function water(plan: Plan, land: Land, lake: boolean): [number, number] {
  for (let r = 1; r < 12; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || (lake ? !plan.macro.flow(i, j).lake : plan.macro.wet(i, j) <= 0)) continue;
        const f = plan.face(i, j);
        for (const b of f.net.blocks) {
          if (f.area.get(b.id) !== 'water') continue;
          const [x, z] = centroid(b.pts);
          if (land.ground(x, z) < WATER - 0.5) return [x, z];
        }
      }
    }
  }
  throw new Error(lake ? 'no lake' : 'no sea');
}

describe('the year', () => {
  it('goes round', () => {
    expect(nextSeason('')).toBe('spring');
    let s = nextSeason('winter');
    expect(s).toBe('spring');
    for (const want of ['summer', 'autumn', 'winter', 'spring']) expect((s = nextSeason(s))).toBe(want);
    for (const x of SEASONS) expect(seasonAt(yearOf(x))).toBe(x);
    expect(seasonAt(4.2)).toBe('spring');
  });

  it('never jumps, also not on the last day', () => {
    const w = newWeather(0);
    let before = flat(w);
    let line = w.snowLine;
    for (let y = 0.002; y < 4.2; y += 0.002) {
      const now = flat(weatherAt(y, w));
      now.forEach((v, k) => {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
        expect(Math.abs(v - before[k]!)).toBeLessThan(0.04);
      });
      expect(Math.abs(w.snowLine - line)).toBeLessThan(0.5);
      before = now;
      line = w.snowLine;
    }
  });

  it('looks like the season in every season', () => {
    const at = (s: (typeof SEASONS)[number]): Weather => newWeather(yearOf(s));
    expect(at('spring').blossom).toBeGreaterThan(0.95);
    expect(at('summer')).toMatchObject({ leaf: 1, snow: 0, fall: 0 });
    expect(at('autumn').fall).toBeGreaterThan(0.95);
    expect(at('autumn').snow).toBe(0);
    expect(at('winter').snow).toBeGreaterThan(0.95);
    expect(at('winter').leaf).toBe(0);
    expect(at('spring').snow).toBe(0);
  });
});

describe('snow at a place', () => {
  it('joins the season, the height and the area', () => {
    const w = newWeather(yearOf('summer'));
    expect(snowAt(w, 0, 0, 0)).toBe(0);
    expect(snowAt(w, 0, w.snowLine - 1, 0)).toBe(0);
    expect(snowAt(w, 0, w.snowLine + SNOW_FADE, 0)).toBe(1);
    w.spots.push({ x: 500, z: 0, r: 80, cover: 0.9 });
    expect(snowAt(w, 500, 0, 10)).toBeCloseTo(0.9);
    expect(snowAt(w, 500, 0, 81)).toBe(0);
    // The seasons go on around them.
    weatherAt(yearOf('winter'), w);
    expect(snowAt(w, 0, 0, 0)).toBeGreaterThan(0.95);
    expect(w.spots).toHaveLength(1);
  });

  it('comes down the mountains in winter and goes back up in summer', () => {
    const line = SEASONS.map((s) => newWeather(yearOf(s)).snowLine) as [number, number, number, number];
    const [spring, summer, autumn, winter] = line;
    expect(Math.min(...line)).toBe(winter);
    expect(Math.max(...line)).toBe(summer);
    expect(spring).toBeLessThan(summer);
    expect(autumn).toBeLessThan(summer);
    // White tops at any time of the year: mountains are about 80 m high and more.
    expect(summer).toBeLessThan(76);
    expect(winter).toBeGreaterThanOrEqual(0);
  });
});

describe('things of the season', () => {
  it('are small enough for a young hole', () => {
    for (const k of ['picnic', 'icecart', 'leafpile', 'snowman'] as const) expect(ARCH[k].need).toBeLessThan(1.6);
  });

  it('take the same places in every season, on open ground, and leave the plan alone', () => {
    let count = 0;
    for (const seed of [1, 7]) {
      const { plan, land, cutter } = city(seed);
      const rough = city(seed).cutter;
      for (const far of [0, 60]) {
        for (let cx = far - 7; cx <= far + 7; cx++) {
          for (let cz = -7; cz <= 7; cz++) {
            const tile = cutter.cut(cx, cz);
            const before = tile.items.length;
            const all = SEASONS.map((s) => dress(tile, cutter, s));
            expect(tile.items.length).toBe(before);
            for (const list of all) expect(list.map((it) => `${it.x} ${it.z}`)).toEqual(all[0]!.map((it) => `${it.x} ${it.z}`));
            // The same again in a city that has seen nothing else.
            if (cx === far) expect(dress(rough.cut(cx, cz), rough, 'winter')).toEqual(all[3]);
            for (const it of all[3]!) {
              count++;
              // Under the trees there are snowmen, on squares and by kiosks the stalls of winter.
              expect(['snowman', 'pretzelcart', 'chestnuts']).toContain(it.arch.key);
              expect(Math.floor(it.x / CH)).toBe(cx);
              expect(Math.floor(it.z / CH)).toBe(cz);
              expect(land.surface(it.x, it.z)).toBeGreaterThan(-0.5);
              for (const f of plan.around(it.x, it.z, it.x, it.z)) for (const l of plan.lines(f)) if (paved(l)) expect(away(l.pts, it.x, it.z)).toBeGreaterThan(l.half + ROOM);
            }
          }
        }
      }
    }
    expect(count).toBeGreaterThan(100);
  });

  it('are swapped on the title, and stay eaten', () => {
    const g = new Game({ seed: 7, mode: 'sated', season: 'winter' });
    g.prepare();
    const things = (): string[] => [...g.world.chunks.values()].flatMap((c) => c.objs.slice(c.data.items.length).map((o) => o?.arch.key ?? 'eaten'));
    const before = things();
    // Snowmen under the trees, stalls on the squares.
    expect(before).toContain('snowman');
    expect(before.filter((k) => !['snowman', 'pretzelcart', 'chestnuts'].includes(k))).toEqual([]);
    g.setYear(yearOf('autumn'));
    const after = things();
    expect(after).toHaveLength(before.length);
    expect(after).toContain('leafpile');
    expect(after.filter((k) => !['leafpile', 'pumpkin', 'crate', 'bin'].includes(k))).toEqual([]);
    const some = [...g.world.chunks.values()].find((c) => c.objs.length > c.data.items.length)!;
    g.world.destroy(some.objs[some.data.items.length]!);
    g.setYear(yearOf('winter'));
    expect(things().filter((k) => k === 'eaten')).toHaveLength(1);
    expect(things()).not.toContain('leafpile');
  });
});

describe('slush', () => {
  it('lies along curved kerbs and stops at crossings', () => {
    const { plan, cutter } = city(7);
    let count = 0;
    let within = 0;
    for (let cx = -6; cx <= 6; cx++) {
      for (let cz = -6; cz <= 6; cz++) {
        const { drifts } = cutter.cut(cx, cz);
        for (let q = 0; q < drifts.length; q += 4 + drifts[q]! * 2) {
          const n = drifts[q]!;
          const [a, b, c] = [drifts[q + 1]!, drifts[q + 2]!, drifts[q + 3]!] as const;
          const p = drifts.slice(q + 4, q + 4 + n * 2);
          for (let k = 0; k < p.length; k += 2) {
            expect(p[k]).toBeGreaterThanOrEqual(-1e-9);
            expect(p[k]).toBeLessThanOrEqual(CH + 1e-9);
            const thick = a * p[k]! + b * p[k + 1]! + c;
            expect(thick).toBeGreaterThan(-0.12);
            expect(thick).toBeLessThan(1.2);
          }
          const x = cx * CH + p.reduce((s, v, k) => s + (k % 2 ? 0 : v), 0) / n;
          const z = cz * CH + p.reduce((s, v, k) => s + (k % 2 ? v : 0), 0) / n;
          const near = new Set(plan.around(x, z, x, z).flatMap((f) => plan.lines(f)));
          const gaps = [...near].filter(paved).map((l) => l.half - away(l.pts, x, z));
          count++;
          // On the edge of one road, and not in the middle of another.
          if (gaps.some((v) => v > 1.4)) within++;
          expect(gaps.some((v) => v > -0.2 && v < 1.4), `${x} ${z}`).toBe(true);
        }
      }
    }
    expect(count).toBeGreaterThan(300);
    expect(within / count).toBeLessThan(0.02);
  });
});

describe('ice', () => {
  const { plan, land } = city(7);
  const lake = water(plan, land, true);
  const sea = water(plan, land, false);

  it('covers lakes, not the sea', () => {
    expect(land.still(...lake)).toBe(1);
    expect(land.still(...sea)).toBe(0);
  });

  it('is slippery', () => {
    const slide = (season: 'summer' | 'winter', [x, z]: [number, number]): number => {
      const g = new Game({ seed: 7, mode: 'sated', season, x, z });
      g.prepare();
      g.hole.vx = 4;
      for (let i = 0; i < 6; i++) g.update(1 / 60, 0, 0);
      return g.hole.vx;
    };
    expect(slide('winter', lake)).toBeGreaterThan(slide('summer', lake) * 1.5);
    expect(slide('winter', sea)).toBeCloseTo(slide('summer', sea), 5);
  });
});

describe('ice and what is on it', () => {
  const { plan, land } = city(7);
  const lake = water(plan, land, true);
  const winter = (): Game => {
    const g = new Game({ seed: 7, mode: 'sated', season: 'winter', x: lake[0], z: lake[1] });
    g.prepare();
    return g;
  };

  it('is there for the rules whenever it reaches across the lake in the picture', () => {
    const g = winter();
    let solid = 0;
    for (let y = 2.8; y < 4; y += 0.01) {
      g.setYear(y);
      // The sheet of the shader, see `reach` in materials.ts, where its noise leaves the least, over the deepest bed.
      const shut = g.weather.ice * 33.6 - 0.5 - 1.4 - 0.3 > 7.8;
      if (g.world.frozen(...lake)) solid++;
      if (g.weather.ice === 0) expect(g.world.frozen(...lake)).toBe(false);
      if (g.world.frozen(...lake)) expect(shut).toBe(true);
    }
    expect(solid).toBeGreaterThan(70);
  });

  it('stops boats before they run into anything, and lets them go in spring', () => {
    const g = winter();
    g.setYear(yearOf('summer'));
    const o = (): number => g.boats.list.filter((b) => b.active && b.v > 0.2 && g.world.frozen(b.obj.x, b.obj.z)).length;
    for (let k = 0; k < 30 * 25; k++) {
      g.choice = null;
      g.update(1 / 30, 0, 0);
    }
    const before = g.boats.list.filter((b) => b.active && land.still(b.obj.x, b.obj.z) === 1).length;
    expect(before).toBeGreaterThan(0);
    g.setYear(yearOf('winter'));
    for (let k = 0; k < 30 * 8; k++) g.update(1 / 30, 0, 0);
    expect(o()).toBe(0);
  });

  it('is no water for a mutation', () => {
    const g = winter();
    const wet = (): boolean => {
      g.update(1 / 30, 0, 0);
      return g.organs.afloat;
    };
    expect(wet()).toBe(false);
    g.setYear(yearOf('summer'));
    expect(wet()).toBe(true);
  });
});

describe('the map', () => {
  it('has other colours in autumn and winter, but the same water', () => {
    const at = SEASONS.map((s) => tintOf(newWeather(yearOf(s))));
    for (const t of at) for (const c of Object.values(t)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
    expect(new Set(at.map((t) => t.park)).size).toBe(4);
    expect(new Set(at.map((t) => t.water)).size).toBe(1);
  });
});

describe('a run', () => {
  it('passes on to the next season once, and says so', () => {
    const seen: string[] = [];
    const g = new Game({ seed: 7, mode: 'sated', season: 'autumn', hooks: { ...NO_HOOKS, season: (s) => seen.push(s) } });
    g.prepare();
    expect(g.season).toBe('autumn');
    g.time = SEASON_LENGTH * 0.86;
    for (let k = 0; k < 30 * 12; k++) g.update(1 / 30, 0, 0);
    expect(seen).toEqual(['winter']);
    expect(g.season).toBe('winter');
    expect(g.weather.snow).toBeGreaterThan(0);
  });
});

describe('the save', () => {
  it('keeps the season, and takes saves from before there were any', () => {
    const old = JSON.parse(JSON.stringify(defaultSave())) as { season?: unknown; settings: { season?: unknown } };
    delete old.season;
    delete old.settings.season;
    expect(parseSave(JSON.stringify(old))).toMatchObject({ season: '', settings: { season: 'next' } });
    old.season = 'autumn';
    old.settings.season = 'winter';
    expect(parseSave(JSON.stringify(old))).toMatchObject({ season: 'autumn', settings: { season: 'winter' } });
    old.season = 'monsoon';
    old.settings.season = 4;
    expect(parseSave(JSON.stringify(old))).toMatchObject({ season: '', settings: { season: 'next' } });
  });
});
