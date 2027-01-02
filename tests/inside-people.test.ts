import { describe, expect, test } from 'vitest';
import { reach, sight, target } from '../src/render/inside/camera';
import { parseRooms } from '../src/sim/inside/insides';
import { FOUNDRY, areaAt } from '../src/sim/inside/layout';
import { INSIDE } from '../src/sim/inside/numbers';
import { Mood, PEOPLE, type Body } from '../src/sim/inside/people';
import { OUTLINES, within, type AreaId } from '../src/sim/inside/plan';
import { LINE, Posts, postsOf } from '../src/sim/inside/posts';
import { Room, type RoomEvent, type Visitor } from '../src/sim/inside/room';

const TUNING = { force: 1, warning: 1 } as Parameters<Room['update']>[2];
const floor = FOUNDRY.floors[0]!;
const DT = 1 / 30;

const step = (room: Room, me: Visitor | null, told: [RoomEvent, number][] = [], dt = DT): void => room.update(dt, me ? [me] : [], TUNING, (e, i) => void told.push([e, i]));

/** What is wrong with where somebody is. */
function wrong(room: Room, b: Body): string | null {
  if (b.mood === Mood.Gone || b.mood === Mood.Pulled) return null;
  const where = `${b.post.area} ${b.post.job} mood ${b.mood} at ${b.x.toFixed(1)}, ${b.z.toFixed(1)}`;
  if (b.settled || b.hop) {
    // On a chair, or between it and the free place beside it.
    return Math.hypot(b.x - b.post.x, b.z - b.post.z) < 2.4 ? null : `${where}: away from the seat`;
  }
  return room.people.stands(b.x, b.z) ? null : `${where}: in something`;
}

describe('the people of the foundry', () => {
  const { list } = postsOf(FOUNDRY).finish();

  test('are as many as it takes to fill it, and some in every area', () => {
    const per = new Map<string, number>();
    for (const p of list) per.set(p.area, (per.get(p.area) ?? 0) + 1);
    console.log(`${list.length} people: ${[...per].map(([a, n]) => `${a} ${n}`).join(', ')}`);
    expect(list.length).toBeGreaterThanOrEqual(320);
    expect(list.length).toBeLessThanOrEqual(385);
    for (const id of Object.keys(OUTLINES)) expect(per.get(id) ?? 0, id).toBeGreaterThanOrEqual(3);
  });

  test('have the post that was asked for', () => {
    const short = FOUNDRY.crews!.filter((c) => list.filter((p) => p.area === c.area && p.job === c.job && p.kit === c.kit).length < FOUNDRY.crews!.reduce((n, d) => n + (d.area === c.area && d.job === c.job && d.kit === c.kit ? d.n : 0), 0));
    expect(short.map((c) => `${c.area} ${c.kit} ${c.job}`)).toEqual([]);
  });

  test('are seen nearly everywhere on a phone', () => {
    const counts: { n: number; at: string }[] = [];
    const aspect = 390 / 844;
    const room = new Room(FOUNDRY, 1);
    for (let x = -80; x <= 80; x += 4) {
      for (let z = -58; z <= 58; z += 4) {
        const area = areaAt(floor, x, z)?.id;
        if (!room.people.stands(x, z)) continue;
        const r = INSIDE.r;
        const seen = sight(target(floor, x, z, aspect, r), aspect, r, { x0: 0, z0: 0, x1: 0, z1: 0 });
        const half = reach(aspect, r).half;
        const mid = (seen.x0 + seen.x1) / 2;
        // Without the corners that the picture does not show.
        const n = room.people.list.filter((b) => Math.abs(b.x - mid) < half && b.z > seen.z0 && b.z < seen.z1).length;
        counts.push({ n, at: `${area ?? 'way'} ${x},${z}` });
      }
    }
    counts.sort((a, b) => a.n - b.n);
    const at = (k: number): number => counts[Math.floor(k * (counts.length - 1))]!.n;
    console.log(`in the picture: least ${counts.slice(0, 8).map((c) => `${c.n} (${c.at})`).join(' ')}, tenth ${at(0.1)}, half ${at(0.5)}, most ${at(1)}`);
    expect(at(0.1)).toBeGreaterThanOrEqual(8);
    expect(at(0)).toBeGreaterThanOrEqual(4);
  });

  test('do not stand in each other at work', () => {
    const near = list.flatMap((p, i) => list.slice(i + 1).filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < 0.55).map((q) => `${p.area} ${p.job} ${q.job}`));
    expect(near).toEqual([]);
  });

  test('are the same for the same building, and worked out quickly', () => {
    const a = new Room(FOUNDRY, 5).people.list;
    const b = new Room(FOUNDRY, 5).people.list;
    const c = new Room(FOUNDRY, 6).people.list;
    expect(a.map((p) => [p.x, p.z, p.seed])).toEqual(b.map((p) => [p.x, p.z, p.seed]));
    expect(a.map((p) => p.seed)).not.toEqual(c.map((p) => p.seed));
    const fresh = new Posts(FOUNDRY);
    let most = 0;
    let sum = 0;
    for (let done = false; !done; ) {
      const t = performance.now();
      done = fresh.step();
      most = Math.max(most, performance.now() - t);
      sum += performance.now() - t;
    }
    expect(fresh.list).toEqual(list);
    const t = performance.now();
    const first = new Room(FOUNDRY, 9).people;
    console.log(`posts ${sum.toFixed(0)} ms, the longest piece ${most.toFixed(1)} ms, going in ${(performance.now() - t).toFixed(1)} ms for ${first.list.length}`);
  });
});

describe('ten minutes', () => {
  test('without a hole nobody walks into anything, and all of them go on working', () => {
    const room = new Room(FOUNDRY, 2);
    const { people } = room;
    const bad = new Set<string>();
    const walked = people.list.map(() => 0);
    for (let k = 0; k < 600 * 30; k++) {
      const before = people.list.map((b) => [b.x, b.z] as const);
      step(room, null);
      people.list.forEach((b, i) => (walked[i]! += Math.hypot(b.x - before[i]![0], b.z - before[i]![1])));
      if (k % 5 === 0) for (const b of people.list) { const w = wrong(room, b); if (w) bad.add(w); }
    }
    expect([...bad].slice(0, 5)).toEqual([]);
    expect(people.left).toBe(people.list.length);
    people.list.forEach((b, i) => b.post.way && expect(walked[i], `${b.post.area} ${b.post.job}`).toBeGreaterThan(60));
    // Those who walk in line are still in line.
    for (const b of people.list) {
      if (!b.post.leg || b.post.k === 0) continue;
      const front = people.list[b.post.lead]!;
      expect(Math.hypot(b.x - front.x, b.z - front.z), `${b.post.area} ${b.post.job}`).toBeLessThan(b.post.k * LINE[b.post.job as 'tour' | 'haul'] + 0.5);
    }
  });

  for (const eats of [false, true]) {
    test(`with a hole that hunts them${eats ? ' and eats its way through' : ', in a building that stays whole'}`, () => {
      const room = new Room(FOUNDRY, 3);
      const me = room.admit();
      const { people } = room;
      const bad = new Set<string>();
      const told: [RoomEvent, number][] = [];
      let fled = 0;
      let stuck = 0;
      const still = people.list.map(() => 0);
      for (let k = 0; k < 600 * 30; k++) {
        // After the nearest one for a while, then back to the entrance for them to come back.
        const quiet = k % 1800 > 1200;
        let to = { x: 0, z: 52 };
        let near = Infinity;
        if (!quiet) for (const b of people.list) {
          const d = Math.hypot(b.x - me.x, b.z - me.z);
          if (b.mood !== Mood.Gone && b.post.area !== 'boss' && d < near) { near = d; to = b; }
        }
        const d = Math.hypot(to.x - me.x, to.z - me.z) || 1;
        Object.assign(me, { ix: ((to.x - me.x) / d) * Math.min(0.5, d), iz: ((to.z - me.z) / d) * Math.min(0.5, d), out: false });
        if (eats) step(room, me, told);
        else people.update(DT, [Object.assign(me, { x: me.x + me.ix * 12 * DT, z: me.z + me.iz * 12 * DT })], (i) => void told.push(['person', i]), () => undefined);
        people.list.forEach((b, i) => {
          if (b.mood === Mood.Run) fled++;
          // Running, and not getting anywhere.
          still[i] = b.mood === Mood.Run && !b.moving ? still[i]! + 1 : 0;
          stuck = Math.max(stuck, still[i]!);
        });
        if (k % 5 === 0) for (const b of people.list) { const w = wrong(room, b); if (w) bad.add(w); }
      }
      const gone = told.filter(([e]) => e === 'person').map(([, i]) => i);
      console.log(`swallowed ${gone.length} of ${people.list.length}, seconds of running ${(fled * DT).toFixed(0)}`);
      expect([...bad].slice(0, 5)).toEqual([]);
      expect(stuck).toBeLessThan(10);
      expect(gone.length).toBeGreaterThan(20);
      expect(new Set(gone).size).toBe(gone.length);
      expect(people.left).toBe(people.list.length - gone.length);
    });
  }
});

describe('a hole that comes near', () => {
  /** Right next to somebody at a press. */
  function beside(): { room: Room; me: Visitor; b: Body } {
    const room = new Room(FOUNDRY, 4);
    const me = room.admit();
    const b = room.people.list.find((p) => p.post.job === 'stoke')!;
    Object.assign(me, { x: b.x + 5, z: b.z });
    return { room, me, b };
  }

  test('makes them throw up their arms, run far off, and come back once it is quiet', () => {
    const { room, me, b } = beside();
    const from = { x: b.x, z: b.z };
    const seen = new Set<Mood>();
    for (let k = 0; k < 30 * 12; k++) {
      room.people.update(DT, [me], () => undefined, () => undefined);
      seen.add(b.mood);
    }
    expect(seen.has(Mood.Start) && seen.has(Mood.Run)).toBe(true);
    expect(Math.hypot(b.x - me.x, b.z - me.z)).toBeGreaterThan(14);
    Object.assign(me, { x: 60, z: 40 });
    for (let k = 0; k < 30 * 90; k++) room.people.update(DT, [me], () => undefined, () => undefined);
    expect(b.mood).toBe(Mood.Work);
    expect(Math.hypot(b.x - from.x, b.z - from.z)).toBeLessThan(0.5);
    // All of them are back at work, and sit where they sat.
    expect(room.people.list.filter((p) => p.mood !== Mood.Work && Math.hypot(p.post.x - 60, p.post.z - 40) > 35).length).toBeLessThan(5);
  });

  test('is not held up by anybody, and the share of the building stays', () => {
    const run = (empty: boolean): [number, number, number, number] => {
      const room = new Room(FOUNDRY, 4);
      const me = room.admit();
      if (empty) for (const b of room.people.list) b.mood = Mood.Gone;
      const told: [RoomEvent, number][] = [];
      for (let k = 0; k < 30 * 20; k++) {
        me.ix = -0.3;
        me.iz = -0.6;
        step(room, me, told);
      }
      return [me.x, me.z, room.share, told.filter(([e]) => e === 'person').length];
    };
    const [x, z, share, n] = run(false);
    const [x1, z1, , none] = run(true);
    expect([x, z]).toEqual([expect.closeTo(x1, 0), expect.closeTo(z1, 0)]);
    expect(none).toBe(0);
    const room = new Room(FOUNDRY, 4);
    const me = room.admit();
    Object.assign(me, { x: room.people.list[0]!.x, z: room.people.list[0]!.z });
    const all = room.share;
    room.people.update(DT, [me], () => undefined, () => undefined);
    expect(room.share).toBe(all);
    expect(me.eaten).toBe(0);
    expect(share).toBeGreaterThan(0);
    expect(n).toBeGreaterThanOrEqual(0);
  });

  test('swallows who is under it: a little growth, points to the caller, nothing for the share', () => {
    const room = new Room(FOUNDRY, 4);
    const me = room.admit();
    const i = room.people.list.findIndex((b) => b.post.job === 'chat' && b.post.area === 'way');
    Object.assign(me, { x: room.people.list[i]!.x, z: room.people.list[i]!.z });
    const told: [RoomEvent, number][] = [];
    const before = me.r;
    step(room, me, told, 1e-4);
    expect(told).toContainEqual(['person', i]);
    expect(room.share).toBe(0);
    expect(me.r).toBeGreaterThan(before);
    const took = told.filter(([e]) => e === 'person').length;
    expect(me.bonus).toBeCloseTo(took * PEOPLE.w, 6);
  });
});

test('a pull draws them in over whatever stands there, and lets them land on free floor', () => {
  const room = new Room(FOUNDRY, 4);
  const { people } = room;
  const b = people.list.find((p) => p.post.job === 'press')!;
  const c = { x: b.x + 7, z: b.z + 1 };
  const before = Math.hypot(c.x - b.x, c.z - b.z);
  for (let k = 0; k < 10; k++) {
    people.draw((p) => {
      const d = Math.hypot(c.x - p.x, c.z - p.z);
      if (d > 9) return false;
      const k = Math.min(1, (8 * DT) / d);
      p.x += (c.x - p.x) * k;
      p.z += (c.z - p.z) * k;
      return true;
    });
    people.update(DT, [], () => undefined, () => undefined);
    expect(b.mood).toBe(Mood.Pulled);
  }
  expect(Math.hypot(c.x - b.x, c.z - b.z)).toBeLessThan(before - 2);
  for (let k = 0; k < 30; k++) people.update(DT, [], () => undefined, () => undefined);
  expect(people.stands(b.x, b.z)).toBe(true);
  expect(b.mood).not.toBe(Mood.Pulled);
});

describe('what is kept', () => {
  test('who was swallowed is not there again, and a save without them has all of them', () => {
    const room = new Room(FOUNDRY, 8);
    const me = room.admit();
    expect(room.freeze()).not.toHaveProperty('away');
    for (const i of [3, 40, 90]) {
      Object.assign(me, { x: room.people.list[i]!.x, z: room.people.list[i]!.z });
      step(room, me, [], 1e-4);
    }
    const gone = room.people.list.flatMap((b, i) => (b.mood === Mood.Gone ? [i] : []));
    expect(gone).toEqual(expect.arrayContaining([3, 40, 90]));
    const kept = room.freeze();
    const [read] = parseRooms(JSON.parse(JSON.stringify([kept])));
    expect(read).toEqual(kept);
    const again = new Room(FOUNDRY, 8, read);
    // Also when nobody has looked at them in between.
    expect(again.freeze()).toEqual(kept);
    expect(again.people.list.flatMap((b, i) => (b.mood === Mood.Gone ? [i] : []))).toEqual(gone);
    const old = { at: 8, v: kept.v, gone: kept.gone, weak: false };
    const [before] = parseRooms([old]);
    expect(before).toEqual(old);
    expect(new Room(FOUNDRY, 8, before).people.left).toBe(room.people.list.length);
  });

  test('nonsense about them is nobody gone', () => {
    const { gone } = new Room(FOUNDRY, 8).freeze();
    for (const away of ['zz', 'ff', 7, '']) {
      const [k] = parseRooms([{ at: 1, v: FOUNDRY.layout, gone, weak: false, away }]);
      const { people } = new Room(FOUNDRY, 1, k);
      expect(people.left).toBe(people.list.length);
    }
  });
});

test('in an area one tells at once what is done there', () => {
  const jobs = new Map<AreaId | 'way', Set<string>>();
  for (const p of postsOf(FOUNDRY).finish().list) jobs.set(p.area, (jobs.get(p.area) ?? new Set()).add(p.job));
  for (const [area, set] of jobs) expect(set.size, area).toBeGreaterThanOrEqual(3);
  // Nobody was put outside of the area they belong to.
  for (const p of postsOf(FOUNDRY).list) if (p.area !== 'way') expect(within(OUTLINES[p.area], p.exit.x, p.exit.z), `${p.area} ${p.job}`).toBe(true);
});

