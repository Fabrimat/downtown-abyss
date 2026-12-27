/** One thumb anywhere on the screen, or keys, or a mouse. */
import type { Hand } from './ui/steps';

const REACH = 58;
const TAP_TIME = 230;
const TAP_SLOP = 12;
/** Milliseconds after steering in which every tap is a gulp. */
const CALM = 700;

const KEYS: Record<string, readonly [number, number]> = {
  ArrowUp: [0, -1],
  KeyW: [0, -1],
  ArrowDown: [0, 1],
  KeyS: [0, 1],
  ArrowLeft: [-1, 0],
  KeyA: [-1, 0],
  ArrowRight: [1, 0],
  KeyD: [1, 0],
};

export class Input {
  x = 0;
  z = 0;
  /** What was used last. Before that, what the device most likely has. */
  by: Hand = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys';
  onGulp: () => void = () => undefined;
  /** A calm tap, not in the middle of steering. Returns true when something other than a gulp was meant. */
  onTap: (x: number, y: number) => boolean = () => false;
  /** Position of the virtual stick, for drawing it. */
  readonly stick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
  private pointer = -1;
  private downAt = 0;
  private moved = 0;
  private steeredAt = -Infinity;
  private readonly held = new Set<string>();
  private enabled = false;
  /** Keys that still repeat from something else, and until when to look for them. */
  private readonly stale = new Set<string>();
  private afresh = 0;

  constructor(private readonly surface: HTMLElement) {
    surface.addEventListener('pointerdown', this.down);
    surface.addEventListener('pointermove', this.move);
    surface.addEventListener('pointerup', this.up);
    surface.addEventListener('pointercancel', this.cancel);
    surface.addEventListener('lostpointercapture', this.cancel);
    surface.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', this.key);
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
      this.stale.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.release();
      this.stale.clear();
    });
    // iOS ignores touch-action for pinches and double taps in some modes.
    for (const type of ['gesturestart', 'dblclick']) document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
    surface.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    surface.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
  }

  /** With `afresh`, a key that is still down from something else has to be let go first. */
  enable(on: boolean, afresh = false): void {
    this.enabled = on;
    this.afresh = afresh ? performance.now() + 1200 : 0;
    if (!on) this.release();
  }

  release(): void {
    this.held.clear();
    this.pointer = -1;
    this.stick.active = false;
    this.x = this.z = 0;
  }

  private readonly down = (e: PointerEvent): void => {
    if (!this.enabled) return;
    this.by = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    if (this.pointer >= 0) {
      // A second finger is a gulp, so nobody has to let go of the stick.
      this.onGulp();
      return;
    }
    this.pointer = e.pointerId;
    this.surface.setPointerCapture(e.pointerId);
    this.downAt = performance.now();
    this.moved = 0;
    const s = this.stick;
    s.active = true;
    s.ox = s.x = e.clientX;
    s.oy = s.y = e.clientY;
  };

  private readonly move = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointer) return;
    const s = this.stick;
    s.x = e.clientX;
    s.y = e.clientY;
    let dx = s.x - s.ox;
    let dy = s.y - s.oy;
    const d = Math.hypot(dx, dy);
    this.moved = Math.max(this.moved, d);
    if (d > REACH) {
      // The base follows the thumb, so reversing direction is always quick.
      s.ox = s.x - (dx / d) * REACH;
      s.oy = s.y - (dy / d) * REACH;
      dx = (dx / d) * REACH;
      dy = (dy / d) * REACH;
    }
    const len = Math.min(d, REACH) / REACH;
    const push = len < 0.12 ? 0 : Math.min(1, (len - 0.12) / 0.6);
    const n = Math.hypot(dx, dy) || 1;
    this.x = (dx / n) * push;
    this.z = (dy / n) * push;
  };

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointer) return;
    const now = performance.now();
    if (this.moved >= TAP_SLOP) this.steeredAt = now;
    else if (now - this.downAt < TAP_TIME && !(now - this.steeredAt > CALM && this.onTap(e.clientX, e.clientY))) this.onGulp();
    this.cancel(e);
  };

  private readonly cancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointer) return;
    this.pointer = -1;
    this.stick.active = false;
    this.x = this.z = 0;
  };

  private readonly key = (e: KeyboardEvent): void => {
    if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
    // Space presses the button that has the focus.
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
    if (e.code in KEYS) {
      e.preventDefault();
      if (!e.repeat) this.stale.delete(e.code);
      else if (performance.now() < this.afresh && !this.held.has(e.code)) this.stale.add(e.code);
      if (this.stale.has(e.code)) return;
      this.by = 'keys';
      this.held.add(e.code);
    } else if (e.code === 'Space' && !e.repeat) {
      this.by = 'keys';
      this.onGulp();
      e.preventDefault();
    }
  };

  /** Wanted direction, length at most 1. */
  read(out: { x: number; z: number }): void {
    let x = this.x;
    let z = this.z;
    for (const k of this.held) {
      const d = KEYS[k]!;
      x += d[0];
      z += d[1];
    }
    const n = Math.hypot(x, z);
    out.x = n > 1 ? x / n : x;
    out.z = n > 1 ? z / n : z;
  }
}
