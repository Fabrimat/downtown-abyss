/**
 * The picture of the inside of a building: a small scene of its own on the city's renderer, without the city's
 * shaders and without shadow maps. It only reads the room and the visitor. It takes the renderer as it finds it:
 * whoever calls has set the render target and the tone mapping.
 */
import {
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  type WebGLRenderer,
} from 'three';
import { damp } from '../../core/math';
import { WALLS, areaAt, type Floor, type Interior, type Rect, type Thing, type ThingKind } from '../../sim/inside/layout';
import { INSIDE, THINGS } from '../../sim/inside/numbers';
import { postsOf } from '../../sim/inside/posts';
import type { Room, Visitor } from '../../sim/inside/room';
import { ahead, FOV, place, sight, target } from './camera';
import { disc, Hole } from './hole';
import { Litter } from './litter';
import { GROUND, HOUSE, LOOKS, topOf } from './looks';
import { glass, lamp, model, shutter, walls } from './models';
import { Staff } from './people';
import { cone, drawSprayer } from './sprayer';

/** Seconds a thing takes to drop out of sight, and the walls of the office to go down. */
const DROP = 0.35;
const DOWN = 0.6;
/** Metres a thing sinks while the hole is working on it. */
const SINK = 0.9;

/** The patch under a thing, and the glow before a furnace: colour and strength. */
const SHADE = [0.02, 0.015, 0.05, 0.4];
const FIRE = [1, 0.32, 0.03, 0.75];

/**
 * The colours of the areas, four each: wall, top, skirting, accent, see `PAINT`. The house's own come last. A part
 * painted in a stand-in has nothing but noughts and ones in it, and is neither black nor white.
 */
const AREA_LOOKS = [...Object.values(LOOKS), HOUSE];
const paint = { value: AREA_LOOKS.flatMap((l) => [l.wall, topOf(l.wall), l.skirt, l.accent].map((hex) => new Color(hex))) };
const PAINTED = /* glsl */ `#include <color_vertex>
vec3 off = abs(color - .5);
float code = dot(step(.5, color), vec3(1., 2., 4.));
if (min(off.x, min(off.y, off.z)) > .499 && code > .5 && code < 6.5) {
  int slot = code > 5.5 ? 1 : code > 4.5 ? 0 : code > 3.5 ? 3 : 2;
  vColor.rgb = uPaint[int(aArea + .5) * 4 + slot];
}`;

/** Pieces of partition that are drawn with the model of another one, so much longer. One draw for both. */
const AS: Partial<Record<ThingKind, { of: ThingKind; long: number }>> = { stub: { of: 'wall', long: 0.5 }, slope: { of: 'backwall', long: 0.725 } };

/** Which area's colours a thing wears: where it stands, and for a partition the side that is seen. */
function dressed(floor: Floor, t: Thing): number {
  const { x, z } = t;
  let a = areaAt(floor, x, z);
  if (t.kind === 'jamb' || WALLS.has(t.kind)) {
    // A slanted or a long one shows its front, one that runs towards the camera the side of the room.
    a = t.turn ? (areaAt(floor, x + Math.sign(x), z) ?? areaAt(floor, x - Math.sign(x), z)) : (areaAt(floor, x + Math.sin(t.yaw ?? 0), z + 1) ?? (t.kind === 'jamb' ? undefined : areaAt(floor, x, z - 1.5)));
  }
  return a ? Object.keys(LOOKS).indexOf(a.id) : AREA_LOOKS.length - 1;
}

/** The things of one kind, and which of the room's they are. */
interface Kind {
  mesh: InstancedMesh;
  of: readonly number[];
  /** The area of each instance that is drawn, written with its place. */
  area: InstancedBufferAttribute;
}

const at = new Object3D();
at.rotation.order = 'YXZ';
const spot = new Vector3();
const size = new Vector2();

export class InsideView {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera();
  private readonly things = new MeshLambertMaterial({ vertexColors: true });
  private readonly uGlow = { value: 1 };
  private interior: Interior | null = null;
  private jobs: (() => void)[] = [];
  private ready = false;
  /** Tells a compilation that has been overtaken. */
  private round = 0;
  private kinds: Kind[] = [];
  private hole: Hole | null = null;
  private blobs: InstancedMesh | null = null;
  private litter: Litter | null = null;
  private staff: Staff | null = null;
  private tint: Float32Array | null = null;
  private walling: Mesh[] = [];
  /** Red over the door of the boss while it is shut, green once it is open. */
  private lamps: Mesh[] = [];
  private dress = new Float32Array(0);
  private room: Room | null = null;
  /** Per thing: seconds since it went, and how far it had been taken the frame before. */
  private fallen = new Float32Array(0);
  private held = new Float32Array(0);
  private shake = new Float32Array(0);
  private shut = 1;
  private gape = 0;
  private clock = 0;
  /** How far before the hole the eye looks. */
  private readonly lead = { x: 0, z: 0 };
  private readonly seen: Rect = { x0: 0, z0: 0, x1: 0, z1: 0 };
  private pane: MeshLambertMaterial | null = null;

  constructor(private readonly renderer: WebGLRenderer) {
    // Where the floor ends the ground goes on, in the very same colour.
    this.scene.background = new Color(GROUND);
    const sky = new HemisphereLight(0xfff4e0, 0x6e6680, 2);
    const sun = new DirectionalLight(0xffffff, 1.5);
    sun.position.set(14, 30, 18);
    this.scene.add(sky, sun, cone);
    this.painted(this.things);
  }

  /** The colours of the area, and what always glows, furnaces and lamps, as bright as it is painted. */
  private painted(material: MeshLambertMaterial): MeshLambertMaterial {
    material.onBeforeCompile = (s) => {
      s.uniforms['uHot'] = this.uGlow;
      s.uniforms['uPaint'] = paint;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute vec4 aFx;\nattribute float aArea;\nuniform vec3 uPaint[${paint.value.length}];\nvarying float vHot;`)
        .replace('#include <color_vertex>', PAINTED)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat kind = mod(aFx.y + .5, 8.) - .5;\nvHot = step(3.5, kind) * step(kind, 4.5);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uHot;\nvarying float vHot;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vHot * uHot * .8;\ndiffuseColor.rgb *= 1. - .8 * vHot;');
    };
    material.customProgramCacheKey = () => 'hall-things';
    return material;
  }

  /** Makes ready what `step` will build. Called again with the same building it does nothing. */
  prepare(interior: Interior): void {
    if (this.interior === interior) return;
    this.clear();
    this.interior = interior;
    const floor = interior.floors[0]!;
    this.jobs = [
      () => {
        this.dress = Float32Array.from(floor.things, (t) => dressed(floor, t));
      },
      () => {
        this.hole = new Hole(floor);
        this.scene.add(this.hole.floor, this.hole.group);
      },
      () => this.build(floor),
      ...[...new Set(floor.things.map((t) => AS[t.kind]?.of ?? t.kind))].map((kind) => () => this.kind(floor, kind)),
      () => this.shadows(floor),
      () => {
        this.litter = new Litter(floor.things.length);
        this.scene.add(this.litter.mesh);
      },
      () => {
        if (!interior.crews) return;
        this.staff = new Staff(interior, this.things);
        this.staff.join(this.scene);
      },
      () => void this.compile(),
    ];
  }

  /** One part a frame. True once all of it can be shown without a halt. */
  step(): boolean {
    this.jobs.shift()?.();
    // Beside it the places of the people, a little in every picture.
    const posts = this.interior?.crews ? postsOf(this.interior) : null;
    return (!posts || posts.step()) && this.ready;
  }

  render(room: Room, me: Visitor, dt: number, calm: boolean, aspect: number, shake = 0): void {
    this.prepare(room.interior);
    // Entered before the steps were done: it has to be shown all the same.
    while (this.jobs.length > 1) this.step();
    const floor = room.interior.floors[0]!;
    if (this.room !== room) this.meet(room);
    this.clock += dt;
    this.gape = Math.max(0, this.gape - dt * 3);
    this.uGlow.value = calm ? 1 : 0.9 + 0.1 * Math.sin(this.clock * 3.1) + 0.04 * Math.sin(this.clock * 7.7);
    // Gently towards where it is heading, never with reduced motion.
    const want = ahead(aspect, me.r, me.vx, me.vz);
    const follow = damp(2, dt);
    this.lead.x = calm ? 0 : this.lead.x + (want.x - this.lead.x) * follow;
    this.lead.z = calm ? 0 : this.lead.z + (want.z - this.lead.z) * follow;
    const look = target(floor, me.x + this.lead.x, me.z + this.lead.z, aspect, me.r);
    place(this.camera, look, aspect, me.r);
    // A short jolt from a hit. Who wants it calm gets none, see View.shake.
    if (shake > 0) {
      this.camera.position.x += Math.sin(this.clock * 61) * shake * 1.4;
      this.camera.position.z += Math.sin(this.clock * 47) * shake * 1.1;
      this.camera.updateMatrixWorld();
    }
    sight(look, aspect, me.r, this.seen);
    this.arrange(room, floor, me, dt, calm);
    this.office(room, dt, calm);
    this.hole!.update(dt, me, calm, this.gape);
    drawSprayer(room.sprayer, calm);
    this.renderer.render(this.scene, this.camera);
  }

  /** All of the floor at once from straight above, for a plan of the building. Call `render` once before. */
  whole(aspect: number): void {
    const floor = this.room!.interior.floors[0]!;
    Object.assign(this.seen, { x0: -floor.w, z0: -floor.d, x1: floor.w, z1: floor.d });
    this.arrange(this.room!, floor, this.room!.admit(), 0, true);
    const span = 2 * Math.tan((5 * Math.PI) / 360);
    const high = Math.max(floor.d + 6, (floor.w + 6) / aspect) / span;
    this.camera.fov = 5;
    this.camera.aspect = aspect;
    this.camera.near = high - 40;
    this.camera.far = high + 40;
    this.camera.position.set(0, high, 0);
    this.camera.up.set(0, 0, -1);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    this.camera.up.set(0, 1, 0);
  }

  /** Where a place of the hall is on the screen, in CSS pixels. False behind the eye. */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    spot.set(x, y, z).project(this.camera);
    this.renderer.getSize(size);
    out.x = ((spot.x + 1) / 2) * size.x;
    out.y = ((1 - spot.y) / 2) * size.y;
    return spot.z > -1 && spot.z < 1;
  }

  /** The card came back without what it had been told. */
  restored(): void {
    if (this.interior && this.jobs.length === 0) {
      this.ready = false;
      void this.compile();
    }
  }

  private async compile(): Promise<void> {
    const round = ++this.round;
    place(this.camera, { x: 0, z: 0 }, 1);
    try {
      // Without the extension there is nothing to wait for, and asking to would be warned about.
      if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(this.scene, this.camera);
      else this.renderer.compile(this.scene, this.camera);
    } catch {
      // It will be compiled when it is drawn.
    }
    if (round === this.round) this.ready = true;
  }

  private clear(): void {
    for (const o of [this.hole?.floor, this.hole?.group, this.blobs, this.litter?.mesh, ...this.walling, ...this.lamps, ...this.kinds.map((k) => k.mesh)]) {
      if (!o) continue;
      this.scene.remove(o);
      o.traverse((c) => (c as Mesh).geometry?.dispose());
    }
    this.staff?.leave(this.scene);
    this.hole = this.blobs = this.litter = this.staff = this.room = null;
    this.kinds = [];
    this.walling = [];
    this.lamps = [];
    this.pane?.dispose();
    this.pane = null;
    this.ready = false;
    this.round++;
  }

  /** The walls of the hall, and the shutter and glass of the office. */
  private build(floor: Floor): void {
    const outer = new Mesh(walls(floor), this.things);
    this.walling = [outer];
    if (floor.vault) {
      this.walling.push(new Mesh(shutter(floor), this.things), new Mesh(glass(floor), this.glazing(0.3)));
    }
    if (floor.vault) this.lamps = [false, true].map((open) => new Mesh(lamp(floor, open), this.things));
    this.scene.add(...this.walling, ...this.lamps);
  }

  private glazing(opacity: number): MeshLambertMaterial {
    return new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity, depthWrite: false });
  }

  private kind(floor: Floor, kind: ThingKind): void {
    const of = floor.things.flatMap((t, i) => ((AS[t.kind]?.of ?? t.kind) === kind ? [i] : []));
    if (kind === 'pane') this.pane = this.painted(this.glazing(0.55));
    const geometry = model(kind);
    const area = new InstancedBufferAttribute(new Float32Array(of.length), 1);
    area.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aArea', area);
    const mesh = new InstancedMesh(geometry, kind === 'pane' ? this.pane! : this.things, of.length);
    mesh.name = kind;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Things move and drop: where they can be is the whole hall.
    mesh.frustumCulled = false;
    of.forEach((i, k) => {
      const t = floor.things[i]!;
      this.stand(t, 0);
      mesh.setMatrixAt(k, at.matrix);
      area.setX(k, this.dress[i]!);
    });
    this.kinds.push({ mesh, of, area });
    this.scene.add(mesh);
  }

  private stand(t: Thing, y: number, x = t.x, z = t.z): void {
    at.position.set(x, y, z);
    at.rotation.set(0, (t.turn * Math.PI) / 2 + (t.yaw ?? 0), 0);
    at.scale.set((AS[t.kind]?.long ?? 1) * (t.long ?? 1), 1, t.thick ? 1.35 : 1);
    at.updateMatrix();
  }

  /** A soft dark patch under each thing, and a warm one before the mouth of each furnace. One draw for all. */
  private shadows(floor: Floor): void {
    // And one under everybody who works there, and under what they push.
    const people = this.interior?.crews?.reduce((n, c) => n + 2 * c.n, 0) ?? 0;
    const most = floor.things.length + floor.things.filter((t) => t.kind === 'furnace').length + people;
    const tint = (this.tint = new Float32Array(most * 4));
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    geometry.setAttribute('aTint', new InstancedBufferAttribute(tint, 4));
    const material = new ShaderMaterial({
      name: 'hall-blobs',
      transparent: true,
      depthWrite: false,
      uniforms: { ...disc },
      vertexShader: /* glsl */ `
attribute vec4 aTint;
varying vec4 vTint;
varying vec2 vU, vW;
void main(){
  vTint = aTint;
  vU = position.xz * 2.;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
  w.y = .02;
  vW = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
      fragmentShader: /* glsl */ `
uniform vec3 uDisc;
varying vec4 vTint;
varying vec2 vU, vW;
void main(){
  if (length(vW - uDisc.xy) < uDisc.z) discard;
  vec2 q = vU * vU;
  float a = smoothstep(1., .25, sqrt(sqrt(q.x * q.x + q.y * q.y)));
  gl_FragColor = vec4(vTint.rgb, vTint.a * a);
  #include <colorspace_fragment>
}`,
    });
    this.blobs = new InstancedMesh(geometry, material, most);
    this.blobs.instanceMatrix.setUsage(DynamicDrawUsage);
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = -1;
    this.scene.add(this.blobs);
  }

  /** A room seen for the first time: what is gone already is not seen to drop. */
  private meet(room: Room): void {
    this.room = room;
    const n = room.gone.length;
    this.fallen = Float32Array.from({ length: n }, (_, i) => (room.gone[i] ? DROP : 0));
    this.held = Float32Array.from(room.held);
    this.shake = new Float32Array(n);
    this.shut = room.open ? 0 : 1;
    this.gape = 0;
    this.lead.x = this.lead.z = 0;
  }

  /** Only what is in sight is drawn: the instances of each kind are written afresh, one after the other. */
  private arrange(room: Room, floor: Floor, me: Visitor, dt: number, calm: boolean): void {
    let blob = 0;
    const { x0, z0, x1, z1 } = this.seen;
    this.litter!.begin();
    for (const { mesh, of, area } of this.kinds) {
      let n = 0;
      for (let k = 0; k < of.length; k++) {
        const i = of[k]!;
        const t = floor.things[i]!;
        const { a, b } = THINGS[t.kind];
        const hold = t.thick ? INSIDE.thick : THINGS[t.kind].hold;
        let drop = 0;
        if (room.gone[i]) {
          if (this.fallen[i] === 0) this.gape = 1;
          this.fallen[i] = Math.min(DROP, this.fallen[i]! + dt);
          drop = this.fallen[i]! / DROP;
        }
        this.shake[i] = room.held[i]! > this.held[i]! ? 1 : Math.max(0, this.shake[i]! - dt * 6);
        this.held[i] = room.held[i]!;
        const wide = t.turn ? b : a;
        const deep = t.turn ? a : b;
        const x = room.xs[i]!;
        const z = room.zs[i]!;
        if (x + wide < x0 || x - wide > x1 || z + deep < z0 || z - deep > z1) continue;
        // What it leaves lies where it stood.
        if (drop > 0) this.litter!.add(t, i, drop);
        if (drop > 0.999) continue;
        const taken = hold > 0 ? Math.min(1, room.held[i]! / hold) : 0;

        this.stand(t, -SINK * (room.gone[i] ? 1 : taken) - 3 * drop * drop, x, z);
        if (!calm) {
          const jolt = room.gone[i] ? 0 : this.shake[i]! * 0.09;
          at.position.x += Math.sin(this.clock * 47 + i) * jolt + (me.x - x) * drop * 0.6;
          at.position.z += Math.cos(this.clock * 39 + i) * jolt + (me.z - z) * drop * 0.6;
          at.rotation.x = drop * 0.7;
          at.rotation.z = drop * (i % 2 ? 0.5 : -0.5);
          at.scale.multiplyScalar(1 - drop * 0.6);
        }
        if (t.kind === 'sprayer') at.rotation.y = room.sprayer.yaw;
        at.updateMatrix();
        area.setX(n, this.dress[i]!);
        mesh.setMatrixAt(n++, at.matrix);

        if (room.gone[i]) continue;
        const left = 1 - taken * 0.5;
        // A pane lets the light through: hardly any shadow.
        const soft = t.kind === 'pane' ? 0.2 : WALLS.has(t.kind) ? 0.6 : 1.1;
        at.position.set(x, 0, z);
        at.rotation.set(0, 0, 0);
        at.scale.set((wide * 2 + soft) * left, 1, (deep * 2 + soft) * left);
        at.updateMatrix();
        this.tint!.set(SHADE, blob * 4);
        this.blobs!.setMatrixAt(blob++, at.matrix);
        if (t.kind === 'furnace') {
          at.position.z = z + deep + 0.7;
          at.scale.set(4.2 * left, 1, 3 * left);
          at.updateMatrix();
          this.tint!.set(FIRE, blob * 4);
          this.blobs!.setMatrixAt(blob++, at.matrix);
        }
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      area.needsUpdate = true;
    }
    this.litter!.end();
    if (this.staff) {
      this.renderer.getSize(size);
      const pixels = (size.y * Math.min(2, globalThis.devicePixelRatio ?? 1)) / (2 * Math.tan((FOV * Math.PI) / 360));
      this.staff.render(room, me, this.seen, dt, calm, this.camera, pixels, (x, z, wide, deep) => {
        at.position.set(x, 0, z);
        at.rotation.set(0, 0, 0);
        at.scale.set(wide, 1, deep);
        at.updateMatrix();
        this.tint!.set(SHADE, blob * 4);
        this.blobs!.setMatrixAt(blob++, at.matrix);
      });
    }
    this.blobs!.count = blob;
    this.blobs!.instanceMatrix.needsUpdate = true;
    this.blobs!.geometry.getAttribute('aTint').needsUpdate = true;
  }

  /** Once it is open its shutter and glass go down into the floor. */
  private office(room: Room, dt: number, calm: boolean): void {
    const goal = room.open ? 0 : 1;
    this.shut = calm ? goal : Math.max(goal, this.shut - dt / DOWN);
    this.lamps.forEach((mesh, i) => (mesh.visible = i === Number(room.open)));
    for (const mesh of this.walling.slice(1)) {
      mesh.visible = this.shut > 0;
      mesh.scale.y = Math.max(this.shut, 0.001);
    }
  }
}
