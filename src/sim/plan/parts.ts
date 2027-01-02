/**
 * The map of a real city in parts. The map itself has what is always there: the sea, the open land and the border. Of a
 * large city the blocks come in sheets, one file each, those around the hole first. What has arrived stays as it was
 * written, which is small, and is sorted into tiles. The plan makes blocks and lines out of the tiles it needs.
 */
import { unpack } from '../../cities/heights';
import { hypot } from '../../core/exact';
import type { Area } from './face';
import type { LineKind } from './net';

export type Way = 'own' | 'shared' | 'foot';

/** Blocks with their lines and nodes, as they are written in a file. */
export interface Sheet {
  nodes: number[];
  /** Kind, both nodes and half of the width. Then x and z of every corner in between. */
  lines: [kind: LineKind, a: number, b: number, half: number, ...between: number[]][];
  /** `ring`: numbers of lines from 1 on, below zero if they are seen from their end. */
  blocks: { area: Area; ring: number[]; houses?: number[]; /** Which of them have no shops: schools and the like. */ shut?: number[]; /** Businesses, three numbers each: which of `TRADES`, and x and z of their front. */ shops?: number[]; /** Which of those have a name of their own, two numbers each: the business and the name in `shopnames.json`. */ named?: number[]; trees?: number[]; /** Car parks in it. Without this number they are guessed. */ cars?: number; /** What stands on it, four numbers each, see `THINGS`. */ things?: number[]; /** What is painted on its ground: which of `FLOORS`, then x and z of the corners in turn. */ floors?: number[][]; /** Places where nothing is strewn: x and z of the corners in turn. */ bare?: number[][] }[];
  /** Lines that are for people alone. */
  foot?: number[];
  /** Those of them that are paved in dark stone. */
  lava?: number[];
  /** Streets where every ground floor has a shop front. */
  trading?: number[];
  /** Ways across a square of grey stone. */
  grey?: number[];
  /** Main roads that are drawn narrower than such a road usually is. */
  broad?: number[];
  /** Carriageways with a strip between them, and the side on which it lies: 1 right, -1 left of the line. */
  twin?: [line: number, side: number][];
  /** Lines with low kerbs along their lane for cycles, and on which side. */
  kerbs?: [line: number, side: number][];
  /** Which ones of the whole city these are, if it has more. A line between two sheets is in both, with the same number. */
  numbers?: { nodes: number[]; lines: number[]; blocks: number[] };
  /** Lines with the rails of trams, by their place in `lines`: on a strip of their own, in the lane of the cars, or in a street for people on foot. */
  rails?: [line: number, way: Way][];
  /** Where they stop: 1 on the right of the line, for those who drive along it, and -1 on the left. Metres from its beginning, and 1 at the end if the stop has no shelter. */
  halts?: [line: number, side: number, s: number, name: string, open?: 1][];
  /** Large stations: the railway line that is one from end to end, and begins where the trains come from that turn back here, the side of its building, 1 on the right and -1 on the left, and the street in front of the door, metres from its beginning. `own` if the building is one of the map: metres from the line to its wall, and where the way to the street begins. */
  stations?: [line: number, house: 1 | -1, street: number, s: number, name: string, own?: { wall: number; door: [x: number, z: number] }][];
  /** Whose work it is, and under which licence. */
  notice?: string;
  /** Heights in the square of the sheet, see `CityMap.land`, packed as in cities/heights.ts. */
  heights?: string;
}

export type Bounds = [west: number, north: number, east: number, south: number];

/** What a map says about its sheets. */
export interface Index {
  /** Metres along a side of their squares. */
  size: number;
  /** Metres from one height to the next in them. */
  step: number;
  /** How many nodes, lines and blocks there are in all of them and in the map itself. */
  count: [nodes: number, lines: number, blocks: number];
  /** Which square, and how far the streets reach that begin at one of its junctions. */
  list: { at: [i: number, j: number]; bounds: Bounds }[];
}

/** Some blocks of a sheet that lie together. */
export interface Tile {
  i: number;
  j: number;
  sheet: Sheet;
  bounds: Bounds;
  blocks: number[];
}

/** Metres along the side of a tile. Whoever builds a place only looks at the tiles around it. */
const TILE = 448;
/** Metres around a place that have to be known to build it. */
const EDGE = 60;
/** Sheets on their way at the same time, and milliseconds before one that did not come is asked for again. */
const TOGETHER = 2;
const REST = 4000;

const touch = (a: Bounds, x0: number, z0: number, x1: number, z1: number): boolean => a[0] <= x1 && a[2] >= x0 && a[1] <= z1 && a[3] >= z0;

/** Sorts a sheet into tiles, each with the blocks that have their middle in it. */
export function tilesOf(sheet: Sheet): Tile[] {
  const { nodes, lines } = sheet;
  const boxes = lines.map(([, a, b, , ...between]): Bounds => {
    const p = [nodes[a * 2]!, nodes[a * 2 + 1]!, nodes[b * 2]!, nodes[b * 2 + 1]!, ...between];
    const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (let k = 0; k < p.length; k += 2) widen(box, p[k]!, p[k + 1]!, p[k]!, p[k + 1]!);
    return box;
  });
  const tiles = new Map<string, Tile>();
  sheet.blocks.forEach(({ ring }, n) => {
    const box: Bounds = [Infinity, Infinity, -Infinity, -Infinity];
    for (const q of ring) widen(box, ...boxes[Math.abs(q) - 1]!);
    const [i, j] = [Math.floor((box[0] + box[2]) / 2 / TILE), Math.floor((box[1] + box[3]) / 2 / TILE)];
    let t = tiles.get(`${i} ${j}`);
    if (!t) tiles.set(`${i} ${j}`, (t = { i, j, sheet, bounds: box, blocks: [] }));
    else widen(t.bounds, ...box);
    t.blocks.push(n);
  });
  return [...tiles.values()];
}

function widen(box: Bounds, w: number, n: number, e: number, s: number): void {
  box[0] = Math.min(box[0], w);
  box[1] = Math.min(box[1], n);
  box[2] = Math.max(box[2], e);
  box[3] = Math.max(box[3], s);
}

/** The sheets of one city. Several plans of it may share them. */
export class Parts {
  /** Those that have arrived. */
  readonly held = new Map<number, { sheet: Sheet; tiles: Tile[] }>();
  private readonly heights = new Map<number, ArrayLike<number>>();
  /** The last one that was asked for did not come. */
  lost = false;
  /** There was an answer, but it was not the sheet. Set by whoever gets them. */
  refused = false;
  private readonly coming = new Map<number, Promise<boolean>>();
  private resting = false;

  /** How far each sheet matters: those at the rim also for all of the land behind them, whose heights go on from theirs. */
  private readonly realms: Bounds[];
  /** The first and the last squares. */
  private readonly rim: Bounds = [Infinity, Infinity, -Infinity, -Infinity];

  /** `get` brings a sheet by its place in the list, or null if it does not come. */
  constructor(
    private readonly index: Index | undefined,
    private readonly get: (n: number) => Promise<Sheet | null> = () => Promise.resolve(null),
  ) {
    const list = index?.list ?? [];
    for (const { at: [i, j] } of list) widen(this.rim, i, j, i, j);
    const [w, n, e, s] = this.rim;
    this.realms = list.map(({ at: [i, j], bounds: b }) => [i === w ? -Infinity : b[0], j === n ? -Infinity : b[1], i === e ? Infinity : b[2], j === s ? Infinity : b[3]]);
  }

  take(n: number, sheet: Sheet): void {
    this.held.set(n, { sheet, tiles: tilesOf(sheet) });
    const [u, v] = this.index!.list[n]!.at;
    const { size, step } = this.index!;
    if (sheet.heights) this.heights.set(u * 4096 + v, unpack(sheet.heights, (size / step) * (size / step)));
  }

  /** Is everything here that is needed to build a place? */
  here(x0: number, z0: number, x1: number, z1: number): boolean {
    return this.realms.every((q, n) => this.held.has(n) || !touch(q, x0 - EDGE, z0 - EDGE, x1 + EDGE, z1 + EDGE));
  }

  get whole(): boolean {
    return this.held.size === (this.index?.list.length ?? 0);
  }

  /** Is there still something to come that has not failed? */
  get waiting(): boolean {
    return !this.whole && !this.lost;
  }

  /** Asks for what is missing, the closest first. Call it often. */
  wish(x: number, z: number): void {
    if (this.whole || this.resting) return;
    while (this.coming.size < TOGETHER) {
      let best = -1;
      let near = Infinity;
      this.realms.forEach(([w, n, e, s], k) => {
        if (this.held.has(k) || this.coming.has(k)) return;
        const d = hypot(Math.max(w - x, 0, x - e), Math.max(n - z, 0, z - s));
        if (d < near) [best, near] = [k, d];
      });
      if (best < 0) return;
      void this.bring(best);
    }
  }

  /** Has a sheet arrive, once. Tells whether it did. */
  private bring(n: number): Promise<boolean> {
    let way = this.coming.get(n);
    if (!way) this.coming.set(n, (way = this.fetch(n)));
    return way;
  }

  private async fetch(n: number): Promise<boolean> {
    const sheet = await this.get(n);
    this.coming.delete(n);
    this.lost = sheet === null;
    if (sheet) {
      this.take(n, sheet);
      return true;
    }
    this.resting = true;
    setTimeout(() => (this.resting = false), REST);
    return false;
  }

  /** Waits until a place can be built. False if something for it does not come. */
  async around(x: number, z: number, reach: number): Promise<boolean> {
    const far = reach + EDGE;
    const missing = this.realms.flatMap((q, k) => (!this.held.has(k) && touch(q, x - far, z - far, x + far, z + far) ? [k] : []));
    return (await Promise.all(missing.map((k) => this.bring(k)))).every(Boolean);
  }

  /** Tenths of a metre at a corner of the grid, `step` metres apart. Behind the last square it goes on as high as at its rim. */
  height(i: number, j: number, step: number): number {
    const n = this.index!.size / step;
    const [w, north, e, s] = this.rim;
    const p = Math.min(Math.max(i, w * n), (e + 1) * n - 1);
    const q = Math.min(Math.max(j, north * n), (s + 1) * n - 1);
    const [u, v] = [Math.floor(p / n), Math.floor(q / n)];
    return this.heights.get(u * 4096 + v)?.[(q - v * n) * n + p - u * n] ?? 0;
  }
}
