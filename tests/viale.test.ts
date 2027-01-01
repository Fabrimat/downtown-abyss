/** Viale San Martino in Messina: people have it for themselves from Piazza Cairoli to Viale Europa, and the tram runs in the middle. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { hypot } from '../src/core/exact';
import { Game } from '../src/sim/game';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { ROADS, type Line } from '../src/sim/plan/net';
import { RealPlan } from '../src/sim/plan/real';
import { along, away } from '../src/sim/plan/shape';
import { bends, easing, masts, railed } from '../src/sim/plan/tracks';
import { CH } from '../src/sim/terrain';
import { everything, messina, parts, streets } from './cities';

const { joined } = JSON.parse(readFileSync('tools/cities/messina.json', 'utf8')) as { joined: { ways: number[]; along: [number, number][]; half: number }[] };
const [viale, square] = [joined[0]!, joined[1]!];
const all = parts();
const plan = new RealPlan(messina, 7, false, all);
const { net } = everything(plan);
const lines = net.lines.filter((l) => l.profile === 'promenade');
const [north, south] = [viale.along[0]!, viale.along[viale.along.length - 1]!];
const long = hypot(south[0] - north[0], south[1] - north[1]);
const [ux, uz] = [(south[0] - north[0]) / long, (south[1] - north[1]) / long];
const metres = (x: number, z: number): number => (x - north[0]) * ux + (z - north[1]) * uz;
/** From the north to the south. */
const chain = [...lines].sort((a, b) => metres(a.a.x + a.b.x, a.a.z + a.b.z) - metres(b.a.x + b.b.x, b.a.z + b.b.z));
/** The rails from place to place, every few metres and clear of the junctions. */
const places = (by: number, clear: number): { l: Line; s: number; x: number; z: number; dx: number; dz: number }[] =>
  chain.flatMap((l) => Array.from({ length: Math.max(0, Math.floor((l.length - 2 * clear) / by) + 1) }, (_, k) => {
    const s = clear + k * by;
    const [x, z, dx, dz] = along(l.pts, s);
    return { l, s, x, z, dx, dz };
  }));

describe('Viale San Martino', () => {
  test('is one street without a gap, for people alone, with the rails in it from end to end', () => {
    expect(chain.length).toBeGreaterThan(6);
    expect(chain.every((l) => l.foot && l.lava && railed(l) && l.half === viale.half)).toBe(true);
    for (let k = 1; k < chain.length; k++) expect([chain[k]!.a, chain[k]!.b].some((n) => n === chain[k - 1]!.a || n === chain[k - 1]!.b)).toBe(true);
    expect(chain.reduce((sum, l) => sum + l.length, 0)).toBeGreaterThan(long - 15);
    // On both sides the rails go on.
    for (const end of [chain[0]!, chain[chain.length - 1]!]) expect([end.a, end.b].some((n) => n.lines.some((l) => railed(l) && !lines.includes(l)))).toBe(true);
    // Nothing is left of the two carriageways.
    for (const l of net.lines) if (l.kind === 'street' && !lines.includes(l)) expect(places(20, 20).every((p) => away(l.pts, p.x, p.z) > 8), `${l.a.x}, ${l.a.z}`).toBe(true);
  });

  test('runs straight into Piazza Cairoli: rails, bends, wire and masts keep one direction from the stop to the side streets', () => {
    const [from, to] = [square.along[0]!, viale.along[4]!];
    const far = hypot(to[0] - from[0], to[1] - from[1]);
    const [ex, ez] = [(to[0] - from[0]) / far, (to[1] - from[1]) / far];
    const at = (x: number, z: number): number => (x - from[0]) * ex + (z - from[1]) * ez;
    const aside = (x: number, z: number): number => (x - from[0]) * -ez + (z - from[1]) * ex;
    const inside = (m: number): boolean => m > -0.5 && m < far + 0.5;
    const own = net.lines.filter((l) => railed(l) && [l.a, l.b].every((n) => inside(at(n.x, n.z)) && Math.abs(aside(n.x, n.z)) < 12));
    // The stop on the square, three side streets and what lies between them.
    expect(own.some((l) => l.profile !== 'promenade' && (l.halts?.length ?? 0) > 0)).toBe(true);
    expect(own.filter((l) => l.profile === 'promenade').length).toBeGreaterThan(2);
    expect(own.reduce((sum, l) => sum + l.length, 0)).toBeGreaterThan(far - 1);
    const turned: string[] = [];
    let seen = 0;
    const look = (what: string, pts: readonly number[], off: number): void => {
      for (let k = 2; k < pts.length; k += 2) {
        const [ax, az, bx, bz] = [pts[k - 2]!, pts[k - 1]!, pts[k]!, pts[k + 1]!];
        const d = hypot(bx - ax, bz - az);
        if (d < 0.05) continue;
        seen++;
        const turn = (Math.asin(Math.min(1, Math.abs((bx - ax) * ez - (bz - az) * ex) / d)) * 180) / Math.PI;
        if (turn > 1 || Math.abs(Math.abs(aside(bx, bz)) - off) > 0.4) turned.push(`${what} at ${bx.toFixed(1)}, ${bz.toFixed(1)}: ${turn.toFixed(1)} degrees, ${aside(bx, bz).toFixed(2)} m aside`);
      }
    };
    for (const l of own) {
      look('street', l.pts, 0);
      for (const s of masts(l)) {
        const [x, z] = along(l.pts, s);
        if (Math.abs(aside(x, z)) > 0.4) turned.push(`mast at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      }
      expect(easing(l, true) + easing(l, false)).toBeLessThan(l.length);
    }
    // The way of the trams through the junctions between them, one for each direction.
    const ends = own.flatMap((l) => [l.a, l.b]);
    const between = [...new Set(ends)].filter((n) => ends.filter((q) => q === n).length === 2);
    expect(between.length).toBe(own.length - 1);
    for (const n of between) for (const b of bends(n)) look('bend', b, 1.8);
    expect(seen).toBeGreaterThan(20);
    expect(turned).toEqual([]);
  });

  test('has the rails in the middle between the fronts, where the tracks lie there', () => {
    const walls = net.blocks.flatMap((b) => Array.from({ length: (b.given?.houses.length ?? 0) / 7 }, (_, k) => {
      const [x, z, turn, w, d] = b.given!.houses.slice(k * 7, k * 7 + 5) as [number, number, number, number, number];
      const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
      const at = (u: number, v: number): [number, number] => [x + u * c + v * s, z - u * s + v * c];
      return [at(-w / 2, -d / 2), at(w / 2, -d / 2), at(w / 2, d / 2), at(-w / 2, d / 2)];
    }));
    const front = (x: number, z: number, dx: number, dz: number): number => {
      let best = Infinity;
      for (const w of walls) for (let k = 0; k < 4; k++) {
        const [p, q] = [w[k]!, w[(k + 1) % 4]!];
        const [ex, ez] = [q[0] - p[0], q[1] - p[1]];
        const den = dx * ez - dz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((p[0] - x) * ez - (p[1] - z) * ex) / den;
        const s = ((p[0] - x) * dz - (p[1] - z) * dx) / den;
        if (t > 0 && s >= 0 && s <= 1) best = Math.min(best, t);
      }
      return best;
    };
    let seen = 0;
    const off: string[] = [];
    for (const { x, z, dx, dz } of places(4, 8)) {
      const [left, right] = [front(x, z, -dz, dx), front(x, z, dz, -dx)];
      // Beside a side street or a yard there is no front.
      if (left > 20 || right > 20) continue;
      seen++;
      // The tracks are the truth: in the north they lie up to a metre east of the middle.
      if (Math.abs(left - right) / 2 > (z < viale.along[5]![1] ? 1.4 : 0.5)) off.push(`${Math.round(x)}, ${Math.round(z)}: ${left.toFixed(1)} and ${right.toFixed(1)}`);
    }
    expect(seen).toBeGreaterThan(80);
    expect(off).toEqual([]);
  });

  test('is crossed by every side street', () => {
    // Where the map has a street that comes to one of the two carriageways, the game has one that ends in the middle.
    const own = new Set(viale.ways);
    const at = (p: number[], k: number): [number, number] => [p[k]!, p[k + 1]!];
    const missing: string[] = [];
    let seen = 0;
    for (const [id, name, kind, why, pts] of streets.ways) {
      if (own.has(id) || why !== null || kind === 'footway') continue;
      for (const [x, z] of [at(pts, 0), at(pts, pts.length - 2)]) {
        if (away(viale.along.flat(), x, z) > 9.5) continue;
        seen++;
        if (!chain.some((l) => [l.a, l.b].some((n) => hypot(n.x - x, n.z - z) < 14 && n.lines.some((q) => ROADS[q.kind] && !lines.includes(q))))) missing.push(`${name} at ${x}, ${z}`);
      }
    }
    // Two short links at Viale Europa belong to the avenue south of it.
    expect(seen).toBeGreaterThan(9);
    expect(missing).toEqual([]);
    const crossed = new Set(chain.flatMap((l) => [l.a, l.b]).filter((n) => n.lines.some((q) => ROADS[q.kind] && !q.foot)));
    expect(crossed.size).toBeGreaterThan(6);
    // Cars drive across, never along.
    for (const n of crossed) expect(n.lines.filter((q) => ROADS[q.kind] && !q.foot).length).toBeGreaterThan(0);
  });

  test('has planters on both sides of the rails and nothing on them, and none in a side street', () => {
    const cutter = new Cutter(plan, new Land(plan));
    const chunks = new Set(places(8, 0).flatMap(({ x, z }) => [-12, 12].flatMap((o) => [`${Math.floor((x + o) / CH)},${Math.floor(z / CH)}`, `${Math.floor(x / CH)},${Math.floor((z + o) / CH)}`])));
    const items = [...chunks].flatMap((c) => cutter.cut(...(c.split(',').map(Number) as [number, number])).items);
    const on = (x: number, z: number): number => Math.min(...chain.map((l) => away(l.pts, x, z)));
    const near = items.filter((it) => on(it.x, it.z) < 11);
    const allowed = /wire|mast|pole/;
    const inWay = near.filter((it) => on(it.x, it.z) < 3.1 && !allowed.test(it.arch.key));
    expect(inWay.map((it) => `${it.arch.key} at ${it.x.toFixed(1)}, ${it.z.toFixed(1)}`)).toEqual([]);
    const green = near.filter((it) => it.arch.key === 'bedhedge' || it.arch.key === 'datepalm');
    expect(green.filter((it) => it.arch.key === 'bedhedge').length).toBeGreaterThan(120);
    for (const l of chain) {
      if (l.length < 60) continue;
      for (const key of ['bedhedge', 'datepalm']) {
      const sides = green.filter((it) => it.arch.key === key && away(l.pts, it.x, it.z) < 5).map((it) => {
        const [ax, az] = [l.pts[0]!, l.pts[1]!];
        return Math.sign((it.x - ax) * (l.b.z - l.a.z) - (it.z - az) * (l.b.x - l.a.x));
      });
      expect(new Set(sides).size, `${key} at ${l.a.x}, ${l.a.z}`).toBe(2);
      }
    }
    const across = [...new Set(chain.flatMap((l) => [l.a, l.b]).flatMap((n) => n.lines))].filter((l) => !lines.includes(l) && !railed(l));
    for (const it of green) for (const l of across) expect(away(l.pts, it.x, it.z), `${it.arch.key} at ${it.x}, ${it.z}`).toBeGreaterThan(l.half);
  });

  test('lets a tram along it from end to end, with a call on its way, and people on both sides', { timeout: 240_000 }, () => {
    // Where it comes in from the north.
    const [x, z] = [north[0] - 30 * ux, north[1] - 30 * uz];
    const game = new Game({ seed: 7, plan: new RealPlan(messina, 7, false, all), near: [x - 40 * uz, z + 40 * ux], mode: 'sated' });
    const reach = new Map<number, [number, number]>();
    const before = new Map<number, number>();
    const walked = new Set<string>();
    let served = false;
    const cars: string[] = [];
    const start = game.mass;
    let [most, own] = [0, -1];
    for (let k = 0; k < 600 * 30 && most < long - 40; k++) {
      // Nothing to choose, and nobody wins: only the tram matters here.
      Object.assign(game, { hunger: 90, mass: start, choice: null });
      const t = game.trams.list.find((q) => q.active && q.serial === own) ?? game.trams.list.find((q) => {
        if (!q.active || !q.coaches[0]) return false;
        const m = metres(q.coaches[0].obj.x, q.coaches[0].obj.z);
        const was = before.get(q.serial) ?? m;
        before.set(q.serial, m);
        return m > was && m > 0 && m < 25 && away(viale.along.flat(), q.coaches[0].obj.x, q.coaches[0].obj.z) < 3;
      });
      if (t?.coaches[0]) {
        own = t.serial;
        // The city is there around the hole only, so it goes along in the houses beside the tram.
        const m = metres(t.coaches[0].obj.x, t.coaches[0].obj.z);
        if (away(viale.along.flat(), t.coaches[0].obj.x, t.coaches[0].obj.z) < 3) {
          const [a, b] = reach.get(own) ?? [m, m];
          reach.set(own, [Math.min(a, m), Math.max(b, m)]);
          most = Math.max(most, Math.max(b, m) - Math.min(a, m));
          if (t.dwell > 0) served = true;
        }
        Object.assign(game.hole, { x: t.coaches[0].obj.x - 40 * uz, z: t.coaches[0].obj.z + 40 * ux });
      } else Object.assign(game.hole, { x: x - 40 * uz, z: z + 40 * ux });
      game.update(1 / 30, 0, 0);
      if (k % 15) continue;
      for (const w of game.people.list) {
        if (!w.active || !w.obj || w.line?.profile !== 'promenade') continue;
        walked.add((w.obj.x - north[0]) * -uz + (w.obj.z - north[1]) * ux > 0 ? 'west' : 'east');
      }
      for (const c of game.traffic.cars) if (c.active && c.obj && !c.duty && !c.hunter && c.turn < 0 && c.line.profile === 'promenade') cars.push(`${c.obj.x.toFixed(0)}, ${c.obj.z.toFixed(0)}`);
    }
    expect(most).toBeGreaterThan(long - 40);
    expect(served).toBe(true);
    expect([...walked].sort()).toEqual(['east', 'west']);
    expect(cars).toEqual([]);
  });
});
