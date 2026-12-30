/**
 * What lies around a real city, on its map: grey, and only to be looked at. The colours of the city go over into the
 * greys along its border, wherever that runs, and further out the greys go over into the paper.
 */
import { clamp } from '../core/math';
import { inside, type Pts } from '../sim/plan/shape';

/** A file made by tools/cities/around.ts. In `unit` metres: the first corner, then how far it is to each next one. */
export interface Around {
  name: string;
  notice: string;
  unit: number;
  /** Null where there is no sea. */
  land: number[][] | null;
  built: number[][];
  green: number[][];
  water: number[][];
  hills: number[][];
  /** The first number is the class: motorways, main roads, others. */
  roads: number[][];
  rails: number[][];
}

/** What everything is painted with. */
interface Colours {
  land: string;
  sea: string;
  green: string;
  built: string;
  hill: string;
  road: string;
  kerb: string;
  rail: string;
}
/** The greys, a little lighter than the map itself. */
export const PALE: Colours = { land: '#ededed', sea: '#d3d3d3', green: '#e0e0e0', built: '#cfcfcf', hill: '#d6d6d6', road: '#ffffff', kerb: '#b4b4b4', rail: '#9a9a9a' };
export const DIM: Colours = { land: '#353535', sea: '#222222', green: '#2d2d2d', built: '#444444', hill: '#444444', road: '#6c6c6c', kerb: '#262626', rail: '#7c7c7c' };

/** Metres to both sides of a road, by its class. */
const HALF = [13, 9, 6] as const;
/** One picture goes over into the other in steps of so many pixels, but not in more than so many steps. */
const STEP = 5;
const STEPS = 60;
/** How much of what lies around the city the middle of the view may cross. */
const FAR = 0.5;

/** The border of the city as the map needs it: how far away it is, and how far one may look beyond. */
export class Rim {
  /** Metres beyond the border that can be seen, and over which the colours and the picture fade. */
  readonly margin: number;
  readonly soft: number;
  readonly end: number;
  private path: Path2D | null = null;
  private readonly closed: Pts;

  constructor(private readonly pts: Pts) {
    const side = (k: number): number => {
      const v = pts.filter((_, i) => i % 2 === k);
      return Math.max(...v) - Math.min(...v);
    };
    const size = (side(0) + side(1)) / 2;
    this.margin = clamp(size / 2, 300, 4500);
    // The map of the city itself goes on for 170 metres.
    this.soft = clamp(size * 0.12, 90, 170);
    this.end = this.margin * 0.35;
    this.closed = [...pts, pts[0]!, pts[1]!];
  }

  /** The closest place on the border, and how far beyond it (x, z) is. Below zero in the city. */
  nearest(x: number, z: number): [x: number, z: number, beyond: number] {
    const p = this.closed;
    let [bx, bz, best] = [x, z, Infinity];
    for (let k = 2; k < p.length; k += 2) {
      const [ax, az] = [p[k - 2]!, p[k - 1]!];
      const [dx, dz] = [p[k]! - ax, p[k + 1]! - az];
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < best) [bx, bz, best] = [ax + dx * t, az + dz * t, d];
    }
    return [bx, bz, inside(this.pts, x, z) ? -best : best];
  }

  /** Metres beyond the border. Below zero in the city. */
  beyond(x: number, z: number): number {
    return this.nearest(x, z)[2];
  }

  /** The middle of the view, or the closest place to it where it may stay. */
  hold(x: number, z: number): [number, number] {
    const most = this.margin * FAR;
    const [bx, bz, d] = this.nearest(x, z);
    return d <= most ? [x, z] : [bx + ((x - bx) * most) / d, bz + ((z - bz) * most) / d];
  }

  /** Takes away what is painted up to `from` metres beyond the border, all of it, and less and less of it up to `to`. `thin` is how many metres a pixel has. */
  cut(ctx: CanvasRenderingContext2D, from: number, to: number, thin: number): void {
    if (!this.path) {
      line((this.path = new Path2D()), this.pts);
      this.path.closePath();
    }
    ctx.save();
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineJoin = ctx.lineCap = 'round';
    const steps = Math.round(clamp((to - from) / thin / STEP, 10, STEPS));
    const left = (k: number): number => {
      const t = (k - 0.5) / steps;
      return t * t * (3 - 2 * t);
    };
    // From the outside inwards, each time a little closer to the border.
    let was = 1;
    for (let k = steps; k >= 0; k--) {
      const now = k === 0 ? 0 : left(k);
      ctx.globalAlpha = 1 - now / was;
      ctx.lineWidth = Math.max(0.1, (from + ((to - from) * k) / steps) * 2);
      ctx.stroke(this.path);
      was = now;
    }
    ctx.globalAlpha = 1;
    ctx.fill(this.path);
    ctx.restore();
  }
}

function line(path: Path2D, p: Pts): void {
  path.moveTo(p[0]!, p[1]!);
  for (let k = 2; k < p.length; k += 2) path.lineTo(p[k]!, p[k + 1]!);
}

/** The shapes of a file, ready to be painted at any scale. */
export class Greyscale {
  private readonly land: Path2D | null;
  private readonly fills: [Path2D, 'green' | 'built' | 'sea'][];
  private readonly hills: Path2D;
  private readonly roads: Path2D[];
  private readonly rails: Path2D;

  constructor(a: Around) {
    const all = (list: readonly number[][], closed: boolean): Path2D => {
      const path = new Path2D();
      for (const q of list) {
        const p = [...q];
        for (let k = 2; k < p.length; k++) p[k]! += p[k - 2]!;
        line(path, p.map((v) => v * a.unit));
        if (closed) path.closePath();
      }
      return path;
    };
    this.land = a.land && all(a.land, true);
    this.fills = [[all(a.green, true), 'green'], [all(a.built, true), 'built'], [all(a.water, true), 'sea']];
    this.hills = all(a.hills, false);
    this.roads = HALF.map((_, c) => all(a.roads.filter((q) => q[0] === c).map((q) => q.slice(1)), false));
    this.rails = all(a.rails, false);
  }

  /** Paints a rectangle in metres. `thin` is how many of them a pixel has. */
  paint(ctx: CanvasRenderingContext2D, x: number, z: number, size: number, thin: number, g: Colours): void {
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.fillStyle = this.land ? g.sea : g.land;
    ctx.fillRect(x, z, size, size);
    ctx.fillStyle = g.land;
    if (this.land) ctx.fill(this.land, 'evenodd');
    for (const [path, what] of this.fills) {
      ctx.fillStyle = g[what];
      ctx.fill(path, 'evenodd');
    }
    ctx.strokeStyle = g.hill;
    ctx.lineWidth = Math.max(2, thin);
    ctx.stroke(this.hills);
    ctx.strokeStyle = g.rail;
    ctx.lineWidth = Math.max(4, thin * 1.4);
    ctx.stroke(this.rails);
    for (const [colour, more] of [[g.kerb, 1.4], [g.road, 0]] as const) {
      ctx.strokeStyle = colour;
      for (let c = HALF.length - 1; c >= 0; c--) {
        ctx.lineWidth = Math.max(HALF[c]! * 2, thin * (3 - c * 0.8)) + thin * more;
        ctx.stroke(this.roads[c]!);
      }
    }
  }
}
