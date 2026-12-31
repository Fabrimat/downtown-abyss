/** The businesses of a real city: every one that the map has in the centre of Messina is there, or somebody has said why not. */
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { Cutter } from '../src/sim/plan/chunk';
import { MOVED, MOVED_NAMED, type Item } from '../src/sim/plan/fill';
import { inside } from '../src/sim/plan/shape';
import { RealPlan } from '../src/sim/plan/real';
import { PLAIN, SHOPFRONTS, TRADES } from '../src/sim/trades';
import { KINDS, kindOf, tagOf } from '../tools/cities/shops';
import { everything, messina, parts, sheets } from './cities';

type Shop = [id: number, tag: string, kind: string | null, x: number, z: number, why: string | null];
const source = JSON.parse(readFileSync('tools/cities/messina_shops.json', 'utf8')) as { notice: string; shops: Shop[] };
const { shops: centre } = JSON.parse(readFileSync('tools/cities/messina.json', 'utf8')) as { shops: { from: [number, number]; to: [number, number]; names: [name: string, x: number, z: number, kind?: string][] } };
const shopNames = JSON.parse(readFileSync('src/sim/shopnames.json', 'utf8')) as string[];

const plan = new RealPlan(messina, 7, false, parts());
const cutter = new Cutter(plan, plan.land());
const { net } = everything(plan);

interface Place { x: number; z: number; key: string; name: number; taken: boolean }
/** Every front of a block, at its place on the wall. */
function fronts(items: readonly Item[]): Place[] {
  return items.flatMap((it) => (it.fronts ?? []).map((f) => {
    const [s, c] = [Math.sin(it.yaw), Math.cos(it.yaw)];
    const [u, v] = [f.x * it.sx, SHOPFRONTS[it.arch.key]!.z * it.sz];
    return { x: it.x + c * u + s * v, z: it.z - s * u + c * v, key: TRADES[f.trade]!.key, name: f.name, taken: false };
  }));
}
const known = net.blocks.filter((b) => b.given?.shops).map((b) => ({ block: b, given: b.given!.shops!, places: fronts(cutter.fill(b, plan.areaOf(b)).items) }));

test('the converter and the game mean the same kinds', () => {
  expect(KINDS).toEqual(TRADES.map((t) => t.key));
});

test('every business of the map in the centre has its kind in the game, or a reason', () => {
  expect(source.shops.length).toBeGreaterThan(400);
  const missing: string[] = [];
  let there = 0;
  for (const [id, tag, kind, x, z, why] of source.shops) {
    if (why !== null) {
      expect(why.length, tag).toBeGreaterThan(10);
      continue;
    }
    const own = known.find((b) => inside(b.block.pts, x, z));
    const best = own?.places.filter((p) => p.key === kind && !p.taken && Math.hypot(p.x - x, p.z - z) <= (p.name > PLAIN ? MOVED_NAMED : MOVED) + 0.1).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (best) {
      best.taken = true;
      there++;
    } else missing.push(`${id} ${tag} as ${kind} at ${x}, ${z}${own ? '' : ' in no block'}, ${own?.places.filter((p) => Math.hypot(p.x - x, p.z - z) < MOVED).length ?? 0} fronts around it`);
  }
  if (process.env['TABLE']) console.log(`${there} there\nMISSING\n${missing.join('\n')}\nEND`);
  expect(missing).toEqual([]);
  // What is left among them does not say more than that it is a shop.
  const others = known.flatMap((b) => b.places).filter((p) => !p.taken);
  expect(others.filter((p) => p.key !== 'shop')).toEqual([]);
  expect(others.length).toBeLessThan(there);
  if (process.env['TABLE']) console.log(`${others.length} more that are only shops`);
});

test('in the centre nobody guesses, and no sign has a joke on it', () => {
  for (const b of net.blocks) {
    if (!b.given?.houses.length) continue;
    const [x, z] = [b.pts.filter((_, k) => k % 2 === 0), b.pts.filter((_, k) => k % 2 === 1)];
    const within = Math.min(...x) > centre.from[0] && Math.max(...x) < centre.to[0] && Math.min(...z) > centre.from[1] && Math.max(...z) < centre.to[1];
    if (within) expect(b.given.shops, `block at ${x[0]}, ${z[0]}`).toBeDefined();
  }
  expect(known.flatMap((b) => b.places).every((p) => p.name >= PLAIN)).toBe(true);
});

test('each invented name stands once, at its place and on a shop of its kind', () => {
  // The cinema comes onto the map with its next conversion. From then on it counts like every other.
  const coming = (name: string): boolean => name === 'Cinema Stellamare' && !(shopNames as string[]).includes(name);
  expect(shopNames).toEqual(centre.names.map(([name]) => name).filter((name) => !coming(name)));
  expect(new Set(shopNames).size).toBe(shopNames.length);
  const named = known.flatMap((b) => b.places).filter((p) => p.name > PLAIN);
  expect(named.map((p) => p.name - PLAIN - 1).sort((a, b) => a - b)).toEqual(shopNames.map((_, k) => k));
  const said: Record<string, string> = { Libreria: 'books', Fumetteria: 'books', Gioielleria: 'jeweller', Ottica: 'optician', Profumeria: 'perfumery', Pasticceria: 'sweets', Osteria: 'trattoria', Bar: 'bar', Caffè: 'cafe' };
  for (const p of named) {
    const [name, x, z] = centre.names[p.name - PLAIN - 1]!;
    // The front is where the way from the street meets the wall, and the window up to some metres beside that.
    expect(Math.hypot(p.x - x, p.z - z), name).toBeLessThan(45);
    const first = name.split(' ')[0]!;
    if (said[first] && !name.startsWith('Caffè del')) expect(['bar', 'cafe'].includes(said[first]) ? ['bar', 'cafe'] : [said[first]], name).toContain(p.key);
    // Whoever is ill or in debt finds no name there.
    expect(['pharmacy', 'bank', 'shop', 'vacant'], name).not.toContain(p.key);
    // Longer ones would be pressed too narrow for their sign, see src/render/signs.ts.
    expect(name.length, name).toBeLessThanOrEqual(32);
  }
});

test('the map holds kinds and places, but no names, and stays small', () => {
  expect(source.notice).toMatch(/OpenStreetMap \(\d{4}-\d\d-\d\d\)/);
  for (const q of source.shops) expect([typeof q[0], typeof q[3], typeof q[4], q.length]).toEqual(['number', 'number', 'number', 6]);
  const size = sheets.flatMap((s) => s.blocks).reduce((sum, b) => sum + (b.shops ? JSON.stringify(b.shops).length : 0), 0);
  expect(size).toBeLessThan(16000);
});

test('a bookshop is a bookshop, and what is no shop is none', () => {
  expect(kindOf({ shop: 'books' })).toBe('books');
  expect(kindOf({ amenity: 'restaurant', cuisine: 'italian;pizza' })).toBe('trattoria');
  expect(kindOf({ amenity: 'restaurant', cuisine: 'pizza;salad' })).toBe('pizzeria');
  expect(kindOf({ amenity: 'fast_food', cuisine: 'sicilian' })).toBe('bakery');
  expect(kindOf({ shop: 'something_new' })).toBe('shop');
  expect(typeof kindOf({ shop: 'car_repair' })).toBe('object');
  expect(tagOf({ amenity: 'bench' })).toBeNull();
  expect(tagOf({ shop: 'no' })).toBeNull();
});
