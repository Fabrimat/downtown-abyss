/** The machines of the container terminal. What moves on them is moved by the shader, see MOVES in parts.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';
import { ALWAYS, CREAM, DARK, GLASS, LAMP, LIGHT, MOVES, RED, STEEL, T, TYRE, WHITE, YELLOW } from './parts';

type Key = Extract<ArchKey, 'quaycrane' | 'yardcrane' | 'straddle'>;

/**
 * Trolleys run from 1.4 m in front of their place to 9.9 m behind it, and loads go down by 8.8 m. This many tenths
 * of that on cranes of another size: it goes into `Geo.hinge`, which only wings use otherwise.
 */
export const REACH = { quaycrane: 26, yardcrane: 12 } as const;

/** A container on its frame, hanging from ropes that end at `top`. The load moves down, the trolley does not. */
function load(g: Geo, y: number, top: number, z: number, hex: number): void {
  g.moving = (h) => (h > top - 0.6 ? MOVES.trolley : MOVES.load);
  for (const x of [-1.8, 1.8]) for (const s of [-0.8, 0.8]) g.box(x, y + 2.9, z + s, 0.16, top - y - 2.9, 0.16, DARK);
  g.box(0, y + 2.52, z, 6, 0.4, 2.1, YELLOW).box(0, y, z, 6.2, 2.5, 2.4, hex);
  for (const x of [-2.4, -1.2, 0, 1.2, 2.4]) g.box(x, y + 0.15, z, 0.35, 2.2, 2.52, 0x3a6f94);
}

export const TERMINAL: Record<Key, (g: Geo) => void> = {
  // The water begins at z = 4: 30 m on the quay, 22 m over the ships.
  quaycrane: (g) => {
    const [back, front] = [-14.4, 2.2];
    for (const x of [-5.2, 5.2]) {
      for (const z of [back, front]) g.box(x, 0, z, 2.6, 1.5, 3, DARK).box(x, 1.5, z, 1.5, 29.9, 1.5, WHITE, T).box(x * 0.72, 26.9, z, 1.6, 0.4, 1, LIGHT, 0, LAMP);
      g.box(x, 12, -6.1, 1.1, 1.3, 15.1, WHITE, T).box(x, 2.2, -6.1, 1, 1, 15.1, WHITE, T);
      g.limb(x, 2.8, front, x, 12.2, back, 0.42, CREAM, 0.42);
    }
    // The upper beams lie across the arm, so that the trolley has a free way below it.
    for (const z of [back, front]) g.box(0, 31.3, z, 12.6, 1.5, 1.8, WHITE, T).box(0, 12.1, z, 8.9, 1.1, 1, WHITE, T);
    // The arm: two girders from the back of the quay to far over the ship, held by the tower above the front legs.
    for (const x of [-2.2, 2.2]) {
      g.box(x, 29.5, 0, 1.1, 1.8, 51.4, WHITE, T).box(x, 31.5, front, 1, 11, 1.2, WHITE, T);
      g.limb(x, 42, front, x, 31.2, 23.6, 0.3, DARK, 0.3).limb(x, 42, front, x, 31.2, 12.4, 0.3, DARK, 0.3).limb(x, 42, front, x, 31.2, -12.2, 0.3, DARK, 0.3);
    }
    for (const z of [-25.3, -12, 12.6, 25.3]) g.box(0, 29.7, z, 5.6, 1.3, 1, CREAM);
    g.box(0, 42.4, front, 5.8, 1, 1.6, WHITE, T).box(0, 43.4, front, 0.8, 0.7, 0.8, 0xff6b57, 0, ALWAYS).box(0, 31, 25.3, 0.8, 0.7, 0.8, 0xff6b57, 0, ALWAYS);
    // The engine house, with a lit window, and the lift along one of the legs.
    g.box(0, 31.2, -17.5, 7, 4.1, 9, CREAM).box(0, 35.3, -17.5, 7.5, 0.5, 9.5, WHITE, T).box(0, 32.8, -12.94, 4.4, 1.3, 0.12, LIGHT, 0, LAMP).box(1.8, 35.8, -19, 1.8, 0.9, 1.8, STEEL);
    g.box(6.775, 0.4, back, 1.85, 27, 1.6, STEEL).box(6.9, 6, back + 0.84, 0.9, 1.7, 0.1, GLASS);
    g.hinge = REACH.quaycrane;
    g.moving = () => MOVES.trolley;
    g.box(0, 26.6, 15, 5.6, 1, 6.8, DARK).box(2.7, 24.2, 11.6, 2, 2.4, 2, GLASS, 0, LAMP).box(2.7, 23.95, 11.6, 2.2, 0.27, 2.2, CREAM);
    for (const x of [-2.2, 2.2]) g.box(x, 27.5, 14.6, 0.5, 2.03, 5, DARK);
    load(g, 23, 26.7, 14.6 + 2.6, 0x3f7ba3);
    g.moving = () => 0;
    g.hinge = 0;
  },
  // On tyres across a block of stacks and the lane beside it, which is at -z.
  yardcrane: (g) => {
    for (const z of [-11, 11]) {
      for (const x of [-3.4, 3.4]) {
        g.box(x, 1.5, z, 0.9, 13.6, 0.9, WHITE, T);
        for (const d of [-0.85, 0.85]) g.roll(x + d, 0.8, z, 0.8, 0.7, 9, TYRE, 0, false);
      }
      g.box(0, 1.35, z, 8.6, 0.8, 1.2, DARK).box(0, 9, z, 6, 0.6, 0.6, WHITE, T);
      g.box(0, 15.1, z, 8.4, 0.9, 1.2, WHITE, T);
    }
    for (const x of [-2.4, 2.4]) g.box(x, 16, 0, 0.9, 1.3, 23.6, WHITE, T);
    g.box(0, 2.15, 11.2, 4.4, 1.9, 1.5, YELLOW).box(-3.4, 15.2, -11.72, 0.9, 0.5, 0.2, LIGHT, 0, LAMP).box(3.4, 17.3, 11, 0.5, 0.45, 0.5, 0xffb347, 0, ALWAYS);
    g.hinge = REACH.yardcrane;
    g.moving = () => MOVES.trolley;
    g.box(0, 17.27, 4, 5.8, 0.83, 3.4, DARK).box(2.2, 13.3, 2, 1.4, 1.8, 1.4, GLASS, 0, LAMP).box(1.73, 15.05, 2.4, 0.34, 2.4, 0.4, DARK);
    load(g, 11.6, 17.5, 4, 0x3f7ba3);
    g.moving = () => 0;
    g.hinge = 0;
  },
  // A box between its legs, a driver on top. It drives over the stacks as if they were not there.
  straddle: (g) => {
    for (const x of [-2.1, 2.1]) {
      for (const z of [-3.6, -1.2, 1.2, 3.6]) g.roll(x, 0.62, z, 0.62, 0.62, 8, TYRE, 0, true);
      g.box(x, 1.05, 0, 0.8, 0.8, 9, WHITE, T);
      for (const z of [-3.2, 3.2]) g.box(x, 1.85, z, 0.6, 7.6, 0.7, WHITE, T);
      g.box(x, 9.4, 0, 0.8, 0.8, 8.6, WHITE, T);
    }
    for (const z of [-3.2, 3.2]) g.box(0, 9.55, z, 3.5, 0.6, 0.9, CREAM);
    // The hoist, on two bars from side to side, from which the ropes hang.
    for (const z of [-1.8, 1.8]) g.box(0, 9.55, z, 3.5, 0.6, 0.7, CREAM);
    g.box(-0.9, 10.1, 0, 1.9, 1.2, 3.4, DARK).box(1.3, 10.2, 2.7, 1.7, 1.6, 1.7, GLASS, 0, LAMP).box(1.3, 11.8, 2.7, 1.9, 0.2, 1.9, CREAM).box(-0.9, 11.3, 0, 0.4, 0.35, 0.4, 0xffb347, 0, ALWAYS);
    for (const x of [-1, 1]) for (const z of [-1.8, 1.8]) g.box(x, 5.6, z, 0.14, 4, 0.14, DARK);
    g.box(0, 5.22, 0, 2.2, 0.43, 5.6, YELLOW).box(0, 2.75, 0, 2.4, 2.5, 6.2, RED);
  },
};
