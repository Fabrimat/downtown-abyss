/** A simple player used by the attract mode, the balance tests and the long runs. */
import type { Rng } from '../core/rng';
import { CH } from './terrain';
import type { Game } from './game';
import type { Obj } from './world';

/** Seconds that the hole behind the title page stays where it is, so that nobody sees it eat before they have seen it. */
export const CALM_TITLE = 3;

export class Autoplayer {
  ix = 0;
  iz = 0;
  private tx = 0;
  private tz = 0;
  private wait = 0;
  private wander = 0;
  /** What it is heading for, how long it has been waiting over it, and what it has given up on. */
  private goal: Obj | null = null;
  private patience = 0;
  private spurned: Obj | null = null;
  /** Walks into cement and lids like somebody who is busy eating. */
  careless = false;
  /** Set for somebody who sees cement and lids late, and does not get out of the way of every one. */
  reflex: { delay: number; chance: number; rng: Rng } | null = null;
  private readonly threats = new Map<object, { age: number; dodges: boolean }>();
  /** Seconds that it only looks around before it sets out. */
  rest = 0;

  constructor(
    private readonly game: Game,
    /** Prefer to travel this way when nothing tasty is around. */
    private readonly heading = 0.7,
    /** Mutations it would like to have, most wanted first. */
    private readonly build: readonly string[] = [],
  ) {
    // It does not go in: for it a building is eaten as a whole.
    game.insides.allowed = false;
  }

  /** Is this one being avoided by now? Decided once for each, when it appears. */
  private avoids(key: object, there: boolean, dt: number): boolean {
    const { reflex } = this;
    if (!reflex) return there;
    if (!there) {
      this.threats.delete(key);
      return false;
    }
    let threat = this.threats.get(key);
    if (!threat) this.threats.set(key, (threat = { age: 0, dodges: reflex.rng.chance(reflex.chance) }));
    threat.age += dt;
    return threat.dodges && threat.age >= reflex.delay;
  }

  private pick(): void {
    const g = this.game;
    const rank = (id: string): number => (this.build.includes(id) ? this.build.indexOf(id) : 99);
    let cards = g.choice!;
    if (this.build.length > 0 && cards.every((m) => rank(m.id) === 99) && g.reroll()) cards = g.choice!;
    g.choose(cards.reduce((a, b) => (rank(b.id) < rank(a.id) ? b : a)));
  }

  update(dt: number): void {
    const g = this.game;
    if (g.choice) {
      this.pick();
      return;
    }
    // It never has enough.
    if (g.verdict) g.settle(false);
    if (this.rest > 0) {
      this.rest -= dt;
      return;
    }
    this.wait -= dt;
    if (this.wait <= 0) {
      this.wait = 0.3;
      this.look();
    }
    let dx = this.tx - g.hole.x;
    let dz = this.tz - g.hole.z;
    let d = Math.hypot(dx, dz);
    if (d < 0.2) {
      dx = Math.cos(this.heading);
      dz = Math.sin(this.heading);
      d = 1;
    }
    dx /= d;
    dz /= d;
    // Sidestep wet cement and falling lids.
    for (const p of g.crews.patches) {
      if (!this.avoids(p, p.active, dt) || this.careless) continue;
      const px = g.hole.x - p.x;
      const pz = g.hole.z - p.z;
      const q = Math.hypot(px, pz);
      if (q < g.hole.r + p.r + 2 && q > 0.1) {
        dx += (px / q) * 0.9;
        dz += (pz / q) * 0.9;
      }
    }
    const { lid, heli } = g.crews;
    const coming = this.avoids(lid, lid.phase === 'aim' || lid.phase === 'fall', dt);
    if (lid.phase === 'tug') {
      dx = g.hole.x - heli.x;
      dz = g.hole.z - heli.z;
    } else if (lid.phase === 'rest') {
      dx = lid.hx - g.hole.x;
      dz = lid.hz - g.hole.z;
    } else if (coming && !(this.careless && Math.floor(g.time / 8) % 2)) {
      const px = g.hole.x - g.crews.lid.x;
      const pz = g.hole.z - g.crews.lid.z;
      const q = Math.hypot(px, pz) + 0.1;
      dx = px / q + 0.2;
      dz = pz / q;
    }
    const n = Math.hypot(dx, dz) || 1;
    this.ix = dx / n;
    this.iz = dz / n;
    // Waiting over something large until the jaw drops or the ground gives in.
    const { goal } = this;
    if (goal && lid.phase === 'idle' && goal.need > g.hole.r && Math.hypot(goal.x - g.hole.x, goal.z - g.hole.z) < g.hole.r * 0.5) {
      this.ix = this.iz = 0;
      this.patience += dt;
      if (this.patience > 4.5) this.spurned = goal;
    } else this.patience = 0;
    // A sticky tongue is worth waiting for.
    const { level, spare } = g.organs;
    if (level.tongue && heli.active && !heli.big && lid.phase === 'idle' && heli.cooldown < 3) return;
    if (g.gulpTime <= 0 && (g.gulpWait <= 0 || (spare > 0 && spare === level.lungs)) && g.hunger > 16 + g.organs.gulpCost * 3) g.gulp();
  }

  private look(): void {
    const g = this.game;
    const h = g.hole;
    let best = 0;
    this.wander += 0.02;
    this.tx = h.x + Math.cos(this.heading + Math.sin(this.wander)) * 40;
    this.tz = h.z + Math.sin(this.heading + Math.sin(this.wander)) * 40;
    const { fence } = g.plan;
    // At the end of a city it turns back.
    if (fence && !fence.within(this.tx, this.tz, h.r)) [this.tx, this.tz] = fence.middle;
    this.goal = null;
    const { level, gaze, dish } = g.organs;
    const jaw = 1 + level.jaw * 0.1;
    const consider = (o: Obj): void => {
      if (o.keepsake || g.department.protects(o.arch.key)) return;
      const large = o.need > h.r * 0.98;
      if (large && (o === this.spurned || o.need > h.r * (level.rot && o.arch.cat === 'buildings' ? 1.38 : jaw * 0.98))) return;
      const d = Math.hypot(o.x - h.x, o.z - h.z);
      const v = (o.need ** 1.6 / (d + h.r * 1.5 + 2)) * (large ? 0.4 : 1) * (o === gaze ? 4 : 1) * (o.arch.cat === dish ? 2 : 1);
      if (v > best && (!fence || fence.within(o.x, o.z, h.r * 0.6))) {
        best = v;
        this.goal = o;
        this.tx = o.x;
        this.tz = o.z;
      }
    };
    const cx = Math.floor(h.x / CH);
    const cz = Math.floor(h.z / CH);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const c = g.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (c) for (const o of c.objs) if (o && !o.base) consider(o);
      }
    }
    for (const c of g.traffic.cars) {
      if (c.active) consider(c.obj);
      if (c.active && c.tow) consider(c.tow.obj);
    }
    for (const c of g.highway.list) if (c.active && !c.high) consider(c.obj);
    for (const b of g.boats.list) if (b.active && b.up) consider(b.obj);
    for (const w of g.people.list) if (w.active) consider(w.obj);
    for (const t of g.trains.list) if (t.active) for (const o of t.loads) consider(o);
    for (const s of g.ferries.ships) if (s.obj) consider(s.obj);
    for (const o of g.world.strays) consider(o);
    for (const o of g.world.liners) consider(o);
  }
}
