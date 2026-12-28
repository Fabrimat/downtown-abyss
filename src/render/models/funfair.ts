/** The amusement park: rides with parts that turn, swing and climb (see rides.ts), and what stands between them. */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import { CABINS, HANG, HUB, RIM, posts, track } from '../../sim/plan/funfair';
import type { Geo } from '../geometry';
import { PART, PIVOT } from '../rides';
import { CREAM, DARK, LAMP, LIGHT, RED, STEEL, T, TEAL, TYRE, WHITE, WOOD, YELLOW, awning } from './parts';

type Key = Extract<
  ArchKey,
  | 'ferriswheel' | 'wheelframe' | 'loosewheel' | 'wheelwreck' | 'coaster' | 'coasterpost' | 'coastercar'
  | 'carousel' | 'swingship' | 'droptower' | 'fairgate' | 'ticketbooth' | 'fusebox' | 'fairstall' | 'balloonstand'
>;

const SKIN = 2;
const PINK = 0xf2a7b8;
const NAVY = 0x33456b;
const HORSES = [CREAM, 0x8d6a4f, PINK, 0xf4d35e] as const;
const COATS = [RED, TEAL, YELLOW, NAVY, PINK] as const;

/** Head and shoulders of somebody who sits. */
function rider(g: Geo, x: number, y: number, z: number, coat: number): Geo {
  return g.box(x, y, z, 0.44, 0.5, 0.34, coat, 0, 0, 0.8).box(x, y + 0.5, z, 0.28, 0.3, 0.28, WHITE, SKIN);
}

/** The rim with its spokes and lights, and the cabins that hang on it upright. The hub is `hub` metres up. */
function rotor(g: Geo, hub: number, rim: number, cabins: number): void {
  g.moving(rim, () => {
    const n = CABINS * 2;
    for (let k = 0; k < n; k++) {
      const [a, b] = [(k / n) * TAU, ((k + 1) / n) * TAU];
      const r = RIM - 0.16;
      for (const z of [-0.95, 0.95]) {
        g.limb(Math.cos(a) * r, hub + Math.sin(a) * r, z, Math.cos(b) * r, hub + Math.sin(b) * r, z, 0.17, CREAM, 0.17);
        if (k % 2 === 0) g.limb(Math.cos(a) * 0.7, hub + Math.sin(a) * 0.7, z * 0.7, Math.cos(a) * r, hub + Math.sin(a) * r, z, 0.1, k % 4 ? TEAL : RED, 0.08);
        g.box(Math.cos(a) * r * 0.97, hub + Math.sin(a) * r * 0.97 - 0.15, z * 1.16, 0.3, 0.3, 0.12, LIGHT, 0, LAMP);
      }
      if (k % 2 === 0) g.limb(Math.cos(a) * HANG, hub + Math.sin(a) * HANG, -0.95, Math.cos(a) * HANG, hub + Math.sin(a) * HANG, 0.95, 0.14, STEEL, 0.14);
    }
    g.roll(0, hub, 0, 1, 1.7, 10, YELLOW).roll(0, hub, 0, 0.42, 2.7, 8, DARK);
  });
  g.moving(cabins, () => {
    for (let k = 0; k < CABINS; k++) {
      const [x, y] = [Math.cos((k / CABINS) * TAU) * HANG, hub + Math.sin((k / CABINS) * TAU) * HANG];
      const paint = COATS[k % COATS.length]!;
      g.box(x, y - 0.25, 0, 1.5, 0.22, 1.5, paint, 0, 0, 0.8).box(x, y - 1.7, 0, 1.5, 0.72, 1.4, paint).box(x, y - 0.98, 0, 1.6, 0.1, 1.5, CREAM);
      for (const s of [-1, 1]) g.box(x + s * 0.66, y - 0.9, 0, 0.1, 0.66, 0.1, CREAM);
      if (k % 5 !== 3) rider(g, x - 0.3, y - 1.36, 0, COATS[(k + 2) % COATS.length]!);
      if (k % 3 !== 1) rider(g, x + 0.32, y - 1.4, 0, COATS[(k + 3) % COATS.length]!);
    }
  });
}

/** Two legs that lean together under the hub, and what keeps them from sliding apart. */
function legs(g: Geo, half: number, top: number, z: number, hex: number, r: number): void {
  for (const s of [-1, 1]) g.limb(s * half, 0, z, s * 0.25, top, z, r, hex, r * 0.8).box(s * half, 0, z, r * 5, 0.24, r * 4, 0xb8b3a6);
  g.limb(-half * 0.55, top * 0.45, z, half * 0.55, top * 0.45, z, r * 0.6, hex, r * 0.6);
}

export const FUNFAIR: Record<Key, (g: Geo) => void> = {
  ferriswheel: (g) => rotor(g, HUB, PART.wheel, PART.cabins),
  wheelframe: (g) => {
    legs(g, 5, HUB, 0, WHITE, 0.26);
    g.roll(0, HUB, 0, 0.62, 0.8, 8, RED).box(0, 0, 0, 3, 1, 0.8, TEAL).box(0, 1, 0, 3.2, 0.12, 0.9, CREAM);
  },
  loosewheel: (g) => rotor(g, RIM, PART.loose, PART.dangling),
  // The same one on its side, with its middle where the middle of the model is.
  wheelwreck: (g) => {
    rotor(g, RIM, 0, 0);
    g.laid(RIM, 1.4);
  },

  coaster: (g) => {
    const n = 72;
    const p = [0, 0, 0] as [number, number, number];
    const q = [0, 0, 0] as [number, number, number];
    for (let k = 0; k < n; k++) {
      track(k / n, p);
      track((k + 1) / n, q);
      const l = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const [sx, sz] = [(-(q[2] - p[2]) / l) * 0.6, ((q[0] - p[0]) / l) * 0.6];
      for (const s of [-1, 1]) g.limb(p[0] + sx * s, p[1] - 0.1, p[2] + sz * s, q[0] + sx * s, q[1] - 0.1, q[2] + sz * s, 0.12, RED, 0.12);
      g.limb(p[0] - sx * 1.4, p[1] - 0.26, p[2] - sz * 1.4, p[0] + sx * 1.4, p[1] - 0.26, p[2] + sz * 1.4, 0.09, CREAM, 0.09);
      // A pair of legs every few metres, but not where one of the large posts holds it.
      const u = k / n;
      if (k % 4 !== 2 || p[1] < 1.8 || posts.some((t) => Math.abs(t.u - u) < 0.022)) continue;
      for (const s of [-1, 1]) g.limb(p[0] + sx * s * 1.7, 0, p[2] + sz * s * 1.7, p[0] + sx * s * 0.7, p[1] - 0.3, p[2] + sz * s * 0.7, 0.1, CREAM, 0.1);
      if (p[1] > 4) g.limb(p[0] - sx, p[1] * 0.5, p[2] - sz, p[0] + sx, p[1] * 0.5, p[2] + sz, 0.07, CREAM, 0.07);
    }
    // The station, on the side of the avenue.
    const near = -9.4;
    g.box(0, 0, near, 9, 1.14, 1.6, WOOD).box(0, 4.1, -8, 9.6, 0.3, 5.2, TEAL, 0, 0, 0.94);
    for (const x of [-4.3, 0, 4.3]) for (const z of [near - 0.6, -6]) g.box(x, 0, z, 0.2, 4.1, 0.2, CREAM);
    g.box(0, 4.4, -8, 5.4, 1.1, 0.24, YELLOW);
    for (let k = -4; k <= 4; k++) g.box(k * 0.58, 4.78, -8.16, 0.24, 0.24, 0.1, LIGHT, 0, LAMP);
  },
  coasterpost: (g) => {
    g.box(0, 0, 0, 1.2, 0.3, 1.2, 0xb8b3a6);
    for (const x of [-0.36, 0.36]) for (const z of [-0.36, 0.36]) g.box(x, 0.3, z, 0.14, 4.5, 0.14, WHITE, T);
    for (let y = 0.9; y < 4.6; y += 0.9) g.box(0, y, 0, 0.62, 0.08, 0.62, WHITE, T);
    g.box(0, 4.8, 0, 1, 0.2, 1, YELLOW);
  },
  coastercar: (g) => {
    g.box(0, 0.12, 0, 1.36, 0.5, 2.5, WHITE, T, 0, 1.06).box(0, 0.62, 1.05, 1.3, 0.3, 0.5, WHITE, T, 0, 0.8).box(0, 0.62, -1.14, 1.3, 0.5, 0.16, CREAM).box(0, 0.62, -0.04, 1.3, 0.42, 0.14, CREAM);
    for (const z of [-0.8, 0.8]) for (const x of [-0.6, 0.6]) g.roll(x, 0.12, z, 0.14, 0.14, 6, TYRE, 0, true);
    for (const [k, x, z] of [[0, -0.32, 0.36], [1, 0.32, 0.36], [2, -0.32, -0.62], [3, 0.32, -0.62]] as const) rider(g, x, 0.62, z, COATS[k]!);
    // Whoever sits in front has the arms up.
    for (const x of [-0.52, -0.12, 0.12, 0.52]) g.box(x, 1.02, 0.42, 0.1, 0.5, 0.1, WHITE, SKIN);
  },

  carousel: (g) => {
    g.cyl(0, 0, 0, 4.5, 4.4, 0.3, 14, CREAM);
    g.moving(PART.table, () => {
      g.cyl(0, 0.34, 0, 4.1, 4.1, 0.22, 14, RED);
      for (let k = 0; k < 14; k++) {
        const [a, b] = [(k / 14) * TAU, ((k + 1) / 14) * TAU];
        const at = (t: number, r: number, y: number): [number, number, number] => [Math.cos(t) * r, y, Math.sin(t) * r];
        g.sheet(at(a, 4.5, 4), at(b, 4.5, 4), [0, 5.7, 0], k % 2 ? CREAM : RED).sheet(at(a, 4.5, 3.6), at(b, 4.5, 3.6), at(a, 4.5, 4), k % 2 ? YELLOW : TEAL).sheet(at(b, 4.5, 3.6), at(b, 4.5, 4), at(a, 4.5, 4), k % 2 ? YELLOW : TEAL);
        g.box(Math.cos(a) * 4.6, 3.66, Math.sin(a) * 4.6, 0.2, 0.2, 0.2, LIGHT, 0, LAMP);
      }
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        const [x, z] = [Math.cos(a) * 3.1, Math.sin(a) * 3.1];
        const y = k % 2 ? 1.2 : 0.9;
        const side = k % 4 === 0 || k % 4 === 2;
        g.cyl(x, 0.5, z, 0.06, 0.06, 3.9, 5, YELLOW, 0, 0, false);
        // They look along the round, so half of them go this way and half of them that way through the box.
        g.box(x, y, z, side ? 0.5 : 1.3, 0.55, side ? 1.3 : 0.5, HORSES[k % 4]!).box(x + Math.sin(a) * -0.75, y + 0.45, z + Math.cos(a) * 0.75, 0.34, 0.62, 0.34, HORSES[k % 4]!);
        if (k % 3) rider(g, x, y + 0.57, z, COATS[k % 5]!);
      }
      g.cyl(0, 0.5, 0, 1.1, 1.1, 4.2, 9, YELLOW).cyl(0, 5.6, 0, 0.16, 0.05, 0.9, 5, YELLOW);
    });
  },
  swingship: (g) => {
    for (const x of [-1.8, 1.8]) {
      for (const s of [-1, 1]) g.limb(x, 0, s * 3.4, x, PIVOT, s * 0.1, 0.2, TEAL, 0.16).box(x, 0, s * 3.4, 0.7, 0.24, 1, 0xb8b3a6);
      g.limb(x, PIVOT * 0.42, -1.9, x, PIVOT * 0.42, 1.9, 0.1, TEAL, 0.1);
    }
    g.roll(0, PIVOT, 0, 0.3, 4.1, 8, YELLOW, 0, true).box(0, 0, 0, 2.4, 0.5, 3, CREAM);
    g.moving(PART.ship, () => {
      for (const s of [-1, 1]) g.limb(s * 0.9, PIVOT, 0, s * 0.9, 2.6, 3.2, 0.1, CREAM, 0.1).limb(s * 0.9, PIVOT, 0, s * 0.9, 2.6, -3.2, 0.1, CREAM, 0.1);
      g.box(0, 0.8, 0, 2.2, 1.5, 7, WOOD, 0, 0, 1.08, 1.2).box(0, 2.3, 0, 2.5, 0.16, 8.5, RED);
      for (const s of [-1, 1]) g.box(0, 2.46, s * 4.1, 1.9, 0.8, 0.5, WOOD, 0, 0, 0.7).ball(0, 3.4, s * 4.3, 0.34, 0.4, 0.34, YELLOW);
      for (let k = 0; k < 6; k++) for (const x of [-0.55, 0.55]) if ((k + (x > 0 ? 1 : 0)) % 4) rider(g, x, 2.47, -2.8 + k * 1.1, COATS[(k * 2 + (x > 0 ? 1 : 0)) % 5]!);
    });
  },
  droptower: (g) => {
    g.cyl(0, 0, 0, 2.4, 2.3, 0.4, 10, 0xb8b3a6);
    for (const x of [-0.55, 0.55]) for (const z of [-0.55, 0.55]) g.box(x, 0.4, z, 0.2, 20, 0.2, NAVY);
    for (let y = 1.6; y < 20; y += 1.7) g.box(0, y, 0, 1.26, 0.12, 1.26, CREAM);
    g.box(0, 20.4, 0, 2.2, 0.8, 2.2, YELLOW, 0, 0, 0.7).ball(0, 21.6, 0, 0.42, 0.42, 0.42, RED, 0, LAMP);
    g.moving(PART.lift, () => {
      for (const s of [-1, 1]) g.box(s * 1.3, 1.2, 0, 1, 0.5, 3.6, RED).box(0, 1.2, s * 1.3, 1.58, 0.5, 1, RED).box(s * 0.95, 1.7, 0, 0.2, 1.2, 2.1, YELLOW).box(0, 1.7, s * 0.95, 1.68, 1.2, 0.2, YELLOW);
      for (const s of [-1, 1]) for (const t of [-0.55, 0.55]) {
        rider(g, s * 1.42, 1.71, t, COATS[t > 0 ? 1 : 2]!);
        rider(g, t, 1.71, s * 1.42, COATS[t > 0 ? 3 : 4]!);
      }
    });
  },

  fairgate: (g) => {
    for (const s of [-1, 1]) {
      g.box(s * 4.8, 0, 0, 1.4, 5, 1.2, WHITE, T).box(s * 4.8, 5, 0, 1.7, 0.3, 1.5, CREAM).box(s * 4.8, 5.3, 0, 1.4, 1.5, 1.2, TEAL, 0, 0, 0.02);
      for (const y of [1.2, 2.4, 3.6]) g.box(s * 4.8, y, 0.63, 0.3, 0.3, 0.08, LIGHT, 0, LAMP).box(s * 4.8, y, -0.63, 0.3, 0.3, 0.08, LIGHT, 0, LAMP);
    }
    g.box(0, 4, 0, 8.2, 1.24, 0.5, RED).box(0, 5.24, 0, 4.6, 0.7, 0.4, YELLOW, 0, 0, 0.6, 1);
    for (let k = -6; k <= 6; k++) for (const s of [-1, 1]) g.box(k * 0.6, 4.5, s * 0.29, 0.26, 0.26, 0.06, LIGHT, 0, LAMP);
  },
  ticketbooth: (g) => {
    g.box(0, 0, 0, 2, 2.3, 1.8, WHITE, T).box(0, 1.1, 0.93, 1.3, 0.9, 0.08, LIGHT, 0, LAMP).box(0, 0.95, 1.05, 1.5, 0.1, 0.4, WOOD).box(0, 2.3, 0, 2.3, 0.2, 2.1, CREAM).box(0, 2.5, 0, 2, 0.8, 1.8, RED, 0, 0, 0.05);
  },
  fusebox: (g) => {
    g.box(0, 0, 0, 1, 0.16, 0.66, 0xb8b3a6).box(0, 0.16, 0, 0.9, 1.3, 0.52, STEEL).box(0, 1.46, 0, 1, 0.1, 0.62, DARK);
    g.box(0, 0.5, 0.28, 0.5, 0.5, 0.06, YELLOW).box(0.04, 0.6, 0.32, 0.1, 0.3, 0.04, DARK).box(-0.36, 1.2, 0.28, 0.1, 0.1, 0.06, LIGHT, 0, LAMP);
  },
  // A counter with prizes that nobody has ever won.
  fairstall: (g) => {
    g.box(0, 0, -0.1, 4.4, 1, 1.9, WHITE, T).box(0, 1, -0.05, 4.6, 0.1, 2.1, WOOD).box(0, 1.1, -0.95, 4.4, 1.7, 0.16, CREAM);
    for (const x of [-2.1, 2.1]) g.box(x, 1.1, 0.84, 0.12, 1.4, 0.12, CREAM);
    g.box(0, 2.8, -0.5, 4.5, 0.12, 1.1, CREAM);
    awning(g, 0, 2.86, 0.05, 4.5, 1.2, 0.5, 8, WHITE, T);
    for (let k = 0; k < 5; k++) g.ball(-1.6 + k * 0.8, 2.1, -0.66, 0.26, 0.3, 0.2, COATS[k]!);
    for (let k = 0; k < 6; k++) g.box(-1.5 + k * 0.6, 1.1, 0.3, 0.2, 0.34, 0.2, COATS[(k + 1) % 5]!);
  },
  balloonstand: (g) => {
    g.box(0, 0.35, 0, 1.1, 0.7, 0.8, WHITE, T).box(0, 1.05, 0, 1.2, 0.1, 0.9, CREAM);
    for (const s of [-1, 1]) g.roll(s * 0.54, 0.3, 0, 0.3, 0.1, 8, TYRE, 0, true);
    for (const [k, x, y, z] of [[0, -0.4, 2.5, 0.1], [1, 0.36, 2.7, -0.1], [2, 0, 3.05, 0.2], [3, -0.1, 2.35, -0.36], [4, 0.44, 2.2, 0.32], [0, 0.1, 2.5, 0.45]] as const) g.limb(0, 1.15, 0, x, y, z, 0.02, CREAM, 0.02).ball(x, y + 0.26, z, 0.27, 0.33, 0.27, COATS[k]!);
  },
};
