/**
 * The stadium: a sector of the stands with everybody in it, the wall behind it, the masts, the board and a gate. Those
 * who sit there are part of the sector, so a full one is a single thing to draw. What they do is in rides.ts.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { BOARD, CROWD, PART } from '../rides';
import { ALWAYS, CREAM, DARK, GLASS, LIGHT, RED, STEEL, T, TEAL, WHITE, WINDOWS, YELLOW, disc } from './parts';

type Key = Extract<ArchKey, 'stand' | 'stadiumwall' | 'stadiummast' | 'matchboard' | 'stadiumgate' | 'matchball'>;

const CONCRETE = 0xbdb8ac;
const STEP = 0xa9a498;
const SKIN = [0xf0c8a0, 0xd9a06b, 0x8d5a3b, 0xf6d7b8, 0x6b4430] as const;
const HAIR = [0x3a2a20, 0x6b4a2f, 0x20222a, 0xc99a4b, 0x8e8a86] as const;
/** Not everybody comes in the colours of the team. */
const COATS = [0xf4b942, 0x6a4c93, 0xf2efe6, 0x3d5a80, 0xe98a6b, 0x5b8e55, 0x2c3140] as const;

/** Always the same numbers, evenly spread. */
const spread = (i: number, k: number, by: number): number => (i * 0.7548776662 + k * 0.5698402909 + by) % 1;
const pick = <X>(list: readonly X[], t: number): X => list[Math.floor(t * list.length)]!;

function stand(g: Geo): void {
  const { rows, seats, wide, deep, low, step, front } = CROWD;
  // Steps, each as high as all below it.
  for (let k = 0; k < rows; k++) g.box(0, 0, front - k * deep, 15.8, low + k * step, deep, k % 2 ? CONCRETE : STEP);
  // The way up in the middle.
  for (let k = 0; k < rows; k++) g.box(0, low + k * step, front - k * deep + 0.26, 0.86, step / 2, 0.5, CREAM);
  // A door at each end, below the seats. Everybody goes home through those next to the gates.
  for (const s of [-1, 1]) g.box(s * 7.9, 0, -0.2, 0.08, 2.5, 1.7, WHITE, T).box(s * 7.93, 0, -0.2, 0.08, 2.2, 1.3, DARK);
  // A board along the pitch, and a rail behind the last row.
  g.box(0, 0, 3.9, 15.9, 1, 0.2, WHITE, T).box(0, 0.24, 4.01, 15, 0.5, 0.04, CREAM);
  for (let k = 0; k < 9; k++) g.box(-6.8 + k * 1.7, 0.36, 4.04, 0.8 + (k % 3) * 0.2, 0.26, 0.04, k % 2 ? DARK : YELLOW);
  g.moving(PART.crowd, () => {
    for (let k = 0; k < rows; k++) {
      for (let i = 0; i < seats; i++) {
        // Here is the way up.
        if (i === (seats - 1) / 2) continue;
        const [x, y, z] = [(i - (seats - 1) / 2) * wide, low + k * step, front - k * deep - 0.1];
        const own = spread(i, k, 0.1) < 0.56;
        g.fan(x, y, z, own ? WHITE : pick(COATS, spread(k, i, 0.37)), own ? T : 0, pick(SKIN, spread(i, k, 0.63)), pick(HAIR, spread(k, i, 0.81)));
        // Some hold up a scarf or a flag.
        if (spread(i, k, 0.29) > 0.93) g.sheet([x - 0.42, y + 1.22, z + 0.12], [x + 0.42, y + 1.22, z + 0.12], [x + 0.42, y + 1.4, z + 0.12], WHITE, T).sheet([x - 0.42, y + 1.22, z + 0.12], [x + 0.42, y + 1.4, z + 0.12], [x - 0.42, y + 1.4, z + 0.12], CREAM);
      }
    }
  });
}

/** Tall and leaning fins in front of a dark wall, higher towards one end, so that a row of them goes up and down like a wave. */
function wall(g: Geo): void {
  g.box(0, 0, 0.9, 16, 8.4, 0.4, CONCRETE);
  g.box(0, 0, 0.1, 15.9, 3.2, 1.6, CREAM).box(0, 3.2, 0.07, 15.94, 0.25, 1.98, WHITE, T);
  // Windows of the rooms below the stands, and doors that nobody uses before the end.
  for (let k = 0; k < 4; k++) g.box(-6 + k * 4, 1.2, -0.73, 2.8, 1.3, 0.1, GLASS, 0, WINDOWS);
  for (let k = 0; k < 3; k++) g.box(-4 + k * 4, 0, -0.74, 0.9, 2.1, 0.1, WHITE, T);
  g.box(0, 3.45, 0.55, 15.9, 5, 0.3, DARK);
  const n = 11;
  for (let k = 0; k < n; k++) {
    const x = -7.4 + k * 1.48;
    const high = 9.6 + Math.sin((k / (n - 1)) * Math.PI) * 1.2;
    const [d, w] = [0.09, 0.5];
    // Leaning outwards, away from the pitch.
    g.limb(x, 3.4, 0.2, x + 0.35, high, -0.95, w * 0.62, k % 3 === 1 ? CREAM : WHITE, w * 0.4, k % 3 === 1 ? 0 : T);
    g.box(x, 5.2, 0.24, 0.12, 0.12, 0.7 - d, STEEL).box(x, 7.7, 0.06, 0.12, 0.12, 1.2, STEEL);
  }
  g.box(0, 8.4, 0.9, 16, 0.3, 0.7, WHITE, T);
}

function mast(g: Geo): void {
  g.box(0, 0, 0, 1.8, 0.7, 1.8, CONCRETE);
  // Three legs that lean on each other.
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU + 0.52;
    g.limb(Math.cos(a) * 0.7, 0.6, Math.sin(a) * 0.7, Math.cos(a) * 0.3, 19.4, Math.sin(a) * 0.3, 0.17, STEEL, 0.13);
  }
  for (let k = 0; k < 6; k++) g.cyl(0, 3 + k * 2.9, 0, 0.62 - k * 0.05, 0.62 - k * 0.05, 0.14, 6, WHITE, T);
  g.box(0, 19, 0, 5, 0.3, 0.7, DARK).box(0, 19.3, 0, 4.8, 3.1, 0.5, DARK).box(0, 22.4, 0, 5, 0.2, 0.7, WHITE, T);
  // Four by three lamps. When they are off they are behind the glass.
  g.moving(PART.lamps, () => {
    for (let i = 0; i < 4; i++) for (let k = 0; k < 3; k++) g.box(-1.74 + i * 1.16, 19.44 + k * 1, 0.26, 0.92, 0.8, 0.12, 0xfff8dc, 0, ALWAYS);
  });
  g.box(0, 22.6, 0, 0.1, 1, 0.1, STEEL).ball(0, 23.7, 0, 0.14, 0.14, 0.14, RED, 0, ALWAYS);
}

/** Both sides show the same: those at home, their guests, and how many balls are gone for ever. */
function board(g: Geo): void {
  const { apart, middle, half } = BOARD;
  for (const x of [-3, 3]) g.box(x, 0, 0, 0.5, 3, 0.5, STEEL).box(x, 0, 0, 1.2, 0.3, 1.2, CONCRETE);
  g.box(0, 3, 0, 8.6, 5, 0.7, 0x24314a).box(0, 8, 0, 9, 0.3, 1, WHITE, T).box(0, 2.8, 0, 9, 0.2, 1, WHITE, T);
  for (const s of [-1, 1]) {
    const at = s * 0.36;
    g.box(-apart * s, 6.9, at, 1.5, 0.7, 0.06, RED).box(0, 6.9, at, 1.5, 0.7, 0.06, TEAL);
    // The third one is black and round.
    for (const [r, hex, by] of [[0.46, YELLOW, 0.02], [0.35, 0x0b0d14, 0.05]] as const) {
      const [cx, cy, cz] = [apart * s, 7.25, at + s * by];
      if (s > 0) disc(g, cx, cy, cz, r, 14, hex, hex === YELLOW ? ALWAYS : 0);
      else for (let k = 0; k < 14; k++) {
        const [a, b] = [(k / 14) * TAU, ((k + 1) / 14) * TAU];
        g.tri3([cx, cy, cz], [cx + Math.cos(b) * r, cy + Math.sin(b) * r, cz], [cx + Math.cos(a) * r, cy + Math.sin(a) * r, cz], hex, hex === YELLOW ? ALWAYS : 0);
      }
    }
    for (const c of [-1, 1]) g.box((c * apart) / 2, 3.5, at, 0.08, 4, 0.04, STEEL);
    g.moving(PART.digits, () => {
      for (let c = -1; c <= 1; c++) {
        const x = c * apart;
        for (const e of [-1, 0, 1]) g.box(x, middle + e * half - 0.11, at, 0.74, 0.22, 0.1, 0xffc23c, 0, ALWAYS);
        for (const u of [-1, 1]) for (const e of [-1, 1]) g.box(x + u * 0.56, middle + (e * half) / 2 - half * 0.38, at, 0.22, half * 0.76, 0.1, 0xffc23c, 0, ALWAYS);
      }
    });
  }
}

function gate(g: Geo): void {
  // Two pillars that lean like the fins of the wall, a sign over the way in, and three turnstiles.
  for (const s of [-1, 1]) g.box(s * 3.6, 0, 0, 0.9, 6.2, 1.3, WHITE, T, 0, 0.7).box(s * 3.6, 0, 0, 1.1, 0.5, 1.6, CONCRETE);
  g.box(0, 4.3, 0, 7.4, 1.5, 0.5, DARK);
  for (const s of [-1, 1]) for (let k = 0; k < 9; k++) g.box(-2.8 + k * 0.7, 4.62, s * 0.27, 0.42, k % 4 === 1 ? 0.9 : 0.66, 0.06, LIGHT, 0, ALWAYS);
  for (let k = -1; k <= 1; k++) {
    g.box(k * 1.5, 0, 0, 0.34, 1.1, 1.1, STEEL).box(k * 1.5, 1.1, 0, 0.4, 0.1, 1.2, YELLOW);
    for (const e of [-0.2, 0.2]) g.box(k * 1.5 + 0.45, 0.8 + e * 0.6, 0, 0.6, 0.07, 0.07, CREAM);
  }
}

export const STADIUM: Record<Key, (g: Geo) => void> = {
  stand,
  stadiumwall: wall,
  stadiummast: mast,
  matchboard: board,
  stadiumgate: gate,
  // Larger than life, or nobody would see where it is.
  matchball: (g) => {
    // Larger than a real one, and it always shines a little: it is the one thing here that has to be seen from up there.
    g.ball(0, 0.55, 0, 0.55, 0.55, 0.55, WHITE, 0, 4).box(0, 0.02, 0, 0.26, 0.12, 0.26, DARK);
    // Its patches are small and low, or from above it would be a dark ball.
    for (const s of [-1, 1]) g.box(s * 0.49, 0.42, 0, 0.1, 0.22, 0.22, DARK).box(0, 0.42, s * 0.49, 0.22, 0.22, 0.1, DARK);
  },
};
