/**
 * The rich light of the strong devices. It is loaded when the level asks for it and draws the
 * picture in several steps: the sky into a small cube, the light of the lamps from above, the city
 * with the shaders of surfaces.ts into a buffer that knows more than white, then the dark of the
 * corners, the glow of what is bright, and the finish.
 */
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DepthTexture,
  DoubleSide,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoBlending,
  OneFactor,
  OrthographicCamera,
  RGBAFormat,
  RGBFormat,
  RGFormat,
  Scene,
  ShaderMaterial,
  UnsignedInt101111Type,
  Vector2,
  Vector3,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
  type DirectionalLight,
  type Fog,
  type HemisphereLight,
  type IUniform,
  type Material,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import { clamp, lerp } from '../core/math';
import { Budget } from './budget';
import { SPLENDOUR, type Extras } from './extras';
import { golden } from './hours';
import { DECAL, POWER, shared } from './materials';
import { NOISE, climate } from './season';
import type { Shower } from './shower';
import { origin, type CityStage } from './stage';
import { dress, furnish, light, undress } from './surfaces';
import { drawAlone, samples, signature } from './tryout';

/** What the view lends to this. */
export interface Studio {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  stage: CityStage;
  sun: DirectionalLight;
  hemi: HemisphereLight;
  fog: Fog;
  reducedMotion: boolean;
  /** Extra distance of the camera behind the title. 0 in a run. */
  orbit: number;
  /** Which city, the second of the run, the part of the day that is over, and a thunderstorm: its clouds, its wet streets, and how far it is. */
  moment: { seed: number; time: number; phase: number; storm: number; damp: number; gloom: number };
  shower: Shower;
  extras: Extras;
  /** Seconds that say how fast the device is, see Pace in extras.ts. */
  strain: number;
}

/** Side of a face of the sky, and of the picture of the lamps. */
const SKY = 128;
const PLAN = 512;
/** Seconds between two pictures of the sky. */
const REFRESH = 0.5;
/** Milliseconds after the start of a run, or of the title, in which nothing new is made. */
const REST = 1000;
/** Most that one picture counts for that, so that a single long one is not all of the rest. */
const LONG = 250;
/** From this many milliseconds between two pictures on, one of them takes several steps. */
const SLOW = 100;
const STEPS = 8;
const GLOWS = 5;

const FLAT = /* glsl */ `
varying vec2 vPage;
void main(){
  vPage = position.xy * .5 + .5;
  gl_Position = vec4(position.xy, 0., 1.);
}`;

/** One face of the sky: clouds, the sun, and the outline of a town all around. */
const SKY_FACE = /* glsl */ `
${NOISE}
varying vec2 vPage;
uniform int uFace;
uniform vec3 uTop, uHaze, uFloor, uBeam, uSun;
uniform float uNight, uCover;
void main(){
  vec2 q = vPage * 2. - 1.;
  vec3 d = uFace == 0 ? vec3(1., -q.y, -q.x) : uFace == 1 ? vec3(-1., -q.y, q.x) : uFace == 2 ? vec3(q.x, 1., q.y) : uFace == 3 ? vec3(q.x, -1., -q.y) : uFace == 4 ? vec3(q.x, -q.y, 1.) : vec3(-q.x, -q.y, -1.);
  d = normalize(d);
  float up = max(d.y, 0.);
  vec3 c = mix(uHaze, uTop, pow(smoothstep(0., .8, up), .6));
  vec2 p = d.xz / (up + .45) * 1.5 + 3.;
  float n = vnoise(p) * .8 + vnoise(p * 2.6 + 5.) * .2;
  float cloud = smoothstep(.4 - .5 * uCover, .78 - .3 * uCover, n) * smoothstep(.02, .2, up);
  c = mix(c, uHaze * .7 + (uBeam * .28 + .08) * (1. - uNight), cloud * mix(.8, .35, uNight));
  float s = max(dot(d, uSun), 0.);
  c += (1. - uCover) * uBeam * (3.5 * smoothstep(.985, .997, s) + .5 * pow(s, 14.));
  // Houses far away. Their windows are lit at night.
  float a = atan(d.z, d.x) * 7.;
  float id = floor(a);
  float roof = .1 + .24 * hash12(vec2(id, 3.)) * (.6 + .4 * step(.5, fract(a * .5)));
  float town = smoothstep(roof + .02, roof - .02, d.y);
  vec2 w = vec2(a * 2., d.y * 13.);
  float lamp = step(.6, hash12(floor(w) + 1.)) * step(.25, fract(w.x)) * step(.3, fract(w.y)) * step(.0, d.y);
  c = mix(c, uHaze * mix(.62, .22, uNight) + vec3(1., .62, .28) * lamp * uNight * 1.6, town);
  c = mix(uFloor, c, smoothstep(-.12, .02, d.y));
  gl_FragColor = vec4(c, 1.);
}`;

/** The lamps from above: every pool of light as it falls on the ground. */
const LAMP_VERTEX = /* glsl */ `
attribute vec4 aPlace;
attribute vec4 aShape;
uniform vec3 uPlan;
varying vec2 vP;
varying vec2 vHalf;
varying float vMargin;
flat varying float vKind;
varying vec2 vW;
void main(){
  vHalf = aPlace.zw;
  vMargin = aShape.w;
  vKind = aShape.z;
  vP = position.xz * (vHalf + vMargin);
  vec2 w = aPlace.xy + vec2(vP.x * aShape.y + vP.y * aShape.x, -vP.x * aShape.x + vP.y * aShape.y);
  vW = w;
  bool on = abs(vKind - ${DECAL.lamp}.) < .5 || abs(vKind - ${DECAL.car}.) < .5;
  gl_Position = on ? vec4((w - uPlan.xy) / uPlan.z, 0., 1.) : vec4(2., 2., 2., 1.);
}`;

const LAMP_PIXEL = /* glsl */ `
${POWER}
uniform float uNight;
varying vec2 vP;
varying vec2 vHalf;
varying float vMargin;
flat varying float vKind;
varying vec2 vW;
void main(){
  vec3 c;
  if (vKind < 1.5) {
    float g = max(0., 1. - length(vP) / (vHalf.x + vMargin));
    c = vec3(1., .56, .2) * (1.35 * g * g + 1.5 * g * g * g * g);
  } else {
    float f = vP.y - vHalf.y;
    float cone = smoothstep(0., .5, f) * pow(max(0., 1. - f / vMargin), 1.4) * smoothstep(.85 + f * .34, .1 + f * .1, abs(vP.x));
    // Red lights shine back on the road.
    float back = smoothstep(1.6, 0., -vP.y - vHalf.y) * step(vP.y, -vHalf.y) * smoothstep(1.3, .4, abs(vP.x));
    c = vec3(1., .84, .55) * cone * 1.9 + vec3(.8, .05, .02) * back * .7;
  }
  gl_FragColor = vec4(c * uNight * power(vW), 1.);
}`;

/** Distance from the camera, from what the depth buffer holds. */
const DEPTH = /* glsl */ `
uniform sampler2D uDepth;
uniform vec4 uLens; // half of the picture at a distance of 1 m, near, far
float away(float d){ return uLens.z * uLens.w / (uLens.w - d * (uLens.w - uLens.z)); }
float awayAt(vec2 uv){ return away(textureLod(uDepth, uv, 0.).r); }
`;

const CORNER = /* glsl */ `
${DEPTH}
varying vec2 vPage;
uniform vec2 uTexel;
uniform float uReach;
vec3 place(vec2 uv){ float z = awayAt(uv); return vec3((uv * 2. - 1.) * uLens.xy * z, -z); }
void main(){
  vec3 p = place(vPage);
  // The neighbour on the same face tells which way it looks.
  vec3 l = p - place(vPage - vec2(uTexel.x, 0.)), r = place(vPage + vec2(uTexel.x, 0.)) - p;
  vec3 b = p - place(vPage - vec2(0., uTexel.y)), t = place(vPage + vec2(0., uTexel.y)) - p;
  vec3 dx = abs(l.z) < abs(r.z) ? l : r, dy = abs(b.z) < abs(t.z) ? b : t;
  vec3 n = normalize(cross(dx, dy));
  vec2 cell = mod(floor(gl_FragCoord.xy), 4.);
  float turn = fract((cell.x + cell.y * 4.) * .0625 * 7. + .03) * 6.2832;
  float spread = uReach / (uLens.y * -p.z);
  float dark = 0., worn = 0.;
  for (int i = 0; i < COUNT; i++) {
    float k = (float(i) + .5) / float(COUNT);
    float a = turn + k * 6.2832 * 3.;
    vec2 o = vec2(cos(a) * uLens.y / uLens.x, sin(a)) * k * spread * .5;
    vec3 v = place(vPage + o) - p;
    float d2 = dot(v, v);
    float fall = max(0., 1. - d2 / (uReach * uReach));
    float slope = dot(v, n) / sqrt(d2 + .0001);
    dark += fall * fall * max(0., slope - .03);
    // Close to an edge the surface falls away: edges are a little worn, and catch the light.
    fall = max(0., 1. - d2 / (uReach * uReach * .09));
    worn += fall * fall * smoothstep(.12, .5, -slope);
  }
  gl_FragColor = vec4(clamp(1. - 5. * dark / float(COUNT), 0., 1.) + min(.35, 1.5 * worn / float(COUNT)), -p.z, 0., 1.);
}`;

/** Sixteen neighbours have sixteen different patterns: together they are smooth. One look between four of them reads them all. */
const SMOOTH = /* glsl */ `
varying vec2 vPage;
uniform sampler2D uFrom;
uniform vec2 uTexel;
void main(){
  vec2 mid = textureLod(uFrom, vPage, 0.).rg;
  vec2 s = vec2(mid.r, 1.) * .001;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(float(i & 1), float(i >> 1)) * 2. - .5;
    // Where an edge runs through the four, their distance fits neither side, and they do not count.
    vec2 q = textureLod(uFrom, vPage + o * uTexel, 0.).rg;
    float w = max(0., 1. - abs(q.g - mid.g) / (mid.g * .02));
    s += vec2(q.r, 1.) * w;
  }
  gl_FragColor = vec4(s.x / s.y, mid.g, 0., 1.);
}`;

const DOWN = /* glsl */ `
varying vec2 vPage;
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uFloor;
vec3 tap(vec2 o){
  // Also keeps out what is not a number, or one such pixel would become a large spot. For that the zero comes first.
  vec3 c = min(max(vec3(0.), textureLod(uFrom, vPage + o * uTexel, 0.).rgb), vec3(12.));
  // Only the first step: what is not bright does not glow, and single bright points count less.
  float l = max(c.r, max(c.g, c.b));
  return uFloor > 0. ? c * smoothstep(uFloor, uFloor * 2.2, l) / (1. + .15 * l) : c;
}
void main(){
  vec3 c = tap(vec2(0.));
  // Half the size and nothing else: one look between four pixels is enough.
  if (uFloor >= 0.) c = c * .5 + (tap(vec2(-1., -1.)) + tap(vec2(1., -1.)) + tap(vec2(-1., 1.)) + tap(vec2(1., 1.))) * .125;
  gl_FragColor = vec4(c, 1.);
}`;

const UP = /* glsl */ `
varying vec2 vPage;
uniform sampler2D uFrom;
uniform vec2 uTexel;
uniform float uGain;
vec3 tap(vec2 o){ return textureLod(uFrom, vPage + o * uTexel, 0.).rgb; }
void main(){
  vec3 c = tap(vec2(-1., 0.)) + tap(vec2(1., 0.)) + tap(vec2(0., -1.)) + tap(vec2(0., 1.));
  c += 2. * (tap(vec2(-.5, .5)) + tap(vec2(.5, .5)) + tap(vec2(-.5, -.5)) + tap(vec2(.5, -.5)));
  gl_FragColor = vec4(c / 12. * uGain, 1.);
}`;

const FINISH = /* glsl */ `
${DEPTH}
varying vec2 vPage;
uniform sampler2D uPicture, uCorners, uGlow;
uniform vec2 uHalf;
uniform vec3 uCool, uWarm;
uniform vec4 uGrade; // brightness, glow, corners, contrast
uniform vec2 uBlur; // how far at most, and the distance at which all is sharp
float blurAt(float z){ return uBlur.x * smoothstep(.07, .4, abs(z - uBlur.y) / uBlur.y); }
/** The city behind the title, as through a lens that is wide open. */
vec3 blurred(vec3 c, float z, float r){
  vec3 sum = c;
  float n = 1.;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * 6.2832;
  for (int i = 0; i < 24; i++) {
    float far = uBlur.x * sqrt((float(i) + .5) / 24.);
    float a = turn + float(i) * 2.39996;
    vec2 at = vPage + far * vec2(cos(a) * uLens.y / uLens.x, sin(a));
    float q = awayAt(at);
    // What is sharp stays where it is. What is blurred reaches over its edges, but nothing behind reaches over what is in front.
    float reach = q > z ? min(blurAt(q), r) : blurAt(q);
    float w = smoothstep(far - .0015, far + .0005, reach);
    // Single bright points would be seen as rings.
    sum += min(textureLod(uPicture, at, 0.).rgb, vec3(5.)) * w;
    n += w;
  }
  return sum / n;
}
/** Colours stay what they are up to a point. Above it they are bent instead of cut off. */
vec3 tone(vec3 c){
  float p = max(c.r, max(c.g, c.b));
  const float from = .7;
  if (p > from) {
    float d = 1. - from;
    float q = 1. - d * d / (p + d - from);
    c = mix(c * q / p, vec3(q), 1. - 1. / (.1 * (p - q) + 1.));
  }
  return c;
}
void main(){
  vec3 c = textureLod(uPicture, vPage, 0.).rgb;
  float z = awayAt(vPage), soft = 0.;
  if (uBlur.x > 0.) {
    float r = blurAt(z);
    soft = r / uBlur.x;
    c = blurred(c, z, r);
  }
  // The corners were looked for in a smaller picture. Only neighbours at the same distance count.
  vec2 at = vPage / uHalf - .5, i = floor(at), f = at - i;
  vec2 sum = vec2(.0001);
  for (int k = 0; k < 4; k++) {
    vec2 o = vec2(float(k & 1), float(k >> 1));
    vec2 q = textureLod(uCorners, (i + o + .5) * uHalf, 0.).rg;
    vec2 w2 = mix(1. - f, f, o);
    float w = w2.x * w2.y * max(.0005, 1. - abs(q.g - z) / (z * .03));
    sum += vec2(q.r, 1.) * w;
  }
  float open = mix(1., sum.x / sum.y, uGrade.z * (1. - .6 * soft));
  // Light that has been thrown about in a corner takes on colour.
  c *= pow(vec3(open), open < 1. ? vec3(.86, 1.02, .97) : vec3(1.));
  c += textureLod(uGlow, vPage, 0.).rgb * uGrade.y;
  c *= uGrade.x;
  float l = dot(c, vec3(.25, .62, .13));
  c *= mix(uCool, uWarm, smoothstep(.02, .55, l));
  c = tone(c);
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(.0001)), vec3(1. / 2.4)) - .055, step(.0031308, c));
  c = clamp(c, 0., 1.);
  c = mix(c, c * c * (3. - 2. * c), uGrade.w);
  float grey = dot(c, vec3(.3, .59, .11));
  c = mix(vec3(grey), c, 1.09);
  vec2 e = vPage - .5;
  c *= 1. - .22 * smoothstep(.2, .75, dot(e, e) * 1.5);
  // Less than one step of the screen, against bands in the sky and in the dark.
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
  gl_FragColor = vec4(c, 1.);
}`;

const small = { format: RGBFormat, type: UnsignedInt101111Type, depthBuffer: false } as const;

/** A program of three.js, with what its types leave out. */
interface Made {
  name: string;
  program: WebGLProgram;
  isReady(): boolean;
}

/** Goes on in small steps. True when there is nothing to do but wait for the driver. */
type Work = Generator<boolean, void>;

/**
 * For how many materials programs are made at once. The driver takes a core or more for each, and the game needs one as
 * well. Nobody says how many cores there are: half of a few.
 */
export const abreast = (cores = 4): number => clamp(Math.floor(cores / 4), 1, 3);

/** Whether two rows of a picture, equally far from its middle, are the same from left, right, above and below. */
export function mirrored(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < a.length; i++) {
    const other = a.length - 4 - (i - (i % 4)) + (i % 4);
    if (Math.max(a[i]!, a[other]!, b[i]!, b[other]!) - Math.min(a[i]!, a[other]!, b[i]!, b[other]!) > 3) return false;
  }
  return true;
}

export class Lustre {
  /** Is the city dressed for it, so that the next picture can be drawn? */
  on = false;
  /** Something did not work on this device. */
  failed = false;
  private level: 0 | 1 | 2 = 0;
  /** Levels with a program that failed. It stays on the shelf and would not be looked at again. */
  private readonly broken = new Set<number>();
  /** Seconds that the last change to a level took, until the light went on. */
  took = 0;
  private since = 0;
  /** What is left to do until the light can go on. */
  private work: Work | null = null;
  private rest = REST;
  /** Water and puddles show the town. Other programs do that, so it is settled when a level begins. */
  private town = false;
  /** When it was last asked whether it is ready, and how long after the time before. */
  private last = 0;
  private gap = 0;
  /** Has there been a good picture at this level? */
  private proven = false;
  private readonly eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly sheet: Mesh;
  private readonly page = new Scene();
  private readonly sky = new WebGLCubeRenderTarget(SKY, { type: HalfFloatType, format: RGBAFormat, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  private readonly plan = new WebGLRenderTarget(PLAN, PLAN, { ...small });
  private readonly lamps = new Scene();
  readonly shower: Shower;
  private readonly city: WebGLRenderTarget;
  /** Smooth between their points: with steps in the distances a steep wall is torn to dots in the water. */
  private readonly corners = [0, 1].map(() => new WebGLRenderTarget(1, 1, { format: RGFormat, type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false }));
  private readonly glow = Array.from({ length: GLOWS }, () => new WebGLRenderTarget(1, 1, { ...small }));
  /** The last picture, at half its size and smaller: what is mirrored from far away is blurred. */
  private readonly past = new WebGLRenderTarget(1, 1, { ...small, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  /** Origin of the scene when it was drawn. */
  private readonly from = new Vector3(NaN);
  private readonly uLens = { value: [1, 1, 1, 100] };
  private readonly skyMat: ShaderMaterial;
  private readonly cornerMat: ShaderMaterial;
  private readonly smoothMat: ShaderMaterial;
  private readonly downMat: ShaderMaterial;
  private readonly upMat: ShaderMaterial;
  private readonly finishMat: ShaderMaterial;
  private readonly size = new Vector2();
  private readonly asked = new Vector2();
  readonly budget = new Budget();
  private skyAge = Infinity;
  private dark = false;
  private w = 0;
  private h = 0;

  /** Can this device draw into such buffers at all? */
  static fits(renderer: WebGLRenderer): boolean {
    return renderer.extensions.has('EXT_color_buffer_float');
  }

  constructor(private readonly s: Studio) {
    this.shower = s.shower;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const pass = (fragmentShader: string, uniforms: Record<string, IUniform>, more = {}): ShaderMaterial => new ShaderMaterial({ vertexShader: FLAT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, ...more });
    this.city = new WebGLRenderTarget(1, 1, { format: RGBFormat, type: UnsignedInt101111Type, samples: 4, depthTexture: new DepthTexture(1, 1) });
    const uDepth = { value: this.city.depthTexture };
    const { uLens } = this;
    this.skyMat = pass(SKY_FACE, { uFace: { value: 0 }, uTop: { value: new Color() }, uHaze: { value: new Color() }, uFloor: { value: new Color() }, uBeam: { value: new Color() }, uSun: shared.uSun, uNight: shared.uNight, uCover: { value: 0 } });
    this.cornerMat = pass(CORNER, { uDepth, uLens, uTexel: { value: new Vector2() }, uReach: { value: 1 } }, { defines: { COUNT: 8 } });
    this.smoothMat = pass(SMOOTH, { uFrom: { value: null }, uTexel: { value: new Vector2() } });
    this.downMat = pass(DOWN, { uFrom: { value: null }, uTexel: { value: new Vector2() }, uFloor: { value: 0 } });
    const adds = { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true };
    this.upMat = pass(UP, { uFrom: { value: null }, uTexel: { value: new Vector2() }, uGain: { value: 1 } }, adds);
    this.finishMat = pass(FINISH, { uDepth, uLens, uPicture: { value: this.city.texture }, uCorners: { value: this.corners[1]!.texture }, uGlow: { value: this.glow[0]!.texture }, uHalf: { value: new Vector2() }, uCool: { value: new Color() }, uWarm: { value: new Color() }, uGrade: { value: [1, 1, 1, 0] }, uBlur: { value: [0, 1] } });
    this.sheet = new Mesh(g, this.skyMat);
    this.sheet.frustumCulled = false;
    this.page.add(this.sheet);

    const lamp = pass(LAMP_PIXEL, { uPlan: light.uPlan, uNight: shared.uNight, uDark: shared.uDark }, { ...adds, vertexShader: LAMP_VERTEX, side: DoubleSide });
    for (const d of [s.stage.decals, s.stage.bent]) {
      const m = new Mesh(d.mesh.geometry, lamp);
      m.frustumCulled = false;
      this.lamps.add(m);
    }
    light.uSky.value = this.sky.texture;
    light.uPools.value = this.plan.texture;
    light.uPast.value = this.past.texture;
    light.uPastFar.value = this.corners[1]!.texture;
  }

  private each(what: (m: Material) => void): void {
    const seen = new Set<Material>();
    this.s.scene.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return;
      const m = o.material as Material;
      if (!seen.has(m)) what(m);
      seen.add(m);
    });
  }

  /**
   * Goes over to a level, or back to the plain light with 0. A level takes a moment: its programs
   * are made and tried out while the plain light is still on, see `load`.
   */
  set(level: 0 | 1 | 2): void {
    const town = level > 0 && SPLENDOUR[level as 1 | 2].mirror && this.s.extras.mirror;
    if (level === this.level && town === this.town) return;
    this.town = town;
    const { renderer } = this.s;
    if (this.level > 0) {
      this.each(undress);
      this.w = 0;
      for (const t of [this.city, this.plan, this.sky, this.past, ...this.corners, ...this.glow]) t.dispose();
      renderer.debug.onShaderError = null;
    }
    this.level = level;
    this.budget.reset();
    this.on = this.failed = this.proven = false;
    this.shower.mesh.visible = false;
    this.shower.lamps(null);
    this.work = null;
    if (level === 0) return;
    if (this.broken.has(level)) {
      this.failed = true;
      return;
    }
    for (const p of this.s.stage.pools) furnish(p.mesh.geometry, p.arch.cat);
    this.s.scene.traverse((o) => {
      if (o instanceof Mesh && (o.geometry as BufferGeometry).getAttribute('aFx')) furnish(o.geometry as BufferGeometry, 'civic');
    });
    this.cornerMat.defines['COUNT'] = SPLENDOUR[level].corners;
    this.cornerMat.needsUpdate = true;
    this.skyAge = Infinity;
    this.dark = false;
    this.from.x = NaN;
    this.work = this.load(level);
    this.since = performance.now();
    // Some programs are only made when something is drawn for the first time.
    renderer.debug.onShaderError = (gl, program, vertex, pixel) => {
      this.failed = true;
      this.broken.add(level);
      console.error('A shader of the rich light failed.', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex), gl.getShaderInfoLog(pixel));
    };
  }

  private dressAll(): void {
    const { level } = this;
    if (level > 0) this.each((m) => dress(m, SPLENDOUR[level as 1 | 2].taps, this.town));
  }

  /** A run begins, or the title. That is work enough for a while. */
  pause(): void {
    this.rest = REST;
    this.budget.again();
    // Water must not mirror the place where the last run ended.
    this.from.x = NaN;
  }

  /** Whether the next picture can be drawn. Until then every call does a little of what is left to do. */
  ready(): boolean {
    if (this.on || this.level === 0 || this.failed) return this.on && !this.failed;
    const now = performance.now();
    const gap = now - this.last;
    // One long picture alone does not make a slow device.
    const slow = Math.min(gap, this.gap);
    this.last = now;
    this.gap = gap;
    if (this.rest > 0) this.rest -= Math.min(gap, LONG);
    // Once the context is lost nothing can be asked any more, and it is not the fault of a program.
    if (this.rest > 0 || !this.work || this.s.renderer.getContext().isContextLost()) return false;
    // With one step in every picture a slow device would wait for minutes.
    let steps = slow > SLOW ? STEPS : 1;
    let step: ReturnType<Work['next']> | undefined;
    try {
      do step = this.work.next();
      while (!step.done && !step.value && !this.failed && --steps > 0 && performance.now() - now < slow / 4);
    } catch (e) {
      this.failed = true;
      console.error('The rich light could not be made.', e);
    }
    // The plain picture comes next, and belongs on the screen.
    this.s.renderer.setRenderTarget(null);
    if (!step?.done || this.failed) return false;
    this.work = null;
    this.dressAll();
    this.took = (performance.now() - this.since) / 1000;
    return (this.on = true);
  }

  /**
   * Makes the programs, those of a few materials at a time, and draws once with each of them where nobody sees it.
   * All at once they would keep every core busy for seconds, and the first picture would have to wait.
   */
  private *load(level: 1 | 2): Work {
    const { renderer, scene, camera } = this.s;
    const { town } = this;
    this.fit();
    const passes = this.begin(() => this.compilePasses());
    // Those that are still under way from a level that was given up a moment ago keep the driver busy as well. Whether they
    // are any good is asked when something is drawn with them, for this level may not need them.
    const others = ((renderer.info.programs ?? []) as unknown as Made[]).filter((p) => !p.isReady() && !passes.includes(p));
    yield false;
    while (![...passes, ...others].every((p) => p.isReady())) yield true;
    this.check(passes);
    this.paintSky(0, 0);
    yield false;
    for (const o of this.lamps.children) drawAlone(renderer, this.lamps, this.eye, o as Mesh, this.plan);
    yield false;
    for (const [m, to] of this.passes()) {
      if (m === this.skyMat) continue;
      this.pass(m, to);
      yield false;
    }

    const begun = new Set<string>();
    const drawn = new Set<string>();
    const key = (o: Mesh): string => `${(o.material as Material).uuid} ${signature(o)}`;
    /** What the driver is busy with. */
    const under: { keys: Set<string>; fresh: Made[] }[] = [];
    const most = renderer.extensions.has('KHR_parallel_shader_compile') ? abreast(navigator.hardwareConcurrency) : 1;
    for (;;) {
      for (let k = under.length - 1; k >= 0; k--) {
        const { fresh } = under[k]!;
        if (!fresh.every((p) => p.isReady())) continue;
        this.check(fresh);
        under.splice(k, 1);
      }
      // Asked again for every step: the hole moves on meanwhile, and what was in the scene may be gone.
      const open = [...samples(scene)].flatMap(([m, meshes]) => (Array.isArray(m) ? [] : [meshes.filter((o) => !drawn.has(key(o)))]));
      const next = under.length < most ? open.find((some) => some.some((o) => !begun.has(key(o)))) : undefined;
      const ready = open.flat().find((o) => begun.has(key(o)) && !under.some((u) => u.keys.has(key(o))));
      if (!next && !ready) {
        if (under.length === 0) return;
        while (!under.some((u) => u.fresh.every((p) => p.isReady()))) yield true;
        continue;
      }
      const m = (next ?? [ready!])[0]!.material as Material;
      // Only for a moment: they stay on the shelf of the material until they are wanted.
      dress(m, SPLENDOUR[level].taps, town);
      try {
        // First something for the driver to do, then what has to be done here.
        if (next) {
          const keys = new Set(next.map(key));
          for (const k of keys) begun.add(k);
          const fresh = this.begin(() => {
            renderer.setRenderTarget(this.city);
            for (const o of next) renderer.compile(o, camera, scene);
          });
          // Another material may have asked for the same one a moment ago.
          const { programs } = renderer.properties.get(m) as { programs?: Map<string, Made> };
          for (const p of programs?.values() ?? []) if (!p.isReady() && !fresh.includes(p)) fresh.push(p);
          under.push({ keys, fresh });
        } else {
          drawn.add(key(ready!));
          drawAlone(renderer, scene, camera, ready!, this.city);
        }
      } finally {
        undress(m);
      }
      yield false;
    }
  }

  /** Begins to make programs, and says which are new. */
  private begin(what: () => void): Made[] {
    const { info } = this.s.renderer;
    const before = new Set(info.programs);
    what();
    return (info.programs ?? []).filter((p) => !before.has(p)) as unknown as Made[];
  }

  /** Are these good? Only asked once they are there, or everything would wait for them. */
  private check(fresh: readonly Made[]): void {
    const gl = this.s.renderer.getContext();
    for (const { name, program } of fresh) {
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) continue;
      this.failed = true;
      if (this.level > 0) this.broken.add(this.level);
      console.error(`The rich light cannot be used, ${name} failed.`, gl.getProgramInfoLog(program));
    }
  }

  /** The card has lost everything. This object is of no use after that. */
  forget(): void {
    this.each(undress);
    this.shower.lamps(null);
    this.s.renderer.debug.onShaderError = null;
    this.level = 0;
    this.on = false;
  }

  private passes(): (readonly [ShaderMaterial, WebGLRenderTarget | null])[] {
    return [
      [this.skyMat, this.sky],
      [this.cornerMat, this.corners[0]!],
      [this.smoothMat, this.corners[1]!],
      [this.downMat, this.glow[0]!],
      [this.upMat, this.glow[0]!],
      // On the screen, but the plain picture is drawn over it right away.
      [this.finishMat, null],
    ];
  }

  /** Programs depend on what they draw into, so they are compiled for the right thing. */
  compile(): void {
    const { renderer, scene, camera } = this.s;
    renderer.setRenderTarget(this.city);
    renderer.compile(scene, camera);
    this.compilePasses();
  }

  private compilePasses(): void {
    const { renderer } = this.s;
    renderer.setRenderTarget(this.plan);
    renderer.compile(this.lamps, this.eye);
    for (const [m, to] of this.passes()) {
      this.sheet.material = m;
      renderer.setRenderTarget(to);
      renderer.compile(this.page, this.eye);
    }
    renderer.setRenderTarget(null);
  }

  /**
   * A picture of a city is never of one colour. Asked once, because reading back takes time.
   * The finish darkens the corners, so only places equally far from the middle are compared.
   */
  private blank(): boolean {
    const gl = this.s.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const row = (y: number): Uint8Array => {
      const out = new Uint8Array(w * 4);
      gl.readPixels(0, y, w, 1, gl.RGBA, gl.UNSIGNED_BYTE, out);
      return out;
    };
    return [0.2, 0.4].every((at) => {
      const y = Math.floor(h * at);
      return mirrored(row(y), row(h - 1 - y));
    });
  }

  private pass(m: ShaderMaterial, to: WebGLRenderTarget | null): void {
    this.sheet.material = m;
    this.s.renderer.setRenderTarget(to);
    this.s.renderer.render(this.page, this.eye);
  }

  get drawn(): { width: number; height: number } {
    return { width: this.w, height: this.h };
  }

  private fit(): void {
    this.s.renderer.getDrawingBufferSize(this.size);
    // Another window is another amount of work.
    if (!this.size.equals(this.asked)) this.budget.reset();
    this.asked.copy(this.size);
    const k = Math.min(1, Math.sqrt(SPLENDOUR[this.level as 1 | 2].pixels /(this.size.x * this.size.y))) * this.budget.share;
    const w = Math.round(this.size.x * k);
    const h = Math.round(this.size.y * k);
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.city.setSize(w, h);
    const hw = Math.ceil(w / 2);
    const hh = Math.ceil(h / 2);
    for (const c of this.corners) c.setSize(hw, hh);
    if (this.town) this.past.setSize(hw, hh);
    this.from.x = NaN;
    this.glow.forEach((g, i) => g.setSize(Math.max(2, hw >> i), Math.max(2, hh >> i)));
    (this.cornerMat.uniforms['uTexel']!.value as Vector2).set(1 / hw, 1 / hh);
    (this.smoothMat.uniforms['uTexel']!.value as Vector2).set(1 / hw, 1 / hh);
    (this.finishMat.uniforms['uHalf']!.value as Vector2).set(1 / hw, 1 / hh);
  }

  /** Tells the shaders how large the shadow map is. steady.ts keeps it still. */
  private measure(): void {
    const cam = this.s.sun.shadow.camera;
    light.uRay.value = [1 / (2 * cam.right), 1 / (cam.far - cam.near), 0.45];
  }

  private readonly warm = new Color();

  /** More sun, less of the light that comes from everywhere, and shadows that are blue. */
  private balance(night: number, cover: number, gold: number): void {
    const { sun, hemi, fog } = this.s;
    const snow = clamp(climate.uSnow.value.x, 0, 1);
    sun.intensity *= lerp(1.36, 1.1, night) * (1 - 0.1 * snow);
    hemi.intensity *= lerp(0.56 + 0.12 * snow, 0.5, night);
    hemi.color.lerp(this.warm.setRGB(0.42, 0.66, 1), lerp(0.42, 0.3, night) * (1 - 0.35 * snow));
    sun.color.lerp(this.warm.setRGB(1, 0.8, 0.52), 0.17 * (1 - night) * (1 - snow));
    sun.color.lerp(this.warm.setRGB(1, 1, 1), 0.45 * snow * (1 - night));
    // A low sun: gold where it falls, and blue where it does not.
    sun.color.lerp(this.warm.setRGB(1, 0.6, 0.24), 0.34 * gold);
    sun.intensity *= 1 + 0.2 * gold;
    hemi.color.lerp(this.warm.setRGB(0.4, 0.5, 1), 0.3 * gold);
    // Behind clouds: light from everywhere, hardly a shadow, and grey air.
    sun.intensity *= 1 - 0.68 * cover;
    hemi.intensity *= 1 + lerp(0.32, 0.1, night) * cover;
    this.dull(fog.color, 0.6 * cover, 1 - 0.22 * cover);
    this.dull(hemi.color, 0.35 * cover, 1);
    this.dull(sun.color, 0.6 * cover, 1);
  }

  private dull(c: Color, k: number, bright: number): void {
    const grey = c.r * 0.3 + c.g * 0.59 + c.b * 0.11;
    c.lerp(this.warm.setRGB(grey * 0.94, grey, grey * 1.07), k).multiplyScalar(bright);
  }

  private paintSky(night: number, cover: number): void {
    const { renderer, sun, hemi, fog } = this.s;
    const u = this.skyMat.uniforms;
    (u['uHaze']!.value as Color).copy(fog.color).multiplyScalar(lerp(1.05, 0.55, night));
    (u['uTop']!.value as Color).copy(hemi.color).multiply(this.warm.setRGB(0.36, 0.57, 0.84)).multiplyScalar(lerp(1, 0.16, night));
    (u['uFloor']!.value as Color).copy(hemi.groundColor).multiplyScalar(lerp(0.7, 0.3, night));
    (u['uBeam']!.value as Color).copy(sun.color).multiplyScalar(sun.intensity * lerp(0.4, 0.25, night));
    u['uCover']!.value = cover;
    this.sheet.material = this.skyMat;
    const { texture } = this.sky;
    for (let k = 0; k < 6; k++) {
      u['uFace']!.value = k;
      // Its smaller copies are made once, after the last face.
      texture.generateMipmaps = k === 5;
      renderer.setRenderTarget(this.sky, k);
      renderer.render(this.page, this.eye);
    }
  }

  private paintLamps(night: number, x: number, z: number, wide: number): void {
    if (night < 0.01 && this.dark) return;
    this.dark = night < 0.01;
    const { renderer, stage } = this.s;
    // In whole texels, or the pools would tremble.
    const half = Math.ceil(wide / 16) * 16;
    const texel = (half * 2) / PLAN;
    light.uPlan.value = [Math.round(x / texel) * texel, Math.round(z / texel) * texel, half];
    [stage.decals, stage.bent].forEach((d, i) => (this.lamps.children[i]!.visible = !this.dark && d.count > 0));
    renderer.setRenderTarget(this.plan);
    renderer.setClearColor(0, 1);
    renderer.clear();
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.lamps, this.eye);
    renderer.autoClear = auto;
  }

  /** Draws the scene as it is into the picture that `draw` begins with, and nothing else. See rehearsal.ts. */
  rehearse(): void {
    const { renderer, scene, camera } = this.s;
    renderer.setRenderTarget(this.city);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
  }

  /**
   * Draws the whole picture. `dist` is how far away the camera stands, `reach` how much of the land it sees.
   * False if it did not work: then the plain one has to be drawn over it.
   */
  draw(dt: number, dist: number, reach: number): boolean {
    const { renderer, scene, camera, extras } = this.s;
    const night = shared.uNight.value;
    this.budget.sample(this.s.strain);
    this.fit();
    const { seed, time, storm, damp, gloom } = this.s.moment;
    // In a cold of 1 there are no showers.
    const { rain, wet, cover } = this.shower.tell(seed, time, extras.rain ? climate.uMood.value.y : 1, storm, damp, gloom);
    // Behind clouds there is little of it.
    const gold = golden(this.s.moment.phase) * (1 - 0.8 * cover);
    this.balance(night, cover, gold);
    if (this.s.sun.castShadow) this.measure();
    this.skyAge += dt;
    if (this.skyAge > REFRESH) {
      this.skyAge = 0;
      this.paintSky(night, cover);
    }
    const hole = shared.uHole.value;
    this.paintLamps(night, hole.x, hole.y - reach * 0.15, reach);

    // Rain, dew at night, and slush while snow comes or goes. Under a closed blanket it is dry.
    const blanket = clamp(climate.uSnow.value.x, 0, 1);
    light.uWet.value = Math.max(0.9 * wet, 0.42 * night, 2 * blanket * (1 - blanket));
    light.uRain.value = this.s.reducedMotion ? 0 : rain;
    const { r, g, b } = this.s.fog.color;
    const shine = lerp(1.35, 2.2, night);
    this.shower.lamps(this.plan.texture, light.uPlan.value);
    this.shower.update(dt, camera, hole.x + origin.x, hole.y + origin.z, origin.x, origin.z, shared.uLift.value, dist, reach, SPLENDOUR[this.level as 1 | 2].rain, this.s.reducedMotion, !extras.rain, [r * shine, g * shine, b * shine]);
    // The last picture is of no use after a jump, or when the scene has moved under it.
    light.uStride.value = this.from.equals(shared.uOrigin.value) ? [dist * 0.006, 0] : [0, 0];
    renderer.setRenderTarget(this.city);
    renderer.render(scene, camera);

    const tan = Math.tan((camera.fov * Math.PI) / 360);
    this.uLens.value = [tan * camera.aspect, tan, camera.near, camera.far];
    // What water mirrors is found by the distances that come out here as well.
    if (extras.corners || this.town) {
      this.cornerMat.uniforms['uReach']!.value = clamp(dist * 0.07, 1.3, 11);
      this.pass(this.cornerMat, this.corners[0]!);
      this.smoothMat.uniforms['uFrom']!.value = this.corners[0]!.texture;
      this.pass(this.smoothMat, this.corners[1]!);
    }

    const down = this.downMat.uniforms;
    if (this.town) {
      down['uFrom']!.value = this.city.texture;
      down['uFloor']!.value = -1;
      this.pass(this.downMat, this.past);
      this.from.copy(shared.uOrigin.value);
      light.uPastView.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    }
    if (extras.glow) this.shine(night);

    const f = this.finishMat.uniforms;
    const snow = clamp(climate.uSnow.value.x, 0, 1);
    f['uGrade']!.value = [lerp(1.04, 1.06, night) * (1 + 0.02 * snow * (1 - night)), extras.glow ? lerp((0.12 + 0.1 * gold) * (1 - 0.7 * snow), 0.42, night) : 0, extras.corners ? 0.95 : 0, lerp(0.24, 0.2, night) * (1 - 0.35 * cover)];
    f['uBlur']!.value = [this.s.orbit > 0 ? SPLENDOUR[this.level as 1 | 2].blur : 0, dist];
    (f['uCool']!.value as Color).setRGB(lerp(0.93, 0.95, gold), lerp(0.98, 0.95, gold), lerp(1.1, 1.16, gold));
    (f['uWarm']!.value as Color).setRGB(lerp(1.03, 1.07, gold), 1, lerp(0.96, 0.89, gold));
    this.pass(this.finishMat, null);
    if (!this.proven && !this.failed) {
      this.proven = true;
      if (this.blank()) {
        this.failed = true;
        console.error('The rich light draws nothing on this device.');
      }
    }
    return !this.failed;
  }

  /** What is brighter than white shines on what is around it: made smaller step by step, and put together again. */
  private shine(night: number): void {
    const { renderer } = this.s;
    const down = this.downMat.uniforms;
    let from: WebGLRenderTarget = this.city;
    this.glow.forEach((g, i) => {
      down['uFrom']!.value = from.texture;
      (down['uTexel']!.value as Vector2).set(1 / from.width, 1 / from.height);
      down['uFloor']!.value = i === 0 ? lerp(1.25, 0.8, night) : 0;
      this.pass(this.downMat, g);
      from = g;
    });
    const up = this.upMat.uniforms;
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    for (let i = GLOWS - 1; i > 0; i--) {
      const g = this.glow[i]!;
      up['uFrom']!.value = g.texture;
      (up['uTexel']!.value as Vector2).set(1 / g.width, 1 / g.height);
      up['uGain']!.value = 0.85;
      this.pass(this.upMat, this.glow[i - 1]!);
    }
    renderer.autoClear = auto;
  }

  /** Bytes of all pictures that are kept, for the statistics. */
  get memory(): number {
    const px = this.w * this.h;
    let n = SKY * SKY * 6 * 8 * 1.33 + PLAN * PLAN * 4;
    // Four samples of colour and depth, and both once more in the end.
    n += px * (4 * 8 + 8);
    for (const c of this.corners) n += c.width * c.height * 4;
    if (this.town) n += this.past.width * this.past.height * 4 * 1.33;
    for (const g of this.glow) n += g.width * g.height * 4;
    return Math.round(n);
  }
}
