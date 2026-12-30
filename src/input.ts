/** One thumb anywhere on the screen, or keys, or a mouse. */
import { USUAL_KEYS, actOf, type Act, type Keys } from './keys';
import type { Hand } from './ui/steps';

/** Pixels from the middle of the stick to its edge. */
export const REACH = 58;
const TAP_TIME = 230;
const TAP_SLOP = 12;
/** Milliseconds after steering in which every tap is a gulp. */
const CALM = 700;

const WAYS: Partial<Record<Act, readonly [number, number]>> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const AGAINST: Partial<Record<Act, Act>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

export class Input {
  x = 0;
  z = 0;
  /** From the settings: the keys, whether a direction stays when it is let go, and how far the thumb has to go. */
  keys: Keys = { ...USUAL_KEYS };
  stays = false;
  reach = 1;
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
  /** Directions from the keys that stay. */
  private readonly going = new Set<Act>();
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
    this.halt();
  }

  private halt(): void {
    this.x = this.z = 0;
    this.going.clear();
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
    // A direction that stays goes on until the thumb says something new.
    if (this.stays && this.moved < TAP_SLOP) return;
    this.going.clear();
    const reach = REACH * this.reach;
    if (d > reach) {
      // The base follows the thumb, so reversing direction is always quick.
      s.ox = s.x - (dx / d) * reach;
      s.oy = s.y - (dy / d) * reach;
      dx = (dx / d) * reach;
      dy = (dy / d) * reach;
    }
    const len = Math.min(d, reach) / reach;
    const push = len < 0.12 ? 0 : Math.min(1, (len - 0.12) / 0.6);
    const n = Math.hypot(dx, dy) || 1;
    this.x = (dx / n) * push;
    this.z = (dy / n) * push;
  };

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointer) return;
    const now = performance.now();
    const steered = this.moved >= TAP_SLOP;
    const quick = now - this.downAt < TAP_TIME;
    if (steered) this.steeredAt = now;
    else if (quick && !(now - this.steeredAt > CALM && this.onTap(e.clientX, e.clientY))) this.onGulp();
    this.pointer = -1;
    this.stick.active = false;
    // Where directions stay, a finger that only rests for a moment is what stops.
    if (!this.stays || (!steered && !quick)) this.halt();
  };

  private readonly cancel = (e: PointerEvent): void => {
    if (e.pointerId !== this.pointer) return;
    this.pointer = -1;
    this.stick.active = false;
    this.halt();
  };

  private readonly key = (e: KeyboardEvent): void => {
    if (!this.enabled || e.metaKey || e.ctrlKey || e.altKey) return;
    // Space presses the button that has the focus.
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) return;
    const act = actOf(e.code, this.keys);
    if (act && WAYS[act]) {
      e.preventDefault();
      if (!e.repeat) this.stale.delete(e.code);
      else if (performance.now() < this.afresh && !this.held.has(e.code)) this.stale.add(e.code);
      if (this.stale.has(e.code)) return;
      this.by = 'keys';
      this.held.add(e.code);
      if (this.stays && !e.repeat) this.turn(act);
    } else if (act === 'gulp') {
      e.preventDefault();
      if (e.repeat) return;
      this.by = 'keys';
      this.onGulp();
    }
  };

  /** Pressed once it goes there, and pressed again it stops. The way back takes its place. */
  private turn(act: Act): void {
    this.x = this.z = 0;
    if (this.going.delete(act)) return;
    this.going.delete(AGAINST[act]!);
    this.going.add(act);
  }

  /** Whether this key is down. */
  readonly holds = (code: string): boolean => this.held.has(code);

  /** Whether the player has a hand on it right now. */
  get busy(): boolean {
    return this.stick.active || this.held.size > 0 || this.going.size > 0 || this.x !== 0 || this.z !== 0;
  }

  /** Wanted direction, length at most 1. */
  read(out: { x: number; z: number }): void {
    let x = this.x;
    let z = this.z;
    const acts = this.stays ? this.going : [...this.held].map((k) => actOf(k, this.keys));
    for (const a of acts) {
      const d = a && WAYS[a];
      if (!d) continue;
      x += d[0];
      z += d[1];
    }
    const n = Math.hypot(x, z);
    out.x = n > 1 ? x / n : x;
    out.z = n > 1 ? z / n : z;
  }
}
