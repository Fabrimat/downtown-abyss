/** Real cities open by their name, and their maps come only then. */
import { readFileSync, readdirSync } from 'node:fs';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Maps } from '../src/cities/maps';
import { realCityOf } from '../src/cities/names';

describe('the name of a city', () => {
  test.each(['Messina', 'messina', 'MESSINA', '  Messina ', 'Messìna', 'Messine'])('%s is the real Messina', (name) => expect(realCityOf(name)).toBe('messina'));
  test.each(['Gent', 'GENT', 'gEnT', 'Ghent', 'Gand', 'gante', ' Gánd', 'Gent\t'])('%s is the real Gent', (name) => expect(realCityOf(name)).toBe('gent'));
  test.each(['', ' ', 'Messina 2', 'New Gent', 'Gent.', 'Gentle', 'Messi na', 'Messina Gent', 'Ganda', 'Regent', 'constructor'])('"%s" is made up like any other', (name) => expect(realCityOf(name)).toBeNull());
});

describe('the map of a real city', () => {
  afterEach(() => vi.unstubAllGlobals());

  const answer = (text: string, ok = true): object => ({ ok, text: () => Promise.resolve(text) });

  test('is fetched once, when it is asked for', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', (url: string) => {
      asked.push(url);
      return Promise.resolve(answer(readFileSync('src/cities/gent.json', 'utf8')));
    });
    const maps = new Maps();
    expect(maps.get('gent')).toBeNull();
    expect(asked).toEqual([]);
    // The title and a run may both want it.
    const [first, second] = await Promise.all([maps.load('gent'), maps.load('gent')]);
    expect(first).toMatchObject({ name: 'gent' });
    expect(second).toBe(first);
    await maps.load('gent');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('gent');
    expect(maps.get('gent')).not.toBeNull();
    expect(maps.get('messina')).toBeNull();
  });

  test('that does not come says why, and can be asked for again', async () => {
    const maps = new Maps();
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')));
    expect(await maps.load('messina')).toBe('lost');
    vi.stubGlobal('fetch', () => Promise.resolve(answer('', false)));
    expect(await maps.load('messina')).toBe('host');
    // Some hosts answer with their own page.
    vi.stubGlobal('fetch', () => Promise.resolve(answer('<!doctype html>')));
    expect(await maps.load('messina')).toBe('host');
    vi.stubGlobal('fetch', () => Promise.resolve(answer(readFileSync('src/cities/messina.json', 'utf8'))));
    expect(await maps.load('messina')).toMatchObject({ name: 'messina' });
  });

  test('is never part of the game itself', () => {
    const files = readdirSync('src', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts'));
    for (const f of files) for (const [from] of readFileSync(`src/${f}`, 'utf8').matchAll(/['"][^'"]*(messina|gent)\.json[^'"]*['"]/g)) expect(from, f).toMatch(/\.json\?url['"]$/);
  });
});
