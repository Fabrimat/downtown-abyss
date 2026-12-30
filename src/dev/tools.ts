/**
 * Stands in the place of `src/tools.ts` in the copy of the game that comes with the tools. It lets time
 * pass, watches that nothing breaks, and opens the panel.
 */
import type { GameOptions } from '../sim/game';
import { isKey, type Handle, type Tools } from '../tools';
import { Actions } from './actions';
import { FreeCamera } from './camera';
import { Glass } from './glass';
import { $tune } from './numbers';
import { Overlay } from './overlay';
import { Panel } from './panel';
import { Pulse } from './pulse';
import { PREFIX, clockwork, mark, session } from './session';
import type { Sight } from './tabs';
import { shelf } from '../shelf';
// The other one always reaches the device, which is only right for what the tools themselves remember.
import { shelf as careful } from './shelf';

export { DOOR, known, turn } from '../tools';

/** Longest step the simulation is asked to take, and milliseconds that a frame may spend on fast time. */
const STEP = 1 / 30;
const PATIENCE = 40;

class DevTools implements Tools {
  private handle: Handle | null = null;
  private actions: Actions | null = null;
  private panel: Panel | null = null;
  private sight: Sight | null = null;
  /** A run was played that does not count. */
  private stained = false;
  private failed = false;

  readonly storage = {
    getItem: (key: string): string | null => careful.read(key),
    setItem: (key: string, text: string): void => void careful.write(key, text),
  };

  get marked(): boolean {
    return session.marked;
  }

  attach(h: Handle): void {
    // The address in a fault report leads to a place that nobody has reached by playing.
    const asked = new URLSearchParams(location.search);
    if (asked.has('debug') && (asked.has('at') || asked.has('mass'))) mark('address');
    this.handle = h;
    this.actions = new Actions(h);
    const camera = new FreeCamera(h.view);
    const overlay = new Overlay(h.view);
    this.sight = { camera, overlay, glass: new Glass(camera, overlay, () => h.game), pulse: new Pulse() };
    this.panel = new Panel(h, this.actions, this.sight);
    // On the map no pictures of the city are drawn, and nothing may stay behind on top of it.
    setInterval(() => {
      if (h.mode === 'map') overlay.draw(h.game, false);
    }, 200);
    session.before = () => h.keep();
    session.after = () => {
      h.unbook();
      this.panel?.refresh();
    };
    window.addEventListener('keydown', (e) => {
      if (isKey(e)) this.panel?.toggle();
    });
    // The picture is drawn after `run`, so its faults arrive here.
    window.addEventListener('error', (e) => {
      if (e.error && $tune.trying) this.trouble(e.message);
    });
    // Closing the page is not a crash.
    window.addEventListener('pagehide', () => {
      if (!this.failed) $tune.trust();
    });
  }

  /** The game did not get through its start. With changed values the next page begins without them. */
  stillborn(e: unknown): void {
    console.error(e);
    this.failed = true;
    // Only if the next page can know about it. Otherwise this would go on forever.
    if ($tune.trying && shelf.read(`${PREFIX}trial`) !== null) location.reload();
    else this.panel?.say(`The game did not start: ${e instanceof Error ? e.message : String(e)}`);
  }

  get date(): string {
    return this.actions?.date ?? '';
  }

  opening(): Partial<Pick<GameOptions, 'seed' | 'x' | 'z' | 'mass'>> {
    return this.actions?.next ?? {};
  }

  home(): void {
    // The real records and the real run are on the device. A fresh page finds them there.
    if (this.stained) location.reload();
  }

  run(dt: number, step: (dt: number) => void): number {
    const h = this.handle;
    if (!h) return dt;
    if (session.marked && h.mode === 'play') this.stained = true;
    this.panel?.tick(dt);
    this.sight?.pulse.beat(performance.now());
    // Right after this picture, with the camera that it was drawn with.
    queueMicrotask(() => this.drawOver(h));
    const { paused, once, speed } = clockwork;
    // The title is a show, and nobody is there to press the button.
    const free = h.mode !== 'play';
    if (paused && !once && !free) return 0;
    clockwork.once = false;
    const whole = once && paused ? STEP : dt * (free ? 1 : speed);
    let left = whole;
    try {
      const until = performance.now() + PATIENCE;
      do {
        const now = Math.min(left, Math.max(dt, STEP));
        this.actions?.hold();
        step(now);
        left -= now;
      } while (left > 1e-6 && performance.now() < until);
      this.check(h);
      $tune.proven(dt);
    } catch (e) {
      console.error(e);
      this.trouble(e instanceof Error ? e.message : String(e));
    }
    return Math.min(whole - left, 0.05);
  }

  /** A fault in a drawing is no fault of the game. */
  private drawOver(h: Handle): void {
    const overlay = this.sight?.overlay;
    try {
      overlay?.draw(h.game, !this.panel?.plain);
    } catch (e) {
      console.error(e);
      overlay?.on.clear();
      overlay?.take(h.game, null);
      this.panel?.say(`The drawings are off, one of them failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  /** Numbers that have become nonsense spread through everything, and stay. */
  private check(h: Handle): void {
    const g = h.game;
    const { hole } = g;
    if (![hole.x, hole.z, hole.r, hole.vx, hole.vz, g.mass, g.hunger, g.score, g.attention].every(Number.isFinite)) throw new Error('A number of the hole is not a number any more');
  }

  private trouble(why: string): void {
    const bad = Object.keys($tune.takeBack());
    if (bad.length > 0) {
      this.panel?.say(`Taken back, because the game stopped: ${bad.join(', ')}. ${why}`);
      if (this.handle?.mode === 'play') this.handle.start();
    } else {
      clockwork.paused = true;
      this.panel?.say(`The game stopped and is paused: ${why}`);
    }
  }
}

const own = new DevTools();
export const tools: Tools | null = own;

/** The copy is only loaded when it is wanted. */
export function launch(boot: () => Promise<void>): void {
  boot().catch((e: unknown) => own.stillborn(e));
}
