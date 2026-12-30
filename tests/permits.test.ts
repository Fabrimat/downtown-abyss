import { describe, expect, test } from 'vitest';
import { t } from '../src/lang';
import { Ledger } from '../src/ledger';
import { LOOKS } from '../src/looks';
import { ALL_STAMPS, PERMITS, VISITS, countStamps, settle,type Grant } from '../src/permits';
import { defaultSave, parseSave, recordRun, type Save } from '../src/save';
import type { Lid } from '../src/sim/airlift';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { KITCHENS } from '../src/sim/eateries';
import { Game } from '../src/sim/game';
import type { ModeId } from '../src/sim/modes';
import { MUTATIONS } from '../src/sim/mutations';
import { SEASONS } from '../src/sim/seasons';
import { World, type Obj } from '../src/sim/world';
import { pack, unpack, wipe } from '../src/transfer';
import { PERMIT_ICON } from '../src/ui/permit-icons';
import { goalText } from '../src/ui/texts';
import { waters } from './places';

/** Seconds of the first day at which it is dark. */
const NIGHT = 0.7 * 180;

/** A run whose numbers can be set by hand, with the books that belong to it. */
class Desk {
  readonly save: Save;
  readonly game: Game;
  readonly ledger: Ledger;
  readonly news: Grant[] = [];

  constructor(mode: ModeId = 'hungry', save = defaultSave()) {
    this.save = save;
    this.game = new Game({ seed: 7, mode, density: 0 });
    this.ledger = new Ledger(this.game, save, (g) => this.news.push(...g));
  }

  /** Swallows some of a kind, the way the game reports it. */
  eat(key: ArchKey, n = 1, people = 0): void {
    const arch = ARCH[key];
    for (let k = 0; k < n; k++) {
      this.game.counts[arch.cat]++;
      if (arch.cat !== 'people') this.game.counts.people += people;
      this.ledger.swallowed({ arch } as Obj, people);
    }
  }

  look(): void {
    this.ledger.update(1);
  }

  step(id: string): number {
    this.look();
    return this.save.permits[id] ?? 0;
  }
}

const lid = (x: number, z: number): Lid => ({ x, z, r: 1 }) as Lid;
const times = (n: number, run: () => void): void => {
  for (let k = 0; k < n; k++) run();
};

/** How to earn every permit, up to its last step. */
const EARN: Record<string, (d: Desk) => void> = {
  size: (d) => void (d.game.hole.r = 16),
  level: (d) => void (d.game.level = 30),
  days: (d) => void (d.game.time = 180 * 50),
  hours: (d) => void (d.game.time = 50 * 3600),
  score: (d) => void (d.game.score = 20_000_000),
  first: (d) => d.eat('can'),
  people: (d) => void (d.game.counts.people = 50_000),
  vehicles: (d) => void (d.game.counts.vehicles = 25_000),
  buildings: (d) => void (d.game.counts.buildings = 12_000),
  animals: (d) => d.eat('cow', 1000),
  trees: (d) => d.eat('tree', 10_000),
  train: (d) => {
    d.eat('loco');
    d.game.time += 20;
    d.eat('carriage', 2);
    d.eat('flatcar');
  },
  bus: (d) => d.eat('bus', 1, 12),
  boats: (d) => d.eat('rowboat', 300),
  ship: (d) => d.eat('freighter'),
  ferry: (d) => d.eat('ferry', 1, 14),
  civic: (d) => d.eat('mixer', 250),
  areas: (d) => {
    // Where each of them is comes further down. Here it is only about the counting.
    const { cutter } = d.game.world;
    for (const a of VISITS) {
      cutter.areaAt = () => a;
      d.look();
    }
  },
  summit: (d) => {
    const m = summit(d.game.world);
    Object.assign(d.game.hole, m);
  },
  sea: (d) => {
    const [x, z] = waters(7).offing!;
    Object.assign(d.game.hole, { x, z });
  },
  dam: (d) => times(5, () => d.ledger.dam('break')),
  wheels: (d) => times(5, () => d.ledger.fair('loose')),
  caught: (d) => d.ledger.fair('caught'),
  launches: (d) => times(5, () => d.ledger.launch('up')),
  toppled: (d) => d.ledger.launch('topple'),
  thrust: (d) => d.ledger.launch('thrust'),
  malls: (d) => times(5, () => d.ledger.mall('down')),
  bargain: (d) => d.ledger.mall('sale'),
  giant: (d) => void (d.game.hole.r = 18),
  century: (d) => void (d.game.time = 180 * 100),
  fortune: (d) => void (d.game.score = 60_000_000),
  offices: (d) => times(10, () => d.ledger.department('branch')),
  closed: (d) => times(5, () => d.ledger.department('closed')),
  meteors: (d) => d.eat('meteorite', 10),
  bullseye: (d) => d.ledger.meteor('caught'),
  goldtrain: (d) => d.ledger.gold('all'),
  bolts: (d) => times(10, () => d.ledger.storm('charged')),
  matches: (d) => times(5, () => d.ledger.match('won')),
  sector: (d) => d.eat('stand', 1, 40),
  pens: (d) => times(30, () => d.ledger.zoo('out')),
  aviary: (d) => d.ledger.zoo('birds'),
  farm: (d) => d.eat('wheat', 100),
  camp: (d) => {
    d.game.time = NIGHT;
    d.eat('tent');
  },
  far: (d) => void (d.game.hole.x += 3000),
  meal: (d) => void (d.game.meals = 250),
  chain: (d) => {
    d.game.chain.count = 100;
    d.eat('can');
  },
  variety: (d) => {
    d.ledger.squareMeal();
    d.game.time += 25;
    d.ledger.squareMeal();
  },
  nogulp: (d) => {
    d.ledger.gulp(false);
    d.game.hole.r = 5;
  },
  starving: (d) =>
    times(10, () => {
      d.game.hunger = 4;
      d.look();
      d.game.hunger = 25;
      d.look();
    }),
  hungry: (d) => void (d.game.hole.r = 8),
  return: (d) => times(50, () => d.ledger.returned()),
  dodge: (d) => times(50, () => d.ledger.lidLanded(lid(d.game.hole.x + d.game.hole.r + 1.5, d.game.hole.z), 'miss')),
  file: (d) => d.ledger.attention(5),
  lid: (d) => d.ledger.hooked(false),
  helicopter: (d) => void (d.game.downs = 50),
  cork: (d) => void (d.game.corks = 20),
  // Nothing was ever worn.
  pure: (d) => void (d.game.corks = 1),
  clean: (d) => [4, 3, 2].forEach((n) => d.ledger.attention(n)),
  mutant: (d) => {
    for (const m of MUTATIONS) d.game.owned.set(m.id, m.max);
  },
  maxed: (d) => {
    for (const m of MUTATIONS.filter((m) => m.max > 1).slice(0, 3)) d.game.owned.set(m.id, m.max);
  },
  collector: (d) => {
    for (const m of MUTATIONS.filter((m) => !m.hungry)) d.game.owned.set(m.id, 1);
  },
  nightonly: (d) => {
    d.game.time = NIGHT;
    d.eat('can', 250);
  },
  vegetarian: (d) => {
    d.eat('bush', 40);
    d.game.hole.r = 3;
  },
  lights: (d) => {
    d.game.time = NIGHT;
    d.eat('lamp', 30);
  },
  peckish: (d) => {
    d.eat('can');
    d.game.time += 40;
  },
  convoy: (d) => {
    d.eat('mixer');
    d.game.time += 9;
    d.eat('mixer');
  },
  buffers: (d) => d.eat('buffers'),
  seasons: (d) => {
    d.eat('can');
    for (const s of SEASONS) {
      d.game.season = s;
      d.look();
    }
  },
  skate: (d) => {
    d.game.world.frozen = () => true;
    d.look();
    d.game.hole.x += 501;
  },
  snowmen: (d) => d.eat('snowman', 50),
  cranes: (d) => d.eat('gantry', 50),
  lighthouse: (d) => d.eat('lighthouse'),
  towels: (d) => (['towel', 'parasol', 'deckchair'] as const).forEach((k) => d.eat(k, 100)),
  menu: (d) => KITCHENS.slice(0, 15).forEach((k) => d.eat(k)),
  campers: (d) => (['motorhome', 'campervan', 'caravan'] as const).forEach((k) => d.eat(k, 84)),
  catch: (d) => (['nets', 'netrack', 'pots', 'fishbox'] as const).forEach((k) => d.eat(k, 125)),
  trio: (d) => (['ambulance', 'police', 'engine'] as const).forEach((k) => d.eat(k)),
  fires: (d) => times(50, () => d.ledger.doused('hole')),
  stakes: (d) => times(50, () => d.ledger.field('cut')),
  plug: (d) => times(40, () => d.ledger.plug('sunk')),
  inspector: (d) => times(40, () => d.ledger.inspection('caught')),
  witness: (d) => {
    d.game.services.witness = () => true;
    d.eat('police');
  },
};

function summit(w: World): { x: number; z: number } {
  const { macro } = w.plan;
  for (let r = 2; r < 9; r++) {
    for (let i = -r; i <= r; i++) {
      for (let j = -r; j <= r; j++) {
        const m = macro.massif(i, j);
        if (m) return { x: m.x, z: m.z };
      }
    }
  }
  throw new Error('no mountain');
}

describe('permits', () => {
  test('each has a name of its own, a drawing, rising steps and words for every step', () => {
    expect(new Set(PERMITS.map((p) => p.id)).size).toBe(PERMITS.length);
    expect(new Set(PERMITS.map((p) => t(`permit.${p.id}`))).size).toBe(PERMITS.length);
    expect(Object.keys(PERMIT_ICON).sort()).toEqual(PERMITS.map((p) => p.id).sort());
    expect(new Set(Object.values(PERMIT_ICON)).size, 'two permits share a drawing').toBe(PERMITS.length);
    for (const p of PERMITS) {
      expect(p.steps.length, p.id).toBeLessThanOrEqual(4);
      p.steps.forEach((n, k) => {
        if (k > 0) expect(n, p.id).toBeGreaterThan(p.steps[k - 1]!);
        expect(goalText(p, k + 1), p.id).not.toMatch(/[#{}]|NaN|undefined/);
      });
      expect(new Set(p.steps.map((_, k) => goalText(p, k + 1))).size, `${p.id}: every step asks for something else`).toBe(p.steps.length);
    }
  });

  /** They are on the devices of the players. Add to this list, but never change it. */
  test('the ids and steps that were released stay as they are', () => {
    expect(Object.fromEntries(PERMITS.map((p) => [p.id, p.steps.join(' ')]))).toMatchSnapshot();
  });

  test.each(PERMITS.map((p) => p.id))('%s can be earned, and is given once', (id) => {
    const p = PERMITS.find((q) => q.id === id)!;
    const d = new Desk();
    d.look();
    expect(d.save.permits[id] ?? 0, 'given for nothing').toBe(0);
    d.news.length = 0;
    EARN[id]!(d);
    expect(d.step(id)).toBe(p.steps.length);
    const mine = d.news.filter((g) => g.permit.id === id);
    expect(mine.reduce((n, g) => n + g.stamps, 0)).toBe(p.steps.length);
    d.news.length = 0;
    times(3, () => d.look());
    expect(d.news.filter((g) => g.permit.id === id)).toEqual([]);
    // Not again after a reload either.
    const back = parseSave(JSON.stringify(d.save));
    expect(back.permits[id]).toBe(p.steps.length);
    expect(settle(back).filter((g) => g.permit.id === id)).toEqual([]);
  });

  test('what comes close does not count', () => {
    const not = (id: string, run: (d: Desk) => void, mode: ModeId = 'hungry'): void => {
      const d = new Desk(mode);
      run(d);
      expect(d.step(id), id).toBe(0);
    };
    not('train', (d) => {
      d.eat('loco');
      d.game.time += 31;
      d.eat('carriage', 3);
    });
    not('nogulp', (d) => {
      d.ledger.gulp(true);
      d.game.hole.r = 6;
    });
    not('vegetarian', (d) => {
      d.eat('bus', 1, 3);
      d.game.hole.r = 4;
    });
    not('camp', (d) => d.eat('tent'));
    not('lid', (d) => d.ledger.hooked(true));
    // Nobody has to touch anything for this.
    not('peckish', (d) => void (d.game.time += 45));
    not('dodge', (d) => d.ledger.lidLanded(lid(d.game.hole.x, d.game.hole.z), 'hit'));
    not('dodge', (d) => d.ledger.lidLanded(lid(d.game.hole.x + 40, d.game.hole.z), 'miss'));
    not('trio', (d) => {
      d.eat('ambulance', 2);
      d.eat('police');
    });
    // Somebody else was faster, or nobody came.
    not('fires', (d) => (['engine', 'none'] as const).forEach((by) => d.ledger.doused(by)));
    not('stakes', (d) => (['torn', 'taped', 'empty'] as const).forEach((e) => d.ledger.field(e)));
    not('plug', (d) => (['caught', 'miss', 'hit'] as const).forEach((e) => d.ledger.plug(e)));
    not('inspector', (d) => (['come', 'open', 'forced', 'leave'] as const).forEach((e) => d.ledger.inspection(e)));
    not('witness', (d) => d.eat('police'));
    not('clean', (d) => {
      d.ledger.attention(5);
      d.ledger.siege('won');
      d.ledger.attention(0);
    });
    not('sea', (d) => {
      // Just as far from the shore, but on dry land.
      const { x, z } = summit(d.game.world);
      Object.assign(d.game.hole, { x, z });
    });
    // Without hunger there is nothing to it.
    not('hungry', (d) => void (d.game.hole.r = 9), 'sated');
    not('peckish', (d) => void (d.game.time += 100), 'sated');
    not(
      'starving',
      (d) => {
        d.game.hunger = 1;
        d.look();
        d.game.hunger = 90;
      },
      'sated',
    );
  });

  test('lamps of two nights are not added up', () => {
    const d = new Desk();
    d.game.time = NIGHT;
    d.eat('lamp', 20);
    d.game.time += 180;
    d.eat('lamp', 20);
    expect(d.step('lights')).toBe(0);
  });

  test('runs without hunger count for size, level, days and score', () => {
    const d = new Desk('sated');
    d.game.hole.r = 6;
    d.game.level = 12;
    d.game.time = 180 * 6;
    d.game.score = 250_000;
    d.look();
    for (const id of ['size', 'level', 'days', 'score']) expect(d.save.permits[id], id).toBe(2);
  });

  test('all kinds of area exist close enough to be visited', { timeout: 60_000 }, () => {
    // Christmas is only there for some weeks, and no permit needs it.
    const missing = new Set<string>(VISITS.filter((a) => a !== 'yule'));
    for (const seed of [7, 11]) {
      const { cutter } = new World(seed);
      for (let r = 0; r < 60 && missing.size > 0; r++) {
        for (let a = 0; a < 24; a++) missing.delete(cutter.areaAt(Math.cos(a * 0.2618) * r * 90, Math.sin(a * 0.2618) * r * 90) ?? '');
      }
    }
    expect([...missing]).toEqual([]);
  });
});

describe('older saves', () => {
  const old = (): string =>
    JSON.stringify({
      version: 1,
      totals: { runs: 9, time: 9000, meals: 30, bestRadius: 4, bestDay: 3, downs: 2, corks: 1, swallowed: { people: 2108, vehicles: 700 } },
      relaxed: [{ score: 4_078_243, time: 7300, radius: 14.4, city: '', world: 2 }],
      taught: true,
    });

  test('get stamps for what they have counted, once', () => {
    const s = parseSave(old());
    const news = settle(s);
    expect(s.permits).toMatchObject({ score: 3, size: 3, days: 3, people: 2, vehicles: 2, meal: 2, helicopter: 1, cork: 1, hours: 1, first: 1 });
    expect(news.reduce((n, g) => n + g.stamps, 0)).toBe(countStamps(s.permits));
    expect(settle(parseSave(JSON.stringify(s)))).toEqual([]);
  });

  test('a run that ends is not counted twice', () => {
    const d = new Desk();
    d.game.counts.people = 30;
    d.game.score = 10;
    d.ledger.close();
    const run = { score: 10, time: 5, radius: 1, city: '', world: 3, day: 1, meals: 0, counts: { ...d.game.counts }, mode: d.game.mode };
    recordRun(d.save, run);
    expect(settle(d.save)).toEqual([]);
    expect(d.save.permits['people']).toBeUndefined();
    expect(d.save.totals.swallowed.people).toBe(30);
  });

  test('a card picked right before the end is still in the collection', () => {
    const d = new Desk();
    d.ledger.update(1);
    d.game.owned.set('pup', 1);
    d.ledger.close();
    expect(d.save.feats.mutations).toEqual(['pup']);
  });

  test('nonsense in the file becomes nothing, or the most there is', () => {
    const s = parseSave(JSON.stringify({ permits: { size: 99, people: -1, days: 'x', nobody: 3, lid: 1.7 }, feats: { n: { boats: 'many', chain: -4 }, areas: ['park', 'moon', 5], mutations: 'all' } }));
    expect(s.permits).toEqual({ size: 4, lid: 1 });
    expect(s.feats.n.boats).toBe(0);
    expect(s.feats.areas).toEqual(['park']);
    expect(s.feats.mutations).toEqual([]);
  });
});

describe('looks for stamps', () => {
  test('come with 10, 25 and 45, with gold everywhere and with a great seal', () => {
    const s = defaultSave();
    const open = (): string[] => LOOKS.filter((l) => l.unlocked(s)).map((l) => l.id);
    expect(open()).toEqual(['clay']);
    let left = 10;
    for (const p of PERMITS) {
      const n = Math.min(left, p.steps.length, 2);
      if (n > 0) s.permits[p.id] = n;
      left -= n;
    }
    expect(countStamps(s.permits)).toBe(10);
    expect(open()).toEqual(['clay', 'redtape']);
    s.permits['size'] = 4;
    expect(open()).toContain('wax');
    for (const p of PERMITS) s.permits[p.id] = p.steps.length;
    expect(countStamps(s.permits)).toBe(ALL_STAMPS);
    expect(open()).toEqual(expect.arrayContaining(['redtape', 'cabinet', 'manhole', 'marble', 'wax']));
  });
});

describe('moving to another device', () => {
  const full = (): Save => {
    const s = defaultSave();
    s.settings.city = 'Żółw 漢字';
    s.settings.music = 0.25;
    s.totals.runs = 12;
    s.totals.swallowed.people = 1234;
    s.modes.hungry.records = [{ score: 900, time: 60, radius: 2, city: 'Żółw 漢字', world: 3 }];
    Object.assign(s.modes.hungry.totals, { runs: 12, time: 60, bestRadius: 2 });
    s.feats.n.boats = 7;
    s.feats.areas = ['park'];
    s.taught = true;
    settle(s);
    s.look = 'clay';
    return s;
  };

  test('nothing is lost, also when the text was broken into lines', () => {
    const s = full();
    const text = pack(s);
    const back = unpack(text.replace(/.{60}/g, '$&\n '))!.save;
    expect(back.settings).toEqual(s.settings);
    expect(back.modes).toEqual(s.modes);
    expect(back.totals).toEqual(s.totals);
    expect(back.permits).toEqual(s.permits);
    expect(back.feats.n.boats).toBe(7);
    expect(back.feats.areas).toEqual(['park']);
    // Once more from the copy gives the same text.
    expect(unpack(pack(back))!.save).toEqual(back);
  });

  test('half a text, or any other text, is refused', () => {
    const text = pack(full());
    for (const t of ['', 'hello', 'ABYSS1:', 'ABYSS1:!!!', text.slice(0, -40), text.slice(20), `ABYSS1:${btoa('{}')}`, `ABYSS1:${btoa('[1]')}`, 'ABYSS1:' + 'A'.repeat(300_000)]) expect(unpack(t), t.slice(0, 20)).toBeNull();
  });

  test('starting over keeps the settings only', () => {
    const s = full();
    wipe(s);
    expect(s.settings.city).toBe('Żółw 漢字');
    expect(s.taught).toBe(true);
    expect(s.modes).toEqual(defaultSave().modes);
    expect(s.totals.runs).toBe(0);
    expect(s.permits).toEqual({});
    expect(s.feats.n.boats).toBe(0);
  });
});
