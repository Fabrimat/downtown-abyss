/** Which way to install the game a browser has, and what the manifest shows of it. */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { LANGS } from '../src/lang';
import { android, browserOf, insideApp, installWay } from '../src/offline';

const phone = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko)';
const AGENTS = {
  chrome: `${phone} Chrome/143.0.0.0 Mobile Safari/537.36`,
  samsung: `${phone} SamsungBrowser/28.0 Chrome/130.0.0.0 Mobile Safari/537.36`,
  firefox: 'Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0',
};
const none = { own: false, offer: false, apple: false, android: false, inside: false };

test('there is one way for every browser', () => {
  expect(installWay(none)).toBe('none');
  // Chrome and Edge on a computer have the event as well.
  expect(installWay({ ...none, offer: true })).toBe('ask');
  expect(installWay({ ...none, apple: true })).toBe('apple');
  expect(installWay({ ...none, android: true })).toBe('steps');
  expect(installWay({ ...none, android: true, offer: true })).toBe('ask');
  expect(installWay({ ...none, android: true, inside: true })).toBe('inside');
  for (const offer of [false, true]) expect(installWay({ ...none, android: true, offer, own: true })).toBe('none');
});

test('the browsers on Android are told apart', () => {
  for (const [name, agent] of Object.entries(AGENTS)) {
    expect(android(agent), name).toBe(true);
    expect(browserOf(agent)).toBe(name);
    expect(insideApp(agent), name).toBe(false);
  }
  expect(android('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36')).toBe(false);
  expect(android('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1')).toBe(false);
});

test.each([
  ['a page inside any app', 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36'],
  ['Instagram', `${phone} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 400.0.0.0 Android`],
  ['Facebook', `${phone} Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/500.0.0.0;]`],
])('%s cannot install anything', (_, agent) => expect(insideApp(agent)).toBe(true));

/** Width and height of a JPEG: the first frame header has them. */
function sizeOf(file: string): [number, number] {
  const b = readFileSync(file);
  for (let at = 2; at < b.length; at += 2 + b.readUInt16BE(at + 2)) {
    const kind = b[at + 1]!;
    if (kind >= 0xc0 && kind <= 0xc3) return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
  }
  throw new Error(`${file} has no size`);
}

describe.each(LANGS)('the manifest in %s', (lang) => {
  const m = JSON.parse(readFileSync(`public/${lang === 'en' ? 'manifest.webmanifest' : `manifest.${lang}.webmanifest`}`, 'utf8')) as {
    icons: { src: string; sizes: string }[];
    screenshots: { src: string; sizes: string; type: string; form_factor: string; label: string }[];
  };

  test('has what a browser needs to offer the game', () => {
    for (const size of ['192x192', '512x512']) expect(m.icons.some((i) => i.sizes === size)).toBe(true);
    // The game lies in a folder of its host, so nothing may begin at the root.
    for (const { src } of [...m.icons, ...m.screenshots]) {
      expect(src).toMatch(/^\.\//);
      expect(existsSync(`public/${src}`), src).toBe(true);
    }
  });

  // Pictures that break one of these rules are left out, and without any the window is the small one.
  test('shows pictures that Chrome takes', () => {
    expect(m.screenshots.length).toBeGreaterThanOrEqual(3);
    expect(m.screenshots.length).toBeLessThanOrEqual(8);
    for (const s of m.screenshots) {
      const [w, h] = sizeOf(`public/${s.src}`);
      expect(s.sizes).toBe(`${w}x${h}`);
      expect(s.type).toBe('image/jpeg');
      // Computers keep the window they have.
      expect(s.form_factor).toBe('narrow');
      expect(s.label).not.toBe('');
      expect(Math.min(w, h)).toBeGreaterThanOrEqual(320);
      expect(Math.max(w, h)).toBeLessThanOrEqual(3840);
      expect(Math.max(w, h) / Math.min(w, h)).toBeLessThanOrEqual(2.3);
    }
    expect(new Set(m.screenshots.map((s) => s.sizes)).size, 'all of one shape').toBe(1);
  });
});
