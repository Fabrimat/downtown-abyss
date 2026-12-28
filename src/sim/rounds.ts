/**
 * The way of a machine on a field: up one row, round at its end, down another one and round again, always forwards.
 * The plan clears this way of crops, and `animals.ts` drives it. Pure.
 */
import { ARCH, type ArchKey } from './archetypes';

/** One round: `half` of the straight in metres, and how far to the side the way back is. Negative is to the left. */
export interface Round {
  readonly half: number;
  readonly over: number;
}

export interface Spot {
  x: number;
  z: number;
  yaw: number;
  /** Is it in one of the two bends? */
  bend: boolean;
}

/** From the axle that does not steer to the middle, as a share of the length. A harvester steers with its back wheels. */
const FIXED: Partial<Record<ArchKey, number>> = { harvester: -0.14 };
export const axleOf = (key: ArchKey): number => (FIXED[key] ?? 0.3) * ARCH[key].d;

/** Metres of a whole round. */
export const lengthOf = (r: Round): number => 4 * r.half + Math.PI * Math.abs(r.over);

/** Where a machine is, `s` metres after it was in the middle of its first row at (x, z), where it looks along `yaw`. */
export function onRound(out: Spot, key: ArchKey, r: Round, x: number, z: number, yaw: number, s: number): Spot {
  const { half } = r;
  const side = Math.sign(r.over);
  const radius = Math.abs(r.over) / 2;
  const whole = lengthOf(r);
  let d = (s + half) % whole;
  if (d < 0) d += whole;
  // Metres along the first row and across from it, and how far it has turned.
  let u: number;
  let v: number;
  let turned: number;
  const bow = Math.PI * radius;
  if (d < 2 * half) [u, v, turned] = [d - half, 0, 0];
  else if (d < 2 * half + bow) {
    turned = (d - 2 * half) / radius;
    [u, v] = [half + radius * Math.sin(turned), radius * (1 - Math.cos(turned))];
  } else if (d < 4 * half + bow) [u, v, turned] = [3 * half + bow - d, 2 * radius, Math.PI];
  else {
    const t = (d - 4 * half - bow) / radius;
    turned = Math.PI + t;
    [u, v] = [-half - radius * Math.sin(t), radius * (1 + Math.cos(t))];
  }
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  const now = yaw + side * turned;
  // The fixed axle follows the way, and the body follows the axle.
  const a = axleOf(key);
  out.x = x + (u - a) * sin + v * side * cos + a * Math.sin(now);
  out.z = z + (u - a) * cos - v * side * sin + a * Math.cos(now);
  out.yaw = now;
  out.bend = turned !== 0 && turned !== Math.PI;
  return out;
}
