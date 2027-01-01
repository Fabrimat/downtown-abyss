/**
 * How each area of a building looks: one row of colours each, and nothing else to change for another office. The
 * models paint the parts that belong to the area in one of the four stand-ins of `PAINT`, and the shader of the
 * things puts the colour of the area where each of them stands in its place.
 */
import { Color } from 'three';
import type { AreaId } from '../../sim/inside/layout';

/** Pure colours that no model has of its own. */
export const PAINT = { wall: 0xff00ff, top: 0x00ffff, skirt: 0x00ff00, accent: 0x0000ff } as const;

/** 0 slabs, 1 planks, 2 chequers, 3 tiles, 4 carpet, 5 plates. */
export interface Look {
  floor: number;
  pattern: 0 | 1 | 2 | 3 | 4 | 5;
  wall: number;
  skirt: number;
  /** For the furniture, the posts of the doorways and the things on the walls. */
  accent: number;
  rug: number;
}

const look = (floor: number, pattern: Look['pattern'], wall: number, skirt: number, accent: number, rug: number): Look => ({ floor, pattern, wall, skirt, accent, rug });

export const LOOKS: Record<AreaId, Look> = {
  loading: look(0x9a968e, 0, 0xe06a2b, 0x3b4252, 0xf0b63c, 0xc9b37a),
  store: look(0xb58a58, 1, 0x3f7d4e, 0x25452f, 0x4f9b5c, 0x8c6a44),
  packing: look(0xe0c48e, 0, 0x9a5a2c, 0x5e3518, 0xd9534a, 0xc7a266),
  production: look(0xa3adaa, 5, 0x46525f, 0x2b333d, 0xf0b63c, 0x7d8884),
  furnaces: look(0xa8624c, 3, 0x7a2e24, 0x40160f, 0xf08a2c, 0x6e3a2e),
  workshop: look(0x8b93a0, 5, 0x66762f, 0x39431a, 0xf08a2c, 0x6c7482),
  painting: look(0xf2df8e, 0, 0xc23f74, 0x7c2348, 0x2f8fd0, 0xd9b94e),
  lab: look(0xeaf6f1, 3, 0x6fcaa8, 0x35876c, 0x35a882, 0xbfe6d8),
  canteen: look(0xf5e2b8, 2, 0xc93a34, 0x84201c, 0xd9453c, 0xd96a5a),
  changing: look(0xa6cdea, 3, 0x2f62ad, 0x1c3d70, 0x3d74c4, 0x6e9fd2),
  control: look(0x4d5a78, 5, 0x232c47, 0x141a2b, 0x45c4b4, 0x3b4664),
  office: look(0x86c4bc, 4, 0x1d6b70, 0x0f4246, 0xf0b63c, 0x4f9c98),
  meeting: look(0xb06a55, 1, 0x8a2540, 0x551526, 0xe8d2a0, 0x8c3a48),
  archive: look(0xdcae52, 2, 0x8a6320, 0x553b10, 0x8a5a24, 0xc08f34),
  anteroom: look(0xd6ccb8, 2, 0x5b6690, 0x363e5c, 0xb85a6c, 0x8c3f52),
  boss: look(0x39487a, 4, 0x1d2647, 0x10162b, 0xe8b84a, 0x7a2440),
};

/** The main way and whatever else belongs to the house: the yellow and dark blue of the Department. */
export const HOUSE: Look = look(0xd8cfb8, 0, 0xf4ecd8, 0x3b4a6b, 0xf0b63c, 0x56607f);

/** The ground the building stands on, all around it, as a cut model stands on a table. Nothing is ever black. */
export const GROUND = 0x9fb896;

/** Of the courts the one the canteen looks into has the tree, the others a bench by a little pond. */
export const isYard = (ring: readonly { of: string }[]): boolean => ring.some(({ of }) => of === 'canteen');

/** The flat top of a wall: clearly lighter than its body. It is what draws the plan of the rooms. */
export function topOf(wall: number): number {
  return new Color(wall).lerp(new Color(0xfff6e4), 0.72).getHex();
}
