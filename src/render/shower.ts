/**
 * Rain. Showers are only something to look at, in the rich light: the rules of the game know nothing
 * of them. When they come follows from the city and the second of the run, so a run that is taken up
 * again finds the same weather. A thunderstorm brings its own rain, in every light and with every
 * setting: there is no lightning without it. One draw call, and the graphics card works out how the
 * drops fall.
 */
import { DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type PerspectiveCamera, type Texture } from 'three';
import { clamp, smoothstep } from '../core/math';
import { hash01 } from '../core/rng';
import { shared } from './materials';

/** Seconds that can have one shower in them. */
export const SPELL = 150;
const CHANCE = 0.5;
const MOST = 4000;
/** Share of the drops that stays when motion is reduced. */
const CALM = 0.3;
/** And share of those of a thunderstorm for those who have switched showers off. */
const FEW = 0.4;
/** Share of all drops in the plain light, where a thunderstorm is the only rain. */
export const PLAIN = 0.9;
/** Fewer than this in heavy rain and nobody would notice it. */
const LEAST = 900;

export interface Sky {
  /** How hard it rains, and how wet the streets are. Both 0 to 1. */
  rain: number;
  wet: number;
  /** Clouds in front of the sun. They come before the rain and leave after it. */
  cover: number;
}

/** Rain at a second of the run. `cold` from 0 to 1: with coats and hats comes snow instead, see drift.ts. */
export function showerAt(seed: number, time: number, cold: number, out: Sky = { rain: 0, wet: 0, cover: 0 }): Sky {
  out.rain = out.wet = out.cover = 0;
  const chance = CHANCE * (1 - smoothstep(0.5, 0.75, cold));
  const now = Math.floor(time / SPELL);
  // The streets may still be wet from the one before.
  for (let n = Math.max(0, now - 1); n <= now; n++) {
    // Some only drizzle. The chance changes with the season, also while it rains, so it must not cut one off.
    const force = clamp((chance - hash01(seed, n, 41)) / 0.1, 0, 1);
    if (force === 0) continue;
    const from = n * SPELL + 25 + 60 * hash01(seed, n, 42);
    const to = from + 35 + 25 * hash01(seed, n, 43);
    out.rain = Math.max(out.rain, force * smoothstep(from, from + 7, time) * (1 - smoothstep(to - 9, to, time)));
    out.wet = Math.max(out.wet, force * smoothstep(from + 1, from + 15, time) * (1 - smoothstep(to - 4, to + 60, time)));
    out.cover = Math.max(out.cover, force * smoothstep(from - 12, from + 3, time) * (1 - smoothstep(to - 6, to + 12, time)));
  }
  return out;
}

/** How hard it rains in a thunderstorm. `gloom` from 0 to 1, see storm.ts: its rain starts before the first bolt and ends after the last. */
export const pourOf = (gloom: number): number => smoothstep(0.45, 1, gloom);

/** How many drops there are. `share`: of all, as the light and the device allow. `calm`: motion is reduced, `few`: no showers wanted. */
export const dropsOf = (rain: number, share: number, calm: boolean, few: boolean): number => Math.round(Math.max(LEAST, MOST * clamp(share, 0, 1) * Math.min(calm ? CALM : 1, few ? FEW : 1)) * rain);

export class Shower {
  readonly mesh: Mesh;
  readonly now: Sky = { rain: 0, wet: 0, cover: 0 };
  /** Rain that never stops, for pictures. */
  always = false;
  readonly geometry = new InstancedBufferGeometry();
  private readonly uniforms = {
    ...shared,
    /** The light of the lamps on the ground, only in the rich light. See `lamps`. */
    uPools: { value: null as Texture | null },
    uPlan: { value: [0, 0, 1] },
    uHaze: { value: new Vector3() },
    uCentre: { value: new Vector3() },
    uBox: { value: new Vector3(1, 1, 1) },
    /** How far they have fallen and the hole has travelled, in boxes. */
    uShift: { value: new Vector3() },
    /** The way of a drop while it is seen. */
    uFall: { value: new Vector3(0, -1, 0) },
    uWidth: { value: 0.02 },
  };
  private x = NaN;
  private z = NaN;

  constructor() {
    const quad = new PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    const seeds = new Float32Array(MOST * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = hash01(7, i, 44);
    this.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4));
    this.geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
attribute vec4 aSeed;
uniform sampler2D uPools;
uniform vec3 uCentre, uBox, uShift, uFall, uPlan, uHaze;
uniform float uWidth;
varying vec2 vP;
varying vec4 vDrop;
void main(){
  vec3 f = fract(aSeed.xyz + vec3(uShift.x, uShift.y * (.8 + .4 * aSeed.w), uShift.z));
  vec3 w = uCentre + (f - vec3(.5, 0., .5)) * uBox;
  float fade = smoothstep(0., .07, f.x) * smoothstep(1., .93, f.x) * smoothstep(0., .07, f.z) * smoothstep(1., .93, f.z) * smoothstep(1., .85, f.y);
  vec4 a = viewMatrix * vec4(w, 1.), b = viewMatrix * vec4(w - uFall * (.7 + .6 * aSeed.w), 1.);
  // Across the way it takes on the screen.
  vec2 way = b.xy * a.z - a.xy * b.z;
  vec2 side = vec2(-way.y, way.x) / max(length(way), .0001);
  vec4 mv = mix(a, b, position.y * .5 + .5);
  mv.xy += side * position.x * uWidth;
  gl_Position = projectionMatrix * mv;
  vP = position.xy;
  // Drops shine where they fall through the light of a lamp.
  vec2 q = (w.xz - uPlan.xy) / uPlan.z;
  vec3 lamps = textureLod(uPools, q * .5 + .5, 0.).rgb * step(max(abs(q.x), abs(q.y)), 1.) * smoothstep(6.5, .5, w.y - uCentre.y);
  vDrop = vec4(uHaze + lamps * 2.6, fade * (.6 + .4 * aSeed.w));
}`,
      fragmentShader: /* glsl */ `
varying vec2 vP;
varying vec4 vDrop;
void main(){
  float a = (1. - vP.x * vP.x) * smoothstep(-1., .6, -vP.y) * smoothstep(1., .8, abs(vP.y)) * vDrop.a * .34;
  gl_FragColor = vec4(vDrop.rgb, a);
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
  }

  /** The picture of the lamps from above, and what part of the city it shows. Without one there are none. */
  lamps(pools: Texture | null, plan: number[] = [0, 0, 1]): void {
    this.uniforms.uPools.value = pools;
    this.uniforms.uPlan.value = plan;
  }

  /**
   * What the sky does now. Before anything of the picture is drawn. A thunderstorm comes on top, from 0 to 1: how
   * dark its clouds are, how wet the streets are, and how far the storm itself is. `cold` only keeps showers away:
   * where there is lightning it rains.
   */
  tell(seed: number, time: number, cold: number, storm = 0, damp = 0, gloom = storm): Sky {
    const { now } = this;
    if (this.always) now.rain = now.wet = now.cover = 1;
    else showerAt(seed, time, cold, now);
    now.cover = Math.max(now.cover, storm);
    now.rain = Math.max(now.rain, pourOf(gloom));
    now.wet = Math.max(now.wet, damp);
    return now;
  }

  /**
   * Lets it fall over the land in the picture. `x`, `z`: where the camera looks in the world, `ox`, `oz`:
   * where the scene begins, `lift`: height of the ground there, `reach`: metres of land in the picture.
   */
  update(dt: number, camera: PerspectiveCamera, x: number, z: number, ox: number, oz: number, lift: number, dist: number, reach: number, share: number, calm: boolean, few: boolean, haze: readonly [number, number, number]): void {
    const { rain } = this.now;
    this.mesh.visible = rain > 0.01;
    const u = this.uniforms;
    if (!this.mesh.visible) {
      u.uShift.value.y = 0;
      return;
    }
    const box = u.uBox.value.set(reach * 1.5 * Math.max(1, camera.aspect), dist * 0.6, reach * 2.2);
    u.uCentre.value.set(x - ox, lift, z - oz - reach * 0.3);
    u.uHaze.value.set(...haze);
    // As seen from far away, so a large hole does not look through a curtain.
    const fall = dist * (calm ? 0.35 : 1.5);
    u.uFall.value.set(-0.16, -1, 0.05).multiplyScalar(dist * (calm ? 0.02 : 0.045));
    u.uWidth.value = dist * 0.0011;
    const travels = Math.abs(x - this.x) + Math.abs(z - this.z) < 60;
    const s = u.uShift.value;
    s.x = (s.x + ((travels ? this.x - x : 0) - dt * fall * 0.16) / box.x) % 1;
    s.z = (s.z + ((travels ? this.z - z : 0) + dt * fall * 0.05) / box.z) % 1;
    // Every drop falls at a pace of its own, so this only starts again after the shower.
    s.y -= (dt * fall) / box.y;
    this.x = x;
    this.z = z;
    this.geometry.instanceCount = dropsOf(rain, share, calm, few);
  }
}
