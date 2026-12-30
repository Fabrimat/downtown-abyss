/**
 * The large ships. A container ship is far too long for any hole, so it breaks between two of its hatches,
 * see sim/slices.ts. Bows look towards +z.
 */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, BOXED, CREAM, DARK, GLASS, LAMP, LIGHT, PANES, RED, SLATE, STEEL, T, WHITE, WINDOWS, WOOD, YELLOW } from './parts';

type Key = Extract<ArchKey, 'containership' | 'boxbay' | 'carferry' | 'ferryflap'>;

/** Paint below the water line, and the orange of everything that saves lives. */
const RUST = 0x9c3b33;
const RESCUE = 0xf07a2c;
/** Height of the band of rust, of the deck of a container ship, and of its hatches, where the cargo stands. */
const BAND = 0.6;
const DECK = 7;
export const HATCH = 8;
const KEEL = -1.4;
/** Where the middle of the first and of the last 24 m of a container ship lies. */
const STERN = -48;
const BOW = 48;

/** A cut through a hull: where it is, how high the deck lies there, and half of its width at the deck, at the band and at the keel. */
interface Rib {
  z: number;
  y: number;
  deck: number;
  band: number;
  keel: number;
  /** Below, the bow lies this much further back. */
  rake?: number;
}

/** A closed hull from the first rib to the last, from the stern to the bow. */
function hull(g: Geo, ribs: readonly Rib[], paint: number, tint: number, deck: number): void {
  const level = (r: Rib, k: number): readonly [half: number, y: number, z: number] => {
    const back = r.rake ?? 0;
    return k === 0 ? [r.keel, KEEL, r.z - back] : k === 1 ? [r.band, BAND, r.z - back * 0.7] : [r.deck, r.y, r.z];
  };
  for (let i = 0; i + 1 < ribs.length; i++) {
    const [a, b] = [ribs[i]!, ribs[i + 1]!];
    for (let k = 0; k < 2; k++) {
      const [hex, t] = k === 0 ? [RUST, 0] : [paint, tint];
      const [x0, y0, z0] = level(a, k);
      const [x1, y1, z1] = level(b, k);
      const [x2, y2, z2] = level(b, k + 1);
      const [x3, y3, z3] = level(a, k + 1);
      g.quad([x1, y1, z1], [x0, y0, z0], [x3, y3, z3], [x2, y2, z2], hex, t);
      g.quad([-x0, y0, z0], [-x1, y1, z1], [-x2, y2, z2], [-x3, y3, z3], hex, t);
    }
    const [d0, e0, f0] = level(a, 2);
    const [d1, e1, f1] = level(b, 2);
    g.quad([-d1, e1, f1], [d1, e1, f1], [d0, e0, f0], [-d0, e0, f0], deck);
    const [k0, , l0] = level(a, 0);
    const [k1, , l1] = level(b, 0);
    g.quad([-k0, KEEL, l0], [k0, KEEL, l0], [k1, KEEL, l1], [-k1, KEEL, l1], RUST);
  }
  // Both ends, as far as they are not a point.
  for (const [r, s] of [[ribs[0]!, -1], [ribs[ribs.length - 1]!, 1]] as const) {
    for (let k = 0; k < 2; k++) {
      const [x0, y0, z0] = level(r, k);
      const [x1, y1, z1] = level(r, k + 1);
      if (x0 + x1 < 0.02) continue;
      const [hex, t] = k === 0 ? [RUST, 0] : [paint, tint];
      g.quad([-s * x0, y0, z0], [s * x0, y0, z0], [s * x1, y1, z1], [-s * x1, y1, z1], hex, t);
    }
  }
}

/** The outline along most of a container ship. */
const MEET = { y: DECK, deck: 9, band: 8.8, keel: 8 } as const;

/** A low wall along the edge of the deck, on both sides, from one place to another. */
function rail(g: Geo, z0: number, z1: number, x = 8.82): void {
  for (const s of [-1, 1]) g.box(s * x, DECK - 0.05, (z0 + z1) / 2, 0.24, 1.05, z1 - z0, CREAM);
}

/** The frame between two bays, from which the lashings are tied. */
function lashing(g: Geo, z: number): void {
  for (const x of [-8, -2.75, 2.75, 8]) g.box(x, DECK - 0.05, z, 0.34, 5.2, 0.5, STEEL);
  g.box(0, DECK + 5.1, z, 16.4, 0.3, 0.9, STEEL);
}

/** Hatches with a dark gap around each of them. */
function hatch(g: Geo, z: number, d: number): void {
  for (const x of [-5.4, 0, 5.4]) g.box(x, DECK - 0.05, z, 5.1, HATCH - DECK, d, 0xa9593f);
}

const BOXES = [RED, 0x3a7ca5, 0xf0b23a, 0x4aa38a, CREAM, 0x8c6bb1, 0xe07f3a, 0x54697c] as const;

/** One row of containers across the ship, six wide, each stack as high as `high` says. `mix` gives other colours, and without it every row has its own. */
function bay(g: Geo, y: number, z: number, high: readonly number[], mix?: number): void {
  const nth = (c: number, k: number): number => (c * 3 + k * 5 + ((c * k) % 3) + (mix ?? 0)) % 8;
  high.forEach((n, c) => {
    const x = (c - 2.5) * 2.72;
    for (let k = 0; k < n; k++) {
      const own = mix === undefined ? BOXED + nth(c, k) : (c + k + mix) % 4 === 1 ? T : 0;
      g.box(x, y + k * 2.6, z, 2.56, 2.52, 6.2, own ? WHITE : BOXES[nth(c, k)]!, own);
    }
    // Doors on both ends, from the lowest to the highest.
    g.box(x, y + 0.3, z, 0.14, n * 2.6 - 0.7, 6.28, SLATE);
  });
}

const COATS = [0xe4574c, 0xf4b942, 0x2f8f9d, 0x6a4c93, 0x5b8e55, 0xe98a6b] as const;

export const SHIPS: Record<Key, (g: Geo) => void> = {
  containership: (g) => {
    hull(
      g,
      [
        { z: STERN - 12, y: DECK, deck: 7.6, band: 6.6, keel: 4.6, rake: -1.2 },
        { z: STERN - 8, y: DECK, deck: 8.9, band: 8.2, keel: 6.8 },
        { z: STERN - 2, ...MEET },
        { z: BOW - 12, ...MEET },
        { z: BOW - 3, y: 7.1, deck: 8.9, band: 8, keel: 6.6 },
        { z: BOW + 4, y: 7.7, deck: 7.4, band: 5.2, keel: 3.4, rake: 0.8 },
        { z: BOW + 9, y: 8.5, deck: 4.4, band: 2, keel: 1, rake: 1.9 },
        { z: BOW + 12, y: 9.1, deck: 0, band: 0, keel: 0, rake: 3.2 },
      ],
      WHITE,
      T,
      SLATE,
    );
    rail(g, STERN - 7, BOW - 3);
    // Three times the same row of hatches, each with other cargo.
    for (const [at, mix] of [[-24, 0], [0, 3], [24, 5]] as const) {
      for (const z of [-8, 0, 8]) hatch(g, at + z, 6.5);
      for (const z of [-4, 4]) lashing(g, at + z);
      bay(g, HATCH, at - 8, at ? [3, 4, 4, 4, 3, 3] : [3, 4, 4, 4, 3, 2], 1 + mix);
      bay(g, HATCH, at, at ? [4, 4, 3, 4, 4, 2] : [2, 4, 4, 3, 4, 4], 4 + mix);
      bay(g, HATCH, at + 8, at ? [2, 3, 4, 4, 4, 3] : [3, 3, 4, 4, 4, 3], 6 + mix);
    }
    hatch(g, BOW - 8, 6.5);
    lashing(g, BOW - 4);
    // Low enough to look over from the bridge.
    bay(g, HATCH, BOW - 8, [2, 3, 3, 2, 3, 2], 3);
    // A wall against the waves, the windlass with its two chains, and a mast with a light.
    g.box(0, 6.9, BOW - 1.6, 14.6, 3.1, 0.5, CREAM);
    g.roll(0, 8.7, BOW + 4.4, 0.75, 4.4, 8, DARK, 0, true).box(0, 7.4, BOW + 4.4, 1, 1.3, 1.2, STEEL);
    for (const x of [-1.5, 1.5]) g.box(x, 7.8, BOW + 7, 0.26, 0.95, 4, DARK);
    g.cyl(0, 7.4, BOW + 1.2, 0.32, 0.2, 8.6, 6, CREAM).box(0, 13.2, BOW + 1.2, 2.8, 0.2, 0.3, CREAM).box(0, 16, BOW + 1.2, 0.45, 0.45, 0.45, LIGHT, 0, ALWAYS);
    // Anchors, half in the hull, which leans inwards there.
    for (const s of [-1, 1]) g.box(s * 5.67, 4.4, BOW + 5.2, 1.46, 1.3, 0.9, DARK);
    hatch(g, STERN + 8, 6.5);
    lashing(g, STERN + 4);
    bay(g, HATCH, STERN + 8, [3, 4, 3, 4, 4, 3], 2);
    // The house: six decks, the bridge from side to side, and the windows that look over the cargo.
    g.box(0, DECK - 0.05, STERN - 0.6, 15, 14.1, 6.6, CREAM, 0, WINDOWS);
    for (const y of [9.6, 12.4, 15.2]) g.box(0, y, STERN - 0.6, 15.6, 0.28, 7.2, WHITE, T);
    g.box(0, 21, STERN - 0.4, 17.8, 0.45, 7.6, WHITE, T).box(0, 21.45, STERN, 11.6, 2.4, 5.4, CREAM).box(0, 22, STERN + 0.1, 11.9, 1.2, 5.5, GLASS, 0, LAMP).box(0, 23.85, STERN, 12.6, 0.4, 6.2, WHITE, T);
    for (const s of [-1, 1]) g.box(s * 8.5, 21.4, STERN + 0.8, 0.7, 1.4, 3.4, CREAM).box(s * 8.5, 22.8, STERN + 0.8, 0.4, 0.4, 0.4, s > 0 ? 0x59d08a : 0xff6b57, 0, ALWAYS);
    g.box(0, 24.2, STERN, 0.5, 3.4, 0.5, STEEL).box(0, 26.4, STERN + 0.1, 4.4, 0.35, 0.5, CREAM).box(0, 27.55, STERN, 0.45, 0.45, 0.45, LIGHT, 0, ALWAYS);
    // The funnel in the colour of the line, with a boat on its slide beside it.
    g.box(0, DECK - 0.05, STERN - 7, 6.4, 13, 4.2, WHITE, T, 0, 0.88).box(0, 19.9, STERN - 7, 5.9, 1.9, 3.9, DARK, 0, 0, 0.94).box(0, 14, STERN - 7, 6.1, 1.5, 4.24, CREAM, 0, 0, 0.99);
    for (const x of [-1.3, 1.3]) g.cyl(x, 21.7, STERN - 7, 0.45, 0.45, 1.2, 7, STEEL);
    g.box(5.6, DECK - 0.05, STERN - 7.2, 2.2, 2.6, 5.6, STEEL, 0, 0, 1, 0.8).box(5.6, 9.6, STERN - 7.6, 1.9, 1.6, 5, RESCUE, 0, 0, 0.7, 0.86).box(-5.6, DECK - 0.05, STERN - 7.2, 2.4, 1.8, 3.4, STEEL);
  },
  /** The same row in a yard, in other colours every time. */
  boxbay: (g) => bay(g, 0, 0, [3, 4, 4, 3, 4, 2]),
  /**
   * One ship, the same at both ends, so that it never has to turn round: doors for cars in both, a bridge above
   * each, and between them a single long house under a sun deck.
   */
  carferry: (g) => {
    const half: Rib[] = [
      { z: 0, y: 4, deck: 7, band: 6.7, keel: 5.6 },
      { z: 19, y: 4, deck: 7, band: 6.5, keel: 5 },
      { z: 27, y: 4.1, deck: 6.2, band: 5.2, keel: 3.4, rake: 0.5 },
      { z: 31.6, y: 4.2, deck: 4.4, band: 3.4, keel: 1.6, rake: 1.6 },
    ];
    const aft = half.slice(1).reverse().map((r) => ({ ...r, z: -r.z, rake: -(r.rake ?? 0) }));
    hull(g, [...aft, ...half], WHITE, T, SLATE);
    // A white belt all along, and the fender below it.
    for (const s of [-1, 1]) g.box(s * 6.93, 2.4, 0, 0.4, 0.7, 38, CREAM).box(s * 6.83, 1.1, 0, 0.58, 0.4, 37, DARK);
    // The car deck behind its walls, closed above. Its ends are open: dark inside, with a yellow frame.
    g.box(0, 3.95, 0, 13.4, 4.2, 48, CREAM);
    for (const s of [-1, 1]) {
      for (const x of [-5.5, 5.5]) g.box(x, 3.95, s * 25.2, 1.9, 4.2, 2.5, CREAM);
      g.box(0, 7.25, s * 25.2, 9.2, 0.9, 2.5, CREAM).box(0, 4.15, s * 24.03, 9.1, 3.1, 0.14, 0x1d222c);
      for (const x of [-4.35, 4.35]) g.box(x, 4.05, s * 26.5, 0.4, 3.2, 0.16, YELLOW);
      g.box(0, 7.22, s * 26.5, 9.1, 0.4, 0.16, YELLOW).box(-2.4, 7.7, s * 26.5, 0.5, 0.5, 0.14, LIGHT, 0, LAMP).box(2.4, 7.7, s * 26.5, 0.5, 0.5, 0.14, LIGHT, 0, LAMP);
    }
    // Portholes along the cars, large panes along the saloon above.
    for (const s of [-1, 1]) for (let z = -21; z <= 21; z += 3.5) g.box(s * 6.72, 5.6, z, 0.1, 0.9, 1.1, GLASS);
    g.box(0, 8.12, 0, 14, 0.3, 53, WHITE, T).box(0, 8.42, 0, 12, 2.9, 44, CREAM).box(0, 8.95, 0, 12.12, 1.5, 42.6, GLASS, 0, PANES);
    for (let z = -19; z <= 19; z += 3.8) g.box(0, 8.9, z, 12.2, 1.6, 0.4, CREAM);
    for (const s of [-1, 1]) for (const z of [-13, -4.5, 4.5, 13]) g.box(s * 6.5, 9.7, z, 1, 0.95, 5, RESCUE, 0, 0, 0.78, 0.86);
    // The sun deck: planks, a rail, benches, and those who like the wind.
    g.box(0, 11.3, 0, 13.2, 0.26, 46, WHITE, T).box(0, 11.56, 0, 12.2, 0.12, 44.6, WOOD);
    for (const s of [-1, 1]) g.box(s * 6.4, 11.5, 0, 0.14, 0.95, 45.6, CREAM);
    for (const z of [-11.6, -8.4, 8.4, 11.6]) for (const x of [-3.6, 3.6]) g.box(x, 11.66, z, 3.4, 0.5, 0.7, 0xf0dcb4);
    [[-4.6, -11.6], [-3.4, -11.6], [3.1, -8.4], [4.3, 8.4], [-3.1, 8.4], [4.2, 11.6], [5.4, 3.6], [-5.4, -3], [5.4, -5.6]].forEach(([x, z], k) => {
      const y = k < 6 ? 12.14 : 11.66;
      g.box(x!, y, z!, 0.5, k < 6 ? 0.7 : 1.15, 0.36, COATS[k % 6]!, 0, 0, 0.8).box(x!, y + (k < 6 ? 0.7 : 1.15), z!, 0.32, 0.34, 0.32, WHITE, 2);
    });
    // A bridge above each door.
    for (const s of [-1, 1]) {
      g.box(0, 11.5, s * 19, 8.4, 2.5, 4.4, CREAM).box(0, 12.35, s * 19.1, 8.54, 1.1, 4.5, GLASS, 0, LAMP).box(0, 14, s * 19, 9.4, 0.3, 5.4, WHITE, T);
      g.box(0, 14.3, s * 18.4, 0.26, 2, 0.26, STEEL).box(0, 15.5, s * 18.4, 2.2, 0.2, 0.3, CREAM).box(0, 16.3, s * 18.4, 0.34, 0.34, 0.34, LIGHT, 0, ALWAYS);
    }
    // Two funnels, side by side in the middle.
    for (const x of [-3, 3]) g.box(x, 11.6, 0, 1.9, 4.1, 4.2, WHITE, T, 0, 0.86, 0.8).box(x, 13.1, 0, 1.94, 0.8, 4.08, CREAM, 0, 0, 0.97, 0.96).box(x, 15.65, 0, 1.72, 0.8, 3.5, DARK, 0, 0, 0.94);
  },
  /** The flap that closes a door, and that the cars drive over when it is down. Its hinge is at -z. */
  ferryflap: (g) => {
    g.box(0, 0, 0, 8.4, 0.3, 7, 0x6b7380);
    for (const x of [-4.05, 4.05]) g.box(x, 0.28, 0, 0.26, 0.3, 6.9, YELLOW);
    for (let k = 0; k < 5; k++) g.box(0, 0.28, -2.8 + k * 1.4, 7.4, 0.07, 0.16, STEEL);
    g.box(0, 0.05, 3.42, 8.1, 0.32, 0.22, YELLOW);
  },
};
