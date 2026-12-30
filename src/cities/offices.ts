/**
 * Where the Department has its headquarters and its three branch offices in the real cities. Written by hand, in metres
 * east and south of the middle of the city: a car park, or empty ground beside the railway, and never a place that
 * matters to the people of the city. Whatever the map has on that ground gives way, see docs/cities.md.
 */
import type { Posting } from '../sim/plan/offices';

export const OFFICES: Readonly<Record<string, readonly Posting[]>> = {
  messina: [
    // Car park of the old gasworks, Viale della Libertà.
    { branch: null, x: 584.3, z: -1590.9, turn: -76 },
    // Car park in Via La Farina.
    { branch: 'motorpool', x: 266.2, z: 985.9, turn: 121.5 },
    // Empty ground between the tracks and Via San Raineri.
    { branch: 'foundry', x: 763.5, z: 858.1, turn: 134 },
    // Car park above Viale Principe Umberto. The way in to the clinic beside it stays free.
    { branch: 'heliport', x: -499.6, z: -394.2, turn: 109 },
  ],
};
