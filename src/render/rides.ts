/**
 * Parts of a model that move on their own: the rim of a big wheel and the cabins that hang on it, the table of a
 * carousel, a ship on its swing, seats that climb a tower. A model says which part a vertex belongs to, and the shader
 * moves it. So a ride is one thing like any other: the hole can take it, and it goes on turning on its way down.
 *
 * There is one set of angles for all of them, those of the park nearby. See `sim/funfair.ts`.
 */
import { Vector4 } from 'three';
import { CABINS, HANG, HUB, RIM } from '../sim/plan/funfair';
import { ROUND } from '../sim/plan/oddities';
import { RIDES } from './underside';

/**
 * Which part a vertex belongs to. It shares its byte with the kind of glow, which needs the lower three bits, and
 * with the kits of vehicles: seven of them come first, see `KIT` in geometry.ts. So there is room for 23 parts.
 */
export const PART = { wheel: 1, cabins: 2, loose: 3, dangling: 4, table: 5, ship: 6, lift: 7, ball: 8 } as const;

/** How high the axle of the ship is. */
export const PIVOT = 7.8;

export const rideUniforms = {
  /** Turn of the wheel, of the carousel and of the ship, and metres that the seats have climbed. */
  uRide: { value: new Vector4() },
  /** Turn of a wheel that has come loose. */
  uRoll: { value: 0 },
  /** Turn of a ball of wool that rolls away, see `sim/oddities.ts`. */
  uBall: { value: 0 },
};

const f = (n: number): string => (Number.isInteger(n) ? `${n}.` : String(n));

/** Vertex shader, before main. Needs `aFx`. `p` is a place in the model, `n` a direction there. What does not move has a part below 1. */
export const RIDE_HEAD = /* glsl */ `
uniform vec4 uRide;
uniform float uRoll;
uniform float uBall;
int ridePart(){ return int(floor((aFx.y + .5) / 8.)) - ${RIDES}; }
vec2 rideTurn(vec2 v, float a){ return vec2(cos(a) * v.x - sin(a) * v.y, sin(a) * v.x + cos(a) * v.y); }
vec3 rideNormal(vec3 n){
  int part = ridePart();
  if (part == 1 || part == 3) n.xy = rideTurn(n.xy, part == 1 ? uRide.x : uRoll);
  if (part == 5) n.xz = rideTurn(n.xz, uRide.y);
  if (part == 6 || part == 8) n.yz = rideTurn(n.yz, part == 6 ? uRide.z : uBall);
  return n;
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
  if (part == 8) p.yz = rideTurn(p.yz - vec2(${f(ROUND)}, 0.), uBall) + vec2(${f(ROUND)}, 0.);
  return p;
}
`;
