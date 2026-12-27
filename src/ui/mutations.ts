/** Signs and names for everything the abyss can turn into. */
import type { Kind, Mutation, MutationId, Tier } from '../sim/mutations';
import { el, icon } from './dom';
import { svg } from './icons';

export const KIND_NAME: Record<Kind, string> = {
  move: 'Movement',
  body: 'Shape',
  gulp: 'Gulp',
  taste: 'Appetite',
  guard: 'Department',
  chain: 'Chain',
  dare: 'Risk',
  place: 'Time and place',
  odd: 'Oddity',
};

export const TIER_NAME: Record<Tier, string> = { 1: 'Common', 2: 'Unusual', 3: 'Rare', 4: 'Evolved' };

const round = (x: number, y: number, rx: number, ry = rx): string => `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
const dot = (x: number, y: number): string => `M${x} ${y}h.01`;

const PATH: Record<MutationId | 'dessert' | 'bonus' | 'opinion', string> = {
  legs: 'M5 4v9l-2 4h7v-4L9 4M15 4v9l-2 4h7v-4l-1-9M3 20.500h7M13 20.500h7',
  ice: 'M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500L12 7l2.500-2.500M9.500 19.500L12 17l2.500 2.500',
  runup: 'M3 7h8M3 12h14M3 17h8M14 6l6 6-6 6',
  glide: `M3 18c2-2 4-2 6 0s4 2 6 0 4-2 6 0M5 13.500c0 2 12 2.500 13-1.500l2.500-3.500-4 .5C15 10 12 11 9 10.500 6.500 10 5.500 8.500 3.500 9zM13.500 10c-3.500-6 5.500-8 5-2${dot(16.3, 5.8)}M18.500 5.500l3 .8-3 1.200`,
  jaw: 'M3 9c3-6 15-6 18 0l-3 2.500L15 9l-3 2.500L9 9l-3 2.500zM3 16c3 6 15 6 18 0l-3-2.500-3 2.500-3-2.500L9 16l-3-2.500z',
  grin: 'M2 8c4 11 16 11 20 0-6 3-14 3-20 0zM7.500 10v4.500M12 10.500V16M16.500 10v4.500',
  pup: `${round(9, 9, 6, 3.6)}${round(17.5, 17.5, 3.5, 2.2)}M10 15l2 1.500${dot(7, 9)}${dot(11, 9)}`,
  seam: 'M3 19c6 0 4-14 9-14s3 14 9 14M4.500 15l4 1.500M6.500 9l4.500 1.500M13 10.500L17.500 9M15.500 16.500l4-1.500',
  rim: `${round(12, 15, 9, 4.5)}M12 3v8M9 8.500l3 3 3-3`,
  digestion: 'M8 3v5c0 3-4 3-4 7a5 5 0 0 0 8 4M13 3v4c0 2 7 2 7 7a5 5 0 0 1-9 3',
  lungs: 'M12 3v8M12 9l-3 3M12 9l3 3M8.500 6.500C5 8 3 13 3 18c0 3 5.500 2 5.500-1zM15.500 6.500C19 8 21 13 21 18c0 3-5.500 2-5.500-1z',
  cone: 'M4 12L20 4v16zM9.500 9.300v5.400M14.500 6.800v10.400',
  echo: `${round(5.5, 12, 2)}M11 8a6 6 0 0 1 0 8M14.500 5.500a10 10 0 0 1 0 13M18 3.500a14 14 0 0 1 0 17`,
  trap: 'M2.500 19.500h19M6 19.500L8.500 8 18 4l-2.500 11.500zM12.500 11.500h1',
  helping: 'M5.500 3v6a2.500 2.500 0 0 0 5 0V3M8 3v18M16 21V3c3 1 4 5 4 10h-4',
  crowd: `${round(8, 9, 2.5)}M3 20c0-8 10-8 10 0M17.500 12L14 8.500C12.500 6 16 4.500 17.500 6.700 19 4.500 22.500 6 21 8.500z`,
  fare: 'M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4zM14.500 7v2M14.500 11v2M14.500 15v2M7 12h4',
  green: 'M5 19C4 9 10 4 20 4c0 10-5 16-15 15zM4 20.500L14 10M10 14v-4',
  octane: 'M5 21V4h9v17M3 21h13M7.500 7h4v4h-4zM14 12h2.500v5a1.700 1.700 0 0 0 3.500 0V8l-3-3',
  rot: 'M5 21L15 9M5 9c4-6 11-6 15 2M12.200 6.500l4.300 4',
  crumbs: `M19 3l-7 8M7 11l6.500 5M7 11c0 5-2 6-4 7 3 3 7 3 9 1l1.500-3${dot(17, 20)}${dot(20, 17)}${dot(21, 20.5)}`,
  seafood: `M3 12c4-7 11-7 15 0-4 7-11 7-15 0zM18 12l3.500-4v8zM8 7.500c1.500 3 1.500 6 0 9${dot(6, 11.3)}M11.500 10l1 1M11.500 13l1 1M14.500 11.500l1 1`,
  acid: `M9 3h6M10 3v6l-5 9c-1 2 0 3 2 3h10c2 0 3-1 2-3l-5-9V3M7.500 14.500h9${dot(11, 18)}${dot(14.5, 17.5)}`,
  rubber: 'M2.500 19c5-4.500 14-4.500 19 0M4 4l6 8.500L18 3M18 3h-4.500M18 3v4.500',
  breath: 'M3 8h10a2.500 2.500 0 1 0-2.500-2.500M3 12h15a2.500 2.500 0 1 1-2.500 2.500M3 16h7a2.500 2.500 0 1 1-2.500 2.500',
  tongue: 'M3 6h18M7.500 6v10a4.500 4.500 0 0 0 9 0V6M12 6v8',
  paperwork: 'M6 3h8l4 4v14H6zM14 3v4h4M9 11.500l6 6M15 11.500l-6 6',
  haven: 'M12 18c.5-4 .3-7-1.500-10M10.500 8C8 5.500 5.500 6 4 8M10.500 8C7.500 8 6 9.500 6 12M10.500 8c0-3 2-4.500 4.500-4M10.500 8c3-1.500 5.500-.5 6.500 2M5 18c1.500-3 12.500-3 14 0M2.500 21c2-1.300 4-1.300 6.300 0s4.300 1.300 6.300 0 4.300-1.300 6.400 0',
  memory: `${round(12, 13, 8)}M12 8v5l3.500 2M5 3.500L3 5.500M19 3.500l2 2`,
  dish: 'M2.500 18.500h19M5 18.500a7 7 0 0 1 14 0M10.500 11V9.500h3V11M12 9V7M8.500 16a4 4 0 0 1 2.500-2.500',
  finale: 'M12 8V3M15 9l3.500-3.500M16 12h5M15 15l3.500 3.500M12 16v5M9 15l-3.500 3.500M8 12H3M9 9L5.500 5.500',
  metabolism: 'M12.500 3c.5 4 5.500 6 5.500 11.500a6 6 0 0 1-12 0c0-3 2-4 2.500-6.500 1.500 1 2 2 2.500 3.500 1.500-2.500 2-5 1.500-8.500z',
  gluttony: `M4 10c0-8 16-8 16 0zM3 13.500h18M5 17h14c0 4.500-14 4.500-14 0z${dot(9, 7.5)}${dot(13, 6.5)}${dot(16, 8)}`,
  poster: `M5 3h14v18H5zM8 6.500h8${round(12, 12.5, 3)}M8 18h8`,
  lean: 'M8.500 15.500l7-7M8.500 15.500c-2-1.500-4.500-.5-4.500 1.200 0 1 .8 1.700 1.800 1.500-.2 1 .5 1.800 1.500 1.800 1.700 0 2.700-2.500 1.200-4.500M15.500 8.500c2 1.500 4.500.5 4.500-1.200 0-1-.8-1.700-1.800-1.500.2-1-.5-1.800-1.500-1.800-1.700 0-2.700 2.500-1.200 4.500',
  owl: 'M18.500 15.500A8 8 0 0 1 9 5a8 8 0 1 0 9.500 10.500zM15 4h4.500L15 9h4.500',
  sight: `M3 8h4l2-3h6l2 3h4v11H3z${round(12, 13.3, 3.3)}`,
  tremor: 'M2 13h4l2-6 3 12 3-10 2 6 1.500-2H22',
  slide: `M3 4c2 9 9 14 18 16H3z${round(12, 7.5, 2.4)}${round(18, 13, 1.8)}M8 3.500l1.500 1M16 9.500l1 1`,
  decoy: 'M20.500 3.500L11.500 12.500M9 12l3 3c-1 5-5 5.500-9 5.500 2-2 1-6.500 6-8.500z',
  hiccups: `${round(8, 15, 4.5)}${round(16.5, 9, 2.5)}${round(19.5, 3.5, 1)}`,
  eye: `M2 13c5-8 15-8 20 0-5 8-15 8-20 0z${round(12, 13, 3)}M12 2.500V5M6 3.500l1 2M18 3.500l-1 2`,
  litter: `${round(12, 6, 4.5, 2.7)}${round(6.5, 15, 4, 2.4)}${round(17, 17.5, 4, 2.4)}`,
  croc: `M3 10l14-6 4 3.500-3 3.500zM3 14l15 .5 3 2.500-4 3zM7 11l1.500 2.500L10 11l1.500 2.500L13 11l1.500 2.500L16 11${dot(17, 7.5)}`,
  joyride: `${round(12, 12, 8.5)}${round(12, 12, 2.2)}M4 10l5.800 1.500M20 10l-5.800 1.500M12 14.200v6.300`,
  horizon: `${round(12, 12, 4.5)}M7.500 9C1 12 1 15.500 6 15.500c6 0 17-4.500 16-7.500-.5-1.300-3-1.200-6-.5`,
  minefield: `${round(12, 14.5, 6)}M12 8.500V4.500h4M5 8l2 2M19 8l-2 2${dot(10, 13)}${dot(14, 13)}M10 17h4`,
  headliner: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5.500 10.500c0 9 13 9 13 0M12 17.500V21M8.500 21h7',
  fault: 'M2.500 8H10l-2.500 5 4 2.500L9.500 21M21.500 8H14l-1.500 4 4 2.500L14.500 21M6 8V4M18 8V4',
  owngoal: `M3 20V4h18v16M3 9h18M8 4v5M16 4v5${round(12, 16.5, 4)}`,
  licence: `M3 14c4-6 10-6 14 0-4 6-10 6-14 0zM17 14l4.500-4v8z${dot(7.5, 13)}M12 3v3.500a1.500 1.500 0 0 0 3 0`,
  critic: 'M12 2.500l2.100 4.600 5 .5-3.700 3.400 1 4.900L12 13.400l-4.400 2.500 1-4.900-3.700-3.400 5-.5zM8.500 17.500L7 21.500l5-2 5 2-1.500-4',
  kraken: `M7 13V9a5 5 0 0 1 10 0v4M7 13c0 4-1 5-2.500 5S2.500 16 4 15M10 13.500c0 4 0 7-2.500 7.500M14 13.500c0 4 0 7 2.500 7.500M17 13c0 4 1 5 2.500 5s2-2 .5-3${dot(10, 9.5)}${dot(14, 9.5)}`,
  dessert: 'M7 10a5 5 0 0 1 10 0M5.500 10h13L12 21.500zM9 14.500l5 3',
  bonus: `${round(12, 12, 8.5)}M12 7.500v9M7.500 12h9`,
  opinion: 'M4 8.500h9.500V20.500H4zM8 5.500v-2h12V16h-3.500',
};

const UNKNOWN = 'M8 8.500a4 4 0 1 1 5.800 3.600c-1.200.6-1.800 1.400-1.800 2.900M12 19.500h.01';
const EVOLVED = 'M12 3l2.600 5.800 6.200.6-4.700 4.200 1.400 6.200L12 16.500l-5.500 3.300 1.400-6.200-4.700-4.200 6.200-.6z';

/** The sign of a mutation on a sticker. The shape of the sticker tells the tier, too. */
export function sticker(m: Mutation, known = true): HTMLElement {
  return icon(svg(`<path d="${known ? PATH[m.id as keyof typeof PATH] : UNKNOWN}"/>`), `icon sticker t${m.tier}${known ? '' : ' unknown'}`);
}

/** How rare it is: one to three pips, or a star, and always the word as well. */
export function rarity(m: Mutation): HTMLElement {
  const pips = el('span', 'pips');
  pips.setAttribute('aria-hidden', 'true');
  if (m.tier === 4) pips.append(icon(svg(`<path d="${EVOLVED}"/>`)));
  else for (let k = 1; k <= 3; k++) pips.append(el('i', k <= m.tier ? 'on' : ''));
  return el('span', 'rarity', pips, TIER_NAME[m.tier]);
}
