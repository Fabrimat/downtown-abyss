/**
 * Watches a run and notes every time two vehicles are inside each other: cars, buses, sirens, mixers, the
 * survey crawler, machines on the fields, whatever is parked or lies about, and trains. It only looks at what
 * stands where, never at what the simulation says about it, so it cannot be talked out of what it sees.
 */
import type { Game } from '../src/sim/game';
import type { Car } from '../src/sim/traffic';
import { State, type Chunk, type Obj } from '../src/sim/world';

/** Metres that two vehicles may be inside each other: mirrors, and boxes that are a little larger than what is drawn. */
export const TOLERANCE = 0.25;
/** Deeper than this it is no longer a bump, whatever the reason was. */
export const DEEP = 1;
/** Seconds apart before the same two count as a new event. */
const PAUSE = 1;
/** Afloat, or on its way there. */
const WET = new Set(['boat', 'barge', 'rowboat', 'pedalo', 'sailboat', 'tug', 'trawler', 'ferry', 'freighter', 'yacht']);

type Kind = 'car' | 'crawler' | 'machine' | 'parked' | 'wreck' | 'loose' | 'train' | 'tram';

interface Thing {
  kind: Kind;
  obj: Obj;
  car: Car | null;
  x: number;
  z: number;
  /** Where its front points to. */
  fx: number;
  fz: number;
  hw: number;
  hd: number;
}

export interface Event {
  what: string;
  /** An accident that the game knows about. */
  crash: boolean;
  from: number;
  last: number;
  /** Seconds inside each other, how deep at most, and how far they moved against each other meanwhile. */
  time: number;
  deep: number;
  slid: number;
  x: number;
  z: number;
  /** For whoever has to find out why. */
  note: string;
}

export interface Tally {
  events: Event[];
  /** Hours of the run, and hours that all vehicles of the traffic were on the road together. */
  hours: number;
  driven: number;
  crashes: number;
  accidents: { what: string; note: string }[];
  /** Whoever stood somewhere for a long time. */
  waits: string[];
  /** For the average speed and the share of those who stand. */
  metres: number;
  stood: number;
}

export const tally = (): Tally => ({ events: [], hours: 0, driven: 0, crashes: 0, accidents: [], waits: [], metres: 0, stood: 0 });

/** How far two boxes are inside each other: the shortest way apart, in metres. */
function depth(a: Thing, b: Thing): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let least = Infinity;
  for (let k = 0; k < 4; k++) {
    const t = k < 2 ? a : b;
    const ux = k % 2 ? t.fz : t.fx;
    const uz = k % 2 ? -t.fx : t.fz;
    const ra = Math.abs(a.fx * ux + a.fz * uz) * a.hd + Math.abs(a.fz * ux - a.fx * uz) * a.hw;
    const rb = Math.abs(b.fx * ux + b.fz * uz) * b.hd + Math.abs(b.fz * ux - b.fx * uz) * b.hw;
    least = Math.min(least, ra + rb - Math.abs(dx * ux + dz * uz));
    if (least <= 0) return 0;
  }
  return least;
}

function thing(kind: Kind, obj: Obj, car: Car | null = null): Thing {
  let fx = 2 * (obj.qx * obj.qz + obj.qw * obj.qy);
  let fz = 1 - 2 * (obj.qx * obj.qx + obj.qy * obj.qy);
  const l = Math.hypot(fx, fz) || 1;
  fx /= l;
  fz /= l;
  return { kind, obj, car, x: obj.x, z: obj.z, fx, fz, hw: (obj.arch.w * obj.sx) / 2, hd: (obj.arch.d * obj.sz) / 2 };
}

/** On its wheels, more or less. What has tipped over has no box on the ground worth measuring. */
const upright = (o: Obj): boolean => 1 - 2 * (o.qx * o.qx + o.qz * o.qz) > 0.8 && Math.abs(o.y) < 0.6;

export class Watch {
  readonly out: Tally;
  private readonly open = new Map<string, Event & { a: Thing; before: number }>();
  private readonly ids = new WeakMap<object, number>();
  private readonly born = new Map<Car, { obj: Obj; t: number }>();
  /** Seconds since each car last had an accident. */
  private readonly hit = new Map<Car, number>();
  private readonly waits = new Map<Car, number>();
  private readonly parked = new Map<Chunk, Obj[]>();
  private next = 1;
  private crashes: number;
  private t = 0;

  constructor(private readonly game: Game, out: Tally = tally()) {
    this.out = out;
    this.crashes = game.traffic.crashes;
    for (const c of game.traffic.cars) if (c.active) this.born.set(c, { obj: c.obj, t: -99 });
    const { onCrash } = game.traffic;
    game.traffic.onCrash = (x, z, v) => {
      this.accident(x, z, v);
      onCrash(x, z, v);
    };
  }

  /** Who had this accident, and how. */
  private accident(x: number, z: number, v: number): void {
    const { game, out } = this;
    const close = (o: Obj): number => Math.hypot(o.x - x, o.z - z);
    const cars = game.traffic.cars.filter((c) => c.active && close(c.obj) < 9).sort((a, b) => close(a.obj) - close(b.obj)).slice(0, 2);
    const loose = game.bodies.list.filter((b) => b.active && b.obj.need >= 0.9 && close(b.obj) < 7).sort((a, b) => close(a.obj) - close(b.obj))[0];
    // The place is halfway between the two.
    const thrown = loose && cars[0] && (!cars[1] || close(loose.obj) < close(cars[1].obj));
    const what = thrown ? 'hit by something loose' : cars.length < 2 ? 'other' : cars.some((c) => c.blind) ? 'did not look' : `cars, ${this.name(thing('car', cars[0]!.obj, cars[0]), thing('car', cars[1]!.obj, cars[1]))}`;
    out.accidents.push({ what, note: `${what} at ${v.toFixed(1)} m/s, ${x.toFixed(0)},${z.toFixed(0)}, second ${this.t.toFixed(1)}, hole ${Math.hypot(x - game.hole.x, z - game.hole.z).toFixed(0)} m, r ${game.hole.r.toFixed(1)} | ${cars.map((c) => tell(thing('car', c.obj, c))).join(' | ')}${loose ? ` | loose ${loose.obj.arch.key} need ${loose.obj.need.toFixed(1)}, age ${loose.age.toFixed(1)}, ${Math.hypot(loose.vx, loose.vz).toFixed(1)} m/s` : ''}` });
  }

  private id(o: object): number {
    let n = this.ids.get(o);
    if (!n) this.ids.set(o, (n = this.next++));
    return n;
  }

  /** Call after every step. */
  look(dt: number): void {
    const { game, out } = this;
    this.t += dt;
    out.hours += dt / 3600;
    out.crashes += game.traffic.crashes - this.crashes;
    this.crashes = game.traffic.crashes;
    const moving: Thing[] = [];
    for (const c of game.traffic.cars) {
      if (!c.active) continue;
      if (this.born.get(c)?.obj !== c.obj) {
        this.born.set(c, { obj: c.obj, t: this.t });
        this.hit.delete(c);
      }
      if (c.crash > 0) this.hit.set(c, this.t);
      moving.push(thing('car', c.obj, c));
      out.driven += dt / 3600;
      out.metres += c.v * dt;
      if (c.v < 0.1) out.stood += dt / 3600;
      const wait = c.v < 0.1 && !c.hunter && !c.duty?.there ? (this.waits.get(c) ?? 0) + dt : 0;
      this.waits.set(c, wait);
      // A siren that stands for ten seconds is as bad as anybody else who does for thirty.
      const most = c.duty ? 10 : 30;
      if (wait > most && wait - dt <= most) out.waits.push(`${this.t.toFixed(1)} s, hole ${Math.hypot(c.obj.x - game.hole.x, c.obj.z - game.hole.z).toFixed(0)} m: ${tell(thing('car', c.obj, c))} waited ${c.waited.toFixed(0)}${c.foe ? ` behind ${tell(thing('car', c.foe.obj, c.foe))}` : ''}`);
    }
    const { rover } = game.field;
    if (rover.active) moving.push(thing('crawler', rover.obj!));
    for (const b of game.bodies.list) if (b.active && b.caught < 0 && !b.eaten && b.obj.arch.cat === 'vehicles' && !WET.has(b.obj.arch.key) && upright(b.obj)) moving.push(thing('loose', b.obj));
    for (const t of game.trains.list) if (t.active) for (const o of t.cars) moving.push(thing('train', o));
    for (const t of game.trams.list) for (const c of t.coaches) moving.push(thing('tram', c.obj));
    for (let a = 0; a < moving.length; a++) for (let b = a + 1; b < moving.length; b++) this.pair(moving[a]!, moving[b]!, dt);
    for (const c of this.parked.keys()) if (game.world.chunks.get(c.key) !== c) this.parked.delete(c);
    for (const c of game.world.chunks.values()) {
      let list = this.parked.get(c);
      if (!list) this.parked.set(c, (list = c.objs.filter((o): o is Obj => o?.arch.cat === 'vehicles' && !WET.has(o.arch.key))));
      for (const o of list) if (o.chunk === c && o.state === State.Still) this.against(moving, thing(o.riders > 0 ? 'machine' : 'parked', o), dt);
    }
    for (const o of game.world.strays) if (o.arch.cat === 'vehicles' && !WET.has(o.arch.key) && o.state === State.Still && upright(o)) this.against(moving, thing('wreck', o), dt);
    for (const [key, e] of this.open) {
      // Taken along by what hit it: that was an accident as well.
      if (this.t - e.last < 0.1 && e.a.car && e.a.obj.state === State.Loose && out.crashes > e.before) e.crash = true;
      if (this.t - e.last > PAUSE) this.open.delete(key);
    }
  }

  private against(moving: readonly Thing[], b: Thing, dt: number): void {
    for (const a of moving) this.pair(a, b, dt);
  }

  private pair(a: Thing, b: Thing, dt: number): void {
    const dx = a.x - b.x;
    const dz = a.z - b.z;
    const r = a.obj.reach + b.obj.reach;
    if (dx * dx + dz * dz > r * r || (a.kind === b.kind && (a.kind === 'train' || a.kind === 'tram'))) return;
    // Nothing collides in there but with the ground, and what slides to the hole is about to be eaten.
    if (a.kind === 'loose' && b.kind !== 'car' && b.kind !== 'train') return;
    const d = depth(a, b);
    if (d <= TOLERANCE) return;
    const [p, q] = [this.id(a.obj), this.id(b.obj)];
    const key = p < q ? `${p} ${q}` : `${q} ${p}`;
    let e = this.open.get(key);
    if (!e) {
      const { x: hx, z: hz } = this.game.hole;
      e = { what: this.name(a, b), crash: false, from: this.t, last: this.t, time: 0, deep: 0, slid: 0, x: a.x, z: a.z, a: a.kind === 'car' ? a : b, before: this.out.crashes, note: `${tell(a)} | ${tell(b)} | hole ${Math.hypot(a.x - hx, a.z - hz).toFixed(0)} m` };
      this.open.set(key, e);
      this.out.events.push(e);
    }
    e.last = this.t;
    e.time += dt;
    e.deep = Math.max(e.deep, d);
    const [va, vb] = [speed(a), speed(b)];
    e.slid += Math.hypot(a.fx * va - b.fx * vb, a.fz * va - b.fz * vb) * dt;
    if (this.crashed(a) && this.crashed(b)) e.crash = true;
  }

  /** What is not in the traffic cannot say that it had an accident: the other one has to. */
  private crashed(a: Thing): boolean {
    return !a.car || this.t - (this.hit.get(a.car) ?? -99) < 12;
  }

  private name(a: Thing, b: Thing): string {
    if (a.kind !== 'car') [a, b] = [b, a];
    const [c, o] = [a.car, b.car];
    if (!c) return `${a.kind} and ${b.kind}`;
    if (!o) return b.kind === 'train' ? 'level crossing' : b.kind;
    if (Math.min(this.t - this.born.get(c)!.t, this.t - this.born.get(o)!.t) < 0.5) return 'appearing';
    if (c.swing > 0 || o.swing > 0) return 'turning round';
    if (this.crashed(a) || this.crashed(b)) return 'after a crash';
    if (c.duty ?? o.duty) return c.rushing || o.rushing ? 'siren' : 'siren at work';
    if (c.aside || o.aside || c.pull > 0.6 || o.pull > 0.6) return 'making way';
    if (c.halt || o.halt) return 'bus stop';
    if (c.turn >= 0 && o.turn >= 0) return c.ahead !== o.ahead ? 'two junctions' : c.line === o.line && c.dir === o.dir ? 'junction, same road' : 'junction';
    if (c.turn >= 0 || o.turn >= 0) {
      const [t, s] = c.turn >= 0 ? [c, o] : [o, c];
      if (s.line === t.next && s.dir === t.nextDir) return s.lane === t.nextLane ? 'junction, way out' : 'junction, other lane';
      return s.line === t.line && s.dir === t.dir ? 'junction, way in' : 'junction, passing by';
    }
    if (c.line === o.line) return c.dir !== o.dir ? 'head-on' : c.lane !== o.lane ? 'lanes' : 'queue';
    return 'two roads';
  }
}

function speed(a: Thing): number {
  return a.car ? a.car.v : 0;
}

function tell(a: Thing): string {
  const c = a.car;
  const o = a.obj;
  return `${a.kind} ${o.arch.key}${c ? ` ${c.line.kind}${c.line.id % 1000} dir ${c.dir} lane ${c.lane} s ${c.s.toFixed(1)}/${c.line.length.toFixed(0)} turn ${c.turn.toFixed(1)}/${c.turnLen.toFixed(1)} way ${c.way} v ${c.v.toFixed(1)} pull ${c.pull.toFixed(1)}${c.hunter ? ' hunter' : ''}${c.blind ? ' blind' : ''}${c.swing > 0 ? ' swing' : ''}${c.spared > 0 ? ' spared' : ''} blocked ${c.blocked.toFixed(1)}` : ''}`;
}

/** An event that nobody would take for an accident. */
export const wrong = (e: Event): boolean => !e.crash || e.deep > DEEP;

export interface Row {
  what: string;
  n: number;
  perHour: number;
  /** For a hundred vehicles on the road for an hour. */
  per100: number;
  time: number;
  deep: number;
}

export function rows(t: Tally, which: (e: Event) => boolean = wrong): Row[] {
  const by = new Map<string, Event[]>();
  for (const e of t.events) if (which(e)) by.set(e.what, [...(by.get(e.what) ?? []), e]);
  const row = (what: string, list: Event[]): Row => ({
    what,
    n: list.length,
    perHour: list.length / t.hours,
    per100: (list.length / t.driven) * 100,
    time: list.reduce((n, e) => n + e.time, 0) / Math.max(1, list.length),
    deep: list.reduce((n, e) => Math.max(n, e.deep), 0),
  });
  return [...[...by].map(([what, list]) => row(what, list)).sort((a, b) => b.n - a.n), row('all', [...by.values()].flat())];
}

export function report(name: string, t: Tally): string {
  const line = (r: Row): string => `| ${r.what} | ${r.n} | ${r.perHour.toFixed(1)} | ${r.per100.toFixed(1)} | ${r.time.toFixed(1)} | ${r.deep.toFixed(2)} |`;
  const causes = new Map<string, number>();
  for (const { what } of t.accidents) causes.set(what, (causes.get(what) ?? 0) + 1);
  return [
    `${name}:${t.hours.toFixed(2)} h, ${(t.driven / t.hours).toFixed(0)} vehicles, ${(t.metres / t.driven / 3600).toFixed(2)} m/s, ${((100 * t.stood) / t.driven).toFixed(1)}% stand, accidents ${(t.crashes / t.hours).toFixed(1)} an hour`,
    '| Situation | Events | Per hour | Per hour and 100 vehicles | Seconds each | Deepest, m |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows(t).map(line),
    `contacts of a real accident, no deeper than ${DEEP} m: ${t.events.filter((e) => !wrong(e)).length}; accidents: ${[...causes].sort((a, b) => b[1] - a[1]).map(([what, n]) => `${what} ${n}`).join(', ') || 'none'}; long waits: ${t.waits.length}`,
  ].join('\n');
}
