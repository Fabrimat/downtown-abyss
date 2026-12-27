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
});

/** Bright without words or lines of its own on it, so the ink of the theme does no harm. */
const BARE = ['.bar.low i', '.stamp-place.next::before', '.more', "input[type='range']::-webkit-slider-thumb", "input[type='range']::-moz-range-thumb"];

test('every part with a bright background is on the list of those that keep the ink of the day', () => {
  const list = readFileSync('src/ui/dark.css', 'utf8').split('--ink: var(--day-ink);')[0]!;
  const missing: string[] = [];
  for (const f of ['title', 'pages', 'slips', 'map', 'hud', 'folder', 'parts', 'style']) {
    const rules = readFileSync(`src/ui/${f}.css`, 'utf8').replace(/\/\*[^]*?\*\//g, '');
    for (const [, head, body] of rules.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/background(-color)?:[^;]*var\(--(yellow|hazard)\)/.test(body!)) continue;
      for (const one of head!.split(',').map((s) => s.trim())) {
        // Its own classes, those it is inside of, or a part that is on the list as a whole.
        const classes = one.match(/\.[a-z][\w-]*/g) ?? [];
        if (!BARE.includes(one) && !classes.some((c) => new RegExp(`\\${c}(?![\\w-])`).test(list))) missing.push(`${f}: ${one}`);
      }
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
  expect(map).toContain(`ink: '${dark['ink']}', paper: '${dark['ledger']}', chalk: '${dark['chalk']}', road: '${dark['map-road']}', stop: '${dark['map-stop']}', bus: 0.55`);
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
  for (const f of ['title', 'pages', 'slips', 'map', 'hud', 'folder', 'parts', 'style']) expect(readFileSync(`src/ui/${f}.css`, 'utf8'), f).not.toMatch(/\.dark\b/);
  expect(readFileSync('src/ui/dark.css', 'utf8')).not.toMatch(/#[0-9a-f]{3,8}\b(?! )|rgb\(/i);
});
