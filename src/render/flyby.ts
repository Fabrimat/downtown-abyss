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
/** Sizes as parts of the distance of the camera. */
const WIDE = 0.014;
const LONG = 0.05;
/**
 * Where the craft crosses the picture, as parts of the way from the middle up to the edge, in a wide and in an upright one: above the
 * hole or below it, and never over it. The first way with nothing tall in it is taken.
 */
const LANES = [
  [0.64, 0.42],
  [-0.74, -0.5],
] as const;
/** How far from the camera, and how much higher or lower it leaves than it came. */
const DEEP = [0.58, 0.42] as const;
const SLANT = 0.05;
/** From the large rocket to where the light one starts, along the front of the site. */
const PAD = 15;
/** The large one counts as in the picture up to here, as parts of the way from the middle to the edge. */
const NEAR = 0.85;
/**
 * The way of the light rocket in the picture: from outside at one side, up, and over to the other side until it is out at the top.
 * Parts of the way from the middle to the edge, to the side and up, and how far from the camera.
 */
const WAY = [
  [1.12, -0.7, 0.45],
  [0.75, 0.2, 0.42],
  [-0.2, 1.5, 0.36],
] as const;
/** The same way closer to the camera, and so higher above the city, where something tall is in it. */
const CLOSER = [1, 0.8, 0.65] as const;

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
  /** What the way of the rocket bends towards. */
  private readonly bend = new Vector3();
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
    for (const m of [this.craft, this.rocket, this.beam]) {
      m.visible = false;
      m.frustumCulled = false;
    }
  }

  /** Only what this event needs is there, before the first picture: whatever waits hidden is drawn once, see rehearsal.ts. */
  ready(feast: Game['feast']): void {
    this.group.clear();
    if (feast === 'visits') this.group.add(this.craft, this.beam);
    if (feast === 'launches') this.group.add(this.rocket);
  }

  /** `ox`, `oz`: where scene space starts. `ground`: how high the land is there. */
  update(game: Game, aspect: number, ox: number, oz: number, calm: boolean, effects: number, ground: (x: number, z: number) => number, puff: Puff): void {
    const { feast, time } = game;
    if (game !== this.run) {
      this.run = game;
      this.turn = -1;
      this.ready(feast);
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
    const { from, bend, to, v, size } = this;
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
    // Slowly at first, and then faster and faster.
    const s = 0.4 * t + 0.6 * t * t;
    v.set(0, 0, 0).addScaledVector(from, (1 - s) * (1 - s)).addScaledVector(bend, 2 * s * (1 - s)).addScaledVector(to, s * s);
    this.set(v, size * 0.3);
    const m = this.rocket;
    m.visible = true;
    m.scale.setScalar(size);
    m.position.set(v.x - ox, v.y, v.z - oz);
    this.w.set(0, 0, 0).addScaledVector(from, s - 1).addScaledVector(bend, 1 - 2 * s).addScaledVector(to, s).normalize();
    m.quaternion.setFromUnitVectors(UP, this.w);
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

  /** The place that is seen `east` and `up` of the middle of the picture, `depth` metres in front of the camera. */
  private seen(out: Vector3, { lens }: Game, aspect: number, east: number, up: number, depth: number): void {
    const tan = Math.tan((lens.fov * Math.PI) / 360);
    const [sin, cos] = [Math.sin(lens.pitch), Math.cos(lens.pitch)];
    const [south, turn] = [Math.sin(lens.yaw), Math.cos(lens.yaw)];
    const across = east * tan * aspect * depth;
    const ahead = (cos + up * tan * sin) * depth;
    out.set(lens.x + across * turn - ahead * south, lens.y + (up * tan * cos - sin) * depth, lens.z - across * south - ahead * turn);
  }

  private set({ x, y, z }: Vector3, r: number): void {
    [this.x, this.y, this.z, this.r] = [x, y, z, r];
  }

  /** Where the next one goes. False when there is no room in the picture, or something else in the sky that needs all eyes. */
  private plan(game: Game, which: 'visits' | 'launches', n: number, aspect: number, ground: (x: number, z: number) => number): boolean {
    const { lens, occasions, crews } = game;
    if (!lens.open || game.spectacle > 0 || game.ufo.on || occasions.now !== null || crews.heli.active) return false;
    const { dist } = lens;
    const side = hash01(game.seed, n, 71) < 0.5 ? -1 : 1;
    this.smoke = 0;
    if (which === 'launches') {
      this.size = dist * LONG;
      const { pad } = game.world;
      const [px, pz] = pad ? siteOf(pad, ROCKET[0] - PAD, ROCKET[1]) : [Infinity, Infinity];
      if (pad) {
        // Beside the large one, when that is in the picture.
        const base = ground(px, pz);
        const [south, turn] = [Math.sin(lens.yaw), Math.cos(lens.yaw)];
        const [wx, dy, wz] = [px - lens.x, base - lens.y, pz - lens.z];
        const [dx, dz] = [wx * turn - wz * south, wx * south + wz * turn];
        const [sin, cos] = [Math.sin(lens.pitch), Math.cos(lens.pitch)];
        const depth = -dy * sin - dz * cos;
        const tan = Math.tan((lens.fov * Math.PI) / 360) * depth;
        const [east, up] = [dx / (tan * aspect), (dy * cos - dz * sin) / tan];
        if (depth > 0 && Math.abs(east) < NEAR && Math.abs(up) < NEAR) {
          this.from.set(px, base, pz);
          this.bend.set(px, base + dist * 0.3, pz);
          this.seen(this.to, game, aspect, east * 0.6, WAY[2][1], dist * WAY[2][2]);
          return true;
        }
      }
      for (const closer of CLOSER) {
        for (const s of [side, -side]) {
          WAY.forEach(([east, up, depth], k) => this.seen([this.from, this.bend, this.to][k]!, game, aspect, east * s, up, depth * dist * closer));
          if (this.free(game, this.from.y, ground)) return true;
        }
      }
      return false;
    }
    this.size = dist * WIDE;
    // Its whole width is outside at first.
    const out = 1.1 + (this.size * 3.4) / (DEEP[1] * dist * Math.tan((lens.fov * Math.PI) / 360) * aspect);
    for (const deep of DEEP) {
      for (const [wide, upright] of LANES) {
        const up = aspect < 1 ? upright : wide;
        this.seen(this.from, game, aspect, side * out, up + SLANT, deep * dist);
        this.seen(this.to, game, aspect, -side * out, up - SLANT, deep * dist);
        if (this.free(game, Math.min(this.from.y, this.to.y), ground)) return true;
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
