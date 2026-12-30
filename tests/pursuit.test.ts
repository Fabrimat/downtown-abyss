/** The Department in a shared city: each hole has a file and pursuers of its own. */
import { expect, test } from 'vitest';
import type { Welcome } from '../src/net/company';
import type { Own } from '../src/net/protocol';
import { REOPEN } from '../src/net/session';
import { ASLEEP, LONGEST } from '../src/net/street';
import { BUDGET, REINFORCED } from '../src/sim/airlift';
import { ARCH } from '../src/sim/archetypes';
import type { Eye } from '../src/sim/around';
import { Chase, SITE } from '../src/sim/chase';
import { CORDON_TIME } from '../src/sim/cordon';
import { massForRadius } from '../src/sim/rules';
import type { Car, Traffic, TrafficEnv } from '../src/sim/traffic';
import type { Obj } from '../src/sim/world';
import { Table } from './table';

/** Two pages, of which the first one is wanted. */
function wanted(attention = 3, headings = [0.7, 3.8]): { table: Table; a: Table['pages'][0]; b: Table['pages'][0]; play(seconds: number): void } {
  const table = new Table();
  for (const h of headings) table.sit(h);
  const [a, b] = table.pages as [Table['pages'][0], Table['pages'][0]];
  const play = (seconds: number): void => {
    for (let k = 0; k < seconds * 2; k++) {
      for (const p of [a, b]) p.game.hunger = 90;
      if (!a.game.over) a.game.attention = attention;
      b.game.attention = 0;
      table.play(0.5);
    }
  };
  return { table, a, b, play };
}
const after = (t: Table, id: number): number => t.referee.street.game.traffic.cars.filter((c) => c.active && c.hunter && c.prey === t.referee.street.eye(id)).length;

test('the mixers follow the one they were sent for, and nobody else', () => {
  // This way there are roads all around, and they do not have to come from far away one by one.
  const { table, a, b, play } = wanted(3, [2.2, 5.1]);
  let most = 0;
  let poured = false;
  for (let k = 0; k < 60 && !(most > 1 && poured); k++) {
    play(1);
    most = Math.max(most, a.game.crews.mixers);
    poured ||= a.game.crews.patches.some((p) => p.active);
    expect(b.game.crews.mixers).toBe(0);
    expect(after(table, b.id)).toBe(0);
    expect(after(table, a.id)).toBeLessThanOrEqual(3);
  }
  expect(most).toBeGreaterThan(1);
  expect(poured).toBe(true);
  // One of them has had enough, and drives on like everybody else, for all.
  const c = a.game.traffic.cars.find((q) => q.active && q.hunter)!;
  const { id } = [...a.company.streets!.all()].find(({ obj }) => obj === c.obj)!;
  const { ids, game } = table.referee.street as unknown as { ids: Map<number, { o: Obj }>; game: Table['pages'][0]['game'] };
  const there = game.traffic.cars.find((q) => q.active && q.obj === ids.get(id)!.o)!;
  expect(there.hunter).toBe(true);
  a.game.crews.dismiss(c);
  table.play(0.5);
  expect(c.hunter).toBe(false);
  expect(there.hunter).toBe(false);
  expect(there.prey).toBeNull();
  // Nobody is left when the case is closed.
  a.game.attention = 0;
  table.play(1);
  expect(a.game.crews.mixers).toBe(0);
  expect(after(table, a.id)).toBe(0);
});

/** The trucks of the site around a hole, as the streets have them. */
const trucks = (t: Table, id: number): Car[] => t.referee.street.game.traffic.cars.filter((c) => c.active && c.duty && c.prey === t.referee.street.eye(id) && c.obj.arch === ARCH.truck);

/** The big operation has begun around the first page. */
function besieged(): ReturnType<typeof wanted> {
  const all = wanted(5);
  // It stands there and waits for help.
  all.a.auto.update = () => void ([all.a.auto.ix, all.a.auto.iz] = [0, 0]);
  for (const p of [all.a, all.b]) p.game.mass = massForRadius(4);
  for (let k = 0; k < 60 && all.a.game.crews.air.siege.phase === 'none'; k++) all.play(0.5);
  expect(all.a.game.crews.air.siege.phase).toBe('warn');
  return all;
}

/** The friend stands somewhere else, where no truck comes close by itself. */
function aside({ table, a, b }: ReturnType<typeof wanted>): void {
  b.auto.update = () => void ([b.auto.ix, b.auto.iz] = [0, 0]);
  place(table, b, a.game.hole.x + 90, a.game.hole.z);
}

/** As if the page of this player had let it fall into its hole. */
function eat(t: Table, id: number, c: Car): void {
  const { street } = t.referee;
  const n = [...(street as unknown as { ids: Map<number, { o: Obj }> }).ids].find(([, k]) => k.o === c.obj)![0];
  expect(street.caught(id, [n], () => true)).toBe(1);
}

test('a friend who eats the trucks of the site stops the big operation', () => {
  const both = besieged();
  aside(both);
  const { table, a, b, play } = both;
  const all = (seconds: number): void => {
    for (let k = 0; k < seconds && trucks(table, a.id).length < 3; k++) play(1);
  };
  all(40);
  expect(trucks(table, a.id).length).toBe(3);
  expect(trucks(table, b.id).length).toBe(0);
  expect(b.company.friends.get(a.id)!.siege).toBe(true);
  // One that the hunted hole has itself does not count, and another one comes.
  const helped = (): number => table.said.get(b.line)!.filter((n) => n.t === 'helped').length;
  const already = helped();
  eat(table, a.id, trucks(table, a.id)[0]!);
  play(0.5);
  expect(helped()).toBe(already);
  all(40);
  expect(trucks(table, a.id).length).toBe(3);
  const { air } = a.game.crews;
  for (let n = 1; n <= 3; n++) {
    expect(air.siege.phase).not.toBe('none');
    eat(table, b.id, trucks(table, a.id)[0]!);
    play(0.2);
    expect(helped()).toBe(already + n);
  }
  for (let k = 0; k < 40 && air.siege.phase !== 'none'; k++) table.play(0.5);
  expect(air.siege.phase).toBe('none');
  expect(a.game.over).toBe(false);
  table.play(0.5);
  expect(trucks(table, a.id).length).toBe(0);
  expect(b.company.friends.get(a.id)!.siege).toBe(false);
});

test('vans come to the friend, and only during the operation', () => {
  const { table, a, b, play } = besieged();
  const vans = (p: Table['pages'][0]): Car[] => p.game.traffic.cars.filter((c) => c.active && c.guard);
  for (let k = 0; k < 40 && vans(b).length === 0; k++) play(1);
  expect(vans(b).length).toBeGreaterThan(0);
  expect(vans(a).length).toBe(0);
  expect(b.game.site).not.toBeNull();
  a.game.attention = 0;
  a.game.crews.air.abandon();
  for (let k = 0; k < 60 && a.game.crews.air.siege.phase !== 'none'; k++) table.play(0.5);
  table.play(1);
  expect(vans(b).length).toBe(0);
  expect(b.game.site).toBeNull();
});

test('a fence holds a hole back until it is eaten', () => {
  const { game } = wanted().b;
  const cordon = game.cordon!;
  const { hole } = game;
  const van = { active: true, guard: true, obj: { x: hole.x, z: hole.z } } as unknown as Car;
  (cordon as unknown as { cars: Car[] }).cars = [van];
  const site = { x: hole.x, z: hole.z + 200, r: 2 };
  hole.vx = hole.vz = 0;
  cordon.update(0.1, hole, site);
  expect(cordon.phase).toBe('mark');
  cordon.update(CORDON_TIME + 0.1, hole, site);
  expect(cordon.phase).toBe('up');
  const fences = game.world.strays.filter((o) => o.arch === ARCH.fence);
  expect(fences.length).toBeGreaterThan(0);
  const o = fences[0]!;
  // It fits into the hole that it is there for.
  expect(o.need).toBeLessThan(hole.r);
  const before = { ...hole, x: o.x, z: o.z - hole.r * 0.7 };
  expect(cordon.hold(before, 0, 5)[1]).toBeLessThan(1);
  // Along it, away from it, and past its end.
  expect(cordon.hold(before, 5, 0)).toEqual([5, 0]);
  expect(cordon.hold(before, 0, -5)).toEqual([0, -5]);
  expect(cordon.hold({ ...before, x: o.x + 100 }, 0, 5)).toEqual([0, 5]);
  for (const f of fences) game.world.destroy(f);
  expect(cordon.hold(before, 0, 5)).toEqual([0, 5]);
  cordon.update(0.1, hole, site);
  expect(cordon.phase).toBe('none');
});

test('a hole that closes, or whose page is away, is not hunted', () => {
  const { table, a, play } = wanted(4);
  for (let k = 0; k < 40 && after(table, a.id) === 0; k++) play(1);
  expect(after(table, a.id)).toBeGreaterThan(0);
  a.game.over = true;
  a.company.close();
  table.play(1);
  expect(after(table, a.id)).toBe(0);
  expect(a.game.crews.lid.phase).toBe('idle');
  table.play(REOPEN);
  expect(a.game.over).toBe(false);
  expect(a.game.attention).toBeLessThan(1);
  // There is some peace at first.
  expect(a.game.crews.air.truce).toBeGreaterThan(0);
  a.game.crews.air.truce = 0;
  for (let k = 0; k < 60 && after(table, a.id) === 0; k++) play(1);
  expect(after(table, a.id)).toBeGreaterThan(0);
  table.session.lost(a.line);
  table.session.tick();
  table.time += 0.1;
  table.session.tick();
  expect(after(table, a.id)).toBe(0);
});

/** Puts a hole somewhere else, for its page and for the session. */
function place(table: Table, p: Table['pages'][0], x: number, z: number): void {
  const to = { x, z, r: p.game.hole.r, vx: 0, vz: 0 };
  Object.assign(p.game.hole, to);
  p.game.prepare();
  // Nobody may jump, so the referee has to be told.
  const { players } = table.referee as unknown as { players: Map<number, { spot: object }> };
  players.get(p.id)!.spot = { ...to };
  table.referee.street.put(p.id, to);
}

/** Both stand still, `metres` from each other. */
function pair(metres: number): { table: Table; a: Table['pages'][0]; b: Table['pages'][0]; hot(seconds: number): void } {
  const { table, a, b } = wanted(0);
  for (const p of [a, b]) {
    p.auto.update = () => void ([p.auto.ix, p.auto.iz] = [0, 0]);
    p.game.mass = massForRadius(4);
  }
  const { hole } = a.game;
  place(table, b, hole.x + metres, hole.z);
  const hot = (seconds: number): void => {
    for (let k = 0; k < seconds * 2; k++) {
      for (const p of [a, b]) {
        p.game.hunger = 90;
        p.game.attention = Math.max(p.game.attention, 4.3);
      }
      table.play(0.5);
    }
  };
  return { table, a, b, hot };
}

test('there is one common file only when both are highly wanted', () => {
  const { table, a, b, hot } = pair(20);
  a.game.attention = 4.3;
  table.play(1);
  expect(a.company.shares).toBe(false);
  expect(a.game.crews.air.final).toBe(false);
  hot(1.5);
  for (const p of [a, b]) {
    expect(p.company.joint).toEqual({ ids: [a.id, b.id], close: true });
    expect(p.game.crews.air.final).toBe(true);
    expect(p.game.crews.air.pace).toBeGreaterThan(1);
  }
  // Nobody is kept away, and there are trucks around both.
  const around = (): number[] => [a, b].map((p) => trucks(table, p.id).length);
  for (let k = 0; k < 40 && around().some((n) => n < 3); k++) hot(1);
  expect(around()).toEqual([3, 3]);
  expect(table.referee.street.game.traffic.cars.some((c) => c.active && c.duty && c.obj.arch === ARCH.van)).toBe(false);
  // What one eats around the other counts for both, and with the last one it is over for both.
  eat(table, b.id, trucks(table, a.id)[0]!);
  hot(0.5);
  for (const p of [a, b]) expect(table.said.get(p.line)!.filter((n) => n.t === 'helped')).toEqual([{ t: 'helped', ids: [a.id, b.id], by: b.id, left: 5 }]);
  for (let k = 0; k < 2; k++) eat(table, b.id, trucks(table, a.id)[0]!);
  for (let k = 0; k < 3; k++) eat(table, a.id, trucks(table, b.id)[0]!);
  for (let k = 0; k < 40 && [a, b].some((p) => p.game.crews.air.siege.phase !== 'none'); k++) table.play(0.5);
  table.play(1);
  for (const p of [a, b]) {
    expect(p.game.crews.air.siege.phase).toBe('none');
    expect(p.company.shares).toBe(false);
    expect(p.game.crews.air.pace).toBe(1);
  }
});

test('apart from each other the Department has to divide itself', () => {
  const { table, a, b, hot } = pair(150);
  hot(2);
  expect(a.company.joint).toEqual({ ids: [a.id, b.id], close: false });
  expect(b.game.crews.air.pace).toBeLessThan(1);
  const both = (): number[] => [a, b].map((p) => after(table, p.id));
  for (let k = 0; k < 40 && both().some((n) => n < 2); k++) hot(1);
  expect(both()).toEqual([2, 2]);
  hot(5);
  for (const n of both()) expect(n).toBeLessThanOrEqual(2);
  // Each of them has its own mixers around it, and not those of the other one.
  for (const [p, o] of [[a, b], [b, a]] as const) {
    const near = (q: typeof a, c: Car): number => Math.hypot(c.obj.x - q.game.hole.x, c.obj.z - q.game.hole.z);
    const mine = table.referee.street.game.traffic.cars.filter((c) => c.active && c.hunter && c.prey === table.referee.street.eye(p.id));
    expect(mine.some((c) => near(p, c) < near(o, c))).toBe(true);
  }
  // One is through with it: for the other one it goes on, and there is somebody to help.
  expect(a.company.shares).toBe(true);
  b.game.crews.air.abandon();
  for (let k = 0; k < 40 && b.game.crews.air.siege.phase !== 'none'; k++) table.play(0.5);
  table.play(1);
  expect(a.company.shares).toBe(false);
  expect(a.game.crews.air.siege.phase).not.toBe('none');
  expect(b.game.site).not.toBeNull();
});

test('an operation that is on already gets reinforcements, once', () => {
  const { table, a, b, hot } = pair(20);
  const { air } = a.game.crews;
  for (let k = 0; k < 40 && air.siege.phase !== 'on'; k++) {
    a.game.attention = 5;
    table.play(0.5);
  }
  expect(b.company.shares).toBe(false);
  const { need } = air.siege;
  air.siege.t = 5;
  hot(1);
  expect(b.company.shares).toBe(true);
  expect(air.siege.need).toBe(need + REINFORCED);
  expect(air.siege.t).toBeGreaterThan(BUDGET - 3);
  // The same word again, as after a lost connection.
  air.call();
  expect(air.siege.need).toBe(need + REINFORCED);
});

test('a truck that is eaten holds the cork up, whatever it is doing just then', () => {
  /** Seconds from the end of one cork until the next one is aimed. */
  const pause = (seconds: number): number => {
    const { a, table } = besieged();
    // Trucks drive into the friend beside it as well. Here those do not count.
    table.referee.street.game.chase.eaten = () => null;
    const { air } = a.game.crews;
    const until = (holds: () => boolean): number => {
      const from = table.time;
      for (let k = 0; k < 1200 && !holds(); k++) {
        a.game.hunger = 90;
        table.play(1 / 30);
      }
      expect(holds()).toBe(true);
      return table.time - from;
    };
    // The next cork misses, and while it lies there somebody eats a truck.
    until(() => air.lid.big && air.lid.phase === 'fall');
    a.game.hole.x += 30;
    until(() => air.lid.phase === 'rest');
    air.siege.t = 60;
    air.hinder(seconds);
    return until(() => air.lid.phase === 'aim');
  };
  const more = pause(10) - pause(0);
  expect(more).toBeGreaterThan(9.5);
  expect(more).toBeLessThan(10.5);
});

test('nobody can call back an operation that a friend has ended', () => {
  const { a } = besieged();
  const { air } = a.game.crews;
  for (let k = 0; k < 40 && !air.lid.big; k++) a.game.update(0.25, 0, 0);
  const { need } = air.siege;
  air.abandon();
  air.call();
  expect(air.siege.need).toBe(need);
  expect(air.siege.t).toBeLessThanOrEqual(0);
});

test('close to each other more mixers come, and some drive home when the holes part', () => {
  const { table, a, b, hot } = pair(20);
  const count = (): number[] => [a, b].map((p) => after(table, p.id));
  for (let k = 0; k < 60 && count().some((n) => n < 4); k++) hot(1);
  expect(count()).toEqual([4, 4]);
  place(table, b, a.game.hole.x + 150, a.game.hole.z);
  hot(1);
  expect(a.company.joint).toEqual({ ids: [a.id, b.id], close: false });
  expect(count()).toEqual([2, 2]);
});

test('a page in the background is not hunted, and its friend is left alone', () => {
  const { table, a, b, play } = besieged();
  play(1);
  expect(b.game.site).not.toBeNull();
  a.game.update = () => undefined;
  a.company.update = () => undefined;
  table.play(ASLEEP + 1);
  expect(table.referee.street.eye(a.id)!.siege).toBe(false);
  expect(b.game.site).toBeNull();
  expect(after(table, a.id)).toBe(0);
});

test('a page cannot flood the others with operations, nor have one for ever', () => {
  const { table, a, b } = wanted(0);
  const { street } = table.referee;
  const seat = street.eye(a.id)!;
  const own = (siege: boolean): Own => ({ spot: { ...a.game.hole }, bites: [], caught: [], aspect: 1.6, zoom: 1, wanted: 3, siege, high: siege });
  a.company.update = () => undefined;
  const said = (): number => table.said.get(b.line)!.filter((n) => n.t === 'siege' && n.on).length;
  for (let k = 0; k < 100; k++) {
    street.look(a.id, own(k % 2 === 0));
    table.play(0.1);
  }
  expect(said()).toBeGreaterThan(0);
  expect(said()).toBeLessThanOrEqual(2);
  let on = 0;
  for (let k = 0; k < LONGEST + 60; k++) {
    street.look(a.id, own(true));
    if (seat.siege) on++;
    street.game.time++;
  }
  expect(on).toBeGreaterThan(LONGEST - 20);
  expect(on).toBeLessThanOrEqual(LONGEST + 2);
});

test('a short break does not begin the five minutes anew', () => {
  const { table, a } = wanted(0);
  const { street } = table.referee;
  const seat = street.eye(a.id)!;
  const look = (siege: boolean): void => street.look(a.id, { spot: { ...a.game.hole }, bites: [], caught: [], aspect: 1.6, zoom: 1, wanted: 3, siege, high: siege });
  let on = 0;
  for (let k = 0; k < LONGEST + 50; k++) {
    look(k % 50 !== 49);
    if (seat.siege) on++;
    street.game.time++;
  }
  expect(on).toBeGreaterThan(LONGEST * 0.7);
  expect(on).toBeLessThanOrEqual(LONGEST + 2);
  expect(seat.siege).toBe(false);
});

test('where no truck can get to one hole, the others still get theirs', () => {
  const eyes = [0, 200].map((x) => ({ x, z: 0, r: 4, wanted: 0, siege: true, high: true, away: false }) as unknown as Eye);
  const all = eyes.map((eye) => ({ x: eye.x, z: 0, r: 4, eye }) as unknown as TrafficEnv);
  const cars: Car[] = [];
  const spawn = (env: TrafficEnv, _far: number, _hunter: boolean, _scale: number, sent?: object): Car | null => {
    if (!sent || env.eye === eyes[0]) return null;
    const c = { active: true, hunter: false, turn: 0, obj: { x: env.x, z: 0 }, ...sent } as unknown as Car;
    cars.push(c);
    return c;
  };
  const chase = new Chase({ cars, spawn } as unknown as Traffic);
  for (let k = 0; k < 100; k++) chase.update(0.1, all);
  expect(cars.length).toBe(SITE);
});

test('the site waits for a page that is away', () => {
  const { table, a, b, play } = besieged();
  for (let k = 0; k < 40 && trucks(table, a.id).length < 3; k++) play(1);
  eat(table, b.id, trucks(table, a.id)[0]!);
  const seat = table.referee.street.eye(a.id)!;
  const { chase } = table.referee.street.game;
  const { sites } = chase as unknown as { sites: Map<Eye, { left: number }> };
  const env = { x: seat.x, z: seat.z, r: seat.r, eye: seat } as unknown as TrafficEnv;
  table.referee.street.spare(a.id);
  for (let k = 0; k < 60; k++) chase.update(1, [env]);
  expect(sites.get(seat)?.left).toBe(2);
  seat.away = false;
  for (let k = 0; k < 60; k++) chase.update(1, [env]);
  expect(sites.has(seat)).toBe(false);
});

test('without the motor pool half as many mixers come during a common operation', () => {
  const { table, a, b, hot } = pair(20);
  for (const p of [a, b]) p.game.crews.few = true;
  let most = 0;
  for (let k = 0; k < 60; k++) {
    hot(1);
    if (table.referee.street.joint().close) most = Math.max(most, after(table, a.id));
  }
  expect(most).toBeGreaterThan(0);
  expect(most).toBeLessThanOrEqual(2);
});

test('nobody is called to help between a common operation and the next', () => {
  const { table, a, b, hot } = pair(20);
  hot(40);
  const { street } = table.referee;
  const { session } = table;
  const said = table.said.get(b.line)!;
  const joint = street.joint();
  expect(joint.ids).toContain(a.id);
  const seat = street.eye(a.id)!;
  seat.siege = true;
  session.tick();
  said.length = 0;
  // In one step the operation is over and the common file is closed.
  street.step = () => undefined;
  seat.siege = false;
  street.joint = () => ({ ids: [], close: false });
  table.time += 1;
  session.tick();
  expect(said.filter((n) => n.t === 'siege' || n.t === 'joint').map((n) => n.t)).toEqual(['siege', 'joint']);
  // And the other way round.
  said.length = 0;
  seat.siege = true;
  street.joint = () => joint;
  table.time += 1;
  session.tick();
  expect(said.filter((n) => n.t === 'siege' || n.t === 'joint').map((n) => n.t)).toEqual(['joint', 'siege']);
});

test('after a lost connection the site is the same one', () => {
  const both = besieged();
  aside(both);
  const { table, a, b, play } = both;
  const site = (): Car[] => trucks(table, a.id);
  for (let k = 0; k < 40 && site().length < 3; k++) play(1);
  eat(table, b.id, site()[0]!);
  play(0.5);
  table.session.lost(a.line);
  const { line, news } = table.enter(a.company.welcome.token);
  table.pages.splice(table.pages.indexOf(a), 1);
  table.sitDown(line, news as Welcome, 0);
  const back = table.pages.at(-1)!;
  for (const p of [back, b]) p.auto.update = () => void ([p.auto.ix, p.auto.iz] = [0, 0]);
  let most = 0;
  let on = false;
  for (let k = 0; k < 50; k++) {
    back.game.hunger = b.game.hunger = 90;
    back.game.attention = 5;
    b.game.attention = 0;
    table.play(0.5);
    most = Math.max(most, site().length);
    on ||= back.game.crews.air.siege.phase === 'on';
  }
  expect(on).toBe(true);
  expect(most).toBe(2);
});

test('during the operation the vans put up fences in front of a friend who is further away', () => {
  const { table, a, b } = pair(90);
  let up = false;
  for (let k = 0; k < 120 && !up; k++) {
    for (const p of [a, b]) p.game.hunger = 90;
    a.game.attention = 5;
    b.game.attention = 0;
    table.play(0.5);
    up = b.game.cordon!.phase === 'up';
  }
  expect(up).toBe(true);
  expect(b.game.world.strays.some((o) => o.arch === ARCH.fence)).toBe(true);
  // It drives at them, and does not get through at once.
  const { cordon, hole } = b.game;
  const from = { x: hole.x, z: hole.z };
  Object.assign(hole, { x: cordon!.x - cordon!.fx * hole.r * 0.7, z: cordon!.z - cordon!.fz * hole.r * 0.7 });
  const held = cordon!.hold(hole, cordon!.fx * 5, cordon!.fz * 5);
  expect(Math.hypot(...held)).toBeLessThan(5);
  Object.assign(hole, from);
});
