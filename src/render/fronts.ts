/**
 * The fronts of businesses: window, door, sign and what hangs over them. All of them are one mesh
 * in one draw call, whatever they sell: colours, symbol and name come with each instance. A front
 * has no life of its own, it goes wherever its building goes.
 */
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Quaternion, Vector3, type Group, type Material, type Texture } from 'three';
import { PLAIN, SHOPFRONTS, TRADES, type Front, type Shade } from '../sim/trades';
import type { Obj } from '../sim/world';
import { cityMaterial, cityShadowMaterial } from './materials';
import { NAME, SHEET, SYMBOL, WINDOW } from './signs';

/** Width of the model, in metres. */
const W = 7;
/** Height of a ground floor. */
const H = 3.15;

/** What a face shows. */
const PART = { wall: 0, window: 1, door: 2, sign: 3, awning: 4, fringe: 5, disc: 6, canopy: 7, edge: 8, back: 9 } as const;
const SHADES: Record<Shade, number> = { sign: 0, awning: 1, canopy: 2 };

type P = readonly [number, number, number];

/** One model for all: what a business does without is folded away in the shader. */
export function frontGeometry(): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const at: number[] = [];
  const tri = (part: number, shade: number, p: readonly P[], uv: readonly (readonly [number, number])[]): void => {
    const [a, b, c] = p as [P, P, P];
    const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n);
    p.forEach((q, k) => {
      pos.push(...q);
      nor.push(...n.map((v) => v / l));
      col.push(shade, shade, shade);
      at.push(uv[k]![0], uv[k]![1], part);
    });
  };
  /** Corners against the clock, seen from the front: the first one at the lower left. */
  const face = (part: number, a: P, b: P, c: P, d: P, shade = 1): void => {
    tri(part, shade, [a, b, c], [[0, 1], [1, 1], [1, 0]]);
    tri(part, shade, [a, c, d], [[0, 1], [1, 0], [0, 0]]);
  };
  const box = (part: number, x: number, y: number, z: number, w: number, h: number, d: number, shade = 1): void => {
    const [l, r, t, f] = [x - w / 2, x + w / 2, y + h, z + d];
    face(part, [l, y, f], [r, y, f], [r, t, f], [l, t, f], shade);
    face(PART.wall, [l, t, f], [r, t, f], [r, t, z], [l, t, z], shade);
    face(PART.wall, [l, y, z], [l, y, f], [l, t, f], [l, t, z], shade * 0.85);
    face(PART.wall, [r, y, f], [r, y, z], [r, t, z], [r, t, f], shade * 0.85);
  };
  // The wall, with a base, a window and a door on it.
  box(PART.wall, 0, 0, 0, W, H, 0.1);
  box(PART.wall, 0, 0, 0.1, W, 0.45, 0.06, 0.75);
  face(PART.window, [-3.2, 0.55, 0.13], [1.6, 0.55, 0.13], [1.6, 2.35, 0.13], [-3.2, 2.35, 0.13]);
  face(PART.door, [2, 0.06, 0.19], [3.2, 0.06, 0.19], [3.2, 2.35, 0.19], [2, 2.35, 0.19]);
  // The sign leans back over the awning, or nobody could read it from above.
  const [low, high, out, inn] = [2.98, 3.52, 0.46, 0.14];
  face(PART.sign, [-3.4, low, out], [3.4, low, out], [3.4, high, inn], [-3.4, high, inn]);
  tri(PART.wall, 0.8, [[-3.4, low, 0.1], [-3.4, low, out], [-3.4, high, inn]], [[0, 0], [0, 0], [0, 0]]);
  tri(PART.wall, 0.8, [[3.4, low, out], [3.4, low, 0.1], [3.4, high, inn]], [[0, 0], [0, 0], [0, 0]]);
  // An awning slopes down over the pavement, with a fringe at its edge.
  const [y0, y1, z0, z1] = [2.94, 2.3, 0.3, 1.35];
  face(PART.awning, [-3.45, y1, z1], [3.45, y1, z1], [3.45, y0, z0], [-3.45, y0, z0]);
  face(PART.awning, [3.45, y1 - 0.02, z1], [-3.45, y1 - 0.02, z1], [-3.45, y0 - 0.02, z0], [3.45, y0 - 0.02, z0], 0.55);
  face(PART.fringe, [-3.45, y1 - 0.24, z1], [3.45, y1 - 0.24, z1], [3.45, y1, z1], [-3.45, y1, z1]);
  // Or a flat roof with a row of lights.
  face(PART.canopy, [-3.45, 2.72, 1.15], [3.45, 2.72, 1.15], [3.45, 2.72, 0.22], [-3.45, 2.72, 0.22]);
  face(PART.edge, [-3.45, 2.52, 1.15], [3.45, 2.52, 1.15], [3.45, 2.72, 1.15], [-3.45, 2.72, 1.15]);
  face(PART.edge, [-3.45, 2.52, 0.22], [-3.45, 2.52, 1.15], [-3.45, 2.72, 1.15], [-3.45, 2.72, 0.22]);
  face(PART.edge, [3.45, 2.52, 1.15], [3.45, 2.52, 0.22], [3.45, 2.72, 0.22], [3.45, 2.72, 1.15]);
  // The symbol, on a board that leans as well. It stands at the left end, whatever the width: see FOLD.
  const R = 0.78;
  const [cy, cz, up, back] = [3.3, 0.56, 0.8, 0.6];
  const rim = (k: number): [number, number] => [Math.cos((k / 14) * Math.PI * 2), Math.sin((k / 14) * Math.PI * 2)];
  for (let k = 0; k < 14; k++) {
    const [a, b] = [rim(k), rim(k + 1)];
    const on = ([u, v]: [number, number]): P => [u * R, cy + v * R * up, cz - v * R * back];
    const to = ([u, v]: [number, number]): [number, number] => [0.5 + u / 2, 0.5 - v / 2];
    tri(PART.disc, 1, [[0, cy, cz], on(a), on(b)], [[0.5, 0.5], to(a), to(b)]);
    tri(PART.back, 0.5, [[0, cy - 0.02, cz - 0.03], on(b), on(a)], [[0, 0], [0, 0], [0, 0]]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  // Everything takes the colour of the business, and none of it shines by the rules for buildings.
  g.setAttribute('aFx', new BufferAttribute(new Uint8Array((pos.length / 3) * 2).map((_, i) => (i % 2 ? 0 : 1)), 2, false));
  g.setAttribute('aPart', new BufferAttribute(new Float32Array(at), 3));
  return g;
}

/** Folds away what this business does without. */
const FOLD = /* glsl */ `
#include <begin_vertex>
{
  int part = int(aPart.z + .5), shade = int(aTrade.z + .5);
  if (((part == 4 || part == 5) && shade != 1) || ((part == 7 || part == 8) && shade != 2)) transformed = vec3(0., 1., 0.);
  #ifdef USE_INSTANCING
  // Round on a narrow front as well.
  if (part == 6 || part == 9) transformed.x = (transformed.x + .92) * length(instanceMatrix[1].xyz) / length(instanceMatrix[0].xyz) - ${(W / 2).toFixed(1)};
  #endif
}
`;

const cellOf = (at: { w: number; h: number; row: number; y: number }, n: string, p: string): string =>
  `texture2D(uSigns, (vec2(mod(${n}, ${at.row}.), floor(${n} / ${at.row}.)) * vec2(${at.w}., ${at.h}.) + vec2(0., ${at.y}.) + 3. + clamp(${p}, 0., 1.) * vec2(${at.w - 6}., ${at.h - 6}.)) / vec2(${SHEET.w}., ${SHEET.h}.))`;

const PAINT = /* glsl */ `
{
  int part = int(vPart.z + .5);
  float kind = vTrade.x;
  vec3 a = vMain * vShade;
  // Whoever closes at dusk does so one after the other.
  float open = 1. - smoothstep(vTrade.w, vTrade.w + .04, uNight);
  if (part == 1) {
    vec3 room = ${cellOf(WINDOW, 'kind', 'vPart.xy')}.rgb;
    vec3 slats = mix(vec3(.4, .42, .46), vec3(.56, .58, .62), step(.35, fract(vPart.y * 13.)));
    float glass = .16 + .16 * step(.82, fract(vPart.x * 1.6 + vPart.y * .5));
    diffuseColor.rgb = mix(slats, mix(room, vec3(.5, .66, .76), glass), open);
    glowOut = room * open * uNight * 1.1;
  } else if (part == 2) {
    vec2 q = abs(vPart.xy - vec2(.5, .44)) - vec2(.32, .36);
    float pane = 1. - step(0., max(q.x, q.y));
    diffuseColor.rgb = mix(a * .55, mix(vec3(.24, .34, .42), vec3(.95, .8, .55), .3 + .4 * open), pane);
    glowOut = vec3(1., .78, .45) * pane * open * uNight * .8;
  } else if (part == 3) {
    // The letters keep their shape and stand beside the symbol. On a narrow front they are smaller.
    float fit = min(1., (vWide - 2.) / 4.96);
    vec2 q = vec2(((vPart.x - .5) * vWide * .97 - .8) / 4.96, vPart.y - .5) / fit;
    float ink = ${cellOf(NAME, 'vTrade.y', 'q + .5')}.a * step(max(abs(q.x), abs(q.y)), .5);
    vec3 letters = dot(vMain, vec3(.3, .6, .1)) > .42 ? vec3(.06, .05, .09) : vec3(1., .95, .84);
    diffuseColor.rgb = mix(a * .92, letters, ink);
    glowOut = (letters * ink + a * .35) * open * uNight * .8;
  } else if (part == 4 || part == 5) {
    float stripe = step(.5, fract(vPart.x * floor(vWide / 1.15 + .5)));
    diffuseColor.rgb = mix(a, vSecond * vShade, stripe);
    if (part == 5 && vPart.y > .55 + .45 * abs(sin(vPart.x * floor(vWide / 1.15 + .5) * 6.2832))) discard;
    glowOut = diffuseColor.rgb * open * uNight * .16;
  } else if (part == 6) {
    vec4 sign = ${cellOf(SYMBOL, 'kind', '(vPart.xy - .5) * 1.36 + .5')};
    float edge = step(.44, length(vPart.xy - .5));
    vec3 ground = mix(vMain * .72, vSecond, edge);
    vec2 q = abs(vPart.xy - .5) * 1.36;
    diffuseColor.rgb = mix(ground, sign.rgb, sign.a * step(max(q.x, q.y), .5));
    glowOut = diffuseColor.rgb * uNight * (.25 + .65 * open);
  } else if (part == 7) {
    diffuseColor.rgb = a * .85;
  } else if (part == 8) {
    float bulb = smoothstep(.34, .2, length(vec2(fract(vPart.x * floor(vWide * 2.2)) - .5, vPart.y - .5)));
    diffuseColor.rgb = mix(a * .7, vSecond, bulb);
    glowOut = vSecond * bulb * open * uNight * 1.2;
  }
}
`;

const HEAD = /* glsl */ `
attribute vec3 aPart;
attribute vec4 aTrade;
attribute vec3 aSecond;
`;

const signs = { uSigns: { value: null as Texture | null } };

/** The material of the city, with the paint of a front on top: snow, portholes, gaps and night work as everywhere. */
export function frontMaterial(): Material {
  const m = cityMaterial();
  const city = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, renderer) => {
    city(s, renderer);
    Object.assign(s.uniforms, signs);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${HEAD}varying vec3 vPart;\nflat varying vec4 vTrade;\nflat varying vec3 vMain;\nflat varying vec3 vSecond;\nflat varying float vWide;\nvarying float vShade;`)
      .replace('#include <begin_vertex>', FOLD)
      .replace('#include <project_vertex>', /* glsl */ `
vPart = aPart;
vTrade = aTrade;
vSecond = aSecond;
vMain = vec3(1.);
vShade = color.r;
vWide = ${W.toFixed(1)};
#ifdef USE_INSTANCING
  // Compared with the height, so letters and stripes keep their shape on a low front.
  vWide *= length(instanceMatrix[0].xyz) / length(instanceMatrix[1].xyz);
#endif
#ifdef USE_INSTANCING_COLOR
  vMain = instanceColor.rgb;
#endif
#include <project_vertex>`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uSigns;\nvarying vec3 vPart;\nflat varying vec4 vTrade;\nflat varying vec3 vMain;\nflat varying vec3 vSecond;\nflat varying float vWide;\nvarying float vShade;')
      .replace('if (leafGone()) discard;', PAINT);
  };
  m.customProgramCacheKey = () => 'front';
  return m;
}

function frontShadow(): Material {
  const m = cityShadowMaterial();
  const city = m.onBeforeCompile.bind(m);
  m.onBeforeCompile = (s, renderer) => {
    city(s, renderer);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HEAD}`).replace('#include <begin_vertex>', FOLD);
  };
  m.customProgramCacheKey = () => 'front-shadow';
  return m;
}

/** Where the land puts a building: see `lay` in stage.ts. */
interface Bed {
  y: number;
  ground: number;
  gx: number;
  gz: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

/** What each kind of building hides, as in its own model: behind it, over it, and through a porthole. */
export type Sight = (o: Obj) => readonly [number, number, number];

const colour = new Color();
const turn = new Quaternion();
const spot = new Vector3();

export class Fronts {
  private mesh: InstancedMesh;
  private readonly geometry = frontGeometry();
  private readonly material = frontMaterial();
  private readonly shadow = frontShadow();
  private capacity = 256;
  /** `dusk` is how dark it is when it closes. */
  private readonly owners: { o: Obj; f: Front; dusk: number }[] = [];
  private readonly slots = new Map<Obj, number[]>();
  private readonly extra: Record<'aLand' | 'aSee' | 'aTrade' | 'aSecond', InstancedBufferAttribute>;
  private dirty = false;

  constructor(
    private readonly parent: Group,
    private readonly lay: (o: Obj) => Bed,
    private readonly sight: Sight,
    private readonly origin: { x: number; z: number },
  ) {
    this.extra = {} as typeof this.extra;
    this.mesh = this.make();
  }

  /** The picture with symbols, windows and names. */
  paint(map: Texture): void {
    signs.uSigns.value?.dispose();
    signs.uSigns.value = map;
  }

  private make(): InstancedMesh {
    const n = this.capacity;
    const more = (name: keyof typeof this.extra, size: number): void => {
      const old = this.extra[name] as InstancedBufferAttribute | undefined;
      const a = new InstancedBufferAttribute(new Float32Array(n * size), size);
      a.setUsage(DynamicDrawUsage);
      if (old) (a.array as Float32Array).set(old.array as Float32Array);
      this.extra[name] = a;
      this.geometry.setAttribute(name, a);
    };
    more('aLand', 4);
    more('aSee', 4);
    more('aTrade', 4);
    more('aSecond', 3);
    const m = new InstancedMesh(this.geometry, this.material, n);
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.instanceColor = new InstancedBufferAttribute(new Float32Array(n * 3), 3);
    m.customDepthMaterial = this.shadow;
    m.frustumCulled = false;
    m.receiveShadow = true;
    m.castShadow = true;
    m.matrixAutoUpdate = false;
    m.count = 0;
    this.parent.add(m);
    return m;
  }

  add(o: Obj): void {
    const mine: number[] = [];
    // Fixed here: a building that slides away does not change its hours.
    const early = 0.35 + (((o.x * 7.3 + o.z * 3.1) % 1) + 1) * 0.2;
    for (const f of o.fronts) {
      if (this.owners.length === this.capacity) {
        const old = this.mesh;
        this.capacity *= 2;
        // Buffers of an attribute are only given back together with its geometry.
        this.geometry.dispose();
        this.mesh = this.make();
        (this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
        (this.mesh.instanceColor!.array as Float32Array).set(old.instanceColor!.array as Float32Array);
        this.mesh.castShadow = old.castShadow;
        this.parent.remove(old);
        old.dispose();
      }
      mine.push(this.owners.length);
      this.owners.push({ o, f, dusk: TRADES[f.trade]!.closed ? -1 : TRADES[f.trade]!.late ? 2 : early });
    }
    this.slots.set(o, mine);
    this.write(o);
  }

  remove(o: Obj): void {
    const mine = this.slots.get(o);
    if (!mine) return;
    this.slots.delete(o);
    // From the back, so that none of its own moves into a gap.
    for (const i of mine.sort((a, b) => b - a)) {
      const last = this.owners.pop()!;
      if (i === this.owners.length) continue;
      this.owners[i] = last;
      const theirs = this.slots.get(last.o)!;
      theirs[theirs.indexOf(this.owners.length)] = i;
      this.put(i);
    }
    this.dirty = true;
  }

  write(o: Obj): void {
    for (const i of this.slots.get(o) ?? []) this.put(i);
  }

  /** Writes one front, seen from the building it belongs to. */
  private put(i: number): void {
    const { o, f, dusk } = this.owners[i]!;
    const { a, b, shade } = TRADES[f.trade]!;
    const bed = this.lay(o);
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const sx = (f.w * o.sx) / W;
    turn.set(bed.qx, bed.qy, bed.qz, bed.qw);
    const k = i * 16;
    spot.set(sx, 0, 0).applyQuaternion(turn).toArray(m, k);
    // A low building has low floors: the sign stays under the first balcony.
    const spec = SHOPFRONTS[o.arch.key]!;
    spot.set(0, spec.level ? 1 : Math.min(1, o.sy), 0).applyQuaternion(turn).toArray(m, k + 4);
    spot.set(0, 0, 1).applyQuaternion(turn).toArray(m, k + 8);
    m[k + 3] = m[k + 7] = m[k + 11] = 0;
    spot.set(f.x * o.sx, 0, spec.z * o.sz).applyQuaternion(turn);
    m[k + 12] = spot.x + o.x - this.origin.x;
    m[k + 13] = spot.y + bed.y + o.y;
    m[k + 14] = spot.z + o.z - this.origin.z;
    m[k + 15] = 1;
    const standing = o.y > -0.03 && o.qx * o.qx + o.qz * o.qz < 0.0008;
    // The land under its own middle: the slope is the same, the height is not.
    this.extra.aLand.setXYZW(i, bed.ground + bed.gx * spot.x + bed.gz * spot.z, bed.gx, bed.gz, standing ? 0 : -1);
    const [behind, over, hole] = this.sight(o);
    // Its own width counts in the shader, that of the building is meant.
    const s = Math.max(o.sx, o.sz) / Math.max(sx, 1);
    this.extra.aSee.setXYZW(i, behind * s, over * s, hole * s, 100);
    this.extra.aTrade.setXYZW(i, f.trade, f.name > PLAIN ? TRADES.length * (PLAIN + 1) + f.name - PLAIN - 1 : f.trade * (PLAIN + 1) + f.name, SHADES[shade], dusk);
    colour.setHex(b).toArray(this.extra.aSecond.array as Float32Array, i * 3);
    colour.setHex(a).toArray(this.mesh.instanceColor!.array as Float32Array, i * 3);
    this.dirty = true;
  }

  rewrite(): void {
    for (let i = 0; i < this.owners.length; i++) this.put(i);
  }

  clear(): void {
    this.owners.length = 0;
    this.slots.clear();
    this.dirty = true;
  }

  get count(): number {
    return this.owners.length;
  }

  flush(shadows: boolean): void {
    this.mesh.count = this.owners.length;
    this.mesh.visible = this.owners.length > 0;
    this.mesh.castShadow = shadows;
    if (!this.dirty || !this.mesh.visible) return;
    this.dirty = false;
    for (const a of [this.mesh.instanceMatrix, this.mesh.instanceColor!, ...Object.values(this.extra)]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.owners.length * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
