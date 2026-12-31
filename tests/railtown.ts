/** A small town by the sea for the tests: a railway comes from the south, has a large station and ends at the quay. */
import { RealPlan, type CityMap } from '../src/sim/plan/real';

/** Where the station begins and ends, north is below zero. */
export const STATION = [104, -104] as const;
/** The end of the tracks. */
export const QUAY = -520;
const [WEST, STREET, EAST, SOUTH, NORTH] = [-220, 80, 300, 1100, -620];

/** Of a building that belongs to the map: metres from the tracks to its wall, and the way through it. */
export const OWN = { wall: 48, door: [46, 0] as [number, number] };

const map: CityMap = {
  notice: 'made up',
  name: 'railtown',
  bounds: [WEST, NORTH, EAST, SOUTH],
  nodes: [WEST, SOUTH, 0, SOUTH, STREET, SOUTH, EAST, SOUTH, EAST, NORTH, STREET, NORTH, WEST, NORTH, 0, STATION[0], 0, STATION[1], 0, QUAY, STREET, 40, EAST, 40],
  lines: [
    ['street', 0, 1, 3.6],
    ['street', 1, 2, 3.6],
    ['street', 2, 3, 3.6],
    ['street', 3, 11, 3.6],
    ['street', 11, 4, 3.6],
    ['street', 4, 5, 3.6],
    ['street', 5, 6, 3.6],
    ['street', 6, 0, 3.6],
    ['street', 2, 10, 5],
    ['street', 10, 5, 5],
    ['street', 10, 11, 3.6],
    ['rail', 1, 7, 5.4],
    ['rail', 7, 8, 5.4],
    ['rail', 8, 9, 5.4],
  ],
  blocks: [
    { area: 'suburbs', ring: [-7, -10, -9, -2, 12, 13, 14, -14, -13, -12, -1, -8] },
    { area: 'suburbs', ring: [-6, -5, -11, 10] },
    { area: 'suburbs', ring: [11, -4, -3, 9] },
  ],
  stations: [[12, 1, 9, 40, 'Railtown']],
  landmarks: [],
  fence: [-200, -480, 280, -480, 280, 420, -200, 420],
  wet: [0, 0],
  land: { x: -600, z: -1000, step: 600, wide: 3, heights: Array.from({ length: 15 }, () => 20) },
};

export const railtown = (seed = 7): RealPlan => new RealPlan(map, seed);
/** With a tree on each side of where that wall is. */
export const planted = (own: boolean): RealPlan => new RealPlan({ ...map, stations: [[12, 1, 9, 40, 'Railtown', own ? OWN : undefined]], blocks: map.blocks.map((b, k) => (k === 0 ? { ...b, trees: [36, 30, 62, 30] } : b)) }, 7);
export const withOwn = (seed = 7): RealPlan => new RealPlan({ ...map, stations: [[12, 1, 9, 40, 'Railtown', OWN]] }, seed);
