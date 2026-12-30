/** What is written on the steps of the tutorial: short in every language, and right for the hand that plays. */
import { afterEach, describe, expect, test } from 'vitest';
import { STEPS } from '../src/guide';
import { USUAL_KEYS } from '../src/keys';
import { LANGS, speak } from '../src/lang';
import { sceneOf } from '../src/ui/scenes';
import { stepNote, type Hand } from '../src/ui/steps';

const HANDS: readonly Hand[] = ['touch', 'mouse', 'keys', 'pad'];
const note = (id: string, by: Hand) => stepNote(STEPS.find((s) => s.id === id)!, by);

afterEach(() => speak('en'));

describe.each(LANGS)('%s', (lang) => {
  test('has room on a small phone, see docs/interface.md', async () => {
    await speak(lang);
    for (const s of STEPS) {
      for (const by of HANDS) {
        const n = stepNote(s, by);
        expect(n.text.length, `${s.id}: ${n.text}`).toBeLessThanOrEqual(32);
        expect(n.note!.length, `${s.id}: ${n.note}`).toBeLessThanOrEqual(45);
        expect(n.at).toBe(s.at);
      }
    }
  });

  test('says something else to each hand where something has to be pressed', async () => {
    await speak(lang);
    for (const id of ['gulp', 'map', 'move']) expect(new Set(HANDS.map((by) => note(id, by).text)).size).toBe(HANDS.length);
  });
});

test('shows the key to those who play with keys, and to nobody else', () => {
  for (const s of STEPS) for (const by of ['touch', 'mouse', 'pad'] as const) expect(typeof stepNote(s, by).how).toBe('string');
  expect(note('map', 'keys').how).toEqual({ key: 'M' });
  expect(note('stamp', 'keys').how).toEqual({ key: 'C' });
  expect(note('move', 'touch').how).toBe('drag');
  expect(note('move', 'mouse').how).toBe('mouse');
  expect(note('lid', 'keys').how).toBe('look');
});

test('names the keys that the player has chosen', () => {
  const own = { ...USUAL_KEYS, map: 'KeyT', case: 'KeyG' };
  const step = (id: string) => stepNote(STEPS.find((s) => s.id === id)!, 'keys', own);
  expect(step('map')).toMatchObject({ text: 'Press T for the city map', how: { key: 'T' } });
  expect(step('stamp').how).toEqual({ key: 'G' });
});

test('every step has a picture, and its poses are in order and belong to a part that is drawn', () => {
  for (const { id } of STEPS) {
    const scene = sceneOf(id);
    // Steering is shown over the game itself, and the cards lie there already.
    if (id === 'move' || id === 'cards') {
      expect(scene).toBeNull();
      continue;
    }
    for (const [name, poses] of Object.entries(scene!.parts)) {
      expect(scene!.body, `${id}: ${name}`).toContain(`data-part="${name}"`);
      const times = poses.map(([at]) => at);
      expect(times, `${id}: ${name}`).toEqual([...times].sort((a, b) => a - b));
      expect([times[0], times.at(-1)], `${id}: ${name}`).toEqual([0, 1]);
    }
  }
});
