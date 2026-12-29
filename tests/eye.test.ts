/** The eye on the folder: calm, but never wrong for longer than its delay. */
import { describe, expect, test } from 'vitest';
import type { Watcher, Who } from '../src/sim/watch';
import { CLOSES, Lookout, MARKS, OPENS } from '../src/ui/eye';

const DT = 0.1;
const at = (who: Who, x = 9): Watcher => ({ who, x, z: 0, holds: who === 'patrol', aims: who !== 'patrol' });

/** Looks for a while, and counts how often it wants to be heard. */
function during(l: Lookout, from: number, seconds: number, ...seen: Watcher[]): { now: number; rings: number } {
  let rings = 0;
  let now = from;
  for (const end = from + seconds; now < end - 1e-6; now += DT) if (l.look(now, seen)) rings++;
  return { now, rings };
}

describe('the eye', () => {
  test('opens for whoever stays, and closes after they have gone', () => {
    const l = new Lookout();
    let { now } = during(l, 0, 1);
    expect(l.who).toBeNull();
    ({ now } = during(l, now, OPENS + 2 * DT, at('patrol')));
    expect(l.who).toBe('patrol');
    expect(l.marks).toHaveLength(1);
    ({ now } = during(l, now, CLOSES / 2));
    // Still open, but nobody is pointed at who has looked away.
    expect(l.who).toBe('patrol');
    expect(l.marks).toHaveLength(0);
    during(l, now, CLOSES);
    expect(l.who).toBeNull();
  });

  test('does not blink: neither for a short glance, nor for a short glance away', () => {
    const l = new Lookout();
    let now = 0;
    for (let k = 0; k < 10; k++) {
      ({ now } = during(l, now, DT, at('mixer')));
      expect(l.who).toBeNull();
      ({ now } = during(l, now, DT));
    }
    ({ now } = during(l, now, 1, at('mixer')));
    for (let k = 0; k < 10; k++) {
      ({ now } = during(l, now, 0.5));
      expect(l.who).toBe('mixer');
      ({ now } = during(l, now, DT, at('mixer')));
      expect(l.who).toBe('mixer');
    }
  });

  test('shows the most dangerous one, and points to three at most', () => {
    const l = new Lookout();
    during(l, 0, 1, at('helicopter'), at('mixer', 5), at('mixer', 6), at('mixer', 7), at('patrol'));
    expect(l.who).toBe('helicopter');
    expect(l.marks.map((m) => m.who)).toEqual(['helicopter', 'mixer', 'mixer']);
    expect(l.marks).toHaveLength(MARKS);
  });

  test('is heard once when it opens, and not again at once', () => {
    const l = new Lookout();
    let r = during(l, 0, 3, at('patrol'));
    expect(r.rings).toBe(1);
    // Somebody else joins in: it is open already.
    r = during(l, r.now, 2, at('patrol'), at('mixer'));
    expect(r.rings).toBe(0);
    r = during(l, r.now, 1.2);
    r = during(l, r.now, 1, at('patrol'));
    expect(l.who).toBe('patrol');
    expect(r.rings).toBe(0);
    r = during(l, r.now, 10);
    r = during(l, r.now, 2, at('patrol'));
    expect(r.rings).toBe(1);
    // People in the street open it without a sound, and do not cover the one that matters.
    r = during(l, r.now, 12, at('passer'), at('driver'));
    expect(l.who).toBe('driver');
    expect(r.rings).toBe(0);
    expect(during(l, r.now, 2, at('passer'), at('patrol')).rings).toBe(1);
  });
});
