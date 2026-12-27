import { afterEach, expect, test, vi } from 'vitest';
import { Fullscreen, wayFor } from '../src/fullscreen';
import { parseSave, defaultSave } from '../src/save';

test('what is offered depends on what the browser can do', () => {
  expect(wayFor({ own: false, can: true, apple: false })).toBe('button');
  // An iPad can do it, an iPhone cannot.
  expect(wayFor({ own: false, can: true, apple: true })).toBe('button');
  expect(wayFor({ own: false, can: false, apple: true })).toBe('home');
  expect(wayFor({ own: false, can: false, apple: false })).toBe('none');
  // Installed, or the app: there are no bars to get rid of.
  for (const can of [true, false]) for (const apple of [true, false]) expect(wayFor({ own: true, can, apple })).toBe('none');
});

afterEach(() => vi.unstubAllGlobals());

function browser(): { full: Fullscreen; left: () => number; change: (on: boolean) => void } {
  const target = new EventTarget();
  const page = {
    requestFullscreen: () => {
      change(true);
      return Promise.resolve();
    },
  };
  const doc = Object.assign(target, {
    documentElement: page,
    fullscreenEnabled: true,
    fullscreenElement: null as unknown,
    exitFullscreen: () => {
      change(false);
      return Promise.resolve();
    },
  });
  const change = (on: boolean): void => {
    doc.fullscreenElement = on ? page : null;
    doc.dispatchEvent(new Event('fullscreenchange'));
  };
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', { userAgent: '', maxTouchPoints: 0 });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const full = new Fullscreen();
  let left = 0;
  full.onLeft = () => left++;
  return { full, left: () => left, change };
}

test('leaving with a gesture is told, leaving with the button is not', () => {
  const { full, left, change } = browser();
  expect(full.way).toBe('button');
  full.set(true);
  expect(full.on).toBe(true);
  full.set(false);
  expect(full.on).toBe(false);
  expect(left()).toBe(0);
  full.set(true);
  change(false);
  expect(left()).toBe(1);
});

test('a run only fills the screen by itself when somebody has asked for it', () => {
  expect(defaultSave().settings.fullscreen).toBe(false);
  expect(parseSave('{"version":1,"settings":{}}').settings.fullscreen).toBe(false);
  expect(parseSave('{"version":1,"settings":{"fullscreen":true}}').settings.fullscreen).toBe(true);
});
