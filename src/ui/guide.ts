/**
 * How a step of the tutorial looks: one slip among the news, and a ring around the part it is
 * about. What is explained and when is decided elsewhere.
 */
import { t } from '../lang';
import { el, icon, onPress, onTouch } from './dom';
import { ICON } from './icons';
import type { Passing } from './passing';
import { stage } from './scenes';
import type { StepId } from '../guide';

/** What a step is about. The first three are in the city, and whoever draws it has to say where. */
export type Pointer = 'hole' | 'threat' | 'place' | 'fits' | 'level' | 'fullness' | 'gulp' | 'map' | 'cards' | 'chain' | 'stamps' | 'permit';

export interface GuideNote {
  at: Pointer;
  /** One line, and a second one if it cannot be done without. */
  text: string;
  note?: string;
  /** The picture on the slip: what to do, or the key to press. */
  how: 'drag' | 'tap' | 'mouse' | 'look' | { key: string };
  /** The moving picture that takes the place of the small one, see scenes.ts. */
  scene?: StepId;
}

/** Milliseconds between two looks at where a part is: asking makes the browser lay out the page. */
const LOOK = 250;
/** Pixels between a part and its ring. */
const AIR = 7;

/** Called in every frame, and writes only what is new. */
const hide = (e: HTMLElement, away: boolean): void => {
  if (e.hidden !== away) e.hidden = away;
};

const shown = (how: GuideNote['how']): string => (typeof how === 'object' ? how.key : how);
const same = (a: GuideNote | null, b: GuideNote | null): boolean => a === b || (a !== null && b !== null && a.at === b.at && a.text === b.text && a.note === b.note && shown(a.how) === shown(b.how));

export class GuideSlip {
  readonly el = el('div', 'guide');
  /** Belongs over everything else of the play view. */
  readonly ring = el('div', 'guide-ring', el('i'), el('b', 'guide-way'));
  note: GuideNote | null = null;
  /** Lets it leave the column of the slips. */
  passing: Passing | null = null;
  private looked = 0;
  private readonly center = { x: 0, y: 0 };
  /** The way out. It stays there from step to step: a new one under the finger would miss the end of the tap. */
  private stop: HTMLElement | null = null;
  private skip: () => void = () => undefined;

  constructor(
    /** The part of the screen behind a name, or null if there is none right now. */
    private readonly find: (at: Pointer) => HTMLElement | null,
    private readonly live: HTMLElement,
  ) {
    this.el.hidden = this.ring.hidden = true;
    this.ring.setAttribute('aria-hidden', 'true');
  }

  private wayOut(cards: boolean): HTMLElement {
    const stop = el('button', 'guide-skip', icon(ICON.skip), el('span', '', t('hud.skip')));
    stop.type = 'button';
    // Above the cards it stays where it is, and a click that came late would take one of them.
    (cards ? onPress : onTouch)(stop, () => this.skip());
    return stop;
  }

  /** Shows a step. False if it is there already. */
  show(note: GuideNote | null, skip: () => void): boolean {
    if (same(note, this.note)) return false;
    const cards = note?.at === 'cards';
    const stay = note !== null && this.stop !== null && (this.note?.at === 'cards') === cards;
    // Every step is a slip of its own. Where the way out stays, only a copy of the last one leaves.
    if (!stay) this.away(true);
    this.note = note;
    this.looked = 0;
    this.ring.hidden = true;
    if (!note) {
      this.el.replaceChildren();
      this.stop = null;
      return true;
    }
    const film = note.scene ? stage(note.scene, document.documentElement.classList.contains('calm')) : null;
    const sign = film ?? (typeof note.how === 'object' ? el('kbd', 'guide-key', note.how.key) : icon({ drag: ICON.drag, tap: ICON.tap, mouse: ICON.mouse, look: ICON.look }[note.how]));
    sign.setAttribute('aria-hidden', 'true');
    const said = el('div', '', el('strong', '', note.text), note.note ? el('span', '', note.note) : null);
    this.skip = skip;
    if (stay) {
      this.turn(() => {
        this.el.children[0]!.replaceWith(sign);
        this.el.children[1]!.replaceWith(said);
        this.stop!.lastChild!.textContent = t('hud.skip');
        this.el.classList.toggle('filmed', film !== null);
      });
    } else {
      this.el.replaceChildren(sign, said, (this.stop = this.wayOut(cards)));
      this.el.classList.toggle('filmed', film !== null);
    }
    this.live.textContent = note.note ? t('hud.said', { title: note.text, note: note.note }) : note.text;
    return true;
  }

  private get column(): Passing | null {
    return this.el.parentElement?.classList.contains('notices') ? this.passing : null;
  }

  /** The last step leaves and this one comes in, without hiding the button that a finger may be on. */
  private turn(make: () => void): void {
    const passing = this.column;
    if (this.el.hidden || !passing) return make();
    passing.change(() => {
      passing.leave(this.el);
      make();
      // Lets it come in once more.
      this.el.style.animation = 'none';
      void this.el.offsetWidth;
      this.el.style.animation = '';
      passing.enter(this.el);
    });
  }

  /** Hides it or shows it. On the page with the cards it is not in the column, and nothing has to move. */
  private away(on: boolean): void {
    if (this.el.hidden === on) return;
    const passing = this.column;
    if (!passing) return void (this.el.hidden = on);
    passing.change(() => {
      if (on) passing.leave(this.el);
      else passing.enter(this.el);
      this.el.hidden = on;
    });
  }

  /** Every frame. `busy` while something more urgent is in its place. */
  update(now: number, busy: boolean): void {
    if (!this.note) return;
    this.away(busy && this.note.at !== 'cards');
    // A ring without its slip would only be a riddle.
    if (this.el.hidden) {
      hide(this.ring, true);
      this.looked = 0;
      return;
    }
    if (now - this.looked < LOOK) return;
    this.looked = now;
    const { at } = this.note;
    // Those are placed by at().
    if (at === 'hole' || at === 'threat' || at === 'place') return;
    const part = this.find(at);
    this.ring.hidden = !part;
    if (!part) return;
    const b = part.getBoundingClientRect();
    const o = this.ring.parentElement!.getBoundingClientRect();
    this.put(b.left - o.left - AIR, b.top - o.top - AIR, b.width + AIR * 2, b.height + AIR * 2, getComputedStyle(part).borderRadius === '50%');
  }

  /** Where the hole, the threat or the place is on the screen, and how large. Null if it is out of sight. */
  at(x: number | null, y = 0, r = 0): void {
    const at = this.note?.at;
    if (at !== 'hole' && at !== 'threat' && at !== 'place') return;
    hide(this.ring, x === null || Boolean(this.el.hidden));
    if (x !== null) this.put(x - r - AIR, y - r - AIR, (r + AIR) * 2, (r + AIR) * 2, true);
  }

  /** The middle of the part that the ring is around, or null without a ring. */
  get middle(): { x: number; y: number } | null {
    return this.ring.hidden ? null : this.center;
  }

  /** An arrow at the ring: where the hole is going, in radians, or null. */
  way(to: number | null): void {
    this.ring.classList.toggle('goes', to !== null);
    if (to === null) return;
    this.ring.style.setProperty('--way', `${to.toFixed(2)}rad`);
    this.ring.style.setProperty('--half', `calc(${this.ring.style.width || '0px'} / 2)`);
  }

  private put(x: number, y: number, w: number, h: number, round: boolean): void {
    this.center.x = x + w / 2;
    this.center.y = y + h / 2;
    const s = this.ring.style;
    s.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    s.width = `${w.toFixed(1)}px`;
    s.height = `${h.toFixed(1)}px`;
    this.ring.classList.toggle('about', round);
  }
}
