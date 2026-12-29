/**
 * What each step of the tutorial is about, as a small picture that moves. Nothing in it has to be read. A
 * scene is a drawing with named parts, and for each part the poses it goes through. With less movement the
 * poses follow each other as still pictures.
 */
import type { StepId } from '../guide';
import { el, icon } from './dom';

/** When, from 0 to 1, where, and how visible. */
type Pose = readonly [at: number, transform: string, opacity?: number];

export interface Scene {
  body: string;
  parts: Readonly<Record<string, readonly Pose[]>>;
}

/** Milliseconds for one showing, and for one of still pictures. */
const ROUND = 5200;
const STILL = 9000;

const at = (x: number, y: number, more = ''): string => `translate(${x}px, ${y}px)${more && ` ${more}`}`;
const part = (name: string, inside: string): string => `<g data-part="${name}">${inside}</g>`;

/* Every thing stands on 0, 0. The hole has its middle there. */
const HOLE =
  '<ellipse class="rim" rx="27" ry="17"/><ellipse class="wall" rx="23" ry="14"/><ellipse class="deep" cy="3" rx="19" ry="10.500"/><circle class="white" cx="-7" cy="0" r="5"/><circle class="white" cx="7" cy="0" r="5"/><circle class="dot" cx="-6" cy="0.500" r="2.300"/><circle class="dot" cx="8" cy="0.500" r="2.300"/>';
const HYDRANT = '<path class="red" d="M-7 0h14v-4h-2v-15a5 6 0 0 0-10 0v15h-2zM-9-15h4v5h-4zM5-15h4v5H5z"/>';
const BIN = '<path class="green" d="M-7 0h14l2-18H-9z"/><path class="green" d="M-11-22h22v4h-22z"/>';
const CAR = '<path class="blue" d="M-34-5v-10l10-2 8-12h24l10 12 14 3v9z"/><path class="glass" d="M-19-17l6-9h8v9zM0-17v-9h7l7 9z"/><circle class="dot" cx="-20" cy="-4" r="6"/><circle class="dot" cx="19" cy="-4" r="6"/>';
const PERSON = '<circle class="skin" cy="-27" r="5"/><path class="orange" d="M-5-20H5v12H-5z"/><path class="dot" d="M-5-8h4V0h-4zM1-8h4V0H1z"/>';
const HOUSE = '<path class="cream" d="M-20 0h40v-28h-40z"/><path class="red" d="M-25-28h50L10-44h-20z"/><path class="glass" d="M-13-20h9v9h-9zM4-20h9v9H4z"/>';
const FLAME = '<path class="orange" d="M0 0c-10 0-13-8-10-15 2 3 4 4 5 3-1-8 3-13 8-17-1 7 9 11 8 20 0 6-5 9-11 9z"/><path class="yellow" d="M0 0c-4 0-6-4-3-8 1 2 2 2 3 0 3 2 4 8 0 8z"/>';
const BOAT = '<path class="red" d="M-22-8h44l-7 11h-30z"/><path class="cream" d="M-2-10v-26l18 22zM-5-12v-18l-11 14z"/>';
const LID = '<ellipse class="steel" cy="4" rx="30" ry="18"/><ellipse class="steel" rx="30" ry="18"/><path class="mark" d="M-14-4h28M-14 4h28"/>';
const MIXER = '<path class="orange" d="M-26-6v-14h14v14z"/><path class="cream" d="M-10-9l5-19 24 5 3 14z"/><path class="mark" d="M0-28l-4 18M10-26l0 16"/><circle class="dot" cx="-18" cy="-4" r="5"/><circle class="dot" cx="12" cy="-4" r="5"/><path class="steel" d="M20-14l12 10-4 3-11-8z"/>';
/** Posts with tape from one to the next. */
const STAKES = `<path class="ribbon" d="M-36-12L-14-24 14-24 36-12 16 4-16 4z"/>${([[-36, 0], [-14, -12], [14, -12], [36, 0], [16, 16], [-16, 16]] as const).map(([x, y]) => `<path class="red" d="M${x - 3} ${y}h6v-20h-6z"/>`).join('')}`;
/** From the Department: whoever has a hat is not food but trouble. */
const INSPECTOR = '<circle class="skin" cy="-27" r="6"/><path class="dot" d="M-10-30h20v-3h-5v-8H-5v8h-5zM-6-20H6v12H-6zM-6-8h5V0h-5zM1-8h5V0H1z"/>';
/** What somebody sees, from their eyes to the left. */
const BEAM = '<path class="beam" d="M0 0L-78-16v40z"/>';
/** The signs that the game puts on things. */
const FITS = '<path class="mark" stroke-width="8" d="M-7-4l7 7 7-7"/><path class="chev" d="M-7-4l7 7 7-7"/>';
const BUTTON = '<circle class="yes" r="16"/>';
const GULPS = '<path class="sign" d="M-6-6l6 6 6-6M-8 4q8 7 16 0"/>';
/** Somebody touches it. */
const TOUCH = '<circle class="touched" r="22"/>';
const PLUG = '<path class="mark" d="M0-60V-18"/><path class="steel" d="M-13-18h26l-5 18h-16z"/>';
const TICK = '<circle class="yes" r="11"/><path class="sign" d="M-5 0l4 4 7-8"/>';
/** A tick with ribbons and rays: well done. */
const PRIZE = `<path class="orange edge" d="M-9 8l-5 16 8-4 4 6 3-14zM9 8l5 16-8-4-4 6-3-14z"/><path class="yellow edge" d="M0-18l5 5 7-3 1 8 7 3-4 7 3 7-8 2-3 7-8-3-8 3-3-7-8-2 3-7-4-7 7-3 1-8 7 3z"/><g transform="scale(0.8)">${TICK}</g>`;
const CROSS = '<circle class="no" r="11"/><path class="sign" d="M-4-4l8 8M4-4l-8 8"/>';
const RING = '<ellipse class="wave" rx="30" ry="19"/>';
const ARROW = '<path class="yellow edge" d="M-13-4H0v-6l13 10L0 10V4h-13z"/>';
const FORK = '<path class="mark" d="M-6-9v6a3 3 0 0 0 6 0v-6M-3-9V9M6 9V-9c-4 3-4 8 0 10"/>';
const EYE_OPEN = '<path class="white edge" d="M-15 0Q0-15 15 0 0 15-15 0z"/><circle class="dot" r="5"/>';
const EYE_SHUT = '<path class="mark" d="M-15-2Q0 11 15-2M-9 4l-3 5M0 6v6M9 4l3 5"/>';
const STAMP = '<path class="orange edge" d="M-5-34a7 7 0 1 1 10 0l2 16h9v10h-32v-10h9z"/>';
/** What the Department stamps on it: that is no praise. */
const NOTED = '<circle class="ink" r="10"/><path class="ink" d="M0-5v5M0 5v0.500"/>';
const PAPER = '<path class="cream edge" d="M-26-2l6-30h44l-4 30z"/><path class="mark thin" d="M-14-25h28M-15-19h16"/>';

/** The file on the hole, with its picture on it. */
const FILE = `<g transform="translate(142 97) scale(1.9)">${PAPER}</g><g transform="translate(124 56) scale(0.5)">${HOLE}</g>`;

const COMES: readonly Pose[] = [[0, at(35, 70)], [0.12, at(35, 70)], [0.4, at(112, 70)], [1, at(112, 70)]];
/** A thing at x that falls into a hole below it at this time. */
const drops = (x: number, when: number, y = 68): Pose[] => [[0, at(x, y), 1], [when, at(x, y), 1], [when + 0.04, at(x, y + 2, 'rotate(16deg)'), 1], [when + 0.12, at(x, y + 12, 'rotate(40deg) scale(0.45)'), 0], [1, at(x, y + 12, 'rotate(40deg) scale(0.45)'), 0]];
const appears = (x: number, y: number, from: number, to = 2): Pose[] => [
  [0, at(x, y, 'scale(0.4)'), 0],
  [from, at(x, y, 'scale(0.4)'), 0],
  [from + 0.05, at(x, y), 1],
  ...(to < 1 ? ([[to, at(x, y), 1], [to + 0.04, at(x, y), 0], [1, at(x, y), 0]] as const) : ([[1, at(x, y), 1]] as const)),
];

/** Get out from under it: a place is marked, the hole leaves, and what comes down hits nothing. */
const flee = (thing: string, from: Pose, to: Pose, under = ''): Scene => ({
  body: `<ellipse class="zone" cx="70" cy="70" rx="40" ry="23"/>${part('u', under)}${part('h', HOLE)}${part('w', ARROW)}${part('x', thing)}${part('y', TICK)}`,
  parts: {
    h: [[0, at(70, 70)], [0.25, at(70, 70)], [0.5, at(158, 70)], [1, at(158, 70)]],
    w: [[0, at(112, 70), 1], [0.3, at(118, 70), 1], [0.45, at(140, 70), 0], [1, at(140, 70), 0]],
    u: [[0, at(70, 71, 'scale(0.1)'), 0], [0.62, at(70, 71, 'scale(0.1)'), 0], [0.66, at(70, 71, 'scale(0.3)'), 1], [0.86, at(70, 71), 1], [1, at(70, 71), 1]],
    x: [from, [0.5, from[1], from[2]], to, [1, to[1], to[2]]],
    y: appears(158, 34, 0.7),
  },
});

const SCENES: Partial<Record<StepId, Scene>> = {
  eat: {
    body: part('h', HOLE) + part('r', RING) + part('w', ARROW) + part('a', HYDRANT),
    parts: {
      h: [...COMES.slice(0, 3), [0.56, at(112, 70)], [0.66, at(112, 70, 'scale(1.35)')], [1, at(112, 70, 'scale(1.35)')]],
      a: drops(112, 0.42),
      w: [[0, at(78, 70), 1], [0.14, at(78, 70), 1], [0.3, at(100, 70), 0], [1, at(100, 70), 0]],
      r: [[0, at(112, 70, 'scale(0.9)'), 0], [0.55, at(112, 70, 'scale(0.9)'), 0], [0.6, at(112, 70), 1], [0.85, at(112, 70, 'scale(1.9)'), 0], [1, at(112, 70, 'scale(1.9)'), 0]],
    },
  },
  signs: {
    body: part('h', HOLE) + part('a', HYDRANT) + part('c', CAR) + part('v', FITS) + part('n', CROSS) + part('y', TICK),
    parts: {
      h: [[0, at(92, 72)], [0.12, at(92, 72)], [0.26, at(36, 72)], [0.46, at(36, 72)], [0.62, at(156, 72)], [0.82, at(156, 72)], [0.94, at(92, 72)], [1, at(92, 72)]],
      a: drops(36, 0.28),
      v: [[0, at(36, 34), 1], [0.08, at(36, 39), 1], [0.16, at(36, 34), 1], [0.24, at(36, 39), 1], [0.3, at(36, 39), 0], [1, at(36, 39), 0]],
      c: [[0, at(156, 64)], [0.62, at(156, 64)], [0.68, at(156, 62, 'rotate(-7deg)')], [0.74, at(156, 62, 'rotate(6deg)')], [0.8, at(156, 62, 'rotate(-4deg)')], [0.86, at(156, 64)], [1, at(156, 64)]],
      n: [[0, at(156, 20), 1], [0.64, at(156, 20), 1], [0.72, at(156, 20, 'scale(1.400)'), 1], [0.84, at(156, 20), 1], [1, at(156, 20), 1]],
      y: appears(36, 28, 0.36, 0.7),
    },
  },
  grow: {
    body: part('h', HOLE) + part('a', HYDRANT) + part('b', BIN) + part('c', CAR) + part('n', CROSS) + part('y', TICK),
    parts: {
      h: [[0, at(128, 70, 'scale(0.8)')], [0.22, at(128, 70, 'scale(0.8)')], [0.34, at(38, 70, 'scale(0.8)')], [0.46, at(38, 70, 'scale(1.15)')], [0.54, at(66, 70, 'scale(1.3)')], [0.72, at(134, 70, 'scale(1.75)')], [1, at(134, 70, 'scale(1.75)')]],
      a: drops(30, 0.36),
      b: drops(62, 0.48),
      c: [[0, at(134, 64)], [0.05, at(134, 62, 'rotate(-7deg)')], [0.11, at(134, 62, 'rotate(6deg)')], [0.17, at(134, 64)], [0.76, at(134, 64), 1], [0.8, at(134, 68, 'rotate(10deg)'), 1], [0.88, at(134, 78, 'rotate(24deg) scale(0.4)'), 0], [1, at(134, 78, 'rotate(24deg) scale(0.4)'), 0]],
      n: [[0, at(134, 18), 1], [0.24, at(134, 18), 1], [0.3, at(134, 18), 0], [1, at(134, 18), 0]],
      y: appears(134, 18, 0.72),
    },
  },
  hunger: {
    body: `<g transform="translate(24 20)">${FORK}</g><rect class="gauge" x="40" y="12" width="140" height="17" rx="3"/>${part('q', '<rect class="alarm" x="40" y="12" width="140" height="17" rx="3"/>')}${part('f', '<rect class="fill" width="132" height="9"/>')}${part('h', HOLE)}${part('a', HYDRANT)}${part('y', TICK)}`,
    parts: {
      f: [[0, at(44, 16, 'scaleX(1)')], [0.45, at(44, 16, 'scaleX(0.04)')], [0.68, at(44, 16, 'scaleX(0.04)')], [0.8, at(44, 16, 'scaleX(1)')], [1, at(44, 16, 'scaleX(1)')]],
      h: [[0, at(50, 72)], [0.42, at(50, 72)], [0.58, at(128, 72)], [1, at(128, 72)]],
      q: [[0, at(0, 0), 0], [0.38, at(0, 0), 0], [0.42, at(0, 0), 1], [0.46, at(0, 0), 0.2], [0.5, at(0, 0), 1], [0.54, at(0, 0), 0.2], [0.58, at(0, 0), 1], [0.64, at(0, 0), 1], [0.7, at(0, 0), 0], [1, at(0, 0), 0]],
      a: drops(128, 0.6, 70),
      y: appears(172, 62, 0.78),
    },
  },
  gulp: {
    body: `${part('h', HOLE)}${part('r', RING)}${part('s', RING)}${part('a', HYDRANT)}${part('b', BIN)}${part('p', PERSON)}<g transform="translate(174 74)">${BUTTON}</g>${part('k', '<circle class="plate" r="16"/>')}<g transform="translate(174 74)">${GULPS}</g>${part('f', TOUCH)}`,
    parts: {
      f: [[0, at(174, 74, 'scale(1.500)'), 0], [0.08, at(174, 74, 'scale(1.500)'), 1], [0.22, at(174, 74, 'scale(0.9)'), 1], [0.4, at(174, 74, 'scale(0.9)'), 1], [0.48, at(174, 74, 'scale(1.400)'), 0], [1, at(174, 74, 'scale(1.400)'), 0]],
      k: [[0, at(174, 74), 0], [0.21, at(174, 74), 0], [0.23, at(174, 74), 1], [0.4, at(174, 74), 1], [0.44, at(174, 74), 0], [1, at(174, 74), 0]],
      h: [[0, at(84, 60)], [0.22, at(84, 60)], [0.28, at(84, 60, 'scale(1.2)')], [0.68, at(84, 60, 'scale(1.1)')], [0.76, at(84, 60, 'scale(1.3)')], [1, at(84, 60, 'scale(1.3)')]],
      r: [[0, at(84, 60, 'scale(2.700)'), 0], [0.22, at(84, 60, 'scale(2.700)'), 0], [0.25, at(84, 60, 'scale(2.700)'), 1], [0.46, at(84, 60), 0], [1, at(84, 60), 0]],
      s: [[0, at(84, 60, 'scale(2.700)'), 0], [0.36, at(84, 60, 'scale(2.700)'), 0], [0.39, at(84, 60, 'scale(2.700)'), 1], [0.6, at(84, 60), 0], [1, at(84, 60), 0]],
      a: [[0, at(18, 72), 1], [0.26, at(18, 72), 1], [0.6, at(68, 62, 'rotate(60deg)'), 1], [0.68, at(82, 68, 'rotate(80deg) scale(0.4)'), 0], [1, at(82, 68, 'scale(0.4)'), 0]],
      b: [[0, at(148, 40), 1], [0.28, at(148, 40), 1], [0.62, at(100, 58, 'rotate(-60deg)'), 1], [0.7, at(86, 68, 'rotate(-80deg) scale(0.4)'), 0], [1, at(86, 68, 'scale(0.4)'), 0]],
      p: [[0, at(36, 36), 1], [0.27, at(36, 36), 1], [0.6, at(74, 56, 'rotate(40deg)'), 1], [0.67, at(84, 66, 'rotate(60deg) scale(0.4)'), 0], [1, at(84, 66, 'scale(0.4)'), 0]],
    },
  },
  chain: {
    body: `${[52, 86, 120].map((x) => `<circle class="gap" cx="${x}" cy="19" r="14"/>`).join('')}${part('p', `<circle class="plate" r="14"/><g transform="translate(0 8) scale(0.7)">${HYDRANT}</g>`)}${part('q', `<circle class="plate" r="14"/><g transform="translate(0 11) scale(0.7)">${PERSON}</g>`)}${part('r', `<circle class="plate" r="14"/><g transform="translate(0 6) scale(0.34)">${CAR}</g>`)}${part('h', HOLE)}${part('a', HYDRANT)}${part('b', PERSON)}${part('c', CAR)}${part('two', '<text>x2</text>')}${part('three', '<text>x3</text>')}`,
    parts: {
      h: [[0, at(26, 74, 'scale(0.9)')], [0.06, at(26, 74, 'scale(0.9)')], [0.18, at(62, 74, 'scale(0.9)')], [0.28, at(62, 74)], [0.4, at(104, 74)], [0.5, at(104, 74, 'scale(1.100)')], [0.62, at(158, 74, 'scale(1.300)')], [1, at(158, 74, 'scale(1.300)')]],
      a: drops(62, 0.19, 72),
      b: drops(104, 0.41, 74),
      c: drops(158, 0.63, 68),
      p: appears(52, 19, 0.26),
      q: appears(86, 19, 0.48),
      r: appears(120, 19, 0.7),
      two: appears(162, 29, 0.5, 0.72),
      three: [[0, at(162, 30, 'scale(1)'), 0], [0.74, at(162, 30, 'scale(1)'), 0], [0.8, at(162, 32, 'scale(1.500)'), 1], [1, at(162, 32, 'scale(1.300)'), 1]],
    },
  },
  map: {
    body: `<path class="cream edge" d="M30 22l46-10 48 10 46-10v70l-46 10-48-10-46 10z"/><path class="mark thin" d="M76 12v70M124 22v70M30 60l46-20 48 22 46-26"/>${part('h', `<g transform="scale(0.55)">${HOLE}</g>`)}${part('g', '<path class="red edge" d="M0 0c-3-9-9-12-9-18a9 9 0 0 1 18 0c0 6-6 9-9 18z"/><circle class="white" cy="-18" r="3.500"/>')}${part('y', TICK)}`,
    parts: {
      y: appears(148, 76, 0.86),
      h: [[0, at(52, 50)], [0.4, at(52, 50)], [0.85, at(148, 46)], [1, at(148, 46)]],
      g: [[0, at(148, 20), 0], [0.12, at(148, 20), 0], [0.22, at(148, 44), 1], [1, at(148, 44), 1]],
    },
  },
  seen: {
    body: `${part('l', BEAM)}${part('h', HOLE)}<g transform="translate(72 84) scale(1.1)">${HOUSE}</g><g transform="translate(184 86) scale(1.1)">${INSPECTOR}</g>${part('o', EYE_OPEN)}${part('z', EYE_SHUT)}${part('y', TICK)}`,
    parts: {
      h: [[0, at(126, 74)], [0.42, at(126, 74)], [0.66, at(26, 58)], [1, at(26, 58)]],
      l: [[0, at(176, 56), 0], [0.12, at(176, 56), 0], [0.18, at(176, 56), 1], [0.66, at(176, 56), 1], [0.74, at(176, 56), 0], [1, at(176, 56), 0]],
      o: [[0, at(180, 20), 0], [0.12, at(180, 20), 0], [0.16, at(180, 20, 'scale(1.200)'), 1], [0.7, at(180, 20), 1], [0.72, at(180, 20), 0], [1, at(180, 20), 0]],
      z: [[0, at(180, 20), 1], [0.12, at(180, 20), 1], [0.13, at(180, 20), 0], [0.72, at(180, 20), 0], [0.74, at(180, 20), 1], [1, at(180, 20), 1]],
      y: appears(26, 24, 0.78),
    },
  },
  stamp: {
    body: `${part('l', BEAM)}${part('h', HOLE)}<g transform="translate(78 84)">${INSPECTOR}</g>${part('o', EYE_OPEN)}${FILE}${part('m', NOTED)}${part('n', NOTED)}${part('s', STAMP)}`,
    parts: {
      h: [[0, at(30, 74)], [1, at(30, 74)]],
      l: [[0, at(72, 57, 'scale(0.75)'), 0], [0.08, at(72, 57, 'scale(0.75)'), 0], [0.14, at(72, 57, 'scale(0.75)'), 1], [1, at(72, 57, 'scale(0.75)'), 1]],
      s: [[0, at(176, 34, 'rotate(12deg)')], [0.26, at(176, 34, 'rotate(12deg)')], [0.36, at(142, 60)], [0.42, at(142, 88)], [0.5, at(142, 60)], [0.6, at(168, 60)], [0.66, at(168, 88)], [0.76, at(180, 40, 'rotate(12deg)')], [1, at(180, 40, 'rotate(12deg)')]],
      o: [[0, at(78, 20), 0], [0.08, at(78, 20), 0], [0.14, at(78, 20), 1], [1, at(78, 20), 1]],
      m: [[0, at(142, 78), 0], [0.41, at(142, 78), 0], [0.43, at(142, 78), 1], [1, at(142, 78), 1]],
      n: [[0, at(168, 78), 0], [0.65, at(168, 78), 0], [0.67, at(168, 78), 1], [1, at(168, 78), 1]],
    },
  },
  permit: {
    body: `${part('h', HOLE)}${part('a', HYDRANT)}${part('r', RING)}${FILE}${part('y', PRIZE)}${part('s', STAMP)}`,
    parts: {
      h: [[0, at(20, 74)], [0.04, at(20, 74)], [0.18, at(52, 74)], [0.28, at(52, 74)], [0.36, at(52, 74, 'scale(1.300)')], [1, at(52, 74, 'scale(1.300)')]],
      a: drops(52, 0.18, 72),
      r: [[0, at(52, 74), 0], [0.26, at(52, 74), 0], [0.3, at(52, 74), 1], [0.48, at(52, 74, 'scale(1.700)'), 0], [1, at(52, 74, 'scale(1.700)'), 0]],
      s: [[0, at(176, 34, 'rotate(12deg)')], [0.4, at(176, 34, 'rotate(12deg)')], [0.5, at(156, 56)], [0.58, at(156, 86)], [0.72, at(180, 40, 'rotate(12deg)')], [1, at(180, 40, 'rotate(12deg)')]],
      y: appears(156, 74, 0.57),
    },
  },
  lid: flee(LID, [0, at(70, 14, 'scale(0.7)'), 1], [0.64, at(70, 70, 'scale(1.150)'), 1]),
  mixer: flee(MIXER, [0, at(30, 32), 1], [0.64, at(34, 52), 1], '<ellipse class="steel" rx="36" ry="19"/>'),
  crawler: flee(STAKES, [0, at(70, 28), 1], [0.64, at(70, 74), 1]),
  tender: flee(PLUG, [0, at(14, 40, 'rotate(24deg)'), 1], [0.64, at(76, 74), 1]),
  water: {
    body: `<path class="water" d="M84 0h116v100H70c18-24-6-44 14-100z"/>${part('h', HOLE)}${part('w', ARROW)}${part('b', BOAT)}${part('y', TICK)}`,
    parts: {
      h: [[0, at(36, 70)], [0.12, at(36, 70)], [0.45, at(144, 70, 'scale(1.250)')], [1, at(144, 70, 'scale(1.250)')]],
      w: [[0, at(78, 70), 1], [0.14, at(78, 70), 1], [0.3, at(110, 70), 0], [1, at(110, 70), 0]],
      b: drops(144, 0.5),
      y: appears(144, 24, 0.66),
    },
  },
  fire: {
    body: `<g transform="translate(130 62)">${HOUSE}</g>${part('h', HOLE)}${part('f', `<g transform="scale(1.500)">${FLAME}</g>`)}${part('w', ARROW)}${part('y', TICK)}`,
    parts: {
      h: [[0, at(36, 76)], [0.12, at(36, 76)], [0.45, at(130, 76, 'scale(1.150)')], [1, at(130, 76, 'scale(1.150)')]],
      w: [[0, at(78, 76), 1], [0.14, at(78, 76), 1], [0.3, at(100, 76), 0], [1, at(100, 76), 0]],
      f: [[0, at(130, 62), 1], [0.1, at(130, 62, 'scaleY(1.150)'), 1], [0.2, at(130, 62), 1], [0.3, at(130, 62, 'scaleY(1.150)'), 1], [0.46, at(130, 62), 1], [0.56, at(130, 78, 'scale(0.7)'), 1], [0.64, at(130, 84, 'scale(0.1)'), 0], [1, at(130, 84, 'scale(0.1)'), 0]],
      y: appears(182, 24, 0.64),
    },
  },
};

export const sceneOf = (id: StepId): Scene | null => SCENES[id] ?? null;

/** The picture of a step, or null for one that is shown over the game itself. */
export function stage(id: StepId, calm: boolean): HTMLElement | null {
  const scene = sceneOf(id);
  if (!scene) return null;
  const e = el('div', 'stage', icon(`<svg viewBox="0 0 200 100" aria-hidden="true">${scene.body}</svg>`, ''));
  e.setAttribute('aria-hidden', 'true');
  for (const [name, poses] of Object.entries(scene.parts)) {
    const it = e.querySelector(`[data-part="${name}"]`)!;
    it.animate(
      poses.map(([offset, transform, opacity = 1]) => ({ offset, transform, opacity, easing: calm ? 'step-end' : 'ease-in-out' })),
      { duration: calm ? STILL : ROUND, iterations: Infinity },
    );
  }
  return e;
}
