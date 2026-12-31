/**
 * The two stations of Messina, in pieces that stand side by side: a long low building behind pillars, and a hall in
 * a curve that leads to the ferries. The front is towards +z, away from the tracks or from the middle of the curve.
 */
import type { Geo } from '../geometry';
import { DARK, LAMP, LIGHT, T, WHITE } from './parts';

const FOOT = 0x9a8f7f;
const PALE = 0xf3e9d3;
const EDGE = 0xe2d6bd;
const ROOF = 0xb3aa9b;
const FRAME = 0x6d6358;
const GLASS = 0x46596a;
const CEILING = 0xd8ccb4;

/** Width of a piece of the long building, and the height of its roof. */
const WIDE = 15;
const TOP = 6;
/** The walls start this far above the ground. Only the foot around them is seen from below. */
const LOW = 0.05;
/** The curve: from its middle to the inner wall, to the middle of the hall and to the outer wall, in metres. */
export const CURVE = { inner: 84.9, middle: 93.5, outer: 102.1, bay: 10, gate: 17.2 } as const;

/** A flat roof with a thin edge that stands out. No side touches the next piece in another colour. */
function slab(g: Geo, z: number, d: number, y = TOP): void {
  g.box(0, y, z, WIDE, 0.5, d, PALE).box(0, y + 0.5, z, WIDE, 0.12, d - 0.5, ROOF);
}

/** A window with a frame, bars and a sill in a wall that looks along z. `s` is the side. */
function pane(g: Geo, x: number, y: number, z: number, w: number, h: number, s: number, bars: number): void {
  g.box(x, y - 0.12, z, w + 0.4, h + 0.32, 0.12, EDGE).box(x, y, z + s * 0.03, w, h, 0.16, GLASS, 0, LAMP);
  for (let k = 1; k < bars; k++) g.box(x - w / 2 + (w * k) / bars, y + 0.03, z + s * 0.06, 0.09, h - 0.06, 0.18, FRAME);
  g.box(x, y + h * 0.68, z + s * 0.055, w - 0.04, 0.09, 0.16, FRAME);
}

type Spot = readonly [number, number, number];

/** A piece of a ring: between two angles, two distances from the middle and two heights. Closed on all sides. */
function ring(g: Geo, a0: number, a1: number, r0: number, r1: number, y0: number, y1: number, n: number, hex: number, tint = 0, glow = 0): void {
  const p = (k: number, r: number, y: number): Spot => {
    const a = ((a0 + ((a1 - a0) * k) / n) * Math.PI) / 180;
    return [Math.sin(a) * r, y, Math.cos(a) * r - CURVE.middle];
  };
  const side = (a: Spot, b: Spot, c: Spot, d: Spot): void => {
    if (glow) g.tri3(a, b, c, hex, glow).tri3(a, c, d, hex, glow);
    else g.quad(a, b, c, d, hex, tint);
  };
  for (let k = 0; k < n; k++) {
    side(p(k, r1, y0), p(k + 1, r1, y0), p(k + 1, r1, y1), p(k, r1, y1));
    side(p(k + 1, r0, y0), p(k, r0, y0), p(k, r0, y1), p(k + 1, r0, y1));
    side(p(k, r1, y1), p(k + 1, r1, y1), p(k + 1, r0, y1), p(k, r0, y1));
    side(p(k, r0, y0), p(k + 1, r0, y0), p(k + 1, r1, y0), p(k, r1, y0));
  }
  side(p(0, r0, y0), p(0, r1, y0), p(0, r1, y1), p(0, r0, y1));
  side(p(n, r1, y0), p(n, r0, y0), p(n, r0, y1), p(n, r1, y1));
}

/** The upper floor of the curved hall, with a row of narrow windows on both sides. */
function upper(g: Geo, half: number, n: number): void {
  const { inner, outer } = CURVE;
  ring(g, -half, half, inner, outer, 6.4, 10.2, n, WHITE, T);
  ring(g, -half, half, inner - 0.2, outer + 0.2, 10.2, 10.6, n, PALE);
  ring(g, -half, half, inner + 0.5, outer - 0.5, 10.6, 10.75, n, ROOF);
  const each = (half * 2) / (n * 2);
  for (let k = 0; k < n * 2; k++) {
    const a = -half + each * (k + 0.5);
    for (const [r0, r1, q] of [[outer - 0.1, outer + 0.1, 1], [inner - 0.1, inner + 0.1, -1]] as const) {
      ring(g, a - each * 0.34, a + each * 0.34, r0 - (q < 0 ? 0 : 0.1), r1 + (q < 0 ? 0.1 : 0), 7.5, 9.1, 1, GLASS, 0, LAMP);
      ring(g, a - each * 0.42, a + each * 0.42, r0 - 0.1, r1 + 0.1, 7.2, 7.42, 1, EDGE);
    }
  }
}

export type StationKey = 'centralefront' | 'centraledoor' | 'centraleside' | 'centralehall' | 'centraleroof' | 'marittimabay' | 'marittimagate' | 'marittimablock' | 'marittimahead';

export const MESSINASTATION: Record<StationKey, (g: Geo) => void> = {
  // The long front: glass between frames, set back behind a row of square pillars under a roof that reaches far out.
  centralefront: (g) => {
    g.box(0, LOW, -2.9, WIDE, TOP - LOW, 11.4, WHITE, T).box(0, 0, -2.9, WIDE - 0.05, 0.5, 11.6, FOOT);
    slab(g, 0, 17.6);
    for (const x of [-5, 0, 5]) {
      g.box(x, 0, 7.4, 0.9, TOP, 0.9, EDGE).box(x, 0, 7.4, 1.02, 0.45, 1.02, FOOT);
      pane(g, x, 0.75, 2.82, 3.7, 4.5, 1, 4);
      pane(g, x, 1.6, -8.62, 2.4, 3, -1, 2);
    }
    g.box(0, TOP - 0.12, 5.2, 9, 0.12, 0.5, LIGHT, 0, LAMP);
  },
  // The way in, in the middle: the hall for the tickets stands above the long roof, with one tall window and a clock.
  centraledoor: (g) => {
    g.box(0, LOW, -2.9, WIDE, 9.4 - LOW, 11.4, WHITE, T).box(0, 0, -2.9, WIDE - 0.05, 0.5, 11.6, FOOT).box(0, 9.4, -2.9, WIDE, 0.45, 11.8, PALE).box(0, 9.85, -2.9, WIDE - 0.8, 0.12, 11, ROOF);
    g.box(0, TOP, 5.8, WIDE, 0.5, 6, PALE).box(0, TOP + 0.5, 5.675, WIDE, 0.12, 5.75, ROOF);
    for (const x of [-5, 5]) g.box(x, 0, 7.4, 0.9, TOP, 0.9, EDGE).box(x, 0, 7.4, 1.02, 0.45, 1.02, FOOT);
    for (const x of [-5.4, -1.8, 1.8, 5.4]) {
      g.box(x, 0.5, 2.84, 2.9, 4.6, 0.16, DARK, 0, LAMP).box(x, 0.53, 2.88, 0.12, 4.54, 0.2, FRAME).box(x, 2.9, 2.87, 2.94, 0.12, 0.18, FRAME);
      pane(g, x, 1.6, -8.62, 2.4, 3.6, -1, 2);
    }
    pane(g, 0, 7, 2.82, 13, 1.7, 1, 9);
    g.roll(0, 7.75, 3.02, 1.15, 0.2, 14, EDGE).roll(0, 7.75, 3.1, 0.95, 0.2, 14, WHITE);
    g.box(0, 7.72, 3.2, 0.1, 0.72, 0.06, DARK).box(0.24, 7.7, 3.2, 0.5, 0.1, 0.05, DARK);
  },
  // What lies behind and at the ends: a plain wall with windows on both sides.
  centraleside: (g) => {
    g.box(0, LOW, 0, WIDE, TOP - LOW, 11.2, WHITE, T).box(0, 0, 0, WIDE - 0.05, 0.5, 11.4, FOOT);
    slab(g, 0, 11.8);
    for (const s of [-1, 1]) for (const x of [-5, 0, 5]) pane(g, x, 1.5, s * 5.62, 2.6, 3.3, s, 2);
    for (const s of [-1, 1]) for (const z of [-2.8, 2.8]) g.box(s * 7.47, 1.5, z, 0.12, 3.3, 2, GLASS, 0, LAMP);
  },
  // The rooms between front and platform: only their roof is seen, with light that falls in from above.
  centralehall: (g) => {
    g.box(0, 0, 0, WIDE, TOP - 0.1, 14, WHITE, T).box(0, TOP - 0.1, 0, WIDE, 0.4, 14, ROOF);
    for (const x of [-3.75, 3.75]) g.box(x, TOP + 0.3, 0, 4.4, 0.8, 8.6, PALE).box(x, TOP + 1.1, 0, 3.8, 0.12, 8, GLASS, 0, LAMP).box(x, TOP + 1.1, 0, 0.14, 0.2, 8.04, PALE);
  },
  // The roof along the first platform, on square pillars of stone. Nothing on the ground between them.
  centraleroof: (g) => {
    g.box(0, 5.2, 0, WIDE, 0.45, 6, PALE).box(0, 5.65, 0, WIDE, 0.12, 5.5, ROOF).box(0, 5.02, 0, WIDE - 0.05, 0.2, 5.2, CEILING);
    for (const x of [-3.75, 3.75]) g.box(x, 0, 0.6, 1, 5.05, 0.8, EDGE).box(x, 0, 0.6, 1.12, 0.45, 0.92, FOOT);
    for (const x of [-3.75, 3.75]) g.box(x, 4.92, -1.6, 2.4, 0.14, 0.3, LIGHT, 0, LAMP);
  },
  // The hall in a curve: closed smooth stone above, and doors behind pillars below.
  marittimabay: (g) => {
    const h = CURVE.bay / 2;
    const { inner, outer } = CURVE;
    ring(g, -h, h, inner, outer - 2.6, LOW, 6.4, 4, WHITE, T);
    ring(g, -h + 0.03, h - 0.03, inner - 0.1, outer - 2.5, 0, 0.5, 4, FOOT);
    upper(g, h, 4);
    ring(g, -h, h, outer - 0.6, outer + 2.8, 5.7, 6.1, 4, PALE);
    for (const a of [-3.75, -1.25, 1.25, 3.75]) {
      ring(g, a - 0.28, a + 0.28, outer - 1, outer - 0.1, 0, 6.4, 1, EDGE);
      ring(g, a - 0.95, a + 0.95, outer - 2.7, outer - 2.46, 0.7, 5.2, 1, GLASS, 0, LAMP);
      ring(g, a - 0.05, a + 0.05, outer - 2.7, outer - 2.4, 0.73, 5.17, 1, FRAME);
      ring(g, a - 0.8, a + 0.8, inner - 0.12, inner + 0.1, 1.5, 4.6, 1, GLASS, 0, LAMP);
      ring(g, a - 0.95, a + 0.95, inner - 0.2, inner + 0.1, 1.2, 1.42, 1, EDGE);
    }
  },
  // Where the track to the ferries goes through: the upper floor runs on over it, on thick walls at both ends.
  marittimagate: (g) => {
    const h = CURVE.gate / 2;
    const { inner, outer } = CURVE;
    upper(g, h, 6);
    ring(g, -h, h, inner + 0.3, outer - 0.3, 6.1, 6.4, 6, CEILING);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-h, -h + 0.9] : [h - 0.9, h];
      ring(g, a, b, inner + 0.2, outer - 0.2, LOW, 6.1, 1, EDGE);
      ring(g, a + 0.03, b - 0.03, inner + 0.1, outer - 0.1, 0, 0.5, 1, FOOT);
    }
  },
  // The straight part towards the berths.
  marittimablock: (g) => {
    g.box(0, LOW, 0, WIDE, 9.2 - LOW, 13.4, WHITE, T).box(0, 0, 0, WIDE - 0.05, 0.5, 13.6, FOOT).box(0, 9.2, 0, WIDE, 0.4, 14, PALE).box(0, 9.6, 0, WIDE, 0.12, 13, ROOF);
    for (const s of [-1, 1]) {
      g.box(0, 5.2, s * 6.75, WIDE - 0.04, 0.25, 0.4, PALE);
      for (const x of [-5.6, -1.87, 1.87, 5.6]) pane(g, x, 1.4, s * 6.72, 2.2, 3.2, s, 2);
      for (const x of [-5.6, -1.87, 1.87, 5.6]) g.box(x, 6.3, s * 6.76, 2.6, 1.5, 0.14, GLASS, 0, LAMP).box(x, 6.08, s * 6.8, 2.9, 0.2, 0.24, EDGE);
      for (const z of [-3.4, 3.4]) g.box(s * 7.47, 6.3, z, 0.12, 1.5, 2.6, GLASS, 0, LAMP);
    }
  },
  // The end of it at the water: a round tower room over a broad base.
  marittimahead: (g) => {
    g.box(0, LOW, 0, 20, 8.6 - LOW, 20, WHITE, T).box(0, 0, 0, 20.2, 0.5, 20.2, FOOT).box(0, 8.6, 0, 20.6, 0.4, 20.6, PALE);
    g.box(0, 9, 0, 19.6, 0.12, 19.6, ROOF);
    g.cyl(0, 9.12, 0, 8, 8, 4, 20, WHITE, T).cyl(0, 13.12, 0, 8.4, 8.4, 0.4, 20, PALE).cyl(0, 13.52, 0, 7.8, 7.8, 0.12, 20, ROOF);
    g.cyl(0, 10.4, 0, 8.14, 8.14, 1.6, 20, GLASS, 0, LAMP);
    for (let k = 0; k < 10; k++) g.box(Math.sin((k / 10) * Math.PI * 2) * 8.05, 10.34, Math.cos((k / 10) * Math.PI * 2) * 8.05, 0.5, 1.72, 0.5, EDGE);
    for (const s of [-1, 1]) {
      for (const x of [-7.5, -2.5, 2.5, 7.5]) {
        pane(g, x, 1.4, s * 10.02, 3, 4.8, s, 3);
        g.box(s * 10.02, 1.4, x, 0.16, 4.8, 3, GLASS, 0, LAMP).box(s * 10.04, 1.18, x, 0.24, 0.2, 3.4, EDGE);
      }
    }
  },
};
