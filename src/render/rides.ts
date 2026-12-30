/**
 * Parts of a model that move on their own: the rim of a big wheel and the cabins that hang on it, the table of a
 * carousel, a ship on its swing, seats that climb a tower. A model says which part a vertex belongs to, and the shader
 * moves it. So a ride is one thing like any other: the hole can take it, and it goes on turning on its way down.
 *
 * There is one set of angles for all of them, those of the park nearby. See `sim/funfair.ts`. The people in the stands,
 * the lamps and the digits of a stadium are parts as well, see `sim/stadium.ts`.
 */
import { Vector2, Vector4 } from 'three';
import { CABINS, HANG, HUB, RIM } from '../sim/plan/funfair';
import { SECTOR } from '../sim/plan/stadium';
import { ROUND } from '../sim/plan/oddities';
import { RIDES } from './underside';

/**
 * Which part a vertex belongs to. It shares its byte with the kind of glow, which needs the lower three bits, and
 * with the kits of vehicles: seven of them come first, see `KIT` in geometry.ts. So there is room for 23 parts.
 */
export const PART = { wheel: 1, cabins: 2, loose: 3, dangling: 4, table: 5, ship: 6, lift: 7, crowd: 8, lamps: 9, digits: 10, ball: 11 } as const;

/** How high the axle of the ship is. */
export const PIVOT = 7.8;

/** How people sit in a sector of the stands: rows and seats, how far apart, and where the first row is. */
export const CROWD = { rows: 7, seats: 17, wide: 0.9, deep: 1.05, low: 0.8, step: 0.85, front: 3.22 } as const;
/** The board of a stadium: metres between two digits, how high their middle is, and half of their height. */
export const BOARD = { apart: 2.7, middle: 5.1, half: 0.95 } as const;

export const rideUniforms = {
  /** Turn of the wheel, of the carousel and of the ship, and metres that the seats have climbed. */
  uRide: { value: new Vector4() },
  /** Turn of a wheel that has come loose. */
  uRoll: { value: 0 },
  /** The stands: share of the people who are still there, how much they cheer, seconds, and how far round the wave has come. */
  uCrowd: { value: new Vector4(1, 0, 0, 0) },
  /** The middle of the pitch, whether the lamps are on, and how high the wave is. */
  uPitch: { value: new Vector4(0, 0, 1, 0) },
  /** The middle of the pitch again, and the direction of its long side, as long as its lamps are strong: 0 by day. */
  uFlood: { value: new Vector4() },
  /** Half of what the lamps light up, along it and across. */
  uSpread: { value: new Vector2(32, 17.4) },
  /** What the three digits of the board show, one bit for each of their strokes. */
  uBoard: { value: new Vector4() },
  /** Turn of a ball of wool that rolls away, see `sim/oddities.ts`. */
  uBall: { value: 0 },
};

/**
 * The strokes of a digit, one bit for each: 1 below, 2 in the middle, 4 above, then 8 and 16 for the lower two at the
 * sides, left and right, and 32 and 64 for the upper two.
 */
export const DIGITS = [125, 80, 79, 87, 114, 55, 63, 84, 127, 119] as const;
rideUniforms.uBoard.value.set(DIGITS[0], DIGITS[0], DIGITS[0], 0);

const f = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));

/**
 * How much the lamps of a stadium light up a place: everything between the stands and the first rows, grass and people
 * alike, and nothing outside. For pixel shaders, which multiply their colour with 1 + FLOODED times this.
 */
export const FLOOD = /* glsl */ `
#define FLOODED vec3(2.5, 2.15, 1.55)
uniform vec4 uFlood;
uniform vec2 uSpread;
float floodAt(vec2 p){
  float strong = length(uFlood.zw), lit = 0.;
  if (strong > .01) {
    vec2 to = uFlood.zw / strong, q = p - uFlood.xy;
    vec2 out2 = max(abs(vec2(dot(q, to), dot(q, vec2(-to.y, to.x)))) - uSpread, 0.);
    lit = strong * smoothstep(${f(SECTOR[1] + 2)}, 1., length(out2));
  }
  return lit;
}
`;

/** Vertex shader, before main. Needs `aFx`. `p` is a place in the model, `n` a direction there. What does not move has a part below 1. */
export const RIDE_HEAD = /* glsl */ `
uniform vec4 uRide;
uniform float uRoll;
uniform vec4 uCrowd;
uniform vec4 uPitch;
uniform vec4 uBoard;
uniform float uBall;
int ridePart(){ return int(floor((aFx.y + .5) / 8.)) - ${RIDES}; }
vec2 rideTurn(vec2 v, float a){ return vec2(cos(a) * v.x - sin(a) * v.y, sin(a) * v.x + cos(a) * v.y); }
vec3 rideNormal(vec3 n){
  int part = ridePart();
  if (part == 1 || part == 3) n.xy = rideTurn(n.xy, part == 1 ? uRide.x : uRoll);
  if (part == 5) n.xz = rideTurn(n.xz, uRide.y);
  if (part == 6 || part == 11) n.yz = rideTurn(n.yz, part == 6 ? uRide.z : uBall);
  return n;
}
// How high a corner of somebody in the stands is: they bob, jump, get up for the wave, or have left.
// Who leaves early has nothing to do with the colours they wear.
float fanAt(vec3 p){
  float seat = floor(p.x * ${f(1 / CROWD.wide)} + .5), row = floor((${f(CROWD.front)} - .1 - p.z) * ${f(1 / CROWD.deep)} + .5);
  float own = fract(seat * .7548777 + row * .5698403 + .5), base = ${f(CROWD.low)} + ${f(CROWD.step)} * row;
  float up = abs(sin(uCrowd.z * (4.6 + own) + own * 6.2832)) * (.05 + .42 * uCrowd.y * step(own, .25 + uCrowd.y));
  #ifdef USE_INSTANCING
    if (uPitch.w > 0.) {
      vec2 at = (instanceMatrix * vec4(p, 1.)).xz - uPitch.xy;
      float behind = fract(uCrowd.w - atan(at.y, at.x) * .1591549 - .5);
      up += .5 * uPitch.w * smoothstep(0., .04, behind) * (1. - smoothstep(.07, .13, behind));
    }
  #endif
  float early = fract(seat * .4142136 + row * .7320508);
  float gone = clamp((early - uCrowd.x) * 12. + 1., 0., 1.) * step(uCrowd.x, .999);
  return max(p.y + up * (1. - gone) - 1.7 * gone, base - .25);
}
// Strokes that are not lit are inside of the board. Each side has its own, and both read from left to right.
float digitOff(vec3 p){
  float side = p.z < 0. ? -1. : 1., x = p.x * side, place = floor(x * ${f(1 / BOARD.apart)} + .5);
  float u = x - place * ${f(BOARD.apart)}, v = p.y - ${f(BOARD.middle)};
  float stroke = abs(u) < .41 ? floor(v * ${f(1 / BOARD.half)} + 1.5) : 3. + (u > 0. ? 1. : 0.) + (v > 0. ? 2. : 0.);
  float mask = place < -.5 ? uBoard.x : place < .5 ? uBoard.y : uBoard.z;
  bool lit = ((int(mask + .5) >> int(stroke + .5)) & 1) == 1;
  return lit ? 0. : side * .2;
}
vec3 ridePlace(vec3 p){
  int part = ridePart();
  if (part > 0 && part < 5) {
    float turn = part > 2 ? uRoll : uRide.x;
    vec2 hub = vec2(0., part > 2 ? ${f(RIM)} : ${f(HUB)}), v = p.xy - hub;
    if (part == 1 || part == 3) v = rideTurn(v, turn);
    else {
      // A cabin goes along with the place where it hangs, but stays upright.
      float at = floor(atan(v.y + .7, v.x) * ${f(CABINS / (Math.PI * 2))} + .5) * ${f((Math.PI * 2) / CABINS)};
      vec2 pin = vec2(cos(at), sin(at)) * ${f(HANG)};
      v += rideTurn(pin, turn) - pin;
    }
    p.xy = v + hub;
  }
  if (part == 5) p.xz = rideTurn(p.xz, uRide.y);
  if (part == 6) p.yz = rideTurn(p.yz - vec2(${f(PIVOT)}, 0.), uRide.z) + vec2(${f(PIVOT)}, 0.);
  if (part == 7) p.y += uRide.w;
  if (part == 8) p.y = fanAt(p);
  if (part == 9) p.z -= .3 * (1. - uPitch.z);
  if (part == 10) p.z -= digitOff(p);
  if (part == 11) p.yz = rideTurn(p.yz - vec2(${f(ROUND)}, 0.), uBall) + vec2(${f(ROUND)}, 0.);
  return p;
}
`;
