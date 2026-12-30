/** Everything that is in the city right now, and what there is to say about it. */
import { en } from '../lang/en';
import type { Archetype } from '../sim/archetypes';
import type { Obj, World } from '../sim/world';
import { State } from '../sim/world';
import { massOf, scoreFor } from '../sim/rules';
import { ROLES } from '../sim/folk';
import type { Game } from '../sim/game';

/** What it is called in English. */
export const nameOf = (a: Archetype): string => (en.thing as Readonly<Record<string, string>>)[a.key] ?? a.key;

/** Heading of a thing, seen from above. */
export function yawOf(o: { qx: number; qy: number; qz: number; qw: number }): number {
  return Math.atan2(2 * (o.qx * o.qz + o.qw * o.qy), 1 - 2 * (o.qy * o.qy + o.qz * o.qz));
}

/** What stands in the city, by the squares it is loaded in. */
export function* standing(world: World): Generator<Obj> {
  for (const c of world.chunks.values()) for (const o of c.objs) if (o) yield o;
  yield* world.strays;
}

/** All of it: what stands, what drives, walks, swims, and what falls. */
export function* everything(g: Game): Generator<Obj> {
  const seen = new Set<Obj>();
  function* once(list: Iterable<Obj | null | undefined>): Generator<Obj> {
    for (const o of list) {
      if (!o || o.state === State.Gone || seen.has(o)) continue;
      seen.add(o);
      yield o;
    }
  }
  yield* once(standing(g.world));
  for (const c of g.traffic.cars) if (c.active) yield* once([c.obj, c.tow?.obj]);
  for (const c of g.highway.list) if (c.active) yield* once([c.obj]);
  for (const w of g.people.list) if (w.active) yield* once([w.obj]);
  for (const t of g.trains.list) if (t.active) yield* once([...t.cars, ...t.loads]);
  for (const t of g.trams.list) if (t.active) yield* once(t.coaches.map((c) => c.obj));
  for (const b of g.boats.list) if (b.active) yield* once([b.obj]);
  for (const b of g.bodies.list) if (b.active) yield* once([b.obj]);
}

const STATES: Readonly<Record<State, string>> = { [State.Still]: 'stands', [State.Loose]: 'loose, moved by gravity', [State.Driven]: 'moves by itself', [State.Gone]: 'gone', [State.Aloft]: 'stands on a roof' };
const m = (v: number): string => `${Number(v.toFixed(2))} m`;

/** What moves it, and what that is up to. */
function mover(g: Game, o: Obj): string[] {
  const car = g.traffic.cars.find((c) => c.active && c.obj === o);
  if (car) {
    const doing = [
      car.hunter ? 'follows the hole' : car.duty ? (car.duty.there ? 'busy at its call' : 'on its way to a call') : car.route ? `bus line ${car.route.number}` : 'ordinary traffic',
      car.visit && { come: 'about to turn in', in: 'turns in at a yard', stay: 'parked', go: 'on its way out of a yard' }[car.visit.phase],
      car.crash > 0 && `crashed, goes on in ${car.crash.toFixed(1)} s`,
      car.dwell >= 0 && 'at a stop',
      car.turn >= 0 && 'in a junction',
      car.held > 0 && `waits for people, ${car.held.toFixed(1)} s`,
      car.blocked > 0 && `something is in its way, ${car.blocked.toFixed(1)} s`,
      car.faced > 0 && `stands in front of the hole, ${car.faced.toFixed(1)} s`,
      car.waited > 0 && `waits at the junction, ${car.waited.toFixed(1)} s`,
    ].filter((t) => typeof t === 'string');
    return [`speed: ${car.v.toFixed(1)} of ${car.top.toFixed(1)} m/s`, `doing: ${doing.join('; ')}`, `road: ${car.line.kind} ${car.line.id}, lane ${car.lane + 1} of ${car.line.lanes}, ${m(car.s)} of ${m(car.line.length)}`];
  }
  const fast = g.highway.list.find((c) => c.active && c.obj === o);
  if (fast) {
    const doing = [fast.bend ? 'turns' : fast.line.kind === 'ramp' ? 'on a ramp' : 'on the motorway', fast.high && 'on a bridge', fast.exit && 'wants to leave', fast.want !== fast.off && 'changes lanes', fast.waits > 0 && `stands, ${fast.waits.toFixed(1)} s`].filter((t) => typeof t === 'string');
    return [`speed: ${fast.v.toFixed(1)} of ${fast.top.toFixed(1)} m/s`, `doing: ${doing.join('; ')}`, `road: ${fast.line.kind} ${fast.line.id}, ${m(fast.off)} from the middle, ${m(fast.s)} of ${m(fast.line.length)}`];
  }
  const tow = g.traffic.cars.find((c) => c.active && c.tow?.obj === o)?.tow;
  if (tow) return [`speed: ${tow.v.toFixed(1)} m/s`, 'doing: hangs on the hook of a car'];
  const walker = g.people.list.find((w) => w.active && w.obj === o);
  if (walker) return [`speed: ${walker.v.toFixed(1)} of ${walker.speed.toFixed(1)} m/s`, `doing: ${walker.mode}${walker.waiting ? ', waits to cross' : ''}${walker.exposed ? ', on asphalt or rails' : ''}`, `going to: ${walker.tx.toFixed(1)}, ${walker.tz.toFixed(1)}`];
  const train = g.trains.list.find((t) => t.active && (t.cars.includes(o) || t.loads.includes(o)));
  if (train) {
    const doing = [train.kind, train.runaway && 'lost its engine', train.retreat && 'backs away', train.dwell >= 0 && 'at a station', train.blocked > 0 && `stands in front of something, ${train.blocked.toFixed(1)} s`, train.shock > 0 && 'brakes hard'].filter((t) => typeof t === 'string');
    return [`speed: ${train.v.toFixed(1)} m/s`, `doing: ${doing.join('; ')}`, `vehicles: ${train.cars.length}, sections held: ${train.holds.size}`];
  }
  const tram = g.trams.list.find((t) => t.active && t.coaches.some((c) => c.obj === o));
  if (tram) {
    const doing = [tram.broken && 'has lost a part of itself', tram.stranded > 0 && 'has no power', tram.dwell >= 0 && 'at a stop', tram.zone >= 0 && 'holds the end of a line', tram.blocked > 0 && `stands in front of something, ${tram.blocked.toFixed(1)} s`, tram.held > 0 && `behind somebody on foot, ${tram.held.toFixed(1)} s`].filter((t) => typeof t === 'string');
    return [`speed: ${tram.v.toFixed(1)} of ${tram.make.cruise} m/s`, `doing: ${doing.join('; ') || 'on its way'}`, `vehicles: ${tram.coaches.length}, still to get off: ${tram.off}`];
  }
  const boat = g.boats.list.find((b) => b.active && b.obj === o);
  if (boat) return [`speed: ${boat.v.toFixed(1)} of ${boat.kind.pace} m/s`, `doing: ${boat.kind.habit}${boat.rest > 0 ? ', rests' : ''}${boat.idle > 1 ? `, stuck for ${boat.idle.toFixed(0)} s` : ''}`, `free water ahead: ${m(boat.run)}`];
  const body = g.bodies.list.find((b) => b.active && b.obj === o);
  if (body) return [`speed: ${Math.hypot(body.vx, body.vy, body.vz).toFixed(1)} m/s`, `doing: ${body.eaten ? 'swallowed' : body.caught >= 0 ? `over the opening for ${body.caught.toFixed(1)} s` : 'loose'}`];
  return [];
}

/** What a thing is, line by line. */
export function describe(g: Game, o: Obj): string[] {
  const a = o.arch;
  const fits = o.need <= g.hole.r;
  return [
    `${nameOf(a)} (${a.key}, ${a.cat})`,
    `size: ${m(a.w * o.sx)} wide, ${m(a.d * o.sz)} long, ${m(a.h * o.sy)} high`,
    `needs: a hole of ${m(o.need)}, ${fits ? 'fits now' : `now ${m(g.hole.r)}`}`,
    `value: ${scoreFor(o.need, a.worth, 1)} points and ${Number(massOf(o.need, a.worth).toPrecision(3))} mass, without bonuses`,
    `state: ${STATES[o.state]}${a.solid ? ', people cannot walk through it' : ''}${o.riders > 0 ? `, ${o.riders} inside` : ''}${o.carrier ? `, carried by ${nameOf(o.carrier.arch)}` : ''}`,
    ...(a.cat === 'people' ? [`person: ${ROLES[o.job] ?? '?'}`] : []),
    ...mover(g, o),
    `place: ${o.x.toFixed(1)}, ${o.z.toFixed(1)}, ${m(o.y)} above the ground at ${m(g.world.land.surface(o.x, o.z))}`,
    `part of: ${o.chunk ? `square ${o.chunk.cx}, ${o.chunk.cz}, number ${o.index}` : 'nothing, it was put or left here'}`,
  ];
}
