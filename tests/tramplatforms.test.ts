import { describe, expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Act } from '../src/sim/folk';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { DECK, ON, RAMP, SLAB_LONG, platformOf } from '../src/sim/plan/platforms';
import { RealPlan } from '../src/sim/plan/real';
import { along, away } from '../src/sim/plan/shape';
import { CH } from '../src/sim/terrain';
import { everything, messina, parts } from './cities';

const all = parts();
const plan = new RealPlan(messina, 7, false, all);
const lines = everything(plan).net.lines.filter((l) => (l.halts?.length ?? 0) > 0);
const cairoli = lines.find((l) => l.halts!.some((h) => h.name === 'Cairoli'))!;

describe('the platforms of the tram of Messina', () => {
  test('lie outside the track at every stop, and leave the tram its room', () => {
    for (const l of lines) {
      for (const h of l.halts!) {
        const p = platformOf(l, h.s)!;
        expect(p.from, h.name).toBeGreaterThanOrEqual(1.8 + 1.3);
        expect(h.s - (p.slabs * SLAB_LONG) / 2 - RAMP, h.name).toBeGreaterThan(0);
        expect(h.s + (p.slabs * SLAB_LONG) / 2 + RAMP, h.name).toBeLessThan(l.length);
      }
    }
  });

  test('face each other in Piazza Cairoli, as long as a tram, with nothing but their own things on them', () => {
    expect(cairoli.halts!.map((h) => h.s)).toEqual([cairoli.halts![0]!.s, cairoli.halts![0]!.s]);
    const s = cairoli.halts![0]!.s;
    const p = platformOf(cairoli, s)!;
    expect(p).toMatchObject({ narrow: false, slabs: 6 });
    expect(p.to - p.from).toBeCloseTo(DECK, 6);
    const cutter = new Cutter(plan, new Land(plan));
    const [x, z] = along(cairoli.pts, s);
    const items = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items));
    const slabs = items.filter((it) => it.arch === ARCH.straittramdeck && Math.hypot(it.x - x, it.z - z) < 20);
    expect(slabs).toHaveLength(12);
    const own = new Set([ARCH.straittramdeck, ARCH.straittramramp, ARCH.straittramsign, ARCH.straittramboard, ARCH.straittramshelter, ARCH.straittramlamp, ARCH.bench, ARCH.bin, ARCH.lamp, ARCH.person]);
    const [, , dx, dz] = along(cairoli.pts, s);
    const on = items.filter((it) => {
      const u = (it.x - x) * dx + (it.z - z) * dz;
      const off = away(cairoli.pts, it.x, it.z);
      return Math.abs(u) < (p.slabs * SLAB_LONG) / 2 && off > p.from - 0.1 && off < p.to;
    });
    expect([...new Set(on.filter((it) => !own.has(it.arch)).map((it) => it.arch.key))]).toEqual([]);
  });

  test('have no tree, hedge, planter or other thing of the street on them, at any stop', () => {
    const cutter = new Cutter(plan, new Land(plan));
    const own = new Set([ARCH.straittramdeck, ARCH.straittramramp, ARCH.straittramsign, ARCH.straittramboard, ARCH.straittramshelter, ARCH.straittramlamp, ARCH.bench, ARCH.bin, ARCH.lamp, ARCH.railing, ARCH.trammast, ARCH.wirepole, ARCH.tramwire, ARCH.person]);
    const bad: string[] = [];
    for (const l of lines) {
      for (const h of l.halts!) {
        const p = platformOf(l, h.s)!;
        const [x, z, dx, dz] = along(l.pts, h.s);
        const half = (p.slabs * SLAB_LONG) / 2;
        const items = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items));
        for (const it of items) {
          const u = (it.x - x) * dx + (it.z - z) * dz;
          const off = ((it.z - z) * dx - (it.x - x) * dz) * h.side;
          if (!own.has(it.arch) && Math.abs(u) < half && off > p.from - 0.1 && off < p.to) bad.push(`${h.name} ${h.side} ${it.arch.key} ${u.toFixed(1)} ${off.toFixed(1)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  test('have no mast of the wire along them', () => {
    const cutter = new Cutter(plan, new Land(plan));
    const s = cairoli.halts![0]!.s;
    const [x, z, dx, dz] = along(cairoli.pts, s);
    const half = (platformOf(cairoli, s)!.slabs * SLAB_LONG) / 2 + RAMP;
    const items = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items));
    const masts = items.filter((it) => (it.arch === ARCH.trammast || it.arch === ARCH.wirepole) && away(cairoli.pts, it.x, it.z) < 8);
    expect(masts.length).toBeGreaterThan(1);
    expect(masts.filter((it) => Math.abs((it.x - x) * dx + (it.z - z) * dz) < half)).toEqual([]);
  });

  test('carry whoever stands or sits on them, and somebody sits on a bench in Piazza Cairoli', () => {
    const cutter = new Cutter(plan, new Land(plan));
    let seated = 0;
    const low: string[] = [];
    for (const l of lines) {
      for (const h of l.halts!) {
        const p = platformOf(l, h.s)!;
        if (p.narrow) continue;
        const [x, z, dx, dz] = along(l.pts, h.s);
        const items = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items));
        for (const it of items) {
          if (it.arch.cat !== 'people') continue;
          const u = (it.x - x) * dx + (it.z - z) * dz;
          const off = ((it.z - z) * dx - (it.x - x) * dz) * h.side;
          if (Math.abs(u) > (p.slabs * SLAB_LONG) / 2 || off < p.from || off > p.to) continue;
          if (it.y !== ON) low.push(`${h.name} ${h.side} ${u.toFixed(1)} ${off.toFixed(1)}`);
          else if (h.name === 'Cairoli' && it.folk?.act === Act.Sit) seated++;
        }
      }
    }
    expect(low).toEqual([]);
    expect(seated).toBeGreaterThan(0);
  });

  test('are where trams stop and from where they go on for three minutes, and nobody waits on the tracks', { timeout: 300_000 }, () => {
    const s = cairoli.halts![0]!.s;
    const [x, z, dx, dz] = along(cairoli.pts, s);
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [x + 25, z + 15], mode: 'sated' });
    const stopped = new Set<number>();
    const left = new Set<number>();
    const there = new Map<object, number>();
    let waited = 0;
    for (let k = 0; k < 480 * 30 && !(left.size === 2 && k >= 180 * 30); k++) {
      Object.assign(game.hole, { x: x + 25, z: z + 15 });
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
      for (const t of game.trams.list) {
        if (!t.active || t.halt?.line.id !== cairoli.id) continue;
        if (t.dwell > 0) {
          stopped.add(t.halt.side);
          // Its middle is beside the middle of the platform.
          const [a, b] = [t.coaches[0]!.obj, t.coaches[4]!.obj];
          expect(Math.abs(((a.x + b.x) / 2 - x) * dx + ((a.z + b.z) / 2 - z) * dz)).toBeLessThan(1.5);
        }
      }
      for (const t of game.trams.list) {
        if (!t.active) continue;
        if (t.dwell > 0 && t.halt?.line.id === cairoli.id) there.set(t, t.halt.side);
        else if (t.v > 1 && there.has(t)) left.add(there.get(t)!);
      }
      for (const w of game.people.list) {
        if (!w.active || (w.mode !== 'wait' && w.mode !== 'queue') || Math.hypot(w.obj.x - x, w.obj.z - z) > 20) continue;
        waited++;
        expect(away(cairoli.pts, w.obj.x, w.obj.z)).toBeGreaterThan(3.05);
        // On top of the platform, not with the feet in it.
        if (w.mode === 'queue') expect(w.obj.y).toBeCloseTo(ON, 5);
      }
    }
    expect([...stopped].sort()).toEqual([-1, 1]);
    expect(left.size).toBe(2);
    expect(waited).toBeGreaterThan(0);
  });
});
