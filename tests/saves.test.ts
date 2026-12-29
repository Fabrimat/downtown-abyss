/** Progress on several devices of one account: nothing is lost, and nothing counts twice. */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { RUN_KEY, readKept, writeKept, type Kept } from '../src/kept';
import { MUSEUM_KEY, loadMuseum, storeMuseum, swallow } from '../src/museum';
import { Client, SESSION_KEY } from '../src/online/client';
import { ADDED, FORMAT, OF_DEVICE, read, tell } from '../src/online/merge';
import { RANKED_KEY, Ranked } from '../src/online/ranked';
import { ASIDE_KEY, PLAN_KEY, SYNC_KEY, Saves, type Answer } from '../src/online/saves';
import { SAVE_KEY, WORLD, defaultSave, loadSave, recordRun, storeSave, type RunSummary, type Save } from '../src/save';
import type { Shelf } from '../src/shelf';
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
    this.saves = new Saves(this.shelf, this.client, this.ranked, { idle: () => this.idle, take: () => void this.taken++ }, () => clock);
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
    phone.saves.replaced();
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
    tablet.saves.left();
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
    expect(await shared.settle()).toBe('same');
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
    d.saves.forget('p1');
    expect(d.save.totals.runs).toBe(1);
    expect([SYNC_KEY, ASIDE_KEY].some((k) => d.kept.has(k))).toBe(false);
  });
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
  expect(await d.settle()).toBe('over');
  await d.saves.note(true);
  d.saves.left();
  expect(service.asked).toEqual([]);
});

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
    expect({ format: FORMAT, save: Object.keys(told).sort().join(' '), settings: Object.keys(told['settings'] as object).sort().join(' '), feats: Object.keys(save.feats.n).length, mode: Object.keys(save.modes.hungry).sort().join(' ') }).toEqual({
      format: 1,
      save: 'divided feats filed learned look modes museum permits season settings taught totals version world',
      settings: 'cards charms cities city contrast haptics keys lang leftHand marks mode mono motion season shake signs speed stays theme',
      feats: 55,
      mode: 'records totals',
    });
  });

  test('adds up the feats that the ledger adds up', () => {
    const ledger = readFileSync(new URL('../src/ledger.ts', import.meta.url), 'utf8');
    expect(new Set([...ledger.matchAll(/this\.add\('(\w+)'/g)].map((m) => m[1]))).toEqual(ADDED);
  });
});
