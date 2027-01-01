/** What grows and lies around an old building on ground below the street: its wall at street level, cycads, an olive and remains of walls. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<ArchKey, 'wallrail' | 'cycad' | 'olive' | 'oldwall' | 'stonebasin'>;

const STONE = 0xb7a483;
const BUFF = 0xcdbb98;
const GREY = 0x98928a;
const IRON = 0x3f4a55;
const BARK = 0x7b6854;
const FROND = 0x3f6b3c;
const YOUNG = 0x5b8446;
const SILVER = 0x8a9c78;
const SAGE = 0x74885f;

export const OLDGARDEN: Record<Key, (g: Geo) => void> = {
  // A low wall of stone with a rail on it, along the edge of ground below the street. No gap to the next one.
  wallrail: (g) => {
    g.box(0, 0, 0, 4, 0.72, 0.4, STONE).box(0, 0.72, 0, 4, 0.14, 0.46, BUFF);
    for (const x of [-1.33, 0, 1.33]) g.box(x, 0.86, 0, 0.07, 0.66, 0.07, IRON);
    g.box(0, 1.46, 0, 3.99, 0.06, 0.06, IRON);
  },
  // A short stout trunk and a wheel of stiff dark leaves.
  cycad: (g) => {
    g.cyl(0, 0, 0, 0.34, 0.27, 0.9, 6, BARK);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [reach, up] = k % 2 ? [1.1, 0.35] : [0.8, 0.85];
      const p = (out: number, y: number, side: number): number[] => [c * out - s * side, 0.9 + y, s * out + c * side];
      g.sheet(p(0, 0, 0), p(reach * 0.55, up * 0.8, 0.17), p(reach, up * 0.6, 0), k % 2 ? FROND : YOUNG).sheet(p(0, 0, 0), p(reach, up * 0.6, 0), p(reach * 0.55, up * 0.8, -0.17), k % 2 ? FROND : YOUNG);
    }
  },
  // A leaning trunk in two arms and a loose grey green crown.
  olive: (g) => {
    g.limb(0, 0, 0, 0.15, 1.5, 0.05, 0.24, BARK, 0.17).limb(0.15, 1.45, 0.05, -0.55, 2.5, 0.2, 0.15, BARK, 0.08).limb(0.15, 1.45, 0.05, 0.75, 2.6, -0.25, 0.14, BARK, 0.08);
    g.ball(-0.7, 2.9, 0.25, 1.05, 0.8, 1, SILVER).ball(0.8, 3, -0.3, 1, 0.85, 0.95, SAGE).ball(0.05, 3.35, 0.3, 0.95, 0.75, 0.9, SILVER);
  },
  // What is left of a wall: stones of uneven height.
  oldwall: (g) => {
    for (const [x, w, h, hex] of [[-1.15, 0.8, 1.15, STONE], [-0.38, 0.75, 0.65, GREY], [0.36, 0.72, 0.95, BUFF], [1.14, 0.84, 0.4, STONE]] as const) g.box(x, 0, 0, w, h, 0.66, hex, 0, 0, 0.94);
    g.box(-1.2, 1.15, 0, 0.45, 0.25, 0.55, GREY).box(0.9, 0, 0.55, 0.45, 0.3, 0.4, GREY);
  },
  // A carved stone basin on a square plinth.
  stonebasin: (g) => {
    g.box(0, 0, 0, 0.8, 0.55, 0.8, GREY).box(0, 0.55, 0, 0.62, 0.1, 0.62, BUFF);
    g.cyl(0, 0.65, 0, 0.25, 0.55, 0.45, 8, BUFF, 0, 0, false).cyl(0, 1.1, 0, 0.58, 0.58, 0.09, 8, BUFF);
  },
};
