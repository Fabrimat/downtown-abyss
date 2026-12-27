/** The port and the marina. Built from the same primitives as everything else, see geometry.ts. */
import type { ArchKey } from '../../sim/archetypes';
import type { Geo } from '../geometry';

type Key = Extract<ArchKey, 'gantry' | 'stacker' | 'mole' | 'lighthouse' | 'beacon' | 'ferryhall' | 'linkspan' | 'harbourmaster' | 'bollard' | 'pontoon' | 'yacht' | 'boatlift'>;

export const PORT: Record<Key, (g: Geo) => void> = {
  gantry: (g) => void g.box(0, 0, 0, 11, 23, 22, 0xffffff, 1),
  stacker: (g) => void g.box(0, 0, 0, 3.2, 4.4, 7.6, 0xffffff, 1),
  mole: (g) => void g.box(0, 0, 0, 9, 3.4, 12.4, 0xffffff, 1),
  lighthouse: (g) => void g.box(0, 0, 0, 5.6, 19, 5.6, 0xffffff, 1),
  beacon: (g) => void g.box(0, 0, 0, 1.6, 5.4, 1.6, 0xffffff, 1),
  ferryhall: (g) => void g.box(0, 0, 0, 22, 8.5, 11, 0xffffff, 1),
  linkspan: (g) => void g.box(0, 0, 0, 7, 4.6, 9, 0xffffff, 1),
  harbourmaster: (g) => void g.box(0, 0, 0, 9, 13, 8, 0xffffff, 1),
  bollard: (g) => void g.box(0, 0, 0, 0.6, 0.7, 0.6, 0xffffff, 1),
  pontoon: (g) => void g.box(0, 0, 0, 2.2, 0.9, 12, 0xffffff, 1),
  yacht: (g) => void g.box(0, 0, 0, 3.3, 13.5, 11, 0xffffff, 1),
  boatlift: (g) => void g.box(0, 0, 0, 6.4, 7.2, 7.4, 0xffffff, 1),
};
