/** Names, leaderboards and the runs that count for them: what is asked, and what is made of the answers. */
import { afterEach, describe, expect, test, vi } from 'vitest';
import { Client, SESSION_KEY, type Result, type Ticket } from '../src/online/client';
import { NEXT_KEY, RANKED_KEY, Ranked } from '../src/online/ranked';
import type { Shelf } from '../src/shelf';

const BASE = 'https://online.example';
const START = 1_800_000_000_000;

interface Asked {
  url: string;
  method: string;
  who: string | undefined;
  body: unknown;
}

/** A service that answers what it is told to, a player who is signed in, and a shelf in memory. */
function setUp(first: () => Response) {
  const kept = new Map<string, string>([[SESSION_KEY, JSON.stringify({ session: 'secret-token', since: '2026-12-29', test: true, id: 'p1' })]]);
  const shelf: Shelf = {
    read: (key) => kept.get(key) ?? null,
    write: (key, text) => !!kept.set(key, text),
    remove: (key) => void kept.delete(key),
  };
  const asked: Asked[] = [];
  const service = { answer: first };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    asked.push({ url, method: init.method!, who: (init.headers as Record<string, string>)['authorization'], body: init.body ? JSON.parse(init.body as string) : null });
    return service.answer();
  });
  let now = START;
  const client = new Client(BASE, shelf, () => now);
  return { kept, asked, service, client, ranked: new Ranked(shelf, client, 'abc', () => now), pass: (ms: number) => (now += ms) };
}
const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
const away = (): never => {
  throw new TypeError('no connection');
};

afterEach(() => vi.unstubAllGlobals());

describe('names', () => {
  const ME = { id: 'p1', createdAt: '2026-12-29T10:00:00.000Z', identities: [] };
  const NAMED = { ...ME, name: 'Quiet Pigeon', avatar: 'avatar-pigeon', waitingName: null };

  test('come with the check of the session, if the service has any', async () => {
    const { client, service } = setUp(() => json(ME));
    expect(await client.check()).toBe('in');
    expect(client.mine).toBeNull();
    service.answer = () => json(NAMED);
    await client.check();
    expect(client.mine).toEqual({ id: 'p1', name: 'Quiet Pigeon', avatar: 'avatar-pigeon', waiting: '' });
    await client.signOut();
    expect(client.mine).toBeNull();
  });

  test('are changed, wait, or are refused with a reason', async () => {
    const { client, asked, service } = setUp(() => json({ ...NAMED, name: 'Anna' }));
    expect(await client.change({ name: 'Anna' })).toBe('changed');
    expect(asked[0]).toMatchObject({ method: 'PATCH', url: `${BASE}/v1/me`, body: { name: 'Anna' } });
    service.answer = () => json({ ...NAMED, name: 'Anna', waitingName: 'Bea' });
    await client.change({ name: 'Bea' });
    expect(client.mine).toMatchObject({ name: 'Anna', waiting: 'Bea' });
    for (const reason of ['length', 'characters', 'refused'] as const) {
      service.answer = () => json({ error: { code: 'bad_name', reason } }, 422);
      expect(await client.change({ name: 'x' })).toBe(reason);
    }
    service.answer = () => json({ error: { code: 'slow_down' } }, 429);
    expect(await client.change({ name: 'x' })).toBe('busy');
    service.answer = () => new Response('<html>', { status: 403 });
    expect(await client.change({ avatar: 'x' })).toBe('no');
    expect(client.mine?.name).toBe('Anna');
  });
});

describe('the way into a shared city', () => {
  const sealed = (content: object): string => `${Buffer.from(JSON.stringify(content)).toString('base64url')}.c2VhbA`;

  test('has the name of the profile on it', async () => {
    const ticket = sealed({ v: 1, typ: 'coop', name: 'Zoë ÿÿÿ 7' });
    const { client, asked } = setUp(() => json({ ticket, expiresAt: '2027-01-15T08:05:00.000Z' }));
    expect(await client.pass('ABC234')).toEqual({ ticket, name: 'Zoë ÿÿÿ 7' });
    expect(await client.pass()).toEqual({ ticket, name: 'Zoë ÿÿÿ 7' });
    expect(asked.map((a) => [a.method, a.url, a.who, a.body])).toEqual(['city-ABC234', 'city-open'].map((sid) => ['POST', `${BASE}/v1/coop/tickets`, 'Bearer secret-token', { sid }]));
  });

  test('is never closed by it', async () => {
    const { client, asked, service } = setUp(() => json({}));
    for (const answer of [away, () => json({}), () => json({ ticket: '%.x' }), () => json({ ticket: 'bm8.x' }), () => json({ ticket: sealed({ name: 7 }) }), () => json({}, 429), () => new Response('<html>')]) {
      service.answer = answer;
      expect(await client.pass()).toBeNull();
    }
    service.answer = () => json({}, 401);
    expect(await client.pass()).toBeNull();
    expect(client.player).toBeNull();
    const before = asked.length;
    expect(await client.pass()).toBeNull();
    expect(asked).toHaveLength(before);
  });
});

describe('a board', () => {
  const PLACE = { rank: 1, profile: { id: 'p2', name: 'Ben', avatar: 'avatar-new' }, score: 1200, time: 61.5, world: 41 };

  test('leaves out what it does not understand', async () => {
    const { client, asked, service } = setUp(() => json({ entries: [PLACE, null, { rank: 2 }], me: null }));
    expect(await client.board('day', 41)).toEqual({ places: [{ rank: 1, profile: PLACE.profile, score: 1200, time: 61.5 }], me: null });
    expect(asked[0]!.url).toBe(`${BASE}/v1/boards/day?mode=hungry&world=41&limit=50`);
    service.answer = () => json({ error: { code: 'old_world' } }, 409);
    expect(await client.board('day', 41)).toBe('old');
    service.answer = () => json({});
    expect(await client.board('day', 41)).toBe('away');
  });

  test('is also there for whoever is not signed in any more', async () => {
    const { client, asked } = setUp(() => json({}, 401));
    await client.board('all', 41);
    expect(asked.map((a) => a.who)).toEqual(['Bearer secret-token', undefined]);
    expect(client.player).toBeNull();
  });
});

test('a ticket is only taken for this city, and when it has not been used', async () => {
  const good = { ticket: 't1', world: 41, seed: 7, season: 'autumn', submitBy: '2027-02-01T00:00:00.000Z', used: false };
  const { client, kept, service } = setUp(() => json(good));
  expect(await client.ticket('day', 41, 'k')).toEqual({ who: 'p1', ticket: 't1', seed: 7, season: 'autumn', on: [1, 30], until: Date.parse(good.submitBy) });
  // The city of a day has the date of that day everywhere, a new one that of now.
  expect(await client.ticket('open', 41, 'k')).toMatchObject({ on: [1, 15] });
  service.answer = () => json({ ...good, used: true });
  expect(await client.ticket('day', 41, 'k')).toBe('used');
  service.answer = () => json({ ...good, world: 43 });
  expect(await client.ticket('day', 41, 'k')).toBe('old');
  for (const bad of [{ ...good, seed: '7' }, { ...good, season: 'monsoon' }, { ...good, submitBy: '' }, {}]) {
    service.answer = () => json(bad);
    expect(await client.ticket('day', 41, 'k')).toBe('away');
  }
  kept.delete(SESSION_KEY);
  expect(await client.ticket('day', 41, 'k')).toBe('over');
});

describe('a run that counts', () => {
  const T: Ticket = { who: 'p1', ticket: 't1', seed: 7, season: 'autumn', on: [1, 15], until: START + 100_000 };
  const R: Result = { score: 10, time: 5, mass: 3, level: 1, meals: 0, downs: 0, corks: 0, counts: { street: 2 }, world: 41 };
  const accepted = (): Response => json({ state: 'accepted', ranks: { day: 3, strange: 4 } });

  test('is sent once, when it is over', async () => {
    const { ranked, asked, kept } = setUp(accepted);
    ranked.began('r1', T);
    ranked.note('r1', R);
    ranked.note('other', R, true);
    expect(await ranked.send('r1')).toBeNull();
    ranked.note('r1', { ...R, score: 20 }, true);
    expect(await ranked.send('r1')).toEqual({ ranks: { day: 3 } });
    expect(asked).toEqual([{ url: `${BASE}/v1/runs`, method: 'POST', who: 'Bearer secret-token', body: { ticket: 't1', ...R, score: 20, version: 'abc' } }]);
    expect(kept.has(RANKED_KEY)).toBe(false);
    expect(await ranked.send('r1')).toBeNull();
  });

  test('waits while the service is away or the player is signed out', async () => {
    const { ranked, kept, service } = setUp(away);
    ranked.began('r1', T);
    ranked.note('r1', R, true);
    expect(await ranked.send('r1')).toBe('away');
    const session = kept.get(SESSION_KEY)!;
    kept.delete(SESSION_KEY);
    expect(await ranked.send('r1')).toBe('over');
    kept.set(SESSION_KEY, session);
    service.answer = accepted;
    expect(await ranked.send('r1')).toEqual({ ranks: { day: 3 } });
  });

  test('that nobody can go on with is over, as it was kept last', async () => {
    const { ranked, asked } = setUp(accepted);
    ranked.began('r1', T);
    ranked.note('r1', R);
    ranked.settle('r1');
    await ranked.send();
    expect(asked).toEqual([]);
    ranked.began('r2', { ...T, ticket: 't2' });
    ranked.settle('');
    ranked.note('r1', { ...R, score: 99 });
    await ranked.send();
    expect(asked.map((a) => a.body)).toEqual([{ ticket: 't1', ...R, version: 'abc' }]);
    // The second one has no point yet: it may have just begun in another window.
    expect(ranked.has('r2')).toBe(true);
    ranked.note('r2', R, true);
    await ranked.send();
    expect(asked).toHaveLength(2);
  });

  test('of another account waits for it, and goes when that is deleted', async () => {
    const { ranked, asked, kept, service } = setUp(accepted);
    const as = (id: string): void => void kept.set(SESSION_KEY, JSON.stringify({ session: `token-${id}`, since: '', test: true, id }));
    ranked.began('r1', T);
    ranked.note('r1', R, true);
    as('p2');
    ranked.began('r2', { ...T, who: 'p2', ticket: 't2' });
    ranked.note('r2', R, true);
    expect(await ranked.send('r1')).toBe('other');
    expect(asked.map((a) => [a.who, (a.body as { ticket: string }).ticket])).toEqual([['Bearer token-p2', 't2']]);
    service.answer = away;
    ranked.began('r3', { ...T, who: 'p2', ticket: 't3' });
    ranked.note('r3', R, true);
    ranked.forget('p2');
    expect([ranked.has('r1'), ranked.has('r3')]).toEqual([true, false]);
    service.answer = accepted;
    as('p1');
    expect(await ranked.send('r1')).toEqual({ ranks: { day: 3 } });
  });

  test('is not sent for somebody who signs in while another one is on its way', async () => {
    const { ranked, asked, kept, service } = setUp(accepted);
    for (const n of [1, 2]) {
      ranked.began(`r${n}`, { ...T, ticket: `t${n}` });
      ranked.note(`r${n}`, R, true);
    }
    service.answer = () => (kept.set(SESSION_KEY, JSON.stringify({ session: 'token-p2', since: '', test: true, id: 'p2' })), accepted());
    expect(await ranked.send('r2')).toBe('other');
    expect(asked).toHaveLength(1);
    expect([ranked.has('r1'), ranked.has('r2')]).toEqual([false, true]);
  });

  test('waits when something in front of the service refuses it', async () => {
    const { ranked } = setUp(() => new Response('<html>', { status: 403 }));
    ranked.began('r1', T);
    ranked.note('r1', R, true);
    expect(await ranked.send('r1')).toBe('away');
    expect(ranked.has('r1')).toBe(true);
  });

  test('in the city of today is not begun again after the first point', () => {
    const { ranked } = setUp(accepted);
    ranked.began('r1', T);
    expect(ranked.holds('t1')).toBeNull();
    ranked.began('r2', T);
    expect([ranked.has('r1'), ranked.has('r2')]).toEqual([false, true]);
    ranked.note('r2', R);
    expect(ranked.holds('t1')).toBe('left');
    ranked.settle('');
    expect(ranked.holds('t1')).toBe('over');
    expect(ranked.holds('t2')).toBeNull();
  });

  test('uses up a ticket only when it begins', () => {
    const { ranked, kept } = setUp(accepted);
    const key = ranked.key();
    expect(ranked.key()).toBe(key);
    ranked.began('r1', T);
    expect(kept.has(NEXT_KEY)).toBe(false);
    expect(ranked.key()).not.toBe(key);
  });

  test('is dropped when it cannot count any more', async () => {
    const { ranked, asked, pass } = setUp(() => json({ error: { code: 'no_ticket' } }, 404));
    ranked.began('r1', T);
    ranked.note('r1', R, true);
    expect(await ranked.send('r1')).toBe('lost');
    expect(ranked.has('r1')).toBe(false);
    ranked.began('r2', T);
    ranked.note('r2', R, true);
    // The clock of the device may be wrong, so the service is asked all the same, but not for ever.
    pass(100_001);
    expect(ranked.has('r2')).toBe(true);
    pass(7 * 86_400_000);
    expect(await ranked.send('r2')).toBeNull();
    expect(asked).toHaveLength(1);
  });

  test('is none when what was kept is damaged', () => {
    const { ranked, kept } = setUp(accepted);
    for (const text of ['', '{', 'null', '{}', '[null,7,{"id":"1"}]']) {
      kept.set(RANKED_KEY, text);
      expect(ranked.has('1')).toBe(false);
    }
  });
});
