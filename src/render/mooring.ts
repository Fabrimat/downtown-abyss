/** Where the ring around the hole lies on a quay or a bridge: the land below that is under water. */
import type { BufferAttribute, BufferGeometry, InterleavedBufferAttribute } from 'three';
import type { Terrain } from '../sim/terrain';

/**
 * Sets `aDeck` of every corner of the ring to 1 on a deck and to 0 elsewhere. `wet` says whether there
 * is any water around at all; without, there is no deck.
 */
export function moor(ring: BufferGeometry, land: Pick<Terrain, 'ground' | 'surface'>, wet: boolean, x: number, z: number, r: number): void {
  const at: BufferAttribute | InterleavedBufferAttribute = ring.getAttribute('position');
  const deck = ring.getAttribute('aDeck') as BufferAttribute;
  let changed = false;
  for (let k = 0; k < at.count; k++) {
    const px = x + at.getX(k) * r;
    const pz = z + at.getZ(k) * r;
    const on = wet && land.ground(px, pz) < 0 && land.surface(px, pz) === 0 ? 1 : 0;
    if (deck.getX(k) === on) continue;
    deck.setX(k, on);
    changed = true;
  }
  if (changed) deck.needsUpdate = true;
}
