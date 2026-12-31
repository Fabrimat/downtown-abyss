/**
 * What is left on the floor where something was eaten: dust, broken edges and scratches, a few planks, splinters
 * and papers, and a torn line where a wall stood. Drawn only, all of it flat and in one draw. It follows from the
 * thing and its number, so it lies the same way after coming back.
 */
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Object3D, PlaneGeometry, ShaderMaterial } from 'three';
import type { Thing, ThingKind } from '../../sim/inside/layout';
import { THINGS } from '../../sim/inside/numbers';
import { disc } from './hole';

/** What a piece is, for the shader. */
export const MARK = { patch: 0, torn: 1, plank: 2, splinter: 3, paper: 4 } as const;
/** The most pieces one thing leaves. */
const MOST = 5;

const PAPERY = new Set<ThingKind>(['desk', 'workdesk', 'copier', 'cabinet', 'console', 'plan', 'papers', 'table', 'meeting', 'boss', 'shelf', 'boxes', 'bin']);
const WOODEN = new Set<ThingKind>(['crate', 'pallet', 'bale', 'bench', 'workbench', 'rack', 'shelf', 'desk', 'table', 'chair', 'barrel', 'counter', 'boss', 'meeting', 'truck']);

/** From 0 to 1, always the same for this thing and this piece of it. */
function dice(i: number, k: number): number {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export class Litter {
  readonly mesh: InstancedMesh;
  private readonly mark: InstancedBufferAttribute;
  private readonly at = new Object3D();
  private count = 0;

  constructor(things: number) {
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.mark = new InstancedBufferAttribute(new Float32Array(things * MOST * 4), 4);
    this.mark.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aMark', this.mark);
    this.mesh = new InstancedMesh(geometry, material(), things * MOST);
    this.mesh.name = 'hall-litter';
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    // Under the shadows of what still stands.
    this.mesh.renderOrder = -2;
  }

  begin(): void {
    this.count = 0;
  }

  /** The traces of thing `i`, which has gone. `grown` from 0 to 1 as it drops. */
  add(t: Thing, i: number, grown: number): void {
    const { a, b } = THINGS[t.kind];
    const turn = (t.turn * Math.PI) / 2;
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    /** A piece at `x`, `z` of the thing's own floor. */
    const put = (kind: number, x: number, z: number, yaw: number, hx: number, hz: number, layer: number): void => {
      this.at.position.set(t.x + x * cos + z * sin, 0.006 + layer * 0.002, t.z - x * sin + z * cos);
      this.at.rotation.set(0, turn + yaw, 0);
      this.at.scale.set(hx * 2 * grown, 1, hz * 2 * grown);
      this.at.updateMatrix();
      this.mesh.setMatrixAt(this.count, this.at.matrix);
      this.mark.setXYZW(this.count, kind, dice(i, 0), hx, hz);
      this.count++;
    };
    const wall = t.kind === 'wall' || t.kind === 'backwall' || t.kind === 'pane';
    if (wall) put(MARK.torn, 0, 0, 0, a + 0.1, 0.55, 0);
    else put(MARK.patch, 0, 0, 0, a + 0.35, b + 0.35, 0);
    const big = a * b > 0.5;
    const spot = (k: number): [number, number, number] => [(dice(i, k) * 2 - 1) * a, (dice(i, k + 1) * 2 - 1) * (wall ? 0.7 : b), dice(i, k + 2) * Math.PI * 2];
    if (WOODEN.has(t.kind)) {
      put(MARK.plank, ...spot(1), 0.75 + dice(i, 4) * 0.45, 0.15, 1);
      if (big) put(MARK.splinter, ...spot(5), 0.45, 0.14, 2);
    } else if (!wall || dice(i, 1) < 0.6) {
      put(MARK.splinter, ...spot(5), 0.45, 0.14, 2);
      if (big && !wall) put(MARK.splinter, ...spot(9), 0.3, 0.1, 2);
    }
    if (PAPERY.has(t.kind)) {
      put(MARK.paper, ...spot(13), 0.36, 0.27, 3);
      if (big) put(MARK.paper, ...spot(17), 0.36, 0.27, 3);
    }
  }

  end(): void {
    const n = this.count;
    this.mesh.count = n;
    this.mesh.visible = n > 0;
    for (const [attribute, size] of [[this.mesh.instanceMatrix, 16], [this.mark, 4]] as const) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0, n * size);
      attribute.needsUpdate = true;
    }
  }
}

function material(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'hall-litter',
    transparent: true,
    depthWrite: false,
    uniforms: { ...disc },
    vertexShader: /* glsl */ `
attribute vec4 aMark;
varying vec4 vMark;
varying vec2 vU, vW;
void main(){
  vMark = aMark;
  vU = position.xz * 2.;
  vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
  vW = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uDisc;
varying vec4 vMark;
varying vec2 vU, vW;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
void main(){
  if (length(vW - uDisc.xy) < uDisc.z) discard;
  float kind = vMark.x, seed = vMark.y * 37.;
  vec2 half_ = vMark.zw, p = vU * half_;
  float soft = max(fwidth(p.x), fwidth(p.y));
  vec3 dark = vec3(.13, .09, .08), light = vec3(.93, .89, .8);
  vec3 c = dark;
  float a = 0.;
  if (kind < .5) {
    // Dust, thickest in the middle.
    float n = noise(p * 1.7 + seed) * .6 + noise(p * 5. + seed) * .4;
    a = smoothstep(1.05, .35, length(vU) + (n - .5) * .9) * (.2 + .25 * n);
    c = vec3(.36, .28, .2);
    // The edge of what stood here, broken off in places.
    vec2 rim = half_ - .35;
    vec2 q = abs(p) - rim + (vec2(noise(p * 3.1 + seed), noise(p * 2.7 - seed)) - .5) * .34;
    float edge = abs(max(q.x, q.y));
    float line = smoothstep(.09 + soft, .05, edge) * step(.42, noise(p * 1.3 + seed * 2.));
    c = mix(c, dark, line);
    a = max(a, line * .65);
    // Two or three scratches, dragged the same way, with a light rim.
    float way = seed * 1.7;
    vec2 r = mat2(cos(way), sin(way), -sin(way), cos(way)) * p;
    float len = min(half_.x, half_.y);
    // Not on every patch, or the floor is all one pattern.
    for (int k = 0; k < 3 && fract(vMark.y * 13.) > .45; k++) {
      float o = (float(k) - 1.) * len * .34;
      float d = abs(r.y - o - .06 * sin(r.x * 4. + seed + float(k)));
      float on = step(abs(r.x - (hash(vec2(seed, float(k))) - .5) * len), len * (.35 + .4 * hash(vec2(float(k), seed))));
      float s = smoothstep(.04 + soft, .015, d) * on;
      float h = smoothstep(.035 + soft, .01, abs(d - .07)) * on;
      c = mix(mix(c, light, h), dark, s);
      a = max(a, max(s * .6, h * .35));
    }
    // Grit.
    float grit = step(.945, hash(floor(p * 4.5) + seed)) * step(length(vU), .9);
    c = mix(c, light * .8, grit);
    a = max(a, grit * .4);
  } else if (kind < 1.5) {
    // A wall torn off at its foot: a jagged dark line, its broken stones beside it.
    float z = p.y - (noise(vec2(p.x * 2.3 + seed, 1.)) - .5) * .4;
    float line = smoothstep(.17 + soft, .11, abs(z) + .1 * noise(vec2(p.x * 7., seed)));
    float chip = step(.7, hash(floor(p * 5.5) + seed)) * smoothstep(.5, .15, abs(p.y)) * (1. - line);
    float lit = smoothstep(.05 + soft, .02, abs(z - .2)) * step(.35, noise(vec2(p.x * 3., seed)));
    c = mix(mix(dark, light, chip), light, lit);
    a = max(line * .85, max(chip * .8, lit * .7));
    a *= smoothstep(1., .93, abs(vU.x));
  } else if (kind < 2.5) {
    // A plank with a ragged end and its grain.
    float end = .82 + .16 * noise(vec2(vU.y * 4. + seed, seed));
    a = step(abs(vU.x), end);
    c = vec3(.62, .43, .24) * (.9 + .2 * noise(vec2(p.x * 2., p.y * 22.) + seed));
    c = mix(c, dark, smoothstep(.55, .95, abs(vU.y)) * .6);
  } else if (kind < 3.5) {
    // A splinter, wide at one end and sharp at the other.
    a = step(abs(vU.y + (noise(vec2(p.x * 9., seed)) - .5) * .5), .8 * (1. - (vU.x * .5 + .5)));
    c = mix(dark * 1.7, light * .75, step(.55, fract(vMark.y * 7.)));
  } else {
    // A sheet of paper with its lines.
    a = step(max(abs(vU.x), abs(vU.y)), .9);
    float text = step(.62, fract(vU.y * 2.6)) * step(abs(vU.x), .65) * step(abs(vU.y), .7);
    c = mix(light * 1.06, vec3(.4, .42, .5), text * .7);
    c = mix(c, dark, step(.78, max(abs(vU.x), abs(vU.y))) * .25);
  }
  if (a < .02) discard;
  gl_FragColor = vec4(c, a);
  #include <colorspace_fragment>
}`,
  });
}
