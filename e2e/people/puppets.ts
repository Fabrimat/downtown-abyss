/**
 * Lets the people of a running game be played by the new figures: same places, same moods. Only
 * for the test page. It shows what the simulation already tells, and what it would have to add.
 */
import { clamp, damp } from '../../src/core/math';
import { hash, hash01 } from '../../src/core/rng';
import { Crowd, loose, turnTo, type Figure, type Person } from '../../src/render/figures';
import type { ClipName } from '../../src/render/gait';
import { origin } from '../../src/render/stage';
import { DYE, type Wear } from '../../src/render/tailor';
import type { View } from '../../src/render/view';
import { dressApart, type Aid, type Habit, type Look, type Role } from '../../src/render/wardrobe';
import type { Game } from '../../src/sim/game';
import type { Walker } from '../../src/sim/people';
import { State, type Obj } from '../../src/sim/world';

/** Who is likely to be seen in a part of the city. */
const LOCALS: Record<string, readonly Role[]> = {
  downtown: ['office', 'office', 'office', 'shopper', 'courier', 'tourist', 'police', 'smart', 'casual', 'nurse'],
  oldtown: ['tourist', 'tourist', 'shopper', 'shopper', 'casual', 'smart', 'police', 'cleaner', 'casual', 'pupil'],
  suburbs: ['casual', 'casual', 'shopper', 'pupil', 'pupil', 'courier', 'sport', 'nurse', 'smart', 'cleaner'],
  harbour: ['fisher', 'fisher', 'builder', 'casual', 'tourist', 'courier'],
  industry: ['builder', 'builder', 'casual', 'courier', 'cleaner', 'office'],
  park: ['sport', 'casual', 'casual', 'pupil', 'tourist', 'smart'],
  farmland: ['farmer', 'farmer', 'casual'],
};

interface Puppet {
  person: Person;
  x: number;
  z: number;
  yaw: number;
  habit: Habit | null;
  /** Seconds until the next change of mind about what the hands do. */
  mind: number;
  busy: boolean;
  pace: number;
  /** Sends the whole body along with the fear: some shriek, some film. */
  nerve: number;
}

/** A thing on its way from a hand to the pavement. */
interface Toss {
  f: Figure;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  rest: number;
}

/** How high the middle of a thing lies above the ground, and whether it ends on its side. */
export class Litter {
  private readonly tosses: Toss[] = [];

  constructor(private readonly crowd: Crowd) {}

  drop(p: Person, item: Wear['item'], yaw: number, speed: number): void {
    const { look } = p;
    const f = loose(item, look.dyes[DYE.item]!, look.dyes[DYE.hat]!);
    f.x = p.x - Math.cos(yaw) * 0.3 * look.size;
    f.z = p.z + Math.sin(yaw) * 0.3 * look.size;
    f.ground = p.ground;
    f.y = p.ground + 0.85 * look.size;
    f.setYaw(yaw);
    const hanging = item === 'bag' || item === 'groceries' || item === 'suitcase' || item === 'briefcase' || item === 'book';
    this.crowd.things.push(f);
    this.tosses.push({ f, vx: Math.sin(yaw) * speed * 0.5, vy: item === 'balloon' ? 2.2 : 1.6, vz: Math.cos(yaw) * speed * 0.5, spin: 0, rest: hanging ? 0.11 : 0.05 });
  }

  step(dt: number): void {
    for (const t of this.tosses) {
      const { f } = t;
      const up = f.y - f.ground;
      if (t.vy > 2) {
        // A balloon is gone.
        f.y += t.vy * dt;
        f.x += 0.5 * dt;
        continue;
      }
      if (up <= t.rest && t.vy <= 0) continue;
      t.vy -= 9.8 * dt;
      f.x += t.vx * dt;
      f.z += t.vz * dt;
      f.y = Math.max(f.ground + t.rest, f.y + t.vy * dt);
      // Ends flat on its side.
      t.spin = Math.min(Math.PI / 2, t.spin + dt * 4.5);
      if (f.y === f.ground + t.rest) t.spin = Math.PI / 2;
      const yaw = Math.atan2(t.vx, t.vz);
      const [s, c, sy, cy] = [Math.sin(t.spin / 2), Math.cos(t.spin / 2), Math.sin(yaw / 2), Math.cos(yaw / 2)];
      f.qx = cy * s;
      f.qy = sy * c;
      f.qz = -sy * s;
      f.qw = cy * c;
    }
  }
}

export class Puppets {
  readonly crowd = new Crowd();
  readonly litter = new Litter(this.crowd);
  private readonly cast = new Map<Obj, Puppet>();
  private count = 0;

  constructor(
    private readonly game: Game,
    private readonly view: View,
  ) {
    view.scene.add(this.crowd.group);
  }

  /** Today's figures are drawn by the pools of the stage. */
  hideOld(hide = true): void {
    for (const p of this.view.stage.pools) if (p.arch.cat === 'people') p.mesh.layers.mask = hide ? 0 : 1;
  }

  private enter(o: Obj, w: Walker | undefined): Puppet {
    const seed = hash(this.game.seed, ++this.count);
    const area = this.game.world.cutter.areaAt(o.x, o.z) ?? 'suburbs';
    const locals = LOCALS[area] ?? LOCALS['suburbs']!;
    const pick = hash01(seed, 1);
    let role: Role = locals[Math.floor(pick * locals.length)]!;
    if (o.arch.key === 'jogger') role = 'sport';
    if (o.arch.key === 'worker' && role === 'casual') role = 'office';
    const odd = hash01(seed, 2);
    const calm = role === 'casual' || role === 'shopper' || role === 'smart';
    const aid: Aid = !calm || o.arch.key !== 'person' ? 'none' : odd < 0.08 ? 'wheelchair' : odd < 0.2 ? 'pram' : odd < 0.4 && w ? 'dog' : odd < 0.52 ? 'stick' : 'none';
    const near: Look[] = [];
    for (const p of this.crowd.people) if (Math.hypot(p.x - o.x, p.z - o.z) < 14) near.push(p.look);
    const look = dressApart(seed, near, role, aid);
    const person = this.crowd.add(look);
    const carries = look.carries.length && look.aid !== 'wheelchair' && look.aid !== 'pram' && look.aid !== 'stick' && look.aid !== 'dog' && role !== 'sport' ? look.carries : [];
    const habit = o.arch.key === 'gazer' ? { item: 'phone' as const, hold: 'text' as const } : carries.length && hash01(seed, 3) < 0.75 ? carries[Math.floor(hash01(seed, 4) * carries.length)]! : null;
    const yaw = 2 * Math.atan2(o.qy, o.qw);
    const p: Puppet = { person, x: o.x, z: o.z, yaw, habit, mind: 2 + 6 * hash01(seed, 5), busy: true, pace: 0, nerve: hash01(seed, 6) };
    if (habit) person.hold(habit.item);
    this.cast.set(o, p);
    return p;
  }

  /** After a step of the game. */
  update(dt: number): void {
    const { game, crowd } = this;
    this.hideOld();
    const walkers = new Map<Obj, Walker>();
    for (const w of game.people.list) if (w.active) walkers.set(w.obj, w);
    const seen = new Set<Obj>();
    for (const pool of this.view.stage.pools) {
      if (pool.arch.cat !== 'people') continue;
      for (const o of pool.objs) {
        const w = walkers.get(o);
        // Objects are used again for somebody else.
        const old = this.cast.get(o);
        if (old && Math.hypot(old.x - o.x, old.z - o.z) > 4) this.leave(o);
        seen.add(o);
        this.act(this.cast.get(o) ?? this.enter(o, w), o, w, dt);
        this.cast.get(o)!.person.fade = pool.fade;
      }
    }
    for (const o of [...this.cast.keys()]) if (!seen.has(o)) this.leave(o);
    this.litter.step(dt);
    const cam = this.view.camera;
    crowd.flush(cam, this.view.renderer.domElement.height / (2 * Math.tan((cam.fov * Math.PI) / 360)), origin.x, origin.z);
  }

  private leave(o: Obj): void {
    const p = this.cast.get(o);
    if (p) this.crowd.remove(p.person);
    this.cast.delete(o);
  }

  private act(p: Puppet, o: Obj, w: Walker | undefined, dt: number): void {
    const { person, person: { look, motion } } = p;
    const { land } = this.view.stage;
    const { hole } = this.game;
    const dx = o.x - p.x;
    const dz = o.z - p.z;
    const way = Math.hypot(dx, dz);
    p.x = o.x;
    p.z = o.z;
    person.x = o.x;
    person.z = o.z;
    person.ground = land.surface(o.x, o.z);
    land.slope(o.x, o.z);
    person.gx = land.gx;
    person.gz = land.gz;
    if (dt > 0) p.pace += (way / dt - p.pace) * damp(8, dt);

    const lost = o.state === State.Loose || w?.mode === 'fly' || w?.mode === 'down' || o.y < -0.05;
    if (lost) {
      // The solver, or the car that hit them, turns the whole body.
      if (person.upright && p.habit) this.toss(p, 2);
      person.upright = false;
      person.y = person.ground + o.y;
      person.qx = o.qx;
      person.qy = o.qy;
      person.qz = o.qz;
      person.qw = o.qw;
      person.lookX = person.lookY = 0;
      motion.play(w?.mode === 'down' ? 'flat' : 'tumble');
      person.step(dt, 0);
      return;
    }
    person.upright = true;
    person.y = person.ground + (w?.base ?? 0);
    const to = way > 0.004 ? Math.atan2(dx, dz) : w ? w.yaw : p.yaw;
    p.yaw += turnTo(p.yaw, to) * damp(way > 0.004 ? 9 : 5, dt);
    person.setYaw(p.yaw);

    const hx = hole.x - o.x;
    const hz = hole.z - o.z;
    const far = Math.hypot(hx, hz) - hole.r;
    // Whoever is close to it cannot help looking at it.
    const worry = clamp(1 - (far - 4) / 9, 0, 1);
    const at = clamp(turnTo(p.yaw, Math.atan2(hx, hz)), -1.2, 1.2) * worry;
    person.lookX += ((w?.mode === 'flee' ? at * 0.7 : at) - person.lookX) * damp(6, dt);
    person.lookY += (0.25 * worry - person.lookY) * damp(6, dt);

    p.mind -= dt;
    if (p.mind < 0) {
      p.busy = !p.busy;
      p.mind = p.busy ? 6 : 3.5;
    }
    const mode = w?.mode ?? 'idle';
    let clip: ClipName;
    let gesture: ClipName = 'none';
    if (look.aid === 'wheelchair') {
      clip = way > 0.002 ? 'wheel' : 'roll';
    } else if (mode === 'flee') {
      if (p.habit && p.habit.hold !== 'film') this.toss(p, p.pace);
      clip = p.pace > 1.2 || way > 0.004 ? 'flee' : 'back';
      gesture = p.nerve < 0.4 ? 'panic' : 'none';
      if (look.aid === 'pram') gesture = 'push';
    } else if (way > 0.004) {
      const slow = 2.3 * Math.sqrt(look.size);
      clip = p.pace > slow ? 'jog' : look.gait;
      gesture = look.aid === 'pram' ? 'push' : look.aid === 'dog' ? 'leash' : p.habit ? this.manner(p.habit, p.busy, p.pace > slow) : 'none';
    } else {
      clip = look.aid === 'stick' ? 'lean' : 'stand';
      if (mode === 'idle' && w) clip = 'dance';
      else if (mode === 'stare') gesture = p.nerve < 0.35 ? 'point' : p.nerve < 0.6 ? 'shock' : 'none';
      else if (look.aid === 'pram') gesture = 'push';
      else if (look.aid === 'dog') gesture = 'leash';
      else if (p.habit) gesture = this.manner(p.habit, true, false);
      else if (!w && look.aid !== 'stick') gesture = p.busy ? (p.nerve < 0.5 ? 'talk' : 'chat') : p.nerve < 0.3 ? 'akimbo' : p.nerve < 0.6 ? 'folded' : 'none';
    }
    motion.play(clip, gesture);
    person.step(dt, way);
  }

  /** Nobody drinks or reads while running. */
  private manner(h: Habit, busy: boolean, run: boolean): ClipName {
    if (h.hold === 'photo') return busy && !run ? 'photo' : 'carry';
    if (h.hold === 'text' || h.hold === 'call' || h.hold === 'film' || h.hold === 'read') return busy && !run ? h.hold : 'none';
    return run && (h.hold === 'sip' || h.hold === 'lick') ? 'none' : h.hold;
  }

  private toss(p: Puppet, speed: number): void {
    if (!p.habit) return;
    this.litter.drop(p.person, p.habit.item, p.yaw, speed);
    p.person.hold(null);
    p.habit = null;
  }
}
