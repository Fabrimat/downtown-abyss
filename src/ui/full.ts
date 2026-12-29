/** The whole screen: a tile in the pause menu, a line in the settings, and a slip for where a page cannot have it. */
import type { Fullscreen } from '../fullscreen';
import { t } from '../lang';
import { el } from './dom';
import { ICON } from './icons';
import { button, tile } from './parts';
import { door, signature } from './slips';
import { lettering } from './lettering';

/** Null where there is nothing to gain. */
export function fullDoor(full: Fullscreen, click: () => void, how: () => void): HTMLElement | null {
  if (full.way === 'none') return null;
  if (full.way === 'home')
    return door(ICON.full, t('full.name'), () => {
      click();
      how();
    });
  const say = (on: boolean): string => t(on ? 'full.on' : 'full.off');
  // The browser has the last word, so the tile shows what has become of it and not what was asked.
  const b = tile(ICON.full, t('full.name'), full.on, say, () => {
    click();
    full.set(!full.on);
    show(full.on);
  });
  const show = (on: boolean): void => {
    b.setAttribute('aria-checked', String(on));
    b.querySelector('small')!.textContent = say(on);
  };
  full.follow(b, show);
  return b;
}

export function fullLine(full: Fullscreen, click: () => void, how: () => void): HTMLElement {
  const words = (on: boolean): string => t(full.way === 'home' ? 'full.how' : on ? 'full.leave' : 'full.enter');
  const b = button(words(full.on), () => {
    click();
    if (full.way === 'home') how();
    else full.set(!full.on);
  });
  b.className = 'link';
  if (full.way === 'button') full.follow(b, (on) => (b.textContent = words(on)));
  return el('div', 'line whole', el('div', '', el('b', '', t('full.name')), el('small', '', t('full.note'))), b);
}

/** On an iPhone. Short: three steps, and what to take along. */
export const homeSlip = (back: () => void): HTMLElement =>
  el(
    'div',
    'paper slip question',
    el('h2', '', lettering(t('full.home_title'))),
    el('ol', 'steps', el('li', '', t('full.home_1')), el('li', '', t('full.home_2')), el('li', '', t('full.home_3'))),
    el('p', 'aside', t('full.home_note')),
    el('div', 'go', signature(t('full.home_done'), back)),
  );
