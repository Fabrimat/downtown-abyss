/**
 * The stadium: a sector of the stands with everybody in it, the wall behind it, the masts, the board and a gate. Those
 * who sit there are part of the sector, so a full one is a single thing to draw. What they do is in rides.ts.
 */
import { TAU } from '../../core/math';
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { BOARD, CROWD, PART } from '../rides';
import { ALWAYS, CREAM, DARK, GLASS, LIGHT, RED, STEEL, T, TEAL, WHITE, WINDOWS, YELLOW, disc } from './parts';

type Key = Extract<ArchKey, 'stand' | 'stadiumwall' | 'stadiummast' | 'matchboard' | 'stadiumgate' | 'matchball' | 'javelin' | 'baseball' | 'puck' | 'finisharch' | 'cauldron' | 'highbar' | 'padwall' | 'foulpole' | 'dugout' | 'rinkboard' | 'hockeygoal' | 'hallwall' | 'hallroof' | 'hallcorner' | 'icemachine' | 'gridball' | 'courtball' | 'tennisball' | 'goalfork' | 'courthoop' | 'tennisnet' | 'umpirechair'>;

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
  g.ride(PART.crowd, () => {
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
  g.ride(PART.lamps, () => {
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
    g.ride(PART.digits, () => {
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

/** The cushion around whatever somebody could run into. */
const HOME_PAD = 0x2f6f86;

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
  // It lies on the ground or flies level, and the stripes tell it from a rake.
  javelin: (g) => {
    g.limb(0, 0.25, -1.58, 0, 0.25, 1.2, 0.09, YELLOW, 0.11).limb(0, 0.25, 1.2, 0, 0.25, 1.6, 0.11, STEEL).limb(0, 0.25, -1.58, 0, 0.25, -1.68, 0.09, YELLOW);
    g.box(0, 0.12, -0.1, 0.27, 0.26, 0.5, RED, 0, 4);
    for (const z of [-1.2, 0.7]) g.box(0, 0.14, z, 0.24, 0.22, 0.16, WHITE, 0, 4);
  },
  baseball: (g) => {
    g.ball(0, 0.18, 0, 0.18, 0.18, 0.18, WHITE, 0, 4);
    // The seam, as short stitches on both sides.
    for (const s of [-1, 1]) for (let k = 0; k < 6; k++) {
      const a = -1 + k * 0.4;
      g.box(s * (0.16 - Math.abs(a) * 0.056), 0.168 + Math.sin(a) * 0.12, Math.cos(a) * 0.056 * s, 0.04, 0.028, 0.04, RED);
    }
  },
  puck: (g) => void g.cyl(0, 0, 0, 0.21, 0.21, 0.16, 12, 0x20242e),
  finisharch: (g) => {
    for (const s of [-1, 1]) g.box(s * 3.1, 0, 0, 0.5, 3.4, 0.7, WHITE, T).box(s * 3.1, 0, 0, 0.6, 0.35, 0.86, DARK);
    g.box(0, 3.4, 0, 6.7, 1.1, 0.7, RED).box(0, 4.5, 0, 6.76, 0.1, 0.8, CREAM);
    // Chequered, and a clock in the middle that nobody is slow enough to read.
    for (const f of [-1, 1]) {
      for (let k = 0; k < 7; k++) for (let j = 0; j < 2; j++) for (const s of [-1, 1]) g.box(s * (1.35 + k * 0.28), 3.6 + j * 0.35, f * 0.37, 0.28, 0.35, 0.04, (k + j) % 2 ? DARK : WHITE);
      g.box(0, 3.56, f * 0.38, 1.9, 0.78, 0.06, DARK);
      for (let k = 0; k < 4; k++) g.box(-0.6 + k * 0.4, 3.72, f * 0.42, 0.24, 0.46, 0.04, 0xffc23c, 0, ALWAYS);
    }
  },
  cauldron: (g) => {
    g.cyl(0, 0, 0, 2.2, 1.9, 0.5, 14, CONCRETE).cyl(0, 0.5, 0, 1.5, 1.3, 0.35, 14, CREAM);
    // Five ribs that hold a bowl like the fingers of a hand.
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      g.limb(c * 1.1, 0.8, s * 1.1, c * 0.45, 4, s * 0.45, 0.17, WHITE, 0.13, T).limb(c * 0.45, 4, s * 0.45, c * 1.95, 7.6, s * 1.95, 0.13, WHITE, 0.1, T);
    }
    g.cyl(0, 6.1, 0, 0.7, 2, 1.1, 14, 0xc98f3f).cyl(0, 7.2, 0, 2.05, 2.05, 0.16, 14, YELLOW).cyl(0, 7.37, 0, 1.75, 1.75, 0.04, 14, 0xffb347, 0, ALWAYS);
    // The fire: a few tongues, the inner ones brighter.
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * TAU + 0.3;
      g.cyl(Math.cos(a) * 0.85, 7.4, Math.sin(a) * 0.85, 0.55, 0, 1.5 + (k % 3) * 0.4, 6, k % 2 ? 0xf0803c : 0xffa63c, 0, ALWAYS);
    }
    g.cyl(0, 7.4, 0, 0.9, 0, 2.9, 7, 0xffd25e, 0, ALWAYS);
  },
  highbar: (g) => {
    g.box(0, 0, -0.35, 4.4, 0.75, 2.8, 0x3f6fb0).box(0, 0.75, -0.35, 4.2, 0.08, 2.6, 0x6c9bd8);
    for (const s of [-1, 1]) g.box(s * 2.1, 0, 1.4, 0.4, 0.18, 0.7, DARK).box(s * 2.1, 0.18, 1.4, 0.09, 2.07, 0.09, STEEL);
    for (let k = 0; k < 7; k++) g.box(-1.8 + k * 0.6, 1.9, 1.4, 0.6, 0.08, 0.08, k % 2 ? RED : WHITE);
  },
  padwall: (g) => void g.box(0, 0, 0, 4.02, 1.5, 0.24, WHITE, T).box(0, 1.5, 0, 4.02, 0.16, 0.3, YELLOW),
  foulpole: (g) => void g.box(0, 0, 0, 0.32, 0.5, 0.32, DARK).cyl(0, 0, 0, 0.13, 0.11, 10.9, 7, YELLOW).box(0.32, 5, 0, 0.42, 5.4, 0.05, 0xf6d76a),
  // One looks into it from the grass. The bench is for those who wait for their turn.
  dugout: (g) => {
    g.box(0, 0, -1.05, 8.8, 2.1, 0.3, CONCRETE).box(0, 2.1, 0, 9, 0.22, 2.4, WHITE, T).box(0, 2.32, 0, 8.6, 0.16, 2.1, 0x2f6f5a);
    for (const s of [-1, 1]) g.box(s * 4.3, 0, -0.1, 0.25, 2.1, 2, CONCRETE);
    for (const x of [-2.9, 0, 2.9]) g.box(x, 0, 1, 0.12, 2.1, 0.12, STEEL);
    g.box(0, 0.42, -0.5, 8, 0.1, 0.6, 0xb98a5a).box(0, 0, -0.5, 7.6, 0.42, 0.3, DARK).box(0, 0.75, 1.06, 8.2, 0.08, 0.1, YELLOW);
    for (let k = 0; k < 5; k++) g.box(-3.4 + k * 1.7, 0.52, -0.5, 0.36, 0.55, 0.3, WHITE, T).ball(-3.4 + k * 1.7, 1.22, -0.5, 0.16, 0.18, 0.16, pick(SKIN, spread(k, 3, 0.2)));
  },
  rinkboard: (g) => {
    g.box(0, 0, 0, 4.02, 1.05, 0.14, WHITE).box(0, 0, 0, 3.96, 0.22, 0.21, YELLOW).box(0, 1.05, 0, 4.08, 0.09, 0.24, 0x3f6fb0);
    for (const s of [-1, 1]) g.box(s * 1.98, 1.14, 0, 0.05, 0.74, 0.05, STEEL);
    g.box(0, 1.8, 0, 4.02, 0.06, 0.05, STEEL).box(-0.8, 0.42, 0.08, 1.4, 0.42, 0.04, RED).box(1, 0.42, 0.08, 0.9, 0.42, 0.04, TEAL);
  },
  hockeygoal: (g) => {
    for (const s of [-1, 1]) g.box(s * 1.5, 0, 0.55, 0.11, 1.5, 0.11, RED).limb(s * 1.5, 1.5, 0.55, s * 1.3, 0.1, -0.5, 0.045, RED);
    g.box(0, 1.45, 0.55, 3.1, 0.11, 0.11, RED).box(0, 0, -0.52, 2.7, 0.18, 0.1, RED);
    for (let k = 0; k < 9; k++) g.limb(-1.28 + k * 0.32, 1.45, 0.5, -1.12 + k * 0.28, 0.08, -0.5, 0.018, CREAM);
    for (let k = 1; k < 5; k++) g.box(0, 1.45 - k * 0.27, 0.5 - k * 0.2, 2.9 - k * 0.06, 0.035, 0.035, CREAM);
  },
  // Outside a wall of ribs and tall windows, inside plain. It looks at the ice, like the seats in front of it.
  hallwall: (g) => {
    g.box(0, 0, 0.1, 15.98, 10.2, 0.8, 0xdfe6ea).box(0, 0, -0.1, 16.06, 1.2, 1.1, CONCRETE);
    g.box(0, 2, -0.34, 15.2, 5.4, 0.12, GLASS, 0, WINDOWS);
    for (let k = 0; k <= 8; k++) g.box(-7.72 + k * 1.93, 1.2, -0.45, 0.22, 7, 0.4, WHITE, T);
    g.box(0, 4.6, -0.42, 15.4, 0.14, 0.1, STEEL).box(0, 8.2, -0.4, 15.6, 1.2, 0.2, WHITE, T);
    for (let k = 0; k < 7; k++) g.box(-4.8 + k * 1.6, 8.45, -0.52, k % 3 === 1 ? 0.5 : 0.9, 0.62, 0.06, LIGHT, 0, ALWAYS);
  },
  // From the wall it climbs towards the ice, with lamps below its inner edge.
  hallroof: (g) => {
    const [out, rim] = [-5, 5];
    for (let k = 0; k < 8; k++) g.box(-7.18 + k * 2.05, 0.35, 0, 2.06, k % 2 ? 0.3 : 0.26, 10.1, k % 2 ? 0xe9f2f6 : 0xd3e2ea, 0, 0, 1);
    g.box(0, 0, out + 0.1, 16.3, 0.7, 0.4, WHITE, T).box(0, 0.05, rim - 0.1, 16.3, 0.85, 0.36, WHITE, T);
    for (const x of [-6.15, -2.05, 2.05, 6.15]) g.box(x, 0, 0, 0.22, 0.36, 9.6, STEEL).box(x, 0.65, 0.4, 0.5, 0.75, 8.4, CREAM, 0, 0, 0.6);
    for (let k = 0; k < 6; k++) g.box(-6.5 + k * 2.6, 0.02, rim - 0.6, 1.5, 0.1, 0.34, 0xfff8dc, 0, ALWAYS);
  },
  // A tower of glass at each corner. One goes in below it, and out again in a hurry.
  hallcorner: (g) => {
    for (const x of [-1, 1]) for (const z of [-1, 1]) g.box(x * 4.2, 0, z * 6.1, 0.8, 11, 0.8, WHITE, T);
    g.box(0, 3.4, 0, 9, 7.2, 12.8, GLASS, 0, WINDOWS).box(0, 3.2, 0, 9.3, 0.3, 13.3, CREAM).box(0, 6.9, 0, 9.1, 0.2, 13.1, STEEL);
    g.box(0, 10.6, 0, 9.4, 0.6, 13.4, 0xd3e2ea).box(0, 11.2, 0, 6.6, 0.55, 10.4, CREAM);
    g.cyl(0, 0, 0, 1.1, 1.1, 3.2, 10, CONCRETE);
    for (const x of [-3, 0, 3]) for (const z of [-6.64, 6.64]) g.box(x, 3.5, z, 0.16, 7, 0.1, STEEL);
  },
  icemachine: (g) => {
    for (const x of [-0.86, 0.86]) for (const z of [-1.05, 1.05]) g.box(x, 0, z, 0.32, 0.9, 0.9, DARK);
    g.box(0, 0.45, 0, 1.7, 0.6, 3.1, WHITE, T).box(0, 1.05, 0.55, 1.8, 0.95, 1.9, CREAM).box(0, 2, 0.55, 1.6, 0.12, 1.7, WHITE, T);
    // The driver sits high up at the back, and below there is what makes the ice smooth.
    g.box(0, 1.05, -0.95, 0.7, 0.4, 0.6, DARK).box(0, 1.45, -1.2, 0.7, 0.7, 0.14, DARK).box(0, 1.5, -0.45, 0.4, 0.4, 0.08, DARK);
    g.box(0, 0.08, -1.6, 2.14, 0.5, 0.36, STEEL).box(0, 1.2, 1.52, 1, 0.3, 0.05, LIGHT, 0, ALWAYS);
  },
  // A ball with two ends, and white laces on top. The bands are round like the ball, so no corner stands out.
  gridball: (g) => {
    g.ball(0, 0.18, 0, 0.18, 0.18, 0.31, 0x8a4a2c, 0, 4);
    // The ball has flat sides, and falls away to both ends.
    for (const z of [-0.07, 0, 0.07]) g.box(0, 0.327 - Math.abs(z) * 0.22, z, 0.09, 0.016, 0.03, WHITE, 0, 4);
    for (const z of [-0.17, 0.17]) g.ball(0, 0.18, z, 0.165, 0.15, 0.035, WHITE, 0, 4);
  },
  courtball: (g) => {
    g.ball(0, 0.23, 0, 0.22, 0.22, 0.22, 0xe5762f, 0, 4);
    g.cyl(0, 0.217, 0, 0.202, 0.202, 0.026, 10, 0x3a2a24);
  },
  tennisball: (g) => void g.ball(0, 0.13, 0, 0.13, 0.13, 0.13, 0xdcee4a, 0, 4),
  goalfork: (g) => {
    // One leg with a cushion, bent forward, and a fork on top of it.
    g.cyl(0, 0, -0.5, 0.3, 0.3, 1.9, 10, HOME_PAD).limb(0, 1.9, -0.5, 0, 2.6, -0.4, 0.12, YELLOW).limb(0, 2.6, -0.4, 0, 3.1, 0.3, 0.12, YELLOW);
    g.box(0, 3, 0.3, 5.7, 0.2, 0.2, YELLOW);
    for (const s of [-1, 1]) g.box(s * 2.76, 3.1, 0.3, 0.17, 5.8, 0.17, YELLOW).box(s * 2.76, 8.6, 0.42, 0.34, 0.3, 0.05, RED);
  },
  courthoop: (g) => {
    // It looks at the court: a foot with weights at the back, an arm, a board of glass and the ring.
    g.box(0, 0, -1.05, 1.5, 0.42, 1.2, HOME_PAD).box(0, 0.42, -0.6, 0.9, 1.5, 0.34, HOME_PAD);
    g.limb(0, 0.5, -1.2, 0, 3.4, 0.4, 0.11, STEEL).limb(0, 1.5, -1.3, 0, 3.8, 0.4, 0.07, STEEL);
    g.box(0, 2.95, 0.62, 1.8, 1.1, 0.06, 0xf4fafc).box(0, 3.12, 0.67, 0.6, 0.06, 0.03, RED).box(0, 3.52, 0.67, 0.6, 0.06, 0.03, RED);
    for (const s of [-1, 1]) g.box(s * 0.28, 3.12, 0.67, 0.05, 0.46, 0.03, RED).box(s * 0.9, 2.9, 0.64, 0.1, 1.2, 0.16, RED);
    const n = 10;
    for (let k = 0; k < n; k++) {
      const at = (j: number, r: number): [number, number] => [Math.cos((j / n) * TAU) * r, 1.4 + Math.sin((j / n) * TAU) * r];
      const [[x0, z0], [x1, z1], [x2, z2]] = [at(k, 0.3), at(k + 1, 0.3), at(k + 0.5, 0.18)];
      g.limb(x0, 3.05, z0, x1, 3.05, z1, 0.025, 0xf0681e).limb(x0, 3.03, z0, x2, 2.6, z2, 0.012, WHITE).limb(x1, 3.03, z1, x2, 2.6, z2, 0.012, WHITE);
    }
    g.box(0, 3, 0.86, 0.14, 0.08, 0.46, 0xf0681e);
  },
  tennisnet: (g) => {
    for (const s of [-1, 1]) g.cyl(s * 6.2, 0, 0, 0.07, 0.07, 1.12, 8, 0x2f6f5a);
    g.box(0, 0.94, 0, 12.4, 0.1, 0.06, WHITE).box(0, 0.1, 0, 12.4, 0.05, 0.03, DARK).box(0, 0, 0, 0.08, 0.96, 0.07, WHITE);
    for (let k = 1; k < 6; k++) g.box(0, 0.05 + k * 0.15, 0, 12.4, 0.022, 0.022, DARK);
    for (let k = 0; k <= 40; k++) g.box(-6.1 + k * 0.305, 0.05, 0, 0.022, 0.9, 0.022, DARK);
  },
  umpirechair: (g) => {
    for (const x of [-0.42, 0.42]) g.limb(x, 0, 0.5, x * 0.8, 1.7, 0.1, 0.05, WHITE).limb(x, 0, -0.55, x * 0.8, 1.7, -0.3, 0.05, WHITE);
    for (let k = 1; k < 5; k++) g.box(0, k * 0.34, 0.5 - k * 0.08, 0.8 - k * 0.03, 0.05, 0.09, WHITE);
    g.box(0, 1.7, -0.1, 0.8, 0.09, 0.66, 0x2f6f5a).box(0, 1.79, -0.4, 0.8, 0.62, 0.08, 0x2f6f5a);
    for (const x of [-0.42, 0.42]) g.box(x, 1.95, -0.1, 0.06, 0.06, 0.6, WHITE);
    g.cyl(0, 1.8, -0.5, 0.03, 0.03, 0.9, 5, STEEL).cyl(0, 2.6, -0.2, 0.62, 0.04, 0.28, 8, YELLOW);
  },
};
