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

export class InsideHud {
  private readonly ring = el('div', 'inside-ring');
  private readonly share = el('b', 'inside-share');
  private readonly fill = el('i');
  private readonly task = el('div', 'inside-task');
  private readonly bar = el('div', 'inside-bar', this.share, el('div', 'inside-track', this.fill, el('s')), this.task);
  private readonly gained = el('div', 'inside-gain');
  private readonly way = el('div', 'inside-way');
  private readonly arrow = el('div', 'arrow inside-arrow', el('i'));
  private readonly fade = el('div', 'inside-fade');
  private readonly said = el('div', 'inside-said');
  readonly el = el('div', 'inside', this.ring, this.bar, this.gained, this.way, this.arrow, this.fade, this.said);
  private readonly spot = { x: 0, y: 0 };
  private readonly aim = { x: 0, y: 0 };
  private stage = 0;
  private written = '';
  private next = 0;
  /** Seconds of the room: when there was last something to do in sight, and when that was last looked for. */
  private seen = 0;
  private looked = 0;
  private eaten = 0;
  private to: { x: number; z: number } | null = null;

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
    this.stage = this.seen = this.looked = this.eaten = this.next = 0;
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
    const now = performance.now();
    if (points <= 0 || now < this.next) return;
    this.next = now + RARELY;
    this.stick(`+${points}`, false);
  }

  /** The hall has been emptied. */
  all(): void {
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
    this.way.hidden = !(room && me && room.time >= INSIDE.fade && room.time < INSIDE.fade + SHOWN && hall(me.x, 0, me.z - AHEAD, spot));
    if (!room || !me) {
      this.arrow.classList.remove('on');
      this.gained.classList.remove('go');
      return;
    }
    // The arrows keep under the bar, however high the letters make it.
    const under = this.bar.offsetTop + this.bar.offsetHeight + 34;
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
    this.guide(room, me, hall, under);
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
      const goal = goalOf(room);
      // With a goal it is the goal that has to be in sight, or the eating has to go on.
      const busy = goal
        ? room.share > this.eaten || shows(goal.x, goal.z)
        : room.interior.floors[me.floor]!.things.some((th, i) => open(room, i, th) && (Math.hypot(th.x - me.x, th.z - me.z) < NEAR || shows(th.x, th.z)));
      this.eaten = room.share;
      if (busy) this.seen = room.time;
      this.to = room.time - this.seen >= LOST ? (goal ?? nearestArea(room, me)) : null;
    }
    const { to } = this;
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
