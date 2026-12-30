/** The dark theme: everything can be read, with more contrast as well, and the places that repeat a colour have the right one. */
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { defaultSave, parseSave } from '../src/save';
import { AREAS } from '../src/sim/plan/face';
import { LIVERY } from '../src/sim/plan/buses';
import { dyed, inked, tintOf } from '../src/ui/map';

const css = readFileSync('src/ui/tokens.css', 'utf8');
const block = (head: string): Record<string, string> => {
  const at = css.indexOf(`\n${head} {`);
  if (at < 0) throw new Error(`no ${head}`);
  return Object.fromEntries([...css.slice(at, css.indexOf('\n}', at)).matchAll(/--([\w-]+): ([^;]+);/g)].map((m) => [m[1]!, m[2]!]));
};
const light = block(':root');
const dark = { ...light, ...block(':root.dark') };
const late = { ...dark, ...block(':root.dark.night') };
const stark = { ...dark, ...block(':root.dark.contrast') };

/** Relative luminance, as WCAG 2.2 has it. */
function shine(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((k) => {
    const c = parseInt(hex.slice(k, k + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string): number => {
  const [x, y] = [shine(a), shine(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

const PAPERS = ['sheet', 'ledger', 'ledger-deep', 'manila', 'manila-deep', 'pink'];

describe.each([
  ['the dark theme', dark, 4.5, 3],
  ['the dark theme at night', late, 4.5, 3],
  ['the dark theme with more contrast', stark, 7, 4.5],
] as const)('%s', (_, theme, text, edge) => {
  const of = (name: string): string => theme[name]!;

  test.each(PAPERS)('ink can be read on %s', (paper) => expect(ratio(of('ink'), of(paper))).toBeGreaterThanOrEqual(text));

  test.each([
    ['rust', 'sheet'],
    ['rust', 'ledger'],
    ['chalk', 'ink'],
    ['ledger', 'ink'],
    ['spark', 'ink'],
    ['ink-soft', 'sheet'],
    // Bright slips, and what lies on them.
    ['day-ink', 'yellow'],
    ['day-ink', 'hazard'],
    ['day-ink', 'day-sheet'],
    ['day-ink', 'day-ledger'],
    ['day-ink', 'day-pink'],
    ['day-chalk', 'day-ink'],
    ['day-rust', 'yellow'],
    ['day-rust', 'day-sheet'],
  ])('%s can be read on %s', (a, b) => expect(ratio(of(a), of(b))).toBeGreaterThanOrEqual(text));

  // Both colours of the focus, the marks of a switch, and the orange of the Department.
  test.each(['sheet', 'ledger', 'manila', 'pink'])('signs stand out from %s', (paper) => {
    for (const a of ['ink', 'yellow', 'hazard']) expect(ratio(of(a), of(paper)), a).toBeGreaterThanOrEqual(paper === 'manila' || paper === 'pink' ? 3 : edge);
  });

  test('the papers are dark, and yellow is the brightest colour on them', () => {
    for (const p of PAPERS) expect(shine(of(p)), p).toBeLessThan(0.14);
    for (const p of [...PAPERS, 'hazard', 'rust']) expect(shine(of('yellow')), p).toBeGreaterThan(shine(of(p)));
  });
});

test('the dark theme has a colour of its own for every paper', () => {
  const own = block(':root.dark');
  for (const name of Object.keys(block(':root.night'))) expect(own, name).toHaveProperty(name);
  for (const name of Object.keys(block(':root.contrast')).filter((n) => n !== 'line')) expect(block(':root.dark.contrast'), name).toHaveProperty(name);
});

test('what keeps the ink of the day has the colours of the light theme', () => {
  for (const name of ['ink', 'ink-soft', 'chalk', 'sheet', 'ledger', 'pink']) expect(light[`day-${name}`], name).toBe(light[name]);
});

test('a yellow sign with an edge of ink stands out from any ground of the city', () => {
  const night = { ...light, ...block(':root.night') };
  // On the worst ground, halfway between the two, both have the root of the contrast that they have to each other.
  for (const [when, theme] of [['day', light], ['night', night], ['dark', dark], ['dark at night', late]] as const) {
    expect(Math.sqrt(ratio(theme['yellow']!, theme['day-ink']!)), when).toBeGreaterThanOrEqual(3);
  }
});

test('names on the map can be read in every season', () => {
  for (const [fresh, fall, snow] of [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
    const tint = dyed(tintOf({ fresh, fall, snow } as Parameters<typeof tintOf>[0]));
    for (const a of AREAS) expect(ratio(dark['ink']!, tint[a]), `${a} ${fresh}${fall}${snow}`).toBeGreaterThanOrEqual(4.5);
  }
  const plain = dyed(tintOf({ fresh: 0, fall: 0, snow: 0 } as Parameters<typeof tintOf>[0]));
  expect([dark['map-hill'], dark['map-street'], dark['map-lawn']]).toEqual([plain.mountain, plain.harbour, plain.suburbs]);
});

test('bus lines stand out from the streets they run on', () => {
  for (const c of LIVERY) expect(ratio(inked(`#${c.toString(16).padStart(6, '0')}`, 0.55), dark['map-road']!), c.toString(16)).toBeGreaterThanOrEqual(3);
  expect(ratio(dark['map-bus']!, dark['map-road']!)).toBeGreaterThanOrEqual(3);
  expect(ratio(dark['map-stop']!, dark['map-bus']!)).toBeGreaterThanOrEqual(3);
  for (const theme of [light, dark]) expect(ratio(theme['map-bus']!, theme['map-bed']!)).toBeGreaterThanOrEqual(3);
});

const plain = (text: string): string => text.replace(/\/\*[^]*?\*\//g, '');
const NOT = /:not\(((?:[^()]|\([^()]*\))*)\)/g;
/** The single selectors of a list, with every :is() written out and what a :not() leaves out dropped. */
function apart(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let one = '';
  for (const c of `${list.replace(NOT, '')},`) {
    if (c === ',' && depth === 0) {
      const is = /^([^]*?):is\(([^()]*)\)([^]*)$/.exec(one.trim());
      if (is) out.push(...is[2]!.split(',').map((s) => `${is[1]!}${s.trim()}${is[3]!}`));
      else if (one.trim()) out.push(one.trim().replace(/\s+/g, ' '));
      one = '';
      continue;
    }
    depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    one += c;
  }
  return out;
}
const marks = (part: string): string[] => part.match(/::?[\w-]+(?:\([^()]*(?:\([^()]*\))?[^()]*\))?|\.[\w-]+|\[[^\]]*\]|^[a-z]\w*/g) ?? [];
/** Whether a selector is an entry of the list, or lies inside of one: its parts have all the marks of the entry, in the same order. */
function inside(one: string, entry: string): boolean {
  // A neighbour hands nothing down.
  const parts = one.replace(/\S+\s*[+~]\s*/g, '').split(/[\s>]+/).map(marks);
  let from = 0;
  return entry.split(/[\s>]+/).map(marks).every((want) => {
    const at = parts.findIndex((p, k) => k >= from && want.every((m) => p.includes(m)));
    from = at + 1;
    return at >= 0;
  });
}

/** What lies in a background is bright: one of the bright colours by its name, or a pale one that is written out. */
function bright(body: string): boolean {
  const ground = [...body.matchAll(/background(?:-color|-image)?:([^;]*)/g)].map((m) => m[1]!).join(' ');
  if (/var\(--(yellow|hazard|day-(sheet|ledger|pink|chalk))\)|\b(white|ivory|gold|yellow|orange)\b(?!\))/.test(ground)) return true;
  const hex = (ground.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((c) => (c.length < 6 ? `#${[...c.slice(1, 4)].map((d) => d + d).join('')}` : c.slice(0, 7)));
  const rgb = [...ground.matchAll(/rgba?\((\d+)[\s,]+(\d+)[\s,]+(\d+)\)/g)].map((m) => `#${m.slice(1, 4).map((d) => Number(d).toString(16).padStart(2, '0')).join('')}`);
  return [...hex, ...rgb].some((c) => shine(c) > 0.3);
}

test('the check of the list tells a new part from one that is on it', () => {
  expect(apart('.a:is(.x, .y) i, .b:not(.c .d)')).toEqual(['.a.x i', '.a.y i', '.b']);
  expect(inside('.hud .gulp.ready', '.hud .gulp')).toBe(true);
  expect(inside('.news p', '.news')).toBe(true);
  expect(inside('.news + .newpart', '.news')).toBe(false);
  expect(inside('.news + .newpart b', '.newpart')).toBe(true);
  for (const c of ['#fff', '#FFE07A', '#ffe07acc', 'white', 'rgb(255 224 122)', 'var(--day-sheet)', 'linear-gradient(var(--yellow), var(--yellow))']) expect(bright(`color: red; background-image: ${c};`), c).toBe(true);
  for (const c of ['none', 'var(--sheet)', '#1b1330', 'rgb(8 5 18 / 0.6)']) expect(bright(`background: ${c}; color: #fff;`), c).toBe(false);
  for (const one of ['.hud .newthing', '.btn.shiny', '.tile.newpart', '.binder-tabs .new']) expect(inside(one, '.hud .gulp'), one).toBe(false);
});

/** Bright, and right without the ink of the day: with other colours in the dark theme, an edge in --ring, or a dark point in a pale ring. */
const BARE = ['.bar.low i', '.dots i.plain', '.dots i.bronze', '.dots i.silver', '.dots i.gold', '.stamp-place.next::before', '.more', '.placard', '.find-label::before', "input[type='range']::-webkit-slider-thumb", "input[type='range']::-moz-range-thumb"];

test('every part with a bright background is on the list of those that keep the ink of the day', () => {
  const text = /:is\(([^]*?)\n {2}\) \{\s+--ink: var\(--day-ink\)/.exec(plain(readFileSync('src/ui/dark.css', 'utf8')))![1]!;
  // Every entry stands on a line of its own.
  const list = text.split(/,\n/).flatMap((line) => apart(line).map((entry) => ({ entry, not: [...line.matchAll(NOT)].flatMap((m) => apart(m[1]!)) })));
  const missing: string[] = [];
  for (const f of ['title', 'pages', 'museum', 'slips', 'map', 'hud', 'folder', 'parts', 'style']) {
    const rules = plain(readFileSync(`src/ui/${f}.css`, 'utf8'));
    for (const [, head, body] of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!bright(body!)) continue;
      for (const one of apart(head!)) if (!BARE.includes(one) && !list.some(({ entry, not }) => inside(one, entry) && !not.some((n) => inside(one, n)))) missing.push(`${f}: ${one}`);
    }
  }
  expect(missing).toEqual([]);
});

test('the colours that are written down twice are the same', () => {
  const page = readFileSync('index.html', 'utf8');
  expect(page).toContain(`.dark #boot {\n        color: ${dark['ink']};\n        background: ${dark['ground']};`);
  expect(page).toContain(`content = '${dark['ground']}'`);
  expect(page).toContain(`<meta name="theme-color" content="${light['ledger']}" />`);
  const map = readFileSync('src/ui/map.ts', 'utf8');
  expect(map).toContain(`ink: '${dark['ink']}', paper: '${dark['ledger']}', chalk: '${dark['chalk']}', road: '${dark['map-road']}', state: '${dark['map-state']}', fast: '${dark['map-fast']}', cycle: '${dark['map-cycle']}', stop: '${dark['map-stop']}', bus: 0.55`);
  expect(inked('#c8402f', 0.55)).toBe(dark['map-bus']);
});

test('follows the device until something is chosen, and remembers what was', () => {
  expect(defaultSave().settings.theme).toBe('auto');
  for (const theme of ['auto', 'light', 'dark']) expect(parseSave(JSON.stringify({ version: 1, settings: { theme } })).settings.theme).toBe(theme);
  expect(parseSave(JSON.stringify({ version: 1, settings: { theme: 'pink' } })).settings.theme).toBe('auto');
});

/** Machado, Oliveira and Fernandes 2009, as in interface.test.ts. */
const BLIND = {
  'without red': [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  'without green': [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  'without blue': [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
} as const;

describe.each(Object.entries(BLIND))('the dark theme for eyes %s', (_, m) => {
  const seen = (hex: string): number => {
    const c = [1, 3, 5].map((k) => {
      const v = parseInt(hex.slice(k, k + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return [0.2126, 0.7152, 0.0722].reduce((sum, w, row) => sum + w * Math.min(1, Math.max(0, m[row * 3]! * c[0]! + m[row * 3 + 1]! * c[1]! + m[row * 3 + 2]! * c[2]!)), 0);
  };

  test.each([
    ...PAPERS.map((p) => ['ink', p, 4.5] as const),
    ['rust', 'sheet', 4.5],
    ['rust', 'ledger', 4.5],
    ['chalk', 'ink', 4.5],
    ['day-ink', 'yellow', 4.5],
    ['day-ink', 'hazard', 3],
    ['day-rust', 'yellow', 4.5],
    ['yellow', 'sheet', 3],
    ['yellow', 'ledger', 3],
    ['hazard', 'sheet', 3],
    ['hazard', 'ledger', 3],
    ['great', 'sheet', 3],
  ] as const)('%s stands out from %s', (a, b, least) => {
    for (const [when, theme] of [['dark', dark], ['at night', late], ['with more contrast', stark]] as const) {
      const [x, y] = [seen(theme[a]!), seen(theme[b]!)];
      expect((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05), when).toBeGreaterThanOrEqual(least);
    }
  });
});

test('no page has a colour of its own for the dark theme', () => {
  for (const f of ['title', 'pages', 'museum', 'slips', 'map', 'hud', 'folder', 'parts', 'style']) expect(readFileSync(`src/ui/${f}.css`, 'utf8'), f).not.toMatch(/\.dark\b/);
  expect(readFileSync('src/ui/dark.css', 'utf8')).not.toMatch(/#[0-9a-f]{3,8}\b(?! )|rgb\(/i);
});
