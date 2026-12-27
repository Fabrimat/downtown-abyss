/** Draws the first harbour of some cities from above. Only runs when asked: PORTVIEW=1 SEEDS=1,2 npx vitest run tests/portview.test.ts */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { AFLOAT } from '../src/sim/archetypes';
import { CH, WATER } from '../src/sim/terrain';
import { World } from '../src/sim/world';

const SEEDS = (process.env.SEEDS ?? '1,2').split(',').map(Number);
const HALF = Number(process.env.HALF ?? 340);

test.runIf(process.env.PORTVIEW)('harbours from above', { timeout: 120_000 }, () => {
  mkdirSync('shots', { recursive: true });
  const parts: string[] = [];
  for (const seed of SEEDS) {
    const { cutter, land } = new World(seed);
    const c = cutter.plan.macro.centre(0, 0);
    const q = cutter.plan.macro.quay(c[0], c[1]);
    if (!q) continue;
    // Out to sea is up.
    const mx = q.x + q.vx * 80;
    const mz = q.z + q.vz * 80;
    const out: string[] = [];
    const ground: string[] = [];
    const n = Math.ceil((HALF * 1.45) / CH);
    const count = new Map<string, number>();
    const put = (x: number, z: number): [number, number] => [(x - mx) * q.ux + (z - mz) * q.uz, -((x - mx) * q.vx + (z - mz) * q.vz)];
    for (let i = -n; i <= n; i++) {
      for (let j = -n; j <= n; j++) {
        const t = cutter.cut(Math.floor(mx / CH) + i, Math.floor(mz / CH) + j);
        const p = t.polys;
        for (let k = 0; k < p.length; k += 5 + p[k]! * 2) {
          let d = '';
          for (let m = 0; m < p[k]!; m++) {
            const [a, b] = put(t.cx * CH + p[k + 5 + m * 2]!, t.cz * CH + p[k + 6 + m * 2]!);
            d += `${m ? 'L' : 'M'}${a.toFixed(1)} ${b.toFixed(1)}`;
          }
          ground.push(`<path d="${d}Z" fill="#${p[k + 3]!.toString(16).padStart(6, '0')}"/>`);
        }
        for (const it of t.items) {
          const [a, b] = put(it.x, it.z);
          if (Math.abs(a) > HALF || Math.abs(b) > HALF) continue;
          count.set(it.arch.key, (count.get(it.arch.key) ?? 0) + 1);
          const [fa, fb] = [Math.sin(it.yaw) * q.ux + Math.cos(it.yaw) * q.uz, -(Math.sin(it.yaw) * q.vx + Math.cos(it.yaw) * q.vz)];
          const turn = (Math.atan2(fa, -fb) * 180) / Math.PI;
          const w = it.arch.w * it.sx;
          const d = it.arch.d * it.sz;
          const wet = AFLOAT.has(it.arch.key);
          const bad = wet && land.ground(it.x, it.z) > WATER;
          out.push(`<g transform="translate(${a.toFixed(1)} ${b.toFixed(1)}) rotate(${turn.toFixed(0)})"><rect x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" fill="#${it.tint.toString(16).padStart(6, '0')}" stroke="${bad ? '#f0f' : '#222'}" stroke-width="0.4"/>${w * d > 20 ? `<text font-size="2.6" text-anchor="middle">${it.arch.key}</text>` : ''}</g>`);
        }
      }
    }
    console.log(seed, [...count].filter(([k]) => /gantry|stacker|mole|house|beacon|hall|span|master|yacht|pontoon|lift|frei|ferry|trawl|tug|barge|cradle|nets|netrack|contain|crane|boll|net|fish/.test(k)).map(([k, v]) => `${k} ${v}`).join(', '));
    parts.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-HALF} ${-HALF} ${HALF * 2} ${HALF * 2}" width="1500" height="1500"><rect x="-999" y="-999" width="2999" height="2999" fill="#5fb0c4"/>${ground.join('')}${out.join('')}</svg>`);
  }
  writeFileSync('shots/ports.html', `<body style="margin:0;display:grid;grid-template-columns:1500px 1500px;gap:8px;background:#222">${parts.join('')}</body>`);
  expect(parts.length).toBe(SEEDS.length);
});
