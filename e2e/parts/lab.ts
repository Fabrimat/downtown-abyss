/**
 * Test page for the parts of the interface, each of them once. Served by the development server
 * only and never part of the build. `parts.spec.ts` drives it.
 */
import '../../src/ui/style.css';
import '../../src/ui/tokens.css';
import '../../src/ui/dark.css';
import '../../src/ui/parts.css';
import { pretend, speak, t } from '../../src/lang';
import { SEASONS } from '../../src/sim/seasons';
import { el, icon } from '../../src/ui/dom';
import { CATEGORY_ICON, ICON, SEASON_ICON } from '../../src/ui/icons';
import { Figures, bar, button, choice, signButton, stampRow, tabs, tile } from '../../src/ui/parts';

const params = new URLSearchParams(location.search);
const lang = params.get('lang');
if (lang === 'xx') await pretend();
else if (lang === 'it') await speak('it');
document.documentElement.style.fontSize = `${params.get('text') ?? 100}%`;
document.documentElement.classList.toggle('calm', params.has('calm'));

const log: string[] = [];
const note = (what: string) => (): void => void log.push(what);

const figures = new Figures();
figures.el.style.fontSize = 'var(--text-2xl)';
figures.set('1,907');
const full = bar(t('hud.fullness'));
full.set(0.72);
const low = bar(t('hud.fullness'), 'low');
low.set(0.18);

const book = tabs(
  t('page.permits'),
  (['growth', 'food', 'places'] as const).map((id, k) => ({ id, name: t(`permits.${id}`), sign: Object.values(CATEGORY_ICON)[k]!, note: `${k}/9`, page: () => [el('p', '', t(`permits.${id}`))] })),
  'growth',
  (id) => log.push(`tab ${id}`),
);
const tiles = el(
  'div',
  'lab-tiles',
  tile(CATEGORY_ICON.street, t('hud.fullness'), true, (on) => String(on), (on) => log.push(`hunger ${on}`)),
  tile(ICON.next, t('title.cards'), false, (on) => String(on), (on) => log.push(`cards ${on}`)),
);
tiles.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:var(--gap-2)';

const stamps = stampRow([ICON.map, ICON.police, ICON.cards, ICON.minister, ICON.lock]);
stamps.set(2, 0.6, t('page.casefile'));

const main = document.getElementById('parts')!;
main.className = 'page';
main.style.cssText = 'padding:var(--gap-4);height:100%;background:var(--ledger)';
main.append(
  figures.el,
  full.el,
  low.el,
  stamps.el,
  button(t('title.start'), note('main'), { kind: 'main' }),
  button(t('page.settings'), note('plain'), { sign: ICON.map }),
  button(t('page.records'), note('quiet'), { kind: 'quiet' }),
  signButton(ICON.pause, t('hud.pause'), note('sign')),
  tiles,
  choice(t('season.label'), SEASONS.map((s) => ({ value: s, name: t(`season.${s}`), sign: SEASON_ICON[s] })), 'spring', (s) => log.push(`season ${s}`)),
  book.tabs,
  book.page,
  el('p', '', icon(ICON.lock)),
);
Object.assign(window, { lab: { log, figures, stamps } });
document.documentElement.dataset['ready'] = '';
