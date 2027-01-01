/**
 * Messina: the other fronts of Piazza Antonello, which with the gallery close the round square. West, Palazzo dei
 * Leoni: an open loggia on paired columns over long steps, great arched windows and the stone eagle, behind it a long
 * block with a flat pale roof around three courts, richer along Corso Cavour. The curved fronts have the radius and
 * come in parts, like the gallery, which tools/cities/messina.json puts together.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { archFace, column, curve, flat, opening, rad, railing, sector, span, steps, type Curve, type P } from './gallery';

export type AntonelloKey = Extract<ArchKey, 'leonifront' | 'leonibay' | 'leoninorth' | 'leoniend' | 'leonistub' | 'leoniside' | 'leonirear' | 'leonimid' | 'leoniglass'>;

/** The radius of the gallery's helpers. */
const R = 31;
const WINDOW = 0x46596a;
const DARK = 0x3a3638;
const LAMP = 3;
/** Pale grey stone, and the flat roofs. */
const STONE = 0xd9d6cc;
const LIGHT = 0xeceae2;
const SHADE = 0xb9b5a9;
const BASE = 0xc6c2b6;
const ROOF = 0xe4ded0;

/** Half the angle of one part of the front of Leoni, and how far its middle lies behind the curve. */
export const LEONI = { half: rad(7.6), middle: 3.05 } as const;
/** The floor of the loggia above the ground of each part, which makes the three level with each other, and its steps. */
export const LOGGIA = { leonifront: 1.04, leonibay: 1.07, leoninorth: 0.9, steps: 7 } as const;
/** The back wall of the loggia, deep in shade. */
const DEEP = 0x6b655c;

/** One part of the loggia: steps, square pillars and paired columns, the great window above, the roof. */
function leoniFront(g: Geo, c: Curve, f: number, eagle: boolean, end: -1 | 0 | 1): void {
  const half = LEONI.half;
  const top = f + 13.2;
  const back = R + 4.2;
  sector(g, c, -half, half, R - 0.5, back, -1, f, BASE, 0, 2);
  steps(g, c, half, R - 0.5, f, LOGGIA.steps, 2);
  // The house behind the loggia and above it. Its first floor stands back, so that the great window lies deep.
  sector(g, c, -half, half, back, R + 8, -1, top, STONE, 0, 2);
  sector(g, c, -half, half, R + 0.7, back, f + 6.2, top, STONE, 0, 2);
  // The back wall of the loggia, in shade, with three tall doors.
  // On the same two chords as the house behind it, or the house would stand in front.
  flat(g, c, -half, 0, back - 0.02, f, f + 6.2, DEEP);
  flat(g, c, 0, half, back - 0.02, f, f + 6.2, DEEP);
  for (const u of [-2.9, 0, 2.9]) {
    archFace(g, c, span(u), back - 0.05, f, 1.5, f + 3.6, DARK);
    flat(g, c, span(u - 0.5), span(u + 0.5), back - 0.07, f + 3, f + 3.6, WINDOW, LAMP);
  }
  for (const e of [-1, 1]) {
    // Half a square pillar at each end, which makes a whole one with the neighbour, and a pair of columns beside it.
    const edge = e * half;
    sector(g, c, edge - (e > 0 ? span(0.45) : 0), edge + (e < 0 ? span(0.45) : 0), R - 0.15, R + 0.75, f, f + 5.8, LIGHT);
    for (const u of [1.05, 1.8]) column(g, c, e * span(u), R + 0.2, f, f + 5.8, 0.26);
    // The first floor: a pair of columns, half of it at each end.
    column(g, c, e * (half - span(0.3)), R - 0.25, f + 7.35, f + 12.3, 0.22);
    column(g, c, e * span(2.55), R - 0.25, f + 7.35, f + 12.3, 0.22);
  }
  // The entablature over the columns, then the first floor: a balustrade and the great arched window.
  sector(g, c, -half, half, R - 0.35, R + 0.7, f + 5.8, f + 7.1, LIGHT, 0, 2);
  sector(g, c, -half, half, R - 0.65, R + 0.7, f + 7.1, f + 7.35, LIGHT, 0, 2);
  railing(g, c, -span(2.2), span(2.2), R - 0.6, f + 7.35, 7, 2);
  opening(g, c, 0, half, R, 4.2, f + 7.35, f + 10.1, f + 12.4, 0.35, 0.65, [STONE, LIGHT, SHADE]);
  archFace(g, c, 0, R + 0.62, f + 7.35, 4.2, f + 10.1, WINDOW, LAMP);
  for (const u of [-0.75, 0.75]) flat(g, c, span(u - 0.08), span(u + 0.08), R + 0.58, f + 7.35, f + 11.9, LIGHT);
  flat(g, c, -span(2.1), span(2.1), R + 0.56, f + 10, f + 10.25, LIGHT);
  sector(g, c, -span(0.22), span(0.22), R - 0.3, R, f + 11.85, f + 12.4, SHADE);
  // Cornice, the low wall of the flat roof, and the roof.
  sector(g, c, -half, half, R - 0.7, R + 0.7, f + 12.4, f + 13.0, LIGHT, 0, 2);
  sector(g, c, -half, half, R - 0.3, R + 0.1, f + 13.0, f + 14.4, STONE, 0, 2);
  sector(g, c, -half, half, R + 0.1, R + 8, top, top + 0.2, ROOF, 0, 2);
  // Two rows of windows in the end of the front that turns the corner.
  if (end) {
    const at = (r: number, y: number): P => c(end * (half + span(0.03)), r, y);
    for (const r of [R + 2, R + 5.4]) {
      for (const [y, h] of [[7.6, 3.2], [1.2, 3]] as const) {
        if (y < 6 && r < back) continue;
        const [r0, r1] = end > 0 ? [r, r + 1.4] : [r + 1.4, r];
        g.quad(at(r0, f + y), at(r1, f + y), at(r1, f + y + h), at(r0, f + y + h), WINDOW, 0, LAMP);
      }
    }
  }
  if (!eagle) return;
  // The eagle with open wings on the roof line, over its plaque with a scroll at each side.
  const y = f + 14.4;
  const z = 0.35;
  sector(g, c, -span(2), span(2), R - 0.4, R + 0.2, y, y + 0.8, LIGHT);
  for (const e of [-1, 1]) {
    g.roll(e * 2.45, y + 0.45, z - 0.3, 0.45, 0.5, 8, LIGHT);
    g.limb(e * 0.3, y + 2, z - 0.3, e * 2.1, y + 3.1, z - 0.3, 0.32, BASE, 0.22);
    g.limb(e * 2.1, y + 3.1, z - 0.3, e * 3.1, y + 2.5, z - 0.3, 0.2, BASE, 0.08);
    for (const [u, low] of [[0.8, 1.1], [1.45, 1.5], [2.1, 1.85]] as const) {
      g.tri3([e * (u - 0.45), y + 2 + u * 0.55, z - 0.28], [e * u, y + low, z - 0.28], [e * (u + 0.5), y + 2.3 + u * 0.45, z - 0.28], SHADE, 0);
      g.tri3([e * (u + 0.5), y + 2.3 + u * 0.45, z - 0.32], [e * u, y + low, z - 0.32], [e * (u - 0.45), y + 2 + u * 0.55, z - 0.32], SHADE, 0);
    }
  }
  g.ball(0, y + 1.75, z - 0.3, 0.5, 0.95, 0.4, BASE).ball(0, y + 2.85, z - 0.15, 0.27, 0.3, 0.27, BASE).box(0, y + 2.75, z + 0.1, 0.14, 0.14, 0.3, SHADE).box(0, y + 0.8, z - 0.3, 0.9, 0.35, 0.5, SHADE);
}

/** A window with one face, on a wall that looks along z (`e` +1 or -1). */
function pane(g: Geo, x: number, y: number, z: number, e: 1 | -1, w: number, h: number): void {
  const [a, b] = [x - (e * w) / 2, x + (e * w) / 2];
  g.quad([a, y, z], [b, y, z], [b, y + h, z], [a, y + h, z], WINDOW, 0, LAMP);
}

/** A stretch of a palace wall along x, facing `e` (+1 or -1 along z): three rows of windows. */
function windows(g: Geo, w: number, at: number, e: 1 | -1, bays: number): void {
  for (let k = 0; k < bays; k++) {
    const x = -w / 2 + (w / bays) * (k + 0.5);
    for (const [y, h] of [[1.2, 2.8], [6, 3], [10.4, 2]] as const) pane(g, x, y, at + e * 0.02, e, 1.5, h);
  }
}

/** Walls of the block behind, `w` along x and `d` deep, with its flat roof and the low wall around it. */
function block(g: Geo, w: number, d: number): void {
  g.box(0, -1, 0, w, 14.4, d, STONE).box(0, 13.4, 0, w, 0.25, d, ROOF);
}

/** Along Corso Cavour: a base of great blocks with arches, half columns around arched windows, a heavy cornice. */
function corsoFront(g: Geo, bays = 3): void {
  const [w, d] = [(12.8 / 3) * bays, 10.6];
  block(g, w, d);
  const z = d / 2;
  windows(g, w, -z, -1, bays);
  g.box(0, -1, z + 0.1, w, 6.6, 0.2, BASE).box(0, 5.6, z + 0.25, w, 0.5, 0.5, LIGHT);
  g.box(0, 12.8, z + 0.3, w, 0.7, 0.6, LIGHT).box(0, 13.5, z, w, 1.1, 0.3, STONE);
  for (let k = 0; k < bays; k++) {
    const x = -w / 2 + (w / bays) * (k + 0.5);
    g.box(x, 0, z + 0.22, 2, 3.4, 0.06, DARK).roll(x, 3.4, z + 0.22, 1, 0.06, 10, DARK);
    g.box(x, 6.3, z + 0.03, 1.9, 3.6, 0.06, WINDOW, 0, LAMP).roll(x, 9.9, z + 0.03, 0.95, 0.06, 10, WINDOW);
    g.box(x, 11.2, z + 0.03, 1.5, 1.3, 0.06, WINDOW, 0, LAMP).box(x, 6.1, z + 0.3, 2.6, 0.9, 0.2, LIGHT);
  }
  for (let k = 0; k <= bays; k++) {
    const x = Math.max(-w / 2 + 0.4, Math.min(w / 2 - 0.4, -w / 2 + (w / bays) * k));
    g.cyl(x, 6.1, z + 0.2, 0.38, 0.32, 6, 6, LIGHT, 0, 0, false).box(x, 12.1, z + 0.25, 0.9, 0.7, 0.5, LIGHT);
  }
}

export const ANTONELLO: Record<AntonelloKey, (g: Geo) => void> = {
  leonifront: (g) => leoniFront(g, curve(-LEONI.middle), LOGGIA.leonifront, true, 0),
  leonibay: (g) => leoniFront(g, curve(-LEONI.middle), LOGGIA.leonibay, false, -1),
  leoninorth: (g) => leoniFront(g, curve(-LEONI.middle), LOGGIA.leoninorth, false, 1),
  leoniside: (g) => corsoFront(g),
  // Two bays of it at the north end, where the front takes the corner.
  leoniend: (g) => corsoFront(g, 2),
  // The plain back, to the west.
  leonirear: (g) => {
    block(g, 13.1, 8);
    windows(g, 13.1, 4, 1, 4);
    windows(g, 13.1, -4, -1, 4);
    g.box(0, 12.9, 0, 13.1, 0.4, 8.4, LIGHT);
    // The ends, of which the one at the north corner looks up Via Sant'Agostino.
    for (const e of [-1, 1]) {
      const x = e * 6.57;
      for (const z of [-2, 2]) {
        const [a, b] = [z + e * 0.75, z - e * 0.75];
        for (const [y, h] of [[1.2, 2.8], [6, 3], [10.4, 2]] as const) g.quad([x, y, a], [x, y, b], [x, y + h, b], [x, y + h, a], WINDOW, 0, LAMP);
      }
    }
  },
  // What closes the wing towards Via Sant'Agostino, beside the end of the front.
  leonistub: (g) => {
    block(g, 4.9, 8);
    windows(g, 4.9, 4, 1, 1);
    windows(g, 4.9, -4, -1, 1);
  },
  // Between the courts.
  leonimid: (g) => {
    block(g, 17.6, 8);
    windows(g, 17.6, 4, 1, 4);
    windows(g, 17.6, -4, -1, 4);
  },
  // The one of them with a roof of glass in stripes.
  leoniglass: (g) => {
    block(g, 17.6, 8);
    windows(g, 17.6, 4, 1, 4);
    windows(g, 17.6, -4, -1, 4);
    for (let k = -3; k <= 3; k++) g.box(k * 1.5, 13.65, 0, 1.1, 0.5, 6, 0x9fc0cd);
  },
};
