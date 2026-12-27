/** The ring around the hole lies on the quay, not on the ground of the harbour below it. */
import { BufferGeometry, Float32BufferAttribute } from 'three';
import { expect, test } from 'vitest';
import { moor } from '../src/render/mooring';

/** Water to the east of x = 0, and a quay on it as far as x = 10. */
const land = {
  ground: (x: number) => (x > 0 ? -3 : 0),
  surface: (x: number) => (x > 10 ? -3 : 0),
};

test('only the part of the ring over a quay is lifted, and it comes down again', () => {
  const ring = new BufferGeometry();
  ring.setAttribute('position', new Float32BufferAttribute([-1, 0, 0, 0, 0, 1, 1, 0, 0], 3));
  ring.setAttribute('aDeck', new Float32BufferAttribute([0, 0, 0], 1));
  const deck = (x: number, r: number, wet = true): number[] => {
    moor(ring, land, wet, x, 0, r);
    return [...ring.getAttribute('aDeck').array];
  };
  expect(deck(8, 4)).toEqual([1, 1, 0]);
  expect(deck(1, 4)).toEqual([0, 1, 1]);
  expect(deck(30, 4)).toEqual([0, 0, 0]);
  expect(deck(5, 2)).toEqual([1, 1, 1]);
  expect(deck(5, 2, false)).toEqual([0, 0, 0]);
});
