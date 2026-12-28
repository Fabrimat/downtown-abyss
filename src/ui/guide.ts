/**
 * How a step of the tutorial looks: one slip among the news, and a ring around the part it is
 * about. What is explained and when is decided elsewhere.
 */
import { t } from '../lang';
import { el, icon, onPress, onTouch } from './dom';
import { ICON } from './icons';

/** What a step is about. The first three are in the city, and whoever draws it has to say where. */
export type Pointer = 'hole' | 'threat' | 'place' | 'fits' | 'level' | 'fullness' | 'gulp' | 'map' | 'cards' | 'chain' | 'stamps' | 'permit';

export interface GuideNote {
  at: Pointer;
  /** One line, and a second one if it cannot be done without. */
  text: string;
  note?: string;
  /** The picture on the slip: what the hand does, or the key to press. */
  how: 'drag' | 'tap' | 'mouse' | 'look' | { key: string };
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
  readonly ring = el('div', 'guide-ring', el('i'));
  note: GuideNote | null = null;
  private looked = 0;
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
    const stop = el('button', 'guide-skip', t('hud.skip'));
    stop.type = 'button';
    // Above the cards it stays where it is, and a click that came late would take one of them.
    (cards ? onPress : onTouch)(stop, () => this.skip());
    return stop;
  }

  /** Shows a step. False if it is there already. */
  show(note: GuideNote | null, skip: () => void): boolean {
    if (same(note, this.note)) return false;
    const cards = note?.at === 'cards';
    const stay = this.stop !== null && (this.note?.at === 'cards') === cards;
    this.note = note;
    this.looked = 0;
    this.ring.hidden = true;
    if (!note) {
      this.el.hidden = true;
      this.el.replaceChildren();
      this.stop = null;
      return true;
    }
    const sign = typeof note.how === 'object' ? el('kbd', 'guide-key', note.how.key) : icon({ drag: ICON.drag, tap: ICON.tap, mouse: ICON.mouse, look: ICON.look }[note.how]);
    sign.setAttribute('aria-hidden', 'true');
    const said = el('div', '', el('strong', '', note.text), note.note ? el('span', '', note.note) : null);
    this.skip = skip;
    if (stay) {
      this.el.children[0]!.replaceWith(sign);
      this.el.children[1]!.replaceWith(said);
      this.stop!.textContent = t('hud.skip');
    } else this.el.replaceChildren(sign, said, (this.stop = this.wayOut(cards)));
    this.live.textContent = note.note ? t('hud.said', { title: note.text, note: note.note }) : note.text;
    return true;
  }

  /** Every frame. `busy` while something more urgent is in its place. */
  update(now: number, busy: boolean): void {
    if (!this.note) return;
    hide(this.el, busy && this.note.at !== 'cards');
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

  private put(x: number, y: number, w: number, h: number, round: boolean): void {
    const s = this.ring.style;
    s.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    s.width = `${w.toFixed(1)}px`;
    s.height = `${h.toFixed(1)}px`;
    this.ring.classList.toggle('about', round);
  }
}
