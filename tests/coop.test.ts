/** Two pages in one city, without sockets: what one eats is gone for the other, and nothing counts twice. */
import { expect, test } from 'vitest';
import { local, ownPage } from '../scripts/session';
import { Company, type Line, type Welcome } from '../src/net/company';
import { MOST_BITES, kindOf, packPassed, packRefused, packReport, unpackPassed, unpackRefused, unpackReport, type Bite } from '../src/net/protocol';
import { Referee } from '../src/net/referee';
import { scratch } from '../src/net/scratch';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';
import { State } from '../src/sim/world';

const BITE: Bite = { cx: -3, cz: 70000, index: 5, of: 40, kind: kindOf('can'), fell: true };
const SPOT = { x: -1234.56, z: 2_000_010.25, r: 3.21, vx: -7.5, vz: 12.25 };

test('messages arrive as they were sent', () => {
  const report = { spot: SPOT, bites: [BITE, { ...BITE, index: 6, fell: false }] };
  expect(unpackReport(packReport(report))).toEqual(report);
  expect(unpackPassed(packPassed(3, report))).toEqual({ id: 3, ...report });
  expect(unpackRefused(packRefused([BITE]))).toEqual([BITE]);
});

test('what cannot be read is nothing', () => {
  const good = packReport({ spot: SPOT, bites: [BITE] });
  expect(unpackReport(new Uint8Array())).toBeNull();
  expect(unpackReport(good.subarray(0, 9))).toBeNull();
  expect(unpackReport(good.subarray(0, good.length - 1))).toBeNull();
  expect(unpackPassed(good)).toBeNull();
  expect(unpackReport(packReport({ spot: SPOT, bites: [{ ...BITE, index: 40 }] }))).toBeNull();
  expect(unpackReport(packReport({ spot: SPOT, bites: Array.from({ length: MOST_BITES + 1 }, () => BITE) }))).toBeNull();
});

test('a shared city leaves the saves alone', () => {
  const kept = new Map([['a', '1']]);
  const s = scratch({ read: (k) => kept.get(k) ?? null, write: (k, t) => !!kept.set(k, t), remove: (k) => void kept.delete(k) });
  expect(s.read('a')).toBe('1');
  s.write('a', '2');
  expect(s.read('a')).toBe('2');
  s.remove('a');
  expect(s.read('a')).toBeNull();
  expect(kept.get('a')).toBe('1');
});

/** A session and its pages in one process, with a clock of their own. */
class Table {
  time = 0;
  readonly referee = new Referee(1, 41, () => this.time);
  readonly pages: { id: number; company: Company; game: Game; auto: Autoplayer; own: number }[] = [];
  private readonly lines = new Map<number, Line>();

  sit(heading: number): void {
    const welcome = this.referee.join() as Welcome;
    expect(welcome.t).toBe('welcome');
    const { id } = welcome;
    const post = (to: number, m: Uint8Array<ArrayBuffer>): void => this.lines.get(to)?.onmessage?.({ data: m.slice().buffer } as MessageEvent);
    const line: Line = {
      readyState: 1,
      onmessage: null,
      onclose: null,
      send: (m) => {
        const answer = this.referee.report(id, m)!;
        expect(answer).not.toBeNull();
        for (const other of this.lines.keys()) if (other !== id) post(other, answer.others);
        if (answer.back) post(id, answer.back);
      },
    };
    for (const l of this.lines.values()) l.onmessage?.({ data: JSON.stringify({ t: 'joined', id }) } as MessageEvent);
    this.lines.set(id, line);
    const company = new Company(line, welcome, () => this.time);
    const page = { id, company, own: 0 } as (typeof this.pages)[number];
    page.game = new Game({ ...company.opening(), hooks: { ...NO_HOOKS, swallowed: () => void page.own++ } });
    page.game.range = 78;
    company.attach(page.game);
    page.game.prepare();
    page.auto = new Autoplayer(page.game, heading);
    this.pages.push(page);
  }

  play(seconds: number): void {
    for (let k = 0; k < seconds * 30; k++) {
      this.time += 1 / 30;
      for (const p of this.pages) {
        p.auto.update(1 / 30);
        p.game.update(1 / 30, p.auto.ix, p.auto.iz);
        p.company.update(1 / 30);
      }
    }
  }

  /** Stands still until everything has been told. */
  rest(): void {
    for (let k = 0; k < 60; k++) {
      this.time += 1 / 30;
      for (const p of this.pages) p.company.update(1 / 30);
    }
  }
}

test('two holes eat from one city', () => {
  const table = new Table();
  table.sit(0.7);
  table.sit(3.8);
  table.play(40);
  table.rest();
  const [a, b] = table.pages as [(typeof table.pages)[0], (typeof table.pages)[0]];
  expect(a.own).toBeGreaterThan(20);
  expect(b.own).toBeGreaterThan(20);
  expect(a.company.stats.strange + b.company.stats.strange).toBe(0);
  expect(a.company.stats.heard).toBeGreaterThan(20);
  expect(a.company.gone()).toBe(b.company.gone());
  expect(table.referee.sum()).toBe(a.company.gone());
  expect(Math.abs(a.game.time - b.game.time)).toBeLessThan(0.1);
  // Each sees the other where it is, give or take what it moves in a moment.
  const g = a.company.friends.get(b.id)!.gap!;
  expect(Math.hypot(g.x - b.game.hole.x, g.z - b.game.hole.z)).toBeLessThan(6);
  // Whoever comes later finds the same city.
  table.sit(2);
  expect(table.pages[2]!.company.gone()).toBe(a.company.gone());
});

test('a bite counts once, and only where it can be', () => {
  const referee = new Referee(1, 41, () => 0);
  const w = referee.join() as Welcome;
  const other = referee.join() as Welcome;
  const game = new Game({ seed: 1, x: w.x, z: w.z });
  game.prepare();
  const c = game.world.chunkAt(w.x, w.z)!;
  const at = c.data.items.findIndex((it) => it.arch.need < 1 && it.roam === undefined);
  const it = c.data.items[at]!;
  const bite: Bite = { cx: c.cx, cz: c.cz, index: at, of: c.objs.length, kind: kindOf(it.arch.key), fell: true };
  const spot = { x: it.x, z: it.z, r: 1.2, vx: 0, vz: 0 };
  const refused = (id: number, b: Bite, s = spot): boolean => referee.report(id, packReport({ spot: s, bites: [b] }))!.back !== null;
  expect(refused(w.id, { ...bite, kind: bite.kind ^ 1 }), 'something else stands there').toBe(true);
  expect(refused(w.id, bite, { ...spot, x: spot.x + 300 }), 'too far away').toBe(true);
  expect(refused(w.id, bite, { ...spot, r: 0.1 }), 'too large').toBe(true);
  expect(refused(w.id, bite)).toBe(false);
  expect(refused(other.id, bite), 'somebody was first').toBe(true);
  expect(referee.report(9, packReport({ spot, bites: [] })), 'nobody').toBeNull();
});

test('only pages of this computer get in', () => {
  const from = (remoteAddress: string, host: string, origin?: string): Parameters<typeof local>[0] => ({ socket: { remoteAddress }, headers: { host, ...(origin && { origin }) } });
  expect(ownPage(from('127.0.0.1', '127.0.0.1:5173', 'http://127.0.0.1:5173'))).toBe(true);
  expect(ownPage(from('::1', '[::1]:5173', 'http://[::1]:5173'))).toBe(true);
  expect(ownPage(from('::ffff:127.0.0.1', 'localhost', 'http://localhost'))).toBe(true);
  expect(ownPage(from('192.168.1.7', 'localhost:5173', 'http://localhost:5173')), 'another computer').toBe(false);
  expect(ownPage(from('127.0.0.1', 'localhost:5173', 'http://example.org')), 'another site').toBe(false);
  expect(ownPage(from('127.0.0.1', 'example.org:5173', 'http://example.org:5173')), 'a name that points here').toBe(false);
  expect(ownPage(from('127.0.0.1', 'localhost:5173')), 'not a page').toBe(false);
  expect(local(from('127.0.0.1', 'localhost.example.org'))).toBe(false);
});

/** Two pages side by side, and something small that stands in the city of both. */
function pair(people: boolean): { table: Table; at: number; key: number } {
  const table = new Table();
  table.sit(0);
  table.sit(0);
  const [a] = table.pages;
  const { x, z } = a!.game.hole;
  for (const [key, c] of a!.game.world.chunks) {
    const at = c.objs.findIndex((o) => o && o.state === State.Still && (o.arch.cat === 'people') === people && o.arch.need < 0.5 && Math.hypot(o.x - x, o.z - z) < 60);
    if (at >= 0 && table.pages[1]!.game.world.chunks.get(key)?.objs[at]) return { table, at, key };
  }
  throw new Error('nothing there');
}

test('what a friend eats falls into the hole of the friend, and does not count here', () => {
  const { table, at, key } = pair(false);
  const [a, b] = table.pages as [(typeof table.pages)[0], (typeof table.pages)[0]];
  const o = a.game.world.chunks.get(key)!.objs[at]!;
  const seen = b.game.world.chunks.get(key)!.objs[at]!;
  // The one goes there, the other stays away.
  [a.game.hole.x, a.game.hole.z] = [o.x, o.z];
  [b.game.hole.x, b.game.hole.z] = [o.x + 25, o.z];
  a.game.hole.r = 2;
  b.game.world.hidden = () => false;
  table.rest();
  const mine: unknown[] = [];
  b.game.hooks.swallowed = (q) => void mine.push(q);
  a.game.world.destroy(o);
  let fell = false;
  for (let k = 0; k < 90; k++) {
    table.time += 1 / 30;
    for (const p of table.pages) p.company.update(1 / 30);
    b.game.update(1 / 30, 0, 0);
    const body = b.game.bodies.list.find((q) => q.active && q.obj === seen);
    fell ||= body?.home?.kind === 'friend' && body.eaten;
  }
  expect(b.company.stats.heard).toBeGreaterThan(0);
  expect(fell).toBe(true);
  expect(b.game.world.chunks.get(key)!.objs[at]).toBeNull();
  expect(mine).not.toContain(seen);
});

test('people who run away have not been eaten', () => {
  const { table, at, key } = pair(true);
  const [a, b] = table.pages as [(typeof table.pages)[0], (typeof table.pages)[0]];
  const o = a.game.world.chunks.get(key)!.objs[at]!;
  const { look } = o;
  [a.game.hole.x, a.game.hole.z] = [o.x + a.game.hole.r + 2, o.z];
  b.game.world.hidden = () => false;
  table.rest();
  expect(a.game.people.startle(o)).not.toBeNull();
  table.rest();
  expect(table.referee.players.get(a.id)!.eaten).toBe(0);
  expect(b.game.world.chunks.get(key)!.objs[at]).toBeNull();
  expect(b.game.people.list.some((w) => w.active && w.obj.look === look)).toBe(true);
});
