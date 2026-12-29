/** The Department during a run: the folder in the corner, and the case file it opens into. */
import { number, t } from '../lang';
import { CATEGORIES } from '../sim/archetypes';
import { BUILDINGS } from '../sim/department';
import type { Game } from '../sim/game';
import { BRANCHES } from '../sim/plan/offices';
import { caseStatus, type CaseStatus } from './casefile';
import { el, icon } from './dom';
import { Eye } from './eye';
import { CATEGORY_ICON, ICON, MAP_PATH, svg } from './icons';
import { lettering } from './lettering';
import { stampRow } from './parts';
import { PERMIT_ICON } from './permit-icons';

const path = (d: string): string => svg(`<path d="${d}"/>`);
const STEPS = [1, 2, 3, 4, 5] as const;
type Step = (typeof STEPS)[number];
/** Who comes with each stamp. */
const SIGNS: Readonly<Record<Step, string>> = { 1: path(MAP_PATH.mixer), 2: ICON.police, 3: path(MAP_PATH.heli), 4: ICON.minister, 5: PERMIT_ICON['cork']! };

const statusOf = (g: Game): CaseStatus => caseStatus(g.attention, g.attentionLevel, g.department.closed ? Infinity : g.crews.air.truce);

/** One exclamation mark for each step of alarm: louder is also longer, not only another colour. */
const alarmMarks = (alarm: number): HTMLElement => {
  const marks = el('span', 'case-marks', '!'.repeat(alarm));
  marks.setAttribute('aria-hidden', 'true');
  return marks;
};

/** The folder in the corner. While nobody is interested, it is only its tab. */
export class Folder {
  private readonly state = el('span', 'case-state');
  private readonly office = el('span', 'case-office');
  private readonly row = stampRow(STEPS.map((n) => SIGNS[n]));
  readonly eye = new Eye();
  readonly el = el('button', 'file', el('span', 'case-head', this.state, ' ', this.eye.el), el('span', 'case-body', this.office, this.row.el));
  private shown = '';
  private said = '';
  private near = -1;
  private game: Game | null = null;

  constructor() {
    this.el.type = 'button';
    // The name of the button says it all.
    this.row.el.setAttribute('aria-hidden', 'true');
  }

  /** The language has changed: everything has to be written again. */
  words(): void {
    this.shown = '';
    this.said = '';
    this.near = -1;
  }

  update(g: Game): void {
    if (g !== this.game) {
      this.game = g;
      this.row.fresh();
      this.near = -1;
    }
    const s = statusOf(g);
    const near = Math.round(s.near * 20);
    this.name(s);
    if (s.state === this.shown && near === this.near) return;
    if (s.state !== this.shown) {
      this.shown = s.state;
      const state = t(`casefile.${s.state}`);
      this.state.replaceChildren(state, alarmMarks(s.alarm));
      this.office.textContent = t('hud.department');
      this.el.dataset['alarm'] = String(s.alarm);
    }
    this.near = near;
    this.el.classList.toggle('slim', s.stamps === 0 && near === 0);
    this.row.set(s.stamps, near / 20, '');
  }

  /** The state of the case and of the eye, for whoever comes to the button. It is not called out. */
  private name(s: CaseStatus): void {
    const key = `${s.state} ${s.stamps} ${this.eye.who ?? ''}`;
    if (key === this.said) return;
    this.said = key;
    this.el.setAttribute('aria-label', `${t('hud.attention', { state: t(`casefile.${s.state}`), n: s.stamps })}. ${this.eye.words}`);
  }
}

type When = 'now' | 'next' | 'before';

/** What comes with a stamp in this run: it may be less than usual, once the Department has lost an office. */
function details(g: Game, n: Step): string {
  const { department } = g;
  // Without hunger the operation can end the run.
  if (n === 5 && g.crews.air.plugging) return t('casefile.step_5_plug');
  if (n === 2 && department.without('motorpool')) return t('casefile.step_2_few');
  if (n === 4 && department.without('motorpool')) return t('casefile.step_4_few');
  if (n === 3 && department.without('heliport')) return t('casefile.step_3_late');
  return t(`casefile.step_${n}_note`);
}

/** What a stamp brings, and what helps against it in a few words. The rest comes with a tap. */
function card(g: Game, n: Step, when: When): HTMLElement {
  const e = el(
    'details',
    `case-card ${when}`,
    el('summary', '', icon(SIGNS[n], 'icon case-sign'), el('div', '', el('span', 'case-when', t(`casefile.${when}`)), el('strong', '', t(`casefile.step_${n}`)), el('span', '', t(`casefile.step_${n}_do`))), icon(ICON.plus, 'icon case-more')),
    el('p', '', details(g, n)),
  );
  if (when === 'now') e.setAttribute('aria-current', 'true');
  return e;
}

/** What the Department has lost, and what that means. Nothing is said about places that are still there: they are for finding. */
function losses(g: Game): HTMLElement[] {
  const { department } = g;
  // Once nobody comes any more, it does not matter how many fewer they would be.
  const lines = BRANCHES.filter((b) => department.without(b)).map((b) => el('li', '', el('b', '', t(`casefile.lost_${b}`)), department.closed ? '' : ` ${t(`casefile.lost_${b}_note`)}`));
  const n = department.buildings;
  if (n > 0) lines.push(el('li', '', el('b', '', t('area.bureau')), ' ', t('casefile.lost_part', { n, all: BUILDINGS })));
  return lines.length > 0 ? [el('h4', '', t('casefile.losses')), el('ul', 'case-losses', ...lines)] : [];
}

/** The open file. `run` is the number on it. */
export function caseSheet(g: Game, run: number, shut: HTMLElement, resume: HTMLElement): HTMLElement {
  const s = statusOf(g);
  const stamps = stampRow(STEPS.map((n) => SIGNS[n]));
  stamps.set(s.stamps, s.near, t('casefile.stamps', { n: s.stamps }));
  const eaten = CATEGORIES.filter((c) => g.counts[c] > 0);
  const proof = el(
    'ul',
    'case-proof',
    ...eaten.map((c) => {
      const name = el('span', 'sr-only', t(`food.${c}`));
      return el('li', '', icon(CATEGORY_ICON[c]), name, el('b', '', number(g.counts[c])));
    }),
  );
  const cards = STEPS.filter((n) => n < s.stamps)
    .reverse()
    .map((n) => card(g, n, 'before'));
  const now = STEPS.find((n) => n === s.stamps);
  const next = STEPS.find((n) => n === s.stamps + 1);
  if (next && s.state !== 'closed') cards.unshift(card(g, next, 'next'));
  if (now) cards.unshift(card(g, now, 'now'));
  const state = el('h3', 'case-word', lettering(t(`casefile.${s.state}`)));
  const { truce } = g.crews.air;
  return el(
    'div',
    'case-folder',
    el('h2', 'case-tab', t('page.casefile')),
    el(
      'div',
      'case-page',
      el('div', 'case-top', el('p', '', t('casefile.number', { n: String(run).padStart(4, '0') })), shut),
      state,
      stamps.el,
      el('p', '', g.department.closed ? t('casefile.dissolved') : truce > 0 ? t('casefile.truce', { n: Math.ceil(truce) }) : t(s.stamps === 0 ? 'casefile.none' : 'casefile.open')),
      el('p', 'case-eye', icon(ICON.look), el('span', '', t('casefile.eye'))),
      eaten.length > 0 ? el('h4', '', t('casefile.proof')) : null,
      eaten.length > 0 ? proof : null,
      ...losses(g),
    ),
    el('div', 'case-cards', ...cards),
    resume,
  );
}
