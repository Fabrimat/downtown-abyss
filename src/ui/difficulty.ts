import { t } from '../lang';
import { LEVELS, type Difficulty } from '../sim/difficulty';
import { el } from './dom';

const symbol = { calm: '○', normal: '◐', hard: '◕', merciless: '●' };

export const levelName = (level: Difficulty): string => symbol[level] + ' ' + t(`difficulty.${level}`);

export function difficultyPicker(current: Difficulty, choose: (value: Difficulty) => void): HTMLElement {
  const box = el('fieldset', 'difficulty', el('legend', '', t('difficulty.label')));
  for (const level of LEVELS) {
    const input = el('input');
    input.type = 'radio';
    input.name = 'difficulty';
    input.value = level;
    input.checked = level === current;
    input.addEventListener('change', () => { if (input.checked) choose(level); });
    box.append(el('label', '', input, el('span', '', el('b', '', levelName(level)), el('small', '', t(`difficulty.${level}_line`)))));
  }
  box.append(el('small', '', t('difficulty.record')));
  return box;
}
