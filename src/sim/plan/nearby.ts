/**
 * Finds what lies near a place among very many things, for blocks where looking at each of them takes too long: a hill
 * at the edge of a real city has thousands of trees and houses. What it finds is the same as when all are looked at.
 */

interface Thing {
  x: number;
  z: number;
  hw: number;
  hd: number;
}

/** Metres along the side of a cell. */
const CELL = 24;

export class Nearby<T extends Thing> {
  private readonly cells = new Map<number, T[]>();
  /** So many of them are in their cells already. */
  private sorted = 0;

  /** `all` may grow, but nothing in it may move or go. */
  constructor(private readonly all: readonly T[]) {}

  /** Is `test` true for any of those that may touch a circle? Others may be asked as well. */
  some(x: number, z: number, r: number, test: (t: T) => boolean): boolean {
    this.sort();
    const [i0, i1] = [Math.floor((x - r) / CELL), Math.floor((x + r) / CELL)];
    const [j0, j1] = [Math.floor((z - r) / CELL), Math.floor((z + r) / CELL)];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (this.cells.get(i * 65536 + j)?.some(test)) return true;
    return false;
  }

  private sort(): void {
    for (; this.sorted < this.all.length; this.sorted++) {
      const t = this.all[this.sorted]!;
      const r = t.hw + t.hd;
      for (let i = Math.floor((t.x - r) / CELL); i <= Math.floor((t.x + r) / CELL); i++) {
        for (let j = Math.floor((t.z - r) / CELL); j <= Math.floor((t.z + r) / CELL); j++) {
          const cell = this.cells.get(i * 65536 + j);
          if (cell) cell.push(t);
          else this.cells.set(i * 65536 + j, [t]);
        }
      }
    }
  }
}
