/**
 * Messina: its bus, its tram in five sections (cab, link, middle, link, cab, 3.9 m from one to the next) and its low stops.
 * Vehicles face +z and the platform edge faces the track.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { write } from './busstops';
import { lineBoard } from './lineboard';
import { ALWAYS, CREAM, DARK, LAMP, LIGHT, STEEL, TYRE, WOOD, YELLOW } from './parts';
import { arm } from './trams';

type Key = Extract<ArchKey, 'straitbus' | 'straittramcab' | 'straittrammid' | 'straittramlink' | 'straittramdeck' | 'straittramshelter' | 'straittramramp' | 'straittramsign' | 'straittramboard'>;

const AMBER = 0xffb347;
/** Red bodies below dark glass, as they drive in Messina today. */
const BODY = 0xdc382f;
const NIGHT = 0x29313d;
const COAL = 0x383d48;
const FOLD = 0x20242c;
const BUMPER = 0x8b919b;
/** The stone of a platform, cooler than the paving around it, its kerb, its ramp and what is below. */
const [SLATE, KERB, SLOPE, PLINTH] = [0xe9f2fc, 0xffffff, 0xbccddd, 0x4e5561];

/** A stretch of the tram from z0 to z1: red up to the windows, one band of dark glass, dark above, a thin yellow line between them. */
function shell(g: Geo, z0: number, z1: number, posts: readonly number[]): void {
  const [z, d] = [(z0 + z1) / 2, z1 - z0];
  g.box(0, 0.16, z, 2.3, 0.14, d - 0.04, FOLD).box(0, 0.3, z, 2.44, 1, d, BODY).box(0, 1.3, z, 2.4, 1.08, d - 0.02, NIGHT, 0, LAMP);
  g.box(0, 2.38, z, 2.48, 0.05, d, YELLOW).box(0, 2.43, z, 2.44, 0.52, d, COAL).box(0, 2.95, z, 2.2, 0.06, d - 0.06, 0x4a505c);
  for (const p of posts) g.box(0, 1.3, p, 2.45, 1.08, 0.1, COAL);
}

/** The folds between two sections, `out` is the end they reach. */
function folds(g: Geo, z0: number, out: number, n: number): void {
  const d = (out - z0) / n;
  for (let k = 0; k < n; k++) g.box(0, 0.3 + (k % 2) * 0.05, z0 + (k + 0.5) * d, k % 2 ? 2.12 : 2.36, 2.68 - (k % 2) * 0.1, Math.abs(d), k % 2 ? FOLD : 0x343944);
}

/** A pair of doors on both sides, dark from top to bottom in a yellow frame. */
function doors(g: Geo, z: number): void {
  g.box(0, 0.3, z, 2.5, 2.16, 1.5, YELLOW).box(0, 0.39, z, 2.54, 1.98, 1.32, COAL);
  for (const s of [-0.32, 0.32]) g.box(0, 0.56, z + s, 2.58, 1.7, 0.5, NIGHT, 0, LAMP);
}

/** Two axles, hardly seen under the skirt. */
function wheels(g: Geo, z: number): void {
  for (const a of [-0.5, 0.5]) for (const s of [-1, 1]) g.roll(s * 0.95, 0.27, z + a, 0.27, 0.16, 8, TYRE, 0, true);
}

/** Height, half the width and how far the front reaches: round from side to side, and fullest above the bumper. */
const NOSE = [[0.16, 1.14, 2.42], [0.72, 1.23, 2.68], [1.22, 1.24, 2.7], [2.1, 1.22, 2.6], [2.8, 1.2, 2.38], [3.0, 1.06, 2.02]] as const;
const NOSE_BACK = 1.1;

function nose(g: Geo): void {
  const n = 12;
  const at = (level: number, k: number): [number, number, number] => {
    const [y, w, front] = NOSE[level]!;
    const a = (k / n) * Math.PI;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return [Math.sign(c) * Math.abs(c) ** 0.65 * w, y, NOSE_BACK + s ** 0.65 * (front - NOSE_BACK)];
  };
  for (let level = 0; level + 1 < NOSE.length; level++) {
    for (let k = 0; k < n; k++) {
      const off = Math.abs(k - (n - 1) / 2);
      // The screen reaches far down between two red corners, and the bumper is grey.
      const hex = level === 0 ? (off < 2 ? BUMPER : BODY) : level === 1 ? (off < 2 ? NIGHT : BODY) : level < 4 ? NIGHT : COAL;
      g.quad(at(level, k + 1), at(level, k), at(level + 1, k), at(level + 1, k + 1), hex, 0, hex === NIGHT ? LAMP : 0);
    }
  }
  const top = NOSE.length - 1;
  for (let k = 0; k < n; k++) {
    g.tri3([0, NOSE[top]![0], NOSE_BACK], at(top, k + 1), at(top, k), COAL, 0);
    g.tri3([0, NOSE[0][0], NOSE_BACK], at(0, k), at(0, k + 1), FOLD, 0);
  }
}

export const MESSINA_TRANSIT: Record<Key, (g: Geo) => void> = {
  straitbus: (g) => {
    // The bus of the game, with a wide band of dark glass, a red edge around the roof and the batteries on top.
    g.box(0, 0.4, 0, 2.5, 0.2, 9.4, COAL).box(0, 0.55, 0, 2.55, 0.85, 9.5, BODY);
    g.box(0, 1.4, 0, 2.5, 1.15, 9.4, NIGHT, 0, LAMP).box(0, 2.55, 0, 2.55, 0.34, 9.5, BODY).box(0, 2.89, 0, 2.3, 0.05, 9.2, CREAM);
    g.box(0, 2.94, -0.9, 1.7, 0.16, 5.6, CREAM).box(0, 2.94, 2.9, 1.3, 0.1, 1.1, STEEL);
    for (const z of [-3.6, -1.8, 0, 1.8, 3.6]) g.box(0, 1.4, z, 2.55, 1.15, 0.1, COAL);
    for (const z of [-3.1, 2.55]) for (const s of [-1, 1]) g.roll(s * 1.18, 0.48, z, 0.48, 0.24, 8, TYRE, 0, true);
    for (const z of [-0.6, 3.75]) {
      g.box(-1.27, 0.46, z, 0.06, 2.06, 1.34, COAL);
      for (const d of [-0.32, 0.32]) g.box(-1.29, 0.7, z + d, 0.06, 1.72, 0.52, NIGHT, 0, LAMP);
    }
    for (const x of [-0.9, 0.9]) g.box(x, 0.8, 4.76, 0.36, 0.2, 0.04, LIGHT, 0, LAMP).box(x, 0.9, -4.76, 0.3, 0.26, 0.04, YELLOW, 0, LAMP);
    lineBoard(g, 2.52, 4.79);
  },
  // Both ends of the tram: a tall round front, one large screen, mirrors like ears.
  straittramcab: (g) => {
    shell(g, -2.3, NOSE_BACK, [-2.2, -1.25]);
    nose(g);
    doors(g, 0.4);
    folds(g, -2.3, -2.7, 3);
    lineBoard(g, 2.6, 2.52, 0.72);
    for (const s of [-1, 1]) {
      g.box(s * 0.82, 0.86, 2.4, 0.34, 0.16, 0.24, LIGHT, 0, LAMP).box(s * 1.06, 0.86, 2.18, 0.16, 0.16, 0.2, 0xe23b30, 0, LAMP);
      g.box(s * 1.24, 2.05, 2.2, 0.2, 0.5, 0.16, FOLD).box(s * 1.18, 2.5, 2.1, 0.12, 0.08, 0.3, FOLD);
    }
    g.box(0, 3.0, -0.6, 1.5, 0.24, 2.4, BUMPER);
  },
  straittrammid: (g) => {
    shell(g, -2.3, 2.3, [-2.2, 0, 2.2]);
    for (const s of [-1, 1]) {
      doors(g, s * 1.4);
      folds(g, s * 2.3, s * 2.7, 3);
      g.box(0, 3.0, s * 1.55, 1.5, 0.2, 1.1, BUMPER);
    }
    arm(g, 3.0, 0);
  },
  // Short, without doors, and with the wheels.
  straittramlink: (g) => {
    shell(g, -0.75, 0.75, [-0.7, 0.7]);
    for (const s of [-1, 1]) folds(g, s * 0.75, s * 1.2, 3);
    wheels(g, 0);
    g.box(0, 3.0, 0, 1.6, 0.26, 1.1, BUMPER);
  },
  // A plinth in shadow below a top of cool stone with a pale kerb, and the yellow strip with its studs at the track.
  straittramdeck: (g) => {
    // Identical cross section at both ends. The plinth is inset, so that no two sides lie in one plane.
    g.box(0, 0, 0, 3.84, 0.22, 1.92, PLINTH);
    for (const [from, to, colour] of [[-1, -0.76, KERB], [-0.76, -0.68, PLINTH], [-0.68, 0.38, SLATE], [0.38, 0.72, YELLOW], [0.72, 0.8, PLINTH], [0.8, 1, KERB]] as const) {
      g.box(0, 0.21, (from + to) / 2, 3.9, 0.07, to - from, colour);
    }
    for (let k = 0; k < 8; k++) g.box(-1.65 + k * 0.47, 0.27, 0.55, 0.12, 0.035, 0.12, 0xc98f12);
  },
  // From the height of the platform down to the pavement, towards +x, with pale edges and grooves across. The same on both sides, so it can be turned round.
  straittramramp: (g) => {
    const [x, z, hi, lo] = [0.6, 1.025, 0.28, 0.015];
    // One surface in pieces side by side: nothing lies on it that could be looked under.
    const slope = (x0: number, x1: number, z0: number, z1: number, hex: number): void => {
      const y = (at: number): number => hi + ((lo - hi) * (at + x)) / (2 * x);
      g.quad([x0, y(x0), z1], [x1, y(x1), z1], [x1, y(x1), z0], [x0, y(x0), z0], hex);
    };
    const inner = z - 0.18;
    for (const side of [-1, 1]) slope(-x, x, Math.min(side * inner, side * z), Math.max(side * inner, side * z), KERB);
    const cuts = [-x, -0.39, -0.29, -0.05, 0.05, 0.29, 0.39, x];
    for (let k = 0; k + 1 < cuts.length; k++) slope(cuts[k]!, cuts[k + 1]!, -inner, inner, k % 2 ? PLINTH : SLOPE);
    g.quad([-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z], PLINTH);
    g.quad([-x, 0, z], [x, 0, z], [x, lo, z], [-x, hi, z], PLINTH);
    g.quad([x, 0, -z], [-x, 0, -z], [-x, hi, -z], [x, lo, -z], PLINTH);
    g.quad([x, 0, z], [x, 0, -z], [x, lo, -z], [x, lo, z], PLINTH);
    g.quad([-x, 0, -z], [-x, 0, z], [-x, hi, z], [-x, hi, -z], PLINTH);
  },
  // A tall dark post with the word on a pale plate, and a red cap that shows from above.
  straittramsign: (g) => {
    g.cyl(0, 0, 0, 0.07, 0.06, 2.75, 6, COAL, 0, 0, false).box(0, 2.72, 0, 1.0, 0.46, 0.06, CREAM);
    g.box(0, 3.18, 0, 1.1, 0.12, 0.55, BODY).box(0, 3.29, 0, 0.82, 0.035, 0.3, CREAM);
    write(g, 'FERMATA', 0, 2.85, 0.032, 0.18);
  },
  // The board with the lines: a dark frame on two legs, and on it a pale sheet with the lines as strokes.
  straittramboard: (g) => {
    for (const x of [-0.42, 0.42]) g.box(x, 0, 0, 0.07, 0.75, 0.07, COAL);
    g.box(0, 0.75, 0, 1.0, 1.1, 0.08, COAL).box(0, 0.83, 0, 0.86, 0.94, 0.12, LIGHT, 0, LAMP);
    for (const [y, hex] of [[1.55, BODY], [1.3, 0x3b6fb6], [1.05, 0x4c9a5b]]) g.box(0, y!, 0, 0.66, 0.06, 0.18, hex!);
  },
  // As the shelter of the game, flatter and in the dark grey of the tram.
  straittramshelter: (g) => {
    for (const x of [-1.95, 1.95]) g.box(x, 0, -0.36, 0.14, 2.56, 0.14, COAL).limb(x, 2.1, -0.36, x, 2.58, 0.36, 0.05, COAL, 0.05);
    g.box(0, 2.56, 0, 5.3, 0.14, 1.04, COAL).box(0, 2.7, 0, 5.4, 0.12, 1.1, CREAM).box(0, 2.82, 0, 4.7, 0.08, 0.6, 0xc9c4ba);
    g.box(0, 0.35, -0.45, 4.9, 1.75, 0.05, 0xa9cfd6).box(0, 2.1, -0.45, 5.0, 0.08, 0.09, COAL).box(0, 0.28, -0.45, 5.0, 0.08, 0.09, COAL);
    g.box(-0.9, 0.42, -0.2, 2.2, 0.08, 0.38, WOOD);
    for (const x of [-1.8, 0]) g.box(x, 0, -0.2, 0.08, 0.42, 0.3, DARK);
    g.box(1.3, 2.14, 0.2, 1.2, 0.34, 0.12, DARK).box(1.3, 2.19, 0.2, 1.06, 0.24, 0.16, AMBER, 0, ALWAYS);
    g.box(0, 2.52, 0.1, 3.6, 0.04, 0.12, LIGHT, 0, LAMP);
  },
};
