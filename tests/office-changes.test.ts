/** What happens to the offices while the hole moves from one group to another. */
import { expect, test } from 'vitest';
import { Game } from '../src/sim/game';
import { Plan } from '../src/sim/plan/plan';

const now = (): number => performance.now();
/** In no order: that of the list depends on which face was planned first. */
const places = (list: readonly { x: number; z: number }[]) => list.map((q) => `${Math.round(q.x)} ${Math.round(q.z)}`).sort();

test('a second change of group before the first is complete keeps the last complete one', () => {
  const { postings, macro } = new Plan(3);
  while (!postings.work(1000, now));
  const home = places(postings.offices);
  let tick = 0;
  const step = () => ++tick;
  for (const held of [false, true]) {
    postings.follow(...macro.anchor(16, 0));
    expect(postings.work(1, step)).toBe(false);
    postings.follow(...macro.anchor(8, 14));
    // A course may be set now, on one of the marks that are shown.
    postings.follow(...macro.anchor(8, 14), held);
    expect(places(postings.offices)).toEqual(home);
    while (!postings.work(1, step)) expect(places(postings.offices)).toEqual(home);
    // While the course is set the old marks stay, also once the new group is known.
    if (held) expect(places(postings.offices)).toEqual(home);
    postings.follow(...macro.anchor(8, 14));
    expect(postings.offices).toHaveLength(4);
    expect(places(postings.offices)).not.toEqual(home);
    // And back home, again in two changes.
    postings.follow(...macro.anchor(16, 0));
    postings.follow(0, 0);
    while (!postings.work(1000, now));
    expect(places(postings.offices)).toEqual(home);
  }
}, 120_000);

test('offices around the hole are back after the city was streamed far away', () => {
  const { world, plan } = new Game({ seed: 3 });
  while (!plan.postings.work(1000, now));
  const office = plan.postings.offices[0]!;
  const hole = { x: office.x, z: office.z };
  const stream = (x: number, z: number): void => {
    while (!plan.prepare(x, z, 400, 1000, now));
    world.stream(x, z, 120, Infinity, hole);
  };
  stream(office.x, office.z);
  const there = [...world.offices.keys()];
  expect(there.length).toBeGreaterThan(0);
  // A tour or the title looks at another place than that of the hole.
  stream(office.x + 20_000, office.z);
  for (const id of there) expect(world.offices.has(id)).toBe(false);
  stream(office.x, office.z);
  expect([...world.offices.keys()]).toEqual(expect.arrayContaining(there));
}, 120_000);

test.runIf(process.env['STEPS'])('the longest step of planning near a new group', () => {
  for (const seed of [1, 2, 3, 4, 5]) {
    const plan = new Plan(seed);
    const times: number[] = [];
    for (const [a, b] of [[16, 0], [8, 14]] as const) {
      for (const [i, j] of plan.posts(a, b)) {
        const work = plan['begin'](i, j);
        for (;;) {
          const began = performance.now();
          const { done } = work.next();
          times.push(performance.now() - began);
          if (done) break;
        }
      }
    }
    const whole = times.reduce((s, t) => s + t, 0);
    times.sort((p, q) => q - p);
    console.log('STEPS', seed, times.length, times.slice(0, 4).map((t) => t.toFixed(1)).join(' '), `whole ${Math.round(whole)}`);
  }
}, 120_000);
