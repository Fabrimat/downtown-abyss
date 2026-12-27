/** What is written on the steps of the tutorial: short in every language, and right for the hand that plays. */
import { afterEach, describe, expect, test } from 'vitest';
import { STEPS } from '../src/guide';
import { LANGS, speak } from '../src/lang';
import { stepNote, type Hand } from '../src/ui/steps';

const HANDS: readonly Hand[] = ['touch', 'mouse', 'keys'];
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
    for (const id of ['gulp', 'map']) expect(new Set(HANDS.map((by) => note(id, by).text)).size).toBe(3);
    expect(note('move', 'touch').text).not.toBe(note('move', 'keys').text);
  });
});

test('shows the key to those who play with keys, and to nobody else', () => {
  for (const s of STEPS) for (const by of ['touch', 'mouse'] as const) expect(typeof stepNote(s, by).how).toBe('string');
  expect(note('map', 'keys').how).toEqual({ key: 'M' });
  expect(note('stamp', 'keys').how).toEqual({ key: 'C' });
  expect(note('move', 'touch').how).toBe('drag');
  expect(note('move', 'mouse').how).toBe('mouse');
  expect(note('lid', 'keys').how).toBe('look');
});
