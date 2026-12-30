/** Two pages in one city, without sockets: what one eats is gone for the other, and nothing counts twice. */
import { expect, test } from 'vitest';
import { local, ownPage } from '../scripts/session';
import type { Company, Welcome } from '../src/net/company';
import { Role, Sign, packMoves, rounded, unpackMoves, type Known, type Look } from '../src/net/moves';
import { Fate, MOST_BITES, PROTOCOL, kindOf, packPassed, packRefused, packReport, readAsk, readCode, readHello, unpackPassed, unpackRefused, unpackReport, type Bite, type News, type Own } from '../src/net/protocol';
import { LONGEST_NAME, NAMES, distinct, written } from '../src/net/names';
import { Referee } from '../src/net/referee';
import { HOLD, REOPEN } from '../src/net/session';
import { scratch } from '../src/net/scratch';
import { CATEGORIES } from '../src/sim/archetypes';
import { MUTATIONS, open } from '../src/sim/mutations';
import { massForLevel, massForRadius } from '../src/sim/rules';
import { State, chunkKey, type Obj } from '../src/sim/world';
import { Fold, caseStatus } from '../src/ui/casefile';
import { Table } from './table';

const BITE: Bite = { cx: -3, cz: 70000, index: 5, of: 40, kind: kindOf('can'), fate: Fate.Fell };
const SPOT = { x: -1234.56, z: 2_000_010.25, r: 3.21, vx: -7.5, vz: 12.25 };
const own = (spot: Own['spot'], bites: Bite[], caught: number[] = []): Own => ({ spot, bites, aspect: 1.6, zoom: 1.15, caught, wanted: 3, siege: true, high: true });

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

test('cards wait until somebody has time for them, and the city goes on', () => {
  const table = new Table();
  table.sit(0.7);
  table.sit(3.8);
  const [{ game }, { game: other }] = table.pages as [(typeof table.pages)[0], (typeof table.pages)[0]];
  game.hunger = 50;
  game.mass = massForLevel(3);
  table.pages.forEach((p) => (p.auto.update = () => undefined));
  // As after a bite.
  (game as unknown as { checkLevel(): void }).checkLevel();
  expect(game.choice).toHaveLength(3);
  expect(game.level).toBe(2);
  expect(game.waiting).toBe(2);
  // Nobody has looked at them: the hole moves and gets hungry as before.
  const { x } = game.hole;
  let hunger = game.hunger;
  table.pages[0]!.auto.ix = 1;
  table.play(1);
  expect(Math.abs(game.hole.x - x)).toBeGreaterThan(2);
  expect(game.hunger).toBeLessThan(hunger);
  // Now somebody does.
  game.picking = true;
  hunger = game.hunger;
  const { time } = game;
  table.play(1);
  const at = game.hole.x;
  table.play(1);
  expect(Math.abs(game.hole.x - at)).toBeLessThan(0.1);
  expect(game.hunger).toBeGreaterThanOrEqual(hunger);
  expect(game.time - time).toBeCloseTo(2, 1);
  expect(other.time).toBeCloseTo(game.time, 1);
  game.choose(game.choice![0]!);
  // The next level comes at once.
  expect(game.level).toBe(3);
  expect(game.waiting).toBe(1);
  expect(other.owned.size).toBe(0);
});

test('only cards that both can see or that nobody has to are dealt', () => {
  const table = new Table();
  table.sit(0.7);
  const [{ game }] = table.pages as [(typeof table.pages)[0]];
  const s = { ...game.organs.situation(), hunted: true, airborne: true, dusk: true, almost: 5, water: 0.5, steep: 0.5, adrift: 9, r: 4 };
  expect(s.shared).toBe(true);
  for (const c of CATEGORIES) s.near[c] = 40;
  // Whatever is worn already.
  const worn = new Map(MUTATIONS.map((m) => [m.id as string, 1]));
  for (const owned of [new Map<string, number>(), worn]) for (const m of open(owned, s)) expect(m.alone, m.id).toBe(false);
  expect(open(new Map(), s).length).toBeGreaterThan(20);
  // Enough of them for three different kinds on a quiet morning on land.
  const calm = { ...s, hunted: false, airborne: false, dusk: false, almost: 0, water: 0, steep: 0, adrift: 0 };
  expect(new Set(open(new Map(), calm).map((m) => m.kind)).size).toBeGreaterThanOrEqual(5);
});

test('a hole with every card stays within what the session believes', () => {
  const table = new Table();
  // Alone, so that nobody else can have been first.
  table.sit(0.7);
  const [{ id, game, company }] = table.pages as [(typeof table.pages)[0]];
  game.cards = false;
  game.wear(MUTATIONS.filter((m) => !m.alone).map((m) => [m.id, m.max] as const));
  game.mass = massForRadius(3);
  // What is refused although it was still there. People may have got up a moment before the page hears of it.
  const refused: string[] = [];
  const { referee } = table;
  const judge = referee as unknown as { take(p: { spot: Own['spot'] }, b: Bite): boolean; taken: Map<number, { bits: Uint8Array }> };
  const take = judge.take.bind(referee);
  judge.take = (p, b) => {
    const gone = ((judge.taken.get(chunkKey(b.cx, b.cz))?.bits[b.index >> 3] ?? 0) >> (b.index & 7)) & 1;
    if (take(p, b)) return true;
    if (gone) return false;
    const it = referee.street.game.world.chunks.get(chunkKey(b.cx, b.cz))?.data.items[b.index];
    refused.push(`${it?.arch.key} fate ${b.fate}, ${it ? Math.hypot(it.x - p.spot.x, it.z - p.spot.z).toFixed(1) : '?'} m away, needs ${it?.arch.need}, radius ${p.spot.r}`);
    return false;
  };
  let off = 0;
  for (let k = 0; k < 40 * 30; k++) {
    table.play(1 / 30);
    if (k % 45 === 0) game.gulp();
    const { spot } = table.referee.players.get(id)!;
    off = Math.max(off, Math.hypot(spot.x - game.hole.x, spot.z - game.hole.z));
  }
  table.rest();
  // What it moves between two reports, and not more.
  expect(off).toBeLessThan(6);
  expect(company.stats.told).toBeGreaterThan(60);
  expect(refused).toEqual([]);
  expect(company.stats.strange).toBe(0);
});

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

test('everybody has a file of their own, which does not open and close all the time', () => {
  const table = new Table();
  table.sit(0.7);
  table.play(5);
  table.sit(3.8);
  const watched = table.pages.map(() => ({ fold: new Fold(), file: [] as boolean[], hunted: [] as boolean[] }));
  const note = (list: boolean[], now: boolean): void => void (list.at(-1) !== now && list.push(now));
  for (let k = 0; k < 120 * 30; k++) {
    // For the second half the one who came later is just about interesting enough.
    if (k > 60 * 30) table.pages[1]!.game.attention = 1 + 0.12 * Math.sin(k / 40);
    table.play(1 / 30);
    table.pages.forEach(({ id, game }, n) => {
      const { fold, file, hunted } = watched[n]!;
      note(file, fold.update(game.time, game.attention, caseStatus(game.attention, game.attentionLevel, game.crews.air.truce)));
      note(hunted, !!table.referee.street.eye(id)!.wanted);
    });
  }
  for (const { file } of watched) expect(file).toEqual([false, true]);
  expect(watched[1]!.hunted).toEqual([false, true]);
  // What one is wanted for is not in the file of the other.
  const [a, b] = table.pages;
  const before = b!.game.attention;
  a!.game.attention = 3.5;
  table.play(1);
  expect(a!.game.attentionLevel).toBe(3);
  expect(Math.abs(b!.game.attention - before)).toBeLessThan(0.5);
}, 120_000);

test('a long run is not forgotten earlier on a page than elsewhere', () => {
  const table = new Table();
  // Far away, and more than somebody who plays alone has to know.
  const { taken } = table.referee as unknown as { taken: Map<number, { cx: number; cz: number; bits: Uint8Array }> };
  for (let k = 0; k < 900; k++) taken.set(chunkKey(900 + k, 5), { cx: 900 + k, cz: 5, bits: Uint8Array.of(1 + (k % 200), 0, 0, 0) });
  table.sit(0.7);
  table.play(20);
  table.rest();
  const [page] = table.pages;
  expect(page!.own).toBeGreaterThan(5);
  expect(page!.company.gone()).toBe(table.referee.sum());
});

/** A referee with two players side by side, and something small close to the first one. */
function court(): { referee: Referee; clock: { time: number }; a: number; b: number; bite: Bite; spot: Own['spot'] } {
  const clock = { time: 0 };
  const referee = new Referee(1, () => clock.time);
  const [a, b] = [referee.join(4), referee.join(4)];
  referee.begin();
  const at = referee.players.get(a)!.spot;
  const c = referee.street.game.world.chunkAt(at.x, at.z)!;
  const near = (it: { x: number; z: number }): number => Math.hypot(it.x - at.x, it.z - at.z);
  const { items } = c.data;
  const it = items.filter((q, k) => q.arch.need < 0.8 && q.roam === undefined && c.objs[k]).sort((p, q) => near(p) - near(q))[0]!;
  const index = items.indexOf(it);
  clock.time = 3;
  return { referee, clock, a, b, bite: { cx: c.cx, cz: c.cz, index, of: c.objs.length, kind: kindOf(it.arch.key), fate: Fate.Fell }, spot: { x: it.x, z: it.z, r: 1.2, vx: 0, vz: 0 } };
}

test('a bite counts once, and only where it can be', () => {
  const { referee, a, b, bite, spot } = court();
  const refused = (id: number, q: Bite): boolean => referee.report(id, packReport(own(spot, [q])))!.back !== null;
  expect(refused(a, { ...bite, kind: bite.kind ^ 1 }), 'something else stands there').toBe(true);
  expect(refused(a, { ...bite, of: bite.of + 1 }), 'there are not so many').toBe(true);
  expect(refused(a, { ...bite, cx: bite.cx + 60 }), 'too far away').toBe(true);
  expect(refused(a, { ...bite, fate: Fate.Lent }), 'only the streets lend').toBe(true);
  expect(refused(a, bite)).toBe(false);
  expect(refused(b, bite), 'somebody was first').toBe(true);
  expect(referee.report(9, packReport(own(spot, []))), 'nobody').toBeNull();
});

test('a page cannot put its hole anywhere, nor make it any size', () => {
  const { referee, clock, a, spot } = court();
  referee.report(a, packReport(own(spot, [])));
  const say = (s: Partial<Own['spot']>): Own['spot'] => {
    referee.report(a, packReport(own({ ...spot, ...s }, [])));
    return referee.players.get(a)!.spot;
  };
  const far = say({ x: spot.x + 1_000_000, r: 600 });
  expect(Math.hypot(far.x - spot.x, far.z - spot.z)).toBeLessThan(80);
  expect(far.r).toBeLessThan(6);
  for (let k = 0; k < 100; k++) {
    clock.time++;
    say({ x: spot.x + 1_000_000, r: 600 });
  }
  const s = referee.players.get(a)!.spot;
  expect(s.r).toBeLessThanOrEqual(22);
  expect(s.x - spot.x).toBeLessThan(100 * 90);
});

test('chunks that nobody has worked out are worked out one after the other', () => {
  const { referee, clock, a, bite, spot } = court();
  const { cutter } = referee.street.game.world;
  let cuts = 0;
  const cut = cutter.cut.bind(cutter);
  cutter.cut = (...at) => {
    cuts++;
    return cut(...at);
  };
  const bites = Array.from({ length: 30 }, (_, k): Bite => ({ ...bite, cx: bite.cx + 8 + (k % 6), cz: bite.cz + Math.floor(k / 6), fate: Fate.Gone }));
  expect(referee.report(a, packReport(own(spot, bites)))!.back).toBeNull();
  expect(cuts).toBe(0);
  clock.time += 0.1;
  for (let k = 0; k < 3; k++) referee.step();
  expect(cuts).toBeLessThan(12);
});

test('the first words are read with care', () => {
  const hello = { t: 'hello', protocol: PROTOCOL, world: 41, code: 'ABC234', token: '', seed: 7, season: 'winter', christmas: true, name: 3, look: 2, ticket: 'eyJ9.a-_b' };
  expect(readHello(JSON.stringify(hello))).toEqual(hello);
  for (const bad of [{ t: 'x' }, { code: 'abc' }, { code: 7 }, { token: 'zz' }, { seed: -1 }, { seed: 1.5 }, { season: 'x' }, { christmas: 1 }, { name: 'Bob' }, { name: -1 }, { name: NAMES.length }, { look: 1.5 }, { ticket: 'a b.c' }, { ticket: 'x'.repeat(3000) }]) expect(readHello(JSON.stringify({ ...hello, ...bad })), JSON.stringify(bad)).toBeNull();
  for (const bad of ['', '[]', 'null', '7', '{']) expect(readHello(bad)).toBeNull();
  expect(readCode(' abc-234 ')).toBe('ABC234');
  expect(readCode('ABC10O')).toBeNull();
  expect(readAsk('{"t":"score","n":-1}')).toBeNull();
  expect(readAsk('{"t":"sign","sign":"0"}')).toBeNull();
});

test('a city waits for two, and has no place for a third', () => {
  const table = new Table(2);
  const a = table.enter();
  expect(a.news).toMatchObject({ t: 'waiting', code: 'ABC234' });
  table.tick();
  const b = table.enter();
  expect(b.news).toMatchObject({ t: 'welcome', mates: [{ id: 1, score: 0, away: false, wait: 0 }] });
  expect(table.said.get(a.line)!.at(-1)).toMatchObject({ t: 'welcome', id: 1 });
  expect(table.enter().news).toEqual({ t: 'no', why: 'full' });
  expect(table.enter('0'.repeat(32)).news).toEqual({ t: 'no', why: 'gone' });
});

test('nobody has the name of somebody else, in any language', () => {
  expect(distinct(4, [])).toBe(4);
  expect(distinct(4, [4])).toBe(5);
  expect(distinct(NAMES.length - 1, [NAMES.length - 1, 0])).toBe(1);
  expect(distinct('Bob', ['Alice', 2])).toBe('Bob');
  // Two profiles, or a profile that is called like something in the list.
  for (const others of [['bob '], ['BOB']]) expect(typeof distinct('Bob', others)).toBe('number');
  expect(typeof distinct('buca timida', [0])).toBe('number');
  expect(distinct(0, ['Shy Pothole'])).toBe(1);
  const all = NAMES.flat().map((t) => t.toLowerCase());
  expect(new Set(all).size).toBe(all.length);
  for (const t of NAMES.flat()) expect(t.length).toBeLessThanOrEqual(LONGEST_NAME);
  expect([written(0, 'en'), written(0, 'it'), written('Bob', 'it')]).toEqual(['Shy Pothole', 'Buca Timida', 'Bob']);
});

test('everybody hears what the others are called', () => {
  const table = new Table(3);
  const a = table.enter('', { name: 4, look: 1 });
  const b = table.enter('', { name: 4, look: 2 });
  expect(b.news).toMatchObject({ t: 'welcome', name: 5, mates: [{ id: 1, name: 4, look: 1 }] });
  expect(table.said.get(a.line)!.at(-1)).toMatchObject({ t: 'welcome', name: 4, mates: [{ id: 2, name: 5, look: 2 }] });
  const { token } = b.news as Welcome;
  table.enter('', { name: 'Bob', look: 0 });
  expect(table.said.get(a.line)!.at(-1)).toEqual({ t: 'joined', id: 3, name: 'Bob', look: 0 });
  // Whoever comes back is who they were.
  table.session.lost(b.line);
  expect(table.enter(token, { name: 9, look: 9 }).news).toMatchObject({ t: 'welcome', id: 2, name: 5 });
});

/** Two players who are in, and their first words from the session. */
function two(): { table: Table; a: number; b: number; key: string } {
  const table = new Table(2);
  const a = table.enter();
  const b = table.enter();
  return { table, a: a.line, b: b.line, key: (b.news as Welcome).token };
}

test('who closes opens again, and when both are closed it is over', () => {
  const { table, a, b } = two();
  const heard = (line: number): News => table.said.get(line)!.at(-1)!;
  const pass = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1) {
      table.time += 1;
      table.session.tick();
    }
  };
  table.say(a, { t: 'score', n: 100 });
  table.say(b, { t: 'score', n: 40 });
  table.say(b, { t: 'closed' });
  expect(heard(a)).toEqual({ t: 'closed', id: 2, wait: REOPEN });
  pass(REOPEN - 1);
  expect(table.said.get(a)!.some((n) => n.t === 'open')).toBe(false);
  pass(2);
  expect(table.said.get(b)!.find((n) => n.t === 'open')).toMatchObject({ id: 2 });
  table.say(b, { t: 'closed' });
  table.say(a, { t: 'closed' });
  expect(heard(b)).toEqual({ t: 'over', scores: [[1, 100], [2, 40]], past: 0 });
  expect(table.session.over).toBe(true);
  expect([...table.shut].sort()).toEqual([a, b]);
});

test('a lost connection keeps its place for a while', () => {
  const { table, a, b, key } = two();
  table.say(b, { t: 'score', n: 40 });
  table.session.lost(b);
  expect(table.said.get(a)!.at(-1)).toEqual({ t: 'away', id: 2 });
  const back = table.enter(key);
  expect(back.news).toMatchObject({ t: 'welcome', id: 2, score: 40, token: key });
  expect(table.said.get(a)!.at(-1)).toEqual({ t: 'back', id: 2 });
  table.session.lost(back.line);
  table.time += HOLD + 1;
  table.session.tick();
  expect(table.said.get(a)!.some((n) => n.t === 'left' && n.past === 40)).toBe(true);
  expect(table.enter(key).news).toEqual({ t: 'no', why: 'gone' });
  table.say(a, { t: 'bye' });
  expect(table.session.over).toBe(true);
});

test('signs arrive, but not too many, and nonsense breaks the line', () => {
  const { table, a, b } = two();
  const signs = (): number => table.said.get(a)!.filter((n) => n.t === 'sign').length;
  table.say(b, { t: 'sign', sign: 1 });
  table.say(b, { t: 'sign', sign: 2 });
  expect(signs()).toBe(1);
  expect(table.say(b, { t: 'sign', sign: 9 })).toBe(false);
  expect(table.shut.has(b)).toBe(true);
  // Far more than any page sends.
  let n = 0;
  while (table.say(a, { t: 'score', n })) n++;
  expect(n).toBeLessThan(200);
});

test('a hole that opens again is no larger than it is told to be', () => {
  const table = new Table();
  table.sit(0);
  const { game } = table.pages[0]!;
  game.mass = 500;
  game.hunger = 0;
  game.over = true;
  game.update(1 / 30, 1, 0);
  expect(game.over).toBe(true);
  game.reopen(game.hole.x + 30, game.hole.z, 1.5);
  expect(game.over).toBe(false);
  expect(game.hole.r).toBeCloseTo(1.5, 2);
  expect(game.hunger).toBeGreaterThan(50);
  game.update(1 / 30, 1, 0);
  expect(game.attention).toBeLessThan(1);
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
  table.time += 3;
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

test('whoever falls in is not in the street any more, in the same step', () => {
  const table = new Table();
  table.sit(0);
  table.sit(0);
  table.rest();
  const { game, company } = table.pages[0]!;
  const { visitors } = game.people;
  expect(visitors.length).toBeGreaterThan(1);
  const [{ obj }] = visitors as [(typeof visitors)[0]];
  company.streets!.offer((o) => o === obj);
  // The sounds go through this list before the next step.
  expect(visitors.length).toBeGreaterThan(0);
  expect(visitors.every((w) => w.obj && w.obj !== obj)).toBe(true);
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
  // It drives on meanwhile, and may soon be out of sight.
  for (let k = 0; k < 60 && !shown(a).has(large); k++) table.rest(1);
  expect(shown(a).has(large)).toBe(true);
  expect(shown(b).has(large)).toBe(true);
  expect(table.referee.players.get(a.id)!.refused).toBe(1);
  // Now it is large enough, and the car right beside it.
  a.game.hole.r = 6;
  for (let k = 0; k < 4; k++) table.rest();
  const id = pick();
  const o = shown(a).get(id)!;
  Object.assign(a.game.hole, { x: o.x, z: o.z });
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
