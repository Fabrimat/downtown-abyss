/** The museum: every kind has its place, and what was eaten is counted and never lost. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { COUNTED, HALLS, HINTS, KIN, MUSEUM_KEY, PIECES, ROOMS, SAME, UNASKED, YEARLY, dump, found, loadMuseum, openMuseum, parseMuseum, storeMuseum, swallow, today, type Museum } from '../src/museum';
import { calmed } from '../src/render/exhibit';
import { shared } from '../src/render/materials';
import { FLAT, SHOWN, TURN, above, aslant, facing } from '../src/render/facing';
import { PEOPLE, guest } from '../src/render/guests';
import { PAINT, colourOf, sitter } from '../src/render/sitters';
import { DYE } from '../src/render/tailor';
import { alike, dress } from '../src/render/wardrobe';
import { defaultSave, storeSave } from '../src/save';
import type { Shelf } from '../src/shelf';
import { ARCH, ARCHETYPES, type ArchKey } from '../src/sim/archetypes';
import { CHRISTMAS_ONLY, FEASTS, FEAST_ONLY } from '../src/sim/calendar';
import { DEPARTMENT } from '../src/sim/department';
import { HELD, dropOf } from '../src/sim/folk';
import { KINDS } from '../src/sim/fleet';
import { LOOKS } from '../src/sim/services';
import { tints } from '../src/sim/tints';
import { pack, unpack } from '../src/transfer';
import { driven, plain, planned } from './dyes';

const DAY = '2026-12-28';

function box(all: Record<string, string> = {}): Shelf & { all: Record<string, string> } {
  return { all, read: (k) => all[k] ?? null, write: (k, v) => ((all[k] = v), true), remove: (k) => void Reflect.deleteProperty(all, k) };
}

/** The whole simulation as text, without the list of the archetypes itself, and without sets: they say what a kind is like, not that there is one. */
const sim = readdirSync('src/sim', { recursive: true, encoding: 'utf8' })
  .filter((f) => f.endsWith('.ts') && f !== 'archetypes.ts')
  .map((f) => readFileSync(`src/sim/${f}`, 'utf8'))
  .join('\n')
  .replace(/new Set<ArchKey>\([^)]*\)/g, '');
/** Vehicles are the keys of a table in fleet.ts. */
const made = (key: string): boolean => KINDS.some((k) => k === key) || new RegExp(`['"]${key}['"]|ARCH\\.${key}\\b`).test(sim);

describe('every kind of thing', () => {
  test('has a place, unless no city has it any more', () => {
    const shown = new Set<string>(PIECES.map((p) => p.key));
    // Something that nobody can meet must not be missing, and something new must not be forgotten.
    // These only stand in real cities, where nothing counts.
    const abroad = new Set<string>(['datepalm', 'bedhedge', 'balltree', 'planetree', 'darktree', 'palazzo', 'casa', 'canto', 'condominio', 'palazzata', 'zanca', 'stepgable', 'bellgable', 'longhouse', 'tilehouse', 'cityhall', 'postwing', 'fortwall', 'travertine', 'straittramcab', 'straittrammid', 'straittramlink', 'straittramshelter', 'straittramlamp', 'straittramdeck', 'straittramramp', 'straittramsign', 'straittramboard', 'straitbus', 'busdeck', 'busramp', 'buspost', 'lanekerb', 'solarshelter', 'buspole', 'rimbin', 'medianbed','duomofront', 'giulianocross', 'montaltofront', 'francescoapse', 'maltachurch', 'prefettfront', 'galleriafront', 'galleryhouse', 'zancacurve', 'postefront', 'postebay', 'posteblock', 'postewing', 'postecourt', 'leonifront', 'leonibay', 'leoniside', 'leonirear', 'leonimid', 'leoniglass', 'carminecross', 'leoninorth', 'leoniend', 'leonistub', 'cristore', 'salvatoredome', 'caterinadome', 'antonionave', 'gothicstump', 'breakwater', 'niklaasfront', 'baafstower', 'gentbelfry', 'meathall', 'meatgable', 'countsgate', 'rockgrotto', 'polveriera', 'rigoletto', 'rigopoppa', 'roundcar']);
    expect(ARCHETYPES.filter((a) => shown.has(SAME[a.key] ?? a.key) !== (made(a.key) && !abroad.has(a.key))).map((a) => a.key)).toEqual([]);
    expect(new Set(PIECES.map((p) => p.key)).size).toBe(PIECES.length);
  });

  test.each([['English', en], ['Italian', italian]] as const)('has a name, a description and a hint in %s', (_, words) => {
    const things: Record<string, unknown> = words.thing;
    const pieces: Record<string, unknown> = words.piece;
    const museum: Record<string, unknown> = words.museum;
    for (const p of PIECES) {
      expect(things[p.key], p.key).toBeTruthy();
      expect(pieces[p.key], p.key).toBeTruthy();
      expect(museum[`hint_${p.hint}`], p.hint).toBeTruthy();
      // Two lines on a small phone.
      expect(String(pieces[p.key]).length, p.key).toBeLessThanOrEqual(80);
    }
    expect(Object.keys(pieces).sort()).toEqual(PIECES.map((p) => p.key as string).sort());
    expect(new Set(Object.values(pieces)).size).toBe(PIECES.length);
    // Two cards with one name look like a mistake.
    const names = PIECES.map((p) => String(things[p.key]).toLowerCase());
    expect(names.filter((name, k) => names.indexOf(name) !== k)).toEqual([]);
  });

  test.each([['English', en], ['Italian', italian]] as const)('stands in a room that has a short name of its own in %s', (_, words) => {
    const museum: Record<string, unknown> = words.museum;
    const tabs = ROOMS.map((room) => String(museum[`tab_${room}`] ?? ''));
    expect(new Set(tabs).size).toBe(ROOMS.length);
    // As much as fits four times beside each other on the smallest phone.
    for (const tab of tabs) expect(tab, tab).toMatch(/^.{1,9}$/);
  });

  test('no room is empty and no hint is idle', () => {
    for (const room of ROOMS) expect(PIECES.filter((p) => p.room === room).length, room).toBeGreaterThan(3);
    for (const hint of HINTS) expect(PIECES.some((p) => p.hint === hint), hint).toBe(true);
  });

  test('from Christmas is there and says so, but nobody needs it', () => {
    expect(PIECES.filter((p) => p.hint === 'christmas').map((p) => p.key as string).sort()).toEqual([...CHRISTMAS_ONLY].sort());
    expect(COUNTED.filter((p) => CHRISTMAS_ONLY.includes(p.key))).toEqual([]);
    // The same for the events of the year.
    for (const [feast, hint] of [['visits', 'april'], ['launches', 'july'], ['night', 'longnight']] as const) {
      expect(PIECES.filter((p) => p.hint === hint).map((p) => p.key as string).sort(), hint).toEqual([...FEAST_ONLY[feast]].sort());
    }
    expect(FEASTS.length).toBe(3);
    expect(COUNTED.filter((p) => YEARLY.includes(p.key))).toEqual([]);
    expect(COUNTED.length).toBe(PIECES.length - YEARLY.length - UNASKED.length);
    // Nor does anybody have to wait for a visit.
    expect(PIECES.filter((p) => p.hint === 'visit').map((p) => p.key as string).sort()).toEqual([...UNASKED].sort());
    expect(COUNTED.filter((p) => UNASKED.includes(p.key))).toEqual([]);
    const m = openMuseum(defaultSave(), DAY);
    for (const key of YEARLY) swallow(m, key, 'Gravelton', DAY);
    expect(found(m)).toBe(0);
    for (const p of COUNTED) swallow(m, p.key, 'Gravelton', DAY);
    expect(found(m)).toBe(COUNTED.length);
  });
});

describe('the side that every thing shows', () => {
  test('is known, and only one', () => {
    const listed = Object.values(SHOWN).flat() as string[];
    const keys = PIECES.map((p) => p.key as string);
    // What is new has to be looked at once: which side is it known by?
    expect(keys.filter((key) => !listed.includes(key)), 'without a side in src/render/facing.ts').toEqual([]);
    expect(listed.filter((key) => !keys.includes(key)), 'not in the museum').toEqual([]);
    expect(listed.filter((key, k) => listed.indexOf(key) !== k), 'listed twice').toEqual([]);
    expect(facing('phone')).toBe(TURN.back);
    expect(FLAT.filter((key) => !keys.includes(key)), 'flat, but not in the museum').toEqual([]);
    expect(above('pizza')).toBeGreaterThan(above('car'));
    expect(aslant('pizza')).toBe(0);
    expect(aslant('car')).not.toBe(0);
  });
});

describe('whoever stands for a kind of people', () => {
  test('wears plain hair and nothing that says something else', () => {
    const keys = PIECES.map((p) => p.key).filter((key) => ARCH[key].cat === 'people');
    expect(Object.keys(PEOPLE).sort()).toEqual([...keys].sort());
    expect([...KIN].sort()).toEqual([...keys].sort());
    // Without the heading of the museum the Italian names need their noun.
    for (const key of KIN) expect(italian.over[`biggest_${key}`]).toBe(`Persona ${String(italian.thing[key]).toLowerCase()}`);
    for (const [key, who] of Object.entries(PEOPLE)) {
      expect(['crop', 'buzz', 'bob', 'long', 'tail'], key).toContain(who.mane);
      const look = dress(who.seed, who.role);
      expect(look.cover, key).toBeNull();
      expect(look.age, key).not.toBe('child');
    }
  });

  test('is somebody else in every kind', () => {
    const looks = Object.values(PEOPLE).map((who) => dress(who.seed, who.role));
    expect(new Set(looks.map((l) => l.dyes[DYE.skin])).size).toBe(looks.length);
    expect(new Set(looks.map((l) => l.expression)).size).toBe(3);
    expect(looks.some((l) => l.age === 'old')).toBe(true);
  });
});

describe('whoever else is of a kind', () => {
  const some = Array.from({ length: 24 }, (_, n) => n + 1);

  test('is never alike the one before, and always the same for the same number', () => {
    for (const key of Object.keys(PEOPLE) as ArchKey[])
      for (const n of some) {
        const [a, b] = [guest(key, n)!, guest(key, n - 1)!];
        expect(alike(a.look, b.look), `${key} ${n}`).toBeLessThan(0.75);
        expect(guest(key, n), `${key} ${n}`).toBe(a);
      }
    expect(guest('pine')).toBeNull();
  });

  test('is the same in the next visit, whoever was met first', async () => {
    vi.resetModules();
    const later = await import('../src/render/guests');
    for (const key of Object.keys(PEOPLE).reverse() as ArchKey[]) for (const n of [7, 2]) expect(later.guest(key, n), `${key} ${n}`).toEqual(guest(key, n));
  });

  test('is of every age, and some have a stick, a wheelchair, a pram or a dog', () => {
    const all = some.map((n) => guest('person', n)!.look);
    expect([...new Set(all.map((l) => l.age))].sort()).toEqual(['adult', 'child', 'old']);
    expect([...new Set(all.map((l) => l.aid))].sort()).toEqual(['dog', 'none', 'pram', 'stick', 'wheelchair']);
    // Everybody on foot who looks at a phone does so, and a farmer is known by the hoe.
    for (const n of some) expect([guest('gazer', n)!.item, guest('farmer', n)!.item], String(n)).toEqual(['phone', 'hoe']);
  });
});

describe('the halls', () => {
  test('are styled by names that nothing else on the screen has', () => {
    // All sheets are there at once: a rule for one page would change every other part with the same name.
    const read = (file: string): string => readFileSync(`src/ui/${file}`, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...read('museum.css').matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1]!.split(',')).map((s) => s.trim().replace(/^:root\S* /, ''));
    const own = new Set(selectors.flatMap((s) => /^\.([\w-]+)/.exec(s)?.[1] ?? []));
    // A card looks like all cards, and is only changed as `.card.piece`.
    own.delete('card');
    expect(own.size).toBeGreaterThan(10);
    const others = readdirSync('src/ui').filter((f) => f.endsWith('.css') && f !== 'museum.css' && f !== 'dark.css').map(read).join('\n');
    expect([...own].filter((name) => new RegExp(`\\.${name}(?![\\w-])`).test(others))).toEqual([]);
  });

  test('lead to every room once', () => {
    const all = Object.values(HALLS);
    expect(all.flatMap((h) => h.rooms).sort()).toEqual([...ROOMS].sort());
    // One row of names has to do on a phone.
    for (const { rooms, door } of all) {
      expect(rooms.length).toBeLessThan(5);
      expect(door.length).toBe(3);
      for (const key of door) expect(rooms, key).toContain(PIECES.find((p) => p.key === key)?.room);
    }
  });
});

describe('the colour of every thing', () => {
  /** Everybody is dressed on their own, see wardrobe.ts. */
  const models = PIECES.map((p) => p.key).filter((key) => ARCH[key].cat !== 'people' && !sitter(key));
  const text = (colour: number): string => colour.toString(16).padStart(6, '0');

  test('is one of a run, for whatever a run paints', () => {
    // A colour in the list of the museum that no run gives would be forgotten there.
    const wrong = models.filter((key) => PAINT[key] !== undefined && tints(key).length > 0 && !tints(key).includes(PAINT[key]));
    expect(wrong.map((key) => `${key}: ${text(PAINT[key]!)}, not ${tints(key).map(text).join(' ')}`)).toEqual([]);
    for (const [key, tint] of Object.entries(DEPARTMENT)) expect(colourOf(key as ArchKey), key).toBe(tint);
    for (const { key, tint } of Object.values(LOOKS)) expect(colourOf(key), key).toBe(tint);
  });

  test('is one that things have where they stand in a city', { timeout: 120_000 }, () => {
    const city = planned([3, 77, 1204], 30);
    // What always has the same colour shows it at once. Of the others these few cities do not show every colour, unless they are common.
    const often = models.filter((key) => {
      const of = [...(city.get(key)?.values() ?? [])];
      return of.reduce((a, b) => a + b, 0) >= (of.length > 1 ? 100 : 8);
    });
    // What a run paints as well is compared above and below.
    const still = often.filter((key) => tints(key).length === 0);
    expect(still.length).toBeGreaterThan(50);
    const wrong = still.filter((key) => !city.get(key)!.has(plain(colourOf(key))));
    expect(wrong.map((key) => `${key}: ${text(colourOf(key))}, not ${[...city.get(key)!.keys()].map(text).join(' ')}`)).toEqual([]);
  });

  test('is one that things have while they drive and float', { timeout: 120_000 }, () => {
    const run = driven([3, 77], 4);
    const seen = models.filter((key) => run.has(key));
    expect(seen.length).toBeGreaterThan(25);
    const wrong = seen.filter((key) => {
      const all = tints(key);
      return !(all.length > 0 ? all : [colourOf(key)]).some((c) => run.get(key)!.has(plain(c)));
    });
    expect(wrong.map((key) => `${key}: ${text(colourOf(key))}, not ${[...run.get(key)!.keys()].map(text).join(' ')}`)).toEqual([]);
  });
});

describe('the count', () => {
  test('remembers the first one, and says that it is new', () => {
    const m = openMuseum(defaultSave(), DAY);
    expect(found(m)).toBe(0);
    swallow(m, 'car', 'Gravelton', DAY);
    swallow(m, 'car', 'Elsewhere', '2027-01-02');
    expect(m.kinds['car']).toEqual({ n: 2, day: DAY, city: 'Gravelton', fresh: true });
    expect(found(m)).toBe(1);
  });

  test('takes a wire for a wire, however it hangs', () => {
    const m = openMuseum(defaultSave(), DAY);
    for (const key of ['tramwire', 'wirehang', 'wireflat'] as const) swallow(m, key, 'Gravelton', DAY);
    expect(m.kinds).toEqual({ tramwire: { n: 3, day: DAY, city: 'Gravelton', fresh: true } });
  });

  test('is the same after it was written and read, and small', () => {
    const save = defaultSave();
    const m = openMuseum(save, DAY);
    for (const a of ARCHETYPES) for (let k = 0; k < 3; k++) swallow(m, a.key, 'A name with twenty-four l', DAY);
    m.kinds['car']!.fresh = false;
    const shelf = box();
    storeMuseum(shelf, m);
    const back = loadMuseum(shelf, save);
    for (const k of Object.values(m.kinds)) k.city = k.city.slice(0, 24);
    expect(back).toEqual(m);
    expect(shelf.all[MUSEUM_KEY]!.length).toBeLessThan(ARCHETYPES.length * 70);
  });

  test('the day is the one of the player', () => expect(today(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));

  test('kinds of a newer version stay, although this one does not show them', () => {
    const save = defaultSave();
    const m = parseMuseum({ v: 1, opened: DAY, late: false, kinds: { unicorn: [4, DAY, 'X', 1] } }, save)!;
    expect(found(m)).toBe(0);
    expect(parseMuseum(JSON.parse(JSON.stringify(dump(m))), save)!.kinds['unicorn']).toEqual({ n: 4, day: DAY, city: 'X', fresh: true });
  });

  test.each(['', 'null', '[]', '{', '{"kinds":3}', '{"kinds":[1]}'])('starts anew from %j', (text) => {
    expect(loadMuseum(box({ [MUSEUM_KEY]: text }), defaultSave()).kinds).toEqual({});
  });

  test('leaves out single rows that make no sense', () => {
    const kinds = { car: [2, 'yesterday', 7, 1], van: ['many'], bus: [0, DAY, '', 0], 'a b': [1, DAY, '', 0], taxi: [1.9, '2026-13-45', 'Y', 'x'], bin: null };
    expect(parseMuseum({ opened: 5, kinds }, defaultSave())!.kinds).toEqual({ car: { n: 2, day: '', city: '', fresh: true }, taxi: { n: 1, day: '', city: 'Y', fresh: false } });
  });
});

describe('an older save', () => {
  test('tells what its permits prove, and nothing else', () => {
    const save = defaultSave();
    save.totals.runs = 12;
    Object.assign(save.feats.n, { snowmen: 7, ship: 1, trio: 1 });
    const m = openMuseum(save, DAY);
    expect(m.late).toBe(true);
    expect(Object.fromEntries(Object.entries(m.kinds).map(([k, v]) => [k, v.n]))).toEqual({ freighter: 1, snowman: 7, ambulance: 1, police: 1, engine: 1 });
    expect(Object.values(m.kinds).every((k) => k.day === '' && !k.fresh)).toBe(true);
  });

  test('a container ship that was eaten in pieces is one ship', () => {
    const save = defaultSave();
    const kinds = { shipstern: [2, DAY, 'X', 0], shipmid: [6, DAY, 'X', 0], shipbow: [1, DAY, 'Y', 0] };
    const m = parseMuseum({ v: 1, opened: DAY, late: false, kinds }, save)!;
    expect(m.kinds['containership']).toEqual({ n: 2, day: DAY, city: 'X', fresh: false });
    // Only once, however often it is read.
    swallow(m, 'containership', 'X');
    expect(parseMuseum(JSON.parse(JSON.stringify(dump(m))), save)!.kinds['containership']!.n).toBe(3);
  });

  test('an older version that was opened in between leaves the museum alone, and its permits still count', () => {
    const save = defaultSave();
    const shelf = box();
    const m = openMuseum(save, DAY);
    swallow(m, 'lighthouse', 'Z', DAY);
    storeMuseum(shelf, m);
    // It only knows the save, and has eaten a freighter and another lighthouse.
    Object.assign(save.feats.n, { ship: 1, lighthouse: 1 });
    storeSave(shelf, save);
    const back = loadMuseum(shelf, save);
    expect(back.kinds['freighter']!.n).toBe(1);
    expect(back.kinds['lighthouse']).toEqual({ n: 1, day: DAY, city: 'Z', fresh: true });
  });

  test('somebody new is not told about earlier runs', () => expect(openMuseum(defaultSave(), DAY).late).toBe(false));
});

describe('a copy for another device', () => {
  const filled = (): Museum => {
    const m = openMuseum(defaultSave(), DAY);
    swallow(m, 'whale', 'Blubberton', DAY);
    return m;
  };

  test('brings the museum along', () => expect(unpack(pack(defaultSave(), null, filled()))!.museum).toEqual(filled()));

  test('from before there was one says nothing about it', () => expect(unpack(pack(defaultSave()))!.museum).toBeNull());
});

test('people and what they carry stand there as in the city, not as the boxes that stand for them', () => {
  // What somebody can drop has no model of its own.
  const lost = HELD.map((_, k) => dropOf(k));
  for (const a of ARCHETYPES) {
    const s = sitter(a.key);
    expect(s !== null, a.key).toBe(a.cat === 'people' || lost.includes(a.key));
    if (s) for (const k of [0, 1, 2] as const) expect(s.hi[k], a.key).toBeGreaterThan(s.lo[k]);
  }
});

test('the shaders are only told things that they know', () => {
  for (const name of calmed) expect(name in shared, name).toBe(true);
});
