/** Rails that the map of a real city lays into its streets. */
import { describe, expect, test } from 'vitest';
import { hypot } from '../src/core/exact';
import { ARCH } from '../src/sim/archetypes';
import type { Box } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Parts, type Sheet } from '../src/sim/plan/parts';
import { mixed } from '../src/sim/plan/profile';
import { RealPlan } from '../src/sim/plan/real';
import { along, away, inside } from '../src/sim/plan/shape';
import { bends, railed, tramStops } from '../src/sim/plan/tracks';
import { CH } from '../src/sim/terrain';
import { everything, messina, parts as whole, sheets } from './cities';

/** A long street without corners in this sheet, by its place in it. */
function straight(sheet: Sheet): number {
  return sheet.lines.findIndex(([kind, a, b, half, ...between]) => kind === 'street' && half === 3.6 && between.length === 0 && hypot(sheet.nodes[a * 2]! - sheet.nodes[b * 2]!, sheet.nodes[a * 2 + 1]! - sheet.nodes[b * 2 + 1]!) > 60);
}

describe('rails in the map of a real city', () => {
  const which = sheets.findIndex((s) => straight(s) >= 0);
  const sheet = sheets[which]!;
  const at = straight(sheet);
  const city = (own: Sheet): RealPlan => {
    const parts = new Parts(messina.sheets);
    parts.take(which, own);
    return new RealPlan({ ...messina, rails: [], halts: [] }, 7, false, parts);
  };

  test('lie in the streets that it names, and nowhere else', () => {
    const lines = everything(city({ ...sheet, rails: [[at, 'shared']], halts: [[at, 1, 25, 'Here'], [at, -1, 32, 'There']] })).net.lines.filter(railed);
    expect(lines).toHaveLength(1);
    const [l] = lines;
    expect(mixed(l!)).toBe(true);
    expect(l!.halts!.map((h) => h.name)).toEqual(['Here', 'There']);
  });

  test('have their stops where the map says', () => {
    const plan = city({ ...sheet, rails: [[at, 'shared']], halts: [[at, 1, 25, 'Here'], [at, -1, 32, 'There']] });
    const [l] = everything(plan).net.lines.filter(railed);
    expect(tramStops(plan, l!)).toEqual([{ side: 1, s: 25, last: false }, { side: -1, s: 32, last: false }]);
  });

  test('have a strip of their own where there is room for it, and share the lane where there is none', () => {
    const kind = (half: number, way: 'own' | 'shared' | 'foot'): string | undefined => {
      const lines = sheet.lines.map((l, k): Sheet['lines'][number] => (k === at ? [l[0], l[1], l[2], half] : l));
      return everything(city({ ...sheet, lines, rails: [[at, way]] })).net.lines.find(railed)!.profile;
    };
    expect([kind(8.9, 'own'), kind(7, 'own'), kind(5, 'own')]).toEqual(['tram', 'strip', 'setts']);
    expect([kind(7, 'shared'), kind(3.6, 'foot')]).toEqual(['setts', 'setts']);
  });

  test('are not made up where it has none', () => {
    expect(everything(city({ ...sheet, rails: [], halts: [] })).net.lines.some(railed)).toBe(false);
  });
});

describe('the tram of Messina', () => {
  const all = whole();
  const plan = new RealPlan(messina, 7, false, all);
  const lines = everything(plan).net.lines.filter(railed);
  const nodes = [...new Set(lines.flatMap((l) => [l.a, l.b]))];

  test('has one line without a gap, which leaves the part that one plays in at both ends', () => {
    const arms = nodes.map((n) => lines.filter((l) => l.a === n || l.b === n).length);
    expect(Math.max(...arms)).toBe(2);
    const ends = nodes.filter((_, k) => arms[k] === 1);
    expect(ends).toHaveLength(2);
    for (const n of ends) {
      expect(inside(messina.fence, n.x, n.z)).toBe(false);
      // A tram that turns back there cannot be seen from inside.
      expect(away([...messina.fence, messina.fence[0]!, messina.fence[1]!], n.x, n.z)).toBeGreaterThan(100);
    }
    // All of it is one piece.
    const seen = new Set([ends[0]!]);
    for (const n of seen) for (const l of lines) if (l.a === n || l.b === n) seen.add(l.a === n ? l.b : l.a);
    expect(seen.size).toBe(nodes.length);
    expect(plan.tram).toBe('28');
  });

  test('stops at the same places in both directions', () => {
    const names = [1, -1].map(() => [] as string[]);
    // From one end to the other, so that the sides of all lines mean the same.
    let at = nodes.find((n) => lines.filter((l) => l.a === n || l.b === n).length === 1)!;
    const left = new Set(lines);
    while (left.size > 0) {
      const l = [...left].find((q) => q.a === at || q.b === at)!;
      left.delete(l);
      const dir = l.a === at ? 1 : -1;
      for (const h of l.halts!) names[h.side === dir ? 0 : 1]!.push(h.name);
      // Among people on foot only the tram itself has to fit.
      for (const h of l.halts!) expect(Math.min(h.s, l.length - h.s), h.name).toBeGreaterThan(l.foot ? 13 : 20);
      at = dir > 0 ? l.b : l.a;
    }
    expect(names[0]!.length).toBeGreaterThan(8);
    expect([...names[1]!].sort()).toEqual([...names[0]!].sort());
    expect(names[0]).toContain('Via La Farina');
    expect(names[0]).toContain('Cairoli');
  });

  test('has no roof over its stop in Piazza Cairoli, but over the others', () => {
    const cutter = new Cutter(plan, new Land(plan));
    let roofs = 0;
    for (const l of lines) {
      for (const h of l.halts!) {
        const [x, z] = along(l.pts, h.s);
        const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items));
        const roofed = near.some((it) => it.arch === ARCH.straittramshelter && hypot(it.x - x, it.z - z) < 14);
        if (h.name === 'Cairoli') expect(roofed).toBe(false);
        else if (roofed) roofs++;
      }
    }
    expect(roofs).toBeGreaterThan(8);
  });

  test('waits for no light where only people on foot cross', () => {
    const cutter = new Cutter(plan, new Land(plan));
    let quiet = 0;
    for (const n of nodes) {
      const j = cutter.junction(n);
      if (j.arms.filter((a) => !a.line.foot).length >= 2) continue;
      expect(j.signal, `${n.x},${n.z}`).toBe(false);
      quiet++;
    }
    expect(quiet).toBeGreaterThan(4);
  });

  test('turns in wide bends', () => {
    // Radius in the middle of each bend, from three places on it.
    const tight: string[] = [];
    const cutter = new Cutter(plan, new Land(plan));
    for (const n of nodes) cutter.junction(n);
    for (const n of nodes) {
      for (const p of bends(n)) {
        for (let k = 4; k < p.length - 4; k += 2) {
          const [ax, az, bx, bz] = [p[k]! - p[k - 4]!, p[k + 1]! - p[k - 3]!, p[k + 4]! - p[k]!, p[k + 5]! - p[k + 1]!];
          const [a, b] = [hypot(ax, az), hypot(bx, bz)];
          const turn = Math.acos(Math.min(1, (ax * bx + az * bz) / a / b));
          if ((a + b) / 2 / turn < 9) tight.push(`${p[k]!.toFixed()},${p[k + 1]!.toFixed()}: ${((a + b) / 2 / turn).toFixed(1)} m`);
        }
      }
    }
    expect(tight).toEqual([]);
  });

  test('has hedges along its own ground, but none at a stop, and dark masts', () => {
    const cutter = new Cutter(plan, new Land(plan));
    const own = lines.filter((l) => l.profile === 'strip');
    // The longest one with a stop: a short one has hardly any room for hedges beside it.
    const l = own.filter((q) => q.halts!.length > 0).reduce((p, q) => (q.length > p.length ? q : p));
    const chunks = new Set<string>();
    for (let s = 0; s < l.length; s += 8) {
      const [x, z] = along(l.pts, s);
      chunks.add(`${Math.floor(x / CH)},${Math.floor(z / CH)}`);
    }
    const items = [...chunks].flatMap((c) => cutter.cut(...(c.split(',').map(Number) as [number, number])).items);
    const beside = items.filter((it) => away(l.pts, it.x, it.z) < 5);
    const hedges = beside.filter((it) => it.arch === ARCH.hedge);
    expect(hedges.length).toBeGreaterThan(5);
    for (const { x, z } of hedges) {
      expect(away(l.pts, x, z)).toBeCloseTo(3.45, 1);
      for (const h of l.halts!) {
        const [hx, hz] = along(l.pts, h.s);
        expect(hypot(x - hx, z - hz)).toBeGreaterThan(16);
      }
    }
    const masts = beside.filter((it) => it.arch === ARCH.trammast);
    expect(masts.length).toBeGreaterThan(2);
    for (const m of masts) expect(m.tint & 0xff).toBeLessThan(0x60);
  });

  test('has every stop of the map in the streets, also the one in Piazza Cairoli', () => {
    const cutter = new Cutter(plan, new Land(plan));
    for (const l of lines) {
      for (const h of l.halts!) {
        const [x, z] = along(l.pts, h.s);
        const near = [-1, 0, 1].flatMap((i) => [-1, 0, 1].flatMap((j) => cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).stops));
        expect(near.some((s) => s.tram && s.line === l && s.side === h.side), `${h.name} ${h.side}`).toBe(true);
      }
    }
  });

  test('goes at walking pace among people on foot', { timeout: 60_000 }, () => {
    const l = lines.find((q) => q.foot && q.halts!.some((h) => h.name === 'Cairoli'))!;
    const [x, z] = along(l.pts, l.length / 2);
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [x + 40, z - 40], mode: 'sated' });
    let [steps, fastest] = [0, 0];
    for (let k = 0; k < 150 * 30 && steps < 300; k++) {
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
      for (const t of game.trams.list) {
        const under = t.active && t.path.find((p) => t.at >= p.from && t.at < p.from + p.length);
        // All of it is there, and it has had room to slow down. Between the planters of a promenade it has a strip of its own.
        if (!under || !under.line.foot || under.line.profile === 'promenade' || under.node || t.at < under.from + 1 || t.v < 0.5) continue;
        steps++;
        fastest = Math.max(fastest, t.v);
      }
    }
    expect(steps).toBeGreaterThan(100);
    expect(fastest).toBeLessThan(2.5);
  });

  // At the first one two lights stand so close together that a tram needs both at once, at the second one the line has a bend.
  test.each([['Alighieri', -1], ['Cairoli', -1]] as const)('comes to the stop %s on side %i, whatever lights and bends are on its way', { timeout: 120_000 }, (name, side) => {
    const l = lines.find((q) => q.halts!.some((h) => h.name === name && h.side === side))!;
    const [x, z, dx, dz] = along(l.pts, l.halts!.find((h) => h.side === side)!.s);
    // On the pavement or in the house behind it, on the side of the stop.
    const [hx, hz] = [x + dz * 34 * side, z - dx * 34 * side];
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [hx, hz], mode: 'sated' });
    let called = false;
    for (let k = 0; k < 420 * 30 && !called; k++) {
      Object.assign(game.hole, { x: hx, z: hz });
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
      called = game.trams.list.some((t) => t.active && t.dwell > 0 && t.halt?.line.id === l.id && t.halt.side === side);
    }
    expect(called).toBe(true);
  });

  test('does not go before those who stand in its way, also when they queue there', { timeout: 60_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [250, -600], mode: 'sated' });
    for (let k = 0; k < 60 * 30 && !game.trams.list.some((t) => t.active); k++) {
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
    }
    const { trams } = game;
    const t = trams.list.find((q) => q.active)!;
    const other = trams.list.find((q) => q !== t)!;
    for (const o of trams.list) if (o !== t) o.active = false;
    const { box } = t.coaches[0]!;
    // It has the next junction for itself.
    const p = t.path.find((q) => q.node !== null && q.from > t.at)!;
    p.claimed = true;
    // Somebody on a bicycle, so many metres before its front and beside its middle.
    const at = (on: number, by: number, turned = false): Box =>
      ({ x: box.x + box.fx * (box.hd + on) + box.fz * by, z: box.z + box.fz * (box.hd + on) - box.fx * by, fx: turned ? box.fz : box.fx, fz: turned ? -box.fx : box.fz, hw: 0.3, hd: 2 });
    const faced = (...where: Parameters<typeof at>): boolean => trams.ways(p.node!, null, 1, 0, at(...where)).length === 0;
    expect(trams.ways(p.node!).length).toBeGreaterThan(0);
    [t.v, t.stopped] = [0, true];
    // The second one is the first of the queue: if it waited for the tram, nobody would ever move.
    for (const on of [2.7, 5, 10]) expect(faced(on, 0)).toBe(true);
    expect(faced(20, 0)).toBe(false);
    // In the next lane, along it and across it.
    expect(faced(5, 2.5)).toBe(false);
    expect(faced(5, 2.5, true)).toBe(true);
    expect(faced(-box.hd * 2 - 5, 0)).toBe(false);
    // It drives, or nothing is in its way: then it goes first, as everywhere.
    t.v = 3;
    expect(faced(5, 0)).toBe(false);
    // Nor does it matter how long it has stood behind something else before.
    [t.v, t.stopped, t.blocked] = [0, false, 50];
    expect(faced(5, 0)).toBe(false);
    // It sees by itself whether anything is there.
    const eyes = trams as unknown as { near: Box[]; look(q: typeof t): void; obstacle(q: typeof t, dt: number, env: object): number };
    const sees = (...what: Box[]): boolean => {
      eyes.look(t);
      eyes.near.splice(0, Infinity, ...what);
      eyes.obstacle(t, 0, { x: 1e4, z: 1e4, r: 1 });
      return t.stopped;
    };
    expect([sees(at(1.5, 0)), sees(), sees(at(1.5, 0))]).toEqual([true, false, true]);
    // Another one that comes through there still goes first.
    Object.assign(other, { active: true, v: 5, stopped: false, path: t.path, at: t.at, coaches: t.coaches });
    expect(faced(5, 0)).toBe(false);
  });

  test('is let past by those who are in its way, on wheels of every kind', { timeout: 60_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [250, -600], mode: 'sated' });
    const asked = new Set<unknown>();
    const { trams } = game;
    const { ways } = trams;
    trams.ways = (...a) => {
      if (a[1]) {
        expect(a[4]).toBeTruthy();
        asked.add(game.traffic.cars.some((c) => c.box === a[4]) ? 'car' : 'cycle');
      }
      return ways.apply(trams, a);
    };
    for (let k = 0; k < 60 * 30 && asked.size < 2; k++) {
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
    }
    expect([...asked].sort()).toEqual(['car', 'cycle']);
  });

  test('asks for room on the next street again and again, not only once', { timeout: 60_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [250, -600], mode: 'sated' });
    for (let k = 0; k < 60 * 30 && !game.trams.list.some((t) => t.active); k++) {
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
    }
    const { trams } = game;
    const t = trams.list.find((q) => q.active)!;
    for (const o of trams.list) if (o !== t) o.active = false;
    const k = t.path.findIndex((p) => p.node !== null && !p.bound);
    const [{ node }, to] = [t.path[k]!, t.path[k + 1]!];
    // Never enough room there.
    Object.assign(trams, { packed: () => true });
    const from = node!.lines.find((l) => l !== t.path[k - 1]?.line)!;
    const owed = (waited: number): boolean => {
      t.waited = waited;
      return trams.owed(node!, to.line, to.dir, from, 0);
    };
    expect([1, 10, 90, 101, 110, 190, 210].map(owed)).toEqual([false, true, false, false, true, false, true]);
  });

  test('begins on its way to the player, not past them', { timeout: 60_000 }, () => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [250, -600], mode: 'sated' });
    const seen = new Set<number>();
    for (let k = 0; k < 100 * 30; k++) {
      Object.assign(game.hole, { x: 250, z: -600 });
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
      for (const t of game.trams.list) if (t.active) seen.add(t.serial);
    }
    // Those that began past the player left at once, and others came in their place.
    expect(seen.size).toBeGreaterThan(1);
    expect(seen.size).toBeLessThan(6);
  });

  test('drives with its number and opens its doors', { timeout: 120_000 }, () => {
    const l = lines.find((q) => q.halts!.some((h) => h.name === 'Via La Farina'))!;
    const [x, z] = along(l.pts, l.halts![0]!.s);
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [x + 45, z + 45], mode: 'sated' });
    let [open, trams] = [false, 0];
    for (let k = 0; k < 150 * 30 && !open; k++) {
      game.hunger = 90;
      game.update(1 / 30, 0, 0);
      for (const t of game.trams.list) {
        if (!t.active) continue;
        trams++;
        expect(t.coaches.map((c) => c.obj.arch.key)).toEqual(['straittramcab', 'straittramlink', 'straittrammid', 'straittramlink', 'straittramcab']);
        for (const c of t.coaches) expect(c.obj.line).toBe('28');
        open ||= t.dwell > 0;
      }
    }
    expect(trams).toBeGreaterThan(0);
    expect(open).toBe(true);
  });
});
