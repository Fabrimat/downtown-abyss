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
import type { Floor, Interior, Thing, ThingKind } from '../../sim/inside/layout';
import { THINGS } from '../../sim/inside/numbers';
import type { Room, Visitor } from '../../sim/inside/room';
import { place, target } from './camera';
import { disc, Hole } from './hole';
import { glass, model, shutter, walls } from './models';
import { cone, drawSprayer } from './sprayer';

/** Seconds a thing takes to drop out of sight, and the walls of the office to go down. */
const DROP = 0.35;
const DOWN = 0.6;
/** Metres a thing sinks while the hole is working on it. */
const SINK = 0.9;

/** The things of one kind, and which of the room's they are. */
interface Kind {
  mesh: InstancedMesh;
  of: readonly number[];
}

const at = new Object3D();
at.rotation.order = 'YXZ';
const spot = new Vector3();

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
  private walling: Mesh[] = [];
  private room: Room | null = null;
  /** Per thing: seconds since it went, and how far it had been taken the frame before. */
  private fallen = new Float32Array(0);
  private held = new Float32Array(0);
  private shake = new Float32Array(0);
  private shut = 1;
  private gape = 0;
  private clock = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    this.scene.background = new Color(0x000000);
    const sky = new HemisphereLight(0xfff4e0, 0x6e6680, 2);
    const sun = new DirectionalLight(0xffffff, 1.5);
    sun.position.set(14, 30, 18);
    this.scene.add(sky, sun, cone);
    // What always glows, furnaces and lamps, is as bright as it is painted.
    this.things.onBeforeCompile = (s) => {
      s.uniforms['uHot'] = this.uGlow;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 aFx;\nvarying float vHot;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat kind = mod(aFx.y + .5, 8.) - .5;\nvHot = step(3.5, kind) * step(kind, 4.5);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uHot;\nvarying float vHot;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vHot * uHot * .8;\ndiffuseColor.rgb *= 1. - .8 * vHot;');
    };
    this.things.customProgramCacheKey = () => 'hall-things';
  }

  /** Makes ready what `step` will build. Called again with the same building it does nothing. */
  prepare(interior: Interior): void {
    if (this.interior === interior) return;
    this.clear();
    this.interior = interior;
    const floor = interior.floors[0]!;
    this.jobs = [
      () => {
        this.hole = new Hole(floor);
        this.scene.add(this.hole.floor, this.hole.group);
      },
      () => this.build(floor),
      ...[...new Set(floor.things.map((t) => t.kind))].map((kind) => () => this.kind(floor, kind)),
      () => this.shadows(floor),
      () => void this.compile(),
    ];
  }

  /** One part a frame. True once all of it can be shown without a halt. */
  step(): boolean {
    this.jobs.shift()?.();
    return this.ready;
  }

  render(room: Room, me: Visitor, dt: number, calm: boolean, aspect: number): void {
    this.prepare(room.interior);
    // Entered before the steps were done: it has to be shown all the same.
    while (this.jobs.length > 1) this.step();
    const floor = room.interior.floors[0]!;
    if (this.room !== room) this.meet(room);
    this.clock += dt;
    this.gape = Math.max(0, this.gape - dt * 3);
    this.uGlow.value = calm ? 1 : 0.9 + 0.1 * Math.sin(this.clock * 3.1) + 0.04 * Math.sin(this.clock * 7.7);
    place(this.camera, target(floor, me.x, me.z), aspect);
    this.arrange(room, floor, me, dt, calm);
    this.office(room, dt, calm);
    this.hole!.update(dt, me, calm, this.gape);
    drawSprayer(room.sprayer);
    this.renderer.render(this.scene, this.camera);
  }

  /** Where a place of the hall is on the screen, in CSS pixels. False behind the eye. */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    spot.set(x, y, z).project(this.camera);
    const size = this.renderer.getSize(new Vector2());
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
      await this.renderer.compileAsync(this.scene, this.camera);
    } catch {
      // It will be compiled when it is drawn.
    }
    if (round === this.round) this.ready = true;
  }

  private clear(): void {
    for (const o of [this.hole?.floor, this.hole?.group, this.blobs, ...this.walling, ...this.kinds.map((k) => k.mesh)]) {
      if (!o) continue;
      this.scene.remove(o);
      o.traverse((c) => (c as Mesh).geometry?.dispose());
    }
    this.hole = this.blobs = this.room = null;
    this.kinds = [];
    this.walling = [];
    this.ready = false;
    this.round++;
  }

  /** The walls of the hall, and the shutter and glass of the office. */
  private build(floor: Floor): void {
    const outer = new Mesh(walls(floor), this.things);
    this.walling = [outer];
    if (floor.vault) {
      const pane = new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.3, depthWrite: false });
      this.walling.push(new Mesh(shutter(floor), this.things), new Mesh(glass(floor), pane));
    }
    this.scene.add(...this.walling);
  }

  private kind(floor: Floor, kind: ThingKind): void {
    const of = floor.things.flatMap((t, i) => (t.kind === kind ? [i] : []));
    const mesh = new InstancedMesh(model(kind), this.things, of.length);
    mesh.name = kind;
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Things move and drop: where they can be is the whole hall.
    mesh.frustumCulled = false;
    of.forEach((i, k) => {
      const t = floor.things[i]!;
      this.stand(t, 0);
      mesh.setMatrixAt(k, at.matrix);
    });
    this.kinds.push({ mesh, of });
    this.scene.add(mesh);
  }

  private stand(t: Thing, y: number): void {
    at.position.set(t.x, y, t.z);
    at.rotation.set(0, (t.turn * Math.PI) / 2, 0);
    at.scale.setScalar(1);
    at.updateMatrix();
  }

  /** A soft dark patch under each thing, and a warm one before the mouth of each furnace. One draw for all. */
  private shadows(floor: Floor): void {
    const fires = floor.things.filter((t) => t.kind === 'furnace').length;
    const tint = new Float32Array((floor.things.length + fires) * 4);
    floor.things.forEach((_, i) => tint.set([0.02, 0.015, 0.05, 0.4], i * 4));
    for (let k = 0; k < fires; k++) tint.set([1, 0.32, 0.03, 0.75], (floor.things.length + k) * 4);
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
    this.blobs = new InstancedMesh(geometry, material, floor.things.length + fires);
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
  }

  private arrange(room: Room, floor: Floor, me: Visitor, dt: number, calm: boolean): void {
    let fire = floor.things.length;
    for (const { mesh, of } of this.kinds) {
      for (let k = 0; k < of.length; k++) {
        const i = of[k]!;
        const t = floor.things[i]!;
        const { a, b, hold } = THINGS[t.kind];
        const taken = hold > 0 ? Math.min(1, room.held[i]! / hold) : 0;
        let drop = 0;
        if (room.gone[i]) {
          if (this.fallen[i] === 0) this.gape = 1;
          this.fallen[i] = Math.min(DROP, this.fallen[i]! + dt);
          drop = this.fallen[i]! / DROP;
        }
        this.shake[i] = room.held[i]! > this.held[i]! ? 1 : Math.max(0, this.shake[i]! - dt * 6);
        this.held[i] = room.held[i]!;

        this.stand(t, -SINK * (room.gone[i] ? 1 : taken) - 3 * drop * drop);
        if (!calm) {
          const jolt = room.gone[i] ? 0 : this.shake[i]! * 0.09;
          at.position.x += Math.sin(this.clock * 47 + i) * jolt + (me.x - t.x) * drop * 0.6;
          at.position.z += Math.cos(this.clock * 39 + i) * jolt + (me.z - t.z) * drop * 0.6;
          at.rotation.x = drop * 0.7;
          at.rotation.z = drop * (i % 2 ? 0.5 : -0.5);
          at.scale.setScalar(1 - drop * 0.6);
        }
        if (t.kind === 'sprayer') at.rotation.y = room.sprayer.yaw;
        if (drop > 0.999) at.scale.setScalar(0);
        at.updateMatrix();
        mesh.setMatrixAt(k, at.matrix);

        const left = room.gone[i] ? 0 : 1 - taken * 0.5;
        const wide = t.turn ? b : a;
        const deep = t.turn ? a : b;
        at.position.set(t.x, 0, t.z);
        at.rotation.set(0, 0, 0);
        at.scale.set((wide * 2 + 1.1) * left, 1, (deep * 2 + 1.1) * left);
        at.updateMatrix();
        this.blobs!.setMatrixAt(i, at.matrix);
        if (t.kind === 'furnace') {
          at.position.z = t.z + deep + 0.7;
          at.scale.set(4.2 * left, 1, 3 * left);
          at.updateMatrix();
          this.blobs!.setMatrixAt(fire++, at.matrix);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
    this.blobs!.instanceMatrix.needsUpdate = true;
  }

  /** Once it is open its shutter and glass go down into the floor. */
  private office(room: Room, dt: number, calm: boolean): void {
    const goal = room.open ? 0 : 1;
    this.shut = calm ? goal : Math.max(goal, this.shut - dt / DOWN);
    for (const mesh of this.walling.slice(1)) {
      mesh.visible = this.shut > 0;
      mesh.scale.y = Math.max(this.shut, 0.001);
    }
  }
}
