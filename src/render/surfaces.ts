/**
 * What things are made of, and how that answers to the light. Only strong devices load this file,
 * see lustre.ts. It takes the shaders of materials.ts and puts a better light into them: the same
 * colours and shapes, but paint shines, windows mirror the sky and roofs have tiles.
 */
import { BufferAttribute, Matrix4, ShaderMaterial, Vector3, type BufferGeometry, type Material, type WebGLProgramParametersWithUniforms } from 'three';
import type { Category } from '../sim/archetypes';
import { WATER } from '../sim/terrain';
import { climate } from './season';
import { shared } from './materials';

/** Roughness, metal, how much of a varnish lies on it, and the pattern, see KIND. */
type Stuff = readonly [rough: number, metal: number, coat: number, kind: number];

/** Patterns that the shader knows. */
const KIND = { plain: 0, body: 1, leaf: 2, tiles: 3, gravel: 4, plaster: 5 } as const;

const GLASS: Stuff = [0.06, 0, 1, KIND.body];
const CHROME: Stuff = [0.32, 0.85, 0, KIND.plain];
const RUBBER: Stuff = [0.82, 0, 0.1, KIND.plain];
const LEAF: Stuff = [0.62, 0, 0.12, KIND.leaf];

/** What a category is made of when the colour says nothing else. */
const USUAL: Record<Category, Stuff> = {
  street: [0.5, 0, 0.35, KIND.plain],
  people: [0.9, 0, 0, KIND.plain],
  animals: [0.85, 0, 0, KIND.plain],
  nature: [0.85, 0, 0, KIND.plain],
  vehicles: [0.3, 0, 0.85, KIND.body],
  rail: [0.34, 0, 0.6, KIND.body],
  buildings: [0.88, 0, 0, KIND.plaster],
  civic: [0.45, 0, 0.4, KIND.plain],
};

/** Colours of the models that stand for a material, see geometry.ts. */
const BY_COLOUR = new Map<number, Stuff>([
  [0x35506b, GLASS],
  [0x8d95a3, CHROME],
  [0xc7ccd1, CHROME],
  [0x9aa3ad, CHROME],
  [0x2b2f3a, RUBBER],
  [0xb98556, [0.68, 0, 0.08, KIND.plain]],
]);

/** A linear colour of a vertex as it was written in the model. */
function hex(r: number, g: number, b: number): number {
  const up = (v: number): number => Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
  return (up(r) << 16) | (up(g) << 8) | up(b);
}

/** Adds what each corner of a model is made of. Four bytes per corner, once per model. */
export function furnish(g: BufferGeometry, cat: Category): void {
  if (g.getAttribute('aStuff')) return;
  const col = g.getAttribute('color');
  const nor = g.getAttribute('normal');
  const fx = g.getAttribute('aFx');
  if (!col || !nor || !fx) return;
  const out = new Uint8Array(col.count * 4);
  // A roof slopes to four sides at most. A dome, a tank or a bun slopes to many, each a little darker or lighter.
  const shade = (i: number): string => {
    const most = Math.max(col.getX(i), col.getY(i), col.getZ(i), 0.001) / 20;
    return `${Math.round(col.getX(i) / most)} ${Math.round(col.getY(i) / most)} ${Math.round(col.getZ(i) / most)}`;
  };
  // And it has large faces: a fin, an awning or the brace of a tower has no tiles.
  const slopes = new Map<string, { ways: Set<string>; area: number }>();
  const pos = g.getAttribute('position');
  const index = g.getIndex();
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const corners = index ? index.count : pos.count;
  for (let t = 0; t + 2 < corners && cat === 'buildings'; t += 3) {
    const at = (n: number): number => (index ? index.getX(t + n) : t + n);
    const i = at(0);
    if (nor.getY(i) <= 0.3 || nor.getY(i) > 0.97) continue;
    const k = shade(i);
    const roof = slopes.get(k) ?? { ways: new Set<string>(), area: 0 };
    roof.ways.add(`${Math.round(nor.getX(i) * 8)} ${Math.round(nor.getZ(i) * 8)}`);
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, at(1)).sub(a);
    c.fromBufferAttribute(pos, at(2)).sub(a);
    roof.area = Math.max(roof.area, b.cross(c).length() / 2);
    slopes.set(k, roof);
  }
  const tiled = (i: number): boolean => {
    const roof = slopes.get(shade(i));
    return !!roof && roof.ways.size <= 4 && roof.area > 3 && fx.getY(i) <= 0;
  };
  for (let i = 0; i < col.count; i++) {
    const part = fx.getX(i);
    const up = nor.getY(i);
    let s = part > 2 && part < 8 ? LEAF : (BY_COLOUR.get(hex(col.getX(i), col.getY(i), col.getZ(i))) ?? USUAL[cat]);
    if (cat === 'buildings' && s === USUAL.buildings) {
      if (up > 0.97) s = [0.9, 0, 0, KIND.gravel];
      else if (up > 0.3) s = tiled(i) ? [0.7, 0, 0.1, KIND.tiles] : [0.6, 0, 0.15, KIND.plain];
    }
    out.set([s[0] * 255, s[1] * 255, s[2] * 255, s[3]], i * 4);
  }
  g.setAttribute('aStuff', new BufferAttribute(out, 4, true));
}

/** Uniforms that lustre.ts fills. */
export const light = {
  /** The sky with its mipmaps: the rougher a surface, the smaller the picture it mirrors. */
  uSky: { value: null as unknown },
  /** Light of lamps and headlights from above, and where that picture lies: middle and half its width. */
  uPools: { value: null as unknown },
  uPlan: { value: [0, 0, 1] },
  /** Shadow map: its width per metre, its depth per metre, and the widest blur in metres. */
  uRay: { value: [0.01, 0.01, 0.5] },
  /** The last picture and its distances, for reflections in the water, and how it was seen. */
  uPast: { value: null as unknown },
  uPastFar: { value: null as unknown },
  uPastView: { value: new Matrix4() },
  uStride: { value: [0, 0] },
  /** How wet the streets are: 0 dry, 1 after heavy rain. */
  uWet: { value: 0 },
  /** How hard it rains right now. */
  uRain: { value: 0 },
};

/** Reads the sky, the pools of light and the shadow. Works in the scene, not in front of the camera. */
const LIGHT = /* glsl */ `
uniform samplerCube uSky;
uniform sampler2D uPools;
uniform vec3 uPlan;
uniform vec3 uRay;
vec3 skyward(vec3 d, float rough){ return textureLod(uSky, d, rough * 5.).rgb; }
/** Light of the lamps on something at a height above the ground. */
vec3 pools(vec3 w, float high, vec3 n){
  vec2 q = (w.xz - uPlan.xy) / uPlan.z;
  float inside = step(max(abs(q.x), abs(q.y)), 1.);
  return textureLod(uPools, q * .5 + .5, 0.).rgb * inside * smoothstep(6.5, .5, high) * (.62 + .38 * n.y);
}
vec2 disc(int i, float n){
  float a = float(i) * 2.39996;
  return vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / n);
}
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
/** Sharp where a shadow begins, soft far away from what throws it. */
float shade(sampler2DShadow map, vec3 c, float texel, float bias){
  float lit = 1.;
  vec2 e = abs(c.xy - .5);
  if (max(e.x, e.y) < .5 && c.z < 1.) {
    c.z += bias;
    float wide = clamp(uRay.z * uRay.x, 2. * texel, 6. * texel);
    // Most places lie far from any edge of a shadow: here, and as far around as it can be soft, all is the same.
    lit = textureLod(map, c, 0.);
    for (int i = 0; i < 5; i++) lit += textureLod(map, vec3(c.xy + disc(i, 5.) * wide, c.z), 0.);
    lit /= 6.;
    if (lit > .001 && lit < .999) {
      // Whatever still covers this place when it is lifted towards the sun must be high above it.
      float above = 0.;
      for (int i = 0; i < 5; i++) {
        vec2 o = c.xy + disc(i, 5.) * wide;
        above += 1. - textureLod(map, vec3(o, c.z - 1.2 * uRay.y), 0.);
        above += 1. - textureLod(map, vec3(o, c.z - 7. * uRay.y), 0.);
      }
      float r = mix(1.1 * texel, wide, above * .1);
      lit = 0.;
      for (int i = 0; i < TAPS; i++) lit += textureLod(map, vec3(c.xy + disc(i, float(TAPS)) * r, c.z), 0.);
      lit /= float(TAPS);
    }
    lit = mix(lit, 1., smoothstep(.44, .5, max(e.x, e.y)));
  }
  return lit;
}
#endif
/** How much of the sky a surface mirrors, without a table. */
vec3 mirror(vec3 f0, float rough, float nv){
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a + r.zw;
  return f0 * ab.x + ab.y;
}
/** Highlight of the sun. */
float glint(vec3 n, vec3 v, vec3 l, float rough){
  vec3 h = normalize(v + l);
  float a = max(rough * rough, .012), nh = max(dot(n, h), 0.), nl = max(dot(n, l), 0.), nv = max(dot(n, v), .05);
  float d = nh * nh * (a * a - 1.) + 1.;
  float k = a * .5 + .05;
  return min(a * a / (3.1416 * d * d) * nl / (4. * (nv * (1. - k) + k) * (nl * (1. - k) + k)), 14.);
}
/** Turns a height that is only known per pixel into a bump. */
vec3 bumped(vec3 n, vec3 w, float h){
  vec3 a = dFdx(w), b = dFdy(w);
  vec3 r1 = cross(b, n), r2 = cross(n, a);
  float det = dot(a, r1);
  float size = max(abs(det), 1e-9);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(size * n - clamp(g, -size * .9, size * .9));
}
#ifdef TOWN
uniform sampler2D uPast, uPastFar;
uniform mat4 uPastView;
uniform vec2 uStride; // length of the first step, 0 when there is no picture before this one
/** Where a place in the town was in the last picture, and how far behind what is seen there. */
vec3 before(vec3 w){
  vec4 q = uPastView * vec4(w, 1.);
  vec2 uv = q.xy / q.w * .5 + .5;
  return vec3(uv, q.w - textureLod(uPastFar, uv, 0.).g);
}
/** Follows a ray through the last picture. The colour that it meets, and how sure that is. The further away, the softer, as much as soft says. */
vec4 inPast(vec3 at, vec3 ray, float soft){
  float t = uStride.x, wide = uStride.x, found = 0.;
  // The ray passes behind something between these two.
  vec2 span = vec2(0.);
  for (int i = 0; i < 18; i++) {
    // Once it has met something the rest of the way costs nothing.
    if (found < .5) {
      vec3 q = before(at + ray * t);
      vec2 e = abs(q.xy - .5);
      found = step(.02 * wide, q.z) * step(q.z, wide * 1.6 + .25) * step(max(e.x, e.y), .5);
      span = mix(span, vec2(t - wide, t), found);
    }
    wide *= 1.17;
    t += wide;
  }
  // Halving finds the very edge, or far walls would come out as steps.
  for (int i = 0; i < 4; i++) {
    if (found > .5) {
      float mid = .5 * (span.x + span.y);
      float yes = step(0., before(at + ray * mid).z);
      span = mix(vec2(mid, span.y), vec2(span.x, mid), yes);
    }
  }
  vec3 last = before(at + ray * span.y);
  vec2 hit = last.xy;
  // Far behind the surface even now: the ray went past an edge and met nothing. That fades out, or edges are ragged.
  found *= 1. - smoothstep(.12, .7, last.z);
  // The ray ends after about 90 first steps. It fades before that.
  float far = span.y / max(uStride.x, .0001);
  found *= 1. - .8 * soft * smoothstep(25., 85., far);
  vec2 e = abs(hit - .5);
  // Lamps and windows are much brighter than white. Without a limit their edges stay hard, however soft they are.
  vec3 c = textureLod(uPast, hit, soft * (1. + log2(1. + far * .12))).rgb;
  return vec4(min(c, mix(6., .9, soft)), found * step(.0001, uStride.x) * smoothstep(.5, .42, max(e.x, e.y)));
}
#endif
`;

/** Takes the place of the lights of three.js. Expects `stuff` (rough, metal, coat), `relief`, `glassy`, `tilt` and `high`. */
const LIT = /* glsl */ `
{
  vec3 n = normalize(normal * mat3(viewMatrix));
  vec3 v = normalize(cameraPosition - vWPos);
  vec3 l = directionalLights[0].direction * mat3(viewMatrix);
  vec3 sun = directionalLights[0].color;
  vec3 even_ = n;
  n = bumped(n, vWPos, relief);
  vec3 albedo = diffuseColor.rgb;
  // Rain darkens what lies open to the sky, and leaves a film of water on it.
  float film_ = soak * smoothstep(.1, .7, n.y);
  albedo *= 1. - .3 * film_;
  stuff = mix(stuff, vec3(stuff.x * .35, stuff.y, max(stuff.z, .6)), film_);
  // Clouds pass over the town.
  vec2 air = vWPos.xz + uAir.xy;
  float lit = 1. - .22 * (1. - uNight) * smoothstep(.5, .74, vnoise(air * .021) * .7 + vnoise(air * .06) * .3);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
    vec4 sc = vDirectionalShadowCoord[0];
    lit *= shade(directionalShadowMap[0], sc.xyz / sc.w, 1. / directionalLightShadows[0].shadowMapSize.x, directionalLightShadows[0].shadowBias);
  #endif
  float nl = dot(n, l);
  // Leaves let some of the light through.
  float wrap = max(nl, 0.) + through * .28 * max(0., 1. - abs(nl));
  vec3 direct = sun * wrap * lit;
  vec3 around = hemisphereLights[0].skyColor * (.5 + .5 * n.y) + hemisphereLights[0].groundColor * (.5 - .5 * n.y) + ambientLightColor;
  // The street throws sunlight back against the walls.
  around += sun * vec3(1., .78, .55) * .17 * (.55 - .55 * n.y) * smoothstep(14., 0., high) * max(uSun.y, 0.) * (1. - uNight * .8);
  vec3 lamps = pools(vWPos, high, n);
  vec3 body = albedo * (1. - stuff.y);
  vec3 sum = body * (direct + around) / 3.1416 + body * lamps;
  // Panes hang a little askew, so every one shows another piece of the sky.
  vec3 m = normalize(n + tilt);
  vec3 r = reflect(-v, m);
  // Seen from above a wall mirrors the street. The sky is what everybody expects.
  r.y = mix(r.y, abs(r.y), max(glassy, stuff.z));
  float rough = mix(stuff.x, .05, glassy);
  float coat = max(stuff.z, glassy);
  vec3 f0 = mix(vec3(.03), albedo * .9 + .05, stuff.y);
  float nv = max(dot(m, v), 0.);
  float edge_ = pow(1. - nv, 3.);
  // Panes and puddles mirror more than varnish does.
  float clear_ = max(glassy, pool_);
  vec3 shown = mirror(f0, rough, nv) * (1. - .7 * coat) + coat * coat * vec3(mix(mix(.045, .25, glassy), .12, pool_) + mix(.32, .5, clear_) * edge_);
  // What is mirrored does not reach the paint below, and on pale paint the eye hardly sees it.
  float pale = smoothstep(.25, .8, dot(albedo, vec3(.3, .59, .11))) * (1. - glassy) * coat;
  shown *= 1. - .6 * pale;
  sum *= 1. - min(shown, vec3(.6)) * coat * (1. - glassy);
  float open = smoothstep(-.6, .3, r.y) * mix(.55, 1., lit);
  sum = mix(sum, sum * .55, glassy);
  // Varnish shows the bright parts of the sky more than the dull ones, and keeps its own colour.
  vec3 seen_ = skyward(r, mix(rough, mix(.12, .45, uNight * (1. - glassy)), coat));
  float grey_ = dot(seen_, vec3(.3, .59, .11));
  seen_ = mix(seen_, vec3(grey_), .4 * coat * (1. - glassy) * (1. - uNight));
  #if defined(TOWN) && defined(PUDDLES)
    // Standing water shows the houses and lamps around it. So does the film of rain between the puddles, only fainter.
    float shows_ = max(pool_, .5 * sheet_);
    if (shows_ > .01) {
      // Rings shake that picture only a little, or it would fall to pieces.
      vec3 still_ = reflect(-v, normalize(even_ + tilt * .07));
      vec4 town = inPast(vWPos + vec3(0., .05, 0.), vec3(still_.x, abs(still_.y), still_.z), 1.);
      seen_ *= 1. - town.a * shows_;
      sum += town.rgb * town.a * shows_ * (.3 + .6 * edge_);
    }
  #endif
  sum += seen_ * mix(1., min(grey_ * grey_ * 1.5, mix(.8, 1.6, clear_)), coat * (1. - uNight)) * shown * open * mix(1., .34, uNight);
  sum += sun * lit * glint(m, v, l, max(mix(rough, .14, coat), .14)) * mix(f0, vec3(.4), coat) * .5;
  sum += lamps * coat * .5;
  reflectedLight.directDiffuse = sum;
}
`;

/** Rings that drops leave on standing water: the slope of the surface. */
const RINGS = /* glsl */ `
uniform float uRain;
vec2 rings(vec2 p, float time){
  vec2 sum = vec2(0.);
  for (int k = 0; k < 2; k++) {
    vec2 q = p * (1.5 + .7 * float(k)) + 7.3 * float(k), id = floor(q);
    // Every cell has a drop of its own, each time at another place.
    float beat = time * 1.3 + hash12(id + 31.);
    float t = fract(beat), turn = mod(floor(beat), 64.);
    vec2 o = fract(q) - .3 - .4 * vec2(hash12(id + turn), hash12(id + turn + 57.));
    float d = length(o);
    float wave = sin(clamp((d - t * .3) * 28., -3.1416, 3.1416));
    sum += o / max(d, .001) * wave * (1. - t) * smoothstep(.33, .26, d) * step(hash12(id + turn + 11.), uRain);
  }
  return sum;
}
`;

const HEAD = /* glsl */ `
${LIGHT}
`;

type Shader = WebGLProgramParametersWithUniforms;

/** Anchors in the plain shaders that have gone missing. The unit test wants this empty. */
export const missing: string[] = [];

function swap(code: string, from: string, to: string): string {
  if (!code.includes(from)) missing.push(from);
  return code.replace(from, () => to);
}

/** Uniforms of `shared` that a pixel shader does not declare itself. */
const declare = (code: string, all: readonly string[]): string => all.filter((u) => !code.includes(u + ';')).map((u) => u + ';\n').join('');

function relight(s: Shader, head: string): void {
  let f = s.fragmentShader;
  for (const k of ['lights_lambert_fragment', 'lights_fragment_maps', 'lights_fragment_end']) f = swap(f, `#include <${k}>`, '');
  f = swap(f, '#include <lights_fragment_begin>', LIT);
  f = swap(f, 'void main() {', `${declare(f, ['uniform vec3 uSun', 'uniform float uNight'])}${HEAD}${head}\nvoid main() {`);
  s.fragmentShader = f;
}

const LOCALS = /* glsl */ `
vec3 glowOut = vec3(0.);
vec3 stuff = vec3(.85, 0., 0.), tilt = vec3(0.);
float glassy = 0., relief = 0., through = 0., high = 0., pool_ = 0., sheet_ = 0., soak = 0., sheer = 0.;
`;

/** Buildings, vehicles, people, trees. `more`: what else its owner has to say about the material. */
function city(s: Shader, figure: boolean, more = ''): void {
  let f = s.fragmentShader;
  f = swap(f, 'vec3 glowOut = vec3(0.);', LOCALS);
  f = swap(
    f,
    'bool gap = mod(floor(',
    /* glsl */ `stuff = vStuff.xyz;
  high = vHigh;
  int kind = int(vStuff.w * 255. + .5);
  float px = max(fwidth(vLocal.x) + fwidth(vLocal.z), fwidth(vLocal.y));
  float fine = 1. - smoothstep(.05, .2, px);
  if (kind == 1) {
    // Metal sheets are never quite flat: the sky bends over them.
    tilt = vBulge;
  } else if (kind == 2) {
    // Bunches of leaves on every facet.
    through = 1.;
    vec3 q = vLocal * 4.6;
    float bunch = vnoise(q.xy + q.z * .7) * .55 + vnoise(q.zy * 1.9 + q.x) * .45;
    diffuseColor.rgb *= mix(1., .66 + .68 * bunch, .3 + .7 * fine);
    relief = .04 * bunch * fine;
  } else if (kind == 3) {
    // Rows of tiles, every other one moved by half a tile.
    vec2 q = vFacade.xy / vec2(.42, .26);
    float row_ = floor(q.y);
    q.x += .5 * mod(row_, 2.);
    vec2 t = fract(q);
    float own = hash12(vec2(floor(q.x), row_) + 7.);
    float soft_ = clamp(px * 2.4, .06, .5);
    // Each one is round, and lies in the shadow of the one above it.
    float under = smoothstep(1. - soft_ - .16, 1., t.y) + smoothstep(soft_ * .7, 0., t.y);
    diffuseColor.rgb *= 1. + ((own - .5) * .2 - .3 * under + .1 * smoothstep(.5, .2, t.y) + .13 * sin(q.x * 6.2832)) * fine + (vnoise(vFacade.xy * .4) - .5) * .16;
  } else if (kind == 4) {
    float g = vnoise(vLocal.xz * 7.);
    diffuseColor.rgb *= .95 + .1 * vnoise(vLocal.xz * .6) + (g - .5) * .1 * fine;
    relief = g * .02 * fine;
  } else if (kind == 5) {
    float g = vnoise(vFacade.xy * 3.1);
    diffuseColor.rgb *= 1. + (vnoise(vFacade.xy * vec2(.9, .35)) - .5) * .11;
    relief = g * .012 * fine;
  }
  // Below this it is only the dew of the night. Leaves let most of it run off.
  soak = smoothstep(.5, .9, uWet) * (1. - .9 * through);
  ${more}
  bool gap = mod(floor(`,
  );
  f = swap(
    f,
    'glowOut = lamp * lit * light * mix(cover * .55, win, keepDetail) * .85;',
    /* glsl */ `
    glassy = mix(cover, win, keepDetail);
    stuff = mix(stuff, vec3(.05, 0., 1.), glassy);
    relief *= 1. - glassy;
    // They sit deep in the wall: its edge throws a shadow on them, and they have a frame.
    vec2 rim_ = half_ - abs(f);
    float frame_ = win * smoothstep(.045 + aa.x, .045 - aa.x, min(rim_.x, rim_.y)) + (g == 1 ? win * smoothstep(.016 + aa.x, .016 - aa.x, abs(f.x)) : 0.);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .58, .5), min(frame_, 1.) * keepDetail * .75);
    diffuseColor.rgb *= 1. - .4 * win * smoothstep(half_.y - .16, half_.y, f.y) * keepDetail;
    glassy *= 1. - .9 * min(frame_, 1.) * keepDetail;
    tilt = (vec3(hash12(id + 3.7), hash12(id + 9.1), hash12(id + 5.3)) - .5) * vec3(.34, .22, .34) + vec3(0., f.y * .12, 0.);
    // Somebody is at home: warm rooms, brighter near the lamp, now and then a curtain.
    float shut = step(.72, hash12(id + 21.)) * smoothstep(.02, .06, abs(f.x) - .1);
    vec3 room = lamp * lamp * (1.5 + 1.5 * smoothstep(.45, -.1, length(f - vec2(.05, .2)))) * (1. - .55 * shut);
    glowOut = room * lit * light * mix(cover * .45, win, keepDetail);`,
  );
  // Whatever hides the hole is left out of some of the four samples of a pixel, instead of whole pixels.
  // The dots only help between two steps. People are small, they keep the dots.
  if (!figure) {
    f = swap(f, 'if (cutShare() > sieve(gl_FragCoord.xy)) discard;', 'sheer = cutShare();\n  if (sheer > .99) discard;\n  sheer = sheer > .01 ? clamp(sheer + (sieve(gl_FragCoord.xy) - .5) * .25, 0., 1.) : 0.;');
    f = swap(f, '#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.a = 1. - sheer;');
  }
  f = swap(f, 'glowOut = diffuseColor.rgb * light * 1.25;', 'glowOut = diffuseColor.rgb * (light * 5. + .1);');
  f = swap(f, 'glowOut = diffuseColor.rgb * .9;', 'glowOut = diffuseColor.rgb * mix(1.1, 2.6, uNight);');
  f = swap(f, 'glowOut *= 1. - s;', 'glowOut *= 1. - s; soak *= 1. - s; glassy *= 1. - s; tilt *= 1. - s; stuff = mix(stuff, vec3(.62, 0., .05), s); relief = mix(relief, .05 * n, s); diffuseColor.rgb *= mix(1., .87 + .1 * n, s);');
  // The passes find the corners by themselves.
  f = swap(f, 'float ao = mix(.66, 1., smoothstep(-.1, 2.4, vHigh));', 'float ao = mix(.8, 1., smoothstep(-.1, 2.4, vHigh));');
  f = swap(f, 'void main() {', 'flat varying vec4 vStuff;\nvarying vec3 vBulge;\nvoid main() {');
  s.fragmentShader = f;
  relight(s, 'uniform float uWet;');
  if (figure) {
    s.vertexShader = swap(s.vertexShader, 'void main(){', 'flat varying vec4 vStuff;\nvarying vec3 vBulge;\nvoid main(){\n  vStuff = vec4(.85, 0., 0., 0.);\n  vBulge = vec3(0.);');
    return;
  }
  s.vertexShader = swap(s.vertexShader, 'void main() {', 'attribute vec4 aStuff;\nflat varying vec4 vStuff;\nvarying vec3 vBulge;\nvoid main() {');
  s.vertexShader = swap(
    s.vertexShader,
    'vGlow = ',
    /* glsl */ `vStuff = aStuff;
  // Away from the middle of the thing, as if its sides were rounded.
  vec3 middle = position - vec3(0., .9, 0.);
  vBulge = mat3(modelMatrix) * (middle - normal * dot(middle, normal));
  #ifdef USE_INSTANCING
    vBulge = mat3(instanceMatrix) * vBulge;
  #endif
  vBulge *= .34 / (.55 + .32 * length(vBulge));
  vGlow = `,
  );
}

/** The ground floor of a shop: panes with the goods behind them, and signs that light up the pavement. */
function front(s: Shader): void {
  city(
    s,
    false,
    /* glsl */ `
  int shop = int(vPart.z + .5);
  float busy = 1. - smoothstep(vTrade.w, vTrade.w + .04, uNight);
  if (shop == 1) {
    // Closed shutters are metal, an open window is a pane that one looks through.
    stuff = mix(vec3(.45, .4, .2), vec3(.05, 0., 1.), busy);
    glassy = .55 * busy;
    tilt = vec3(vTrade.x * .013 - .2, 0., .05) * .3 * busy;
    glowOut *= 2.5;
  } else if (shop == 2) {
    vec2 q = abs(vPart.xy - vec2(.5, .44)) - vec2(.32, .36);
    glassy = .6 * (1. - step(0., max(q.x, q.y)));
    stuff = mix(vec3(.5, 0., .3), vec3(.05, 0., 1.), glassy);
    glowOut *= 2.5;
  } else if (shop == 8) {
    glowOut *= 4.;
  } else if (shop == 4 || shop == 5) {
    // Cloth.
    stuff = vec3(.9, 0., 0.);
    glowOut *= 2.;
  } else {
    stuff = vec3(.4, 0., .45);
    glowOut *= 2.;
  }
  // A pane does not soak anything up.
  soak *= 1. - glassy;`,
  );
}

/** What falls out of a broken dam: wet where it is smooth, dull where it is foam. */
function fall(s: Shader): void {
  let f = s.fragmentShader;
  f = swap(f, '#include <color_fragment>', `#include <color_fragment>\n${LOCALS}`);
  f = swap(
    f,
    'diffuseColor.rgb = mix(c, vec3(.03, .16, .2), smoothstep(0., .12, vLip));',
    /* glsl */ `diffuseColor.rgb = mix(c, vec3(.03, .16, .2), smoothstep(0., .12, vLip));
  stuff = vec3(mix(.12, .8, foam), 0., .8 * (1. - foam));
  // White water is full of shadows of its own.
  diffuseColor.rgb *= mix(vec3(1.), mix(vec3(.5, .68, .76), vec3(.94), smoothstep(.35, .85, n)), foam);
  relief = .3 * n;
  through = .3 * foam;`,
  );
  s.fragmentShader = f;
  relight(s, '');
}

function ground(s: Shader): void {
  let f = s.fragmentShader;
  f = swap(f, 'vec3 glowOut = vec3(0.);', LOCALS);
  // The bed sways when it is seen through the waves.
  f = swap(
    f,
    'vec2 p = vPat;',
    `vec2 p = vPat;
  p += smoothstep(.1, 1.2, ${WATER.toFixed(2)} - vWPos.y) * .34 * (vec2(vnoise(p * .7 + uTime * .4), vnoise(p * .7 - uTime * .36 + 9.)) - .5);`,
  );
  f = swap(
    f,
    'diffuseColor.rgb = c;\n',
    /* glsl */ `
  float near_ = 1. - smoothstep(.03, .16, px);
  if (k == 2) {
    // Blades: long and thin, in tufts that lean different ways.
    float lean = smoothstep(.35, .65, vnoise(p * .7));
    vec2 q = mat2(.8, .6, -.6, .8) * p;
    float blade = mix(vnoise(q * vec2(9., 2.4)), vnoise(q * vec2(2.4, 9.) + 5.), lean) * .5 + vnoise(p * 3.1 + 7.) * .5;
    c *= mix(1., .74 + .48 * blade, (.35 + .65 * near_) * (1. - white));
    relief = .025 * blade * near_;
    through = .35 * (1. - white);
    stuff.x = .7;
  } else if (k == 3) {
    float stone = hash12(floor(p * 17.));
    float worn = vnoise(p * vec2(.35, .35) + 9.);
    c *= 1. + (stone - .5) * .16 * near_ + (worn - .5) * .14;
    // Damp patches, more of them at night and between the snow.
    float low_ = vnoise(p * .23 + 4.) * .75 + .25 * vnoise(p * .9);
    float damp_ = smoothstep(.56, .8, low_) * (.35 + .4 * uNight) + .5 * snow + .6 * uWet;
    damp_ = clamp(damp_, 0., .8);
    // Water stands in the hollows.
    pool_ = smoothstep(.83 - .3 * uWet, .93 - .3 * uWet, low_) * smoothstep(.05, .2, uWet);
    // Below this it is only the dew of the night.
    sheet_ = smoothstep(.5, .9, uWet);
    c *= (1. - .3 * damp_) * (1. - .4 * pool_);
    stuff = mix(vec3(mix(.62, .16, damp_), 0., .12 + .5 * damp_), vec3(.04, 0., .95), pool_);
    if (uRain * pool_ > 0.) tilt.xz += rings(p, uTime) * pool_ * smoothstep(.06, .02, px) * .14;
  } else if (k == 4 || k == 6 || k == 7) {
    // Joints are grooves between slabs that are not quite level.
    relief = .07 * dot(c, vec3(.33)) * fine;
    float low_ = vnoise(p * .31 + 2.) * .75 + .25 * vnoise(p * 1.1);
    pool_ = smoothstep(.91 - .3 * uWet, 1.01 - .3 * uWet, low_) * smoothstep(.05, .2, uWet) * (1. - white);
    sheet_ = smoothstep(.5, .9, uWet) * (1. - white);
    relief *= 1. - pool_;
    c *= (1. - .22 * uWet) * (1. - .3 * pool_);
    stuff = mix(vec3(mix(.66, .3, uWet), 0., .06 + .4 * uWet), vec3(.04, 0., .95), pool_);
    if (uRain * pool_ > 0.) tilt.xz += rings(p, uTime) * pool_ * smoothstep(.06, .02, px) * .14;
  } else if (k == 8) relief = .25 * dot(c, vec3(.33)) * near_;
  if ((k == 1 || k == 8) && vWPos.y < ${(WATER + 0.5).toFixed(2)}) {
    // Waves have just been here: dark and shining sand.
    float over_ = vWPos.y - ${WATER.toFixed(2)};
    float wet_ = smoothstep(.42, .1, over_ + .16 * vnoise(p * .5 + uTime * .1));
    c *= 1. - .2 * wet_ * step(0., over_);
    stuff = mix(stuff, vec3(.2, 0., .5), wet_);
    relief *= 1. - .7 * wet_;
    // Below the water the waves throw a net of light on the bed. It fades with the depth.
    vec2 q = p * .9 + .35 * vec2(vnoise(p * .8 + uTime * .3), vnoise(p * .8 - uTime * .27 + 5.));
    float net = 1. - abs(2. * vnoise(q + uTime * .16) - 1.);
    net *= 1. - abs(2. * vnoise(mat2(.8, .6, -.6, .8) * q * 1.3 - uTime * .13) - 1.);
    c *= 1. + 1.5 * net * net * net * smoothstep(.05, .35, -over_) * exp(.6 * min(over_, 0.)) * (1. - .85 * uNight) * near_;
  }
  if (white > 0.) {
    float soft_ = vnoise(p * .55) * .5 + vnoise(p * 1.7) * .16;
    relief = mix(relief, .55 * soft_, white);
    stuff = mix(stuff, vec3(.55, 0., .05), white);
    c *= mix(1., .86 + .2 * soft_, white);
    // Single crystals, always the same ones.
    glowOut += vec3(.9, .95, 1.) * step(.9965, hash12(floor(p * 11.))) * white * near_ * (1. - uNight) * .6;
  }
  diffuseColor.rgb = c;
`,
  );
  f = swap(f, '#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glowOut;');
  s.fragmentShader = f;
  relight(s, `#define PUDDLES\nuniform float uWet;\n${RINGS}`);
}

/** Water: colour from its depth, waves that mirror the sky, and a sparkle. */
function water(s: Shader): void {
  let f = s.fragmentShader;
  f = swap(f, 'vec3 c = mix(vec3(.12, .47, .47), vec3(.018, .16, .235), smoothstep(.1, 7., d));', 'vec3 c = mix(vec3(.13, .60, .53), vec3(.008, .125, .2), 1. - exp(-.42 * d));\n  wet = smoothstep(.0, .25, d);');
  f = swap(f, 'float foam = smoothstep(.035, .012, abs(w - .6)) * crest * .3 * fine', /* glsl */ `vec2 blown = vec2(p.x * .85 + p.y * .5, (p.y * .85 - p.x * .5) * 3.2);
  // Foam on the backs of the waves, drawn out by the wind.
  float foam = smoothstep(.56, .9, w) * smoothstep(.42, .95, vnoise(blown * .8 + uTime * .12) * .65 + vnoise(blown * 2.1 - uTime * .1) * .35) * .55 * fine * smoothstep(1.2, 4., d)`);
  // At sea the surf rolls in: a sharp front and a trail that melts away. Lakes and rivers only lap.
  f = swap(
    f,
    'foam = max(foam, .5 * smoothstep(.09, .02, abs(d - .42 - beat)) * smoothstep(.25, .55, w1));',
    /* glsl */ `float open_ = 1. - smoothstep(0., .5, still(vWPos.xz));
  float roll = fract(d * .62 + uTime * .1 + n * .7);
  float surf = smoothstep(0., .05, roll) * smoothstep(.42, .05, roll) * smoothstep(1.7, .35, d) * smoothstep(.22, .6, vnoise(p * 1.4 - uTime * .1));
  foam = max(foam, mix(.3 * smoothstep(.09, .02, abs(d - .42 - beat)) * smoothstep(.25, .55, w1), .75 * surf, open_));`,
  );
  f = swap(f, 'float alpha = mix(.5, .96, smoothstep(0., 3.5, d));', 'float alpha = mix(.38, .97, 1. - exp(-.9 * d));');
  f = swap(f, 'diffuseColor = vec4(c, max(alpha, foam));', 'diffuseColor = vec4(c, max(alpha, foam));\n  wet *= 1. - .85 * foam;\n  calm_ = 1. - min(1., .7 * pull + step(.001, vFall));');
  f = swap(f, 'diffuseColor = mix(diffuseColor, vec4(ice, .97), shut);', 'diffuseColor = mix(diffuseColor, vec4(ice, .97), shut);\n    wet *= 1. - .6 * shut; frozen = shut;');
  f = swap(f, '#include <color_fragment>', '#include <color_fragment>\nfloat wet = 0., frozen = 0., calm_ = 1.;');
  f = swap(f, '#include <opaque_fragment>', /* glsl */ `
{
  float wide_ = fwidth(vPat.x) + fwidth(vPat.y);
  float near_ = (1. - smoothstep(.2, 1.3, wide_)) * (1. - frozen);
  vec2 e = vec2(.09, 0.);
  float h0 = swell(vPat), hx = swell(vPat + e.xy), hz = swell(vPat + e.yx);
  vec3 n = normalize(vec3((h0 - hx) / e.x * .34 * near_, 1., (h0 - hz) / e.x * .34 * near_));
  vec3 v = normalize(cameraPosition - vWPos);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + .02;
  float f = .07 + .9 * pow(1. - max(dot(n, v), 0.), 4.);
  // Drops only touch what the sky shows in it: sparkle on their rings would be snow on a screen.
  vec2 drop_ = vec2(0.);
  if (uRain > 0.) drop_ = rings(vPat, uTime) * .16 * near_ * smoothstep(.12, .04, wide_);
  vec3 up = skyward(normalize(r + vec3(drop_.x, 0., drop_.y)), .12 + .3 * frozen) * (1. + .5 * (drop_.x + drop_.y));
  #ifdef TOWN
    // Boats, quays and houses, from the picture before this one. Only slow waves bend it, small ones would tear it to shreds.
    vec2 bend = (vec2(vnoise(vPat * .8 + uTime * .3), vnoise(vPat * .8 - uTime * .26 + 7.)) - .5) * .12 * near_;
    vec4 town = inPast(vWPos, reflect(-v, normalize(vec3(bend.x, 1., bend.y))), .3);
    up = mix(up, town.rgb, town.a);
    f = mix(f, .42, town.a);
  #endif
  outgoingLight = mix(outgoingLight, up, f * wet * mix(.45, 1., calm_));
  // The backs of the waves let the light through.
  outgoingLight += vec3(.02, .16, .14) * smoothstep(.45, 1., h0) * near_ * wet * (1. - .8 * uNight) * calm_;
  // The sun stands behind the camera. Its sparkle is borrowed from the other side.
  vec3 s_ = normalize(vec3(uSun.x, uSun.y, -uSun.z));
  float spark = pow(max(dot(normalize(r), s_), 0.), 150.) * smoothstep(.42, .62, vnoise(vPat * .09 + uTime * .05));
  outgoingLight += directionalLights[0].color * spark * .4 * (1. - uRain) * wet * near_ * calm_ * smoothstep(2., 5., length(vWPos.xz - uHole.xy) / uHole.z) * mix(1., .5, uNight);
  outgoingLight += diffuseColor.rgb * pools(vWPos, 0., vec3(0., 1., 0.));
}
#include <opaque_fragment>`);
  f = swap(f, 'void main() {', /* glsl */ `
${HEAD}
${RINGS}
float swell(vec2 p){
  return .55 * vnoise(p * .55 + vec2(uTime * .33, uTime * .2)) + .3 * vnoise(mat2(.8, .6, -.6, .8) * p * 1.25 - vec2(uTime * .42, -uTime * .3)) + .15 * vnoise(mat2(.6, -.8, .8, .6) * p * 2.9 + uTime * .6);
}
void main() {`);
  s.fragmentShader = f;
}

/** What was mixed on the screen before is now mixed as light. */
const TO_LIGHT = /* glsl */ `
{
  float a = clamp(o.a, 0., 1.);
  vec3 c_ = o.rgb / max(a, .001);
  // Something that only adds light has no colour of its own to darken.
  vec3 full = pow(max(c_, 0.), vec3(2.2)) * (1. - pow(1. - a, 2.2));
  o = a > .02 ? vec4(full, 1. - pow(1. - a, 2.2)) : vec4(pow(max(o.rgb, 0.), vec3(2.2)), a);
}
`;

function decal(s: Shader): void {
  let f = s.fragmentShader;
  // Pools of light are part of the light now, see `Lustre.lamps`.
  f = swap(f, 'o.rgb = warm * g * .62 * uNight * power(vW);', 'o.rgb = vec3(0.);');
  f = swap(f, 'o.rgb = vec3(1., .86, .58) * cone * .6 * uNight;', 'o.rgb = vec3(0.);');
  // Contact shadows are softer, because corners darken on their own.
  f = swap(f, 'o.a = s * s * vTint.a;', 'o.a = s * s * vTint.a * .7;');
  f = swap(f, 'if (o.a + o.r + o.g + o.b < .004) discard;', `if (o.a + o.r + o.g + o.b < .004) discard;\n${TO_LIGHT}`);
  s.fragmentShader = f;
}

/** For signs and rings with plain alpha. */
const flat = (s: Shader): void => {
  s.fragmentShader = s.fragmentShader.replace(/\}\s*$/, () => '  gl_FragColor.rgb = pow(max(gl_FragColor.rgb, 0.), vec3(2.2));\n}');
};

/** The shaft: daylight on wet ledges at the top, and something that glows further down. */
function shaft(s: Shader): void {
  let f = s.fragmentShader;
  f = swap(
    f,
    'c *= mix(sun, 1., .3) * (dark * 1.05 + .05) * (1. - .45 * uNight);',
    /* glsl */ `
  // Ledges stick out: their upper sides lie in the light, what is below them does not.
  float ledge = smoothstep(.0, .12, band) * smoothstep(1., .55, band);
  float rough_ = vnoise(vec2(spin * 21., depth * 46.));
  c = pow(c, vec3(1.12)) * (.72 + .5 * ledge + .34 * (rough_ - .5));
  vec3 day = mix(vec3(1.25, 1.06, .82), vec3(.34, .42, .8), uNight);
  // A slanting beam: it reaches further down on the side that faces the sun.
  float beam = smoothstep(.16 + .5 * sun, .02, depth + .05 * (n - .5));
  c *= day * (beam * (.45 + .85 * sun) + dark * .4) + uGlow * (.25 + 1.5 * smoothstep(.2, .9, depth)) * (.55 + .5 * ledge);
  c += day * .5 * smoothstep(.035, .0, abs(depth - .02)) * sun;
  c += uGlow * .16 * smoothstep(.55, .95, rough_) * smoothstep(.2, .7, depth);`,
  );
  f = swap(f, 'c += uGlow * deep * deep * (.34 + .3 * uPulse);', 'c += uGlow * deep * deep * (.5 + .55 * uPulse) * (.8 + .4 * n);');
  f = swap(
    f,
    'c = uStrata[4] * .25 + uGlow * (.32 + .3 * uPulse) * mix(.55, 1., sw * (1. - r));',
    /* glsl */ `
    float arm = .5 + .5 * sin(a * 2. - 7. * log(r + .12) - uTime * .9 + 2. * vnoise(vL.xz * 5.));
    float core = exp(-3.2 * r * r);
    c = uStrata[4] * .16 + uGlow * (.42 + .5 * uPulse) * (.3 + .75 * arm * smoothstep(1., .25, r) + 1.7 * core);
    c += vec3(1., .85, 1.) * step(.988, hash12(floor(vec2(a * 9. - uTime * .25 / (r + .2), r * 13.)))) * .55 * (1. - r);`,
  );
  s.fragmentShader = f;
}

const DRESS: Record<string, (s: Shader) => void> = { city: (s) => city(s, false), figure: (s) => city(s, true), front, fall, ground, water, decal, shaft, ring: flat, mark: flat };

/** Name of a material of the game: the key of its program, or what it is called. */
const nameOf = (m: Material): string => (m.name in DRESS ? m.name : m.customProgramCacheKey().split(' ')[0]!);

type Plain = Pick<Material, 'onBeforeCompile' | 'customProgramCacheKey'>;
const plain = new WeakMap<Material, Plain>();

/** Puts the light into a material. `taps`: how finely shadows are read, `town`: does the water mirror what stands around it? */
export function dress(m: Material, taps: number, town: boolean): void {
  const old = plain.get(m) ?? { onBeforeCompile: m.onBeforeCompile, customProgramCacheKey: m.customProgramCacheKey };
  plain.set(m, old);
  m.customProgramCacheKey = old.customProgramCacheKey;
  const name = nameOf(m);
  const put = DRESS[name];
  if (put) {
    m.onBeforeCompile = (s, renderer) => {
      old.onBeforeCompile.call(m, s, renderer);
      Object.assign(s.uniforms, shared, climate, light);
      put(s);
      s.fragmentShader = `#define TAPS ${taps}\n${town ? '#define TOWN\n' : ''}${s.fragmentShader}`;
    };
    m.customProgramCacheKey = () => `${name} rich ${taps} ${town}`;
    // See `sheer`.
    m.alphaToCoverage = name === 'city' || name === 'front';
  }
  m.needsUpdate = true;
}

/**
 * Back to the plain light. three.js keeps one set of uniforms per material, the one of the program
 * made last, also when it takes an older program from the shelf. So a plain program that is made from
 * now on brings the uniforms of the rich ones along, or they would come back without their light.
 */
export function undress(m: Material): void {
  const old = plain.get(m);
  if (!old) return;
  m.onBeforeCompile = old.onBeforeCompile;
  m.customProgramCacheKey = old.customProgramCacheKey;
  m.alphaToCoverage = false;
  if (!(m instanceof ShaderMaterial) && nameOf(m) in DRESS) {
    m.onBeforeCompile = (s, renderer) => {
      old.onBeforeCompile.call(m, s, renderer);
      Object.assign(s.uniforms, shared, climate, light);
    };
  }
  m.needsUpdate = true;
}
