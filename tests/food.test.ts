/** Food in people's hands: what is sold where and when, who holds it, and what falls to the ground. */
import { describe, expect, test } from 'vitest';
import { hash, hash01 } from '../src/core/rng';
import { BONE, CLIPS, bake, rotate, type ClipName, type Turn, type Vec } from '../src/render/gait';
import { LEFT, PIECES, STEP, make, pieces } from '../src/render/tailor';
import { HABITS } from '../src/render/wardrobe';
import { ARCH } from '../src/sim/archetypes';
import { KITCHENS } from '../src/sim/eateries';
import { AID, AIDS, HELD, HOLD, JOB, ROLES, chill, dropOf, type Held } from '../src/sim/folk';
import { FOODS, MENUS, SNACKS, foodOf, sellerNear, serve, type Seller } from '../src/sim/food';
import { DAY_LENGTH, Game } from '../src/sim/game';
import { DROPPED } from '../src/sim/people';
import { scoreFor } from '../src/sim/rules';
import { FRONT } from '../src/sim/solids';
import { CH } from '../src/sim/terrain';
import { World, type Obj } from '../src/sim/world';
import { born } from './census';
import { layers } from './inside';
import { DT, massFor, onStreet, walker } from './places';

/** Places that stand in the city today. The others wait for shops of their own. */
const STANDING: readonly Seller[] = ['street', 'table', 'foodtruck', 'stall', 'kiosk', 'beachbar', 'icecart', 'corner'];
const DAY = { morning: 0.12, noon: 0.27, afternoon: 0.45, evening: 0.62, night: 0.85 } as const;
const SEASONS = { summer: [0, 1], spring: [0, 0], winter: [1, 0] } as const;

/** All that one kind of place hands out. */
function sold(seller: Seller, day: number, cold: number, heat: number): Set<Held> {
  const out = new Set<Held>();
  for (let k = 0; k < 100; k++) {
    const food = foodOf(seller, day, cold, heat, k / 100);
    if (food) out.add(food);
  }
  return out;
}

describe('what is sold', () => {
  test('every food can be got somewhere in the city of today', () => {
    const got = new Set<Held>();
    for (const seller of STANDING) for (const day of Object.values(DAY)) for (const [cold, heat] of Object.values(SEASONS)) for (const f of sold(seller, day, cold, heat)) got.add(f);
    expect([...FOODS].filter((f) => !got.has(f))).toEqual([]);
  });

  test('it fits the time and the season', () => {
    const all = (day: number, cold: number, heat: number): Set<Held> => new Set((Object.keys(MENUS) as Seller[]).flatMap((s) => [...sold(s, day, cold, heat)]));
    for (const [name, day] of Object.entries(DAY)) {
      expect(all(day, 0, 1).has('croissant'), name).toBe(name === 'morning');
      expect(all(day, 0, 1).has('popcorn'), name).toBe(name === 'afternoon' || name === 'evening');
      expect(all(day, 0, 1).has('chips'), name).toBe(name === 'noon' || name === 'evening' || name === 'night');
      expect(all(day, 1, 0).has('icecream'), name).toBe(false);
      expect(all(day, 1, 0).has('drink'), name).toBe(false);
      expect(all(day, 0, 0).has('icecream'), name).toBe(false);
    }
    expect(all(DAY.noon, 0, 1).has('icecream')).toBe(true);
  });
});

interface Eater {
  o: Obj;
  near: boolean;
}

/** People of the plan and as many walkers in the same squares, in several cities, served as in the game. */
function crowd(day: number, cold: number, heat: number, reach = 4): Eater[] {
  const out: Eater[] = [];
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const { cutter } = new World(seed);
    for (let i = -reach; i <= reach; i++) {
      for (let j = -reach; j <= reach; j++) {
        const { items } = cutter.cut(i, j);
        const add = (o: Obj, x: number, z: number): void => {
          const seller = sellerNear([items], x, z);
          // Nobody eats ice cream in the snow.
          chill(o, cold);
          serve(o, seller, day, cold, heat);
          out.push({ o, near: !!seller });
        };
        for (const it of items) {
          if (it.arch.cat !== 'people') continue;
          const o = born(it.arch.key, hash(seed, Math.round(it.x * 8), Math.round(it.z * 8), 41), cutter.areaAt(it.x, it.z) ?? 'suburbs', 0, it.folk?.role, true, it.folk?.act);
          if (it.folk?.held !== undefined) o.held = HOLD[it.folk.held];
          add(o, it.x, it.z);
        }
        for (let k = 0; k < 4; k++) {
          const look = hash(seed, i, j, 42 + k);
          const x = (i + hash01(look, 1)) * CH;
          const z = (j + hash01(look, 2)) * CH;
          add(born('person', look, cutter.areaAt(x, z) ?? 'suburbs'), x, z);
        }
      }
    }
  }
  return out;
}

const part = (list: readonly Eater[], is: (e: Eater) => boolean): number => list.filter(is).length / Math.max(1, list.length);
const eats = (e: Eater): boolean => FOODS.has(HELD[e.o.held]!);
const pct = (v: number): string => `${(v * 100).toFixed(1)}`;

describe('who has food', () => {
  test('about one in eight at most, and one in three beside a place that sells it', { timeout: 180_000 }, () => {
    const lines = ['time season | people | with food | beside a place | elsewhere | coffee | share beside'];
    const counts = new Map<Held, number>();
    let sum = 0;
    let n = 0;
    for (const [season, [cold, heat]] of Object.entries(SEASONS)) {
      for (const [name, day] of Object.entries(DAY)) {
        const all = crowd(day, cold, heat);
        const near = all.filter((e) => e.near);
        const far = all.filter((e) => !e.near);
        lines.push(`${name} ${season} | ${all.length} | ${pct(part(all, eats))} | ${pct(part(near, eats))} | ${pct(part(far, eats))} | ${pct(part(all, (e) => e.o.held === HOLD.coffee))} | ${pct(near.length / all.length)}`);
        for (const e of all) if (eats(e)) counts.set(HELD[e.o.held]!, (counts.get(HELD[e.o.held]!) ?? 0) + 1);
        sum += part(all, eats);
        n++;
        expect(part(all, eats), `${name} ${season}`).toBeLessThan(0.17);
        expect(part(near, eats), `${name} ${season} beside`).toBeLessThan(0.36);
        expect(part(near, eats)).toBeGreaterThan(part(far, eats));
      }
    }
    console.log(lines.join('\n'));
    console.log([...counts].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
    expect(sum / n).toBeLessThan(0.125);
    expect(sum / n).toBeGreaterThan(0.06);
    expect(SNACKS.filter((f) => !counts.has(f))).toEqual([]);
  });

  test.each([['morning', 'croissant'], ['evening', 'popcorn'], ['night', 'chips']] as const)('a run that begins or goes on in the %s hands out what is sold then', { timeout: 60_000 }, (name, typical) => {
    const now = new Set((Object.keys(MENUS) as Seller[]).flatMap((s) => [...sold(s, DAY[name], 0, 0), ...sold(s, DAY[name], 0, 1), ...sold(s, DAY[name], 1, 0)]));
    expect(now.has(typical)).toBe(true);
    const wrong: string[] = [];
    let plan = 0;
    let walkers = 0;
    for (const seed of [1, 2, 3, 4]) {
      const game = new Game({ seed, mass: massFor(5), mode: 'sated' });
      game.time = (((DAY[name] - game.dayPhase) % 1) + 1) % 1 * DAY_LENGTH;
      expect(game.dayPhase).toBeCloseTo(DAY[name], 6);
      game.prepare();
      const look = (o: Obj, who: string): number => {
        const food = HELD[o.held]!;
        if (!(SNACKS as readonly Held[]).includes(food)) return 0;
        if (!now.has(food)) wrong.push(`${who} with ${food}`);
        return 1;
      };
      for (const c of game.world.chunks.values()) {
        c.data.items.forEach((it, i) => {
          const o = c.objs[i];
          if (o && o.arch.cat === 'people' && it.folk?.held === undefined) plan += look(o, 'somebody of the plan');
          // Whoever is only there by day is at home.
          if (it.folk?.day && game.night > 0.5 && o && o.look % 8 !== 0) wrong.push('somebody who should be asleep');
        });
      }
      for (const w of game.people.list) if (w.active) walkers += look(w.obj, 'a walker');
    }
    expect([...new Set(wrong)]).toEqual([]);
    expect(plan).toBeGreaterThan(0);
    expect(walkers).toBeGreaterThan(0);
  });

  test('nobody with full hands, on the lead or at work has any', { timeout: 60_000 }, () => {
    const work = new Set(['builder', 'farmer', 'fisher', 'nurse', 'police', 'cleaner', 'courier', 'sport']);
    for (const day of Object.values(DAY)) {
      for (const { o } of crowd(day, 0, 1, 3)) {
        if (!(SNACKS as readonly Held[]).includes(HELD[o.held]!)) continue;
        expect(work.has(ROLES[o.job]!), ROLES[o.job]).toBe(false);
        expect(['none', 'wheelchair']).toContain(AIDS[o.aid]);
        expect(['gazer', 'reveller', 'jogger']).not.toContain(o.arch.key);
      }
    }
    // Even beside every counter.
    for (let look = 0; look < 2000; look++) {
      for (const [job, aid, held] of [['casual', 'pram', 'none'], ['casual', 'dog', 'none'], ['casual', 'stick', 'none'], ['builder', 'none', 'none'], ['shopper', 'none', 'bag'], ['office', 'none', 'briefcase'], ['tourist', 'none', 'suitcase'], ['courier', 'none', 'parcel']] as const) {
        const o = { arch: ARCH.person, look, job: JOB[job], aid: AID[aid], held: HOLD[held] } as unknown as Obj;
        serve(o, 'foodtruck', DAY.noon, 0, 1);
        expect(o.held).toBe(HOLD[held]);
      }
    }
  });

  test('what somebody looks like plays no part', () => {
    // Expression, skin, hair and the rest come from numbers of their own, see render/wardrobe.ts.
    const has = (look: number): boolean => {
      const o = { arch: ARCH.person, look, job: JOB.casual, aid: AID.none, held: 0 } as unknown as Obj;
      serve(o, 'foodtruck', DAY.noon, 0, 1);
      return o.held > 0;
    };
    for (let salt = 101; salt <= 121; salt++) {
      const low: boolean[] = [];
      const high: boolean[] = [];
      for (let look = 0; look < 6000; look++) (hash01(look, salt) < 0.5 ? low : high).push(has(look));
      const share = (l: boolean[]): number => l.filter(Boolean).length / l.length;
      expect(Math.abs(share(low) - share(high)), `salt ${salt}`).toBeLessThan(0.05);
    }
  });
});

/** A step of the walkers alone, with a hole somewhere. */
function step(game: Game, hole: { x: number; z: number; r: number }, seconds: number): void {
  game.people.target = 0;
  const env = { ...hole, time: game.time, range: 1e6, tick: 1000, railClosed: () => false };
  for (let t = 0; t < seconds; t += DT) {
    env.tick++;
    game.time = env.time += DT;
    game.people.update(DT, env);
  }
}

function eater(game: Game, x: number, z: number, food: Held): ReturnType<typeof walker> {
  const w = walker(game, x, z);
  Object.assign(w.obj, { look: 5, job: JOB.office, aid: 0, held: HOLD[food] });
  return w;
}

const lying = (game: Game): Obj[] => game.world.strays.filter((o) => o.held > 0 && o.arch.cat === 'street');

describe('dropped food', () => {
  test('is worth a point or two', () => {
    for (const food of SNACKS) {
      const key = dropOf(HOLD[food])!;
      const points = scoreFor(ARCH[key].need, ARCH[key].worth, 1);
      expect(points, food).toBeGreaterThanOrEqual(1);
      expect(points, food).toBeLessThanOrEqual(2);
    }
  });

  test('falls at a fright, comes to rest and can be eaten', () => {
    for (const food of ['pizza', 'drink'] as const) {
      const { game } = onStreet(3);
      const { x, z } = game.hole;
      const w = eater(game, x, z, food);
      // Far off and harmless at first, then close.
      step(game, { x: x + 4, z, r: 1.5 }, 0.3);
      const [thing] = lying(game);
      expect(thing?.arch, food).toBe(ARCH[dropOf(HOLD[food])!]);
      expect(w.obj.held).toBe(0);
      step(game, { x: 1e5, z: 1e5, r: 1 }, 2);
      expect(thing!.y).toBe(0);
      game.density = 0;
      game.mass = massFor(1);
      game.hole.x = thing!.x;
      game.hole.z = thing!.z;
      let eaten = false;
      game.hooks = { ...game.hooks, swallowed: (o) => void (eaten ||= o === thing) };
      for (let k = 0; k < 120 && !eaten; k++) {
        game.choice = null;
        game.update(DT, 0, 0);
      }
      expect(eaten, food).toBe(true);
    }
  });

  test('only so much of it lies around', () => {
    const { game } = onStreet(3);
    const { x, z } = game.hole;
    const all = Array.from({ length: 40 }, (_, k) => eater(game, x + (k % 10), z + k / 10, 'hamburger'));
    for (const w of all) game.people.knock(w, 1, 0, 6);
    expect(lying(game).length).toBe(DROPPED);
  });
});

const moves = bake();

/** A bone of a gesture at a time from 0 to 1: turn and place, from the chest. */
function bone(clip: ClipName, t: number, b: number): { q: Turn; p: Vec } {
  const j = ((moves.first[clip] + Math.round(t * CLIPS[clip].frames)) * moves.width + b * 2) * 4;
  return { q: [...moves.data.slice(j, j + 4)] as unknown as Turn, p: [...moves.data.slice(j + 4, j + 7)] as unknown as Vec };
}

/** Half the width and half the depth of the chest at a height, as in `body`. */
const CHEST = [[-0.01, 0.157, 0.117], [0.16, 0.166, 0.122], [0.33, 0.192, 0.127], [0.43, 0.186, 0.108], [0.485, 0.105, 0.075]] as const;

describe('the shapes', () => {
  test('nothing that is eaten goes into the face or the body', () => {
    const deep: string[] = [];
    for (const food of SNACKS) {
      if (HABITS[food].hold !== 'bite') continue;
      const { data } = make(PIECES.item[food], false);
      let face = 9;
      let chest = 9;
      for (const clip of ['bite', 'snack'] as const) {
        for (let f = 0; f <= CLIPS[clip].frames; f++) {
          const t = f / CLIPS[clip].frames;
          const hand = bone(clip, t, BONE.holdR);
          const head = bone(clip, t, BONE.head);
          const back: Turn = [-head.q[0], -head.q[1], -head.q[2], head.q[3]];
          for (let i = 0; i < data.length; i += STEP) {
            const r = rotate(hand.q, [data[i]!, data[i + 1]!, data[i + 2]!]);
            const v: Vec = [r[0] + hand.p[0], r[1] + hand.p[1], r[2] + hand.p[2]];
            // The head of a grown-up, a ball a little flat at the front.
            const h = rotate(back, [v[0] - head.p[0], v[1] - head.p[1], v[2] - head.p[2]]);
            face = Math.min(face, Math.hypot(h[0] / 0.17, (h[1] - 0.2) / 0.19, h[2] / 0.176));
            // The broadest chest there is.
            const ring = CHEST.find(([y]) => v[1] <= y);
            if (ring && v[1] > CHEST[0][0]) chest = Math.min(chest, Math.hypot(v[0] / (ring[1] * 1.32 * 1.1), v[2] / (ring[2] * 1.32)));
          }
        }
      }
      deep.push(`${food} face ${face.toFixed(2)} chest ${chest.toFixed(2)}`);
      expect(face, `${food} in the face`).toBeGreaterThan(0.92);
      expect(chest, `${food} in the chest`).toBeGreaterThan(1);
    }
    console.log(deep.join(', '));
  });

  test('every food has a gesture and few triangles', () => {
    const others = pieces('item').filter(([name]) => !(SNACKS as readonly string[]).includes(name));
    const most = (far: boolean): number => Math.max(...others.map(([, p]) => make(p, far).triangles));
    const lines: string[] = [];
    for (const food of SNACKS) {
      expect(HABITS[food].item).toBe(food);
      const near = make(PIECES.item[food], false).triangles;
      const far = make(PIECES.item[food], true).triangles;
      lines.push(`${food} ${near}/${far}`);
      // The mesh of a person has room for the largest thing in the hand: food makes it no larger.
      expect(near, food).toBeLessThanOrEqual(most(false));
      expect(far, food).toBeLessThanOrEqual(most(true));
    }
    console.log(`near/far: ${lines.join(', ')}; largest other thing ${most(false)}/${most(true)}; left hand ${LEFT}`);
  });
});

test('people keep away from what a restaurant has in front of its wall', () => {
  for (const key of KITCHENS) {
    let front = 0;
    for (const l of layers(key)) if (l.low < 1.9) for (let k = 1; k < l.hull.length; k += 2) front = Math.max(front, l.hull[k]! - ARCH[key].d / 2);
    expect(FRONT[key] ?? 0, key).toBeGreaterThan(front - 0.03);
    expect(FRONT[key] ?? 0, key).toBeLessThan(front + 0.03);
  }
});
