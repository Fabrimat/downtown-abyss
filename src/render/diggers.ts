/**
 * The crew that fills the hole in while nobody plays, in the mode without hunger. They are only
 * drawn: the simulation knows how full the hole is (`filled` in game.ts), not who holds the spade.
 * Once the Department is closed the neighbours do it, in what they happen to wear.
 */
import { damp } from '../core/math';
import { hash } from '../core/rng';
import type { Game } from '../sim/game';
import type { Terrain } from '../sim/terrain';
import type { Person } from './figures';
import type { Folk } from './folk';
import { dressApart } from './wardrobe';

/** They come when this much is filled in, and go when it is less than the second number. */
export const COME = 0.06;
export const GO = 0.02;
/** Metres that the hole may move before they get out of the way. */
const NUDGE = 0.5;
/** Where they stand: on the far side, where the hole hides nobody. Angles from straight ahead. */
const PLACES = [-0.45, 0.5, -1.15, 1.2, 0.05, -1.7, 1.75] as const;
/** From the edge to the feet, so that the spade comes down on the rim. */
const BACK = 0.95;

interface Digger {
  person: Person;
  a: number;
  /** Seconds until the next load of earth goes in. */
  next: number;
  /** 0 to 1: whether there is ground to stand on. */
  there: number;
}

export class Diggers {
  readonly list: Digger[] = [];
  private x = 0;
  private z = 0;
  /** 0 to 1: they grow into the picture and out of it. */
  private shown = 0;

  constructor(
    private readonly folk: Folk,
    private readonly land: Terrain,
    /** Earth that flies from here in this direction. */
    private readonly earth: (x: number, z: number, dx: number, dz: number) => void,
  ) {}

  /** Moves them on by a frame, in the time of the city. */
  update(game: Game, dt: number): void {
    const { hole: h, crews } = game;
    const work = game.rules.fill && crews.air.siege.phase === 'none' && !game.organs.afloat;
    if (this.list.length > 0) {
      const stay = work && game.filled > GO && Math.hypot(h.x - this.x, h.z - this.z) < NUDGE;
      this.shown += ((stay ? 1 : 0) - this.shown) * damp(stay ? 5 : 12, dt);
      if (!stay && this.shown < 0.03) this.clear();
    } else if (work && game.filled > COME && !game.over && Math.hypot(h.vx, h.vz) < 0.2) this.enter(game);
    for (const d of this.list) this.dig(d, game, dt);
  }

  /** The rim comes closer while they work, so a place that was free need not stay so. */
  private free(game: Game, x: number, z: number): boolean {
    return !game.organs.wet(x, z) && !game.world.solids.hit(x, z, 0.4);
  }

  clear(): void {
    for (const d of this.list) this.folk.crowd.remove(d.person);
    this.list.length = 0;
    this.shown = 0;
  }

  private enter(game: Game): void {
    const { hole: h } = game;
    this.x = h.x;
    this.z = h.z;
    const most = h.r < 2 ? 2 : h.r < 8 ? 3 : 4;
    for (const a of PLACES) {
      if (this.list.length === most) break;
      const x = h.x + Math.sin(a) * (h.r + BACK);
      const z = h.z - Math.cos(a) * (h.r + BACK);
      if (!this.free(game, x, z)) continue;
      const near = this.list.map((d) => d.person.look);
      const person = this.folk.crowd.add(dressApart(hash(game.seed, 91 + near.length), near, game.department.closed ? 'casual' : 'builder', 'none', this.folk.climate));
      person.hold('hoe');
      this.list.push({ person, a, next: 0.8 + near.length * 0.7, there: 1 });
    }
  }

  private dig(d: Digger, game: Game, dt: number): void {
    const { person: p } = d;
    const { r } = game.hole;
    const sin = Math.sin(d.a);
    const cos = -Math.cos(d.a);
    p.x = this.x + sin * (r + BACK);
    p.z = this.z + cos * (r + BACK);
    this.land.slope(p.x, p.z);
    p.ground = p.y = this.land.surface(p.x, p.z);
    p.gx = this.land.gx;
    p.gz = this.land.gz;
    p.upright = true;
    d.there += ((this.free(game, p.x, p.z) ? 1 : 0) - d.there) * damp(6, dt);
    p.fade = d.there < 0.03 ? 0 : this.shown * d.there;
    p.setYaw(Math.atan2(-sin, -cos));
    p.motion.play('dig');
    p.step(dt, 0);
    d.next -= dt;
    if (d.next > 0 || p.fade < 0.8) return;
    d.next = 1.9;
    this.earth(p.x - sin * BACK, p.z - cos * BACK, -sin, -cos);
  }
}
