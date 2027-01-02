/** What floats and what sinks, and how deep it lies in the water. */
import { AFLOAT, type ArchKey, type Archetype } from './archetypes';

/** Which part of something is below the water while it floats. */
const FLOATS: Partial<Record<ArchKey, number>> = {
  container: 0.52,
  containers: 0.4,
  boxbay: 0.4,
  crate: 0.55,
  pallet: 0.5,
  boxes: 0.4,
  barrel: 0.45,
  fishbox: 0.45,
  parcel: 0.5,
  placard: 0.2,
  drum: 0.3,
  suitcase: 0.6,
  shopping: 0.6,
  backpack: 0.7,
  paper: 0.4,
  cup: 0.4,
  beachball: 0.1,
  parasol: 0.35,
  surfboards: 0.25,
  deckchair: 0.45,
  picnic: 0.5,
  table: 0.45,
  bench: 0.55,
  fence: 0.55,
  tent: 0.5,
  beehive: 0.55,
  shed: 0.5,
  coop: 0.5,
  beachhut: 0.5,
  lifeguard: 0.5,
  log: 0.6,
  driftwood: 0.6,
  tree: 0.55,
  pine: 0.55,
  poplar: 0.55,
  bigtree: 0.55,
  appletree: 0.55,
  bush: 0.45,
  hedge: 0.5,
  leafpile: 0.35,
  haystack: 0.5,
  bale: 0.5,
  pumpkin: 0.7,
  cabbage: 0.8,
  snowman: 0.85,
  flowers: 0.6,
  bloom: 0.6,
  jetty: 0.35,
  pontoon: 0.35,
  breakwater: 0.35,
  post: 0.7,
};
/** Stands on the bed, although it belongs to the water. */
const HEAVY: ReadonlySet<ArchKey> = new Set<ArchKey>(['mole', 'stilthouse']);
/** How deep a hull lies in the water: next to nothing, because its model begins at the water line. */
const HULL = 0.04;
/** Those who breathe keep their heads up. */
const ALIVE = 0.8;
/** As heavy as things that sink become in the end, compared with water, and how light they are at first. */
export const SUNK = 1.9;
export const DRY = 0.6;

/** The part below the water, or SUNK for what goes down. */
export function draught(a: Archetype): number {
  if (HEAVY.has(a.key)) return SUNK;
  // A piece of a ship is open at its ends.
  if (AFLOAT.has(a.key) && FLOATS[a.key] === undefined) return 'of' in a ? SUNK : HULL;
  if (a.cat === 'people' || a.cat === 'animals') return ALIVE;
  return FLOATS[a.key] ?? SUNK;
}

/** Does it turn upright by itself? */
export function rights(a: Archetype): boolean {
  const d = draught(a);
  return d === HULL || d === ALIVE;
}

/** Seconds until the air is out of something that sinks. Until then it still swims, deeper and deeper. */
export function air(a: Archetype): number {
  if (a.cat === 'vehicles' || a.key === 'mixer' || a.key === 'crawler') return 3.4;
  if (a.cat === 'rail' && a.d > 6) return 2.6;
  if (a.cat === 'buildings') return 2.2;
  return 0.7;
}
