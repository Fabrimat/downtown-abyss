/**
 * The people inside a building: those of the city, dressed for their work. The simulation says who is where and in
 * what mood, and from that and from how fast they move this picks their movements.
 */
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, MeshLambertMaterial, Object3D, type Camera, type Scene } from 'three';
import { clamp, damp, turnTo } from '../../core/math';
import { hash, hash01 } from '../../core/rng';
import type { AreaId, Interior, Rect } from '../../sim/inside/layout';
import { Mood, type Body, type People } from '../../sim/inside/people';
import type { Job, Kit, Post } from '../../sim/inside/posts';
import type { Room, Visitor } from '../../sim/inside/room';
import type { Role } from '../../sim/folk';
import { Crowd, figureVertex, type Person } from '../figures';
import type { ClipName } from '../gait';
import { DYE, type Colour, type Wear } from '../tailor';
import { cap, dress, type Look } from '../wardrobe';
import { LOOKS } from './looks';
import { model } from './models';

/** Seconds that somebody takes to fall into the hole. */
const FALL = 0.55;
/**
 * People are larger than life, like all the small things in there: from so far up they have to be seen at once
 * between machines. Their feet still do not slide, for a step grows with them.
 */
const GROWN = 1.5;
/** Height of the seat of a chair, where the movement of sitting has it, and of what one sleeps on. */
const CHAIR = 0.57;
const SEAT = 0.5;
const BED: Readonly<Record<string, number>> = { sofa: 0.62 };
/** Metres from the one who pushes to the middle of the trolley. */
const AHEAD = 1.75;

/** The colour of the overalls in every area, to be told apart from its floor. Elsewhere they come from all over. */
const CLOTH: Readonly<Partial<Record<AreaId | 'way', Colour>>> = {
  loading: 'orange', store: 'forest', packing: 'red', production: 'sun', workshop: 'olive', changing: 'denim', control: 'sea',
};
const ANY: readonly Colour[] = ['orange', 'forest', 'red', 'sun', 'denim', 'sea'];
const ROLE: Readonly<Record<Kit, Role>> = { worker: 'builder', smith: 'builder', painter: 'builder', lab: 'nurse', clerk: 'office', guard: 'police', boss: 'office', cook: 'cook', cleaner: 'cleaner', visitor: 'tourist' };

/** What somebody has on. The same number gives the same person, whatever they work. */
export function outfit(post: Post, seed: number): Look {
  const { kit, area } = post;
  const look = dress(seed, ROLE[kit], 'none', hash01(seed, 31) < 0.15 ? 'old' : 'adult');
  const set = (dyes: Partial<Record<keyof typeof DYE, Colour>>): void => {
    for (const [k, c] of Object.entries(dyes)) look.dyes[DYE[k as keyof typeof DYE]] = c;
  };
  const all = (c: Colour): void => set({ top: c, front: c, thigh: c, shin: c });
  switch (kit) {
    case 'worker': {
      const c = CLOTH[area] ?? ANY[hash(seed, 32) % ANY.length]!;
      all(c);
      set({ hat: c === 'sun' ? 'white' : c === 'red' || c === 'orange' ? 'white' : 'sun', shoe: 'ink' });
      // At the table and in the changing room one takes it off.
      if (area === 'canteen' || area === 'changing') cap(look, null);
      break;
    }
    case 'smith':
      all('slate');
      look.load = null;
      look.skirt = 'apron';
      set({ skirt: 'tan', hat: 'red', sleeve: 'slate', shoe: 'ink' });
      break;
    case 'painter':
      all('white');
      look.load = null;
      look.skirt = 'apron';
      set({ skirt: (['rose', 'sky', 'mint', 'orange'] as const)[hash(seed, 33) % 4]!, sleeve: 'white', cuff: 'white', hat: 'rose' });
      cap(look, 'cap');
      break;
    case 'lab':
      look.skirt = 'coat';
      look.load = null;
      set({ top: 'white', sleeve: 'white', cuff: 'white', skirt: 'white', front: 'mint', thigh: 'scrubs', shin: 'scrubs', shoe: 'white' });
      break;
    case 'boss':
      look.girth = 1.32;
      look.size = 1.08;
      look.skirt = 'jacket';
      look.load = 'tie';
      look.gait = 'walk';
      set({ top: 'wine', front: 'white', sleeve: 'wine', cuff: 'wine', skirt: 'wine', thigh: 'ink', shin: 'ink', hat: 'sun' });
      break;
    default:
  }
  if (look.gait === 'laden' || look.gait === 'jog') look.gait = 'walk';
  return look;
}

type Item = Wear['item'] | null;
type Act = readonly [clip: ClipName, gesture: ClipName, item?: Item];

/** What each job looks like. Of several ways everybody has one. */
const ACTS: Readonly<Record<Job, readonly Act[]>> = {
  type: [['sit', 'type']],
  eat: [['sit', 'bite', 'sandwich'], ['sit', 'sip', 'coffee'], ['sit', 'talk'], ['sit', 'bite', 'pizza'], ['sit', 'chat']],
  meet: [['sit', 'talk'], ['sit', 'text', 'phone'], ['sit', 'chat'], ['sit', 'read', 'newspaper'], ['sit', 'point']],
  read: [['sit', 'read', 'newspaper']],
  rest: [['sit', 'text', 'phone'], ['sit', 'sip', 'coffee'], ['sit', 'read', 'newspaper']],
  sleep: [['flat', 'none']],
  press: [['stand', 'knock', 'hammer'], ['stand', 'type'], ['stand', 'lend']],
  stoke: [['dig', 'none', 'hoe']],
  hammer: [['stand', 'knock', 'hammer']],
  test: [['stand', 'lend'], ['stand', 'type'], ['stand', 'sip', 'coffee']],
  paint: [['sweep', 'none', 'broom']],
  serve: [['stand', 'parcel', 'plate'], ['stand', 'type']],
  coffee: [['stand', 'sip', 'coffee']],
  look: [['stand', 'akimbo'], ['stand', 'point'], ['stand', 'folded'], ['stand', 'film', 'phone']],
  boss: [['stand', 'akimbo'], ['stand', 'call', 'phone']],
  queue: [['stand', 'folded'], ['stand', 'text', 'phone'], ['stand', 'akimbo'], ['stand', 'call', 'phone'], ['stand', 'none']],
  chat: [['stand', 'talk'], ['stand', 'sip', 'coffee'], ['stand', 'chat']],
  guard: [['stand', 'akimbo'], ['stand', 'folded']],
  list: [['stand', 'read', 'newspaper']],
  call: [['stand', 'call', 'phone']],
  dance: [['dance', 'none']],
  idle: [['stand', 'none'], ['stand', 'text', 'phone']],
  carry: [['stand', 'parcel', 'parcel']],
  push: [['stand', 'push']],
  mop: [['sweep', 'none', 'broom']],
};

/** How somebody moves just now. `k` is which of the ways is theirs, `nerve` from 0 to 1 how they take a fright. */
export function manner(b: Body, k: number, nerve: number, calm: boolean): Act {
  const arms: ClipName = calm || nerve > 0.75 ? 'shock' : 'panic';
  const { job } = b.post;
  switch (b.mood) {
    case Mood.Start:
      return ['stand', arms];
    case Mood.Run:
      return [b.moving ? 'flee' : 'stand', nerve < 0.7 ? arms : 'none'];
    case Mood.Hide:
      return ['stand', nerve < 0.35 ? 'shock' : nerve < 0.6 ? 'point' : 'akimbo'];
    case Mood.Cower:
      return ['stand', 'shock'];
    case Mood.Pulled:
    case Mood.Gone:
      return ['tumble', 'none'];
    case Mood.Back:
      return ['walk', 'none'];
    default:
  }
  const list = ACTS[job];
  // The chair is gone, and that is how one looks at where it was.
  if (b.post.on >= 0 && !b.settled) return ['stand', 'shock'];
  const act = list[k % list.length]!;
  if (job === 'dance' && calm) return ['stand', 'chat'];
  if (!b.post.way) return act;
  // Back for the next one with empty hands.
  if (job === 'carry') return [b.moving ? 'walk' : 'stand', b.home ? 'none' : 'parcel', b.home ? null : 'parcel'];
  if (job === 'push') return [b.moving ? 'walk' : 'stand', b.cart?.held && !b.cart.gone ? 'push' : 'none'];
  return b.moving ? ['walk', 'shoulder', 'broom'] : act;
}

interface Puppet {
  body: Body;
  person: Person;
  k: number;
  nerve: number;
  item: Item;
  x: number;
  z: number;
}

const at = new Object3D();

export class Staff {
  readonly crowd: Crowd;
  readonly carts: InstancedMesh;
  private staff: People | null = null;
  private puppets: Puppet[] = [];
  private clock = 0;
  /** How high each of those who sleep lies. */
  private readonly beds = new Map<number, number>();

  /** `things` is the material of everything else in there, for the trolleys. */
  constructor(private readonly interior: Interior, things: MeshLambertMaterial) {
    this.crowd = new Crowd((tables) => {
      const m = new MeshLambertMaterial({ vertexColors: true, flatShading: true });
      // A little brighter than what they stand before.
      m.color.setScalar(1.3);
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, tables);
        s.vertexShader = figureVertex.replace('at *= size;', `at *= size * ${GROWN.toFixed(2)};`);
      };
      m.customProgramCacheKey = () => 'hall-people';
      return m;
    });
    this.crowd.shadows = false;
    const geometry = model('trolley');
    const most = interior.crews?.reduce((n, c) => n + (c.job === 'push' ? c.n : 0), 0) ?? 0;
    // The colours of the house come last in the table of the scene.
    geometry.setAttribute('aArea', new InstancedBufferAttribute(new Float32Array(Math.max(1, most)).fill(Object.keys(LOOKS).length), 1));
    this.carts = new InstancedMesh(geometry, things, Math.max(1, most));
    this.carts.name = 'carts';
    this.carts.instanceMatrix.setUsage(DynamicDrawUsage);
    this.carts.frustumCulled = false;
    this.carts.count = 0;
  }

  join(scene: Scene): void {
    scene.add(this.crowd.group, this.carts);
  }

  leave(scene: Scene): void {
    scene.remove(this.crowd.group, this.carts);
    this.crowd.dispose();
    this.carts.geometry.dispose();
    this.carts.dispose();
  }

  /** Who works there gets dressed, once for every room. */
  private meet(people: People): void {
    this.staff = people;
    this.crowd.people.length = 0;
    this.puppets = people.list.map((body) => {
      const person = this.crowd.add(outfit(body.post, body.seed));
      return { body, person, k: body.post.k, nerve: hash01(body.seed, 34), item: null, x: body.x, z: body.z };
    });
  }

  /**
   * Moves everybody in sight on by a frame and draws them. `shade` lays a shadow under a place. `pixels` is how many
   * of them a metre has at a distance of one metre.
   */
  render(room: Room, me: Visitor, seen: Rect, dt: number, calm: boolean, camera: Camera, pixels: number, shade: (x: number, z: number, wide: number, deep: number) => void): void {
    if (this.staff !== room.people) this.meet(room.people);
    this.clock += dt;
    let carts = 0;
    for (const p of this.puppets) {
      const { body: b, person } = p;
      const { cart } = b;
      if (cart && !cart.gone && this.near(cart.x, cart.z, seen)) {
        const x = cart.x + Math.sin(cart.yaw) * AHEAD;
        const z = cart.z + Math.cos(cart.yaw) * AHEAD;
        at.position.set(x, 0, z);
        at.rotation.set(0, cart.yaw + Math.PI / 2, 0);
        at.scale.setScalar(1);
        at.updateMatrix();
        this.carts.setMatrixAt(carts++, at.matrix);
        shade(x, z, 2, 2);
      }
      const there = (b.mood !== Mood.Gone || b.t < FALL) && this.near(b.x, b.z, seen);
      person.fade = there ? 1 : 0;
      if (there) this.act(p, me, dt, calm, shade);
      p.x = b.x;
      p.z = b.z;
    }
    this.carts.count = carts;
    this.carts.visible = carts > 0;
    this.carts.instanceMatrix.needsUpdate = true;
    this.crowd.flush(camera, pixels);
  }

  private near(x: number, z: number, { x0, z0, x1, z1 }: Rect): boolean {
    return x > x0 - 2 && x < x1 + 2 && z > z0 - 2 && z < z1 + 2;
  }

  private act(p: Puppet, me: Visitor, dt: number, calm: boolean, shade: (x: number, z: number, wide: number, deep: number) => void): void {
    const { body: b, person } = p;
    const [clip, gesture, item = null] = manner(b, p.k, p.nerve, calm);
    if (item !== p.item) {
      p.item = item;
      person.hold(item);
    }
    person.motion.play(clip === 'walk' ? person.look.gait : clip, gesture);
    const way = Math.hypot(b.x - p.x, b.z - p.z);
    person.step(dt, way > 3 ? 0 : way / GROWN);
    person.x = b.x;
    person.z = b.z;
    person.y = 0;
    person.upright = true;
    if (b.mood === Mood.Gone || b.mood === Mood.Pulled) {
      // Head over heels, and down with the last metres.
      const t = b.mood === Mood.Gone ? b.t / FALL : 0;
      const to = b.taken ?? b;
      person.upright = false;
      person.x += (to.x - b.x) * t;
      person.z += (to.z - b.z) * t;
      person.y = b.mood === Mood.Gone ? 1.2 * Math.sin(Math.min(1, t * 2) * Math.PI * 0.5) - 5.5 * t * t : 0.5;
      person.fade = 1 - 0.55 * t;
      const turn = calm ? 0 : (this.clock * 7 + b.seed) % (2 * Math.PI);
      this.lay(person, b.yaw, turn);
      return;
    }
    if (b.post.job === 'sleep' && b.settled) {
      const dir = b.yaw + Math.PI / 2;
      // Feet and head at the same distance from the middle.
      person.x += Math.sin(dir) * 0.85 * GROWN;
      person.z += Math.cos(dir) * 0.85 * GROWN;
      person.y = this.bed(b.post.on) + 0.12 * GROWN;
      person.upright = false;
      this.lay(person, dir, -Math.PI / 2);
      return;
    }
    person.setYaw(b.yaw);
    if (clip === 'sit') person.y = CHAIR - SEAT * GROWN * person.look.size;
    // Whoever is close to it cannot help looking at it.
    const ex = me.x - b.x;
    const ez = me.z - b.z;
    const worry = clamp((16 - (Math.hypot(ex, ez) - me.r)) / 7, 0, 1);
    const turn = clamp(turnTo(b.yaw, Math.atan2(ex, ez)), -1.2, 1.2) * worry * (b.mood === Mood.Run ? 0.6 : 1);
    person.lookX += (turn - person.lookX) * damp(6, dt);
    person.lookY += (0.22 * worry - person.lookY) * damp(6, dt);
    shade(b.x, b.z, 1.5, 1.3);
  }

  /** Turned about its own width first, and then about the upright. */
  private lay(person: Person, yaw: number, pitch: number): void {
    const [s, c] = [Math.sin(yaw / 2), Math.cos(yaw / 2)];
    const [u, v] = [Math.sin(pitch / 2), Math.cos(pitch / 2)];
    person.qx = c * u;
    person.qy = s * v;
    person.qz = -s * u;
    person.qw = c * v;
  }

  private bed(thing: number): number {
    let y = this.beds.get(thing);
    if (y === undefined) {
      const { kind } = this.interior.floors[0]!.things[thing]!;
      y = BED[kind];
      if (y === undefined) {
        const g = model(kind);
        g.computeBoundingBox();
        y = g.boundingBox!.max.y;
        g.dispose();
      }
      this.beds.set(thing, y);
    }
    return y;
  }
}
