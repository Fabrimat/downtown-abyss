import { describe, expect, test } from 'vitest';
import { en } from '../src/lang/en';
import { it as italian } from '../src/lang/it';
import { MODES, MODE_IDS, chooseMode, chosenMode, modeOf } from '../src/modes';
import { defaultSave } from '../src/save';
import { inSafari } from '../src/ui/home';

describe('the modes of the menu', () => {
  test('are all listed once, and new players get the one with hunger', () => {
    expect(MODES.map((m) => m.id)).toEqual([...MODE_IDS]);
    expect(chosenMode(defaultSave().settings)).toBe(MODES[0]!.id);
    expect(MODES[0]!.hunger).toBe(true);
    expect(modeOf('something from another version')).toBe(MODES[0]);
  });

  test('are remembered', () => {
    const { settings } = defaultSave();
    for (const id of MODE_IDS) {
      chooseMode(settings, id);
      expect(chosenMode(settings)).toBe(id);
    }
  });

  test('have names and lines that fit a phone', () => {
    for (const { mode } of [en, italian])
      for (const id of MODE_IDS) {
        const [name, line] = [String(mode[id]), String(mode[`${id}_line`])];
        expect(name.length, name).toBeLessThanOrEqual(14);
        expect(line.length, line).toBeLessThanOrEqual(45);
      }
  });
});

test('Safari is told apart from the other browsers on an iPhone', () => {
  const phone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
  expect(inSafari(`${phone} Version/18.5 Mobile/15E148 Safari/604.1`)).toBe(true);
  expect(inSafari(`${phone} CriOS/137.0.7151.79 Mobile/15E148 Safari/604.1`)).toBe(false);
  expect(inSafari(`${phone} FxiOS/139.0 Mobile/15E148 Safari/605.1.15`)).toBe(false);
  // The browser inside another app.
  expect(inSafari(`${phone} Mobile/15E148`)).toBe(false);
});
