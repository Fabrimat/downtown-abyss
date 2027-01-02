/**
 * What tells that the office of the boss is shut, open, and its desk eaten: the badge on the bar, the news under
 * it, the marker that leads to the next goal, the points on their way to the counter, and the badge over a
 * weakened building in the city. Symbols first, words second.
 */
import './inside-signs.css';
import { number, t } from '../lang';
import { INSIDE } from '../sim/inside/numbers';
import { el, icon } from './dom';
import { svg } from './icons';
import type { Mark } from './inside-pointer';

/** What the badge on the bar shows. */
export type Goal = 'lock' | 'near' | 'open' | 'done';

/** Share of the hall from which the lock wakes. */
const NEAR = 0.45;
/** Seconds the news stays: the opening of the office, and the desk. */
export const OPENED = 1.6;
export const EATEN = 2.8;

export const goalState = (share: number, open: boolean, weak: boolean): Goal => (weak ? 'done' : open ? 'open' : share >= NEAR ? 'near' : 'lock');

const LOCK = svg('<path class="shackle" d="M8 11V7.5a4 4 0 0 1 8 0V11"/><path class="solid" d="M5 11h14v10H5z"/><path class="hole" d="M12 14.5v3"/>');
const DESK = svg('<path class="solid" d="M2 11h20v3H2z"/><path d="M4.5 14v7M19.5 14v7M14 14v4h5.500M7 11V7.5M4.500 5.500h5l1 2h-7z"/>');
const TICK = svg('<path d="M4 12.5l5.5 5.500L20 6.500"/>');
const DOOR = svg('<path d="M12 3H4v18h8M9 12h12M17 8l4 4-4 4"/>');
const CRACK = svg('<path d="M5 21V4h14v17M3 21h18M13 4l-3 5 4 3-3 4 1 5"/>');

const SIGNS: Readonly<Record<Goal, string>> = { lock: LOCK, near: LOCK, open: DESK, done: TICK };

function again(e: HTMLElement, cls: string): void {
  e.classList.remove(cls);
  void e.offsetWidth;
  e.classList.add(cls);
}

export class Signs {
  /** On the track of the bar, at the mark. */
  readonly badge = el('span', 'goal-badge', icon(LOCK, 'goal-sign'));
  /** The part of the track that is still missing. */
  readonly missing = el('em', 'goal-missing');
  /** The score, shown when the points arrive. */
  readonly score = el('b', 'goal-score');
  private readonly news = el('div', 'goal-news');
  private readonly mark = el('div', 'goal-mark', el('i'), el('span', 'goal-disc'));
  private readonly fly = el('div', 'goal-fly');
  private readonly site = el('div', 'goal-site', icon(CRACK, 'goal-sign'));
  /** To be put over the picture, outside the bar. */
  readonly parts = [this.news, this.mark, this.fly, this.site];
  private state: Goal | null = null;
  private kind = '';

  constructor() {
    for (const e of this.parts) e.setAttribute('aria-hidden', 'true');
    this.news.hidden = this.mark.hidden = this.site.hidden = this.score.hidden = true;
  }

  /** As it is, told without any moment: this is also how a kept run looks. */
  show(share: number, open: boolean, weak: boolean): void {
    const state = goalState(share, open, weak);
    const left = state === 'lock' || state === 'near' ? Math.max(0, INSIDE.open - share) : 0;
    this.missing.style.left = `${share * 100}%`;
    this.missing.style.width = `${left * 100}%`;
    if (state === this.state) return;
    this.state = state;
    this.badge.dataset['goal'] = state;
    this.badge.firstElementChild!.innerHTML = SIGNS[state];
  }

  /** The lock bursts. */
  opened(): void {
    again(this.badge, 'burst');
    this.say(DESK, t('inside.open'), OPENED);
  }

  /** The desk is eaten: the points fly from the hole to the counter, and the next goal is told. */
  eaten(points: number, score: number, from: { x: number; y: number }, to: HTMLElement): void {
    again(this.badge, 'burst');
    this.say(CRACK, t('inside.weak'), EATEN);
    if (points > 0) {
      const box = to.getBoundingClientRect();
      const s = this.fly.style;
      s.setProperty('--x', `${from.x}px`);
      s.setProperty('--y', `${from.y}px`);
      s.setProperty('--tx', `${box.left + box.width / 2}px`);
      s.setProperty('--ty', `${box.top + box.height / 2}px`);
      this.fly.textContent = `+${number(points)}`;
      again(this.fly, 'go');
    }
    this.score.textContent = number(score);
    this.score.hidden = false;
    again(this.score, 'go');
  }

  private say(sign: string, text: string, seconds: number): void {
    this.news.replaceChildren(icon(sign, 'goal-sign'), el('b', '', text));
    this.news.style.setProperty('--long', `${seconds}s`);
    this.news.hidden = false;
    again(this.news, 'go');
  }

  /** Where the news at the bottom begins, while it is there. */
  newsTop(): number | undefined {
    return this.news.hidden ? undefined : this.news.offsetTop;
  }

  hush(): void {
    this.news.hidden = true;
  }

  /** The marker to the desk, or to the way out. Null takes it away. */
  point(mark: Mark | null, out: boolean): void {
    this.mark.hidden = !mark;
    if (!mark) return;
    const kind = out ? 'out' : 'desk';
    if (kind !== this.kind) {
      this.kind = kind;
      this.mark.dataset['to'] = kind;
      this.mark.lastElementChild!.innerHTML = out ? DOOR : DESK;
    }
    this.mark.classList.toggle('over', mark.over);
    this.mark.style.transform = `translate(${mark.x}px, ${mark.y}px)`;
    this.mark.style.setProperty('--a', `${mark.a}rad`);
  }

  /** The badge over a weakened building. Null takes it away. */
  weakened(at: { x: number; y: number } | null): void {
    this.site.hidden = !at;
    if (at) this.site.style.transform = `translate(${at.x}px, ${at.y}px)`;
  }

  /** Going in or coming out: nothing of a moment stays. */
  clear(): void {
    this.state = null;
    this.news.hidden = this.mark.hidden = this.score.hidden = true;
    this.badge.classList.remove('burst');
    this.fly.classList.remove('go');
  }
}
