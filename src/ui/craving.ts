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

/** Half of the tag and a little room, and what the receipt, the folder and the buttons take from the corners. */
const EDGE = 44;
const HEAD = { w: 250, h: 150 };
const FOOT = { w: 250, h: 150 };
const HANDS = { w: 130, h: 230 };

/** Where the tag stands above something with its foot and its top here, or null if only an arrow can show it. */
export function above(foot: { x: number; y: number }, top: number, w: number, h: number): { x: number; y: number } | null {
  const { x } = foot;
  if (x < EDGE || x > w - EDGE || foot.y < EDGE || foot.y > h - 20) return null;
  const ceiling = x < HEAD.w + EDGE ? HEAD.h + EDGE : x > w - 2 * EDGE - 20 ? 2 * EDGE + 20 : EDGE;
  const y = Math.max(top, ceiling);
  // It would stand below the thing it is about.
  if (y > foot.y) return null;
  const floor = Math.max(x < FOOT.w + EDGE ? FOOT.h : 0, x > w - HANDS.w - EDGE ? HANDS.h : 0);
  return y > h - floor ? null : { x, y };
}

interface Tag {
  el: HTMLElement;
  factor: HTMLElement;
}

const tag = (): Tag => {
  const factor = el('b', '');
  return { el: el('div', 'craving', el('span', 'craving-tag', icon(ICON.eat), factor), el('i')), factor };
};

export class Craving {
  /** Two of them, so that the old one can fade while the new one comes. */
  private readonly tags = [tag(), tag()] as const;
  readonly el = el('div', 'cravings', ...this.tags.map((k) => k.el));
  private now = 0;
  private of: Obj | null = null;
  private readonly foot = { x: 0, y: 0 };
  private readonly top = { x: 0, y: 0 };

  constructor() {
    // The card says what to do, and nobody can steer by a list of places.
    this.el.setAttribute('aria-hidden', 'true');
  }

  /** In every frame. */
  update(g: Game, w: number, h: number, project: Project): void {
    const { gaze } = g.organs;
    const o = gaze?.state === State.Still ? gaze : null;
    if (o !== this.of) {
      this.tags[this.now]!.el.classList.remove('on');
      this.of = o;
      if (!o) return;
      this.now = 1 - this.now;
      const { el: e, factor } = this.tags[this.now]!;
      factor.textContent = `x${number(g.organs.craving)}`;
      e.classList.add('on');
    }
    if (!o) return;
    const { el: e } = this.tags[this.now]!;
    const { foot, top } = this;
    // No higher than what stands around the hole: the top of a tower is far outside.
    const seen = project(o.x, o.z, foot) && project(o.x, o.z, top, Math.min(o.y + o.arch.h * o.sy, g.hole.r * 2 + 6));
    const at = seen ? above(foot, top.y - 8, w, h) : null;
    e.classList.toggle('far', at === null);
    if (at) {
      e.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
      return;
    }
    const s = seat(o.x - g.hole.x, o.z - g.hole.z, w - 40, h);
    e.style.transform = `translate(${(s.x + 20).toFixed(1)}px, ${s.y.toFixed(1)}px)`;
    e.style.setProperty('--turn', `${s.turn.toFixed(2)}rad`);
  }
}
