/** Progress on several devices of one account: nothing is lost, and nothing counts twice. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { RUN_KEY, readKept, writeKept, type Kept } from '../src/kept';
import { MUSEUM_KEY, loadMuseum, storeMuseum, swallow } from '../src/museum';
import { Client, SESSION_KEY } from '../src/online/client';
import { ADDED, FORMAT, OF_DEVICE, read, tell } from '../src/online/merge';
import { Windows } from '../src/online/playing';
import { RANKED_KEY, Ranked } from '../src/online/ranked';
import { ASIDE_KEY, PLAN_KEY, SYNC_KEY, Saves, type Answer } from '../src/online/saves';
import { SAVE_KEY, WORLD, defaultSave, loadSave, recordRun, storeSave, type RunSummary, type Save } from '../src/save';
import { LOOKS } from '../src/looks';
import { FEATS, PERMITS } from '../src/permits';
import type { Shelf } from '../src/shelf';
import { CATEGORIES } from '../src/sim/archetypes';
import { MODE_IDS } from '../src/sim/modes';
import { MUTATIONS } from '../src/sim/mutations';
import { AREAS } from '../src/sim/plan/face';
import { SEASONS } from '../src/sim/seasons';
import { Game } from '../src/sim/game';
import { wipe } from '../src/transfer';

const BASE = 'https://online.example';
type Body = Record<string, unknown>;
interface Row {
  revision: number;
  save: { format: number; progress: Body; run: Body | null } | null;
  left: { id: string; format: number; progress: Body; run: Body | null }[];
  joined: string[];
}

/** Says which state it is. A higher one is not newer. */
let numbers = 1;
const another = (): number => (numbers = (numbers * 48271) % 999_999_937);

/** The service, as far as it is about saves. `next` says what happens to the requests that come. */
class Service {
  rows = new Map<string, Row>();
  /** Which account a session belongs to now. */
  who = new Map<string, string>();
  next: ('ok' | 'lost' | 'answer lost' | 'late')[] = [];
  late: (() => void)[] = [];
  asked: string[] = [];

  row(account: string): Row {
    let r = this.rows.get(account);
    if (!r) this.rows.set(account, (r = { revision: 0, save: null, left: [], joined: [] }));
    return r;
  }

  answer(method: string, url: string, token: string, body: Body | null): Response {
    const account = this.who.get(token);
    const say = (json: unknown, status = 200): Response => new Response(JSON.stringify(json), { status });
    if (!account) return say({ error: { code: 'signed_out' } }, 401);
    const row = this.row(account);
    if (method === 'GET') {
      const known = Number(new URL(url).searchParams.get('known'));
      return say({ ...row, save: row.revision === known ? null : row.save });
    }
    const { revision, format, progress, run, folded } = structuredClone(body) as { revision: number; format: number; progress: Body; run: Body | null; folded: string[] };
    if (row.save && row.save.format > format) return say({ error: { code: 'newer_save' } }, 409);
    if (revision !== row.revision) return say({ error: { code: 'save_changed' } }, 409);
    Object.assign(row, { revision: another(), save: { format, progress, run }, left: row.left.filter((l) => !folded.includes(l.id)) });
    return say({ revision: row.revision });
  }

  async fetch(url: string, init: RequestInit): Promise<Response> {
    const fate = this.next.shift() ?? 'ok';
    const token = (init.headers as Record<string, string>)['authorization']!.slice(7);
    const now = (): Response => this.answer(init.method!, url, token, init.body ? (JSON.parse(init.body as string) as Body) : null);
    this.asked.push(init.method!);
    if (fate === 'lost') throw new TypeError('no connection');
    if (fate === 'late') {
      this.late.push(now);
      throw new TypeError('too slow');
    }
    const r = now();
    if (fate === 'answer lost') throw new TypeError('no connection');
    // What was thought lost arrives after the next one.
    for (const f of this.late.splice(0)) f();
    return r;
  }
}

class Closed extends Error {}

let service: Service;
let clock = 1_800_000_000_000;
beforeEach(() => {
  service = new Service();
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => service.fetch(url, init));
});
afterEach(() => vi.unstubAllGlobals());

class Device {
  kept = new Map<string, string>();
  /** Writes until the page is closed. */
  left = Infinity;
  room = Infinity;
  idle = true;
  /** Somebody plays in another window. */
  crowded = false;
  taken = 0;
  saves!: Saves;
  ranked!: Ranked;
  client!: Client;
  readonly shelf: Shelf = {
    read: (key) => this.kept.get(key) ?? null,
    write: (key, text) => {
      if (this.left-- <= 0) throw new Closed();
      if (text.length > this.room) return false;
      this.kept.set(key, text);
      return true;
    },
    remove: (key) => {
      if (this.left-- <= 0) throw new Closed();
      this.kept.delete(key);
    },
  };

  constructor(account = '') {
    storeSave(this.shelf, loadSave(this.shelf));
    if (account) this.signIn(account);
    this.open();
  }

  /** The page is opened, also after it was closed at a bad moment. */
  open(): void {
    this.left = Infinity;
    this.client = new Client(BASE, this.shelf, () => clock);
    this.ranked = new Ranked(this.shelf, this.client, 'test', () => clock);
    this.saves = new Saves(this.shelf, this.client, this.ranked, { idle: () => this.idle, take: () => void this.taken++, elsewhere: () => Promise.resolve(this.crowded) }, () => clock);
    this.saves.recover();
  }

  signIn(account: string, id = account): void {
    service.who.set(`token-${account}`, id);
    this.kept.set(SESSION_KEY, JSON.stringify({ session: `token-${account}`, since: '2026-12-29', test: true, id }));
  }

  get save(): Save {
    return loadSave(this.shelf);
  }

  change(work: (s: Save) => void): void {
    const s = this.save;
    work(s);
    storeSave(this.shelf, s, (clock += 1000));
  }

  /** Plays a run from its beginning to its end. */
  play(score = 1000, more: Partial<RunSummary> = {}): RunSummary {
    const run = summary(score, more);
    this.change((s) => {
      s.open = null;
      recordRun(s, run);
    });
    this.shelf.remove(RUN_KEY);
    this.saves.ended(run);
    return run;
  }

  /** Eats something that has a place in the museum and counts for a permit. */
  eat(n = 1): void {
    const s = this.save;
    const m = loadMuseum(this.shelf, s);
    for (let k = 0; k < n; k++) swallow(m, 'cow', 'Gent', '2026-12-29');
    storeMuseum(this.shelf, m);
    this.change((save) => void (save.feats.n.boats += n));
  }

  /** Keeps a run that is not over. */
  leave(id: string, score = 500, seconds = 60): Kept {
    const before = readKept(this.shelf);
    const kept: Kept = { id, device: this.save.device, at: (clock += 1000), n: (before?.id === id ? before.n : 0) + 1, city: 'Gent', run: { ...FROZEN, score }, books: BOOKS, stamped: [] };
    this.change((s) => void (s.open = summary(score, { id, time: seconds })));
    writeKept(this.shelf, kept);
    return kept;
  }

  get cows(): number {
    return loadMuseum(this.shelf, this.save).kinds['cow']?.n ?? 0;
  }

  settle(answer?: Answer) {
    return this.saves.settle(answer);
  }
}

const FROZEN = new Game({ seed: 4 }).freeze(WORLD);
const BOOKS = { gulps: 0, crops: 0, night: -1, lamps: 0, bites: 0, skated: 0, low: false, hot: false, bite: null, services: [] };
let runs = 0;
const summary = (score: number, more: Partial<RunSummary> = {}): RunSummary => ({
  id: `${(clock += 1000).toString(36)}-${++runs}`,
  score, time: 60, radius: 1 + score / 1e6, city: 'Gent', world: WORLD, day: 1, meals: 2, mode: 'hungry', downs: 1, corks: 0,
  counts: { street: 10, people: 0, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 },
  ...more,
});
const account = (id = 'p1') => read(service.row(id).save!.progress);

describe('two devices', () => {
  test('go on where the other one was, and add what both have played offline', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    for (const n of [1, 2, 3]) phone.play(n * 1000);
    phone.eat(5);
    phone.change((s) => {
      s.permits['boats'] = 1;
      s.settings.theme = 'dark';
      s.settings.sound = 0.1;
    });
    expect(await phone.settle()).toBe('same');
    expect(await tablet.settle()).toBe('same');
    expect(tablet.taken).toBe(1);
    expect(tablet.save).toMatchObject({ totals: { runs: 3, time: 180, swallowed: { street: 30 } }, permits: { boats: 1 }, settings: { theme: 'dark', sound: 0.8 } });
    expect(tablet.save.modes.hungry.records.map((r) => r.score)).toEqual([3000, 2000, 1000]);
    expect(tablet.save.device).not.toBe(phone.save.device);
    expect(tablet.cows).toBe(5);

    // Both without a connection.
    phone.play(4000);
    phone.eat(2);
    tablet.play(5000);
    tablet.play(500);
    tablet.eat(1);
    tablet.change((s) => void (s.settings.contrast = 'more'));
    for (const d of [phone, tablet, phone]) expect(await d.settle()).toBe('same');
    for (const d of [phone, tablet]) {
      expect(d.save).toMatchObject({ totals: { runs: 6, time: 360 }, settings: { theme: 'dark', contrast: 'more' } });
      expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([5000, 4000, 3000, 2000, 1000]);
      expect(d.save.feats.n.boats).toBe(8);
      expect(d.cows).toBe(8);
    }
  });

  test('have nothing to say to each other when nothing has happened', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.play();
    phone.leave('r1');
    await phone.settle();
    await tablet.settle();
    service.asked = [];
    for (const d of [phone, tablet, phone, tablet]) {
      d.open();
      expect(await d.settle()).toBe('same');
    }
    expect(service.asked).toEqual(['GET', 'GET', 'GET', 'GET']);
  });

  test('whatever gets lost, comes late or is cut off: every run and every bite counts once', async () => {
    for (let seed = 1; seed <= 60; seed++) {
      service = new Service();
      let dice = seed * 7919;
      const roll = (n: number): number => (dice = (dice * 48271) % 2147483647) % n;
      const devices = [1, 2, 3].map(() => new Device('p1'));
      let [played, eaten, best] = [0, 0, 0];
      for (let step = 0; step < 40; step++) {
        const d = devices[roll(3)]!;
        const what = roll(10);
        if (what < 3) {
          const score = 1 + roll(1_000_000);
          d.play(score);
          played++;
          best = Math.max(best, score);
        } else if (what < 5) {
          const n = 1 + roll(3);
          d.eat(n);
          eaten += n;
        } else {
          service.next = Array.from({ length: 4 }, () => (['ok', 'ok', 'lost', 'answer lost', 'late'] as const)[roll(5)]!);
          if (roll(3) === 0) d.left = roll(12);
          await d.settle('together').catch((e: unknown) => {
            if (!(e instanceof Closed)) throw e;
          });
          service.next = [];
          if (d.left < Infinity) d.open();
          expect(d.kept.has(PLAN_KEY)).toBe(false);
        }
      }
      for (const d of [...devices, ...devices]) expect(await d.settle('together'), `seed ${seed}`).toBe('same');
      for (const d of devices) {
        expect([d.save.totals.runs, d.save.modes.hungry.totals.runs, d.save.totals.meals, d.cows, d.save.feats.n.boats, d.save.modes.hungry.records[0]?.score ?? 0], `seed ${seed}`).toEqual([played, played, played * 2, eaten, eaten, best]);
        expect(d.save.totals.time).toBeCloseTo(played * 60);
      }
    }
  }, 120_000);

  test('deleting all progress deletes it everywhere, but not what is played afterwards', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.play(9000);
    phone.eat(3);
    phone.change((s) => {
      s.permits['boats'] = 2;
      s.feats.areas.push('city');
    });
    await phone.settle();
    await tablet.settle();
    tablet.play(100);

    phone.change(wipe);
    phone.shelf.remove(MUSEUM_KEY);
    phone.saves.replaced('p1');
    // Also when the answer gets lost.
    service.next = ['ok', 'answer lost'];
    expect(await phone.settle()).toBe('away');
    expect(await phone.settle()).toBe('same');
    expect(phone.save).toMatchObject({ totals: { runs: 0 }, permits: {} });
    await tablet.settle();
    await phone.settle();
    for (const d of [phone, tablet]) {
      expect(d.save.totals.runs).toBe(1);
      expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([100]);
      expect(d.save.permits).toEqual({});
      expect(d.save.feats.areas).toEqual([]);
      expect(d.cows).toBe(0);
    }
  });
});

test('deleting is said to be for all devices whenever it is', async () => {
  const [phone, tablet] = [new Device('p1'), new Device()];
  phone.play(1000);
  await phone.settle();
  tablet.play(2000);
  expect(tablet.saves.shared).toBe(false);
  tablet.signIn('p1');
  // Nobody has said yet that it belongs to the account.
  expect(await tablet.settle()).toBe('both');
  expect(tablet.saves.shared).toBe(false);
  // Now somebody has, but nothing has arrived.
  service.next = ['ok', 'lost'];
  expect(await tablet.settle('together')).toBe('away');
  expect(tablet.saves.shared).toBe(true);
  tablet.change(wipe);
  tablet.saves.replaced('p1');
  expect(await tablet.settle()).toBe('same');
  expect(account().save.totals.runs).toBe(0);
  tablet.kept.delete(SESSION_KEY);
  expect(tablet.saves.shared).toBe(false);
});

test('what the question did not say does not happen to the account', async () => {
  const [phone, tablet] = [new Device('p1'), new Device()];
  phone.play(1000);
  await phone.settle();
  tablet.play(2000);
  tablet.signIn('p1');
  expect(await tablet.settle()).toBe('both');
  // The question is open now. It says nothing about the account, and then the answer of before gets there.
  expect(tablet.saves.shared).toBe(false);
  service.next = ['ok', 'answer lost'];
  expect(await tablet.settle('together')).toBe('away');
  expect(tablet.saves.shared).toBe(true);
  tablet.change(wipe);
  tablet.saves.replaced('');
  expect(account().save.totals.runs).toBe(2);
  // Somebody is asked again, and what is sent now gets a number that the account has not seen.
  tablet.play(5);
  expect(await tablet.settle()).toBe('both');
  service.next = ['ok', 'lost'];
  expect(await tablet.settle('together')).toBe('away');
  expect(await tablet.settle()).toBe('same');
  for (const { save } of [account(), tablet]) expect(save.modes.hungry.records.map((r) => r.score)).toEqual([2000, 1000, 5]);
});

test('a question about one account does nothing to another one', async () => {
  const [phone, tablet] = [new Device('p2'), new Device('p2')];
  phone.play(1000);
  await phone.settle();
  await tablet.settle();
  tablet.change(wipe);
  tablet.saves.replaced('p1');
  expect(await tablet.settle()).toBe('same');
  for (const { save } of [account('p2'), tablet]) expect(save.totals.runs).toBe(1);
});

describe('an answer about the progress that was here does not hold for a copy that is brought in', () => {
  const copy = (d: Device): void => {
    d.change((s) => {
      wipe(s);
      s.totals.runs = 50;
    });
    d.shelf.remove(RUN_KEY);
    d.saves.replaced('');
  };

  test('after the answer', async () => {
    const [phone, tablet] = [new Device('p1'), new Device()];
    phone.leave('r1');
    await phone.settle();
    tablet.leave('r2');
    tablet.signIn('p1');
    expect(await tablet.settle()).toBe('both');
    expect(await tablet.settle('together')).toBe('runs');
    copy(tablet);
    expect(await tablet.settle()).toBe('both');
    expect(account().save.totals.runs).toBe(0);
  });

  test.each(['on its way', 'waiting for its turn'])('while it is %s', async (where) => {
    const [phone, tablet] = [new Device('p1'), new Device()];
    phone.play(1000);
    await phone.settle();
    tablet.play(2000);
    tablet.signIn('p1');
    expect(await tablet.settle()).toBe('both');
    const { revision } = service.row('p1');
    const asked = service.asked.length;
    const before = where === 'on its way' ? null : tablet.settle();
    const old = tablet.settle('together');
    // Step by step, so that the answer is not there yet.
    for (let k = 0; !before && service.asked.length === asked && k < 100; k++) await Promise.resolve();
    expect(service.asked.length).toBe(before ? asked : asked + 1);
    copy(tablet);
    await Promise.all([before, old]);
    expect(await tablet.settle()).toBe('both');
    expect(service.row('p1').revision).toBe(revision);
  });
});

describe('a window with a run in it', () => {
  afterEach(() => void vi.useRealTimers());
  const LATER = 5000;

  test('says so to the other ones, from one run to the next, until the last one is over', async () => {
    vi.useFakeTimers();
    const held = new Set<string>();
    const locks = {
      request: async (name: string, work: () => Promise<void>) => {
        held.add(name);
        await work();
        // The browser takes a moment.
        await new Promise((go) => setTimeout(go, 100));
        held.delete(name);
      },
      query: () => Promise.resolve({ held: [...held].map((name) => ({ name })) }),
    } as unknown as LockManager;
    let playing = true;
    const [one, two] = [new Windows(locks, () => playing), new Windows(locks, () => false)];
    one.hold();
    one.hold();
    two.hold();
    expect(held.size).toBe(1);
    expect([await one.elsewhere(), await two.elsewhere()]).toEqual([false, true]);
    await vi.advanceTimersByTimeAsync(LATER);
    expect(await two.elsewhere()).toBe(true);
    // It is over, and the next one begins while the lock is on its way back.
    playing = false;
    await vi.advanceTimersByTimeAsync(1050);
    playing = true;
    one.hold();
    await vi.advanceTimersByTimeAsync(100);
    expect(await two.elsewhere()).toBe(true);
    playing = false;
    await vi.advanceTimersByTimeAsync(LATER);
    expect(await two.elsewhere()).toBe(false);
  });

  test('asks once for each run where the browser refuses, and does without where it cannot', async () => {
    let asked = 0;
    const refuse = (): Promise<never> => {
      // Or a mistake would never come to an end here.
      if (++asked > 10) return new Promise(() => undefined);
      return Promise.reject(new Error('refused'));
    };
    const w = new Windows({ request: refuse } as unknown as LockManager, () => true);
    w.hold();
    await new Promise((go) => setTimeout(go, 20));
    expect(asked).toBe(1);
    w.hold();
    await new Promise((go) => setTimeout(go, 20));
    expect(asked).toBe(2);
    const none = new Windows(undefined, () => true);
    none.hold();
    expect(await none.elsewhere()).toBe(false);
  });
});

describe('a run in progress', () => {
  test('goes on on the other device, with its ticket, and counts once', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.leave('r1', 500);
    phone.ranked.began('r1', { who: 'p1', ticket: 't1', seed: 7, season: 'spring', on: [1, 1], until: clock + 1e8 });
    await phone.settle();
    await tablet.settle();
    expect(readKept(tablet.shelf)).toMatchObject({ id: 'r1', run: { score: 500 } });
    expect(tablet.save.open?.id).toBe('r1');
    expect(tablet.ranked.has('r1')).toBe(true);

    // It ends there.
    tablet.play(2000, { id: 'r1' });
    await tablet.settle();
    expect(service.row('p1').save!.run).toBeNull();
    expect(await phone.settle()).toBe('same');
    expect(readKept(phone.shelf)).toBeNull();
    expect(phone.save).toMatchObject({ open: null, totals: { runs: 1 } });
    // What it had reached here is not sent to the boards any more.
    expect(phone.kept.has(RANKED_KEY)).toBe(false);
  });

  test('that was played on in two places goes on with the newer copy', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.leave('r1', 500);
    await phone.settle();
    await tablet.settle();
    phone.leave('r1', 600);
    tablet.leave('r1', 700);
    await phone.settle();
    await tablet.settle();
    await phone.settle();
    for (const d of [phone, tablet]) expect(readKept(d.shelf)!.run.score).toBe(700);
  });

  test('that ended in two places counts once, with the result that came first', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.play(50);
    phone.leave('r1', 500);
    await phone.settle();
    await tablet.settle();
    phone.play(900, { id: 'r1', time: 90 });
    tablet.play(800, { id: 'r1', time: 80 });
    await phone.settle();
    await tablet.settle();
    await phone.settle();
    for (const d of [phone, tablet]) {
      expect(d.save.totals).toMatchObject({ runs: 2, time: 150, meals: 4 });
      expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([900, 50]);
    }
  });

  test('is one of two to choose from, and the other one counts as it is', async () => {
    for (const answer of ['here', 'there'] as const) {
      service = new Service();
      const [phone, tablet] = [new Device('p1'), new Device('p1')];
      await phone.settle();
      phone.leave('r1', 500);
      tablet.leave('r2', 700);
      await phone.settle();
      expect(await tablet.settle()).toBe('both');
      expect(await tablet.settle('together')).toBe('runs');
      expect(tablet.saves.runs).toMatchObject({ here: { id: 'r2' }, there: { id: 'r1' } });
      expect(readKept(tablet.shelf)!.id).toBe('r2');
      expect(await tablet.settle(answer)).toBe('same');
      const [on, off] = answer === 'here' ? ['r2', 500] : ['r1', 700];
      expect(await phone.settle()).toBe('same');
      for (const d of [phone, tablet]) {
        expect(readKept(d.shelf)!.id).toBe(on);
        expect(d.save.open?.id).toBe(on);
        expect(d.save.totals.runs).toBe(1);
        expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([off]);
      }
    }
  });

  test('is sent while somebody plays, but nothing is taken away under their hands', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.play(10);
    await phone.settle();
    await tablet.settle();
    phone.idle = false;
    phone.leave('r1', 500);
    service.asked = [];
    await phone.saves.note(true);
    expect(service.asked).toEqual(['PUT']);
    expect((service.row('p1').save!.run!['kept'] as Kept).run.score).toBe(500);
    // Not more than once a minute.
    phone.leave('r1', 600);
    await phone.saves.note();
    expect(service.asked).toEqual(['PUT']);
    clock += 60_000;

    // The tablet has something new.
    tablet.play(20);
    await tablet.settle();
    const before = new Map(phone.kept);
    await phone.saves.note(true);
    expect(phone.kept.get(SAVE_KEY)).toBe(before.get(SAVE_KEY));
    expect(phone.kept.get(RUN_KEY)).toBe(before.get(RUN_KEY));
    phone.idle = true;
    expect(await phone.settle()).toBe('same');
    expect(phone.save.totals.runs).toBe(2);
  });

  test('from another version of the city stays there for whoever can go on with it', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.play(10);
    phone.leave('r1', 500);
    await phone.settle();
    const { run } = service.row('p1').save!;
    ((run!['kept'] as Kept).run as { world: number }).world = WORLD + 1;
    await tablet.settle();
    expect(readKept(tablet.shelf)).toBeNull();
    tablet.play(20);
    tablet.open();
    expect(await tablet.settle()).toBe('same');
    expect(service.row('p1').save!.run).toEqual(run);
    // Only when there is another one here does it count as it is.
    tablet.leave('r2', 900);
    await tablet.settle();
    expect(service.row('p1').save!.run).toMatchObject({ kept: { id: 'r2' } });
    expect(tablet.save.totals.runs).toBe(3);
  });
});

describe('somebody who has played before', () => {
  test('is asked whether it belongs together, and nothing happens until then', async () => {
    const [phone, tablet] = [new Device('p1'), new Device()];
    phone.play(1000);
    await phone.settle();
    tablet.play(2000);
    tablet.signIn('p1');
    expect(await tablet.settle()).toBe('both');
    expect(tablet.save.totals.runs).toBe(1);
    expect(account().save.totals.runs).toBe(1);
    expect(await tablet.settle('together')).toBe('same');
    expect(tablet.save.totals.runs).toBe(2);
    expect(await tablet.settle()).toBe('same');
    expect(account().save.totals.runs).toBe(2);
  });

  test('does not get twice what was taken along as a file', async () => {
    const [phone, tablet] = [new Device('p1'), new Device()];
    phone.play(1000);
    phone.eat(4);
    const copy = new Map(phone.kept);
    await phone.settle();
    for (const k of [SAVE_KEY, MUSEUM_KEY]) tablet.kept.set(k, copy.get(k)!);
    tablet.change((s) => void (s.device = 'tablet'));
    tablet.signIn('p1');
    await tablet.settle('together');
    expect([tablet.save.totals.runs, tablet.cows]).toEqual([1, 4]);
  });

  test('can keep it apart, and has it back after signing out', async () => {
    const [phone, tablet] = [new Device('p1'), new Device()];
    phone.play(1000);
    await phone.settle();
    tablet.play(2000);
    tablet.signIn('p1');
    await tablet.settle();
    expect(await tablet.settle('theirs')).toBe('same');
    expect(tablet.save.modes.hungry.records.map((r) => r.score)).toEqual([1000]);
    tablet.play(3000);
    await tablet.client.signOut();
    await tablet.saves.left();
    expect(tablet.save.modes.hungry.records.map((r) => r.score)).toEqual([2000]);
    // Back again: nobody is asked a second time, and what was not sent yet is there.
    tablet.signIn('p1');
    expect(await tablet.settle()).toBe('same');
    expect(tablet.save.modes.hungry.records.map((r) => r.score)).toEqual([3000, 1000]);
    expect(account().save.totals.runs).toBe(2);
  });

  test('never gets the progress of another account on the same device', async () => {
    const shared = new Device('p1');
    shared.play(1000);
    await shared.settle();
    shared.play(1500);
    shared.signIn('p2');
    // Perhaps the other account is gone, and this is the same player. So nothing is put aside without a word.
    expect(await shared.settle()).toBe('both');
    expect(shared.saves.foreign).toBe(true);
    expect(await shared.settle('theirs')).toBe('same');
    expect(shared.save.totals.runs).toBe(0);
    shared.play(50);
    await shared.settle();
    expect(account('p2').save.totals.runs).toBe(1);
    shared.signIn('p1');
    expect(await shared.settle()).toBe('same');
    expect(shared.save.modes.hungry.records.map((r) => r.score)).toEqual([1500, 1000]);
    expect(account('p1').save.totals.runs).toBe(2);
    expect(account('p2').save.totals.runs).toBe(1);
  });

  test('keeps the progress here when the account is deleted', async () => {
    const d = new Device('p1');
    d.play(1000);
    await d.settle();
    d.kept.delete(SESSION_KEY);
    await d.saves.forget('p1');
    expect(d.save.totals.runs).toBe(1);
    expect([SYNC_KEY, ASIDE_KEY].some((k) => d.kept.has(k))).toBe(false);
  });
});

test('whoever leaves while something is on its way takes nothing of the account along', async () => {
  for (const how of ['signs out', 'deletes', 'somebody else'] as const) {
    service = new Service();
    const other = new Device('p1');
    other.play(1000);
    await other.settle();
    const d = new Device();
    d.play(2000);
    d.signIn('p1');
    expect(await d.settle('theirs')).toBe('same');
    d.play(3000);
    // The answer comes after that.
    const { fetch } = service;
    service.fetch = async (url, init) => {
      const r = await fetch.call(service, url, init);
      if (init.method === 'PUT') {
        d.kept.delete(SESSION_KEY);
        if (how === 'signs out') await d.saves.left();
        else if (how === 'deletes') await d.saves.forget('p1');
        else d.signIn('p2');
      }
      return r;
    };
    expect(await d.settle(), how).toBe('other');
    service.fetch = fetch;
    if (how === 'somebody else') {
      expect(await d.settle('theirs')).toBe('same');
      expect(d.save.totals.runs).toBe(0);
    } else {
      expect(d.save.modes.hungry.records.map((r) => r.score), how).toEqual([2000]);
      expect(d.kept.has(SYNC_KEY), how).toBe(false);
    }
    if (how === 'deletes') continue;
    // It had arrived, and counts once.
    d.signIn('p1');
    expect(await d.settle(), how).toBe('same');
    expect(d.save.modes.hungry.records.map((r) => r.score), how).toEqual([3000, 1000]);
    expect(account().save.totals.runs, how).toBe(2);
  }
});

describe('somebody who is signed out', () => {
  test('deletes only what is on the device', async () => {
    const [phone, shared] = [new Device('p1'), new Device('p1')];
    phone.play(1000);
    await phone.settle();
    await shared.settle();
    shared.kept.delete(SESSION_KEY);
    await shared.saves.left();
    shared.change(wipe);
    shared.shelf.remove(MUSEUM_KEY);
    shared.saves.replaced('');
    shared.play(5);
    shared.signIn('p1');
    expect(await shared.settle()).toBe('both');
    expect(await shared.settle('together')).toBe('same');
    expect(account().save.modes.hungry.records.map((r) => r.score)).toEqual([1000, 5]);
  });

  test.each(['here', 'in another window'])('gets the progress of the device back as soon as nobody plays %s', async (where) => {
    const [phone, d] = [new Device('p1'), new Device()];
    phone.play(1000);
    await phone.settle();
    d.play(2000);
    d.signIn('p1');
    await d.settle('theirs');
    d.kept.delete(SESSION_KEY);
    const plays = (yes: boolean): void => void (where === 'here' ? (d.idle = !yes) : (d.crowded = yes));
    plays(true);
    await d.saves.forget('p1');
    expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([1000]);
    plays(false);
    await d.saves.left();
    expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([2000]);
    expect([SYNC_KEY, ASIDE_KEY].some((k) => d.kept.has(k))).toBe(false);
  });
});

test('after an account is gone the progress here goes into the next one, if the player wants', async () => {
  const d = new Device('p1');
  d.play(1000);
  await d.settle();
  // The answer to the deletion was lost, and the next sign-in makes a new account.
  d.signIn('p9');
  expect(await d.settle()).toBe('both');
  expect(d.save.totals.runs).toBe(1);
  expect(await d.settle('together')).toBe('same');
  expect(account('p9').save.totals.runs).toBe(1);
});

describe('a run that counts for the boards', () => {
  const RESULT = (score: number) => ({ score, time: 60, mass: 1, level: 1, meals: 1, downs: 0, corks: 0, counts: {}, world: WORLD }) as never;
  const ticket = (n: string) => ({ who: 'p1', ticket: n, seed: 7, season: 'spring', on: [1, 1], until: clock + 1e8 }) as never;
  const waits = (d: Device): [string, boolean, number][] => (JSON.parse(d.kept.get(RANKED_KEY) ?? '[]') as { id: string; over: boolean; last: { score: number } }[]).map((r) => [r.id, r.over, r.last.score]);
  const begin = (d: Device, id: string, score: number): void => {
    d.leave(id, score);
    d.ranked.began(id, ticket(`t-${id}`));
    d.ranked.note(id, RESULT(score));
  };

  test('is not over while its progress is put aside', async () => {
    const [phone, d] = [new Device('p1'), new Device()];
    phone.play(1000);
    await phone.settle();
    d.play(2000);
    d.signIn('p1');
    await d.settle('theirs');
    begin(d, 'r1', 500);
    d.kept.delete(SESSION_KEY);
    await d.saves.left();
    expect(readKept(d.shelf)).toBeNull();
    d.ranked.settle('', ...d.saves.waiting());
    expect(waits(d)).toEqual([['r1', false, 500]]);
    d.signIn('p1');
    await d.settle();
    expect(readKept(d.shelf)!.id).toBe('r1');
  });

  test('counts for them as well when the other one is chosen, on one device only', async () => {
    for (const answer of ['here', 'there'] as const)
      for (const lost of [false, true]) {
        service = new Service();
        const [phone, tablet] = [new Device('p1'), new Device('p1')];
        phone.play(10);
        await phone.settle();
        await tablet.settle();
        begin(phone, 'r1', 500);
        begin(tablet, 'r2', 700);
        await phone.settle();
        expect(await tablet.settle()).toBe('runs');
        if (lost) service.next = ['ok', 'answer lost'];
        expect(await tablet.settle(answer)).toBe(lost ? 'away' : 'same');
        if (lost) expect(await tablet.settle()).toBe('same');
        await phone.settle();
        const [on, off, score] = answer === 'here' ? ['r2', 'r1', 500] : ['r1', 'r2', 700];
        expect(waits(tablet).filter(([, over]) => over), `${answer} ${lost}`).toEqual([[off, true, score]]);
        expect(tablet.saves.closed).toBe(true);
        expect(waits(phone).filter(([, over]) => over)).toEqual([]);
        for (const d of [phone, tablet]) expect(waits(d).some(([id, over]) => id === on && !over)).toBe(true);
      }
  });

  test('has the latest result where it is taken up again', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    begin(phone, 'r1', 500);
    await phone.settle();
    await tablet.settle();
    phone.leave('r1', 900);
    phone.ranked.note('r1', RESULT(900));
    await phone.settle();
    await tablet.settle();
    expect(waits(tablet)).toEqual([['r1', false, 900]]);
  });
});

describe('a run in progress that the account knows', () => {
  test('is not gone back to, however wrong a clock is', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    clock += 600_000;
    tablet.leave('r1', 500);
    await tablet.settle();
    clock -= 600_000;
    await phone.settle();
    phone.leave('r1', 5000);
    // The other one sends something else meanwhile, with the old copy of the run.
    tablet.change((s) => void (s.settings.theme = 'dark'));
    await tablet.settle();
    await phone.settle();
    await tablet.settle();
    await phone.settle();
    for (const d of [phone, tablet]) expect(readKept(d.shelf)!.run.score).toBe(5000);
  });

  test('does not come back after everything was deleted', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.play(10);
    phone.leave('r1', 500);
    phone.ranked.began('r1', { who: 'p1', ticket: 't1', seed: 7, season: 'spring', on: [1, 1], until: clock + 1e8 });
    await phone.settle();
    await tablet.settle();
    expect(tablet.ranked.has('r1')).toBe(true);
    phone.change(wipe);
    phone.shelf.remove(RUN_KEY);
    phone.shelf.remove(MUSEUM_KEY);
    phone.saves.replaced('p1');
    await phone.settle();
    await tablet.settle();
    await phone.settle();
    for (const d of [phone, tablet]) {
      expect(readKept(d.shelf)).toBeNull();
      expect(d.save).toMatchObject({ open: null, totals: { runs: 0 } });
    }
    // Nor does this device send what it had reached.
    expect(tablet.ranked.has('r1')).toBe(false);
  });

  test('is sent when it ends although other ones have been played since it began', async () => {
    const [phone, tablet] = [new Device('p1'), new Device('p1')];
    phone.leave('0-first', 500);
    await phone.settle();
    await tablet.settle();
    tablet.shelf.remove(RUN_KEY);
    tablet.change((s) => void (s.open = null));
    tablet.play(300);
    await tablet.settle();
    await phone.settle();
    phone.leave('0-second', 600);
    await phone.settle();
    phone.play(700);
    await phone.settle();
    // On the report nobody is idle.
    phone.idle = false;
    phone.play(900, { id: '0-second' });
    expect(await phone.settle()).toBe('same');
    expect(service.row('p1').save!.run).toBeNull();
  });
});

test('an answer about two runs is only for the two that were shown', async () => {
  const [phone, tablet] = [new Device('p1'), new Device('p1')];
  phone.play(10);
  await phone.settle();
  await tablet.settle();
  phone.leave('r1', 500);
  tablet.leave('r2', 700);
  await phone.settle();
  expect(await tablet.settle()).toBe('runs');
  phone.play(600, { id: 'r1' });
  phone.leave('r3', 800);
  await phone.settle();
  expect(await tablet.settle('there')).toBe('runs');
  expect(tablet.saves.runs).toMatchObject({ there: { id: 'r3' } });
  expect(await tablet.settle('there')).toBe('same');
  expect(readKept(tablet.shelf)!.id).toBe('r3');
  expect(tablet.save.totals.runs).toBe(3);
});

test('what was explained again here stays so', async () => {
  const [phone, tablet] = [new Device('p1'), new Device('p1')];
  phone.play(10);
  phone.change((s) => void (s.learned = { move: 9, gulp: 2 }));
  await phone.settle();
  await tablet.settle();
  phone.change((s) => void (s.learned = { gulp: 1 }));
  for (const d of [phone, tablet]) expect(await d.settle()).toBe('same');
  for (const d of [phone, tablet]) expect(d.save.learned).toEqual({ gulp: 1 });
});

test('nothing is taken over while somebody plays in another window', async () => {
  const [phone, tablet] = [new Device('p1'), new Device('p1')];
  phone.play(1000);
  await phone.settle();
  tablet.crowded = true;
  expect(await tablet.settle()).toBe('later');
  expect(tablet.save.totals.runs).toBe(0);
  tablet.crowded = false;
  expect(await tablet.settle()).toBe('same');
  expect(tablet.save.totals.runs).toBe(1);
});

test('a run that is too large stays here, and the rest goes', async () => {
  const phone = new Device('p1');
  phone.play(1000);
  const kept = phone.leave('r1', 500);
  phone.kept.set(RUN_KEY, JSON.stringify({ ...kept, stamped: Array.from({ length: 9000 }, (_, n) => ['boats', n, 100000]) }));
  expect(await phone.settle()).toBe('same');
  expect(service.row('p1').save!.run).toBeNull();
  expect(account().save.totals.runs).toBe(1);
  service.asked = [];
  expect(await phone.settle()).toBe('same');
  expect(service.asked).toEqual(['GET']);
  expect(readKept(phone.shelf)!.id).toBe('r1');
});

test('two accounts that became one: both add up, also what was not sent yet', async () => {
  const [app, web] = [new Device('p1'), new Device('p2')];
  app.play(1000);
  web.play(2000);
  web.play(3000);
  await app.settle();
  await web.settle();
  web.play(4000);
  // What the service does.
  const [into, from] = [service.row('p1'), service.row('p2')];
  into.left.push({ id: 'l1', ...from.save! });
  into.joined.push('p2');
  into.revision = another();
  service.rows.delete('p2');
  service.who.set('token-p2', 'p1');
  web.signIn('p2', 'p1');

  service.next = ['ok', 'answer lost'];
  expect(await app.settle()).toBe('away');
  for (const d of [web, app, web]) expect(await d.settle()).toBe('same');
  for (const d of [app, web]) expect(d.save.modes.hungry.records.map((r) => r.score)).toEqual([4000, 3000, 2000, 1000]);
  expect(account().save.totals.runs).toBe(4);
  expect(into.left).toEqual([]);
});

test('an older game leaves the state of a newer one alone, and sends its part after an update', async () => {
  const [old, other] = [new Device('p1'), new Device('p1')];
  old.play(10);
  await old.settle();
  await other.settle();
  const { save } = service.row('p1');
  save!.format = FORMAT + 1;
  old.play(20);
  service.row('p1').revision = another();
  expect(await old.settle()).toBe('old');
  expect(save!.format).toBe(FORMAT + 1);
  save!.format = FORMAT;
  expect(await old.settle()).toBe('same');
  expect(account().save.totals.runs).toBe(2);
});

test('without room nothing changes, here or there', async () => {
  const [phone, tablet] = [new Device('p1'), new Device('p1')];
  phone.play(10);
  await phone.settle();
  tablet.room = 1500;
  const before = new Map(tablet.kept);
  expect(await tablet.settle()).toBe('room');
  expect(tablet.kept).toEqual(before);
  tablet.room = Infinity;
  expect(await tablet.settle()).toBe('same');
  expect(tablet.save.totals.runs).toBe(1);
});

test('nothing is sent without an account', async () => {
  const d = new Device();
  d.play(10);
  d.leave('r1');
  expect(await d.settle()).toBe('other');
  await d.saves.note(true);
  await d.saves.left();
  expect(service.asked).toEqual([]);
});

/** An older version leaves out of a save what is not in its own lists. */
const LISTS = {
  feats: FEATS,
  permits: PERMITS.map((p) => `${p.id}:${p.steps.length}`),
  areas: AREAS,
  mutations: MUTATIONS.map((m) => m.id),
  looks: LOOKS.map((l) => l.id),
  modes: MODE_IDS,
  seasons: SEASONS,
  categories: CATEGORIES,
};

describe('what the account is told', () => {
  test('says nothing about the device', () => {
    const save = { ...defaultSave(), device: 'secret-device' };
    const told = tell({ save, museum: loadMuseum(new Device().shelf, save) });
    expect(JSON.stringify(told)).not.toContain('secret-device');
    for (const k of OF_DEVICE) expect(told['settings']).not.toHaveProperty(k);
  });

  test('has a new number when it has something new', () => {
    const save = defaultSave();
    const told = tell({ save, museum: loadMuseum(new Device().shelf, save) });
    // An older version loses what it does not know. Whoever changes this list raises FORMAT in merge.ts.
    expect({ format: FORMAT, save: Object.keys(told).sort().join(' '), settings: Object.keys(told['settings'] as object).sort().join(' '), known: Object.fromEntries(Object.entries(LISTS).map(([k, ids]) => [k, ids.join(' ')])), mode: Object.keys(save.modes.hungry).sort().join(' ') }).toEqual({
      format: 1,
      save: 'divided feast feats filed learned look modes museum permits season settings taught totals version world',
      settings: 'cards charms cities city contrast haptics keys lang leftHand marks mode mono motion season shake sights signs speed stays theme units',
      known: {
        areas: 'water suburbs oldtown park downtown harbour industrial village fields forest meadow shore mountain fishing beach food camping power landfill site hospital precinct firestation prison school sports cemetery airfield walled alpine yule dam funfair launch mall bureau branch wind solar stadium zoo',
        categories: 'street people animals nature vehicles rail buildings civic',
        feats: 'radius level day score chain file mutant maxed crops lamps night skated boats dodged saved returned cut plugs campers inspectors fires snowmen cranes towels catch dams wheels launches malls meteors bolts offices closings matches pens seasons kitchens train bus ship ferry summit sea camp far twice nogulp hungry lid clean meatless fast convoy buffers trio witness lighthouse pure caught toppled thrust bargain bullseye goldtrain sector aviary',
        looks: 'clay basement boiler cake nightbus archive vintage blueprint redtape cabinet manhole wax marble vacancy',
        modes: 'hungry sated',
        mutations: 'legs ice runup glide jaw grin pup seam rim digestion lungs cone echo trap helping crowd fare green octane rot crumbs seafood acid rubber breath tongue paperwork haven memory dish finale metabolism gluttony poster lean owl sight slide tremor decoy hiccups eye litter croc joyride horizon minefield headliner fault owngoal licence critic kraken',
        permits: 'size:4 level:4 days:4 hours:4 score:4 giant:1 century:1 fortune:1 first:1 people:4 vehicles:4 buildings:4 animals:3 trees:3 train:1 bus:1 boats:3 ship:1 ferry:1 cranes:3 catch:3 menu:3 trio:1 civic:3 areas:3 summit:1 sea:1 dam:2 wheels:2 caught:1 launches:2 toppled:1 thrust:1 malls:2 bargain:1 meteors:2 bullseye:1 goldtrain:1 bolts:2 matches:2 sector:1 pens:3 aviary:1 lighthouse:1 towels:3 farm:1 camp:1 campers:3 far:1 seasons:2 skate:2 snowmen:3 meal:3 chain:3 variety:1 nogulp:1 starving:2 hungry:1 return:3 fires:3 dodge:3 file:3 lid:1 helicopter:3 cork:3 stakes:3 plug:3 inspector:3 clean:1 offices:2 closed:2 mutant:3 maxed:1 pure:1 collector:3 nightonly:1 vegetarian:1 lights:1 peckish:1 convoy:1 witness:1 buffers:1',
        seasons: 'spring summer autumn winter',
      },
      mode: 'records totals',
    });
  });

  test('adds up the feats that the ledger adds up', () => {
    const ledger = readFileSync(new URL('../src/ledger.ts', import.meta.url), 'utf8');
    expect(new Set([...ledger.matchAll(/this\.add\('(\w+)'/g)].map((m) => m[1]))).toEqual(ADDED);
  });
});
