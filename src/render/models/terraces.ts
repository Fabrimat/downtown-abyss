/**
 * Houses of a real city that stand wall to wall, as they were built early in the 20th century: high openings below,
 * tall windows with a frame of stone, a cornice, balconies, and a terrace or tiles on top. Beside them the plain blocks
 * of flats of later years. Not one of them is a house that exists.
 *
 * Every piece has the size that the map gives it, and still nothing in it is stretched: see `SLICE` in parts.ts. What
 * belongs to a side is only there if nobody has built against it, so that pieces in a row are one house.
 */
import type { ArchKey } from '../../sim/archetypes';
import { NOTCH, SIDE, TERRACE } from '../../sim/plan/terraces';
import type { Geo } from '../geometry';
import { CREAM, SLICE, STEEL, T, WHITE, plate } from './parts';

type Key = Extract<ArchKey, 'casa' | 'canto' | 'condominio'>;

/** Glow kinds, as in geometry.ts, which imports this file: rows of windows, and openings at the street. */
const STOREYS = 6;
const GATES = 7;

const STONE = 0xf3e9d8;
const PALE = 0xfaf4e6;
const PLAIN = 0xe9e6df;
const DECK = 0xc79f86;
const GREY = 0xb5b0a6;
const TILE = 0xc06a48;
const IRON = 0x4a5358;
const DARK = 0x8f8778;
const TANK = 0xe8edf0;
const BLUE = 0x4d7fa3;
const CLOTH = 0x3f7f63;
const LINEN = [0xf7f4ec, 0x7fa8c9, 0xf7f4ec, 0xd98a6a, 0xe9d9a0, 0xf7f4ec] as const;

const { size, high, street, attic } = TERRACE;
const H = size / 2;
/** Where the uppermost floor ends. */
const WALL = high - attic;
/** Floors with balconies. Higher up nobody misses them, and simple graphics do without the last ones. */
const ROWS = [2, 3, 4] as const;
const LAST = 5;

/** A wall seen from above, with its outside on the right of the way from (x0, z0) to (x1, z1), and which side it is. */
interface Edge {
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  /** One bit of `SIDE`, or 0 for a side that is always open. */
  readonly side: number;
  /** Metres that a ledge goes on beyond either end, per metre that it stands out: it closes the corner. */
  readonly from: number;
  readonly to: number;
}

/** Against the clock as seen from above. */
const BOX: readonly Edge[] = [
  { x0: -H, z0: H, x1: H, z1: H, side: 0, from: 0, to: 0 },
  { x0: H, z0: H, x1: H, z1: -H, side: SIDE.right, from: 1, to: 0 },
  { x0: H, z0: -H, x1: -H, z1: -H, side: SIDE.back, from: 0, to: 0 },
  { x0: -H, z0: -H, x1: -H, z1: H, side: SIDE.left, from: 0, to: 1 },
];
const SLANT = Math.tan(Math.PI / 8);
const CORNER: readonly Edge[] = [
  { x0: -H, z0: H, x1: H - NOTCH, z1: H, side: 0, from: 0, to: SLANT },
  { x0: H - NOTCH, z0: H, x1: H, z1: H - NOTCH, side: 0, from: SLANT, to: SLANT },
  { x0: H, z0: H - NOTCH, x1: H, z1: -H, side: 0, from: SLANT, to: 0 },
  { x0: H, z0: -H, x1: -H, z1: -H, side: SIDE.back, from: 0, to: 0 },
  { x0: -H, z0: -H, x1: -H, z1: H, side: SIDE.left, from: 0, to: 1 },
];

/** What of a piece is there: bits of `SIDE`, and the least number of floors. */
function only(g: Geo, bits: number, floors: number, draw: () => void): void {
  g.hinge = bits + floors * 32;
  draw();
  g.hinge = 0;
}

/** A ledge along a wall between two heights, `inn` metres behind it and `out` in front of it. */
function ledge(g: Geo, e: Edge, y0: number, y1: number, inn: number, out: number, hex: number, tint = 0, inside = false): void {
  const l = Math.hypot(e.x1 - e.x0, e.z1 - e.z0);
  const [ux, uz] = [(e.x1 - e.x0) / l, (e.z1 - e.z0) / l];
  const [nx, nz] = [-uz, ux];
  const at = (end: boolean, off: number, y: number): number[] => {
    const more = Math.max(off, 0) * (end ? e.to : -e.from);
    return [(end ? e.x1 : e.x0) + ux * more + nx * off, y, (end ? e.z1 : e.z0) + uz * more + nz * off];
  };
  // A narrow one slopes down from the wall, which saves its upper side.
  const flat = inside || out > 0.18;
  if (flat) g.quad(at(false, out, y0), at(true, out, y0), at(true, out, y1), at(false, out, y1), hex, tint);
  g.quad(at(false, out, flat ? y1 : y0), at(true, out, flat ? y1 : y0), at(true, -inn, y1), at(false, -inn, y1), hex, tint);
  if (inside) g.quad(at(true, -inn, y0), at(false, -inn, y0), at(false, -inn, y1), at(true, -inn, y1), hex, tint);
  else g.quad(at(true, out, y0), at(false, out, y0), at(false, 0, y0), at(true, 0, y0), hex, tint);
  // Its ends, where the next side is not open.
  for (const end of [false, true]) {
    if (end ? e.to : e.from) continue;
    const p = [at(end, out, y0), at(end, out, y1), at(end, -inn, y1), at(end, -inn, y0)] as const;
    if (!flat) {
      g.tri3(p[0], end ? p[3] : p[2], end ? p[2] : p[3], hex, 0, tint);
      continue;
    }
    if (end) g.quad(p[0], p[3], p[2], p[1], hex, tint);
    else g.quad(p[0], p[1], p[2], p[3], hex, tint);
  }
}

/** Walls from the street up to the cornice, and what one sees from below when they fall. */
function walls(g: Geo, edges: readonly Edge[], modern: boolean): void {
  for (const { x0, z0, x1, z1, side } of edges) {
    const cut = edges === CORNER && side === 0;
    g.moving = () => (modern ? SLICE.modern : cut ? SLICE.cut : SLICE.plain);
    g.quad([x0, 0, z0], [x1, 0, z1], [x1, street, z1], [x0, street, z0], modern ? PLAIN : STONE, T, GATES);
    g.quad([x0, street, z0], [x1, street, z1], [x1, WALL, z1], [x0, WALL, z0], WHITE, T, STOREYS);
  }
  g.moving = () => SLICE.plain;
  const [a, ...rest] = edges.map(({ x0, z0 }) => [x0, 0, z0]);
  for (let k = 0; k + 1 < rest.length; k++) g.tri3(a!, rest[k + 1]!, rest[k]!, DARK, 0);
}

/** A lid over all walls. */
function lid(g: Geo, edges: readonly Edge[], y: number, hex: number): void {
  const [a, ...rest] = edges.map(({ x0, z0 }) => [x0, y, z0]);
  for (let k = 0; k + 1 < rest.length; k++) g.tri3(a!, rest[k]!, rest[k + 1]!, hex, 0);
}

/** A slab with something to hold on to, on the floor that `only` asks for. There is another one on the other side of the middle. */
function balcony(g: Geo, w: number, deep: number, hex: number): void {
  const [x, low, y, top, z] = [w / 2, 0.04, 0.2, 1.15, H + deep];
  for (const s of [-1, 1]) {
    g.moving = () => (s < 0 ? SLICE.left : SLICE.right);
    g.quad([-x, low, z], [x, low, z], [x, y, z], [-x, y, z], PALE).quad([-x, y, z], [x, y, z], [x, y, H], [-x, y, H], PALE).quad([x, low, z], [-x, low, z], [-x, low, H], [x, low, H], PALE);
    for (const [ax, az, bx, bz] of [[-x, z, x, z], [-x, H, -x, z], [x, z, x, H]] as const) {
      const p = [[ax, y, az], [bx, y, bz], [bx, top, bz], [ax, top, az]] as const;
      g.quad(p[0], p[1], p[2], p[3], hex).quad(p[1], p[0], p[3], p[2], hex);
    }
  }
  g.moving = () => SLICE.plain;
}

/**
 * A house for the stairs to the terrace, and with better graphics tanks for water, an aerial, the washing and a roof of
 * cloth. Not everybody has them. Each of them is either in the middle or close to an edge, never in between: see `SLICE`.
 */
function onTop(g: Geo): void {
  const put = (move: number, draw: () => void): void => {
    g.moving = () => move;
    only(g, SIDE.flat, 2, draw);
    g.moving = () => SLICE.plain;
  };
  const y = WALL;
  put(SLICE.some, () => g.box(-0.8, WALL, -0.9, 2.5, 2.1, 2.2, WHITE, T).box(-0.8, WALL + 2.1, -0.9, 2.7, 0.15, 2.4, GREY));
  g.extrasFromHere();
  put(SLICE.tank, () => {
    for (const [z, hex] of [[-4.4, TANK], [-3.3, BLUE]] as const) g.cyl(-4.2, y, z, 0.55, 0.5, 1.5, 6, hex);
  });
  put(SLICE.aerial, () => {
    const [x, z, top] = [4.2, -4.2, y + 2.5];
    g.sheet([x - 0.06, y, z], [x + 0.06, y, z], [x, top + 0.2, z], STEEL);
    plate(g, [x - 0.04, top, z - 0.75], [x + 0.04, top, z - 0.75], [x + 0.04, top, z + 0.75], [x - 0.04, top, z + 0.75], STEEL);
    for (const k of [-0.6, -0.2, 0.2, 0.6]) {
      const w = 0.5 - 0.12 * k;
      g.sheet([x - w, top + 0.02, z + k - 0.04], [x + w, top + 0.02, z + k - 0.04], [x, top + 0.02, z + k + 0.06], STEEL);
    }
  });
  put(SLICE.wash, () => {
    for (const z of [-2.4, 2.4]) g.sheet([-4.18, y, z], [-4.02, y, z], [-4.1, y + 2, z], STEEL).sheet([-4.65, y + 1.95, z], [-3.55, y + 1.95, z], [-4.1, y + 1.7, z], STEEL);
    LINEN.forEach((hex, k) => {
      const [x, z, w] = [k % 2 ? -3.65 : -4.55, -1.75 + k * 0.7, k % 3 ? 0.6 : 0.95];
      plate(g, [x, y + 0.75, z - w / 2], [x, y + 0.75, z + w / 2], [x, y + 1.87, z + w / 2], [x, y + 1.87, z - w / 2], hex);
    });
  });
  put(SLICE.shade, () => {
    for (const x of [-2.2, 2.2]) g.sheet([x - 0.08, y, 5], [x + 0.08, y, 5], [x, y + 2.1, 5], WHITE).sheet([x - 0.08, y, 3], [x + 0.08, y, 3], [x, y + 2.4, 3], WHITE);
    for (let k = 0; k < 5; k++) {
      const [a, b] = [-2.3 + k * 0.92, -2.3 + (k + 1) * 0.92];
      plate(g, [a, y + 2, 5.1], [b, y + 2, 5.1], [b, y + 2.4, 2.9], [a, y + 2.4, 2.9], k % 2 ? CREAM : CLOTH);
    }
  });
}

function terrace(g: Geo, edges: readonly Edge[], deck: number): void {
  only(g, SIDE.flat, 0, () => lid(g, edges, WALL, deck));
  for (const e of edges) only(g, SIDE.flat | e.side, 0, () => ledge(g, e, WALL, high, 0.24, 0, WHITE, T, true));
}

/** String course and cornice. */
function ledges(g: Geo, edges: readonly Edge[], modern: boolean): void {
  for (const e of edges) {
    if (!modern) only(g, e.side, 2, () => ledge(g, e, street - 0.14, street + 0.18, 0, 0.16, PALE));
    only(g, e.side, 0, () => ledge(g, e, WALL - 0.22, WALL + 0.12, 0.1, modern ? 0.2 : 0.5, modern ? GREY : PALE));
  }
}

const EAVES = WALL + 0.13;
const RIDGE = high + 0.75;
/** How far the tiles stand out. */
const OUT = 0.55;

export const TERRACES: Record<Key, (g: Geo) => void> = {
  casa: (g) => {
    g.moving = () => SLICE.plain;
    walls(g, BOX, false);
    ledges(g, BOX, false);
    terrace(g, BOX, DECK);
    // The ridge runs along the street, and moves to the back wall where another house leans against it.
    g.moving = (y) => (y > RIDGE - 0.1 ? SLICE.ridge : SLICE.plain);
    only(g, SIDE.tiles, 0, () => {
      g.quad([-H, EAVES, H + OUT], [H, EAVES, H + OUT], [H, RIDGE, 0], [-H, RIDGE, 0], TILE);
      for (const x of [H, -H]) {
        // As far as the edge of the tiles: that is where the two meet, however deep the house is.
        const [front, back, top, edge, far] = [[x, WALL, H], [x, WALL, -H], [x, RIDGE, 0], [x, EAVES, H + OUT], [x, EAVES, -H - OUT]] as const;
        const face = (a: readonly number[], b: readonly number[], c: readonly number[]): void => void (x > 0 ? g.tri3(a, b, c, WHITE, 0, T) : g.tri3(a, c, b, WHITE, 0, T));
        face(front, back, top);
        face(front, top, edge);
        // Another house that leans against the back has no tiles above it.
        only(g, SIDE.tiles | SIDE.back, 0, () => face(back, far, top));
        g.hinge = SIDE.tiles;
      }
      // Up to the ridge at the back: the whole wall where that is the highest place, and under the tiles where it is not.
      g.quad([H, WALL, -H], [-H, WALL, -H], [-H, RIDGE, 0], [H, RIDGE, 0], WHITE, T);
    });
    only(g, SIDE.tiles | SIDE.back, 0, () => g.quad([H, EAVES, -H - OUT], [-H, EAVES, -H - OUT], [-H, RIDGE, 0], [H, RIDGE, 0], TILE));
    for (const n of ROWS) only(g, 0, n, () => balcony(g, 2, n === 2 ? 1 : 0.8, IRON));
    onTop(g);
    only(g, 0, LAST, () => balcony(g, 2, 0.8, IRON));
    g.moving = () => 0;
  },
  // It looks at two streets, with the corner between them cut off.
  canto: (g) => {
    g.moving = () => SLICE.plain;
    walls(g, CORNER, false);
    ledges(g, CORNER, false);
    terrace(g, CORNER, DECK);
    only(g, SIDE.tiles, 0, () => {
      CORNER.forEach((e, k) => {
        const next = CORNER[(k + 1) % CORNER.length]!;
        g.tri3([e.x0, WALL, e.z0], [next.x0, WALL, next.z0], [0, RIDGE, 0], TILE, 0);
      });
    });
    // On every floor a balcony goes around the corner.
    const round = (): void => {
      const [y, far] = [0.24, 0.95];
      const e = CORNER[1]!;
      ledge(g, e, y - 0.18, y, 0, far, PALE);
      const way = [[e.x0, e.z0], [e.x0 + far * SLANT, e.z0 + far], [e.x1 + far, e.z1 + far * SLANT], [e.x1, e.z1]] as const;
      for (let k = 0; k < 3; k++) {
        const [[ax, az], [bx, bz]] = [way[k]!, way[k + 1]!];
        const c = [[ax, y, az], [bx, y, bz], [bx, y + 0.95, bz], [ax, y + 0.95, az]] as const;
        g.quad(c[0], c[1], c[2], c[3], IRON).quad(c[1], c[0], c[3], c[2], IRON);
      }
    };
    g.moving = () => SLICE.storey;
    for (const n of ROWS) only(g, 0, n, round);
    onTop(g);
    g.moving = () => SLICE.storey;
    only(g, 0, LAST, round);
    g.moving = () => 0;
  },
  // Long balconies on every floor, and nothing else.
  condominio: (g) => {
    g.moving = () => SLICE.plain;
    walls(g, BOX, true);
    ledges(g, BOX, true);
    terrace(g, BOX, GREY);
    for (let k = 1; k <= 6; k++) {
      g.moving = () => SLICE.level;
      only(g, 0, k + 1, () => {
        // Right on the ground a corner would go down with the foundation.
        const [x, z, y] = [H - 0.9, H + 1.15, 0.02];
        g.quad([-x, y, z], [x, y, z], [x, y + 1, z], [-x, y + 1, z], PLAIN, T).quad([x, y + 0.12, z], [-x, y + 0.12, z], [-x, y + 1, z], [x, y + 1, z], GREY);
        g.quad([-x, y + 0.12, z], [x, y + 0.12, z], [x, y + 0.12, H], [-x, y + 0.12, H], GREY).quad([x, y, z], [-x, y, z], [-x, y, H], [x, y, H], GREY);
        for (const s of [-1, 1]) {
          const p = [[s * x, y, z], [s * x, y, H], [s * x, y + 1, H], [s * x, y + 1, z]] as const;
          g.quad(p[0], p[1], p[2], p[3], PLAIN, T).quad(p[1], p[0], p[3], p[2], PLAIN, T);
        }
      });
    }
    onTop(g);
    g.moving = () => 0;
  },
};
