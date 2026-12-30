/**
 * A QR code for a link, so that a second device can join from the screen. Only what that takes: bytes, the
 * lowest level of correction, for a screen is never dirty, and up to 271 letters. After ISO/IEC 18004.
 */

/** For each version from 1: how many blocks there are, how many words of correction each of them has, and all words. */
const SIZES = [[1, 7, 26], [1, 10, 44], [1, 15, 70], [1, 20, 100], [1, 26, 134], [2, 18, 172], [2, 20, 196], [2, 24, 242], [2, 30, 292], [4, 18, 346]] as const;
/** Where the middles of the small squares are. */
const MARKS = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]] as const;

const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let k = 0, v = 1; k < 255; k++) {
  EXP[k] = EXP[k + 255] = v;
  LOG[v] = k;
  v = (v << 1) ^ (v & 128 ? 0x11d : 0);
}
const times = (a: number, b: number): number => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);

/** The words of correction for a block. */
function correction(data: readonly number[], n: number): number[] {
  let by = [1];
  for (let k = 0; k < n; k++) by = [...by, 0].map((v, i) => v ^ times(by[i - 1] ?? 0, EXP[k]!));
  const rest = [...data, ...Array<number>(n).fill(0)];
  for (let k = 0; k < data.length; k++) {
    const f = rest[k]!;
    for (let i = 0; i <= n; i++) rest[k + i]! ^= times(by[i]!, f);
  }
  return rest.slice(-n);
}

/** Bits with those that check them, by long division. */
function checked(value: number, by: number, bits: number): number {
  let rest = value << bits;
  for (let k = 31 - Math.clz32(rest); k >= bits; k = 31 - Math.clz32(rest)) rest ^= by << (k - bits);
  return (value << bits) | rest;
}

const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

/** How hard this is to read: long lines, squares of one colour, and what looks like a corner. */
function trouble(m: readonly (readonly boolean[])[]): number {
  const n = m.length;
  let sum = 0;
  let dark = 0;
  for (const at of [(a: number, b: number) => m[a]![b]!, (a: number, b: number) => m[b]![a]!]) {
    for (let a = 0; a < n; a++) {
      const line = Array.from({ length: n }, (_, b) => (at(a, b) ? '1' : '0')).join('');
      for (const run of line.match(/0{5,}|1{5,}/g) ?? []) sum += run.length - 2;
      sum += 40 * (line.match(/(?=00001011101|10111010000)/g) ?? []).length;
    }
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (m[y]![x]) dark++;
      if (x > 0 && y > 0 && m[y]![x] === m[y - 1]![x] && m[y]![x] === m[y]![x - 1] && m[y]![x] === m[y - 1]![x - 1]) sum += 3;
    }
  }
  return sum + 10 * Math.floor(Math.abs((dark * 20) / (n * n) - 10));
}

/** The squares of the code, row by row: true is dark. Null when the text is too long. */
export function qr(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  const long = (v: number): number => (v < 10 ? 8 : 16);
  const version = SIZES.findIndex(([blocks, extra, all], k) => 4 + long(k + 1) + bytes.length * 8 <= (all - blocks * extra) * 8) + 1;
  if (version === 0) return null;
  const [blocks, extra, all] = SIZES[version - 1]!;
  const room = all - blocks * extra;

  const bits = `0100${bytes.length.toString(2).padStart(long(version), '0')}${bytes.map((b) => b.toString(2).padStart(8, '0')).join('')}`;
  const full = bits.padEnd(Math.min(room * 8, bits.length + 4), '0');
  const data = (full.padEnd(Math.ceil(full.length / 8) * 8, '0').match(/.{8}/g) ?? []).map((b) => parseInt(b, 2));
  for (let k = 0; data.length < room; k++) data.push(k % 2 ? 17 : 236);

  // The last blocks may be longer by one.
  const short = Math.floor(room / blocks);
  const longer = room % blocks;
  const parts: number[][] = [];
  for (let k = 0, at = 0; k < blocks; k++) {
    const n = short + (k >= blocks - longer ? 1 : 0);
    parts.push(data.slice(at, at + n));
    at += n;
  }
  const checks = parts.map((p) => correction(p, extra));
  const words: number[] = [];
  for (let k = 0; k <= short; k++) for (const p of parts) if (k < p.length) words.push(p[k]!);
  for (let k = 0; k < extra; k++) for (const p of checks) words.push(p[k]!);

  const n = 17 + 4 * version;
  /** What has a fixed place, and null where the words go. */
  const fixed: (boolean | null)[][] = Array.from({ length: n }, () => Array<boolean | null>(n).fill(null));
  const put = (x: number, y: number, on: boolean): void => {
    if (x >= 0 && y >= 0 && x < n && y < n) fixed[y]![x] = on;
  };
  for (let k = 0; k < n; k++) {
    put(k, 6, k % 2 === 0);
    put(6, k, k % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]] as const) {
    for (let dx = -4; dx <= 4; dx++) {
      for (let dy = -4; dy <= 4; dy++) {
        const far = Math.max(Math.abs(dx), Math.abs(dy));
        put(cx + dx, cy + dy, far !== 2 && far !== 4);
      }
    }
  }
  const marks = MARKS[version - 1]!;
  const last = marks.length - 1;
  marks.forEach((x, i) => {
    marks.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
      for (let dx = -2; dx <= 2; dx++) for (let dy = -2; dy <= 2; dy++) put(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    });
  });
  if (version >= 7) {
    const v = checked(version, 0x1f25, 12);
    for (let k = 0; k < 18; k++) {
      const [a, b] = [Math.floor(k / 3), n - 11 + (k % 3)];
      put(a, b, ((v >> k) & 1) === 1);
      put(b, a, ((v >> k) & 1) === 1);
    }
  }
  /** Says which mask it is. The level is part of it. */
  const label = (mask: number): void => {
    const v = checked((1 << 3) | mask, 0x537, 10) ^ 0x5412;
    const bit = (k: number): boolean => ((v >> k) & 1) === 1;
    for (let k = 0; k < 15; k++) {
      // Down beside the first corner, and up beside the lower one.
      put(8, k < 6 ? k : k < 8 ? k + 1 : n - 15 + k, bit(k));
      put(k < 8 ? n - 1 - k : k < 9 ? 7 : 14 - k, 8, bit(k));
    }
    put(8, n - 8, true);
  };
  label(0);

  const free: [number, number][] = [];
  for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let k = 0; k < n; k++) for (const x of [right, right - 1]) if (fixed[up ? n - 1 - k : k]![x] === null) free.push([x, up ? n - 1 - k : k]);
  }
  const drawn = MASKS.map((mask, k) => {
    label(k);
    const m = fixed.map((row) => row.map((v) => v === true));
    free.forEach(([x, y], i) => (m[y]![x] = (((words[i >> 3] ?? 0) >> (7 - (i & 7))) & 1) === 1 !== mask(x, y)));
    return m;
  });
  return drawn.reduce((a, b) => (trouble(b) < trouble(a) ? b : a));
}
