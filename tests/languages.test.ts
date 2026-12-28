/** The words of the game: complete in every language, all in use, and nowhere else than in src/lang. */
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, describe, expect, test } from 'vitest';
import { seedFromText, seedOfCity } from '../src/core/rng';
import { EARLY, LANGS, date, distance, duration, length, list, metres, number, pretend, speak, spoken, t, type Entry, type Words } from '../src/lang';
import { pick } from '../src/lang/early';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { stretch } from '../src/lang/stretch';
import { LOOKS } from '../src/looks';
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

const slots = (text: string): string[] => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();

afterEach(() => speak('en'));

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
    const plurals = new Set(texts(words).filter(([, , form]) => form).map(([key]) => key));
    const known = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
    for (const [key, text, form] of texts(words)) {
      const wants = source.get(key)!;
      for (const s of slots(text)) expect(wants.has(s) || s === 'n', `${lang} ${key} fills in {${s}}`).toBe(true);
      // A single one may be written out: "one more bite".
      if (form !== 'one' && form !== 'zero') expect(slots(text), `${lang} ${key}`).toEqual([...wants].sort());
      if (plurals.has(key)) expect(wants.has('n') || [...wants].length === 0, `${lang} ${key} is counted by {n}`).toBe(true);
      if (form) expect(known, `${lang} ${key}`).toContain(form);
      expect(text, `${lang} ${key}`).not.toMatch(/[\u2013\u2014\u2018\u2019\u201c\u201d]/);
      expect(text, `${lang} ${key}`).toBe(text.trim().normalize('NFC'));
      expect(text, `${lang} ${key}`).not.toMatch(/ {2}|^$/);
      expect(text.split('*').length % 2, `${lang} ${key} closes every *`).toBe(1);
    }
  });

  test.each(LANGS)('%s has the first words and a manifest', (lang) => {
    expect(Object.keys(EARLY[lang])).toEqual(Object.keys(EARLY.en));
    for (const text of Object.values(EARLY[lang])) expect(text).not.toMatch(/[\u2013\u2014\u2018\u2019<>"]|^$/);
    const read = (file: string): Record<string, unknown> => JSON.parse(readFileSync(`public/${file}`, 'utf8')) as Record<string, unknown>;
    const mine = read(lang === 'en' ? 'manifest.webmanifest' : `manifest.${lang}.webmanifest`);
    expect(mine['description']).toBe(EARLY[lang].manifest);
    // Everything else has to be the same, or browsers take it for another game.
    expect({ ...mine, description: '', lang: '' }).toEqual({ ...read('manifest.webmanifest'), description: '', lang: '' });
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
    /** The name of the game, which is the same everywhere. */
    const names = ['Downtown Abyss', 'Downtown', 'Abyss'];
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
  });

  test('writes numbers, lengths, times and days', async () => {
    expect([metres(3), metres(12.34), length(5.99), length(6), distance(1234), number(98_765)]).toEqual(['3.0 m', '12.3 m', '5.9 m', '6 m', '1.2 km', '98,765']);
    expect([duration(600), duration(60), duration(3600), duration(5400)]).toEqual(['10 minutes', '1 minute', '1 hour', '1.5 hours']);
    expect(list(['a', 'b', 'c'])).toBe('a, b, c');
    expect(date('2026-01-31')).toBe('Jan 31, 2026');
    await speak('it');
    expect([metres(3.4), distance(1234), duration(5400)]).toEqual(['3,4 m', '1,2 km', '1,5 ore']);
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
