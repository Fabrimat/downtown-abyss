/**
 * Two faces of different colours in the same plane, or nearly so, fight for every pixel while the camera moves.
 * This finds them in all models, as far as they can be seen from above, also with the foundation that things have
 * on a slope, and between the foot of a model and the ground. FLUSH=<file> writes a list instead of failing.
 */
import { appendFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { LAYER } from '../src/render/drape';
import { KIT } from '../src/render/geometry';
import { depthStep } from '../src/render/materials';
import { AFLOAT, ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import { HOLD, dropOf } from '../src/sim/folk';
import { SNACKS } from '../src/sim/food';
import { LAYERS } from '../src/sim/plan/ground';
import { blur, clash, face, facesOf, seen, type Tri } from './planes';

const REPORT = process.env['FLUSH'];
/**
 * Closer than this along their normal, in metres, is too close: two steps of a depth buffer with 16 bits in the
 * middle of the picture, from as far as the camera stands in the first minutes, and a little more.
 */
const APART = 0.019;
/** Overlaps smaller than this, in square metres, are only a corner. */
const PATCH = 0.004;
/** Metres from the camera to the hole: at the start, and the most there is. See lens.ts. */
const [START, MOST] = [34, 270];

// Drawn as figures, not with these models.
const DRAWN = ARCHETYPES.filter((a) => a.cat !== 'people');

test('the limits fit the depth buffer', () => {
  expect(2 * blur(START, START, 16)).toBeLessThan(APART);
  // With 24 bits even the largest hole leaves a lot of room, in the far corners too.
  expect(4 * blur(MOST, MOST * 1.7, 24)).toBeLessThan(APART / 5);
  // Layers of the ground: the step between them is more than a buffer can blur, at any distance.
  for (const bits of [16, 24]) expect(depthStep(bits) / 2).toBeGreaterThan(2 / 2 ** bits);
});

/** Pairs of faces too close to each other, one line for each plane. */
const kitOf = (t: Tri): number => Math.floor((Number(t.paint.split(",").pop()) + 0.5) / KIT);

/** Only one kit is shown at a time, see Geo.kit. */
function pairs(key: string, model: readonly Tri[]): Set<string> {
  return new Set([...new Set([0, ...model.map(kitOf)])].flatMap((k) => [...shown(key, model.filter((t) => kitOf(t) === 0 || kitOf(t) === k))]));
}

function shown(key: string, all: readonly Tri[]): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < all.length; i++) {
    const a = all[i]!;
    if (a.n[1] < -0.1) continue;
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j]!;
      if (a.paint === b.paint) continue;
      const c = clash(a, b, APART, PATCH);
      if (!c || !seen(c.at, a.n, all)) continue;
      const k = [0, 1, 2].reduce((m, q) => (Math.abs(a.n[q]!) > Math.abs(a.n[m]!) ? q : m), 0);
      out.add(`${key}: ${Math.round(c.apart * 1000)} mm apart, facing ${a.n[k]! < 0 ? '-' : '+'}${'xyz'[k]} at ${c.at[k]!.toFixed(2)}`);
    }
  }
  return out;
}

function check(found: readonly string[]): void {
  if (REPORT) appendFileSync(REPORT, found.map((f) => f + '\n').join(''));
  else expect(found).toEqual([]);
}

test('no model has two faces in one plane', { timeout: 120_000 }, () => {
  check(DRAWN.flatMap(({ key }) => [...pairs(key, facesOf(key))]));
});

test('no foundation brings two faces into one plane', { timeout: 120_000 }, () => {
  // On a slope the lowest corners go down, see PLINTH in materials.ts, and whatever is narrower above leans over.
  check(
    DRAWN.filter((a) => a.upright).flatMap(({ key }) => {
      const flat = facesOf(key);
      const known = pairs(key, flat);
      const stretched = flat.map((t) => face(t.p.map(([x, y, z]) => [x, y < 0.01 ? y - 3 : y, z]) as Tri['p'], t.paint, t.tinted));
      return [...pairs(key, stretched)].filter((s) => !known.has(s)).map((s) => `${s}, on a slope`);
    }),
  );
});

/**
 * The soft patches lie on top of all layers of the ground, and a little nearer to the camera than that: see
 * `decalMaterial`. What is lower than all of this is always under them, what is higher always on top.
 */
const PATCHES = LAYERS * LAYER;
/** Drawn as figures too: what people drop. */
const DROPPED: readonly ArchKey[] = ['phone', 'cup', 'paper', 'tool', 'shopping', 'parcel', 'suitcase', 'placard', 'drum', ...SNACKS.map((s) => dropOf(HOLD[s])!)];

test('nothing flat lies in one plane with the soft patches', () => {
  check(
    DRAWN.filter((a) => !AFLOAT.has(a.key) && !DROPPED.includes(a.key)).flatMap(({ key }) => {
      const all = facesOf(key);
      const out = new Set<string>();
      for (const t of all) {
        // A ramp only crosses them in a line.
        if (t.n[1] < 0.9999) continue;
        const high = Math.max(...t.p.map((p) => p[1]));
        const low = Math.min(...t.p.map((p) => p[1]));
        if (high < PATCHES - APART || low > PATCHES + 2 * APART) continue;
        const c = clash(t, t, 1, PATCH);
        if (c && seen(c.at, t.n, all)) out.add(`${key}: flat at ${low.toFixed(3)}`);
      }
      return [...out];
    }),
  );
});
