/** The drawings on a sheet of the museum: what stands beside a thing, and which number is written on it. */
import { afterEach, describe, expect, test } from 'vitest';
import { speak } from '../src/lang';
import { PIECES } from '../src/museum';
import { SIDE } from '../src/render/exhibit';
import { ARCH } from '../src/sim/archetypes';
import { beside, figures } from '../src/ui/labels';
import { GROUND, ROOM } from '../src/ui/pictures';

const largest = (key: (typeof PIECES)[number]['key']): number => Math.max(ARCH[key].w, ARCH[key].h, ARCH[key].d);

describe('beside a thing', () => {
  test('stands something else that everybody knows', () => {
    expect(PIECES.filter((p) => beside(p) === p.key).map((p) => p.key)).toEqual([]);
    expect(new Set(PIECES.map(beside))).toEqual(new Set(['cone', 'person', 'car', 'bus', 'lighthouse']));
  });

  test('stands something of a size that can be compared', () => {
    // A stone beside a lighthouse would be a dot.
    const far = PIECES.filter((p) => largest(beside(p)) / largest(p.key) > 12 || largest(p.key) / largest(beside(p)) > 12);
    expect(far.map((p) => p.key)).toEqual([]);
  });

  test('the page and the picture agree on how much is around a thing', () => {
    expect([ROOM, GROUND]).toEqual([SIDE.room, SIDE.ground]);
  });
});

describe('the number on an arrow', () => {
  afterEach(() => speak('en'));

  test.each([
    ['en', 1.8, ['1', '.', '8', 'm']],
    ['it', 1.8, ['1', ',', '8', 'm']],
    ['en', 9.94, ['9', '.', '9', 'm']],
    // Nobody needs a tenth of something so large, and 19.0 looks like 190.
    ['en', 9.96, ['10', '', '', 'm']],
    ['it', 19, ['19', '', '', 'm']],
  ] as const)('in %s, %d metres', async (lang, n, parts) => {
    await speak(lang);
    expect(figures(n)).toEqual(parts);
  });

  test('can be read for every thing', () => {
    for (const { key } of PIECES) for (const n of [ARCH[key].h, Math.max(ARCH[key].w, ARCH[key].d)]) expect(figures(n), key).toHaveLength(4);
  });
});
