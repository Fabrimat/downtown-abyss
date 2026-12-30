/** How much snow settles on each corner of a model. Whether there is any is told by the season, see `snowAt`. */
import { Color, type BufferGeometry } from 'three';
import { ARCH, type ArchKey } from '../sim/archetypes';

/** What a train is made of. The wind of the ride takes nearly all of the snow. */
export const TRAINS: ReadonlySet<ArchKey> = new Set<ArchKey>([
  'loco', 'carriage', 'gravy', 'goldwagon', 'flatcar', 'express', 'expresscar', 'crimson', 'crimsoncar', 'railcar', 'railcoach', 'steamer', 'oldcoach', 'boxcar', 'tankcar', 'hopper', 'shunter', 'railcrane',
]);
/** Colours of the windows of everything that drives, and of the dark bands around those of the fast trains. */
export const PANES = [0x35506b, 0x7fb6c9, 0x23262e, 0x26384c, 0x2f4660, 0x6d9dbb] as const;
/** On the roof of a train, in percent: few enough that the snow lies in patches. */
const DUSTED = 35;

const glass = new Set(
  PANES.map((hex) => {
    const c = new Color(hex);
    return [c.r, c.g, c.b].map((v) => Math.round(v * 65535)).join();
  }),
);

/** `most` is what a kind takes in percent. The answer has one number for each corner, the same for all three of a triangle. */
export function snowOn(key: ArchKey, geometry: BufferGeometry, most: number): Uint8Array {
  const pos = geometry.getAttribute('position');
  const out = new Uint8Array(pos.count).fill(most);
  const train = TRAINS.has(key);
  if (most === 0 || !(train || ARCH[key].cat === 'vehicles' || ARCH[key].cat === 'rail')) return out;
  const nor = geometry.getAttribute('normal');
  const col = geometry.getAttribute('color').array;
  let top = 0;
  for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
  for (let i = 0; i < pos.count; i += 3) {
    // Drivers keep their windows clean, also those that lean so far back that they face the sky.
    const clear = glass.has(`${col[i * 3]},${col[i * 3 + 1]},${col[i * 3 + 2]}`);
    // The nose slopes down to the front, the roof does not. Lower down there are only steps and bumpers.
    const roof = nor.getY(i) > 0.9 && Math.abs(nor.getZ(i)) < 0.05 && Math.min(pos.getY(i), pos.getY(i + 1), pos.getY(i + 2)) > top * 0.7;
    if (clear || train) out.fill(clear || !roof ? 0 : Math.min(most, DUSTED), i, i + 3);
  }
  return out;
}
