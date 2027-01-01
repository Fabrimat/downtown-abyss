/**
 * The floor of the hall and the hole in it. The floor leaves out the disc of the hole, below it hangs the shaft in
 * the layers of the city's abyss, and in it the same eyes. Everything flat on the floor is painted by its shader,
 * so that nothing lies over the hole.
 */
import { BackSide, CircleGeometry, Color, CylinderGeometry, DataTexture, Group, Mesh, PlaneGeometry, RGFormat, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { damp } from '../../core/math';
import { areaAt, type Floor, type Rect } from '../../sim/inside/layout';
import { boxed } from '../../sim/inside/plan';
import type { Visitor } from '../../sim/inside/room';
import { Eyes, type Mood } from '../eyes';
import { wallUniforms } from '../materials';
import { GROUND, LOOKS } from './looks';

const DEPTH = 2.3;

/** Middle and width of the hole, shared by all that leaves it free. */
export const disc = { uDisc: { value: new Vector3(0, 0, 1) } };

/** Areas that the floor can tell apart. */
const AREAS = 16;

/** Rugs and marked places that the floor can paint. */
const RUGS = 48;

/** Corners of the main way that the floor can paint. */
const BENDS = 8;
/** Metres of floor to one dot of its map. */
const DOT = 0.125;
/** What the map says on the main way, outside the building, and in a court under the sky. */
const NONE = 255;
const OUT = 254;
const YARD = 253;
/** Metres from a wall in which the floor gets darker. */
const DIM = 2.5;
/** Metres the floor and its map go on beyond the hall: more than `DIM`, so that at their edge there is no shade. */
const MARGIN = 3;

/** The colour of a rug: that of the area it lies in. */
function rugTone(floor: Floor, r: Rect): number {
  const a = areaAt(floor, (r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2);
  return a ? LOOKS[a.id].rug : LOOKS.anteroom.rug;
}

/**
 * Which area each piece of the floor belongs to, and how near a wall it is. The outlines have any shape, so the
 * shader looks both up.
 */
function floorMap(floor: Floor): DataTexture {
  const [wide, deep] = [floor.w + MARGIN * 2, floor.d + MARGIN * 2];
  const w = Math.ceil(wide / DOT);
  const h = Math.ceil(deep / DOT);
  const data = new Uint8Array(w * h * 2);
  const shell = floor.shell ?? boxed(floor.w, floor.d);
  for (let i = 0; i < data.length; i += 2) {
    data[i] = OUT;
    data[i + 1] = 255;
  }
  const fill = (outline: readonly (readonly [number, number])[], what: number): void => {
    for (let j = 0; j < h; j++) {
      const z = (j + 0.5) * DOT - deep / 2;
      const cuts: number[] = [];
      outline.forEach(([ax, az], i) => {
        const [bx, bz] = outline[(i + 1) % outline.length]!;
        if (az > z !== bz > z) cuts.push(((bx - ax) * (z - az)) / (bz - az) + ax);
      });
      cuts.sort((p, q) => p - q);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const [from, to] = [cuts[k]!, cuts[k + 1]!].map((x) => Math.round((x + wide / 2) / DOT)) as [number, number];
        for (let i = from; i < to; i++) data[(j * w + i) * 2] = what;
      }
    }
  };
  // The outer ring, then what is not of the building, then the areas. What is left is the main way.
  shell.forEach((ring, k) => fill(ring.map(({ a }) => a), k === 0 ? NONE : YARD));
  floor.areas?.forEach(({ outline }, area) => fill(outline, area));
  for (const { a, b } of shell.flat()) {
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const cell = (v: number, half: number, most: number): number => Math.min(most, Math.max(0, Math.round((v + half) / DOT)));
    const [i0, i1] = [cell(Math.min(a[0], b[0]) - DIM, wide / 2, w), cell(Math.max(a[0], b[0]) + DIM, wide / 2, w)];
    const [j0, j1] = [cell(Math.min(a[1], b[1]) - DIM, deep / 2, h), cell(Math.max(a[1], b[1]) + DIM, deep / 2, h)];
    for (let j = j0; j < j1; j++) {
      for (let i = i0; i < i1; i++) {
        const [x, z] = [(i + 0.5) * DOT - wide / 2 - a[0], (j + 0.5) * DOT - deep / 2 - a[1]];
        const t = Math.min(1, Math.max(0, (x * dx + z * dz) / (dx * dx + dz * dz)));
        const near = (Math.hypot(x - dx * t, z - dz * t) / DIM) * 255;
        const at = (j * w + i) * 2 + 1;
        if (near < data[at]!) data[at] = near;
      }
    }
  }
  const map = new DataTexture(data, w, h, RGFormat);
  map.unpackAlignment = 1;
  map.needsUpdate = true;
  return map;
}

const lit = (hex: number): { value: Color } => ({ value: new Color(hex) });

function floorMaterial(floor: Floor): ShaderMaterial {
  const { door, vault, way = [] } = floor;
  const areas = floor.areas ?? [];
  const rugs = floor.rugs ?? [];
  const nowhere = (): Vector4 => new Vector4(1e4, 1e4, 1e4, 1e4);
  return new ShaderMaterial({
    name: 'hall-floor',
    uniforms: {
      ...disc,
      uGlow: wallUniforms.uGlow,
      uMap: { value: floorMap(floor) },
      uTone: { value: Array.from({ length: AREAS }, (_, i) => new Color(areas[i] ? LOOKS[areas[i]!.id].floor : 0)) },
      uKind: { value: Array.from({ length: AREAS }, (_, i) => (areas[i] ? LOOKS[areas[i]!.id].pattern : 0)) },
      uRugs: { value: Array.from({ length: RUGS }, (_, i) => (rugs[i] ? new Vector4(rugs[i]!.x0, rugs[i]!.z0, rugs[i]!.x1, rugs[i]!.z1) : nowhere())) },
      uRugTone: { value: Array.from({ length: RUGS }, (_, i) => new Color(rugs[i] ? rugTone(floor, rugs[i]!) : 0)) },
      // The last corner again and again: stretches without any length.
      uWay: { value: Array.from({ length: BENDS }, (_, i) => new Vector2(...(way[Math.min(i, way.length - 1)] ?? [1e4, 1e4]))) },
      uDoor: { value: new Vector3(door?.x ?? 1e4, door?.z ?? 1e4, door?.half ?? 0) },
      uVault: { value: vault ? new Vector4(vault.x0, vault.z0, vault.x1, vault.z1) : new Vector4(1e4, 1e4, 1e4, 1e4) },
      uHalf: { value: new Vector2(floor.w / 2 + MARGIN, floor.d / 2 + MARGIN) },
      uGround: lit(GROUND),
      uPave: lit(0xc4bcab),
      uMoss: lit(0x6f9a5c),
      uStone: lit(0xa7a196),
      uLane: lit(0xd8cfb8),
      uYellow: lit(0xf0b63c),
      uNavy: lit(0x3b4a6b),
    },
    vertexShader: /* glsl */ `
varying vec2 vP;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uDisc, uDoor, uGlow;
uniform highp sampler2D uMap;
uniform vec3 uTone[${AREAS}];
uniform float uKind[${AREAS}];
uniform vec4 uRugs[${RUGS}];
uniform vec3 uRugTone[${RUGS}];
uniform vec4 uVault;
uniform vec2 uWay[${BENDS}];
uniform vec2 uHalf;
uniform vec3 uStone, uLane, uYellow, uNavy, uGround, uPave, uMoss;
varying vec2 vP;
float within(vec2 p, vec2 half_, float w){ vec2 e = smoothstep(half_ + w, half_ - w, abs(p)); return e.x * e.y; }
float joint(float v, float every, float w){ return smoothstep(every * .5 - .05 - w, every * .5 - .05 + w, abs(fract(v / every) - .5) * every); }
vec3 ground(vec3 c, float kind, vec2 p, float w){
  if (kind < .5) return c * (1. - .1 * max(joint(p.x, 4., w), joint(p.y, 4., w)));
  if (kind < 1.5) {
    float row = floor(p.y / .8);
    return c * (.95 + .09 * fract(row * .37)) * (1. - .14 * max(joint(p.y, .8, w), joint(p.x + row * 1.7, 4., w)));
  }
  if (kind < 2.5) return c * (mod(floor(p.x / 1.6) + floor(p.y / 1.6), 2.) < .5 ? 1.06 : .86);
  if (kind < 3.5) return c * (1. - .16 * max(joint(p.x, 1.4, w), joint(p.y, 1.4, w)));
  if (kind < 4.5) return c * (.96 + .08 * step(.5, fract(sin(dot(floor(p * 3.), vec2(12.9, 78.2))) * 437.5)) * smoothstep(.2, .05, w));
  return c * (1. - .2 * max(joint(p.x, 2.4, w), joint(p.y, 2.4, w))) * (1. + .08 * step(.5, fract((p.x + p.y) * .7)) * smoothstep(.3, .1, w));
}
void main(){
  float away = length(vP - uDisc.xy);
  if (away < uDisc.z) discard;
  float w = max(fwidth(vP.x), fwidth(vP.y));
  vec2 told = texture2D(uMap, vP / (uHalf * 2.) + .5).rg;
  int area = int(told.r * 255. + .5);
  // Under the sky: the ground around the building, and in its courts paving with moss between the stones. Each has a
  // little shade beside the wall, which itself stands just outside the line of the outline.
  if (area == ${OUT} || area == ${YARD}) {
    vec3 open_ = area == ${OUT} ? uGround : mix(uPave, uMoss, max(joint(vP.x, 1.2, w), joint(vP.y, 1.2, w)));
    gl_FragColor = vec4(open_ * mix(.68, 1., smoothstep(.2, .9, told.g)), 1.);
    #include <colorspace_fragment>
    return;
  }
  vec3 c = area < ${AREAS} ? ground(uTone[area], uKind[area], vP, w) : ground(uWay[0].x < 1e3 ? uLane : uStone, 0., vP, w);
  // Rugs, each with a light line along its edge.
  for (int i = 0; i < ${RUGS}; i++) {
    vec4 r = uRugs[i];
    vec2 m_ = (r.xy + r.zw) * .5, h_ = (r.zw - r.xy) * .5;
    float in_ = within(vP - m_, h_, w);
    c = mix(c, uRugTone[i], in_);
    c = mix(c, mix(uRugTone[i], vec3(1.), .5), within(vP - m_, h_ - .3, w) - within(vP - m_, h_ - .5, w));
  }
  // Where to go, from the door to the boss: a yellow line on either side, and arrows between them.
  float off = 1e4, aside = 0., gone = 0., so_far = 0.;
  for (int i = 0; i < ${BENDS - 1}; i++) {
    vec2 to = uWay[i + 1] - uWay[i], at = vP - uWay[i];
    float long_ = length(to);
    if (long_ < .01) continue;
    to /= long_;
    float along = dot(at, to), near = length(at - to * clamp(along, 0., long_));
    if (near < off) { off = near; aside = abs(at.x * to.y - at.y * to.x); gone = so_far + along; }
    so_far += long_;
  }
  if (vP.y > uVault.w) {
    c = mix(c, uYellow, smoothstep(.16 + w, .16 - w, abs(off - 3.4)));
    c = mix(c, uYellow, .8 * step(abs(fract(gone / 9.) * 9. - 5. + aside * .8), .45) * step(aside, 1.5) * step(off, 1.6));
  }
  // The golden border of the boss's carpet.
  vec2 mid = (uVault.xy + uVault.zw) * .5, size = (uVault.zw - uVault.xy) * .5 - vec2(10., 1.6);
  c = mix(c, uYellow, within(vP - mid, size, w) - within(vP - mid, size - .25, w));
  // The way out: a lit mat with stripes and an arrow, so that it is not told by its colour alone.
  vec2 m = vP - vec2(uDoor.x, uDoor.y - 2.);
  float mat = within(m, vec2(uDoor.z, 2.), w);
  float stripe = step(.5, fract((m.x + m.y) * .9));
  vec3 lamp = mix(uYellow, uNavy, stripe * step(uDoor.z - .55, abs(m.x)));
  lamp = mix(lamp, vec3(1.), .25);
  float head = step(.1, m.y) * step(abs(m.x), (1.6 - m.y) * .95) * step(m.y, 1.6);
  float shaft = within(m - vec2(0., -.65), vec2(.38, .85), w);
  lamp = mix(lamp, uNavy, max(head, shaft));
  c = mix(c, lamp, mat);
  // Darker towards the walls, and around the hole a lip with the glow from below.
  c *= mix(1., .84 + .16 * smoothstep(0., 1., told.g), 1. - mat);
  float out_ = away - uDisc.z;
  c = mix(c, uNavy * .25, smoothstep(.55, .0, out_) * .75);
  c = mix(c, uGlow, smoothstep(.16 + w, .16 - w, out_));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  });
}

function shaftMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'hall-shaft',
    side: BackSide,
    uniforms: { uStrata: wallUniforms.uStrata, uGlow: wallUniforms.uGlow },
    vertexShader: /* glsl */ `
varying vec3 vL;
void main(){
  vL = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uStrata[5];
uniform vec3 uGlow;
varying vec3 vL;
void main(){
  float a = atan(vL.z, vL.x);
  float depth = -vL.y;
  float wob = depth + .045 * sin(a * 3. + 1.) + .03 * sin(a * 7.);
  float s = .013;
  vec3 c = uStrata[0];
  c = mix(c, uStrata[1], smoothstep(.085 - s, .085 + s, wob));
  c = mix(c, uStrata[2], smoothstep(.24 - s, .24 + s, wob));
  c = mix(c, uStrata[3], smoothstep(.44 - s, .44 + s, wob));
  c = mix(c, uStrata[4], smoothstep(.68 - s, .68 + s, wob));
  float band = fract(wob * 11.);
  c *= .84 + .24 * smoothstep(.0, .35, band) - .16 * smoothstep(.8, 1., band);
  float dark = pow(1. - clamp(depth, 0., 1.), 1.35);
  c *= mix(.62 + .38 * sin(a + 2.6), 1., .3) * (dark * 1.05 + .05);
  float deep = smoothstep(.25, 1., depth);
  c += uGlow * deep * deep * .45;
  if (depth > .985) c = uStrata[4] * .25 + uGlow * .4;
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  });
}

export class Hole {
  readonly floor: Mesh;
  /** The shaft and the eyes, at the hole. */
  readonly group = new Group();
  private readonly shaft = new Group();
  private readonly eyes = new Eyes();
  private readonly mood: Mood = { hungry: false, hurt: false, busy: false, gape: 0, x: 0, z: 0 };
  private hurt = 0;
  private clock = 0;

  constructor(floor: Floor) {
    this.floor = new Mesh(new PlaneGeometry(floor.w + MARGIN * 2, floor.d + MARGIN * 2).rotateX(-Math.PI / 2), floorMaterial(floor));
    const mat = shaftMaterial();
    const wall = new CylinderGeometry(1, 0.88, 1, 40, 1, true).translate(0, -0.5, 0).scale(1, DEPTH, 1);
    const bottom = new CircleGeometry(0.9, 24).rotateX(Math.PI / 2).translate(0, -DEPTH, 0);
    // The bottom is told by its height, so it may be a shade lower than the shader reads.
    for (const geometry of [wall, bottom]) {
      const at = geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) / DEPTH);
      this.shaft.add(new Mesh(geometry, mat));
    }
    this.group.add(this.shaft, this.eyes);
  }

  /** `gape` is 1 right after something went down. */
  update(dt: number, me: Visitor, calm: boolean, gape: number): void {
    this.clock += dt;
    disc.uDisc.value.set(me.x, me.z, me.r);
    this.group.position.set(me.x, 0, me.z);
    this.shaft.scale.set(me.r, me.r * DEPTH, me.r);
    const speed = Math.hypot(me.vx, me.vz);
    const lx = speed > 0.5 ? me.vx / (speed + 2) : Math.sin(this.clock * 0.6) * 0.5;
    const lz = speed > 0.5 ? me.vz / (speed + 2) : Math.sin(this.clock * 0.43) * 0.4;
    const follow = damp(7, dt);
    this.mood.x += (lx - this.mood.x) * follow;
    this.mood.z += (lz - this.mood.z) * follow;
    const size = me.r * (0.9 + gape * 0.22);
    this.eyes.scale.setScalar(size);
    this.eyes.position.set(this.mood.x * me.r * 0.12, -me.r * 0.95, -me.r * 0.42 + this.mood.z * me.r * 0.1);
    this.eyes.rotation.x = -1.012 * 0.92;
    this.mood.hurt = me.hurt > this.hurt;
    this.hurt = me.hurt;
    this.mood.gape = gape;
    this.eyes.blink.calm = calm;
    this.eyes.update(dt, this.mood);
  }
}
