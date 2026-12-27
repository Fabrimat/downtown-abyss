/** The measures of the interface: enough contrast, targets for a finger, and numbers that can be drawn. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { LANGS } from '../src/lang';
import { GLYPHS } from '../src/ui/lettering';
import { layOut } from '../src/ui/parts';

const css = readFileSync('src/ui/tokens.css', 'utf8');
const dark = /:root\.night \{([^}]+)\}/.exec(css)![1]!;
const strong = /:root\.contrast \{([^}]+)\}/.exec(css)![1]!;
/** What a name stands for. At night some papers have a colour of their own. */
const token = (name: string, night = false): string => {
  const find = (text: string): string | undefined => new RegExp(`--${name}: ([^;]+);`).exec(text)?.[1];
  const value = (night ? find(dark) : undefined) ?? find(css);
  if (!value) throw new Error(`no --${name}`);
  return value;
};

/** Relative luminance, as WCAG 2.2 has it. */
function light(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((k) => {
    const c = parseInt(hex.slice(k, k + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string, night = false): number {
  const [x, y] = [light(token(a, night)), light(token(b, night))];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe.each([
  ['by day', false],
  ['at night', true],
])('colours %s', (_, night) => {
  test.each([
    ['ink', 'sheet'],
    ['ink', 'manila'],
    ['ink', 'manila-deep'],
    ['rust', 'sheet'],
    ['chalk', 'rust'],
    ['ink', 'chalk'],
    ['ink', 'ledger'],
    ['ink', 'ledger-deep'],
    ['ink', 'pink'],
    ['ink', 'yellow'],
    ['ink', 'hazard'],
    ['chalk', 'ink'],
    ['chalk', 'ink-soft'],
    ['yellow', 'ink'],
    ['ledger', 'ink'],
    ['rust', 'chalk'],
    ['rust', 'ledger'],
    ['rust', 'yellow'],
  ])('%s can be read on %s', (text, ground) => expect(contrast(text, ground, night)).toBeGreaterThanOrEqual(4.5));

  // Edges, bars and signs.
  test.each([
    ['ink', 'ink-soft', 1.5],
    ['yellow', 'ink-soft', 3],
    ['hazard', 'ink', 3],
  ] as const)('%s stands out from %s', (a, b, least) => expect(contrast(a, b, night)).toBeGreaterThanOrEqual(least));

  test('every paper is darker at night', () => {
    for (const [, name] of dark.matchAll(/--([\w-]+):/g)) expect(light(token(name!, true)), name).toBeLessThan(light(token(name!)));
  });
});

describe('colours with more contrast', () => {
  const stark = (name: string): string => new RegExp(`--${name}: ([^;]+);`).exec(strong)![1]!;
  const between = (a: string, b: string): number => {
    const [x, y] = [light(stark(a)), light(stark(b))];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };

  // The step above the one that is asked for elsewhere: AAA.
  test.each(['sheet', 'manila', 'manila-deep', 'ledger', 'ledger-deep', 'pink', 'yellow', 'hazard'])('ink on %s', (ground) => expect(between('ink', ground)).toBeGreaterThanOrEqual(7));
  test.each([
    ['chalk', 'ink'],
    ['chalk', 'ink-soft'],
    ['yellow', 'ink'],
    ['rust', 'sheet'],
    ['rust', 'yellow'],
  ])('%s on %s', (a, b) => expect(between(a, b)).toBeGreaterThanOrEqual(7));

  test('has every colour that the night changes', () => {
    for (const [, name] of dark.matchAll(/--([\w-]+):/g)) expect(strong).toContain(`--${name}:`);
  });
});

test('no list, question or message of the browser is used', () => {
  const files = readdirSync('src/ui').filter((f) => f.endsWith('.ts'));
  for (const f of files) expect(readFileSync(`src/ui/${f}`, 'utf8'), f).not.toMatch(/el\('(select|progress|meter|dialog|datalist)'|\b(confirm|alert|prompt)\(/);
  expect(readFileSync('src/main.ts', 'utf8')).not.toMatch(/(?<![.\w])(confirm|alert|prompt)\(/);
});

describe('sizes', () => {
  test('text is never smaller than 13 px, and each size is a real step', () => {
    const sizes = ['s', 'm', 'l', 'xl', '2xl', '3xl'].map((k) => Number(/([\d.]+)rem/.exec(token(`text-${k}`))![1]) * 16);
    expect(sizes[0]).toBeGreaterThanOrEqual(13);
    for (let k = 1; k < sizes.length; k++) expect(sizes[k]! / sizes[k - 1]!).toBeGreaterThan(1.15);
  });

  test('a target is at least 44 px, whatever the text size is', () => {
    for (const k of ['touch', 'thumb']) expect(Number(/clamp\((\d+)px/.exec(token(k))![1])).toBeGreaterThanOrEqual(44);
  });
});

describe('numbers in the lettering of the game', () => {
  test('every language writes them with characters that are drawn or leave a gap', () => {
    for (const lang of LANGS) {
      for (const c of new Intl.NumberFormat(lang).format(1_234_567_890)) expect(c in GLYPHS || /\s/.test(c), `${lang}: "${c}"`).toBe(true);
    }
  });

  test('digits follow each other, never overlap, and all take the same room', () => {
    const text = '1,907';
    const { at, width } = layOut(text);
    // The gap has to be wider than the line that draws them.
    for (let k = 1; k < at.length; k++) expect(at[k]! - at[k - 1]! - GLYPHS[text[k - 1]!]![0]).toBeGreaterThan(1.25);
    expect(width).toBeGreaterThan(at.at(-1)!);
    for (const other of ['1,111', '4,444', '8,026']) expect(layOut(other).width).toBeCloseTo(width);
    expect(layOut('')).toEqual({ at: [], width: 0 });
  });
});
