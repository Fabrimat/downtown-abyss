/**
 * What lies over the picture for a building that can be entered: the ring while going in and while it gives way,
 * and inside the share that has gone and the way to go. Icons and digits only.
 */
import type { Game } from '../sim/game';
import { INSIDE } from '../sim/inside/numbers';
import { el } from './dom';

/** Screen position of a place, on the ground or above it. */
type Project = (x: number, y: number, z: number, out: { x: number; y: number }) => boolean;

/** Seconds after the fade in which the way is shown. */
const SHOWN = 1;
/** Metres in front of the hole where the arrow stands. */
const AHEAD = 5;

export class InsideHud {
  private readonly ring = el('div', 'inside-ring');
  private readonly share = el('div', 'inside-share');
  private readonly way = el('div', 'inside-way');
  private readonly fade = el('div', 'inside-fade');
  private readonly said = el('div', 'inside-said');
  readonly el = el('div', 'inside', this.ring, this.share, this.way, this.fade, this.said);
  private readonly spot = { x: 0, y: 0 };
  private stage = 0;

  constructor() {
    this.said.setAttribute('role', 'status');
    this.share.setAttribute('aria-hidden', 'true');
    this.ring.hidden = this.share.hidden = this.way.hidden = true;
  }

  /** Black at once, and out of it again: going in or coming out. */
  cut(): void {
    this.stage = 0;
    this.said.textContent = '';
    this.fade.style.animation = 'none';
    void this.fade.offsetWidth;
    this.fade.style.animation = `inside-fade ${INSIDE.fade}s ease-in forwards`;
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

    this.share.hidden = !room;
    this.way.hidden = !(room && me && room.time >= INSIDE.fade && room.time < INSIDE.fade + SHOWN && hall(me.x, 0, me.z - AHEAD, spot));
    if (!room) return;
    if (!this.way.hidden) this.way.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
    const text = `${Math.floor(room.share * 100)}%`;
    if (this.share.textContent !== text) this.share.textContent = text;
    // Read out when the office opens and at the end, not with every crate.
    const stage = room.weak ? 2 : room.open ? 1 : 0;
    if (stage > this.stage) this.said.textContent = text;
    this.stage = stage;
  }
}
