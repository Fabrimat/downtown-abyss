/** After a fault in the graphics the game has to begin more carefully, and to say the right thing. */
import { expect, test } from 'vitest';
import { HEALED, PictureLog, firstLevel, troubleOf } from '../src/picture';
import { Governor } from '../src/render/quality';
import { restartAddress } from '../src/ui/gone';

const CARD = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)';

function box(content: string | null = null): { getItem(): string | null; setItem(k: string, v: string): void } {
  let v = content;
  return { getItem: () => v, setItem: (_, n) => void (v = n) };
}

test('faults are remembered over a reload and heal one by one', () => {
  const b = box();
  const log = new PictureLog(b);
  expect([log.drawn, log.caution]).toEqual([false, 0]);
  log.worked();
  for (let k = 0; k < 5; k++) log.broke();
  const next = new PictureLog(b);
  expect([next.drawn, next.caution]).toEqual([true, 3]);
  // Short visits add up.
  for (let k = 0; k < 10; k++) {
    const visit = new PictureLog(b);
    expect(visit.caution).toBe(3);
    visit.played(HEALED / 10 - 1);
    visit.keep();
  }
  new PictureLog(b).played(11);
  expect(new PictureLog(b).caution).toBe(2);
});

test('a page that died of the rich light leaves a note for the next one', () => {
  const b = box();
  const log = new PictureLog(b);
  expect(log.trial).toBe(false);
  log.trial = true;
  expect(new PictureLog(b).trial).toBe(true);
  log.trial = false;
  expect(new PictureLog(b).trial).toBe(false);
  expect(new PictureLog(box('{"trial":"yes"}')).trial).toBe(false);
});

test('works without storage, with a broken one and with nonsense in it', () => {
  const shut = {
    getItem: (): string | null => {
      throw new Error('no');
    },
    setItem: (): void => {
      throw new Error('no');
    },
  };
  for (const s of [null, shut, box('{'), box('5'), box('{"faults":"many","drawn":1}'), box('{"faults":-4}')]) {
    const log = new PictureLog(s);
    expect([log.drawn, log.caution]).toEqual([false, 0]);
    log.broke();
    expect(log.caution).toBe(1);
  }
});

test('begins low where the card is weak or has failed before', () => {
  expect(firstLevel(false, CARD, 0)).toEqual({ from: 2, to: 3 });
  expect(firstLevel(true, 'Apple GPU', 0)).toEqual({ from: 1, to: 2 });
  expect(firstLevel(false, 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11)', 0)).toEqual({ from: 1, to: 3 });
  expect(firstLevel(false, 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11)', 0).from).toBe(2);
  expect(firstLevel(false, 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device), SwiftShader driver)', 0)).toEqual({ from: 0, to: 1 });
  expect(firstLevel(false, CARD, 1)).toEqual({ from: 1, to: 3 });
  expect(firstLevel(false, CARD, 2)).toEqual({ from: 0, to: 2 });
  for (const phone of [true, false]) {
    for (let caution = 0; caution <= 3; caution++) {
      const { from, to } = firstLevel(phone, 'SwiftShader', caution);
      expect(from).toBeGreaterThanOrEqual(0);
      expect(to).toBeGreaterThanOrEqual(from);
    }
  }
});

test('goes one level down after a fault and does not come back up', () => {
  const g = new Governor(2);
  g.drop();
  expect(g.level).toBe(1);
  for (let k = 0; k < 6000; k++) g.sample(1 / 60);
  expect(g.level).toBe(1);
  g.drop();
  g.drop();
  expect(g.level).toBe(0);
});

test('tells a browser without WebGL 2 from one that has switched it off', () => {
  expect(troubleOf(false, false)).toBe('missing');
  expect(troubleOf(true, false)).toBe('off');
  expect(troubleOf(false, true)).toBe('off');
});

test('shows the address for a restart only where there is one', () => {
  const chrome = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
  expect(restartAddress(chrome)).toBe('chrome://restart');
  expect(restartAddress(`${chrome} Edg/143.0.0.0`)).toBe('edge://restart');
  expect(restartAddress(chrome.replace('Safari', 'Mobile Safari'))).toBeNull();
  expect(restartAddress('Mozilla/5.0 (Windows NT 10.0; rv:146.0) Gecko/20100101 Firefox/146.0')).toBeNull();
});
