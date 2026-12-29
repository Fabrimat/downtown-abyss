/**
 * How slips of the play view leave, and how the others move up.
 *
 * Whoever shows a slip takes it away at once, as if there were no animation. What is seen leaving is
 * a copy that nobody can touch or hear, so nothing has to wait for it, and several can leave at once.
 * Only `translate` and `opacity` move, which costs the page no new layout while it lasts.
 */

/** Milliseconds for a slip that leaves, for the others that move, and until the next one comes in. */
const LEAVE = 240;
const FADE = 120;
const MOVE = 240;
const NEXT = 110;
/** After this long it is over in any case. A busy browser may never begin an animation, and then never says that it ended. */
const LIMIT = 1000;
/** Pixels that it slides on its way out. */
const SLIDE = 28;
const EASE = 'cubic-bezier(0.2, 0.9, 0.3, 1)';

/** Where something is seen now, also halfway through an animation. Null if it is not there. */
const seen = (e: HTMLElement): DOMRect | null => (e.getClientRects().length > 0 ? e.getBoundingClientRect() : null);
/** The play view is larger on a desk. Lengths in styles are from before that, those of a box from after it. */
const zoomOf = (e: HTMLElement): number => (e as { currentCSSZoom?: number }).currentCSSZoom || 1;

/** Does something once: when the animation ends, when it is cancelled, or when it should have ended long ago. */
const atEnd = (a: Animation, end: () => void): void => {
  const done = (): void => {
    clearTimeout(timer);
    a.onfinish = a.oncancel = null;
    end();
  };
  const late = (): void => {
    // Somebody has stopped it to look at it.
    if (a.playState === 'paused') {
      timer = setTimeout(late, LIMIT);
      return;
    }
    done();
    a.cancel();
  };
  let timer = setTimeout(late, LIMIT);
  a.onfinish = a.oncancel = done;
};

export class Passing {
  private readonly copies = new Map<HTMLElement, Animation>();
  private readonly moves = new Map<HTMLElement, Animation>();
  private busy = false;

  constructor(
    /** Everything in the column that can push something else or be pushed. */
    private readonly column: readonly HTMLElement[],
    private readonly calm: () => boolean,
    /** Can the column be seen at all? */
    private readonly open: () => boolean,
  ) {}

  /** Makes a change to the column. Whatever is somewhere else after it moves there. */
  change(make: () => void): void {
    // A change within a change is part of it.
    if (this.busy || this.calm() || !this.open()) return make();
    this.busy = true;
    const before = this.column.map(seen);
    try {
      make();
    } finally {
      this.busy = false;
    }
    for (const e of this.column) this.moves.get(e)?.cancel();
    const after = this.column.map(seen);
    this.column.forEach((e, i) => {
      const [a, b] = [before[i], after[i]];
      const d = a && b ? (a.top - b.top) / zoomOf(e) : 0;
      if (Math.abs(d) < 0.5) return;
      const move = e.animate([{ translate: `0 ${d.toFixed(1)}px` }, { translate: '0 0' }], { duration: MOVE, easing: EASE });
      this.moves.set(e, move);
      atEnd(move, () => {
        if (this.moves.get(e) === move) this.moves.delete(e);
      });
    });
  }

  /** To be called right before a slip goes: lets a copy of it leave, to the left or to the right. */
  leave(e: HTMLElement, way: -1 | 1 = -1): void {
    const at = this.open() && seen(e);
    // Behind something else, or already invisible because something matters more.
    if (!at || Number(getComputedStyle(e).opacity) === 0 || (e.parentElement && Number(getComputedStyle(e.parentElement).opacity) === 0)) return;
    const { width, display, transform } = getComputedStyle(e);
    const copy = e.cloneNode(true) as HTMLElement;
    copy.classList.add('leaving');
    copy.removeAttribute('role');
    copy.setAttribute('aria-hidden', 'true');
    copy.inert = true;
    Object.assign(copy.style, { display, width, transform });
    // What is shown in it can depend on the state that ends right now.
    [...e.children].forEach((c, i) => ((copy.children[i] as HTMLElement).style.display = getComputedStyle(c).display));
    // The slot is only as large as what is in it, so the copy stands beside it.
    const home = e.parentElement!.classList.contains('slot') ? e.parentElement!.parentElement! : e.parentElement!;
    home.append(copy);
    const from = copy.getBoundingClientRect();
    const zoom = zoomOf(copy);
    copy.style.left = `${((at.left - from.left) / zoom).toFixed(1)}px`;
    copy.style.top = `${((at.top - from.top) / zoom).toFixed(1)}px`;
    const calm = this.calm();
    const out = copy.animate(calm ? [{ opacity: 1 }, { opacity: 0 }] : [{ opacity: 1, translate: '0 0' }, { opacity: 0, translate: `${way * SLIDE}px 0` }], { duration: calm ? FADE : LEAVE, easing: calm ? 'linear' : 'ease-in', fill: 'forwards' });
    this.copies.set(copy, out);
    atEnd(out, () => {
      this.copies.delete(copy);
      copy.remove();
    });
  }

  /** To be called before a slip comes in: it gives one that is leaving a moment. */
  enter(e: HTMLElement): void {
    e.style.animationDelay = this.copies.size > 0 ? `${NEXT}ms` : '';
  }

  /** Nothing leaves any more, everything is in its place. */
  clear(): void {
    for (const copy of this.copies.keys()) copy.remove();
    for (const a of [...this.copies.values(), ...this.moves.values()]) a.cancel();
  }
}
