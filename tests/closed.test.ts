/**
 * Faces are only drawn from their front. Whoever looks into an open model from below sees nothing,
 * or the inside of its far walls. Things tip over the edge and turn while they fall, so every model
 * is looked at from below and from the side, and what is seen first must be the front of a face.
 */
import { Vector3, type BufferAttribute, type BufferGeometry } from 'three';
import { expect, test } from 'vitest';
import { buildModel, carrier, craft, Geo } from '../src/render/geometry';
import { ARCH, type ArchKey } from '../src/sim/archetypes';

/** Cells along each side of the picture. */
const N = 72;
/** Share of a model that may look open. Thin branches have no ends, and cells at an edge can miss. */
const OPEN = 0.02;

/** From straight below, from four corners below, and from all four sides, a little from below. */
const VIEWS = [[0, 1, 0], [1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1], [1, 0.25, 0], [-1, 0.25, 0], [0, 0.25, 1], [0, 0.25, -1]].map(([x, y, z]) => new Vector3(x, y, z).normalize());

/** The largest share of the picture in which the back of a face is seen, and from where. */
function open(geometry: BufferGeometry): { share: number; view: number } {
  const pos = geometry.getAttribute('position') as BufferAttribute;
  const worst = { share: 0, view: 0 };
  VIEWS.forEach((way, view) => {
    const u = new Vector3().crossVectors(way, Math.abs(way.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0)).normalize();
    const v = new Vector3().crossVectors(way, u);
    const p = new Vector3();
    const at: [number, number, number][] = [];
    const lo = [Infinity, Infinity];
    const hi = [-Infinity, -Infinity];
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      const q: [number, number, number] = [p.dot(u), p.dot(v), p.dot(way)];
      at.push(q);
      for (const k of [0, 1] as const) {
        lo[k] = Math.min(lo[k]!, q[k]);
        hi[k] = Math.max(hi[k]!, q[k]);
      }
    }
    const cell = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!) / N;
    const depth = new Float64Array(N * N).fill(Infinity);
    const back = new Uint8Array(N * N);
    for (let t = 0; t < at.length; t += 3) {
      const [a, b, c] = [at[t]!, at[t + 1]!, at[t + 2]!].map(([x, y, z]) => [(x - lo[0]!) / cell, (y - lo[1]!) / cell, z] as const) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) < 1e-6) continue;
      const j1 = Math.min(N - 1, Math.floor(Math.max(a[1], b[1], c[1])));
      const i1 = Math.min(N - 1, Math.floor(Math.max(a[0], b[0], c[0])));
      for (let j = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))); j <= j1; j++) {
        for (let i = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))); i <= i1; i++) {
          const [x, y] = [i + 0.5, j + 0.5];
          const wb = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area;
          const wc = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
          if (wb < 0 || wc < 0 || wb + wc > 1) continue;
          const z = a[2] + (b[2] - a[2]) * wb + (c[2] - a[2]) * wc;
          const k = j * N + i;
          // Where two faces touch, the one that can be seen counts.
          const front = area < 0;
          if (z > depth[k]! + 1e-4 || (z > depth[k]! - 1e-4 && !front)) continue;
          depth[k] = z;
          back[k] = front ? 0 : 1;
        }
      }
    }
    const seen = depth.reduce((n, d) => n + (d < Infinity ? 1 : 0), 0);
    const share = back.reduce((n, b) => n + b, 0) / Math.max(1, seen);
    if (share > worst.share) Object.assign(worst, { share, view });
  });
  return worst;
}

const MODELS: [string, () => BufferGeometry][] = [
  ...(Object.keys(ARCH) as ArchKey[]).map((key): [string, () => BufferGeometry] => [key, () => buildModel(key).geometry]),
  ['helicopter', () => craft(new Geo(), 0).build()],
  ['carrier', () => carrier(new Geo(), 0).build()],
];

test('a box without its underside is found, and a whole one is not', () => {
  const whole = new Geo().box(0, 0, 0, 1, 1, 1, 0xffffff).build();
  expect(open(whole).share).toBe(0);
  const cut = whole.clone();
  const p = Float32Array.from(whole.getAttribute('position').array);
  // Every face that lies on the ground shrinks to nothing.
  for (let t = 0; t < p.length; t += 9) if (p[t + 1] === 0 && p[t + 4] === 0 && p[t + 7] === 0) p.fill(0, t, t + 9);
  cut.setAttribute('position', whole.getAttribute('position').clone());
  (cut.getAttribute('position') as BufferAttribute).copyArray(p);
  expect(open(cut).share).toBeGreaterThan(0.9);
});

test('no model is open from below', () => {
  const bad = MODELS.map(([name, make]) => ({ name, ...open(make()) })).filter((m) => m.share > OPEN);
  bad.sort((a, b) => b.share - a.share);
  if (process.env['REPORT']) console.log(bad.map((m) => `${m.name} ${(m.share * 100).toFixed(1)} % view ${m.view}`).join('\n'));
  expect(bad.map((m) => m.name)).toEqual([]);
});

test('undersides cost few triangles', () => {
  // Those that look straight down. Phones draw thousands of these models at once.
  const count = MODELS.map(([name, make]) => {
    const n = make().getAttribute('normal') as BufferAttribute;
    let down = 0;
    for (let i = 0; i < n.count; i += 3) if (n.getY(i) < -0.999) down++;
    return { name, all: n.count / 3, down };
  });
  const [all, down] = [count.reduce((s, m) => s + m.all, 0), count.reduce((s, m) => s + m.down, 0)];
  if (process.env['REPORT']) console.log(`${down} of ${all}: ${count.sort((a, b) => b.down / b.all - a.down / a.all).slice(0, 25).map((m) => `${m.name} ${m.down}/${m.all}`).join(', ')}`);
  expect(down / all).toBeLessThan(0.15);
});
