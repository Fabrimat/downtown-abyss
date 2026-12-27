export const TAU = Math.PI * 2;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Frame rate independent approach factor. */
export function damp(rate: number, dt: number): number {
  return 1 - Math.exp(-rate * dt);
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Modulo that is always positive. */
export function mod(a: number, n: number): number {
  return ((a % n) + n) % n;
}

/** The shorter way from one heading to another. */
export function turnTo(from: number, to: number): number {
  return mod(to - from + Math.PI, TAU) - Math.PI;
}
