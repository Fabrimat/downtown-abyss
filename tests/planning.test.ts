/**
 * Compare all blocks across two checkouts with the same maps and this test file.
 * Before: RECORD_PLAN=/tmp/blocks npm test -- tests/planning.test.ts
 * After: CHECK_PLAN=/tmp/blocks npm test -- tests/planning.test.ts
 * PLAN_TIMES=1 alone prints the slowest generator steps without writing files.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { ARCH } from '../src/sim/archetypes';
import { Cutter } from '../src/sim/plan/chunk';
import type { Filled, Item } from '../src/sim/plan/fill';
import { settleIn } from '../src/sim/plan/folk';
import { RealPlan } from '../src/sim/plan/real';
import { everything, gent, messina, parts } from './cities';

const record = process.env['RECORD_PLAN'];
const check = process.env['CHECK_PLAN'];

test.skipIf(record)('a large crowd is placed over several steps', () => {
  const people: Item[] = Array.from({ length: 600 }, (_, i) => ({ arch: ARCH.person, x: i * 4, z: 0, yaw: 0, sx: 1, sy: 1, sz: 1, tint: 0xffffff }));
  const work = settleIn(people, 'park', 7);
  let waiting = people.length;
  for (;;) {
    const { done } = work.next();
    const left = people.filter((p) => !p.folk).length;
    // At most three people in a group.
    expect(waiting - left).toBeLessThanOrEqual(72);
    if (done) break;
    expect(left).toBeLessThan(waiting);
    waiting = left;
  }
  expect(people.every((p) => p.folk)).toBe(true);
});

/** Drives point back into the street graph. Keep references by their stable IDs. */
function digest(block: Filled): string {
  const text = JSON.stringify(block, (key, value: unknown) => {
    if (key === 'line' && typeof value === 'object' && value) return (value as { id: number }).id;
    if (key === 'arch') return (value as Item['arch']).key;
    return value;
  });
  return createHash('sha256').update(text).digest('hex');
}

for (const map of [gent, messina]) test.runIf(record || check || process.env['PLAN_TIMES'])(`planning steps of ${map.name}`, { timeout: 120_000 }, () => {
  const plan = new RealPlan(map, 7, false, map === messina ? parts() : undefined);
  const c = new Cutter(plan, plan.land());
  const blocks = everything(plan).net.blocks.sort((a, b) => a.id - b.id);
  const hashes: Record<string, string> = {};
  const times: { ms: number; block: number; step: number; last: boolean }[] = [];
  for (const b of blocks) {
    // Use the same obstacles and bus stops as Cutter.advance. Time only the work between yields.
    const work = c['begin'](b, b.given!, plan.areaOf(b)).work;
    let step = 0;
    for (;;) {
      const t = performance.now();
      const r = work.next();
      const ms = performance.now() - t;
      if (ms > 1 || !times.length) times.push({ ms: +ms.toFixed(2), block: b.id, step, last: !!r.done });
      if (r.done) {
        hashes[b.id] = digest(r.value);
        break;
      }
      step++;
    }
  }
  console.log(map.name, blocks.length, times.sort((a, b) => b.ms - a.ms).slice(0, 5));
  if (record) writeFileSync(`${record}-${map.name}.json`, JSON.stringify(hashes));
  if (check) expect(hashes).toEqual(JSON.parse(readFileSync(`${check}-${map.name}.json`, 'utf8')));
});
