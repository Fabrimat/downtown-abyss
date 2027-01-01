/**
 * Messina: the other fronts of Piazza Antonello, which with the gallery close the round square. West, Palazzo dei
 * Leoni: an open loggia on paired columns over long steps, great arched windows and the stone eagle, behind it a long
 * block with a flat pale roof around three courts, richer along Corso Cavour. The curved fronts have the radius and
 * come in parts, like the gallery, which tools/cities/messina.json puts together.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import {archFace, column, curve, flat, rad, railing, sector, span, steps, type Curve } from './gallery';

export type AntonelloKey = Extract<ArchKey, 'leonifront' | 'leonibay' | 'leoniside' | 'leonirear' | 'leonimid' | 'leoniglass'>;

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
/** The floor of the loggia above the ground, and its steps. */
export const LOGGIA = { floor: 0.95, steps: 6 } as const;

/** One part of the loggia: steps, paired columns at both sides of a bay, the great window above, the roof. */
function leoniFront(g: Geo, c: Curve, eagle: boolean): void {
  const f = LOGGIA.floor;
  const half = LEONI.half;
  const top = f + 13.2;
  sector(g, c, -half, half, R - 0.5, R + 3, -1, f, BASE, 0, 2);
  steps(g, c, half, R - 0.5, f, LOGGIA.steps, 2);
  // The house behind the loggia and above it.
  sector(g, c, -half, half, R + 3, R + 8, -1, top, STONE, 0, 2);
  sector(g, c, -half, half, R, R + 3, f + 6.2, top, STONE, 0, 2);
  archFace(g, c, 0, R + 2.96, f, 2.4, f + 3.6, DARK);
  flat(g, c, -span(0.7), span(0.7), R + 2.94, f + 0.1, f + 2.8, WINDOW, LAMP);
  for (const e of [-1, 1]) {
    // Half a pair at each end, which makes a whole one with the neighbour; at the ends of the front a square pillar.
    column(g, c, e * (half - span(0.45)), R + 0.2, f, f + 5.8, 0.33);
    flat(g, c, e * span(2.7) - span(0.55), e * span(2.7) + span(0.55), R + 2.95, f + 0.9, f + 4.4, WINDOW, LAMP);
    sector(g, c, e * half - (e > 0 ? span(0.55) : 0), e * half + (e < 0 ? span(0.55) : 0), R - 0.2, R, f + 7.3, top - 0.9, LIGHT);
  }
  // The entablature over the columns, then the first floor: a balustrade and the great arched window.
  sector(g, c, -half, half, R - 0.35, R + 0.1, f + 5.8, f + 7.1, LIGHT, 0, 2);
  sector(g, c, -half, half, R - 0.65, R, f + 7.1, f + 7.35, LIGHT, 0, 2);
  railing(g, c, -span(2.3), span(2.3), R - 0.6, f + 7.35, 7, 2);
  archFace(g, c, 0, R - 0.06, f + 7.35, 3.9, f + 10.1, LIGHT);
  archFace(g, c, 0, R - 0.12, f + 7.35, 3.1, f + 10.1, WINDOW, LAMP);
  flat(g, c, -span(0.08), span(0.08), R - 0.14, f + 7.35, f + 11.6, LIGHT);
  for (const e of [-1, 1]) column(g, c, e * span(2.6), R - 0.22, f + 7.35, f + 12.2, 0.2);
  // Cornice, the low wall of the flat roof, and the roof.
  sector(g, c, -half, half, R - 0.7, R, f + 12.3, f + 13.0, LIGHT, 0, 2);
  sector(g, c, -half, half, R - 0.3, R + 0.1, f + 13.0, f + 14.4, STONE, 0, 2);
  sector(g, c, -half, half, R + 0.1, R + 8, top, top + 0.2, ROOF, 0, 2);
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

/** A stretch of a palace wall along x, facing `e` (+1 or -1 along z): three rows of windows. */
function windows(g: Geo, w: number, at: number, e: 1 | -1, bays: number): void {
  for (let k = 0; k < bays; k++) {
    const x = -w / 2 + (w / bays) * (k + 0.5);
    for (const [y, h] of [[1.2, 2.8], [6, 3], [10.4, 2]] as const) g.box(x, y, at + e * 0.03, 1.5, h, 0.06, WINDOW, 0, LAMP);
  }
}

/** Walls of the block behind, `w` along x and `d` deep, with its flat roof and the low wall around it. */
function block(g: Geo, w: number, d: number): void {
  g.box(0, -1, 0, w, 14.4, d, STONE).box(0, 13.4, 0, w, 0.25, d, ROOF);
}

export const ANTONELLO: Record<AntonelloKey, (g: Geo) => void> = {
  leonifront: (g) => leoniFront(g, curve(-LEONI.middle), true),
  leonibay: (g) => leoniFront(g, curve(-LEONI.middle), false),
  // Along Corso Cavour: a base of great blocks with arches, half columns around arched windows, a heavy cornice.
  leoniside: (g) => {
    const [w, d] = [12.8, 10.6];
    block(g, w, d);
    const z = d / 2;
    windows(g, w, -z, -1, 3);
    g.box(0, -1, z + 0.1, w, 6.6, 0.2, BASE).box(0, 5.6, z + 0.25, w, 0.5, 0.5, LIGHT);
    g.box(0, 12.8, z + 0.3, w, 0.7, 0.6, LIGHT).box(0, 13.5, z, w, 1.1, 0.3, STONE);
    for (let k = 0; k < 3; k++) {
      const x = (k - 1) * (w / 3);
      g.box(x, 0, z + 0.22, 2, 3.4, 0.06, DARK).roll(x, 3.4, z + 0.22, 1, 0.06, 10, DARK);
      g.box(x, 6.3, z + 0.03, 1.9, 3.6, 0.06, WINDOW, 0, LAMP).roll(x, 9.9, z + 0.03, 0.95, 0.06, 10, WINDOW);
      g.box(x, 11.2, z + 0.03, 1.5, 1.3, 0.06, WINDOW, 0, LAMP).box(x, 6.1, z + 0.3, 2.6, 0.9, 0.2, LIGHT);
    }
    for (let k = 0; k <= 3; k++) {
      const x = Math.max(-w / 2 + 0.4, Math.min(w / 2 - 0.4, -w / 2 + (w / 3) * k));
      g.cyl(x, 6.1, z + 0.2, 0.38, 0.32, 6, 6, LIGHT, 0, 0, false).box(x, 12.1, z + 0.25, 0.9, 0.7, 0.5, LIGHT);
    }
  },
  // The plain back, to the west.
  leonirear: (g) => {
    block(g, 13.1, 8);
    windows(g, 13.1, 4, 1, 4);
    windows(g, 13.1, -4, -1, 4);
    g.box(0, 12.9, 0, 13.1, 0.4, 8.4, LIGHT);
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
