/** The figures: feet that stay where they stand, clothes that differ, tables that fit. */
import { describe, expect, test } from 'vitest';
import { Motion, type Person } from '../src/render/figures';
import { Folk } from '../src/render/folk';
import { BODY, BONE, BONES, CLIPS, UPPER, bake, rotate, type Clip, type ClipName, type Turn, type Vec } from '../src/render/gait';
import { COLOURS, DYE, DYES, LEFT, PIECES, STEP, Shape, body, make, pieces, type Slot } from '../src/render/tailor';
import { alike, dress, dressApart, type Look } from '../src/render/wardrobe';
import { ARCH } from '../src/sim/archetypes';
import { AID, Act, CLIMB, FALL, HELD, HOLD, JOB, RISE, ROLES, SEATED, TRIP, dropOf } from '../src/sim/folk';
import { Game } from '../src/sim/game';
import { DROPPED, type Walker } from '../src/sim/people';
import { SEATS } from '../src/sim/plan/folk';
import { State, World, type Obj } from '../src/sim/world';
import { CH, WATER } from '../src/sim/terrain';
import { DT, clear, herds, live, massFor, onStreet, shore, walker } from './places';

const moves = bake();

/** A bone as the graphics card finds it: a row between two others, both parts mixed. */
function read(clip: ClipName, t: number, bone: number): { q: Turn; p: Vec } {
  // Rows are sent as 16 bits.
  const row = (Math.round(((moves.first[clip] + t * CLIPS[clip].frames) / moves.rows) * 65535) / 65535) * moves.rows;
  const i = Math.min(moves.rows - 2, Math.floor(row));
  const f = row - i;
  const at = (k: number): number => {
    const j = (i * moves.width + bone * 2) * 4 + k;
    return moves.data[j]! * (1 - f) + moves.data[j + moves.width * 4]! * f;
  };
  const q = [at(0), at(1), at(2), at(3)];
  const n = Math.hypot(...q);
  return { q: q.map((v) => v / n) as unknown as Turn, p: [at(4), at(5), at(6)] };
}

/** Corners of the sole, seen from the ankle. */
const SOLE: Vec[] = [
  [0, -BODY.ankle, -BODY.heel],
  [0, -BODY.ankle, BODY.ball],
];
const sole = (clip: ClipName, t: number, foot: number): Vec[] => {
  const { q, p } = read(clip, t, foot);
  return SOLE.map((v) => {
    const r = rotate(q, v);
    return [r[0] + p[0], r[1] + p[1], r[2] + p[2]];
  });
};

const GAITS = ['walk', 'stroll', 'brisk', 'shuffle', 'laden', 'skip', 'jog', 'flee', 'back', 'hobble'] as const;

describe('walking', () => {
  test.each(GAITS)('%s: the foot on the ground stays where it is', (clip) => {
    const { stride } = CLIPS[clip];
    const forward = clip === 'back' ? -1 : 1;
    let slid = 0;
    let stood = 0;
    for (const foot of [BONE.footL, BONE.footR]) {
      let from: number[] | null = null;
      let part = -1;
      for (let k = 0; k <= 800; k++) {
        const t = k / 400;
        const corners = sole(clip, t % 1, foot);
        // Whatever part of the sole touches the ground, heel or ball.
        const low = corners.findIndex((c) => c[1] < 0.004);
        const holds = part >= 0 && corners[part]![1] < 0.004 ? part : low;
        if (holds < 0) {
          from = null;
          part = -1;
          continue;
        }
        stood++;
        const c = corners[holds]!;
        const place = [c[0], c[2] + forward * stride * t];
        if (!from || holds !== part) from = place;
        part = holds;
        slid = Math.max(slid, Math.hypot(place[0]! - from[0]!, place[1]! - from[1]!));
      }
    }
    expect(stood).toBeGreaterThan(400);
    // For somebody 1.8 m tall, while one foot stands.
    expect(slid).toBeLessThan(0.025);
  });

  test.each(GAITS)('%s: nobody sinks into the ground, and hips and feet move evenly', (clip) => {
    let last: Vec | null = null;
    for (let k = 0; k <= 400; k++) {
      const t = (k / 400) % 1;
      for (const foot of [BONE.footL, BONE.footR]) for (const c of sole(clip, t, foot)) expect(c[1]).toBeGreaterThan(-0.012);
      const { p } = read(clip, t, BONE.hips);
      if (last) expect(Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2])).toBeLessThan(0.004);
      last = p;
    }
  });

  test('legs and arms keep their length, so nothing comes apart at the joints', () => {
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip: Clip = CLIPS[name];
      if (['rest', 'chair', 'pram', 'trot', 'heel'].includes(name)) continue;
      for (let k = 0; k <= clip.frames; k++) {
        const b = clip.at(k / clip.frames);
        const gap = (upper: number, length: number, lower: number): number => {
          const end = rotate(b[upper]!.q, [0, -length, 0]).map((v, i) => v + b[upper]!.p[i]!);
          return Math.hypot(...end.map((v, i) => v - b[lower]!.p[i]!));
        };
        for (const [u, l] of [
          [BONE.thighL, BODY.thigh],
          [BONE.shinL, BODY.shin],
          [BONE.thighR, BODY.thigh],
          [BONE.shinR, BODY.shin],
          [BONE.armL, BODY.upper],
          [BONE.armR, BODY.upper],
        ] as const)
          expect(gap(u, l, u + 1), `${name} ${k} ${u}`).toBeLessThan(1e-6);
        // What is held is in the hand.
        expect(gap(BONE.foreR, BODY.fore, BONE.holdR)).toBeLessThan(1e-6);
        expect(gap(BONE.foreL, BODY.fore, BONE.holdL)).toBeLessThan(1e-6);
      }
    }
  });

  test('movements that go round end where they begin', () => {
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip: Clip = CLIPS[name];
      if (clip.once) continue;
      const [a, b] = [clip.at(0), clip.at(1)];
      for (let k = 0; k < BONES; k++) {
        expect(Math.hypot(...a[k]!.p.map((v, i) => v - b[k]!.p[i]!)), `${name} ${k}`).toBeLessThan(1e-6);
        expect(Math.abs(a[k]!.q.reduce((s, v, i) => s + v * b[k]!.q[i]!, 0)), `${name} ${k}`).toBeGreaterThan(1 - 1e-6);
      }
    }
  });

  test('the table has no jumps and only gestures take over an arm', () => {
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip: Clip = CLIPS[name];
      for (let f = 1; f <= clip.frames; f++)
        for (let b = 0; b < BONES; b++) {
          const i = ((moves.first[name] + f) * moves.width + b * 2) * 4;
          const j = i - moves.width * 4;
          const same = [0, 1, 2, 3].reduce((s, k) => s + moves.data[i + k]! * moves.data[j + k]!, 0);
          // Arms that go round like a windmill are the fastest.
          expect(same, `${name} ${f} ${b}`).toBeGreaterThan(name === 'fall' ? 0.7 : 0.88);
          if (b < UPPER) expect(moves.data[i + 7]).toBe(0);
        }
    }
  });
});

describe('changing over', () => {
  test('a change is finished before the next one starts, and gaits keep their step', () => {
    const m = new Motion('walk', 5);
    m.step(0.1, 0.1);
    const before = m.rows[0]! * moves.rows - moves.first.walk;
    m.play('jog');
    m.step(0, 0);
    expect(m.mix).toBeLessThan(0.01);
    expect(m.rows[2]! * moves.rows - moves.first.walk).toBeCloseTo(before, 3);
    expect((m.rows[0]! * moves.rows - moves.first.jog) / CLIPS.jog.frames).toBeCloseTo(before / CLIPS.walk.frames, 3);
    m.play('stand', 'call');
    m.play('stand', 'wave');
    expect(m.clip).toBe('stand');
    let mix = 0;
    for (let k = 0; k < 60; k++) {
      m.step(1 / 60, 0);
      // Only ever up, or back to the start with the old movement in full.
      expect(m.mix > mix || m.mix < 0.05 || mix === 1).toBe(true);
      mix = m.mix;
    }
    expect(m.mix).toBe(1);
    expect(m.rows[1]! * moves.rows).toBeGreaterThanOrEqual(moves.first.wave);
  });

  test('a fall runs once and stays at its end', () => {
    const m = new Motion('stand', 1);
    m.play('fall');
    for (let k = 0; k < 200; k++) m.step(1 / 60, 0);
    expect(m.done).toBe(true);
  });

  test('two people do not walk in step', () => {
    const phase = (seed: number): number => (new Motion('walk', seed).rows[0]! * moves.rows - moves.first.walk) / CLIPS.walk.frames;
    const all = Array.from({ length: 200 }, (_, k) => phase(k));
    for (let k = 0; k < 10; k++) expect(all.filter((t) => t >= k / 10 && t < (k + 1) / 10).length).toBeGreaterThan(8);
  });
});

describe('looks', () => {
  test('the same number is always the same person, in clothes that exist', () => {
    for (let seed = 0; seed < 400; seed++) {
      const look = dress(seed);
      expect(dress(seed)).toEqual(look);
      for (const c of look.dyes) expect(COLOURS[c]).toBeDefined();
      expect(look.dyes.length).toBe(12);
    }
  });

  test('neighbours rarely look alike', () => {
    let twins = 0;
    let sum = 0;
    const street: Look[] = [];
    for (let k = 0; k < 600; k++) {
      const look = dressApart(k * 31, street.slice(-12), 'casual');
      for (const other of street.slice(-12)) {
        const a = alike(look, other);
        sum += a;
        if (a > 0.6) twins++;
      }
      street.push(look);
    }
    expect(twins).toBe(0);
    expect(sum / (600 * 12)).toBeLessThan(0.3);
  });

  test('everybody has all ages, tones and jobs around them', () => {
    const all = Array.from({ length: 1500 }, (_, k) => dress(k));
    expect(new Set(all.map((l) => l.role)).size).toBe(ROLES.length);
    expect(new Set(all.map((l) => l.age)).size).toBe(3);
    expect(new Set(all.map((l) => l.dyes[DYE.skin])).size).toBe(9);
    expect(new Set(all.map((l) => l.hair)).size).toBeGreaterThan(18);
    for (const l of all) if (['builder', 'police', 'nurse', 'office', 'farmer'].includes(l.role)) expect(l.age).not.toBe('child');
  });
});

/** The people alone, with a hole of any size anywhere. Nobody new arrives. */
function crowd(game: Game, hole: { x: number; z: number; r: number }, seconds: number, each: (t: number) => unknown = () => undefined): void {
  game.people.target = 0;
  const env = { ...hole, time: game.time, range: 1e6, tick: 1000, railClosed: () => false };
  for (let t = 0; t < seconds; t += DT) {
    env.tick++;
    game.time = env.time += DT;
    game.people.update(DT, env);
    if (each(t) === true) return;
  }
}
const dropped = (game: Game): Obj[] => game.world.strays.filter((o) => o.held > 0 && o.arch.cat === 'street');
/** Somebody grown up on the pavement of a quiet street. */
function passer(game: Game, x: number, z: number, held = 0): Walker {
  const w = walker(game, x, z);
  w.obj.look = 5;
  w.obj.job = JOB.office;
  w.obj.aid = 0;
  w.obj.held = held;
  w.obj.act = Act.Free;
  return w;
}

describe('what people do', () => {
  test('movements take as long as the city thinks', () => {
    expect(CLIPS.fall.time).toBe(FALL);
    expect(CLIPS.rise.time).toBe(RISE);
    expect(CLIPS.trip.stride).toBe(TRIP);
    expect(CLIPS.climb.time).toBe(CLIMB);
  });

  test('whoever is too close runs at once, whatever they were doing', () => {
    for (const mode of ['walk', 'wait', 'busy', 'gawk', 'stare', 'help', 'idle'] as const) {
      const { game } = onStreet(3);
      const w = passer(game, game.hole.x + 5, game.hole.z);
      w.mode = mode;
      w.timer = 60;
      crowd(game, { x: game.hole.x, z: game.hole.z, r: 2 }, DT);
      expect(w.mode, mode).toBe('flee');
      expect(w.obj.act, mode).toBe(Act.Flee);
    }
  });

  test('a hole at some distance is noticed, pointed at and filmed, and life goes on', () => {
    const seen = new Set<Act>();
    for (let k = 0; k < 24; k++) {
      const { game } = onStreet(3);
      // The rubbish for the first bites lies where they are going to stand.
      for (const o of [...game.world.strays]) game.world.destroy(o);
      for (let i = 0; i < k; i++) (game.people as unknown as { whim: { next(): number } }).whim.next();
      const w = passer(game, game.hole.x + 11, game.hole.z, k % 2 ? HOLD.phone : 0);
      w.speed = w.v = 0;
      let gawked = false;
      crowd(game, { x: game.hole.x, z: game.hole.z, r: 2 }, 6, () => {
        if (w.mode !== 'gawk') return void 0;
        gawked = true;
        seen.add(w.obj.act);
        return undefined;
      });
      if (gawked) expect(w.mode).not.toBe('gawk');
    }
    for (const act of [Act.Point, Act.Film, Act.Shock]) expect(seen.has(act), `${act}`).toBe(true);
  });

  test('somebody who falls sits there, gets up and walks on, and does not run on the spot when it comes back', () => {
    const { game } = onStreet(3);
    const w = passer(game, game.hole.x, game.hole.z);
    w.mode = 'fallen';
    w.timer = 0;
    w.dazed = 1;
    const acts: Act[] = [];
    let took = 0;
    crowd(game, { x: 1e5, z: 1e5, r: 1 }, 8, (t) => {
      if (w.mode !== 'fallen') return true;
      took = t;
      if (acts.at(-1) !== w.obj.act) acts.push(w.obj.act);
      return undefined;
    });
    expect(acts).toEqual([Act.Fall, Act.Floor, Act.Rise]);
    expect(took).toBeCloseTo(FALL + 1 + RISE, 1);
    expect(w.mode).not.toBe('fallen');
    w.mode = 'fallen';
    w.timer = 0.2;
    crowd(game, { x: w.obj.x + 4, z: w.obj.z, r: 2 }, DT);
    expect(w.mode).toBe('flee');
  });

  test('somebody in a wheelchair talks, listens, waves, films, dances and fishes like everybody else', () => {
    const { game } = onStreet(3);
    const folk = new Folk((o) => o as never);
    const w = passer(game, game.hole.x + 60, game.hole.z);
    const o = w.obj;
    o.aid = AID.wheelchair;
    folk.add(o);
    /** What body and hands do within some seconds, at a pace. */
    const seen = (act: Act, pace = 0, held = 0): string[] => {
      Object.assign(o, { act, held });
      const all = new Set<string>();
      for (let t = 0; t < 14; t += DT) {
        o.x += pace * DT;
        folk.update(DT, 1e5, 1e5, 1, game.world.land, () => 1);
        const { now } = (folk.figure(o) as Person).motion as unknown as { now: { clip: string; gesture: string } };
        all.add(`${now.clip} ${now.gesture}`);
      }
      return [...all];
    };
    seen(Act.Free);
    expect(seen(Act.Talk)).toEqual(expect.arrayContaining(['roll talk', 'roll chat']));
    expect(seen(Act.Chat)).toEqual(expect.arrayContaining(['roll talk', 'roll chat']));
    expect(seen(Act.Wave)).toContain('roll wave');
    expect(seen(Act.Film)).toContain('roll film');
    expect(seen(Act.Point)).toContain('roll point');
    expect(seen(Act.Dance)).toContain('jive none');
    expect(seen(Act.Fish, 0, HOLD.rod)).toContain('roll cast');
    expect(seen(Act.Help)).toContain('roll lend');
    // Two side by side, and a parcel on the lap.
    expect(seen(Act.Talk, 1.2)).toContain('roll talk');
    expect(seen(Act.Free, 1.2, HOLD.parcel)).toContain('roll parcel');
  });

  test('whoever walks beside somebody keeps their wheelchair, stick or pram, and both go at one pace', () => {
    const company = new Map<number, number>();
    for (const seed of [3, 7, 11]) {
      const { game } = onStreet(seed);
      const env = { x: game.hole.x, z: game.hole.z, r: 1, time: 0, range: 90, tick: 0, railClosed: () => false };
      for (let k = 0; k < 40; k++) {
        for (const w of game.people.list) if (w.active) game.people.release(w);
        game.people.target = 120;
        game.people.prefill(env);
        for (const w of game.people.list) {
          if (!w.active || w.obj.act !== Act.Chat) continue;
          // Whoever comes into being makes room for others, so the two may begin a few steps apart. Two pairs may be at the same place.
          const near = game.people.list.filter((q) => q.active && q.obj.act === Act.Talk && Math.hypot(q.obj.x - w.obj.x, q.obj.z - w.obj.z) < 3);
          const other = near.find((q) => q.speed === w.speed)!;
          expect(other).toBeDefined();
          for (const q of [w, other]) company.set(q.obj.aid, (company.get(q.obj.aid) ?? 0) + 1);
        }
      }
    }
    for (const aid of [AID.wheelchair, AID.stick, AID.pram, AID.dog]) expect(company.get(aid), `${aid}`).toBeGreaterThan(5);
  });

  test.each([AID.none, AID.wheelchair])('somebody helps, and both go away: %i', (aid) => {
    let helped = 0;
    for (let k = 0; k < 12; k++) {
      const { game } = onStreet(7);
      for (let i = 0; i < k; i++) (game.people as unknown as { whim: { next(): number } }).whim.next();
      const w = passer(game, game.hole.x, game.hole.z);
      const q = passer(game, game.hole.x + 4, game.hole.z);
      q.obj.aid = aid;
      q.speed = q.v = 0;
      w.mode = 'fallen';
      w.timer = 0;
      w.dazed = 2.6;
      let hand = false;
      crowd(game, { x: 1e5, z: 1e5, r: 1 }, 12, () => void (hand ||= q.obj.act === Act.Help));
      if (hand) helped++;
      expect([w.mode, q.mode]).not.toContain('fallen');
      expect(q.mode).not.toBe('help');
    }
    expect(helped).toBeGreaterThan(1);
  });

  test('nobody jumps, spins or stands about forever', () => {
    const { game } = onStreet(3);
    game.people.target = 40;
    const at = new Map<Walker, { x: number; z: number; yaw: number; n: number }>();
    const still = new Map<Walker, number>();
    const env = { x: game.hole.x, z: game.hole.z, r: 2, time: 0, range: 90, tick: 1000, railClosed: () => false };
    game.people.prefill(env);
    for (let k = 0; k < 60 * 90; k++) {
      env.tick++;
      env.time += DT;
      game.people.update(DT, env);
      for (const w of game.people.list) {
        const p = at.get(w);
        if (!w.active) {
          at.delete(w);
          still.delete(w);
          continue;
        }
        const { x, z } = w.obj;
        if (p && p.n === w.n && w.mode !== 'fly') {
          const d = Math.hypot(x - p.x, z - p.z);
          expect(d, w.mode).toBeLessThan(6 * DT);
          if (w.mode !== 'down' && w.mode !== 'fallen') expect(Math.abs(Math.atan2(Math.sin(w.yaw - p.yaw), Math.cos(w.yaw - p.yaw))), w.mode).toBeLessThan(1);
          const rests = d > 0.002 || w.mode === 'queue' || w.mode === 'idle' || w.mode === 'down';
          still.set(w, rests ? 0 : (still.get(w) ?? 0) + DT);
          expect(still.get(w), `${w.mode} ${w.obj.act}`).toBeLessThan(45);
        }
        at.set(w, { x, z, yaw: w.yaw, n: w.n });
      }
    }
  });
});

describe('dropped things', () => {
  test('everything that can be dropped is small and fits an early hole', () => {
    for (let k = 1; k < HELD.length; k++) {
      const key = dropOf(k);
      if (HELD[k] === 'balloon') expect(key).toBeUndefined();
      else {
        expect(key, HELD[k]).toBeDefined();
        expect(ARCH[key!].need).toBeLessThan(0.85);
      }
    }
  });

  test('a thing starts in the hand, comes to rest on the ground and can be eaten', () => {
    const { game } = onStreet(3);
    const w = passer(game, game.hole.x, game.hole.z, HOLD.suitcase);
    const { look } = w.obj;
    game.people.knock(w, 1, 0, 8);
    const [thing, ...more] = dropped(game);
    expect(more).toEqual([]);
    expect(thing!.arch).toBe(ARCH.suitcase);
    expect(thing!.look).toBe(look);
    expect(w.obj.held).toBe(0);
    expect(Math.hypot(thing!.x - w.obj.x, thing!.z - w.obj.z)).toBeLessThan(0.5);
    expect(thing!.y).toBeGreaterThan(0.5);
    crowd(game, { x: 1e5, z: 1e5, r: 1 }, 2);
    expect(thing!.y).toBe(0);
    const [x, z] = [thing!.x, thing!.z];
    crowd(game, { x: 1e5, z: 1e5, r: 1 }, 1);
    expect([thing!.x, thing!.z]).toEqual([x, z]);
    game.density = 0;
    game.mass = massFor(0.85);
    game.hole.x = x;
    game.hole.z = z;
    let eaten = false;
    game.hooks = { ...game.hooks, swallowed: (o) => void (eaten ||= o === thing) };
    for (let k = 0; k < 120 && !eaten; k++) {
      game.choice = null;
      game.update(DT, 0, 0);
    }
    expect(eaten).toBe(true);
  });

  test('there are never too many of them, and nobody loses a thing without dropping it', () => {
    const { game } = onStreet(3);
    const all = Array.from({ length: 60 }, (_, k) => passer(game, game.hole.x + (k % 10), game.hole.z + k / 10, HOLD.phone));
    for (const w of all) game.people.knock(w, 1, 0, 6);
    expect(dropped(game).length).toBe(DROPPED);
    expect(all.filter((w) => w.obj.held === 0).length).toBe(DROPPED);
    // Far too small for a large hole to be seen: they are held on to.
    const big = onStreet(3).game;
    crowd(big, { x: 1e5, z: 1e5, r: 40 }, DT);
    const w = passer(big, big.hole.x, big.hole.z, HOLD.phone);
    big.people.knock(w, 1, 0, 6);
    expect(w.obj.held).toBe(HOLD.phone);
    expect(dropped(big)).toEqual([]);
  });

  test('looks and jobs stay with somebody who is knocked over', () => {
    const { game } = onStreet(3);
    const w = passer(game, game.hole.x, game.hole.z);
    const { look, job, aid } = w.obj;
    game.people.knock(w, 1, 0, 8);
    live(game, 12);
    expect([w.obj.look, w.obj.job, w.obj.aid]).toEqual([look, job, aid]);
  });
});

describe('people of the plan', () => {
  const at = herds(7);
  const folk = (): { x: number; z: number; key: string; act?: number }[] => {
    const { cutter } = new World(7);
    const out = [];
    for (let i = -6; i <= 6; i++)
      for (let j = -6; j <= 6; j++)
        for (const [x, z] of [[at.x, at.z], [0, 0]] as const)
          for (const it of cutter.cut(Math.floor(x / CH) + i, Math.floor(z / CH) + j).items) if (it.arch.cat === 'people') out.push({ x: it.x, z: it.z, key: it.arch.key, act: it.folk?.act });
    return out;
  };

  test('the same city has the same people, who are busy with the same things', () => {
    const all = folk();
    expect(all.length).toBeGreaterThan(30);
    expect(folk()).toEqual(all);
    const acts = new Set(all.map((p) => p.act));
    for (const act of [Act.Sit, Act.Hoe, Act.Talk]) expect(acts.has(act), `${act}`).toBe(true);
    for (const p of all) if (p.key === 'farmer') expect([Act.Hoe, Act.Rest]).toContain(p.act);
  });

  test('whoever fishes has dry feet', () => {
    let rods = 0;
    for (const seed of [3, 7, 11]) {
      const { cutter, land } = new World(seed);
      const at = shore(seed);
      for (let i = -9; i <= 9; i++)
        for (let j = -9; j <= 9; j++)
          for (const it of cutter.cut(Math.floor(at.x / CH) + i, Math.floor(at.z / CH) + j).items) {
            if (it.folk?.act !== Act.Fish) continue;
            rods++;
            expect(land.surface(it.x, it.z), `${seed}: ${it.x.toFixed(0)}, ${it.z.toFixed(0)}`).toBeGreaterThan(WATER + 0.05);
          }
    }
    expect(rods).toBeGreaterThan(3);
  });

  /** A city with everything loaded that a large hole has around it. */
  const around = (seed: number): Game => {
    const game = new Game({ seed, mass: 3000 });
    game.lens.follow(game.hole, 0, 1);
    game.range = game.lens.range;
    game.prepare();
    game.update(DT, 0, 0);
    return game;
  };

  test('nobody sits on air: they stand up when the seat goes, and stand there when they are met again', () => {
    let found = 0;
    for (const seed of [7, 21, 11, 5]) {
      const { world } = around(seed);
      for (const c of [...world.chunks.values()]) {
        for (const seat of [...c.objs]) {
          if (!seat || !SEATS.has(seat.arch.key)) continue;
          const sitter = c.objs.find((q) => q && q.act === Act.Sit && Math.hypot(q.x - seat.x, q.z - seat.z) < SEATED);
          if (!sitter) continue;
          found++;
          const { index } = sitter;
          world.destroy(seat);
          expect(sitter.act).toBe(Act.Free);
          // The same place, loaded once more.
          (world as unknown as { load(cx: number, cz: number): void }).load(c.cx, c.cz);
          expect(world.chunks.get(c.key)!.objs[index]!.act).toBe(Act.Free);
          break;
        }
      }
    }
    expect(found).toBeGreaterThan(3);
  });

  test('people next to each other wear different things, and keep them', () => {
    let twins = 0;
    let pairs = 0;
    for (const seed of [7, 3, 5]) {
      const game = around(seed);
      const folk = new Folk((o) => o as never);
      const all = [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch.cat === 'people');
      for (const o of all) folk.add(o);
      const dressed = (): Look[] => {
        folk.update(DT, 0, 0, 1, game.world.land, () => 1);
        return all.map((o) => (folk.figure(o) as Person).look);
      };
      const first = dressed();
      all.forEach((a, i) => all.forEach((b, k) => {
        if (k <= i || Math.hypot(a.x - b.x, a.z - b.z) > 6) return;
        pairs++;
        if (alike(first[i]!, first[k]!) > 0.75) twins++;
      }));
      for (const o of all) folk.remove(o);
      for (const o of all.reverse()) folk.add(o);
      expect(dressed().reverse()).toEqual(first);
    }
    expect(pairs).toBeGreaterThan(20);
    expect(twins).toBeLessThan(pairs * 0.02);
  });

  test('whoever changes for the winter keeps what is in their hands', () => {
    let full = 0;
    for (const seed of [7, 3, 5]) {
      const game = around(seed);
      const folk = new Folk((o) => o as never);
      const all = [...game.world.chunks.values()].flatMap((c) => c.objs).filter((o): o is Obj => o?.arch.cat === 'people');
      for (const o of all) folk.add(o);
      const seen = (): { look: Look; hands: number[] }[] => {
        folk.update(DT, 0, 0, 1, game.world.land, () => 1);
        return all.map((o) => {
          const p = folk.figure(o) as Person;
          return { look: p.look, hands: [p.bytes[4 + DYES + 4]!] };
        });
      };
      folk.climate = 'hot';
      const summer = seen();
      folk.climate = 'cold';
      folk.change();
      const winter = seen();
      full += summer.filter((p) => p.hands.some((h) => h > 0)).length;
      expect(winter.map((p) => p.hands)).toEqual(summer.map((p) => p.hands));
      expect(winter.filter((p, k) => p.look !== summer[k]!.look).length).toBe(all.length);
    }
    expect(full).toBeGreaterThan(20);
  });

  test('whoever puts on a helmet is still the same person, and fielders keep their caps in the cold', () => {
    const { game } = onStreet(1);
    const folk = new Folk((o) => o as never);
    folk.climate = 'cold';
    // A whole bench in one uniform, so close together that they are dressed to differ.
    const team = Array.from({ length: 9 }, (_, k) => {
      const o = game.world.spawn(ARCH.person, k * 1.15, 0, 0, 1, 1, 1, 0xffffff, State.Still);
      o.look = 1000 + k;
      o.job = JOB.fielder;
      folk.add(o);
      return o;
    });
    const looks = (): Look[] => {
      folk.update(DT, 0, 0, 1, game.world.land, () => 1);
      return team.map((o) => (folk.figure(o) as Person).look);
    };
    const who = (l: Look): unknown => [l.seed, l.age, l.size, l.girth, l.wide, l.head, l.dyes[DYE.skin], l.dyes[DYE.hair]];
    const before = looks();
    // However much they look alike, only the clothes give way.
    expect(before.map((l) => l.seed)).toEqual(team.map((o) => o.look));
    // Whoever covers their head for faith or custom wears that instead, all year round, and only cloth goes under a helmet.
    for (const l of before) if (!l.cover) expect(l.hair).toBe('cap');
    for (const o of team) o.job = JOB.batter;
    const bat = looks();
    for (const l of bat) if (l.cover !== 'turban' && l.cover !== 'kippah') expect(l.hair).toBe('helmet');
    expect(bat.map(who)).toEqual(before.map(who));
    for (const o of team) o.job = JOB.fielder;
    expect(looks()).toEqual(before);
  });

  test('whoever sits or stands somewhere can get away from there', () => {
    let all = 0;
    let stuck = 0;
    for (const seed of [1, 2, 3, 4]) {
      const { game } = onStreet(seed);
      const folk = [...game.world.chunks.values()].flatMap((c) => c.objs.filter((o) => o?.arch.cat === 'people' && o.state === State.Still) as Obj[]);
      for (const o of folk) {
        const w = game.people.startle(o)!;
        const { x, z } = o;
        crowd(game, { x: x + 3, z, r: 2 }, 2);
        all++;
        // Some run into a corner, which is their bad luck. But nobody runs on the spot.
        if (w.active && Math.hypot(o.x - x, o.z - z) < 0.5) stuck++;
        game.people.release(w);
        game.world.destroy(o);
      }
    }
    expect(all).toBeGreaterThan(60);
    expect(stuck).toBe(0);
  });

  test('friends go for a walk together, and nobody walks to and fro in one place for ever', { timeout: 240_000 }, () => {
    let could = 0;
    let tried = 0;
    let friends = 0;
    const stuck: string[] = [];
    // In the first three somebody once stood before a row of cones or bins on a narrow pavement.
    for (const seed of [2, 6, 11, 1, 3, 4, 5, 7, 8, 9, 10, 12, 13, 14]) {
      const game = new Game({ seed, mass: 60, mode: 'sated' });
      const look = (dt: number): void => {
        game.lens.follow(game.hole, dt, 844 / 390);
        game.range = game.lens.range;
      };
      const people = game.people as unknown as { pal(...a: unknown[]): void; whim: { chance(p: number): boolean } };
      const { pal, whim } = people;
      const chance = whim.chance.bind(whim);
      whim.chance = (p) => {
        // The only chance of this size: whoever asks for it could bring somebody.
        if (p === 0.24) could++;
        return chance(p);
      };
      people.pal = (...a) => {
        const before = game.people.count;
        pal.apply(people, a);
        tried++;
        if (game.people.count > before) friends++;
      };
      look(0);
      game.prepare();
      const since = new Map<Walker, { n: number; x: number; z: number; t: number }>();
      for (let t = 0; t < 75; t += 1 / 30) {
        game.hunger = 90;
        game.attention = 0;
        game.update(1 / 30, 0, 0);
        look(1 / 30);
        for (const w of game.people.list) {
          const p = since.get(w);
          const { x, z } = w.obj ?? { x: 0, z: 0 };
          if (!w.active || w.mode !== 'walk' || w.waiting || w.base > 0) since.delete(w);
          else if (!p || p.n !== w.n || Math.hypot(x - p.x, z - p.z) > 4) since.set(w, { n: w.n, x, z, t });
          else if (t - p.t > 40) {
            stuck.push(`city ${seed} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
            p.t = Infinity;
          }
        }
      }
    }
    expect(stuck).toEqual([]);
    // A fixed number of friends hung on luck, as every change of the plan throws the dice again: over many cities it is 24 percent of those who could.
    expect(could).toBeGreaterThanOrEqual(120);
    expect(tried / could).toBeGreaterThan(0.14);
    expect(tried / could).toBeLessThan(0.35);
    // All but a few find room beside the other one.
    expect(friends / tried).toBeGreaterThan(0.85);
  });

  test.each([['in the picture', true], ['out of the picture', false]] as const)('whoever is walled in %s gives up', (_, seen) => {
    const { game } = onStreet(3);
    const { world, hole } = game;
    game.lens.follow(hole, 0, 844 / 390);
    const x = hole.x + (seen ? 9 : 150);
    const z = hole.z;
    world.stream(x, z, 60, Infinity);
    clear(game);
    for (const c of world.chunks.values()) for (const o of c.objs) if (o && Math.hypot(o.x - x, o.z - z) < 14) world.destroy(o);
    // Four hedges around a yard of three metres.
    for (const [dx, dz, yaw] of [[0, 1.9, 0], [0, -1.9, 0], [1.9, 0, Math.PI / 2], [-1.9, 0, Math.PI / 2]] as const) world.solids.add(world.spawn(ARCH.hedge, x + dx, z + dz, yaw, 1.2, 1, 1, 0, State.Still));
    expect(world.hidden(x, z, 0.5, 2)).toBe(!seen);
    const w = walker(game, x, z);
    w.tx = x + 40;
    w.tz = z;
    let [walked, all] = [0, 0];
    live(game, 120, () => {
      if (!w.active) return true;
      expect(Math.hypot(w.obj.x - x, w.obj.z - z)).toBeLessThan(2.4);
      all++;
      if (w.mode === 'walk') walked++;
      return false;
    }, ['people']);
    expect(w.active).toBe(seen);
    // They have a look around instead of trying all the time.
    if (seen) expect(walked / all).toBeLessThan(0.7);
  });

  test('somebody who gets up and runs is still the same person', () => {
    const { game } = onStreet(3);
    const o = game.world.spawn(ARCH.person, game.hole.x, game.hole.z, 0, 1, 1, 1, 0, State.Still);
    Object.assign(o, { look: 77, job: JOB.nurse, held: HOLD.coffee });
    const w = game.people.startle(o)!;
    expect(w.obj).toBe(o);
    expect([o.look, o.job]).toEqual([77, JOB.nurse]);
    expect(o.act).toBe(Act.Flee);
  });

  test('whoever gets up from a long table goes round it, also between two others', () => {
    for (const mates of [[], [-0.75, 0.85]]) {
      for (let k = 0; k < 12; k++) {
        const { game } = onStreet(3);
        const { world, hole } = game;
        for (const c of world.chunks.values()) for (const o of [...c.objs]) if (o && Math.hypot(o.x - hole.x, o.z - hole.z) < o.reach + 7) world.destroy(o);
        // The hole comes from every side, and is three metres away.
        const [x, z] = [hole.x + Math.sin(k * 0.5236) * 3, hole.z + Math.cos(k * 0.5236) * 3];
        const table = world.spawn(ARCH.beertable, x, z - 0.72, 0, 1, 1, 1, 0, State.Still);
        world.abandon(table);
        for (const u of mates) world.abandon(world.spawn(ARCH.person, x + u, z, Math.PI, 1, 1, 1, 0, State.Still));
        const w = game.people.startle(world.spawn(ARCH.person, x + 0.1, z, Math.PI, 1, 1, 1, 0, State.Still))!;
        expect(w.seat).not.toBeNull();
        live(game, 1.5, () => {
          const [u, v] = [w.obj.x - table.x, w.obj.z - table.z];
          // A corner may be brushed, the middle may not be crossed.
          expect(Math.abs(u) < 0.75 && Math.abs(v) < 0.36, `from ${k * 30} degrees, ${mates.length} others: at ${u.toFixed(2)}, ${v.toFixed(2)}`).toBe(false);
        }, ['people']);
        expect(Math.hypot(w.obj.x - x, w.obj.z - z)).toBeGreaterThan(1.2);
      }
    }
  });
});

describe('meshes', () => {
  test('a figure has few triangles, and far fewer from far away', () => {
    const count = (far: boolean): number => {
      const s = new Shape(far);
      body(s);
      const most = (slot: Slot): number => Math.max(...pieces(slot).map(([, p]) => make(p, far).triangles));
      return s.triangles + most('hair') + most('face') + most('skirt') + most('load') + most('item') + Math.min(LEFT, most('item'));
    };
    expect(count(false)).toBeLessThan(900);
    expect(count(true)).toBeLessThan(count(false) * 0.4);
    expect(make(PIECES.item.bag, false).triangles).toBeLessThanOrEqual(LEFT);
  });

  test('all pieces hang on bones that exist and are painted with colours that exist', () => {
    const paints = 12 + Object.keys(COLOURS).length;
    expect(paints).toBeLessThan(256);
    for (const slot of ['hair', 'face', 'skirt', 'load', 'item', 'gear'] as const)
      for (const [name, piece] of pieces(slot))
        for (const far of [false, true]) {
          const { data } = make(piece, far);
          if (!far) expect(data.length, name).toBeGreaterThan(0);
          for (let i = 0; i < data.length; i += STEP) {
            expect(data.slice(i, i + STEP).every(Number.isFinite), name).toBe(true);
            expect(data[i + 3]!).toBeLessThan(BONES);
            expect(data[i + 6]!).toBeLessThan(paints);
          }
        }
  });
});
