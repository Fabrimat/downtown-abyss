/**
 * Divides the unit tests among several machines by the time that their files take, see `tests/times.json`.
 * Vitest asks this when it runs with `--shard=2/5`. It hands over all files and gets one part back, the same on
 * every machine, so none is left out and none runs twice. New times come from the logs of a run:
 *
 *   node scripts/parts.ts --units tests/times.json *.txt
 */
import { readFileSync } from 'node:fs';
import type { TestSequencer, TestSpecification, Vitest } from 'vitest/node';
import { divide, secondsOf, type Times } from './parts.ts';

/** From the path of a test file to its name in the list of times. */
export const nameOf = (path: string): string => path.replaceAll('\\', '/').replace(/^.*\/tests\//, '');

export class ByTime implements TestSequencer {
  private readonly ctx: Vitest;
  private readonly times: Times;

  constructor(ctx: Vitest) {
    this.ctx = ctx;
    this.times = JSON.parse(readFileSync(new URL('../tests/times.json', import.meta.url), 'utf8')) as Times;
  }

  shard(files: TestSpecification[]): TestSpecification[] {
    const { shard } = this.ctx.config;
    if (!shard) return files;
    const mine = new Set(divide(files.map((f) => nameOf(f.moduleId)), shard.count, this.times)[shard.index - 1]);
    return files.filter((f) => mine.has(nameOf(f.moduleId)));
  }

  /** The longest first, so that no long one is left for the end, where it would run alone. */
  sort(files: TestSpecification[]): TestSpecification[] {
    const s = (f: TestSpecification): number => secondsOf(nameOf(f.moduleId), this.times);
    return [...files].sort((a, b) => s(b) - s(a));
  }
}
