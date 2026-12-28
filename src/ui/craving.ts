/**
 * What the hole fancies right now: one thing nearby that counts more, see `gaze` in sim/organs.ts. A
 * tag with the factor floats above it, in front of whatever hides the thing. When it is not in the
 * picture, or lies under the papers, the tag waits at the side it is on, with an arrow.
 */
import { number } from '../lang';
import type { Game } from '../sim/game';
import { State, type Obj } from '../sim/world';
import { el, icon } from './dom';
import { seat } from './heard';
import { ICON } from './icons';

/** The place `up` metres above the ground at (x, z), in CSS pixels. */
export type Project = (x: number, z: number, out: { x: number; y: number }, up?: number) => boolean;

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Spot {
  x: number;
  y: number;
}
/** The size of a tag, with its point. */
export interface Size {
  w: number;
  h: number;
}

const GAP = 4;
/** Room for the arrow that goes round a tag at the edge. */
const ARROW = 14;

/** The first paper that this box would lie on. */
const under = (box: Rect, papers: readonly Rect[]): Rect | undefined =>
  papers.find((p) => box.left < p.right + GAP && box.right > p.left - GAP && box.top < p.bottom + GAP && box.bottom > p.top - GAP);

const inside = (b: Rect, w: number, h: number): boolean => b.left >= 0 && b.right <= w && b.top >= 0 && b.bottom <= h;

/** Where the point of the tag is above something with its foot and its top here. Null if there is no room for it. */
export function above(foot: Spot, top: number, { w: wide, h: high }: Size, w: number, h: number, papers: readonly Rect[]): Spot | null {
  const { x } = foot;
  let y = Math.max(top, high);
  // Down past whatever is in the way, but not below the thing it is about.
  for (let k = 0; k <= papers.length && y <= foot.y; k++) {
    const box = { left: x - wide / 2, right: x + wide / 2, top: y - high, bottom: y };
    if (!inside(box, w, h)) return null;
    const paper = under(box, papers);
    if (!paper) return { x, y };
    y = paper.bottom + GAP + high;
  }
  return null;
}

/** The middle of a tag for something out of sight: at the side it is on, as far out as the papers leave room. */
export function aside(dx: number, dz: number, { w: wide, h: high }: Size, w: number, h: number, papers: readonly Rect[]): Spot & { turn: number } {
  const s = seat(dx, dz, w, h);
  const half = { x: wide / 2 + ARROW, y: high / 2 + ARROW };
  let best: Spot = s;
  let least = Infinity;
  // The free place closest to that, towards the middle of the picture but never onto the hole.
  for (let k = 0; k <= 10; k++)
    for (let m = 0; m <= 10; m++) {
      const x = Math.min(w - half.x, Math.max(half.x, s.x + ((w / 2 - s.x) * k) / 10));
      const y = s.y + ((h / 2 - s.y) * m) / 10;
      const off = Math.hypot(x - s.x, y - s.y);
      if (off >= least || Math.hypot(x - w / 2, y - h / 2) < 50) continue;
      if (under({ left: x - half.x, right: x + half.x, top: y - half.y, bottom: y + half.y }, papers)) continue;
      least = off;
      best = { x, y };
    }
  return { ...best, turn: s.turn };
}

interface Tag {
  el: HTMLElement;
  factor: HTMLElement;
}

const tag = (): Tag => {
  const factor = el('b', '');
  return { el: el('div', 'craving', el('span', 'craving-tag', icon(ICON.eat), factor), el('i')), factor };
};

/** Milliseconds between two looks at the papers and at what it counts. */
const LOOK = 300;

export class Craving {
  /** Two of them, so that the old one can fade while the new one comes. */
  private readonly tags = [tag(), tag()] as const;
  readonly el = el('div', 'cravings', ...this.tags.map((k) => k.el));
  private now = 0;
  private of: Obj | null = null;
  private looked = -Infinity;
  private papers: Rect[] = [];
  private readonly size: Size = { w: 80, h: 42 };
  private readonly foot = { x: 0, y: 0 };
  private readonly top = { x: 0, y: 0 };

  /** `over` is what it may not lie on. */
  constructor(private readonly over: () => readonly Element[]) {
    // The card says what to do, and nobody can steer by a list of places.
    this.el.setAttribute('aria-hidden', 'true');
  }

  /** In every frame. */
  update(g: Game, now: number, w: number, h: number, project: Project): void {
    const { gaze } = g.organs;
    const o = gaze?.state === State.Still ? gaze : null;
    if (o !== this.of) {
      this.tags[this.now]!.el.classList.remove('on');
      this.of = o;
      this.looked = -Infinity;
      if (o) {
        this.now = 1 - this.now;
        this.tags[this.now]!.el.classList.add('on');
      }
    }
    if (!o) return;
    const { el: e } = this.tags[this.now]!;
    if (now - this.looked > LOOK) {
      this.looked = now;
      this.look(g, o);
    }
    const { foot, top, size, papers } = this;
    // No higher than what stands around the hole: the top of a tower is far outside.
    const seen = project(o.x, o.z, foot) && project(o.x, o.z, top, Math.min(o.y + o.arch.h * o.sy, g.hole.r * 2 + 6)) && foot.x > 0 && foot.x < w && foot.y > 0 && foot.y < h;
    const at = seen ? above(foot, top.y - 8, size, w, h, papers) : null;
    e.classList.toggle('far', at === null);
    if (at) {
      e.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      return;
    }
    const s = aside(o.x - g.hole.x, o.z - g.hole.z, size, w, h, papers);
    e.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    e.style.setProperty('--turn', `${s.turn.toFixed(2)}rad`);
  }

  /** What it counts, with everything else that is worn, and where the papers lie. */
  private look(g: Game, o: Obj): void {
    const { factor } = this.tags[this.now]!;
    const text = `x${number(Math.round(g.organs.worth(o) * 10) / 10)}`;
    if (factor.textContent !== text) factor.textContent = text;
    const { offsetWidth, offsetHeight } = factor.parentElement!;
    this.size.w = offsetWidth + 4;
    this.size.h = offsetHeight + 12;
    this.papers = this.over()
      .map((e) => e.getBoundingClientRect())
      .filter((b) => b.width > 0);
  }
}
