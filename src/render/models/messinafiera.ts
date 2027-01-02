/**
 * The south end of the Fiera park in Messina: the white tower with its dark red stairs on a long open hall, the covered
 * walkway beside it, the long building on the water, the old round platform and, up by the road, the pavilion of empty
 * frames. All of it is our own and simple. Posts and rails are thick enough not to flicker from far.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<ArchKey, 'fieratower' | 'fierahall' | 'fieracanopy' | 'fierawalk' | 'fierahouse' | 'fieradeck' | 'fierapavilion'>;

const WHITE = 0xf4f2ec;
const EDGE = 0xdedbd2;
const ROOF = 0xa7a8a4;
const PILE = 0xb7b4aa;
const RUST = 0x8c3a30;
const GLASS = 0x2f3f4d;
const WORN = 0xc3bcab;
const CHALK = 0xece9e0;
const FADED = 0xbf8d80;
/** Glow kind of windows, as in geometry.ts, which imports this file. */
const WINDOWS = 1;

/** White square posts at every crossing of these lines. */
function posts(g: Geo, xs: readonly number[], zs: readonly number[], y: number, high: number, thick: number, hex = WHITE): void {
  for (const x of xs) for (const z of zs) g.box(x, y, z, thick, high, thick, hex);
}

/** A flight of stairs as a slanting beam, closed on all sides: from one end to the other, `deep` wide around `z`. */
function flight(g: Geo, x0: number, y0: number, x1: number, y1: number, z: number, deep: number): void {
  // From left to right, whichever way it climbs.
  const [a, ya, b, yb] = x0 < x1 ? [x0, y0, x1, y1] : [x1, y1, x0, y0];
  const [f, r, t] = [z + deep / 2, z - deep / 2, 0.34];
  g.quad([a, ya, f], [b, yb, f], [b, yb, r], [a, ya, r], RUST);
  g.quad([a, ya - t, r], [b, yb - t, r], [b, yb - t, f], [a, ya - t, f], RUST);
  g.quad([a, ya - t, f], [b, yb - t, f], [b, yb, f], [a, ya, f], RUST);
  g.quad([b, yb - t, r], [a, ya - t, r], [a, ya, r], [b, yb, r], RUST);
  g.quad([a, ya - t, r], [a, ya - t, f], [a, ya, f], [a, ya, r], RUST);
  g.quad([b, yb - t, f], [b, yb - t, r], [b, yb, r], [b, yb, f], RUST);
}

/** A piece of the open hall: posts and a terrace on them, with a low white wall in front and behind. */
function hall(g: Geo, wide: number, xs: readonly number[]): void {
  posts(g, xs, [-5, 0, 5], 0, 4.1, 0.55);
  g.box(0, 4.05, 0, wide, 0.45, 11, WHITE);
  for (const z of [-5.3, 5.3]) g.box(0, 4.48, z, wide - 0.1, 0.65, 0.3, EDGE);
}

export const MESSINAFIERA: Record<Key, (g: Geo) => void> = {
  // Six open platforms on slender pillars, the dark red stairs going to and fro in front, and three pillars
  // that stand free above the roof with a dark red grid between them.
  fieratower: (g) => {
    hall(g, 12, [-5.5, -2, 2, 5.5]);
    const floors = [6.8, 9.1, 11.4, 13.7, 16, 18.3];
    // The front pillars end inside the roof, the back ones go on.
    posts(g, [-3.2, 0, 3.2], [1.9], 4.4, 13.75, 0.5);
    posts(g, [-3.2, 0, 3.2], [-1.9], 4.4, 16, 0.5);
    for (const y of floors) g.box(0, y - 0.32, 0, 7.6, 0.32, 5, WHITE);
    let y0 = 4.5;
    floors.forEach((y1, k) => {
      const s = k % 2 ? -1 : 1;
      flight(g, -s * 2.5, y0 + 0.02, s * 2.5, y1 - 0.04, 3.2, 1.1);
      // The landing at the head of the flight, from the platform out to it.
      g.box(s * 3.05, y1 - 0.24, 3.16, 1.1, 0.2, 1.2, RUST);
      y0 = y1;
    });
    for (const x of [-1.6, 1.6]) for (const dx of [-0.65, 0, 0.65]) g.box(x + dx, 18.25, -1.9, 0.16, 1.95, 0.16, RUST);
    for (const y of [19, 19.7]) for (const x of [-1.6, 1.6]) g.box(x, y, -1.9, 2.74, 0.18, 0.24, RUST);
  },
  // The hall goes on beside the tower.
  fierahall: (g) => hall(g, 9, [-3.9, 0.2]),
  // A lower flat roof on posts in front of it.
  fieracanopy: (g) => {
    posts(g, [-5.4, -1.8, 1.8, 5.4], [-1.9, 1.9], 0, 2.9, 0.34);
    g.box(0, 2.88, 0, 11.8, 0.32, 4.8, WHITE);
  },
  // A piece of the long covered walkway: a flat white roof on two rows of posts.
  fierawalk: (g) => {
    posts(g, [-2.15, 2.15], [-2.4, 2.4], 0, 3.15, 0.32);
    g.box(0, 3.12, 0, 8.5, 0.34, 5.6, WHITE);
  },
  // A third of the long low building on the water: on piles, white, one band of dark windows under a flat grey roof.
  fierahouse: (g) => {
    posts(g, [-3.5, 3.5], [-5.6, 0, 5.6], 0, 1.75, 0.7, PILE);
    g.box(0, 1.7, 0, 10, 0.4, 13.4, EDGE).box(0, 2.1, 0, 10, 3.1, 12.6, WHITE);
    for (const s of [-1, 1]) {
      g.box(0, 3.15, s * 6.33, 9.6, 1.3, 0.08, GLASS, 0, WINDOWS);
      g.box(s * 5.03, 3.15, 0, 0.08, 1.3, 11.6, GLASS, 0, WINDOWS);
    }
    g.box(0, 5.2, 0, 10, 0.35, 13.6, ROOF);
  },
  // The old round platform on the water: pale and worn, a large white patch in the middle and faded red rays.
  fieradeck: (g) => {
    g.cyl(0, 0, 0, 10.5, 11.5, 0.6, 14, PILE).cyl(0, 0.55, 0, 13.7, 14, 0.65, 28, WORN);
    const at = (a: number, r: number, y: number): number[] => [Math.cos(a) * r, y, Math.sin(a) * r];
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      g.quad(at(a + 0.05, 6.2, 1.25), at(a + 0.11, 12.6, 1.25), at(a - 0.11, 12.6, 1.25), at(a - 0.05, 6.2, 1.25), FADED);
    }
    g.cyl(0, 1.2, 0, 5.8, 5.8, 0.1, 22, CHALK);
  },
  // Three floors of open white frames like an empty shelf, closed at one end only, and a small tower of the same
  // frames beside the other end.
  fierapavilion: (g) => {
    posts(g, [-3.6, -0.2, 3.2, 6.6], [-3.3, 3.3], 0, 9.5, 0.42);
    for (const y of [3.1, 6.3, 9.45]) g.box(1.5, y, 0, 10.8, 0.34, 7.2, WHITE);
    g.box(7.05, 0, 0, 0.35, 9.82, 7.3, EDGE);
    posts(g, [-7, -4.9], [-1.15, 1.15], 0, 11.8, 0.34);
    for (const y of [3.05, 6.25, 9.4, 11.75]) g.box(-5.95, y, 0, 2.7, 0.28, 2.9, WHITE);
  },
};
