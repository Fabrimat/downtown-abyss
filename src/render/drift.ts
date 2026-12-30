/**
 * What drifts through the air: petals, leaves, snowflakes, and on summer nights and in the Long Night small lights.
 * One draw call. The particles fill a box over the ground that is a little larger than the
 * picture and wrap around at its sides, so they stay where they are while the camera travels,
 * and all their motion is worked out by the graphics card.
 */
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, Vector3, Vector4 } from 'three';
import type { Lens } from '../sim/lens';
import type { Weather } from '../sim/seasons';
import { shared } from './materials';
import { FALL } from './season';

const MOST = 620;
/** Share of the particles that stays when motion is reduced. */
const CALM = 0.22;
/** Shares of the particles that can be petals or leaves, and flakes. The rest are motes. */
const LEAVES = 0.13;
const FLAKES = 0.8;

export class Drift {
  readonly mesh: Mesh;
  private readonly geometry = new InstancedBufferGeometry();
  private readonly uniforms = {
    ...shared,
    uAir: { value: new Vector4() },
    uCentre: { value: new Vector3() },
    uBox: { value: new Vector3(1, 1, 1) },
    /** How far the wind, the fall and the travels of the hole have moved them, in boxes. */
    uShift: { value: new Vector3() },
    /** Size on the scale of the picture, and how much they swing. */
    uStyle: { value: new Vector3(1, 1, 0) },
  };
  private x = NaN;
  private z = NaN;

  constructor() {
    const quad = new PlaneGeometry(2, 2);
    this.geometry.index = quad.index;
    this.geometry.setAttribute('position', quad.getAttribute('position'));
    const seeds = new Float32Array(MOST * 4);
    // Evenly spread and always the same.
    for (let i = 0; i < seeds.length; i++) seeds[i] = (Math.sin(i * 12.9898 + (i % 4) * 78.233) * 43758.5453) % 1;
    for (let i = 0; i < seeds.length; i++) if (seeds[i]! < 0) seeds[i]! += 1;
    this.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 4).setUsage(DynamicDrawUsage));
    this.geometry.instanceCount = 0;
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
attribute vec4 aSeed;
uniform vec4 uAir;
uniform vec3 uCentre, uBox, uShift, uStyle;
uniform float uTime;
varying vec2 vP;
varying float vFade;
flat varying float vKind;
flat varying float vHue;
void main(){
  // Every kind has a range of its own, and the season says how much of it is there. So nothing turns
  // into something else on its way down. Petals and leaves are never out together and share one.
  float at = aSeed.w, size = 0.;
  vKind = at < ${LEAVES} ? step(uAir.x, uAir.y) : at < ${LEAVES} + ${FLAKES} ? 2. : 3.;
  float from = vKind < 1.5 ? 0. : vKind < 2.5 ? ${LEAVES} : ${LEAVES} + ${FLAKES};
  float much = vKind < 1.5 ? max(uAir.x, uAir.y) : vKind < 2.5 ? uAir.z : uAir.w;
  // Nobody comes or goes at full size.
  size = smoothstep(0., min(.05, .4 * much) + .0001, from + much - at) * (vKind < .5 ? .72 : vKind < 1.5 ? 1.15 : vKind < 2.5 ? .85 : .7);
  vHue = fract(aSeed.w * 91.7);
  float pace = vKind > 2.5 ? .25 : vKind > 1.5 ? .8 + .5 * vHue : vKind > .5 ? .62 + .3 * vHue : .4 + .3 * vHue;
  float t = uTime * (.6 + vHue);
  vec3 f = fract(aSeed.xyz + vec3(uShift.x, uShift.y * pace, uShift.z));
  vec3 sway = vec3(sin(t * 1.3 + aSeed.x * 40.), .35 * sin(t * 2.1 + aSeed.y * 40.), cos(t * 1.1 + aSeed.z * 40.)) * uStyle.y * (vKind > 1.5 ? .35 : 1.);
  vec3 w = uCentre + (f - vec3(.5, 0., .5)) * uBox + sway * uStyle.x * 5.;
  vFade = smoothstep(0., .07, f.x) * smoothstep(1., .93, f.x) * smoothstep(0., .07, f.z) * smoothstep(1., .93, f.z) * smoothstep(1., .82, f.y) * smoothstep(0., .05, f.y);
  vP = position.xy;
  vec2 q = position.xy;
  if (vKind < 1.5) {
    // Petals and leaves turn over as they fall.
    float a = t * 1.7 * uStyle.y + aSeed.z * 6.3;
    q.x *= .35 + .65 * abs(cos(t * 2.3 * uStyle.y + aSeed.x * 6.3));
    q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a));
  }
  vec4 mv = viewMatrix * vec4(w, 1.);
  mv.xy += q * size * uStyle.x * (.75 + .5 * aSeed.x);
  gl_Position = size * vFade < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv;
}`,
      fragmentShader: /* glsl */ `
${FALL}
uniform float uTime, uNight;
varying vec2 vP;
varying float vFade;
flat varying float vKind;
flat varying float vHue;
void main(){
  float d = length(vP), day = 1. - .58 * uNight;
  vec4 o;
  if (vKind < .5) o = vec4(petalColour(vHue) * day, smoothstep(1., .85, length(vP * vec2(1.35, 1.))));
  else if (vKind < 1.5) {
    // Pointed at both ends, with a rib.
    float leaf = 1. - abs(vP.y) - pow(abs(vP.x) * 1.45, 1.6);
    o = vec4(fallColour(vHue) * (abs(vP.x) < .07 ? .75 : 1.) * day, smoothstep(.0, .12, leaf));
  } else if (vKind < 2.5) o = vec4(vec3(.95, .98, 1.) * (1. - .3 * uNight), smoothstep(1., .35, d) * .95);
  else {
    float blink = .5 + .5 * sin(uTime * (1. + vHue) + vHue * 60.);
    float lit = uNight * blink * blink;
    o = vec4(mix(vec3(1., .98, .88), vec3(.85, 1., .3), uNight), smoothstep(.45, .1, d) * mix(.55, lit, uNight) + smoothstep(1., .0, d) * .45 * lit);
  }
  o.a *= vFade;
  if (o.a < .02) discard;
  gl_FragColor = o;
  #include <colorspace_fragment>
}`,
    });
    this.mesh = new Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  /** `lights`: so many of the small lights at least. `ox`, `oz`: where scene space starts in the world. `effects`: share of particles. */
  update(w: Weather, lights: number, dt: number, lens: Lens, aspect: number, ox: number, oz: number, effects: number, calm: boolean): void {
    const u = this.uniforms;
    const { x, z, dist } = lens;
    // The ground in the picture, from its near to its far edge, with some room around it.
    const half = (lens.fov * Math.PI) / 360;
    const top = Math.max(0.35, lens.pitch - half);
    const above = lens.y - lens.lift;
    const far = above / Math.tan(top);
    const near = above / Math.tan(lens.pitch + half);
    const wide = (above / Math.sin(top)) * Math.tan(half) * aspect;
    const [petals, leaves, flakes] = w.air;
    const motes = Math.max(w.air[3], lights);
    // Snow and leaves come in waves.
    const gust = 0.75 + 0.25 * Math.sin(u.uTime.value * 0.13);
    const share = calm ? CALM : 1;
    u.uAir.value.set(petals * LEAVES * share, leaves * LEAVES * gust * share, flakes * FLAKES * gust * share, motes * (1 - LEAVES - FLAKES) * share);
    const { uBox, uShift } = u;
    uBox.value.set(wide * 2.3, dist * 0.7, (far - near) * 1.25);
    u.uCentre.value.set(x - ox - (Math.sin(lens.yaw) * (far + near)) / 2, lens.lift, z - oz - (Math.cos(lens.yaw) * (far + near)) / 2);
    u.uStyle.value.set(dist * 0.0052, calm ? 0 : 1, 0);
    // A jump to a new run is not a journey.
    const travels = Math.abs(x - this.x) + Math.abs(z - this.z) < 60;
    const wind = dist * dt * (calm ? 0.01 : 0.032) * (1 + 0.7 * w.air[1]);
    uShift.value.x += ((travels ? this.x - x : 0) + wind) / uBox.value.x;
    uShift.value.z += ((travels ? this.z - z : 0) + wind * 0.35) / uBox.value.z;
    uShift.value.y -= (dt * (calm ? 0.04 : 0.1) * (motes > petals ? 0.4 : 1)) / 0.8;
    this.x = x;
    this.z = z;
    const n = Math.round(MOST * effects);
    this.geometry.instanceCount = n;
    this.mesh.visible = petals + leaves + flakes + motes > 0.01;
  }
}
