import { t } from '../lang';
import { LEVELS, type Difficulty } from '../sim/difficulty';
import { el, icon } from './dom';
import { svg } from './icons';

/** Water at rest, a cone, the lamp of an alarm, and a plug on its way down. */
export const LEVEL_ICON: Record<Difficulty, string> = {
  calm: svg('<path d="M3 9c3-3 6-3 9 0s6 3 9 0M3 15c3-3 6-3 9 0s6 3 9 0"/>'),
  normal: svg('<path d="M12 4l-5 15h10zM9.500 11.500h5M8.300 15h7.400M3.500 19.500h17"/>'),
  hard: svg('<path d="M7 17v-4a5 5 0 0 1 10 0v4M4.500 17h15v3.500h-15zM12 2.500v2.500M3.500 6.500l2 1.500M20.500 6.500l-2 1.500"/>'),
  merciless: svg('<path d="M12 2.500v8M8.500 7l3.500 3.500L15.500 7M3.500 14h17M5.500 14l2 7h9l2-7"/>'),
};

export const levelName = (level: Difficulty): string => t(`difficulty.${level}`);

let pickers = 0;

/** A group of radio buttons that looks like the other large choices. Only the chosen level shows its line. */
export function difficultyPicker(current: Difficulty, choose: (value: Difficulty) => void): HTMLElement {
  const id = `level-${++pickers}`;
  const row = el('div', 'levels');
  // Each button carries its own line for a screen reader, so the one below is only for the eyes.
  const line = el('small', 'level-line', t(`difficulty.${current}_line`));
  line.setAttribute('aria-hidden', 'true');
  const box = el('fieldset', 'difficulty', el('legend', '', t('difficulty.label')), row, line);
  for (const level of LEVELS) {
    const input = el('input', 'sr-only');
    input.type = 'radio';
    input.name = 'difficulty';
    input.value = level;
    input.checked = level === current;
    const about = el('span', '', t(`difficulty.${level}_line`));
    about.id = `${id}-${level}`;
    about.hidden = true;
    input.setAttribute('aria-label', levelName(level));
    input.setAttribute('aria-describedby', about.id);
    input.addEventListener('change', () => {
      line.textContent = about.textContent;
      choose(level);
    });
    row.append(el('label', 'level', input, el('span', 'tick', icon(LEVEL_ICON[level])), el('b', '', levelName(level)), about));
  }
  box.append(el('small', 'level-record', t('difficulty.record')));
  return box;
}
