import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { FLOOR, RISER } from '../src/render/models/gallery';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { RealPlan, type Mark } from '../src/sim/plan/real';
import { WALK } from '../src/sim/plan/streets';
import { buildings } from '../src/sim/sights';
import { everything, messina, parts, sheets } from './cities';

type XZ = [number, number];
interface Recipe {
  landmarks: { what?: string; parts?: [string, ...number[]][] }[];
}

const recipe = JSON.parse(readFileSync('tools/cities/messina.json', 'utf8')) as Recipe;
/** What somebody has put there by hand. */
const byHand = new Set(recipe.landmarks.flatMap((l) => [...(l.what ? [l.what] : []), ...(l.parts ?? []).map((p) => p[0])]));
/** Cars that are parked belong on the road, and nearly all rails are laid by the converter, along the edge of a yard. */
const marks = messina.landmarks.filter((m) => byHand.has(m[0]) && m[0] !== 'car' && m[0] !== 'yardrail');
const plan = new RealPlan(messina, 1, false, parts());
const streets = everything(plan).net.lines.filter((l) => l.kind === 'street' && !l.foot);
const gallery = marks.filter((m) => m[0].startsWith('galler'));
/** The fronts of the round square and what belongs to them. */
const square = marks.filter((m) => /^(galler|leoni)/.test(m[0]));

/** The ground that something covers. */
function corners(x: number, z: number, turn: number, w: number, d: number): XZ[] {
  const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  return ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => [x + (c * i * w) / 2 + (s * j * d) / 2, z - (s * i * w) / 2 + (c * j * d) / 2]);
}
/** Of a tree it is the trunk: its crown may reach over a street. */
const CROWNED: ReadonlySet<ArchKey> = new Set<ArchKey>(['tree', 'pine', 'bigtree', 'greatfig', 'ficus', 'clipfig', 'datepalm', 'fanpalm', 'banyan', 'magnolia', 'jacaranda', 'evergreen', 'umbrellapine', 'youngtree']);
const footprint = ([key, x, z, turn, wide]: Mark): XZ[] => (CROWNED.has(key) ? corners(x, z, turn, 0.8 * wide, 0.8 * wide) : corners(x, z, turn, ARCH[key].w * wide, ARCH[key].d * wide));

function toSegment([px, pz]: XZ, [ax, az]: XZ, [bx, bz]: XZ): number {
  const t = Math.max(0, Math.min(1, ((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
  return Math.hypot(px - ax - (bx - ax) * t, pz - az - (bz - az) * t);
}
const side = (p: XZ, a: XZ, b: XZ): number => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
/** Metres between a footprint and a stretch of a line, 0 where they cross. */
function apart(q: XZ[], a: XZ, b: XZ): number {
  const within = q.every((c, k) => side(a, c, q[(k + 1) % 4]!) === side(a, q[(k + 1) % 4]!, q[(k + 2) % 4]!));
  const crosses = q.some((c, k) => side(a, c, q[(k + 1) % 4]!) !== side(b, c, q[(k + 1) % 4]!) && side(c, a, b) !== side(q[(k + 1) % 4]!, a, b));
  if (within || crosses) return 0;
  return Math.min(...q.map((c) => toSegment(c, a, b)), ...q.flatMap((c, k) => [toSegment(a, c, q[(k + 1) % 4]!), toSegment(b, c, q[(k + 1) % 4]!)]));
}

/** How far a mark reaches into streets, each widened by `by` metres. */
function into(m: Mark, by = 0): number {
  const q = footprint(m);
  let most = 0;
  for (const l of streets) {
    for (let k = 0; k + 3 < l.pts.length; k += 2) most = Math.max(most, l.half + by - apart(q, [l.pts[k]!, l.pts[k + 1]!], [l.pts[k + 2]!, l.pts[k + 3]!]));
  }
  return most;
}

/**
 * Those that still stand on a carriageway or a cycle lane, with how many metres of it they may cover. Each of them
 * wants a look of its own. Nothing may be added here.
 */
const KNOWN: Record<string, number> = {
  // The back of the town hall: the street behind it has the least width there is, and the model is a little deeper than the house.
  'zancawing 20.3 -233.1': 0.11,
  'zancaend 65.6 -233': 1.9,
  'zancawing 43.8 -238.6': 1.1,
  // Three churches, where the street is drawn wider than the room beside them: a corner of San Giovanni di Malta and of Santa Maria Alemanna, and the front of the Carmine.
  'maltachurch 171.8 -768.5': 1.3,
  'alemanna 208.8 436.6': 1,
  'carminefront -314.1 443.2': 1.2,
};

test('no landmark of Messina that was made by hand stands on a carriageway or a cycle lane', () => {
  expect(marks.length).toBeGreaterThan(40);
  const over = marks.flatMap((m) => {
    const name = `${m[0]} ${m[1]} ${m[2]}`;
    const by = into(m);
    return by > (KNOWN[name] ?? 0.1) ? [`${name}: ${by.toFixed(1)} m`] : [];
  });
  expect(over).toEqual([]);
});

test('the fronts of the round square leave the pavements free as well', () => {
  expect(gallery.length).toBe(11 - 3);
  expect(square.length).toBe(8 + 20);
  // Only the streets around the square: every corner of every part is measured against them.
  const near = streets.filter((l) => l.pts.some((v, k) => !(k % 2) && Math.hypot(v + 31, l.pts[k + 1]! + 162) < 200));
  // By the corners of the model itself: the box of a curved front has much empty air in its corners.
  for (const [key, x, z, turn, wide] of square) {
    const { geometry } = buildModel(key);
    const at = geometry.getAttribute('position');
    const [c, s] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
    let most = 0;
    for (let n = 0; n < at.count; n++) {
      const p: XZ = [x + (c * at.getX(n) + s * at.getZ(n)) * wide, z + (c * at.getZ(n) - s * at.getX(n)) * wide];
      for (const l of near) for (let k = 0; k + 3 < l.pts.length; k += 2) most = Math.max(most, l.half + WALK - toSegment(p, [l.pts[k]!, l.pts[k + 1]!], [l.pts[k + 2]!, l.pts[k + 3]!]));
    }
    expect(most, `${key} ${x} ${z}`).toBeLessThan(0.3);
    geometry.dispose();
  }
}, 240000);

test('no house stands inside the gallery', () => {
  const inside = ([x, z]: XZ, q: XZ[]): boolean => q.every((c, k) => side([x, z], c, q[(k + 1) % 4]!) === side([x, z], q[(k + 1) % 4]!, q[(k + 2) % 4]!));
  // Half a metre within, so that walls which touch do not count.
  const own = gallery.map(([key, x, z, turn, wide]) => corners(x, z, turn, ARCH[key].w * wide - 2, ARCH[key].d * wide - 2));
  const found: string[] = [];
  for (const h of sheets.flatMap((s) => s.blocks.flatMap((b) => b.houses ?? []).flatMap((_, k, all) => (k % 7 ? [] : [all.slice(k, k + 5)])))) {
    const [x, z, turn, w, d] = h as [number, number, number, number, number];
    if (Math.hypot(x + 45, z + 215) > 60) continue;
    const q = corners(x, z, turn, w, d);
    const spots = [...q, [x, z] as XZ];
    if (own.some((g) => spots.some((p) => inside(p, g)) || g.some((p) => inside(p, q)))) found.push(`${x} ${z}`);
  }
  expect(found).toEqual([]);
});

test('the floors of the three fronts are level, and their steps reach the ground', () => {
  const land = plan.land();
  const floors = (['gallerywest', 'galleriafront', 'galleryeast'] as const).map((key) => {
    const [, x, z] = gallery.find((m) => m[0] === key)!;
    return land.surface(x, z) + FLOOR[key];
  });
  expect(Math.max(...floors) - Math.min(...floors)).toBeLessThan(0.15);
  // At the foot of every flight the last step is not far above the land.
  for (const [key, n] of [['gallerywest', 3], ['galleriafront', 5], ['galleryeast', 8]] as const) {
    const m = gallery.find((g) => g[0] === key)!;
    const [c, s] = [Math.cos((m[3] * Math.PI) / 180), Math.sin((m[3] * Math.PI) / 180)];
    for (const u of [-5, 0, 5]) {
      const v = ARCH[key].d / 2 - 0.6;
      const ground = land.surface(m[1] + c * u + s * v, m[2] - s * u + c * v);
      expect(floors[0]! - n * RISER - ground, `${key} at ${u}`).toBeLessThan(2 * RISER);
    }
  }
});

test('the gallery is one landmark of five kinds of parts, which fit into their sizes', () => {
  const whole = buildings(messina.landmarks).find((b) => b.name === 'gallery')!;
  expect(whole.parts.length).toBe(gallery.length);
  let drawn = 0;
  for (const key of new Set(gallery.map((m) => m[0] as ArchKey))) {
    const { geometry, triangles } = buildModel(key);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    const { w, h, d } = ARCH[key];
    expect(Math.max(-min.x, max.x), key).toBeLessThanOrEqual(w / 2 + 0.01);
    expect(Math.max(-min.z, max.z), key).toBeLessThanOrEqual(d / 2 + 0.01);
    expect(max.y, key).toBeLessThanOrEqual(h + 0.01);
    drawn += triangles * gallery.filter((m) => m[0] === key).length;
    geometry.dispose();
  }
  expect(drawn).toBeLessThan(7000);
});
