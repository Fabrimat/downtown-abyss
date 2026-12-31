import { difficultyPicker } from './difficulty';
/**
 * The slips that lie over the city: the pause, the choice of a mutation, the report at the end of a
 * run, and questions. They are forms like the one on the title, and are signed at the lower edge.
 */
import { holeSize, number, t } from '../lang';
import { modeOf } from '../modes';
import { kinOf } from '../museum';
import type { ArchKey } from '../sim/archetypes';
import type { Game } from '../sim/game';
import { MUTATIONS, type Mutation } from '../sim/mutations';
import { byline } from './byline';
import { el, icon, type Child } from './dom';
import { CATEGORY_ICON, ICON } from './icons';
import { lettering } from './lettering';
import { rarity, sticker } from './mutations';
import { fact, swatch } from './pages';
import { Figures, button, tile } from './parts';
import { PERMIT_ICON } from './permit-icons';
import { clockText, effectText, tip } from './texts';
import { MODE_ICON } from './title';
import type { OverInfo } from './ui';

type Run = () => void;

/** What was eaten, as a name that stands alone. */
const alone = (key: ArchKey): string => {
  const kin = kinOf(key);
  return kin ? t(`over.biggest_${kin}`) : t(`thing.${key}`);
};

/** The button that is pressed most. It has the focus as soon as the slip is there. */
export function signature(text: string, run: Run): HTMLButtonElement {
  const b = button(text, run, { kind: 'main' });
  b.classList.add('primary');
  b.dataset['focus'] = '';
  return b;
}

const slip = (cls: string, title: string, ...kids: Child[]): HTMLElement => el('div', `paper slip ${cls}`.trim(), el('h2', '', lettering(title)), ...kids);

/** A tile that leads somewhere. */
export function door(sign: string, name: string, run: Run): HTMLButtonElement {
  const b = el('button', 'tile', icon(sign), el('b', '', name));
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}

export interface PauseDoors {
  difficulty: (level: Game['difficulty']) => void;
  resume: Run;
  permits: Run;
  museum: Run;
  settings: Run;
  /** Only in a real city: whose work its map is. */
  sources: Run | null;
  quit: Run;
  cards: (on: boolean) => void;
  /** The whole screen, or the way to it, where there is one. */
  full: HTMLElement | null;
  /** Only if a new version is waiting. */
  update: Run | null;
}

export function pauseSlip(g: Game, to: PauseDoors): HTMLElement {
  const worn = MUTATIONS.filter((m) => g.owned.has(m.id))
    .sort((a, b) => b.tier - a.tier)
    .map((m) => {
      const n = g.owned.get(m.id)!;
      const level = m.max > 1 ? el('small', '', n === m.max ? t('pause.level_top') : t('pause.level', { n, all: m.max })) : null;
      return el('li', '', sticker(m), el('div', '', el('strong', '', t(`mutation.${m.id}`)), level, el('p', '', effectText(m, n, g.rules.hunger))));
    });
  return slip(
    'pause-slip',
    t('pause.title'),
    el('p', '', tip(g.rules.hunger)),
    g.rules.hunger ? null : el('p', 'aside', t('pause.endless')),
    to.update ? el('div', 'offer', el('p', '', t('pause.update')), button(t('pause.update_do'), to.update)) : null,
    el(
      'div',
      'doors',
      door(PERMIT_ICON['file']!, t('page.permits'), to.permits),
      door(ICON.museum, t('page.museum'), to.museum),
      door(ICON.settings, t('page.settings'), to.settings),
      tile(ICON.cards, t('pause.cards'), g.cards, (on) => t(on ? 'title.cards_on' : 'title.cards_off'), to.cards),
      to.sources && door(ICON.legend, t('sources.title'), to.sources),
      to.full,
      door(ICON.close, t('pause.end'), to.quit),
    ),
    difficultyPicker(g.difficulty, to.difficulty),
    g.pure ? el('p', 'aside', t('pause.cards_pure')) : null,
    worn.length > 0 ? el('h3', '', t('pause.worn')) : null,
    worn.length > 0 ? el('ul', 'worn', ...worn) : null,
    el('div', 'go', signature(t('pause.resume'), to.resume)),
  );
}

/** What a run came to. The stamps of the run are one line that is made elsewhere. */
export function reportSlip(i: OverInfo, stamps: HTMLElement | null, again: Run, museum: Run, quit: Run, install: HTMLElement | null = null): HTMLElement {
  const total = new Figures('total');
  total.set(number(i.score));
  const rank = i.rank === 1 ? t('over.first') : i.rank > 1 ? t('over.rank', { n: i.rank }) : t('over.best', { n: i.best });
  const facts = [
    fact(MODE_ICON[i.mode], t('mode.label'), t(`mode.${i.mode}`)),
    fact(PERMIT_ICON['hours']!, t('over.time'), clockText(i.time)),
    fact(PERMIT_ICON['size']!, t('over.widest'), holeSize(i.radius)),
    fact(PERMIT_ICON['days']!, t('over.reached'), t('over.reached_day', { n: i.day })),
    fact(CATEGORY_ICON.people, t('over.people'), i.aboard > 0 ? t('over.people_aboard', { n: i.people, aboard: i.aboard }) : number(i.people)),
    fact(PERMIT_ICON['meal']!, t('over.meals'), number(i.meals)),
    i.biggest ? fact(ICON.eat, t('over.biggest'), alone(i.biggest)) : null,
    i.downs > 0 ? fact(PERMIT_ICON['helicopter']!, t('over.downs'), number(i.downs)) : null,
    i.corks > 0 ? fact(PERMIT_ICON['cork']!, t('over.corks'), number(i.corks)) : null,
    i.city ? fact(ICON.city, t('over.city'), i.city) : null,
  ];
  return slip(
    'report',
    t(i.end ? `over.title_${i.end}` : modeOf(i.mode).hunger ? 'over.title' : 'over.title_left'),
    el('div', 'result', total.el, el('p', i.rank === 1 ? 'rank stamped' : 'rank', rank), el('p', 'epitaph', t(i.epitaph))),
    el('dl', 'facts', ...facts),
    stamps,
    ...i.unlocked.map((l) => el('p', 'unlock', swatch(l), el('span', '', t('over.look', { look: t(`look.${l.id}`) })))),
    install,
    byline(),
    el('div', 'go', signature(t('over.again'), again), button(t('page.museum'), museum, { sign: ICON.museum }), button(t('over.quit'), quit)),
  );
}

/** The Department is closed: was that all? Going on has the focus, since the other answer ends the run. */
export function verdictSlip(g: Game, on: Run, end: Run): HTMLElement {
  return slip(
    'verdict',
    t('verdict.title'),
    el('p', '', t('verdict.note')),
    el(
      'dl',
      'facts',
      fact(PERMIT_ICON['score']!, t('verdict.score'), number(g.score)),
      fact(PERMIT_ICON['days']!, t('verdict.days'), number(g.day)),
      fact(PERMIT_ICON['size']!, t('over.widest'), holeSize(g.widest)),
    ),
    el('div', 'go', button(t('verdict.on'), on, { kind: 'main', note: t(g.rules.hunger ? 'verdict.on_note' : 'verdict.on_sated') }), button(t('verdict.end'), end, { note: t('verdict.end_note') })),
  );
}

/** A question before something that cannot be undone. The safe answer has the focus. */
export const questionSlip = (title: string, lines: readonly string[], yes: string, keep: Run, run: Run): HTMLElement =>
  slip('question', title, ...lines.map((l) => el('p', '', l)), el('div', 'go', signature(t('progress.keep'), keep), button(yes, run)));

export const messageSlip = (title: string, note: string, action?: [string, Run]): HTMLElement =>
  slip('', title, el('p', '', note), action ? el('div', 'go', signature(...action)) : null);

export interface Deal {
  pick: (m: Mutation) => void;
  again: Run;
  stay: Run;
  /** No more cards in this run. */
  enough: Run;
  /** Mutations that have been worn in any run. */
  known: readonly string[];
}

/** The three carbon copies: pick a mutation. */
export function copies(g: Game, to: Deal): { head: HTMLElement; table: HTMLElement } {
  const row = el('div', 'copies');
  g.choice!.forEach((m, i) => {
    const have = g.owned.get(m.id) ?? 0;
    const step = m.treat ? t('cards.treat') : have > 0 ? t('cards.upgrade', { n: have + 1 }) : m.from || to.known.includes(m.id) ? null : t('cards.fresh');
    const b = el(
      'button',
      `copy c${i}${m.from ? ' evolved' : ''}`,
      sticker(m),
      el('strong', '', t(`mutation.${m.id}`)),
      el('span', 'about', el('span', '', t(`album.${m.kind}`)), rarity(m)),
      el('span', 'effect', effectText(m, have + 1, g.rules.hunger)),
      el('em', '', m.from ? t('cards.grown', { one: t(`mutation.${m.from[0]}`), two: t(`mutation.${m.from[1]}`) }) : t(`mutation.${m.id}_remark`)),
      step ? el('span', `step${have > 0 ? ' up' : ''}`, have > 0 ? icon(ICON.up) : null, step) : null,
    );
    b.type = 'button';
    b.addEventListener('click', () => to.pick(m));
    row.append(b);
  });
  const again = button(g.rerolls > 1 ? t('cards.again_left', { n: g.rerolls }) : t('cards.again'), to.again, { sign: ICON.again, note: t('cards.again_note') });
  again.classList.add('again');
  const stay = button(t('cards.stay'), to.stay, { sign: ICON.back, note: t(g.choice!.some((m) => m.treat) ? 'cards.stay_treat' : 'cards.stay_note') });
  const enough = button(t('cards.enough'), to.enough, { kind: 'quiet' });
  return {
    head: el('div', 'mutate-head', el('h2', '', lettering(t('cards.title'), { weight: 1.2 })), el('p', '', g.gifted ? t('cards.gift') : t('cards.level', { n: g.level }))),
    table: el('div', 'table', row, el('div', 'others', g.rerolls > 0 ? again : null, stay, enough)),
  };
}
