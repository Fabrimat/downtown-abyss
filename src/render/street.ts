/**
 * What the ground of streets and railways looks like from near: joints, setts, cracks, covers, rust.
 * The plan says where each look goes, see sim/plan/paving.ts, and every piece of ground with a look
 * knows how far along and across it a pixel is. All of it is colour on the ground that is there
 * already, so nothing can flicker, and every look ends in the plain colour of its piece when a
 * pixel gets larger than the detail. `uCoarse` lets weaker levels do that earlier.
 *
 * materials.ts puts these pieces into the ground shader. They change `c` and nothing else: snow,
 * leaves and the edge of the hole come after them. STREET is compiled in: 0 has none of this, 1 has
 * the joints and edges but no stains, cracks and wear, 2 has everything.
 *
 * Noise is what costs here, so there are three slow ones for all looks together, and one die for
 * every stone, slab or grain. A new look should make do with these.
 */
import type { Material } from 'three';
import { LOOK, LOOKS } from '../sim/plan/paving';
import { GRAIN } from './drape';
import type { QualityLevel } from './quality';

/** By how much each level is short-sighted, and how much of the looks it has. */
const LEVEL: Record<QualityLevel['name'], { coarse: number; much: 0 | 1 | 2 }> = {
  low: { coarse: 2.6, much: 0 },
  medium: { coarse: 1.6, much: 1 },
  high: { coarse: 1, much: 2 },
  ultra: { coarse: 0.85, much: 2 },
};

export const street = { uCoarse: { value: 1 } };

/** Sets the ground to what a level can carry. */
export function sharpen(level: QualityLevel['name'], ground: Material): void {
  const { coarse, much } = LEVEL[level];
  street.uCoarse.value = coarse;
  if (ground.defines?.['STREET'] === much) return;
  ground.defines = { ...ground.defines, STREET: much };
  ground.needsUpdate = true;
}

export const STREET_VERTEX_HEAD = /* glsl */ `
#if STREET > 0
attribute vec4 aLook;
varying vec2 vAlong; // metres along the piece and across it
flat varying vec2 vLook; // half of its width, and the look
#endif
`;

export const STREET_VERTEX = /* glsl */ `
#if STREET > 0
vAlong = aLook.xy * ${(1 / GRAIN).toFixed(3)};
vLook = vec2(aLook.z * ${(1 / GRAIN).toFixed(3)}, aLook.w);
#endif
`;

export const STREET_HEAD = /* glsl */ `
#if STREET > 0
varying vec2 vAlong;
flat varying vec2 vLook;
uniform float uCoarse;
// Ground without a look has the pattern of its kind.
#define PLAIN (vLook.y < .5)
// 1 within a distance of a line, with an edge as soft as a pixel.
float stripe(float d, float wide, float soft){ return 1. - smoothstep(wide - soft, wide + soft, abs(d)); }
// Metres to the nearest joint when there is one after every so many metres.
float joint(float x, float each){ return (.5 - abs(fract(x / each) - .5)) * each; }
// Metres to the edge of a rectangle, positive inside.
float inside(vec2 q, vec2 size){ vec2 e = size - abs(q); return min(e.x, e.y); }
#else
#define PLAIN true
#endif
`;

/** Works on `c`, the colour of the ground. Needs `p`, `px` and `broad`. */
export const STREET = /* glsl */ `
#if STREET > 0
float seen = px * uCoarse;
// What is as wide as a door. Beyond that nothing is left to draw.
float large = 1. - smoothstep(.12, .42, seen);
if (vLook.y > .5 && large > 0.) {
  vec3 plain = c;
  int sort = int(vLook.y + .5);
  int look = sort % ${LOOKS};
  float own = float(sort / ${LOOKS});
  float u = vAlong.x, v = vAlong.y, w = vLook.x;
  float soft = max(px * .7, .004);
  // What is a foot wide, and what is a hand wide.
  float small = 1. - smoothstep(.03, .12, seen);
  #if STREET > 1
  float tiny = 1. - smoothstep(.012, .045, seen);
  float rough = vnoise(p * .9 + 7.), grain = vnoise(p * 4.);
  #else
  float tiny = 0., rough = .5, grain = .5;
  #endif

  // Everything made of pieces is laid by the same rule: how large they are, and how far every other row is moved.
  vec2 at = vec2(u, v), size = vec2(.04);
  float shift = 0.;
  if (look == ${LOOK.setts}) {
    // Rows of small stones in shallow arcs, and three rows along the kerb as a gutter.
    bool edge = w - abs(v) < .46 && w > 0.;
    at = edge ? at : vec2(v, u + .16 * abs(sin(v * 1.9)));
    size = edge ? vec2(.3, .155) : vec2(.19, .15);
    shift = .5;
  } else if (look == ${LOOK.slabs}) {
    size = vec2(5., w > 0. ? 3.6 : 200.);
    at.y += w > 0. ? 0. : 100.;
  } else if (look == ${LOOK.walk}) {
    if (own < .5) {
      at.y -= .17;
      size = vec2(.9, .6);
      shift = .5;
    } else if (own < 1.5) {
      // Small stones, and a row of slabs for those who push something.
      bool slab = abs(v - 1.3) < .3;
      at.y -= slab ? 1. : 0.;
      size = vec2(slab ? .6 : .125);
      shift = slab ? 0. : .5;
    } else if (own < 2.5) {
      at.y -= .17;
      size = vec2(1.5, 1.22);
    } else if (own > 4.5) {
      // Large slabs laid lengthwise. Their second coordinate may run from the middle of the street.
      at.y += 50.;
      size = vec2(1.7, .72);
      shift = .5;
    } else if (own < 3.5) {
      // Poured in one piece, cut every three metres.
      at.y += 50.;
      size = vec2(3., 100.);
    } else {
      // Bricks on edge, across the way of the feet.
      at = vec2(v, u);
      size = vec2(.21, .1);
      shift = .5;
    }
  } else if (look == ${LOOK.sleeper}) {
    size = vec2(.03, .38);
  } else if (look == ${LOOK.boards}) {
    size = vec2(.6, 1.8);
  } else if (look == ${LOOK.duct}) {
    at.y += 50.;
    size = vec2(1., 100.);
  } else if (look == ${LOOK.weeds} || look == ${LOOK.ballast}) {
    // Broken stones, pushed out of their rows.
    at = p + vec2(rough + grain, 1.2 * grain) * .22;
    size = vec2(.21, .17);
    shift = .5;
  }
  vec2 s = at / size;
  s.x += shift * mod(floor(s.y), 2.);
  vec2 f = (.5 - abs(fract(s) - .5)) * size;
  // Metres to the nearest joint, and a number for the piece.
  float gap = min(f.x, f.y), die = hash12(floor(s) + 3.);

  // Metres to the nearest crack, and a number for it.
  float web = 9., chance = 0.;
  #if STREET > 1
  float jag = (rough - .5) * .4 + (grain - .5) * .12;
  if (look <= ${LOOK.country} && w > 0.) {
    // Old ground cracks from a kerb across the road, and along the edge of the wheel tracks. Few cracks go all the way.
    float cell = floor(u / 7.5);
    chance = hash12(vec2(mod(cell, 30.), 7.));
    float lean = fract(chance * 13.) - .5, from = fract(chance * 29.) > .5 ? v + w : w - v;
    web = abs(u - cell * 7.5 - 3.75 + 2. * lean + .7 * lean * v + jag) + (chance > .3 && from < w * (.3 + 1.6 * chance) ? 0. : 9.);
    web = min(web, abs(abs(v) - w * .5 - .95 + jag) + (broad > .56 ? 0. : 9.));
  } else if (look == ${LOOK.walk} && own > 2.5 && own < 3.5) {
    web = abs((fract(s.x) - .5) * 3. + (v - 1.3) * (die - .5) * 1.6 + jag) + (die > .55 ? 0. : 9.);
  }
  #endif

  if (look <= ${LOOK.country}) {
    float side = abs(v), kerb = w > 0. ? w - side : 9.;
    float crack = (1. - smoothstep(.006, .014 + soft, web)) * small;
    float track = 0., oil = 0.;
    #if STREET > 1
    // Wheels polish two tracks in every lane, and oil drips between them.
    float off = abs(side - (w > 6. ? (side < 3.5 ? 1.8 : 5.2) : w > 5. ? 1.8 : w * .5)) + (w > 0. ? 0. : 9.);
    track = stripe(off - .78, .2, .2);
    oil = stripe(off, .16, .22) * rough;
    #endif
    if (look == ${LOOK.setts}) {
      c *= mix(1., (.68 + .42 * smoothstep(.005, .025, gap)) * (.84 + .3 * die), tiny * .55 + small * .45);
      c *= .9 + .2 * broad + .05 * track - .1 * oil;
      c *= 1. - .16 * (1. - smoothstep(.4, .5, kerb));
    } else if (look == ${LOOK.slabs}) {
      // Slabs of concrete, their joints filled with tar, with stains of rust and oil.
      c *= .94 + .12 * die + .1 * (rough - .5);
      c *= 1. - .5 * stripe(gap, .035 + .02 * rough, soft) * small;
      c *= 1. - .4 * crack * smoothstep(.5, .62, broad);
      c = mix(c, c * vec3(.74, .66, .6), smoothstep(.62, .82, broad * .7 + rough * .3) * .55);
      c *= 1. - .1 * track - .2 * oil;
    } else {
      float old = look == ${LOOK.city} ? .62 : look == ${LOOK.suburb} ? .46 : .4;
      c *= .94 + .12 * broad + (die - .5) * .13 * tiny + .07 * track - .13 * oil;
      c *= 1. - .45 * crack * smoothstep(old - .06, old + .08, broad);
      // Some cracks have been closed with tar.
      c *= 1. - .3 * (1. - smoothstep(.035, .045 + soft, web)) * step(.78, chance) * small;
    }
    if (kerb < .7) {
      if (look == ${LOOK.country}) {
        // Its edge crumbles into the earth.
        float bite = .1 + .42 * grain * (.5 + rough);
        c = mix(c, vec3(.3, .25, .16) * (.8 + .4 * rough), 1. - smoothstep(bite - .05 - soft, bite + .05 + soft, kerb));
      } else if (look != ${LOOK.setts}) {
        // A gutter of concrete, a little hollow, with a joint every metre.
        float wide = look == ${LOOK.city} ? .34 : .26;
        vec3 stone = vec3(.36, .35, .33) * (.89 + .16 * rough);
        stone *= (1. - .4 * stripe(joint(u, 1.), .008, soft) * small) * mix(1., .74, 1. - smoothstep(.0, wide * .75, kerb));
        c = mix(c, stone, 1. - smoothstep(wide - soft, wide + soft, kerb));
        c *= 1. - .35 * stripe(kerb - wide, .012, soft) * small;
        // Grass finds the joint where nobody sweeps.
        float weed = look == ${LOOK.city} ? 0. : smoothstep(.55, .75, grain) * (1. - smoothstep(.02, .12, kerb));
        c = mix(c, vec3(.16, .24, .07) * uGrass, weed * .85 * small);
      }
    }
  } else if (look == ${LOOK.walk}) {
    // From the kerb inwards. The patterns lie along the street.
    if (v < .17 && own < 4.5) {
      vec3 stone = vec3(.6, .58, .54) * (.86 + .2 * rough) * (1. - .5 * stripe(joint(u, 1.), .008, soft) * small);
      // Its front lies in the shadow of its top.
      c = stone * mix(1., .62, 1. - smoothstep(.03, .05 + soft, v));
    } else {
      float line = 1. - smoothstep(.006, .008 + 2. * soft, gap);
      // Small pieces fade before large ones.
      float show = size.y < .2 ? tiny : small;
      if (own > 1.5 && own < 2.5) {
        // Panels with grass in some joints.
        c = mix(c, vec3(.2, .29, .09) * uGrass, line * small * smoothstep(.5, .7, rough));
        line *= .7;
      } else if (own > 2.5 && own < 3.5) {
        line = max(line, (1. - smoothstep(.004, .012 + soft, web)) * .8);
      }
      c *= (.93 + .12 * broad) * (1. + .18 * (die - .5) * show) * (1. - .32 * line * show);
      if (own < 4.5) c *= mix(.8, 1., smoothstep(.17, .2 + soft, v));
    }
  } else if (look == ${LOOK.mark}) {
    #if STREET > 1
    // Paint wears thin in small spots with soft edges, and is seen everywhere. Spots with hard edges look as if the road came through and flickered.
    float n = rough * .3 + grain * .7;
    c = mix(c * (.93 + .07 * n), vec3(.13, .135, .155), (1. - smoothstep(w * .72 - .2, w * .72 + .22, n)) * .4 * small);
    #endif
  } else if (look == ${LOOK.lane}) {
    // Coloured asphalt. Here and there the colour has gone, and the stones below show.
    c *= .95 + .1 * rough + (die - .5) * .16 * tiny;
    c = mix(c, vec3(.13, .125, .13), smoothstep(.58, .74, rough * .55 + grain * .45) * .32 * small);
  } else if (look == ${LOOK.sleeper}) {
    // Old wood, and what holds the rails: a plate with four screws.
    c *= (1. + (die - .5) * .3 * small) * (.82 + .36 * rough) * (1. - .3 * smoothstep(1.1, 1.25, abs(v)) * small);
    float o = abs(abs(v) - .75);
    float plate = (1. - smoothstep(.27 - soft, .27 + soft, o)) * (1. - smoothstep(.125 - soft, .125 + soft, abs(u)));
    float bolt = length(vec2(abs(u) - .07, o - .215));
    vec3 iron = vec3(.19, .115, .08) * (.85 + .3 * grain) * (1. - .4 * (1. - smoothstep(.028, .05 + soft, bolt)));
    c = mix(c, mix(iron, vec3(.4, .36, .32), 1. - smoothstep(.028, .028 + soft, bolt)), plate * small);
  } else if (look == ${LOOK.gravel}) {
    // Two ruts, puddles in them, and grass where no wheel goes.
    float side = abs(v);
    float rut = stripe(side - .86, .2, .16);
    c *= (1. - .2 * rut) * (.92 + .16 * rough + (die - .5) * .26 * tiny * (1. - rut));
    c = mix(c, c * vec3(.62, .64, .68), rut * smoothstep(.68, .8, rough));
    float green = own > 1.5 ? .35 : own > .5 ? .5 : 1.;
    float tuft = smoothstep(.34, .62, grain * .6 + broad * .5);
    float grown = stripe(v, .24, .24) * tuft + smoothstep(w - .55, w - .05, side + .5 * (rough - .5)) * smoothstep(.25, .6, tuft);
    c = mix(c, vec3(.24, .34, .11) * uGrass * (.8 + .4 * rough), min(grown, 1.) * green * .85);
  } else if (look == ${LOOK.cover}) {
    // Cast iron in a ring of concrete, with squares or with a herringbone.
    float r = length(vAlong);
    vec2 g = own < 1.5 ? vAlong / .07 : vec2(u + (u * v > 0. ? v : -v), 0.) / .09;
    float knobs = step(.5, fract(g.x)) * (own < 1.5 ? step(.5, fract(g.y)) : 1.);
    vec3 iron = vec3(.05, .048, .05) * (1. + .75 * knobs * tiny + .35 * (1. - tiny));
    iron *= 1. - .7 * stripe(r - .335, .012, soft) * small;
    iron = mix(iron, vec3(.17, .09, .05), .35 * smoothstep(.5, .8, grain));
    vec3 ring = mix(c * .82, vec3(.3, .29, .27), .6);
    c = mix(c, mix(ring, iron, 1. - smoothstep(.355 - soft, .355 + soft, r)), small * .6 + .4);
  } else if (look == ${LOOK.drain}) {
    // Bars across the gutter, and the dark below them.
    float e = inside(vAlong, vec2(.32, .17));
    float slot = step(.04, e) * smoothstep(.2, .3, abs(fract(u / .066) - .5));
    vec3 iron = mix(mix(vec3(.11), vec3(.012), slot * tiny), vec3(.055), (1. - tiny) * step(.04, e));
    c = mix(c, iron, small * .5 + .5);
  } else if (look == ${LOOK.patch}) {
    float hv = own / 40., e = inside(vAlong, vec2(w, hv)), tone = fract(w * 9.1 + hv * 3.7);
    c *= (tone > .5 ? .72 + .1 * tone : 1.22) * (.95 + .1 * rough + .16 * (die - .5) * tiny);
    c = mix(c, vec3(.035, .036, .045), (1. - smoothstep(.03 + .03 * grain, .05 + .03 * grain + soft, e)) * small);
  } else if (look == ${LOOK.drop}) {
    // The kerb is flush in the middle and rises to both sides. Studs warn the feet.
    float ramp = 1. - smoothstep(1., 1.5, abs(u));
    vec3 slab = c * .97 * (1. - .22 * (1. - smoothstep(.004, .004 + 2. * soft, min(joint(u, .5), joint(v, .433)))) * small);
    slab *= 1. - .1 * ramp * (1. - smoothstep(.0, 1.3, v));
    vec3 stone = vec3(.6, .58, .54) * mix(.62 + .38 * smoothstep(.03, .05 + soft, v), .8, ramp);
    slab = mix(slab, stone, 1. - smoothstep(.17 - soft, .17 + soft, v));
    vec3 tile = vec3(.72, .58, .27);
    #if STREET > 1
    vec2 k = fract(vec2(u, v) / .1) - .5;
    float stud = 1. - smoothstep(.2, .32, length(k + vec2(.06)));
    tile *= 1. + (.28 * stud - .3 * (1. - smoothstep(.2, .34, length(k - vec2(.05)))) * (1. - stud)) * tiny;
    #endif
    c = mix(slab, tile, step(.24, v) * step(v, .84) * step(abs(u), 1.2));
  } else if (look == ${LOOK.lid}) {
    if (own < .5) {
      // A lid over cables or a water meter.
      float weave = step(.5, fract((u + v) / .08)) + step(.5, fract((u - v) / .08));
      vec3 iron = vec3(.2, .195, .185) * (.9 + .16 * weave * tiny);
      iron *= 1. - .6 * stripe(inside(vAlong, vec2(.42, .3)) - .035, .01, soft) * small;
      c = mix(c, iron * (1. - .5 * stripe(u, .006, soft) * small), .85);
    } else {
      // The paved end of a green strip, with a kerb around it.
      float rim = 1. - smoothstep(.1 - soft, .1 + soft, inside(vAlong, vec2(w, .32)));
      c = mix(c * (1. - .3 * (1. - smoothstep(.005, .005 + 2. * soft, joint(u, .2))) * small), vec3(.68, .66, .61), rim);
    }
  } else if (look == ${LOOK.duct}) {
    c *= (1. - .55 * stripe(gap, .012, soft) * small) * (.9 + .2 * die * small) * mix(.66, 1., smoothstep(.0, .05, w - abs(v)));
  } else if (look == ${LOOK.ballast} || look == ${LOOK.weeds}) {
    #if STREET > 1
    // A third set of joints runs across the others, so that no stone is square and no row can be followed.
    float third = dot(at, vec2(.77, .64)) / .23;
    gap = min(gap, joint(third, 1.) * .23);
    die = fract(die + floor(third) * .383);
    #endif
    c *= (.97 + .12 * rough + .08 * broad) * (1. + .34 * (die - .5) * small);
    #if STREET > 1
    // Every stone is lit from one side, and it is dark between them.
    vec2 lit = fract(s) - .5;
    c *= 1. + (.3 * smoothstep(.0, .06, gap) - .2 - .22 * (lit.x + lit.y)) * small;
    #endif
  }
  if (look == ${LOOK.weeds}) {
    // Seeds find the stones where hardly a train runs.
    float tuft = smoothstep(.42, .62, grain * .5 + rough * .5) * (1. - smoothstep(.55 * w, w, abs(v)));
    c = mix(c, mix(vec3(.2, .3, .09), vec3(.42, .39, .16), broad) * uGrass * (.75 + .5 * grain), tuft * .85);
    c = mix(c, vec3(.8, .68, .22), step(.965, die) * tuft * tiny);
  } else if (look == ${LOOK.boards}) {
    // Rubber panels between the rails.
    c *= (.92 + .16 * die) * (1. - .5 * stripe(gap, .012, soft) * small) * (1. - .16 * step(.5, fract(v / .12)) * tiny);
  } else if (look == ${LOOK.pit}) {
    c *= .78 + .4 * grain * small + .1 * broad;
    c = mix(c, vec3(.24, .33, .1) * uGrass, smoothstep(.55, .7, rough) * .7 * small);
    c = mix(c, vec3(.56, .54, .5) * (1. - .4 * stripe(joint(u + v, .62), .008, soft) * small), 1. - smoothstep(.09 - soft, .09 + soft, inside(vAlong, vec2(w))));
  }
  c = mix(plain, c, large);
}
#endif
`;
