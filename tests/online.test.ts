/** The online part: there is none without an address, and with one it keeps to itself what it knows. */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { build, type Rolldown } from 'vite';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { LANGS } from '../src/lang';
import { Client, SESSION_KEY, TRY_KEY, returned } from '../src/online/client';
import { NEXT_KEY, RANKED_KEY } from '../src/online/ranked';
import { ASIDE_KEY, PLAN_KEY, SYNC_KEY } from '../src/online/saves';
import { WORDS } from '../src/online/words';
import type { Shelf } from '../src/shelf';
import { GLYPHS } from '../src/ui/lettering';

const BASE = 'https://online.example';
const HOME = 'https://game.example/play/';

interface Asked {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  init: RequestInit;
}

/** A service that answers what it is told to, and a shelf in memory. */
function setUp(answer: (path: string) => Response | Promise<Response>, room = true) {
  const kept = new Map<string, string>();
  const shelf: Shelf = {
    read: (key) => kept.get(key) ?? null,
    write: (key, text) => room && !!kept.set(key, text),
    remove: (key) => void kept.delete(key),
  };
  const asked: Asked[] = [];
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, method: init.method!, headers: init.headers as Record<string, string>, body: init.body ? JSON.parse(init.body as string) : null, init });
    return answer(url.slice(BASE.length));
  });
  let now = 1_800_000_000_000;
  return { kept, shelf, asked, client: new Client(BASE, shelf, () => now), later: (ms: number) => (now += ms) };
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
const ME = { id: 'p1', createdAt: '2026-12-29T10:00:00.000Z', identities: [] };
const SIGNED_IN = { session: 'secret-token', expiresAt: '2027-03-29T10:00:00.000Z', isNew: true, me: ME, mergeToken: null };
const away = (): never => {
  throw new TypeError('no connection');
};
const signedIn = (kept: Map<string, string>): void => void kept.set(SESSION_KEY, JSON.stringify({ session: 'secret-token', since: '2026-12-29', test: true, id: 'p1' }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('signing in', () => {
  test('leaves with a challenge, and comes back with what fits to it', async () => {
    const { client, kept, asked } = setUp(() => json(SIGNED_IN));
    const to = new URL((await client.leave(HOME, true))!);
    expect(to.origin + to.pathname).toBe(`${BASE}/v1/auth/google`);
    expect(to.searchParams.get('return')).toBe(HOME);
    const { verifier } = JSON.parse(kept.get(TRY_KEY)!) as { verifier: string };
    expect(verifier).toMatch(/^[\w-]{43,128}$/);
    expect(to.searchParams.get('challenge')).toBe(createHash('sha256').update(verifier).digest('base64url'));
    expect(to.href).not.toContain(verifier);
    expect(asked).toEqual([]);

    expect(await client.finish({ code: 'c0de' })).toBe('in');
    expect(asked.map(({ url, method, body }) => ({ url, method, body }))).toEqual([{ url: `${BASE}/v1/auth/finish`, method: 'POST', body: { code: 'c0de', verifier } }]);
    expect(client.player).toEqual({ since: '2026-12-29', test: true });
    expect([...kept.keys()]).toEqual([SESSION_KEY]);
  });

  test('needs what this browser has kept, and not for longer than ten minutes', async () => {
    const { client, asked, later, kept } = setUp(() => json(SIGNED_IN));
    // A link that somebody else has made.
    expect(await client.finish({ code: 'c0de' })).toBe('late');
    await client.leave(HOME, false);
    later(10 * 60_000 + 1);
    expect(await client.finish({ code: 'c0de' })).toBe('late');
    expect(asked).toEqual([]);
    expect(kept.size).toBe(0);
  });

  test('says how it went when it did not work', async () => {
    const { client, kept } = setUp((path) => json({ error: { code: 'bad_code' } }, path ? 400 : 200));
    await client.leave(HOME, false);
    expect(await client.finish({ error: 'cancelled' })).toBe('cancelled');
    await client.leave(HOME, false);
    expect(await client.finish({ error: 'something' })).toBe('failed');
    await client.leave(HOME, false);
    expect(await client.finish({ code: 'old' })).toBe('failed');
    expect(kept.size).toBe(0);
    expect(client.player).toBeNull();
  });

  test('does not begin where nothing can be kept', async () => {
    const { client } = setUp(() => json({}), false);
    expect(await client.leave(HOME, false)).toBeNull();
  });

  test('finds what stands behind the # of the address, and nothing else', () => {
    expect(returned('#signin=a_b-c')).toEqual({ code: 'a_b-c' });
    expect(returned('#signin-error=cancelled')).toEqual({ error: 'cancelled' });
    for (const hash of ['', '#', '#signin=', '#map']) expect(returned(hash)).toBeNull();
  });
});

describe('the session', () => {
  test('is only sent in a header, without cookies, and never stored by the browser', async () => {
    const { client, kept, asked } = setUp((path) => (path === '/v1/me' ? json(ME) : new Response(null, { status: 204 })));
    signedIn(kept);
    expect(await client.check()).toBe('in');
    expect(await client.signOut()).toBe(true);
    signedIn(kept);
    expect(await client.removal()()).toBe('gone');
    expect(asked.map((a) => [a.method, a.url, a.body])).toEqual([
      ['GET', `${BASE}/v1/me`, null],
      ['POST', `${BASE}/v1/auth/sign-out`, null],
      ['POST', `${BASE}/v1/me/delete`, { confirm: 'delete', id: 'p1' }],
    ]);
    for (const { headers, url, init } of asked) {
      expect(headers['authorization']).toBe('Bearer secret-token');
      expect(url).not.toContain('secret-token');
      expect(init).toMatchObject({ credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer', redirect: 'error' });
    }
    expect(kept.size).toBe(0);
  });

  test('stays when only the service is away, and goes when it has ended', async () => {
    let status = 0;
    const { client, kept } = setUp(() => (status ? json({}, status) : away()));
    signedIn(kept);
    expect(await client.check()).toBe('away');
    status = 503;
    expect(await client.check()).toBe('away');
    status = 429;
    expect(await client.check()).toBe('busy');
    expect(client.player).not.toBeNull();
    status = 401;
    expect(await client.check()).toBe('over');
    expect(client.player).toBeNull();
  });

  test('is gone here after signing out, also when nobody could be told', async () => {
    const { client, kept } = setUp(away);
    signedIn(kept);
    expect(await client.signOut()).toBe(false);
    expect(client.player).toBeNull();
  });

  test('stays as long as it is not sure that the account is deleted', async () => {
    const { client, kept } = setUp(away);
    signedIn(kept);
    expect(await client.removal()()).toBe('away');
    expect(client.player).not.toBeNull();
  });

  test('that took its place while somebody thought about deleting is not touched', async () => {
    const { client, kept, asked } = setUp(() => new Response(null, { status: 204 }));
    signedIn(kept);
    const removal = client.removal();
    kept.set(SESSION_KEY, JSON.stringify({ session: 'another', since: '', test: false }));
    expect(await removal()).toBe('over');
    expect(asked).toEqual([]);
    expect(client.player).not.toBeNull();
  });

  test('of another window is left alone', async () => {
    const { client, kept } = setUp(() => {
      kept.set(SESSION_KEY, JSON.stringify({ session: 'newer', since: '', test: false }));
      return json({}, 401);
    });
    signedIn(kept);
    expect(await client.check()).toBe('over');
    expect(client.player).toEqual({ since: '', test: false });
  });

  test('with damaged or foreign content is none', () => {
    const { client, kept } = setUp(away);
    for (const text of ['', '{', 'null', '[]', '{"session":7}']) {
      kept.set(SESSION_KEY, text);
      expect(client.player).toBeNull();
    }
  });
});

test('the service says whether one can sign in, and whether it is only a test', async () => {
  let body: unknown = { api: 1, signIn: ['google', 'play'], playClientId: 'fake', worlds: [41], keys: [] };
  const { client } = setUp(() => json(body));
  expect(await client.meta()).toEqual({ test: true, boards: true });
  body = { api: 1, signIn: ['google'], playClientId: '123' };
  expect(await client.meta()).toEqual({ test: false, boards: false });
  for (body of [{ signIn: ['other'] }, {}, null, 7]) expect(await client.meta()).toBe('no');
});

describe('the words', () => {
  test.each(LANGS)('%s are complete and clean', (lang) => {
    const words = WORDS[lang];
    expect(Object.keys(words)).toEqual(Object.keys(WORDS.en));
    for (const [key, text] of Object.entries(words)) {
      expect(text, key).toBe(text.trim().normalize('NFC'));
      expect(text, key).not.toMatch(/[\u2013\u2014\u2018\u2019\u201c\u201d]| {2}|^$/);
      expect(text.includes('{day}'), key).toBe(key === 'since');
    }
    for (const c of [words.title, words.remove_sure, words.profile, words.boards, words.day_city, words.open_city, words.report_sure].join('').toUpperCase().replace(/[\s?']/g, '')) expect(c in GLYPHS, c).toBe(true);
  });

  test('are all in use', () => {
    const code = ['index', 'profile', 'boards', 'progress'].map((file) => readFileSync(`src/online/${file}.ts`, 'utf8')).join('');
    const families = ['picture_', 'board_'].filter((start) => code.includes(`\`${start}$`));
    expect(Object.keys(WORDS.en).filter((key) => !families.some((start) => key.startsWith(start)) && !code.includes(`'${key}'`) && !code.includes(` ${key}:`) && !(key.endsWith('_note') && code.includes('_note`')))).toEqual([]);
  });
});

/** The whole game as it would be uploaded. */
async function built(address: string): Promise<Map<string, string>> {
  vi.stubEnv('ONLINE_ADDRESS', address);
  vi.stubEnv('NODE_ENV', 'production');
  const out = (await build({ logLevel: 'silent', build: { write: false } })) as Rolldown.RolldownOutput;
  return new Map(out.output.map((f) => [f.fileName, f.type === 'chunk' ? f.code : Buffer.from(f.source).toString()]));
}

describe('a build', () => {
  test('without an address has no trace of the online part', async () => {
    const files = await built('');
    expect(files.has('index.html')).toBe(true);
    for (const [name, text] of files) {
      expect(name).not.toMatch(/online/);
      for (const trace of [SESSION_KEY, TRY_KEY, RANKED_KEY, NEXT_KEY, SYNC_KEY, ASIDE_KEY, PLAN_KEY, '/v1/', 'signin', 'account-page', 'test-mark', WORDS.en.away, WORDS.it.away]) expect(text.includes(trace), `${trace} in ${name}`).toBe(false);
    }
  }, 180_000);

  test('with an address has it, in the offline copy as well', async () => {
    const files = await built(BASE);
    // Both come from the same page, but only the words are loaded later.
    expect([...files].some(([name, text]) => name.startsWith('assets/index-') && text.includes(BASE))).toBe(true);
    const parts = [...files.keys()].filter((name) => name.startsWith('assets/online-'));
    expect(parts.map((name) => name.split('.').pop()).sort()).toEqual(['css', 'js']);
    for (const part of parts) expect(files.get('sw.js')!.includes(`"./${part}"`), part).toBe(true);
  }, 180_000);

  test('refuses an address that is not one', async () => {
    for (const address of ['online.example', 'http://online.example', `${BASE}/`, `${BASE}/v1`, 'https://a:b@online.example']) await expect(built(address), address).rejects.toThrow();
  });
});
