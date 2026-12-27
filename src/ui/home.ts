/**
 * A word to whoever plays in Safari on an iPhone or iPad: it empties a page after a week without a
 * visit, unless the game stands on the home screen. The game there starts empty, so the progress has
 * to be taken along by hand.
 */
import { t } from '../lang';
import { el } from './dom';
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
      copy.remove();
      later.remove();
    };
    if (!navigator.clipboard) return byHand();
    navigator.clipboard.writeText(copyOut()).then(done, byHand);
  });
  const later = button(t('home.later'), () => {
    answered();
    slip.remove();
  });
  const slip = el('div', 'news home', el('strong', '', t('home.title')), words, el('div', 'answers', copy, later));
  return slip;
}
