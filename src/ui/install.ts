/**
 * The offer to install the game, for phones and tablets with Android: a card on the title at every visit,
 * and a quiet line on the report of a run. How to do it by hand is in full.ts.
 */
import { t } from '../lang';
import type { Installer } from '../offline';
import { el, icon } from './dom';
import { ICON } from './icons';
import { button } from './parts';

type Run = () => void;

/** Opens the window of the browser, or shows the way there. */
const door = (i: Installer, click: Run, how: Run): HTMLButtonElement =>
  button(t('offline.install_do'), () => {
    click();
    if (i.way === 'ask') void i.ask();
    else how();
  });

/** Null where it can never be offered. The browser may tell only later that the game is not there any more. */
export function installCard(i: Installer, click: Run, how: Run): HTMLElement | null {
  if (!i.possible) return null;
  const face = el('img');
  face.src = './icon.svg';
  face.alt = '';
  const name = el('b', '', t('offline.install'));
  name.id = 'get-name';
  const what = el('small');
  const go = door(i, click, how);
  const shut = el('button', 'news-close', icon(ICON.close));
  shut.type = 'button';
  shut.setAttribute('aria-label', t('home.later'));
  shut.addEventListener('click', () => {
    click();
    i.notNow();
  });
  const card = el('section', 'get', face, el('div', 'words', name, what), go, shut);
  card.setAttribute('aria-labelledby', name.id);
  const show = (): void => {
    const inside = i.way === 'inside';
    const held = card.contains(document.activeElement);
    card.classList.toggle('inside', inside);
    what.textContent = t(inside ? 'offline.install_inside' : 'offline.install_card');
    go.hidden = inside;
    card.hidden = !i.offered;
    // Or a keyboard would have to begin at the top again.
    if (held && card.hidden) card.parentElement?.querySelector<HTMLElement>('.primary')?.focus({ preventScroll: true });
  };
  show();
  i.follow(card, show);
  return card;
}

/** On the report of a run. */
export function installLine(i: Installer, click: Run, how: Run): HTMLElement | null {
  if (!i.offered || i.way === 'inside') return null;
  const line = el('div', 'get-line', el('span', '', t('offline.install')), door(i, click, how));
  i.follow(line, () => (line.hidden = !i.offered));
  return line;
}
