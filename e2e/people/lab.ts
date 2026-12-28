/**
 * Test page for the people: a sheet of many of them, a sheet of what they can do, a street, and
 * the real city with the new figures in it. Served by the development server only and never part
 * of the build. `people.spec.ts` drives it to make pictures and the clip, step by step.
 */
import { BufferAttribute, DirectionalLight, Group, Light, Mesh,PerspectiveCamera, PlaneGeometry, Vector3 } from 'three';
import { LOOKS } from '../../src/looks';
import { TAU } from '../../src/core/math';
import { hash, hash01 } from '../../src/core/rng';
import { Game } from '../../src/sim/game';
import type { Obj } from '../../src/sim/world';
import type { Season } from '../../src/sim/seasons';
import { Crowd, loose, type Person } from '../../src/render/figures';
import { rest } from '../../src/render/folk';
import type { ClipName } from '../../src/render/gait';
import { buildModel } from '../../src/render/geometry';
import { DECAL, cityMaterial, decalMaterial, groundMaterial, shared } from '../../src/render/materials';
import { LEVELS } from '../../src/render/quality';
import { Decals, origin } from '../../src/render/stage';
import { DYE, type Wear } from '../../src/render/tailor';
import { View } from '../../src/render/view';
import { cap, dress, dressApart, type Cover, type Look, type Mane } from '../../src/render/wardrobe';
import { ROLES, type Aid, type Role } from '../../src/sim/folk';
import { SNACKS, isFood, sellerNear } from '../../src/sim/food';
import { CH } from '../../src/sim/terrain';
import { World } from '../../src/sim/world';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const level = LEVELS.find((l) => l.name === (params.get('level') ?? 'high'))!;
const view = new View(canvas, level);
view.setLook(LOOKS[0]!);
view.marksOn = false;
view.resize(canvas.clientWidth, canvas.clientHeight);

const newGame = (seed: number, x?: number, z?: number, mass?: number): Game => {
  view.stage.clear();
  const g = new Game({ seed, stage: view.stage, relaxed: true, density: 1, season: (params.get('season') as Season | null) ?? 'summer', ...(x === undefined ? {} : { x }), ...(z === undefined ? {} : { z }), ...(mass === undefined ? {} : { mass }) });
  g.time = Number(params.get('clock') ?? 30);
  g.world.hour = g.dayPhase;
  view.reset(g);
  g.prepare();
  return g;
};

type Act = (p: Person, dt: number, t: number) => void;

/** A paved place in the light of the game, with a camera of its own. */
class Studio {
  readonly crowd = new Crowd();
  readonly camera = new PerspectiveCamera(20, 1, 1, 400);
  private readonly shadows = new Decals(512, decalMaterial());
  private readonly acts: { p: Person; act: Act }[] = [];
  readonly target = new Vector3();
  private time = 0;

  constructor() {
    // One frame of the game sets the light, then only the light stays.
    const g = newGame(7);
    view.render(g, 0);
    for (const o of view.scene.children) if (!(o instanceof Light)) o.visible = false;
    shared.uHole.value.set(1e5, 1e5, 0.01, 0.01);
    shared.uLift.value = 0;
    const plane = new PlaneGeometry(160, 160).rotateX(-Math.PI / 2);
    const n = plane.getAttribute('position').count;
    // The last number is the layer: the lowest one.
    plane.setAttribute('color', new BufferAttribute(new Float32Array(n * 4).map((_, i) => [0.72, 0.62, 0.5, 0][i % 4]!), 4));
    plane.setAttribute('aKind', new BufferAttribute(new Float32Array(n).fill(4), 1));
    const floor = new Mesh(plane, groundMaterial());
    floor.receiveShadow = true;
    const group = new Group();
    group.add(floor, this.shadows.mesh, this.crowd.group);
    view.scene.add(group);
  }

  look(x: number, z: number, y: number, dist: number, pitch: number, fov: number, yaw = 0): void {
    const c = this.camera;
    c.fov = fov;
    c.aspect = canvas.clientWidth / canvas.clientHeight;
    c.position.set(x + Math.sin(yaw) * Math.cos(pitch) * dist, y + Math.sin(pitch) * dist, z + Math.cos(yaw) * Math.cos(pitch) * dist);
    c.lookAt(x, y, z);
    c.near = dist * 0.3;
    c.far = dist * 4;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.target.set(x, y, z);
    shared.uEye.value.copy(c.position);
    const fog = view.scene.fog as unknown as { near: number; far: number };
    fog.near = dist * 2;
    fog.far = dist * 6;
    // A tight shadow around what is in the picture.
    const reach = Math.tan((fov * Math.PI) / 360) * dist * Math.max(1, c.aspect) * 1.5 + 2;
    for (const o of view.scene.children) {
      if (!(o instanceof DirectionalLight)) continue;
      const s = o.shadow.camera;
      s.left = s.bottom = -reach;
      s.right = s.top = reach;
      s.near = 1;
      s.far = reach * 4;
      s.updateProjectionMatrix();
      o.shadow.normalBias = 0.02;
      o.target.position.set(x, 0, z);
      o.position.copy(shared.uSun.value).multiplyScalar(reach * 2).add(o.target.position);
      o.target.updateMatrixWorld();
    }
  }

  add(look: Look, x: number, z: number, yaw: number, act: Act, item: Wear['item'] | null = null): Person {
    const p = this.crowd.add(look);
    p.x = x;
    p.z = z;
    p.setYaw(yaw);
    p.hold(item);
    this.acts.push({ p, act });
    return p;
  }

  prop(key: 'bench' | 'table' | 'boxes', x: number, z: number, yaw = 0): void {
    const m = new Mesh(buildModel(key).geometry, cityMaterial());
    m.position.set(x, 0, z);
    m.rotation.y = yaw;
    m.castShadow = m.receiveShadow = true;
    view.scene.add(m);
  }

  step(dt: number): void {
    this.time += dt;
    for (const { p, act } of this.acts) act(p, dt, this.time);
  }

  draw(): void {
    const { crowd, shadows, camera } = this;
    crowd.flush(camera, (canvas.clientHeight * view.renderer.getPixelRatio()) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
    shadows.reset();
    const blot = (x: number, z: number, r: number): void => {
      const i = shadows.add(null);
      if (i >= 0) shadows.set(i, x, z, r, r, 0, 1, DECAL.round, 0.3, 0, 0, 0, 0.42);
    };
    for (const p of crowd.people) blot(p.x, p.z, (p.look.aid === 'wheelchair' ? 0.45 : 0.27) * p.look.size);
    shadows.flush();
    origin.x = origin.z = 0;
    view.renderer.render(view.scene, camera);
  }
}

// What figures do in the studio

const still = (clip: ClipName, gesture: ClipName = 'none'): Act => (p, dt) => {
  p.motion.play(clip, gesture);
  p.step(dt, 0);
};

/** Walks straight on. */
const onwards = (yaw: number, speed: number, clip: ClipName, gesture: ClipName = 'none'): Act => (p, dt, t) => {
  const v = speed * p.look.size;
  p.x += Math.sin(yaw) * v * dt;
  p.z += Math.cos(yaw) * v * dt;
  p.setYaw(yaw);
  p.lookX = 0.5 * Math.sin(t * 0.9 + p.look.seed) * Math.max(0, Math.sin(t * 0.5 + p.look.seed * 2));
  p.motion.play(clip, gesture);
  p.step(dt, v * dt);
};

/** Walks on the spot, for the sheet. */
const treadmill = (speed: number, clip: ClipName, gesture: ClipName = 'none'): Act => (p, dt) => {
  p.motion.play(clip, gesture);
  p.step(dt, speed * dt);
};

/** Falls, sits there for a while and gets up again, over and over. */
const clumsy = (from = 0): Act => {
  let clock = from;
  return (p, dt) => {
    clock += dt;
    const t = clock % 7;
    p.motion.play(t < 0.6 ? 'stand' : t < 2.4 ? 'fall' : t < 4.4 ? 'floor' : t < 6 ? 'rise' : 'stand');
    p.step(dt, 0);
  };
};

/** Trips every now and then. */
const tripping = (yaw: number, speed: number, at: number): Act => {
  let way = 0;
  return (p, dt) => {
    const v = speed * p.look.size;
    way += v * dt;
    const k = way > at && way < at + 1.4 * p.look.size;
    p.x += Math.sin(yaw) * v * dt;
    p.z += Math.cos(yaw) * v * dt;
    p.setYaw(yaw);
    p.motion.play(k ? 'trip' : 'walk');
    p.step(dt, v * dt);
  };
};

const YAW = 0;

function sheet(): Studio {
  const s = new Studio();
  const rows: [Role | undefined, Aid, number][][] = [
    Array.from({ length: 11 }, (_, k) => ['casual', 'none', 100 + k] as [Role, Aid, number]),
    ROLES.slice(1, 12).map((r, k) => [r, 'none', 230 + k * 3] as [Role, Aid, number]),
    (['smart', 'shopper', 'tourist', 'pupil', 'pupil', 'pupil', 'office', 'office', 'cleaner', 'courier', 'nurse'] as const).map((r, k) => [r, 'none', 410 + k] as [Role, Aid, number]),
    (['wheelchair', 'stick', 'pram', 'dog', 'stick', 'wheelchair', 'dog', 'pram', 'stick', 'dog'] as const).map((a, k) => ['casual', a, 520 + k] as [Role, Aid, number]),
    (['builder', 'farmer', 'fisher', 'police', 'nurse', 'sport', 'smart', 'shopper', 'tourist', 'casual', 'casual'] as const).map((r, k) => [r, 'none', 640 + k] as [Role, Aid, number]),
  ];
  const seen: Look[] = [];
  rows.forEach((row, j) => {
    row.forEach(([role, aid, seed], k) => {
      const look = dressApart(hash(seed, 3), seen, role, aid);
      seen.push(look);
      const x = (k - (row.length - 1) / 2) * (row.length === 10 ? 1.42 : 1.28) + (aid === 'dog' ? 0.3 : 0);
      const z = (j - 2) * 3.9 +(aid === 'pram' || aid === 'dog' ? -0.3 : 0);
      const walks = (k + j) % 3 === 0;
      const yaw = YAW + (hash01(seed, 9) - 0.5) * 0.9 + (aid === 'none' ? 0 : 0.5);
      const v = 1.3 * look.size;
      const act = aid === 'wheelchair' ? treadmill(v, 'wheel') : aid === 'pram' ? treadmill(v, 'walk', 'push') : aid === 'dog' ? treadmill(v, 'walk', 'leash') : aid === 'stick' ? treadmill(0.6, 'hobble') : walks ? treadmill(v, look.gait) : still('stand', (['none', 'akimbo', 'none', 'folded', 'none'] as const)[k % 5]);
      s.add(look, x, z, yaw, act, aid === 'stick' ? 'stick' : null);
    });
  });
  s.look(0, 0.1, 0.75, 70, 0.5, 9.4);
  for (let k = 0; k < 90; k++) s.step(1 / 30);
  return s;
}

const DOING: [string, Role, Aid, ClipName, ClipName, Wear['item'] | null, number][] = [
  ['walk', 'casual', 'none', 'walk', 'none', null, 1.35],
  ['stroll, ice cream', 'tourist', 'none', 'stroll', 'lick', 'icecream', 1],
  ['in a hurry', 'office', 'none', 'brisk', 'carry', 'briefcase', 1.8],
  ['old', 'casual', 'stick', 'hobble', 'none', 'stick', 0.6],
  ['laden', 'shopper', 'none', 'laden', 'carry2', 'bag', 1.1],
  ['child', 'pupil', 'none', 'skip', 'none', null, 1.7],
  ['jog', 'sport', 'none', 'jog', 'none', null, 3],
  ['flee', 'casual', 'none', 'flee', 'none', null, 5],
  ['panic', 'tourist', 'none', 'flee', 'panic', null, 5],
  ['talk', 'smart', 'none', 'stand', 'talk', null, 0],
  ['text', 'casual', 'none', 'stand', 'text', 'phone', 0],
  ['call', 'office', 'none', 'stroll', 'call', 'phone', 1.1],
  ['film', 'casual', 'none', 'stand', 'film', 'phone', 0],
  ['camera', 'tourist', 'none', 'stand', 'photo', 'camera', 0],
  ['point', 'casual', 'none', 'stand', 'point', null, 0],
  ['step back', 'smart', 'none', 'back', 'none', null, 0.9],
  ['shock', 'shopper', 'none', 'stand', 'shock', null, 0],
  ['wave', 'casual', 'none', 'stand', 'wave', null, 0],
  ['coffee', 'office', 'none', 'walk', 'sip', 'coffee', 1.3],
  ['newspaper', 'casual', 'none', 'stand', 'read', 'newspaper', 0],
  ['umbrella', 'smart', 'none', 'walk', 'brolly', 'umbrella', 1.3],
  ['suitcase', 'tourist', 'none', 'walk', 'trolley', 'suitcase', 1.3],
  ['flowers', 'smart', 'none', 'walk', 'bouquet', 'flowers', 1.3],
  ['balloon', 'pupil', 'none', 'stand', 'balloon', 'balloon', 0],
  ['deliver', 'courier', 'none', 'brisk', 'parcel', 'parcel', 1.6],
  ['sweep', 'cleaner', 'none', 'sweep', 'none', 'broom', 0],
  ['hammer', 'builder', 'none', 'stand', 'knock', 'hammer', 0],
  ['field work', 'farmer', 'none', 'dig', 'none', 'hoe', 0],
  ['fish', 'fisher', 'none', 'stand', 'cast', 'rod', 0],
  ['dance', 'casual', 'none', 'dance', 'none', null, 0],
  ['sit', 'casual', 'none', 'sit', 'none', null, 0],
  ['wheelchair', 'casual', 'wheelchair', 'wheel', 'none', null, 1.2],
  ['pram', 'shopper', 'pram', 'walk', 'push', null, 1.3],
  ['dog', 'casual', 'dog', 'walk', 'leash', null, 1.3],
  ['stumble', 'casual', 'none', 'trip', 'none', null, 1.4],
  ['fall', 'smart', 'none', 'fall', 'none', null, 0],
  ['sit there', 'office', 'none', 'floor', 'none', null, 0],
  ['get up', 'casual', 'none', 'rise', 'none', null, 0],
];

const COLUMNS = 8;
function doing(): Studio {
  const s = new Studio();
  const spots: [string, number, number][] = [];
  const seen: Look[] = [];
  const last = Math.ceil(DOING.length / COLUMNS);
  DOING.forEach(([name, role, aid, clip, gesture, item, speed], i) => {
    const x = ((i % COLUMNS) - (COLUMNS - 1) / 2) * 2.15;
    const z = (Math.floor(i / COLUMNS) - (last - 1) / 2) * 4.9;
    let look = dressApart(hash(i, 91), seen, role, aid);
    // Half of a pair that is too small to show what it does.
    for (let k = 1; look.age === 'child' && role !== 'pupil'; k++) look = dress(hash(i, 91 + k), role, aid);
    seen.push(look);
    // In the middle of it: these run only once.
    const at = ({ trip: 0.5, fall: 0.5, rise: 0.45 } as Record<string, number>)[clip];
    let run = 0;
    const act: Act = (p, dt) => {
      p.motion.play(clip, gesture);
      if (at !== undefined && run > at * 1.5) return;
      run += dt;
      p.step(dt, clip === 'trip' ? dt : speed * dt);
    };
    const p = s.add(look, x, z, ({ sit: 0.5, film: 0.5, text: 0.4 } as Record<string, number>)[name] ?? 0.65, act, item);
    if (gesture === 'carry2') p.hold('bag', true);
    if (clip === 'sit') s.prop('bench', x - 0.05, z - 0.12, 0.5);
    spots.push([name, x, z + 0.95]);
  });
  s.look(0, 0.3, 0.75, 70, 0.55, 13.2);
  for (let k = 0; k < 100; k++) s.step(1 / 30);
  for (const [name, x, z] of spots) {
    const v = new Vector3(x, 0, z).project(s.camera);
    const b = document.createElement('b');
    b.textContent = name;
    b.style.left = `${((v.x + 1) / 2) * canvas.clientWidth}px`;
    b.style.top = `${((1 - v.y) / 2) * canvas.clientHeight}px`;
    document.body.append(b);
  }
  return s;
}

/** People on their way, close to the camera. */
function street(): Studio {
  const s = new Studio();
  const seen: Look[] = [];
  const who = (seed: number, role: Role, aid: Aid = 'none', grown = true): Look => {
    let look = dressApart(hash(seed, 5), seen, role, aid);
    for (let k = 1; grown && look.age === 'child'; k++) look = dress(hash(seed, 5 + k), role, aid);
    seen.push(look);
    return look;
  };
  const E = TAU / 4;
  const W = -E;
  // In lanes, so that nobody walks through anybody.
  s.add(who(1, 'shopper'), -4, 2, E, onwards(E, 1.35, 'walk', 'carry'), 'bag');
  s.add(who(10, 'pupil', 'none', false), -7, 1.8, E, onwards(E, 1.9, 'skip'));
  s.add(who(11, 'pupil', 'none', false), -7.7, 2.2, E, onwards(E, 1.9, 'skip', 'balloon'), 'balloon');
  s.add(who(3, 'casual', 'stick'), 1.8, 0.9, W, onwards(W, 0.62, 'hobble'), 'stick');
  s.add(who(2, 'office'), 4.6, -0.2, W, onwards(W, 1.75, 'brisk', 'carry'), 'briefcase');
  s.add(who(12, 'smart'), 1, -0.2, W, onwards(W, 1.3, 'walk', 'brolly'), 'umbrella');
  s.add(who(6, 'tourist'), -1.2, -1.4, E, onwards(E, 1.15, 'stroll', 'lick'), 'icecream');
  s.add(who(4, 'casual', 'dog'), -4.8, -1.4, E, onwards(E, 1.3, 'walk', 'leash'));
  s.add(who(5, 'sport'), 9, -2.7, W, onwards(W, 3.1, 'jog'));
  s.add(who(14, 'tourist'), -5.2, -3.9, E, onwards(E, 1.3, 'walk', 'trolley'), 'suitcase');
  s.add(who(8, 'casual', 'wheelchair'), 2.2, -5.1, W, onwards(W, 1.25, 'wheel'));
  s.add(who(13, 'casual'), 5.2, -5.1, W, tripping(W, 1.5, 2.6));
  s.add(who(9, 'smart', 'pram'), -4.5, -6.4, E, onwards(E, 1.25, 'walk', 'push'));
  s.look(0, -1.9, 0.7, 26, 0.5, 18.5, 0.35);
  for (let k = 0; k < 20; k++) s.step(1 / 30);
  return s;
}

/** People who stay where they are and do something. */
function square(): Studio {
  const s = new Studio();
  const seen: Look[] = [];
  const who = (seed: number, role: Role, aid: Aid = 'none', grown = true): Look => {
    let look = dressApart(hash(seed, 17), seen, role, aid);
    for (let k = 1; grown && look.age === 'child'; k++) look = dress(hash(seed, 17 + k), role, aid);
    seen.push(look);
    return look;
  };
  s.add(who(1, 'smart'), -1.7, 1.3, 1.35, still('stand', 'talk'));
  s.add(who(2, 'office'), -0.7, 1.5, -1.45, still('stand', 'chat'));
  s.add(who(3, 'casual'), -1.15, 0.6, 0.15, still('stand', 'akimbo'));
  s.add(who(4, 'cleaner'), 1.5, 1.3, -0.5, still('sweep'), 'broom');
  s.prop('bench', -1.3, -1.9, 0.25);
  s.add(who(5, 'casual'), -1.68, -1.78, 0.25, still('sit', 'read'), 'newspaper');
  s.add(who(6, 'tourist'), -0.85, -1.98, 0.25, still('sit', 'lick'), 'icecream');
  s.add(who(7, 'tourist'), 0.75, -1.1, 0.6, still('stand', 'photo'), 'camera');
  s.add(who(8, 'casual'), 1.95, -1.3, -0.35, still('stand', 'call'), 'phone');
  s.add(who(9, 'pupil', 'none', false), 0.35, 0.2, 0.1, still('dance'));
  s.add(who(10, 'smart'), 0.75, -3.6, 0.15, still('stand', 'wave'));
  s.add(who(11, 'builder'), 2.2, -3.4, -0.9, still('stand', 'knock'), 'hammer');
  s.prop('boxes', 1.85, -3.1, 0.3);
  s.add(who(12, 'casual'), -1.0, -4.2, 0.4, clumsy(0.2));
  s.add(who(13, 'fisher'), -2.6, -3.9, 0.5, still('stand', 'cast'), 'rod');
  s.look(0, -1, 0.65, 26, 0.55, 17.5, 0.08);
  for (let k = 0; k < 20; k++) s.step(1 / 30);
  return s;
}

/** Every movement from the side, in twelve moments. */
function phases(): Studio {
  const s = new Studio();
  const all: ClipName[] = (params.get('clips')?.split(',') as ClipName[] | undefined) ?? ['walk', 'brisk', 'shuffle', 'jog', 'flee', 'trip', 'fall', 'rise'];
  all.forEach((clip, j) => {
    for (let k = 0; k < 12; k++) {
      const p = s.add(dress(Number(params.get('who') ?? 3) + j, 'casual'), (k - 5.5) * 1.15, (j - (all.length - 1) / 2) * 2.7, TAU / 4, () => undefined);
      Object.assign(p.motion as unknown as { now: { t: number } }, { now: { clip, gesture: 'none', t: k / (clip === 'fall' || clip === 'rise' || clip === 'trip' ? 11 : 12), g: 0 } });
      p.step(0, 0);
    }
  });
  s.look(0, 0, 0.8, 80, 0.28, 8.6);
  return s;
}

/** Both levels of detail next to each other, as large as they are where one takes over from the other. */
function levels(): { step(dt: number): void; draw(): void } {
  const s = new Studio();
  const seen: Look[] = [];
  for (let k = 0; k < 40; k++) {
    const look = dressApart(hash(k, 77), seen);
    seen.push(look);
    const x = ((k % 10) - 4.5) * 1.6;
    s.add(look, x, (Math.floor(k / 10) - 1.5) * 2.6, k * 0.7, k % 2 ? treadmill(1.3, look.gait) : still('stand', k % 4 ? 'talk' : 'none'));
  }
  s.crowd.force = params.get('force') === 'far' ? 'far' : 'near';
  // The angle of the game, and exactly as many pixels per metre as where the change happens.
  const wanted = Number(params.get('size') ?? 26);
  const fov = 30;
  const dist = (canvas.clientHeight * view.renderer.getPixelRatio()) / (2 * Math.tan((fov * Math.PI) / 360)) / wanted;
  s.look(0, 0, 0.6, dist, 1, fov);
  for (let k = 0; k < 40; k++) s.step(1 / 30);
  return s;
}

/** A mixed crowd, close enough to see faces and hair. In winter they dress for the cold. */
function crowd(): Studio {
  const s = new Studio();
  const seen: Look[] = [];
  const climate = params.get('season') === 'winter' ? 'cold' : 'mild';
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 9; i++) {
      const k = j * 9 + i;
      const role = ROLES[hash(k, 5) % ROLES.length]!;
      const look = dressApart(hash(k, 301), seen, role, k === 29 ? 'wheelchair' : 'none', climate);
      seen.push(look);
      s.add(look, (i - 4 + (j % 2) * 0.5) * 0.82, (j - 1.5) * 1.5, (hash01(k, 3) - 0.5) * 0.7, look.aid === 'wheelchair' ? still('roll') : still('stand', (['none', 'talk', 'none', 'folded', 'akimbo'] as const)[k % 5]));
    }
  }
  s.look(0, 0.1, 1.0, 40, 0.42, 11);
  for (let k = 0; k < 40; k++) s.step(1 / 30);
  return s;
}

/** Somebody in plain clothes with nothing on or in their hands, to show one thing at a time. */
function bare(seed: number, more: Partial<Look>): Look {
  const look = dress(seed, 'casual', 'none', 'adult');
  const dyes = [...look.dyes];
  return { ...look, dyes, size: 1, girth: 1, wide: 1, head: 1.04, hair: 'crop', under: null, mane: 'crop', cover: null, face: null, skirt: null, load: null, gait: 'walk', ...more };
}

/** Puts a row of names under the figures. */
function names(s: Studio, spots: readonly [string, number, number, number][]): void {
  s.draw();
  for (const [name, x, y, z] of spots) {
    const v = new Vector3(x, y, z).project(s.camera);
    const b = document.createElement('b');
    b.textContent = name;
    b.style.left = `${((v.x + 1) / 2) * canvas.clientWidth}px`;
    b.style.top = `${((1 - v.y) / 2) * canvas.clientHeight}px`;
    document.body.append(b);
  }
}

/**
 * Figures in rows like on steps, all seen from the same side. With rows closer than a person is
 * tall, those in front hide all but head and shoulders of those behind.
 */
function grid(looks: readonly [string, Look][], columns: number, dx: number, dy: number, fov: number, yaw = 0.35, label = 1.05): Studio {
  const s = new Studio();
  const spots: [string, number, number, number][] = [];
  const rows = Math.ceil(looks.length / columns);
  looks.forEach(([name, look], i) => {
    const row = Math.floor(i / columns);
    const x = ((i % columns) - (columns - 1) / 2) * dx;
    const y = (rows - 1 - row) * dy;
    const z = (row - (rows - 1) / 2) * 0.7;
    const p = s.add(look, x, z, yaw, still('stand'));
    p.y = p.ground = y;
    spots.push([name, x, y + label, z + 0.3]);
  });
  s.look(0, 0, ((rows - 1) * dy + 2.1) / 2, 60, 0.08, fov);
  for (let k = 0; k < 20; k++) s.step(1 / 30);
  names(s, spots);
  return s;
}

/** One kind of hair, with or without something over it. Tight hair is mostly dark, as in the city. */
function topped(i: number, mane: Mane | null, cover: Cover | null, hat: Wear['hair'] | null): Look {
  const look = bare(i, { mane, cover });
  cap(look, hat);
  look.dyes[DYE.skin] = `skin${[1, 3, 5, 7, 2, 4, 6, 8, 0][i % 9]!}` as 'skin0';
  look.dyes[DYE.hair] = mane && TIGHT.includes(mane) ? (['black', 'coffee', 'black', 'brown'] as const)[i % 4]! : (['black', 'brown', 'ginger', 'coffee', 'blond'] as const)[i % 5]!;
  look.dyes[DYE.hat] = (['red', 'sea', 'mustard', 'lilac', 'cream'] as const)[i % 5]!;
  look.dyes[DYE.skirt] = (['lilac', 'cream', 'sage', 'rose'] as const)[i % 4]!;
  return look;
}
const TIGHT: readonly Mane[] = ['coils', 'afro', 'puffs', 'locs', 'braids', 'cornrows', 'plaits'];

/** Every hair style and every covering, in every tone of skin in turn. */
function hairSheet(): Studio {
  const manes: Mane[] = ['crop', 'buzz', 'quiff', 'bob', 'long', 'tail', 'bun', 'curls', 'curlsLong', 'coils', 'afro', 'puffs', 'locs', 'braids', 'cornrows', 'plaits', 'crown'];
  const looks: [string, Look][] = manes.map((mane, i) => [mane, topped(i, mane, null, null)]);
  for (const [k, cover] of (['scarf', 'wrap', 'turban', 'kippah'] as const).entries()) looks.push([cover, topped(17 + k, 'crop', cover, null)]);
  // `only=afro,locs` shows just those, from closer and from three sides.
  const only = params.get('only')?.split(',');
  if (!only) return grid(looks, 7, 0.86, 0.95, 6.3);
  const some = looks.filter(([name]) => only.includes(name));
  const s = new Studio();
  some.forEach(([, look], i) => {
    [0.05, 0.9, 2.6].forEach((yaw, row) => {
      const p = s.add(look, (i - (some.length - 1) / 2) * 0.62, row * 0.6 - 0.6, yaw, still('stand'));
      p.y = p.ground = (2 - row) * 0.72;
    });
  });
  s.look(0, 0, 2.3, 60, 0.12, 2.9);
  for (let k = 0; k < 20; k++) s.step(1 / 30);
  return s;
}

/** Every kind of hair below every kind of hat. `yaw=2.6` shows them from behind. */
function hats(): Studio {
  const manes: (Mane | null)[] = ['crop', 'bob', 'long', 'tail', 'bun', 'curls', 'curlsLong', 'coils', 'afro', 'puffs', 'locs', 'braids', 'cornrows', 'plaits', null];
  const rows: [Wear['hair'] | null, Cover | null][] = [['cap', null], ['beanie', null], ['helmet', null], ['peaked', null], ['bucket', null], ['straw', null], ['beret', null], [null, 'wrap'], [null, 'kippah']];
  const some = params.get('rows')?.split(',').map(Number) ?? rows.map((_, i) => i);
  const looks: [string, Look][] = some.flatMap((j) => manes.map((mane, i): [string, Look] => [`${mane ?? 'none'}`, topped(i + j, mane, rows[j]![1], rows[j]![0])]));
  return grid(looks, manes.length, 0.62, 0.62, Number(params.get('fov') ?? 6), Number(params.get('yaw') ?? 0.5), 0.98);
}

/** Every food: in the hand and waiting, at the mouth, and in front of them as it lies when dropped. */
function food(): Studio {
  const s = new Studio();
  const spots: [string, number, number, number][] = [];
  const seen: Look[] = [];
  const all = [...SNACKS, 'icecream'] as const;
  all.forEach((item, i) => {
    const x = ((i % 5) - 2) * 2.6;
    const z = (Math.floor(i / 5) - 1) * 4.6;
    let look = dressApart(hash(i, 57), seen, 'casual', 'none');
    for (let k = 1; look.age === 'child'; k++) look = dress(hash(i, 57 + k), 'casual', 'none');
    seen.push(look);
    const both = item === 'pizzabox';
    const gesture: ClipName = both ? 'parcel' : item === 'icecream' ? 'lick' : 'bite';
    s.add(look, x - 0.55, z, 0.55, still('stand', both ? 'parcel' : 'snack'), item);
    // The second one is caught with the food at the mouth.
    const until = (0.71 - hash01(look.seed, 4) * 0.3) * (item === 'icecream' ? 3.2 : 4.5);
    let run = 0;
    s.add(look, x + 0.45, z, 0.55, (p, dt) => {
      p.motion.play('stand', gesture);
      if (run > until) return;
      run += dt;
      p.step(dt, 0);
    }, item);
    if (item !== 'icecream') {
      const thing = loose(item, look.dyes[DYE.item]!);
      const { turn, at } = rest(item);
      [thing.qx, thing.qy, thing.qz, thing.qw] = turn;
      [thing.x, thing.y, thing.z] = [x + at[0], at[1], z + 1.1 + at[2]];
      thing.upright = false;
      s.crowd.things.push(thing);
    }
    spots.push([item, x, 0, z + 1.65]);
  });
  s.look(0, 0.3, 0.3, 70, 0.62, Number(params.get('fov') ?? 10.8));
  for (let k = 0; k < 150; k++) s.step(1 / 30);
  names(s, spots);
  return s;
}

/** A place in the city with several counters and tables close together, the closest to the middle. */
function counters(seed: number): [number, number] {
  const { cutter } = new World(seed);
  let best: [number, number] = [0, 0];
  let most = 0;
  for (let i = -5; i <= 5; i++) {
    for (let j = -5; j <= 5; j++) {
      const { items } = cutter.cut(i, j);
      for (const it of items) {
        if (!sellerNear([[it]], it.x, it.z)) continue;
        const n = items.filter((q) => sellerNear([[q]], q.x, q.z) && Math.hypot(q.x - it.x, q.z - it.z) < 14).length - Math.hypot(it.x, it.z) / CH / 4;
        if (n > most) {
          most = n;
          // The hole stays that far away, or everybody would run and drop what they eat.
          best = [it.x, it.z + 8];
        }
      }
    }
  }
  return best;
}

/** What people in wheelchairs do. */
function wheels(): Studio {
  const list: [string, Role, ClipName, ClipName, Wear['item'] | null, number, number][] = [
    ['by hand', 'casual', 'wheel', 'none', null, 1.3, 0.6],
    ['sport', 'sport', 'wheel', 'none', null, 2.6, 0.6],
    ['deliver', 'courier', 'roll', 'parcel', 'parcel', 1.3, 0.6],
    ['talk', 'police', 'roll', 'talk', null, 1.2, 0.5],
    ['listen', 'office', 'roll', 'chat', null, 1.2, 0.5],
    ['pupil', 'pupil', 'wheel', 'wave', null, 1.1, 0.4],
    ['dance', 'smart', 'jive', 'none', null, 0, 0.3],
    ['fish', 'fisher', 'roll', 'cast', 'rod', 0, 0.5],
    ['help', 'nurse', 'roll', 'lend', null, 0, 0.6],
    ['film', 'tourist', 'roll', 'film', 'phone', 0, 0.4],
    ['point', 'shopper', 'roll', 'point', null, 0, 0.4],
    ['coffee', 'office', 'roll', 'sip', 'coffee', 1.2, 0.5],
  ];
  const wear = ['mini', 'knee', 'coat', 'tunic', 'jacket'] as const;
  for (const skirt of wear) list.push([skirt, 'casual', 'wheel', 'none', null, 1.1, 0.7]);
  const s = new Studio();
  const spots: [string, number, number, number][] = [];
  const seen: Look[] = [];
  list.forEach(([name, role, clip, gesture, item, speed, yaw], i) => {
    const x = ((i % 6) - 2.5) * 1.75;
    const z = (Math.floor(i / 6) - 1) * 3.1;
    const look = dressApart(hash(i, 19), seen, role, 'wheelchair');
    const skirt = wear[i - 12];
    if (skirt) look.skirt = skirt;
    seen.push(look);
    s.add(look, x, z, yaw, treadmill(speed, clip, gesture), item);
    spots.push([name, x, 0, z + 0.9]);
  });
  s.look(0, 0.2, 0.6, 60, 0.42, 9.6);
  for (let k = 0; k < 45; k++) s.step(1 / 30);
  names(s, spots);
  return s;
}

/** Every tone with several faces. */
function faces(): Studio {
  const looks: [string, Look][] = Array.from({ length: 27 }, (_, i) => {
    const look = bare(i * 7 + 3, { features: hash(i, 9) >>> 16, face: i % 9 === 4 ? 'glasses' : i % 9 === 6 ? 'beard' : null, hair: (['buzz', 'crop', 'bun'] as const)[Math.floor(i / 9)]! });
    look.dyes[DYE.skin] = `skin${i % 9}` as 'skin0';
    look.dyes[DYE.hair] = i % 9 > 4 ? 'black' : i % 9 > 2 ? 'brown' : 'chestnut';
    return [`${i % 9}`, look];
  });
  return grid(looks, 9, 0.55, 0.62, 2.6, 0.15);
}

/** Builds, ages, aids and long clothes. */
function shapes(): Studio {
  const list: [string, Partial<Look>][] = [
    ['slim', { girth: 0.9, wide: 0.9 }],
    ['middling', {}],
    ['broad', { girth: 1.3, wide: 1.05 }],
    ['broad shoulders', { wide: 1.1 }],
    ['tall', { size: 1.06 }],
    ['short', { size: 0.9 }],
    ['child', { size: 0.7, head: 1.3, wide: 0.94 }],
    ['old', { size: 0.92, hair: 'crown' }],
    ['robe', { skirt: 'long' }],
    ['long shirt', { skirt: 'tunic' }],
    ['dress', { skirt: 'knee' }],
    ['coat', { skirt: 'coat' }],
  ];
  const looks: [string, Look][] = list.map(([name, more], i) => {
    const look = bare(i + 40, more);
    look.dyes[DYE.skin] = `skin${(i * 4) % 9}` as 'skin0';
    look.dyes[DYE.skirt] = look.dyes[DYE.top]!;
    return [name, look];
  });
  for (const [i, aid] of (['wheelchair', 'stick', 'pram', 'dog'] as const).entries()) looks.push([aid, dress(i + 70, 'casual', aid)]);
  return grid(looks, 8, 1.35, 2.4, 9, 0.6, -0.15);
}

/** The city itself. `crowd` puts more people into the streets than usual. */
class City {
  readonly game: Game;
  /** Seconds since the last picture. */
  private moved = 0;

  constructor(seed: number, at: [number, number] | null, crowd = 0, hour?: number) {
    this.game = newGame(seed, at?.[0], at?.[1]);
    const { people, hole, world } = this.game;
    // What people have in their hands goes by the time of day.
    if (hour !== undefined) world.hour = hour;
    if (crowd) {
      people.target = crowd;
      people.prefill({ x: hole.x, z: hole.z, r: hole.r, time: this.game.time, range: Number(params.get('within') ?? 17), tick: 0, railClosed: () => false });
    }
    view.render(this.game, 0);
  }

  step(dt: number, ix = 0, iz = 0): void {
    this.game.update(dt, ix, iz);
    this.moved += dt;
  }

  draw(): void {
    view.render(this.game, this.moved);
    this.moved = 0;
  }
}

/** Metres from the hole to the closest people, for the test that wants somebody in the picture. */
const busiest = (g: Game): [number, number] => {
  let best: [number, number] = [g.hole.x, g.hole.z];
  let most = 0;
  const all: Obj[] = [];
  for (const p of view.stage.pools) if (p.arch.cat === 'people') all.push(...p.objs);
  for (const o of all) {
    const n = all.filter((q) => Math.abs(q.x - o.x) < 9 && Math.abs(q.z - o.z) < 14).length;
    if (n > most) {
      most = n;
      best = [o.x, o.z];
    }
  }
  return best;
};

/** Time of one frame with `n` people of one kind in the same city, in milliseconds. */
function bench(kind: 'near' | 'far', n: number, frames: number): { frame: number; work: number; triangles: number; calls: number } {
  const g = newGame(7);
  for (const p of g.people.list) if (p.active) g.people.release(p);
  for (const pool of view.stage.pools) if (pool.arch.cat === 'people') for (const o of [...pool.objs]) g.world.destroy(o);
  const crowd = new Crowd();
  view.scene.add(crowd.group);
  crowd.force = kind === 'far' ? 'far' : 'near';
  const place = (i: number): [number, number] => [g.hole.x + ((i % 20) - 9.5) * 0.9, g.hole.z + (Math.floor(i / 20) - 7) * 1.7];
  for (let i = 0; i < n; i++) {
    const p = crowd.add(dress(i));
    [p.x, p.z] = place(i);
    p.ground = p.y = 0;
    p.motion.play(p.look.gait);
  }
  const gl = view.renderer.getContext();
  const pixel = new Uint8Array(4);
  const times: number[] = [];
  let work = 0;
  const dt = 1 / 60;
  for (let f = -3; f < frames; f++) {
    const t0 = performance.now();
    // The same work that a frame of the game does for each of them.
    for (const [i, p] of crowd.people.entries()) {
      p.z += 0.02;
      p.setYaw(f * 0.01 + i);
      p.step(dt, 0.02);
    }
    crowd.flush(view.camera, 1000, origin.x, origin.z);
    const t1 = performance.now();
    view.render(g, 0);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (f >= 0) {
      times.push(performance.now() - t0);
      work += t1 - t0;
    }
  }
  const { triangles, calls } = view.renderer.info.render;
  view.scene.remove(crowd.group);
  crowd.dispose();
  times.sort((a, b) => a - b);
  return { frame: times[times.length >> 1]!, work: work / frames, triangles, calls };
}

interface Scene {
  step(dt: number, ix?: number, iz?: number): void;
  draw(): void;
}

let scene: Scene | null = null;
const build: Record<string, () => Scene> = {
  sheet,
  doing,
  street,
  square,
  phases,
  levels,
  crowd,
  hair: hairSheet,
  hats,
  wheels,
  food,
  market: () => {
    const seed = Number(params.get('seed') ?? 7);
    const c = new City(seed, counters(seed), Number(params.get('crowd') ?? 90), Number(params.get('hour') ?? 0.27));
    c.step(1 / 60);
    return c;
  },
  faces,
  shapes,
  game: () => {
    const at = params.get('at')?.split(',').map(Number);
    const c = new City(Number(params.get('seed') ?? 7), at ? [at[0]!, at[1]!] : null, Number(params.get('crowd') ?? 60));
    c.step(1 / 60);
    return c;
  },
  empty: () => ({ step: () => undefined, draw: () => undefined }),
};

const lab = {
  view,
  bench,
  busiest: () => (scene instanceof City ? busiest(scene.game) : null),
  /** How many people with food are around the middle of the picture of the city. */
  eaters(): number {
    let n = 0;
    for (const pool of view.stage.pools) {
      if (pool.arch.cat !== 'people') continue;
      for (const o of pool.objs) {
        if (!isFood(o.held)) continue;
        const v = new Vector3(o.x - origin.x, view.stage.base(o) + 1, o.z - origin.z).project(view.camera);
        if (Math.abs(v.x) < 0.8 && Math.abs(v.y) < 0.6) n++;
      }
    }
    return n;
  },
  get scene(): Scene | null {
    return scene;
  },
  /** Moves on by a number of steps and returns the last picture. */
  shoot(steps: number, dt: number, ix = 0, iz = 0, type = 'image/jpeg'): string {
    for (let k = 0; k < steps; k++) scene!.step(dt, ix, iz);
    scene!.draw();
    return canvas.toDataURL(type, 0.96);
  },
  numbers: () => {
    const c = new Crowd();
    return c.batches.map((b) => ({ triangles: b.triangles, corners: b.corners, bytes: b.bytes }));
  },
};
(window as never as { lab: typeof lab }).lab = lab;

scene = build[params.get('scene') ?? 'sheet']!();
scene.draw();
document.documentElement.dataset['ready'] = 'yes';

if (!params.has('hold')) {
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    scene!.step(dt);
    scene!.draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
