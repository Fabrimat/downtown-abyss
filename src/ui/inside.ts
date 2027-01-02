/**
 * What lies over the picture for a building that can be entered: the ring while going in and while it gives way,
 * and inside the bar with the share that has gone, the task, the points and the way to go.
 */
import { t } from '../lang';
import type { Game } from '../sim/game';
import { INSIDE } from '../sim/inside/numbers';
import type { Room, Visitor } from '../sim/inside/room';
import { el } from './dom';
import { goalOf, nearestArea, open } from './inside-guide';
import { place } from './inside-pointer';
import { EATEN, OPENED, Signs } from './inside-signs';

/** Screen position of a place, on the ground or above it. */
type Project = (x: number, y: number, z: number, out: { x: number; y: number }) => boolean;

/** Seconds after the fade in which the way is shown. */
const SHOWN = 1;
/** Metres in front of the hole where the arrow stands. */
const AHEAD = 5;
/** Seconds with nothing to eat in sight until the arrow comes, and between two looks. */
const LOST = 1;
const LOOK = 0.2;
/** Metres within which a thing counts as near, also when it is not in the picture. */
const NEAR = 8;
/** Milliseconds between two stickers of points: in there the share is what counts. */
const RARELY = 5000;
/** Metres above the goal that its marker keeps clear of, and above a weakened building for its badge. */
const HEAD = 2.5;
const ROOF = 9;

export class InsideHud {
  private readonly ring = el('div', 'inside-ring');
  private readonly share = el('b', 'inside-share');
  private readonly fill = el('i');
  private readonly task = el('div', 'inside-task');
  private readonly signs = new Signs();
  private readonly bar = el('div', 'inside-bar', this.share, el('div', 'inside-track', this.fill, this.signs.missing, el('s'), this.signs.badge), this.task, this.signs.score);
  private readonly gained = el('div', 'inside-gain');
  private readonly way = el('div', 'inside-way');
  private readonly arrow = el('div', 'arrow inside-arrow', el('i'));
  private readonly fade = el('div', 'inside-fade');
  private readonly said = el('div', 'inside-said');
  readonly el = el('div', 'inside', this.ring, this.bar, this.gained, this.way, this.arrow, this.fade, this.said, ...this.signs.parts);
  private readonly spot = { x: 0, y: 0 };
  private readonly aim = { x: 0, y: 0 };
  private stage = 0;
  private written = '';
  private next = 0;
  /** Seconds of the room: when there was last something to do in sight, and when that was last looked for. */
  private seen = 0;
  private looked = 0;
  private to: { x: number; z: number } | null = null;
  /** Seconds of the room until which the news is told, and the marker waits. */
  private until = 0;
  /** What was last taken, and what has just happened to the office: both are told at the next picture. */
  private taken = 0;
  private news: 'opened' | 'eaten' | null = null;

  constructor() {
    this.said.setAttribute('role', 'status');
    this.bar.setAttribute('aria-hidden', 'true');
    this.gained.setAttribute('aria-hidden', 'true');
    this.arrow.setAttribute('aria-hidden', 'true');
    this.fill.parentElement!.style.setProperty('--mark', `${INSIDE.open * 100}%`);
    this.ring.hidden = this.bar.hidden = this.way.hidden = true;
  }

  /** Black at once, and out of it again: going in or coming out. */
  cut(): void {
    this.stage = this.seen = this.looked = this.next = this.until = this.taken = 0;
    this.news = null;
    this.signs.clear();
    this.to = null;
    this.written = this.said.textContent = '';
    this.gained.classList.remove('go', 'all');
    this.arrow.classList.remove('on');
    this.bar.classList.remove('hit');
    this.fade.style.animation = 'none';
    void this.fade.offsetWidth;
    this.fade.style.animation = `inside-fade ${INSIDE.fade}s ease-in forwards`;
  }

  /** What has just been taken in there. */
  gain(points: number): void {
    this.taken = points;
    const now = performance.now();
    if (points <= 0 || now < this.next) return;
    this.next = now + RARELY;
    this.stick(`+${points}`, false);
  }

  /** The office of the boss has just opened, or its desk has just gone. Never called for a kept run. */
  moment(what: 'opened' | 'eaten'): void {
    this.news = what;
    // The points of the desk have their own way to the counter.
    if (what === 'eaten') this.gained.classList.remove('go');
  }

  /** The hall has been emptied. */
  all(): void {
    // A desk that went with the last scraps has no points of its own to send to the counter.
    this.taken = 0;
    this.stick(t('inside.all'), true);
  }

  private stick(text: string, all: boolean): void {
    this.gained.textContent = text;
    this.gained.classList.remove('go', 'all');
    void this.gained.offsetWidth;
    this.gained.classList.toggle('all', all);
    this.gained.classList.add('go');
  }

  /** The sprayer has got the hole: the counter shows it. */
  hit(): void {
    this.bar.classList.remove('hit');
    void this.bar.offsetWidth;
    this.bar.classList.add('hit');
  }

  /** `city` and `hall` say where a place of each is on the screen. */
  update(game: Game, city: Project, hall: Project): void {
    const { room, me, ring } = game.insides;
    this.el.parentElement?.classList.toggle('within', !!room);
    const { spot } = this;

    this.ring.hidden = !(ring && city(ring.x, 0, ring.z, spot));
    if (ring && !this.ring.hidden) {
      this.ring.classList.toggle('fall', ring.kind === 'fall');
      this.ring.style.setProperty('--t', ring.t.toFixed(3));
      this.ring.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    }

    this.bar.hidden = !room;
    this.outside(game, city);
    this.way.hidden = !(room && me && room.time >= INSIDE.fade && room.time < INSIDE.fade + SHOWN && hall(me.x, 0, me.z - AHEAD, spot));
    if (!room || !me) {
      this.arrow.classList.remove('on');
      this.gained.classList.remove('go');
      this.signs.point(null, false);
      this.signs.hush();
      return;
    }
    // The arrows keep under the bar, however high the letters make it.
    const bar = this.bar.offsetTop + this.bar.offsetHeight;
    const under = bar + 34;
    // With a goal there is a marker that stays, and the way up the hall is not needed.
    if (room.open) this.way.hidden = true;
    if (!this.way.hidden) spot.y = Math.max(spot.y, under);
    if (!this.way.hidden) this.way.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    if (hall(me.x, 0, me.z, spot)) this.gained.style.translate = `${spot.x}px ${spot.y}px`;

    // Read out when the office opens and at the end, not with every crate.
    const stage = room.share >= 1 ? 3 : room.weak ? 2 : room.open ? 1 : 0;
    const percent = Math.floor(room.share * 100);
    const share = t('inside.destroyed', { n: percent });
    const task = t(room.weak ? 'inside.weak' : room.open ? 'inside.swallow' : 'inside.wreck');
    const written = `${share} ${task}`;
    if (written !== this.written) {
      this.written = written;
      this.share.textContent = share;
      this.task.textContent = task;
      this.fill.style.width = `${percent}%`;
      this.bar.classList.toggle('open', room.open);
    }
    if (stage > this.stage) this.said.textContent = stage === 3 ? `${t('inside.all')}. ${task}` : `${share}. ${stage === 2 ? task : t('inside.open')}`;
    this.stage = stage;
    this.signs.show(room.share, room.open, room.weak);
    this.tell(game, room, me, hall);
    this.guide(room, me, hall, under);
    this.lead(room, me, hall, bar);
  }

  /** The moment that is due, and the end of its news. */
  private tell(game: Game, room: Room, me: Visitor, hall: Project): void {
    if (this.news) {
      this.until = room.time + (this.news === 'opened' ? OPENED : EATEN);
      if (this.news === 'opened') this.signs.opened();
      else {
        const from = hall(me.x, 0, me.z, this.aim) ? this.aim : { x: 0, y: 0 };
        this.signs.eaten(this.taken, game.score, from, this.share);
      }
      this.news = null;
    } else if (room.time >= this.until) this.signs.hush();
  }

  /** The marker to the desk, and once it is eaten to the door. */
  private lead(room: Room, me: Visitor, hall: Project, bar: number): void {
    const goal = goalOf(room);
    const root = this.el.parentElement;
    const { aim, spot } = this;
    // While the lock bursts the news has the picture to itself. The way out is told at once.
    if (!goal || !root || (!room.weak && room.time < this.until) || !hall(me.x, 0, me.z, spot)) {
      this.signs.point(null, room.weak);
      return;
    }
    const hole = { x: spot.x, y: spot.y };
    const wide = hall(me.x + me.r, 0, me.z, spot) ? Math.abs(spot.x - hole.x) : 0;
    const head = { x: 0, y: 0 };
    const seen = hall(goal.x, 0, goal.z, aim);
    hall(goal.x, HEAD, goal.z, head);
    const b = root.querySelector('.gulp')?.getBoundingClientRect();
    const button = b?.width ? { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom } : undefined;
    const frame = { w: root.clientWidth, h: root.clientHeight, top: bar, news: this.signs.newsTop(), button };
    this.signs.point(place(frame, aim, head, seen, Math.atan2(goal.z - me.z, goal.x - me.x), hole, wide), room.weak);
  }

  /** In the city a weakened building wears a badge, so that it is told from all the others. */
  private outside(game: Game, city: Project): void {
    const at = game.insides.room ? null : game.insides.weakSite();
    const root = this.el.parentElement;
    const { spot } = this;
    const shown = !!at && !!root && city(at.x, 0, at.z, spot) && spot.x > 0 && spot.x < root.clientWidth && spot.y > 0 && spot.y < root.clientHeight;
    // Over the roof, and never out of the picture while the building is in it.
    if (shown && city(at.x, ROOF, at.z, spot)) spot.y = Math.max(spot.y, 50);
    this.signs.weakened(shown ? spot : null);
  }

  /** The arrow at the edge: only after a while with nothing to do in sight, and never more than one. */
  private guide(room: Room, me: Visitor, hall: Project, under: number): void {
    const { aim, spot } = this;
    const root = this.el.parentElement;
    const w = root?.clientWidth ?? 0;
    const h = root?.clientHeight ?? 0;
    const shows = (x: number, z: number): boolean => hall(x, 0, z, aim) && aim.x > 0 && aim.x < w && aim.y > 0 && aim.y < h;
    if (room.time - this.looked >= LOOK || room.time < this.looked) {
      this.looked = room.time;
      const busy = room.interior.floors[me.floor]!.things.some((th, i) => open(room, i, th) && (Math.hypot(th.x - me.x, th.z - me.z) < NEAR || shows(th.x, th.z)));
      if (busy) this.seen = room.time;
      this.to = !goalOf(room) && room.time - this.seen >= LOST ? nearestArea(room, me) : null;
    }
    const to = goalOf(room) ? null : this.to;
    this.arrow.classList.toggle('on', !!to && !!this.way.hidden);
    if (!to || !hall(me.x, 0, me.z, spot)) return;
    // North is up in there, so the way on the ground is the way on the screen.
    const a = Math.atan2(to.z - me.z, to.x - me.x);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    // From the hole as far as the edge, or the bar.
    const across = cos > 0 ? w - 40 - spot.x : spot.x - 40;
    const along = sin > 0 ? h - 60 - spot.y : spot.y - under;
    const k = Math.max(0, Math.min(across / Math.abs(cos), along / Math.abs(sin)));
    this.arrow.style.transform = `translate(${spot.x + cos * k}px, ${spot.y + sin * k}px) rotate(${a}rad)`;
  }
}
