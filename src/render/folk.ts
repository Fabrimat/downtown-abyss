/**
 * The people of the city, and what they have dropped. The simulation says who somebody is, where
 * they are and what they are busy with (sim/folk.ts). From that, and from how fast they really move,
 * this picks their movements. The feet follow the distance covered, so they never slide.
 */
import type { Camera, Group } from 'three';
import { clamp, damp, turnTo } from '../core/math';
import { hash01 } from '../core/rng';
import { AID, AIDS, Act, DEEP, HELD, ROLES } from '../sim/folk';
import type { Terrain } from '../sim/terrain';
import { State, type Obj } from '../sim/world';
import { Crowd, loose, type Figure, type Person } from './figures';
import { PERCH, euler, rotate, type ClipName, type Turn, type Vec } from './gait';
import { DYE, PIECES, STEP, make } from './tailor';
import { dress, dressApart, HABITS, suit, type Climate, type Habit, type Look } from './wardrobe';

/** How somebody lies on the land: filled by whoever knows the slopes, see `lay` in stage.ts. */
export interface Bed {
  /** Height of the land, its slope, and the turn of the object with the slope in it. */
  y: number;
  ground: number;
  gx: number;
  gz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** Height of the seat of benches, chairs and logs. */
const SEAT = 0.5;
/** How somebody sits on each kind of saddle. */
const SADDLES: Readonly<Partial<Record<Act, keyof typeof PERCH>>> = { [Act.Scoot]: 'scoot', [Act.Motor]: 'motor', [Act.Cruise]: 'cruise', [Act.Pillion]: 'pillion', [Act.Pedal]: 'pedal', [Act.Race]: 'race' };

/** One person, or one thing on the ground. */
class Puppet {
  person: Person | null = null;
  thing: Figure | null = null;
  /** Where the figure was a frame ago. */
  x = NaN;
  z = NaN;
  yaw = 0;
  pace = 0;
  held = -1;
  /** What it is dressed for. */
  job = -1;
  habit: Habit | null = null;
  /** Seconds until the hands do something else. */
  mind = 0;
  busy = true;
  /** Some shriek, some film. */
  nerve = 0;
  /** Has a wheelchair that drives by itself. */
  motor = false;
  constructor(readonly obj: Obj) {}
}

interface Rest {
  turn: Turn;
  /** From the middle of its foot to its grip. */
  at: Vec;
}

/** What stays the right way up on the ground: on its side it would be hard to tell what it is. */
const LEVEL: ReadonlySet<Habit['item']> = new Set<Habit['item']>(['pizza', 'pizzabox', 'hamburger', 'sandwich', 'doughnut', 'croissant', 'hotdog']);

/** How each thing lies on the ground: flat, with its grip somewhere beside it. */
const resting = new Map<string, Rest>();
export function rest(item: Habit['item']): Rest {
  let r = resting.get(item);
  if (r) return r;
  const { data } = make(PIECES.item[item], false);
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += STEP) {
    for (let k = 0; k < 3; k++) {
      lo[k] = Math.min(lo[k]!, data[i + k]!);
      hi[k] = Math.max(hi[k]!, data[i + k]!);
    }
  }
  const size = lo.map((v, k) => hi[k]! - v);
  const mid: Vec = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2];
  // The thinnest side goes down.
  const flat = LEVEL.has(item) ? 1 : size[0]! < size[2]! ? 0 : 2;
  const turn = flat === 0 ? euler(0, 0, Math.PI / 2) : flat === 2 ? euler(Math.PI / 2) : euler(0);
  const c = rotate(turn, mid);
  r = { turn, at: [-c[0], -c[1] + size[flat]! / 2, -c[2]] };
  resting.set(item, r);
  return r;
}

/** Metres within which nobody should look like somebody else, and how many people keep their clothes. */
const NEXT = 9;
const WARDROBE = 1500;

export class Folk {
  readonly crowd = new Crowd();
  private readonly puppets: Puppet[] = [];
  private readonly of = new Map<Obj, Puppet>();
  private readonly worn = new Map<number, Look>();
  /** Who somebody turned out to be. Whoever changes for another job stays the same person. */
  private readonly bodies = new Map<number, number>();
  /** Fewer arms in the air, and nobody dances. */
  calm = false;

  constructor(private readonly bed: (o: Obj) => Bed) {}

  get group(): Group {
    return this.crowd.group;
  }

  add(o: Obj): void {
    const p = new Puppet(o);
    this.of.set(o, p);
    this.puppets.push(p);
  }

  remove(o: Obj): void {
    const p = this.of.get(o);
    if (!p) return;
    this.of.delete(o);
    const last = this.puppets.pop()!;
    if (last !== p) this.puppets[this.puppets.indexOf(p)] = last;
    if (p.person) this.crowd.remove(p.person);
    if (p.thing) this.crowd.things.splice(this.crowd.things.indexOf(p.thing), 1);
  }

  clear(): void {
    this.of.clear();
    // The next run may be in another season.
    this.worn.clear();
    this.bodies.clear();
    this.puppets.length = 0;
    this.crowd.people.length = this.crowd.things.length = 0;
  }

  /** Everybody goes and changes, there and then. Only for the title: in a run people keep their clothes. */
  change(): void {
    this.worn.clear();
    for (const p of this.puppets) {
      if (p.person) this.strip(p);
    }
  }

  /** What is drawn for an object. */
  figure(o: Obj): Person | Figure | null {
    const p = this.of.get(o);
    return p?.person ?? p?.thing ?? null;
  }

  /** Moves everybody on by a frame. `fade` says how large each kind of object is drawn. */
  update(dt: number, hx: number, hz: number, r: number, land: Terrain, fade: (o: Obj) => number): void {
    for (const p of this.puppets) {
      const { obj: o } = p;
      if (o.arch.cat === 'people') {
        if (p.person && p.job !== o.job) this.strip(p);
        const person = p.person ?? this.enter(p);
        person.fade = fade(o);
        if (person.fade > 0) this.act(p, person, dt, hx, hz, r, land);
      } else {
        const thing = p.thing ?? this.lay(p);
        thing.fade = fade(o);
        this.put(p, thing);
      }
    }
  }

  /** Off with the old clothes. The new ones are put on with the next picture. */
  private strip(p: Puppet): void {
    this.crowd.remove(p.person!);
    p.person = null;
    // The new one has empty hands and has not found the ground yet.
    p.held = -1;
    p.pace = 0;
  }

  draw(camera: Camera, pixels: number, ox: number, oz: number): void {
    this.crowd.flush(camera, pixels, ox, oz);
  }

  private enter(p: Puppet): Person {
    const o = p.obj;
    const person = this.crowd.add(this.wear(o));
    p.person = person;
    p.job = o.job;
    p.nerve = hash01(o.look, 6);
    p.motor = hash01(o.look, 8) < 0.4;
    p.mind = 2 + 6 * hash01(o.look, 5);
    p.yaw = 2 * Math.atan2(o.qy, o.qw);
    p.x = o.x;
    p.z = o.z;
    if (person.look.aid === 'stick') person.hold('stick');
    return person;
  }

  /** What the weather asks for. Those who are out already keep what they have on. */
  climate: Climate = 'mild';

  /** What somebody has on: once chosen it stays, and it is not what somebody next to them wears. */
  private wear(o: Obj): Look {
    const key = o.look * 512 + o.job * 8 + o.aid;
    let look = this.worn.get(key);
    if (look) return look;
    const body = this.bodies.get(o.look);
    if (body === undefined) {
      const near: Look[] = [];
      for (const q of this.puppets) if (q.person && Math.abs(q.obj.x - o.x) < NEXT && Math.abs(q.obj.z - o.z) < NEXT) near.push(q.person.look);
      look = dressApart(o.look, near, ROLES[o.job], AIDS[o.aid], this.climate);
      this.bodies.set(o.look, look.seed);
      if (this.bodies.size > WARDROBE) this.bodies.delete(this.bodies.keys().next().value!);
    } else look = suit(dress(body, ROLES[o.job], AIDS[o.aid]), this.climate);
    this.worn.set(key, look);
    // The one from longest ago has long been out of the picture.
    if (this.worn.size > WARDROBE) this.worn.delete(this.worn.keys().next().value!);
    return look;
  }

  /** Something that has just left a hand. It keeps the colours that its owner chose. */
  private lay(p: Puppet): Figure {
    const o = p.obj;
    const habit = HABITS[HELD[o.held] as keyof typeof HABITS] ?? HABITS.bag;
    const { dyes } = this.wear(o);
    p.habit = habit;
    p.thing = loose(habit.item, dyes[DYE.item]!, dyes[DYE.hat]);
    this.crowd.things.push(p.thing);
    return p.thing;
  }

  private put(p: Puppet, f: Figure): void {
    const o = p.obj;
    const b = this.bed(o);
    const { turn, at } = rest(p.habit!.item);
    const { qx, qy, qz, qw } = b;
    // The turn of the object with its way of lying first, written out to make no garbage.
    f.qx = qw * turn[0] + qx * turn[3] + qy * turn[2] - qz * turn[1];
    f.qy = qw * turn[1] - qx * turn[2] + qy * turn[3] + qz * turn[0];
    f.qz = qw * turn[2] + qx * turn[1] - qy * turn[0] + qz * turn[3];
    f.qw = qw * turn[3] - qx * turn[0] - qy * turn[1] - qz * turn[2];
    const tx = 2 * (qy * at[2] - qz * at[1]);
    const ty = 2 * (qz * at[0] - qx * at[2]);
    const tz = 2 * (qx * at[1] - qy * at[0]);
    f.x = o.x + (at[0] + qw * tx + qy * tz - qz * ty) * f.fade;
    f.y = b.y + o.y + (at[1] + qw * ty + qz * tx - qx * tz) * f.fade;
    f.z = o.z + (at[2] + qw * tz + qx * ty - qy * tx) * f.fade;
    f.ground = b.ground;
    f.gx = b.gx;
    f.gz = b.gz;
    f.upright = false;
  }

  private act(p: Puppet, person: Person, dt: number, hx: number, hz: number, r: number, land: Terrain): void {
    const { obj: o } = p;
    const { look, motion } = person;
    if (p.held !== o.held) {
      p.held = o.held;
      const name = HELD[o.held]!;
      p.habit = name === 'none' ? null : HABITS[name];
      if (look.aid !== 'stick') person.hold(p.habit?.item ?? null);
    }
    let way = Math.hypot(o.x - p.x, o.z - p.z);
    if (way > 0 || !person.upright || o.act !== Act.Free || p.pace === 0) {
      person.ground = land.surface(o.x, o.z);
      land.slope(o.x, o.z);
      person.gx = land.gx;
      person.gz = land.gz;
    }
    // Put somewhere else at once: nothing that anybody has walked.
    if (way > 3) way = 0;
    p.x = person.x = o.x;
    p.z = person.z = o.z;
    if (dt > 0) p.pace += (way / dt - p.pace) * damp(8, dt);
    const { act } = o;

    // Whoever goes about in the water has the feet below its surface.
    if (o.state === State.Loose || (o.y < -0.05 && o.state !== State.Driven) || o.qx * o.qx + o.qz * o.qz > 1e-4) {
      // The solver, or whoever ran into them, turns the whole body.
      const b = this.bed(o);
      person.upright = false;
      person.y = b.y + o.y;
      person.qx = b.qx;
      person.qy = b.qy;
      person.qz = b.qz;
      person.qw = b.qw;
      person.lookX = person.lookY = 0;
      p.yaw = 2 * Math.atan2(o.qy, o.qw);
      if (look.aid === 'wheelchair') motion.play('roll', 'shock');
      else motion.play(act === Act.Flat ?'flat' : act === Act.Floor ? 'floor' : 'tumble');
      person.step(dt, 0);
      return;
    }
    person.upright = true;
    p.yaw = 2 * Math.atan2(o.qy, o.qw);
    person.setYaw(p.yaw);
    // Somebody small sits as high as everybody else, with the feet in the air.
    const saddle = SADDLES[act];
    // Children swim as high up as everybody else, and what had wheels lies on the bed.
    person.bare = look.aid !== 'dog' && o.aid === AID.none;
    person.plain = o.plain;
    person.afloat = o.y < -0.45;
    person.y = person.ground + Math.max(o.y, (Math.min(0, o.y + DEEP) - DEEP) * look.size) + (act === Act.Sit ? SEAT : saddle ? PERCH[saddle].seat : 0) * (1 - look.size);

    const ex = hx - o.x;
    const ez = hz - o.z;
    const far = Math.hypot(ex, ez) - r;
    // Whoever is close to it cannot help looking at it.
    const near = 7 + r * 0.9;
    const worry = clamp((near + 7 - far) / 7, 0, 1);
    const at = clamp(turnTo(p.yaw, Math.atan2(ex, ez)), -1.2, 1.2) * worry * (act === Act.Flee ? 0.6 : 1);
    person.lookX += (at - person.lookX) * damp(6, dt);
    person.lookY += (0.22 * worry - person.lookY) * damp(6, dt);

    p.mind -= dt;
    if (p.mind < 0) {
      p.busy = !p.busy;
      p.mind = p.busy ? 6 : 3.5;
    }
    this.pose(p, person, act, way, dt, worry > 0.5 && o.state === State.Still);
    // Away from it backwards: the wheels turn the other way.
    person.step(dt, act === Act.Back && look.aid === 'wheelchair' ? -way : way);
  }

  /** Movement of the body, and what head and arms do on top of it. */
  private pose(p: Puppet, person: Person, act: Act, way: number, dt: number, alarmed: boolean): void {
    const { look, motion } = person;
    // Whatever it was may lie in the water by now.
    const aid = person.bare ? 'none' : look.aid;
    const { habit } = p;
    const goes = way > dt * 0.12 && dt > 0 ? true : dt === 0 ? p.pace > 0.12 : false;
    const slow = 2.3 * Math.sqrt(look.size);
    let clip: ClipName;
    if (aid === 'wheelchair') return this.wheel(p, person, act, goes, alarmed);
    const saddle = SADDLES[act];
    if (saddle) return motion.play(saddle === 'pillion' || goes ? saddle : `${saddle}Wait`, 'none');
    // Those who hold on to something with both hands.
    const tied: ClipName | null = aid === 'pram' ? 'push' : aid === 'dog' ? 'leash' : null;
    switch (act) {
      case Act.Fall:
        return motion.play('fall');
      case Act.Floor:
        return motion.play('floor');
      case Act.Rise:
        return motion.play('rise');
      case Act.Trip:
        return motion.play('trip');
      case Act.Swim:
        return motion.play(goes ? 'swim' : 'tread');
      case Act.Climb:
        return motion.play('climb');
      case Act.Sit:
        return motion.play('sit', alarmed ? (p.nerve < 0.4 ? 'point' : p.nerve < 0.6 ? 'shock' : 'none') : habit ? this.manner(habit, p.busy) : p.nerve < 0.4 && p.busy ? 'talk' : 'none');
      case Act.Dance:
        if (!alarmed) return motion.play(this.calm ? 'stand' : 'dance', habit?.hold ?? 'none');
        break;
      case Act.Sweep:
        if (!goes && !alarmed) return motion.play('sweep');
        break;
      case Act.Hoe:
        if (!goes && !alarmed) return motion.play('dig');
        break;
      case Act.Fish:
        if (!alarmed) return motion.play('stand', 'cast');
        break;
      case Act.Help:
        return motion.play('stand', 'lend');
      case Act.Back:
        return motion.play(goes ? 'back' : 'stand', goes ? 'none' : (tied ?? 'shock'));
      case Act.Flee:
        clip = p.pace > slow * 0.9 || goes ? 'flee' : 'stand';
        return motion.play(clip, tied ?? (habit && habit.hold !== 'sip' && habit.hold !== 'lick' && habit.hold !== 'bite' && habit.hold !== 'read' ? this.manner(habit, false) : p.nerve < 0.4 && !this.calm ? 'panic' : 'none'));
      default:
    }
    if (goes) clip = p.pace > slow ? 'jog' : look.gait === 'jog' ? 'walk' : look.gait;
    else clip = aid === 'stick' ? 'lean' : 'stand';
    motion.play(clip, tied ?? this.hands(p, aid, act, goes, slow, alarmed));
  }

  /** What free hands do, on foot and on wheels alike. */
  private hands(p: Puppet, aid: Look['aid'], act: Act, goes: boolean, slow: number, alarmed: boolean): ClipName {
    const { habit } = p;
    const talks = act === Act.Talk || act === Act.Chat;
    if (goes) {
      if (act === Act.Wave) return 'wave';
      if (talks && !habit) return p.busy === (act === Act.Talk) ? 'talk' : 'none';
      return habit ? this.manner(habit, p.busy && p.pace <= slow) : 'none';
    }
    if (act === Act.Film) return habit?.hold === 'photo' ? 'photo' : 'film';
    if (act === Act.Point || (alarmed && p.nerve < 0.35)) return 'point';
    if (act === Act.Shock || (alarmed && p.nerve < 0.6)) return 'shock';
    if (act === Act.Wave) return 'wave';
    if (talks) return habit && !p.busy ? this.manner(habit, false) : p.busy === (act === Act.Talk) ? 'talk' : 'chat';
    if (habit) return this.manner(habit, act === Act.Use || p.busy);
    if ((act === Act.Rest || act === Act.Use) && aid !== 'stick') return p.nerve < 0.35 && aid !== 'wheelchair' ? 'akimbo' : p.nerve < 0.7 ? 'folded' : 'none';
    return 'none';
  }

  /**
   * The same in a wheelchair. Some chairs are pushed by hand and need both hands on the wheels while
   * they roll. Whoever holds something or talks on the way has one with a motor.
   */
  private wheel(p: Puppet, person: Person, act: Act, goes: boolean, alarmed: boolean): void {
    const { motion } = person;
    const { habit } = p;
    if (goes && (habit || act === Act.Talk || act === Act.Chat)) p.motor = true;
    const clip: ClipName = goes && !p.motor ? 'wheel' : 'roll';
    switch (act) {
      case Act.Fall:
      case Act.Floor:
      case Act.Rise:
        return motion.play('roll', act === Act.Floor ? 'shock' : 'none');
      case Act.Dance:
        if (!alarmed) return motion.play(this.calm ? 'roll' : 'jive', habit?.hold ?? 'none');
        break;
      case Act.Fish:
        if (!alarmed) return motion.play('roll', 'cast');
        break;
      case Act.Help:
        return motion.play('roll', 'lend');
      case Act.Back:
        return motion.play(clip, clip === 'wheel' ? 'none' : 'shock');
      case Act.Flee:
        return motion.play(clip, clip === 'wheel' ? 'none' : habit ? this.manner(habit, false) : p.nerve < 0.4 && !this.calm ? 'panic' : 'none');
      default:
    }
    const gesture = this.hands(p, 'wheelchair', act, goes, Infinity, alarmed);
    // One hand can leave the wheel for a moment.
    motion.play(clip, clip === 'roll' || gesture === 'wave' ? gesture : 'none');
  }

  /** Nobody drinks or reads while running. */
  private manner(h: Habit, busy: boolean): ClipName {
    switch (h.hold) {
      case 'text':
      case 'call':
      case 'film':
      case 'read':
      case 'photo':
        return busy ? h.hold : (h.idle ?? 'none');
      // With little motion food is only held.
      case 'bite':
        return this.calm ? 'snack' : 'bite';
      default:
        return h.hold;
    }
  }
}
