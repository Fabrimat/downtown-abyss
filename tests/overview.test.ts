/** Draws large overviews of the plan. Only runs when asked: OVERVIEW=1 npx vitest run tests/overview.test.ts */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { Area } from '../src/sim/plan/face';
import { Plan } from '../src/sim/plan/plan';

const FILL: Record<Area, string> = {
  water: '#4aa3b5',
  suburbs: '#cfe0a8',
  oldtown: '#eab98a',
  park: '#7fb865',
  downtown: '#b9bfd6',
  harbour: '#d9cbb0',
  industrial: '#c3b1a0',
  village: '#f0dca0',
  fields: '#e6dc92',
  forest: '#5f9a5c',
  meadow: '#b2d08a',
  mountain: '#8a8f7a',
  shore: '#f0e6c4',
  beach: '#ffd23f',
  fishing: '#e0562f',
  food: '#ff2f6d',
  camping: '#1fd07a',
  power: '#e8b800',
  wind: '#00c8a0',
  solar: '#1f4fff',
  landfill: '#8a6a3c',
  site: '#ff8a1f',
  hospital: '#ff4f4f',
  precinct: '#2f5fd0',
  firestation: '#c21f1f',
  prison: '#4a4a52',
  school: '#ffa8d8',
  sports: '#2fe04a',
  cemetery: '#5a7a6a',
  airfield: '#7ad0ff',
  walled: '#a0522d',
  alpine: '#7a4fd0',
  yule: '#e01fa0',
  dam: '#00ffe0',
  funfair: '#ff00c8',
  launch: '#101010',
  mall: '#ff7a00',
  bureau: '#1a2cff',
  branch: '#8a96ff',
  stadium: '#101010',
  zoo: '#202020',
};

const SEEDS = (process.env.SEEDS ?? '1,2,3,4').split(',').map(Number);
const N = Number(process.env.SPAN ?? 3);

test.runIf(process.env.OVERVIEW)('overview', () => {
  mkdirSync('shots', { recursive: true });
  const parts: string[] = [];
  for (const seed of SEEDS) {
    const plan = new Plan(seed, true);
    const out: string[] = [];
    let worst = 0;
    let total = 0;
    let count = 0;
    const failed: string[] = [];
    const rivers: string[] = [];
    const roads: string[] = [];
    const rails: string[] = [];
    const line = (p: number[]): string => {
      let d = '';
      for (let k = 0; k < p.length; k += 2) d += `${k ? 'L' : 'M'}${p[k]!.toFixed(0)} ${p[k + 1]!.toFixed(0)}`;
      return d;
    };
    for (let j = -N; j < N + 1; j++) {
      for (let i = -N; i < N + 1; i++) {
        const t = performance.now();
        const f = plan.face(i, j);
        const ms = performance.now() - t;
        worst = Math.max(worst, ms);
        total += ms;
        count++;
        for (const e of f.failed) failed.push(`${i},${j} ${e}`);
        for (const b of f.net.blocks) out.push(`<path d="${line(b.pts)}Z" fill="${FILL[f.area.get(b.id) ?? 'fields']}"/>`);
        const seen = new Set(f.net.lines);
        for (const b of f.net.blocks) for (const s of b.ring) seen.add(s.line);
        for (const l of seen) {
          if (l.kind === 'river') rivers.push(`<path d="${line(l.pts)}" stroke="#4aa3b5" stroke-width="${l.half * 2}"/>`);
          else if (l.kind === 'rail') rails.push(`<path d="${line(l.pts)}" stroke="#333" stroke-width="9"/><path d="${line(l.pts)}" stroke="#fff" stroke-width="4" stroke-dasharray="14 14"/>`);
          else if (l.kind === 'edge') roads.push(`<path d="${line(l.pts)}" stroke="#0002" stroke-width="3"/>`);
          else if (l.half > 0) roads.push(`<path d="${line(l.pts)}" stroke="${l.kind === 'link' ? '#fff' : '#fffd'}" stroke-width="${l.half * 2 + (l.kind === 'link' ? 4 : 1)}"/>`);
        }
      }
    }
    console.log(`seed ${seed}: ${(total / count).toFixed(1)} ms per face, worst ${worst.toFixed(1)}; failed ${failed.length}: ${failed.slice(0, 14).join('; ')}`);
    const c = plan.macro.centre(0, 0);
    const h = Number(process.env.HALF ?? (N + 0.2) * 960);
    c[0] += Number(process.env.DX ?? 0);
    c[1] += Number(process.env.DZ ?? 0);
    parts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${c[0] - h} ${c[1] - h} ${h * 2} ${h * 2}" width="1400" height="1400"><rect x="-1e5" y="-1e5" width="2e5" height="2e5" fill="#888"/>${out.join('')}<g fill="none" stroke-linecap="round" stroke-linejoin="round">${rivers.join('')}${roads.join('')}${rails.join('')}</g><circle cx="${c[0]}" cy="${c[1]}" r="25" fill="#c0f"/></svg>`,
    );
  }
  writeFileSync('shots/overview.html', `<body style="margin:0;display:grid;grid-template-columns:1400px 1400px;gap:8px;background:#222">${parts.join('')}</body>`);
  expect(parts.length).toBe(SEEDS.length);
});
