/**
 * Finds places of the city that is loaded in the page, for the tests that need a particular one.
 * Everything is read from the plan and searched from the start outwards, so every run of the same
 * city finds the same places.
 *
 * Names: an area ('park', 'harbour', ...), a slope with houses ('hill', 'hill-suburbs', ...),
 * 'flat', 'summit', 'flank' (east of a summit, so uphill is west), 'foot', 'shore-edge' (bank of a
 * lake or of the sea, water to one side), 'open' (open water), 'lake', 'offing' (far out at sea),
 * 'river' (the middle of a wide one), 'roads' (the water in front of a port), 'bridge', 'coast', 'port', 'quay',
 * 'station' (beside the line), 'crossing' (a level crossing), 'stop' (a bus stop, seen from across the road), 'lights' (a
 * junction with traffic lights), 'dirt' (a dirt road meets a street), 'road-end' (a turning circle), 'rail-end' (a buffer stop),
 * 'by-cow', 'by-campfire', ... (just south of the closest thing of that kind).
 */
import type { Page } from '@playwright/test';
import { CH, WATER } from '../src/sim/terrain';

export type At = [x: number, z: number];

export async function places(page: Page, names: readonly string[]): Promise<Record<string, At>> {
  await page.waitForFunction(() => 'abyss' in window);
  const found = await page.evaluate(search, { names: [...names], CH, WATER });
  const lost = names.filter((n) => !found[n]);
  if (lost.length) throw new Error(`not in this city: ${lost.join(', ')}`);
  return found;
}

/** Runs in the page, so it can use nothing from outside of itself. */
function search({ names, CH, WATER }: { names: string[]; CH: number; WATER: number }): Record<string, At> {
  interface Line {
    kind: string;
    pts: number[];
    a: Node;
    b: Node;
  }
  interface Node {
    x: number;
    z: number;
    lines: Line[];
  }
  interface Face {
    net: { blocks: { id: number; pts: number[] }[]; lines: Line[] };
    area: Map<number, string>;
  }
  type Link = { port: boolean; coast: number; river: number; width: number };
  const { plan, world } = (window as never as { abyss: { game: unknown } }).abyss.game as {
    plan: {
      around(x0: number, z0: number, x1: number, z1: number): Face[];
      areaOf(b: unknown): string;
      macro: { massif(i: number, j: number): { x: number; z: number; r: number } | null; link(i: number, j: number, south: boolean): Link; at(l: Link, s: number): number[]; flow(i: number, j: number): { lake: unknown }; centre(i: number, j: number): At; wet(i: number, j: number): number };
    };
    world: {
      land: { offshore(x: number, z: number): number; high(cx: number, cz: number): number; low(cx: number, cz: number): number; rise(x: number, z: number): number; ground(x: number, z: number): number };
      cutter: {
        cut(cx: number, cz: number): { items: { x: number; z: number; arch: { key: string; cat: string } }[]; stops: { line: Line; side: number }[]; signals: { node: Node }[] };
        areaAt(x: number, z: number): string | null;
        junction(n: Node): { rail: boolean; arms: unknown[] };
        station(l: Line): unknown;
      };
    };
  };
  const { land, cutter } = world;
  const out: Record<string, At> = {};
  const put = (name: string, x: number, z: number): void => {
    out[name] = [Math.round(x), Math.round(z)];
  };

  /** Squares on a grid, ring by ring from the start. */
  function* rings(from: number, to: number, step = 1): Generator<[number, number]> {
    for (let r = from; r <= to; r += step) {
      for (let i = -r; i <= r; i += step) for (let j = -r; j <= r; j += step) if (Math.max(Math.abs(i), Math.abs(j)) === r) yield [i, j];
    }
  }

  const inside = (p: number[], x: number, z: number): boolean => {
    let odd = false;
    for (let k = 0, q = p.length - 2; k < p.length; q = k, k += 2) {
      if (p[k + 1]! > z !== p[q + 1]! > z && x < ((p[q]! - p[k]!) * (z - p[k + 1]!)) / (p[q + 1]! - p[k + 1]!) + p[k]!) odd = !odd;
    }
    return odd;
  };

  /** The area of the block at a point, water and shore included. */
  const areaHere = (x: number, z: number): string => {
    for (const f of plan.around(x, z, x, z)) for (const b of f.net.blocks) if (inside(b.pts, x, z)) return f.area.get(b.id) ?? 'fields';
    return 'fields';
  };

  /** The middle of an area: a block with nothing but the same around it, or else any block. */
  const middle = (area: string, level = false): boolean => {
    let edge: At | null = null;
    for (const reach of [900, 2500, 5000]) {
      const blocks: { a: string; x: number; z: number }[] = [];
      for (const f of plan.around(-reach, -reach, reach, reach)) {
        for (const b of f.net.blocks) {
          let x = 0;
          let z = 0;
          for (let k = 0; k < b.pts.length; k += 2) {
            x += b.pts[k]!;
            z += b.pts[k + 1]!;
          }
          x /= b.pts.length / 2;
          z /= b.pts.length / 2;
          if (inside(b.pts, x, z)) blocks.push({ a: f.area.get(b.id) ?? 'fields', x, z });
        }
      }
      const mine = blocks.filter((b) => b.a === area && (!level || Math.abs(land.ground(b.x, b.z)) < 0.05)).sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
      if (mine[0]) edge ??= [mine[0].x, mine[0].z];
      for (const b of mine) {
        const near = blocks.filter((q) => Math.hypot(q.x - b.x, q.z - b.z) < 90);
        if (near.length >= 5 && near.every((q) => q.a === area)) {
          put(level ? 'flat' : area, b.x, b.z);
          return true;
        }
      }
    }
    if (edge) put(level ? 'flat' : area, ...edge);
    return edge !== null;
  };

  /** Houses on a slope that is not a mountain. */
  const hill = (name: string, area: string | null): void => {
    for (const [cx, cz] of rings(2, 90)) {
      const x = (cx + 0.5) * CH;
      const z = (cz + 0.5) * CH;
      if (land.high(cx, cz) - land.low(cx, cz) < 4 || land.low(cx, cz) < 0 || land.rise(x, z) > 0) continue;
      if (area ? areaHere(x, z) !== area : ['fields', 'meadow'].includes(areaHere(x, z))) continue;
      if (cutter.cut(cx, cz).items.filter((it) => it.arch.cat === 'buildings').length >= 3) return put(name, x, z);
    }
  };

  const massif = (): { x: number; z: number; r: number } | null => {
    for (const [i, j] of rings(0, 20)) {
      const m = plan.macro.massif(i, j);
      if (m) return m;
    }
    return null;
  };

  /** The edge of a lake or of the sea: land and water in one square, and open water close by. */
  const water = (): void => {
    for (const [cx, cz] of rings(2, 120, 2)) {
      if (land.low(cx, cz) >= WATER || land.high(cx, cz) < -0.5) continue;
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = (cx + i * 2 + 0.5) * CH;
        const z = (cz + j * 2 + 0.5) * CH;
        // Not just a river.
        if (cutter.areaAt(x, z) !== null || land.high(cx + i * 2, cz + j * 2) >= WATER) continue;
        put('shore-edge', (cx + 0.5) * CH, (cz + 0.5) * CH);
        put('open', x, z);
        return;
      }
    }
  };

  const wide = (name: 'lake' | 'offing' | 'river' | 'roads'): void => {
    for (const [i, j] of rings(0, 9)) {
      const [x, z] = plan.macro.centre(i, j);
      if (name === 'lake' && plan.macro.flow(i, j).lake) return put(name, x, z);
      if (name === 'offing' && plan.macro.wet(i, j) > 0 && land.ground(x, z) < WATER - 7.7 && land.offshore(x, z) > 175) return put(name, x, z);
      for (const south of [false, true]) {
        const l = plan.macro.link(i, j, south);
        if (name === 'river' && l.river >= 0 && l.width > 19) {
          // Upstream or downstream from the bridge.
          const p = plan.macro.at(l, l.river);
          for (let k = 0; k < 16; k++) {
            const a = (k * Math.PI) / 8;
            if ([30, 50, 70].every((d) => land.ground(p[0]! + Math.cos(a) * d, p[1]! + Math.sin(a) * d) < WATER - 2)) return put(name, p[0]! + Math.cos(a) * 50, p[1]! + Math.sin(a) * 50);
          }
        }
        if (name !== 'roads' || !l.port) continue;
        const p = plan.macro.at(l, l.coast);
        for (let k = 0; k < 16; k++) {
          const a = (k * Math.PI) / 8;
          if ([45, 90, 130].every((d) => land.ground(p[0]! + Math.cos(a) * d, p[1]! + Math.sin(a) * d) < WATER - 5)) return put(name, p[0]! + Math.cos(a) * 45, p[1]! + Math.sin(a) * 45);
        }
      }
    }
  };

  const link = (name: string): void => {
    for (const [i, j] of rings(0, 9)) {
      for (const south of [false, true]) {
        const l = plan.macro.link(i, j, south);
        const s = name === 'bridge' ? l.river : l.coast;
        if (s < 0 || (name === 'port' && !l.port) || (name === 'coast' && l.port)) continue;
        const p = plan.macro.at(l, s);
        return put(name, p[0]!, p[1]!);
      }
    }
  };

  /** Where a quay ends and the natural bank begins. */
  const quay = (): void => {
    const built = (b: unknown): boolean => ['harbour', 'industrial', 'downtown'].includes(plan.areaOf(b));
    for (const reach of [1500, 3000, 6000]) {
      for (const f of plan.around(-reach, -reach, reach, reach)) {
        for (const l of f.net.lines as (Line & { left: unknown; right: unknown })[]) {
          if (l.kind !== 'shore' || !(built(l.left) || built(l.right))) continue;
          for (const n of [l.a, l.b]) {
            for (const q of n.lines as (typeof l)[]) if (q !== l && q.kind === 'shore' && !built(q.left) && !built(q.right)) return put('quay', n.x, n.z);
          }
        }
      }
    }
  };

  const street = (name: 'stop' | 'lights'): void => {
    for (const [cx, cz] of rings(1, 40)) {
      const c = cutter.cut(cx, cz);
      if (name === 'lights' && c.signals[0]) return put(name, c.signals[0].node.x + 13, c.signals[0].node.z + 13);
      if (name === 'stop') {
        for (const { line, side } of c.stops) {
          const k = (line.pts.length >> 2) * 2;
          const [x0, z0, x1, z1] = [line.pts[k - 2]!, line.pts[k - 1]!, line.pts[k]!, line.pts[k + 1]!];
          // Buses there drive west, so the shelter stands on the far side of the road.
          if (((x1 - x0) * side) / Math.hypot(x1 - x0, z1 - z0) < -0.75) return put(name, x1, z1 + 9);
        }
      }
    }
  };

  const rails = (name: 'station' | 'crossing'): void => {
    for (const reach of [700, 1600, 3200]) {
      const lines = plan
        .around(-reach, -reach, reach, reach)
        .flatMap((f) => f.net.lines)
        .filter((l) => l.kind === 'rail')
        .sort((p, q) => Math.hypot(p.a.x, p.a.z) - Math.hypot(q.a.x, q.a.z));
      for (const l of lines) {
        if (name === 'station') {
          if (!cutter.station(l)) continue;
          const k = (l.pts.length >> 2) * 2;
          const at = Math.min(k, l.pts.length - 4);
          const x = (l.pts[at]! + l.pts[at + 2]!) / 2;
          const z = (l.pts[at + 1]! + l.pts[at + 3]!) / 2;
          const dx = l.pts[at + 2]! - l.pts[at]!;
          const dz = l.pts[at + 3]! - l.pts[at + 1]!;
          const d = Math.hypot(dx, dz);
          // Just south of the line: out of the way, with the train above the hole in the picture.
          const side = dx < 0 ? -12 : 12;
          return put(name, x - (dz / d) * side, z + (dx / d) * side);
        }
        for (const n of [l.a, l.b]) {
          const j = cutter.junction(n);
          if (j.rail && j.arms.length === 2 && n.lines.filter((q) => q.kind === 'rail').length === 2) return put(name, n.x, n.z);
        }
      }
    }
  };

  /** Where the only road or railway at a node comes to its end, just south of it. */
  const end = (name: 'road-end' | 'rail-end'): void => {
    for (const reach of [900, 2000, 4000]) {
      const nodes = new Set(plan.around(-reach, -reach, reach, reach).flatMap((f) => f.net.lines).flatMap((l) => [l.a, l.b]));
      const mine = [...nodes].filter((n) => {
        if (Math.max(Math.abs(n.x), Math.abs(n.z)) > reach - 100) return false;
        const roads = n.lines.filter((l) => l.kind === 'street' || l.kind === 'lane').length;
        const rails = n.lines.filter((l) => l.kind === 'rail').length;
        return name === 'rail-end' ? rails === 1 : roads === 1 && rails === 0 && !n.lines.some((l) => l.kind === 'link');
      });
      mine.sort((p, q) => Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
      if (mine[0]) return put(name, mine[0].x + 2, mine[0].z + 9);
    }
  };

  /** Beside the first square that has something of a kind, where there are most of them. */
  const by = (name: string, key: string): void => {
    let best = 0;
    for (const [cx, cz] of rings(1, 45)) {
      if (best > 0 && Math.max(Math.abs(cx), Math.abs(cz)) > 24) return;
      const mine = cutter.cut(cx, cz).items.filter((it) => it.arch.key === key);
      if (mine.length <= best) continue;
      best = mine.length;
      put(name, mine[0]!.x + 2, mine[0]!.z + 7);
    }
  };

  const dirt = (): void => {
    const nodes = new Set(plan.around(-900, -900, 900, 900).flatMap((f) => f.net.lines).flatMap((l) => [l.a, l.b]));
    const mine = [...nodes].filter((n) => {
      const of = (kind: string): number => n.lines.filter((l) => l.kind === kind).length;
      return Math.max(Math.abs(n.x), Math.abs(n.z)) < 800 && of('lane') > 0 && of('street') > 1 && of('rail') === 0;
    });
    mine.sort((p, q) => q.lines.length - p.lines.length || Math.hypot(p.x, p.z) - Math.hypot(q.x, q.z));
    if (mine[0]) put('dirt', mine[0].x + 3, mine[0].z + 22);
  };

  for (const name of names) {
    if (name === 'dirt') dirt();
    else if (name.startsWith('by-')) by(name, name.slice(3));
    else if (name === 'road-end' || name === 'rail-end') end(name);
    else if (name.startsWith('hill')) hill(name, name.split('-')[1] ?? null);
    else if (name === 'flat') void (middle('suburbs', true) || middle('oldtown', true) || middle('downtown', true));
    else if (name === 'summit' || name === 'flank' || name === 'foot') {
      const m = massif();
      if (!m) continue;
      if (name === 'summit') put(name, m.x, m.z);
      else if (name === 'flank') put(name, m.x + m.r * 0.45, m.z);
      else put(name, m.x, m.z + m.r * 0.9);
    } else if (name === 'shore-edge' || name === 'open') water();
    else if (name === 'bridge' || name === 'coast' || name === 'port') link(name);
    else if (name === 'lake' || name === 'offing' || name === 'river' || name === 'roads') wide(name);
    else if (name === 'quay') quay();
    else if (name === 'stop' || name === 'lights') street(name);
    else if (name === 'station' || name === 'crossing') rails(name);
    else middle(name);
  }
  return out;
}
