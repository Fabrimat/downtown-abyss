/** How long news stays, and that two large messages one after the other can both be read. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, test } from 'vitest';
import { speak, t } from '../src/lang';
import { LEAVE, Loud, enqueue, interrupt, loudTime, reading, slipTime, type News, type Waiting } from '../src/ui/reading';

const topple = (): News => ({ title: t('news.launch_topple'), note: t('hud.earned', { note: t('news.launch_topple_note'), points: 1200 }) });
const meal = (): News => ({ title: t('news.meal'), note: t('news.meal_note', { points: 150 }) });
const lidded = (): News => ({ title: t('news.lid_hit'), note: '' });

/** Seconds until it leaves. */
function stays(loud: Loud): number {
  let time = 0;
  while (loud.pass(0.05)) time += 0.05;
  return time;
}

afterEach(() => speak('en'));

describe.each(['en', 'it'] as const)('in %s', (lang) => {
  test('a long text stays longer than a short one', async () => {
    await speak(lang);
    expect(loudTime(lidded())).toBe(1.7);
    expect(loudTime({ title: '3', note: '' })).toBe(1.7);
    expect(loudTime(meal())).toBeGreaterThan(2.5);
    expect(loudTime(topple())).toBeGreaterThan(5);
    expect(loudTime(topple())).toBeLessThanOrEqual(6);
  });

  test('nobody has to read faster than 20 letters in a second', async () => {
    await speak(lang);
    for (const n of [topple(), meal()]) {
      const letters = n.title.length + n.note.length;
      expect(letters / (loudTime(n) - LEAVE)).toBeLessThan(20);
      expect(letters / slipTime(n, true)).toBeLessThan(20);
    }
  });

  test('a slip gets the time its text needs, also when others wait', async () => {
    await speak(lang);
    expect(slipTime(topple(), true)).toBe(reading(topple()));
    expect(slipTime(lidded(), true)).toBe(1.9);
    expect(slipTime(lidded(), false)).toBe(3.3);
  });
});

describe('two large messages', () => {
  test('the second one goes on as a slip while somebody reads the first', () => {
    const loud = new Loud();
    const [first, second] = [topple(), meal()];
    expect(loud.say(first, 'news')).toBeNull();
    loud.pass(1);
    expect(loud.say(second, 'news')).toBe(second);
    expect(loud.news).toBe(first);
    expect(stays(loud)).toBeGreaterThan(reading(first) - 1 - LEAVE - 0.11);
  });

  test('the second one is shown as soon as the first one leaves', () => {
    const loud = new Loud();
    loud.say(meal(), 'news');
    stays(loud);
    const second = topple();
    expect(loud.say(second, 'news')).toBeNull();
    expect(loud.news).toBe(second);
  });

  test('what is about this moment comes at once, and the first goes on as a slip', () => {
    const loud = new Loud();
    const first = topple();
    loud.say(first, 'news');
    expect(loud.say(lidded(), 'now')).toBe(first);
    expect(loud.news?.note).toBe('');
  });

  test('what was about a moment does not come back', () => {
    const loud = new Loud();
    loud.say({ title: t('news.crunch'), note: t('news.crunch_note', { n: 1 }) }, 'now');
    expect(loud.say(topple(), 'lead')).toBeNull();
    // But what matters more does, if something else comes too soon.
    expect(loud.say(lidded(), 'now')?.title).toBe(t('news.launch_topple'));
  });

  test('a count-down goes on by the second, and keeps nothing waiting', () => {
    const loud = new Loud();
    for (const n of ['3', '2', '1']) {
      expect(loud.say({ title: n, note: '' }, 'now')).toBeNull();
      loud.pass(1);
    }
    loud.say({ title: '1', note: '' }, 'now');
    expect(loud.say(topple(), 'news')).toBeNull();
    expect(loud.news?.title).toBe(t('news.launch_topple'));
  });
});

describe('the queue of slips', () => {
  const slip = (title: string, kept = false): Waiting => ({ title, note: '', kept });
  const names = (q: Waiting[]): string => q.map((s) => s.title).join(' ');

  test('forgets old news first, and what was in large letters last', () => {
    const q: Waiting[] = [];
    enqueue(q, slip('kept', true));
    enqueue(q, slip('old'));
    enqueue(q, slip('new'));
    expect(names(q)).toBe('kept new');
    enqueue(q, slip('kept too', true));
    expect(names(q)).toBe('kept kept too');
    enqueue(q, slip('newer'));
    expect(names(q)).toBe('kept kept too');
    enqueue(q, slip('third', true));
    expect(names(q)).toBe('kept too third');
  });

  test('puts what is urgent first, whatever has to be kept', () => {
    const q = [slip('a', true), slip('b')];
    // On the screen was c, and d in large letters.
    interrupt(q, slip('urgent'), slip('c', true), slip('d', true));
    expect(names(q)).toBe('urgent a d');
    interrupt(q, slip('more urgent'), slip('seen'), null);
    expect(names(q)).toBe('more urgent a d');
  });

  test('says nothing twice', () => {
    const q = [slip('a', true)];
    interrupt(q, slip('a'), null, null);
    expect(names(q)).toBe('a');
    interrupt(q, slip('urgent'), slip('b', true), slip('b', true));
    expect(names(q)).toBe('urgent b');
  });
});

test('the lettering leaves as long as the style says', () => {
  const css = readFileSync('src/ui/style.css', 'utf8');
  expect(Number(/animation: shouted ([\d.]+)s/.exec(css)?.[1])).toBe(LEAVE);
});
