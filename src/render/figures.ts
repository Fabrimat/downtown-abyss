/**
 * Draws people. One mesh for everybody who is near, a much simpler one for everybody further away,
 * and the same two for wheelchairs, prams and dogs.
 *
 * Per frame and person only 32 bytes are written: where somebody is, and how far along in which
 * movement. The graphics card reads the bones from the table of movements (gait.ts) and the
 * clothes from the table of pieces (tailor.ts).
 */
import {
  BufferAttribute,
  Color,
  DataTexture,
  DataUtils,
  DynamicDrawUsage,
  FloatType,
  Frustum,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  NearestFilter,
  RGBAFormat,
  Sphere,
  type Camera,
  type Material,
  type MeshLambertMaterial,
  type Texture,
} from 'three';
import { clamp, damp, mod, smoothstep, turnTo } from '../core/math';
import { hash01 } from '../core/rng';
import { BODY, BONE, CLIPS, HEEL, UPPER, bake, type Clip, type ClipName } from './gait';
import { cityMaterial } from './materials';
import { COLOURS, COLOUR_NAMES, DYE, DYES, FEATURE, LEFT, SCREEN, STEP, Shape, body, colourIndex, make, pieces, type Colour, type Slot, type Wear } from './tailor';
import type { Look } from './wardrobe';

const moves = bake();

/** Seconds from one movement to the next. */
const FADE = 0.26;
/** Limits of the numbers that are sent as bytes. */
const LOOK = 1.3;
const SIZE = [0.5, 0.8] as const;
const GIRTH = [0.7, 0.8] as const;
const WIDE = [0.8, 0.4] as const;
const HEAD = [0.8, 0.8] as const;

interface Track {
  clip: ClipName;
  gesture: ClipName;
  /** How far along each of them is, from 0 to 1. */
  t: number;
  g: number;
}

/** Place of a moment in the table, as part of its height. */
const row = (clip: ClipName, t: number): number => (moves.first[clip] + t * CLIPS[clip].frames) / moves.rows;

/** What somebody is doing, and what they were doing a moment ago. */
export class Motion {
  private readonly now: Track;
  private readonly old: Track;
  private blend = 1;
  private next: ClipName | null = null;
  private nextGesture: ClipName = 'none';
  /** Rows of the table, as parts of its height: movement and gesture now, then a moment ago. */
  readonly rows = new Float32Array(4);

  constructor(
    clip: ClipName,
    private readonly seed: number,
    private readonly size = 1,
  ) {
    this.now = { clip, gesture: 'none', t: hash01(seed, 1), g: hash01(seed, 2) };
    this.old = { ...this.now };
    this.write();
  }

  get clip(): ClipName {
    return this.next ?? this.now.clip;
  }

  /** Has a movement that runs only once come to its end? */
  get done(): boolean {
    return !this.next && this.blend === 1 && this.now.t >= 1;
  }

  /** Metres of one round of the present movement. */
  get stride(): number {
    return CLIPS[this.now.clip].stride * this.size;
  }

  /** Goes over to something else. A change that is under way is finished first, so nothing ever jumps. */
  play(clip: ClipName, gesture: ClipName = 'none'): void {
    if (this.now.clip === clip && this.now.gesture === gesture) {
      this.next = null;
      return;
    }
    if (this.blend < 1) {
      this.next = clip;
      this.nextGesture = gesture;
      return;
    }
    const { now, old } = this;
    old.clip = now.clip;
    old.gesture = now.gesture;
    old.t = now.t;
    old.g = now.g;
    this.blend = 0;
    this.next = null;
    if (clip !== now.clip) {
      const from: Clip = CLIPS[now.clip];
      const to: Clip = CLIPS[clip];
      // From one gait into another in the same step.
      now.t = to.once ? 0 : from.stride && to.stride ? ((clip === 'back') !== (now.clip === 'back') ? 1 - now.t : now.t) : hash01(this.seed, 3);
      now.clip = clip;
    }
    if (gesture !== now.gesture) {
      now.gesture = gesture;
      now.g = gesture === 'none' ? 0 : hash01(this.seed, 4) * 0.3;
    }
  }

  /** `way` is how far the feet have come in this step, in metres. */
  step(dt: number, way: number): void {
    this.run(this.now, dt, way);
    if (this.blend < 1) {
      this.run(this.old, dt, way);
      this.blend = Math.min(1, this.blend + dt / FADE);
    } else if (this.next) this.play(this.next, this.nextGesture);
    this.write();
  }

  private run(track: Track, dt: number, way: number): void {
    const clip: Clip = CLIPS[track.clip];
    const by = clip.stride ? way / (clip.stride * this.size) : dt / clip.time;
    track.t = clip.once ? Math.min(1, track.t + by) : mod(track.t + by, 1);
    track.g = mod(track.g + dt / (CLIPS[track.gesture] as Clip).time, 1);
  }

  get mix(): number {
    return smoothstep(0, 1, this.blend);
  }

  private write(): void {
    this.rows[0] = row(this.now.clip, this.now.t);
    this.rows[1] = row(this.now.gesture, this.now.g);
    this.rows[2] = row(this.old.clip, this.old.t);
    this.rows[3] = row(this.old.gesture, this.old.g);
  }
}

/** Anything that is drawn: a person, a pram, or a thing that somebody has dropped. */
export class Figure {
  x = 0;
  y = 0;
  z = 0;
  qx = 0;
  qy = 0;
  qz = 0;
  qw = 1;
  /** Height and slope of the land under it. */
  ground = 0;
  gx = 0;
  gz = 0;
  upright = true;
  /** Where the head turns, on top of the movement: left and down. */
  lookX = 0;
  lookY = 0;
  /** 1 as large as life, 0 gone. */
  fade = 1;
  /** Drawn in detail. Decided anew in every frame, with some reluctance. */
  near = true;
  /** Changes whenever clothes or things in hand do. */
  version = 0;
  /** Body, dyes, what fills the six places, and two numbers for the face. */
  readonly bytes = new Uint8Array(4 + DYES + 8);

  constructor(readonly motion: Motion) {}

  setYaw(yaw: number): void {
    this.qx = this.qz = 0;
    this.qy = Math.sin(yaw / 2);
    this.qw = Math.cos(yaw / 2);
  }

  shape(size: number, girth: number, wide: number, head: number): void {
    const put = (i: number, v: number, [lo, range]: readonly [number, number]): void => void (this.bytes[i] = Math.round(clamp((v - lo) / range, 0, 1) * 255));
    put(0, size, SIZE);
    put(1, girth, GIRTH);
    put(2, wide, WIDE);
    put(3, head, HEAD);
    this.version++;
  }

  dye(i: number, colour: Colour): void {
    this.bytes[4 + i] = colourIndex[colour];
    this.version++;
  }

  /** The shape of nose, eyes, mouth and brows, as one number of 16 bits. */
  features(n: number): void {
    this.bytes[4 + DYES + 6] = n & 255;
    this.bytes[4 + DYES + 7] = n >> 8;
    this.version++;
  }

  /** Fills one of the six places: hair, face, skirt, load, right hand, and below a hat or left hand. */
  wear(place: number, piece: number): void {
    if (this.bytes[4 + DYES + place] === piece) return;
    this.bytes[4 + DYES + place] = piece;
    this.version++;
  }
}

/** Row of a piece in the table, or 0 for nothing. The same for both levels of detail. */
const rowOf = {} as Record<Slot, Record<string, number>>;
/** Which table a slot belongs to. */
const TABLES: Record<'people' | 'gear', Slot[]> = { people: ['hair', 'face', 'skirt', 'load', 'item', 'under'], gear: ['gear'] };
for (const slots of Object.values(TABLES)) {
  let row = 0;
  for (const slot of slots) rowOf[slot] = Object.fromEntries(pieces(slot).map(([name]) => [name, ++row]));
}
/**
 * Places on a person, and what they are filled from. The last one has room for a small thing in the
 * left hand, or for the hair that shows below a hat: nobody in the city has both hands full.
 */
const PLACES: readonly Slot[] = ['hair', 'face', 'skirt', 'load', 'item', 'under'];

/** Somebody with a look, and whatever goes along with them. */
export class Person extends Figure {
  readonly gear: Figure | null = null;
  /** What went along is lost. */
  bare = false;
  /** In the water: a dog keeps its head above it, however deep the owner is. */
  afloat = false;

  constructor(readonly look: Look) {
    super(new Motion(look.gait, look.seed, look.size));
    this.shape(look.size, look.girth, look.wide, look.head);
    look.dyes.forEach((c, i) => this.dye(i, c));
    this.features(look.features);
    for (const [i, slot] of (['hair', 'face', 'skirt', 'load', null, 'under'] as const).entries()) if (slot) this.wear(i, look[slot] ? rowOf[slot][look[slot]]! : 0);
    const { aid } = look;
    if (aid === 'wheelchair' || aid === 'pram' || aid === 'dog') {
      const dog = aid === 'dog';
      const g = new Figure(new Motion(dog ? 'trot' : aid === 'pram' ? 'pram' : 'chair', look.seed + 1, look.size));
      g.shape(look.size, dog ? 0.8 + 0.45 * hash01(look.seed, 5) : 1, 1, 1);
      g.wear(0, rowOf.gear[dog ? (hash01(look.seed, 6) < 0.3 ? 'poodle' : 'dog') : aid]!);
      const k = Math.floor(hash01(look.seed, 7) * 5);
      const coat = (['earth', 'cream', 'black', 'ginger', 'grey'] as const)[k]!;
      g.dye(DYE.hair, coat);
      g.dye(DYE.top, (['coffee', 'camel', 'black', 'brown', 'slate'] as const)[k]!);
      g.dye(DYE.skin, dog ? (['tan', 'white', 'camel', 'cream', 'white'] as const)[k]! : look.dyes[DYE.skin]!);
      g.dye(DYE.item, aid === 'wheelchair' ? (['navy', 'wine', 'slate', 'sea'] as const)[k % 4]! : look.dyes[DYE.item]!);
      this.gear = g;
    }
  }

  /** Takes something into the right or the left hand, or nothing. A left hand takes the place of the hair below a hat. */
  hold(item: Wear['item'] | null, left = false): void {
    this.wear(left ? 5 : 4, item ? rowOf.item[item]! : 0);
  }

  /** Where a dog looks. It goes round its owner a little later than they turn. */
  private trail = NaN;

  /** Moves on: `way` metres over the ground since the last step. */
  step(dt: number, way: number): void {
    this.motion.step(dt, way);
    const { gear } = this;
    if (!gear) return;
    if (this.look.aid === 'dog') {
      const yaw = 2 * Math.atan2(this.qy, this.qw);
      const by = Number.isNaN(this.trail) || !this.upright ? Infinity : turnTo(this.trail, yaw) * damp(2.6, dt);
      this.trail = by === Infinity ? yaw : this.trail + by;
      const run = by === Infinity ? way : way + Math.abs(by) * REACH;
      gear.motion.play(run > dt * 0.12 ? 'trot' : 'heel');
      gear.motion.step(dt, run);
    } else gear.motion.step(dt, way);
  }

  /** Turned at once, and the dog as well. */
  face(yaw: number): void {
    this.setYaw(yaw);
    this.trail = yaw;
  }

  /** Whatever goes along stands in the same place. */
  settle(): void {
    const { gear } = this;
    if (!gear) return;
    gear.x = this.x;
    gear.y = this.afloat ? this.ground - PADDLE * this.look.size : this.y;
    gear.z = this.z;
    gear.qx = this.qx;
    gear.qy = this.qy;
    gear.qz = this.qz;
    gear.qw = this.qw;
    gear.ground = this.ground;
    gear.gx = this.gx;
    gear.gz = this.gz;
    gear.upright = this.upright;
    gear.fade = this.fade;
    if (this.look.aid === 'dog' && this.upright) gear.setYaw(this.trail);
  }
}

/** From the owner to the dog. */
const REACH = Math.hypot(HEEL[0], HEEL[2]);
/** So much of a dog that swims is below the water. */
const PADDLE = 0.4;

/** Something that lies or flies around on its own. */
export function loose(item: Wear['item'], colour: Colour, second: Colour = colour): Figure {
  const f = new Figure(new Motion('rest', 0));
  f.shape(1, 1, 1, 1);
  f.wear(0, rowOf.gear[item]!);
  f.dye(DYE.item, colour);
  f.dye(DYE.hat, second);
  return f;
}

// The shader

const f1 = (n: number): string => n.toFixed(6);

/** Everything from the numbers of one person to a corner in the scene. */
const FIGURE = /* glsl */ `
attribute vec4 aTag; // bone, second bone, weight of the second in 1/255, paint
attribute vec3 aAt;
attribute vec4 aTurn;
attribute vec4 aRows; // movement and gesture, now and a moment ago
attribute vec4 aMood; // how much of now, head left, head down, size
attribute vec4 aBody; // size, girth, shoulders, head
attribute vec4 aWear;
attribute vec4 aHold; // right hand, left hand, and two numbers for the face
attribute vec4 aLand; // height under it, slope east and south, -1 when not upright
uniform highp sampler2D uMoves;
uniform highp sampler2D uTable;

vec3 spin(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void read(float row, float b, out vec4 q, out vec4 p){
  vec2 at = vec2((b * 2. + .5) * ${f1(1 / moves.width)}, row + ${f1(0.5 / moves.rows)});
  q = textureLod(uMoves, at, 0.);
  p = textureLod(uMoves, at + vec2(${f1(1 / moves.width)}, 0.), 0.);
}
/** A movement with a gesture over it. */
void track(vec2 rows, float b, out vec4 q, out vec4 p){
  read(rows.x, b, q, p);
  if (b > ${UPPER - 0.5}) {
    vec4 r, o;
    read(rows.y, b, r, o);
    if (o.w > 0.) { q = mix(q, dot(q, r) < 0. ? -r : r, o.w); p = mix(p, o, o.w); }
  }
  q = normalize(q);
}
void bone(float b, out vec4 q, out vec4 p){
  track(aRows.xy, b, q, p);
  if (aMood.x < .999) {
    vec4 r, o;
    track(aRows.zw, b, r, o);
    q = normalize(mix(dot(q, r) < 0. ? -r : r, q, aMood.x));
    p = mix(o, p, aMood.x);
  }
}
/** From the space of a bone to that of the whole person. */
vec3 hang(float b, vec3 v){
  float girth = ${f1(GIRTH[0])} + ${f1(GIRTH[1])} * aBody.y, wide = ${f1(WIDE[0])} + ${f1(WIDE[1])} * aBody.z;
  vec4 q, p;
  bone(b, q, p);
  if (b < 1.5 || b > 7.5 && b < 9.5) { v.xz *= girth; if (b > .5 && b < 1.5) v.x *= wide; }
  else if (b > 9.5 && b < 10.5) {
    v *= ${f1(HEAD[0])} + ${f1(HEAD[1])} * aBody.w;
    vec2 a = aMood.yz * ${f1(LOOK / 2)};
    v = spin(vec4(0., sin(a.x), 0., cos(a.x)), spin(vec4(sin(a.y), 0., 0., cos(a.y)), v));
  } else if (b < 14.5 && b != 4. && b != 7.) v.xz *= mix(1., girth, .55);
  if (b > 10.5) p.x += (b < 12.5 || b > 14.5 && b < 15.5 ? 1. : -1.) * ${f1(BODY.shoulder)} * (wide * mix(1., girth, .6) - 1.);
  v = spin(q, v) + p.xyz;
  if (b > 9.5) { bone(1., q, p); v = spin(q, v) + p.xyz; }
  return v;
}
/** Everybody's own nose, eyes, mouth and brows: the same corners, moved a little. */
vec3 feature(vec3 v, float paint, vec2 by){
  float nose = mod(by.x, 4.), tall = mod(floor(by.x / 4.), 4.), apart = mod(floor(by.x / 16.), 4.), mouth = floor(by.x / 64.);
  float open = mod(by.y, 4.), brow = mod(floor(by.y / 4.), 4.), deep = mod(floor(by.y / 16.), 4.), full = floor(by.y / 64.);
  if (paint < ${FEATURE.nose}.5) v = vec3(v.x * (.75 + .25 * nose), .151 + (v.y - .151) * (.8 + .14 * tall), .158 + (v.z - .158) * (.7 + .2 * deep));
  else if (paint < ${FEATURE.mouth - 0.5}) {
    v.x += sign(v.x) * (.005 * apart - .006);
    v.y = paint > ${FEATURE.brow - 0.5} ? .254 + (v.y - .254) * (.6 + .4 * brow) : .212 + (v.y - .212) * (.72 + .14 * open);
  } else v = vec3(v.x * (.72 + .2 * mouth), .096 + (v.y - .096) * (.65 + .3 * full), v.z);
  return v;
}
/** False for corners that nobody needs. One way out only: Direct3D loses track of the others. */
bool figure(out vec3 at, out float paint){
  vec3 v = position;
  vec4 tag = aTag;
  bool needed = true;
  if (tag.x > 254.5) {
    int slot = int(v.x + .5);
    float row = slot < 4 ? aWear[slot] : aHold[slot - 4];
    ivec2 cell = ivec2(int(v.y + .5) * 2, max(0, int(row + .5) - 1));
    tag = texelFetch(uTable, cell + ivec2(1, 0), 0);
    needed = row >= .5 && tag.x >= 0.;
    v = texelFetch(uTable, cell, 0).xyz;
    // Things are made for the right hand.
    if (slot == 5 && tag.x == ${BONE.holdR}.) tag.x = ${BONE.holdL}.;
  }
  paint = tag.w;
  if (paint > ${FEATURE.nose - 0.5}) v = feature(v, paint, aHold.zw);
  at = hang(tag.x, v);
  if (tag.z > 0.) at = mix(at, hang(tag.y, v), tag.z / 255.);
  float size = (${f1(SIZE[0])} + ${f1(SIZE[1])} * aBody.x) * aMood.w;
  at *= size;
  // On a slope the feet stand on the land and the body stays upright.
  float high = at.y / max(size, .01);
  at = spin(aTurn, at);
  if (aLand.w >= 0.) at.y += dot(aLand.yz, at.xz) * (1. - smoothstep(.1, .85, high));
  at += aAt;
  return needed;
}
const vec4 NOWHERE = vec4(0., 0., 2., 1.);
`;

/** Also for a material without the city, see inside/people.ts. */
export const figureVertex = /* glsl */ `
#ifndef HAS_NORMAL
#define HAS_NORMAL
#endif
varying vec3 vViewPosition;
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
${FIGURE}
attribute vec4 aDye0;
attribute vec4 aDye1;
attribute vec4 aDye2;
uniform highp sampler2D uDyes;
flat varying vec3 vSee;
flat varying float vOpen;
flat varying float vGone;
flat varying float vCrown;
varying vec3 vWPos;
varying float vHigh;
varying vec3 vFacade;
flat varying float vGlow;
flat varying float vSeed;
flat varying float vUpright;
flat varying float vLeaf;
flat varying float vSnow;
varying vec3 vLocal;
void main(){
  vec3 at;
  float paint;
  bool needed = figure(at, paint);
  int d = int(paint + .5);
  // Parts of the face borrow a colour: skin, hair, or one of the fixed ones.
  int e = d < ${FEATURE.nose} ? d : d == ${FEATURE.white} ? ${DYES + colourIndex.foam} : d == ${FEATURE.pupil} ? ${DYES + colourIndex.ink} : d == ${FEATURE.brow} ? ${DYE.hair} : ${DYE.skin};
  int c = e < 4 ? int(aDye0[e]) : e < 8 ? int(aDye1[e - 4]) : e < ${DYES} ? int(aDye2[e - 8]) : e - ${DYES};
  vColor = vec4(texelFetch(uDyes, ivec2(c, 0), 0).rgb, 1.);
  if (d == ${FEATURE.brow}) vColor.rgb *= .6;
  if (d == ${FEATURE.mouth}) vColor.rgb = mix(vColor.rgb, vec3(.2, .02, .03), .65);
  vGlow = d == ${SCREEN} ? 4. : 0.;
  // Nobody is large enough to hide the hole.
  vSee = vec3(0.);
  vOpen = vGone = vCrown = 0.;
  vSeed = 0.;
  // No leaves, and people shake the snow off.
  vLeaf = 1.;
  vSnow = 0.;
  vLocal = vec3(0.);
  vFacade = vec3(0.);
  vUpright = aLand.w < 0. ? 0. : 1.;
  vWPos = at;
  vHigh = at.y - aLand.x - dot(aLand.yz, at.xz - aAt.xz);
  vec4 worldPosition = vec4(at, 1.);
  vec4 mvPosition = viewMatrix * worldPosition;
  vec3 transformedNormal = (viewMatrix * vec4(0., 1., 0., 0.)).xyz;
  vViewPosition = -mvPosition.xyz;
  gl_Position = projectionMatrix * mvPosition;
  #include <shadowmap_vertex>
  #include <fog_vertex>
  if (!needed) gl_Position = NOWHERE;
}`;

const SHADOW = /* glsl */ `
#include <common>
${FIGURE}
varying vec2 vHighPrecisionZW;
void main(){
  vec3 at;
  float paint;
  bool needed = figure(at, paint);
  gl_Position = needed ? projectionMatrix * viewMatrix * vec4(at, 1.) : NOWHERE;
  vHighPrecisionZW = gl_Position.zw;
}`;

function texture(data: Float32Array, width: number, height: number, half: boolean): DataTexture {
  const from = half ? Uint16Array.from(data, (v) => DataUtils.toHalfFloat(v)) : data;
  const t = new DataTexture(from, width, height, RGBAFormat, half ? HalfFloatType : FloatType);
  t.minFilter = t.magFilter = NearestFilter;
  t.needsUpdate = true;
  return t;
}

export interface Tables {
  uMoves: { value: Texture };
  uTable: { value: Texture };
  uDyes: { value: Texture };
}

/** The material of the city with bodies that move: same light, same hole, same fog. */
export function figureMaterial(tables: Tables): MeshLambertMaterial {
  const m = cityMaterial();
  const city = m.onBeforeCompile;
  m.flatShading = true;
  m.onBeforeCompile = (s, renderer) => {
    city.call(m, s, renderer);
    Object.assign(s.uniforms, tables);
    s.vertexShader = figureVertex;
  };
  m.customProgramCacheKey = () => 'figure';
  return m;
}

function figureShadow(tables: Tables): MeshDepthMaterial {
  const m = new MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, tables);
    s.vertexShader = SHADOW;
  };
  m.customProgramCacheKey = () => 'figure-shadow';
  return m;
}

// The meshes

/** Corners that are the same are kept once. */
function weld(s: Shape, pos: number[], tag: number[], index: number[]): void {
  const seen = new Map<string, number>();
  for (let i = 0; i < s.data.length; i += STEP) {
    const c = s.data.slice(i, i + STEP);
    const key = c.map((v) => v.toFixed(4)).join();
    let at = seen.get(key);
    if (at === undefined) {
      at = tag.length / 4;
      seen.set(key, at);
      pos.push(c[0]!, c[1]!, c[2]!);
      tag.push(c[3]!, c[4]!, Math.round(c[5]! * 255), c[6]!);
    }
    index.push(at);
  }
}

/** All people of one level of detail: one draw call. */
class Batch {
  readonly mesh: Mesh;
  readonly triangles: number;
  readonly corners: number;
  readonly bytes: number;
  count = 0;
  private readonly textures: readonly Texture[];
  private geometry!: InstancedBufferGeometry;
  private capacity = 64;
  private readonly fixed: { pos: BufferAttribute; tag: BufferAttribute; index: BufferAttribute };
  private attrs!: Record<'aAt' | 'aTurn' | 'aRows' | 'aMood' | 'aLand' | 'aBody' | 'aDye0' | 'aDye1' | 'aDye2' | 'aWear' | 'aHold', InstancedBufferAttribute>;
  /** What changes in every frame, and what only when somebody else is drawn there. */
  private place!: InstancedBufferAttribute[];
  private dress!: InstancedBufferAttribute[];
  /** Who is drawn where, and in which clothes. */
  private who: (Figure | null)[] = [];
  private seen: number[] = [];
  private dirty = false;

  constructor(table: 'people' | 'gear', far: boolean, uMoves: Texture, uDyes: Texture, material: (tables: Tables) => MeshLambertMaterial) {
    const pos: number[] = [];
    const tag: number[] = [];
    const index: number[] = [];
    if (table === 'people') {
      const s = new Shape(far);
      body(s);
      weld(s, pos, tag, index);
    }
    // One row per piece, two texels per corner.
    const rows = TABLES[table].flatMap((slot) => pieces(slot).map(([, piece]) => ({ slot, shape: make(piece, far) })));
    const most = (slot: Slot): number => rows.reduce((n, r) => (r.slot === slot ? Math.max(n, r.shape.corners) : n), 0);
    const width = Math.max(...rows.map((r) => r.shape.corners)) * 2;
    const data = new Float32Array(width * rows.length * 4).fill(-1);
    rows.forEach(({ shape }, r) => {
      for (let c = 0; c < shape.corners; c++) {
        const [x, y, z, a, b, w, paint] = shape.data.slice(c * STEP, c * STEP + STEP) as [number, number, number, number, number, number, number];
        data.set([x, y, z, 0, a, b, Math.round(w * 255), paint], (r * width + c * 2) * 4);
      }
    });
    (table === 'people' ? PLACES : TABLES.gear).forEach((slot, place) => {
      const room = place === 5 ? Math.min(LEFT * 3, Math.max(most(slot), most('item'))) : most(slot);
      for (let c = 0; c < room; c++) {
        index.push(tag.length / 4);
        pos.push(place, c, 0);
        tag.push(255, 0, 0, 0);
      }
    });
    this.triangles = index.length / 3;
    this.corners = tag.length / 4;
    this.fixed = { pos: new BufferAttribute(new Float32Array(pos), 3), tag: new BufferAttribute(new Uint8Array(tag), 4), index: new BufferAttribute(new Uint16Array(index), 1) };
    const tables: Tables = { uMoves: { value: uMoves }, uTable: { value: texture(data, width, rows.length, true) }, uDyes: { value: uDyes } };
    this.textures = [uMoves, tables.uTable.value, uDyes];
    this.bytes = this.allocate();
    this.mesh = new Mesh(this.geometry, material(tables));
    this.mesh.customDepthMaterial = figureShadow(tables);
    this.mesh.frustumCulled = false;
    // Until there is somebody to draw.
    this.mesh.visible = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** Gives back everything on the graphics card. Two of the textures are shared, and giving them back twice does no harm. */
  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as Material).dispose();
    this.mesh.customDepthMaterial?.dispose();
    for (const t of this.textures) t.dispose();
  }

  private allocate(): number {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', this.fixed.pos);
    g.setAttribute('aTag', this.fixed.tag);
    g.setIndex(this.fixed.index);
    const n = this.capacity;
    let bytes = 0;
    const attr = (name: string, array: Float32Array | Uint8Array | Uint16Array | Int16Array | Int8Array, size: number, normalized = false): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(array, size, normalized);
      a.setUsage(DynamicDrawUsage);
      g.setAttribute(name, a);
      bytes += array.BYTES_PER_ELEMENT * size;
      return a;
    };
    this.attrs = {
      aAt: attr('aAt', new Float32Array(n * 3), 3),
      aTurn: attr('aTurn', new Int16Array(n * 4), 4, true),
      aRows: attr('aRows', new Uint16Array(n * 4), 4, true),
      aMood: attr('aMood', new Int8Array(n * 4), 4, true),
      aLand: attr('aLand', new Float32Array(n * 4), 4),
      aBody: attr('aBody', new Uint8Array(n * 4), 4, true),
      aDye0: attr('aDye0', new Uint8Array(n * 4), 4),
      aDye1: attr('aDye1', new Uint8Array(n * 4), 4),
      aDye2: attr('aDye2', new Uint8Array(n * 4), 4),
      aWear: attr('aWear', new Uint8Array(n * 4), 4),
      aHold: attr('aHold', new Uint8Array(n * 4), 4),
    };
    this.geometry = g;
    const { aAt, aTurn, aRows, aMood, aLand, aBody, aDye0, aDye1, aDye2, aWear, aHold } = this.attrs;
    this.place = [aAt, aTurn, aRows, aMood, aLand];
    this.dress = [aBody, aDye0, aDye1, aDye2, aWear, aHold];
    this.who = new Array<Figure | null>(n).fill(null);
    this.seen = new Array<number>(n).fill(-1);
    return bytes;
  }

  begin(most: number): void {
    this.count = 0;
    if (most <= this.capacity) return;
    while (this.capacity < most) this.capacity *= 2;
    this.geometry.dispose();
    this.allocate();
    this.mesh.geometry = this.geometry;
  }

  add(f: Figure, ox: number, oz: number): void {
    const i = this.count++;
    const { aAt, aTurn, aRows, aMood, aLand } = this.attrs;
    const at = aAt.array;
    at[i * 3] = f.x - ox;
    at[i * 3 + 1] = f.y;
    at[i * 3 + 2] = f.z - oz;
    const k = i * 4;
    const q = aTurn.array;
    q[k] = f.qx * 32767;
    q[k + 1] = f.qy * 32767;
    q[k + 2] = f.qz * 32767;
    q[k + 3] = f.qw * 32767;
    const r = aRows.array;
    const { rows, mix } = f.motion;
    for (let j = 0; j < 4; j++) r[k + j] = rows[j]! * 65535 + 0.5;
    const m = aMood.array;
    m[k] = mix * 127;
    m[k + 1] = (clamp(f.lookX, -LOOK, LOOK) / LOOK) * 127;
    m[k + 2] = (clamp(f.lookY, -LOOK, LOOK) / LOOK) * 127;
    m[k + 3] = f.fade * 127;
    const l = aLand.array;
    l[k] = f.ground;
    l[k + 1] = f.gx;
    l[k + 2] = f.gz;
    l[k + 3] = f.upright ? 0 : -1;
    if (this.who[i] === f && this.seen[i] === f.version) return;
    this.who[i] = f;
    this.seen[i] = f.version;
    this.dirty = true;
    const { bytes } = f;
    for (let part = 0; part < 6; part++) {
      const { array } = this.dress[part]!;
      for (let j = 0; j < 4; j++) array[k + j] = bytes[part * 4 + j] ?? 0;
    }
  }

  flush(): void {
    const n = this.count;
    this.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
    if (n === 0) return;
    for (const a of this.place) send(a, n);
    if (this.dirty) for (const a of this.dress) send(a, n);
    this.dirty = false;
  }
}

const ranges = new WeakMap<InstancedBufferAttribute, { start: number; count: number }>();
/** Uploads the first n instances. */
function send(a: InstancedBufferAttribute, n: number): void {
  // The renderer empties the list after each upload. The same range goes back in, so nothing is made anew in every frame.
  let range = ranges.get(a);
  if (!range) ranges.set(a, (range = { start: 0, count: 0 }));
  range.count = n * a.itemSize;
  if (a.updateRanges.length === 0) a.updateRanges.push(range);
  a.needsUpdate = true;
}

/** Pixels per metre from which on people are drawn in detail, and a little less to go back. */
const DETAIL = 27;
/** Radius around the feet of what has to be in the picture, with a shadow, and without one. */
const ROUND = 4.5;
const BARE = 2.5;
const view = new Frustum();
const lens = new Matrix4();
const ball = new Sphere();

export class Crowd {
  readonly group = new Group();
  readonly people: Person[] = [];
  /** Things without an owner. */
  readonly things: Figure[] = [];
  readonly near: Batch;
  readonly far: Batch;
  readonly gearNear: Batch;
  readonly gearFar: Batch;
  readonly batches: readonly Batch[];
  /** For pictures of one level only. */
  force: 'near' | 'far' | null = null;
  detail = DETAIL;

  constructor(material: (tables: Tables) => MeshLambertMaterial = figureMaterial) {
    const uMoves = texture(moves.data, moves.width, moves.rows, true);
    uMoves.minFilter = uMoves.magFilter = LinearFilter;
    const c = new Color();
    const uDyes = texture(new Float32Array(COLOUR_NAMES.flatMap((n) => [...c.setHex(COLOURS[n]).toArray(), 1])), COLOUR_NAMES.length, 1, true);
    this.near = new Batch('people', false, uMoves, uDyes, material);
    this.far = new Batch('people', true, uMoves, uDyes, material);
    this.gearNear = new Batch('gear', false, uMoves, uDyes, material);
    this.gearFar = new Batch('gear', true, uMoves, uDyes, material);
    this.batches = [this.near, this.far, this.gearNear, this.gearFar];
    this.group.add(...this.batches.map((b) => b.mesh));
  }

  add(look: Look): Person {
    const p = new Person(look);
    this.people.push(p);
    return p;
  }

  remove(p: Person): void {
    const i = this.people.indexOf(p);
    if (i >= 0) this.people.splice(i, 1);
  }

  /** `pixels` is how many of them a metre has at a distance of one metre. The camera is in scene space, which starts at (ox, oz). */
  flush(camera: Camera, pixels: number, ox = 0, oz = 0): void {
    const all = this.people.length + this.things.length;
    for (const b of this.batches) b.begin(all);
    view.setFromProjectionMatrix(lens.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.pixels = pixels;
    this.ox = ox;
    this.oz = oz;
    for (const p of this.people) {
      this.draw(p, camera, this.near, this.far);
      if (!p.gear || p.bare) continue;
      p.settle();
      this.draw(p.gear, camera, this.gearNear, this.gearFar);
    }
    for (const t of this.things) this.draw(t, camera, this.gearNear, this.gearFar);
    for (const b of this.batches) b.flush();
  }

  private pixels = 0;
  private ox = 0;
  private oz = 0;

  private draw(f: Figure, camera: Camera, near: Batch, far: Batch): void {
    if (f.fade <= 0) return;
    const x = f.x - this.ox;
    const z = f.z - this.oz;
    ball.center.set(x, f.y + 0.9, z);
    ball.radius = near.mesh.castShadow ? ROUND : BARE;
    if (!view.intersectsSphere(ball)) return;
    if (this.force) f.near = this.force === 'near';
    else {
      const c = camera.position;
      const size = this.pixels / Math.hypot(x - c.x, f.y - c.y, z - c.z);
      f.near = size > this.detail * (f.near ? 0.9 : 1);
    }
    (f.near ? near : far).add(f, this.ox, this.oz);
  }

  set shadows(on: boolean) {
    for (const b of this.batches) b.mesh.castShadow = on;
  }

  dispose(): void {
    for (const b of this.batches) b.dispose();
  }
}
