/**
 * How steering is shown over the running game: the real stick that moves by itself, keys that go down, a mouse
 * or a gamepad. No hands: they look like somebody's. What they do in each moment comes from src/demo.ts. Nobody can touch it, and a screen reader
 * gets the words of the step instead.
 */
import { desk, type Moment } from '../demo';
import { USUAL_KEYS, keyName, type Act, type Keys } from '../keys';
import { el, icon } from './dom';
import type { Hand } from './steps';

const draw = (size: string, inside: string): string => `<svg viewBox="0 0 ${size}" aria-hidden="true">${inside}</svg>`;
/** The tip of the pointer is at 10, 10. */
const MOUSE = draw(
  '150 190',
  '<path d="M10 10l8 46 12-11 13 22 13-8-13-21 15-5z"/><path d="M66 118c0-26 15-42 36-42s36 16 36 42v26c0 24-14 38-36 38s-36-14-36-38z"/><path class="press" d="M102 76v42H66c0-26 15-42 36-42z"/><path class="line" d="M102 118h36"/>',
);
const PAD = draw(
  '220 150',
  '<path d="M62 18h96c30 0 42 26 50 62 7 32 4 56-14 56-20 0-26-32-46-32H72c-20 0-26 32-46 32-18 0-21-24-14-56 8-36 20-62 50-62z"/><circle class="line" cx="66" cy="62" r="25"/><circle class="line south" cx="150" cy="80" r="7"/><circle class="line north" cx="150" cy="44" r="7"/><circle class="line west" cx="132" cy="62" r="7"/><circle class="line" cx="168" cy="62" r="7"/><circle class="press knob" cx="66" cy="62" r="16"/>',
);
/** What is printed on the arrows, and the place of each key: the one that goes up stands above the others. */
const CROSS: readonly [Act, string, string][] = [['up', 'ArrowUp', '\u2191'], ['left', 'ArrowLeft', '\u2190'], ['down', 'ArrowDown', '\u2193'], ['right', 'ArrowRight', '\u2192']];

export interface Stick {
  active: boolean;
  ox: number;
  oy: number;
  x: number;
  y: number;
}

export class Acting {
  readonly el = el('div', 'acting');
  /** Drawn as the one of the player. */
  readonly stick: Stick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
  /** 0 to 1: how far the stick has come in. */
  here = 1;
  private by: Hand | null = null;
  private caps: { e: HTMLElement; act: Act; code: string }[] = [];
  private labels = '';

  constructor() {
    this.el.hidden = true;
    this.el.setAttribute('aria-hidden', 'true');
  }

  /** Whether the lower edge is taken: by the keys, and by the mouse too, which takes turns with them. */
  get low(): boolean {
    return !this.el.hidden && this.by !== null && desk(this.by);
  }

  /** Every frame. `held` tells which keys the player has down. */
  show(m: Moment | null, by: Hand, keys: Keys, held: (code: string) => boolean, room: { width: number; height: number; reach: number; left: boolean }): void {
    const { stick } = this;
    stick.active = false;
    if (this.el.hidden !== (m === null)) this.el.hidden = m === null;
    if (!m) return;
    this.build(by, keys);
    for (const { e, act, code } of this.caps) e.classList.toggle('pressed', m.key === act || held(code));
    if (by === 'keys') return;
    this.el.classList.toggle('down', m.down);
    const s = this.el.style;
    s.setProperty('--here', m.here.toFixed(3));
    s.setProperty('--x', m.x.toFixed(3));
    s.setProperty('--y', m.z.toFixed(3));
    if (by === 'pad') return;
    // Below the hole, or beside it on a screen that lies on its side, and clear of the buttons in the corner.
    const { width, height, reach, left } = room;
    const wide = width > height;
    const side = by === 'mouse' ? 0.5 : wide ? 0.72 : 0.5;
    stick.ox = width * (left ? 1 - side : side);
    stick.oy = height * (by === 'mouse' ? 0.72 : wide ? 0.52 : 0.69);
    stick.x = stick.ox + m.x * reach;
    stick.y = stick.oy + m.z * reach;
    // On the glass the stick comes and goes with the ring of the touch, so that is never seen without the knob.
    stick.active = by === 'touch' ? m.here > 0 : m.down;
    this.here = by === 'touch' ? m.here : 1;
    s.setProperty('--at', `${stick.x.toFixed(1)}px, ${stick.y.toFixed(1)}px`);
  }

  /**
   * One press after the other: a touch or the mouse on the real button, or the key or the button of a
   * gamepad that does the same. `now` in milliseconds, and `at` is the middle of the button.
   */
  press(now: number, by: Hand, act: Act, keys: Keys, held: (code: string) => boolean, at: { x: number; y: number }, calm: boolean): void {
    this.stick.active = false;
    if (this.el.hidden) this.el.hidden = false;
    // Two pictures with less movement: before, and while it is pressed.
    const every = calm ? 3600 : 1500;
    // Two presses each time, and as in demo.ts the keys come twice before the mouse.
    this.build(desk(by) ? (Math.floor(now / every / 2) % 3 === 2 ? 'mouse' : 'keys') : by, keys, act);
    const down = now % every > every * (calm ? 0.5 : 0.6);
    this.el.classList.toggle('down', down);
    for (const { e, code } of this.caps) e.classList.toggle('pressed', down || held(code));
    const s = this.el.style;
    s.setProperty('--here', '1');
    s.setProperty('--at', `${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px`);
  }

  private build(by: Hand, keys: Keys, press: Act | null = null): void {
    const labels = (press ? [press, keyName(keys[press])] : CROSS.map(([act]) => keyName(keys[act]))).join();
    if (by === this.by && labels === this.labels) return;
    this.by = by;
    this.labels = labels;
    this.caps = [];
    this.el.className = `acting by-${by}${press ? ` press-${press}` : ''}`;
    if (by !== 'keys') {
      this.el.replaceChildren(by === 'touch' ? el('i', 'touch') : icon(by === 'mouse' ? MOUSE : PAD, ''));
      return;
    }
    if (press) {
      // Space always gulps, whatever the player has chosen.
      const code = press === 'gulp' ? USUAL_KEYS.gulp : keys[press];
      const e = el('kbd', press === 'gulp' ? 'cap wide' : 'cap single', press === 'gulp' ? '' : keyName(code));
      this.caps.push({ e, act: press, code });
      this.el.replaceChildren(e);
      return;
    }
    const cross = (own: boolean): HTMLElement =>
      el(
        'div',
        'cross',
        ...CROSS.map(([act, arrow, sign]) => {
          const code = own ? keys[act] : arrow;
          const e = el('kbd', `cap to-${act}`, own ? keyName(code) : sign);
          this.caps.push({ e, act, code });
          return e;
        }),
      );
    this.el.replaceChildren(cross(true), cross(false));
  }
}
