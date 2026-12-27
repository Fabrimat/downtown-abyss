/** The fishing village and the beach. Built from the same primitives as everything else, see geometry.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<ArchKey, 'fishhall' | 'icehouse' | 'smokehouse' | 'fishhut' | 'stilthouse' | 'netrack' | 'nets' | 'pots' | 'fishbox' | 'cradle' | 'parasol' | 'towel' | 'deckchair' | 'beachhut' | 'lifeguard' | 'beachbar' | 'sandcastle' | 'volleynet' | 'surfboards' | 'beachball' | 'driftwood'>;

export const SHORE: Record<Key, (g: Geo) => void> = {
  fishhall: (g) => void g.box(0, 0, 0, 18, 7, 10, 0xffffff, 1),
  icehouse: (g) => void g.box(0, 0, 0, 5.4, 9.5, 5.4, 0xffffff, 1),
  smokehouse: (g) => void g.box(0, 0, 0, 4.4, 6.6, 4.4, 0xffffff, 1),
  fishhut: (g) => void g.box(0, 0, 0, 5.6, 5.4, 6.6, 0xffffff, 1),
  stilthouse: (g) => void g.box(0, 0, 0, 6.6, 7.6, 8.6, 0xffffff, 1),
  netrack: (g) => void g.box(0, 0, 0, 5, 2.3, 0.9, 0xffffff, 1),
  nets: (g) => void g.box(0, 0, 0, 1.8, 0.8, 1.6, 0xffffff, 1),
  pots: (g) => void g.box(0, 0, 0, 1.7, 1.2, 1.2, 0xffffff, 1),
  fishbox: (g) => void g.box(0, 0, 0, 1.3, 1, 0.9, 0xffffff, 1),
  cradle: (g) => void g.box(0, 0, 0, 2.8, 3.8, 6.8, 0xffffff, 1),
  parasol: (g) => void g.box(0, 0, 0, 2.6, 2.6, 2.6, 0xffffff, 1),
  towel: (g) => void g.box(0, 0, 0, 1, 0.12, 2, 0xffffff, 1),
  deckchair: (g) => void g.box(0, 0, 0, 0.9, 1, 1.5, 0xffffff, 1),
  beachhut: (g) => void g.box(0, 0, 0, 2.6, 3.5, 2.8, 0xffffff, 1),
  lifeguard: (g) => void g.box(0, 0, 0, 3, 5, 3.4, 0xffffff, 1),
  beachbar: (g) => void g.box(0, 0, 0, 6.4, 4.4, 5, 0xffffff, 1),
  sandcastle: (g) => void g.box(0, 0, 0, 1.5, 1, 1.5, 0xffffff, 1),
  volleynet: (g) => void g.box(0, 0, 0, 9, 2.5, 0.4, 0xffffff, 1),
  surfboards: (g) => void g.box(0, 0, 0, 2, 2.4, 0.7, 0xffffff, 1),
  beachball: (g) => void g.box(0, 0, 0, 0.5, 0.5, 0.5, 0xffffff, 1),
  driftwood: (g) => void g.box(0, 0, 0, 2.6, 0.7, 0.9, 0xffffff, 1),
};
