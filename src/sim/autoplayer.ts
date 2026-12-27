/** A simple player used by the attract mode, the balance tests and the long runs. */
import { CH } from './terrain';
import type { Game } from './game';
import type { Obj } from './world';

export class Autoplayer {
  ix = 0;
  iz = 0;
  private tx = 0;
  private tz = 0;
  private wait = 0;
  private wander = 0;

  constructor(
    private readonly game: Game,
    /** Prefer to travel this way when nothing tasty is around. */
    private readonly heading = 0.7,
  ) {}

  update(dt: number): void {
    const g = this.game;
    if (g.choice) {
      g.choose(g.choice[0]!);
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
      if (!p.active) continue;
      const px = g.hole.x - p.x;
      const pz = g.hole.z - p.z;
      const q = Math.hypot(px, pz);
      if (q < g.hole.r + p.r + 2 && q > 0.1) {
        dx += (px / q) * 0.9;
        dz += (pz / q) * 0.9;
      }
    }
    const { lid, heli } = g.crews;
    if (lid.phase === 'tug') {
      dx = g.hole.x - heli.x;
      dz = g.hole.z - heli.z;
    } else if (lid.phase === 'rest') {
      dx = lid.hx - g.hole.x;
      dz = lid.hz - g.hole.z;
    } else if (lid.phase === 'aim' || lid.phase === 'fall') {
      const px = g.hole.x - g.crews.lid.x;
      const pz = g.hole.z - g.crews.lid.z;
      const q = Math.hypot(px, pz) + 0.1;
      dx = px / q + 0.2;
      dz = pz / q;
    }
    const n = Math.hypot(dx, dz) || 1;
    this.ix = dx / n;
    this.iz = dz / n;
    if (g.gulpWait <= 0 && g.hunger > 25) g.gulp();
  }

  private look(): void {
    const g = this.game;
    const h = g.hole;
    let best = 0;
    this.wander += 0.02;
    this.tx = h.x + Math.cos(this.heading + Math.sin(this.wander)) * 40;
    this.tz = h.z + Math.sin(this.heading + Math.sin(this.wander)) * 40;
    const consider = (o: Obj): void => {
      if (o.need > h.r * g.traits.bite * 0.98) return;
      const d = Math.hypot(o.x - h.x, o.z - h.z);
      const v = o.need ** 1.6 / (d + h.r * 1.5 + 2);
      if (v > best) {
        best = v;
        this.tx = o.x;
        this.tz = o.z;
      }
    };
    const cx = Math.floor(h.x / CH);
    const cz = Math.floor(h.z / CH);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const c = g.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (c) for (const o of c.objs) if (o) consider(o);
      }
    }
    for (const c of g.traffic.cars) if (c.active) consider(c.obj);
    for (const b of g.boats.list) if (b.active && b.up) consider(b.obj);
    for (const w of g.people.list) if (w.active) consider(w.obj);
    for (const t of g.trains.list) if (t.active) for (const o of t.loads) consider(o);
    for (const o of g.world.strays) consider(o);
  }
}
