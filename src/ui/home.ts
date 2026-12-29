/**
 * A word to whoever plays in Safari on an iPhone or iPad: it empties a page after a week without a
 * visit, unless the game stands on the home screen. The game there starts empty, so the progress has
 * to be taken along by hand.
 */
import { t } from '../lang';
import { el, icon, type Child } from './dom';
import { ICON } from './icons';
import { button } from './parts';

/** All browsers there are built on Safari and say so, but the others add a name of their own. */
export const inSafari = (agent: string): boolean => /Safari\//.test(agent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|DuckDuckGo|GSA\/|YaBrowser/.test(agent);

/** Belongs to this device and not to the progress, which is copied to others. */
const KEY = 'downtown-abyss home';
/** Runs after which it asks once more. */
const AGAIN = 10;

function answeredAt(): number {
  try {
    return Number(localStorage.getItem(KEY) ?? -Infinity);
  } catch {
    // Nothing is stored here at all, so there is nothing to lose either.
    return Infinity;
  }
}

/** News on the title screen: one short line that opens on a tap, and a way to put it away. */
export function newsSlip(title: string, more: Child[], close: (from: HTMLElement | null) => void): HTMLElement {
  const shut = el('button', 'news-close', icon(ICON.close));
  shut.type = 'button';
  shut.setAttribute('aria-label', t('title.news_close'));
  const slip = el('div', 'news', el('details', '', el('summary', '', el('strong', '', title)), ...more), shut);
  shut.addEventListener('click', () => {
    const sheet = slip.parentElement;
    slip.remove();
    close(sheet);
    // To the next piece of news, or on to the game. Or a keyboard would have to begin at the top again.
    (sheet?.querySelector<HTMLElement>('.news summary') ?? sheet?.querySelector<HTMLElement>('.primary'))?.focus({ preventScroll: true });
  });
  return slip;
}

/** The slip, or null when it is not for this player, or they have answered it. */
export function homeHint(runs: number, copyOut: () => string, byHand: () => void, click: () => void): HTMLElement | null {
  if (runs === 0 || !inSafari(navigator.userAgent) || runs < answeredAt() + AGAIN) return null;
  const answered = (): void => {
    click();
    try {
      localStorage.setItem(KEY, String(runs));
    } catch {
      // It will ask again.
    }
  };
  const words = el('p', '', t('home.text'));
  words.setAttribute('role', 'status');
  const copy = button(t('home.copy'), () => {
    answered();
    const done = (): void => {
      words.textContent = t('home.copied');
      slip.querySelector('summary')!.focus({ preventScroll: true });
      copy.remove();
      later.remove();
    };
    if (!navigator.clipboard) return byHand();
    navigator.clipboard.writeText(copyOut()).then(done, byHand);
  });
  const later = button(t('home.later'), () => slip.querySelector<HTMLElement>('.news-close')!.click());
  const slip = newsSlip(t('home.title'), [words, el('div', 'answers', copy, later)], answered);
  return slip;
}
