/**
 * The openings besides the hole, as the shaders see them: a short list of circles, each of
 * which may be stretched along a line. Ground, decals and the see-through veil use the same
 * few lines of code to find out how far they are from the closest rim. Seen from above they are
 * circles on any slope, so all of this works in x and z.
 */
import { Color, CylinderGeometry, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, Vector3, Vector4, type Material } from 'three';
import { MAX_GAPS, type Gaps } from '../sim/gaps';
import { LOOKS } from '../looks';
import type { Terrain } from '../sim/terrain';
import type { LookColours } from './materials';

const list = (): Vector4[] => Array.from({ length: MAX_GAPS }, () => new Vector4());

export const gapUniforms = {
  uGaps: { value: 0 },
  /** x, z, radius, depth. */
  uGap: { value: list() },
  /** Half of the line it is stretched along, and the height of the land there. */
  uGapAxis: { value: list() },
  /** x, z and radius of a circle around all of them, so that most of the picture has nothing to do. */
  uGapAll: { value: new Vector3() },
};

export const GAPS = /* glsl */ `
// Direct3D gives up on a shader that leaves a loop early, or discards inside of one, and needs derivatives later.
uniform int uGaps;
uniform vec4 uGap[${MAX_GAPS}];
uniform vec4 uGapAxis[${MAX_GAPS}];
uniform vec3 uGapAll;
bool nearGaps(vec2 p){ vec2 o = p - uGapAll.xy; return dot(o, o) < uGapAll.z * uGapAll.z; }
// From the closest point on the line of an opening.
vec2 gapOff(int i, vec2 p){
  vec2 a = uGapAxis[i].xy, q = p - uGap[i].xy;
  return q - a * clamp(dot(q, a) / max(dot(a, a), 1e-6), -1., 1.);
}
// Distance to the rim in radii: below 0 is inside.
float gapEdge(int i, vec2 p, vec2 o){
  float r = uGap[i].z, s = (p.x - p.y) * 3.1 / r;
  return length(o) / r - 1. - .03 * sin(atan(o.y, o.x) * 5. + float(i)) - .022 * sin(s) - .016 * sin((p.x + p.y) * 4.7 / r);
}
bool inGap(vec2 p){
  bool inside = false;
  if (nearGaps(p)) for (int i = 0; i < uGaps; i++) {
    vec2 o = gapOff(i, p);
    if (dot(o, o) < uGap[i].z * uGap[i].z * 1.2) inside = inside || gapEdge(i, p, o) < 0.;
  }
  return inside;
}
`;

/** In the ground shader: cuts the openings, and moves its broken edge to the closest one. */
export const GAP_GROUND = /* glsl */ `
bool gapCut = false;
if (nearGaps(vWPos.xz)) for (int i = 0; i < uGaps; i++) {
  vec2 o = gapOff(i, vWPos.xz);
  if (dot(o, o) <= uGap[i].z * uGap[i].z * 2.2) {
    float g = gapEdge(i, vWPos.xz, o);
    gapCut = gapCut || g < 0.;
    if (g < edge) { edge = g; dh = o; dist = length(o) * uHole.z / uGap[i].z; }
  }
}
if (gapCut) discard;
`;

/** In the water: cuts the openings, and says how far away the closest one is, in its radii. */
export const GAP_WATER = /* glsl */ `
bool gapCut = false;
if (nearGaps(vWPos.xz)) for (int i = 0; i < uGaps; i++) {
  vec2 o = gapOff(i, vWPos.xz);
  if (dot(o, o) <= uGap[i].z * uGap[i].z * 2.2) {
    float g = gapEdge(i, vWPos.xz, o);
    gapCut = gapCut || (g < 0. && vFall <= 0.);
    brim = min(brim, g);
  }
}
if (gapCut) discard;
`;

/** In the city shader: the same porthole as in front of the hole, with an edge that is a screen as well. Needs `sieve`. */
export const GAP_CITY = /* glsl */ `
bool gapCut = false;
if (uGaps > 0 && vHigh < .02) {
  // Falling in, or the foundation of something that stands on a slope.
  if (nearGaps(vWPos.xz)) for (int i = 0; i < uGaps; i++) {
    float d = length(gapOff(i, vWPos.xz)) / uGap[i].z;
    gapCut = gapCut || (vUpright > 1.5 && d < 1.05);
    if (d <= 1.2) hollow = max(hollow, uGap[i].w);
  }
} else if (uGaps > 0 && vUpright > .5) {
vec2 rel = vWPos.xz - uEye.xz;
// The place on the ground that this point hides, at the height of the hole.
float drop = max(.1, uEye.y - vWPos.y);
vec2 spot = uEye.xz + rel * (uEye.y - uLift) / drop;
if (nearGaps(spot) || nearGaps(vWPos.xz)) for (int i = 0; i < uGaps; i++) {
  float r = uGap[i].z;
  bool fine = r > vSee.z;
  if (uCutaway > .5 && vHigh > .6 && r < vSee.x) {
    spot = uEye.xz + rel * (uEye.y - uGapAxis[i].z) / drop;
    vec2 o = gapOff(i, spot);
    float d = length(o), w = r * 1.22 + .3;
    if (d < w * 1.2 && dot(spot - o - vWPos.xz, normalize(rel)) > r * 1.1 + .6) {
      gapCut = gapCut || clamp((w * 1.2 - d) / (w * .2), 0., 1.) * (fine ? .5 : 1.) > sieve(gl_FragCoord.xy);
    }
  }
  gapCut = gapCut || (r < vSee.y && (gap || !fine) && vHigh < r * 1.1 + 1. && length(gapOff(i, vWPos.xz)) < r * 1.02);
}
}
if (gapCut) discard;
`;

/** Shaft depth in radii. What falls in is taken away just above the bottom. */
const DEPTH = 2.5;
/** Only a pup has eyes on its wall. Those of a friend are the same as ours, see friends.ts. */
const LOOK = { slot: 0, pup: 1, seam: 2, trap: 3, friend: 4 } as const;

/** Draws the inside of all openings in one call, and keeps the uniforms up to date. */
export class Openings {
  readonly mesh: Mesh;
  private readonly geo = new InstancedBufferGeometry();
  private readonly place = new InstancedBufferAttribute(new Float32Array(MAX_GAPS * 4), 4);
  private readonly axis = new InstancedBufferAttribute(new Float32Array(MAX_GAPS * 4), 4);
  private readonly lift = new InstancedBufferAttribute(new Float32Array(MAX_GAPS), 1);

  /** The five layers of each, and its glow with the effect. */
  private readonly strata = Array.from({ length: 5 }, () => new InstancedBufferAttribute(new Float32Array(MAX_GAPS * 3), 3));
  private readonly glow = new InstancedBufferAttribute(new Float32Array(MAX_GAPS * 4), 4);
  /** What our own hole wears, and with it everything that belongs to it. */
  look: LookColours = LOOKS[0]!;
  private readonly colour = new Color();

  constructor(material: Material) {
    // Seen from the inside, so the lid of the cylinder is never drawn and its bottom always is.
    const tube = new CylinderGeometry(1.08, 0.9, 1, 28, 4).translate(0, -0.5, 0);
    this.geo.index = tube.index;
    this.geo.setAttribute('position', tube.getAttribute('position'));
    this.geo.setAttribute('aGap', this.place.setUsage(DynamicDrawUsage));
    this.geo.setAttribute('aAxis', this.axis.setUsage(DynamicDrawUsage));
    this.geo.setAttribute('aLift', this.lift.setUsage(DynamicDrawUsage));
    this.strata.forEach((a, k) => this.geo.setAttribute(`aStrata${k}`, a.setUsage(DynamicDrawUsage)));
    this.geo.setAttribute('aGlow', this.glow.setUsage(DynamicDrawUsage));
    this.geo.instanceCount = 0;
    this.mesh = new Mesh(this.geo, material);
    this.mesh.frustumCulled = false;
    // After the ground, which hides most of it, and after the shaft of the hole.
    this.mesh.renderOrder = 3;
  }

  /** (ox, oz) is where scene space begins, `lift` the height of the land under the hole. */
  sync(gaps: Gaps, land: Pick<Terrain, 'surface'>, lift: number, ox: number, oz: number): void {
    let n = 0;
    let apart = 0;
    for (const g of gaps.list) {
      if (!g.active || g.r < 0.02) continue;
      const p = gapUniforms.uGap.value[n]!.set(g.x - ox, g.z - oz, g.r, g.r * DEPTH);
      const y = land.surface(g.x, g.z);
      apart = Math.max(apart, Math.abs(y - lift));
      const a = gapUniforms.uGapAxis.value[n]!.set(g.ax, g.az, LOOK[g.kind], n);
      p.toArray(this.place.array, n * 4);
      a.toArray(this.axis.array, n * 4);
      a.z = this.lift.array[n] = y;
      const look = g.kind === 'friend' ? (LOOKS[g.look] ?? LOOKS[0]!) : this.look;
      this.strata.forEach((s, k) => this.colour.set(look.strata[k]!).toArray(s.array, n * 3));
      this.colour.set(look.glow).toArray(this.glow.array, n * 4);
      this.glow.array[n * 4 + 3] = look.effect;
      n++;
    }
    gapUniforms.uGaps.value = this.geo.instanceCount = n;
    this.mesh.visible = n > 0;
    const all = gapUniforms.uGapAll.value.set(0, 0, 0);
    if (n === 0) return;
    const { value: at } = gapUniforms.uGap;
    const { value: along } = gapUniforms.uGapAxis;
    for (let k = 0; k < n; k++) {
      all.x += at[k]!.x / n;
      all.y += at[k]!.y / n;
    }
    // The widest thing around an opening is its porthole.
    for (let k = 0; k < n; k++) all.z = Math.max(all.z, Math.hypot(at[k]!.x - all.x, at[k]!.y - all.y) + Math.hypot(along[k]!.x, along[k]!.y) + at[k]!.z * 1.6 + 1);
    // From the camera, one that lies higher or lower hides behind something else.
    all.z += apart * 1.5;
    this.place.needsUpdate = this.axis.needsUpdate = this.lift.needsUpdate = this.glow.needsUpdate = true;
    for (const s of this.strata) s.needsUpdate = true;
  }
}
