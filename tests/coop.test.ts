/** Two pages in one city, without sockets: what one eats is gone for the other, and nothing counts twice. */
import { expect, test } from 'vitest';
import { local, ownPage } from '../scripts/session';
import { Company, type Line, type Welcome } from '../src/net/company';
import { Role, Sign, packMoves, rounded, unpackMoves, type Known, type Look } from '../src/net/moves';
import { Fate, MOST_BITES, kindOf, packPassed, packRefused, packReport, unpackPassed, unpackRefused, unpackReport, type Bite, type Own } from '../src/net/protocol';
import { Referee } from '../src/net/referee';
import { scratch } from '../src/net/scratch';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';
import { State, type Obj } from '../src/sim/world';

const BITE: Bite = { cx: -3, cz: 70000, index: 5, of: 40, kind: kindOf('can'), fate: Fate.Fell };
const SPOT = { x: -1234.56, z: 2_000_010.25, r: 3.21, vx: -7.5, vz: 12.25 };
const own = (spot: Own['spot'], bites: Bite[], caught: number[] = []): Own => ({ spot, bites, aspect: 1.6, zoom: 1.15, caught });

test('messages arrive as they were sent', () => {
  const report = own(SPOT, [BITE, { ...BITE, index: 6, fate: Fate.Gone }], [1, 65535]);
  expect(unpackReport(packReport(report))).toEqual(report);
  expect(unpackPassed(packPassed(3, report))).toEqual({ id: 3, spot: report.spot, bites: report.bites });
  expect(unpackRefused(packRefused([BITE]))).toEqual([BITE]);
});

test('what cannot be read is nothing', () => {
  const good = packReport(own(SPOT, [BITE]));
  expect(unpackReport(new Uint8Array())).toBeNull();
  expect(unpackReport(good.subarray(0, 9))).toBeNull();
  expect(unpackReport(good.subarray(0, good.length - 1))).toBeNull();
  expect(unpackPassed(good)).toBeNull();
  expect(unpackReport(packReport(own(SPOT, [{ ...BITE, index: 40 }])))).toBeNull();
  expect(unpackReport(packReport(own(SPOT, Array.from({ length: MOST_BITES + 1 }, () => BITE))))).toBeNull();
});

test('what moves arrives as it was sent', () => {
  const [ox, oz] = [-70_000, 2_000_000];
  const look: Look = { arch: 7, tint: 0xf2703a, look: 0xfffffff0, sx: 1, sy: 1.25, sz: 0.9, job: 3, riders: 20, pair: 0xffff, role: Role.Car, of: 0, carrier: 0, offset: -2.5, home: null };
  const cow: Look = { ...look, role: Role.Animal, home: { cx: -4, cz: 90_000, index: 300 } };
  const car: Known = rounded({ id: 9, time: 12.345, x: ox + 71.234, z: oz - 300.777, y: 1.5, yaw: 1, vx: -13.37, vz: 0.004, turn: [0.5, 0.5, -0.5, 0.5, 1], act: 4, held: 2, aid: 1, sign: Sign.Siren | (5 << 5) }, ox, oz);
  const all = { y: true, turn: true, act: true, sign: true };
  const none = { y: false, turn: false, act: false, sign: false };
  const m = unpackMoves(packMoves(12.345, ox, oz, [123_456_789_012], [{ id: 65535, by: 2 }], [{ id: 9, ...look }, { id: 10, ...cow }], [{ of: car, parts: all }, { of: { ...car, id: 10 }, parts: none }]))!;
  expect(m.time).toBe(12.345);
  expect(m.shut).toEqual([123_456_789_012]);
  expect(m.gone).toEqual([{ id: 65535, by: 2 }]);
  expect(m.added).toEqual([{ id: 9, ...look }, { id: 10, ...cow }]);
  const [a, b] = m.moved;
  expect(a!.x).toBeCloseTo(car.x, 6);
  expect(a!.z).toBeCloseTo(car.z, 6);
  expect(a!.yaw).toBeCloseTo(1, 3);
  expect(a!.turn![2]).toBeCloseTo(-0.5, 3);
  expect(a).toMatchObject({ y: 1.5, vx: car.vx, vz: car.vz, act: 4, held: 2, aid: 1, sign: car.sign });
  expect(b).not.toHaveProperty('sign');
  expect(unpackMoves(packReport(own(SPOT, [])))).toBeNull();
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
  private ticks = 0;

  private readonly post = (to: number, m: Uint8Array<ArrayBuffer>): void => this.lines.get(to)?.onmessage?.({ data: m.slice().buffer } as MessageEvent);

  /** The session, and time, go on by one step. */
  tick(): void {
    this.time += 1 / 30;
    this.referee.step();
    if (++this.ticks % 3 > 0) return;
    for (const [id, list] of this.referee.tell()) for (const m of list) this.post(id, m);
  }

  sit(heading: number): void {
    const welcome = this.referee.join() as Welcome;
    expect(welcome.t).toBe('welcome');
    const { id } = welcome;
    const post = this.post;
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
      this.tick();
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
      this.tick();
      for (const p of this.pages) {
        p.company.update(1 / 30);
        p.company.streets!.update();
      }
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
  const bite: Bite = { cx: c.cx, cz: c.cz, index: at, of: c.objs.length, kind: kindOf(it.arch.key), fate: Fate.Fell };
  const spot = { x: it.x, z: it.z, r: 1.2, vx: 0, vz: 0 };
  const refused = (id: number, b: Bite, s = spot): boolean => referee.report(id, packReport(own(s, [b])))!.back !== null;
  expect(refused(w.id, { ...bite, kind: bite.kind ^ 1 }), 'something else stands there').toBe(true);
  expect(refused(w.id, bite, { ...spot, x: spot.x + 300 }), 'too far away').toBe(true);
  expect(refused(w.id, { ...bite, fate: Fate.Gone }, { ...spot, x: spot.x + 1300 }), 'nobody knocks that over from there').toBe(true);
  expect(refused(w.id, { ...bite, fate: Fate.Lent }), 'only the streets lend').toBe(true);
  expect(refused(w.id, bite, { ...spot, r: 0.1 }), 'too large').toBe(true);
  expect(refused(w.id, bite)).toBe(false);
  expect(refused(other.id, bite), 'somebody was first').toBe(true);
  expect(referee.report(9, packReport(own(spot, []))), 'nobody').toBeNull();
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
    table.tick();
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
  table.rest();
  expect(table.referee.players.get(a.id)!.eaten).toBe(0);
  for (const p of [a, b]) {
    expect(p.game.world.chunks.get(key)!.objs[at]).toBeNull();
    expect(p.game.people.visitors.filter((w) => w.obj.look === look)).toHaveLength(1);
  }
});

/** Everybody that a page shows, by number. */
const shown = (p: { company: Company }): Map<number, Obj> => new Map([...p.company.streets!.all()].map(({ id, obj }) => [id, obj]));

test('the same people and cars are on both pages', () => {
  const table = new Table();
  table.sit(0);
  table.sit(0);
  const [a, b] = table.pages as [(typeof table.pages)[0], (typeof table.pages)[0]];
  let most = 0;
  for (let k = 0; k < 20; k++) {
    table.rest();
    const [mine, theirs] = [shown(a), shown(b)];
    let both = 0;
    for (const [id, o] of mine) {
      const q = theirs.get(id);
      if (!q) continue;
      both++;
      expect(q.arch, `number ${id}`).toBe(o.arch);
      expect(Math.hypot(q.x - o.x, q.z - o.z), `${o.arch.key} ${id}`).toBeLessThan(0.8);
    }
    most = Math.max(most, both);
  }
  expect(most).toBeGreaterThan(40);
  expect(a.game.traffic.count).toBeGreaterThan(3);
  expect(a.game.people.visitors.length).toBeGreaterThan(10);
  expect(a.game.people.count + b.game.people.count, 'nobody of their own').toBe(0);
});

test('who drives into one hole is gone for the other, and comes back when that could not be', () => {
  const table = new Table();
  table.sit(0);
  table.sit(0);
  table.rest();
  const [a, b] = table.pages as [(typeof table.pages)[0], (typeof table.pages)[0]];
  const pick = (): number => [...a.company.streets!.all()].find(({ role, id }) => role === Role.Car && shown(b).has(id))!.id;
  const eat = (id: number): void => a.company.streets!.offer((o) => o === shown(a).get(id));
  // Far too large for a hole that has just opened.
  const large = pick();
  eat(large);
  expect(shown(a).has(large)).toBe(false);
  table.rest();
  expect(shown(a).has(large)).toBe(true);
  expect(shown(b).has(large)).toBe(true);
  expect(table.referee.players.get(a.id)!.refused).toBe(1);
  // Now it is large enough, and the car right beside it.
  const id = pick();
  const o = shown(a).get(id)!;
  Object.assign(a.game.hole, { x: o.x, z: o.z, r: 6 });
  eat(id);
  table.rest();
  expect(shown(a).has(id)).toBe(false);
  expect(shown(b).has(id)).toBe(false);
  expect(table.referee.players.get(a.id)!.eaten).toBe(1);
});

test('nobody comes or goes where one of them looks', () => {
  const table = new Table();
  table.sit(0.7);
  table.sit(3.8);
  const { street } = table.referee;
  const { world } = street.game;
  const born: string[] = [];
  const { added, removed } = world.stage;
  // Whoever sits on something, gets off a train or stands up is where somebody was before.
  const alone = (o: Obj): boolean => o.arch.cat === 'vehicles' && !world.hidden(o.x, o.z, 0, 1);
  world.stage.added = (o) => {
    if (alone(o)) born.push(`${o.arch.key} came`);
    added(o);
  };
  world.stage.removed = (o) => {
    if (alone(o)) born.push(`${o.arch.key} went`);
    removed(o);
  };
  for (let k = 0; k < 40 * 30; k++) {
    table.tick();
    if (k % 3 > 0) continue;
    table.pages.forEach((p, n) => {
      p.game.hole.x += (n ? -1 : 1) * 0.6;
      p.company.update(0.1);
    });
  }
  expect(born).toEqual([]);
});
