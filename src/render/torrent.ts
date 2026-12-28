/**
 * What runs out of a dam that did not hold: a sheet that falls from the level of the lake through the gap in the wall
 * and lies down on the water in the gorge. The mesh never changes, all of its shape and its movement are made in the
 * shader. How the water in the gorge runs on from there is part of `waterMaterial` in materials.ts, which gets to know
 * about it through `uRun`. Spray and what leaks before are puffs, see `view.ts`.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshLambertMaterial, Vector4 } from 'three';
import { TAU } from '../core/math';
import { GAP, RUN } from '../sim/dam';
import { FLOOR, spotOf, type Dam } from '../sim/plan/dam';
import { WATER } from '../sim/terrain';
import { patch, shared } from './materials';
import { NOISE } from './season';

const WIDE = 16;
const LONG = 24;
/** Metres in front of the wall where it lies on the water below. */
const FALL = RUN / 2;
/** The sheet begins so far behind the middle of the wall. */
const BEHIND = 2.2;
/** With this much less movement for whoever asks for it. */
const CALM = 0.35;

/** `uFall`: metres it has come, height of the fall, level below it, and how high its waves are. */
const SHAPE = /* glsl */ `
uniform vec4 uFall;
varying vec3 vRun; // across it from -1 to 1, metres along it, and how much of the fall lies behind it
varying float vLip; // 1 at the foot of the curtain below the edge, 0 on the sheet itself
varying vec3 vWPos;
`;

function fallMaterial(fall: Vector4): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ side: DoubleSide });
  patch(
    m,
    'fall',
    /* glsl */ `
${SHAPE}
uniform vec4 uRun;
// Across, up, along, and how steep it is there. y of a corner is -1 where the curtain hangs down.
vec4 fallAt(vec3 p){
  float s = p.z * (uFall.x + ${BEHIND.toFixed(1)});
  float down = clamp((s - ${BEHIND.toFixed(1)}) / ${FALL.toFixed(1)}, 0., 1.);
  // Its edges lie lower than its middle, and its end dives under.
  float y = ${(WATER + 0.05).toFixed(2)} - uFall.y * down * down * (3. - 2. * down) - .5 * p.x * p.x * p.x * p.x * smoothstep(0., 3., s) + .25 * down - .6 * step(.999, p.z);
  #ifdef RICH
    y += uFall.w * (.3 + down) * smoothstep(1., 6., s) * (sin(s * .9 - uRun.z * 9. + p.x * 12.) + sin(s * .45 - uRun.z * 6.5 - p.x * 16.));
  #endif
  vec4 sheet = vec4(p.x * ${GAP.toFixed(1)} * (1. + .25 * down), y, s, uFall.y * 6. * down * (1. - down) / ${FALL.toFixed(1)});
  // The first row hangs straight down. One looks through the lake at it, and not at the fall behind.
  return p.y < 0. ? vec4(p.x * ${(GAP + 0.6).toFixed(1)}, uFall.z - 1., 0., 0.) : sheet;
}
`,
    'vWPos = (modelMatrix * vec4(transformed, 1.)).xyz;',
    '',
    /* glsl */ `
${NOISE}
${SHAPE}
uniform vec4 uRun;
uniform vec4 uHole;
uniform vec4 uSight;
uniform vec3 uEye;
uniform float uNight;
`,
    /* glsl */ `
{
  float u = vRun.x, s = vRun.y, down = vRun.z;
  // Strands that get longer the faster it falls.
  float way = .4 * s / (1. + .035 * s);
  float n = vnoise(vec2(u * 9., way - uRun.z * 2.3));
  #ifdef RICH
    n = n * .6 + .4 * vnoise(vec2(u * 23. + 3., way * 2.4 - uRun.z * 5.4));
  #endif
  float over = smoothstep(.55, 1., s / (uFall.x + ${BEHIND.toFixed(1)}));
  // Where it runs out the strands break up into patches, and those into thin streaks.
  n = mix(n, mix(vnoise(vec2(u * 8. + 7., s * .45 - uRun.z * 3.6)), vnoise(vec2(u * 30. + 2., s * .8 - uRun.z * 4.2)), smoothstep(.1, .5, over)), smoothstep(0., .5, over) * .9);
  // It gives way to the hole, whether that stands in it or behind it: the closer, the fewer and smaller its drops.
  vec3 rel = vWPos - uEye;
  float t = dot(rel, uSight.xyz), r = max(.01, uHole.z * min(1., t / uSight.w));
  float near = t < uSight.w + uHole.z ? 1. - smoothstep(1.1, 1.9, length(rel - uSight.xyz * t) / r) : 0.;
  n = mix(n, vnoise(vec2(u * 26. + 5., s * 1.5 - uRun.z * 4.6)), smoothstep(0., .6, near));
  float edge = abs(u) + .3 * (n - .5) * (.15 + down);
  // Ragged at its sides, and torn into strands where it runs out.
  if (vLip <= 0. && (edge > 1. - .08 * down || n < max(over * .85 - .12, near * 1.05 - .05))) discard;
  // Smooth and clear at the edge of the wall, white below.
  float foam = smoothstep(.72 - .3 * down, .95 - .22 * down, n) * (1. - .6 * over);
  foam = max(foam, smoothstep(.8, .95, edge) * .85);
  vec3 c = mix(vec3(.16, .52, .56), vec3(.42, .72, .78), smoothstep(.2, .7, n) * .6 + .4 * down);
  // It leaves the lake in the colour of the lake.
  c = mix(vec3(.02, .17, .24), c, smoothstep(0., 6., s));
  c = mix(c, vec3(.84, .93, .94), foam * (1. - .35 * uNight));
  // What the lake looks like where it is deep.
  diffuseColor.rgb = mix(c, vec3(.03, .16, .2), smoothstep(0., .12, vLip));
}`,
    '',
    /* glsl */ `
vec3 transformed = at_.xyz;
{
  float s = position.z * (uFall.x + ${BEHIND.toFixed(1)});
  vRun = vec3(position.x, s, clamp((s - ${BEHIND.toFixed(1)}) / ${FALL.toFixed(1)}, 0., 1.));
  vLip = position.y < 0. ? 1. : 0.;
}`,
    /* glsl */ `
vec4 at_ = fallAt(position);
// Not quite as steep as it is, or it would turn black away from the sun.
vec3 objectNormal = normalize(vec3(0., 1., .5 * at_.w));`,
  );
  const shader = m.onBeforeCompile;
  m.onBeforeCompile = (s, renderer) => {
    shader.call(m, s, renderer);
    s.uniforms['uFall'] = { value: fall };
  };
  return m;
}

export class Torrent {
  readonly mesh: Mesh<BufferGeometry, MeshLambertMaterial>;
  private readonly fall = new Vector4(1, 1, FLOOR, 0);

  constructor() {
    const g = new BufferGeometry();
    const pos: number[] = [];
    for (let j = 0; j <= LONG; j++) for (let i = 0; i <= WIDE; i++) pos.push((i / WIDE) * 2 - 1, j === 0 ? -1 : 0, Math.max(0, j - 1) / (LONG - 1));
    const index: number[] = [];
    for (let j = 0; j < LONG; j++) {
      for (let i = 0; i < WIDE; i++) {
        const a = j * (WIDE + 1) + i;
        index.push(a, a + WIDE + 1, a + 1, a + 1, a + WIDE + 1, a + WIDE + 2);
      }
    }
    g.setIndex(index);
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    // The shader has better ones, but without any it would be drawn in facets.
    g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.map((_, k) => (k % 3 === 1 ? 1 : 0))), 3));
    this.mesh = new Mesh(g, fallMaterial(this.fall));
    // The shader gives it its shape, so nobody else knows how large it is.
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  /** `rich`: waves and finer strands. Slow devices go without. */
  detail(rich: boolean): void {
    const { material } = this.mesh;
    if (material.defines && 'RICH' in material.defines === rich) return;
    material.defines = rich ? { RICH: '' } : {};
    material.needsUpdate = true;
  }

  hide(): void {
    this.mesh.visible = false;
    shared.uRun.value.set(0, 0, 0, 0);
  }

  /** `front`: metres it has come so far. `low`: level below the wall. `x` and `z` are the origin of the scene. */
  place(q: Dam, front: number, low: number, dt: number, calm: boolean, x: number, z: number): void {
    const height = WATER - low;
    const run = shared.uRun.value;
    run.set(front, Math.min(1, height / (WATER - FLOOR)), run.z + dt * (calm ? CALM : 1), 0);
    // The last hand's breadth is no fall any more.
    this.mesh.visible = height > 0.15 && front > 0;
    if (!this.mesh.visible) return;
    const [px, pz] = spotOf(q, 0, q.deep + BEHIND);
    // Across the gap, up, and down the gorge.
    this.mesh.matrix.set(-q.dx, 0, q.dz, px - x, 0, 1, 0, 0, -q.dz, 0, -q.dx, pz - z, 0, 0, 0, 1);
    this.fall.set(Math.max(BEHIND + 1, front), height, low, calm ? 0.03 : 0.1);
  }
}

/** Where the wall leaks, in the frame of the dam: along the wall, and metres above its foot. One more for every step. */
export const LEAKS: readonly (readonly [a: number, y: number])[] = [[-3.4, 5.2], [6, 7.6], [-9.3, 6.4], [1.6, 3], [9.3, 4.4], [-6, 8]];

/** A direction for each drop, so that a leak looks like a fan and not like a hose. */
export const fan = (k: number): number => Math.sin((k * TAU) / 7.3) * 0.35;
