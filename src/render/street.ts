/**
 * What the ground of streets and railways looks like from near: joints, setts, cracks, covers, rust.
 * The plan says where each look goes, see sim/plan/paving.ts, and every piece of ground with a look
 * knows how far along and across it a pixel is. All of it is colour on the ground that is there
 * already, so nothing can flicker, and every look ends in the plain colour of its piece when a
 * pixel gets larger than the detail. `uCoarse` lets weaker levels do that earlier.
 *
 * materials.ts puts these pieces into the ground shader. They change `c` and nothing else: snow,
 * leaves and the edge of the hole come after them.
 */
import { LOOK, LOOKS } from '../sim/plan/paving';
import { GRAIN } from './drape';
import type { QualityLevel } from './quality';

/** By how much each level is short-sighted. */
const COARSE: Record<QualityLevel['name'], number> = { low: 2.6, medium: 1.6, high: 1, ultra: 0.85 };

export const street = { uCoarse: { value: 1 } };

export function sharpen(level: QualityLevel['name']): void {
  street.uCoarse.value = COARSE[level];
}

export const STREET_VERTEX_HEAD = /* glsl */ `
attribute vec4 aLook;
varying vec2 vAlong; // metres along the piece and across it
flat varying vec2 vLook; // half of its width, and the look
`;

export const STREET_VERTEX = /* glsl */ `
vAlong = aLook.xy * ${(1 / GRAIN).toFixed(3)};
vLook = vec2(aLook.z * ${(1 / GRAIN).toFixed(3)}, aLook.w);
`;

export const STREET_HEAD = /* glsl */ `
varying vec2 vAlong;
flat varying vec2 vLook;
uniform float uCoarse;
// 1 within a distance of a line, with an edge as soft as a pixel.
float stripe(float d, float wide, float soft){ return 1. - smoothstep(wide - soft, wide + soft, abs(d)); }
// Metres to the nearest joint when there is one after every so many metres.
float joint(float x, float each){ return (.5 - abs(fract(x / each) - .5)) * each; }
// Metres to the edge of a rectangle, positive inside.
float inside(vec2 q, vec2 size){ vec2 e = size - abs(q); return min(e.x, e.y); }
`;

/** Works on `c`, the colour of the ground. Needs `p`, `px` and `broad`. */
export const STREET = /* glsl */ `
if (vLook.y > .5) {
  int sort = int(vLook.y + .5);
  int look = sort % ${LOOKS};
  float own = float(sort / ${LOOKS});
  float u = vAlong.x, v = vAlong.y, w = vLook.x;
  float q = px * uCoarse;
  float soft = max(px * .7, .004);
  // What is a hand wide, what is a foot wide, and what is as wide as a door.
  float tiny = 1. - smoothstep(.012, .045, q);
  float small = 1. - smoothstep(.03, .12, q);
  float large = 1. - smoothstep(.12, .42, q);
  if (look <= ${LOOK.country}) {
    float side = abs(v), kerb = w > 0. ? w - side : 9.;
    float age = vnoise(p * .11 + 31.), rough = vnoise(p * .9 + 7.);
    // Wheels polish two tracks in every lane, and oil drips between them.
    float mid = w > 6. ? (side < 3.5 ? 1.8 : 5.2) : w > 5. ? 1.8 : w * .5;
    float off = abs(side - mid);
    float ran = w > 0. ? 1. : 0.;
    float track = stripe(off - .78, .2, .2) * ran, oil = stripe(off, .16, .22) * ran * smoothstep(.3, .8, vnoise(vec2(u * .23, v) + 3.));
    // Cracks are the lines where a slow noise passes its middle, only on old ground.
    float web = abs(vnoise(p * .62 + 1.7 * rough) - .5);
    float crack = (1. - smoothstep(.0, .016 + soft * .5, web)) * small;
    if (look == ${LOOK.setts}) {
      // Rows of small stones in shallow arcs, and three rows along the kerb as a gutter.
      vec2 s = kerb < .46 && kerb > 0. ? vec2(v, u) / vec2(.155, .3) : vec2(u + .16 * abs(sin(v * 1.9)), v) / vec2(.15, .19);
      s.y += .5 * mod(floor(s.x), 2.);
      vec2 f = abs(fract(s) - .5);
      float stone = hash12(floor(s) + 3.);
      float gap = smoothstep(.36, .47, max(f.x, f.y));
      c *= mix(1., (1.1 - .42 * gap) * (.84 + .3 * stone), tiny * .55 + small * .45);
      c *= .9 + .2 * age;
      c *= 1. + (.05 * track - .1 * oil) * large;
      c *= 1. - .16 * (1. - smoothstep(.4, .5, kerb)) * large;
    } else if (look == ${LOOK.slabs}) {
      // Slabs of concrete, their joints filled with tar, with stains of rust and oil.
      vec2 n = floor(vec2(u / 5., v / 3.6 + 40.));
      float seam = min(joint(u, 5.), w > 0. ? joint(v, 3.6) : 9.);
      c *= 1. + (.12 * hash12(n + 9.) - .06) * large + .1 * (rough - .5);
      c *= 1. - .5 * stripe(seam, .035 + .02 * rough, soft) * small;
      c *= 1. - .4 * crack * smoothstep(.5, .62, age);
      float stain = smoothstep(.62, .82, vnoise(p * .31 + 60.) * .7 + rough * .3);
      c = mix(c, c * vec3(.62, .5, .42), stain * .7 * large);
      c *= 1. - (.1 * track + .2 * oil) * large;
    } else {
      float old = look == ${LOOK.city} ? .74 : look == ${LOOK.suburb} ? .5 : .42;
      float worn = smoothstep(old - .06, old + .08, age);
      c *= .94 + .12 * age + (hash12(floor(p * 26.)) - .5) * .13 * tiny;
      c *= 1. + (.07 * track - .13 * oil) * large;
      c *= 1. - .45 * crack * worn;
      // Some cracks have been closed with tar.
      c *= 1. - .32 * (1. - smoothstep(.022, .04, web)) * smoothstep(.62, .7, vnoise(p * .07 + 90.)) * small;
    }
    if (kerb < .7) {
      if (look == ${LOOK.city} || look == ${LOOK.suburb} || look == ${LOOK.slabs}) {
        // A gutter of concrete, a little hollow, with a joint every metre.
        float wide = look == ${LOOK.city} ? .34 : .26;
        float g = 1. - smoothstep(wide - soft, wide + soft, kerb);
        vec3 stone = vec3(.36, .35, .33) * (.86 + .22 * hash12(vec2(floor(u), 5.)) * small + .16 * (rough - .5));
        stone *= 1. - .4 * stripe(joint(u, 1.), .008, soft) * small;
        stone *= mix(1., .74, smoothstep(wide * .75, .0, kerb));
        c = mix(c, stone, g * large);
        c *= 1. - .35 * stripe(kerb - wide, .012, soft) * small;
        // Grass finds the joint where nobody sweeps.
        float weed = look == ${LOOK.city} ? 0. : smoothstep(.6, .8, vnoise(vec2(u * 1.3, v * 3.))) * (1. - smoothstep(.02, .12, kerb));
        c = mix(c, vec3(.16, .24, .07) * uGrass, weed * .85 * small);
      } else if (look == ${LOOK.country}) {
        // Its edge crumbles into the earth.
        float bite = .1 + .42 * vnoise(vec2(u * .8, v * .5 + 9.)) * (.5 + rough);
        c = mix(c, vec3(.3, .25, .16) * (.8 + .4 * rough), (1. - smoothstep(bite - .05 - soft, bite + .05 + soft, kerb)) * large);
      }
    }
  } else if (look == ${LOOK.gravel}) {
    // Two ruts, stones beside them, and grass where no wheel goes.
    float side = abs(v), rough = vnoise(p * 1.6);
    float wave = .12 * (vnoise(vec2(u * .25, 4.)) - .5);
    float rut = stripe(side - .86 + wave, .2, .16);
    c *= 1. - .2 * rut * large;
    c *= .92 + .16 * rough + (hash12(floor(p * 16.)) - .5) * .26 * tiny * (1. - rut);
    float puddle = rut * smoothstep(.7, .8, vnoise(vec2(u * .4, v * .4) + 21.));
    c = mix(c, c * vec3(.62, .64, .68), puddle * large);
    float green = own > 1.5 ? .35 : own > .5 ? .5 : 1.;
    float tuft = smoothstep(.34, .62, vnoise(p * 3.1) * .6 + vnoise(p * .5 + 13.) * .5);
    float grown = stripe(v, .24, .24) * tuft + smoothstep(w - .55, w - .05, side + .5 * (rough - .5)) * smoothstep(.25, .6, tuft);
    c = mix(c, vec3(.24, .34, .11) * uGrass * (.8 + .4 * rough), min(grown, 1.) * green * .85 * large);
  } else if (look == ${LOOK.walk}) {
    // From the kerb inwards. The patterns lie along the street.
    float broad_ = .93 + .12 * broad;
    if (v < .17) {
      vec3 stone = vec3(.6, .58, .54) * (.86 + .2 * hash12(vec2(floor(u), 8.)) * small);
      stone *= 1. - .5 * stripe(joint(u, 1.), .008, soft) * small;
      // Its front lies in the shadow of its top.
      stone *= mix(1., .62, 1. - smoothstep(.03, .05 + soft, v));
      c = mix(c, stone, large);
    } else {
      float line = 0., tone = 0., show = small;
      if (own < .5) {
        // Large slabs, every other row moved by half of one.
        vec2 s = vec2(u, v - .17) / vec2(.9, .6);
        s.x += .5 * mod(floor(s.y), 2.);
        vec2 f = (.5 - abs(fract(s) - .5)) * vec2(.9, .6);
        line = 1. - smoothstep(.006, .006 + 2. * soft, min(f.x, f.y));
        tone = hash12(floor(s) + 2.) - .5;
      } else if (own < 1.5) {
        // Small stones, and a row of slabs for those who push something.
        bool slab = abs(v - 1.3) < .3;
        vec2 z = slab ? vec2(.6, .6) : vec2(.13, .13);
        vec2 s = vec2(u, slab ? v - 1. : v) / z;
        s.x += slab ? 0. : .5 * mod(floor(s.y), 2.);
        vec2 f = (.5 - abs(fract(s) - .5)) * z;
        line = 1. - smoothstep(.006, .01 + 2. * soft, min(f.x, f.y));
        tone = (hash12(floor(s) + 2.) - .5) * (slab ? .6 : 1.4);
        show = slab ? small : tiny;
      } else if (own < 2.5) {
        // Panels with grass in some joints.
        vec2 f = vec2(joint(u, 1.5), joint(v - .17, 1.22));
        line = 1. - smoothstep(.01, .01 + 2. * soft, min(f.x, f.y));
        tone = (hash12(floor(vec2(u / 1.5, v / 1.22)) + 6.) - .5) * .7;
        c = mix(c, vec3(.2, .29, .09) * uGrass, line * small * smoothstep(.5, .7, vnoise(p * 1.1 + 5.)));
        line *= .7;
      } else if (own < 3.5) {
        // Poured in one piece, cut every three metres, with cracks and stains.
        line = 1. - smoothstep(.01, .01 + 2. * soft, joint(u, 3.));
        float web = abs(vnoise(p * .8) - .5);
        line = max(line, (1. - smoothstep(0., .015 + soft, web)) * step(.55, vnoise(p * .12 + 50.)) * .8);
        tone = vnoise(p * .5 + 8.) - .5;
        show = max(show, large * .5);
      } else {
        // Bricks on edge, across the way of the feet.
        vec2 s = vec2(u / .1, v / .21);
        s.y += .5 * mod(floor(s.x), 2.);
        vec2 f = abs(fract(s) - .5);
        line = smoothstep(.38, .48, max(f.x, f.y)) * .7;
        tone = (hash12(floor(s) + 4.) - .5) * 1.6;
        show = tiny;
      }
      c *= broad_ * (1. + .16 * tone * show) * (1. - .34 * line * show);
      c *= mix(.8, 1., smoothstep(.17, .2 + soft, v));
    }
  } else if (look == ${LOOK.cover}) {
    // Cast iron in a ring of concrete. Four patterns, all of them our own.
    float r = length(vAlong), a = atan(v, u);
    float lid = 1. - smoothstep(.355 - soft, .355 + soft, r);
    float knobs;
    if (own < .5) knobs = step(.5, fract(u / .07)) * step(.5, fract(v / .07));
    else if (own < 1.5) knobs = step(.45, fract(r / .075)) * step(.18, fract(a * 1.9099));
    else if (own < 2.5) knobs = step(.5, fract((u + v) / .09)) * step(0., u * v) + step(.5, fract((u - v) / .09)) * step(u * v, 0.);
    else knobs = step(.42, fract(a * 2.5465 + r * 3.)) * step(.11, r) + step(r, .07);
    vec3 iron = vec3(.05, .048, .05) * (1. + .75 * knobs * tiny + .35 * (1. - tiny));
    iron *= 1. - .7 * stripe(r - .335, .012, soft) * small;
    iron = mix(iron, vec3(.17, .09, .05), .35 * smoothstep(.5, .8, vnoise(p * 5.)));
    iron *= 1. - .8 * step(length(vec2(abs(u) - .2, v)), .028) * tiny;
    vec3 ring = mix(c * .82, vec3(.3, .29, .27), .6);
    c = mix(c, mix(ring, iron, lid), small * .6 + large * .4);
  } else if (look == ${LOOK.drain}) {
    // Bars across the gutter, and the dark below them.
    float e = inside(vAlong, vec2(.32, .17));
    float slot = step(.04, e) * smoothstep(.2, .3, abs(fract(u / .066) - .5));
    vec3 iron = mix(vec3(.12), vec3(.1), small);
    iron = mix(iron, vec3(.012), slot * tiny);
    iron = mix(iron, vec3(.055), (1. - tiny) * step(.04, e));
    c = mix(c, iron, small * .5 + large * .5);
  } else if (look == ${LOOK.patch}) {
    float hv = own / 40., e = inside(vAlong, vec2(w, hv)), tone = hash12(vec2(w * 91., hv * 37.));
    float grain = hash12(floor(p * 30.)) - .5;
    vec3 fresh = c * (tone > .5 ? .72 + .1 * tone : 1.22) * (1. + .16 * grain * tiny + .1 * (vnoise(p * 1.4) - .5));
    float tar = 1. - smoothstep(.03 + .03 * vnoise(p * 4.), .05 + soft, e);
    c = mix(c, mix(fresh, vec3(.035, .036, .045), tar * small), large);
  } else if (look == ${LOOK.drop}) {
    // The kerb is flush in the middle and rises to both sides. Studs warn the feet.
    float ramp = 1. - smoothstep(1., 1.5, abs(u));
    float line = min(joint(u, .5), joint(v, .433));
    vec3 slab = c * .97 * (1. - .22 * (1. - smoothstep(.004, .004 + 2. * soft, line)) * small);
    slab *= 1. - .1 * ramp * smoothstep(1.3, .0, v) * large;
    vec3 stone = vec3(.6, .58, .54) * mix(.62 + .38 * smoothstep(.03, .05 + soft, v), .8, ramp);
    slab = mix(slab, stone, 1. - smoothstep(.17 - soft, .17 + soft, v));
    vec2 f = fract(vec2(u, v) / .1) - .5;
    float stud = 1. - smoothstep(.2, .32, length(f + vec2(.06)));
    float shade = 1. - smoothstep(.2, .34, length(f - vec2(.05)));
    vec3 tile = vec3(.72, .58, .27) * (1. + (.28 * stud - .3 * shade * (1. - stud)) * tiny);
    float on = step(.24, v) * step(v, .84) * step(abs(u), 1.2);
    c = mix(c, mix(slab, tile, on), large);
  } else if (look == ${LOOK.lid}) {
    if (own < .5) {
      // A lid over cables or a water meter.
      float e = inside(vAlong, vec2(.42, .3));
      float weave = step(.5, fract((u + v) / .08)) + step(.5, fract((u - v) / .08));
      vec3 iron = vec3(.2, .195, .185) * (.9 + .16 * weave * tiny);
      iron *= 1. - .6 * stripe(e - .035, .01, soft) * small;
      iron *= 1. - .5 * stripe(u, .006, soft) * small;
      c = mix(c, iron, large * .85);
    } else {
      // The paved end of a green strip, with a kerb around it.
      float e = inside(vAlong, vec2(w, .32));
      float rim = 1. - smoothstep(.1 - soft, .1 + soft, e);
      c = mix(c * (1. - .3 * (1. - smoothstep(.005, .005 + 2. * soft, joint(u, .2))) * small), vec3(.68, .66, .61), rim * large);
    }
  } else if (look == ${LOOK.duct}) {
    c *= 1. - .55 * stripe(joint(u, 1.), .012, soft) * small;
    c *= (.9 + .2 * hash12(vec2(floor(u), 2.)) * small) * mix(.66, 1., smoothstep(.0, .05, w - abs(v)));
    c *= 1. - .6 * step(length(vec2(joint(u + .5, 1.), v)), .03) * tiny;
  } else if (look == ${LOOK.sleeper}) {
    // Old wood, and what holds the rails: a plate with four screws.
    float grain = vnoise(vec2(u * 34., v * 2.6) + p * .37);
    c *= 1. + (grain - .5) * .5 * small;
    c *= .82 + .36 * hash12(floor(vec2(p.x * .7, p.y * .7)));
    c *= 1. - .3 * smoothstep(1.1, 1.25, abs(v)) * small;
    float o = abs(abs(v) - .75);
    float plate = (1. - smoothstep(.27 - soft, .27 + soft, o)) * (1. - smoothstep(.125 - soft, .125 + soft, abs(u)));
    vec3 iron = vec3(.19, .115, .08) * (.85 + .3 * vnoise(p * 9.));
    float screw = 1. - smoothstep(.028, .028 + soft, length(vec2(abs(u) - .07, o - .215)));
    iron = mix(iron * (1. - .4 * (1. - smoothstep(.028, .05 + soft, length(vec2(abs(u) - .07, o - .215))))), vec3(.4, .36, .32), screw);
    c = mix(c, iron, plate * small);
  } else if (look == ${LOOK.weeds}) {
    // Seeds find the stones where hardly a train runs.
    float edge = 1. - smoothstep(.55 * w, w, abs(v));
    float n = vnoise(p * 1.9) * .6 + vnoise(p * 5.3 + 3.) * .4;
    float tuft = smoothstep(.42, .62, n) * edge;
    vec3 leaf = mix(vec3(.2, .3, .09), vec3(.42, .39, .16), vnoise(p * .7 + 30.)) * uGrass;
    c = mix(c, leaf * (.75 + .5 * vnoise(p * 9.)), tuft * .85 * large);
    c = mix(c, vec3(.8, .68, .22), step(.965, hash12(floor(p * 7.))) * tuft * tiny);
  } else if (look == ${LOOK.mark}) {
    // Paint wears off in spots, down to the stones of the road.
    float n = vnoise(p * 2.3) * .45 + vnoise(p * 8.) * .35 + vnoise(p * .35 + 12.) * .2;
    float gone = 1. - smoothstep(w * .72 - .08, w * .72 + .1, n);
    c = mix(c * (.93 + .07 * n), vec3(.13, .135, .155), gone * .8 * large);
  } else if (look == ${LOOK.boards}) {
    // Rubber panels between the rails.
    float e = min(joint(u, .6), joint(v, 1.8));
    c *= (.92 + .16 * hash12(floor(vec2(u / .6, v / 1.8)) + 5.)) * (1. - .5 * stripe(e, .012, soft) * small);
    c *= 1. - .16 * step(.5, fract(v / .12)) * tiny;
  } else if (look == ${LOOK.pit}) {
    float e = inside(vAlong, vec2(w));
    c *= .78 + .4 * vnoise(p * 6.) * small + .1 * broad;
    c = mix(c, vec3(.24, .33, .1) * uGrass, smoothstep(.55, .7, vnoise(p * 3.3 + 2.)) * .7 * small);
    c = mix(c, vec3(.56, .54, .5) * (1. - .4 * stripe(joint(u + v, .62), .008, soft) * small), 1. - smoothstep(.09 - soft, .09 + soft, e));
  }
}
`;
