/**
 * The eye on the folder of the Department: open while somebody sees the hole, closed while nobody
 * does. Who it is stands beside it, and marks at the rim of the hole point to them. Who counts is
 * decided in sim/watch.ts, from the rules of the game. In here it only gets calm.
 */
import { t } from '../lang';
import type { Game } from '../sim/game';
import { WATCHERS, watchers, type Watcher, type Who } from '../sim/watch';
import { el, icon } from './dom';
import { SIGN } from './heard';
import { CATEGORY_ICON, ICON } from './icons';

/** Seconds somebody has to look before the eye opens, and to look away before it closes. */
export const OPENS = 0.3;
export const CLOSES = 0.9;
/** Seconds between two looks around, and between two sounds. */
const LOOK = 0.1;
const REST = 8;
/** Most marks at the same time. */
export const MARKS = 3;

/** In a street full of people the eye opens all the time: it is only heard for whoever hunts the hole. */
const hunts = (who: Who | null): boolean => who !== null && who !== 'passer' && who !== 'driver';

/** What the eye shows. A short glance does not count, and neither does a short glance away. */
export class Lookout {
  /** The most dangerous one that sees the hole, or nobody. */
  who: Who | null = null;
  /** Those to point at, the most dangerous first. */
  marks: readonly Watcher[] = [];
  private readonly since = new Map<Who, number>();
  private readonly last = new Map<Who, number>();
  private readonly shown = new Set<Who>();
  private rung = -Infinity;

  /** Tells whether somebody of the Department has just begun to look, after it was quiet for a while. `now` is in seconds. */
  look(now: number, seen: readonly Watcher[]): boolean {
    for (const who of WATCHERS) {
      if (seen.some((w) => w.who === who)) {
        if (!this.since.has(who)) this.since.set(who, now);
        this.last.set(who, now);
        if (now - this.since.get(who)! >= OPENS) this.shown.add(who);
      } else {
        this.since.delete(who);
        if (now - (this.last.get(who) ?? -Infinity) >= CLOSES) this.shown.delete(who);
      }
    }
    const before = this.who;
    this.who = WATCHERS.find((w) => this.shown.has(w)) ?? null;
    // Nobody is pointed at who does not look any more.
    this.marks = seen.filter((w) => this.shown.has(w.who)).slice(0, MARKS);
    if (hunts(before) || !hunts(this.who)) return false;
    const rings = now - this.rung >= REST;
    if (rings) this.rung = now;
    return rings;
  }
}

type Project = (x: number, z: number, out: { x: number; y: number }) => boolean;

export class Eye {
  /** On the folder. */
  readonly el = el('span', 'watch', icon(ICON.unseen, 'icon watch-eye'), el('span', 'watch-who'));
  /** Around the hole, for the eye only: the button of the folder has the words. */
  readonly ring = el('div', 'gazes', ...Array.from({ length: MARKS }, () => el('i')));
  private lookout = new Lookout();
  private game: Game | null = null;
  private next = 0;
  private shown: Who | null = null;
  private readonly a = { x: 0, y: 0 };
  private readonly b = { x: 0, y: 0 };

  constructor() {
    this.el.setAttribute('aria-hidden', 'true');
    this.ring.setAttribute('aria-hidden', 'true');
  }

  /** What a screen reader says about it. */
  get words(): string {
    return t(`eye.${this.shown ?? 'nobody'}`);
  }

  get who(): Who | null {
    return this.shown;
  }

  /** In every frame. Tells whether it is to be heard. */
  update(g: Game, now: number, project: Project): boolean {
    if (g !== this.game) {
      this.game = g;
      this.lookout = new Lookout();
      this.next = 0;
    }
    let opened = false;
    if (now >= this.next) {
      this.next = now + LOOK;
      opened = this.lookout.look(now, watchers(g));
      this.draw(this.lookout.who);
    }
    this.point(g, project);
    return opened;
  }

  private draw(who: Who | null): void {
    if (who === this.shown) return;
    const [sign, name] = [this.el.firstChild as HTMLElement, this.el.lastChild as HTMLElement];
    if (!who || !this.shown) sign.replaceWith(icon(who ? ICON.look : ICON.unseen, 'icon watch-eye'));
    name.replaceChildren(...(who ? [icon(who === 'driver' ? CATEGORY_ICON.vehicles : who === 'passer' ? CATEGORY_ICON.people : SIGN[who === 'patrol' ? 'siren' : who])] : []));
    this.el.classList.toggle('open', who !== null);
    this.shown = who;
  }

  /** The marks lie on the ground around the rim, so they turn with the picture. */
  private point(g: Game, project: Project): void {
    const { x, z, r } = g.hole;
    const { marks } = this.lookout;
    const { a, b } = this;
    [...this.ring.children].forEach((mark, k) => {
      const w = marks[k];
      mark.classList.toggle('on', w !== undefined);
      if (!w) return;
      const way = Math.atan2(w.z - z, w.x - x);
      const [cos, sin] = [Math.cos(way), Math.sin(way)];
      project(x + cos * r * 1.18, z + sin * r * 1.18, a);
      project(x + cos * r * 2.18, z + sin * r * 2.18, b);
      (mark as HTMLElement).style.transform = `translate(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px) rotate(${Math.atan2(b.y - a.y, b.x - a.x).toFixed(3)}rad)`;
    });
  }
}
