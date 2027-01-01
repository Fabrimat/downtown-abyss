/**
 * Shaders. All of them share one set of uniforms describing the hole, the night, the camera
 * and the land.
 *
 * Objects carry the land underneath them in an attribute, `aLand`. Only the few things that are
 * laid over the ground (decals, ring, lip of the shaft) read its height from a texture.
 */
import { BackSide, Color, CustomBlending, DoubleSide, MeshDepthMaterial, MeshLambertMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial, Vector2, Vector3, Vector4, type Material, type Texture } from 'three';
import { PORT } from '../sim/lens';
import { LAYERS, SNOWED, THAW } from '../sim/plan/ground';
import { NODE, WATER, type Pool } from '../sim/terrain';
import { MOST } from './curtain';
import { CROWN, STEM } from './geometry';
import { TIER } from './drape';
import { GAPS, GAP_CITY, GAP_GROUND, GAP_WATER, gapUniforms } from './openings';
import { NOTCH, TERRACE } from '../sim/plan/terraces';
import { MOVES, SLICE } from './models/parts';
import { FIRST_LIGHT } from './models/lineboard';
import { FLOOD, RIDE_HEAD, rideUniforms } from './rides';
import { FALL, LEAF_HEAD, NOISE, SHAPE_BODY, SHAPE_HEAD, SNOW_AT, TINT, climate, glsl } from './season';
import { STREET, STREET_HEAD, STREET_VERTEX, STREET_VERTEX_HEAD, street } from './street';

/** The numbers of the porthole the way a shader writes them. */
const P = Object.fromEntries(Object.entries(PORT).map(([k, v]) => [k, v.toFixed(3)])) as Record<keyof typeof PORT, string>;

/** Nodes along each side of the height texture. A power of two. */
export const RELIEF = 128;
/** Corners around the shaft. */
export const SIDES = 48;

export const shared = {
  /** x, z, radius, depth of the hole in scene space. */
  uHole: { value: new Vector4(0, 0, 1, 2) },
  /** Height of the land under the hole. */
  uLift: { value: 0 },
  /** Heights of the nodes around the camera, see relief.ts, and the node at the origin of the scene. */
  uRelief: { value: null as Texture | null },
  uSill: { value: new Vector4(0, 0, 0, 0) },
  /** How much higher than `uLift` the ground is around the edge of the hole, where a wall is close: one for each corner of the shaft. */
  uBank: { value: new Float32Array(SIDES) },
  uNodes: { value: new Vector2() },
  /**
   * The dam nearby, see `Pool` in terrain.ts: where it stands in scene space and the direction upstream, half of
   * its width with how far it reaches up and down, and the two levels. Without a dam it is less than nothing wide.
   */
  uPool: { value: new Vector4(0, 0, 0, 1) },
  uReach: { value: new Vector3(-1, 0, 0) },
  uLevels: { value: new Vector2(WATER, WATER) },
  /** What runs out of that dam, see torrent.ts: metres that it has come, how much it is from 0 to 1, and the seconds it has run. */
  uRun: { value: new Vector4() },
  /** Direction towards the sun or the moon. */
  uSun: { value: new Vector3(0, 1, 0) },
  uNight: { value: 0 },
  /** Where the power is out: x, z, radius in scene space, and how far down the lights are. */
  uDark: { value: new Vector4(0, 0, 1, 0) },
  uTime: { value: 0 },
  /** Offset that keeps ground patterns continuous when the origin moves. */
  uOrigin: { value: new Vector3() },
  uEye: { value: new Vector3() },
  /** Direction from the camera to the hole, and how far that is. */
  uSight: { value: new Vector4(0, -1, 0, 1) },
  /** See `Port` in lens.ts. */
  uPort: { value: new Vector2() },
  /** Things that open up in front of the hole, see curtain.ts: where they stand (x, z), how far they are open and how far they are left out altogether. */
  uPane: { value: Array.from({ length: MOST }, () => new Vector4()) },
  uPanes: { value: 0 },
  /** Drift of the clouds (x, z), height of the hole, and how far up a mountain it is (0 to 1). */
  uAir: { value: new Vector4() },
  /** Metres between which the shadows below things fade, where the city ends in the haze. Far beyond everything as a rule. */
  uHaze: { value: new Vector2(1e6, 2e6) },
  uAbyss: { value: new Color(0x1a1030) },
  /** See LAYERED. */
  uStep: { value: 4e-6 },
  /** Fade buildings that stand between the camera and the hole. */
  uCutaway: { value: 1 },
  /** How much the ground opens that lies higher than the hole and covers it, 0 to 1: above a wall on the side of the camera. */
  uBrow: { value: 0 },
  ...gapUniforms,
  ...climate,
  ...rideUniforms,
  ...street,
  /** 1 for open water with everything, 0 for the version that slow devices get. */
};

/**
 * Brings a flat surface nearer to the camera by its layer, in the depth buffer only. The step is
 * the same at any distance and well above the errors of the buffer, so what lies on top always
 * wins, however high the camera is. With 24 bits that hides less than a pixel of what stands on
 * the ground, with 16 bits the lowest few.
 */
const LAYERED = /* glsl */ `
uniform float uStep;
void layered(float layer){ gl_Position.z -= uStep * layer * gl_Position.w; }
`;

/** How much of the light at night is left here. */
export const POWER = /* glsl */ `
uniform vec4 uDark;
float power(vec2 p){ return 1. - uDark.w * (1. - smoothstep(uDark.z - 4., uDark.z + 4., distance(p, uDark.xy))); }
`;

/** The step for a depth buffer with this many bits. */
export function depthStep(bits: number): number {
  return Math.max(4e-6, 5 / 2 ** bits);
}

const SNOW = glsl(0xf7fbff);

/** Slightly irregular opening, shared by everything that lies flat on the ground. */
const RIM = /* glsl */ `
uniform vec4 uHole;
float rimRadius(vec2 d){
  float a = atan(d.y, d.x);
  return uHole.z * (1. + .022*sin(a*5.+uHole.x*.35) + .016*sin(a*9.-uHole.y*.45) + .01*sin(a*17.));
}
`;

/** Height of the land, on the same triangles as Terrain.ground and the ground meshes. */
const LAND = /* glsl */ `
uniform highp sampler2D uRelief;
uniform vec2 uNodes;
// Around the hole at the edge of a yard: where, how high and how far. Between the nodes there is a wall, and no slope.
uniform vec4 uSill;
float node(ivec2 n){ return texelFetch(uRelief, n & ${RELIEF - 1}, 0).r; }
float land(vec2 p){
  vec2 q = p / ${NODE.toFixed(1)};
  vec2 i = floor(q), f = q - i;
  ivec2 n = ivec2(i) + ivec2(uNodes);
  float a = node(n), d = node(n + 1);
  bool east = f.x > f.y;
  float c = node(n + (east ? ivec2(1, 0) : ivec2(0, 1)));
  float y = a + (east ? (c - a) * f.x + (d - c) * f.y : (d - c) * f.x + (c - a) * f.y);
  return distance(p, uSill.xy) < uSill.w ? uSill.z : y;
}
`;

/** How far the water has sunk towards the hole, `d` away from it. Needs `uHole`. */
const FUNNEL = /* glsl */ `
float funnel(float d){ return .5 * uHole.z * exp(-1.6 * max(0., d / uHole.z - 1.)); }
`;

/** Level of the water at a place, whether there is any or not: `Terrain.tide`. The place is in scene space, as for `land`. */
export const TIDE = /* glsl */ `
uniform vec4 uPool;
uniform vec3 uReach;
uniform vec2 uLevels;
// 1 above the dam, -1 below it, 0 where it does not matter.
float poolSide(vec2 p){
  vec2 d = p - uPool.xy;
  float a = dot(d, uPool.zw), b = abs(d.x * uPool.w - d.y * uPool.z);
  return b > uReach.x || a > uReach.y || a < -uReach.z ? 0. : a > 0. ? 1. : -1.;
}
float levelOf(float side){ return side > .5 ? uLevels.x : side < -.5 ? uLevels.y : ${WATER.toFixed(2)}; }
float waterAt(vec2 p){ return levelOf(poolSide(p)); }
`;

/** Tells the shaders about the dam nearby, if there is one. `x` and `z` are the origin of the scene. */
export function placePool(p: Pool | null, x: number, z: number): void {
  if (!p) {
    shared.uReach.value.set(-1, 0, 0);
    return;
  }
  shared.uPool.value.set(p.x - x, p.z - z, p.ux, p.uz);
  shared.uReach.value.set(p.half, p.up, p.down);
  shared.uLevels.value.set(p.high, p.low);
}

/** Height of the land, or of the water where it is covered. Needs `uHole`. */
export const SURFACE = /* glsl */ `
${LAND}
${FUNNEL}
${TIDE}
/** The same where the water is so deep. It never falls dry, or the shore would change its shape. */
float sink(float d, float deep){ return min(funnel(d), .7 * max(0., deep)); }
float surface(vec2 p){
  float y = land(p), level = waterAt(p), deep = level - y;
  return deep <= 0. ? y : level - sink(length(p - uHole.xy), deep);
}
`;

/**
 * Per instance: height of the land under its middle, the slope there east and south, and how
 * far its lowest vertices reach down to meet the land, or -1 when it does not stand upright.
 */
const INSTANCE_LAND = /* glsl */ `
attribute vec4 aLand;
`;

/** Moves the parts of rides, and pulls the foot of something that stands on a slope down to the lowest corner of its plot. Needs `RIDE_HEAD`. */
const PLINTH = /* glsl */ `
#include <begin_vertex>
transformed = ridePlace(transformed);
#ifdef USE_INSTANCING
  if (aLand.w > 0. && position.y < .01) transformed.y -= aLand.w / max(length(instanceMatrix[1].xyz), .001);
#endif
`;

/** So far above the water is the ground of what stands on the bottom of it, see `settle` in stage.ts. */
export const FOOTING = 0.0004;
/** What has its ground so far below the water does not float either: the wall of a dam and what belongs to it. */
export const ANCHORED = 3;

/** Whatever floats goes down with the water around the hole, and leans towards it. Needs `TIDE`. */
const FLOAT = /* glsl */ `
float floated = 0.;
#ifdef USE_INSTANCING
  float afloat = waterAt(instanceMatrix[3].xz) + ${FOOTING.toFixed(4)};
  if (aLand.x < afloat && aLand.x > afloat - ${ANCHORED.toFixed(1)}) {
    vec2 out_ = instanceMatrix[3].xz - uHole.xy;
    // It lets go of the bottom little by little.
    float loose = clamp((afloat - aLand.x) *${(1 / FOOTING).toFixed(1)}, 0., 1.);
    float far_ = length(out_), sunk = loose * funnel(far_);
    // The slope of the water under its middle, seen from its own axes.
    float lean = min(1.6 * sunk / uHole.z, .6) * smoothstep(.4, 1., far_ / uHole.z);
    mat3 turn = mat3(instanceMatrix);
    floated = lean * dot((turn * transformed).xz, out_ / max(far_, .01)) - sunk;
    transformed += (vec3(0., floated, 0.) * turn) / vec3(dot(turn[0], turn[0]), dot(turn[1], turn[1]), dot(turn[2], turn[2]));
  }
#endif
`;

/**
 * Shadows of the instanced objects, with the same feet, leaves and hats as the objects themselves. What floats
 * goes down with the water here as well, or it would lie in the shadow of the place where it was.
 */
export function cityShadowMaterial(): MeshDepthMaterial {
  const m = new MeshDepthMaterial();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, climate, rideUniforms, { uHole: shared.uHole, uTime: shared.uTime, uPool: shared.uPool, uReach: shared.uReach, uLevels: shared.uLevels });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aFx;\nattribute vec4 aSee;\n${INSTANCE_LAND}\nuniform vec4 uHole;\n${FUNNEL}\n${TIDE}\n${SNOW_AT}\n${SHAPE_HEAD}\n${RIDE_HEAD}`).replace('#include <begin_vertex>', PLINTH + SHAPE_BODY + FLOAT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${NOISE}\n${LEAF_HEAD}`).replace('#include <map_fragment>', 'if (leafGone()) discard;');
  };
  m.customProgramCacheKey = () => 'city-shadow';
  return m;
}

/** High up, the shadows of clouds pass over the land and mist lies in the valleys. Needs `NOISE` and `vWPos`. */
const AIR = /* glsl */ `
#include <fog_fragment>
if (uAir.w > .01) {
  vec2 q = vWPos.xz + uAir.xy;
  float cloud = smoothstep(.5, .78, vnoise(q * .011) * .7 + vnoise(q * .031) * .3);
  gl_FragColor.rgb *= 1. - .22 * uAir.w * cloud;
  float below = smoothstep(18., 80., uAir.z - vWPos.y);
  float wisp = .3 + .7 * smoothstep(.25, .8, vnoise(q * .017 + 40.) * .65 + vnoise(q * .06 - uAir.yx * .02) * .35);
  #ifdef USE_FOG
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, .72 * uAir.w * below * wisp);
  #endif
}
`;

export function patch(m: Material, key: string, vertexHead: string, vertexBody: string, colour: string, fragmentHead: string, fragmentBody: string, emissive = '', begin = '#include <begin_vertex>', normal = '#include <beginnormal_vertex>'): void {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${vertexHead}`)
      .replace('#include <beginnormal_vertex>', normal)
      .replace('#include <begin_vertex>', begin)
      .replace('#include <color_vertex>', colour)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\n${vertexBody}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec4 uAir;\n${fragmentHead}`)
      .replace('#include <fog_fragment>', AIR)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${fragmentBody}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`);
  };
  m.customProgramCacheKey = () => key;
}

const SIEVE = /* glsl */ `
// Ordered dots in blocks of eight by eight pixels: 1/128 to 127/128, all of them the same number of times.
float sieve2(vec2 p){ return fract(dot(mod(floor(p), 2.), vec2(.5, .75))); }
float sieve(vec2 p){ return sieve2(p * .25) * .0625 + sieve2(p * .5) * .25 + sieve2(p) + .0078125; }
`;

/**
 * What is left out of a thing so that the hole can be seen. `cutShare` says how much of a place is
 * gone, 0 to 1 with soft edges: by the porthole in whatever covers the hole, see curtain.ts and PORT
 * in lens.ts, right in front of the camera, and at the foot of what stands over the hole and is too
 * big to fall. Things that are falling in stay whole. `sieve` turns the share into dots.
 */
const CUT = /* glsl */ `
${SIEVE}float cutShare(){
  float r = uHole.z, share = 0.;
  if (uCutaway > .5 && vHigh > ${P.above}) {
    vec3 rel = vWPos - uEye;
    float t = dot(rel, uSight.xyz), clearance = uSight.w - r * ${P.low} - ${P.floor} - t;
    if (vUpright > .5 && vOpen > 0. && t > 0. && clearance > 0.) {
      // Narrow things such as trees are often the next bite, and only become a screen.
      float wide = vSee.z < ${P.narrow} ? smoothstep(${P.longFrom}, ${P.longTo}, vSee.y / r) : 1.;
      float core = r * ${P.core} + ${P.rim}, d = length(rel - uSight.xyz * t);
      // As large in the picture at any height as it is around the hole.
      vec2 w = mix(vec2(core, core + ${P.brink}), uPort, wide) * t / uSight.w;
      share = vOpen * (1. - smoothstep(w.x, w.y, d)) * smoothstep(0., ${P.soft}, clearance) * mix(${P.screen}, 1., wide);
    }
    vec2 room = mix(vec2(${P.clear}, ${P.whole}), vec2(${P.past}, ${P.beyond}), vUpright > .5 ? vOpen * step(${P.narrow}, vSee.z) : 0.);
    float gone = vGone;
    // The trunk of a tree that looms stays, or only slivers of its foot would lie there: it goes where it hides the hole.
    if (vCrown > .1 && vCrown < .5) gone *= 1. - smoothstep(uPort.x, uPort.y, length(rel - uSight.xyz * t) * uSight.w / max(t, 1.));
    share = max(share, max(gone, 1. - smoothstep(room.x, room.y, length(rel) / uSight.w)));
    // Crowns open around the hole, whether they cover it or not: as large in the picture at any height.
    if (vCrown > .5 && vUpright > .5) {
      float clear = max(${P.leavesLeast}, r * ${P.leaves});
      float end = max(clear + ${P.leavesSoft}, r * ${P.leavesEnd});
      share = max(share, 1. - smoothstep(clear, end, length(rel - uSight.xyz * t) * uSight.w / max(t, 1.)));
    }
  }
  // What an open house stands on is too low to be cut with the rest, and would lie around the hole like a lid.
  if (uCutaway > .5 && vUpright > .5 && vSee.z >= ${P.narrow} && vHigh > .02 && vHigh <= ${P.above})
    share = max(vOpen, vGone) * (1. - smoothstep(uPort.x, uPort.y, length(vWPos.xz - uHole.xy)));
  // Posts in the water go with the rest of the foot, or their lower ends would hang over the hole alone.
  if (vUpright > .5 && r < vSee.y && (vHigh > .02 || vUpright > 2.5) && vHigh < r * 1.1 + 1.)
    share = max(share, (1. - smoothstep(.97, 1.03, length(vWPos.xz - uHole.xy) / r)) * (r > vSee.z ? .5 : 1.));
  return share;
}
`;

/** Buildings, vehicles, people, trees: every instanced object. */
export function cityMaterial(): MeshLambertMaterial {
  // Boxes have no underside. With their backs alone, light would fall through every ledge and draw thin lines into the shadows.
  const m = new MeshLambertMaterial({ vertexColors: true, shadowSide: DoubleSide });
  patch(
    m,
    'city',
    /* glsl */ `
attribute vec4 aFx; // tint, glow, moving part and shoulder
attribute vec4 aSee; // see veil.ts, in steps of 0.1 m; the last one is how much snow it takes
${INSTANCE_LAND}
uniform float uLift;
uniform vec4 uHole;
${FUNNEL}
${TIDE}
${SNOW_AT}
${SHAPE_HEAD}
${RIDE_HEAD}
${TINT}
uniform vec4 uPane[${MOST}];
uniform int uPanes;
flat varying float vSnow;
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
`,
    /* glsl */ `
{
  vUpright = 0.;
  vOpen = vGone = 0.;
  vec4 w = vec4(transformed, 1.);
  vec3 scl = vec3(1.);
  #ifdef USE_INSTANCING
    w = instanceMatrix * w;
    scl = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    // 0 fallen or falling, 1 standing, 2 standing on a foundation, 3 on the bottom of the water.
    vUpright = aLand.w < 0. ? 0. : aLand.w > 0. ? 2. : 1.;
    if (aLand.w > 0. && abs(aLand.x - waterAt(instanceMatrix[3].xz) - ${FOOTING.toFixed(4)}) < ${(FOOTING / 2).toFixed(4)}) vUpright = 3.;
    vHigh = w.y - floated - aLand.x - dot(aLand.yz, w.xz - instanceMatrix[3].xz);
    for (int i = 0; i < uPanes; i++) {
      vec2 off = instanceMatrix[3].xz - uPane[i].xy;
      if (dot(off, off) < .0004) {
        vOpen = uPane[i].z;
        vGone = uPane[i].w;
      }
    }
  #endif
  vWPos = (modelMatrix * w).xyz;
  #ifndef USE_INSTANCING
    vHigh = vWPos.y - uLift;
  #endif
  vSee = aSee.xyz * .1 * max(scl.x, scl.z);
  // ${CROWN} marks the crown of a tree and ${STEM} its trunk, see geometry.ts: 1 and a quarter.
  vCrown = step(${CROWN - 0.5}, aSee.w) * step(aSee.w, 150.) + .25 * step(${STEM - 0.5}, aSee.w) * step(aSee.w, ${STEM + 0.5});
  vec3 lp = transformed * scl;
  // Horizontal metres along the wall, height in metres, and whether this is a wall at all.
  vFacade = vec3(abs(normal.x) > .5 ? lp.z : lp.x, lp.y, abs(normal.y) < .3 ? 1. : 0.);
  vGlow = mod(aFx.y + .5, 8.) - .5;
  #ifdef USE_INSTANCING
    if (vGlow > 5.5) {
      // Counted in windows and floors instead of metres, so that no window is cut off at a corner. Above 1 is a number that all walls of a house share, above 2 it is a plain block.
      float along = vFacade.x, wide = (abs(normal.x) > .5 ? scl.z : scl.x) * ${TERRACE.size.toFixed(1)};
      if (int(aFx.z + .5) == ${SLICE.cut}) {
        // Its other end is at the corner that is cut off.
        wide -= ${NOTCH.toFixed(1)};
        along += ${(NOTCH / 2).toFixed(1)};
      }
      bool slant = min(abs(normal.x), abs(normal.z)) > .3;
      float bays = slant ? 1. : baysOf(wide);
      vFacade.x = slant ? .5 * sign(position.x - ${((TERRACE.size - NOTCH) / 2).toFixed(1)}) : along / wide * bays + (mod(bays, 2.) < .5 ? .5 : 0.);
      vFacade.y = vGlow < 6.5 ? (vFacade.y - ${TERRACE.street.toFixed(1)}) / storeysOf(scl.y * ${TERRACE.high.toFixed(1)}, int(aFx.z + .5)).y : vFacade.y / ${TERRACE.street.toFixed(1)};
      #ifdef USE_INSTANCING_COLOR
        vFacade.z = (int(aFx.z + .5) == ${SLICE.modern} ? 2. : 1.) + (floor(31. * fract(dot(vec2(mod(instanceColor.r, 2.), instanceColor.g), vec2(57.3, 91.7)))) + .5) / 32.;
      #endif
    }
  #endif
  #ifdef USE_INSTANCING
    // The outside of a folded wing is the upper side of an open one.
    if (int(aFx.z + .5) == ${MOVES.wing}) vNormal = normalize(mix(vNormal, sign(normal.x * position.x) * (viewMatrix * vec4(0., 1., 0., 0.)).xyz, wingsNow().x));
  #endif
  #ifdef USE_INSTANCING_COLOR
    // Nobody is in it, so its lamps are off.
    if (instanceColor.b > 1.5 && vGlow > 2.5 && vGlow < 4.5) vGlow = 0.;
  #endif
  // Snow lies on whatever faced the sky when the model was made, also while it tips over.
  int part = int(aFx.x + .5);
  vSnow = min(1., aSee.w * .01) * (part == 4 ? smoothstep(0., .35, normal.y) * .8 : smoothstep(.3, .62, normal.y));
  // The height of the land counts, not that of the roof.
  if (vSnow > .01) vSnow *= snowAt(vec3(vWPos.x, vWPos.y - vHigh, vWPos.z));
}`,
    /* glsl */ `
vColor = vec4(1.);
vSeed = 0.;
{
  vec3 base = color;
  vec3 tint = vec3(1.);
  #ifdef USE_INSTANCING_COLOR
    // Above 2 the red also carries the number of a kit, and the blue says that the lamps are off.
    tint = vec3(mod(instanceColor.r, 2.), instanceColor.g, mod(instanceColor.b, 2.));
    vSeed = fract(dot(tint, vec3(7.31, 3.17, 5.73)) + madeSize().x * 13.7);
  #endif
  int part = int(aFx.x + .5);
  if (part > 1) {
    float s = fract(dot(tint, vec3(17.3, 9.1, 23.7)));
    vec3 skin = mix(vec3(.13, .055, .03), vec3(.78, .48, .33), s);
    float own = ownNumber();
    if (part >= ${FIRST_LIGHT}) {
      int cell = part - ${FIRST_LIGHT};
      int mask = int(tint[cell / 15] * 32768.);
      if ((mask & (1 << (14 - cell % 15))) == 0) {
        base = vec3(.007, .022, .034);
      }
    } else if (part == 2) base = skin;
    else base *= seasonTint(part, tint, own);
    tint = vec3(1.);
  }
  vColor.rgb = base * mix(vec3(1.), tint, min(aFx.x, 1.));
  #ifdef USE_INSTANCING_COLOR
    // The glass of a lamp that is off is grey, so that nobody takes it for a lit one by day.
    float kind = mod(aFx.y + .5, 8.) - .5;
    if (instanceColor.b > 1.5 && kind > 2.5 && kind < 3.5) vColor.rgb = mix(vColor.rgb, vec3(dot(vColor.rgb, vec3(.35, .5, .15))), .65) * vec3(.42, .47, .54);
  #endif
  if (aSee.w > 150.) {
    // Green shoots, ripe ears, and pale stubble.
    float light = dot(vColor.rgb, vec3(.35, .5, .15));
    vColor.rgb = mix(vColor.rgb, vec3(.42, .8, .2) * (.35 + .6 * light), uCrop.y);
    vColor.rgb = mix(vColor.rgb, vec3(.62, .5, .28) * (.6 + .5 * light), uCrop.z);
  }
}`,
    /* glsl */ `
${NOISE}
${GAPS}
${LEAF_HEAD}
${FLOOD}
${POWER}
flat varying float vSnow;
uniform vec4 uHole;
uniform float uNight;
uniform float uTime;
uniform float uCutaway;
uniform vec3 uEye;
uniform vec4 uSight;
uniform vec2 uPort;
uniform vec3 uAbyss;
uniform float uLift;
flat varying vec3 vSee;
flat varying float vOpen;
flat varying float vGone;
flat varying float vCrown;
varying vec3 vWPos;
varying float vHigh; // metres above the land right there
varying vec3 vFacade;
flat varying float vGlow;
flat varying float vSeed;
flat varying float vUpright;
${CUT}
`,
    /* glsl */ `
vec3 glowOut = vec3(0.);
if (leafGone()) discard;
{
  bool gap = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) < .5;
  float away = length(vWPos.xz - uHole.xy);
  if (cutShare() > sieve(gl_FragCoord.xy)) discard;
  // Depth of the shaft that this point may hang into.
  float hollow = away < uHole.z * 1.2 ? uHole.w : 0.;
  ${GAP_CITY}
  // Posts in the water can be seen as far down as it has sunk.
  if (vUpright > 2.5 && away < uHole.z * 1.05 && vHigh < -.5 * uHole.z) discard;
  // The foundation on a slope is bare stone, and never hangs into the shaft.
  if (vFacade.y < -.01 && vUpright > 1.5 && vUpright < 2.5) {
    if (away < uHole.z * 1.05) discard;
    diffuseColor.rgb = mix(vec3(.4, .36, .31), diffuseColor.rgb, .25) * (.93 + .1 * step(.5, fract(vFacade.y * 1.1)));
  }
  int g = int(vGlow + .5);
  float light = uNight * power(vWPos.xz);
  if (g == 3) {
    glowOut = diffuseColor.rgb * light * 1.25;
    diffuseColor.rgb *= 1. - .3 * uNight;
  } else if (g == 4) {
    glowOut = diffuseColor.rgb * .9;
  } else if (g > 0 && vFacade.z > .5 && vFacade.y > -.01) {
    vec2 cell = g > 5 ? vec2(1.) : g == 2 ? vec2(1.5, 3.) : g == 5 ? vec2(2.6, 3.6) : vec2(2.1, 3.);
    vec2 p = vec2(vFacade.x, vFacade.y - (g >= 5 ? 0. : .35)) / cell;
    vec2 id = floor(p + vec2(.5, 0.));
    if (g == 7) id.y = 0.;
    vec2 f = vec2(fract(p.x + .5) - .5, fract(p.y) - .5);
    vec2 aa = fwidth(p) * .8 + .0001;
    vec2 half_ = g == 2 ? vec2(.45, .38) : g == 5 ? vec2(.42, .34) : vec2(.24, .27);
    // Houses wall to wall, see models/terraces.ts: tall windows above, and openings that begin on the ground.
    // In steps, or its last digits would differ from one pixel to the next.
    float own = floor(fract(vFacade.z) * 32.) / 32.;
    bool plain = vFacade.z > 2.;
    if (g == 6) {
      f.y += plain ? -.02 : .06;
      half_ = plain ? vec2(.27, .23) : vec2(.18, .32);
    } else if (g == 7) {
      f.y = p.y;
      half_ = plain ? vec2(.4, .68) : vec2(.34, own > .5 ? .8 - 1.6 * f.x * f.x : .72);
    }
    vec2 e = smoothstep(half_ + aa, half_ - aa, abs(f));
    // Frame around punched windows.
    float win = e.x * e.y;
    float keepDetail = 1. - smoothstep(.35, 1.1, max(aa.x, aa.y));
    float r = hash12(id + floor(vSeed * 91.) + (abs(vWPos.x) > 1e6 ? 1. : 0.));
    vec3 pane = g == 2 ? mix(vec3(.10,.23,.33), vec3(.34,.58,.68), .35 + .65 * smoothstep(0., 40., vFacade.y)) * (.82 + .3 * r) : mix(vec3(.09,.15,.22), vec3(.27,.4,.5), r * .7 + .2 * f.y);
    float cover = g == 2 ? .8 : .28;
    if (g == 2) pane = mix(pane, diffuseColor.rgb, .35);
    vec3 far = mix(diffuseColor.rgb, pane, cover);
    // A sill catches the light under each window.
    float sill = g == 1 ? smoothstep(aa.y, 0., abs(f.y + .31) - .025) * smoothstep(aa.x, 0., abs(f.x) - .29) : 0.;
    vec3 near = mix(diffuseColor.rgb, pane, win);
    near = mix(near, min(diffuseColor.rgb * 1.25 + .05, vec3(1.)), sill * (1. - win));
    if (g > 5) {
      vec2 q = abs(f);
      vec3 stone = mix(diffuseColor.rgb, vec3(.93, .9, .83), .75);
      if (g == 6 && !plain) {
        // A frame of stone with a ledge on top, and on some houses shutters that stand open.
        vec2 ring = smoothstep(half_ + vec2(.045, .04) + aa, half_ + vec2(.045, .04) - aa, q);
        float top_ = smoothstep(.03 + aa.y, .03 - aa.y, abs(f.y - half_.y - .06)) * smoothstep(half_.x + .1 + aa.x, half_.x + .1 - aa.x, q.x);
        near = mix(near, stone, max(ring.x * ring.y, top_) * (1. - win));
        vec3 wood = own < .5 ? vec3(.02, .16, .1) : own < .8 ? vec3(.015, .1, .075) : vec3(.2, .11, .06);
        float slats = .82 + .18 * step(.5, fract(p.y * 34.)) * (1. - smoothstep(.008, .02, aa.y));
        float leaf = smoothstep(.055 + aa.x, .055 - aa.x, abs(q.x - half_.x - .07)) * e.y * step(own, .95);
        near = mix(near, wood * slats, leaf);
        // Some are closed.
        float shut = step(.74, r) * win;
        near = mix(near, wood * slats, shut);
        win *= 1. - shut;
      } else if (g == 6) {
        // A shutter that rolls down, more or less.
        float down = win * step(half_.y - 2. * half_.y * step(.35, r) * r * .8, f.y);
        near = mix(near, vec3(.72, .69, .61), down);
        win *= 1. - down;
      } else {
        // Gates of wood, metal that rolls down, or a window with things in it.
        float kind = hash12(id + own * 37.);
        vec3 leaf = kind < .2 ? vec3(.24, .15, .09) * (.8 + .2 * step(.03, abs(f.x))) : vec3(.16, .17, .18) * (.86 + .14 * step(.5, fract(p.y * 16.)));
        float shut = step(kind, .6) * win;
        // Courses of stone, darker right above the pavement.
        near *= 1. - (plain ? 0. : .1 * smoothstep(.02 + aa.y, .02 - aa.y, abs(fract(p.y * 8.) - .5) / 8.) * (1. - win));
        near = mix(near, near * vec3(.72, .71, .7), step(p.y, .17) * (1. - win));
        near = mix(near, stone, (1. - win) * (plain ? 0. : smoothstep(half_.x + .05 + aa.x, half_.x + .05 - aa.x, q.x) * smoothstep(half_.y + .05 + aa.y, half_.y + .05 - aa.y, f.y)));
        near = mix(near, leaf, shut);
        win *= 1. - shut;
        cover = .22;
      }
    }
    diffuseColor.rgb = mix(far, near, keepDetail);
    float lit = step(g == 5 ? .15 : .52, hash12(id * 1.7 + floor(vSeed * 57.) + 3.1));
    vec3 lamp = mix(vec3(1., .62, .25), vec3(1., .84, .5), r);
    glowOut = lamp * lit * light * mix(cover * .55, win, keepDetail) * .85;
  }
  if (vSnow > .01) {
    // Patches that grow together, with soft edges.
    float n = vnoise(vLocal.xz * 1.25 + vLocal.y * .6 + vSeed * 31.) * .7 + vnoise(vLocal.xz * 4.3) * .3;
    // Under full snow even the thin places are nearly white: small red gaps on a roof look like stains.
    float s = max(smoothstep(n * .8, n * .8 + .22, vSnow), smoothstep(.4, .75, vSnow) * .88);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${SNOW} * (.94 + .08 * n), s);
    glowOut *= 1. - s;
  }
  // Baked-looking occlusion where things meet the ground.
  float ao = mix(.66, 1., smoothstep(-.1, 2.4, vHigh));
  diffuseColor.rgb *= ao;
  diffuseColor.rgb *= 1. + FLOODED * floodAt(vWPos.xz);
  if (vHigh < 0. && hollow > 0.) {
    float k = clamp(-vHigh / (hollow * .62), 0., 1.);
    diffuseColor.rgb = mix(diffuseColor.rgb, uAbyss, sqrt(k));
    glowOut *= 1. - k;
    glowOut += uAbyss * k * .8;
  }
}`,
    'totalEmissiveRadiance += glowOut;',
    PLINTH + SHAPE_BODY + FLOAT,
    '#include <beginnormal_vertex>\nobjectNormal = rideNormal(objectNormal);',
  );
  return m;
}

/**
 * Open water. Its mesh is centred on the hole, see water.ts, and knows nothing of shores: every
 * pixel compares the level with the height of the land, so the outline is whatever the land says.
 *
 * One sheet has one level, or it would lie at a slant from one of its rings to the next. So a dam needs two
 * more: `side` is 1 for the water above it, -1 for the water below it, and each leaves out what is not its own.
 */
export function waterMaterial(side: -1 | 0 | 1 = 0): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ transparent: true, depthWrite: false, side: DoubleSide, forceSinglePass: true });
  patch(
    m,
    'water',
    /* glsl */ `
uniform vec3 uOrigin;
uniform float uSide;
${RIM}
${SURFACE}
varying vec3 vWPos;
varying vec2 vPat;
varying float vFall;
#ifndef RICH
varying vec3 vTurn; // five times the angle as cosine and sine, and the logarithm of the distance
#endif
`,
    'vPat = vWPos.xz + uOrigin.xz;',
    '',
    /* glsl */ `
${NOISE}
${RIM}
${SURFACE}
${GAPS}
${SNOW_AT}
// How still the water is, 0 to 1. Only the nodes that know count: the dry ones say -1.
float still(vec2 p){
  vec2 q = p / ${NODE.toFixed(1)}, i = floor(q), f = q - i, s = vec2(0., .001);
  ivec2 n = ivec2(i) + ivec2(uNodes);
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    float v = texelFetch(uRelief, (n + o) & ${RELIEF - 1}, 0).g;
    vec2 w = mix(1. - f, f, vec2(o));
    if (v >= 0.) s += w.x * w.y * vec2(v, 1.);
  }
  return s.x / s.y;
}
// Foam where the water runs, see torrent.ts: down the gorge in long strands that get calmer with every metre and as
// the gorge fills up, white where the fall hits it, and along the wall and the sides. In the lake it runs together
// towards the gap. o: from the dam, d: how deep the water is.
uniform vec4 uRun;
float rapids(vec2 o, float d){
  float b = o.x * uPool.w - o.y * uPool.z, run = -dot(o, uPool.zw), foam;
  if (run > 0.) {
    float white = vnoise(vec2(b * .7, run * .14 - uRun.z * 1.3));
    #ifdef RICH
      white = white * .6 + .4 * vnoise(vec2(b * 1.6 + 5., run * .33 - uRun.z * 3.));
    #endif
    // The strands spread out from the gap until they reach the sides.
    float core = 1. - smoothstep(.55, 1.3, abs(b) / (11. + .2 * run));
    float far = smoothstep(95., 12., run);
    foam = smoothstep(.52, .74, white + .08 * core * far) * mix(.3, .8, core) * far;
    // Where the fall hits it, and what laps against the wall beside it.
    float foot = smoothstep(9., 1., length(vec2(max(0., abs(b) - 8.), run - 14.)) - 3. * white);
    foam = max(foam, foot * smoothstep(.2, .5, white));
    foam = max(foam, .8 * smoothstep(3.4, 1.4, run - 4. + 2. * (white - .5)));
    foam = max(foam, .75 * smoothstep(1.3, .3, d + white) * far);
  } else {
    float near_ = length(vec2(max(0., abs(b) - 6.), run));
    foam = .55 * smoothstep(.62, .85, vnoise(vec2(atan(b, 4. - run) * 9., run * .3 - uRun.z * 1.5))) * smoothstep(15., 2., near_);
  }
  return foam * smoothstep(0., .9, uRun.y) * smoothstep(6., -2., run - uRun.x - 360. * (1. - uRun.y));
}
uniform float uSide;
uniform float uTime;
uniform float uNight;
uniform vec3 uSun;
uniform vec4 uMood;
varying vec3 vWPos;
varying vec2 vPat;
varying float vFall;
#ifndef RICH
varying vec3 vTurn;
#endif
`,
    /* glsl */ `
{
  vec2 dh = vWPos.xz - uHole.xy;
  float dist = length(dh);
  if (vFall <= 0. && dist < uHole.z * 1.1 && dist < rimRadius(dh)) discard;
  if (abs(poolSide(vWPos.xz) - uSide) > .5) discard;
  float brim = 9.;
  ${GAP_WATER}
  float deep = levelOf(uSide) - land(vWPos.xz);
  vec2 p = vPat;
  float px = max(fwidth(p.x), fwidth(p.y));
  float fine = 1. - smoothstep(.15, .8, px);
  float n = vnoise(p * .33 + uTime * .12);
  // The triangles of the land end in corners. A little noise makes a shore out of them.
  // Water can fill the whole picture, so slow devices get by with a single layer of waves.
  #ifdef RICH
    float d = deep - .16 * n - .05 * vnoise(p * 1.7);
    if (d < 0.) discard;
    float w1 = vnoise(p * .42 + vec2(uTime * .3, uTime * .17));
    float w2 = vnoise(p * .95 - vec2(uTime * .24, -uTime * .2));
    float crest = smoothstep(.5, .75, w2);
  #else
    float d = deep - .16 * n - .025;
    if (d < 0.) discard;
    float w1 = n, w2 = .5, crest = .5;
  #endif
  float w = w1 * .6 + w2 * .4;
  vec3 c = mix(vec3(.12, .47, .47), vec3(.018, .16, .235), smoothstep(.1, 7., d));
  c *= mix(1., .78 + .44 * w, .4 + .6 * fine);
  // Thin crests, not where the water turns.
  float foam = smoothstep(.035, .012, abs(w - .6)) * crest * .3 * fine * smoothstep(1.8, 3.4, dist / uHole.z);
  // Two lines of foam that come and go along the shore.
  float beat = .12 * sin(uTime * .9 + n * 9.);
  foam = max(foam, .9 * smoothstep(.13 + .5 * px, .05, d));
  foam = max(foam, .5 * smoothstep(.09, .02, abs(d - .42 - beat)) * smoothstep(.25, .55, w1));
  if (uRun.y > 0. && abs(uSide) > .5) foam = max(foam, rapids(vWPos.xz - uPool.xy, d) * smoothstep(1.2, 3.2, dist / uHole.z));
  float alpha = mix(.5, .96, smoothstep(0., 3.5, d));
  // Around the hole the water turns, faster and whiter towards the rim.
  float far = dist / uHole.z;
  float pull = far > 3.6 ? 0. : (exp(-1.1 * max(0., far - 1.)) - .057) * 1.06 * smoothstep(.0, 1., d);
  if (pull > .01) {
    #ifdef RICH
      float turn = atan(dh.y, dh.x) + 2.6 * log(max(far, .3)) + uTime * .9;
      float grain = vnoise(vec2(far * 5., 0.) + 2.2 * vec2(cos(turn), sin(turn)));
      float arm = .5 + .5 * sin(turn * 5. + grain * 4.);
    #else
      float grain = n;
      float turn = 5. * (2.6 * vTurn.z + uTime * .9) + grain * 4.;
      float arm = .5 + .5 * (vTurn.y * cos(turn) + vTurn.x * sin(turn));
    #endif
    c *= 1. - .35 * pull;
    foam = max(foam, smoothstep(.62, .95, arm) * pull * .85);
    foam = max(foam, smoothstep(1.14 + .1 * grain, 1.02, far) * .85 * step(.01, pull));
    alpha = mix(alpha, 1., smoothstep(0., .35, pull));
    // The near side of the funnel lies in the light, the far side does not.
    c *= clamp(1. - 1.3 * pull * dot(dh / max(dist, .01), uSun.xz), .5, 1.6);
  }
  // A white edge where it runs into the small openings.
  if (brim < .3) {
    foam = max(foam, smoothstep(.3, .1, brim + .12 * n) * .85);
    alpha = max(alpha, foam);
  }
  if (vFall > 0.) {
    // Over the edge, in strands that get thinner.
    float a = atan(dh.y, dh.x) + vFall * .7;
    float strand = vnoise(vec2(a * 14., vFall * 3. - uTime * 2.6));
    foam = .25 + .6 * smoothstep(.45, .8, strand);
    alpha = smoothstep(1., .2, vFall + .5 * (.5 - strand)) * smoothstep(.1, .8, d) * .92;
    c *= 1. - .6 * vFall;
  }
  c = mix(c, vec3(.80, .92, .92) * (1. - .5 * vFall), foam * (1. - .35 * uNight));
  diffuseColor = vec4(c, max(alpha, foam));
  float frost = vFall > 0. ? 0. : iceAt(vWPos.xz, uMood.w);
  if (frost > .01) {
    // Ice grows from the shore: over a whole lake, along the banks of a river, never at sea.
    // It is broken around the hole.
    vec2 q = mat2(.8, .6, -.6, .8) * p;
    float calm = still(vWPos.xz), lump = vnoise(p * .35), chip = vnoise(q * 1.1);
    float reach = frost * (3.6 * calm + 30. * smoothstep(.7, .95, calm)) - .5 - 1.4 * lump - .3 * chip;
    float shut = smoothstep(-.06 - px * .1, .06, reach - deep) * smoothstep(.13, .1, pull - .16 * chip);
    vec3 ice = mix(${glsl(0x8fc3da)}, ${glsl(0xc6e4ef)}, lump);
    #ifdef RICH
      // Cracks, skate marks and drifts of snow.
      ice += .15 * smoothstep(.035 + px * .4, .0, abs(vnoise(p * .42 + vnoise(p * .6) * 1.3) - .5));
      ice += .08 * smoothstep(.03, .0, abs(fract((p.x * .8 + p.y * .6) * .21 + .8 * vnoise(p * .21)) - .5));
    #endif
    ice = mix(ice, ${SNOW}, smoothstep(.5, .6, vnoise(q * .33 + 7.) * .72 + chip * .28) * .9);
    diffuseColor = mix(diffuseColor, vec4(ice, .97), shut);
  }
}`,
    '',
    /* glsl */ `
#include <begin_vertex>
{
  // Position: direction in x and z, and the ring as y. Below 0 it hangs into the shaft.
  vec2 q = position.xz * uHole.z;
  float rim = rimRadius(q) / uHole.z;
  vFall = max(0., -position.y);
  if (position.y <= 0.) q *= rim * (1. - .07 * vFall);
  else q = position.xz * position.y;
  vec2 at = q + uHole.xy;
  float y = land(at);
  float level = levelOf(uSide) - sink(length(q), levelOf(uSide) - y);
  vWPos = vec3(at.x, level - .9 * uHole.z * vFall * vFall, at.y);
  transformed = vWPos;
  #ifndef RICH
    float a = 5. * atan(position.z, position.x);
    vTurn = vec3(cos(a), sin(a), log(max(position.y / uHole.z, .3)));
  #endif
}`,
  );
  const shader = m.onBeforeCompile;
  m.onBeforeCompile = (s, renderer) => {
    shader.call(m, s, renderer);
    s.uniforms['uSide'] = { value: side };
  };
  return m;
}

/** Loose leaves and petals: x is whether there is one here, y which one. */
const SCATTER = /* glsl */ `
uniform vec3 uFallen;
vec4 scatter(vec2 p, float cell, float much){
  vec2 q = p / cell, id = floor(q);
  float h = hash12(id + 5.);
  float a = h * 6.2832 * 40.;
  vec2 d = fract(q) - .5 - .3 * vec2(cos(a), sin(a * 1.7));
  d = vec2(d.x * cos(a) + d.y * sin(a), d.y * cos(a) - d.x * sin(a));
  return step(h, much) * vec4(step(length(d * vec2(1., 1.7)), .27), hash12(id + 17.), 0., 0.);
}
`;

/** Streets, lawns, squares and water. Detail is drawn by the shader, not by textures. */
export function groundMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true });
  // How much of streets and tracks is compiled in, see street.ts.
  m.defines = { STREET: 2 };
  patch(
    m,
    'ground',
    /* glsl */ `
attribute float aKind;
uniform vec3 uOrigin;
${LAYERED}
${STREET_VERTEX_HEAD}
varying vec3 vWPos;
varying vec2 vPat;
varying float vTake;
varying vec3 vNor;
flat varying float vKind;
`,
    /* glsl */ `
vTake = color.r;
vWPos = (modelMatrix * vec4(transformed, 1.)).xyz;
vNor = normal;
vPat = vWPos.xz + uOrigin.xz;
vKind = aKind;
${STREET_VERTEX}
layered(color.a * ${(1 / TIER).toFixed(1)});
`,
    'vColor = vec4(color.rgb, 1.);',
    /* glsl */ `
${NOISE}
${RIM}
${GAPS}
${SNOW_AT}
${FLOOD}
${FALL}
${SCATTER}
${TIDE}
uniform float uTime;
uniform float uNight;
uniform vec4 uMood;
uniform vec3 uGrass;
varying vec3 vWPos;
varying vec2 vPat;
varying float vTake; // how thick the slush is here, see drape.ts
varying vec3 vNor;
flat varying float vKind;
uniform vec3 uSun;
uniform float uBrow;
uniform float uLift;
uniform vec3 uEye;
uniform vec4 uSight;
${SIEVE}
${STREET_HEAD}
`,
    /* glsl */ `
vec3 glowOut = vec3(0.);
{
  vec2 dh = vWPos.xz - uHole.xy;
  float dist = length(dh);
  float rr = uHole.z;
  if (dist < uHole.z * 1.4 + .5) {
    rr = rimRadius(dh);
    if (dist < rr) discard;
  }
  if (uBrow > .01 && vWPos.y > uLift + 1.) {
    vec3 rel = vWPos - uEye;
    float t = dot(rel, uSight.xyz), core = (uHole.z * ${PORT.core.toFixed(2)} + ${PORT.rim.toFixed(2)}) * t / uSight.w;
    if (t > 0. && t < uSight.w && uBrow * (1. - smoothstep(core, core * 1.5, length(rel - uSight.xyz * t))) > sieve(gl_FragCoord.xy)) discard;
  }
  // Where Christmas is, there is snow in every season.
  float snowed = step(${SNOWED}. - .5, vKind);
  int k = int(vKind - snowed * ${SNOWED}. + .5);
  vec2 p = vPat;
  float px = max(fwidth(p.x), fwidth(p.y));
  float fine = 1. - smoothstep(.12, .5, px);
  float broad = vnoise(p * .13);
  vec3 c = diffuseColor.rgb;
  // The grass of a stadium is like any other, but somebody clears it.
  bool kept = k == 9;
  if (kept) k = 2;
  if (vKind > ${THAW}. - .5) {
    // That snow runs out: grass in patches, more and more of them. In between one sees the snow below, which is never cut off.
    k = 2;
    c = ${glsl(0x98b866)};
    snowed = clamp(1. - 1.1 * vTake, 0., 1.);
    if (snowed > .2 + .95 * (vnoise(mat2(.8, .6, -.6, .8) * p * .45) * .62 + vnoise(mat2(.28, .96, -.96, .28) * p * 1.6 + 11.) * .38)) discard;
  }
  // How well snow lies on this kind of ground: well on grass, badly where people and cars go.
  float lies = k == 2 ? 1.05 : k == 5 ? .62 : k == 3 ? .1 : k == 0 || k == 10 ? 0. : .75;
  if (kept) lies = 0.;
  float high = vWPos.y;
  if (k == 10) {
    // Heaps of slush along the kerbs. Without snow there is nothing here.
    float n = vnoise(p * 1.1) * .6 + vnoise(p * 3.7) * .4;
    float heap = vTake * 1.15 * max(snowed, snowAt(vWPos)) - n * .72;
    if (heap < .1) discard;
    c = mix(${glsl(0x9aa2b0)}, ${SNOW}, smoothstep(.1, .5, heap)) * (.93 + .1 * vnoise(p * 6.));
  } else if (k == 1) {
    // Sand and gravel: soft drifts and single grains, no joints.
    float drift = vnoise(p * vec2(.9, .35) + broad * 2.);
    c *= .9 + .1 * broad + .1 * drift + (hash12(floor(p * 9.)) - .5) * .09 * fine;
  } else if (k == 2) {
    c *= uGrass;
    float mow = step(.5, fract(p.x / 5. + .03 * sin(p.y * .5)));
    c *= .9 + .16 * broad + .035 * mow;
    float tuft = vnoise(p * 2.7);
    c *= 1. + (step(.72, tuft) * .1 - step(tuft, .22) * .08) * fine;
  } else if (k == 3) {
    c *= .93 + .1 * broad + (hash12(floor(p * 7.)) - .5) * .07 * fine;
  } else if (k == 4 && PLAIN) {
    vec2 q = p / 1.3;
    vec2 g = abs(fract(q) - .5);
    float line = smoothstep(.5 - .035 - px, .5 - .02, max(g.x, g.y));
    c *= 1. - line * .13 * fine;
    c *= .96 + .07 * hash12(floor(q) + .5) * fine + .04 * broad;
  } else if (k == 5 && PLAIN) {
    c *= .86 + .28 * hash12(floor(p * 5.)) * fine + .07;
  } else if (k == 6) {
    vec2 q = p / vec2(.8, .55);
    q.x += .5 * mod(floor(q.y), 2.);
    vec2 g = abs(fract(q) - .5);
    float line = smoothstep(.36, .5, max(g.x, g.y));
    c *= mix(1., 1.06 - .16 * line - .1 * hash12(floor(q)), fine) * (.94 + .1 * broad);
  } else if (k == 7) {
    vec2 g = abs(fract(p / 5.6) - .5);
    c *= .93 + .1 * broad - .1 * smoothstep(.485, .495, max(g.x, g.y)) + (hash12(floor(p * 5.)) - .5) * .04 * fine;
  } else if (k == 8 && vWPos.y < waterAt(vWPos.xz) - 3.2) {
    // The bed of deep water hardly shows.
    c = vec3(.30, .26, .18);
  } else if (k == 8) {
    // Open mountain: meadow, and bare rock where it is steep. Its snow comes from the season, below.
    float steep = length(vNor.xz) / max(vNor.y, .1);
    float mid = vnoise(p * .045);
    float small = vnoise(p * .7);
    float tiny = vnoise(p * 2.3);
    // Ledges run level around the mountain, like the lines on a map. They are what makes a
    // slope readable from high above: close together where it is steep.
    float at = vWPos.y / 2.2 + (small - .5) * .22 + (tiny - .5) * .08;
    float bed = fract(at);
    float soft = clamp(fwidth(at) * 1.2, .02, .5);
    float brink = smoothstep(.16 + soft, .16, bed) * smoothstep(0., soft, bed);
    float detail = 1. - smoothstep(.25, .6, soft);
    // Fresh meadow, dark needles under the woods, dry grass above them.
    float zone = high + (mid - .5) * 14. + (small - .5) * 4.;
    c = mix(c * uGrass, vec3(.13, .20, .085), smoothstep(6., 13., zone) * smoothstep(50., 40., zone) * .75);
    c = mix(c, vec3(.42, .36, .17), smoothstep(42., 54., zone) * .85);
    c *= .86 + .24 * broad + .1 * (tiny - .5) * fine;
    float bare = smoothstep(.0, .05, steep + (broad - .5) * .12 + (small - .5) * .1 - .335);
    vec3 stone = mix(vec3(.25, .225, .205), vec3(.40, .365, .325), .5 * hash12(vec2(floor(at), 3.)) + .3 * small + .2 * mid);
    stone *= 1. + detail * (.2 * smoothstep(.55, .95, bed) - .2 * brink);
    c = mix(c, stone, bare);
    // The snow line runs unevenly, and the snow slides off where it is steep.
    high += (mid - .5) * 22. + (small - .5) * 9. - max(0., steep - .22) * 70.;
    lies = 1.05 - .5 * bare;
    // Sand along the water, wet at its edge, and mud below it.
    float over = vWPos.y - waterAt(vWPos.xz);
    float sand = smoothstep(1.02, .8, over + (small - .5) * .4 + (mid - .5) * .3);
    vec3 grit = vec3(.72, .60, .40) * (.94 + .1 * broad + (hash12(floor(p * 7.)) - .5) * .07 * fine);
    grit *= mix(.68, 1., smoothstep(.04, .2, over + (tiny - .5) * .06)) * mix(.45, 1., smoothstep(-6., -.5, over));
    c = mix(c, grit, sand);
  }
  ${STREET}
  // Blossom and leaves lie thickest on the grass, in drifts. Daisies only grow there.
  float fallen = k == 2 ? 1. : k == 3 ? .13 : k < 2 || k > 7 ? 0. : .3;
  if (fallen > 0. && uFallen.x + uFallen.y > .01) {
    float drift = smoothstep(.25, .85, vnoise(p * .17 + 3.)) * .8 + .2;
    vec4 l = scatter(p, .5, fallen * drift * uFallen.y * .62);
    vec4 f = scatter(p, .36, fallen * drift * uFallen.x * .3);
    c = mix(c, fallColour(l.y) * .92, l.x * fine);
    c = mix(c, fallColour(.4), uFallen.y * fallen * drift * .34 * (1. - .6 * fine));
    c = mix(c, k == 2 && f.y > .6 ? vec3(.92, .9, .84) : petalColour(f.y), f.x * fine);
  }
  // Nothing is white under water.
  float snow = lies > 0. ? max(snowed, snowAt(vec3(vWPos.x, high, vWPos.z))) * smoothstep(0., .25, vWPos.y - waterAt(vWPos.xz)) : 0.;
  float white = 0.;
  if (lies * snow > .01) {
    // Turned against each other, or the patches would show the grid of the noise.
    float n = vnoise(mat2(.8, .6, -.6, .8) * p * .45) * .62 + vnoise(mat2(.28, .96, -.96, .28) * p * 1.6 + 11.) * .38;
    float s = smoothstep(n * .95 - .05, n * .95 + .2, lies * snow);
    if (k == 3) c = mix(c * (1. - .12 * snow), ${glsl(0xb4bcc8)}, s * .5);
    else {
      // Gentle hollows, so that a white lawn is not an empty sheet of paper.
      vec3 cover = ${SNOW} * (.9 + .1 * smoothstep(.2, .75, vnoise(p * .3)) + .05 * (vnoise(p * 1.3) - .5) + .05 * (hash12(floor(p * 9.)) - .5) * fine);
      // Trodden and frosted where the snow is thin, or the gaps would look like mud.
      c = mix(mix(c, k == 2 ? c * .86 : mix(c * .86, ${glsl(0xb3bbc6)}, .68), snow), k == 2 ? cover : cover * .97, s);
      white = s;
    }
  }
  // From high above a slope hardly shows. This makes the sides towards and away from the sun differ more.
  // Snow is as bright as it gets already.
  c *= clamp(1. + (k == 8 ? 2.4 : 1.5) * dot(vNor.xz, uSun.xz), .34, mix(1.6, 1.02, white));
  // Broken edge, cracks and settling dust around the opening.
  float edge = (dist - rr) / uHole.z;
  ${GAP_GROUND}
  if (edge < .42) {
    float a = atan(dh.y, dh.x);
    float n = vnoise(vec2(a * 7., dist / uHole.z * 5.) + p * .02);
    float crack = smoothstep(.06, .0, abs(fract(a * 2.865 + n * .35) - .5) - .012) * smoothstep(.4 * n + .08, .02, edge);
    c *= 1. - .55 * crack;
    c = mix(c, vec3(.2, .13, .09), smoothstep(.05 + .05 * n, .0, edge) * .85);
    c *= mix(.72, 1., smoothstep(0., .34, edge));
  }
  c *= 1. + FLOODED * floodAt(vWPos.xz);
  diffuseColor.rgb = c;
}`,
    '',
  );
  return m;
}

/**
 * Flat decals: contact shadows, light pools, cement, target markers.
 * Premultiplied output, so one draw call can both darken and add light.
 */
export const DECAL = { shadow: 0, lamp: 1, car: 2, cement: 3, target: 4, pulse: 5, scar: 6, round: 7, beam: 8, wake: 9, paint: 10, reach: 11, tree: 12, closing: 13 } as const;

/** Third colour of the shadow of a thing: whether it lies on a quay or a bridge, and whether it ends where the quay does. */
export const DECK = { none: 0, edge: 1, whole: 2 } as const;

/** Added to the height of a level shadow, which then takes the place of `DECK`: near the edge of a yard the shaders do not know the land. */
export const FLAT = 1000;

/** Metres between a floodlight and the middle of its light. */
export const ASIDE = 6;

export function decalMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'decal',
    uniforms: { ...shared },
    transparent: true,
    depthWrite: false,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    vertexShader: /* glsl */ `
attribute vec4 aPlace; // x, z, half width, half depth
attribute vec4 aShape; // sin, cos, kind, margin
attribute vec4 aTint;
varying vec2 vP;
varying vec2 vHalf;
varying float vMargin;
varying vec4 vTint;
varying vec2 vW;
varying float vClear;
varying float vShelf;
flat varying float vKind;
uniform vec4 uHole;
uniform vec4 uAir;
uniform vec2 uHaze;
${LAYERED}
${SURFACE}
void main(){
  vHalf = aPlace.zw;
  vMargin = aShape.w;
  vKind = aShape.z;
  vTint = aTint;
  vP = position.xz * (vHalf + vMargin);
  vW = aPlace.xy + vec2(vP.x * aShape.y + vP.y * aShape.x, -vP.x * aShape.x + vP.y * aShape.y);
  float y = surface(vW);
  vShelf = 0.;
  // Under a quay or a bridge is only the bed of the water. The third colour of these kinds says whether there is one, see DECK.
  if (aTint.z > ${(FLAT / 2).toFixed(1)}) y = aTint.z - ${FLAT.toFixed(1)};
  else if (aTint.z > .5 && (vKind < 2.5 || vKind == 7. || vKind == 12.)) {
    float bed = land(vW);
    y = max(bed, 0.);
    // How deep the bed is tells where the quay ends.
    if (aTint.z < 1.5) vShelf = bed;
  }
  gl_Position = projectionMatrix * viewMatrix * vec4(vW.x, y + .085, vW.y, 1.);
  layered(${LAYERS.toFixed(1)});
  // Nobody sees a shadow through the haze below a mountain.
  vClear = (1. - uAir.w * max(smoothstep(14., 60., uAir.z - y), smoothstep(120., 260., gl_Position.w))) * (1. - smoothstep(uHaze.x, uHaze.y, gl_Position.w));
}`,
    fragmentShader: /* glsl */ `
${NOISE}
${RIM}
${GAPS}
${FALL}
${SCATTER}
${POWER}
uniform vec3 uSnow;
uniform vec4 uLeaf;
uniform vec3 uOrigin;
uniform float uNight;
uniform float uTime;
varying vec2 vP;
varying vec2 vHalf;
varying float vMargin;
varying vec4 vTint;
varying vec2 vW;
varying float vClear;
varying float vShelf;
flat varying float vKind;
void main(){
  int k = int(vKind + .5);
  vec2 dh = vW - uHole.xy;
  if (k != 5 && k != 4 && ((dot(dh, dh) < uHole.z * uHole.z * 1.2 && length(dh) < rimRadius(dh)) || inGap(vW))) discard;
  vec4 o = vec4(0.);
  vec2 ex = max(abs(vP) - vHalf, 0.);
  float soft = clamp(1. - length(ex) / vMargin, 0., 1.);
  soft *= soft;
  vec3 warm = vec3(1., .68, .32);
  if (k == 0) {
    // Between a block and an oval in the same plot, see footprint.ts.
    float l = max(length(vP / max(vHalf, vec2(.01))), .001);
    float oval = max(0., 1. - 1. / l) * length(vP);
    float s = clamp(1. - mix(length(ex), oval, vTint.r) / vMargin, 0., 1.);
    o.a = s * s * vTint.a;
  }
  else if (k == 7) { float d = length(vP) / (vHalf.x + vMargin); o.a = vTint.a * smoothstep(1., .35, d); }
  else if (k == 12) {
    // Under a tree: its shadow, thin without leaves, and what has come down from it.
    float r = length(vP);
    o.a = vTint.a * (.3 + .7 * uLeaf.x) * smoothstep(1., .35, r / (vHalf.x + .3));
    vec2 p = vW + uOrigin.xz;
    float near = smoothstep(1., .3, r / (vHalf.x + vMargin)) * min(1., vTint.a * 2.2);
    vec4 l = scatter(p + 9., .42, near * uFallen.y * .85);
    vec4 f = scatter(p + 9., .3, near * uFallen.x * .6 * vTint.r);
    float light = .72 * (1. - .62 * uNight);
    o = mix(o, vec4(fallColour(l.y * .5 + vTint.g * .5) * light, 1.), l.x);
    o = mix(o, vec4(petalColour(f.y) * light, 1.), f.x);
  }
  else if (k == 1) {
    float d = length(vP) / (vHalf.x + vMargin);
    float g = pow(max(0., 1. - d), 1.6);
    o.a = smoothstep(.62, .1, length(vP + vec2(0., 1.2))) * .34 * step(.01, vTint.a);
    if (vTint.g > 0.) {
      // More than a pole: half its width and its depth, a circle if both are the same. Below zero it stands beside its light.
      vec2 at = vP + vec2(0., vTint.r < 0. ? ${ASIDE.toFixed(1)} : 0.);
      float half_ = abs(vTint.r);
      float out_ = abs(half_ - vTint.g) < .01 ? max(0., length(at) - half_) : length(max(abs(at) - vec2(half_, vTint.g), 0.));
      float dark = clamp(1. - out_ / 1.4, 0., 1.);
      o.a = dark * dark * vTint.a;
    }
    o.rgb = warm * g * .62 * uNight * power(vW);
  } else if (k == 2) {
    vec2 q = vP; q.y += 0.;
    vec2 e2 = max(abs(vP - vec2(0., 0.)) - vHalf, 0.);
    float s = clamp(1. - length(e2) / .9, 0., 1.);
    o.a = s * s * vTint.a;
    float f = vP.y - vHalf.y;
    float cone = smoothstep(0., .6, f) * smoothstep(vMargin, 0., f) * smoothstep(.75 + f * .32, .2 + f * .1, abs(vP.x));
    o.rgb = vec3(1., .86, .58) * cone * .6 * uNight;
  } else if (k == 3) {
    float a = atan(vP.y, vP.x);
    float d = length(vP) / vHalf.x;
    float rim = 1. + .09 * sin(a * 5. + vTint.r * 40.) + .06 * sin(a * 8. + 2.);
    float body = smoothstep(rim, rim - .06, d);
    float n = vnoise(vP * 1.6 + uTime * .12);
    float swirl = .5 + .5 * sin(d * 13. - uTime * 1.6 + n * 5.);
    vec3 c = mix(vec3(.62, .62, .6), vec3(.86, .85, .81), swirl * .45 + n * .35);
    // Hazard hatching keeps it readable without relying on colour.
    float hatch = smoothstep(.42, .5, abs(fract((vP.x + vP.y) / 1.5) - .5)) * smoothstep(rim - .26, rim - .16, d);
    c = mix(c, vec3(.95, .55, .16), hatch);
    c *= .82 + .3 * smoothstep(rim - .1, rim - .3, d);
    // Darker and with an inked edge on snow, which has the same colour.
    c = mix(c * (1. - .35 * uSnow.x), vec3(.1, .07, .16), uSnow.x * smoothstep(rim - .07, rim - .03, d));
    c *= 1. - .55 * uNight;
    o = vec4(c * body, body) * vTint.a;
  } else if (k == 4) {
    float d = length(vP) / vHalf.x;
    float t = vTint.a;
    float ring = smoothstep(.05, .02, abs(d - .95)) + smoothstep(.045, .015, abs(d - mix(.95, .05, t)));
    float a = atan(vP.y, vP.x);
    float dash = step(.5, fract(a * 2.546 + uTime * .4));
    float hatch = step(.62, fract((vP.x - vP.y) / max(vHalf.x, .1) * 3.)) * step(d, .92) * .22;
    float m = clamp(ring * mix(.55, 1., dash) + hatch, 0., 1.) * step(d, 1.);
    o = vec4(vTint.rgb * m, m) * .95;
  } else if (k == 5) {
    float d = length(vP) / vHalf.x;
    float m = smoothstep(.84, .97, d) * smoothstep(1., .985, d) * (1. - vTint.a) * .85;
    // White rings turn blue on snow.
    o = vec4(mix(vTint.rgb, vTint.rgb * vec3(.16, .3, .62), uSnow.x * step(.55, vTint.b)) * m, m);
  } else if (k == 6) {
    float n = vnoise(vW * 1.4) * .5 + vnoise(vW * 4.) * .25;
    float b = smoothstep(.0, .5, soft + n - .42);
    vec3 c = mix(vec3(.36, .26, .18), vec3(.5, .38, .26), n * 1.5) * (1. - .6 * uNight);
    o = vec4(c * b, b) * vTint.a;
  } else if (k == 8) {
    float d = length(vP) / vHalf.x;
    float g = smoothstep(1., .75, d);
    o.rgb = vec3(1., .96, .8) * g * vTint.a * (.12 + .42 * uNight);
  } else if (k == 9) {
    // Two lines of foam that open towards the stern, and churned water between them.
    float t = .5 - .5 * vP.y / vHalf.y;
    float w = vHalf.x * mix(.4, .86, t);
    float n = vnoise(vec2(vP.x * 1.7, vP.y * 1.1 + uTime * 1.6));
    float line = smoothstep(.34, .06, abs(abs(vP.x) - w) - .1 * n);
    float churn = smoothstep(vHalf.x * .5, .0, abs(vP.x)) * step(.55, n) * smoothstep(.35, .5, t) * .7;
    float m = max(line, churn) * smoothstep(0., .12, t) * smoothstep(1., .45, t) * vTint.a;
    o = vec4(vec3(.93, .98, 1.) * (1. - .6 * uNight) * m, m);
  } else if (k == 13) {
    // A line across the street that fills with stripes from both kerbs until it is closed.
    float shut = smoothstep(vTint.a - .04, vTint.a + .04, abs(vP.x) / max(vHalf.x, .1));
    float edge = smoothstep(vHalf.y - .2, vHalf.y - .12, abs(vP.y));
    float hatch = step(.5, fract((vP.x + vP.y) / 1.2));
    float m = max(edge, hatch * mix(.25, 1., shut)) * step(abs(vP.x), vHalf.x) * step(abs(vP.y), vHalf.y);
    o = vec4(vTint.rgb * m, m) * .95;
  } else if (k == 10) {
    // A hole as somebody would paint it: chalk edge, brush strokes, two hopeful eyes.
    float a = atan(vP.y, vP.x);
    float d = length(vP) / vHalf.x + .03 * sin(a * 7.) + .02 * sin(a * 13.);
    float body = smoothstep(1., .97, d);
    vec3 c = mix(vec3(.13, .08, .22), vec3(.27, .18, .42), step(.55, fract(d * 4. + a * .16)));
    c = mix(c, vec3(.95, .93, .86), smoothstep(.88, .91, d) * (.75 + .25 * sin(a * 31.)));
    vec2 e = vP / vHalf.x; e = vec2(abs(e.x) - .3, e.y + .2);
    c = mix(c, vec3(.98, .95, .82), smoothstep(.2, .18, length(e)));
    c = mix(c, vec3(.1, .06, .18), smoothstep(.1, .08, length(e + vec2(0., .05))));
    o = vec4(c * (1. - .55 * uNight), 1.) * body * vTint.a;
  } else if (k == 11) {
    // Stripes that run toward the hole, within the reach of a gulp. The tint holds the spread.
    float d = length(vP) / vHalf.x;
    float a = abs(atan(vP.x, vP.y));
    float wedge = smoothstep(vTint.r, vTint.r - .08, a) * smoothstep(1., .9, d) * smoothstep(vTint.g, vTint.g + .06, d);
    float m = wedge * smoothstep(.55, .7, fract(d * 7. + uTime * 2.6)) * vTint.a * (.35 + .5 * d);
    o = vec4(vec3(1., .97, .86) * m, m);
  }
  if (k != 4 && k != 5) o *= vClear * smoothstep(-3.4, -1.9, vShelf);
  if (o.a + o.r + o.g + o.b < .004) discard;
  gl_FragColor = o;
}`,
  });
}

/** Colours of one abyss: five strata from the pavement down, then the glow and the eyes. */
export interface LookColours {
  strata: readonly [number, number, number, number, number];
  glow: number;
  eyes: number;
  /** 0 plain, 1 stars, 2 bubbles, 3 molten veins. */
  effect: number;
}

export const wallUniforms = {
  uStrata: { value: [new Color(), new Color(), new Color(), new Color(), new Color()] },
  uGlow: { value: new Color() },
  uEffect: { value: 0 },
  uPulse: { value: 0 },
  uHunger: { value: 1 },
  /** What the second stomach holds. */
  uStore: { value: 0 },
};

export function applyLook(look: LookColours): void {
  look.strata.forEach((c, i) => wallUniforms.uStrata.value[i]!.set(c));
  wallUniforms.uGlow.value.set(look.glow);
  wallUniforms.uEffect.value = look.effect;
  shared.uAbyss.value.set(look.strata[4]).multiplyScalar(0.55);
}

/** Colour of eyelids: the soil they are made of, with some of the glow from below. */
export const LID = 'mix(uStrata[3], uGlow, .42)';

/** Inside of the shaft: soil layers, pipes and whatever lives further down. `GAP` is for the small openings. */
export function shaftMaterial(gap = false): ShaderMaterial {
  return new ShaderMaterial({
    name: 'shaft',
    side: BackSide,
    uniforms: { ...shared, ...wallUniforms },
    defines: gap ? { GAP: 1 } : {},
    vertexShader: /* glsl */ `
#ifdef GAP
attribute vec4 aGap; // x, z, radius, depth
attribute vec4 aAxis; // half of its line, what it is, number
attribute float aLift;
flat varying vec4 vAxis;
#endif
varying vec3 vL;
varying vec3 vW;
uniform float uLift;
uniform vec4 uHole;
#ifndef GAP
uniform float uBank[${SIDES}];
#endif
${SURFACE}
void main(){
  vL = position;
  float bank = 0.;
  #ifdef GAP
    vAxis = aAxis;
    float lift = aLift;
    vec2 p = aGap.xy + position.xz * aGap.z + aAxis.xy * (dot(position.xz, aAxis.xy) < 0. ? -1. : 1.);
    vec4 w = vec4(p.x, lift + position.y * aGap.w, p.y, 1.);
  #else
    float lift = uLift;
    vec4 w = modelMatrix * vec4(position, 1.);
    // Across a wall it goes up to the higher ground, or one would look out between the two.
    bank = uBank[int(mod(atan(position.z, position.x) * ${(SIDES / (Math.PI * 2)).toFixed(6)} + ${SIDES}.5, ${SIDES}.))];
  #endif
  // The lip lies on the land, just below its surface. The bottom is level.
  w.y += (surface(w.xz) - lift - .02 + bank) * (1. + position.y);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
${NOISE}
${GAPS}
#ifdef GAP
flat varying vec4 vAxis;
#endif
uniform vec4 uHole;
uniform vec3 uStrata[5];
uniform vec3 uGlow;
uniform float uEffect, uPulse, uTime, uNight;
varying vec3 vL;
varying vec3 vW;
void main(){
  float a = atan(vL.z, vL.x);
  float depth = -vL.y;            // 0 at the rim, 1 at the bottom
  float floorMask = step(.985, depth);
  // Openings run into each other: no wall stands in the middle of another one.
#ifdef GAP
  if (length(vW.xz - uHole.xy) < uHole.z * .97) discard;
#endif
  bool gapCut = false;
  for (int i = 0; i < uGaps; i++) {
    bool other = true;
#ifdef GAP
    other = i != int(vAxis.w + .5) && floorMask <= .5;
#endif
    gapCut = gapCut || (other && vW.y > uGapAxis[i].z - uGap[i].w && length(gapOff(i, vW.xz)) < uGap[i].z * .98);
  }
  if (gapCut) discard;
  float spin = a + uHole.x * .02;
  float n = vnoise(vec2(spin * 3., depth * 7.)) * .6 + vnoise(vec2(spin * 9., depth * 22.)) * .3;
  float wob = depth + .045 * sin(a * 3. + 1.) + .03 * sin(a * 7.) + .05 * (n - .45);
  vec3 c = uStrata[0];
  float s = .013;
  c = mix(c, uStrata[1], smoothstep(.085 - s, .085 + s, wob));
  c = mix(c, uStrata[2], smoothstep(.24 - s, .24 + s, wob));
  c = mix(c, uStrata[3], smoothstep(.44 - s, .44 + s, wob));
  c = mix(c, uStrata[4], smoothstep(.68 - s, .68 + s, wob));
  // Ledges catch light, their undersides do not.
  float band = fract(wob * 11.);
  c *= .84 + .24 * smoothstep(.0, .35, band) - .16 * smoothstep(.8, 1., band);
  // Pebbles and buried rubbish.
  vec2 cell = vec2(a * 6., depth * 12.);
  vec2 id = floor(cell);
  float peb = hash12(id + 7.);
  vec2 f = fract(cell) - .5 - (vec2(hash12(id), hash12(id + 3.)) - .5) * .5;
  c = mix(c, c * 1.5 + .04, smoothstep(.2, .13, length(f * vec2(1., 1.2))) * step(.66, peb));
  // Daylight falls in from the south east; everything fades with depth.
  float sun = .62 + .38 * sin(a + 2.6);
  float dark = pow(1. - clamp(depth, 0., 1.), 1.35);
  c *= mix(sun, 1., .3) * (dark * 1.05 + .05) * (1. - .45 * uNight);
  float deep = smoothstep(.25, 1., depth);
  if (uEffect > .5 && uEffect < 1.5) {
    vec2 q = vec2(a * 9., depth * 22.);
    float st = hash12(floor(q));
    float tw = .5 + .5 * sin(uTime * 2. + st * 60.);
    c += vec3(.9, .95, 1.) * smoothstep(.28, .05, length(fract(q) - .5)) * step(.86, st) * tw * smoothstep(.1, .5, depth);
  } else if (uEffect > 1.5 && uEffect < 2.5) {
    vec2 q = vec2(a * 5., depth * 9. + uTime * .5);
    float st = hash12(floor(q));
    float d = length(fract(q) - .5);
    c += uGlow * smoothstep(.05, .0, abs(d - .2 * st)) * step(.55, st) * .5 * smoothstep(.1, .4, depth);
  } else if (uEffect > 2.5) {
    float v = abs(vnoise(vec2(a * 4., depth * 8. - uTime * .15)) - .5);
    c += uGlow * smoothstep(.07, .0, v) * (.35 + .65 * deep) * (.8 + .2 * sin(uTime * 2.));
  }
  c += uGlow * deep * deep * (.34 + .3 * uPulse);
  if (floorMask > .5) {
    float r = length(vL.xz);
    float sw = .5 + .5 * sin(a * 3. + r * 9. - uTime * 1.2);
    c = uStrata[4] * .25 + uGlow * (.32 + .3 * uPulse) * mix(.55, 1., sw * (1. - r));
  }
#ifdef GAP
  if (vAxis.z > .5 && vAxis.z < 1.5) {
    // Pups have eyes, on the wall that faces the camera.
    vec2 e = vec2((abs(a + 1.5708) - .42) * .95, (depth - .34) * 2.2);
    float shut = smoothstep(.96, 1., sin(uTime * 1.7 + vAxis.w * 2.));
    float d = length(e);
    vec3 look = mix(vec3(1., .96, .8), vec3(.08, .05, .14), smoothstep(.14, .11, length(e + vec2(0., -.05))));
    // Lids from above and below, that meet in a line a little below the middle.
    float bow = sqrt(max(0., 1. - e.x * e.x / .073));
    float line = mix(-.3, .1, shut) * bow;
    float over = max(smoothstep(line + .01, line - .01, e.y), smoothstep(-.01, .01, e.y - mix(.3, .1, shut) * bow));
    look = mix(look, ${LID}, over);
    look = mix(look, vec3(.08, .05, .14), smoothstep(.035, .015, abs(e.y - line)) * smoothstep(.1, .4, shut));
    c = mix(c, look, smoothstep(.27, .24, d));
  }
#endif
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  });
}

/** Ring on the ground around the hole: how full the abyss is. */
export function ringMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'ring',
    transparent: true,
    depthWrite: false,
    uniforms: { ...shared, ...wallUniforms },
    vertexShader: /* glsl */ `
varying vec2 vP;
varying vec2 vW;
uniform float uLift;
uniform vec4 uHole;
attribute float aDeck; // 1 on a quay or a bridge: the land below it is under water
${LAYERED}
${SURFACE}
void main(){
  vP = position.xz;
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xz;
  w.y += (aDeck > .5 ? 0. : surface(w.xz)) - uLift;
  gl_Position = projectionMatrix * viewMatrix * w;
  layered(${(LAYERS + 1).toFixed(1)});
}`,
    fragmentShader: /* glsl */ `
${GAPS}
uniform float uHunger, uTime, uStore;
varying vec2 vP;
varying vec2 vW;
void main(){
  if (inGap(vW)) discard;
  float r = length(vP);
  float a = atan(vP.x, vP.y) / 6.2831853 + .5;
  float w = fwidth(r);
  float inBand = smoothstep(1.115 - w, 1.115, r) * smoothstep(1.2 + w, 1.2, r);
  float seg = smoothstep(.0, .06, abs(fract(a * 24.) - .5) - .06);
  float full = step(a, uHunger);
  float low = 1. - smoothstep(.2, .34, uHunger);
  vec3 c = mix(vec3(1., .97, .86), vec3(1., .42, .25), low);
  float alpha = inBand * seg * mix(.16, .92, full);
  alpha *= mix(1., .55 + .45 * sin(uTime * 9.), low * full);
  // The second stomach: a thin line outside, as long as there is something in it.
  if (r > 1.225) {
    c = vec3(.72, 1., .55);
    alpha = smoothstep(1.24 - w, 1.24, r) * smoothstep(1.29 + w, 1.29, r) * step(a, uStore) * .95;
  }
  if (alpha < .01) discard;
  gl_FragColor = vec4(c, alpha);
}`,
  });
}

/** Signs floating above things near the hole. The shape carries the meaning, not the colour. */
export function markMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'mark',
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: { ...shared },
    vertexShader: /* glsl */ `
attribute vec4 aMark; // x, y, z, size
attribute float aSort;
varying vec2 vP;
flat varying float vSort;
void main(){
  vP = position.xy; vSort = aSort;
  vec4 mv = viewMatrix * vec4(aMark.xyz, 1.);
  mv.xy += position.xy * aMark.w;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: /* glsl */ `
varying vec2 vP;
flat varying float vSort;
float seg(vec2 p, vec2 a, vec2 b){ vec2 q = p - a, d = b - a; return length(q - d * clamp(dot(q, d) / dot(d, d), 0., 1.)); }
void main(){
  float d;
  vec3 c;
  if (vSort < .5) { // chevron pointing down: goes in
    d = min(seg(vP, vec2(-.55, .3), vec2(0., -.32)), seg(vP, vec2(.55, .3), vec2(0., -.32)));
    c = vec3(1.);
  } else { // cross: too big
    d = min(seg(vP, vec2(-.42, -.42), vec2(.42, .42)), seg(vP, vec2(-.42, .42), vec2(.42, -.42)));
    c = vec3(1., .72, .3);
  }
  float w = fwidth(d);
  float core = smoothstep(.17 + w, .17 - w, d);
  float line = smoothstep(.31 + w, .31 - w, d);
  if (line < .01) discard;
  gl_FragColor = vec4(mix(vec3(.13, .1, .22), c, core), line * .92);
}`,
  });
}
