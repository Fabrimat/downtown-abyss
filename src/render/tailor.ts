/**
 * The bodies of people and everything they can wear or hold, built from tubes and boxes.
 *
 * All people are drawn from one mesh: a body, and a few empty places for hair, face, skirt, back
 * and hands. What fills a place is looked up in a table by the graphics card, one row per piece,
 * so any mixture of clothes stays a single draw call and nobody carries triangles of clothes that
 * somebody else wears. Colours are numbers too: either a dye that everybody has their own of, or a
 * fixed colour of the material.
 */
import { TAU } from '../core/math';
import { BODY, BONE, STICK, euler, rotate, type Turn, type Vec } from './gait';

/** What has its own colour on everybody. `hat` also dyes scarves, ties and what is on the back, `item` what is in the hands. */
export const DYE = { skin: 0, hair: 1, top: 2, sleeve: 3, cuff: 4, front: 5, thigh: 6, shin: 7, shoe: 8, skirt: 9, hat: 10, item: 11 } as const;
export const DYES = 12;

/** Every colour there is, by name. Dyes are picked from these too. */
export const COLOURS = {
  // Skin, light to dark.
  skin0: 0xf6d3b8, skin1: 0xeebf9d, skin2: 0xe0a981, skin3: 0xcd9268, skin4: 0xb87a52, skin5: 0x9c6340, skin6: 0x824f32, skin7: 0x6a3e29, skin8: 0x543221,
  // Hair.
  black: 0x231d22, coffee: 0x3b2720, brown: 0x5d3d29, chestnut: 0x7d4a2b, ginger: 0xb7602c, sand: 0xc79a5b, blond: 0xe3c27c, ash: 0x8c857f, silver: 0xc4c1bd, snow: 0xebe8e3, plum: 0x8c3f74, teal: 0x2f8a92,
  // Cloth.
  white: 0xf7f3ea, cream: 0xeadfc6, stone: 0xb9ae9c, grey: 0x868b95, slate: 0x55606f, night: 0x2f3648, ink: 0x23252f, navy: 0x2d4468, denim: 0x486d97, wash: 0x7ba0c0, sky: 0x9cc7dc, mint: 0x9fd0b4, sage: 0x7d9a72, forest: 0x3f6b4d, olive: 0x7a7a45, mustard: 0xdca437, sun: 0xf4c84f, orange: 0xea7f35, coral: 0xec7c66, red: 0xd2473f, wine: 0x8a2f42, pink: 0xeea6b4, rose: 0xc95c7c, lilac: 0xa88bc4, violet: 0x68509a, tan: 0xc49a6c, camel: 0xa9774b, earth: 0x6f4d38, sea: 0x2f8f9d,
  // Work.
  hivis: 0xf28a24, lime: 0xcfe04a, shine: 0xf2f4ee, scrubs: 0x4fa3a8, police: 0x27365c,
  // Things.
  screen: 0xc8efff, metal: 0xaab2bd, tyre: 0x2b2f3a, wood: 0xa9764a, straw: 0xe6c47a, paper: 0xf3efe4, print: 0x9a978f, card: 0xc99a63, leaf: 0x6da14f, bread: 0xd9a25c, vanilla: 0xfbeecb, glass: 0xa9c3d1, foam: 0xd9d4c8,
} as const;
export type Colour = keyof typeof COLOURS;
export const COLOUR_NAMES = Object.keys(COLOURS) as Colour[];

/** Number of a colour in the table of colours. */
export const colourIndex = Object.fromEntries(COLOUR_NAMES.map((name, i) => [name, i])) as Record<Colour, number>;
const fixed = (name: Colour): number => DYES + colourIndex[name];
/** Lit by itself, in figures.ts. */
export const SCREEN = fixed('screen');
/**
 * Parts of the face on the near body. They take their colour from the skin or the hair, and
 * everybody has their own shape of them, see figures.ts. No dye and no colour is numbered as high.
 */
export const FEATURE = { nose: 250, white: 251, pupil: 252, brow: 253, mouth: 254 } as const;

/** Height, radius to the side and to the front, middle to the side and to the front, how much higher the front is, bone, how much higher the left is. */
type Ring = readonly [number, number, number, number?, number?, number?, number?, number?];
type Paint = number | ((span: number, seg: number) => number);
/** Bone, second bone, weight of the second one. */
type Hold = number | ((ring: number, angle: number) => readonly [number, number, number]);

interface Tube {
  top?: Paint;
  bottom?: Paint;
  /** Turned by so much of one side. */
  phase?: number;
  /** Leaves out some of the sides. */
  gap?: (span: number, seg: number) => boolean;
  /** Where each corner of a ring is, for sides that are not all as wide. */
  angle?: (k: number) => number;
}

/** Numbers per corner: x, y, z, bone, second bone, its weight, paint. */
export const STEP = 7;

export class Shape {
  readonly data: number[] = [];
  private turn: Turn | null = null;
  private shift: Vec = [0, 0, 0];
  private scale = 1;
  private push: Vec = [0, 0, 0];

  constructor(readonly far: boolean) {}

  /** Everything made in there is turned and moved. */
  placed(turn: Turn, x: number, y: number, z: number, make: () => void): this {
    this.turn = turn;
    this.shift = [x, y, z];
    make();
    this.turn = null;
    this.shift = [0, 0, 0];
    return this;
  }

  /** Everything made in there is `k` times as large, around the origin, and then moved by `y` and `z`. */
  sized(k: number, y: number, z: number, make: () => void): this {
    this.scale = k;
    this.push = [0, y, z];
    make();
    this.scale = 1;
    this.push = [0, 0, 0];
    return this;
  }

  private corner(v: Vec, hold: readonly [number, number, number], paint: number): void {
    const p = this.turn ? rotate(this.turn, v) : v;
    const { scale: k, shift, push } = this;
    this.data.push((p[0] + shift[0]) * k + push[0], (p[1] + shift[1]) * k + push[1], (p[2] + shift[2]) * k + push[2], ...hold, paint);
  }

  /** Rings of `n` corners on top of each other, listed from the bottom to the top of the outer side. */
  tube(on: Hold, rings: readonly Ring[], n: number, paint: Paint, { top, bottom, phase = -0.5, gap, angle = (k) => ((k + phase) / n) * TAU }: Tube = {}): this {
    const at = (r: number, k: number): [Vec, readonly [number, number, number]] => {
      const [h, rx, rz, x = 0, z = 0, tilt = 0, bone, skew = 0] = rings[r]!;
      const a = angle(k);
      const c = Math.cos(a);
      return [[x + rx * Math.sin(a), h + tilt * c + skew * Math.sin(a), z + rz * c], typeof on === 'function' ? on(r, a) : [bone ?? on, 0, 0]];
    };
    const tri = (paint_: number, ...c: [Vec, readonly [number, number, number]][]): void => {
      for (const [v, h] of c) this.corner(v, h, paint_);
    };
    const dye = (p: Paint, span: number, seg: number): number => (typeof p === 'function' ? p(span, seg) : p);
    for (let r = 0; r < rings.length - 1; r++) {
      for (let k = 0; k < n; k++) {
        if (gap?.(r, k)) continue;
        const p = dye(paint, r, k);
        const flat0 = rings[r]![1] < 1e-4;
        const flat1 = rings[r + 1]![1] < 1e-4;
        if (!flat0) tri(p, at(r, k), at(r, k + 1), at(r + 1, k + 1));
        if (!flat1) tri(p, at(r, k), at(r + 1, k + 1), at(r + 1, k));
      }
    }
    const last = rings.length - 1;
    for (let k = 1; k < n - 1; k++) {
      if (top !== undefined) tri(dye(top, last, k), at(last, 0), at(last, k), at(last, k + 1));
      if (bottom !== undefined) tri(dye(bottom, 0, k), at(0, 0), at(0, k + 1), at(0, k));
    }
    return this;
  }

  /** Box standing at height y. `taper` widens or narrows its top. */
  box(on: Hold, x: number, y: number, z: number, w: number, h: number, d: number, paint: number, taper = 1): this {
    const a = w * Math.SQRT1_2;
    const c = d * Math.SQRT1_2;
    return this.tube(on, [[y, a, c, x, z], [y + h, a * taper, c * taper, x, z]], 4, paint, { top: paint, bottom: paint });
  }

  /** Flat patch that looks to the front, around the given middle. */
  quad(on: number, x: number, y: number, z: number, w: number, h: number, paint: number): this {
    const at = (dx: number, dy: number): void => this.corner([x + (dx * w) / 2, y + (dy * h) / 2, z], [on, 0, 0], paint);
    for (const [dx, dy] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] as const) at(dx, dy);
    return this;
  }

  /** A flat shape that looks to the front at `z = deep / 2`, and the same one to the back. */
  slab(on: number, corners: readonly (readonly [number, number])[], deep: number, paint: number): this {
    const at = (k: number, z: number): void => this.corner([corners[k]![0], corners[k]![1], z], [on, 0, 0], paint);
    for (let k = 1; k < corners.length - 1; k++) {
      for (const n of [0, k, k + 1]) at(n, deep / 2);
      for (const n of [0, k + 1, k]) at(n, -deep / 2);
    }
    return this;
  }

  /** Thin upright rod without ends. */
  rod(on: Hold, x: number, y: number, z: number, r: number, h: number, paint: number): this {
    return this.tube(on, [[y, r, r, x, z], [y + h, r, r, x, z]], 3, paint);
  }

  /** Details that nobody sees from far away. */
  fine(more: () => void): this {
    if (!this.far) more();
    return this;
  }

  /** Lumpy ball. */
  ball(on: Hold, x: number, y: number, z: number, r: number, paint: number, tall = 1, n = this.far ? 4 : 6): this {
    const h = r * tall;
    return this.tube(on, this.far ? [[y - h, 0, 0, x, z], [y, r, r, x, z], [y + h, 0, 0, x, z]] : [[y - h, 0, 0, x, z], [y - h * 0.5, r * 0.87, r * 0.87, x, z], [y + h * 0.35, r * 0.94, r * 0.94, x, z], [y + h, 0, 0, x, z]], n, paint);
  }

  get corners(): number {
    return this.data.length / STEP;
  }

  get triangles(): number {
    return this.corners / 3;
  }
}

const { hips: H, chest: C, head: HEAD, holdR: HAND, front: FRONT, back: BACK } = BONE;

// The body

export function body(s: Shape): void {
  const { far } = s;
  const n = far ? 5 : 8;
  // Trousers up to the waist, and the shirt from there. The strip in front is a colour of its own.
  s.tube(H, far ? [[-0.09, 0.11, 0.09], [0.03, 0.17, 0.125]] : [[-0.1, 0.1, 0.085], [-0.01, 0.165, 0.122], [0.09, 0.156, 0.116]], n, DYE.thigh, { bottom: DYE.thigh });
  const shirt = (span: number, seg: number): number => (seg === 0 && span < 3 ? DYE.front : DYE.top);
  if (far) s.tube(C, [[-0.05, 0.16, 0.12], [0.3, 0.2, 0.13], [0.45, 0.15, 0.1]], n, DYE.top, { top: DYE.top });
  else s.tube(C, [[-0.01, 0.157, 0.117], [0.16, 0.166, 0.122], [0.33, 0.192, 0.127], [0.43, 0.186, 0.108], [0.485, 0.105, 0.075], [0.5, 0.06, 0.06]], n, shirt);
  if (!far) s.tube(C, [[0.46, 0.06, 0.058], [0.57, 0.056, 0.056, 0, 0.008]], 5, DYE.skin);

  for (const side of [1, -1]) {
    const arm = side > 0 ? BONE.armL : BONE.armR;
    const fore = arm + 1;
    if (far) {
      s.tube(arm, [[-0.31, 0.04, 0.045, 0, 0, 0, fore], [-0.22, 0.036, 0.04, 0, 0, 0, fore], [-0.24, 0.052, 0.052], [0.04, 0.058, 0.055]], 3, (span) => (span === 0 ? DYE.skin : span === 1 ? DYE.cuff : DYE.sleeve), { top: DYE.sleeve });
    } else {
      s.tube(arm, [[-0.235, 0.036, 0.037, 0, 0, 0, fore], [-0.045, 0.047, 0.047, 0, 0, 0, fore], [-0.215, 0.05, 0.051], [-0.03, 0.066, 0.066], [0.05, 0.036, 0.04]], 5, (span) => (span < 2 ? DYE.cuff : DYE.sleeve), { top: DYE.sleeve, phase: 0 });
      s.tube(fore, [[-0.36, 0.024, 0.036], [-0.305, 0.04, 0.056], [-0.225, 0.03, 0.036]], 4, DYE.skin, { bottom: DYE.skin });
    }
    const thigh = side > 0 ? BONE.thighL : BONE.thighR;
    const shin = thigh + 1;
    if (far) {
      s.tube(thigh, [[-0.37, 0.05, 0.055, 0, 0, 0, shin], [-0.02, 0.066, 0.07, 0, 0, 0, shin], [-0.02, 0.095, 0.1]], 3, (span) => (span === 0 ? DYE.shin : DYE.thigh), { phase: 0 });
      s.box(shin + 1, 0, -BODY.ankle, 0.045, 0.11, 0.1, 0.25, DYE.shoe, 0.75);
    } else {
      s.tube(thigh, [[-0.365, 0.044, 0.048, 0, 0, 0, shin], [-0.17, 0.057, 0.062, 0, -0.012, 0, shin], [-0.05, 0.06, 0.064, 0, 0, 0, shin], [-0.35, 0.066, 0.07], [-0.02, 0.085, 0.096]], 5, (span) => (span < 2 ? DYE.shin : DYE.thigh), { top: DYE.thigh, phase: 0 });
      s.tube(shin + 1, [[-BODY.ankle, 0.056, 0.134, 0, 0.05], [-0.035, 0.054, 0.125, 0, 0.045], [0.02, 0.048, 0.056, 0, -0.008]], 6, DYE.shoe, { top: DYE.shoe, bottom: DYE.shoe });
    }
  }

  if (far) s.tube(HEAD, [[-0.02, 0.07, 0.07], [0.1, 0.14, 0.15], [0.27, 0.148, 0.154], [0.36, 0.07, 0.08]], 5, DYE.skin, { top: DYE.skin });
  else {
    s.tube(HEAD, [[0.025, 0.07, 0.085, 0, 0.014], [0.09, 0.132, 0.142], [0.19, 0.163, 0.17], [0.3, 0.15, 0.158], [0.375, 0.08, 0.09]], 8, DYE.skin, { top: DYE.skin, bottom: DYE.skin });
    s.box(HEAD, 0, 0.125, 0.158, 0.036, 0.052, 0.045, FEATURE.nose, 0.7);
    // The white of the eyes keeps them readable on every tone of skin.
    for (const x of [-0.06, 0.06]) s.quad(HEAD, x, 0.212, 0.1575, 0.042, 0.034, FEATURE.white).quad(HEAD, x * 0.96, 0.21, 0.1592, 0.024, 0.033, FEATURE.pupil).quad(HEAD, x, 0.253, 0.159, 0.056, 0.014, FEATURE.brow);
    s.quad(HEAD, 0, 0.096, 0.1405, 0.064, 0.022, FEATURE.mouth);
  }
}

// Clothes

type Piece = (s: Shape) => void;

/** From far away the lowest ring can be missed. */
const less = (s: Shape, rings: readonly Ring[]): readonly Ring[] => (s.far ? rings.slice(1) : rings);
/** A cap of hair or cloth on the head. */
const lathe = (s: Shape, rings: readonly Ring[], paint: Paint, more: Tube = {}): Shape => s.tube(HEAD, s.far && rings.length > 3 ? [rings[0]!, rings[rings.length >> 1]!, rings[rings.length - 1]!] : rings, s.far ? 5 : 8, paint, more);
/** Leaves the face free: the front side, or the three in front. */
const face = (s: Shape, wide: boolean, spans = 1) => (span: number, seg: number): boolean => span < (s.far ? 1 : spans) && (seg === 0 || (wide && !s.far && (seg === 1 || seg === 7)));
/** The whole face of somebody whose head is wrapped, in the spans from `from` to `to`. */
const opening = (s: Shape, from: number, to: number) => (span: number, seg: number): boolean => (s.far ? span === 0 && seg === 0 : span >= from && span <= to && (seg === 0 || seg === 1 || seg === 7));
/** Hair or cloth at the sides and the back, below a hat. */
const nape = (s: Shape, paint: Paint = DYE.hair): Shape => lathe(s, [[0.13, 0.166, 0.17, 0, -0.018, 0.07], [0.28, 0.17, 0.174, 0, -0.012]], paint, { gap: face(s, true) });
/** Parted on the left. From far away the wide ring has to stay, or the head comes through. */
const CROP: readonly Ring[] = [[0.18, 0.174, 0.178, 0, -0.01, 0.13, HEAD, 0.055], [0.285, 0.18, 0.184, 0, -0.008, 0.055, HEAD, 0.025], [0.375, 0.14, 0.146, 0.012, -0.012, 0.012], [0.42, 0.06, 0.07, 0.03, -0.014]];
const crop = (s: Shape): Shape => lathe(s, s.far ? [CROP[0]!, CROP[1]!, CROP[3]!] : CROP, DYE.hair, { top: DYE.hair });
/** Hair down the back. */
const mane = (s: Shape, low: number): Shape => s.tube(HEAD, s.far ? [[low, 0.11, 0.05, 0, -0.14], [0.27, 0.165, 0.09, 0, -0.09]] : [[low, 0.1, 0.035, 0, -0.14], [0.05, 0.155, 0.06, 0, -0.125], [0.27, 0.165, 0.09, 0, -0.09]], s.far ? 4 : 5, DYE.hair, { bottom: DYE.hair });
const tress = (s: Shape, low: number, z: number): Shape => s.tube(HEAD, [[low, 0.018, 0.018, 0, z - 0.03], [0.16, 0.048, 0.044, 0, z], [0.3, 0.045, 0.045, 0, z + 0.065]], s.far ? 3 : 5, DYE.hair);
const peak = (s: Shape, y: number, paint: number): Shape => s.box(HEAD, 0, y, 0.215, 0.21, 0.018, 0.14, paint, 0.92);
/** Short hair close to the head. */
const BUZZ: readonly Ring[] = [[0.2, 0.17, 0.176, 0, -0.004, 0.105], [0.305, 0.159, 0.167, 0, -0.003, 0.02], [0.386, 0.086, 0.096, 0, -0.003]];
const buzz = (s: Shape): Shape => lathe(s, BUZZ, DYE.hair, { top: DYE.hair });
/** One loc or braid, from where it leaves the head to where it ends. */
const strand = (s: Shape, x: number, z: number, low: number, r: number): Shape => s.tube(HEAD, [[low, r * 0.8, r * 0.8, x * 1.16, z * 1.16], [0.27, r, r, x, z]], 3, DYE.hair);
/** Ropes of hair around the sides and the back. From far away they are one mass. */
const strands = (s: Shape, low: number, r: number, list: readonly (readonly [number, number])[]): void => {
  if (s.far) mane(s, low);
  else for (const [x, z] of list) strand(s, x, z, low, r);
};
/** Hair that stands out at the sides and the back. In front the ring goes through the head, so it is closed from every side. */
const fluff = (s: Shape, rings: readonly [Ring, Ring, Ring, Ring]): Shape => s.tube(HEAD, s.far ? [rings[0], rings[1], rings[3]] : rings, s.far ? 5 : 6, DYE.hair);
/** Ropes of hair that come out from under a hat. */
const ropes = (s: Shape, low: number, r: number): Shape => {
  if (s.far) return fall(nape(s), low);
  for (const x of [-1, 1]) for (const [a, z] of [[0.148, 0.01], [0.118, -0.112], [0.042, -0.158]] as const) s.tube(HEAD, [[low, r * 0.8, r * 0.8, x * a * 1.25, z * 1.2], [0.258, r * 0.55, r * 0.55, x * a, z]], 3, DYE.hair);
  return s;
};
/** Hair down the back that begins inside of the hat. */
const fall = (s: Shape, low: number): Shape => s.tube(HEAD, s.far ? [[low, 0.11, 0.05, 0, -0.14], [0.255, 0.13, 0.08, 0, -0.075]] : [[low, 0.1, 0.035, 0, -0.145], [0.06, 0.152, 0.062, 0, -0.128], [0.255, 0.12, 0.08, 0, -0.075]], s.far ? 4 : 5, DYE.hair, { bottom: DYE.hair });
/** Two loose bunches of hair at the sides: widest below their middle, one the mirror of the other. */
const bunches = (s: Shape, x: number, y: number, z: number, r: number): Shape => {
  for (const k of [-1, 1]) {
    const rings: Ring[] = [[y - r * 1.05, 0, 0, k * x * 1.06, z], [y - r * 0.4, r, r * 0.95, k * x * 1.04, z], [y + r * 0.45, r * 0.86, r * 0.9, k * x, z + 0.008], [y + r * 0.95, 0, 0, k * x * 0.9, z + 0.015]];
    s.tube(HEAD, s.far ? [rings[0]!, [y - r * 0.05, r, r, k * x, z], rings[3]!] : rings, s.far ? 4 : 5, DYE.hair, { phase: k * 0.25 });
  }
  return s;
};
/** A small round cap that lies on whatever hair there is: height of its edge, how far back, and how wide. */
const kippah = (y: number, z = -0.032, r = 0.1): Piece => (s) => void s.tube(HEAD, s.far ? [[y, r, r, 0, z, 0.014], [y + 0.055, r * 0.5, r * 0.5, 0, z]] : [[y, r, r, 0, z, 0.014], [y + 0.042, r * 0.78, r * 0.78, 0, z, 0.008], [y + 0.062, r * 0.3, r * 0.3, 0, z]], s.far ? 5 : 7, DYE.hat, { top: DYE.hat });

/** Where hair begins, close to the skin: high on the forehead, down along the temples, low in the neck. */
const HAIRLINE: Ring = [0.2, 0.168, 0.172, 0, -0.004, 0.1];
const curls = (s: Shape): Shape => lathe(s, [[0.14, 0.196, 0.185, 0, -0.035, 0.13], [0.26, 0.232, 0.214, 0, -0.034, 0.066], [0.38, 0.2, 0.192, 0, -0.022, 0.01], [0.465, 0.09, 0.09, 0, -0.015]], DYE.hair, { top: DYE.hair });
/** Where the little twists of short coils stand, away from where a small cap would lie. */
const TWISTS: readonly Vec[] = [[-0.155, 0.315, 0.03], [0.155, 0.315, 0.03], [-0.115, 0.345, 0.11], [0.115, 0.345, 0.11], [0, 0.35, 0.135], [-0.055, 0.385, 0.085], [0.06, 0.385, 0.08], [-0.15, 0.31, -0.08], [0.15, 0.31, -0.08], [0, 0.31, -0.175]];
/** Where rows of braids and the partings between them begin and end, as angles from the crown. */
const ROWS = [-1.54, -1.04, -0.9, -0.39, -0.25, 0.25, 0.39, 0.9, 1.04, 1.54];

const HAIR = {
  crop: (s) => void crop(s),
  buzz: (s) => void buzz(s),
  quiff: (s) => void crop(s).tube(HEAD, [[0.3, 0.125, 0.06, 0.01, 0.125], [0.4, 0.13, 0.075, 0.02, 0.115], [0.46, 0.085, 0.045, 0.035, 0.1]], s.far ? 3 : 5, DYE.hair, { top: DYE.hair }),
  bob: (s) => void lathe(s, [[0.05, 0.188, 0.165, 0, -0.035, 0.02], [0.24, 0.192, 0.19, 0, -0.012, 0.055], [0.35, 0.165, 0.17, 0, -0.01, 0.015], [0.42, 0.08, 0.09, 0, -0.01]], DYE.hair, { top: DYE.hair, gap: face(s, true) }),
  long: (s) => void mane(crop(s), -0.17),
  tail: (s) => void tress(crop(s), 0, -0.235),
  bun: (s) => void crop(s).ball(HEAD, 0, 0.4, -0.1, 0.075, DYE.hair),
  curls: (s) => void curls(s),
  curlsLong: (s) => void mane(curls(s), -0.13),
  // Tight coils, cut short: a close round shape with little twists standing up all over it.
  coils: (s) => {
    lathe(s, [HAIRLINE, [0.27, 0.196, 0.194, 0, -0.012, 0.062], [0.365, 0.182, 0.182, 0, -0.012, 0.015], [0.425, 0.115, 0.12, 0, -0.012]], DYE.hair, { top: DYE.hair });
    s.fine(() => TWISTS.forEach(([x, y, z]) => s.tube(HEAD, [[y, 0.042, 0.042, x, z], [y + 0.062, 0, 0, x * 1.12, z * 1.12]], 3, DYE.hair)));
  },
  // A round cloud that begins at the hairline, close to the skin, and grows from there to all sides.
  afro: (s) => void lathe(s, [HAIRLINE, [0.235, 0.238, 0.205, 0, -0.04, 0.09], [0.35, 0.268, 0.236, 0, -0.038, 0.035], [0.465, 0.23, 0.208, 0, -0.034, 0.008], [0.55, 0.115, 0.11, 0, -0.032]], DYE.hair, { top: DYE.hair }),
  // Parted in the middle and tied low behind the ears. High on the head they would look like the ears of an animal.
  puffs: (s) => {
    bunches(buzz(s), 0.205, 0.18, -0.11, 0.11);
    s.fine(() => {
      s.placed(euler(-Math.PI / 2), 0, 0.389, -0.005, () => s.quad(HEAD, 0, 0, 0, 0.018, 0.18, DYE.skin));
      s.placed(euler(-0.81), 0, 0.357, 0.121, () => s.quad(HEAD, 0, 0, 0, 0.018, 0.092, DYE.skin));
      for (const k of [-1, 1]) s.placed(euler(0, 0, k * -0.9), k * 0.14, 0.262, -0.07, () => s.tube(HEAD, [[0, 0.045, 0.045], [0.062, 0, 0]], 3, DYE.hat));
    });
  },
  locs: (s) => strands(buzz(s), -0.02, 0.042,[[-0.17, 0.03], [0.17, 0.03], [-0.16, -0.07], [0.16, -0.07], [-0.09, -0.155], [0.09, -0.155], [0, -0.17]]),
  braids: (s) => strands(crop(s), -0.2, 0.026, [[-0.172, 0.02], [0.172, 0.02], [-0.11, -0.15], [0.11, -0.15], [0, -0.17]]),
  // Five rows from the forehead to the neck, with thin partings between them, and their ends in the neck.
  cornrows: (s) => {
    if (s.far) return void buzz(s);
    // Laid on its side: the height of a ring runs from back to front, and its last number downwards.
    s.placed(euler(Math.PI / 2), 0, 0, 0, () => s.tube(HEAD, [[-0.182, 0.085, 0.09, 0, -0.13], [-0.13, 0.168, 0.197, 0, -0.204], [0.07, 0.168, 0.196, 0, -0.212], [0.115, 0.12, 0.142, 0, -0.19, -0.03]], 9, (_, seg) => (seg % 2 ? DYE.skin : DYE.hair), { angle: (k) => Math.PI + ROWS[k]! }));
    for (const [x, z] of [[-0.105, -0.13], [-0.038, -0.165], [0.038, -0.165], [0.105, -0.13]] as const) s.tube(HEAD, [[0.0, 0.012, 0.012, x * 0.85, z * 0.95], [0.21, 0.03, 0.026, x, z]], 3, DYE.hair);
  },
  // Only a wreath of it is left.
  crown: (s) => void lathe(s, [[0.13, 0.157, 0.163, 0, -0.012, 0.09], [0.2, 0.174, 0.18, 0, -0.008], [0.275, 0.162, 0.168, 0, -0.008, -0.05]], DYE.hair, { gap: (_, seg) => seg === 0 || (!s.far && (seg === 1 || seg === 7)) }),
  plaits: (s) => {
    crop(s);
    for (const x of [-0.17, 0.17]) s.tube(HEAD, less(s, [[-0.09, 0.015, 0.015, x * 1.12, 0.02], [0.03, 0.036, 0.036, x * 1.1, 0], [0.2, 0.034, 0.034, x, -0.02]]), s.far ? 3 : 4, DYE.hair);
  },
  // Cloth around the head.
  scarf: (s) => void lathe(s, [[-0.06, 0.175, 0.15, 0, 0.0], [0.07, 0.15, 0.165, 0, -0.004], [0.2, 0.183, 0.186, 0, -0.012], [0.31, 0.178, 0.182, 0, -0.012], [0.405, 0.095, 0.105, 0, -0.012]], DYE.hat, { top: DYE.hat, gap: opening(s, 1, 2) }),
  // Wound in layers that cross over the forehead, high and round.
  turban: (s) => void lathe(s, [[0.228, 0.183, 0.188, 0, -0.012, 0.045], [0.31, 0.205, 0.21, 0, -0.01, 0.065], [0.41, 0.192, 0.196, 0, -0.018, 0.035], [0.485, 0.1, 0.105, 0, -0.022, 0.01]], DYE.hat, { top: DYE.hat }),
  // A cloth wound around the head and knotted on top.
  wrap: (s) => void lathe(s, [[0.245, 0.184, 0.19, 0, -0.012, 0.03], [0.33, 0.198, 0.204, 0, -0.015, 0.03], [0.43, 0.19, 0.19, 0, -0.035], [0.5, 0.09, 0.09, 0, -0.045]], DYE.hat, { top: DYE.hat }).ball(HEAD, 0.03, 0.475, 0.07, 0.07, DYE.hat, 0.7),
  hood: (s) => void lathe(s, [[0.0, 0.14, 0.15, 0, -0.02], [0.13, 0.188, 0.19, 0, -0.026], [0.31, 0.186, 0.196, 0, -0.018], [0.42, 0.095, 0.12, 0, -0.03]], DYE.top, { top: DYE.top, gap: face(s, true, 2) }),
  // Hats alone. The hair that shows below them is a piece of its own, in `UNDER`.
  cap: (s) => void peak(lathe(s, [[0.265, 0.18, 0.184, 0, -0.008], [0.34, 0.172, 0.176, 0, -0.008], [0.41, 0.1, 0.105, 0, -0.008]], DYE.hat, { top: DYE.hat }), 0.268, DYE.hat),
  beanie: (s) => void lathe(s, [[0.235, 0.187, 0.191, 0, -0.01, 0.02], [0.295, 0.19, 0.194, 0, -0.01, 0.02], [0.38, 0.146, 0.15, 0, -0.012], [0.445, 0.045, 0.045, 0, -0.014]], DYE.hat, { top: DYE.hat }),
  sunhat: (s) => void brim(s, 0.31, DYE.hat, fixed('white')),
  straw: (s) => void brim(s, 0.33, fixed('straw'), DYE.hat),
  bucket: (s) => void lathe(s, [[0.235, 0.232, 0.236, 0, 0, 0], [0.33, 0.168, 0.172], [0.395, 0.146, 0.15]], DYE.hat, { top: DYE.hat, bottom: DYE.hat }),
  beret: (s) => void lathe(s, [[0.275, 0.176, 0.18, 0, -0.01, 0.01], [0.35, 0.225, 0.22, 0.04, -0.02, -0.02], [0.41, 0.12, 0.12, 0.04, -0.02]], DYE.hat, { top: DYE.hat }),
  chef: (s) => void lathe(s, [[0.25, 0.186, 0.198, 0, 0], [0.37, 0.18, 0.19, 0, -0.004], [0.4, 0.23, 0.24, 0, -0.01], [0.56, 0.24, 0.25, 0, -0.02], [0.64, 0.12, 0.13, 0, -0.02]], DYE.hat, { top: DYE.hat }),
  helmet: (s) => void peak(lathe(s,[[0.255, 0.192, 0.205, 0, 0], [0.35, 0.182, 0.192, 0, -0.004], [0.44, 0.09, 0.095, 0, -0.006]], DYE.hat, { top: DYE.hat }), 0.255, DYE.hat).fine(() => s.box(HEAD, 0, 0.4, -0.006, 0.05, 0.055, 0.24, DYE.hat, 0.8)),
  peaked: (s) => void peak(lathe(s,[[0.265, 0.18, 0.184], [0.325, 0.182, 0.186], [0.355, 0.226, 0.23, 0, 0, 0.02], [0.4, 0.19, 0.194, 0, 0, 0.02]], (span) => (span === 0 ? fixed('ink') : DYE.hat), { top: DYE.hat }), 0.268, fixed('ink')).fine(() => s.box(HEAD, 0, 0.29, 0.18, 0.05, 0.06, 0.03, fixed('sun'))),
  bonnet: (s) => void lathe(s, [[0.275, 0.18, 0.184, 0, -0.01, 0.02], [0.34, 0.186, 0.19, 0, -0.015, 0.02], [0.41, 0.12, 0.12, 0, -0.02]], DYE.hat, { top: DYE.hat }),
} satisfies Record<string, Piece>;

/** The sides of a ring that are in front of the face. */
const front = (s: Shape, seg: number): boolean => seg === 0 || (!s.far && (seg === 1 || seg === 7));
const stubble = (s: Shape): Shape => lathe(s, [[0.165, 0.163, 0.17, 0, -0.008, 0.05], [0.28, 0.162, 0.169, 0, -0.008]], DYE.hair, { gap: face(s, true) });

/**
 * What shows besides the piece on the head: hair below a hat, one piece for every kind of hair,
 * cloth below a helmet, or a kippah on top of the hair. They share a place with the left hand and
 * have no more triangles than fit there, see LEFT. Above the edge of a hat they are inside of it.
 */
const UNDER = {
  short: (s) => void nape(s),
  stubble: (s) => void stubble(s),
  wreath: (s) => void HAIR.crown(s),
  bob: (s) => void lathe(s, [[0.05, 0.186, 0.165, 0, -0.035, 0.02], [0.19, 0.186, 0.182, 0, -0.014, 0.01], [0.275, 0.17, 0.174, 0, -0.012]], DYE.hair, { gap: (_, seg) => front(s, seg) }),
  long: (s) => void fall(nape(s), -0.17),
  tail: (s) => void nape(s).tube(HEAD, [[0, 0.018, 0.018, 0, -0.27], [0.12, 0.048, 0.044, 0, -0.22], [0.2, 0.034, 0.034, 0, -0.17]], s.far ? 3 : 5, DYE.hair),
  knot: (s) => void nape(s).ball(HEAD, 0, 0.13, -0.205, 0.062, DYE.hair),
  curls: (s) => void fluff(s, [[0.07, 0.14, 0.11, 0, -0.06], [0.135, 0.208, 0.16, 0, -0.06], [0.19, 0.198, 0.15, 0, -0.055], [0.255, 0.165, 0.145, 0, -0.035]]),
  curlsLong: (s) => void fluff(s, [[-0.13, 0.1, 0.06, 0, -0.12], [0.03, 0.2, 0.13, 0, -0.09], [0.17, 0.202, 0.15, 0, -0.06], [0.255, 0.165, 0.145, 0, -0.035]]),
  coils: (s) => void fluff(s, [[0.085, 0.14, 0.12, 0, -0.045], [0.13, 0.186, 0.15, 0, -0.05], [0.185, 0.188, 0.15, 0, -0.05], [0.255, 0.165, 0.145, 0, -0.035]]),
  afro: (s) => void fluff(s, [[0.04, 0.15, 0.12, 0, -0.06], [0.11, 0.246, 0.19, 0, -0.07], [0.18, 0.236, 0.18, 0, -0.065], [0.245, 0.165, 0.145, 0, -0.035]]),
  // They hang out from inside of the hat and end almost flat: with a long point at the end they would be ears again.
  puffs: (s) => {
    stubble(s);
    const top = s.far ? 0 : 0.045;
    for (const k of [-1, 1]) s.tube(HEAD, [[0.035, 0, 0, k * 0.19, -0.1], [0.075, 0.098, 0.094, k * 0.186, -0.095], [0.245, top, top, k * 0.105, -0.06]], 4, DYE.hair, { phase: k * 0.3 });
  },
  locs: (s) => void ropes(s, -0.02, 0.042),
  braids: (s) => void ropes(s, -0.2, 0.026),
  plaits: (s) => {
    nape(s);
    for (const x of [-0.17, 0.17]) s.tube(HEAD, less(s, [[-0.09, 0.015, 0.015, x * 1.12, 0.02], [0.03, 0.036, 0.036, x * 1.1, 0], [0.2, 0.026, 0.026, x, -0.02]]), 3, DYE.hair);
  },
  cornrows: (s) => {
    if (s.far) return void nape(s);
    s.tube(HEAD, [[0.13, 0.162, 0.168, 0, -0.014, 0.07], [0.262, 0.165, 0.171, 0, -0.01]], 16, (_, seg) => (seg % 2 ? DYE.hair : DYE.skin), { gap: (_, seg) => seg < 3 || seg > 13 });
    for (const x of [-0.055, 0.055]) s.tube(HEAD, [[0.0, 0.012, 0.012, x, -0.17], [0.16, 0.028, 0.026, x, -0.165]], 3, DYE.hair);
  },
  // The front of short hair, inside a hood.
  fringe: (s) => void s.tube(HEAD, [[0.265, 0.163, 0.17, 0, -0.002, 0.01], [0.32, 0.156, 0.166, 0, -0.002]], s.far ? 5 : 8, DYE.hair, { gap: (_, seg) => !front(s, seg) }),
  // Cloth. No job that asks for a helmet or a cap comes with a skirt, so its colour is free for this.
  veil: (s) => void lathe(s, s.far ? [[-0.06, 0.175, 0.15], [0.262, 0.175, 0.178, 0, -0.01]] : [[-0.06, 0.175, 0.15], [0.07, 0.158, 0.168, 0, -0.004], [0.262, 0.175, 0.178, 0, -0.01]], DYE.skirt, { gap: opening(s, 1, 1) }),
  bind: (s) => void nape(s, DYE.skirt),
  // On short hair, on almost none, on curls, on an afro and in front of a bun.
  kippah: kippah(0.382),
  kippahLow: kippah(0.352),
  kippahCurls: kippah(0.435),
  kippahAfro: kippah(0.552),
  kippahBun: kippah(0.392, 0.045, 0.082),
} satisfies Record<string, Piece>;

function brim(s: Shape, r: number, paint: number, band: number): Shape {
  if (s.far) return s.tube(HEAD, [[0.26, r, r], [0.3, 0.19, 0.19], [0.345, 0.18, 0.18], [0.42, 0.13, 0.135]], 5, (span) => (span === 1 ? band : paint), { top: paint, bottom: paint });
  return s.tube(HEAD, [[0.26, r, r * 1.02], [0.3, 0.188, 0.192], [0.345, 0.178, 0.182], [0.425, 0.13, 0.135]], 8, (span) => (span === 1 ? band : paint), { top: paint, bottom: paint });
}

/** Only the frames, so that the eyes look through them. */
const glasses = (s: Shape): Shape => {
  if (s.far) return s;
  const ink = fixed('ink');
  for (const x of [-0.06, 0.06]) s.quad(HEAD, x, 0.242, 0.169, 0.094, 0.013, ink).quad(HEAD, x, 0.182, 0.169, 0.094, 0.01, ink).quad(HEAD, x - 0.042, 0.212, 0.169, 0.01, 0.056, ink).quad(HEAD, x + 0.042, 0.212, 0.169, 0.01, 0.056, ink);
  return s.quad(HEAD, 0, 0.228, 0.169, 0.028, 0.011, ink);
};
const shades = (s: Shape): Shape => {
  if (s.far) return s;
  for (const x of [-0.058, 0.058]) s.box(HEAD, x, 0.18, 0.166, 0.084, 0.066, 0.014, fixed('ink'));
  return s.box(HEAD, 0, 0.222, 0.168, 0.2, 0.026, 0.02, fixed('ink'));
};
const beard = (s: Shape): Shape => s.tube(HEAD, less(s, [[0.0, 0.08, 0.1, 0, 0.024], [0.08, 0.146, 0.158, 0, 0.004], [0.155, 0.175, 0.182, 0, -0.004, -0.035]]), s.far ? 5 : 8, DYE.hair, { bottom: DYE.hair });
const shawl = (s: Shape): Shape => s.tube(C, less(s, [[0.43, 0.11, 0.1], [0.48, 0.135, 0.135, 0, 0.01], [0.545, 0.12, 0.125, 0, 0.012], [0.575, 0.08, 0.085, 0, 0.01]]), s.far ? 4 : 7, DYE.hat).fine(() => s.box(C, 0.06, 0.2, 0.135, 0.085, 0.28, 0.03, DYE.hat));

const FACE = {
  glasses: (s) => void glasses(s),
  shades: (s) => void shades(s),
  beard: (s) => void beard(s),
  moustache: (s) => void s.fine(() => s.box(HEAD, 0, 0.095, 0.15, 0.11, 0.028, 0.03, DYE.hair, 0.8)),
  beardGlasses: (s) => void glasses(beard(s)),
  shawl: (s) => void shawl(s),
} satisfies Record<string, Piece>;

/** Cloth that hangs from the waist. In front it follows the leg that is ahead, behind the other one. */
function hem(s: Shape, rings: readonly Ring[], loose: readonly number[], paint: Paint, more: Tube = {}): Shape {
  const last = rings.length - 1;
  const on = (ring: number, a: number): readonly [number, number, number] => {
    const c = Math.cos(a);
    const by = loose[s.far && ring ? last : ring]!;
    // At the sides the lower edge goes mostly with the leg next to it, so that knees apart stay under it.
    if (by >= 0.9 && Math.abs(c) < 0.5) return [c > -0.1 ? FRONT : BACK, Math.sin(a) > 0 ? BONE.thighL : BONE.thighR, 0.7];
    return [H, c >= 0 ? FRONT : BACK, Math.min(1, Math.abs(c) * 2.3) * by];
  };
  const [h, x, z] = rings[0]!;
  // Legs begin beside the middle and take the cloth with them: that much narrower here.
  const low: Ring = [h, loose[0]! >= 0.9 ? x - BODY.hip * 0.6 : x, z];
  return s.tube(on, [low, ...(s.far ? rings.slice(last) : rings.slice(1))], s.far ? 6 : 8, paint, more);
}

const SKIRT = {
  mini: (s) => void hem(s, [[-0.26, 0.235, 0.18], [-0.05, 0.205, 0.148], [0.1, 0.162, 0.122]], [1, 0.4, 0], DYE.skirt, { bottom: DYE.skirt }),
  knee: (s) => void hem(s, [[-0.43, 0.25, 0.2], [-0.05, 0.206, 0.15], [0.1, 0.162, 0.122]], [1, 0.4, 0], DYE.skirt, { bottom: DYE.skirt }),
  long: (s) => void hem(s, [[-0.68, 0.265, 0.215], [-0.05, 0.207, 0.152], [0.1, 0.162, 0.122]], [1, 0.4, 0], DYE.skirt, { bottom: DYE.skirt }),
  coat: (s) => void hem(s, [[-0.4, 0.24, 0.192], [-0.05, 0.21, 0.154], [0.13, 0.174, 0.132]], [1, 0.4, 0], DYE.top, { bottom: DYE.top }),
  jacket: (s) => void hem(s, [[-0.1, 0.21, 0.153], [0.12, 0.173, 0.131]], [0.35, 0], DYE.top, { bottom: DYE.top }),
  tunic: (s) => void hem(s, [[-0.22, 0.226, 0.166], [-0.05, 0.207, 0.15], [0.12, 0.168, 0.127]], [0.9, 0.4, 0], DYE.top, { bottom: DYE.top }),
  apron: (s) => void hem(s, [[-0.36, 0.2, 0.175], [0.1, 0.17, 0.13]], [1, 0], DYE.skirt, { gap: (_, seg) => seg > 1 && seg < (s.far ? 5 : 7) }).box(C, 0, 0.03, 0.125, 0.22, 0.27, 0.02, DYE.skirt, 0.85),
} satisfies Record<string, Piece>;

const straps = (s: Shape, paint: number): Shape => (s.far ? s : s.box(C, 0.1, 0.14, 0.11, 0.035, 0.31, 0.05, paint, 0.8).box(C, -0.1, 0.14, 0.11, 0.035, 0.31, 0.05, paint, 0.8));
const band = (s: Shape, y: number, h: number, paint: number, out = 0): Shape => s.tube(C, [[y, 0.17 + out, 0.127 + out], [y + h, 0.176 + out, 0.13 + out]], s.far ? 5 : 8, paint);

const LOAD = {
  rucksack: (s) => void straps(s, DYE.hat).box(C, 0, 0.06, -0.19, 0.27, 0.36, 0.16, DYE.hat, 0.86).fine(() => s.box(C, 0, 0.09, -0.285, 0.18, 0.14, 0.05, fixed('ink'))),
  satchel: (s) => void straps(s, DYE.hat).box(C, 0, 0.05, -0.195, 0.31, 0.35, 0.17, DYE.hat, 0.94).fine(() => s.box(C, 0, 0.16, -0.285, 0.31, 0.05, 0.015, fixed('shine'))),
  hood: (s) => void s.tube(C, [[0.36, 0.08, 0.03, 0, -0.12], [0.44, 0.15, 0.08, 0, -0.1], [0.52, 0.12, 0.06, 0, -0.085]], s.far ? 4 : 6, DYE.top, { top: DYE.top }),
  sling: (s) => {
    s.box(C, 0.225, -0.17, 0, 0.09, 0.2, 0.26, DYE.hat);
    if (!s.far) s.placed(euler(0, 0, 0.62), 0.02, 0.22, 0, () => s.tube(C, [[-0.26, 0.026, 0.192], [0.25, 0.026, 0.18]], 4, DYE.hat, { phase: 0.5 }));
  },
  stripes: (s) => void band(band(s, 0.05, 0.045, fixed('shine'), 0.004), 0.2, 0.045, fixed('shine'), 0.006),
  bars: (s) => {
    for (const y of s.far ? [0.02, 0.22] : [0, 0.13, 0.26]) band(s, y, s.far ? 0.07 : 0.06,fixed('ink'), 0.005);
  },
  belt: (s) => void band(s, -0.02, 0.055, fixed('ink'), 0.004).fine(() => s.box(C, 0.11, 0.27, 0.12, 0.05, 0.06, 0.03, fixed('sun')).box(C, -0.18, -0.08, 0.02, 0.05, 0.12, 0.1, fixed('ink'))),
  tie: (s) => void s.box(C, 0, 0.1, 0.118, 0.05, 0.34, 0.02, DYE.hat, 0.6),
  lanyard: (s) => void s.box(C, 0.0, 0.13, 0.122, 0.07, 0.09, 0.018, fixed('white')).fine(() => s.box(C, 0, 0.22, 0.116, 0.02, 0.2, 0.02, DYE.hat)),
} satisfies Record<string, Piece>;

/** A piece that is drawn larger than it is written, see `Shape.sized`. */
const sized = (k: number, y: number, z: number, piece: Piece): Piece => (shape) => void shape.sized(k, y, z, () => piece(shape));
// Placards: a large board on a stick with a drawn sign that reads from the game camera. No words. The marks are flat, on
// both faces, so that a sign costs no more corners than the other things in a hand.

/** Middle of the board above the hand. */
const BOARD = 1.08;

type Dot = readonly [x: number, y: number];

/** A flat shape on both faces of the board, with its corners listed anticlockwise. `over`: on top of another mark. */
const mark = (s: Shape, corners: readonly Dot[], paint: number, over = 0): void => void s.slab(HAND, corners.map(([x, y]) => [x, BOARD + y] as const), 0.036 + over * 0.006, paint);

/** A round mark, `r` wide. */
const roundel = (s: Shape, x: number, y: number, r: number, paint: number, over = 0): void => {
  const n = s.far ? 6 : 8;
  mark(s, Array.from({ length: n }, (_, k) => [x + Math.cos((k / n) * TAU) * r, y + Math.sin((k / n) * TAU) * r] as const), paint, over);
};

/** A straight mark, turned by `a`. `top`: how wide its upper end is, for one that narrows or widens. */
const bar = (s: Shape, x: number, y: number, w: number, h: number, paint: number, a = 0, over = 0, top = w): void => {
  const [c, q] = [Math.cos(a), Math.sin(a)];
  mark(s, ([[-w / 2, -h / 2], [w / 2, -h / 2], [top / 2, h / 2], [-top / 2, h / 2]] as const).map(([u, v]) => [x + u * c - v * q, y + u * q + v * c] as const), paint, over);
};

const cross = (s: Shape): void => [0.75, -0.75].forEach((a) => bar(s, 0, 0, 0.76, 0.08, fixed('red'), a, 2));

const placard = (draw: (s: Shape) => void): Piece => (s) => {
  s.rod(HAND, 0, -0.15, 0, 0.024, BOARD - 0.15, fixed('wood'));
  s.box(HAND, 0, BOARD - 0.34, 0, 0.82, 0.68, 0.03, fixed('paper'));
  draw(s);
};

/** The drawings, each around the middle of the board. A placard and the banner of the same cause show the same one. */
const DRAWN = {
  noholes: (s: Shape) => {
    roundel(s, 0, 0, 0.23, fixed('ink'));
    cross(s);
  },
  holelove: (s: Shape) => {
    for (const x of [-0.12, 0.12]) roundel(s, x, 0.075, 0.18, fixed('red'));
    bar(s, 0, -0.05, 0.31, 0.31, fixed('red'), Math.PI / 4);
    roundel(s, 0, 0.02, 0.13, fixed('ink'), 1);
  },
  nocork: (s: Shape) => {
    bar(s, 0, 0, 0.28, 0.48, fixed('camel'), 0, 0, 0.4);
    cross(s);
  },
  sadcone: (s: Shape) => {
    bar(s, 0, 0.02, 0.48, 0.54, fixed('orange'), 0, 0, 0.1);
    bar(s, 0, -0.27, 0.64, 0.09, fixed('orange'), 0, 1);
    for (const x of [-0.06, 0.06]) bar(s, x, 0.01, 0.055, 0.075, fixed('ink'), 0, 1);
    for (const k of [-1, 1]) bar(s, k * 0.045, -0.14, 0.12, 0.045, fixed('ink'), -k * 0.45, 1);
  },
  coffeeclock: (s: Shape) => {
    bar(s, -0.16, -0.08, 0.22, 0.32, fixed('earth'), 0, 0, 0.3);
    bar(s, -0.33, -0.07, 0.08, 0.14, fixed('earth'));
    roundel(s, 0.18, 0.09, 0.2, fixed('navy'));
    roundel(s, 0.18, 0.09, 0.15, fixed('white'), 1);
    bar(s, 0.18, 0.14, 0.05, 0.13, fixed('ink'), 0, 2);
    bar(s, 0.23, 0.09, 0.12, 0.05, fixed('ink'), 0, 2);
  },
  benchbird: (s: Shape) => {
    bar(s, 0, -0.13, 0.7, 0.1, fixed('forest'));
    for (const x of [-0.25, 0.25]) bar(s, x, -0.25, 0.08, 0.16, fixed('ink'));
    roundel(s, 0, 0.03, 0.16, fixed('slate'));
    roundel(s, 0.12, 0.2, 0.1, fixed('slate'), 1);
    // From far away the beak is a plain point: a corner less on each face.
    if (s.far) mark(s, [[0.195, 0.16], [0.305, 0.19], [0.195, 0.22]], fixed('orange'));
    else bar(s, 0.25, 0.19, 0.11, 0.06, fixed('orange'));
    bar(s, -0.19, 0.04, 0.2, 0.1, fixed('slate'), -0.4);
  },
  lampmiss: (s: Shape) => {
    bar(s, -0.15, -0.04, 0.08, 0.52, fixed('ink'));
    roundel(s, -0.15, 0.21, 0.12, fixed('sun'), 1);
    roundel(s, 0.16, -0.07, 0.11, fixed('denim'));
    bar(s, 0.16, 0.045, 0.19, 0.15, fixed('denim'), 0, 0, 0.01);
  },
  moredonuts: (s: Shape) => {
    roundel(s, -0.12, -0.02, 0.23, fixed('rose'));
    roundel(s, -0.12, -0.02, 0.085, fixed('paper'), 1);
    bar(s, 0.25, -0.07, 0.1, 0.36, fixed('forest'));
    bar(s, 0.25, 0.17, 0.25, 0.2, fixed('forest'), 0, 0, 0.01);
  },
};

/** Held up high and a good part larger than a board in the hand would be, to be read on a telephone from the usual camera. */
const SIGNS = Object.fromEntries(Object.entries(DRAWN).map(([k, draw]) => [k, sized(1.35, -0.3, 0, placard(draw))])) as Record<keyof typeof DRAWN, Piece>;

/** A broad cloth between two poles, with the drawing of the cause on both sides and a red stripe at either end. */
const BANNERS = Object.fromEntries(
  Object.entries(DRAWN).map(([k, draw]) => [
    `banner_${k}`,
    ((s) => {
      // From far away the poles have three sides and the cloth no edges, which nobody sees even from close by.
      for (const x of [-1.05, 1.05]) {
        if (s.far) s.rod(HAND, x, -0.35, 0, 0.035, BOARD + 0.75, fixed('wood'));
        else s.box(HAND, x, -0.35, 0, 0.06, BOARD + 0.75, 0.06, fixed('wood'));
      }
      if (s.far) mark(s, [[-1.05, -0.4], [1.05, -0.4], [1.05, 0.4], [-1.05, 0.4]], fixed('paper'), -1);
      else s.box(HAND, 0, BOARD - 0.4, 0, 2.1, 0.8, 0.03, fixed('paper'));
      for (const x of [-0.82, 0.82]) bar(s, x, 0, 0.18, 0.8, fixed('red'));
      s.sized(1.15, 0, -0.16, () => draw(s));
    }) satisfies Piece,
  ]),
) as Record<`banner_${keyof typeof DRAWN}`, Piece>;

/** What makes the noise and what flutters in a march. */
const MARCH = {
  megaphone: (s) => void s.placed(euler(Math.PI / 2), 0, 0, 0.04, () => s.tube(HAND, [[0, 0.035, 0.035], [0.12, 0.05, 0.05], [0.4, 0.17, 0.17]], s.far ? 4 : 7, fixed('white'), { top: fixed('red') })).box(HAND, 0, -0.12, 0.08, 0.05, 0.14, 0.05, fixed('ink')),
  drum: (s) => void s.tube(HAND, [[-0.24, 0.27, 0.27, 0, 0.12], [-0.18, 0.28, 0.28, 0, 0.12], [0.12, 0.28, 0.28, 0, 0.12], [0.18, 0.27, 0.27, 0, 0.12]], s.far ? 6 : 8, (span) => fixed(span === 1 ? 'red' : 'white'), { top: fixed('cream'), bottom: fixed('cream') }),
  flag: (s) => {
    s.rod(HAND, 0, -0.2, 0, 0.024, 2.0, fixed('wood'));
    for (const [y, paint] of [[1.5, DYE.item], [1.22, fixed('white')]] as const) s.box(HAND, 0.4, y, 0, 0.76, 0.28, 0.025, paint);
  },
} satisfies Record<string, Piece>;

// Things in the hands. The grip is at the origin; bags, sticks and brooms hang down from it.

const ITEM = {
  ...SIGNS,
  ...BANNERS,
  ...MARCH,
  phone: (s) => void s.box(HAND, 0, -0.05, 0, 0.1, 0.19, 0.018, fixed('ink')).fine(() => s.box(HAND, 0, -0.035, -0.012, 0.086, 0.16, 0.008, SCREEN)),
  bag: (s) => void s.box(HAND, 0, -0.5, 0, 0.17, 0.34, 0.3, DYE.item, 1.1).fine(() => [-0.05, 0.05].map((x) => s.box(HAND, x, -0.17, 0, 0.014, 0.18, 0.13, fixed('cream'), 0.3))),
  groceries: (s) => {
    s.box(HAND, 0, -0.5, 0, 0.18, 0.34, 0.28, fixed('card'), 1.08).ball(HAND, 0.02, -0.12, 0.08, 0.075, fixed('leaf'));
    s.fine(() => s.box(HAND, 0, -0.18, -0.02, 0.02, 0.2, 0.12, fixed('card'), 0.4).tube(HAND, [[-0.3, 0.035, 0.035, -0.03, -0.1], [0.08, 0.035, 0.035, -0.03, -0.1], [0.12, 0.018, 0.018, -0.03, -0.1]], 4, fixed('bread'), { top: fixed('bread') }));
  },
  coffee: (s) => void s.tube(HAND, s.far ? [[-0.07, 0.034, 0.034], [0.05, 0.047, 0.047], [0.085, 0.045, 0.045]] : [[-0.07, 0.034, 0.034], [-0.035, 0.039, 0.039], [0.03, 0.045, 0.045], [0.085, 0.047, 0.047]], s.far ? 3 : 6, (span) => (span === (s.far ? 1 : 2) ? fixed('ink') : span === 1 ? DYE.item : fixed('white')), { top: fixed('ink') }),
  umbrella: (s) => {
    const n = s.far ? 6 : 8;
    s.rod(HAND, 0, -0.1, 0, 0.014, 1.0, fixed('ink'));
    s.tube(HAND, s.far ? [[0.7, 0.55, 0.55], [0.93, 0, 0]] : [[0.7, 0.55, 0.55], [0.84, 0.36, 0.36], [0.93, 0, 0]], n, (_, seg) => (seg % 2 ? DYE.item : DYE.hat), { bottom: fixed('slate') });
  },
  newspaper: (s) => {
    for (const k of [-1, 1]) s.placed(euler(0, k * 0.22), 0.2 + k * 0.11, -0.06, 0.02, () => s.box(HAND, 0, 0, 0, 0.225, 0.33, 0.008, fixed('paper')).fine(() => s.box(HAND, 0, 0.06, 0.006, 0.18, 0.2, 0.006, fixed(k > 0 ? 'print' : 'foam'))));
  },
  suitcase: (s) => {
    s.box(HAND, 0, -0.95, 0, 0.33, 0.54, 0.22, DYE.item).fine(() => s.box(HAND, 0, -0.02, 0, 0.14, 0.03, 0.03, fixed('ink')).box(HAND, 0, -0.99, 0, 0.26, 0.05, 0.08, fixed('tyre')));
    s.rod(HAND, -0.055, -0.42, 0, 0.012, 0.41, fixed('metal')).rod(HAND, 0.055, -0.42, 0, 0.012, 0.41, fixed('metal'));
  },
  briefcase: (s) => void s.box(HAND, 0, -0.34, 0, 0.1, 0.28, 0.38, DYE.item).box(HAND, 0, -0.06, 0, 0.03, 0.06, 0.13, fixed('ink'), 0.8),
  flowers: (s) => {
    s.tube(HAND, [[-0.14, 0.02, 0.02], [0.13, 0.085, 0.085]], s.far ? 3 : 5, fixed('paper'), { top: fixed('leaf') });
    if (s.far) s.ball(HAND, 0, 0.19, 0, 0.1, DYE.item, 0.8);
    else for (const [x, y, z, c] of [[0, 0.21, 0, DYE.item], [0.08, 0.16, 0.03, fixed('sun')], [-0.075, 0.17, 0.035, DYE.item], [0.01, 0.16, -0.085, fixed('pink')]] as const) s.tube(HAND, [[y - 0.055, 0, 0, x, z], [y, 0.056, 0.056, x, z], [y + 0.045, 0, 0, x, z]], 5, c);
  },
  hammer: (s) => void s.rod(HAND, 0, -0.06, 0, 0.02, 0.34, fixed('wood')).box(HAND, 0, 0.25, 0.01, 0.055, 0.07, 0.17, fixed('metal')),
  broom: (s) => void s.rod(HAND, 0, -0.82, 0, 0.016, 1.14, fixed('wood')).box(HAND, 0, -0.95, 0, 0.34, 0.15, 0.07, fixed('straw'), 0.75),
  hoe: (s) => void s.rod(HAND, 0, -0.86, 0, 0.018, 1.22, fixed('wood')).box(HAND, 0, -0.9, -0.05, 0.17, 0.045, 0.17, fixed('metal')),
  // The blade is flat on the ice, in front of whoever holds it.
  hockeystick: (s) => void s.placed(euler(-0.55), 0, 0, 0, () => s.rod(HAND, 0, -0.98, 0, 0.022, 1.3, fixed('sun'))).box(HAND, 0, -0.86, 0.68, 0.05, 0.1, 0.36, fixed('ink')),
  bat: (s) => void s.tube(HAND, [[-0.12, 0.025, 0.025], [0.25, 0.028, 0.028], [0.6, 0.055, 0.055], [0.95, 0.06, 0.06]], s.far ? 4 : 6, fixed('bread'), { top: fixed('bread') }),
  racket: (s) => {
    s.rod(HAND, 0, -0.08, 0, 0.02, 0.36, fixed('ink'));
    // From far away the head is one plate, from close by an oval of a few straight pieces with strings.
    if (s.far) return void s.box(HAND, 0, 0.28, 0, 0.02, 0.36, 0.26, fixed('orange'), 0.7);
    const n = 8;
    const at = (k: number): [number, number] => [0.46 + Math.cos((k / n) * TAU) * 0.18, Math.sin((k / n) * TAU) * 0.13];
    for (let k = 0; k < n; k++) {
      const [[y0, z0], [y1, z1]] = [at(k), at(k + 1)];
      s.tube(HAND, [[Math.min(y0, y1), 0.014, 0.014, 0, y0 < y1 ? z0 : z1], [Math.max(y0, y1) + 0.004, 0.014, 0.014, 0, y0 < y1 ? z1 : z0]], 3, fixed('orange'));
    }
    s.box(HAND, 0, 0.3, 0, 0.006, 0.32, 0.2, fixed('white'), 0.6);
  },
  stick: (s) => void s.rod(HAND, 0, -STICK, 0, 0.016, STICK, DYE.item).box(HAND, 0, -0.01, 0.03, 0.03, 0.035, 0.14, DYE.item),
  rod: (s) => {
    s.tube(HAND, [[-2.3, 0.005, 0.005], [-0.3, 0.015, 0.015], [0.28, 0.018, 0.018]], 3, (span) => (span ? fixed('ink') : fixed('wood')));
    // The line hangs straight down when the rod is held up.
    s.fine(() => s.box(HAND, 0, -0.2, -0.035, 0.05, 0.08, 0.05, fixed('red')).placed(euler(1.95), 0, -2.3, 0, () => s.rod(HAND, 0, -1.9, 0, 0.005, 1.9, fixed('white')).ball(HAND, 0, -1.9, 0, 0.05, fixed('red'), 1, 5)));
  },
  balloon: (s) => void s.fine(() => s.rod(HAND, 0, -0.03, 0, 0.006, 0.98, fixed('white'))).tube(HAND, s.far ? [[0.92, 0, 0], [1.18, 0.2, 0.2], [1.4, 0.08, 0.08]] : [[0.92, 0.02, 0.02], [1.07, 0.155, 0.155], [1.23, 0.21, 0.21], [1.37, 0.14, 0.14], [1.42, 0, 0]], s.far ? 4 : 7, DYE.item, s.far ? { top: DYE.item } : {}),
  icecream: (s) => void s.tube(HAND, [[-0.09, 0, 0], [0.05, 0.045, 0.045]], s.far ? 3 : 5, fixed('bread')).ball(HAND, 0, s.far ? 0.1 : 0.075, 0, 0.06, DYE.item).fine(() => s.ball(HAND, 0, 0.15, 0, 0.045, fixed('vanilla'), 1, 4)),
  camera: (s) => void s.box(HAND, 0.1, -0.02, 0, 0.19, 0.12, 0.07, fixed('ink')).fine(() => s.box(HAND, 0.1, 0.1, 0, 0.06, 0.03, 0.05, fixed('slate')).placed(euler(Math.PI / 2), 0.1, 0.04, 0.03, () => s.tube(HAND, [[0, 0.045, 0.045], [0.08, 0.04, 0.04]], 6, fixed('slate'), { top: fixed('glass') }))),
  parcel: (s) => void s.box(HAND, 0.2, -0.13, 0.1, 0.36, 0.28, 0.3, fixed('card')).fine(() => s.box(HAND, 0.2, 0.151, 0.1, 0.06, 0.006, 0.302, fixed('cream'))),
  book: (s) => void s.box(HAND, 0, -0.16, 0, 0.05, 0.22, 0.16, DYE.item),
  plate: (s) => void s.tube(HAND, [[0.02, 0.1, 0.1, 0.2, 0.1], [0.05, 0.19, 0.19, 0.2, 0.1]], s.far ? 5 : 8, fixed('white'), { top: fixed('white') }).box(HAND, 0.2, 0.05, 0.1, 0.17, 0.07, 0.17, DYE.item),
  // Food, far larger than in reality and in clear colours, to be told apart from high up. Whoever eats it has the mouth
  // towards -z. The numbers are: how large, and how far down and away from the body.
  pizza: sized(1.35, 0, 0.02, (s) => {
    s.tube(HAND, [[0.0, 0.18, 0.18, 0, 0.04], [0.035, 0.18, 0.18, 0, 0.04]], 3, fixed('bread'), { top: fixed('sun'), phase: 0.5 }).box(HAND, 0, 0.0, 0.13, 0.31, 0.06, 0.055, fixed('camel'));
    s.fine(() => [[-0.04, 0.07], [0.045, 0.065], [0.0, -0.01]].forEach(([x, z]) => s.box(HAND, x!, 0.035, z!, 0.042, 0.008, 0.042, fixed('red'))));
  }),
  pizzabox: (s) => void s.box(HAND, 0.2, -0.04, 0.12, 0.48, 0.08, 0.48, fixed('paper')).box(HAND, 0.2, 0.04, 0.12, 0.24, 0.01, 0.24, fixed('red')).fine(() => s.box(HAND, 0.2, 0.05, 0.12, 0.11, 0.008, 0.11, fixed('sun'))),
  hamburger: sized(1.6, -0.01, 0.03, (s) => {
    const paint = (span: number): number => fixed(([ 'bread', 'lime', 'earth', 'sun', 'bread', 'bread'] as const)[span]!);
    if (s.far) s.tube(HAND, [[-0.055, 0.09, 0.09], [0.005, 0.11, 0.11], [0.085, 0.045, 0.045]], 4, (span) => fixed(span ? 'bread' : 'earth'), { top: fixed('bread') });
    else s.tube(HAND, [[-0.055, 0.085, 0.085], [-0.02, 0.092, 0.092], [-0.008, 0.108, 0.108], [0.022, 0.098, 0.098], [0.036, 0.096, 0.096], [0.074, 0.075, 0.075], [0.092, 0.03, 0.03]], 5, paint, { top: fixed('bread'), bottom: fixed('bread') });
  }),
  hotdog: sized(1.35, 0, 0.01, (s) => {
    s.box(HAND, 0, -0.04, 0, 0.27, 0.07, 0.12, fixed('bread'), 0.9).box(HAND, 0, 0.02, 0, 0.35, 0.04, 0.05, fixed('red'), 0.9);
    s.fine(() => s.box(HAND, 0, 0.061, 0, 0.26, 0.008, 0.018, fixed('sun')));
  }),
  chips: sized(1.6, -0.06, 0.02, (s) => {
    s.tube(HAND, [[-0.12, 0.012, 0.012], [0.05, 0.075, 0.075]], s.far ? 3 : 6, fixed('red'), { top: fixed('mustard') });
    if (s.far) s.box(HAND, 0, 0.05, 0, 0.1, 0.12, 0.08, fixed('sun'));
    else for (const [x, z, h] of [[0, 0, 0.17], [-0.045, 0.02, 0.13], [0.045, 0.015, 0.14], [-0.015, -0.042, 0.11], [0.03, 0.04, 0.1]] as const) s.rod(HAND, x, 0.04, z, 0.018, h, fixed('sun'));
  }),
  kebab: sized(1.6, -0.06, 0.02, (s) => {
    // A pale wrap, green along its rim and red on top.
    const rings: readonly Ring[] = [[-0.11, 0.035, 0.035], [0.02, 0.058, 0.058], [0.07, 0.066, 0.066], [0.115, 0.07, 0.07]];
    s.tube(HAND, s.far ? [rings[0]!, rings[2]!, rings[3]!] : rings, s.far ? 3 : 6, (span) => fixed(span < (s.far ? 1 : 2) ? 'paper' : 'leaf'), { top: fixed('red'), bottom: fixed('paper') });
    s.fine(() => s.box(HAND, -0.02, 0.11, 0, 0.05, 0.04, 0.06, fixed('leaf')));
  }),
  sandwich: sized(1.6, 0, 0.03, (s) => {
    const layer = (y: number, h: number, w: number, c: number): void => void s.box(HAND, 0, y, 0, w, h, w * 0.85, c);
    s.fine(() => layer(-0.05, 0.035, 0.19, fixed('vanilla')));
    s.fine(() => layer(-0.015, 0.018, 0.22, fixed('leaf')));
    layer(0.003, 0.022, 0.2, fixed('coral'));
    layer(0.025, 0.035, 0.19, fixed('vanilla'));
    s.fine(() => layer(0.06, 0.004, 0.15, fixed('camel')));
  }),
  doughnut: sized(1.6, 0, 0.03, (s) => {
    // A ring, up the outside and down into the hole. Icing on top.
    const rings: readonly Ring[] = s.far ? [[-0.025, 0.08, 0.08], [0.025, 0.11, 0.11], [0.04, 0.04, 0.04]] : [[-0.025, 0.04, 0.04], [-0.025, 0.085, 0.085], [0.005, 0.11, 0.11], [0.04, 0.078, 0.078], [0.012, 0.035, 0.035]];
    s.tube(HAND, rings, s.far ? 4 : 7, (span) => fixed(span >= (s.far ? 1 : 2) ? 'pink' : 'bread'));
  }),
  croissant: sized(1.6, 0, 0.02, (s) => {
    // Lying across, with both ends bent towards whoever eats it. Thick, brown and in layers, or it is taken for a banana.
    const rings: readonly Ring[] = s.far ? [[-0.14, 0.025, 0.025, 0, -0.06], [0, 0.085, 0.09, 0, 0.02], [0.14, 0.025, 0.025, 0, -0.06]] : [[-0.14, 0.022, 0.022, 0, -0.075], [-0.1, 0.055, 0.058, 0, -0.022], [-0.045, 0.08, 0.086, 0, 0.018], [0.045, 0.08, 0.086, 0, 0.018], [0.1, 0.055, 0.058, 0, -0.022], [0.14, 0.022, 0.022, 0, -0.075]];
    s.placed(euler(0, 0, Math.PI / 2), 0, 0, 0, () => s.tube(HAND, rings, s.far ? 3 : 5, (span) => fixed(span % 2 ? 'bread' : 'wood')));
  }),
  apple: sized(1.6, 0, 0.01, (s) => void s.ball(HAND, 0, 0.01, 0, 0.082, fixed('red'), 0.92).box(HAND, 0, 0.075, 0, 0.014, 0.045, 0.014, fixed('earth')).fine(() => s.box(HAND, 0.028, 0.095, 0, 0.05, 0.012, 0.028, fixed('leaf')))),
  noodles: sized(1.6, -0.06, 0.02, (s) => {
    s.box(HAND, 0, -0.1, 0, 0.11, 0.18, 0.11, fixed('red'), 1.4).box(HAND, 0, 0.08, 0, 0.13, 0.015, 0.13, fixed('sun'));
    s.fine(() => s.box(HAND, 0, -0.05, 0, 0.14, 0.05, 0.14, fixed('paper'), 1.08));
    s.fine(() => [0.02, 0.055].forEach((x) => s.placed(euler(0, 0, -0.5), x, 0.06, 0, () => s.rod(HAND, 0, 0, 0, 0.008, 0.17, fixed('wood')))));
  }),
  popcorn: sized(1.6, -0.06, 0.03, (s) => {
    s.tube(HAND, [[-0.11, 0.055, 0.055], [0.07, 0.095, 0.095]], s.far ? 4 : 6, (_, seg) => (seg % 2 ? fixed('white') : fixed('red')), { top: fixed('vanilla') });
    s.ball(HAND, 0, 0.09, 0, 0.065, fixed('vanilla'), 0.8, 4);
    s.fine(() => s.ball(HAND, -0.05, 0.085, 0.02, 0.038, fixed('sun'), 1, 4).ball(HAND, 0.048, 0.085, -0.025, 0.04, fixed('cream'), 1, 4));
  }),
  drink: sized(1.6, -0.07, 0.02, (s) => {
    const rings: readonly Ring[] = [[-0.1, 0.045, 0.045], [-0.02, 0.055, 0.055], [0.04, 0.062, 0.062], [0.11, 0.072, 0.072]];
    s.tube(HAND, s.far ? [rings[0]!, rings[3]!] : rings, s.far ? 3 : 6, (span) => fixed(span === 1 ? 'white' : 'sea'), { top: fixed('white') });
    s.box(HAND, 0.02, 0.11, 0, 0.018, 0.13, 0.018, fixed('coral'));
  }),
} satisfies Record<string, Piece>;

// Things beside people, on bones of their own: see the clips `chair`, `pram`, `trot` and `heel`.

/** Upright disc on the outside of a bone. Two shades, so that it can be seen turning. */
function disc(s: Shape, bone: number, r: number, wide: number, n: number): void {
  const pie = (_: number, seg: number): number => (seg % 4 < 2 ? fixed('metal') : fixed('slate'));
  s.placed(euler(0, 0, -Math.PI / 2), 0, 0, 0, () => s.tube(bone, [[-wide / 2, r, r], [wide / 2, r, r]], n, fixed('tyre'), { top: pie, bottom: pie }));
}

const GEAR = {
  wheelchair: (s) => {
    for (const b of [BONE.thighL, BONE.thighR]) {
      disc(s, b, 0.3, 0.05, s.far ? 7 : 16);
      disc(s, b + 1, 0.09, 0.04, s.far ? 4 : 6);
    }
    s.box(H, 0, 0.43, 0, 0.44, 0.06, 0.44, DYE.item).box(H, 0, 0.47, -0.23, 0.42, 0.45, 0.05, DYE.item).box(H, 0, 0.13, 0.46, 0.34, 0.03, 0.18, fixed('ink'));
    for (const x of [-0.225, 0.225]) s.box(H, x, 0.66, 0.0, 0.04, 0.04, 0.36, fixed('ink')).box(H, x, 0.14, 0.36, 0.03, 0.34, 0.03, fixed('metal')).box(H, x, 0.86, -0.3, 0.035, 0.035, 0.14, fixed('ink'));
  },
  pram: (s) => {
    for (const b of [BONE.thighL, BONE.thighR]) {
      disc(s, b, 0.14, 0.04, s.far ? 5 : 8);
      disc(s, b + 1, 0.14, 0.04, s.far ? 5 : 8);
    }
    s.box(H, 0, 0.5, 0.88, 0.36, 0.26, 0.66, DYE.item, 1.14).box(H, 0, 0.75, 1.05, 0.36, 0.07, 0.3, fixed('cream'), 0.92).box(H, 0, 0.985, 0.36, 0.42, 0.035, 0.035, fixed('ink'));
    // The hood is at the end of who pushes, so the child looks ahead.
    s.placed(euler(0, 0, -Math.PI / 2), 0, 0.74, 0.71, () => s.tube(H, [[-0.2, 0.24, 0.2], [0.2, 0.24, 0.2]], s.far ? 6 : 8, DYE.item, { top: DYE.item, bottom: DYE.item }));
    s.ball(H, 0, 0.83, 0.93, 0.085, DYE.skin);
    for (const x of [-0.19, 0.19]) {
      s.placed(euler(0.42), x, 0.98, 0.37, () => s.box(H, 0, -0.52, 0, 0.026, 0.52, 0.026, fixed('metal')));
      s.box(H, x, 0.14, 0.87, 0.03, 0.03, 0.52, fixed('metal')).box(H, x, 0.15, 0.87, 0.03, 0.36, 0.03, fixed('metal'));
    }
  },
  dog: (s) => void dog(s, false),
  poodle: (s) => void dog(s, true),
} satisfies Record<string, Piece>;

function dog(s: Shape, curly: boolean): void {
  const n = s.far ? 4 : 6;
  const coat = DYE.hair;
  const k = curly ? 1.25 : 1;
  s.placed(euler(Math.PI / 2), 0, 0, 0, () => s.tube(H, [[-0.31, 0.05, 0.06], [-0.22, 0.095 * k, 0.1 * k], [0.08, 0.1 * k, 0.125 * k], [0.25, 0.09 * k, 0.11 * k], [0.32, 0.05, 0.06]], n, coat, { top: coat, bottom: coat }));
  // Neck, skull, snout and ears.
  s.tube(HEAD, [[-0.12, 0.075, 0.085, 0, -0.05], [0.08, 0.07, 0.07, 0, 0.0]], n, coat).box(HEAD, 0, 0.03, 0.05, 0.15 * k, 0.15 * k, 0.17, coat, 0.88).box(HEAD, 0, 0.04, 0.17, 0.08, 0.075, 0.13, curly ? coat : DYE.skin, 0.9).box(HEAD, 0, 0.09, 0.235, 0.04, 0.03, 0.02, fixed('ink'));
  for (const x of [-0.075, 0.075]) s.box(HEAD, x * k, curly ? 0.03 : 0.15, 0.0, 0.05, curly ? 0.13 : 0.085, 0.06, DYE.top, curly ? 0.8 : 0.4);
  if (!s.far) s.tube(HEAD, [[-0.035, 0.083, 0.095, 0, -0.03], [0.0, 0.081, 0.09, 0, -0.022]], n, DYE.item);
  for (const b of [BONE.thighL, BONE.thighR, BONE.armL, BONE.armR]) s.tube(b, [[-0.21, 0.03, 0.036, 0, 0.012, 0, b + 1], [-0.17, 0.024, 0.026, 0, 0, 0, b + 1], [-0.02, 0.03, 0.032, 0, 0, 0, b + 1], [-0.02, 0.05 * k, 0.062 * k]], s.far ? 3 : 4, (span) => (span ? coat : DYE.skin), { bottom: DYE.skin });
  s.placed(euler(-0.75), 0, 0, 0, () => s.tube(BONE.front, [[0, 0.032, 0.032], [0.15, 0.026, 0.026], [0.27, curly ? 0.05 : 0.012, curly ? 0.05 : 0.012]], 4, coat, { top: coat }));
  // The lead, from the collar to the hand.
  s.tube(HEAD, [[0.02, 0.011, 0.011, 0, -0.06], [0, 0.011, 0.011, 0, 0, 0, HAND]], 3, DYE.item);
}

/** The left hand has room for something small only, and so has the place below a hat. */
export const LEFT = 36;

/** Places that can be filled, and what fits into them. */
export const PIECES = { hair: HAIR, face: FACE, skirt: SKIRT, load: LOAD, item: ITEM, under: UNDER, gear: { ...GEAR, ...ITEM } } as const;
export type Slot = keyof typeof PIECES;
export type Wear = { [K in Slot]: keyof (typeof PIECES)[K] };

export function make(piece: Piece, far: boolean): Shape {
  const s = new Shape(far);
  piece(s);
  return s;
}

export const pieces = (slot: Slot): [string, Piece][] => Object.entries(PIECES[slot]) as [string, Piece][];
