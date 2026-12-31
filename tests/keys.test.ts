import { describe, expect, test } from 'vitest';
import { USUAL_KEYS, actOf, assign, onMap, parseKeys, usable, type Keys } from '../src/keys';
import { defaultSave, parseSave } from '../src/save';

const usual = (): Keys => ({ ...USUAL_KEYS });

describe('the keys', () => {
  test('arrows, Space and Escape work whatever is chosen', () => {
    const keys = usual();
    expect(assign(keys, 'gulp', 'KeyJ')).toBe(true);
    expect(actOf('KeyJ', keys)).toBe('gulp');
    expect(actOf('Space', keys)).toBe('gulp');
    expect(actOf('ArrowUp', keys)).toBe('up');
    expect(actOf('Escape', keys)).toBe('pause');
    expect(actOf('KeyX', keys)).toBeNull();
  });

  test('a key that came later does not take one that somebody has chosen before', () => {
    const { up, left, down, right, gulp, pause } = usual();
    const keys = parseKeys({ up, left, down, right, gulp, pause, map: 'KeyV', case: 'KeyC' });
    expect(keys.map).toBe('KeyV');
    expect(new Set(Object.values(keys)).size).toBe(9);
    expect(parseKeys({})).toEqual(USUAL_KEYS);
  });

  test('two things that want the same key change places', () => {
    const keys = usual();
    assign(keys, 'up', 'KeyM');
    expect(keys).toMatchObject({ up: 'KeyM', map: 'KeyW' });
    expect(new Set(Object.values(keys)).size).toBe(9);
  });

  test('keys with a meaning of their own cannot be chosen', () => {
    for (const code of ['Tab', 'Enter', 'Escape', 'ArrowLeft', 'ShiftLeft', 'ControlRight', 'F5', 'KeyF', '']) {
      const keys = usual();
      expect(usable(code), code).toBe(false);
      expect(assign(keys, 'map', code)).toBe(false);
      expect(keys).toEqual(USUAL_KEYS);
    }
  });

  test('Space is only for the gulp, and nothing gets it in exchange', () => {
    const keys = usual();
    expect(assign(keys, 'pause', 'Space')).toBe(false);
    expect(keys).toEqual(USUAL_KEYS);
    expect(assign(keys, 'gulp', 'KeyM')).toBe(true);
    expect(keys.gulp).toBe('KeyM');
    expect(keys.map).toBe('KeyE');
    expect(parseKeys({ ...keys })).toEqual(keys);
    expect(parseKeys({ gulp: 'KeyG', pause: 'Space' })).toEqual(USUAL_KEYS);
  });

  test('the key that opens the map closes it, and the chosen ones move it', () => {
    const keys = usual();
    assign(keys, 'map', 'KeyG');
    assign(keys, 'left', 'KeyJ');
    expect(onMap('KeyG', keys)).toEqual({ act: 'map', code: 'Escape' });
    expect(onMap('KeyJ', keys).code).toBe('ArrowLeft');
    expect(onMap('Equal', keys)).toEqual({ act: null, code: 'Equal' });
  });

  test('a save keeps them, and a broken one brings the usual ones back', () => {
    const save = defaultSave();
    assign(save.settings.keys, 'case', 'KeyG');
    expect(parseSave(JSON.stringify(save)).settings.keys.case).toBe('KeyG');
    expect(parseKeys({ up: 'KeyM' })).toEqual(USUAL_KEYS);
    expect(parseKeys({ up: 7, gulp: 'Tab' })).toEqual(USUAL_KEYS);
    expect(parseKeys({})).toEqual(USUAL_KEYS);
    // Nobody changes the usual ones by accident.
    expect(defaultSave().settings.keys).toEqual(USUAL_KEYS);
  });
});
