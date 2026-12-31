/** The words of the game: complete in every language, all in use, and nowhere else than in src/lang. */
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, describe, expect, test } from 'vitest';
import { seedFromText, seedOfCity } from '../src/core/rng';
import { EARLY, LANGS, date, distance, duration, goalLength, goalWritten, holeSize, list, measureIn, number, reached, pretend, speak, spoken, t, type Entry, type Words } from '../src/lang';
import { pick } from '../src/lang/early';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { stretch } from '../src/lang/stretch';
import { LOOKS } from '../src/looks';
import { SYSTEMS } from '../src/measures';
import { PERMITS } from '../src/permits';
import { defaultSave, parseSave } from '../src/save';
import { ARCH } from '../src/sim/archetypes';
import { MODE_IDS } from '../src/sim/modes';
import { MUTATIONS, TREATS } from '../src/sim/mutations';
import { GLYPHS, MARKS } from '../src/ui/lettering';

const ALL: Record<string, Words> = { en, it: italian };

/** Every text of a language with its key. One with plural forms comes once for each. */
function texts(words: Words): [key: string, text: string, form: string][] {
  return Object.entries(words).flatMap(([section, entries]) =>
    Object.entries(entries as Record<string, Entry>).flatMap(([name, entry]): [string, string, string][] =>
      typeof entry === 'string' ? [[`${section}.${name}`, entry, '']] : Object.entries(entry).map(([form, text]) => [`${section}.${name}`, text!, form]),
    ),
  );
}

/** The two versions of a text in which a measure is written out. */
const PAIR = new Set<string>(SYSTEMS);

const slots = (text: string): string[] => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();

afterEach(() => {
  measureIn('metric');
  return speak('en');
});

test('Italian says inghiottire, never ingoiare', () => {
  const all = [...texts(italian).map(([, text]) => text), ...Object.values(EARLY.it).map(String)];
  expect(all.filter((text) => /ingoi/i.test(text))).toEqual([]);
});

describe('every language', () => {
  test('is in the list, and the list is all there is', () => {
    expect(Object.keys(ALL).sort()).toEqual([...LANGS].sort());
    const files = readdirSync('src/lang').map((f) => f.replace('.ts', ''));
    expect(files.filter((f) => !['index', 'early', 'stretch'].includes(f)).sort()).toEqual([...LANGS].sort());
  });

  test.each(Object.keys(ALL))('%s has all keys, the same names to fill in, and clean texts', (lang) => {
    const words = ALL[lang]!;
    const source = new Map(texts(en).map(([key]) => [key, new Set<string>()]));
    for (const [key, text] of texts(en)) for (const s of slots(text)) source.get(key)!.add(s);
    expect([...new Set(texts(words).map(([key]) => key))].sort()).toEqual([...source.keys()].sort());
    const plurals = new Set(texts(words).filter(([, , form]) => form && !PAIR.has(form)).map(([key]) => key));
    const known = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
    for (const [key, text, form] of texts(words)) {
      const wants = source.get(key)!;
      for (const s of slots(text)) expect(wants.has(s) || s === 'n', `${lang} ${key} fills in {${s}}`).toBe(true);
      // A single one may be written out: "one more bite".
      if (form !== 'one' && form !== 'zero') expect(slots(text), `${lang} ${key}`).toEqual([...wants].sort());
      if (plurals.has(key)) expect(wants.has('n') || [...wants].length === 0, `${lang} ${key} is counted by {n}`).toBe(true);
      if (form && !PAIR.has(form)) expect(known, `${lang} ${key}`).toContain(form);
      expect(text, `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u2018\u2019\u201c\u201d]/);
      expect(text, `${lang} ${key}`).toBe(text.trim().normalize('NFC'));
      expect(text, `${lang} ${key}`).not.toMatch(/ {2}|^$/);
      expect(text.split('*').length % 2, `${lang} ${key} closes every *`).toBe(1);
      // The slip on the title has one bold line and shows what follows it, up to the next *.
      if (/^title\.(news$|stamps$|spoilt_)/.test(key)) expect(text, `${lang} ${key} is one bold line and a text`).toMatch(/^\*[^*]+\*[^*]+$/);
    }
  });

  /**
   * A measure in a text is filled in by the game, see src/measures.ts. One that is written out has a version for
   * each system: { metric: 'Twenty kilos', imperial: 'Forty-four pounds' }.
   */
  test.each(Object.keys(ALL))('%s has no measure that stays the same in other units', (lang) => {
    const METRIC = /\d ?(?:m|km|cm|mm|g|kg|t|l|ha)\b|km\/h|[²³°]|(?<!\p{L})(?:(?:kilo|centi|milli)?met(?:re|er)s?|kilo(?:gram)?s?|tonnes?|(?:milli)?lit(?:re|er)s?|hectares?|celsius|(?:chilo|centi|milli)?metr[oi]|chil[oi]|chilogramm[oi]|quintal[ei]|tonnellat[ae]|litr[oi]|ettar[oi])(?!\p{L})/iu;
    const IMPERIAL = /\d ?(?:ft|in|mi|lb|oz|mph)\b|(?<!\p{L})(?:feet|inch(?:es)?|miles?|pounds?|ounces?|gallons?|acres?|yards|tons?|fahrenheit|piedi|pollici|migli[ao]|libbr[ae]|gallon[ei]|acr[oi]|iard[ae])(?!\p{L})/iu;
    /** Not a measure: a sport with a unit of its own, a phrase, feet that somebody stands on, and what a restaurant is called. */
    const PHRASES = new Set(['mode.gridiron_note', 'area.gridiron_note', 'settings.meter', 'settings.units_note', 'piece.taxi', 'piece.giraffe', 'piece.corn', 'eateries.burgerbar', 'eateries.beachbar']);
    const STANDING = /(?:in|a) piedi?(?: libero)?(?!\p{L})/giu;
    const wrong = texts(ALL[lang]!).filter(([key, text, form]) => {
      if (PHRASES.has(key)) return false;
      const rest = text.replace(STANDING, '');
      // Neither may the wrong system stand in a version.
      return (form !== 'metric' && METRIC.test(rest)) || (form !== 'imperial' && IMPERIAL.test(rest));
    });
    expect(wrong.map(([key, text]) => `${key}: ${text}`)).toEqual([]);
    for (const [key, entry] of Object.entries(ALL[lang]!).flatMap(([s, all]) => Object.entries(all as Record<string, Entry>).map(([k, e]) => [`${s}.${k}`, e] as const))) {
      if (typeof entry !== 'string' && 'metric' in entry) expect([Object.keys(entry), METRIC.test(entry.metric), IMPERIAL.test(entry.imperial)], `${lang} ${key}`).toEqual([[...SYSTEMS], true, true]);
    }
  });

  test.each(LANGS)('%s has the first words and a manifest', (lang) => {
    expect(Object.keys(EARLY[lang])).toEqual(Object.keys(EARLY.en));
    for (const text of Object.values(EARLY[lang])) expect(text).not.toMatch(/[\u2013\u2014\u2018\u2019<>"]|^$/);
    const read = (file: string): Record<string, unknown> => JSON.parse(readFileSync(`public/${file}`, 'utf8')) as Record<string, unknown>;
    const mine = read(lang === 'en' ? 'manifest.webmanifest' : `manifest.${lang}.webmanifest`);
    expect(mine['description']).toBe(EARLY[lang].manifest);
    // Everything else has to be the same, or browsers take it for another game.
    // Only the pictures are taken in each language.
    const bare = (m: Record<string, unknown>, of: string): unknown => ({ ...m, description: '', lang: '', screenshots: (m['screenshots'] as { src: string }[]).map((s) => ({ ...s, src: s.src.replace(`./store/${of}/`, ''), label: '' })) });
    expect(bare(mine, lang)).toEqual(bare(read('manifest.webmanifest'), 'en'));
    expect(mine['lang'] ?? 'en').toBe(lang);
  });

  test.each(Object.keys(ALL))('%s can be written in the letters of the titles', (lang) => {
    const words = ALL[lang]!;
    const titles = [...Object.values(words.page), ...texts({ ...words, page: words.page }).filter(([key]) => /^(news\.|over\.title|pause\.title|map\.title|cards\.title|title\.anew_sure$|progress\.(replace|wipe_sure)$|mode\.)/.test(key) && !/_(note|line)$/.test(key)).map(([, text]) => text)];
    // These were never part of the alphabet, and are left out.
    for (const c of titles.join('').replace(/\{\w+\}|[\s?!.,":0-9]/g, '').toUpperCase().normalize('NFD')) expect(c in GLYPHS || c in MARKS, `${lang}: ${c}`).toBe(true);
  });

  test.each(Object.keys(ALL))('%s has a short name and one line for every mode', (lang) => {
    const { label, ...words } = ALL[lang]!.mode as Record<string, string>;
    expect(label).toBeTruthy();
    expect(Object.keys(words).sort()).toEqual(MODE_IDS.flatMap((id) => [id, `${id}_line`]).sort());
    for (const id of MODE_IDS) {
      expect(words[id]!.length, `${lang} ${id}`).toBeLessThanOrEqual(14);
      expect(words[`${id}_line`]!.length, `${lang} ${id}_line`).toBeLessThanOrEqual(45);
    }
  });
});

/**
 * Italian has genders, and a word may only agree with a noun that the player sees: see
 * docs/languages.md. Gender (m, f) and number (s, p) of every name that is put into a sentence.
 * `-` is a name that no word can agree with, such as a verb or a phrase.
 */
const NOUNS: Record<string, Record<string, string>> = {
  many: {
    mp: 'javelin puck finisharch cauldron highbar foulpole hallroof hallcorner matchball matchboard stadiumgate stand bin tree van bus office spire cornershop table gazebo taxi foodtruck truck barrel pallet container warehouse silo tank trawler ferry gull beachbar smokehouse fishhut bloom log rock pine poplar bush beertable washhouse transformer solarpanel powerpylon bag compactor refuse bricks sandpile excavator shellhouse hospital policestation grill prisonwall cellblock schoolbus floodlight scoreboard lightplane fuelroof hangar pretzelcart candycane snowman nutcracker giftpile spyglass buttress damwall launchbutton launchboard fueltank rocket assemblyhall balloonstand reactor hoop trolley clothesrack saleboard glassroof toyshop mallgate motorhall helihangar bigcork flagpole bigstamp hqarchive elephant lion kangaroo penguin flamingo parrot zoosign zoogate zoowall zoomural zooservice courtball courthoop umpirechair',
    fp: 'baseball padwall dugout rinkboard hockeygoal hallwall icemachine stadiummast stadiumwall bench car mixer carriage house church tower person hiker worker shed villa cottage farmhouse rowhouse villageshop marketstall swing fountain planter crate gantry factory boat barge rowboat sailboat freighter buoy volleynet beachhut lifeguard fishbox pots netrack cradle stilthouse crag bigtree hedge menuboard gelateria pizzeria trattoria powerpost deckchair awning tent motorhome windturbine coolingtower turbinehall trashheap scaffold towercrane ambulance police engine firehouse goal watchpost playtower school grandstand grave crypt gasbottle windsock controltower townwall timberhouse woodpile cow chalet onionchurch gingerhouse winchhouse powerhouse radardish launchtower fairstall droptower swingship carousel ferriswheel coaster corkworks guardhut hqwing hqtower sheep solarrow inverter weights chapel giraffe zebra zoofence birdhouse gridball tennisball goalfork tennisnet',
  },
  area: {
    ms: 'oldtown park downtown harbour village forest fishing food camping site hospital precinct prison cemetery airfield walled alpine yule funfair mall wind solar stadium athletics baseball hockey zoo gridiron basketball tennis',
    mp: 'meadow sports',
    fs: 'suburbs industrial mountain fields shore beach power landfill firestation school dam launch bureau branch',
    fp: 'water',
  },
  look: {
    ms: 'boiler nightbus archive vintage cabinet manhole marble vacancy',
    fs: 'clay basement cake blueprint redtape wax',
  },
  mutation: {
    ms: 'legs ice glide grin rim digestion lungs helping crowd fare octane rot rubber breath haven memory dish finale metabolism poster owl tremor hiccups eye croc joyride horizon owngoal kraken dessert bonus opinion',
    mp: 'acid',
    fs: 'runup jaw pup seam cone echo trap green crumbs seafood tongue paperwork gluttony lean slide decoy litter headliner fault licence critic',
    '-': 'sight minefield',
  },
  permit: {
    ms: 'level hours vehicles catch trio civic areas sea towels menu skate snowmen chain variety starving fires file lid helicopter cork stakes mutant nightonly vegetarian lights peckish convoy witness buffers caught toppled thrust malls meteors bolts aviary',
    mp: 'bus ferry cranes century sector',
    fs: 'matches size days score first people buildings animals trees inspector train boats ship summit farm far seasons meal clean maxed collector campers goldtrain fortune',
    fp: 'camp pens',
    '-': 'lighthouse nogulp hungry return dodge plug pure dam wheels launches bargain bullseye giant offices closed',
  },
  keys: { '-': 'up left down right gulp map case sight pause' },
  offline: { mp: 'effects', ms: 'places', fs: 'music' },
  // What is written over the door of a place to eat: any sort of name.
  signs: { '-': 'sign' },
};

/** Which names go into which sentence. */
const PUT_IN: Record<string, keyof typeof NOUNS> = {
  'hud.bite': 'many', 'news.menu': 'many', 'map.fits': 'many', 'map.big': 'many',
  'news.arrived_note': 'area', 'hud.course': 'area', 'map.news': 'area',
  'over.look': 'look',
  'cards.grown': 'mutation', 'album.one_seen': 'mutation', 'album.both_seen': 'mutation',
  'permits.several_note': 'permit', 'permits.run': 'permit', 'permits.run_more': 'permit',
  'keys.change': 'keys', 'keys.done': 'keys',
  'offline.silent': 'offline',
  'news.shut': 'signs',
};
const NAME_SLOT = /\{(name|names|what|look|one|two|place)\}/g;

/** Words that show a gender. Right before a name, or anywhere in its sentence. */
const ARTICLES: Record<string, string> = { il: 'ms', lo: 'ms', la: 'fs', i: 'mp', gli: 'mp', le: 'fp', un: 'ms', uno: 'ms', una: 'fs', del: 'ms', dello: 'ms', della: 'fs', dei: 'mp', degli: 'mp', delle: 'fp', al: 'ms', allo: 'ms', alla: 'fs', ai: 'mp', agli: 'mp', alle: 'fp', dal: 'ms', dalla: 'fs', nel: 'ms', nella: 'fs', sul: 'ms', sulla: 'fs', questo: 'ms', questa: 'fs' };
const AGREEING: Record<string, string> = { altro: 'ms', altra: 'fs', altri: 'mp', altre: 'fp', nuovo: 'ms', nuova: 'fs', nuovi: 'mp', nuove: 'fp', tutto: 'ms', tutta: 'fs', tutti: 'mp', tutte: 'fp' };
const PARTICIPLE = /^\p{L}+(at|it|ut)([oaie])$/u;
const ENDING: Record<string, string> = { o: 'ms', a: 'fs', i: 'mp', e: 'fp' };
/** Here the word is a noun, or agrees with a noun that is written in the sentence itself. */
const CARRIED = ['un altro permesso', 'altri {n} permessi', 'Nuovo rivestimento', 'in questa partita', 'La prossima partita', 'Caricamento non riuscito', "qualcos'altro", 'serranda abbassata'];

/** The player has no gender, and nothing says that a word on its own is about the hole. */
const NOT_ABOUT_YOU = ['fascicolo resta aperto', 'strada resta aperta'];
const ABOUT_YOU = /\b(sei|resti|resta|stai)\s+(già\s+)?(\p{L}+(at|it|ut|ert)[oa]|pront[oa]|ferm[oa]|apert[oa]|tranquill[oa])(?!\p{L})|\b(benvenut[oa]|attent[oa]|da sazi[oa]|da quasi vuot[oa]|andando dritt[oa]|ma lent[oa])\b/iu;

describe('Italian genders', () => {
  const names = (section: keyof typeof NOUNS): string[] => {
    if (section === 'keys') return ['up', 'left', 'down', 'right', 'gulp', 'map', 'case', 'sight', 'pause'];
    if (section === 'offline') return ['effects', 'places', 'music'];
    if (section === 'signs') return ['sign'];
    return Object.keys(italian[section as keyof Words]).filter((k) => !/_(note|goal|remark|effect2?|sated)$/.test(k));
  };

  test('are known for every name that goes into a sentence', () => {
    for (const [section, groups] of Object.entries(NOUNS)) {
      expect(Object.values(groups).join(' ').split(' ').sort(), section).toEqual(names(section as keyof typeof NOUNS).sort());
    }
    const takers = texts(italian).filter(([, text]) => text.match(NAME_SLOT)).map(([key]) => key);
    expect([...new Set(takers)].sort()).toEqual(Object.keys(PUT_IN).sort());
  });

  test('fit every name that can be put in', () => {
    const wrong: string[] = [];
    for (const [key, text] of texts(italian)) {
      const section = PUT_IN[key];
      if (!section) continue;
      const rest = CARRIED.reduce((s, phrase) => s.replaceAll(phrase, ''), text);
      const agreeing = (rest.replace(/\{\w+\}/g, ' ').match(/\p{L}+/gu) ?? []).flatMap((word) => {
        const w = word.toLowerCase();
        const gender = AGREEING[w] ?? ENDING[PARTICIPLE.exec(w)?.[2] ?? ''];
        return gender ? [[w, gender] as const] : [];
      });
      const before = [...rest.matchAll(/(\p{L}+)(?:'|\s+)\{(?:name|names|what|look|one|two|place)\}/gu)].map((m) => m[1]!.toLowerCase());
      for (const w of before) if (w === 'l' || ARTICLES[w]) agreeing.push([w, ARTICLES[w] ?? '-s']);
      for (const [gender, ids] of Object.entries(NOUNS[section]!)) {
        for (const [word, wants] of agreeing) if (wants !== gender) wrong.push(`${key}: "${word}" beside ${section}.${ids.split(' ')[0]} (${gender})`);
      }
    }
    expect(wrong).toEqual([]);
  });

  test('give the player no gender', () => {
    const all = [...texts(italian).map(([key, text]) => [key, text] as const), ...Object.entries(EARLY.it)];
    const rest = (text: string): string => NOT_ABOUT_YOU.reduce((s, phrase) => s.replaceAll(phrase, ''), text);
    expect(all.filter(([, text]) => ABOUT_YOU.test(rest(text))).map(([key, text]) => `${key}: ${text}`)).toEqual([]);
  });

  test('keep words that stand alone free of gender', () => {
    const { casefile, album, news, over, permit, mutation } = italian as unknown as Record<string, Record<string, string>>;
    // Adjectives and participles: a state, or how rare something is, stands beside all sorts of nouns.
    const states = ['calm', 'noticed', 'watched', 'wanted', 'hunted', 'cork', 'closed'].map((k) => casefile![k]!);
    const tiers = ['tier_1', 'tier_2', 'tier_3', 'tier_4', 'unseen'].map((k) => album![k]!);
    expect([...states, ...tiers].filter((word) => /^\p{L}+[oai]$/u.test(word))).toEqual([]);
    // Headlines: one participle alone is about something that is not there.
    const heads = [news!, over!, permit!, mutation!].flatMap((section) => Object.entries(section).filter(([k]) => !/_|^file_/.test(k) || /^(over\.)?title/.test(k) || /^(lid|cork|siege|plug|field)_(hit|missed|warn|start|won|held|come|mark|taped|cut|torn|empty|aim|caught|sunk)$/.test(k)).map(([, text]) => text));
    // A noun that happens to end like a participle.
    expect(heads.filter((text) => PARTICIPLE.test(text) && !['Peculato'].includes(text))).toEqual([]);
  });
});

/** String literals of a file, and what the others are made of: `a.${b}_c` is a pattern. */
function literals(file: string): { text: string; pattern: RegExp | null; line: number; node: ts.Node }[] {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const out: ReturnType<typeof literals> = [];
  const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const walk = (node: ts.Node): void => {
    const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    if (ts.isStringLiteralLike(node)) out.push({ text: node.text, pattern: null, line, node });
    else if (ts.isTemplateExpression(node)) {
      const parts = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)];
      out.push({ text: parts.join(' '), pattern: new RegExp(`^${parts.map(escape).join('\\w+')}$`), line, node });
    }
    ts.forEachChild(node, walk);
  };
  walk(source);
  return out;
}

const UI = [...readdirSync('src/ui').filter((f) => f.endsWith('.ts')).map((f) => `src/ui/${f}`), 'src/main.ts', 'src/render/stage.ts', 'src/meter.ts', 'src/sim/eateries.ts'];

describe('the code', () => {
  test('uses every text', () => {
    const used = UI.flatMap(literals);
    const plain = new Set(used.map((l) => l.text));
    const patterns = used.flatMap((l) => (l.pattern && /^[a-z]+\./.test(l.text) ? [l.pattern] : []));
    const idle = [...new Set(texts(en).map(([key]) => key))].filter((key) => !plain.has(key) && !patterns.some((p) => p.test(key)));
    expect(idle).toEqual([]);
  });

  test('has no text for something that does not exist', () => {
    const base = (section: object): string[] => Object.keys(section).filter((k) => !/_(goal|remark|effect2?|sated)$/.test(k));
    expect(base(en.permit).sort()).toEqual(PERMITS.map((p) => p.id).sort());
    expect(base(en.mutation).sort()).toEqual([...MUTATIONS, ...TREATS].map((m) => m.id).sort());
    expect(base(en.look).sort()).toEqual(LOOKS.map((l) => l.id).sort());
    expect(Object.keys(en.thing).filter((k) => !(k in ARCH))).toEqual([]);
  });

  /** Two words in a row, or one that begins like a sentence, are something to read. */
  test('has nothing to read in it', () => {
    /** The names of the game and of who made it, which are the same everywhere. */
    const names = ['Downtown Abyss', 'Downtown', 'Abyss', 'Fabrizio La Rosa'];
    const found = UI.flatMap((file) =>
      literals(file).flatMap(({ text, line, node }) => {
        const p = node.parent;
        if (ts.isImportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isPropertyAssignment(p) && p.name === node) return [];
        // Compared with, or used to look something up: keys, codes and names of parts.
        if (ts.isCaseClause(p) || (ts.isBinaryExpression(p) && /===/.test(p.operatorToken.getText())) || ts.isElementAccessExpression(p) || ts.isArrayLiteralExpression(p)) return [];
        if (ts.isCallExpression(p) && /[qQ]uerySelector|closest/.test(p.expression.getText())) return [];
        if (names.includes(text) ||!/^[A-Z][a-z]+([ .,!?]|$)|[a-z]+[,.!?] [A-Za-z]/.test(text)) return [];
        return [`${file}:${line} ${text}`];
      }),
    );
    expect(found).toEqual([]);
  });

  test('of the simulation hands out no sentences', () => {
    // These two write for whoever changes the plan of the city, not for the player.
    const files = readdirSync('src/sim', { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.ts') && !['plan/check.ts', 'plan/net.ts'].includes(f));
    const found = files.flatMap((f) => literals(`src/sim/${f}`).filter((l) => !ts.isNewExpression(l.node.parent) && /[A-Za-z]+[,.]? [a-z]+ [a-z]+/.test(l.text)).map((l) => `${f}:${l.line} ${l.text}`));
    expect(found).toEqual([]);
  });
});

describe('speaking', () => {
  test('fills in names and counts by the rules of the language', async () => {
    expect(t('hud.people', { n: 1 })).toBe('1 person');
    expect(t('hud.people', { n: 1234 })).toBe('1,234 people');
    expect(t('news.crunch_note', { n: 1 })).toBe('One more bite');
    expect(await speak('it')).toBe(true);
    expect(spoken()).toBe('it');
    expect(t('hud.people', { n: 1 })).toBe('1 persona');
    expect(t('hud.people', { n: 12_345 })).toBe('12.345 persone');
    expect(t('hud.said', { title: 'a', note: '{title}' })).toBe('a. {title}');
    for (const [title, whole] of [['a?', 'a? b'], ['a!', 'a! b'], ['a.', 'a. b'], ['a…', 'a… b'], ['a?)', 'a?). b'], ['a', 'a. b']] as const) expect(t('hud.said', { title, note: 'b' })).toBe(whole);
    expect(t('hud.earned', { note: 'Hai fame?', points: 500 })).toBe('Hai fame? +500');
  });

  test('writes numbers, lengths, times and days', async () => {
    expect([holeSize(3), holeSize(12.34), reached(5.99), reached(6), distance(1234), number(98_765)]).toEqual(['3.0 m', '12.3 m', '5.9 m', '6 m', '1.2 km', '98,765']);
    expect([duration(600), duration(60), duration(3600), duration(5400)]).toEqual(['10 minutes', '1 minute', '1 hour', '1.5 hours']);
    expect(list(['a', 'b', 'c'])).toBe('a, b, c');
    expect(date('2026-01-31')).toBe('Jan 31, 2026');
    await speak('it');
    expect([holeSize(3.4), distance(1234), duration(5400)]).toEqual(['3,4 m', '1,2 km', '1,5 ore']);
  });

  test('writes lengths in the units of the player, whichever language it is', async () => {
    measureIn('imperial');
    expect([holeSize(0.4), holeSize(1.8), holeSize(3.6), reached(6), goalLength(6), goalWritten(3000), distance(280), distance(1234)]).toEqual(['16 in', '5.9 ft', '12 ft', '19 ft', '20 ft', '1.9 miles', '900 ft', '0.8 mi']);
    expect(t('piece.weights')).toBe(en.piece.weights.imperial);
    await speak('it');
    expect([holeSize(1.8), goalWritten(6), goalWritten(3000)]).toEqual(['5,9 ft', '20 piedi', '1,9 miglia']);
    expect(t('piece.weights')).toMatch(/libbre/);
    measureIn('metric');
    expect([goalWritten(6), goalWritten(3000)]).toEqual(['6 metri', '3 chilometri']);
    expect(t('piece.weights')).toMatch(/chili/);
  });

  test('chooses what the player wants, then what the device speaks, then English', () => {
    expect(pick('', ['it-CH', 'en'], LANGS)).toBe('it');
    expect(pick('en', ['it'], LANGS)).toBe('en');
    expect(pick('', ['nl-BE', 'IT'], LANGS)).toBe('it');
    expect(pick('', ['nl', 'fr'], LANGS)).toBe('en');
    expect(pick('xx', [], LANGS)).toBe('en');
  });

  test('has a test language that is longer and leaves the names alone', async () => {
    expect(stretch('Next bite: {what}')).toBe('Néxt bîité: {what}'.replace('é', 'ée').replace('é:', 'ée:'));
    const long = texts(en).reduce((n, [, text]) => n + stretch(text).length, 0) / texts(en).reduce((n, [, text]) => n + text.length, 0);
    expect(long).toBeGreaterThan(1.25);
    await pretend();
    expect(t('hud.bite', { what: 'x' })).toMatch(/: x$/);
  });
});

describe('what is saved', () => {
  test('knows the language, and falls back to the one of the device', () => {
    const save = defaultSave();
    expect(save.settings.lang).toBe('');
    save.settings.lang = 'it';
    expect(parseSave(JSON.stringify(save)).settings.lang).toBe('it');
    for (const lang of ['xx', 7, null]) expect(parseSave(JSON.stringify({ ...save, settings: { ...save.settings, lang } })).settings.lang).toBe('');
  });

  test('builds the same city for the same name', () => {
    expect(seedOfCity('Gravelton')).toBe(seedFromText('gravelton'));
    // The same letters, typed as one or as two signs.
    expect(seedOfCity('Citta\u0300')).toBe(seedOfCity('CITT\u00c0'));
    expect(seedOfCity('ISTRIA')).toBe(seedOfCity('istria'));
  });
});
