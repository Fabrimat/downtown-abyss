/** The rules for what is heard. What it sounds like is measured by tools/sound. */
import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BEDS, CUES, LAYERS, MATTER, NEAR, OF, ROOM, VOICES, deepen, layers, matterOf, rung, sizeOf, weight, type CueName, type NearName, type Scene } from '../src/audio/cues';
import { Director, swallow, type Voice, type Where } from '../src/audio/director';
import { Ears } from '../src/audio/ears';
import list from '../src/audio/packs/index.json';
import { Rng } from '../src/core/rng';
import { ARCH, ARCHETYPES } from '../src/sim/archetypes';
import { Autoplayer } from '../src/sim/autoplayer';
import { AID, Act, HOLD } from '../src/sim/folk';
import { Game } from '../src/sim/game';
import { RealPlan } from '../src/sim/plan/real';
import messina from '../src/cities/messina.json';
import type { CityMap } from '../src/sim/plan/real';
import { DT, driver, findHalt, live } from './places';

const effects = list.effects as unknown as Record<string, [number, number, number][]>;
const make = (seed = 1): Director => {
  const rng = new Rng(seed);
  return new Director(CUES, { room: ROOM, voices: VOICES }, (k) => (effects[k] ?? []).map((t) => t[2]), () => rng.next());
};
const calm: Scene = { size: 0, danger: 0, night: 0, people: 0, green: 0, water: 0, traffic: 0, height: 0, gusts: 0, snow: 0 };

describe('the sound files', () => {
  it('hold every sound the game can ask for, and stay small', () => {
    expect(Object.keys(list.effects).sort()).toEqual(Object.keys(CUES).sort());
    expect(Object.keys(list.places).sort()).toEqual([...Object.keys(BEDS), ...Object.keys(NEAR)].sort());
    expect(Object.keys(list.music)).toEqual([...LAYERS]);
    let total = 0;
    for (const p of ['effects', 'places', 'music'] as const) {
      const size = statSync(`src/audio/packs/${p}.bin`).size;
      const takes = (Object.values(list[p]) as unknown as [number, number, number][][]).flat();
      expect(takes.reduce((n, t) => n + t[1], 0)).toBe(size);
      const file = readFileSync(`src/audio/packs/${p}.bin`);
      // Every piece starts with a frame of its own.
      for (const [at] of takes) expect([file[at], file[at + 1]! & 0xe0]).toEqual([0xff, 0xe0]);
      total += size;
    }
    expect(total).toBeLessThan(3.5e6);
  });

  it('give all layers of the music the same length', () => {
    expect(new Set(Object.values(list.music).map((t) => t[0]![2])).size).toBe(1);
  });
});

describe('swallowing', () => {
  it('has a sound for everything that is not a person', () => {
    for (const a of ARCHETYPES) {
      const m = matterOf(a.key, a.cat);
      if (a.cat === 'people') expect(m).toBeNull();
      else for (const s of ['s', 'm', 'l'] as const) expect(CUES).toHaveProperty(MATTER[m!][s]);
    }
    expect(OF.tower).toBe('glass');
  });

  it('gets lower with size, whatever the chain is doing', () => {
    let last = Infinity;
    for (let w = 0; w <= 0.399; w += 0.02) {
      expect(deepen(w)).toBeLessThan(last);
      last = deepen(w);
    }
    const sizes = [0.05, 0.5, 0.95].map(sizeOf);
    expect(sizes).toEqual(['s', 'm', 'l']);
    expect(weight(ARCH.car.need, 0.9)).toBeGreaterThan(weight(ARCH.car.need, 0.2));
    expect(weight(ARCH.church.need, 0.5)).toBeGreaterThan(weight(ARCH.can.need, 0.5));
    const bite = (chain: number): Voice => swallow(make(), 0, { key: 'car', cat: 'vehicles', need: 1.8, ratio: 0.9, chain, people: 0 })[0]!;
    expect(bite(40)).toEqual(bite(0));
  });

  it('climbs at most eight notes', () => {
    expect(rung(2)).toBe(-1);
    const notes = Array.from({ length: 200 }, (_, i) => rung(i + 3));
    expect(Math.min(...notes)).toBe(0);
    expect(Math.max(...notes)).toBe(effects['chain']!.length - 1);
  });
});

describe('the director', () => {
  it('never plays more than there is room for, however much falls in', () => {
    const d = make();
    const rng = new Rng(4);
    const live = new Map<number, Voice>();
    let played = 0;
    for (let i = 0; i < 6000; i++) {
      const now = i / 60;
      const a = ARCHETYPES[Math.floor(rng.next() * ARCHETYPES.length)]!;
      for (const v of swallow(d, now, { key: a.key, cat: a.cat, need: a.need, ratio: rng.next(), chain: i, people: a.cat === 'people' ? 1 : 0 })) {
        for (const k of v.drop) expect(live.delete(k)).toBe(true);
        live.set(v.id, v);
        played++;
      }
      for (const [k, v] of live) if (v.ends <= now) live.delete(k);
      expect(live.size).toBeLessThanOrEqual(VOICES);
      expect([...live.values()].filter((v) => CUES[v.name as CueName].group === 'matter').length).toBeLessThanOrEqual(ROOM.matter);
    }
    expect(played).toBeGreaterThan(500);
    expect(played).toBeLessThan(100 * 25);
  });

  it('lets important sounds through and refuses small ones', () => {
    const d = make();
    for (const k of ['splat', 'pour', 'snap', 'crunch'] as const) expect(d.ask(k, 0)).not.toBeNull();
    expect(d.ask('strain', 0.01)).toBeNull();
    const crash = d.ask('crash', 0.02)!;
    expect(crash.drop).toHaveLength(1);
    expect(d.duck(0.03)).toBe(CUES.crash.duck);
    expect(d.duck(60)).toBe(0);
  });

  it('gets quieter when much is going on, and with distance', () => {
    const quiet = make().ask('eat-s', 0)!.gain;
    const d = make();
    let last = 0;
    for (let t = 0; t < 5; t += 0.11) last = d.ask('eat-s', t)?.gain ?? last;
    expect(last).toBeLessThan(quiet - 3);
    const far = [0, 0.5, 1].map((x) => make().ask('crash', 0, { far: x })!.gain);
    expect(far[0]).toBeGreaterThan(far[1]!);
    expect(far[1]).toBeGreaterThan(far[2]!);
    expect(make().ask('crash', 0, { far: 2 })).toBeNull();
    expect(make().ask('horn', 0, { side: -1 })!.pan).toBeLessThan(-0.5);
  });

  it('does not repeat a take at once', () => {
    const d = make(9);
    let last = -1;
    for (let i = 0; i < 40; i++) {
      const v = d.ask('metal-s', i)!;
      expect(v.take).not.toBe(last);
      last = v.take;
    }
  });
});

describe('the music', () => {
  it('follows danger, night and size', () => {
    expect(layers(calm)).toMatchObject({ base: 1, calm: 1, size: 0, danger: 0, night: 0 });
    expect(layers({ ...calm, danger: 1 })).toMatchObject({ calm: 0, danger: 1 });
    expect(layers({ ...calm, night: 1 }).calm).toBeLessThan(0.2);
    expect(layers({ ...calm, night: 1 }).night).toBe(1);
    expect(layers({ ...calm, size: 1 }).size).toBe(1);
  });
});

describe('the ears', () => {
  it('hear traffic, trains and the hole itself in a real run, and never ask for nonsense', () => {
    const heard = new Map<CueName, number>();
    const near = new Set<NearName>();
    const rng = new Rng(3);
    const ears = new Ears(
      {
        play(name: CueName, w: Where = {}) {
          expect(CUES).toHaveProperty(name);
          for (const v of Object.values(w)) expect(Number.isFinite(v)).toBe(true);
          heard.set(name, (heard.get(name) ?? 0) + 1);
        },
        mood(s, n) {
          for (const v of Object.values(s)) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
          }
          for (const [k, v] of Object.entries(n)) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
            if (v > 0) near.add(k as NearName);
          }
        },
      },
      () => rng.next(),
    );
    const game = new Game({ seed: 7, mass: 60 });
    game.prepare();
    const auto = new Autoplayer(game);
    for (let i = 0; i < 30 * 150; i++) {
      auto.update(1 / 30);
      game.hunger = Math.max(game.hunger, 40);
      game.update(1 / 30, auto.ix, auto.iz);
      if (game.choice) game.choose(game.choice[0]!);
      ears.update(1 / 30, game);
    }
    for (const k of ['car', 'tip-metal'] as const) expect(heard.get(k) ?? 0, k).toBeGreaterThan(0);
    // Something that happens all the time is a noise, not a sound.
    expect(heard.get('brake') ?? 0).toBeLessThan(40);
    expect(near).toContain('engine');
    expect(heard.has('hunger')).toBe(false);
    game.hunger = 10;
    ears.update(1 / 30, game);
    expect(heard.get('hunger')).toBe(1);
    expect(heard.get('heart')).toBe(1);
  });

  it('hear people who fall, gasp and drop what they hold, and their dogs, once each', () => {
    const game = new Game({ seed: 7, mass: 60 });
    game.prepare();
    const w = game.people.list.find((k) => k.active)!;
    const heard: CueName[] = [];
    const ears = new Ears({ play: (name: CueName) => void heard.push(name), mood: () => undefined }, () => 0.5);
    const listen = (): CueName[] => {
      heard.length = 0;
      // The game stands still meanwhile.
      for (let k = 0; k < 3; k++) ears.update(0.11, game);
      return heard.filter((k) => ['gasp', 'tumble', 'clatter', 'soft-s', 'woof', 'photo'].includes(k));
    };
    w.obj.x = game.hole.x + 6;
    w.obj.z = game.hole.z;
    w.obj.act = Act.Free;
    w.obj.aid = AID.none;
    w.obj.held = HOLD.camera;
    expect(listen()).toEqual([]);
    w.obj.act = Act.Film;
    expect(listen()).toEqual(['photo']);
    w.obj.act = Act.Shock;
    expect(listen()).toEqual(['gasp']);
    w.obj.act = Act.Trip;
    w.obj.held = HOLD.none;
    expect(listen()).toEqual(['clatter', 'gasp']);
    w.obj.act = Act.Fall;
    expect(listen()).toEqual([]);
    w.obj.act = Act.Floor;
    expect(listen()).toEqual(['tumble']);
    w.obj.aid = AID.dog;
    w.obj.act = Act.Back;
    expect(listen()).toEqual(['woof']);
    // Somebody else has this place in the list now, who has not done anything yet.
    w.n++;
    w.obj.act = Act.Shock;
    expect(listen()).toEqual([]);
  });

  it('hear a tram ring as it leaves its stop and when somebody is in its way, but not every time', () => {
    const game = new Game({ seed: 7, mass: 60 });
    game.prepare();
    const t = { active: true, v: 0, dwell: -1, held: 0, blocked: 0, coaches: [{ obj: { x: game.hole.x + 5, z: game.hole.z } }] };
    Object.assign(game.trams, { list: [t] });
    const rung: (number | undefined)[] = [];
    const ears = new Ears({ play: (name: CueName, w: Where = {}) => void (name === 'tram-bell' && rung.push(w.take)), mood: () => undefined }, () => 0.5);
    const listen = (seconds: number): (number | undefined)[] => {
      rung.length = 0;
      for (let k = 0; k < seconds; k += 0.11) ears.update(0.11, game);
      return [...rung];
    };
    expect(listen(1)).toEqual([]);
    t.dwell = 3;
    expect(listen(1)).toEqual([]);
    t.dwell = -1;
    expect(listen(1)).toEqual([0]);
    // Somebody is in its way right after that. Everybody has heard it already.
    t.held = 2;
    expect(listen(1)).toEqual([]);
    t.held = 0;
    expect(listen(60)).toEqual([]);
    t.held = 2;
    expect(listen(60)).toEqual([1]);
    // Two streets away it is nobody's business.
    t.held = 0;
    t.coaches[0]!.obj.x += game.range * 2;
    listen(1);
    t.held = 2;
    expect(listen(1)).toEqual([]);
  });

  it('hear a bus open its doors at a stop, and close them', () => {
    const { game, halt } = findHalt('bus', (h) => h.s >= 38 && h.line.length - h.s >= 22);
    const bus = driver(game, 'bus', halt.line, halt.side, halt.s - 20, halt.line.lanes - 1);
    const heard: CueName[] = [];
    const ears = new Ears({ play: (name: CueName) => void heard.push(name), mood: () => undefined }, () => 0.5);
    let open = false;
    let shut = 0;
    live(game, 45, () => {
      ears.update(DT, game);
      open ||= bus.dwell >= 0;
      if (open && bus.dwell < 0) shut += DT;
      return shut > 1;
    });
    expect(heard.filter((k) => k === 'doors')).toHaveLength(2);
    expect(heard).toContain('air');
  });
});

describe('the sea of a real city', () => {
  /** How much water is in the air at a place, once the ears have been there a while. */
  const waterAt = ([x, z]: readonly [number, number]): number => {
    const game = new Game({ seed: 7, plan: new RealPlan(messina as unknown as CityMap, 7, false), x, z });
    game.prepare();
    let water = 0;
    const ears = new Ears({ play: () => undefined, mood: (s: Scene) => void (water = s.water) }, () => 0.5);
    for (let k = 0; k < 100; k++) ears.update(0.11, game);
    return water;
  };

  it('is heard on the waterfront, though no block there is called water', () => {
    expect(waterAt([270, -400])).toBeGreaterThan(0.5);
  });

  it('is not heard in the middle of the town', () => {
    expect(waterAt([0, 0])).toBeLessThan(0.2);
  });
});
