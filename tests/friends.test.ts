/** Playing with a friend, seen from the page: its words, its address, and that other builds know nothing of it. */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { build, type Rolldown } from 'vite';
import { DOOR } from '../src/coop/door-words';
import { account, passFor } from '../src/coop/who';
import { WORDS } from '../src/coop/words';

const ADDRESS = 'https://sessions.example';

afterEach(() => vi.unstubAllEnvs());

test('every language has all words, with the same places for names and numbers', () => {
  const holes = (text: string): string[] => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const all of [WORDS, DOOR]) {
    const en: Record<string, string> = all.en;
    for (const [lang, words] of Object.entries<Record<string, string>>(all)) {
      for (const [key, text] of Object.entries(words)) {
        expect(text, `${lang}.${key}`).not.toBe('');
        expect(text, `${lang}.${key}`).not.toMatch(/[\u2014\u2019]/);
        expect(holes(text), `${lang}.${key}`).toEqual(holes(en[key]!));
      }
    }
  }
});

test('nobody is kept out because an account does not answer', async () => {
  expect(await passFor('')).toBeNull();
  account.pass = async (code) => ({ ticket: `a.${code}`, name: 'Ada' });
  expect(await passFor('ABC234')).toEqual({ ticket: 'a.ABC234', name: 'Ada' });
  account.pass = () => Promise.reject(new Error('away'));
  expect(await passFor('')).toBeNull();
  account.pass = null;
});

/** All that a build is made of, as one text. */
async function built(address: string): Promise<string> {
  vi.stubEnv('SESSION_ADDRESS', address);
  const out = (await build({ logLevel: 'silent', build: { write: false } })) as Rolldown.RolldownOutput;
  return out.output.map((f) => `${f.fileName}\n${f.type === 'chunk' ? f.code : String(f.source)}`).join('\n');
}

describe('a build', () => {
  test('without an address has no trace of it', async () => {
    const all = await built('');
    for (const trace of ['#play', 'Play with a friend', 'WebSocket', 'downtown-abyss visit', 'With a friend', 'friend-code', 'team-signs']) expect(all.includes(trace), trace).toBe(false);
  }, 180_000);

  test('with one asks there', async () => {
    const all = await built(ADDRESS);
    for (const trace of [ADDRESS, 'Play with a friend', 'WebSocket']) expect(all.includes(trace), trace).toBe(true);
  }, 180_000);

  test('takes no address with anything behind it', async () => {
    await expect(built(`${ADDRESS}/session`)).rejects.toThrow('SESSION_ADDRESS');
    await expect(built('http://sessions.example')).rejects.toThrow('SESSION_ADDRESS');
  });
});
