/**
 * Pictures of single things on a pedestal, for the museum. They come from the renderer of the city,
 * drawn into a small target of their own and read back into an ordinary canvas: a page can show
 * hundreds of them without a second connection to the graphics card, and the city never sees it.
 */
import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Color,
  DirectionalLight,
  Fog,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  Vector3,
  WebGLRenderTarget,
  type Material,
  type WebGLRenderer,
} from 'three';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { NOON } from './daylight';
import { TURN, above, aslant, facing } from './facing';
import { Crowd, Person, type Figure } from './figures';
import { buildModel } from './geometry';
import { BAR, BARS, LAMP, LAMPS, WALKER, barGeometry, lampLight } from './lamps';
import { cityMaterial, shared } from './materials';
import { colourOf, sitter } from './sitters';

const LENS = 26;
/** Part of the picture that stays free around a thing. */
const MARGIN = 1.06;
/** A picture from the side shows this much more than the thing is large, and this part of it is below the ground. */
export const SIDE = { room: 1.6, ground: 0.08 } as const;
/** From the ground to the hair of somebody of ordinary size. */
const CROWN = 1.76;

type Axis = 'x' | 'y' | 'z';
/**
 * What somebody held is upright in its model, and the simulation may count it lying: a suitcase, a
 * phone. So its height is whichever side of the model has the same rank as the height there, and its
 * length the longer one of the other two.
 */
export function lying(size: Readonly<Record<Axis, number>>, [w, h, d]: readonly [number, number, number]): { long: Axis; high: Axis } {
  const axes = (['x', 'y', 'z'] as Axis[]).sort((a, b) => size[a] - size[b]);
  const high = axes[[w, d].filter((n) => n < h).length]!;
  return { high, long: axes.filter((a) => a !== high)[1]! };
}
/** At its full length the bar of a crossing would be the whole picture. */
const BAR_LONG = 0.5;

type Shared = typeof shared;
/** What the shaders are told about a place without a hole, at noon in summer. */
const CALM: { [K in keyof Shared]?: (v: Shared[K]['value']) => Shared[K]['value'] } = {
  uHole: (v) => v.set(1e5, 1e5, 0.01, 0.01),
  uLift: () => 0,
  uNight: () => 0,
  uTime: () => 0,
  uPanes: () => 0,
  uCutaway: () => 0,
  uBrow: () => 0,
  uBank: (v) => new Float32Array(v.length),
  uGaps: () => 0,
  uAir: (v) => v.set(0, 0, 0, 0),
  uHaze: (v) => v.set(1e6, 2e6),
  uSnow: (v) => v.set(0, 1e6, 1),
  uSnowSpot: (v) => {
    for (const s of v) s.set(0, 0, 0, 0);
    return v;
  },
  uLeaf: (v) => v.set(1, 0, 0, 0),
  uMood: (v) => v.set(1, 0, 1, 0),
  uFallen: (v) => v.set(0, 0, 0),
  uCrop: (v) => v.set(1, 0, 0, 1),
  uGrass: (v) => v.set(1, 1, 1),
};

type Copyable = { clone(): Copyable; copy(from: unknown): unknown };
const copyable = (v: unknown): v is Copyable => typeof v === 'object' && v !== null && 'clone' in v;

/** Runs with the numbers of the museum in the shaders, and puts those of the city back. */
function calmly(run: () => void): void {
  const undo: (() => void)[] = [];
  for (const [name, set] of Object.entries(CALM) as [keyof Shared, (v: unknown) => unknown][]) {
    const u = shared[name] as { value: unknown };
    const was = u.value;
    if (Array.isArray(was)) {
      const all = (was as Copyable[]).map((v) => v.clone());
      undo.push(() => all.forEach((v, k) => (was as Copyable[])[k]!.copy(v)));
    } else if (copyable(was)) {
      const before = was.clone();
      undo.push(() => was.copy(before));
    } else undo.push(() => (u.value = was));
    u.value = set(was);
  }
  try {
    run();
  } finally {
    for (const back of undo) back();
  }
}

/** Something on its pedestal, ready to be drawn. */
interface Stand {
  key: ArchKey;
  /** Which one of a kind of people. */
  guest: number;
  group: Group;
  /** Corners of everything, for the distance of the camera. */
  corners: Float32Array;
  middle: Vector3;
  /** Its lowest point. */
  low: number;
  /** How large it is without its pedestal. */
  size: Vector3;
  /** The bar of a crossing, which is much longer than the crossing itself. */
  bar: InstancedMesh | null;
  /** For people and what they carry, and where it stands on the pedestal. */
  figure: { of: Figure; at: Vector3 } | null;
  /** The pedestal. */
  steps: readonly Mesh[];
  dispose(): void;
}

export class Exhibits {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(LENS, 1, 0.1, 1000);
  private readonly plain = new OrthographicCamera(-1, 1, 1, -1, 1, 1000);
  private readonly city = cityMaterial();
  private readonly stone = new MeshLambertMaterial({ color: 0xe9dfc8 });
  private readonly block = new BoxGeometry(1, 1, 1);
  private target: WebGLRenderTarget | null = null;
  private stand: Stand | null = null;
  /** Only made when somebody enters the rooms with people in them. */
  private crowd: Crowd | null = null;
  private bytes = new Uint8Array(0);

  constructor(private readonly renderer: WebGLRenderer) {
    const sun = new DirectionalLight(NOON.sun, NOON.sunPower);
    sun.position.set(-3, 5, 4);
    this.scene.add(new HemisphereLight(NOON.up, NOON.down, NOON.fill), sun);
    // The programs of the city know a fog. This one begins behind everything.
    this.scene.fog = new Fog(0xffffff, 1e5, 2e5);
  }

  /**
   * Draws a thing into a canvas, as many pixels wide and high as the canvas is. `turn` is by how much
   * it was turned; without it the thing fills the picture, with it there is room for every side.
   * `bare` leaves the pedestal away, and `guest` says which one of a kind of people stands there. False
   * if there is no picture, because the graphics card has gone.
   */
  draw(key: ArchKey, canvas: HTMLCanvasElement, turn?: number, bare = false, guest = 0): boolean {
    if (this.renderer.getContext().isContextLost()) return false;
    const stand = this.place(key, guest);
    for (const s of stand.steps) s.visible = !bare;
    if (stand.bar) stand.bar.visible = true;
    stand.group.rotation.y = aslant(key) + facing(key) + (turn ?? 0);
    stand.group.updateMatrixWorld(true);
    this.aim(stand, turn !== undefined);
    return this.shoot(canvas, stand, this.camera);
  }

  /**
   * Draws a thing straight from its longer side and without a pedestal, for a comparison of sizes. The
   * canvas is SIDE.room times as many metres wide and high as the thing at its largest.
   */
  side(key: ArchKey, canvas: HTMLCanvasElement): boolean {
    if (this.renderer.getContext().isContextLost()) return false;
    const { w, h, d, cat } = ARCH[key];
    const stand = this.place(key, 0);
    for (const s of stand.steps) s.visible = false;
    if (stand.bar) stand.bar.visible = false;
    const { group, middle, low, figure, size } = stand;
    const held = figure !== null && !(figure.of instanceof Person);
    // The long side, and of both long sides the one it is known by.
    const telling = facing(key);
    group.rotation.y = cat === 'people' || held ? 0 : d > w ? (telling === TURN.other ? TURN.other : TURN.side) : telling === TURN.back ? TURN.back : TURN.front;
    group.position.set(0, 0, 0);
    group.updateMatrixWorld(true);
    // Without its bar a crossing stands where it was built, around 0.
    const centre = stand.bar ? new Vector3() : middle.clone().applyMatrix4(group.matrixWorld);
    group.position.set(-centre.x, -low, -centre.z);
    group.updateMatrixWorld(true);
    const { plain } = this;
    // Everybody is a little smaller or larger than their kind, and the arrow beside them ends at their hair.
    const own = figure?.of instanceof Person ? (CROWN * figure.of.look.size) / h : 1;
    const span = Math.max(w, h, d) * SIDE.room * own;
    const { long, high } = held ? lying(size, [w, h, d]) : { long: 'x', high: 'y' } as const;
    // The model of what fits into a hand has a size of its own. Here it is as long and as high as the numbers say.
    const wide = held ? (span * size[long]) / Math.max(w, d) : span;
    const tall = held ? (span * size[high]) / h : span;
    const [right, up] = [new Vector3(), new Vector3()];
    right[long] = 1;
    up[high] = 1;
    const back = right.clone().cross(up);
    plain.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(right, up, back));
    plain.position.set(0, size.y / 2, 0).addScaledVector(back, 500);
    const ground = -size[high] / 2 - tall * SIDE.ground;
    Object.assign(plain, { left: -wide / 2, right: wide / 2, bottom: ground, top: ground + tall });
    plain.updateProjectionMatrix();
    plain.updateMatrixWorld();
    return this.shoot(canvas, stand, plain);
  }

  private shoot(canvas: HTMLCanvasElement, stand: Stand, camera: PerspectiveCamera | OrthographicCamera): boolean {
    const { renderer, scene } = this;
    const to = canvas.getContext('2d');
    if (!to) return false;
    const n = canvas.width;
    if (stand.figure || this.crowd) this.pose(stand, camera);
    const target = this.sized(n);

    const was = { target: renderer.getRenderTarget(), alpha: renderer.getClearAlpha(), colour: renderer.getClearColor(new Color()) };
    try {
      renderer.setRenderTarget(target);
      renderer.setClearColor(0, 0);
      calmly(() => renderer.render(scene, camera));
      renderer.readRenderTargetPixels(target, 0, 0, n, n, this.bytes);
    } finally {
      renderer.setRenderTarget(was.target);
      renderer.setClearColor(was.colour, was.alpha);
    }
    // It may also have gone while it was drawing.
    if (renderer.getContext().isContextLost()) return false;
    to.putImageData(upright(this.bytes, n), 0, 0);
    return true;
  }

  private sized(n: number): WebGLRenderTarget {
    if (this.target?.width === n) return this.target;
    this.target?.dispose();
    this.target = new WebGLRenderTarget(n, n, { samples: 4, colorSpace: SRGBColorSpace });
    this.bytes = new Uint8Array(n * n * 4);
    return this.target;
  }

  /** Builds a thing and its pedestal. The last one stays, as it may be turned. */
  private place(key: ArchKey, guest: number): Stand {
    if (this.stand?.key === key && this.stand.guest === guest) return this.stand;
    this.clear();
    const group = new Group();
    let min: Vector3;
    let max: Vector3;
    let own = new Float32Array(0);
    let done = (): void => undefined;
    let figure: Stand['figure'] = null;
    let bar: Stand['bar'] = null;
    const held = sitter(key, guest);
    if (held) {
      const { lo, hi } = held;
      const [x, z] = [(lo[0] + hi[0]) / 2, (lo[2] + hi[2]) / 2];
      min = new Vector3(lo[0] - x, 0, lo[2] - z);
      max = new Vector3(hi[0] - x, hi[1] - lo[1], hi[2] - z);
      figure = { of: held.figure, at: new Vector3(-x, -lo[1], -z) };
    } else {
      const { geometry } = buildModel(key);
      const thing = this.single(geometry, this.city, colourOf(key));
      const more = this.moving(key);
      if (key === 'gate') bar = more[0] as InstancedMesh;
      geometry.computeBoundingBox();
      ({ min, max } = geometry.boundingBox!);
      own = geometry.getAttribute('position').array as Float32Array<ArrayBuffer>;
      for (const m of more) {
        const { min: lo, max: hi } = new Box3().setFromObject(m);
        min.min(lo);
        max.max(hi);
      }
      group.add(thing, ...more);
      done = () => {
        for (const m of [thing, ...more]) {
          m.geometry.dispose();
          if (m instanceof InstancedMesh) m.dispose();
          else m.material.dispose();
        }
      };
    }
    const size = max.clone().sub(min);
    const high = 0.05 * Math.max(size.x, size.y, size.z);
    const rim = high * 1.6;
    const steps = [1, 2].map((k) => {
      const m = new Mesh(this.block, this.stone);
      m.scale.set(size.x + rim * k, high, size.z + rim * k);
      m.position.set((min.x + max.x) / 2, min.y - high * (k - 0.5), (min.z + max.z) / 2);
      return m;
    });
    group.add(...steps);
    this.scene.add(group);
    // The lowest step has the widest corners, and they are part of the picture too.
    const [x, z] = [(size.x + rim * 2) / 2, (size.z + rim * 2) / 2];
    const middle = min.clone().add(max).multiplyScalar(0.5);
    const foot: number[] = [];
    for (const y of [min.y, min.y - high * 2]) for (const a of [-x, x]) for (const b of [-z, z]) foot.push(middle.x + a, y, middle.z + b);
    if (figure) for (const y of [min.y, max.y]) for (const a of [min.x, max.x]) for (const b of [min.z, max.z]) foot.push(a, y, b);
    const corners = new Float32Array(own.length + foot.length);
    corners.set(own);
    corners.set(foot, own.length);
    middle.y = (min.y - high * 2 + max.y) / 2;
    this.stand = { key, guest, group, corners, middle, low: min.y, size, bar, figure, steps, dispose: done };
    return this.stand;
  }

  /** Figures know nothing of groups: they are told where they stand and which way they look. */
  private pose(s: Stand, camera: PerspectiveCamera | OrthographicCamera): void {
    const crowd = (this.crowd ??= this.gather());
    crowd.people.length = crowd.things.length = 0;
    if (s.figure) {
      const { of, at } = s.figure;
      const { x, y, z } = this.at.copy(at).applyMatrix4(s.group.matrixWorld);
      Object.assign(of, { x, y, z });
      const yaw = s.group.rotation.y;
      if (of instanceof Person) {
        of.face(yaw);
        crowd.people.push(of);
      } else {
        of.setYaw(yaw);
        crowd.things.push(of);
      }
    }
    crowd.flush(camera, 1);
  }

  private gather(): Crowd {
    const c = new Crowd();
    c.force = 'near';
    c.shadows = false;
    this.scene.add(c.group);
    return c;
  }

  /** What the city draws beside the model: a signal shows red, and the bar of a crossing is down. */
  private moving(key: ArchKey): (InstancedMesh | Mesh<BoxGeometry, MeshBasicMaterial>)[] {
    if (key === 'gate') {
      const bar = this.single(barGeometry(), this.city, 0xffffff);
      bar.scale.x = BAR_LONG;
      bar.position.y = BAR.high;
      return [bar];
    }
    if (key === 'tramlight') {
      const bar = new Mesh(new BoxGeometry(LAMP.size * BARS.long, LAMP.size * BARS.thin, LAMP.deep), new MeshBasicMaterial({ color: new Color(...BARS.white), fog: false }));
      bar.position.set(0, LAMPS[key], BARS.out);
      return [bar];
    }
    if (key === 'walklight') {
      return WALKER.red.map(([side, up, w, h]) => {
        const part = new Mesh(new BoxGeometry(w, h, WALKER.deep), new MeshBasicMaterial({ color: new Color(...lampLight(false, true)), fog: false }));
        part.position.set(side, LAMPS[key] + up, 0);
        return part;
      });
    }
    if (key !== 'signal' && key !== 'railsignal') return [];
    return [false, true].map((lower) => {
      const lamp = new Mesh(new BoxGeometry(LAMP.size, LAMP.size, LAMP.deep), new MeshBasicMaterial({ color: new Color(...lampLight(lower, !lower)), fog: false }));
      lamp.position.set(0, LAMPS[key] - (lower ? LAMP.step : 0), LAMP.out);
      return lamp;
    });
  }

  /** One instance, as the shader of the city wants it: standing on level ground at height 0. */
  private single(geometry: BufferGeometry, material: Material, tint: number): InstancedMesh {
    geometry.setAttribute('aLand', new InstancedBufferAttribute(new Float32Array(4), 4));
    const m = new InstancedMesh(geometry, material, 1);
    m.setMatrixAt(0, new Matrix4());
    m.setColorAt(0, new Color(tint));
    m.frustumCulled = false;
    return m;
  }

  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly back = new Vector3();
  private readonly at = new Vector3();

  /** As near as possible, with every corner in the picture. */
  private aim(s: Stand, round: boolean): void {
    const { camera, right, up, back, at } = this;
    const pitch = above(s.key);
    back.set(0, Math.sin(pitch), Math.cos(pitch));
    right.set(1, 0, 0);
    up.crossVectors(back, right);
    const tan = Math.tan((LENS * Math.PI) / 360);
    const { corners, middle } = s;
    let dist = 0;
    const reach = (x: number, y: number): void => {
      dist = Math.max(dist, Math.max(Math.abs(x), Math.abs(y)) / tan + at.dot(back));
    };
    // Turned round its middle, so the camera looks at the middle too.
    const centre = middle.clone().applyMatrix4(s.group.matrixWorld);
    s.group.position.set(s.group.position.x - centre.x, 0, s.group.position.z - centre.z);
    s.group.updateMatrixWorld(true);
    for (let i = 0; i < corners.length; i += 3) {
      at.fromArray(corners, i);
      if (round) {
        // The same distance for every side, or the thing would grow and shrink while it turns.
        const r = Math.hypot(at.x - middle.x, at.z - middle.z);
        const y = at.y - middle.y;
        for (const [x, z] of [[r, 0], [0, r], [0, -r]] as const) {
          at.set(x, y, z);
          reach(at.dot(right), at.dot(up));
        }
      } else {
        at.applyMatrix4(s.group.matrixWorld);
        at.y -= middle.y;
        reach(at.dot(right), at.dot(up));
      }
    }
    dist *= MARGIN;
    camera.position.set(0, middle.y, 0).addScaledVector(back, dist);
    camera.near = dist * 0.05;
    camera.far = dist * 4;
    camera.rotation.set(-pitch, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  /** Gives back what the last thing took. */
  clear(): void {
    if (!this.stand) return;
    this.scene.remove(this.stand.group);
    this.stand.dispose();
    this.stand = null;
  }

  dispose(): void {
    this.clear();
    this.target?.dispose();
    this.target = null;
    this.crowd?.dispose();
    for (const d of [this.city, this.stone, this.block]) d.dispose();
  }
}

/** Rows come from below, and colours at a soft edge are already mixed with the empty background. */
function upright(from: Uint8Array, n: number): ImageData {
  const out = new ImageData(n, n);
  const { data } = out;
  for (let y = 0; y < n; y++) {
    let i = (n - 1 - y) * n * 4;
    let k = y * n * 4;
    for (let x = 0; x < n; x++, i += 4, k += 4) {
      const a = from[i + 3]!;
      if (a === 0) continue;
      // The card mixes light, the bytes are what the eye sees.
      const f = a === 255 ? 1 : (255 / a) ** (1 / 2.2);
      data[k] = from[i]! * f;
      data[k + 1] = from[i + 1]! * f;
      data[k + 2] = from[i + 2]! * f;
      data[k + 3] = a;
    }
  }
  return out;
}

/** For tests: everything in the shaders that depends on the place and the time. */
export const calmed = Object.keys(CALM) as (keyof Shared)[];
