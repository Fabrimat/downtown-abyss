/**
 * What mutations do while they are worn. The game calls in here at a few fixed moments of a
 * step (moving, gulping, capturing, swallowing); nothing else knows about single mutations.
 * The table with names and doses is in mutations.ts.
 */
import { TAU, clamp, damp } from '../core/math';
import type { Rng } from '../core/rng';
import { AFLOAT, CATEGORIES, FOOTED, type Category } from './archetypes';
import { MAX_BODIES } from './bodies';
import type { Patch } from './crews';
import type { Game } from './game';
import { Gaps, type Gap } from './gaps';
import { MUTATIONS, TREATS, type Mutation, type MutationId, type Situation } from './mutations';
import { massForLevel, speedFor } from './rules';
import { CH } from './terrain';
import { State, type Obj } from './world';

/** Seconds a gulp lasts, and how much of it catches lids and cement. */
export const GULP = 0.95;
const WEAK_GULP = 0.5;
const ECHO_WAIT = 1;
const TRAP_WAIT = 2;
const TRAP_OPEN = 2.6;
/** Seconds a dash takes, at least. Large holes need longer. */
const DASH = 0.35;
/** Radius of the small openings, in radii of the hole. */
const PUP = 0.42;
const SEAM = 0.34;
const SLOT = 0.3;
/** Seconds between two arrivals that count, and between two dishes. */
const SIGHT_WAIT = 40;
export const DISH_TIME = 25;
/** Fullness for every load of cement and every lid that the painted hole gets. */
const WASTE = 9;
/** Seconds the hole fancies one thing before it gets bored. */
const STARE = 16;
/** Something for the solver to keep free for what the hole itself takes. */
const SPARE_BODIES = 30;
/** In a shared city: how much faster than usual a hole can get. The session believes a little more, for going downhill. */
const FASTEST = 2.2;
/** Metres up per metre that make a slope. */
const STEEP = 0.12;

/** A trapdoor that has not opened yet. */
interface Fuse {
  x: number;
  z: number;
  r: number;
  /** Seconds left, or 0. */
  t: number;
}

export class Organs {
  readonly gaps = new Gaps();
  /** Level of every mutation, 0 when it is not worn. */
  readonly level = Object.fromEntries(MUTATIONS.map((m) => [m.id, 0])) as Record<MutationId, number>;
  /** Goes up whenever something changes about what is worn. */
  fits = 0;
  /** Direction of travel, a unit vector. */
  dx = 1;
  dz = 0;
  /** Seconds of extra speed left, and those of them that came from a vehicle. */
  boost = 0;
  fuel = 0;
  /** 0 to 1: how long the hole has been going straight. */
  run = 0;
  /** 0 to 1: how far the jaw has dropped. */
  gape = 0;
  /** Food in the second stomach. */
  pantry = 0;
  /** Gulps in reserve. */
  spare = 0;
  /** What the Department aims at instead of the hole, while t is above 0. */
  readonly paint = { x: 0, z: 0, r: 1, vx: 0, vz: 0, t: 0 };
  readonly fuses: Fuse[] = Array.from({ length: 3 }, () => ({ x: 0, z: 0, r: 1, t: 0 }));
  dish: Category | null = null;
  dishTime = 0;
  /** What the hole fancies: it counts more, and has a mark. */
  gaze: Obj | null = null;
  private stare = 0;
  /** The building that is being undermined, and for how long. */
  dig: Obj | null = null;
  digTime = 0;
  /** Seconds until a lid can bounce off again. */
  lipWait = 0;
  /** Is the hole on open water, and not on a bridge above it? */
  afloat = false;
  /** Seconds out on the water since the file last lost a stamp there. */
  private voyage = 0;

  private dash = 0;
  private dashX = 0;
  private dashZ = 0;
  private still = 0;
  private refill = 0;
  private echoes = 0;
  private echoWait = 0;
  private streak = 0;
  private slurp = 0;
  private tremorWait = 7;
  private hiccup = 6;
  private sightWait = 0;
  private fileWait = 0;
  private plants = 0;
  private crowd = 0;
  /** The running piece of the seam, where it began and for how long it has been growing. */
  private thread: Gap | null = null;
  private threadX = 0;
  private threadZ = 0;
  private threadTime = 0;
  private slot: Gap | null = null;
  private readonly pups: Gap[] = [];
  private readonly prey: (Obj | null)[] = [null, null, null];

  constructor(
    private readonly game: Game,
    readonly rng: Rng,
  ) {
    const { air } = game.crews;
    air.shield = () => {
      if (this.level.rubber === 0 || this.lipWait > 0) return 'none';
      this.lipWait = this.dose('rubber');
      const { hole } = this.game;
      this.tell(this.level.licence ? 'licence' : 'rubber', hole.x, hole.z, hole.r * 1.4);
      return this.level.licence ? 'hook' : 'bounce';
    };
  }

  /** Seconds until the lip, the sights and the files work again, for a run that is put away. */
  get waits(): [lip: number, sight: number, file: number] {
    return [this.lipWait, this.sightWait, this.fileWait];
  }

  set waits(w: readonly [lip: number, sight: number, file: number]) {
    [this.lipWait, this.sightWait, this.fileWait] = w;
  }

  private dose(id: MutationId): number {
    return DOSE[id][this.level[id] - 1] ?? 0;
  }

  private tell(id: MutationId, x: number, z: number, r: number): void {
    this.game.hooks.mutation(id, x, z, r);
  }

  /** Reads what is worn. Called after every change. */
  refit(): void {
    this.fits++;
    for (const m of MUTATIONS) this.level[m.id as MutationId] = this.game.owned.get(m.id) ?? 0;
    const { level } = this;
    if (!level.grin && this.slot) this.slot = this.drop(this.slot);
    const pups = level.litter ? 3 : level.pup;
    while (this.pups.length > pups) this.drop(this.pups.pop()!);
    if (!level.seam && this.thread) this.thread = this.drop(this.thread);
    if (!level.dish) this.dish = null;
    if (!level.eye) this.gaze = null;
    if (!level.rot) this.dig = null;
    if (!level.digestion) this.pantry = 0;
    if (!level.jaw) this.gape = 0;
    this.spare = Math.min(this.spare, level.lungs);
  }

  private drop(g: Gap): null {
    g.life = 0;
    return null;
  }

  // Moving

  /** How much faster than usual the hole is right now. */
  get pace(): number {
    const { level, game } = this;
    let k = 1;
    if (level.runup) k += (this.dose('runup') / 100) * this.run;
    if (this.boost > 0) k *= 4 / 3;
    if (this.mean) k *= 1.25;
    if (level.glide && this.afloat) k *= 1 + this.dose('glide') / 100;
    k *= game.traits.speed;
    return game.guest ? Math.min(FASTEST, k) : k;
  }

  /** How quickly the hole follows the steering, with and without a direction. */
  turn(steering: boolean): number {
    return this.level.ice ? (steering ? 1.9 : 0.9) : steering ? 8 : 10;
  }

  /** Below the line at which everything counts double. */
  get mean(): boolean {
    return this.level.lean > 0 && this.game.rules.hunger && this.game.hunger < this.dose('lean');
  }

  /** How strongly cement holds on. */
  get stick(): number {
    return this.level.acid ? 0.35 : 1;
  }

  /** How much too big something may be. */
  get bite(): number {
    return 1 + (this.dose('jaw') / 100) * this.gape + (this.level.joyride && this.fuel > 0 ? this.dose('joyride') / 100 : 0);
  }

  /** After the speed of this step is known, and before the hole moves. */
  move(dt: number, ix: number, iz: number): void {
    const { level } = this;
    const h = this.game.hole;
    this.afloat = this.wet(h.x, h.z);
    if (this.game.stun > 0) this.dash = 0;
    if (this.dash > 0) {
      this.dash -= dt;
      h.vx = this.dashX;
      h.vz = this.dashZ;
    }
    const v = Math.hypot(h.vx, h.vz);
    const top = speedFor(h.r);
    const steer = Math.hypot(ix, iz);
    if (level.runup) {
      const straight = steer > 0.3 && v > 0.5 && (h.vx * ix + h.vz * iz) / (v * steer) > 0.9;
      this.run = clamp(this.run + (straight ? dt / 3 : -dt * 12), 0, 1);
    }
    this.still = v < top * 0.15 ? this.still + dt : 0;
    if (level.jaw) {
      const before = this.gape;
      this.gape = clamp(this.gape + (this.still > 0.35 ? dt * 4 : -dt * 2.5), 0, 1);
      if (before < 1 && this.gape === 1) this.tell('jaw', h.x, h.z, h.r * 1.2);
    }
    if (v > top * 0.12) {
      const k = damp(7, dt);
      this.dx += (h.vx / v - this.dx) * k;
      this.dz += (h.vz / v - this.dz) * k;
      const n = Math.hypot(this.dx, this.dz);
      // Turning round on the spot goes through nothing.
      if (n < 0.05) {
        this.dx = h.vx / v;
        this.dz = h.vz / v;
      } else {
        this.dx /= n;
        this.dz /= n;
      }
    }
  }

  /** Throws the hole over a distance, whatever it was doing. */
  private fling(dx: number, dz: number, distance: number, time: number): void {
    this.dash = time;
    this.dashX = (dx * distance) / time;
    this.dashZ = (dz * distance) / time;
  }

  // Gulping

  /** How far a gulp reaches past the rim, compared with an ordinary one. */
  get breadth(): number {
    const { level } = this;
    return (1 + this.dose('gluttony') / 100) * (level.cone && !level.horizon ? 0.5 : 1) * (level.kraken && this.afloat ? this.dose('kraken') : 1);
  }

  get gulpCost(): number {
    return this.level.gluttony ? 6 : 3;
  }

  get gulpLength(): number {
    return this.level.horizon ? this.dose('horizon') : GULP;
  }

  /** The player gulped. */
  gulped(): void {
    const { level, game } = this;
    const h = game.hole;
    this.streak = Math.min(this.streak, level.helping);
    if (level.legs && Math.hypot(h.vx, h.vz) > 0.5) {
      const time = DASH + h.r * 0.035;
      this.fling(this.dx, this.dz, (this.dose('legs') / 100) * h.r * 2 + speedFor(h.r) * time, time);
      this.tell('legs', h.x, h.z, h.r * 1.3);
    }
    if (level.echo) {
      this.echoes = this.dose('echo');
      this.echoWait = ECHO_WAIT + this.gulpLength - GULP;
    }
    if (level.trap) this.arm();
    if (level.decoy) {
      const p = this.paint;
      p.x = h.x;
      p.z = h.z;
      p.r = h.r;
      p.t = this.dose('decoy');
      this.tell('decoy', p.x, p.z, p.r);
    }
    if (level.breath) this.exhale(this.dose('breath'));
    if (level.slide) this.avalanche();
    if (level.kraken && this.afloat) this.tell('kraken', h.x, h.z, h.r * 3);
    const { lid, air } = game.crews;
    if (level.tongue && lid.phase === 'aim' && !lid.big) {
      air.grab();
      this.tell('tongue', h.x, h.z, h.r * 2);
    }
    if (level.cone) this.tell(level.horizon ? 'horizon' : 'cone', h.x, h.z, h.r * 2);
  }

  /** Sends the closest mixers home. */
  private exhale(n: number): void {
    const { hole, crews } = this.game;
    for (; n > 0; n--) {
      const c = crews.closest(hole.x, hole.z, hole.r + 40);
      if (!c) return;
      crews.dismiss(c);
      this.tell('breath', c.obj.x, c.obj.z, 4);
    }
  }

  /** Brings down what stands on the slope above. */
  private avalanche(): void {
    const { hole: h, world } = this.game;
    const { land } = world;
    land.slope(h.x, h.z);
    const steep = Math.hypot(land.gx, land.gz);
    if (steep < STEEP / 2) return;
    // From a place uphill, so that nothing has to climb.
    const reach = h.r * 2.2 + 10;
    const x = h.x + (land.gx / steep) * reach;
    const z = h.z + (land.gz / steep) * reach;
    let left = this.dose('slide');
    this.around(x, z, reach, (o) => {
      if (left <= 0 || o.arch.cat === 'people' || !this.room || o === this.game.crews.air.tethered || o.need > h.r * 0.95 || o.need < h.r * 0.08) return;
      const dx = h.x - o.x;
      const dz = h.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d < h.r || Math.hypot(o.x - x, o.z - z) > reach || !this.game.claim(o, (dx / d) * 4, (dz / d) * 4, null, 2.4)) return;
      left--;
    });
    if (left < this.dose('slide')) this.tell('slide', x, z, reach * 0.8);
  }

  private arm(): void {
    const { hole } = this.game;
    const n = this.level.minefield ? 3 : 1;
    const r = (hole.r * this.dose('trap')) / 100;
    for (let k = 0; k < n; k++) {
      const f = this.fuses[k]!;
      const a = Math.atan2(this.dz, this.dx) + (k * TAU) / 3 + 0.5;
      const d = n === 1 ? 0 : hole.r * 1.4 + r * 1.6;
      f.x = hole.x + Math.cos(a) * d;
      f.z = hole.z + Math.sin(a) * d;
      f.r = r;
      f.t = TRAP_WAIT;
    }
  }

  // Eating

  /** How much more something is worth than usual. */
  worth(o: Obj): number {
    const { cat } = o.arch;
    // An undermined building went in like something smaller, but there is just as much of it.
    const whole = o.arch.need * Math.max(o.sx, o.sz);
    const rest = this.level.rot && cat === 'buildings' && o.need < whole ? (whole / o.need) ** 1.7 - 1 : 0;
    const sea = this.level.seafood && AFLOAT.has(o.arch.key) && !FOOTED.has(o.arch.key) ? this.dose('seafood') - 1 : 0;
    return this.extra(cat) + rest + sea + (cat === 'rail' && this.level.fare ? this.dose('fare') - 1 : 0) + (o === this.gaze ? this.dose('eye') - 1 : 0);
  }

  /** Is this open water? Bridges, quays and ice are not. */
  wet(x: number, z: number): boolean {
    const { world } = this.game;
    return world.land.ground(x, z) < world.land.tide(x, z) && !world.land.deck(x, z) && !world.frozen(x, z);
  }

  /** The same for one person inside of something. */
  get riderWorth(): number {
    return this.extra('people');
  }

  /** Extras add up instead of multiplying each other. Otherwise a few of them together would outgrow everything. */
  private extra(cat: Category): number {
    const { level } = this;
    return 1 + (level.owl && this.dark ? this.dose('owl') / 100 : 0) + (this.mean ? 1 : 0) + (cat === 'people' && level.crowd > 1 ? 1 : 0) + (cat === this.dish ? this.dose('dish') - 1 : 0);
  }

  get dark(): boolean {
    return this.game.night > 0.5;
  }

  /** How large something feels: street clutter does not become too small to fill the hole or to keep a chain going. */
  size(o: Obj): number {
    return this.level.crumbs && o.arch.cat === 'street' ? Math.max(o.need, (this.game.hole.r * this.dose('crumbs')) / 100) : o.need;
  }

  /** Something went down, with this many people. Returns true when that makes a square meal. */
  swallowed(o: Obj, ratio: number, people: number): boolean {
    const { level, game } = this;
    const { cat } = o.arch;
    const h = game.hole;
    if (o === this.gaze) {
      this.gaze = null;
      this.stare = 0;
      this.tell('eye', h.x, h.z, h.r * 2);
      if (level.critic) this.calm(1);
    }
    if (cat === 'vehicles' && level.octane) {
      if (this.fuel <= 0) this.tell('octane', h.x, h.z, h.r);
      this.fuel = this.dose('octane');
      this.boost = Math.max(this.boost, this.fuel);
    }
    if (cat === 'nature' && level.green && ++this.plants >= this.dose('green')) {
      this.plants = 0;
      this.calm(1);
      this.tell('green', h.x, h.z, h.r * 1.6);
    }
    if (level.helping && ratio >= 0.5 && game.gulpTime > 0 && game.gulpWait > 0 && this.streak < this.dose('helping')) {
      this.streak++;
      game.gulpWait = 0;
      this.tell('helping', h.x, h.z, h.r * 1.5);
    }
    if (people > 0 && level.headliner) {
      const { chain } = game;
      chain.timer = chain.span = Math.min(9, chain.timer + people);
      this.crowd += people;
      if (this.crowd >= this.dose('headliner')) {
        this.crowd = 0;
        this.tell('headliner', h.x, h.z, h.r * 2);
        return true;
      }
    }
    return false;
  }

  /** Seconds a chain gets for every kind it loses instead of ending, or 0. */
  get linger(): number {
    return this.dose('memory');
  }

  /** A lid or a plug has ended a chain. */
  chainBroken(): void {
    this.crowd = 0;
  }

  /** A chain is over, with this many kinds in it. */
  chainOver(kinds: number): void {
    this.crowd = 0;
    if (!this.level.finale || kinds < this.dose('finale')) return;
    const { hole } = this.game;
    this.shake(hole.x, hole.z, hole.r * 3 + 4, 16, hole.r * 0.9, 2, 3 + hole.r * 0.4, null);
    this.tell('finale', hole.x, hole.z, hole.r * 3 + 4);
  }

  meal(): void {
    if (!this.level.paperwork || this.fileWait > 0) return;
    this.fileWait = this.dose('paperwork');
    this.calm(1);
    const { hole } = this.game;
    this.tell('paperwork', hole.x, hole.z, hole.r * 1.5);
  }

  /** Cement or a lid came down at (x, z). Was it meant for the painted hole? */
  wasted(x: number, z: number): void {
    const p = this.paint;
    if (p.t <= 0 || Math.hypot(x - p.x, z - p.z) > p.r + 1) return;
    this.game.feed(WASTE);
    this.game.reward(100 * this.game.level);
    this.tell('decoy', p.x, p.z, p.r);
  }

  /** Takes stamps off the file. The Department never forgets a hole completely, so this has a floor. */
  calm(n: number): void {
    const { game } = this;
    if (game.crews.air.final) return;
    const floor = Math.min(1.6, game.known / 200);
    game.attention = Math.max(Math.min(game.attention, floor), game.attention - n);
  }

  /** What did not fit any more goes into the second stomach. */
  surplus(points: number): void {
    if (this.level.digestion) this.pantry = Math.min(this.dose('digestion'), this.pantry + points);
  }

  /** Out of food: what did the second stomach keep? */
  reserve(): number {
    if (this.pantry < 1) return 0;
    const n = this.pantry;
    this.pantry = 0;
    const { hole } = this.game;
    this.tell('digestion', hole.x, hole.z, hole.r * 1.6);
    return n;
  }

  /** Another district. Returns the share by which the hole grows. */
  arrived(): number {
    if (!this.level.sight || this.sightWait > 0) return 0;
    this.sightWait = SIGHT_WAIT;
    const { hole } = this.game;
    this.tell('sight', hole.x, hole.z, hole.r * 2);
    return this.dose('sight') / 100;
  }

  // Every step

  /** Nobody notices a hole in the dark, neither people nor animals. */
  get hushed(): boolean {
    return this.level.owl > 0 && this.dark;
  }

  /** Do people run away? */
  get scary(): boolean {
    return !this.level.crowd && !this.hushed;
  }

  /** After everything in the city has moved. */
  update(dt: number): void {
    const { level, game } = this;
    const h = game.hole;
    this.boost = Math.max(0, this.boost - dt);
    this.fuel = Math.max(0, this.fuel - dt);
    this.lipWait = Math.max(0, this.lipWait - dt);
    this.sightWait = Math.max(0, this.sightWait - dt);
    this.fileWait = Math.max(0, this.fileWait - dt);
    this.paint.t = Math.max(0, this.paint.t - dt);
    game.crews.bait = this.paint.t > 0 ? this.paint : null;
    if (game.gulpWait > 0 && game.gulpWait <= dt) this.streak = 0;
    if (this.spare < level.lungs) {
      this.refill += dt / 2;
      if (this.refill >= game.gulpCooldown) {
        this.refill = 0;
        this.spare++;
      }
    }
    if (this.echoes > 0) {
      this.echoWait -= dt;
      if (this.echoWait <= 0) {
        this.echoes--;
        this.echoWait = ECHO_WAIT;
        game.puff(WEAK_GULP);
        this.tell('echo', h.x, h.z, h.r * 2);
      }
    }
    if (level.hiccups) {
      this.hiccup -= dt;
      if (this.hiccup <= 0) {
        this.hiccup = this.dose('hiccups');
        const a = this.rng.range(0, TAU);
        this.fling(Math.cos(a), Math.sin(a), h.r * 0.9 + 1, 0.2 + h.r * 0.012);
        game.puff(WEAK_GULP);
        this.tell('hiccups', h.x, h.z, h.r * 1.5);
      }
    }
    if (level.haven && this.afloat) {
      this.voyage += dt;
      if (this.voyage >= this.dose('haven')) {
        this.voyage = 0;
        this.calm(1);
        this.tell('haven', h.x, h.z, h.r * 1.6);
      }
    }
    this.cook(dt);
    this.watch(dt);
    if (level.fare) this.brake(dt);
    if (level.crowd) this.lure(dt);
    if (level.acid) for (const p of game.crews.patches) if (p.active && p.t <= 0) this.fizz(p, dt);
    if (level.rot) this.undermine(dt);
    if (level.cone && game.gulpTime > 0 && game.tick % 2 === 0) this.inhale();
    if (level.rim) {
      this.slurp -= dt;
      if (this.slurp <= 0) {
        this.slurp = 1 / this.dose('rim');
        this.shake(h.x, h.z, h.r * 2.1 + 1, 1, h.r * 0.45, 1.6, 0, null);
      }
    }
    if (game.traits.tremor > 0) this.rumble(dt);
    this.openings(dt);
  }

  /** Changes the dish of the day to something that is served around here. */
  private cook(dt: number): void {
    if (!this.level.dish) return;
    this.dishTime -= dt;
    if (this.dishTime > 0) return;
    this.dishTime = DISH_TIME;
    const { near } = this.situation();
    const menu = CATEGORIES.filter((c) => c !== 'civic' && c !== this.dish && near[c] > 3);
    this.dish = menu.length > 0 ? this.rng.pick(menu) : (this.dish ?? 'street');
    const { hole } = this.game;
    this.gaze = this.level.critic ? null : this.gaze;
    this.tell('dish', hole.x, hole.z, 0);
  }

  /** Picks something to fancy. */
  private watch(dt: number): void {
    if (!this.level.eye) return;
    const h = this.game.hole;
    this.stare -= dt;
    const g = this.gaze;
    // Something that is falling in already keeps its price.
    if (g?.state === State.Loose) return;
    if (g && this.stare > 0 && g.state === State.Still && Math.hypot(g.x - h.x, g.z - h.z) < h.r * 7 + 40) return;
    this.gaze = null;
    if (g && this.stare > 0) this.stare = Math.min(this.stare, 0.4);
    if (this.stare > 0) return;
    this.stare = 0.4;
    let best = 0;
    this.around(h.x, h.z, h.r * 5 + 25, (o) => {
      if (o.need > h.r * 0.95 || o.need < h.r * 0.3 || (this.level.critic && o.arch.cat !== this.dish)) return;
      const d = Math.hypot(o.x - h.x, o.z - h.z);
      const v = (o.need / h.r) * this.rng.range(0.4, 1) * (d < h.r * 1.5 ? 0.3 : 1);
      if (v <= best) return;
      best = v;
      this.gaze = o;
    });
    if (this.gaze) this.stare = STARE;
  }

  /** Trains and trams slow down to look. */
  private brake(dt: number): void {
    const { hole, trains, trams } = this.game;
    const reach = hole.r * 2 + 28;
    for (const t of trains.list) {
      if (!t.active || t.retreat || t.v < 3) continue;
      for (const o of t.cars) {
        if (Math.abs(o.x - hole.x) > reach || Math.abs(o.z - hole.z) > reach) continue;
        t.v = Math.max(3, t.v - 26 * dt);
        break;
      }
    }
    for (const t of trams.list) {
      if (!t.active || t.v < 3) continue;
      if (t.coaches.some(({ obj: o }) => Math.abs(o.x - hole.x) < reach && Math.abs(o.z - hole.z) < reach)) t.v = Math.max(3, t.v - 26 * dt);
    }
  }

  /** People come closer to have a look. Walls still stop them. */
  private lure(dt: number): void {
    const { hole, people, world } = this.game;
    const reach = hole.r * 2.5 + 10;
    const v = (2.4 + hole.r * 0.35) * dt;
    for (const w of people.list) {
      if (!w.active || (w.mode !== 'walk' && w.mode !== 'wait' && w.mode !== 'idle') || w.base > 0 || w.deck) continue;
      const o = w.obj;
      const dx = hole.x - o.x;
      const dz = hole.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || d < 0.1) continue;
      const x = o.x + (dx / d) * v;
      const z = o.z + (dz / d) * v;
      if (this.wet(x, z) || this.walled(x, z)) continue;
      o.x = x;
      o.z = z;
      o.setYaw(Math.atan2(dx, dz));
      world.stage.moved(o);
    }
  }

  private walled(x: number, z: number): boolean {
    const c = this.game.world.chunkAt(x, z);
    if (!c) return false;
    for (const o of c.objs) if (o && o.arch.solid && this.game.under(o, 0.35, x, z)) return true;
    return false;
  }

  /** Cement does not last under an acid hole. */
  private fizz(p: Patch, dt: number): void {
    const { game } = this;
    const h = game.hole;
    if (Math.hypot(p.x - h.x, p.z - h.z) > h.r + p.r * 0.6) return;
    p.r -= dt * (1.5 + h.r * 0.9);
    if (p.r > p.full * 0.35) return;
    p.active = false;
    this.boost = Math.max(this.boost, this.dose('acid'));
    this.tell('acid', p.x, p.z, p.full);
    if (!this.level.owngoal) return;
    const c = game.crews.closest(h.x, h.z, h.r + 60);
    if (!c) return;
    game.crews.dismiss(c);
    game.reward(150 * game.level);
    this.tell('owngoal', c.obj.x, c.obj.z, 4);
  }

  /** A building that is a little too large gives in when the hole stays under it. */
  private undermine(dt: number): void {
    const { game } = this;
    const h = game.hole;
    const o = this.dig;
    const under = o !== null && o.state === State.Still && game.under(o, h.r * 0.6, h.x, h.z);
    if (!under) {
      this.digTime = 0;
      this.dig = null;
      if (game.tick % 6 !== 0) return;
      this.around(h.x, h.z, h.r, (b) => {
        if (b.arch.cat === 'buildings' && b.need > h.r && b.need <= h.r * 1.4 && game.under(b, h.r * 0.6, h.x, h.z) && (!this.dig || b.need > this.dig.need)) this.dig = b;
      });
      return;
    }
    this.digTime += dt;
    if (this.digTime < this.dose('rot')) return;
    o.need = h.r * 0.97;
    this.dig = null;
    this.tell('rot', o.x, o.z, o.reach);
  }

  /** How long the building underneath still holds: 0 just begun, 1 about to fall. */
  get dug(): number {
    return this.dig ? clamp(this.digTime / this.dose('rot'), 0, 1) : 0;
  }

  /** Metres a long throat reaches. */
  get throat(): number {
    return this.level.cone ? this.dose('cone') * (this.game.hole.r * 2.2 + 3) * (1 + this.dose('gluttony') / 100) : 0;
  }

  /** Pulls in what is far ahead, or far away in every direction. */
  private inhale(): void {
    const { game } = this;
    const h = game.hole;
    const all = this.level.horizon > 0;
    const reach = this.throat;
    let left = 4;
    const pull = (o: Obj): boolean => {
      if (left <= 0 || o.need > h.r * game.bite || o.need < h.r * 0.05 || !this.room) return false;
      const dx = o.x - h.x;
      const dz = o.z - h.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || d < h.r || (!all && dx * this.dx + dz * this.dz < d * 0.85)) return false;
      if (o === game.crews.air.tethered) return false;
      const v = 4 + d * 0.8;
      if (!game.claim(o, (-dx / d) * v, (-dz / d) * v, null, 1.5)) return false;
      left--;
      return true;
    };
    const k = all ? 0 : reach / 2;
    this.around(h.x + this.dx * k, h.z + this.dz * k, all ? reach : reach * 0.6, pull);
    game.traffic.offer(pull);
    for (const c of game.cycles.list) if (c.active && pull(c.obj)) game.cycles.release(c);
    for (const b of game.boats.list) game.sip(b, pull);
    for (const w of game.people.list) if (w.active && pull(w.obj)) game.people.release(w);
  }

  private get room(): boolean {
    return this.game.bodies.count < MAX_BODIES - SPARE_BODIES;
  }

  /**
   * Loosens up to n things around a point so that they slide into the hole, or another opening.
   * `hop` throws them into the air first. Returns how many it were.
   */
  private shake(x: number, z: number, far: number, n: number, most: number, tow: number, hop: number, home: Gap | null): number {
    const { game } = this;
    const least = game.hole.r * 0.08;
    // What comes from further away would not count in a shared city.
    const reach = game.guest ? Math.min(far, game.hole.r * 2.5 + 4) : far;
    let left = n;
    let count = game.bodies.count;
    this.around(x, z, reach, (o) => {
      if (left <= 0 || o.arch.cat === 'people' || count >= MAX_BODIES - SPARE_BODIES || o.need > most || o.need < least || o === game.crews.air.tethered) return;
      const dx = x - o.x;
      const dz = z - o.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || d < 0.01) return;
      const v = hop > 0 ? 3 + d * 0.9 : 2;
      if (!game.claim(o, (dx / d) * v, (dz / d) * v, home, tow, hop)) return;
      left--;
      count++;
    });
    return n - left;
  }

  private rumble(dt: number): void {
    const { game } = this;
    this.tremorWait -= dt;
    if (this.tremorWait > 0) return;
    this.tremorWait = game.traits.tremor;
    const h = game.hole;
    const n = this.shake(h.x, h.z, h.r * 2.1 + 3, 14, h.r * 0.8, 1, 4 + h.r * 0.5, null);
    if (this.level.fault) {
      this.around(h.x, h.z, h.r * 3 + 12, (o) => {
        if (o.arch.cat === 'buildings' && o.need > h.r) o.need = Math.max(o.need * (1 - this.dose('fault') / 100), o.arch.need * 0.6);
      });
      this.tell('fault', h.x, h.z, h.r * 3 + 12);
    } else if (n > 0) this.tell('tremor', h.x, h.z, h.r * 2.1 + 3);
  }

  // Openings

  private openings(dt: number): void {
    const { level, game, gaps } = this;
    const h = game.hole;
    if (level.grin) {
      this.slot ??= gaps.open('slot', h.x, h.z, 0);
      const g = this.slot;
      if (g) {
        g.full = h.r * (level.croc ? this.dose('croc') / 100 : SLOT);
        const half = h.r * this.dose('grin') - g.r;
        g.x = h.x;
        g.z = h.z;
        g.vx = h.vx;
        g.vz = h.vz;
        g.ax = -this.dz * half;
        g.az = this.dx * half;
      }
    }
    const pups = level.litter ? 3 : level.pup;
    if (this.pups.length < pups) {
      const g = gaps.open('pup', h.x, h.z, h.r * PUP);
      if (g) this.pups.push(g);
    }
    for (let k = 0; k < this.pups.length; k++) this.trot(this.pups[k]!, k, dt);
    if (level.seam) this.unpick(dt);
    for (const f of this.fuses) {
      if (f.t <= 0) continue;
      f.t -= dt;
      if (f.t > 0) continue;
      f.t = 0;
      const g = gaps.open('trap', f.x, f.z, f.r, TRAP_OPEN);
      if (!g) continue;
      this.shake(f.x, f.z, f.r * 1.7 + 1.5, 10, f.r * 0.95, 1.4, 0, g);
      this.tell(level.minefield ? 'minefield' : 'trap', f.x, f.z, f.r);
    }
    gaps.update(dt, game.bodies);
    for (let k = game.tick % 2; k < gaps.list.length; k += 2) {
      const g = gaps.list[k]!;
      if (g.active && !g.shut) this.sip(g);
    }
  }

  /** Moves a pup: behind the hole, or after something small when it has learned to. */
  private trot(g: Gap, k: number, dt: number): void {
    const { hole: h, tick } = this.game;
    g.full = h.r * PUP;
    const side = k === 2 ? 0 : k === 0 ? 0.75 : -0.75;
    let tx = h.x - (this.dx * Math.cos(side) - this.dz * Math.sin(side)) * h.r * 2;
    let tz = h.z - (this.dz * Math.cos(side) + this.dx * Math.sin(side)) * h.r * 2;
    if (this.level.litter) {
      let o = this.prey[k] ?? null;
      if (o && (o.state !== State.Still || Math.hypot(o.x - h.x, o.z - h.z) > h.r * 4 + 6)) o = null;
      if (!o && (tick + k * 7) % 20 === 0) {
        let best = Infinity;
        this.around(h.x, h.z, h.r * 3 + 4, (q) => {
          if (q.need > g.r * 0.95 || q.need < h.r * 0.07 || this.prey.includes(q)) return;
          const d = Math.hypot(q.x - g.x, q.z - g.z) - q.need * 4;
          if (d >= best || Math.hypot(q.x - h.x, q.z - h.z) < h.r) return;
          best = d;
          o = q;
        });
      }
      this.prey[k] = o;
      if (o) {
        tx = o.x;
        tz = o.z;
      }
    }
    const dx = tx - g.x;
    const dz = tz - g.z;
    const d = Math.hypot(dx, dz);
    // Quick on its feet, but not faster than it looks: it catches up when the hole slows down.
    const v = Math.min(d * 5, speedFor(h.r, 1.45) + Math.max(0, d - h.r * 5) * 2);
    const a = damp(9, dt);
    g.vx += ((d > 0.01 ? (dx / d) * v : 0) - g.vx) * a;
    g.vz += ((d > 0.01 ? (dz / d) * v : 0) - g.vz) * a;
    g.x += g.vx * dt;
    g.z += g.vz * dt;
  }

  /** Lengthens the piece of the seam that ends in the hole, and starts a new one now and then. */
  private unpick(dt: number): void {
    const h = this.game.hole;
    const time = this.dose('seam');
    this.threadTime += dt;
    if (!this.thread || this.threadTime > time / 3) {
      const g = this.gaps.open('seam', h.x, h.z, h.r * SEAM);
      if (g) {
        // Without a break: the new piece begins where the last one ends.
        if (this.thread) {
          this.thread.life = time;
          g.r = this.thread.r;
        }
        this.thread = g;
        this.threadX = h.x;
        this.threadZ = h.z;
        this.threadTime = 0;
      }
    }
    const g = this.thread;
    if (!g) return;
    g.full = h.r * SEAM;
    g.x = (h.x + this.threadX) / 2;
    g.z = (h.z + this.threadZ) / 2;
    g.ax = (h.x - this.threadX) / 2;
    g.az = (h.z - this.threadZ) / 2;
  }

  private mouth!: Gap;

  /** Takes what stands over one of the small openings and fits. */
  private sip(g: Gap): void {
    const { game } = this;
    this.mouth = g;
    // Into the hole of a friend goes what the friend has taken, and what lies around only here.
    if (g.kind === 'friend') {
      for (const o of [...game.world.strays]) this.taste(o);
      return;
    }
    this.around(g.x, g.z, g.r + Math.hypot(g.ax, g.az), this.taste);
    game.traffic.offer(this.taste);
    for (const c of game.cycles.list) if (c.active && this.taste(c.obj)) game.cycles.release(c);
    for (const b of game.boats.list) game.sip(b, this.taste);
    for (const w of game.people.list) if (w.active && this.taste(w.obj)) game.people.release(w);
    // Whatever was already sliding toward the hole can end here as well.
    for (const b of game.bodies.list) {
      if (!b.active || b.home || b.caught >= 0 || b.obj.need > g.r || b.py < 0) continue;
      const s = this.gaps.at(g, b.px, b.pz);
      if (Math.hypot(b.px - s.x, b.pz - s.z) < s.r * 0.8) b.home = g;
    }
  }

  private readonly taste = (o: Obj): boolean => {
    const g = this.mouth;
    const { game } = this;
    if (o.need > g.r || o === game.crews.air.tethered) return false;
    const s = this.gaps.at(g, o.x, o.z);
    return game.under(o, s.r * 0.93, s.x, s.z) && game.claim(o, 0, 0, g);
  };

  // Looking around

  /** Everything that stands or lies within reach of a point. The visitor may take it away. */
  around(x: number, z: number, reach: number, visit: (o: Obj) => unknown): void {
    const { world } = this.game;
    const x0 = Math.floor((x - reach - 8) / CH);
    const z0 = Math.floor((z - reach - 8) / CH);
    const x1 = Math.floor((x + reach + 8) / CH);
    const z1 = Math.floor((z + reach + 8) / CH);
    // Animals may have wandered here from a square further away. First, before anything is taken out of its square.
    for (const o of this.game.animals.near) {
      const c = o.chunk;
      if (!c || (c.cx >= x0 && c.cx <= x1 && c.cz >= z0 && c.cz <= z1)) continue;
      if (Math.hypot(o.x - x, o.z - z) < reach + o.reach) visit(o);
    }
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const chunk = world.chunkAt((cx + 0.5) * CH, (cz + 0.5) * CH);
        if (!chunk) continue;
        for (const o of chunk.objs) {
          if (!o || o.base || o.keepsake) continue;
          const d = reach + o.reach;
          if ((o.x - x) ** 2 + (o.z - z) ** 2 < d * d) visit(o);
        }
      }
    }
    const { strays } = world;
    for (let k = strays.length - 1; k >= 0; k--) {
      const o = strays[k];
      if (o && !o.keepsake && Math.hypot(o.x - x, o.z - z) < reach + o.reach) visit(o);
    }
  }

  /** What there is to work with, for the cards. */
  situation(): Situation {
    const { game } = this;
    const h = game.hole;
    const near: Record<Category, number> = { street: 0, people: 0, animals: 0, nature: 0, vehicles: 0, rail: 0, buildings: 0, civic: 0 };
    let almost = 0;
    let adrift = 0;
    this.around(h.x, h.z, h.r * 4 + 45, (o) => {
      near[o.arch.cat]++;
      if (AFLOAT.has(o.arch.key) && !FOOTED.has(o.arch.key)) adrift++;
      if (o.arch.cat === 'buildings' && o.need > h.r && o.need < h.r * 1.4) almost++;
    });
    const reach = h.r * 4 + 60;
    for (const c of game.traffic.cars) if (c.active && !c.hunter && Math.hypot(c.obj.x - h.x, c.obj.z - h.z) < reach) near.vehicles++;
    for (const b of game.boats.list) {
      if (!b.active || Math.hypot(b.obj.x - h.x, b.obj.z - h.z) >= reach) continue;
      near[b.obj.arch.cat]++;
      adrift++;
    }
    // How much of the land around is water, and how much of it is steep: looked up in two circles.
    const { land } = game.world;
    let water = 0;
    let steep = 0;
    for (let k = 0; k < 24; k++) {
      const d = reach * (k % 2 ? 1 : 0.5);
      const x = h.x + Math.cos((k * TAU) / 24) * d;
      const z = h.z + Math.sin((k * TAU) / 24) * d;
      if (this.wet(x, z)) water++;
      else if (land.ground(x, z) >= 0 && land.steepness(x, z) > STEEP) steep++;
    }
    for (const w of game.people.list) if (w.active && Math.hypot(w.obj.x - h.x, w.obj.z - h.z) < reach) near.people++;
    for (const w of game.people.visitors) if (Math.hypot(w.obj.x - h.x, w.obj.z - h.z) < reach) near.people++;
    for (const t of game.trains.list) if (t.active) near.rail += t.cars.length;
    for (const t of game.trams.list) if (t.active) near.rail += t.coaches.length;
    const p = game.dayPhase;
    return {
      r: h.r,
      hunger: game.rules.hunger,
      hunted: game.attention > 0.7 || game.time > 110,
      airborne: game.attention > 2.4 || game.crews.heli.active || game.downs + game.corks > 0 || game.time > 330,
      dusk: p > 0.3 && p < 0.85,
      near,
      almost,
      water: water / 24,
      steep: steep / 24,
      adrift,
      shared: game.guest,
    };
  }
}

const DOSE = Object.fromEntries(MUTATIONS.map((m) => [m.id, m.dose])) as Record<MutationId, readonly number[]>;

/** Carries out a card that works at once. */
export function treat(game: Game, m: Mutation): void {
  const d = m.dose[0]!;
  // A share of what is missing, so that one card never deals the next.
  if (m === TREATS[0]) game.mass += (Math.max(0, massForLevel(game.level + 1) - game.mass) * d) / 100;
  else if (m === TREATS[1]) game.reward(d * game.level);
  else game.rerolls += d;
}
