/**
 * How people move. Every movement is a function from a time between 0 and 1 to a pose, and a pose
 * is a handful of numbers: where the hips are, where the feet stand, what the hands reach for.
 * Knees and elbows follow from that. All movements are sampled once into one table that the
 * graphics card reads, see figures.ts, so that nothing has to be calculated here while playing.
 *
 * Metres, for somebody 1.8 m tall who stands at the origin and looks along +z. Left is +x.
 */
import { TAU, clamp, lerp, mod, smoothstep } from '../core/math';
import { CLIMB as CLIMB_TIME, FALL as FALL_TIME, RISE as RISE_TIME, TRIP } from '../sim/folk';

export type Vec = readonly [number, number, number];
/** Quaternion: x, y, z, w. */
export type Turn = readonly [number, number, number, number];

/**
 * Everything that moves on its own. From `head` on they hang on the chest and are stored relative
 * to it. `front` and `back` carry the hem of skirts and coats, `holdL` and `holdR` what is in the hands.
 */
export const BONE = { hips: 0, chest: 1, thighL: 2, shinL: 3, footL: 4, thighR: 5, shinR: 6, footR: 7, front: 8, back: 9, head: 10, armL: 11, foreL: 12, armR: 13, foreR: 14, holdL: 15, holdR: 16 } as const;
export const BONES = 17;
export const UPPER = BONE.head;

/** Lengths of the body. The arm ends in the middle of the hand, the shin at the ankle. */
export const BODY = { hip: 0.086, thigh: 0.4, shin: 0.37, ankle: 0.08, waist: 0.07, shoulder: 0.205, collar: 0.42, upper: 0.26, fore: 0.29, neck: 0.5, heel: 0.07, ball: 0.12 } as const;
const LEG = BODY.thigh + BODY.shin;
/** Height of the hips of somebody who stands. */
const HIPS = LEG + BODY.ankle - 0.008;

// Turns

export function mul(a: Turn, b: Turn): Turn {
  return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
}

export function rotate(q: Turn, v: Vec): Vec {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}

const undo = (q: Turn): Turn => [-q[0], -q[1], -q[2], q[3]];
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: Vec, k: number): Vec => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** Roll to the side first, then pitch (positive nods forward), then yaw (positive turns left). */
export function euler(pitch: number, yaw = 0, roll = 0): Turn {
  const x: Turn = [Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2)];
  const y: Turn = [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)];
  const z: Turn = [0, 0, Math.sin(roll / 2), Math.cos(roll / 2)];
  return mul(y, mul(x, z));
}

/** The turn that brings -y to `down` and z as close as possible to `ahead`. */
function limb(down: Vec, ahead: Vec): Turn {
  const y = scale(down, -1);
  const x = unit(cross(y, ahead));
  const z = cross(x, y);
  const t = x[0] + y[1] + z[2];
  if (t > 0) {
    const s = Math.sqrt(t + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

// Poses

/**
 * One moment of one person. The hips and feet are placed on the ground, everything else is
 * relative to the chest.
 */
export interface Pose {
  /** x, y, z, pitch, yaw, roll. */
  hips: number[];
  /** Pitch, yaw, roll, on top of the hips. */
  chest: number[];
  /** Pitch, yaw, roll, on top of the chest. */
  head: number[];
  /** Ankle x, y, z, how far the toes point up, and how far out. */
  footL: number[];
  footR: number[];
  /** How far the knees fall outwards. */
  knees: number[];
  /** Middle of the hand x, y, z, and the direction that the elbow points to. */
  armL: number[];
  armR: number[];
  /** Pitch, yaw, roll of what is in the hand. */
  holdL: number[];
  holdR: number[];
  /** For gestures laid over another movement: how much of head, left and right arm they take over. */
  take: number[];
}

const PARTS = ['hips', 'chest', 'head', 'footL', 'footR', 'knees', 'armL', 'armR', 'holdL', 'holdR', 'take'] as const;

/** Arm from angles: how far forward and out from hanging down, and how far the elbow bends. */
function swing(side: number, forward: number, out: number, elbow: number): number[] {
  const c = Math.cos(forward);
  const s = Math.sin(forward);
  const dir: Vec = [side * Math.sin(out) * c, -Math.cos(out) * c, s];
  const ahead: Vec = [-side * Math.sin(out) * s, Math.cos(out) * s, c];
  const fore = add(scale(dir, Math.cos(elbow)), scale(ahead, Math.sin(elbow)));
  const hand = add(add([side * BODY.shoulder, BODY.collar, 0], scale(dir, BODY.upper)), scale(fore, BODY.fore));
  return [...hand, ...scale(ahead, -1)];
}

/** Hand at a place in front of the chest, elbow down and out unless told otherwise. */
const reach = (x: number, y: number, z: number, px = Math.sign(x) * 0.6, py = -1, pz = -0.4): number[] => [x, y, z, px, py, pz];

function stand(): Pose {
  return {
    hips: [0, HIPS, 0, 0, 0, 0],
    chest: [0, 0, 0],
    head: [0, 0, 0],
    footL: [0.105, BODY.ankle, 0.01, 0, 0.18],
    footR: [-0.105, BODY.ankle, -0.01, 0, -0.18],
    knees: [0.1, 0.1],
    armL: swing(1, 0, 0.13, 0.22),
    armR: swing(-1, 0, 0.13, 0.22),
    holdL: [0, 0, 0],
    holdR: [0, 0, 0],
    take: [1, 1, 1],
  };
}

function pose(edit: Partial<Pose>): Pose {
  return { ...stand(), ...edit };
}

/** Smooth course through poses at given times. */
function through(keys: readonly (readonly [number, Pose])[], t: number): Pose {
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1]![0] <= t) i++;
  const [t1, b] = keys[i]!;
  const [t2, c] = keys[i + 1]!;
  const [t0, a] = keys[i - 1] ?? [t1 - (t2 - t1), b];
  const [t3, d] = keys[i + 2] ?? [t2 + (t2 - t1), c];
  const u = clamp((t - t1) / (t2 - t1), 0, 1);
  const out = stand();
  for (const part of PARTS) {
    out[part] = b[part].map((q, k) => {
      const r = c[part][k]!;
      // Never beyond the poses on both sides, or feet would sink into the ground.
      const slope = (p0: number, p1: number, p2: number, d0: number, d1: number): number => ((p1 - p0) * (p2 - p1) <= 0 ? 0 : (p2 - p0) / (d0 + d1));
      const m1 = slope(a[part][k]!, q, r, t1 - t0, t2 - t1) * (t2 - t1);
      const m2 = slope(q, r, d[part][k]!, t2 - t1, t3 - t2) * (t2 - t1);
      const u2 = u * u;
      const u3 = u2 * u;
      return (2 * u3 - 3 * u2 + 1) * q + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * r + (u3 - u2) * m2;
    });
  }
  return out;
}

interface Bone {
  q: Turn;
  p: Vec;
}

const chestOf = (p: Pose): Bone => {
  const q = euler(p.hips[3]!, p.hips[4]!, p.hips[5]!);
  return { q: mul(q, euler(p.chest[0]!, p.chest[1]!, p.chest[2]!)), p: add([p.hips[0]!, p.hips[1]!, p.hips[2]!], rotate(q, [0, BODY.waist, 0])) };
};

/** A place in the street, seen from the chest. */
function inside(p: Pose, at: Vec): Vec {
  const c = chestOf(p);
  return rotate(undo(c.q), sub(at, c.p));
}

/** Pitch and roll that let something hang or point along a direction, given in the street. */
function along(p: Pose, dir: Vec): number[] {
  const d = unit(rotate(undo(chestOf(p).q), dir));
  return [Math.atan2(-d[2], -d[1]), 0, Math.asin(clamp(d[0], -1, 1))];
}

/** Two bones from a joint to a place. Returns both turns, the joint in between and the end. */
function bend(from: Vec, to: Vec, l1: number, l2: number, pole: Vec, knee: boolean): { a: Turn; b: Turn; mid: Vec; end: Vec } {
  const way = sub(to, from);
  const far = Math.hypot(way[0], way[1], way[2]);
  const d = clamp(far, Math.abs(l1 - l2) + 0.02, (l1 + l2) * 0.9995);
  const dir = unit(way);
  const side = unit(sub(pole, scale(dir, dot(pole, dir))));
  const cos = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d);
  const mid = add(from, add(scale(dir, cos * l1), scale(side, Math.sqrt(Math.max(0, 1 - cos * cos)) * l1)));
  const end = add(from, scale(dir, d));
  // The front of a leg is where the knee points, the front of an arm is where the elbow does not.
  const ahead = knee ? side : scale(side, -1);
  return { a: limb(unit(sub(mid, from)), ahead), b: limb(unit(sub(end, mid)), ahead), mid, end };
}

/** All bones of a pose: from the head on relative to the chest. */
export function bones(p: Pose): Bone[] {
  const out: Bone[] = [];
  const hq = euler(p.hips[3]!, p.hips[4]!, p.hips[5]!);
  const hp: Vec = [p.hips[0]!, p.hips[1]!, p.hips[2]!];
  out[BONE.hips] = { q: hq, p: hp };
  out[BONE.chest] = chestOf(p);
  const flat = undo(hq);
  /** How far forward each leg reaches, as the hem of a skirt feels it. */
  const swung: number[] = [];
  let high = 0;
  for (const [side, foot, thigh] of [
    [1, p.footL, BONE.thighL],
    [-1, p.footR, BONE.thighR],
  ] as const) {
    const joint = add(hp, rotate(hq, [side * BODY.hip, 0, 0]));
    const out_ = foot[4]! * 0.6 + side * p.knees[side > 0 ? 0 : 1]!;
    const pole = rotate(hq, [Math.sin(out_), 0, Math.cos(out_)]);
    const leg = bend(joint, [foot[0]!, foot[1]!, foot[2]!], BODY.thigh, BODY.shin, pole, true);
    out[thigh] = { q: leg.a, p: joint };
    out[thigh + 1] = { q: leg.b, p: leg.mid };
    out[thigh + 2] = { q: euler(-foot[3]!, foot[4]!), p: leg.end };
    const k = rotate(flat, sub(leg.mid, joint));
    const a = rotate(flat, sub(leg.end, joint));
    swung.push(Math.atan2(k[2], -k[1]), Math.atan2(a[2], Math.max(0.05, -a[1])));
    // Legs in the air take the hem with them, or they would come out through it.
    if (a[1] > 0) high = Math.max(high, Math.atan2(a[2], -a[1]));
  }
  // A sitting lap is level: the feet have no say in it.
  const [kl, al, kr, ar] = swung as [number, number, number, number];
  const fore = Math.max(kl, kr, high);
  const aft = Math.min(kl, kr, (al + kl) / 2, (ar + kr) / 2);
  // Cloth on a lap lies flat on it instead of standing up in front.
  out[BONE.front] = { q: mul(hq, euler(-fore + 0.17 * smoothstep(0.7, 1.4, fore))), p: hp };
  out[BONE.back] = { q: mul(hq, euler(-Math.min(aft, 1.35))), p: hp };

  out[BONE.head] = { q: euler(p.head[0]!, p.head[1]!, p.head[2]!), p: [0, BODY.neck, 0] };
  for (const [side, arm, hold, at, held] of [
    [1, p.armL, p.holdL, BONE.armL, BONE.holdL],
    [-1, p.armR, p.holdR, BONE.armR, BONE.holdR],
  ] as const) {
    const joint: Vec = [side * BODY.shoulder, BODY.collar, 0];
    const a = bend(joint, [arm[0]!, arm[1]!, arm[2]!], BODY.upper, BODY.fore, [arm[3]!, arm[4]!, arm[5]!], false);
    out[at] = { q: a.a, p: joint };
    out[at + 1] = { q: a.b, p: a.mid };
    out[held] = { q: euler(hold[0]!, hold[1]!, hold[2]!), p: a.end };
  }
  return out;
}

// Walking and running

interface Gait {
  /** Metres per cycle, which is two steps, and the share of it that a foot spends on the ground. */
  stride: number;
  duty: number;
  /** Share of the way on the ground in front of the hips. */
  ahead: number;
  /** How high a foot is lifted, and how much more the heel kicks up behind. */
  lift: number;
  kick: number;
  /** Toes up when the heel lands, heel up when the toes leave. */
  heel: number;
  push: number;
  /** How much lower than standing, how much up and down, and how far from side to side. */
  drop: number;
  bob: number;
  sway: number;
  lean: number;
  /** Swing of the arms, how far they reach forward in the middle, bend of the elbows, distance from the body. */
  arm: number;
  fore: number;
  elbow: number;
  out: number;
  /** Turning of hips and shoulders against each other. */
  twist: number;
  /** Half the distance between the feet, and how far the toes point out. */
  width: number;
  toes: number;
}

const WALK: Gait = { stride: 1.36, duty: 0.61, ahead: 0.43, lift: 0.035, kick: 0.05, heel: 0.36, push: 0.85, drop: 0.012, bob: 0.02, sway: 0.028, lean: 0.045, arm: 0.5, fore: 0.05, elbow: 0.32, out: 0.12, twist: 0.13, width: 0.075, toes: 0.12 };

const GAITS = {
  walk: WALK,
  stroll: { ...WALK, stride: 1.12, duty: 0.63, lean: 0.0, arm: 0.34, elbow: 0.24, sway: 0.036, push: 0.7, toes: 0.2, twist: 0.1 },
  brisk: { ...WALK, stride: 1.56, duty: 0.58, lean: 0.1, arm: 0.66, elbow: 0.75, bob: 0.024, twist: 0.18, heel: 0.42, push: 0.95, width: 0.06 },
  shuffle: { ...WALK, stride: 0.74, duty: 0.68, lift: 0.015, kick: 0.01, heel: 0.12, push: 0.35, drop: 0.045, lean: 0.27, arm: 0.2, fore: 0.18, elbow: 0.55, sway: 0.04, twist: 0.06, width: 0.095, toes: 0.25 },
  laden: { ...WALK, stride: 1.05, duty: 0.65, drop: 0.035, lean: 0.13, arm: 0.16, elbow: 0.1, sway: 0.05, out: 0.2, width: 0.1, twist: 0.07 },
  skip: { ...WALK, stride: 1.5, duty: 0.52, lift: 0.09, kick: 0.08, bob: 0.05, arm: 0.85, elbow: 0.5, out: 0.25, lean: 0.03, twist: 0.2, heel: 0.2 },
  jog: { ...WALK, stride: 2.15, duty: 0.38, ahead: 0.36, lift: 0.08, kick: 0.24, heel: 0.12, push: 0.9, drop: 0.05, bob: 0.035, sway: 0.012, lean: 0.17, arm: 0.72, fore: 0.05, elbow: 1.55, out: 0.2, twist: 0.2, width: 0.05, toes: 0.04 },
  flee: { ...WALK, stride: 2.75, duty: 0.32, ahead: 0.38, lift: 0.12, kick: 0.34, heel: 0.05, push: 1.0, drop: 0.06, bob: 0.05, sway: 0.015, lean: 0.3, arm: 1.05, fore: 0.1, elbow: 1.35, out: 0.35, twist: 0.3, width: 0.06, toes: 0.05 },
  back: { ...WALK, stride: 0.72, duty: 0.6, ahead: 0.5, lift: 0.07, kick: 0, heel: 0, push: 0.45, drop: 0.05, bob: 0.01, lean: -0.1, arm: 0.1, elbow: 0.9, twist: 0.05, width: 0.11 },
} as const satisfies Record<string, Gait>;

/** Where the ankle is when the foot stands on heel or ball with the toes up by an angle. */
function ankle(toe: number, z: number): [number, number] {
  const c = Math.cos(toe);
  const s = Math.sin(toe);
  const pivot = toe > 0 ? -BODY.heel : BODY.ball;
  return [s * -pivot + c * BODY.ankle, z + pivot - c * pivot - s * BODY.ankle];
}

/** One foot: height, place along the way, toes. `q` is 0 when it lands. */
function step(g: Gait, q: number): [number, number, number] {
  const front = g.stride * g.duty * g.ahead;
  const back = front - g.stride * g.duty;
  if (q < g.duty) {
    const u = q / g.duty;
    const toe = u < 0.2 ? g.heel * (1 - u / 0.2) : u > 0.55 ? -g.push * ((u - 0.55) / 0.45) ** 1.6 : 0;
    return [...ankle(toe, front - g.stride * q), toe];
  }
  const u = (q - g.duty) / (1 - g.duty);
  // Leaves and lands with the speed of the ground.
  const m = -g.stride * (1 - g.duty) * 0.75;
  const z = (2 * u ** 3 - 3 * u * u + 1) * back + (u ** 3 - 2 * u * u + u) * m + (3 * u * u - 2 * u ** 3) * front + (u ** 3 - u * u) * m;
  const toe = lerp(-g.push, g.heel, smoothstep(0.05, 0.85, u));
  const [y, at] = ankle(toe, z);
  return [y + g.lift * Math.sin(Math.PI * u) ** 0.85 + g.kick * Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 2, at, toe];
}

/** `t` runs once per cycle: the left foot lands at 0, the right one at a half. */
function walk(g: Gait, t: number): Pose {
  const side = (at: number): [number, number, number] => step(g, mod(at, 1));
  const run = g.duty < 0.5;
  // High on one leg while walking, high in the air while running.
  const top = run ? (g.duty + 0.5) / 2 : g.duty / 2;
  const height = (at: number): number => {
    let y = HIPS - g.drop + g.bob * (Math.cos(2 * TAU * (at - top)) - 1);
    for (const q of [mod(at, 1), mod(at + 0.5, 1)]) {
      if (q > g.duty) continue;
      const [ay, az] = step(g, q);
      y = Math.min(y, ay + Math.sqrt((LEG * 0.988) ** 2 - az * az));
    }
    return y;
  };
  // Smoothed, because the reach of the legs has corners.
  let y = 0;
  for (let k = -3; k <= 3; k++) y += height(t + k * 0.02) / 7;
  const [ly, lz, lt] = side(t);
  const [ry, rz, rt] = side(t + 0.5);
  const c = Math.cos(TAU * t);
  // Weight over the foot on the ground.
  const over = Math.cos(TAU * (t - g.duty / 2));
  const l = g.fore - g.arm * c;
  const r = g.fore + g.arm * c;
  const lift = (f: number): number => g.elbow + 0.45 * Math.max(0, f) * (run ? 0.4 : 1);
  const hang = -g.lean * 0.9;
  return pose({
    hips: [g.sway * over, y, 0, g.lean * 0.35, -g.twist * c, -0.05 * over * (g.sway / 0.028)],
    chest: [g.lean * 0.65 + 0.02 * Math.cos(2 * TAU * t), g.twist * 1.9 * c, 0.07 * over * (g.sway / 0.028)],
    head: [-g.lean * 0.75, -g.twist * 0.85 * c, -0.02 * over],
    footL: [g.width, ly, lz, lt, g.toes],
    footR: [-g.width, ry, rz, rt, -g.toes],
    knees: [0, 0],
    armL: swing(1, l, g.out, lift(l)),
    armR: swing(-1, r, g.out, lift(r)),
    holdL: [hang - l * 0.35, 0, 0],
    holdR: [hang - r * 0.35, 0, 0],
  });
}

// Everything else

const wave = (t: number, n = 1, shift = 0): number => Math.sin(TAU * (t * n + shift));
/** 0, then 1 between two times, then 0 again. */
const hold = (t: number, a: number, b: number, soft = 0.07): number => smoothstep(a - soft, a + soft, t) * (1 - smoothstep(b - soft, b + soft, t));

/** Stands, breathes and shifts the weight from one leg to the other. */
function wait(t: number, wide = 0.035): Pose {
  const k = clamp(wave(t) * 1.7, -1, 1);
  const breath = 0.012 * wave(t, 3);
  return pose({
    hips: [k * wide, HIPS - 0.012 - 0.01 * k * k, 0, 0, 0.05 * k, -0.075 * k],
    chest: [0.02 + breath, -0.09 * k, 0.09 * k],
    head: [0.02 * wave(t, 2, 0.3), 0.32 * wave(t, 1, 0.2) * wave(t, 2), -0.03 * k],
    footL: [0.1, BODY.ankle, 0.03, 0, 0.22],
    footR: [-0.1, BODY.ankle, -0.02, 0, -0.26],
    knees: [0.12, 0.12],
    armL: swing(1, 0.05 + 0.04 * wave(t, 1, 0.3), 0.14, 0.28),
    armR: swing(-1, 0.03 - 0.04 * wave(t, 1, 0.1), 0.14, 0.26),
  });
}

/** On a bench or a chair, half a metre up. */
function sit(t: number, seat = 0.5): Pose {
  const k = wave(t);
  return pose({
    hips: [0, seat + 0.1, 0, -0.1, 0.03 * k, 0],
    chest: [0.12 + 0.015 * wave(t, 3), -0.05 * k, 0.02 * k],
    head: [0.02, 0.4 * wave(t, 1, 0.1) * wave(t, 2), 0],
    footL: [0.12, BODY.ankle, 0.44 + 0.0 * k, 0, 0.15],
    footR: [-0.12, BODY.ankle, 0.36, 0, -0.15],
    knees: [0.12, 0.12],
    armL: reach(0.15, 0.03, 0.33, 0.9, -0.5, -0.5),
    armR: reach(-0.15, 0.03, 0.31, -0.9, -0.5, -0.5),
  });
}

/** Where somebody sits on two wheels, seen from the ground under the saddle, and how far they lean over. */
export interface Perch {
  seat: number;
  lean: number;
  /** Half the distance between the hands, their height, and how far in front they are. */
  grip: Vec;
  /** The same for the feet, and how far the toes point up. */
  foot: Vec;
  toe: number;
  knees: number;
}

export const PERCH = {
  scoot: { seat: 0.81, lean: 0.38, grip: [0.28, 1.03, 0.58], foot: [0.11, 0.46, 0.38], toe: 0, knees: 0.12 },
  motor: { seat: 0.78, lean: 0.72, grip: [0.27, 0.97, 0.68], foot: [0.23, 0.42, 0.04], toe: -0.15, knees: 0.42 },
  cruise: { seat: 0.7, lean: 0.12, grip: [0.38, 1.13, 0.48], foot: [0.25, 0.42, 0.58], toe: 0.35, knees: 0.3 },
  pillion: { seat: 0.81, lean: 0.2, grip: [0.16, 1.1, 0.28], foot: [0.22, 0.42, 0.14], toe: 0, knees: 0.42 },
  pedal: { seat: 0.93, lean: 0.36, grip: [0.27, 1.02, 0.48], foot: [0.11, 0.3, 0.15], toe: 0, knees: 0.1 },
  race: { seat: 0.93, lean: 0.85, grip: [0.2, 0.96, 0.62], foot: [0.1, 0.3, 0.16], toe: 0, knees: 0.05 },
} as const satisfies Record<string, Perch>;

/** Half the way that a pedal goes up and down, and metres for one turn of it. */
const CRANK = 0.13;
const TURN = 4.6;

/**
 * On a saddle, with both hands on the handlebar. The feet go round with the pedals, if there are any. Whoever
 * waits has one of them on the ground.
 */
function ride(t: number, s: Perch, how: 'sits' | 'turns' | 'waits'): Pose {
  const waits = how === 'waits';
  const k = wave(t);
  const p = pose({
    hips: [0, waits ? Math.min(s.seat + 0.09, 0.87) : s.seat + 0.09, waits ? Math.max(0, s.seat - 0.81) * 1.4 : 0, s.lean * 0.35, 0, 0],
    chest: [s.lean * 0.65 + 0.012 * k, 0, 0],
    head: [-s.lean * 0.88, (waits ? 0.35 : 0.1) * k, 0],
    knees: [s.knees, s.knees],
  });
  /** Above the pedal, or on what the vehicle has for it. A pedal goes over the top towards the front. */
  const foot = (side: number, a: number): number[] => {
    const [x, y, z] = s.foot;
    if (how === 'sits' || s.seat < 0.9) return [side * x, y, z, s.toe, side * 0.12];
    return [side * x, y + 0.09 + CRANK * Math.cos(a), z - 0.05 + CRANK * Math.sin(a), -0.18 + 0.16 * Math.sin(a), side * 0.05];
  };
  const a = how === 'turns' ? TAU * t : Math.PI;
  p.footL = waits ? [0.27, ...ankle(-0.45, 0.14), -0.45, 0.25] : foot(1, a);
  p.footR = foot(-1, a - Math.PI);
  const [x, y, z] = s.grip;
  p.armL = [...inside(p, [x, y, z]), 1, -0.6, -0.4];
  p.armR = [...inside(p, [-x, y, z]), -1, -0.6, -0.4];
  return p;
}

/** On the pavement, legs out, a little dazed. */
function floor(t: number): Pose {
  const k = wave(t);
  const rub = hold(t, 0.3, 0.75);
  return pose({
    hips: [0, 0.115, -0.3, -0.28, 0, 0],
    chest: [0.2, 0.05 * k, 0.05 * k],
    head: [0.1 + 0.08 * wave(t, 2), 0.22 * wave(t, 3), 0.12 * wave(t, 3, 0.25)],
    footL: [0.15, 0.085, 0.42, 1.2, 0.3],
    footR: [-0.17, 0.085, 0.34, 1.15, -0.35],
    knees: [0, 0],
    armL: reach(0.34, -0.13, -0.16, 0.6, 0.1, -0.9),
    // The hand goes up in a curve around the shoulder.
    armR: reach(lerp(-0.34, -0.2, rub) - 0.12 * Math.sin(Math.PI * rub), lerp(-0.13, 0.86, rub) + 0.03 * rub * wave(t, 9), lerp(-0.16, -0.05, rub) + 0.3 * Math.sin(Math.PI * rub), -1, 0.1, -0.7),
  });
}

/** Flat on the back. The body itself is turned by whoever threw it there. */
const FLAT = pose({
  hips: [0, HIPS, 0, 0, 0, 0],
  head: [-0.05, 0.3, 0],
  footL: [0.2, BODY.ankle + 0.02, 0.03, -0.35, 0.4],
  footR: [-0.16, BODY.ankle + 0.11, 0.12, -0.2, -0.5],
  knees: [0.4, 0.9],
  armL: swing(1, 0.1, 1.9, 0.5),
  armR: swing(-1, 0.05, 1.2, 0.9),
});

/** Arms and legs all over the place, in the air. */
function tumble(t: number): Pose {
  const f = wave(t);
  const g = wave(t, 1, 0.25);
  return pose({
    chest: [0.15 * g, 0.25 * f, 0.2 * g],
    head: [-0.25, 0.2 * f, 0],
    footL: [0.2, 0.32 + 0.14 * f, 0.22 * g, -0.4, 0.2],
    footR: [-0.2, 0.32 - 0.14 * f, -0.22 * g, -0.4, -0.2],
    knees: [0.3, 0.3],
    armL: swing(1, 1.5 * g, 1.5 + 0.7 * f, 0.6),
    armR: swing(-1, -1.5 * g, 1.5 - 0.7 * f, 0.6),
  });
}

/** Backwards onto the behind: arms like a windmill, a bump, the legs fly up, then sitting there. */
const FALL: readonly (readonly [number, Pose])[] = [
  [0, stand()],
  [0.14, pose({ hips: [0, HIPS - 0.05, -0.05, -0.2, 0, 0.05], chest: [-0.15, 0.1, 0], head: [0.2, 0, 0], footL: [0.12, 0.2, 0.2, 0.3, 0.2], armL: swing(1, 1.6, 0.9, 0.3), armR: swing(-1, -0.6, 1.2, 0.3) })],
  [0.28, pose({ hips: [0, HIPS - 0.16, -0.16, -0.4, 0, -0.05], chest: [-0.05, -0.15, 0], head: [0.3, 0, 0], footL: [0.15, 0.42, 0.36, 0.5, 0.2], footR: [-0.1, BODY.ankle + 0.03, 0.08, 0.25, -0.2], armL: swing(1, -0.8, 1.4, 0.2), armR: swing(-1, 1.9, 0.9, 0.3) })],
  [0.46, pose({ hips: [0, 0.14, -0.36, -0.6, 0, 0], chest: [0.15, 0, 0], head: [0.35, 0, 0], footL: [0.14, 0.62, 0.3, 0.7, 0.2], footR: [-0.13, 0.5, 0.33, 0.6, -0.2], knees: [0, 0], armL: swing(1, 1.3, 1.1, 0.2), armR: swing(-1, 1.5, 1.0, 0.2) })],
  [0.58, pose({ hips: [0, 0.2, -0.33, -0.75, 0, 0], chest: [0.1, 0, 0], head: [0.3, 0, 0], footL: [0.16, 0.78, 0.16, 0.5, 0.2], footR: [-0.13, 0.72, 0.2, 0.5, -0.2], knees: [0, 0], armL: swing(1, 0.8, 1.5, 0.2), armR: swing(-1, 0.9, 1.5, 0.2) })],
  [0.78, pose({ hips: [0, 0.115, -0.3, -0.35, 0, 0], chest: [0.1, 0, 0], head: [-0.1, 0, 0], footL: [0.16, 0.09, 0.4, 0.9, 0.3], footR: [-0.17, 0.14, 0.32, 0.9, -0.35], knees: [0, 0], armL: reach(0.36, -0.13, -0.12, 0.6, 0.1, -0.9), armR: reach(-0.36, -0.13, -0.12, -0.6, 0.1, -0.9) })],
  [1, floor(0)],
];

/** From the pavement onto the feet again, over one knee. */
const RISE: readonly (readonly [number, Pose])[] = [
  [0, floor(0)],
  [0.3, pose({ hips: [0, 0.2, -0.16, 0.25, 0, 0], chest: [0.4, 0, 0], head: [-0.2, 0, 0], footL: [0.14, 0.08, 0.16, 0, 0.2], footR: [-0.16, 0.08, 0.14, 0, -0.2], knees: [0.35, 0.35], armL: reach(0.26, -0.1, 0.3, 1, 0, -0.5), armR: reach(-0.34, -0.2, -0.05, -0.7, 0.1, -0.8) })],
  [0.6, pose({ hips: [0, 0.45, -0.1, 0.5, 0, 0], chest: [0.35, 0, 0], head: [-0.4, 0, 0], footL: [0.13, 0.08, 0.06, 0, 0.2], footR: [-0.13, 0.08, 0.02, 0, -0.2], knees: [0.2, 0.2], armL: reach(0.14, 0.0, 0.32, 1, -0.2, -0.4), armR: reach(-0.14, 0.0, 0.32, -1, -0.2, -0.4) })],
  [1, stand()],
];

// In the water. Its surface is DEEP metres above the origin, just below the shoulders.

/** Both arms and legs stretched out: the moment between two strokes. */
const GLIDE = pose({
  hips: [0, 1.06, -0.22, 1.1, 0, 0],
  chest: [0.02, 0, 0],
  head: [-1.0, 0, 0],
  footL: [0.09, 0.78, -0.95, -1.1, 0.1],
  footR: [-0.09, 0.78, -0.95, -1.1, -0.1],
  knees: [0.1, 0.1],
  armL: reach(0.1, 0.93, 0.0, 1, 0, 0.4),
  armR: reach(-0.1, 0.93, 0.0, -1, 0, 0.4),
});

/** A breast stroke: the arms go out and back, then the legs kick. */
const STROKE: readonly (readonly [number, Pose])[] = [
  [0, GLIDE],
  [0.28, { ...GLIDE, hips: [0, 1.1, -0.2, 0.98, 0, 0], head: [-0.95, 0, 0], armL: reach(0.52, 0.56, 0.06, 0.6, -0.4, -0.6), armR: reach(-0.52, 0.56, 0.06, -0.6, -0.4, -0.6), footL: [0.1, 0.72, -0.9, -1.0, 0.2], footR: [-0.1, 0.72, -0.9, -1.0, -0.2] }],
  [0.5, { ...GLIDE, hips: [0, 1.11, -0.2, 0.95, 0, 0], head: [-0.9, 0, 0], armL: reach(0.12, 0.4, 0.26, 1, -0.6, 0), armR: reach(-0.12, 0.4, 0.26, -1, -0.6, 0), footL: [0.17, 0.86, -0.56, -0.5, 0.5], footR: [-0.17, 0.86, -0.56, -0.5, -0.5], knees: [0.7, 0.7] }],
  [0.68, { ...GLIDE, hips: [0, 1.07, -0.22, 1.05, 0, 0], armL: reach(0.1, 0.78, 0.1, 1, -0.2, 0.3), armR: reach(-0.1, 0.78, 0.1, -1, -0.2, 0.3), footL: [0.34, 0.74, -0.82, -0.8, 0.5], footR: [-0.34, 0.74, -0.82, -0.8, -0.5], knees: [0.5, 0.5] }],
  [1, GLIDE],
];

/** Upright on one spot: the hands go to and fro just below the surface, the legs pedal. */
function tread(t: number): Pose {
  const k = wave(t);
  const c = wave(t, 1, 0.25);
  return pose({
    hips: [0, 0.83 + 0.015 * wave(t, 2), -0.04, 0.12, 0.06 * k, 0],
    chest: [0.06, -0.08 * k, 0],
    head: [-0.16, 0.12 * k, 0],
    footL: [0.17, 0.2 + 0.08 * k, 0.1 * c, -0.5, 0.3],
    footR: [-0.17, 0.2 - 0.08 * k, -0.1 * c, -0.5, -0.3],
    knees: [0.4, 0.4],
    armL: reach(0.42 + 0.09 * k, 0.3, 0.2 + 0.07 * c, 0.4, -1, -0.5),
    armR: reach(-0.42 - 0.09 * k, 0.3, 0.2 + 0.07 * c, -0.4, -1, -0.5),
  });
}

/** Hands on the edge, up on straight arms, one knee over it, and on the feet. */
const CLIMBS: readonly (readonly [number, Pose])[] = [
  [0, tread(0)],
  [0.25, pose({ hips: [0, 0.84, -0.05, 0.05, 0, 0], head: [-0.35, 0, 0], footL: [0.12, 0.2, -0.05, -0.6, 0.2], footR: [-0.12, 0.14, 0.02, -0.6, -0.2], armL: reach(0.2, 0.82, 0.3, 1, -0.3, -0.2), armR: reach(-0.2, 0.82, 0.3, -1, -0.3, -0.2) })],
  [0.55, pose({ hips: [0, 0.84, -0.12, 0.45, 0, 0.05], chest: [0.3, 0, 0], head: [-0.4, 0, 0], footL: [0.14, 0.34, 0.12, -0.2, 0.3], footR: [-0.12, 0.12, -0.2, -0.7, -0.2], knees: [0.5, 0.1], armL: reach(0.24, 0.02, 0.34, 1, 0.1, -0.5), armR: reach(-0.24, 0.02, 0.34, -1, 0.1, -0.5) })],
  [0.8, pose({ hips: [0, 0.62, -0.08, 0.5, 0, 0], chest: [0.25, 0, 0], head: [-0.4, 0, 0], footL: [0.13, 0.08, 0.16, 0, 0.2], footR: [-0.13, 0.12, -0.24, -0.5, -0.2], knees: [0.25, 0.15], armL: reach(0.2, 0.0, 0.32, 1, -0.2, -0.4), armR: reach(-0.2, 0.0, 0.32, -1, -0.2, -0.4) })],
  [1, stand()],
];

/** A foot catches on something: two quick steps with the body far ahead of them, and saved. */
function trip(t: number): Pose {
  const p = walk({ ...WALK, stride: 1.5, lift: 0.1, push: 0.6, drop: 0.05 }, t + 0.62);
  const k = Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 1.2;
  p.hips[3]! += 0.25 * k;
  p.hips[1]! -= 0.05 * k;
  p.chest[0]! += 0.5 * k;
  p.head[0]! -= 0.5 * k;
  const mix = (a: number[], b: number[]): number[] => a.map((v, i) => lerp(v, b[i]!, k));
  p.armL = mix(p.armL, swing(1, 1.5 + 0.8 * wave(t, 1.5), 0.6, 0.3));
  p.armR = mix(p.armR, swing(-1, 1.5 - 0.8 * wave(t, 1.5), 0.6, 0.3));
  return p;
}

/** The left hand on top of the handle, the right one further down, the brush on the ground. */
function sweep(t: number): Pose {
  const k = wave(t);
  const lift = Math.max(0, wave(t, 1, 0.25)) * 0.05;
  const p = wait(0.1);
  p.hips = [0.02 * k, HIPS - 0.05, 0, 0.06, 0.14 * k, 0];
  p.chest = [0.2, 0.22 * k, 0];
  p.head = [0.22, -0.2 * k, 0];
  p.footL = [0.13, BODY.ankle, 0.13, 0, 0.2];
  p.footR = [-0.13, BODY.ankle, -0.1, 0, -0.3];
  const tip: Vec = [-0.16 + 0.42 * k, lift, 0.8];
  const hand: Vec = [-0.05 + 0.12 * k, 0.84 + lift, 0.41];
  p.armR = [...inside(p, hand), -0.8, -0.5, -0.2];
  p.holdR = along(p, sub(tip, hand));
  const up = unit(sub(hand, tip));
  p.armL = [...inside(p, add(hand, scale(up, 0.27))), 1, -0.6, -0.2];
  return p;
}

/** Hoe or spade: up, and down into the ground. */
function dig(t: number): Pose {
  const k = 0.5 - 0.5 * Math.cos(TAU * (t < 0.62 ? t / 1.24 : 0.5 + (t - 0.62) / 0.76));
  const p = wait(0.1);
  p.hips = [0, HIPS - 0.09, -0.03, 0.3 - 0.12 * k, 0, 0];
  p.chest = [0.38 - 0.3 * k, 0.1, 0];
  p.head = [0.05, 0, 0];
  p.footL = [0.15, BODY.ankle, 0.18, 0, 0.2];
  p.footR = [-0.13, BODY.ankle, -0.14, 0, -0.3];
  const hand: Vec = [-0.06, lerp(0.72, 1.12, k), lerp(0.42, 0.44, k)];
  const tip: Vec = [0.02, lerp(0.03, 0.7, k), lerp(0.98, 1.2, k)];
  p.armR = [...inside(p, hand), -0.9, -0.5, -0.1];
  p.holdR = along(p, sub(tip, hand));
  p.armL = [...inside(p, add(hand, scale(unit(sub(hand, tip)), 0.28))), 1, -0.9, -0.3];
  return p;
}

/** Arms up, hips left and right. */
function dance(t: number): Pose {
  const k = wave(t);
  const b = Math.abs(wave(t));
  return pose({
    hips: [0.06 * k, HIPS - 0.09 + 0.05 * b, 0, 0, 0.25 * k, 0.12 * k],
    chest: [0, -0.4 * k, -0.18 * k],
    head: [0.1 * b, 0.2 * k, 0.15 * k],
    footL: [0.14, BODY.ankle + 0.07 * Math.max(0, -k), 0.02, -0.3 * Math.max(0, -k), 0.35],
    footR: [-0.14, BODY.ankle + 0.07 * Math.max(0, k), 0.02, -0.3 * Math.max(0, k), -0.35],
    knees: [0.25, 0.25],
    armL: swing(1, 1.9 + 0.3 * k, 0.8, 1.3 + 0.4 * k),
    armR: swing(-1, 1.9 - 0.3 * k, 0.8, 1.3 - 0.4 * k),
  });
}

/** Wheels of 0.6 m: the hands push the rims once per turn and swing back above them. */
const RIM = 0.3;
function wheel(t: number): Pose {
  const p = sit(0.1, 0.46);
  const push = t < 0.45;
  const u = push ? t / 0.45 : (t - 0.45) / 0.55;
  const a = push ? lerp(-0.75, 0.85, u) : lerp(0.85, -0.75, smoothstep(0, 1, u));
  const lean = 0.1 * Math.cos(TAU * (t - 0.4));
  p.hips = [0, 0.57, -0.06, -0.06, 0, 0];
  p.chest = [0.16 + lean, 0, 0];
  p.head = [-0.08 - lean, 0, 0];
  p.footL = [0.1, 0.2, 0.44, 0.1, 0.1];
  p.footR = [-0.1, 0.2, 0.44, 0.1, -0.1];
  const r = push ? RIM + 0.02 : RIM + 0.02 + 0.1 * Math.sin(Math.PI * u);
  const at = (x: number): Vec => inside(p, [x, RIM + Math.cos(a) * r, 0.02 + Math.sin(a) * r]);
  p.armL = [...at(0.31), 0.7, 0.1, -1];
  p.armR = [...at(-0.31), -0.7, 0.1, -1];
  return p;
}

/** Dancing in a wheelchair: arms up, shoulders and head from side to side, and a foot that keeps time. */
function jive(t: number): Pose {
  const p = wheel(0.72);
  const k = wave(t);
  const b = Math.abs(k);
  p.chest = [0.1 - 0.06 * b, -0.3 * k, -0.2 * k];
  p.head = [0.12 * b, 0.2 * k, 0.16 * k];
  p.footL = [0.1, 0.2 + 0.04 * Math.max(0, -k), 0.44, 0.1, 0.1];
  p.armL = swing(1, 1.9 + 0.3 * k, 0.8, 1.3 + 0.4 * k);
  p.armR = swing(-1, 1.9 - 0.3 * k, 0.8, 1.3 - 0.4 * k);
  return p;
}

/** Length of a walking stick from the hand to the ground. */
export const STICK = 0.86;

/** The stick goes with the left foot, on the other side of the body. */
function hobble(t: number, still = false): Pose {
  const p = still ? wait(t, 0.02) : walk(GAITS.shuffle, t);
  if (still) {
    p.hips[1]! -= 0.03;
    p.chest[0] = 0.2;
    p.head[0]! -= 0.12;
  }
  const g = GAITS.shuffle;
  const [y, z] = still ? [BODY.ankle, 0.14] : step(g, mod(t, 1));
  const tip: Vec = [-0.33, still ? 0 : Math.max(0, y - BODY.ankle) * 1.6, z + 0.1];
  const lean = clamp(0.12 - tip[2] * 0.75, -0.3, 0.3);
  const hand: Vec = [-0.27, tip[1] + Math.sqrt(STICK * STICK - lean * lean - 0.0036), tip[2] + lean];
  p.armR = [...inside(p, hand), -0.5, -0.2, -1];
  p.holdR = along(p, sub(tip, hand));
  return p;
}

const gesture = (take: number[], edit: Partial<Pose>): Pose => pose({ ...edit, take });
const NOTHING = [0, 0, 0];

/** One hand explains something, then the other, then both. */
function talk(t: number, other: boolean): Pose {
  const s = other ? 0.37 : 0;
  const a = hold(mod(t + s, 1), 0.08, 0.4);
  const b = hold(mod(t + s, 1), 0.52, 0.86);
  const beat = 0.035 * wave(t, 6);
  const low = 0.12;
  return gesture([1, 1, 1], {
    head: [0.05 * wave(t, 4), 0.12 * wave(t, 1, s), 0.09 * wave(t, 2, s)],
    armR: reach(-lerp(0.17, other ? 0.34 : 0.27, a), lerp(low, 0.34, a) + beat * a, lerp(0.24, 0.32, a)),
    armL: reach(lerp(0.17, 0.3, b), lerp(low, 0.36, b) + beat * b, lerp(0.24, 0.3, b)),
  });
}

/** Down in front, and up to the mouth between two times. */
function taste(t: number, a: number, b: number, y: number, low = 0.29, high = 0.25, tip = 0.5, aside = -0.17): Pose {
  const k = hold(t, a, b, 0.09);
  return gesture([0.35 + 0.5 * k, 0, 1], { head: [0.05 - 0.12 * k, 0, 0], armR: reach(lerp(aside, -0.05, k), lerp(0.2, y, k), lerp(low, high, k), -0.9, -0.8, 0), holdR: [-tip * k, 0, 0] });
}

export interface Clip {
  /** Rows in the table, without the one at the end that repeats the first. */
  frames: number;
  /** Seconds of one round. For movements over the ground it is `stride` that counts, in metres. */
  time: number;
  stride: number;
  /** Runs once and stays at its end. */
  once: boolean;
  /** Bones at a time from 0 to 1, and how much of head and arms a gesture takes over. */
  at: (t: number) => Bone[];
  take: (t: number) => number[];
}

const body = (frames: number, time: number, f: (t: number) => Pose, stride = 0, once = false): Clip => ({ frames, time, stride, once, at: (t) => bones(f(t)), take: (t) => f(t).take });
const pace = (g: Gait, frames = 28): Clip => body(frames, 0, (t) => walk(g, t), g.stride);

// What goes with them: things on wheels, and dogs. They use the same bones for other parts.

const STILL: Turn = [0, 0, 0, 1];
const ORIGIN: Vec = [0, 0, 0];
const nothing = (): Bone[] => Array.from({ length: BONES }, () => ({ q: STILL, p: ORIGIN }));
const thing = (frames: number, time: number, stride: number, at: (t: number) => Bone[]): Clip => ({ frames, time, stride, once: false, at, take: () => NOTHING });

/** Big wheels hang on the thighs, small ones on the shins. */
function rolling(big: number, at: Vec, small: number, front: Vec, turns: number): (t: number) => Bone[] {
  return (t) => {
    const b = nothing();
    for (const [s, k] of [
      [1, BONE.thighL],
      [-1, BONE.thighR],
    ] as const) {
      b[k] = { q: euler(TAU * t), p: [s * at[0], big, at[2]] };
      b[k + 1] = { q: euler(TAU * t * turns), p: [s * front[0], small, front[2]] };
    }
    return b;
  };
}

/** Where a dog walks, seen from who holds the lead, and the hand with the lead. */
export const HEEL: Vec = [-0.62, 0, 0.75];
export const LEAD: Vec = [-0.27, 0.98, 0.2];

/** Four legs hang on the bones of legs and arms, the tail on `front`, the end of the lead on `holdR`. */
function dog(run: number, sit_ = false): (t: number) => Bone[] {
  return (t) => {
    const b = nothing();
    const wag = Math.sin(TAU * t * (run ? 2 : 6));
    const y = 0.4 - 0.012 * run * Math.cos(2 * TAU * t);
    const q = sit_ ? euler(-0.55 + 0.02 * Math.sin(TAU * t)) : euler(0.02 * run * Math.sin(TAU * t));
    const p: Vec = [HEEL[0], sit_ ? 0.3 : y, HEEL[2]];
    b[BONE.hips] = b[BONE.chest] = { q, p };
    const back = undo(q);
    const legs = [
      [BONE.thighL, 0.07, -0.2, 0],
      [BONE.thighR, -0.07, -0.2, 0.5],
      [BONE.armL, 0.07, 0.2, 0.5],
      [BONE.armR, -0.07, 0.2, 0],
    ] as const;
    for (const [k, x, z, shift] of legs) {
      const c = mod(t + shift, 1);
      const reach_ = DOG * 0.5 * 0.5;
      const down = c < 0.5;
      const u = down ? c * 2 : c * 2 - 1;
      let fz = run ? (down ? lerp(reach_, -reach_, u) : lerp(-reach_, reach_, smoothstep(0, 1, u))) : 0;
      const fy = run && !down ? 0.09 * Math.sin(Math.PI * u) : 0;
      const joint = add(p, rotate(q, [x, -0.05, z]));
      if (sit_) fz = z < 0 ? 0.16 : 0.02;
      const leg = bend(joint, [joint[0], fy + 0.03, joint[2] + fz], 0.19, 0.19, [0, 0, z < 0 ? 1 : -1], true);
      const upper = k >= UPPER;
      const local = (turn: Turn, at: Vec): Bone => (upper ? { q: mul(back, turn), p: rotate(back, sub(at, p)) } : { q: turn, p: at });
      b[k] = local(leg.a, joint);
      b[k + 1] = local(leg.b, leg.mid);
    }
    b[BONE.head] = { q: mul(sit_ ? euler(0.55) : euler(0.06 * Math.sin(2 * TAU * t)), euler(0, 0.3 * Math.sin(TAU * t))), p: [0, 0.09, 0.27] };
    b[BONE.front] = { q: mul(q, euler(0, 0.5 * wag)), p: add(p, rotate(q, [0, 0.07, -0.29])) };
    b[BONE.holdR] = { q: STILL, p: rotate(back, sub(LEAD, p)) };
    return b;
  };
}
const DOG = 0.62;

/**
 * All movements. Those with a `take` can be laid over the walking and standing ones: they only move
 * the head and the arms.
 */
export const CLIPS = {
  // The whole body.
  stand: body(48, 7, (t) => wait(t)),
  walk: pace(GAITS.walk),
  stroll: pace(GAITS.stroll),
  brisk: pace(GAITS.brisk),
  shuffle: pace(GAITS.shuffle),
  laden: pace(GAITS.laden),
  skip: pace(GAITS.skip),
  jog: pace(GAITS.jog),
  flee: pace(GAITS.flee),
  back: body(28, 0, (t) => {
    // The same steps as forwards, played the other way round.
    const p = walk(GAITS.back, 1 - t);
    p.armL = reach(0.24, 0.3, 0.33);
    p.armR = reach(-0.24, 0.32, 0.31);
    p.head = [0.12, 0, 0];
    return p;
  }, GAITS.back.stride),
  trip: body(28, 0, trip, TRIP, true),
  fall: body(44, FALL_TIME, (t) => through(FALL, t), 0, true),
  floor: body(48, 4, floor),
  rise: body(28, RISE_TIME, (t) => through(RISE, t), 0, true),
  flat: body(1, 1, () => FLAT),
  swim: body(32, 0, (t) => through(STROKE, t), 1.5),
  tread: body(32, 1.6, tread),
  climb: body(32, CLIMB_TIME, (t) => through(CLIMBS, t), 0, true),
  tumble:body(20, 0.6, tumble),
  sit: body(48, 8, (t) => sit(t)),
  sweep: body(32, 1.7, sweep),
  dig: body(32, 1.9, dig),
  dance: body(24, 0.95, dance),
  hobble: body(28, 0, (t) => hobble(t), GAITS.shuffle.stride),
  lean: body(32, 7, (t) => hobble(t, true)),
  wheel: body(32, 0, wheel, TAU * RIM),
  roll: body(16, 7, (t) => {
    const p = wheel(0.72);
    p.head = [-0.05, 0.4 * wave(t), 0];
    p.armL = reach(0.16, 0.0, 0.3, 0.9, -0.3, -0.5);
    p.armR = reach(-0.16, 0.0, 0.3, -0.9, -0.3, -0.5);
    return p;
  }),
  jive: body(24, 0.95, jive),

  // On two wheels, and waiting at a light with one foot on the ground.
  scoot: body(16, 6, (t) => ride(t, PERCH.scoot, 'sits')),
  scootWait: body(16, 7, (t) => ride(t, PERCH.scoot, 'waits')),
  motor: body(16, 6, (t) => ride(t, PERCH.motor, 'sits')),
  motorWait: body(16, 7, (t) => ride(t, PERCH.motor, 'waits')),
  cruise: body(16, 6, (t) => ride(t, PERCH.cruise, 'sits')),
  cruiseWait: body(16, 7, (t) => ride(t, PERCH.cruise, 'waits')),
  pillion: body(16, 8, (t) => ride(t, PERCH.pillion, 'sits')),
  pedal: body(28, 0, (t) => ride(t, PERCH.pedal, 'turns'), TURN),
  pedalWait: body(16, 7, (t) => ride(t, PERCH.pedal, 'waits')),
  race: body(28, 0, (t) => ride(t, PERCH.race, 'turns'), TURN),
  raceWait: body(16, 7, (t) => ride(t, PERCH.race, 'waits')),

  // Head and arms only.
  none: body(1, 1, () => gesture(NOTHING, {})),
  call: body(24, 5, (t) => gesture([0.8, 0, 1], { head: [0.05, 0.12 * wave(t), 0.13], armR: reach(-0.215, 0.69, 0.045, -1, -0.5, 0.1), holdR: [0.15, 0, 0.12] })),
  text: body(24, 5, (t) => gesture([0.9, 0, 1], { head: [0.5 + 0.03 * wave(t, 2), 0.05, 0], armR: reach(-0.07, 0.29 + 0.006 * wave(t, 5), 0.31, -0.8, -0.8, 0), holdR: [0.75, 0, 0] })),
  film: body(24, 6, (t) => gesture([0.9, 1, 1], { head: [0.12, 0.1 * wave(t), 0], armR: reach(-0.08 + 0.02 * wave(t), 0.63 + 0.01 * wave(t, 2), 0.43, -1, -0.6, 0), armL: reach(0.08 + 0.02 * wave(t), 0.63 + 0.01 * wave(t, 2), 0.43, 1, -0.6, 0), holdR: [0, 0.1 * wave(t), 0] })),
  photo: body(24, 4, (t) => gesture([1, 1, 1], { head: [0.12 + 0.05 * wave(t), 0.08 * wave(t), 0], armR: reach(-0.1, 0.63, 0.25, -1, -0.7, 0), armL: reach(0.1, 0.62, 0.25, 1, -0.7, 0) })),
  point: body(24, 2.4, (t) => gesture([0.7, 0, 1], { head: [0.05, -0.05, 0], armR: reach(-0.17, 0.44 + 0.03 * wave(t, 2), 0.53, -0.6, -1, 0) })),
  wave: body(20, 1.1, (t) => gesture([0.4, 0, 1], { head: [-0.05, 0, 0.06 * wave(t)], armR: reach(-0.42 + 0.11 * wave(t), 0.82, 0.14, -1, -0.6, -0.3) })),
  talk: body(48, 4.2, (t) => talk(t, false)),
  chat: body(48, 5.3, (t) => talk(t, true)),
  carry: body(1, 1, () => gesture([0, 0, 0.8], { armR: swing(-1, 0.03, 0.17, 0.06) })),
  carry2: body(1, 1, () => gesture([0, 0.8, 0.8], { armL: swing(1, 0.03, 0.17, 0.06), armR: swing(-1, 0.03, 0.17, 0.06) })),
  sip: body(32, 7, (t) => taste(t, 0.55, 0.78, 0.6)),
  lick: body(32, 3.2, (t) => taste(t, 0.35, 0.75, 0.54)),
  /** Food: a bite now and then. In between it waits beside the body, where neither head nor back hides it from the camera. */
  bite: body(40, 4.5, (t) => taste(t, 0.62, 0.8, 0.59, 0.42, 0.34, 0.2, -0.32)),
  snack: body(1, 1, () => taste(0, 0.62, 0.8, 0.59, 0.42, 0.34, 0.2, -0.32)),
  brolly: body(1, 1, () => gesture([0, 0, 1], { armR: reach(-0.13, 0.25, 0.23, -0.8, -1, -0.2), holdR: [0.02, 0, 0] })),
  read: body(24, 6, (t) => gesture([0.9, 1, 1], { head: [0.36, 0.14 * wave(t), 0], armR: reach(-0.2, 0.27, 0.32), armL: reach(0.2, 0.27, 0.32), holdR: [0.45, 0, 0] })),
  bouquet: body(16, 4, (t) => gesture([0.3, 0, 1], { head: [0.12, 0, 0], armR: reach(-0.08, 0.24, 0.29, -0.8, -0.9, 0), holdR: [0.35, 0, 0.08 * wave(t)] })),
  balloon: body(24, 3.4, (t) => gesture([0.3, 0, 1], { head: [-0.12, 0, 0], armR: reach(-0.23, 0.36, 0.24, -0.5, -1, -0.2), holdR: [0.08 * wave(t) - 0.08, 0, 0.09 * wave(t, 1, 0.25)] })),
  leash: body(1, 1, () => gesture([0, 0, 1], { armR: reach(LEAD[0], LEAD[1] - HIPS - BODY.waist + 0.02, LEAD[2], -0.6, -0.6, -1) })),
  trolley: body(1, 1, () => gesture([0, 0, 1], { armR: reach(-0.29, -0.09, -0.13, -0.5, 0.2, -1), holdR: [0.62, 0, 0] })),
  push: body(1, 1, () => gesture([0, 1, 1], { armL: reach(0.17, 0.1, 0.36, 0.7, -0.6, -0.8), armR: reach(-0.17, 0.1, 0.36, -0.7, -0.6, -0.8) })),
  /** Both hands on keys or levers, one after the other. */
  type: body(16, 0.7, (t) => gesture([0.5, 1, 1], { head: [0.22, 0.05 * wave(t), 0], armL: reach(0.12, 0.14 + 0.035 * wave(t), 0.34, 0.8, -0.7, -0.6), armR: reach(-0.12, 0.14 - 0.035 * wave(t), 0.34, -0.8, -0.7, -0.6) })),
  parcel: body(1, 1, () => gesture([0.2, 1, 1], { armL: reach(0.2, 0.17, 0.3, 0.8, -0.7, -0.6), armR: reach(-0.2, 0.17, 0.3, -0.8, -0.7, -0.6) })),
  cast: body(32, 5, (t) => {
    const tug = hold(t, 0.62, 0.72, 0.05);
    return gesture([0.4, 1, 1], { head: [0.1, 0, 0], armR: reach(-0.08, 0.1 + 0.08 * tug, 0.24, -0.9, -0.7, -0.3), armL: reach(0.05, 0.16 + 0.12 * tug, 0.42, 0.9, -0.7, 0), holdR: [-1.95 - 0.3 * tug, 0, 0.12] });
  }),
  knock: body(24, 0.8, (t) => {
    const k = 0.5 - 0.5 * Math.cos(TAU * (t < 0.65 ? t / 1.3 : 0.5 + (t - 0.65) / 0.7));
    return gesture([0.8, 0.8, 1], { head: [0.3, 0, 0], armL: reach(0.05, 0.1, 0.36), armR: reach(-0.16, lerp(0.16, 0.62, k), lerp(0.36, 0.16, k), -1, -0.3, -0.2), holdR: [-1.1 * k + 1.5, 0, 0] });
  }),
  panic: body(20, 0.62, (t) => gesture([0.5, 1, 1], { head: [-0.1, 0.15 * wave(t), 0], armL: swing(1, 2.3 + 0.35 * wave(t), 0.35, 0.5 - 0.3 * wave(t)), armR: swing(-1, 2.3 - 0.35 * wave(t), 0.35, 0.5 + 0.3 * wave(t)) })),
  shock: body(16, 1.2, (t) => gesture([0.7, 1, 1], { head: [-0.02, 0.05 * wave(t, 2), 0], armL: reach(0.17, 0.62, 0.13, 1, -0.4, 0.1), armR: reach(-0.17, 0.62, 0.13, -1, -0.4, 0.1) })),
  /** A long handle over the shoulder, and both hands out to somebody on the ground. */
  shoulder: body(1, 1, () => gesture([0, 0, 1], { armR: reach(-0.2, 0.24, 0.21, -0.7, -1, -0.2), holdR: [2.35, 0, -0.1] })),
  lend: body(24, 1.4, (t) => gesture([0.9, 1, 1], { head: [0.42, 0, 0], armR: reach(-0.1, 0.05 + 0.05 * wave(t), 0.47, -0.8, -0.6, 0), armL: reach(0.1, 0.05 + 0.05 * wave(t), 0.47, 0.8, -0.6, 0) })),
  akimbo: body(1, 1, () => gesture([0, 1, 1], { armL: reach(0.17, 0.02, 0.05, 1, 0.1, -0.35), armR: reach(-0.17, 0.02, 0.05, -1, 0.1, -0.35) })),
  folded: body(1, 1, () => gesture([0, 1, 1], { armL: reach(-0.12, 0.25, 0.2, 1, -0.6, 0.1), armR: reach(0.11, 0.2, 0.18, -1, -0.6, 0.1) })),

  // Things that go with people.
  rest: thing(1, 1, 0, nothing),
  chair: thing(32, 0, TAU * RIM, rolling(RIM, [0.27, 0, 0.02], 0.09, [0.2, 0, 0.4], 3)),
  pram: thing(24, 0, TAU * 0.14, rolling(0.14, [0.22, 0, 0.62], 0.14, [0.22, 0, 1.12], 1)),
  trot: thing(20, 0, DOG, dog(1)),
  heel: thing(48, 6, 0, dog(0, true)),
} as const satisfies Record<string, Clip>;

export type ClipName = keyof typeof CLIPS;

/** The table: one row per frame, two texels per bone. Turn first, then place and how much of it is taken over. */
export interface Moves {
  data: Float32Array;
  width: number;
  rows: number;
  first: Record<ClipName, number>;
}

export function bake(): Moves {
  const names = Object.keys(CLIPS) as ClipName[];
  const width = BONES * 2;
  const rows = names.reduce((n, k) => n + CLIPS[k].frames + 1, 0);
  const data = new Float32Array(rows * width * 4);
  const first = {} as Record<ClipName, number>;
  let row = 0;
  for (const name of names) {
    const clip: Clip = CLIPS[name];
    first[name] = row;
    for (let f = 0; f <= clip.frames; f++, row++) {
      const t = f / clip.frames;
      const all = clip.at(t);
      const [head, left, right] = clip.take(t) as [number, number, number];
      all.forEach(({ q, p }, b) => {
        const i = (row * width + b * 2) * 4;
        // The same turn has two signs. Neighbours need the same one, because the card blends them.
        let sign = 1;
        if (f > 0) {
          const j = i - width * 4;
          if (q[0] * data[j]! + q[1] * data[j + 1]! + q[2] * data[j + 2]! + q[3] * data[j + 3]! < 0) sign = -1;
        }
        for (let k = 0; k < 4; k++) data[i + k] = q[k]! * sign;
        data.set(p, i + 4);
        data[i + 7] = b === BONE.head ? head : b === BONE.armL || b === BONE.foreL || b === BONE.holdL ? left : b >= BONE.armR ? right : 0;
      });
    }
  }
  return { data, width, rows, first };
}
