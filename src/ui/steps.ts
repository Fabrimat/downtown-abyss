/** The words and the picture for each step of the tutorial, for the hand that plays. When a step comes is decided in src/guide.ts. */
import type { Step } from '../guide';
import { USUAL_KEYS, keyName, type Keys } from '../keys';
import { t } from '../lang';
import type { GuideNote } from './guide';

/** What somebody plays with. */
export type Hand = 'touch' | 'mouse' | 'keys' | 'pad';

/** Where something has to be pressed there is a line for each hand. */
const SAID = {
  gulp: { touch: 'lesson.gulp_touch', mouse: 'lesson.gulp_mouse', keys: 'lesson.gulp', pad: 'lesson.gulp_pad' },
  map: { touch: 'lesson.map_touch', mouse: 'lesson.map_mouse', keys: 'lesson.map', pad: 'lesson.map_pad' },
  move: { touch: 'lesson.move_touch', mouse: 'lesson.move_mouse', keys: 'lesson.move', pad: 'lesson.move_pad' },
} as const;

/** What is written on the key. The arrows and Space always work, whatever the player has chosen. */
function keyOf(id: string, keys: Keys): string | null {
  if (id === 'gulp') return '⎵';
  if (id === 'move') return '← →';
  if (id === 'map') return keyName(keys.map);
  return id === 'stamp' ? keyName(keys.case) : null;
}

export function stepNote({ id, at }: Step, by: Hand, keys: Keys = USUAL_KEYS): GuideNote {
  const text = id === 'gulp' || id === 'map' || id === 'move' ? t(SAID[id][by], { key: keyName(keys.map) }) : t(`lesson.${id}`);
  const note = t(`lesson.${id}_note`);
  const key = by === 'keys' ? keyOf(id, keys) : null;
  if (key !== null) return { at, text, note, how: { key }, scene: id };
  if (id === 'move' && by !== 'pad') return { at, text, note, scene: id, how: by === 'touch' ? 'drag' : 'mouse' };
  return { at, text, note, scene: id, how: id === 'gulp' || id === 'map' || id === 'stamp' || id === 'cards' ? 'tap' : 'look' };
}
