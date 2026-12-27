/** Real shadows keep still while the hole moves, or walls and the feet of houses flicker. */
import { Matrix4, ShaderChunk, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { Steady, calmShadows } from '../src/render/steady';

test.each([
  ['noon', [0.25, 0.95, 0.55]],
  ['morning', [0.93, 0.65, 0.55]],
  ['winter evening', [-0.43, 0.4, 0.55]],
] as const)('a thing in the city stays on the same texel: %s', (_, [x, y, z]) => {
  const sun = new Vector3(x, y, z).normalize();
  const texel = 0.14;
  const steady = new Steady();
  const thing = new Vector3(30, 4, -20);
  const m = new Matrix4();
  let first: Vector3 | null = null;
  let worst = 0;
  for (let k = 0; k < 300; k++) {
    const hole = new Vector3(k * 0.09, Math.sin(k / 40) * 6, k * -0.05);
    const at = steady.follow(hole.x, hole.y, hole.z, sun, texel).clone();
    expect(at.distanceTo(hole)).toBeLessThan(texel);
    // How three.js places the camera of a light.
    m.lookAt(at.clone().add(sun), at, new Vector3(0, 1, 0)).invert();
    const p = thing.clone().sub(at).applyMatrix4(m).divideScalar(texel);
    first ??= p;
    for (const d of [p.x - first.x, p.y - first.y]) worst = Math.max(worst, Math.abs(d - Math.round(d)));
  }
  expect(worst).toBeLessThan(0.001);
});

test('while the sun moves on, nothing slides faster than the sun', () => {
  const texel = 0.14;
  const steady = new Steady();
  const m = new Matrix4();
  const thing = new Vector3(904, 0, 903);
  let last: Vector3 | null = null;
  let worst = 0;
  for (let k = 0; k < 600; k++) {
    // Four times as fast as a day goes by.
    const sun = new Vector3(0.6 - k * 0.0004, 0.8, 0.55).normalize();
    const at = steady.follow(900 + k * 0.05, 0, 900, sun, texel).clone();
    m.lookAt(at.clone().add(sun), at, new Vector3(0, 1, 0)).invert();
    const p = thing.clone().sub(at).applyMatrix4(m).divideScalar(texel);
    if (last) for (const d of [p.x - last.x, p.y - last.y]) worst = Math.max(worst, Math.abs(d - Math.round(d)));
    last = p;
  }
  expect(worst).toBeLessThan(0.1);
});

test('the shadow filter knows nothing of the screen', () => {
  calmShadows();
  expect(ShaderChunk.shadowmap_pars_fragment).toContain('float phi = .6;');
  expect(ShaderChunk.shadowmap_pars_fragment).not.toContain('gl_FragCoord');
});
