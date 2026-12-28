/**
 * A pane over the picture, and under every button of the game, that takes the fingers while somebody looks around: it moves the free camera and
 * picks the things that are tapped. The rest of the time it lets everything through.
 */
import type { Game } from '../sim/game';
import type { FreeCamera } from './camera';
import type { Overlay } from './overlay';

/** Pixels that a finger may move and still be a tap. */
const SLOP = 9;

export class Glass {
  readonly pane = document.createElement('div');
  /** A tap picks what is there. */
  picking = false;
  /** A drag moves the camera. Off means that the hole can be steered while the camera stands somewhere else. */
  moving = true;
  /** Told when something was picked. */
  picked: () => void = () => undefined;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  /** Where the first finger came down, and how far from there it has been. A finger that only trembles is still a tap. */
  private readonly from = { x: 0, y: 0 };
  private travelled = 0;

  constructor(
    private readonly camera: FreeCamera,
    private readonly overlay: Overlay,
    private readonly game: () => Game,
  ) {
    const { pane } = this;
    pane.className = 'dev-pane';
    pane.style.cssText = 'position:absolute;inset:0;touch-action:none;cursor:crosshair';
    pane.addEventListener('pointerdown', (e) => {
      if (this.fingers.size === 0) {
        this.travelled = 0;
        Object.assign(this.from, { x: e.clientX, y: e.clientY });
      } else this.travelled = Infinity;
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pane.setPointerCapture(e.pointerId);
    });
    pane.addEventListener('pointermove', (e) => this.move(e));
    pane.addEventListener('pointerup', (e) => {
      const alone = this.fingers.size === 1;
      this.fingers.delete(e.pointerId);
      if (!alone || !this.picking || this.travelled > SLOP) return;
      this.overlay.pick(this.game(), e.clientX, e.clientY);
      this.picked();
    });
    pane.addEventListener('pointercancel', (e) => this.fingers.delete(e.pointerId));
    pane.addEventListener('contextmenu', (e) => e.preventDefault());
    pane.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        if (this.camera.on) this.camera.zoom(Math.exp(e.deltaY * 0.001));
      },
      { passive: false },
    );
    this.fit();
  }

  /** Takes the fingers only if there is something to do with them. */
  fit(): void {
    this.pane.hidden = !(this.picking || (this.camera.on && this.moving));
    if (this.pane.hidden) this.fingers.clear();
  }

  private move(e: PointerEvent): void {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    this.travelled = Math.max(this.travelled, Math.hypot(e.clientX - this.from.x, e.clientY - this.from.y));
    const { camera } = this;
    const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
    const [ox, oy] = [f.x, f.y];
    Object.assign(f, { x: e.clientX, y: e.clientY });
    if (!camera.on || !this.moving || this.travelled <= SLOP) return;
    if (!other) {
      // The right button, or shift, turns it.
      if (e.buttons & 2 || e.shiftKey) camera.turn(-dx * 0.006, dy * 0.005);
      else camera.pan(dx, dy);
      return;
    }
    // Two fingers: closer or further, round, and up or down when both go the same way.
    const before = Math.hypot(ox - other.x, oy - other.y);
    const after = Math.hypot(f.x - other.x, f.y - other.y);
    if (before > 20 && after > 20) camera.zoom(before / after);
    let round = Math.atan2(f.y - other.y, f.x - other.x) - Math.atan2(oy - other.y, ox - other.x);
    if (round > Math.PI) round -= 2 * Math.PI;
    if (round < -Math.PI) round += 2 * Math.PI;
    camera.turn(round, dy * 0.0025);
  }
}
