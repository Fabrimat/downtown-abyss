/**
 * A gamepad. It steers and gulps by itself, and does everything else through the keys that do the
 * same. On pages it moves the focus.
 */
import { clamp } from './core/math';
import type { Keys } from './keys';

/** Buttons of the standard layout, by their place. */
const SOUTH = 0;
const EAST = 1;
const WEST = 2;
const NORTH = 3;
const SHOULDER_LEFT = 4;
const SHOULDER_RIGHT = 5;
const TRIGGERS = [6, 7];
const START = 9;
const CROSS = { up: 12, down: 13, left: 14, right: 15 };
const DEAD = 0.22;
/** Seconds until a direction that is held goes on, and then between the steps. */
const FIRST = 0.4;
const NEXT = 0.14;

const key = (code: string): void => {
  const at = document.activeElement ?? document.body;
  for (const type of ['keydown', 'keyup']) at.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }));
};

/** Moves the focus, or the slider or choice that has it. */
function walk(page: Element, dx: number, dy: number): void {
  const at = document.activeElement;
  if (dx !== 0 && at instanceof HTMLInputElement && at.type === 'range') {
    if (dx > 0) at.stepUp();
    else at.stepDown();
    at.dispatchEvent(new Event('input', { bubbles: true }));
    return;
  }
  const all = [...page.querySelectorAll<HTMLElement>('a[href], button, input, textarea, summary')].filter((e) => e.getClientRects().length > 0 && !e.closest('[inert]') && !e.matches(':disabled'));
  const from = all.indexOf(at as HTMLElement);
  // A first step does not go to a link, which would lead out of the game.
  const to = from < 0 ? (all.find((e) => !e.matches('a')) ?? all[0]) : all[(from + (dx + dy > 0 ? 1 : all.length - 1)) % all.length];
  to?.focus({ preventScroll: true });
  to?.scrollIntoView({ block: 'nearest' });
}

export class Pad {
  x = 0;
  z = 0;
  private was: boolean[] = [];
  /** The direction that stays, where nobody has to hold it. */
  private readonly kept = { x: 0, z: 0 };
  /** Seconds until the next step, or null when no direction is held. */
  private wait: number | null = null;

  constructor(
    private readonly keys: () => Keys,
    private readonly gulp: () => void,
    private readonly stays: () => boolean,
  ) {}

  /** Once per frame. `page` is what lies over the city. */
  poll(dt: number, where: 'play' | 'map' | 'page' | 'tour', page: Element): void {
    this.x = this.z = 0;
    // Old browsers know none, and some pages may not have any.
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard');
    if (!pad) {
      this.kept.x = this.kept.z = 0;
      return;
    }
    const now = pad.buttons.map((b) => b.pressed);
    const { was } = this;
    this.was = now;
    const fresh = (k: number): boolean => now[k] === true && !was[k];
    const [ax = 0, az = 0] = pad.axes;
    const size = Math.hypot(ax, az);
    const push = size < DEAD ? 0 : Math.min(1, (size - DEAD) / (0.9 - DEAD)) / size;
    this.x = clamp(ax * push + (now[CROSS.right] ? 1 : 0) - (now[CROSS.left] ? 1 : 0), -1, 1);
    this.z = clamp(az * push + (now[CROSS.down] ? 1 : 0) - (now[CROSS.up] ? 1 : 0), -1, 1);
    const keys = this.keys();
    if (where !== 'play' || !this.stays() || fresh(EAST)) this.kept.x = this.kept.z = 0;
    if (where === 'play') {
      if (this.stays()) {
        if (this.x !== 0 || this.z !== 0) Object.assign(this.kept, { x: this.x, z: this.z });
        else Object.assign(this, this.kept);
      }
      if ([SOUTH, SHOULDER_RIGHT, ...TRIGGERS].some(fresh)) this.gulp();
      if (fresh(NORTH)) key(keys.map);
      if (fresh(WEST)) key(keys.case);
      if (fresh(SHOULDER_LEFT)) key(keys.sight);
      if (fresh(START)) key(keys.pause);
      return;
    }
    if (where === 'tour') {
      if (now.some((_, k) => fresh(k))) key('Escape');
      return;
    }
    if (fresh(EAST) || fresh(START)) key('Escape');
    if (where === 'map') {
      // The left button goes through the buttons at the edge, and the lower one presses them.
      if (fresh(WEST)) walk(page, 1, 0);
      const at = document.activeElement;
      if (fresh(SOUTH)) {
        if (at instanceof HTMLButtonElement && page.contains(at)) at.click();
        else key('Enter');
      }
      if (fresh(SHOULDER_LEFT)) key('Minus');
      if (fresh(SHOULDER_RIGHT)) key('Equal');
    } else if (fresh(SOUTH)) (document.activeElement as HTMLElement | null)?.click();
    this.steps(dt, where, page);
  }

  private steps(dt: number, where: 'map' | 'page', page: Element): void {
    const dx = Math.abs(this.x) > 0.5 ? Math.sign(this.x) : 0;
    const dy = Math.abs(this.z) > 0.5 ? Math.sign(this.z) : 0;
    if (dx === 0 && dy === 0) {
      this.wait = null;
      return;
    }
    const first = this.wait === null;
    if (this.wait !== null && (this.wait -= dt) > 0) return;
    this.wait = first ? FIRST : NEXT;
    if (where === 'page') return walk(page, dy === 0 ? dx : 0, dy);
    if (dx !== 0) key(dx > 0 ? 'ArrowRight' : 'ArrowLeft');
    if (dy !== 0) key(dy > 0 ? 'ArrowDown' : 'ArrowUp');
  }
}
