/**
 * How the time of the year looks. A few uniforms, set once per frame from the weather, and the
 * shader functions that read them. Nothing here writes to instances or to the ground: the same
 * tree is green, red or bare because the shader says so.
 */
import { Color, Vector3, Vector4 } from 'three';
import { mod, smoothstep } from '../core/math';
import { WINGS } from '../core/wings';
import { MAX_SPOTS, SNOW_FADE, type Weather } from '../sim/seasons';
import { OPEN, SIDE, TERRACE } from '../sim/plan/terraces';
import { BOXED, MOVES, ONTOP, SLICE } from './models/parts';

export const climate = {
  /** Cover at street level, height of the snow line, metres it fades over. */
  uSnow: { value: new Vector3(0, 1e6, SNOW_FADE) },
  /** x, z, radius, cover, in scene space. */
  uSnowSpot: { value: Array.from({ length: MAX_SPOTS }, () => new Vector4(0, 0, 0, 0)) },
  /** Leaves left, new leaves, blossom, autumn colours. */
  uLeaf: { value: new Vector4(1, 0, 0, 0) },
  /** Flower beds, cold, heat, ice. */
  uMood: { value: new Vector4(1, 0, 1, 0) },
  /** Petals and leaves on the ground. */
  uFallen: { value: new Vector3() },
  /** Crops: how high they stand, how green they are, how much of them is stubble, and fruit. */
  uCrop: { value: new Vector4(1, 0, 0, 1) },
  uGrass: { value: new Vector3(1, 1, 1) },
};

/** What the season does to the light: sky, sun and fill are multiplied by these. */
interface Light {
  sky: readonly [number, number, number];
  sun: readonly [number, number, number];
  power: number;
  /** A low sun throws long shadows. */
  height: number;
  grass: readonly [number, number, number];
}

const LIGHT: readonly Light[] = [
  { sky: [1, 1, 1.03], sun: [1, 0.99, 0.97], power: 1, height: 0.95, grass: [0.9, 1.14, 0.8] },
  { sky: [0.95, 1.01, 1.03], sun: [1.02, 1, 0.94], power: 1.04, height: 1, grass: [1.06, 1, 0.88] },
  { sky: [1.05, 0.95, 0.84], sun: [1.06, 0.93, 0.74], power: 1, height: 0.8, grass: [1.5, 0.98, 0.62] },
  { sky: [0.97, 1, 1.08], sun: [0.92, 0.98, 1.1], power: 1, height: 0.82, grass: [1.15, 0.92, 0.95] },
];

export class SeasonLight {
  readonly sky = new Color();
  readonly sun = new Color();
  power = 1;
  height = 1;

  /** The light of one season gives way to the next in the last fifth of it. */
  set(year: number): this {
    const y = mod(year, 4);
    const i = Math.floor(y);
    const a = LIGHT[i]!;
    const b = LIGHT[(i + 1) % 4]!;
    const t = smoothstep(0.8, 1, y - i);
    const mix = (p: number, q: number): number => p + (q - p) * t;
    this.sky.setRGB(mix(a.sky[0], b.sky[0]), mix(a.sky[1], b.sky[1]), mix(a.sky[2], b.sky[2]));
    this.sun.setRGB(mix(a.sun[0], b.sun[0]), mix(a.sun[1], b.sun[1]), mix(a.sun[2], b.sun[2]));
    this.power = mix(a.power, b.power);
    this.height = mix(a.height, b.height);
    climate.uGrass.value.set(mix(a.grass[0], b.grass[0]), mix(a.grass[1], b.grass[1]), mix(a.grass[2], b.grass[2]));
    return this;
  }
}

/** `ox`, `oz`: where scene space starts in the world. */
export function applyWeather(w: Weather, ox: number, oz: number): void {
  climate.uSnow.value.set(w.snow, w.snowLine, SNOW_FADE);
  climate.uLeaf.value.set(w.leaf, w.fresh, w.blossom, w.fall);
  climate.uMood.value.set(w.bloom, w.cold, w.heat, w.ice);
  climate.uFallen.value.set(w.petals, w.litter, 0);
  climate.uCrop.value.set(w.crop, w.young, w.stubble, w.fruit);
  climate.uSnowSpot.value.forEach((v, k) => {
    const s = w.spots[k];
    if (s) v.set(s.x - ox, s.z - oz, s.r, s.cover);
    else v.set(0, 0, 0, 0);
  });
}

const c = new Color();
/** A colour as a constant for the shader, in the space it calculates in. */
export const glsl = (hex: number): string => {
  c.setHex(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/**
 * `hash12` is a number for a thing: one window, one stone. It is only good for something that asks
 * once. Its fractions blow up the smallest difference in rounding, so two places in a shader that ask
 * for the same number may get different ones.
 *
 * `vnoise` needs the same number in all four cells around a corner, or it jumps from cell to cell and
 * a grid of squares shows. Some graphics cards did that. So its corners are whole numbers, which are
 * never rounded: 32 bits of them, also on phones.
 */
export const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = p - i;
  f = f * f * (3. - 2. * f);
  const highp uvec2 STEP = uvec2(1597334677u, 3812015801u);
  highp uvec2 a = uvec2(ivec2(i)) * STEP, b = a + STEP;
  highp uvec4 h = uvec4(a.x ^ a.y, b.x ^ a.y, a.x ^ b.y, b.x ^ b.y);
  h = (h ^ (h >> 16u)) * 2246822519u;
  vec4 v = vec4(h >> 8u) / 16777216.;
  return mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
}
`;

/**
 * Is there snow here? The season, the height and the area, as in `snowAt` of sim/seasons.ts.
 * Whatever wants snow in a shader asks this, with a place in scene space. Its height is that of
 * the land there, never that of a roof.
 */
export const SNOW_AT = /* glsl */ `
uniform vec3 uSnow;
uniform vec4 uSnowSpot[${MAX_SPOTS}];
float snowAt(vec3 w){
  float s = max(uSnow.x, smoothstep(uSnow.y, uSnow.y + uSnow.z, w.y));
  for (int k = 0; k < ${MAX_SPOTS}; k++) {
    vec4 p = uSnowSpot[k];
    if (p.w > 0.) s = max(s, p.w * (1. - smoothstep(p.z - uSnow.z, p.z, distance(w.xz, p.xy))));
  }
  return s;
}
// The ice of the season does not wait for the snow to melt, so only the spots are asked.
float iceAt(vec2 at, float ice){
  for (int k = 0; k < ${MAX_SPOTS}; k++) {
    vec4 p = uSnowSpot[k];
    if (p.w > 0.) ice = max(ice, p.w * (1. - smoothstep(p.z - uSnow.z, p.z, distance(at, p.xy))));
  }
  return ice;
}
`;

/** From gold to deep red, for leaves on trees, on the ground and in the air. */
export const FALL = /* glsl */ `
vec3 fallColour(float t){
  t = clamp(t, 0., 1.) * 4.;
  vec3 a = mix(${glsl(0xf2c230)}, ${glsl(0xeb9a24)}, clamp(t, 0., 1.));
  a = mix(a, ${glsl(0xdd6a22)}, clamp(t - 1., 0., 1.));
  a = mix(a, ${glsl(0xc23a24)}, clamp(t - 2., 0., 1.));
  return mix(a, ${glsl(0x8c2230)}, clamp(t - 3., 0., 1.));
}
vec3 petalColour(float t){ return mix(${glsl(0xf39cb8)}, ${glsl(0xfdf0f2)}, t); }
`;

/** Vertex shader, before main: which parts of a model are there at all. Needs aFx, aSee, aLand and SNOW_AT. */
export const SHAPE_HEAD = /* glsl */ `
uniform float uTime;
uniform vec4 uLeaf;
uniform vec4 uMood;
uniform vec4 uCrop;
flat varying float vLeaf;
varying vec3 vLocal;
// How large a thing was made. The scale of a bird tells what its wings do, and only its length how large it is.
vec3 madeSize(){
  vec3 s = vec3(1.);
  #ifdef USE_INSTANCING
    s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    if (aFx.z > ${(MOVES.bird - 0.5).toFixed(1)} && aFx.z < ${(SLICE.plain - 0.5).toFixed(1)}) s = s.zzz;
  #endif
  return s;
}
// The same number for a tree for as long as it lives, however it turns or falls.
float ownNumber(){
  float n = .5;
  #ifdef USE_INSTANCING
    n = dot(madeSize().xy, vec2(41.7, 23.3));
    #ifdef USE_INSTANCING_COLOR
      n += dot(vec3(instanceColor.rg, mod(instanceColor.b, 2.)), vec3(7.31, 3.17, 5.73));
    #endif
    n = fract(n);
  #endif
  return n;
}
// The same for a piece of a house. Only from its proportions: things far away are drawn smaller and smaller.
float pieceNumber(){
  float n = .5;
  #ifdef USE_INSTANCING
    vec3 s = madeSize();
    n = dot(s.xz / s.y, vec2(411.7, 233.3));
    #ifdef USE_INSTANCING_COLOR
      n += dot(vec2(mod(instanceColor.r, 2.), instanceColor.g), vec2(7.31, 3.17));
    #endif
    n = fract(n);
  #endif
  return n;
}
// And for a whole house, whose pieces have the same colour. In steps, for its last digits are not the same in all of them.
float houseNumber(){
  float n = .5;
  #ifdef USE_INSTANCING_COLOR
    n = fract(sin(dot(floor(vec2(mod(instanceColor.r, 2.), instanceColor.g) * 255. + .5), vec2(12.9898, 78.233))) * 437.585);
  #endif
  return n;
}
// A house whose size is up to the map: how many windows there are along a wall of so many metres.
float baysOf(float wide){ return max(1., floor(wide / 3.1 + .5)); }
// Its floors above the street: how many, and how high each of them is. See TERRACE.
vec2 storeysOf(float high, int move){
  float left = high - ${(TERRACE.street + TERRACE.attic).toFixed(1)}, least = move == ${SLICE.modern} || move == ${SLICE.level} ? ${TERRACE.later.toFixed(1)} : ${TERRACE.floor.toFixed(1)};
  float n = max(0., floor(left / least + .5));
  return vec2(n, max(left, .01) / max(n, 1.));
}
// What a flat roof is made of, seen from the air: mostly light or grey, some paved with brick, few dark.
vec3 roofOf(float house){
  return house < .28 ? vec3(.687, .651, .571) : house < .4 ? vec3(.584, .509, .381) : house < .66 ? vec3(.434, .413, .371) : house < .76 ? vec3(.323, .352, .347) : house < .92 ? vec3(.552, .323, .216) : vec3(.227, .212, .191);
}
// Where a corner of it goes. Nothing is stretched, and what belongs to a side is only there if that one is open.
vec3 sliceAt(vec3 at, int move){
  #ifdef USE_INSTANCING
    vec3 s = madeSize(), full = vec3(${TERRACE.size.toFixed(1)}, ${TERRACE.high.toFixed(1)}, ${TERRACE.size.toFixed(1)}) * s;
    int has = ${OPEN.left | OPEN.right | OPEN.back}, need = int(aFx.w + .5);
    #ifdef USE_INSTANCING_COLOR
      has = int(floor(instanceColor.r * .5 + .01));
    #endif
    vec2 up = storeysOf(full.y, move);
    int floors = 1 + int(up.x + .5), least = need / 32;
    int sides = need & ${SIDE.left | SIDE.right | SIDE.back | SIDE.tiles};
    if ((sides & has) != sides || ((need & ${SIDE.flat}) != 0 && (has & ${OPEN.tiles}) != 0) || floors < least) return vec3(0.);
    if (move == ${SLICE.some} || move >= ${SLICE.tank}) {
      float often = move == ${SLICE.some} ? ${(ONTOP.some / 100).toFixed(2)} : move == ${SLICE.tank} ? ${(ONTOP.tank / 100).toFixed(2)} : move == ${SLICE.aerial} ? ${(ONTOP.aerial / 100).toFixed(2)} : move == ${SLICE.wash} ? ${(ONTOP.wash / 100).toFixed(2)} : ${(ONTOP.shade / 100).toFixed(2)};
      if (fract(pieceNumber() * (7.3 * float(move - ${SLICE.some}) + 9.7)) > often || (move != ${SLICE.some} && min(full.x, full.z) < (move == ${SLICE.wash} ? 9.5 : 8.))) return vec3(0.);
    }
    vec2 q = position.xz, half_ = full.xz * .5;
    vec2 m = mix(q, sign(q) * (half_ + abs(q) - ${(TERRACE.size / 2).toFixed(1)}), step(${(TERRACE.size / 4).toFixed(2)}, abs(q)));
    float y = move == ${SLICE.left} || move == ${SLICE.right} || move == ${SLICE.storey} || move == ${SLICE.level} ? ${TERRACE.street.toFixed(1)} + up.y * float(least - 2) + position.y
      : position.y < ${(TERRACE.high / 2).toFixed(1)} ? position.y : full.y + position.y - ${TERRACE.high.toFixed(1)};
    if (move == ${SLICE.left} || move == ${SLICE.right}) {
      // At the second window from the middle, or beside it if there is one right there.
      float n = baysOf(full.x), step_ = full.x / n;
      m.x += (move == ${SLICE.left} ? -1. : 1.) * step_ * (n < 1.5 ? 0. : mod(n, 2.) < .5 ? .5 : 1.);
    } else if (move == ${SLICE.ridge}) {
      if ((has & ${OPEN.back}) == 0) m.y = -half_.y;
    }
    // The foundation of a house on a slope stays as deep as it is.
    at.xz = m / s.xz;
    at.y += y / s.y - position.y;
  #endif
  return at;
}
// How far the wings of a bird are open, and how high they are in their beat, -1 to 1: see core/wings.ts.
vec2 wingsNow(){
  vec2 w = vec2(0.);
  #ifdef USE_INSTANCING
    float one = max(length(instanceMatrix[2].xyz), .001);
    w = vec2(length(instanceMatrix[1].xyz), length(instanceMatrix[0].xyz)) / one - 1.;
    w = clamp(w * ${(1 / WINGS).toFixed(1)}, vec2(0., -1.), vec2(1.));
  #endif
  return w;
}
`;

/** Goes right after begin_vertex. */
export const SHAPE_BODY = /* glsl */ `
{
  vLeaf = 1.;
  vLocal = position;
  #ifdef USE_INSTANCING_COLOR
    // Roof boxes, ladders and loads: only on those that carry them. Their number comes on top of the red, see Pool.
    // Higher numbers are parts of rides.
    float kit = floor((aFx.y + .5) / 8.);
    if (kit > 0. && kit < 8. && abs(kit - floor(instanceColor.r * .5)) > .5) transformed = vec3(0.);
  #endif
  #ifdef USE_INSTANCING
    vLocal *= madeSize();
    int part = int(aFx.x + .5);
    if (aSee.w > 150.) transformed.y *= uCrop.x * (1. + .3 * (ownNumber() - .5) * (1. - uCrop.x));
    int move = int(aFx.z + .5);
    if (move >= ${SLICE.plain}) transformed = sliceAt(transformed, move);
    else if (move >= ${MOVES.bird}) {
      vec2 wing = wingsNow();
      if (move == ${MOVES.wing}) {
        // Folded it lies along the body. Open, its length goes to the side, and what was its lower edge to the front.
        float shoulder = aFx.w * .01, along = max(0., shoulder * .45 - position.z) * 1.1;
        float lift = wing.y * along * (.25 + .45 * along);
        vec3 spread = vec3(position.x + sign(position.x) * along, shoulder + lift, shoulder * (.45 + 1.6) - position.y * 1.6 - along * .12);
        transformed = mix(position, spread, wing.x);
      } else if (move != ${MOVES.bird}) {
        // The neck goes down to the front, and the head keeps looking ahead.
        float a = 1.3 * wing.x;
        vec2 joint = vec2(.5, .42), arm = (move == ${MOVES.neck} ? position.yz : vec2(1.1, .5)) - joint;
        vec2 bent = vec2(arm.x * cos(a) - arm.y * sin(a), arm.x * sin(a) + arm.y * cos(a));
        transformed.yz += bent - arm;
      }
      // The scale only carries the message.
      transformed.xy *= length(instanceMatrix[2].xyz) / max(vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)), vec2(.001));
    } else if (move > 0) {
      // Forty seconds from the ship to the pier and back: whole rounds fit into the clock, which starts again after 1000.
      float at = fract(uTime * .025 + ownNumber());
      if (move == ${MOVES.jib}) {
        float a = 1.1 * (smoothstep(.1, .35, at) - smoothstep(.55, .8, at)) - .5;
        transformed.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * transformed.xz;
      } else {
        // Cranes of another size have another way: aFx.w says how many tenths of this one.
        float reach = aFx.w > .5 ? aFx.w * .1 : 1.;
        transformed.z += reach * mix(1.4, -9.9, smoothstep(.2, .38, at) - smoothstep(.7, .88, at));
        float ship = fract(at + .1);
        // On the ship it stops on the highest stack, on the pier it goes down to the ground.
        if (move == ${MOVES.load}) transformed.y -= .7 * reach * (smoothstep(0., .1, ship) - smoothstep(.15, .25, ship)) + reach * 8.8 * (smoothstep(.39, .49, at) - smoothstep(.58, .68, at));
      }
    }
    if (part == 3 || part == 7 || part == 8) {
      float left = part == 8 ? uCrop.w : uLeaf.x;
      // Not all of them drop their leaves on the same day. Where it is always winter there are none.
      left = clamp(left + left * (1. - left) * (ownNumber() - .5) * 2.4, 0., 1.);
      left *= 1. - smoothstep(.3, .8, snowAt(vec3(instanceMatrix[3].x, aLand.x, instanceMatrix[3].z)) - uSnow.x);
      vLeaf = left;
      if (left < .02) transformed = vec3(0.);
    }
  #endif
}
`;

/** Fragment shader: a crown gets holes until nothing is left of it. */
export const LEAF_HEAD = /* glsl */ `
flat varying float vLeaf;
varying vec3 vLocal;
bool leafGone(){
  return vLeaf < .995 && vnoise(vec2(vLocal.x * 2.1 + vLocal.z * 1.7, vLocal.y * 2.4 - vLocal.z * 1.3)) > mix(.08, .97, vLeaf);
}
`;

const BOXES = [0xd9574a, 0x2f7fa8, 0xf0b63c, 0x4aa38a, 0xe8e2d2, 0x8c6bb1, 0xe07f3a, 0x54697c] as const;

/** Colour of a tinted part: leaves, needles, shrubs, vines, fruit and containers. */
export const TINT = /* glsl */ `
${FALL}
vec3 boxColour(float n){
  vec3 c = ${glsl(BOXES[0])};
${BOXES.slice(1).map((hex, i) => `  if (n > ${i}.5) c = ${glsl(hex)};`).join('\n')}
  return c;
}
vec3 seasonTint(int part, vec3 tint, float own){
  // The same for the three corners of a facet, so that no two facets of a crown are quite alike.
  float facet = fract(sin(dot(normal, vec3(12.99, 78.23, 37.72))) * 43.75);
  vec3 leaf = tint;
  if (part == 8) leaf = vec3(1.);
  // Three colours further for each of them, so that all eight are different.
  else if (part >= ${BOXED}) leaf = boxColour(floor(fract(own * 7.7 + float(part - ${BOXED}) * .375) * 8.));
  // Out of season flowers and lily pads are dry and brown, but still there to be eaten.
  else if (part == 6) leaf = mix(vec3(.33, .23, .13) * (.8 + .4 * facet), tint, uMood.x);
  else if (part == 3 || part == 5 || part == 7) {
  float a = fract(own * 7.7);
  float b = fract(own * 5.3);
  // A few trees are planned in warm colours. Outside autumn they are green like the others.
  leaf = mix(tint, vec3(.19, .4, .075) * (.8 + .4 * a), smoothstep(0., .1, tint.r - tint.g));
  leaf = mix(leaf, vec3(.36, .62, .13) * (.85 + .3 * facet), uLeaf.y * (part == 3 ? .62 : .4));
  if (part == 3 && a < .62) leaf = mix(leaf, petalColour(fract(a * 6.) * .7 + facet * .3), uLeaf.z * step(.1, facet));
  if (part == 3) {
    vec3 gold = fallColour(b * 1.06 + (facet - .5) * .24);
    // Some take their time.
    leaf = mix(leaf, b > .95 ? vec3(.42, .45, .08) : gold, uLeaf.w);
  } else leaf = mix(leaf, a < .4 ? fallColour(.65 + .35 * b) : tint * vec3(1.5, .95, .7), uLeaf.w * .85);
  }
  return leaf;
}
`;
