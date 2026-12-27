/** The words and the picture for each step of the tutorial, for the hand that plays. When a step comes is decided in src/guide.ts. */
import type { Step } from '../guide';
import { t } from '../lang';
import type { GuideNote } from './guide';

/** What somebody plays with. */
export type Hand = 'touch' | 'mouse' | 'keys';

/** Where something has to be pressed there is a line for each hand. */
const SAID = {
  gulp: { touch: 'lesson.gulp_touch', mouse: 'lesson.gulp_mouse', keys: 'lesson.gulp' },
  map: { touch: 'lesson.map_touch', mouse: 'lesson.map_mouse', keys: 'lesson.map' },
  move: { touch: 'lesson.move_touch', mouse: 'lesson.move_mouse', keys: 'lesson.move' },
} as const;

/** What is written on the key. */
const KEY = { gulp: '⎵', map: 'M', move: '← →', stamp: 'C' } as const;

export function stepNote({ id, at }: Step, by: Hand): GuideNote {
  const text = id === 'gulp' || id === 'map' || id === 'move' ? t(SAID[id][by]) : t(`lesson.${id}`);
  const note = t(`lesson.${id}_note`);
  if (by === 'keys' && id in KEY) return { at, text, note, how: { key: KEY[id as keyof typeof KEY] } };
  if (id === 'move') return { at, text, note, how: by === 'touch' ? 'drag' : 'mouse' };
  return { at, text, note, how: id === 'gulp' || id === 'map' || id === 'stamp' || id === 'cards' ? 'tap' : 'look' };
}
