/**
 * A camera that goes where it is told. The game keeps its own one: what is loaded, and what may come and go
 * out of sight, still depends on that, so one can see from outside what the game believes is hidden.
 */
import type { PerspectiveCamera } from 'three';
import { shared } from '../render/materials';
import { origin } from '../render/stage';
import type { View } from '../render/view';
import type { Game } from '../sim/game';

/** What it needs of the view. `tests/views.test.ts` checks that it is still there. */
interface Inside {
  aim(game: Game, dt: number): void;
  camera: PerspectiveCamera;
  fog: { near: number; far: number };
}

/** Metres that no hole moves from one picture to the next. */
const LEAP = 40;

const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

export class FreeCamera {
  on = false;
  /** The place it looks at, how far away it is, how far down it looks and in which direction. */
  x = 0;
  z = 0;
  dist = 60;
  pitch = 1;
  yaw = 0;
  private readonly inside: Inside;
  /** The run, and where the hole was in the last picture. */
  private seen: { game: Game; x: number; z: number } | null = null;

  constructor(private readonly view: View) {
    this.inside = view as unknown as Inside;
    const { inside } = this;
    const own = inside.aim.bind(view);
    inside.aim = (game, dt) => {
      own(game, dt);
      if (!this.on) return;
      this.follow(game);
      this.place();
    };
  }

  /** Begins where the camera of the game is. */
  take(g: Game): void {
    const { lens } = g;
    this.x = g.hole.x;
    this.z = g.hole.z;
    this.dist = lens.dist;
    this.pitch = lens.pitch;
    this.yaw = 0;
    this.on = true;
    this.seen = null;
  }

  /** After a jump, or in a new run, there is nothing left to see where the camera was. */
  private follow(game: Game): void {
    const { x, z } = game.hole;
    const { seen } = this;
    if (seen && (seen.game !== game || Math.hypot(x - seen.x, z - seen.z) > LEAP)) Object.assign(this, { x, z });
    this.seen = { game, x, z };
  }

  /** Moves over the ground by so many pixels of the page: the ground stays under the finger. */
  pan(dx: number, dy: number): void {
    const { camera } = this.inside;
    const per = (2 * this.dist * Math.tan((camera.fov * Math.PI) / 360)) / innerHeight;
    const right = -dx * per;
    const back = (-dy * per) / Math.max(0.3, Math.sin(this.pitch));
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    this.x += right * c + back * s;
    this.z += -right * s + back * c;
  }

  turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    this.pitch = clamp(this.pitch + pitch, 0.08, Math.PI / 2 - 0.01);
  }

  zoom(by: number): void {
    this.dist = clamp(this.dist * by, 3, 900);
  }

  private place(): void {
    const { camera } = this.inside;
    const { land } = this.view.stage;
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const away = Math.cos(this.pitch) * this.dist;
    const x = this.x + s * away;
    const z = this.z + c * away;
    const y = Math.max(land.surface(this.x, this.z) + Math.sin(this.pitch) * this.dist, land.surface(x, z) + 1);
    camera.position.set(x - origin.x, y, z - origin.z);
    camera.rotation.set(-this.pitch, this.yaw, 0, 'YXZ');
    camera.near = Math.max(0.2, this.dist * 0.05);
    camera.far = this.dist * 5 + 900;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    shared.uEye.value.copy(camera.position);
    // Otherwise there is only haze from up there.
    Object.assign(this.inside.fog, { near: this.dist * 1.5 + 200, far: this.dist * 3 + 900 });
  }
}
