/**
 * What crosses the picture in two events of the year: in April a small craft with its lamp on, and in July a light
 * rocket on its way up. It is only drawn. The simulation knows nothing of it, nobody can reach it, and when it
 * comes follows from the time of the run alone.
 *
 * It is as large as the picture wants it, whatever the size of the hole. Nothing of it flashes: the lamp and the flame
 * are always equally bright.
 */
import { CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { TAU, clamp } from '../core/math';
import { hash01 } from '../core/rng';
import { FLOOR } from '../sim/ufo';
import type { Game } from '../sim/game';
import { ROCKET } from '../sim/plan/launch';
import { siteOf } from '../sim/plan/site';
import { Geo } from './geometry';
import { cityMaterial } from './materials';
import { VISITORS } from './models/visitors';
import { ALWAYS, CREAM, DARK, LIGHT, RED, STEEL, TEAL } from './models/parts';

/** Seconds from one to the next, and how long each of them takes. */
export const EVERY = { visits: 46, launches: 58 } as const;
const TAKES = { visits: 13, launches: 9 } as const;
/** The first one is there after so many seconds. */
const SOON = 7;
/** Sizes and heights as parts of the distance of the camera. */
const WIDE = 0.016;
const LONG = 0.062;
const HIGH = [0.34, 0.5] as const;
/** Where the way lies, up or down in the picture, in the same measure. The first one with nothing tall in it is taken. */
const LANES = [-0.26, -0.44, -0.08, 0.1] as const;
/** From the large rocket to where the light one starts, along the front of the site. */
const PAD = 15;
/** The large one is this close to the picture, as parts of its width. */
const NEAR = 0.8;

type Puff = (x: number, y: number, z: number, size: number, colour: number, vx: number, vy: number, vz: number, life: number, gravity?: number, grow?: number) => void;

/** A rocket for one satellite the size of a shoe box: one metre long, with its flame. */
function light(g: Geo): void {
  g.cyl(0, 0, 0, 0.07, 0.05, 0.07, 8, DARK).cyl(0, 0.06, 0, 0.085, 0.085, 0.56, 10, CREAM).cyl(0, 0.3, 0, 0.09, 0.09, 0.07, 10, TEAL).cyl(0, 0.62, 0, 0.09, 0.085, 0.05, 10, STEEL).cyl(0, 0.67, 0, 0.085, 0.05, 0.16, 10, CREAM).cyl(0, 0.83, 0, 0.05, 0, 0.13, 10, RED);
  for (let k = 0; k < 4; k++) {
    const a = ((k + 0.5) / 4) * TAU;
    const at = (r: number, y: number): [number, number, number] => [Math.cos(a) * r, y, Math.sin(a) * r];
    g.sheet(at(0.07, 0.05), at(0.19, 0), at(0.19, 0.09), RED).sheet(at(0.07, 0.05), at(0.19, 0.09), at(0.07, 0.27), RED);
  }
  g.ball(0, -0.05, 0, 0.055, 0.11, 0.055, LIGHT, 0, ALWAYS).ball(0, -0.17, 0, 0.035, 0.12, 0.035, 0xffb45a, 0, ALWAYS);
}

export class Flyby {
  readonly group = new Group();
  /** Is it in the air? Its shadow goes below it. */
  on = false;
  x = 0;
  y = 0;
  z = 0;
  /** Half its width in metres. */
  r = 1;
  private readonly craft: Mesh;
  private readonly rocket: Mesh;
  private readonly beam: Mesh<CylinderGeometry, MeshBasicMaterial>;
  private turn = -1;
  /** The run it belongs to, and whether there was room for this one. */
  private run: Game | null = null;
  private room = false;
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly v = new Vector3();
  private size = 1;
  private smoke = 0;

  constructor() {
    const material = cityMaterial();
    const [craft, rocket] = [new Geo(), new Geo()];
    VISITORS.ufo(craft);
    light(rocket);
    this.craft = new Mesh(craft.build(), material);
    this.rocket = new Mesh(rocket.build(), material);
    this.beam = new Mesh(new CylinderGeometry(0.5, 1, 1, 18, 1, true).translate(0, -0.5, 0), new MeshBasicMaterial({ color: 0xfff0b8, transparent: true, opacity: 0.2, depthWrite: false, side: DoubleSide }));
    this.group.add(this.craft, this.rocket, this.beam);
    for (const m of this.group.children) {
      m.visible = false;
      m.frustumCulled = false;
    }
  }

  /** `ox`, `oz`: where scene space starts. `ground`: how high the land is there. */
  update(game: Game, aspect: number, ox: number, oz: number, calm: boolean, effects: number, ground: (x: number, z: number) => number, puff: Puff): void {
    const { feast, time } = game;
    if (game !== this.run) {
      this.run = game;
      this.turn = -1;
    }
    const which = feast === 'visits' || feast === 'launches' ? feast : null;
    this.craft.visible = this.rocket.visible = this.beam.visible = this.on = false;
    if (!which) return;
    const at = time - SOON;
    const n = Math.floor(at / EVERY[which]);
    const t = (at - n * EVERY[which]) / TAKES[which];
    if (at < 0 || t > 1) return;
    if (n !== this.turn) {
      // Whoever comes back in the middle of one sees the next one.
      this.turn = n;
      this.room = t < 0.1 && this.plan(game, which, n, aspect, ground);
    }
    if (!this.room) return;
    this.on = true;
    const { from, to, v, size } = this;
    if (which === 'visits') {
      v.lerpVectors(from, to, t);
      if (!calm) v.y += Math.sin(time * 1.3) * size * 0.35;
      this.set(v, size * 3.4);
      const m = this.craft;
      m.visible = this.beam.visible = true;
      m.scale.setScalar(size);
      m.position.set(v.x - ox, v.y, v.z - oz);
      m.rotation.set(0, calm ? 0 : time * 0.3, 0);
      const down = Math.max(0.1, v.y + FLOOR * size - ground(v.x, v.z));
      this.beam.position.set(v.x - ox, v.y + FLOOR * size, v.z - oz);
      this.beam.scale.set(size * 2, down, size * 2);
      return;
    }
    // Straight up at first, and then further and further over.
    const over = t * t;
    v.set(from.x + (to.x - from.x) * over, from.y + (to.y - from.y) * (0.25 * t + 0.75 * t * t), from.z + (to.z - from.z) * over);
    this.set(v, size * 0.3);
    const m = this.rocket;
    m.visible = true;
    m.scale.setScalar(size);
    m.position.set(v.x - ox, v.y, v.z - oz);
    const [dx, dy, dz] = [(to.x - from.x) * 2 * t, (to.y - from.y) * (0.25 + 1.5 * t), (to.z - from.z) * 2 * t];
    m.quaternion.setFromUnitVectors(UP, this.w.set(dx, dy, dz).normalize());
    // As much smoke as the device can bear, by the way it has gone and not by the pictures.
    this.smoke = Math.min(this.smoke, Math.floor(t * 60) + 1);
    if (Math.floor(t * 60) < this.smoke) return;
    this.smoke = Math.floor(t * 60) + 1;
    if (hash01(this.smoke, n) > effects * (calm ? 0.5 : 1)) return;
    const back = size * 0.25;
    const [bx, bz] = [v.x - this.w.x * back, v.z - this.w.z * back];
    puff(bx, Math.max(0.2, v.y - this.w.y * back - ground(bx, bz)), bz, size * 0.07, 0xf4f0ea, 0, -size * 0.04, 0, 2.2, 0, 2.6);
  }

  private readonly w = new Vector3();

  private set({ x, y, z }: Vector3, r: number): void {
    [this.x, this.y, this.z, this.r] = [x, y, z, r];
  }

  /** Where the next one goes. False when there is no room in the picture, or something else in the sky that needs all eyes. */
  private plan(game: Game, which: 'visits' | 'launches', n: number, aspect: number, ground: (x: number, z: number) => number): boolean {
    const { lens, occasions, crews } = game;
    if (!lens.open || game.spectacle > 0 || game.ufo.on || occasions.now !== null || crews.heli.active) return false;
    const { dist } = lens;
    const half = dist * Math.tan((lens.fov * Math.PI) / 360) * aspect;
    const side = hash01(game.seed, n, 71) < 0.5 ? -1 : 1;
    const out = half * 1.2 + dist * 0.1;
    this.smoke = 0;
    if (which === 'launches') {
      this.size = dist * LONG * 2;
      const { pad } = game.world;
      const [px, pz] = pad ? siteOf(pad, ROCKET[0] - PAD, ROCKET[1]) : [Infinity, Infinity];
      // Beside the large one, when that is in the picture.
      const here = Math.abs(px - lens.x) < half * NEAR && Math.abs(pz - lens.z) < dist * 0.5;
      const [x, z] = here ? [px, pz] : [lens.x + side * out, lens.z - dist * 0.05];
      const base = ground(x, z);
      this.from.set(x, base, z);
      this.to.set(here ? x - side * dist * 0.12 : lens.x - side * half * 0.5, base + dist * 0.8, z - dist * (here ? 0.5 : 0.75));
      return true;
    }
    this.size = dist * WIDE;
    const base = ground(lens.x, lens.z);
    for (const high of HIGH) {
      for (const lane of LANES) {
        const z = lens.z + lane * dist;
        const y = base + high * dist;
        const slant = dist * 0.08 * side;
        this.from.set(lens.x + side * out, y, z + slant);
        this.to.set(lens.x - side * out, y, z - slant);
        if (this.free(game, y, ground)) return true;
      }
    }
    return false;
  }

  /** Is everything on the way lower than the craft? */
  private free(game: Game, y: number, ground: (x: number, z: number) => number): boolean {
    const { from, to, size } = this;
    const [dx, dz] = [to.x - from.x, to.z - from.z];
    const long = dx * dx + dz * dz;
    for (const c of game.world.chunks.values()) {
      for (const o of c.objs) {
        if (!o || o.arch.h * o.sy < 4) continue;
        const k = clamp(((o.x - from.x) * dx + (o.z - from.z) * dz) / long, 0, 1);
        if (Math.hypot(o.x - from.x - k * dx, o.z - from.z - k * dz) > o.reach + size * 3.6) continue;
        if (ground(o.x, o.z) + o.y + o.arch.h * o.sy > y - size * 0.5) return false;
      }
    }
    return true;
  }
}

const UP = new Vector3(0, 1, 0);
