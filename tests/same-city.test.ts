/**
 * A run of world 61 goes on in world 76 (src/kept.ts). That is only right while both build the same
 * streets and put the same things, in the same order, into every chunk closer than 4 km to the start.
 * The numbers in same-city.json were written down by world 61 itself, with this file:
 *   RECORD_CITY=1 npx vitest run tests/same-city.test.ts
 * prints them as one line. When they were written, the seeds 2, 3 and 1234 matched as well; three
 * stay here, because one city takes minutes. Real cities are not among them: they did change, and
 * no run in one is ever kept.
 * The wide look takes six minutes, too long for every check. It runs with
 *   CITY_WIDE=1 npx vitest run tests/same-city.test.ts
 * and on 31 December 2026 it showed that all chunks closer than 4 km are alike in the three cities
 * above. Without it one of them is sampled, the one whose offices moved: all chunks around the start
 * and every sixth one out to 2.5 km.
 * All this holds for the public game only. A preview with a number of its own skips it.
 * When WORLD goes up again, this file and its numbers go, together with the rule in src/kept.ts.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { afterAll, expect, test } from 'vitest';
import { WORLD } from '../src/save';
import { Cutter } from '../src/sim/plan/chunk';
import type { Item } from '../src/sim/plan/fill';
import { Plan } from '../src/sim/plan/plan';
import { dress } from '../src/sim/seasonal';
import { CH } from '../src/sim/terrain';

const record = process.env['RECORD_CITY'];
const known = record ? {} : (JSON.parse(readFileSync(new URL('./same-city.json', import.meta.url), 'utf8')) as Record<string, string>);
const found: Record<string, string> = {};

/** Metres from the start: what src/kept.ts keeps the taken things of. */
const NEAR = 4000;
const wide = !!process.env['CITY_WIDE'];
/** The sample ends earlier: what takes the time is planning the regions, not cutting their chunks. */
const looked = (cx: number, cz: number): boolean => {
  const d = Math.hypot(cx, cz) * CH;
  return wide || d < 500 || (d < 2500 && cx % 6 === 0 && cz % 6 === 0);
};

const CITIES: Record<string, () => Plan> = {
  'seed 1': () => new Plan(1),
  // Its offices stand elsewhere than in world 60.
  'seed 11': () => new Plan(11),
  'seed 98765 at Christmas': () => new Plan(98765, true),
};

/** Things point back into the street graph, which has numbers for everything. */
const plain = (key: string, value: unknown): unknown => {
  if ((key === 'line' || key === 'node') && typeof value === 'object' && value) return (value as { id: number }).id;
  if (key === 'arch') return (value as Item['arch']).key;
  // The masts and poles of the trams have been painted green since. A colour moves nothing that a run keeps.
  const item = value as Partial<Item> | null;
  if (item?.tint === 0x3f6b62 && (item.arch?.key === 'trammast' || item.arch?.key === 'wirepole')) return { ...item, tint: 0xffffff };
  return value;
};

afterAll(() => {
  if (record) console.log(`CITY ${JSON.stringify(found)}`);
});

for (const [name, make] of Object.entries(CITIES)) {
  test.runIf(record || ((WORLD as number) === 76 &&(wide || name === 'seed 11')))(`public line: world 76 builds the town of world 61, ${name}`, () => {
    const plan = make();
    const land = plan.land();
    const cutter = new Cutter(plan, land);
    const hash = createHash('sha256');
    const n = Math.ceil(NEAR / CH);
    for (let cz = -n; cz <= n; cz++) {
      for (let cx = -n; cx <= n; cx++) {
        if (Math.hypot(cx, cz) * CH >= NEAR || !looked(cx, cz)) continue;
        const tile = cutter.cut(cx, cz);
        const x = (cx + 0.5) * CH;
        const z = (cz + 0.5) * CH;
        hash.update(JSON.stringify([tile, dress(tile, cutter, 'summer'), land.ground(x, z)], plain));
      }
    }
    const key = wide ? name : `${name}, sampled`;
    found[key] = hash.digest('hex');
    if (!record) expect(found[key]).toBe(known[key]);
  }, 600_000);
}
