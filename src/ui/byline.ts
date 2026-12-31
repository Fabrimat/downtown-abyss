/** Who made the game: on the title, in the settings and on the report at the end of a run. */
import { t } from '../lang';
import { el } from './dom';

const NAME = 'Fabrizio La Rosa';
const SITE = 'https://larosa.work';

export function byline(): HTMLElement {
  const link = el('a', '', NAME);
  link.href = SITE;
  link.target = '_blank';
  link.rel = 'noopener';
  // The name stands where the language wants it.
  const [before = '', after = ''] = t('title.by', { who: '\u0000' }).split('\u0000');
  return el('p', 'byline', el('span', '', before.trim()), ' ', link, after);
}
