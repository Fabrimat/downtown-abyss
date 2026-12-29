/**
 * Sine, cosine, angle and distance that give the same bits in every browser.
 *
 * What `Math.sin` and its relatives return in the last digits is up to the browser, and one digit is enough
 * to put a hedge into the next chunk. Then everything after it has another number, and a run that moves to
 * another phone misses the wrong things. So whatever decides where something stands takes these. They are made
 * of + - * / and square roots only, whose results are fixed. The method and its numbers are the well known ones
 * of fdlibm (Sun Microsystems), and good to the last digit or the one before it.
 */

const HALF_PI = 1.5707963267948966;
/** Half of pi in two parts. The first is short enough to be multiplied without an error. */
const PART = 1.57079632673412561417;
const REST = 6.07710050650619224932e-11;

/** Sine for an angle x + y of up to 45 degrees, where y is what no longer fits into x. */
function sine(x: number, y: number): number {
  const z = x * x;
  const v = z * x;
  const r = 8.33333333332248946124e-3 + z * (-1.98412698298579493134e-4 + z * (2.75573137070700676789e-6 + z * (-2.50507602534068634195e-8 + z * 1.58969099521155010221e-10)));
  return x - (z * (0.5 * y - v * r) - y - v * -1.66666666666666324348e-1);
}

function cosine(x: number, y: number): number {
  const z = x * x;
  const r = z * (4.16666666666666019037e-2 + z * (-1.38888888888741095749e-3 + z * (2.48015872894767294178e-5 + z * (-2.75573143513906633035e-7 + z * (2.0875723212981748279e-9 + z * -1.13596475577881948265e-11)))));
  const half = 0.5 * z;
  const w = 1 - half;
  return w + (1 - w - half + (z * r - x * y));
}

/** `by` quarters of a turn further than the angle. */
function turned(a: number, by: number): number {
  const n = Math.round(a / HALF_PI);
  const r = a - n * PART;
  const w = n * REST;
  const x = r - w;
  const y = r - x - w;
  const q = (((n + by) % 4) + 4) % 4;
  const v = q % 2 === 0 ? sine(x, y) : cosine(x, y);
  return q < 2 ? v : -v;
}

export const sin = (a: number): number => turned(a, 0);
export const cos = (a: number): number => turned(a, 1);

/** The angle of a slope that is not negative. */
function atan(t: number): number {
  let x = t;
  let hi = 0;
  let lo = 0;
  if (t >= 2.4375) [x, hi, lo] = [-1 / t, 1.570796326794896558, 6.12323399573676603587e-17];
  else if (t >= 1.1875) [x, hi, lo] = [(t - 1.5) / (1 + 1.5 * t), 0.982793723247329054082, 1.39033110312309984516e-17];
  else if (t >= 0.6875) [x, hi, lo] = [(t - 1) / (t + 1), 0.785398163397448278999, 3.06161699786838301793e-17];
  else if (t >= 0.4375) [x, hi, lo] = [(2 * t - 1) / (2 + t), 0.463647609000806093515, 2.26987774529616870924e-17];
  const z = x * x;
  const w = z * z;
  const even = z * (3.33333333333329318027e-1 + w * (1.42857142725034663711e-1 + w * (9.09088713343650656196e-2 + w * (6.66107313738753120669e-2 + w * (4.97687799461593236017e-2 + w * 1.62858201153657823623e-2)))));
  const odd = w * (-1.99999999998764832476e-1 + w * (-1.1111110405462355788e-1 + w * (-7.69187620504482999495e-2 + w * (-5.83357013379057348645e-2 + w * -3.6531572744216915527e-2))));
  return hi - (x * (even + odd) - lo - x);
}

/** Below zero, or the zero that comes from there. */
const minus = (v: number): boolean => v < 0 || (v === 0 && 1 / v < 0);

export function atan2(y: number, x: number): number {
  let a: number;
  if (y === 0) a = minus(x) ? Math.PI : 0;
  else if (x === 0) a = HALF_PI;
  else {
    const t = atan(Math.abs(y / x));
    a = x > 0 ? t : Math.PI - (t - 1.2246467991473532e-16);
  }
  return minus(y) ? -a : a;
}

export const hypot = (x: number, z: number): number => Math.sqrt(x * x + z * z);

/** The cube root of something between a thousandth and a thousand. */
export function cbrt(v: number): number {
  let r = v > 1 ? v / 2 + 0.5 : 1;
  // From here it can only come down, and it does so ever faster.
  for (let k = 0; k < 40; k++) {
    const next = (2 * r + v / (r * r)) / 3;
    if (next >= r) break;
    r = next;
  }
  return r;
}
