/** Centres in the unbent street grid. Staggering the rows keeps the corners close:
 * the triangle (0,0), (16,0), (8,14) has circumradius 130/14 grid steps. */
export type Zone = [i: number, j: number];

export function zoneAt(u: number, v: number): Zone {
  const row = Math.round(v / 14);
  let best = Infinity;
  let zone: Zone = [0, 0];
  for (let r = row - 1; r <= row + 1; r++) {
    const shift = (r & 1) * 8;
    const i = Math.round((u - shift) / 16) * 16 + shift;
    const j = r * 14;
    const d = (i - u) * (i - u) + (j - v) * (j - v);
    if (d < best) {
      best = d;
      zone = [i, j];
    }
  }
  return zone;
}

/** Like the birthplace, each distant town needs dry ground before the rivers and streets are drawn. */
export function officeLand(i: number, j: number): boolean {
  const [a, b] = zoneAt(i - 0.5, j - 0.5);
  return (a !== 0 || b !== 0) && Math.abs(i - 0.5 - a) + Math.abs(j - 0.5 - b) <= 2;
}
