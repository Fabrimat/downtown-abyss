/**
 * Drawings over the city: roads, ways, boxes, squares and so on. All of it is drawn flat over the finished
 * picture, so it needs nothing from the renderer and hides nothing in it.
 */
import type { InstancedBufferAttribute } from 'three';
import { origin } from '../render/stage';
import type { View } from '../render/view';
import type { Game } from '../sim/game';
import type { Line, LineKind, Node } from '../sim/plan/net';
import { ROADS } from '../sim/plan/net';
import { TRACK, apart, crossing, zone } from '../sim/plan/rails';
import { laneAt, ride, walkAt } from '../sim/plan/streets';
import { aside } from '../sim/plan/yards';
import { CH } from '../sim/terrain';
import type { Archetype } from '../sim/archetypes';
import { State, type Obj } from '../sim/world';
import { describe, everything, standing, yawOf } from './things';

export const LAYERS = {
  roads: 'Roads and lanes',
  ways: 'Ways and aims',
  rails: 'Railway sections',
  shapes: 'Collision shapes',
  squares: 'Loaded squares',
  food: 'Food',
  height: 'Height',
  camera: 'Camera check',
  patches: 'Soft patches',
} as const;
export type Layer = keyof typeof LAYERS;

/** What the colours mean, shown under the switches. */
export const LEGEND: Readonly<Record<Layer, string>> = {
  roads: 'White edges, yellow lanes with arrows, green pavements where people walk. Blue: water, brown: railway. Dots are junctions.',
  ways: 'Yellow: vehicles, red: those that follow the hole, blue: with a siren, green: people, white: trains and trams, with red dots where others keep out of a junction for a tram, cyan: boats.',
  rails: 'Brown: the track. Green: free, red: held by a train. Rings are switches, crossings and ends of a track. Squares are signals.',
  shapes: 'Red: people cannot walk through it, white: everything else, yellow: loose, with its real box, cyan: the circle of a boat.',
  squares: 'The part of the city that exists. The numbers are those of the square.',
  food: 'Green: fits now, yellow: fits soon. The larger the dot, the more points.',
  height: 'Metres above or below the ground at the start, from blue over green to red.',
  camera: 'Green squares are in the picture for the game, red ones are not, so things may come and go there. Best seen with the free camera.',
  patches: 'The outline of every soft patch, with its margin dashed.',
};

const COLOURS: Readonly<Record<LineKind, string>> = { link: '#fff', street: '#fff', lane: '#e0c9a0', route: '#e0705a', edge: '#8888', rail: '#c98a5a', river: '#5ab4ff', shore: '#5ab4ff', open: '#5ab4ff', fast: '#6fe08a', ramp: '#b8e06f' };
/** Metres between two points of a line, so that it follows the land. */
const STEP = 9;
/** So far from the hole things are drawn, whatever can be seen. */
const FAR = 260;
/** How many things may have an outline at a time. */
const MOST = 1500;

/** What the overlay reads out of the renderer. `tests/views.test.ts` checks that it is still there. */
export interface Patches {
  count: number;
  place: InstancedBufferAttribute;
  shape: InstancedBufferAttribute;
  tint: InstancedBufferAttribute;
}

type Point = { x: number; y: number };
type Removing = { removed(o: Obj): void };

export class Overlay {
  readonly canvas = document.createElement('canvas');
  readonly on = new Set<Layer>();
  /** The thing somebody has tapped. */
  picked: Obj | null = null;
  private of: Game | null = null;
  private arch: Archetype | null = null;
  private readonly pen: CanvasRenderingContext2D;
  private readonly a: Point = { x: 0, y: 0 };
  private clean = true;
  private readonly watched = new WeakSet<object>();

  constructor(private readonly view: View) {
    this.pen = this.canvas.getContext('2d')!;
    this.canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none';
    this.canvas.setAttribute('aria-hidden', 'true');
  }

  /** After the picture of the game is finished. */
  draw(g: Game, visible: boolean): void {
    const { canvas, pen } = this;
    if (this.lost(g)) this.picked = null;
    const busy = visible && (this.on.size > 0 || this.picked !== null);
    if (!busy && this.clean) return;
    const ratio = Math.min(2, devicePixelRatio);
    const [w, h] = [Math.round(innerWidth * ratio), Math.round(innerHeight * ratio)];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.clearRect(0, 0, w, h);
    this.clean = !busy;
    if (!busy) return;
    pen.setTransform(ratio, 0, 0, ratio, 0, 0);
    pen.font = '11px ui-monospace, monospace';
    pen.lineJoin = 'round';
    const layers: Record<Layer, () => void> = {
      height: () => this.height(g),
      squares: () => this.squares(g),
      camera: () => this.camera(g),
      patches: () => this.patches(g),
      roads: () => this.roads(g),
      rails: () => this.rails(g),
      shapes: () => this.shapes(g),
      food: () => this.food(g),
      ways: () => this.ways(g),
    };
    for (const k of Object.keys(layers) as Layer[]) if (this.on.has(k)) layers[k]();
    this.label(g);
  }

  /** Takes the thing at this point of the page, or lets go of the one it had. */
  pick(g: Game, x: number, y: number): void {
    this.take(g, this.at(g, x, y));
  }

  take(g: Game, o: Obj | null): void {
    this.picked = o;
    this.of = g;
    this.arch = o?.arch ?? null;
    if (o) this.watch(g.world.stage as Removing);
  }

  /** Something that is destroyed can be somebody else before the next picture, so this has to be told at once. */
  private watch(stage: Removing): void {
    if (this.watched.has(stage)) return;
    this.watched.add(stage);
    const own = stage.removed.bind(stage);
    stage.removed = (o) => {
      if (o === this.picked) this.picked = null;
      own(o);
    };
  }

  /** Those around the hole, and if there are too many the closest ones. */
  private closest<T>(g: Game, all: Iterable<T>, at: (t: T) => readonly [number, number]): T[] {
    const { hole } = g;
    const list: [number, T][] = [];
    for (const t of all) {
      const [x, z] = at(t);
      if (this.near(g, x, z)) list.push([Math.hypot(x - hole.x, z - hole.z), t]);
    }
    if (list.length > MOST) list.sort((a, b) => a[0] - b[0]);
    return list.slice(0, MOST).map((e) => e[1]);
  }

  /** Things are used again once they are gone, and a new run has new ones. */
  private lost(g: Game): boolean {
    const o = this.picked;
    return o !== null && (g !== this.of || o.state === State.Gone || o.arch !== this.arch);
  }

  /** The thing that is closest to a point of the page, or null if there is none under the finger. */
  at(g: Game, x: number, y: number, reach = 34): Obj | null {
    let best: Obj | null = null;
    let least = Infinity;
    const top = { x: 0, y: 0 };
    for (const o of everything(g)) {
      if (!this.near(g, o.x, o.z) || !this.view.project(o.x, o.y, o.z, this.a) || !this.view.project(o.x, o.y + o.arch.h * o.sy, o.z, top)) continue;
      // Distance to the middle line of the thing, less what it is wide.
      const dy = top.y - this.a.y;
      const dx = top.x - this.a.x;
      const t = Math.min(1, Math.max(0, ((x - this.a.x) * dx + (y - this.a.y) * dy) / (dx * dx + dy * dy || 1)));
      const wide = Math.abs(dy) * (Math.min(o.arch.w * o.sx, o.arch.d * o.sz) / Math.max(0.1, o.arch.h * o.sy)) * 0.5;
      const away = Math.hypot(x - this.a.x - t * dx, y - this.a.y - t * dy);
      if (away > Math.max(reach, wide)) continue;
      // Of two that are hit the smaller one, which is harder to hit.
      const cost = away + Math.min(60, wide) * 0.5;
      if (cost < least) [least, best] = [cost, o];
    }
    return best;
  }

  // Tools to draw with

  private near(g: Game, x: number, z: number, more = 0): boolean {
    const { hole } = g;
    return Math.hypot(x - hole.x, z - hole.z) < Math.min(FAR, g.world.lens.range + 20) + more;
  }

  /** Begins or goes on with a line on the ground. Points behind the camera break it. */
  private path(points: Iterable<readonly [number, number, number?]>, close = false): void {
    const { pen, a } = this;
    pen.beginPath();
    let down = false;
    for (const [x, z, y] of points) {
      if (!this.view.project(x, y ?? 0, z, a)) {
        down = false;
        continue;
      }
      if (down) pen.lineTo(a.x, a.y);
      else pen.moveTo(a.x, a.y);
      down = true;
    }
    if (close) pen.closePath();
  }

  private stroke(colour: string, width = 1.5, dash: number[] = []): void {
    const { pen } = this;
    pen.setLineDash(dash);
    pen.lineWidth = width;
    pen.strokeStyle = colour;
    pen.stroke();
  }

  private fill(colour: string): void {
    this.pen.fillStyle = colour;
    this.pen.fill();
  }

  private dot(x: number, z: number, r: number, colour: string, y = 0): void {
    if (!this.view.project(x, y, z, this.a)) return;
    this.pen.beginPath();
    this.pen.arc(this.a.x, this.a.y, r, 0, 7);
    this.fill(colour);
  }

  private text(x: number, z: number, text: string, colour = '#fff', y = 0): void {
    if (!this.view.project(x, y, z, this.a)) return;
    const { pen, a } = this;
    const w = pen.measureText(text).width;
    pen.fillStyle = '#000a';
    pen.fillRect(a.x - w / 2 - 2, a.y - 7, w + 4, 14);
    pen.fillStyle = colour;
    pen.fillText(text, a.x - w / 2, a.y + 4);
  }

  /** Points beside a line, `off` metres to the right of it. */
  private *along(l: Line, dir = 1, off = 0, from = 0, to = l.length): Generator<[number, number]> {
    const n = Math.max(1, Math.ceil((to - from) / STEP));
    for (let k = 0; k <= n; k++) {
      const [x, z] = ride(l, dir, from + ((to - from) * k) / n, off);
      yield [x, z];
    }
  }

  private lines(g: Game): Set<Line> {
    const { x, z } = g.hole;
    const r = Math.min(FAR, g.world.lens.range);
    const out = new Set<Line>();
    for (const f of g.plan.around(x - r, z - r, x + r, z + r)) {
      for (const l of f.net.lines) {
        // Some are long: any part of them counts.
        for (let k = 0; k < l.pts.length; k += 2) {
          if (this.near(g, l.pts[k]!, l.pts[k + 1]!, 60)) {
            out.add(l);
            break;
          }
        }
      }
    }
    return out;
  }

  private *circle(x: number, z: number, r: number): Generator<[number, number]> {
    for (let k = 0; k <= 40; k++) yield [x + Math.cos((k * Math.PI) / 20) * r, z + Math.sin((k * Math.PI) / 20) * r];
  }

  /** The outline of a thing on the ground, and of its top. */
  private box(o: Obj, colour: string, tall: boolean): void {
    const yaw = yawOf(o);
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    const [w, d] = [(o.arch.w * o.sx) / 2, (o.arch.d * o.sz) / 2];
    const ring = (y: number): [number, number, number][] => [[-1, -1], [1, -1], [1, 1], [-1, 1], [-1, -1]].map(([i, k]) => [o.x + i! * w * c + k! * d * s, o.z - i! * w * s + k! * d * c, y]);
    const [low, high] = [ring(o.y), ring(o.y + o.arch.h * o.sy)];
    this.path(low);
    this.stroke(colour, 1.2);
    if (!tall) return;
    this.path(high);
    this.stroke(colour, 0.8);
    for (let k = 0; k < 4; k++) {
      this.path([low[k]!, high[k]!]);
      this.stroke(colour, 0.8);
    }
  }

  // Layers

  private roads(g: Game): void {
    const nodes = new Set<Node>();
    for (const l of this.lines(g)) {
      nodes.add(l.a).add(l.b);
      const colour = COLOURS[l.kind];
      if (!ROADS[l.kind]) {
        this.path(this.along(l));
        this.stroke(colour, l.kind === 'edge' ? 1 : 2);
        continue;
      }
      for (const dir of [1, -1]) {
        this.path(this.along(l, dir, l.half));
        this.stroke(colour, 1);
        this.path(this.along(l, dir, walkAt(l)));
        this.stroke('#6f6', 1, [3, 4]);
        for (let n = 0; n < l.lanes; n++) {
          const off = laneAt(l, n);
          this.path(this.along(l, dir, off));
          this.stroke('#ffd84a', 1, [6, 6]);
          const [x, z, dx, dz] = ride(l, dir, l.length / 2, off);
          this.path([[x - dx * 1.6 - dz, z - dz * 1.6 + dx], [x, z], [x - dx * 1.6 + dz, z - dz * 1.6 - dx]]);
          this.stroke('#ffd84a', 2);
        }
      }
      const [x, z] = ride(l, 1, l.length / 2, 0);
      if (this.near(g, x, z)) this.text(x, z, `${l.kind} ${l.id}`, colour);
    }
    for (const n of nodes) if (this.near(g, n.x, n.z)) this.dot(n.x, n.z, 3.5, '#f6f');
  }

  private ways(g: Game): void {
    for (const c of g.traffic.cars) {
      if (!c.active || c.inside) continue;
      const colour = c.hunter ? '#ff5a4a' : c.duty ? '#6ab8ff' : '#ffd84a';
      const points: [number, number][] = [[c.obj.x, c.obj.z]];
      const off = laneAt(c.line, c.lane);
      if (c.turn < 0) for (const p of this.along(c.line, c.dir, off, c.s, c.line.length)) points.push(p);
      if (c.next) for (const p of this.along(c.next, c.nextDir, laneAt(c.next, c.nextLane), Math.min(6, c.next.length / 2), Math.min(40, c.next.length))) points.push(p);
      this.path(points);
      this.stroke(colour, 2, c.next || c.turn >= 0 ? [] : [6, 4]);
      const end = points[points.length - 1]!;
      this.dot(end[0], end[1], 3, colour);
      if (c.duty && !c.duty.there) {
        this.path([end, [c.duty.x, c.duty.z]]);
        this.stroke(colour, 1, [2, 5]);
      }
    }
    for (const c of g.highway.list) {
      if (!c.active) continue;
      this.path([[c.obj.x, c.obj.z], ...(c.bend ? [] : this.along(c.line, c.dir, c.want, c.s, c.line.length))]);
      this.stroke('#8fd0ff', 2, c.exit ? [] : [6, 4]);
    }
    for (const w of g.people.list) {
      if (!w.active || w.mode === 'idle') continue;
      const points: [number, number][] = [[w.obj.x, w.obj.z]];
      for (let k = w.via.length - 2; k >= 0; k -= 2) points.push([w.via[k]!, w.via[k + 1]!]);
      points.push([w.tx, w.tz]);
      this.path(points);
      this.stroke(w.exposed ? '#ffb03a' : '#7dff7d', 1.2);
      this.dot(w.tx, w.tz, 2, '#7dff7d');
    }
    for (const t of g.trains.list) {
      if (!t.active) continue;
      for (const l of t.path) {
        this.path(this.leg(l));
        this.stroke('#fff', 2.5, [10, 5]);
      }
    }
    for (const t of g.trams.list) {
      if (!t.active) continue;
      this.path(g.trams.way(t));
      this.stroke('#fff', 2, [6, 4]);
      for (const p of t.path) if (p.claimed || p.bound) for (const w of p.ways) this.dot(w.x, w.z, 2, '#ff4a4a');
    }
    for (const b of g.boats.list) {
      if (!b.active) continue;
      const go = Math.min(60, Math.max(8, b.run));
      this.path([[b.obj.x, b.obj.z], [b.obj.x + Math.sin(b.want) * go, b.obj.z + Math.cos(b.want) * go]]);
      this.stroke('#5ff', 2);
    }
  }

  /** The way of a train on one line, on the track it takes there. */
  private *leg(l: Game['trains']['list'][number]['path'][number], from = 0, to = l.line.length): Generator<[number, number]> {
    const n = Math.max(1, Math.ceil((to - from) / STEP));
    for (let k = 0; k <= n; k++) {
      const s = from + ((to - from) * k) / n;
      const at = l.dir > 0 ? s : l.line.length - s;
      // The same place as in `Trains.point`.
      const [x, z] = ride(l.line, l.dir, s, l.lane ? aside(l.line, l.lane, at, l.dir) * l.dir : TRACK * apart(l.line, at, l.a, l.b));
      yield [x, z];
    }
  }

  private rails(g: Game): void {
    const held = new Map<number, number>();
    for (const [k, t] of g.trains.list.entries()) if (t.active) for (const z of t.holds) held.set(z, k);
    const nodes = new Set<Node>();
    for (const l of this.lines(g)) {
      if (l.kind !== 'rail') continue;
      nodes.add(l.a).add(l.b);
      this.path(this.along(l));
      this.stroke('#c98a5a', 2);
    }
    for (const n of nodes) {
      const rails = n.lines.filter((l) => l.kind === 'rail').length;
      const by = held.get(zone(n));
      // Everywhere else there is nothing to hold.
      if (rails === 2 && !crossing(n) && by === undefined) continue;
      this.path(this.circle(n.x, n.z, 7));
      this.stroke(by === undefined ? '#5dff5d' : '#ff4a4a', 3);
      if (by !== undefined) this.text(n.x, n.z, `train ${by + 1}`, '#ff9a9a');
    }
    for (const [k, t] of g.trains.list.entries()) {
      if (!t.active) continue;
      for (const l of t.path) {
        for (const q of l.gates) {
          this.path(this.leg(l, Math.max(0, q.lo - l.from), Math.min(l.line.length, q.hi - l.from)));
          this.stroke(t.holds.has(q.z) ? '#ff4a4a' : held.has(q.z) ? '#ff9a3a' : '#5dff5d', 5);
        }
      }
      const [first] = t.cars;
      if (first) this.text(first.x, first.z, `train ${k + 1}, ${t.v.toFixed(1)} m/s`, '#fff', 5);
    }
    for (const c of g.world.chunks.values()) {
      for (const m of c.data.semaphores) {
        const o = c.objs[m.item];
        if (!o || !this.view.project(o.x, 5, o.z, this.a)) continue;
        this.pen.beginPath();
        this.pen.rect(this.a.x - 5, this.a.y - 5, 10, 10);
        this.fill(g.trains.clear(m) ? '#5dff5d' : '#ff4a4a');
        this.stroke('#000', 1);
      }
    }
  }

  private shapes(g: Game): void {
    for (const o of this.closest(g, standing(g.world), (k) => [k.x, k.z])) this.box(o, o.arch.solid ? '#ff5a5a' : '#fffa', o.arch.solid);
    for (const c of g.traffic.cars) if (c.active) this.box(c.obj, '#fff', true);
    for (const c of g.highway.list) if (c.active) this.box(c.obj, '#fff', true);
    for (const w of g.people.list) if (w.active) this.box(w.obj, '#fffa', false);
    for (const t of g.trains.list) if (t.active) for (const o of t.cars) this.box(o, '#fff', true);
    for (const t of g.trams.list) if (t.active) for (const c of t.coaches) this.box(c.obj, '#fff', true);
    for (const b of g.boats.list) {
      if (!b.active) continue;
      this.path(this.circle(b.obj.x, b.obj.z, b.r));
      this.stroke('#5ff', 1.5);
    }
    const { land } = g.world;
    for (const b of g.bodies.list) {
      if (!b.active) continue;
      const { qx, qy, qz, qw } = b.obj;
      const corner = (i: number, j: number, k: number): [number, number, number] => {
        const [x, y, z] = [i * b.hx, j * b.hy, k * b.hz];
        const tx = 2 * (qy * z - qz * y);
        const ty = 2 * (qz * x - qx * z);
        const tz = 2 * (qx * y - qy * x);
        const px = b.px + x + qw * tx + qy * tz - qz * ty;
        const pz = b.pz + z + qw * tz + qx * ty - qy * tx;
        // Heights are counted from the ground under the middle, the projection counts from that under the corner.
        return [px, pz, b.py + y + qw * ty + qz * tx - qx * tz + land.surface(b.px, b.pz) - land.surface(px, pz)];
      };
      for (const j of [-1, 1]) {
        this.path([corner(-1, j, -1), corner(1, j, -1), corner(1, j, 1), corner(-1, j, 1), corner(-1, j, -1)]);
        this.stroke('#ffe04a', 1.5);
      }
      for (const [i, k] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
        this.path([corner(i, -1, k), corner(i, 1, k)]);
        this.stroke('#ffe04a', 1.5);
      }
    }
  }

  private *square(cx: number, cz: number, less = 0): Generator<[number, number]> {
    const n = 4;
    const at = (k: number): number => less + ((CH - 2 * less) * k) / n;
    for (let k = 0; k < n; k++) yield [cx * CH + at(k), cz * CH + less];
    for (let k = 0; k < n; k++) yield [(cx + 1) * CH - less, cz * CH + at(k)];
    for (let k = 0; k < n; k++) yield [(cx + 1) * CH - at(k), (cz + 1) * CH - less];
    for (let k = 0; k <= n; k++) yield [cx * CH + less, (cz + 1) * CH - at(k)];
  }

  private squares(g: Game): void {
    for (const c of g.world.chunks.values()) {
      this.path(this.square(c.cx, c.cz));
      this.stroke('#c9f', 1.5);
      this.text((c.cx + 0.5) * CH, (c.cz + 0.5) * CH, `${c.cx}, ${c.cz}`, '#e4ccff');
    }
  }

  private food(g: Game): void {
    const { r } = g.hole;
    for (const o of everything(g)) {
      if (o.need > r * 1.25 || !this.near(g, o.x, o.z)) continue;
      this.dot(o.x, o.z, 2 + Math.min(6, (4 * o.need) / r), o.need <= r ? '#4dff6acc' : '#ffd84acc', o.y + o.arch.h * o.sy);
    }
  }

  private height(g: Game): void {
    const { land, lens } = g.world;
    const step = Math.max(4, Math.round(lens.range / 14));
    const [i, j] = [Math.round(g.hole.x / step), Math.round(g.hole.z / step)];
    const n = Math.ceil(Math.min(FAR, lens.range) / step);
    for (let a = -n; a <= n; a++) {
      for (let b = -n; b <= n; b++) {
        const x = (i + a) * step;
        const z = (j + b) * step;
        if (!this.near(g, x, z)) continue;
        const h = land.ground(x, z);
        const colour = `hsl(${Math.round(210 - 210 * Math.min(1, Math.max(0, (h + 8) / 48)))} 100% 65%)`;
        if (((i + a) & 1) === 0 && ((j + b) & 1) === 0) this.text(x, z, h.toFixed(1), colour);
        else this.dot(x, z, 2, colour);
      }
    }
  }

  private camera(g: Game): void {
    const { land, lens, chunks } = g.world;
    for (const c of chunks.values()) {
      const seen = lens.seesBox(c.cx * CH, c.cz * CH, (c.cx + 1) * CH, (c.cz + 1) * CH, land.low(c.cx, c.cz), land.high(c.cx, c.cz), lens.margin);
      this.path(this.square(c.cx, c.cz, 0.6), true);
      this.fill(seen ? '#4dff6a22' : '#ff4a4a33');
      this.stroke(seen ? '#4dff6a' : '#ff4a4a', 1.5);
    }
    const { x, z } = g.hole;
    this.path(this.circle(x, z, lens.range));
    this.stroke('#fff', 2, [8, 6]);
    this.path(this.circle(x, z, lens.near));
    this.stroke('#ffd84a', 1.5, [3, 5]);
    this.text(x, z - lens.range, `range ${lens.range.toFixed(0)} m`);
  }

  private patches(g: Game): void {
    const { decals, bent } = this.view.stage as unknown as { decals: Patches; bent: Patches };
    for (const d of [decals, bent]) {
      const [p, s, t] = [d.place.array, d.shape.array, d.tint.array];
      // The fourth part of the tint is how dark it is.
      const seen = Array.from({ length: d.count }, (_, i) => i * 4).filter((k) => t[k + 3]! > 0);
      for (const k of this.closest(g, seen, (i) => [p[i]! + origin.x, p[i + 1]! + origin.z])) {
        const [x, z] = [p[k]! + origin.x, p[k + 1]! + origin.z];
        const [sin, cos] = [s[k]!, s[k + 1]!];
        // The rounder, the closer to an oval.
        const e = 2 / (2 + 6 * (1 - Math.min(1, Math.max(0, t[k]!))));
        const ring = function* (more: number): Generator<[number, number]> {
          for (let n = 0; n <= 24; n++) {
            const a = (n * Math.PI) / 12;
            const u = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * (p[k + 2]! + more);
            const v = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e * (p[k + 3]! + more);
            yield [x + u * cos + v * sin, z - u * sin + v * cos];
          }
        };
        this.path(ring(0));
        this.stroke('#f7f', 1.2);
        this.path(ring(s[k + 3]!));
        this.stroke('#f7f8', 0.8, [2, 3]);
      }
    }
  }

  /** The thing that was tapped, with its name beside it. */
  private label(g: Game): void {
    const o = this.picked;
    if (!o) return;
    this.box(o, '#ffe07a', true);
    if (!this.view.project(o.x, o.y + o.arch.h * o.sy, o.z, this.a)) return;
    const { pen } = this;
    const rows = describe(g, o).slice(0, 5);
    const w = Math.max(...rows.map((r) => pen.measureText(r).width)) + 10;
    const h = rows.length * 14 + 6;
    const x = Math.min(innerWidth - w - 4, Math.max(4, this.a.x - w / 2));
    const y = Math.max(4, this.a.y - h - 8);
    pen.fillStyle = '#181622e6';
    pen.fillRect(x, y, w, h);
    for (const [k, r] of rows.entries()) {
      pen.fillStyle = k === 0 ? '#ffe07a' : '#f2efe6';
      pen.fillText(r, x + 5, y + 15 + k * 14);
    }
  }
}
