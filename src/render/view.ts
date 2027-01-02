/** Camera, light, the abyss itself and every visual effect. */
import {
  AmbientLight,
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three';
import { TAU, clamp, damp, lerp, smoothstep } from '../core/math';
import { CABLE_BIG, LID_AIM, LID_REST, REEL, craftScale, type Lid } from '../sim/airlift';
import { loadBase } from '../sim/lid';
import { ARCH, type ArchKey } from '../sim/archetypes';
import { FLIGHT, MARK_TIME, STAKES } from '../sim/field';
import { LARGE } from '../sim/founder';
import type { Game } from '../sim/game';
import { Lookout } from '../sim/lookout';
import { GATES } from '../sim/quiet';
import { porthole, type Port } from '../sim/lens';
import type { Tour } from './tour';
import { CH, NODE, WATER } from '../sim/terrain';
import type { MutationId } from '../sim/mutations';
import type { Tile } from '../sim/plan/chunk';
import { DEPARTMENT } from '../sim/department';
import { PHASE, signalPhase } from '../sim/signals';
import { GAP, RUN } from '../sim/dam';
import { spotOf } from '../sim/plan/dam';
import { ROCKET, TANKS } from '../sim/plan/launch';
import { BEAM, FLOOR } from '../sim/ufo';
import { BROAD, FIELD, FIELDS, HALL } from '../sim/plan/mall';
import { localOf, siteOf } from '../sim/plan/site';
import { MID } from '../sim/plan/stadium';
import { AIM_TIME } from '../sim/tender';
import { BUS_DOORS } from '../sim/traffic';
import { State, type Obj } from '../sim/world';
import { Bolt, glowOf } from './bolt';
import { Beams } from './beams';
import { Diggers } from './diggers';
import { Drift } from './drift';
import { PLAIN, Shower } from './shower';
import { Eyes, type Mood } from './eyes';
import { Flyby } from './flyby';
import { carrier, CARRIER_ROTORS, craft, Geo } from './geometry';
import { Curtain } from './curtain';
import { applyLook, cityMaterial, DECAL, decalMaterial, depthStep, markMaterial, placePool, ringMaterial, shaftMaterial, shared, SIDES, type LookColours, wallUniforms } from './materials';
import { SKY } from './daylight';
import { BAR, BARS, LAMP, LAMPS, WALKER, barGeometry, lampLight } from './lamps';
import type { Lustre } from './lustre';
import { EXTRAS, type Extras } from './extras';
import { moor } from './mooring';
import type { LightState, QualityLevel } from './quality';
import { DIGITS, rideUniforms } from './rides';
import { SeasonLight, applyWeather } from './season';
import { CityStage, Decals, origin } from './stage';
import { Charms } from './charms';
import { Openings } from './openings';
import { Rehearsal } from './rehearsal';
import { Sunlight } from './steady';
import { LEAKS, Torrent, fan } from './torrent';
import { sharpen } from './street';
import { Water } from './water';

const BALLOONS = [0xd9483b, 0x3f8f9d, 0xf0b63c, 0xf2a7b8, 0x6a4c93] as const;
const REBASE = 1024;
const PATTERN = CH * 64;
const UP = new Vector3(0, 1, 0);
/** Shaft depth in radii. */
const DEPTH = 2.3;
/** Its edge in radii. */
const LIP = 1.065;

/**
 * What is seen when a mutation goes off: the colour of a ring on the ground, what flies up
 * (0 nothing, 1 clouds, 2 confetti, 3 rubble) and how much the ground shakes.
 */
const SHOWS: Partial<Record<MutationId, readonly [colour: number, bits: 0 | 1 | 2 | 3, shake: number]>> = {
  legs: [0xf2703a, 1, 0],
  jaw: [0xfff6df, 0, 0.12],
  cone: [0xffffff, 0, 0],
  horizon: [0xffc93c, 0, 0.25],
  echo: [0xffe07a, 0, 0],
  trap: [0xffc93c, 3, 0.15],
  minefield: [0xe4574c, 3, 0.25],
  helping: [0xffc93c, 0, 0],
  green: [0x9be07a, 1, 0],
  octane: [0xf2703a, 1, 0],
  rot: [0xd9c4a0, 3, 0.3],
  fault: [0xb98556, 3, 0.4],
  acid: [0xa7f04c, 1, 0],
  owngoal: [0xa7f04c, 2, 0.1],
  rubber: [0xffc93c, 0, 0.3],
  licence: [0x5fc3e4, 1, 0.3],
  breath: [0xb6c94f, 1, 0],
  tongue: [0xff8fab, 0, 0.1],
  paperwork: [0xe2f1df, 2, 0],
  digestion: [0xb8ff8c, 1, 0],
  finale: [0xffc93c, 2, 0.35],
  headliner: [0xffc93c, 2, 0],
  sight: [0x5fc3e4, 2, 0],
  tremor: [0xd9c4a0, 0, 0.35],
  hiccups: [0xc6f0ff, 1, 0],
  eye: [0xffc93c, 2, 0],
  decoy: [0xb48cff, 1, 0],
  haven: [0xfff6df, 2, 0],
  slide: [0xd9c4a0, 3, 0.35],
  kraken: [0xc4516c, 0, 0.2],
};

const MAX_PUFFS = 220;
/** Lamps of signals in the loaded part of the city. A crossing with heads for people has some twenty. */
const LAMPS_MOST = 600;
/** How many small lights are in the air of the Long Night, from none to as many as there can be. */
const LIGHTS = 0.9;
/** What has a ring around it to be found, and its colour. */
const TRACKED: Readonly<Partial<Record<ArchKey, number>>> = { puck: 0x18a35a, baseball: 0xffffff, gridball: 0xffffff, courtball: 0xffe08a, tennisball: 0xe9f25a };
/** Where smoke comes out: to the side, up and forward from the middle of the thing, and how large the puffs are. */
const FLUES: Readonly<Partial<Record<ArchKey, readonly [number, number, number, number]>>> = {
  pizzeria: [3, 6.9, -2.6, 0.42],
  bakery: [3.2, 6.7, -2.6, 0.38],
  noodlebar: [-2.2, 6.1, -2, 0.26],
  kebabhouse: [-2, 6.5, -1.9, 0.22],
  trattoria: [-3.8, 8.2, -2.4, 0.36],
  fishgrill: [4, 6.6, -2.6, 0.38],
  brewery: [-5, 11.6, -3, 0.5],
  inn: [3.6, 10.8, -1.6, 0.42],
  smokehouse: [0, 6.6, 0, 0.4],
  chimney: [0, 20.2, 0, 0.8],
  coolingtower: [0, 17.8, 0, 2.6],
  chestnuts: [-0.32, 1.7, 0, 0.14],
  campfire: [0, 0.9, 0, 0.2],
  grill: [0, 1, 0, 0.14],
};
/** Boxes for open doors, hazard lights and blue lights. */
const DOORS = 60;
/** Where the blue lights are: height, and metres from the middle to the front. */
const BLUES: Partial<Record<ArchKey, readonly [number, number]>> = { ambulance: [2.65, 0.9], police: [1.66, -0.15], engine: [2.84, 2.9], official: [1.54, 0.3] };
const AHEAD = new Vector3(0, 0, 1);
/** Flames of one fire. */
const FLAMES = 9;

interface Puff {
  life: number;
  max: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  grow: number;
  gravity: number;
  spin: number;
}

/** The place on something that a mark stands above: its middle, or for a large ship the part of it that is closest. */
function above(o: Obj, x: number, z: number): [number, number] {
  if (o.whole || !LARGE.has(o.arch.key)) return [o.x, o.z];
  const [sin, cos] = [2 * o.qw * o.qy, 1 - 2 * o.qy * o.qy];
  const end = (o.arch.d * o.sz) / 2 - 8;
  const by = clamp((x - o.x) * sin + (z - o.z) * cos, -end, end);
  return [o.x + sin * by, o.z + cos * by];
}

export class View {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 1, 600);
  readonly stage = new CityStage();
  private readonly diggers = new Diggers(this.stage.folk, this.stage.land, (x, z, dx, dz) => {
    for (let k = 0; k < (this.reducedMotion ? 1 : 3); k++) this.puff(x, 0.45, z, 0.12 + 0.05 * k, k === 1 ? 0xb08a5c : 0x8a6843, dx * (1.6 + 0.5 * k), 1.9 - 0.3 * k, dz * (1.6 + 0.5 * k), 0.7, 9);
  });
  /** Settings the player can change. */
  shakeOn = true;
  reducedMotion = false;
  marksOn = true;
  /** Shows on the rim what is worn. What a mutation does can always be seen. */
  charmsOn = false;
  /** Extra camera distance for the title screen. */
  orbit = 0;
  /** Where in the picture the hole should stand, as a share of it. Null for the usual place. */
  seat: { x: number; y: number } | null = null;
  private readonly shift = { x: 0, y: 0 };
  /** Seconds that the last picture took as far as the device is to blame, see Pace in extras.ts. 0 says nothing about it. */
  strain = 0;
  /** Asked once the camera is in its place, to put it somewhere else. What is loaded still follows from its own place. */
  eye: ((game: Game) => void) | null = null;
  /** The way around a building, while the run stands still for it. */
  tour: Tour | null = null;

  readonly sun = new Sunlight();
  readonly hemi = new HemisphereLight(0xffffff, 0x888888, 1);
  private readonly fill = new AmbientLight(0xffffff, 0);
  readonly fog = new Fog(0xffffff, 10, 100);
  private readonly hole = new Group();
  /** What crosses the picture in April and in July. */
  private readonly flyby = new Flyby();
  private readonly shaft: Mesh;
  private readonly ring: Mesh;
  private readonly eyes = new Eyes();
  /** Filled anew in every frame. */
  private readonly mood: Mood = { hungry: false, hurt: false, busy: false, gape: 0, x: 0, z: 0 };
  private readonly fx = new Decals(160, decalMaterial(), 6);
  /** Rings and targets that can be many times wider than the hole. */
  private readonly wide = new Decals(30, decalMaterial(), 24);
  private readonly water = new Water();
  private readonly torrent = new Torrent();
  private readonly bolt = new Bolt();
  private readonly charms = new Charms();
  private readonly openings = new Openings(shaftMaterial(true));
  private readonly rehearsal = new Rehearsal();
  private wake = 0;
  /** Open doors of buses, and the hazard lights of those who had an accident. */
  private readonly beams = new Beams();
  private readonly doorMesh: InstancedMesh;
  /** Doors of buses, and hazard lights. */
  private readonly vehicleMesh: InstancedMesh;
  private readonly drift = new Drift();
  readonly shower = new Shower();
  private readonly seasonLight = new SeasonLight();
  private readonly puffMesh: InstancedMesh;
  private readonly puffs: Puff[] = [];
  private puffAt = 0;
  private readonly signalMesh: InstancedMesh;
  private readonly armMesh: InstancedMesh;
  private readonly armLand = new InstancedBufferAttribute(new Float32Array(32 * 4), 4);
  /** The helicopter and the carrier, each with its rotors. */
  private readonly crafts: { group: Group; rotors: Mesh[] }[] = [];
  private readonly lidMesh: Mesh;
  private readonly corkMesh: Mesh;
  private readonly cable: Mesh;
  /** The one of the balloon. */
  private readonly tetherMesh: Mesh;
  /** The light below the craft of the visitors. */
  private readonly beam: Mesh<CylinderGeometry, MeshBasicMaterial>;
  /** The plug of the harbour tender, and its chain. */
  private readonly plugMesh: Mesh;
  private readonly chainMesh: Mesh;
  /** The tape around a site, and stakes on their way there. */
  private readonly tapeMesh: InstancedMesh;
  private readonly dartMesh: InstancedMesh;
  private readonly darts: { x0: number; z0: number; x1: number; z1: number; t: number; time: number }[] = [];
  private readonly flameMesh: InstancedMesh;
  /** 0 to 1: the city is under emergency law. */
  private alarm = 0;
  private readonly blobs: { mesh: Mesh; t: number; time: number; x0: number; z0: number; x1: number; z1: number; r: number }[] = [];
  private readonly pulses: { x: number; z: number; r: number; t: number; time: number; c: number }[] = [];
  private readonly markAttr: InstancedBufferAttribute;
  private readonly markSort: InstancedBufferAttribute;
  private readonly markGeo = new InstancedBufferGeometry();
  private readonly markMesh: Mesh;
  private markWait = 0;
  private readonly marked: Obj[] = [];
  private readonly markScore: number[] = [];
  private armState = new Map<number, number>();
  private trauma = 0;
  private punch = 0;
  private gape = 0;
  private lookX = 0;
  private lookZ = 0;
  /** Shape of the picture that the city was last built for. */
  private fitted = 0;
  private width = 1;
  private height = 1;
  /** Has the canvas got the size that the window and the level ask for? */
  private fits = false;
  private clock = 0;
  quality: QualityLevel;
  /** The rich light. It is loaded when somebody asks for it. */
  private lustre: Lustre | null = null;
  private rich = false;
  private fetching = false;
  glow: LightState = 'off';
  private glowTold: LightState = 'off';
  /** Called when `glow` has changed. */
  onLight: (s: LightState) => void = () => undefined;

  constructor(canvas: HTMLCanvasElement, quality: QualityLevel) {
    this.quality = quality;
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', alpha: false, stencil: false });
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.info.autoReset = false;
    const gl = this.renderer.getContext();
    shared.uStep.value = depthStep(gl.getParameter(gl.DEPTH_BITS) as number);
    this.scene.fog = this.fog;
    this.scene.background = this.fog.color;
    this.scene.add(this.hemi, this.fill, this.sun, this.sun.target, this.stage.group);
    this.stage.breaking.crack = (x, y, z, size) => this.crack(x, y, z, size);

    // The shaft: an open cylinder closed at the bottom, seen from the inside. Its lip lies
    // outside the widest wobble of the opening (1.048), so the edge never shows a gap.
    const wall = new CylinderGeometry(LIP, 0.9, 1, SIDES, 10, true).translate(0, -0.5, 0);
    const mat = shaftMaterial();
    this.shaft = new Mesh(wall, mat);
    const bottom = new Mesh(new CircleGeometry(0.92, 32).rotateX(Math.PI / 2).translate(0, -1, 0), mat);
    this.shaft.add(bottom);
    this.shaft.frustumCulled = bottom.frustumCulled = false;
    // After the ground, which hides what lies outside of the opening.
    this.shaft.renderOrder = bottom.renderOrder = 2;
    this.hole.add(this.shaft);

    this.ring = new Mesh(new RingGeometry(1.08, 1.33, 72).rotateX(-Math.PI / 2), ringMaterial());
    this.ring.renderOrder = 3;
    this.ring.frustumCulled = false;
    this.ring.geometry.setAttribute('aDeck', new Float32BufferAttribute(new Float32Array(this.ring.geometry.getAttribute('position').count), 1));
    this.hole.add(this.ring);

    this.hole.add(this.eyes);
    this.scene.add(this.hole, this.fx.mesh, this.wide.mesh, this.water.mesh, this.torrent.mesh, this.drift.mesh, this.shower.mesh, this.openings.mesh, this.charms.group, this.bolt.mesh, this.beams.mesh, this.flyby.group);

    this.puffMesh = new InstancedMesh(new IcosahedronGeometry(0.5, 0), new MeshLambertMaterial(), MAX_PUFFS);
    this.puffMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.puffMesh.instanceColor = new InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 3), 3);
    this.puffMesh.frustumCulled = false;
    for (let i = 0; i < MAX_PUFFS; i++) this.puffs.push({ life: 0, max: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, grow: 0, gravity: 0, spin: 0 });
    this.scene.add(this.puffMesh);

    this.signalMesh = new InstancedMesh(new BoxGeometry(LAMP.size, LAMP.size, LAMP.deep), new MeshBasicMaterial(), LAMPS_MOST);
    this.signalMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.signalMesh.instanceColor = new InstancedBufferAttribute(new Float32Array(LAMPS_MOST * 3), 3);
    this.signalMesh.instanceColor.setUsage(DynamicDrawUsage);
    this.signalMesh.frustumCulled = false;
    this.scene.add(this.signalMesh);
    this.vehicleMesh = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial(), DOORS);
    this.vehicleMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.vehicleMesh.instanceColor = new InstancedBufferAttribute(new Float32Array(DOORS * 3), 3);
    this.vehicleMesh.instanceColor.setUsage(DynamicDrawUsage);
    this.vehicleMesh.frustumCulled = false;
    this.scene.add(this.vehicleMesh);

    // Light that falls out of open doors.
    this.doorMesh = new InstancedMesh(new BoxGeometry(1.25, 1.9, 0.06), new MeshBasicMaterial({ color: 0xffefb0 }), 40);
    this.doorMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.doorMesh.frustumCulled = false;
    this.doorMesh.visible = false;
    this.scene.add(this.doorMesh);

    this.armMesh = new InstancedMesh(barGeometry(), cityMaterial(), 32);
    this.armMesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.armLand.setUsage(DynamicDrawUsage);
    this.armMesh.geometry.setAttribute('aLand', this.armLand);
    this.armMesh.frustumCulled = false;
    this.scene.add(this.armMesh);

    const craftMat = cityMaterial();
    // Blades would cross the hull sixteen times a second, and dark over red that is a flash. So they are what
    // the eye makes of them, a disc that stands still, and only the hub is seen to turn.
    const hub = new Geo().box(0, 0, 0, 2.2, 0.07, 0.42, 0x3b4252).box(0, 0, 0, 0.42, 0.07, 2.2, 0x3b4252).build();
    const disc = new CircleGeometry(5.5, 32).rotateX(-Math.PI / 2);
    const blur = new MeshBasicMaterial({ color: 0x3b4252, transparent: true, opacity: 0.35, depthWrite: false, side: DoubleSide });
    for (const [body, at] of [
      [craft(new Geo(), 0), [[0, 1.9, 0.3]]],
      [carrier(new Geo(), 0), CARRIER_ROTORS],
    ] as const) {
      const group = new Group();
      const hull = new Mesh(body.build(), craftMat);
      hull.castShadow = true;
      const rotors = at.map(([x, y, z]) => {
        const m = new Mesh(hub, craftMat);
        m.position.set(x, y, z);
        m.castShadow = true;
        m.add(new Mesh(disc, blur));
        return m;
      });
      group.add(hull, ...rotors);
      group.visible = false;
      this.crafts.push({ group, rotors });
      this.scene.add(group);
    }
    this.cable = new Mesh(new CylinderGeometry(0.5, 0.5, 1, 5, 1, true), new MeshLambertMaterial({ color: 0x2b2540 }));
    this.cable.visible = false;
    this.scene.add(this.cable);
    this.tetherMesh = new Mesh(this.cable.geometry, this.cable.material);
    this.tetherMesh.visible = false;
    this.scene.add(this.tetherMesh);
    // Hangs from its upper end, one metre long.
    this.beam = new Mesh(new CylinderGeometry(0.6, 1, 1, 18, 1, true).translate(0, -0.5, 0), new MeshBasicMaterial({ color: 0xfff0b8, transparent: true, depthWrite: false, side: DoubleSide }));
    this.beam.visible = false;
    this.scene.add(this.beam);

    const plate = new Geo().cyl(0, 0, 0, 1, 1, 0.16, 24, DEPARTMENT.lid);
    for (let k = -2; k <= 2; k++) plate.box(k * 0.3, 0.16, 0, 0.09, 0.02, 1.5 - Math.abs(k) * 0.25, 0x3b4252);
    this.lidMesh = new Mesh(plate.build(), cityMaterial());
    this.lidMesh.castShadow = true;
    this.lidMesh.visible = false;
    this.scene.add(this.lidMesh);

    // One metre wide and high: a cork with a painted band, an iron hoop and an eye for the cable.
    const plug = new Geo().cyl(0, 0, 0, 0.8, 0.9, 0.42, 20, 0xc78d54).cyl(0, 0.42, 0, 0.92, 0.94, 0.16, 20, 0xffd23f).cyl(0, 0.58, 0, 0.9, 1, 0.42, 20, 0xd9a066).cyl(0, 1, 0, 0.5, 0.46, 0.06, 16, 0x3b4252).box(0, 1.06, 0, 0.12, 0.16, 0.34, 0x3b4252);
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * TAU;
      plug.box(Math.cos(a) * 0.9, 0.43, Math.sin(a) * 0.9, 0.16, 0.14, 0.16, 0x3b4252);
    }
    this.corkMesh = new Mesh(plug.build(), cityMaterial());
    this.corkMesh.castShadow = true;
    this.corkMesh.visible = false;
    this.scene.add(this.corkMesh);

    // What a sink has, two metres wide: rubber, with a ring for the chain.
    const bung = new Geo().cyl(0, -0.25, 0, 0.78, 0.86, 0.45, 20, 0x2b2f3a).cyl(0, 0.2, 0, 1, 1, 0.2, 20, 0x3b4252).cyl(0, 0.4, 0, 0.72, 0.66, 0.08, 20, 0xf2703a).box(-0.16, 0.48, 0, 0.08, 0.3, 0.1, 0xc7ccd1).box(0.16, 0.48, 0, 0.08, 0.3, 0.1, 0xc7ccd1).box(0, 0.74, 0, 0.4, 0.08, 0.1, 0xc7ccd1);
    this.plugMesh = new Mesh(bung.build(), cityMaterial());
    this.plugMesh.castShadow = true;
    this.chainMesh = new Mesh(new CylinderGeometry(0.5, 0.5, 1, 5, 1, true), new MeshLambertMaterial({ color: 0x8a8292 }));
    const tape = new Geo();
    for (let k = 0; k < 10; k++) tape.box(0.05 + k * 0.1, -0.5, 0, 0.1, 1, 1, k % 2 ? 0xe4574c : 0xfdf6e3);
    this.tapeMesh = new InstancedMesh(tape.build(), new MeshLambertMaterial({ vertexColors: true }), STAKES + GATES);
    this.dartMesh = new InstancedMesh(new BoxGeometry(0.16, 0.16, 1.6), new MeshLambertMaterial({ color: 0xf2703a }), STAKES);
    this.flameMesh = new InstancedMesh(new ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0), new MeshBasicMaterial(), FLAMES * 3);
    this.flameMesh.instanceColor = new InstancedBufferAttribute(new Float32Array(FLAMES * 9), 3);
    for (const m of [this.tapeMesh, this.dartMesh, this.flameMesh]) {
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
    }
    for (const m of [this.plugMesh, this.chainMesh, this.tapeMesh, this.dartMesh, this.flameMesh]) {
      m.visible = false;
      this.scene.add(m);
    }

    const blobGeo = new IcosahedronGeometry(1, 1);
    const blobMat = new MeshLambertMaterial({ color: 0xc9c7c0 });
    for (let k = 0; k < 8; k++) {
      const mesh = new Mesh(blobGeo, blobMat);
      mesh.visible = false;
      mesh.castShadow = true;
      this.scene.add(mesh);
      this.blobs.push({ mesh, t: 0, time: 1, x0: 0, z0: 0, x1: 0, z1: 0, r: 1 });
    }
    for (let k = 0; k < 8; k++) this.pulses.push({ x: 0, z: 0, r: 1, t: 1, time: 0.5, c: 0xffffff });

    const quad = new PlaneGeometry(2, 2);
    this.markGeo.index = quad.index;
    this.markGeo.setAttribute('position', quad.getAttribute('position'));
    this.markAttr = new InstancedBufferAttribute(new Float32Array(16 * 4), 4);
    this.markSort = new InstancedBufferAttribute(new Float32Array(16), 1);
    this.markAttr.setUsage(DynamicDrawUsage);
    this.markSort.setUsage(DynamicDrawUsage);
    this.markGeo.setAttribute('aMark', this.markAttr);
    this.markGeo.setAttribute('aSort', this.markSort);
    this.markMesh = new Mesh(this.markGeo, markMaterial());
    this.markMesh.frustumCulled = false;
    this.markMesh.renderOrder = 10;
    this.scene.add(this.markMesh);

    this.applyQuality(quality);
  }

  setLook(look: LookColours): void {
    applyLook(look);
    this.eyes.setLook(look);
  }

  applyQuality(q: QualityLevel): void {
    // Other waves are another program.
    if (this.quality.waves !== q.waves) this.rehearsal.forget();
    this.quality = q;
    this.stage.folk.crowd.detail = q.detail;
    this.water.detail(q.waves);
    this.torrent.detail(q.waves);
    this.stage.fine = q.pixelRatio > 1;
    sharpen(q.name, this.stage.groundMat);
    const on = q.shadow > 0;
    if (this.renderer.shadowMap.enabled !== on) {
      this.renderer.shadowMap.enabled = on;
      this.sun.castShadow = on;
      // Shadow code is compiled into the materials.
      this.rehearsal.forget();
      this.scene.traverse((o) => {
        if (o instanceof Mesh && !Array.isArray(o.material)) o.material.needsUpdate = true;
      });
    }
    if (on) this.sun.resolve(q.shadow);
    this.resize(this.width, this.height);
    this.relight();
  }

  /** Asks for the rich light, or for the plain one. Only levels that can carry it get it. */
  enrich(rich: boolean): void {
    if (rich === this.rich) return;
    this.rich = rich;
    // Switched on again by hand: another try.
    this.glow = 'off';
    this.relight();
  }

  /** What of the rich light is wanted, see extras.ts. */
  extras: Extras = { ...EXTRAS };

  choose(extras: Readonly<Extras>): void {
    this.extras = { ...extras };
    this.relight();
  }

  private relight(): void {
    const level = this.rich && this.glow !== 'failed' ? this.quality.light : 0;
    if (this.lustre) this.lustre.set(level);
    else if (level > 0) void this.fetchLight();
    if (level === 0 && this.glow !== 'failed') this.glow = 'off';
    else if (level > 0 && !this.lit) this.glow = 'coming';
  }

  /** Until the rich light is here, or when it does not come, there is the plain one. */
  private async fetchLight(): Promise<void> {
    if (this.fetching) return;
    this.fetching = true;
    try {
      const { Lustre } = await import('./lustre');
      if (!Lustre.fits(this.renderer)) this.glow = 'failed';
      else this.lustre = new Lustre(this);
    } catch (e) {
      console.warn('The rich light could not be loaded.', e);
      this.glow = 'failed';
    }
    this.fetching = false;
    this.relight();
  }

  /** Is the rich light on? */
  get lit(): boolean {
    return this.lustre?.on ?? false;
  }

  /** Seconds that the rich light took to come, or 0 without it. */
  get waited(): number {
    return this.lustre?.on ? this.lustre.took : 0;
  }

  /** Pixels of the city as it is really drawn. The rich light may make them fewer than the screen has. */
  get drawn(): { width: number; height: number } {
    const { width, height } = this.renderer.domElement;
    return this.lustre?.on ? this.lustre.drawn : { width, height };
  }

  /** Draws the city, in the rich light if there is one and nothing is wrong with it. */
  private expose(dt: number): void {
    const { lustre } = this;
    if (lustre && this.glow !== 'failed') {
      if (lustre.ready() && lustre.draw(dt, this.dist, this.span)) this.glow = 'on';
      else {
        if (lustre.failed) {
          this.glow = 'failed';
          lustre.set(0);
        }
        this.plain(dt);
      }
    } else this.plain(dt);
    if (this.glow === this.glowTold) return;
    // Another light, other programs.
    this.rehearsal.forget();
    this.glowTold = this.glow;
    this.onLight(this.glow);
  }

  /** The city in the plain light. There are no showers in it, but the rain of a thunderstorm falls here as well. */
  private plain(dt: number): void {
    const { camera, shower, moment } = this;
    const hole = shared.uHole.value;
    shower.tell(moment.seed, moment.time, 1, moment.storm, moment.damp, moment.gloom);
    const { r, g, b } = this.fog.color;
    // Brighter than in the rich light, where the streets shine and the drops do not have to say it alone.
    const shine = lerp(2.4, 3, shared.uNight.value);
    shower.update(dt, camera, hole.x + origin.x, hole.y + origin.z, origin.x, origin.z, shared.uLift.value, this.dist, this.span, PLAIN * this.quality.effects, this.reducedMotion, !this.extras.rain, [r * shine, g * shine, b * shine]);
    this.renderer.render(this.scene, camera);
  }

  /**
   * Takes note of the size of the window. A canvas that gets another size is empty until something is
   * drawn, and what lies behind it would be seen for a moment. So that waits for the next picture.
   */
  resize(w: number, h: number): void {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    this.camera.aspect = this.width / this.height;
    this.fits = false;
  }

  /** Gives the canvas its size. Only right before a picture. */
  private fit(): void {
    if (this.fits) return;
    this.fits = true;
    const { pixelRatio, pixels } = this.quality;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio, Math.sqrt((pixels * 1e6) / (this.width * this.height))));
    this.renderer.setSize(this.width, this.height, false);
  }

  /** Hands everything back to the graphics card at once, instead of whenever the browser tidies up. The view is of no use after that. */
  release(): void {
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }

  /** The graphics context came back: buffers are uploaded again on their own, shadows are not. */
  restored(): void {
    this.sun.forget();
    // What the rich light had on the card is gone, and may be the reason for all this.
    this.lustre?.forget();
    this.lustre = null;
    this.rehearsal.forget();
    this.applyQuality(this.quality);
  }

  /** The player has moved the camera nearer or further away. */
  refit(game: Game): void {
    game.lens.jump();
    if (this.fitted !== 0) this.fitted = -1;
  }

  /** Fresh run: forget every leftover effect. */
  reset(game: Game): void {
    game.lens.cut(game.hole);
    this.curtain.clear();
    this.tour = null;
    this.fitted = 0;
    this.trauma = this.punch = this.alarm = 0;
    this.armState.clear();
    this.diggers.clear();
    for (const p of this.puffs) p.life = 0;
    for (const b of this.blobs) b.t = b.time;
    this.darts.length = 0;
    for (const p of this.pulses) p.t = p.time;
    this.rebaseTo(game.hole.x, game.hole.z);
    this.aim(game, 0);
    this.flyby.ready(game.feast);
    // Compile everything now, also what is still hidden, instead of in the middle of a run.
    this.lustre?.pause();
    if (this.lustre?.on) this.lustre.compile();
    else this.renderer.compile(this.scene, this.camera);
    this.rehearsal.begin();
  }

  private rebaseTo(x: number, z: number): void {
    const ox = Math.round(x / CH) * CH;
    const oz = Math.round(z / CH) * CH;
    this.stage.rebase(ox, oz);
    shared.uOrigin.value.set(((ox % PATTERN) + PATTERN) % PATTERN, 0, ((oz % PATTERN) + PATTERN) % PATTERN);
  }

  // Effects

  shake(amount: number): void {
    if (this.shakeOn && !this.reducedMotion) this.trauma = Math.min(1, this.trauma + amount);
  }

  bump(amount: number): void {
    if (!this.reducedMotion) this.punch = Math.min(1, this.punch + amount);
  }

  pulse(x: number, z: number, r: number, colour: number, time = 0.55): void {
    let p = this.pulses[0]!;
    for (const q of this.pulses) if (q.t / q.time > p.t / p.time) p = q;
    p.x = x;
    p.z = z;
    p.r = r;
    p.t = 0;
    p.time = time;
    p.c = colour;
  }

  private readonly tint = new Color();

  /** Height of the land or the water in the scene. Every y in this file is above it, until it is drawn. */
  private readonly level = (x: number, z: number): number => this.ground(x, z);
  private readonly fume = (...of: Parameters<View['puff']>): void => this.puff(...of);

  private ground(x: number, z: number): number {
    return this.stage.land.surface(x, z);
  }

  puff(x: number, y: number, z: number, size: number, colour: number, vx: number, vy: number, vz: number, life: number, gravity = 0, grow = 1): void {
    const i = this.puffAt++ % MAX_PUFFS;
    const p = this.puffs[i]!;
    p.life = p.max = life;
    p.x = x;
    p.y = this.ground(x, z) + y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.size = size;
    p.grow = grow;
    p.gravity = gravity;
    p.spin = Math.random() * 6;
    this.tint.setHex(colour).toArray(this.puffMesh.instanceColor!.array as Float32Array, i * 3);
    this.puffMesh.instanceColor!.needsUpdate = true;
  }

  /** Makes the last puff shine by itself, or in the light of a fire, so that the night does not darken it. */
  private ablaze(heat: number): void {
    const colours = this.puffMesh.instanceColor!.array as Float32Array;
    const at = ((this.puffAt - 1) % MAX_PUFFS) * 3;
    const k = heat * shared.uNight.value;
    colours[at]! *= 1 + k;
    colours[at + 1]! *= 1 + 0.55 * k;
    colours[at + 2]! *= 1 + 0.15 * k;
  }

  /** What the shader has to know about the people in a stadium, its lamps and its board. */
  private stands(g: Game): void {
    const { match, world } = g;
    rideUniforms.uFlood.value.set(0, 0, 0, 0);
    if (!world.arena || match.phase === 'none') {
      // Seen from far away it is full, whatever became of the last one.
      rideUniforms.uCrowd.value.set(1, 0, 0, 0);
      rideUniforms.uPitch.value.set(0, 0, 1, 0);
      rideUniforms.uBoard.value.set(DIGITS[0], DIGITS[0], DIGITS[0], 0);
      return;
    }
    const [x, z] = siteOf(world.arena, 0, MID);
    const strong = match.lamps * shared.uNight.value;
    rideUniforms.uFlood.value.set(x - origin.x, z - origin.z, world.arena.dx * strong, world.arena.dz * strong);
    rideUniforms.uSpread.value.set(...match.bright);
    // The time starts again now and then: large numbers make small steps coarse. Nobody jumps up and down for those who want it calm.
    rideUniforms.uCrowd.value.set(match.share, this.reducedMotion ? 0 : match.cheer, match.time % 628.3185, match.wave % 1);
    rideUniforms.uPitch.value.set(x - origin.x, z - origin.z, match.lit ? 1 : 0, this.reducedMotion ? 0 : match.swell);
    const [a, b, c] = match.score;
    rideUniforms.uBoard.value.set(DIGITS[a]!, DIGITS[b]!, DIGITS[c]!, 0);
  }

  /** What comes out of a rocket: cold steam as long as it waits, fire once it does not. */
  private rocket(g: Game, dt: number): void {
    const { launch } = g;
    const q = g.world.pad;
    const { phase, ship } = launch;
    if (!q || phase === 'none' || phase === 'done') return;
    const [px, pz] = siteOf(q, ...ROCKET);
    if ((this.plume -= dt) > 0 || Math.hypot(px - g.hole.x, pz - g.hole.z) > 170 + g.hole.r * 8) return;
    const calm = phase === 'ready' || phase === 'count';
    this.plume = (calm ? (phase === 'count' ? 0.09 : 0.3) : this.reducedMotion ? 0.08 : 0.025) / Math.max(0.3, this.quality.effects);
    const a = Math.random() * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    if (calm) {
      // Without fuel there is nothing that could get cold.
      if (launch.fuel > 0) this.puff(px + c * 1.6, 1 + Math.random() * 7, pz + s * 1.6, 0.5 + Math.random() * 0.4, 0xf6fbff, c * 1.4, -0.5, s * 1.4, 1.1);
      const k = Math.random() < 0.5 ? 0 : 1;
      const [tx, tz] = siteOf(q, TANKS[k][0], TANKS[k][1]);
      if (launch.leaks[k]) this.puff(tx, 1.2, tz, 0.4 + Math.random() * 0.4, 0xdff4fa, c * 2.4, 1.2, s * 2.4, 1);
      return;
    }
    if (!ship) return;
    if (phase === 'topple' || phase === 'slide') {
      if (phase === 'slide' && launch.v < 1) return;
      return this.puff(ship.x + c * 3, 0.5, ship.z + s * 3, 0.8 + Math.random(), Math.random() < 0.3 ? 0xffb347 : 0xd9ccb0, c * 3, 1.5 + Math.random() * 2, s * 3, 0.9);
    }
    const y = Math.max(0.2, ship.y);
    // The flame below the engines, and the cloud that it blows across the ground.
    this.puff(ship.x + c * 0.6, y - 0.4, ship.z + s * 0.6, 0.9 + Math.random() * 0.8, Math.random() < 0.5 ? 0xffd25e : 0xf0803c, c * 1.2, -9 - Math.random() * 5, s * 1.2, 0.45);
    this.ablaze(8);
    if (y > 34) return;
    this.puff(px + c * 2.5, 0.7, pz + s * 2.5, 1.5 + Math.random() * 1.6, Math.random() < 0.75 ? 0xf4efe4 : 0xffcf8a, c * (9 + Math.random() * 7), 1 + Math.random() * 2, s * (9 + Math.random() * 7), 1.6);
    this.ablaze(3);
  }

  /** Fire and smoke behind what falls from the sky, and a little smoke where it lies. */
  private meteor(g: Game, dt: number): void {
    const { meteor } = g.occasions;
    if (!meteor.on || (this.smoulder -= dt) > 0) return;
    const { stone, r } = meteor;
    this.smoulder = (this.reducedMotion ? 0.1 : 0.03) / Math.max(0.3, this.quality.effects);
    const [a, b] = [Math.random() - 0.5, Math.random() - 0.5];
    if (!stone) return this.puff(meteor.x + a * r * 2, r, meteor.z + b * r * 2, r * 0.4, 0xb9a9a0, a, 1.6, b, 1.2);
    // So high up nobody can see it.
    if (stone.y > 150) return;
    this.puff(stone.x + a * r, stone.y + r * 1.4, stone.z + b * r, r * (0.7 + Math.random() * 0.5), Math.random() < 0.7 ? 0xffb347 : 0xf0703c, -meteor.dx * 5, 8, -meteor.dz * 5, 0.5);
    this.puff(stone.x + a * r, stone.y + r * 2.4, stone.z + b * r, r * 0.8, 0xcbbcc4, a, 1, b, 1.5);
  }

  /** Rain from the ceiling of a shopping centre, around the hole, where one can see it. */
  private sprinklers(g: Game, dt: number): void {
    const q = g.world.mall;
    if (!q || g.shopping.spray <= 0 || (this.drops -= dt) > 0) return;
    this.drops = (this.reducedMotion ? 0.12 : 0.03) / Math.max(0.3, this.quality.effects);
    const [a] = localOf(q, g.hole.x, g.hole.z);
    const [lo, hi] = [FIELDS[0] - FIELD / 2, FIELDS[5] + FIELD / 2];
    for (let k = 0; k < 3; k++) {
      const u = a + (Math.random() - 0.5) * (22 + g.hole.r * 4);
      if (u < lo || u > hi) continue;
      const [x, z] = siteOf(q, u, HALL + (Math.random() - 0.5) * 2 * (BROAD - 0.6));
      if (Math.hypot(x - g.hole.x, z - g.hole.z) < 120) this.puff(x, 6.4, z, 0.26 + Math.random() * 0.16, Math.random() < 0.6 ? 0x7cc4e4 : 0xcfeaf4, 0, -7, 0, 0.85, 6);
    }
  }

  /** Everybody lets go of the balloons at once. */
  balloons(x: number, z: number): void {
    const n = Math.round(46 * this.quality.effects);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU;
      const d = 6 + Math.random() * 26;
      this.puff(x + Math.cos(a) * d, 2 + Math.random() * 2, z + Math.sin(a) * d, 0.7 + Math.random() * 0.25, BALLOONS[k % BALLOONS.length]!, 0.7 + Math.random() * 0.8, 2.6 + Math.random() * 1.8, (Math.random() - 0.5) * 0.8, 5 + Math.random() * 2.5);
    }
  }

  /** Dust and crumbs when something goes down. */
  crumble(x: number, z: number, size: number, colour: number, holeR: number): void {
    const n = Math.round(clamp(3 + (size / holeR) * 9, 3, 12) * this.quality.effects);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU;
      const d = holeR * (0.75 + Math.random() * 0.35);
      const up = 1.5 + Math.random() * (2 + size);
      const chip = k % 3 === 0;
      this.puff(
        x + Math.cos(a) * d,
        0.1,
        z + Math.sin(a) * d,
        chip ? size * 0.12 + 0.05 : size * 0.2 + 0.09,
        chip ? colour : 0xeadfc8,
        Math.cos(a) * (chip ? 2.5 : 0.8) * (0.5 + size * 0.4),
        up * (chip ? 1.4 : 0.5),
        Math.sin(a) * (chip ? 2.5 : 0.8) * (0.5 + size * 0.4),
        chip ? 0.7 : 0.6 + Math.random() * 0.4,
        chip ? 14 : -0.5,
        chip ? 1 : 1.9,
      );
    }
  }

  /** A joint gives way: a little cloud, and splinters. */
  private crack(x: number, y: number, z: number, size: number): void {
    const n = Math.round(4 * this.quality.effects);
    for (let k = 0; k < n; k++) {
      const a = Math.random() * TAU;
      const v = 1 + Math.random() * (1 + size);
      const cloud = k % 2 === 0;
      this.puff(x, y, z, clamp(size * (cloud ? 0.2 : 0.08), 0.08, 0.9), cloud ? 0xe6e0d3 : 0x6f6a72, Math.cos(a) * v, 1.5 + Math.random() * 2, Math.sin(a) * v, cloud ? 0.45 : 0.6, cloud ? 0 : 14, cloud ? 2.2 : 1);
    }
  }

  pour(x0: number, z0: number, x1: number, z1: number, time: number, r: number): void {
    const b = this.blobs.find((k) => !k.mesh.visible) ?? this.blobs[0]!;
    b.x0 = x0;
    b.z0 = z0;
    b.x1 = x1;
    b.z1 = z1;
    b.time = time;
    b.t = 0;
    b.r = r * 0.42;
    b.mesh.visible = true;
  }

  /** Cement that never arrives, because it is on its way back. */
  sendBack(x: number, z: number, toX: number, toZ: number, r: number): void {
    const b = this.blobs.find((k) => k.mesh.visible && k.x1 === x && k.z1 === z);
    if (b) b.mesh.visible = false;
    this.pour(x, z, toX, toZ, 0.6, r);
  }

  /** A stake on its way. */
  dart(x0: number, z0: number, x1: number, z1: number, time: number): void {
    if (this.darts.length < STAKES) this.darts.push({ x0, z0, x1, z1, t: 0, time });
  }

  splat(x: number, z: number, r: number): void {
    for (let k = 0; k < 9 * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      this.puff(x + Math.cos(a) * r * 0.5, 0.2, z + Math.sin(a) * r * 0.5, r * 0.22, 0xc9c7c0, Math.cos(a) * r * 1.6, 2 + Math.random() * 3, Math.sin(a) * r * 1.6, 0.5, 14);
    }
  }

  /** Water thrown up in a ring of radius r. */
  splash(x: number, z: number, r: number): void {
    for (let k = 0; k < clamp(5 + r * 1.5, 6, 14) * (this.reducedMotion ? 0.5 : 1) * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      const out = 0.7 + r * 0.45;
      this.puff(x + Math.cos(a) * r * 0.7, 0.1, z + Math.sin(a) * r * 0.7, (0.14 + r * 0.09) * (0.7 + Math.random() * 0.7), k % 3 ? 0xf2fbff : 0xa9dbe6, Math.cos(a) * out, 2.2 + r * 0.7 + Math.random() * (1 + r * 0.5), Math.sin(a) * out, 0.6 + Math.random() * 0.3, 12);
    }
  }

  /** Air that comes up from something about 2 r wide. */
  bubbles(x: number, z: number, r: number): void {
    if (Math.random() > (this.reducedMotion ? 0.4 : 1) * this.quality.effects) return;
    const a = Math.random() * TAU;
    const d = Math.random() * r;
    // From something large comes so much of it that the water foams.
    const foam = r > 2;
    this.puff(x + Math.cos(a) * d, 0.05, z + Math.sin(a) * d, (foam ? 0.55 : 0.1 + r * 0.06) * (0.7 + Math.random() * 0.8), foam ? 0xf2fbff : 0xdff6ff, 0, foam ? 0.9 : 0.5, 0, 0.6 + Math.random() * 0.4, 0, foam ? 2.2 : 1.7);
  }

  /** Stars around somebody who did not look. */
  bonk(x: number, z: number): void {
    for (let k = 0; k < (this.reducedMotion ? 3 : 7) * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      const star = k % 2 === 0;
      this.puff(x, 1.2, z, star ? 0.26 : 0.5, star ? 0xffd84a : 0xfdf6e3, Math.cos(a) * 3.4, 2 + Math.random() * 2.5, Math.sin(a) * 3.4, 0.6, star ? 9 : 0, star ? 1 : 1.6);
    }
  }

  /** Two cars met. A cloud, a few stars, and nobody gets hurt. */
  crash(x: number, z: number): void {
    for (let k = 0; k < (this.reducedMotion ? 6 : 16) * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      const star = k % 3 === 0;
      const v = star ? 5 : 2.6;
      this.puff(x, 1.1, z, star ? 0.42 : 1.1, star ? 0xffd84a : k % 3 === 1 ? 0xf4efe4 : 0xc9c4ba, Math.cos(a) * v, star ? 4 + Math.random() * 3 : 1.4, Math.sin(a) * v, star ? 0.8 : 1, star ? 10 : -0.6, star ? 1 : 2);
    }
  }

  confetti(x: number, z: number, r: number): void {
    const c = [0xf4b942, 0xe4574c, 0x2f8f9d, 0xf2b8c6, 0x8fb56a];
    for (let k = 0; k < (this.reducedMotion ? 8 : 26) * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      const s = 0.4 + Math.random() * 0.9;
      this.puff(x + Math.cos(a) * r * 0.6, 0.3, z + Math.sin(a) * r * 0.6, 0.12 + r * 0.055, c[k % 5]!, Math.cos(a) * r * s, 5 + r * 1.1 * Math.random() + 2, Math.sin(a) * r * s, 1 + Math.random() * 0.5, 12);
    }
  }

  gulp(): void {
    this.gape = 1;
  }

  /** A mutation went off at this place, within r. */
  mutation(id: MutationId, x: number, z: number, r: number): void {
    const show = SHOWS[id];
    if (!show || r <= 0) return;
    const [colour, bits, shake] = show;
    this.pulse(x, z, r, colour, 0.6);
    if (shake > 0) this.shake(shake);
    if (id === 'kraken') return this.splash(x, z, r * 0.8);
    if (bits === 2) this.confetti(x, z, Math.min(r, 6));
    else if (bits === 3) this.debris(x, z, Math.min(r, 5), colour, 8);
    else if (bits === 1) {
      const n = (this.reducedMotion ? 4 : 10) * this.quality.effects;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * TAU + Math.random();
        const d = r * (0.5 + Math.random() * 0.4);
        this.puff(x + Math.cos(a) * d, 0.3, z + Math.sin(a) * d, r * 0.16, colour, Math.cos(a) * r * 0.6, 1.5 + Math.random() * r, Math.sin(a) * r * 0.6, 0.5 + Math.random() * 0.4, -0.5, 1.8);
      }
    }
  }

  /** What a quick, or a slippery, hole leaves behind. */
  private trail(game: Game, dt: number): void {
    const { organs, hole: h } = game;
    this.wake -= dt;
    if (this.wake > 0 || Math.hypot(h.vx, h.vz) < 1.5) return;
    const fuel = organs.fuel > 0;
    const quick = organs.boost > 0 || organs.run > 0.7;
    const wet = organs.afloat;
    if (!quick && organs.level.ice === 0 && !(wet && organs.level.glide)) return;
    this.wake = (this.reducedMotion ? 0.16 : 0.05) / Math.max(0.3, this.quality.effects);
    const side = (Math.random() - 0.5) * (fuel ? 0.5 : 1.6) * h.r;
    const x = h.x - organs.dx * h.r * 1.25 - organs.dz * side;
    const z = h.z - organs.dz * h.r * 1.25 + organs.dx * side;
    if (fuel) this.puff(x, 0.25, z, h.r * 0.2 + 0.1, Math.random() < 0.4 ? 0xffc93c : 0x8a8292, -organs.dx * 3, 1.2, -organs.dz * 3, 0.45, 0, 1.8);
    else if (wet) this.puff(x, 0.1, z, h.r * 0.1 + 0.08, 0xf2fbff, -organs.dx * 2, 2 + h.r * 0.3, -organs.dz * 2, 0.5, 9);
    else if (quick) this.puff(x, 0.15, z, h.r * 0.14 + 0.1, 0xeadfc8, 0, 0.8, 0, 0.5, 0, 2);
    else this.puff(x, 0.12, z, h.r * 0.07 + 0.05, 0xdff6ff, (Math.random() - 0.5) * 2, 1.6, (Math.random() - 0.5) * 2, 0.4, 6);
  }

  /** At night the lamp of every watchtower wanders over the yard in front of it, as long as there is power. */
  private sweep(game: Game): void {
    const { dark } = game.world;
    const night = clamp((game.skyNight - 0.2) * 1.6, 0, 1);
    this.beams.begin(night);
    if (night === 0) return;
    for (const o of this.stage.pools[ARCH.watchpost.id]!.objs) {
      if (o.state !== State.Still || Math.hypot(o.x - game.hole.x, o.z - game.hole.z) > game.range * 1.4 + 20) continue;
      if (dark.t > 0 && Math.hypot(o.x - dark.x, o.z - dark.z) < dark.r) continue;
      const i = this.fx.add(null);
      if (i < 0) return;
      // Each of them has a rhythm of its own, from where it stands.
      const t = this.reducedMotion ? 0 : this.clock * 0.32;
      const own = (o.x + o.z) * 0.7;
      const a = 2 * Math.atan2(o.qy, o.qw) + Math.sin(t + own) * 0.75;
      const far = 13 + Math.sin(t * 0.61 + own * 1.7) * 5;
      const x = o.x + Math.sin(a) * far;
      const z = o.z + Math.cos(a) * far;
      // The same light as below a street lamp, and no brighter.
      this.fx.set(i, x, z, 4.4, 4.4, 0, 1, DECAL.lamp, 0.4, 0, 0, 0, 1);
      this.beams.add(o.x + Math.sin(a) * 1.7 - origin.x, this.ground(o.x, o.z) + 6.75, o.z + Math.cos(a) * 1.7 - origin.z, x - origin.x, this.ground(x, z), z - origin.z, 2.6);
    }
  }

  /** Painted decoys, trapdoors about to open, the way a long throat reaches, and what the hole fancies. */
  private omens(game: Game): void {
    const { fx, wide } = this;
    const { organs, hole: h } = game;
    const { paint, gaze, throat } = organs;
    if (paint.t > 0) {
      const i = fx.add(null);
      if (i >= 0) fx.set(i, paint.x, paint.z, paint.r, paint.r, 0, 1, DECAL.paint, 0, 0, 0, 0, clamp(paint.t * 2, 0, 1));
    }
    for (const f of organs.fuses) {
      if (f.t <= 0) continue;
      const i = fx.add(null);
      if (i >= 0) fx.set(i, f.x, f.z, f.r, f.r, 0, 1, DECAL.target, 0, 0.72, 0.55, 1, clamp(f.t / 2, 0, 1));
    }
    if (gaze && gaze.state === State.Still) {
      const i = fx.add(null);
      const r = Math.max(gaze.reach, 0.6) * 1.15 + 0.3;
      if (i >= 0) fx.set(i, gaze.x, gaze.z, r, r, 0, 1, DECAL.target, 0, 1, 0.82, 0.25, 0.25);
    }
    if (organs.dig && organs.dug > 0) {
      const i = fx.add(null);
      if (i >= 0) fx.set(i, h.x, h.z, h.r * 1.5, h.r * 1.5, 0, 1, DECAL.target, 0, 1, 0.55, 0.2, 1 - organs.dug);
    }
    if (throat > 0) {
      const i = wide.add(null);
      if (i >= 0) wide.set(i, h.x, h.z, throat, throat, organs.dx, organs.dz, DECAL.reach, 0, organs.level.horizon ? 4 : 0.6, h.r / throat, 0, game.gulpTime > 0 ? 0.95 : 0.22);
    }
  }

  /** Projects a place, y metres above the ground there, to CSS pixels. */
  project(x: number, y: number, z: number, out: { x: number; y: number }): boolean {
    this.v.set(x - origin.x, this.ground(x, z) + y, z - origin.z).project(this.camera);
    out.x = (this.v.x * 0.5 + 0.5) * this.width;
    out.y = (-this.v.y * 0.5 + 0.5) * this.height;
    return this.v.z < 1;
  }

  /** Height of the edge of the hole above the surface: water sinks towards it, as `sink` in materials.ts has it. */
  edge({ x, z, r }: { x: number; z: number; r: number }): number {
    const deep = this.ground(x, z) - this.stage.land.ground(x, z);
    return deep > 0 ? -Math.min(0.5 * r, 0.7 * deep) : 0;
  }

  private readonly v = new Vector3();
  private readonly w = new Vector3();

  /**
   * Moves the picture until the hole stands in its seat. Only as far as the city reaches: it is
   * built for a hole near the middle.
   */
  private slide(x: number, y: number, z: number, k: number): void {
    const { shift, seat, width, height } = this;
    let dx = 0;
    let dy = 0;
    if (seat) {
      this.v.set(x, y, z).project(this.camera);
      dx = clamp(this.v.x * 0.5 + 0.5 - seat.x, -0.14, 0.14);
      dy = clamp(0.5 - this.v.y * 0.5 - seat.y, -0.04, 0.2);
    }
    shift.x += (dx - shift.x) * k;
    shift.y += (dy - shift.y) * k;
    if (Math.abs(shift.x) + Math.abs(shift.y) > 0.0005) this.camera.setViewOffset(width, height, shift.x * width, shift.y * height, width, height);
  }

  /**
   * Places the camera and tells the game how much of the city must exist. The living
   * area reaches exactly as far as the corners of the screen can see.
   */
  private aim(game: Game, dt: number): void {
    const h = game.hole;
    const cam = this.camera;
    const { lens } = game;
    lens.follow(h, dt, cam.aspect, this.orbit, this.punch);
    const { dist, pitch, yaw } = lens;
    cam.fov = lens.fov;
    const x = lens.x - origin.x;
    const z = lens.z - origin.z;
    let sx = 0;
    let sy = 0;
    let roll = 0;
    if (this.trauma > 0) {
      const a = this.trauma * this.trauma;
      const t = this.clock * 31;
      sx = Math.sin(t * 1.1) * a * dist * 0.012;
      sy = Math.sin(t * 1.7 + 2) * a * dist * 0.012;
      roll = Math.sin(t * 1.3 + 5) * a * 0.012;
    }
    cam.position.set(x + sx * Math.cos(yaw), lens.y + sy, z - sx * Math.sin(yaw));
    cam.rotation.set(-pitch, yaw, roll, 'YXZ');
    cam.near = dist * 0.12;
    // From a mountain the picture can reach a long way down.
    cam.far = Math.max(dist * 5 + 60, dist + lens.range * 1.6);
    // Also brings the projection up to date.
    cam.clearViewOffset();
    cam.updateMatrixWorld();
    this.slide(h.x - origin.x, lens.lift, h.z - origin.z, this.fitted === 0 ? 1 : damp(4, dt));
    shared.uEye.value.copy(cam.position);

    const { range } = lens;
    // While the camera is somewhere else, the streets of the new corners can wait until it is back.
    if (this.tour === null && this.fitted !== cam.aspect) {
      // Turned, resized or moved away: the new corners of the picture need their streets right now.
      const first = this.fitted === 0;
      this.fitted = cam.aspect;
      game.range = range;
      if (!first) game.refit();
    } else game.range += (range - game.range) * damp(3, dt);
    this.fog.near = dist * 1.05;
    // From a mountain the land fades into the haze before it ends.
    this.fog.far = lerp(dist + range * 1.35, Math.min(dist + range * 1.35, 430), lens.climb);
    // Shadows stay sharp near the hole. Far below a mountain nobody misses them.
    this.span = Math.min(range, lens.near * 1.25);
    this.dist = dist;
    const { tour } = this;
    shared.uHaze.value.set(1e6, 2e6);
    if (tour) this.around(game, tour, dt);
    // The camera looks north, or almost, so there is more to see on that side.
    else this.stage.relief.follow(h.x, h.z - range * 0.12, range * 1.45 + CH);
    this.water.place(h.r, tour ? Math.max(range, tour.around * 1.4) : range, this.stage.relief.wet, this.stage.land.pool !== null);
    this.eye?.(game);
  }

  /** Puts the camera where the way around a building has come to. */
  private around(game: Game, tour: Tour, dt: number): void {
    const cam = this.camera;
    tour.update(dt, game.world, game.lens, cam.aspect);
    const { sight, around } = tour;
    const { x, y, z, dist, pitch, yaw } = tour.pose;
    const away = Math.cos(pitch) * dist;
    cam.position.set(x + Math.sin(yaw) * away - origin.x, y + Math.sin(pitch) * dist, z + Math.cos(yaw) * away - origin.z);
    cam.rotation.set(-pitch, yaw, 0, 'YXZ');
    cam.near = Math.max(0.5, dist * 0.06);
    cam.far = dist + around * 1.6 + 60;
    cam.clearViewOffset();
    cam.updateMatrixWorld();
    shared.uEye.value.copy(cam.position);
    // Behind the building the city fades into the haze before it ends.
    this.fog.near = dist * 1.05;
    this.fog.far = dist + around * 0.95;
    shared.uHaze.value.set(this.fog.near, this.fog.far);
    this.span = around * 0.8;
    this.dist = dist;
    this.stage.relief.follow(sight.x, sight.z, around * 1.45 + CH);
  }

  private readonly port: Port = [0, 0];
  readonly curtain = new Curtain((o) => this.stage.base(o));
  private span = 60;
  private dist = 20;
  private lived = 0;
  /** How far the hole is below the streets, in a yard. */
  private deep = 0;
  /** Which city, the second of the run, the part of the day that is over, and a thunderstorm: its clouds, its wet streets and how far it is. The colours of the rich light follow from it, and the rain in both lights. */
  readonly moment = { seed: 0, time: 0, phase: 0, storm: 0, damp: 0, gloom: 0 };

  render(game: Game, dt: number): void {
    this.fit();
    this.clock += dt;
    const h = game.hole;
    if (Math.abs(h.x - origin.x) > REBASE || Math.abs(h.z - origin.z) > REBASE) this.rebaseTo(h.x, h.z);
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.punch *= 1 - damp(6, dt);
    this.aim(game, dt);
    const hx = h.x - origin.x;
    const hz = h.z - origin.z;
    shared.uHole.value.set(hx, hz, h.r, h.r * DEPTH);
    // Over the edge of a yard or a terrace it goes down or up quickly, but not at once.
    const { land } = this.stage;
    const deep = land.yards.length > 0 || land.strips.length > 0 ? land.streets(h.x, h.z) - land.ground(h.x, h.z) : 0;
    this.deep += (deep - this.deep) * damp(12, dt);
    shared.uLift.value = this.ground(h.x, h.z) + deep - this.deep;
    const edge = land.walled(h.x, h.z, h.r * 2 + NODE * 1.5);
    shared.uSill.value.set(hx, hz, shared.uLift.value, edge ? h.r * 2 : 0);
    shared.uBank.value.forEach((_, k, all) => {
      const a = (k / SIDES) * TAU;
      all[k] = edge ? Math.max(0, land.ground(h.x + Math.cos(a) * h.r * LIP, h.z + Math.sin(a) * h.r * LIP) - shared.uLift.value) : 0;
    });
    placePool(this.stage.land.pool, origin.x, origin.z);
    const eye = shared.uEye.value;
    this.v.set(hx - eye.x, shared.uLift.value - eye.y, hz - eye.z);
    const far = this.v.length();
    this.v.divideScalar(far);
    shared.uSight.value.set(this.v.x, this.v.y, this.v.z, far);
    // So does the ground, where a wall holds it on the side of the camera.
    let covered = 0;
    if (!this.tour && land.strips.length > 0) {
      for (let s = 1; s < 30 && covered === 0; s++) if (land.ground(h.x - this.v.x * s, h.z - this.v.z * s) > shared.uLift.value - this.v.y * s) covered = 1;
    }
    shared.uBrow.value += (covered - shared.uBrow.value) * damp(8, dt);
    // Whatever covers the hole opens up.
    this.v.set(eye.x + origin.x, eye.y, eye.z + origin.z);
    if (this.tour) this.curtain.clear();
    else this.curtain.update(this.stage.pools, this.stage.land, this.v, h, dt);
    porthole(h.r, this.curtain.need, this.port);
    shared.uPort.value.fromArray(this.port);
    const { panes } = this.curtain;
    shared.uPanes.value = panes.length;
    panes.forEach((l, i) => shared.uPane.value[i]!.set(l.o.x - origin.x, l.o.z - origin.z, l.open, l.gone));
    this.openings.sync(game.organs.gaps, this.stage.land, shared.uLift.value, origin.x, origin.z);
    shared.uTime.value = this.clock % 1000;
    applyWeather(game.weather, origin.x, origin.z);
    this.stage.season(game.weather);
    this.drift.update(game.weather, game.feast === 'night' ? game.skyNight * LIGHTS : 0, dt, game.lens, this.camera.aspect, origin.x, origin.z, this.quality.effects, this.reducedMotion);
    // Clouds move with the wind, not with the origin of the scene.
    shared.uAir.value.set((origin.x + this.clock * 3.1) % 90000, (origin.z + this.clock * 1.3) % 90000, game.lens.lift, game.lens.climb);
    this.light(game, dt, hx, hz);
    this.abyss(game, dt, hx, hz);
    this.animate(game, dt);
    this.effects(game, dt);
    // People and parts live in the time of the city, which stands still while cards are on the table.
    const lived = Math.max(0, game.time - this.lived);
    this.lived = game.time;
    const { breaking } = this.stage;
    [breaking.most, breaking.each] = this.quality.parts;
    breaking.calm = this.stage.folk.calm = this.reducedMotion;
    breaking.update(lived, game.bodies.list, h);
    this.stage.flush(h.r, this.renderer.shadowMap.enabled, game.lens.climb);
    this.moment.seed = game.seed;
    this.moment.time = game.time;
    this.moment.phase = game.skyPhase;
    const { storm } = game.occasions;
    this.moment.storm = storm.gloom * (1 - this.alarm);
    this.moment.damp = storm.damp;
    // Lightning goes on under the red sky of the Department, and so does the rain.
    this.moment.gloom = storm.gloom;
    const [bx, bz] = [storm.hitX - origin.x, storm.hitZ - origin.z];
    this.bolt.show(storm.since, bx, storm.since < 1 ? this.ground(storm.hitX, storm.hitZ) : 0, bz, storm.r);
    this.diggers.update(game, lived);
    this.stage.people(lived, h, this.camera, this.renderer.domElement.height / (2 * Math.tan((this.camera.fov * Math.PI) / 360)));
    this.rehearsal.step(this.scene, this.draw);
    // After the rehearsal, which wants to see everything once.
    this.stage.cull(this.camera);
    this.renderer.info.reset();
    this.expose(dt);
  }

  private readonly draw = (): void => {
    if (this.lustre?.on) this.lustre.rehearse();
    else this.renderer.render(this.scene, this.camera);
  };

  private readonly a = new Color();
  private readonly b = new Color();

  private light(game: Game, dt: number, hx: number, hz: number): void {
    const p = game.skyPhase;
    let i = 0;
    while (i < SKY.length - 2 && SKY[i + 1]!.t < p) i++;
    const k0 = SKY[i]!;
    const k1 = SKY[i + 1]!;
    const t = smoothstep(k0.t, k1.t, p);
    const mix = (out: Color, c0: number, c1: number): Color => out.copy(this.a.setHex(c0)).lerp(this.b.setHex(c1), t);
    mix(this.fog.color, k0.sky, k1.sky);
    mix(this.sun.color, k0.sun, k1.sun);
    mix(this.hemi.color, k0.up, k1.up);
    mix(this.hemi.groundColor, k0.down, k1.down);
    const season = this.seasonLight.set(game.weather.year);
    this.fog.color.multiply(season.sky);
    this.sun.color.multiply(season.sun);
    if (game.feast === 'night') {
      // The Long Night has a violet sky of its own, and a warm moon.
      const k = game.skyNight * 0.55;
      this.fog.color.lerp(this.a.setHex(0x4a2f7d), k);
      this.sun.color.lerp(this.a.setHex(0xffc58a), k * 0.8);
      this.hemi.color.lerp(this.a.setHex(0xa88ae0), k);
      this.hemi.groundColor.lerp(this.a.setHex(0x6a4470), k);
    }
    if (this.alarm > 0.001) {
      // Emergency lighting: the whole sky turns, slowly enough not to flash.
      const k = this.alarm * (this.reducedMotion ? 0.68 : 0.64 + 0.08 * Math.sin(this.clock * 1.6));
      this.fog.color.lerp(this.a.setHex(0xa82f4e), k);
      this.sun.color.lerp(this.a.setHex(0xff8f5c), k);
      this.hemi.color.lerp(this.a.setHex(0xe98a94), k * 0.8);
      this.hemi.groundColor.lerp(this.a.setHex(0x5a2a5e), k);
    }
    // A thunderstorm: blue grey, unless the Department has turned the sky red. The rich light does half of it by itself, with its clouds.
    const { storm } = game.occasions;
    const gloom = storm.gloom * (1 - this.alarm);
    if (gloom > 0.001) {
      const k = gloom * (this.lit ? 0.3 : 0.6) * (1 - 0.6 * game.skyNight);
      this.fog.color.lerp(this.a.setHex(0x4d5a72), k);
      this.sun.color.lerp(this.a.setHex(0xa9b8d2), k);
      this.hemi.color.lerp(this.a.setHex(0x8fa0bd), k);
      this.hemi.groundColor.lerp(this.a.setHex(0x3c4254), k);
    }
    this.sun.intensity = lerp(k0.sunPower, k1.sunPower, t) * season.power * (this.lit ? 1 : 1 - 0.55 * gloom);
    // Lightning lights up the clouds: up and down over several pictures, and not at all with less motion. The rich light takes a part of it away again, most of all at night.
    const glow = this.reducedMotion ? 0 : glowOf(storm.since);
    this.hemi.intensity = lerp(k0.fill, k1.fill, t) + (this.lit ? 1.7 * (1 + 0.3 * game.skyNight) : 1.4 * (1 - 0.3 * game.skyNight)) * glow;
    if (glow > 0) this.hemi.color.lerp(this.a.setHex(0xdde6ff), 0.6 * glow);
    // Lamps and windows go on when it gets dark.
    shared.uNight.value = Math.max(game.skyNight, 0.4 * gloom);
    // The lights go down and come back in a moment, but never flicker.
    const { dark } = game.world;
    const out = shared.uDark.value;
    out.set(dark.x - origin.x, dark.z - origin.z, dark.r, out.w + ((dark.t > 0 ? 1 : 0) - out.w) * damp(5, dt));
    // The sun swings from east to west; the moon takes over from the same side.
    const swing = lerp(-0.85, 0.85, clamp(p / 0.62, 0, 1));
    const lift = (0.95 - Math.abs(swing) * 0.35) * season.height;
    this.v.set(-swing * 0.8 + 0.25, lift, 0.55).normalize();
    shared.uSun.value.copy(this.v);
    const { tour } = this;
    if (tour) this.sun.shine(this.v, tour.sight.x, tour.sight.low, tour.sight.z, this.span * 0.95, origin);
    else this.sun.shine(this.v, hx + origin.x, game.lens.lift, hz + origin.z - this.span * 0.2, this.span * 0.95, origin);
  }

  private abyss(game: Game, dt: number, hx: number, hz: number): void {
    const h = game.hole;
    this.hole.position.set(hx, shared.uLift.value, hz);
    this.shaft.scale.set(h.r, h.r * DEPTH, h.r);
    // It shows how full the hole is, and nothing else.
    this.ring.visible = game.rules.hunger;
    this.ring.position.y = 0.1;
    this.ring.scale.setScalar(h.r * (1 + this.punch * 0.05));
    moor(this.ring.geometry, this.stage.land, this.stage.relief.wet, h.x, h.z, this.ring.scale.x);
    this.charms.group.position.copy(this.hole.position);
    this.charms.group.scale.setScalar(h.r);
    this.charms.update(game, dt, this.reducedMotion, this.charmsOn);
    wallUniforms.uStore.value = game.organs.pantry / 100;
    wallUniforms.uHunger.value += (game.hunger / 100 - wallUniforms.uHunger.value) * damp(8, dt);
    wallUniforms.uPulse.value = Math.max(this.gape, 0.4 + 0.4 * Math.sin(this.clock * 2.2));

    // Eyes follow the direction of travel, blink, and widen on a gulp.
    this.gape = Math.max(0, this.gape - dt * 1.4);
    const speed = Math.hypot(h.vx, h.vz);
    let lx = speed > 0.5 ? h.vx / (speed + 2) : Math.sin(this.clock * 0.6) * 0.5;
    let lz = speed > 0.5 ? h.vz / (speed + 2) : Math.sin(this.clock * 0.43) * 0.4;
    // Now and then a glance at what it fancies.
    const { gaze } = game.organs;
    if (gaze && this.clock % 5 < 1.3) {
      const d = Math.hypot(gaze.x - h.x, gaze.z - h.z) || 1;
      lx = (gaze.x - h.x) / d;
      lz = (gaze.z - h.z) / d;
    }
    this.lookX += (lx - this.lookX) * damp(7, dt);
    this.lookZ += (lz - this.lookZ) * damp(7, dt);
    const e = this.eyes;
    const size = h.r * (0.9 + this.gape * 0.22);
    e.scale.set(size, size, size);
    e.position.set(this.lookX * h.r * 0.12, -h.r * 0.95, -h.r * 0.42 + this.lookZ * h.r * 0.1);
    e.rotation.x = -this.camera.rotation.x * -0.92;
    const { mood } = this;
    const lid = game.crews.lid.phase;
    const plug = game.tender.plug.phase;
    mood.hungry = game.hunger < 25;
    mood.hurt = game.stun > 0;
    mood.busy = game.hunger <= 0 || lid === 'aim' || lid === 'fall' || plug === 'aim' || plug === 'swing';
    mood.gape = this.gape;
    mood.x = this.lookX;
    mood.z = this.lookZ;
    e.blink.calm = this.reducedMotion;
    e.update(dt, mood);
  }

  private animate(game: Game, dt: number): void {
    const g = game;
    // Traffic lights and level crossing arms of the loaded chunks.
    let n = 0;
    let m = 0;
    const sm = this.signalMesh;
    const mat = sm.instanceMatrix.array as Float32Array;
    const col = sm.instanceColor!.array as Float32Array;
    const am = this.armMesh.instanceMatrix.array as Float32Array;
    const showSignals = g.hole.r < 13;
    const room = this.signalMesh.instanceColor!.count;
    const lamps = (o: Obj | null | undefined, go: boolean, high: number, power = true): void => {
      if (!o || n + 2 >= room) return;
      const sin = 2 * o.qw * o.qy;
      const cos = 1 - 2 * o.qy * o.qy;
      const y = this.ground(o.x, o.z);
      for (let k = 0; k < 2; k++) {
        const i = n * 16;
        mat.fill(0, i, i + 16);
        mat[i] = cos;
        mat[i + 2] = -sin;
        mat[i + 5] = 1;
        mat[i + 8] = sin;
        mat[i + 10] = cos;
        mat[i + 12] = o.x - origin.x + sin * LAMP.out;
        mat[i + 13] = y + high - k * LAMP.step;
        mat[i + 14] = o.z - origin.z + cos * LAMP.out;
        mat[i + 15] = 1;
        col.set(lampLight(k === 1, power && (k === 0 ? !go : go)), n * 3);
        n++;
      }
    };
    // A tram has one white bar: lying for stop, standing for go.
    const bar = (o: Obj, go: boolean, power: boolean): void => {
      if (n >= room) return;
      const sin = 2 * o.qw * o.qy;
      const cos = 1 - 2 * o.qy * o.qy;
      const wide = go ? BARS.thin : BARS.long;
      const high = go ? BARS.long : BARS.thin;
      const i = n * 16;
      mat.fill(0, i, i + 16);
      mat[i] = cos * wide;
      mat[i + 2] = -sin * wide;
      mat[i + 5] = high;
      mat[i + 8] = sin;
      mat[i + 10] = cos;
      mat[i + 12] = o.x - origin.x + sin * BARS.out;
      mat[i + 13] = this.ground(o.x, o.z) + LAMPS.tramlight;
      mat[i + 14] = o.z - origin.z + cos * BARS.out;
      mat[i + 15] = 1;
      col.set(power ? BARS.white : BARS.off, n * 3);
      n++;
    };
    // For people: a red figure that stands above a green one that walks. Only the lit one is there.
    const walker = (o: Obj, go: boolean): void => {
      const sin = 2 * o.qw * o.qy;
      const cos = 1 - 2 * o.qy * o.qy;
      const parts = go ? WALKER.green : WALKER.red;
      if (n + parts.length > room) return;
      const high = this.ground(o.x, o.z) + LAMPS.walklight - (go ? WALKER.step : 0);
      const deep = WALKER.deep / LAMP.deep;
      for (const [side, up, w, h, lean] of parts) {
        const [c, s] = [Math.cos(lean), Math.sin(lean)];
        const [wide, tall] = [w / LAMP.size, h / LAMP.size];
        const i = n * 16;
        mat.fill(0, i, i + 16);
        mat[i] = c * cos * wide;
        mat[i + 1] = s * wide;
        mat[i + 2] = -c * sin * wide;
        mat[i + 4] = -s * cos * tall;
        mat[i + 5] = c * tall;
        mat[i + 6] = s * sin * tall;
        mat[i + 8] = sin * deep;
        mat[i + 10] = cos * deep;
        mat[i + 12] = o.x - origin.x + cos * side;
        mat[i + 13] = high + up;
        mat[i + 14] = o.z - origin.z - sin * side;
        mat[i + 15] = 1;
        col.set(lampLight(go, true), n * 3);
        n++;
      }
    };
    for (const c of this.stage.chunks) {
      if (showSignals) {
        for (const s of c.data.signals) {
          const j = g.world.cutter.junction(s.node);
          const o = c.objs[s.item];
          const go = signalPhase(g.seed, j.clock, g.time) === (j.arms[s.arm]?.group ?? 0);
          const power = !g.world.dimmed(s.node.x, s.node.z);
          if (o?.arch === ARCH.tramlight) bar(o, go, power);
          else lamps(o, go, LAMPS.signal, power);
        }
        for (const s of c.data.walks) {
          const o = c.objs[s.item];
          if (!o || g.world.dimmed(s.node.x, s.node.z)) continue;
          walker(o, signalPhase(g.seed, g.world.cutter.junction(s.node).clock, g.time) === PHASE.walk);
        }
        for (const s of c.data.semaphores) lamps(c.objs[s.item], g.trains.clear(s), LAMPS.railsignal);
      }
      for (const s of c.data.gates) {
        const o = c.objs[s.item];
        if (!o || m >= 32) continue;
        const key = s.node.id * 8 + s.arm;
        const shut = g.trains.closed(s.node);
        let a = this.armState.get(key) ?? 1.35;
        a += ((shut ? 0 : 1.35) - a) * damp(4, dt);
        this.armState.set(key, a);
        const i = m * 16;
        am.fill(0, i, i + 16);
        // The bar swings up from horizontal. It reaches from the kerb to the middle of the road.
        const arm = g.world.cutter.junction(s.node).arms[s.arm]!;
        const bx = -arm.dz;
        const bz = arm.dx;
        const len = (arm.half + 0.5) / 8.4;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        am[i] = bx * ca * len;
        am[i + 1] = sa * len;
        am[i + 2] = bz * ca * len;
        am[i + 4] = -bx * sa;
        am[i + 5] = ca;
        am[i + 6] = -bz * sa;
        am[i + 8] = -bz;
        am[i + 10] = bx;
        am[i + 12] = o.x - origin.x;
        const y = this.ground(o.x, o.z);
        this.armLand.setXYZW(m, y, 0, 0, 0);
        am[i + 13] = y + BAR.high;
        am[i + 14] = o.z - origin.z;
        am[i + 15] = 1;
        m++;
      }
    }
    if (this.armState.size > 200) this.armState.clear();
    this.doors(g);
    this.chimneys(g, dt);
    this.hearths(g, dt);
    sm.count = n;
    sm.visible = n > 0;
    sm.instanceMatrix.needsUpdate = true;
    sm.instanceColor!.needsUpdate = true;
    this.armMesh.count = m;
    this.armMesh.visible = m > 0;
    this.armMesh.instanceMatrix.needsUpdate = true;
    this.armLand.needsUpdate = m > 0;

    this.vehicles(g, dt);
    this.aircraft(g, dt);
    this.visitors(g);
    this.flyby.update(g, this.camera.aspect, origin.x, origin.z, this.reducedMotion, this.quality.effects, this.level, this.fume);
    this.survey(g, dt);
    this.tender(g);
    this.tether(g);
    this.dam(g, dt);
    const { funfair } = g;
    rideUniforms.uRide.value.set(funfair.wheel, funfair.table, funfair.swing, funfair.lift);
    rideUniforms.uRoll.value = funfair.roll;
    this.stands(g);
    rideUniforms.uBall.value = g.oddities.wool.roll;
    this.rocket(g, dt);
    this.sprinklers(g, dt);
    this.meteor(g, dt);
    this.fires(g, dt);
    for (const b of this.blobs) {
      if (!b.mesh.visible) continue;
      b.t += dt;
      const t = b.t / b.time;
      if (t >= 1) {
        b.mesh.visible = false;
        continue;
      }
      const s = b.r * (1 + Math.sin(t * 20) * 0.08);
      b.mesh.scale.set(s, s, s);
      b.mesh.position.set(lerp(b.x0, b.x1, t) - origin.x, lerp(this.ground(b.x0, b.z0), this.ground(b.x1, b.z1), t) + 2.5 * (1 - t) + 4 * t * (1 - t) * (4 + b.r * 2), lerp(b.z0, b.z1, t) - origin.z);
    }
  }

  private steam = 0;

  /** Doors, white lights in reverse, and what blinks and steams after a crash. */
  private vehicles(g: Game, dt: number): void {
    const mat = this.vehicleMesh.instanceMatrix.array as Float32Array;
    const col = this.vehicleMesh.instanceColor!.array as Float32Array;
    let n = 0;
    this.steam += dt;
    const puff = this.steam > 0.22;
    if (puff) this.steam = 0;
    const blink = g.time % 0.8 < 0.4;
    const beside = (o: Obj): ((u: number, f: number, h: number, wide: number, high: number, long: number, red: number, green: number, blue: number) => void) => {
      const yaw = 2 * Math.atan2(o.qy, o.qw);
      const sin = Math.sin(yaw);
      const cos = Math.cos(yaw);
      const y = this.ground(o.x, o.z);
      /** Boxes beside a vehicle: `u` to its left, `f` to the front. */
      return (u: number, f: number, h: number, wide: number, high: number, long: number, red: number, green: number, blue: number): void => {
        if (n >= DOORS) return;
        const i = n * 16;
        mat.fill(0, i, i + 16);
        mat[i] = cos * wide;
        mat[i + 2] = -sin * wide;
        mat[i + 5] = high;
        mat[i + 8] = sin * long;
        mat[i + 10] = cos * long;
        mat[i + 12] = o.x + cos * u + sin * f - origin.x;
        mat[i + 13] = y + h;
        mat[i + 14] = o.z - sin * u + cos * f - origin.z;
        mat[i + 15] = 1;
        col[n * 3] = red;
        col[n * 3 + 1] = green;
        col[n * 3 + 2] = blue;
        n++;
      };
    };
    const reversing = (o: Obj): void => {
      const box = beside(o);
      const side = (o.arch.w / 2) * o.sx - 0.3;
      for (const u of [-side, side]) box(u, (-o.arch.d / 2) * o.sz, 0.8, 0.3, 0.2, 0.12, 1, 1, 1);
    };
    for (const c of g.traffic.cars) {
      if (!c.active || (c.doors <= 0 && c.crash <= 0 && !c.duty && c.gear > 0)) continue;
      const o = c.obj;
      const box = beside(o);
      if (c.gear < 0) reversing(o);
      const half = o.arch.w / 2;
      if (c.doors > 0) {
        for (const at of BUS_DOORS) {
          // Light from inside, and the two wings that slide apart.
          box(-half, at, 1.35, 0.06, 2.1, 1.3 * c.doors, 1, 0.83, 0.5);
          for (const side of [-1, 1]) box(-half - 0.07, at + side * (0.32 + 0.62 * c.doors), 1.35, 0.05, 2.1, 0.6, 0.1, 0.13, 0.2);
        }
      }
      if (c.duty) {
        // One after the other, about once a second. With less motion they simply stay on.
        const [high, front] = BLUES[o.arch.key] ?? [2, 0];
        const left = g.time % 0.9 < 0.45;
        for (const s of [-1, 1]) {
          const on = this.reducedMotion || left === s < 0;
          box(s * 0.42, front, high, 0.6, 0.24, 0.3, on ? 0.25 : 0.03, on ? 0.6 : 0.09, on ? 1 : 0.3);
        }
      }
      if (c.crash > 0) {
        if (blink) for (const u of [-half + 0.2, half - 0.2]) for (const f of [-c.len / 2, c.len / 2]) box(u, f, 0.75, 0.34, 0.22, 0.12, 1, 0.55, 0.05);
        if (puff && !this.reducedMotion) this.puff(o.x + Math.sin(c.yaw) * c.len * 0.4, 1.2, o.z + Math.cos(c.yaw) * c.len * 0.4, 0.45, 0xd8d4cb, (Math.random() - 0.5) * 0.6, 1.5, (Math.random() - 0.5) * 0.6, 1.3, -0.4, 2.2);
      }
    }
    for (const o of g.animals.backing) reversing(o);
    this.vehicleMesh.count = n;
    this.vehicleMesh.visible = n > 0;
    if (n === 0) return;
    this.vehicleMesh.instanceMatrix.needsUpdate = true;
    this.vehicleMesh.instanceColor!.needsUpdate = true;
  }

  /** Tape number `n` from a to b, `up` metres over the ground, with hardly any thickness. */
  private strand(mat: Float32Array, n: number, a: { x: number; z: number }, b: { x: number; z: number }, up: number, wide: number): void {
    const i = n * 16;
    const y0 = this.ground(a.x, a.z) + up;
    const y1 = this.ground(b.x, b.z) + up;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    mat[i] = dx;
    mat[i + 1] = y1 - y0;
    mat[i + 2] = dz;
    mat[i + 5] = wide;
    mat[i + 8] = (-dz / len) * 0.04;
    mat[i + 10] = (dx / len) * 0.04;
    mat[i + 12] = a.x - origin.x;
    mat[i + 13] = y0;
    mat[i + 14] = a.z - origin.z;
    mat[i + 15] = 1;
  }

  /** Tape from stake to stake and over closed streets, and those stakes that are still in the air. */
  private survey(g: Game, dt: number): void {
    const { ring } = g.field;
    const tape = this.tapeMesh;
    const { gates } = g.quiet;
    tape.visible = ring.phase === 'taped' || gates.length > 0;
    if (tape.visible) {
      const mat = tape.instanceMatrix.array as Float32Array;
      mat.fill(0);
      if (ring.phase === 'taped') {
        const high = ring.stakes[0]!.obj?.sy ?? 1;
        for (let k = 0; k < STAKES; k++) {
          const shake = this.reducedMotion ? 0 : Math.sin(this.clock * 30 + k) * Math.min(1, ring.tear) * 0.06;
          this.strand(mat, k, ring.stakes[k]!, ring.stakes[(k + 1) % STAKES]!, 1.15 * high + shake, 0.24 * high);
        }
      }
      // Over the street from mast to mast, as long as both of them stand.
      for (let k = 0; k < gates.length; k++) {
        const [a, b] = gates[k]!.masts;
        if (a && b && g.quiet.stands(a) && g.quiet.stands(b)) this.strand(mat, STAKES + k, a, b, ARCH.zonepost.h * a.sy - 0.2, 0.34);
      }
      tape.instanceMatrix.needsUpdate = true;
    }
    for (let k = this.darts.length - 1; k >= 0; k--) {
      const d = this.darts[k]!;
      d.t += dt;
      if (d.t >= d.time) this.darts.splice(k, 1);
    }
    const n = this.darts.length;
    this.dartMesh.count = n;
    this.dartMesh.visible = n > 0;
    if (n === 0) return;
    const size = clamp(0.8 + g.hole.r * 0.22, 1, 3.4);
    this.darts.forEach((d, k) => {
      // They wait in their barrels for their turn.
      const t = clamp((d.t - d.time + FLIGHT) / FLIGHT, 0, 1);
      const x = lerp(d.x0, d.x1, t);
      const z = lerp(d.z0, d.z1, t);
      const high = 4 + size * 2;
      this.v.set(x - origin.x, lerp(this.ground(d.x0, d.z0) + 2, this.ground(d.x1, d.z1) + 0.8 * size, t) + 4 * t * (1 - t) * high, z - origin.z);
      this.w.set(d.x1 - d.x0, 4 * (1 - 2 * t) * high, d.z1 - d.z0).normalize();
      this.turn.setFromUnitVectors(AHEAD, this.w);
      this.big.setScalar(t > 0 ? size : 0.001);
      this.dartMesh.setMatrixAt(k, this.matrix.compose(this.v, this.turn, this.big));
    });
    this.dartMesh.instanceMatrix.needsUpdate = true;
  }

  private readonly turn = new Quaternion();
  private readonly big = new Vector3();
  private readonly matrix = new Matrix4();

  /** The cable from the crawler up to its balloon. Without the crawler the rest of it hangs from the basket. */
  private tether(g: Game): void {
    const { anchor, balloon } = g.lookout;
    const o = balloon.obj;
    this.tetherMesh.visible = o !== null && balloon.phase !== 'fall';
    if (!o || !this.tetherMesh.visible) return;
    const top = this.w.set(o.x - origin.x, this.ground(o.x, o.z) + o.y, o.z - origin.z);
    const end = anchor ? this.v.set(anchor.x - origin.x, this.ground(anchor.x, anchor.z) + 1.4 * anchor.sy, anchor.z - origin.z) : this.v.copy(top).setY(top.y - 5);
    this.tetherMesh.position.addVectors(end, top).multiplyScalar(0.5);
    top.sub(end);
    const width = 0.07 + g.hole.r * 0.01;
    this.tetherMesh.scale.set(width, Math.max(0.01, top.length()), width);
    this.tetherMesh.quaternion.setFromUnitVectors(UP, top.normalize());
  }

  /** Seconds until the next drop of spray. */
  private spray = 0;
  /** The same for a rocket. */
  private plume = 0;
  /** And for the sprinklers. */
  private drops = 0;
  private smoulder = 0;

  /** What leaks from a weak dam, and what runs out of a broken one. */
  private dam(g: Game, dt: number): void {
    const { phase, dam, weak, front } = g.reservoir;
    if (!dam || (phase !== 'flow' && weak === 0) || phase === 'full' || phase === 'none') return this.torrent.hide();
    const low = g.world.land.pool!.low;
    if (phase === 'flow') this.torrent.place(dam, front, low, dt, this.reducedMotion, origin.x, origin.z);
    else this.torrent.hide();
    const [mx, mz] = spotOf(dam, 0, dam.deep);
    if ((this.spray -= dt) > 0 || Math.hypot(mx - g.hole.x, mz - g.hole.z) > 170 + g.hole.r * 8) return;
    this.spray = (this.reducedMotion ? 0.12 : 0.045) / Math.max(0.3, this.quality.effects);
    if (phase === 'flow') {
      // It foams where it hits the bottom, and less and less the higher the water stands there.
      const force = clamp((WATER - low) / 8, 0.15, 1);
      const a = (Math.random() * 2 - 1) * GAP * 1.2;
      const [x, z] = spotOf(dam, a, dam.deep - Math.min(front, RUN * 0.5) - Math.random() * 5);
      const v = 2 + 5 * force;
      return this.puff(x, 0.4, z, 0.8 + 1.6 * force * Math.random(), Math.random() < 0.7 ? 0xf2fbff : 0xbfe6f0, dam.dz * v, 1.5 + 4 * force * Math.random(), -dam.dx * v, 0.7 + 0.5 * Math.random(), 9, 1.7);
    }
    const n = Math.min(LEAKS.length, weak + (phase === 'warn' ? 2 : 0));
    const k = this.puffAt % n;
    const [a, y] = LEAKS[k]!;
    const [x, z] = spotOf(dam, a, dam.deep - 2.4);
    const side = fan(this.puffAt);
    const v = 3.5 + Math.random();
    this.puff(x, y, z, 0.3, 0xdff4fa, (dam.dz + dam.dx * side) * v, 0.6, (-dam.dx + dam.dz * side) * v, 1, 10, 1.6);
  }

  /** The plug on its chain. */
  private tender(g: Game): void {
    const { boat, plug } = g.tender;
    const out = boat !== null && plug.phase !== 'idle';
    this.chainMesh.visible = out;
    this.plugMesh.visible = out && plug.phase !== 'pull';
    if (!out) return;
    const o = boat.obj;
    const under = plug.phase === 'pull';
    // The post at the stern.
    const sx = o.x - Math.sin(boat.yaw) * 2.5 * o.sx;
    const sz = o.z - Math.cos(boat.yaw) * 2.5 * o.sx;
    const top = this.w.set(sx - origin.x, this.ground(o.x, o.z) + 4.2 * o.sx, sz - origin.z);
    const water = this.ground(plug.x, plug.z);
    const end = this.v.set(plug.x - origin.x, water + (under ? -g.hole.r * 0.6 : plug.r * 0.5), plug.z - origin.z);
    if (!under) {
      this.plugMesh.position.set(plug.x - origin.x, water + 0.05, plug.z - origin.z);
      this.plugMesh.rotation.set(0, this.reducedMotion ? 0 : this.clock * (plug.phase === 'swing' ? 3 : 0.4), 0);
      this.plugMesh.scale.setScalar(plug.r);
      if (plug.phase === 'swing' && !this.reducedMotion && Math.random() < 0.5 * this.quality.effects) this.puff(plug.x, 0.1, plug.z, 0.3 + plug.r * 0.15, 0xf2fbff, (Math.random() - 0.5) * 3, 2.5 + plug.r, (Math.random() - 0.5) * 3, 0.6, 12);
    }
    const width = 0.12 + plug.r * 0.04;
    this.chainMesh.position.addVectors(end, top).multiplyScalar(0.5);
    top.sub(end);
    this.chainMesh.scale.set(width, Math.max(0.01, top.length()), width);
    this.chainMesh.quaternion.setFromUnitVectors(UP, top.normalize());
  }

  private soot = 0;

  /** Buildings that did not take it well, and the water from the fire engine. */
  private fires(g: Game, dt: number): void {
    const mat = this.flameMesh.instanceMatrix.array as Float32Array;
    const col = this.flameMesh.instanceColor!.array as Float32Array;
    this.soot += dt;
    const puff = this.soot > 0.12;
    if (puff) this.soot = 0;
    let n = 0;
    for (const f of g.services.fires) {
      if (!f.active) continue;
      const hot = f.lit ? 0.35 + 0.65 * f.heat : 0;
      if (f.lit) {
        const base = this.ground(f.x, f.z);
        for (let k = 0; k < FLAMES; k++) {
          const a = k * 2.4;
          const d = f.size * 0.4 * Math.sqrt(k / FLAMES);
          const wave = this.reducedMotion ? 0 : Math.sin(this.clock * (5 + (k % 3)) + k * 1.7);
          const wide = f.size * (0.42 - 0.02 * k) * hot;
          const high = f.size * (1.05 - 0.07 * k + 0.16 * wave) * hot;
          const i = n * 16;
          mat.fill(0, i, i + 16);
          mat[i] = wide;
          mat[i + 4] = wave * 0.1 * high;
          mat[i + 5] = high;
          mat[i + 10] = wide;
          mat[i + 12] = f.x + Math.cos(a) * d - origin.x;
          mat[i + 13] = base;
          mat[i + 14] = f.z + Math.sin(a) * d - origin.z;
          mat[i + 15] = 1;
          col[n * 3] = 1;
          col[n * 3 + 1] = k % 3 === 0 ? 0.62 : k % 3 === 1 ? 0.34 : 0.16;
          col[n * 3 + 2] = k % 3 === 0 ? 0.12 : 0.04;
          n++;
        }
      }
      if (puff && Math.random() < this.quality.effects) {
        const s = f.size * 0.22;
        this.puff(f.x + (Math.random() - 0.5) * f.size * 0.7, f.size * hot, f.z + (Math.random() - 0.5) * f.size * 0.7, s, f.hose ? 0xe9e6de : 0x6d6478, 0.7, 2.4 + f.size * 0.3, -0.3, 1.8, -0.3, 2.6);
      }
      const hose = f.hose;
      if (!hose || (this.reducedMotion && !puff)) continue;
      // From the roof of the engine, in an arc.
      const T = 0.8;
      const dx = f.x - hose.obj.x;
      const dz = f.z - hose.obj.z;
      const rise = this.ground(f.x, f.z) - this.ground(hose.obj.x, hose.obj.z) + 0.5 - 3;
      this.puff(hose.obj.x, 3, hose.obj.z, 0.22, 0xd8f1f8, dx / T + (Math.random() - 0.5), rise / T + 0.5 * 14 * T, dz / T + (Math.random() - 0.5), T, 14, 2);
    }
    this.flameMesh.count = n;
    this.flameMesh.visible = n > 0;
    if (n === 0) return;
    this.flameMesh.instanceMatrix.needsUpdate = true;
    this.flameMesh.instanceColor!.needsUpdate = true;
  }

  private smoke = 0;
  private hearth = 0;
  private readonly flues = new WeakMap<Tile, number[]>();

  /** The beam of the visitors, from the floor of their craft to the ground. It never flickers. */
  private visitors(g: Game): void {
    const { craft, beam, size } = g.ufo;
    this.beam.visible = craft !== null && beam > 0.01;
    if (!craft || !this.beam.visible) return;
    const r = BEAM * size;
    this.beam.position.set(craft.x - origin.x, this.ground(craft.x, craft.z) + craft.y + FLOOR * size, craft.z - origin.z);
    this.beam.scale.set(r, craft.y + FLOOR * size, r);
    this.beam.material.opacity = 0.34 * beam;
  }

  /** The helicopter or the carrier, its load, and the cable between them. */
  private aircraft(g: Game, dt: number): void {
    const { heli, lid } = g.crews;
    const { siege, strain } = g.crews.air;
    this.alarm += ((siege.phase === 'none' ? 0 : 1) - this.alarm) * damp(1.2, dt);
    const h = g.hole;
    const s = craftScale(h.r, heli.big);
    const tug = lid.phase === 'tug';
    const lost = lid.phase === 'crash';
    this.crafts.forEach(({ group, rotors }, k) => {
      group.visible = heli.active && heli.big === (k === 1);
      if (!group.visible) return;
      const shake = tug ? 0.05 + 0.12 * strain : 0;
      group.scale.setScalar(s);
      group.position.set(heli.x - origin.x, this.ground(heli.x, heli.z) + heli.y + Math.sin(this.clock * 1.7) * 0.4 * (lost ? 0 : 1), heli.z - origin.z);
      group.rotation.set(tug ? 0.35 : lost ? 0.5 : 0.12, heli.yaw, Math.sin(this.clock * (tug ? 17 : 1.1)) * (0.05 + shake));
      rotors.forEach((r, i) => (r.rotation.y = this.clock * (lost ? 9 : 26) * (i ? -1 : 1)));
    });
    this.smoke -= dt;
    if (heli.active && (lost || (tug && strain > 0.45)) && this.smoke <= 0) {
      this.smoke = lost ? 0.03 : 0.09;
      this.puff(heli.x, heli.y + s, heli.z, s * (0.7 + Math.random() * 0.6), lost ? 0x4a4152 : 0x8a8292, (Math.random() - 0.5) * 3, 2 + Math.random() * 2, (Math.random() - 0.5) * 3, 0.9, -1, 2.4);
    }

    // A lid that lies in the street is an ordinary object; the cable still leads to it.
    const held = heli.active && !tug && !lost;
    // The last piece of the cork shrinks into the hole.
    const gone = tug && lid.big ? (CABLE_BIG - lid.t) / 0.5 : 1;
    const grow = gone < 1 ? 1 - gone : lid.fresh && lid.phase === 'idle' ? clamp((lid.ready - REEL) / (1 - REEL), 0.01, 1) : 1;
    this.lidMesh.visible = held && !lid.big && lid.phase !== 'rest';
    this.corkMesh.visible = (held && lid.big) || gone < 1;
    const m = lid.big ? this.corkMesh : this.lidMesh;
    let lidY = this.ground(lid.hx, lid.hz) + lid.hy;
    const { tall } = g.crews.air;
    if (m.visible) {
      const still = lid.phase === 'rest' || lid.phase === 'fall' || this.reducedMotion;
      m.position.set(lid.hx - origin.x, lidY, lid.hz - origin.z);
      m.rotation.set(still ? 0 : Math.sin(this.clock * 2.1) * 0.12, lid.big ? siege.bites * 1.9 : 0, still ? 0 : Math.sin(this.clock * 1.6 + 1) * 0.12);
      if (lid.phase === 'rest' || lid.phase === 'fall') {
        // Comes down flat on the slope, and lies on it.
        const { land } = this.stage;
        land.slope(lid.hx, lid.hz);
        m.quaternion.setFromUnitVectors(UP, this.v.set(-land.gx, 1, -land.gz).normalize());
      }
      m.scale.set(lid.r * grow, tall * grow, lid.r * grow);
      // As high as its tilt asks for. On its way into the hole it may go down.
      if (!tug) {
        const up = this.w.copy(UP).applyQuaternion(m.quaternion);
        m.position.y = lidY = loadBase(this.level, lid.hx, lid.hz, lid.hy, lid.r * grow, up.x, up.y, up.z);
      }
    }
    this.cable.visible = heli.active && !lost;
    if (!this.cable.visible) return;
    const end = this.v.set(lid.hx - origin.x, lidY + (lid.big && !tug ? tall : 0.2), lid.hz - origin.z);
    const top = this.w.set(heli.x - origin.x, this.ground(heli.x, heli.z) + heli.y - 1.3 * s, heli.z - origin.z);
    const width = (0.09 + h.r * 0.012) * (heli.big ? 1.8 : 1);
    this.cable.position.addVectors(end, top).multiplyScalar(0.5);
    top.sub(end);
    this.cable.scale.set(width, Math.max(0.01, top.length()), width);
    this.cable.quaternion.setFromUnitVectors(UP, top.normalize());
  }

  /** Dust that is blown away to all sides, from a circle of `r` metres. */
  dust(x: number, z: number, r: number): void {
    for (let k = 0; k < (this.reducedMotion ? 6 : 14) * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      this.puff(x + c * r * 0.6, 0.4, z + s * r * 0.6, r * (0.12 + Math.random() * 0.12), 0xd9ccb0, c * r, 0.6, s * r, 1.1);
    }
  }

  /** Something large came off, or down. */
  debris(x: number, z: number, r: number, colour: number, n = 14): void {
    for (let k = 0; k < n * this.quality.effects; k++) {
      const a = Math.random() * TAU;
      const v = r * (0.8 + Math.random() * 1.6);
      this.puff(x + Math.cos(a) * r * 0.5, r * 0.4, z + Math.sin(a) * r * 0.5, r * (0.08 + Math.random() * 0.16), k % 4 ? colour : 0xffd23f, Math.cos(a) * v, 4 + r * (0.6 + Math.random()), Math.sin(a) * v, 0.8 + Math.random() * 0.5, 13);
    }
  }

  /** Smoke from ovens, kettles, works and camp fires near the hole. */
  private hearths(g: Game, dt: number): void {
    this.hearth -= dt;
    if (this.reducedMotion || this.hearth > 0) return;
    this.hearth = 0.35 / Math.max(0.3, this.quality.effects);
    const { hole } = g;
    for (const c of g.world.chunks.values()) {
      let list = this.flues.get(c.data);
      if (!list) this.flues.set(c.data, (list = c.data.items.flatMap((it, i) => (FLUES[it.arch.key] ? [i] : []))));
      for (const i of list) {
        const o = c.objs[i];
        if (!o || o.y < -0.1 || Math.random() > 0.55 || Math.hypot(o.x - hole.x, o.z - hole.z) > 40 + hole.r * 6) continue;
        const [fx, fy, fz, size] = FLUES[o.arch.key]!;
        const sin = 2 * o.qw * o.qy;
        const cos = 1 - 2 * o.qy * o.qy;
        this.puff(o.x + (fx * cos + fz * sin) * o.sx, o.y + fy * o.sy, o.z + (-fx * sin + fz * cos) * o.sz, size, 0xe9e4da, 0.5 + Math.random() * 0.4, 1.5, (Math.random() - 0.5) * 0.4, 2.4, -0.25, 2.6);
      }
    }
  }

  /** Steam from the chimneys of old engines, in puffs that follow each other faster the faster they go. */
  private chimneys(g: Game, dt: number): void {
    if (this.reducedMotion) return;
    for (const t of g.trains.list) {
      const o = t.cars[0];
      if (!t.active || !o || o.arch.key !== 'steamer' || Math.random() > dt * (1.5 + Math.abs(t.v) * 0.8) * this.quality.effects) continue;
      const sin = 2 * o.qw * o.qy;
      const cos = 1 - 2 * o.qy * o.qy;
      this.puff(o.x + sin * 4.8, 4.2 + o.y, o.z + cos * 4.8, 0.45, 0xf1eee6, (Math.random() - 0.5) * 0.8, 2.6, (Math.random() - 0.5) * 0.8, 1.6, -0.5, 2.8);
    }
  }

  /** Bright panels where a bus or a train has its doors open. */
  private doors(g: Game): void {
    const mat = this.doorMesh.instanceMatrix.array as Float32Array;
    let n = 0;
    for (const c of g.world.chunks.values()) {
      for (const h of c.halts) {
        if (!h.isOpen(g.tick)) continue;
        for (let k = 0; k < h.doors && n < 40; k++) {
          const o = h.carriers[k]!;
          const rail = h.kind === 'rail';
          // Toward the kerb or the platform.
          const [ex, ez] = [h.doorX[k]! - o.x, h.doorZ[k]! - o.z];
          const beside = ez * h.ux - ex * h.uz;
          const out = Math.sign(beside) * ((o.arch.w * o.sx) / 2 + 0.02) - beside;
          const i = n * 16;
          mat.fill(0, i, i + 16);
          mat[i] = mat[i + 10] = h.ux;
          mat[i + 2] = h.uz;
          mat[i + 8] = -h.uz;
          mat[i + 5] = 1;
          mat[i + 12] = h.doorX[k]! - h.uz * out - origin.x;
          mat[i + 13] = this.ground(h.doorX[k]!, o.z) + (rail ? 1.85 : 1.5);
          mat[i + 14] = h.doorZ[k]! + h.ux * out - origin.z;
          mat[i + 15] = 1;
          n++;
        }
      }
    }
    this.doorMesh.count = n;
    this.doorMesh.visible = n > 0;
    if (n > 0) this.doorMesh.instanceMatrix.needsUpdate = true;
  }

  private effects(game: Game, dt: number): void {
    const { fx, wide } = this;
    fx.reset();
    wide.reset();
    this.stage.drawScars(fx, dt);
    this.trail(game, dt);
    this.omens(game);
    for (const p of game.crews.patches) {
      if (!p.active) continue;
      const i = fx.add(null);
      if (i < 0) break;
      if (p.t > 0) fx.set(i, p.x, p.z, p.r, p.r, 0, 1, DECAL.target, 0, 1, 0.55, 0.16, clamp(p.t / 1.1, 0, 1));
      else fx.set(i, p.x, p.z, p.r * 1.1, p.r * 1.1, 0, 1, DECAL.cement, p.r * 0.2, (p.full * 7.7) % 1, 0, 0, 1);
    }
    for (const b of game.boats.list) {
      // Animals leave no wake.
      if (!b.active || b.v < 0.4 || b.obj.y !== 0) continue;
      const { arch } = b.obj;
      // From the bow to well behind the stern.
      const half = arch.d * 0.5 + 1 + b.v * 1.1;
      const back = half - arch.d * 0.5;
      const sin = Math.sin(b.yaw);
      const cos = Math.cos(b.yaw);
      const i = fx.add(null);
      if (i < 0) break;
      fx.set(i, b.obj.x - sin * back, b.obj.z - cos * back, Math.min(arch.w, 6) * 0.62 + 0.5 + b.v * 0.12, half, sin, cos, DECAL.wake, 0, 0, 0, 0, clamp(b.v / 3, 0, 0.85));
    }
    for (const s of game.ferries.ships) {
      const v = Math.abs(s.v);
      if (!s.obj || v < 0.4) continue;
      const i = fx.add(null);
      if (i < 0) break;
      const { arch, x, z } = s.obj;
      const half = arch.d * 0.5 + 4 + v * 1.6;
      const back = half - arch.d * 0.5 - 1;
      const sin = Math.sin(s.yaw) * s.way;
      const cos = Math.cos(s.yaw) * s.way;
      fx.set(i, x - sin * back, z - cos * back, arch.w * 0.62 + v * 0.3, half, sin, cos, DECAL.wake, 0, 0, 0, 0, clamp(v / 4, 0, 0.85));
    }
    const { ring } = game.field;
    if (ring.phase === 'mark' || ring.phase === 'shoot') {
      const i = wide.add(null);
      if (i >= 0) wide.set(i, ring.x, ring.z, ring.r, ring.r, 0, 1, DECAL.target, 0, 1, 0.45, 0.16, ring.phase === 'mark' ? clamp(ring.t / MARK_TIME, 0, 1) : 0);
    }
    const { balloon, sees } = game.lookout;
    if (balloon.phase === 'watch') {
      // What can be seen from up there. It fills while somebody looks, and stays full once they have the hole.
      const i = wide.add(null);
      const r = Lookout.wide(game.hole.r);
      if (i >= 0) wide.set(i, balloon.x, balloon.z, r, r, 0, 1, DECAL.target, 0, 1, sees ? 0.45 : 0.82, sees ? 0.16 : 0.25, 1 - balloon.eye);
    }
    for (const b of game.inspection.blocks) {
      if (b.phase !== 'mark' && b.phase !== 'rise') continue;
      const i = wide.add(null);
      if (i >= 0) wide.set(i, b.x, b.z, b.half, 0.9, b.ux, b.uz, DECAL.closing, 0, 1, 0.45, 0.16, b.phase === 'mark' ? clamp(b.t / b.notice, 0, 1) : 0);
    }
    const { plug, boat } = game.tender;
    if (boat && (plug.phase === 'aim' || plug.phase === 'swing')) {
      // The way of the plug, in the order in which it comes by.
      const ARC = 9;
      for (let k = 0; k < ARC; k++) {
        const i = wide.add(null);
        if (i < 0) break;
        const a = game.tender.angle(k / (ARC - 1));
        const t = plug.phase === 'aim' ? clamp((plug.t / AIM_TIME) * 1.6 - (0.6 * (ARC - k)) / ARC, 0, 1) : 0;
        wide.set(i, boat.obj.x + Math.sin(a) * plug.chain, boat.obj.z + Math.cos(a) * plug.chain, plug.r, plug.r, 0, 1, DECAL.target, 0, 1, 0.32, 0.26, t);
      }
    }
    if (game.skyNight > 0.2) {
      for (const c of game.traffic.cars) {
        if (!c.active || !c.duty) continue;
        const i = fx.add(null);
        if (i < 0) break;
        fx.set(i, c.obj.x, c.obj.z, 6, 6, 0, 1, DECAL.pulse, 0, 0.3, 0.6, 1, this.reducedMotion ? 0.4 : (game.time % 0.45) / 0.45);
      }
    }
    // By day as well, or the beams of the last night would stay in the air of a new run.
    this.sweep(game);
    const lid = game.crews.lid;
    const load = this.corkMesh.visible ? this.corkMesh : this.lidMesh;
    if (load.visible) this.under(lid.hx, lid.hz, load.scale.x, lid.hy);
    if (this.plugMesh.visible) this.under(plug.x, plug.z, plug.r, 0.05);
    if (lid.phase === 'aim' || lid.phase === 'fall' || lid.phase === 'rest') this.lidMarker(lid);
    const { meteor } = game.occasions;
    if (meteor.phase === 'fall') {
      // Yellow, like everything that is worth the way. Its shadow grows until it is there.
      const i = this.wide.add(null);
      if (i >= 0) this.wide.set(i, meteor.x, meteor.z, meteor.r * 1.7, meteor.r * 1.7, 0, 1, DECAL.target, 0, 1, 0.86, 0.3, 1 - meteor.near);
      this.under(meteor.x, meteor.z, meteor.r * (0.25 + 0.75 * meteor.near), 0);
    }
    const { storm } = game.occasions;
    if (storm.soon > 0) {
      // The same yellow mark, much sooner there.
      const i = this.wide.add(null);
      if (i >= 0) this.wide.set(i, storm.x, storm.z, storm.r * 1.7, storm.r * 1.7, 0, 1, DECAL.target, 0, 1, 0.92, 0.45, 1 - storm.soon);
    }
    if (this.alarm > 0.02) {
      // Searchlights.
      for (let k = 0; k < 3; k++) {
        const i = fx.add(null);
        if (i < 0) break;
        const a = this.reducedMotion ? k * 2.1 : this.clock * (0.5 + k * 0.17) + k * 2.1;
        const far = game.hole.r * (2.4 + 1.1 * Math.sin(this.clock * 0.7 + k * 1.9)) + 5;
        const q = 2.5 + game.hole.r * 0.9;
        fx.set(i, game.hole.x + Math.cos(a) * far, game.hole.z + Math.sin(a) * far, q, q, 0, 1, DECAL.beam, 0, 0, 0, 0, this.alarm * 1.3);
      }
    }
    if (this.flyby.on) this.under(this.flyby.x, this.flyby.z, this.flyby.r, this.flyby.y - this.ground(this.flyby.x, this.flyby.z));
    const { craft, beam, size } = game.ufo;
    if (craft) {
      if (craft.y > 0.4) this.under(craft.x, craft.z, 3.2 * size, craft.y);
      const i = beam > 0.01 ? fx.add(null) : -1;
      if (i >= 0) fx.set(i, craft.x, craft.z, 2.3 * size, 2.3 * size, 0, 1, DECAL.beam, 0, 0, 0, 0, beam);
    }
    if (game.crews.heli.active) {
      const heli = game.crews.heli;
      const i = fx.add(null);
      const r = 2.5 + game.hole.r * 0.5;
      if (i >= 0) fx.set(i, heli.x, heli.z, r, r, 0, 1, DECAL.round, 0, 0, 0, 0, 0.3);
      const j = wide.add(null);
      const q = 3 + game.hole.r * 1.1;
      const bx = game.hole.x;
      const bz = game.hole.z;
      if (j >= 0) wide.set(j, bx, bz, q, q, 0, 1, DECAL.beam, 0, 0, 0, 0, 0.6);
    }
    this.follow(game, dt);
    for (const p of this.pulses) {
      if (p.t >= p.time) continue;
      p.t += dt;
      const i = wide.add(null);
      if (i < 0) break;
      const t = clamp(p.t / p.time, 0, 1);
      this.tint.setHex(p.c);
      wide.set(i, p.x, p.z, p.r * (0.6 + 0.4 * t), p.r * (0.6 + 0.4 * t), 0, 1, DECAL.pulse, 0, this.tint.r, this.tint.g, this.tint.b, t);
    }
    fx.flush();
    wide.flush();

    const mat = this.puffMesh.instanceMatrix.array as Float32Array;
    let live = 0;
    for (let i = 0; i < MAX_PUFFS; i++) {
      const p = this.puffs[i]!;
      const o = i * 16;
      if (p.life <= 0) {
        if (mat[o] !== 0) mat.fill(0, o, o + 16);
        continue;
      }
      live++;
      p.life -= dt;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      const t = clamp(1 - p.life / p.max, 0, 1);
      const s = p.size * lerp(1, p.grow, t) * (1 - t * t * t);
      const c = Math.cos(p.spin + t * 4) * s;
      const q = Math.sin(p.spin + t * 4) * s;
      mat[o] = c;
      mat[o + 1] = 0;
      mat[o + 2] = -q;
      mat[o + 5] = s;
      mat[o + 8] = q;
      mat[o + 10] = c;
      mat[o + 12] = p.x - origin.x;
      mat[o + 13] = p.y;
      mat[o + 14] = p.z - origin.z;
      mat[o + 15] = 1;
    }
    this.puffMesh.visible = live > 0;
    if (live > 0) this.puffMesh.instanceMatrix.needsUpdate = true;
    this.marks(game, dt);
  }

  /** Seconds until the next puff behind the ball, and where the last one was. */
  private readonly tail = { wait: 0, x: 0, z: 0 };

  /** A puck or a baseball is too small to be seen from up here: a ring goes along with it, and something light stays behind. */
  private follow(game: Game, dt: number): void {
    const { ball } = game.match;
    const c = ball ? TRACKED[ball.arch.key] : undefined;
    if (!ball || c === undefined) return;
    const i = this.fx.add(null);
    const r = clamp(this.dist * 0.017, 0.55, 1.3);
    this.tint.setHex(c);
    if (i >= 0) this.fx.set(i, ball.x, ball.z, r, r, 0, 1, DECAL.pulse, 0, this.tint.r, this.tint.g, this.tint.b, 0);
    const { tail } = this;
    const way = Math.hypot(ball.x - tail.x, ball.z - tail.z);
    if ((tail.wait -= dt) > 0 || way < 0.25) return;
    [tail.wait, tail.x, tail.z] = [0.035, ball.x, ball.z];
    // Not after a jump, nor when it hardly moves.
    if (this.reducedMotion || way > 3 || way < 0.35) return;
    this.puff(ball.x, ball.y + 0.12, ball.z, r * 0.2, ball.arch.key === 'puck' ? 0xa9d4ea : 0xfdf6e3, 0, 0.1, 0, 0.38, 0, 0.4);
  }

  /** The soft patch under something round in the air: wide and faint up there, small and sharp just above the ground. */
  private under(x: number, z: number, r: number, height: number): void {
    const i = this.fx.add(null);
    const up = Math.max(0, height) / r;
    if (i >= 0) this.fx.set(i, x, z, r, r, 0, 1, DECAL.shadow, 0.25 + r * Math.min(1.6, 0.12 + up * 0.22), 1, 0, 0, 0.5 / (1 + up * 0.45));
  }

  private lidMarker(lid: Lid): void {
    const rest = lid.phase === 'rest';
    const i = (rest ? this.fx : this.wide).add(null);
    if (i < 0) return;
    // Red and closing in: get out. Yellow and running out: come and get it.
    if (rest) this.fx.set(i, lid.hx, lid.hz, lid.r * 1.25, lid.r * 1.25, 0, 1, DECAL.target, 0, 1, 0.86, 0.3, clamp(lid.t / LID_REST, 0, 1));
    else this.wide.set(i, lid.x, lid.z, lid.r, lid.r, 0, 1, DECAL.target, 0, 1, 0.32, 0.26, lid.phase === 'aim' ? clamp(lid.t / LID_AIM, 0, 1) : 0);
  }

  /** Chooses which nearby objects deserve a sign, then keeps the signs on them. */
  private marks(game: Game, dt: number): void {
    this.markMesh.visible = this.marksOn && !game.over && !this.tour;
    if (!this.markMesh.visible) return;
    const h = game.hole;
    const MAX = 12;
    this.markWait -= dt;
    if (this.markWait <= 0) {
      this.markWait = 0.25;
      this.marked.length = 0;
      this.markScore.length = 0;
      const reach = h.r * 2.6 + 6;
      const consider = (o: Obj): void => {
        // The signs are for what feeds the hole.
        if (o.keepsake) return;
        // What is left of a ship, once the water is over its decks.
        if (o.whole && o.y + o.arch.h * o.sy * 0.7 < 0) return;
        const ratio = o.need / (h.r * game.bite);
        if (ratio < 0.5 || ratio > 1.7) return;
        const [x, z] = above(o, h.x, h.z);
        const d = Math.hypot(x - h.x, z - h.z) - Math.min(o.reach, (o.arch.w * o.sx) / 2 + 6);
        if (d > reach) return;
        const score = (ratio <= 1 ? 1.2 : 0.7) - d / reach;
        // One mark for all that is left of something that broke.
        const twin = o.whole ? this.marked.findIndex((q) => q.whole === o.whole) : -1;
        if (twin >= 0) {
          if (this.markScore[twin]! >= score) return;
          this.markScore.splice(twin, 1);
          this.marked.splice(twin, 1);
        }
        let at = this.markScore.length;
        while (at > 0 && this.markScore[at - 1]! < score) at--;
        if (at >= MAX) return;
        this.markScore.splice(at, 0, score);
        this.marked.splice(at, 0, o);
        if (this.marked.length > MAX) {
          this.marked.pop();
          this.markScore.pop();
        }
      };
      const cx = Math.floor(h.x / CH);
      const cz = Math.floor(h.z / CH);
      for (let i = cx - 1; i <= cx + 1; i++) {
        for (let j = cz - 1; j <= cz + 1; j++) {
          const c = game.world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
          if (c) for (const o of c.objs) if (o && !o.base && o.arch !== ARCH.containership) consider(o);
        }
      }
      for (const c of game.traffic.cars) {
        if (c.active) consider(c.obj);
        if (c.active && c.tow) consider(c.tow.obj);
      }
      for (const b of game.boats.list) if (b.active && b.up) consider(b.obj);
      for (const f of game.ferries.ships) if (f.obj) consider(f.obj);
      if (game.field.rover.obj) consider(game.field.rover.obj);
      for (const t of game.trains.list) if (t.active) for (const o of t.loads) consider(o);
      for (const o of game.world.strays) consider(o);
      for (const o of game.world.liners) consider(o);
    }
    const a = this.markAttr.array as Float32Array;
    const s = this.markSort.array as Float32Array;
    let n = 0;
    const size = this.dist * 0.011;
    for (const o of this.marked) {
      if (o.state === State.Gone || o.state === State.Loose) continue;
      const bob = this.reducedMotion ? 0 : Math.sin(this.clock * 4 + n) * size * 0.25;
      const [x, z] = above(o, h.x, h.z);
      a[n * 4] = x - origin.x;
      a[n * 4 + 1] = this.ground(x, z) + Math.min(o.y + o.arch.h * o.sy, h.r * 2 + 6) + size * 1.8 + bob;
      a[n * 4 + 2] = z - origin.z;
      a[n * 4 + 3] = size;
      s[n] = o.need <= h.r * game.bite ? 0 : 1;
      n++;
    }
    this.markGeo.instanceCount = n;
    this.markAttr.needsUpdate = true;
    this.markSort.needsUpdate = true;
  }

  stats(): { calls: number; triangles: number; geometries: number; textures: number; programs: number } {
    const i = this.renderer.info;
    return { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? 0 };
  }
}
