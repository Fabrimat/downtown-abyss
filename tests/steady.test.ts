/** Real shadows keep still while the hole moves, or walls and the feet of houses flicker. */
import { readFileSync } from 'node:fs';
import { DoubleSide, Matrix4, ShaderChunk, ShaderLib, Vector3, type Material, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { expect, test } from 'vitest';
import { cityMaterial, cityShadowMaterial, shared } from '../src/render/materials';
import { Steady, Sunlight } from '../src/render/steady';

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

test('the light of the city keeps still as well, also when the scene gets a new origin', () => {
  const light = new Sunlight();
  light.castShadow = true;
  light.resolve(1024);
  const way = new Vector3(0.7, 0.8, 0.55).normalize();
  const origin = { x: 0, z: 0 };
  const thing = new Vector3(1010, 4, -20);
  let first: Vector3 | null = null;
  let worst = 0;
  for (let k = 0; k < 400; k++) {
    if (k === 200) origin.x = 1024;
    // The picture grows a little on the way, by less than the light cares about.
    light.shine(way, 1000 + k * 0.09, Math.sin(k / 40) * 6, k * -0.05, 60 + k * 0.004, origin);
    light.updateMatrixWorld();
    light.target.updateMatrixWorld();
    light.shadow.updateMatrices(light);
    // From 0 to 1 across the map.
    const p = thing.clone().sub(new Vector3(origin.x, 0, origin.z)).applyMatrix4(light.shadow.matrix).multiplyScalar(1024);
    first ??= p;
    for (const d of [p.x - first.x, p.y - first.y]) worst = Math.max(worst, Math.abs(d - Math.round(d)));
  }
  expect(light.shadow.camera.right).toBe(60);
  expect(worst).toBeLessThan(0.01);
});

test('the picture is lit by that light, and nobody else moves it', () => {
  const view = readFileSync('src/render/view.ts', 'utf8');
  expect(view).toContain('new Sunlight()');
  expect(view).toContain('this.sun.shine(');
  expect(view).toContain('this.sun.resolve(');
  for (const other of ['DirectionalLight', 'SpotLight', 'PointLight', 'sun.position', 'sun.target.position', 'normalBias']) expect(view).not.toContain(other);
});

test('the shadow filter knows nothing of the screen', () => {
  new Sunlight();
  expect(ShaderChunk.shadowmap_pars_fragment).toContain('float phi = .6;');
  expect(ShaderChunk.shadowmap_pars_fragment).not.toContain('gl_FragCoord');
});

test('light does not fall through the open undersides of boxes', () => {
  expect(cityMaterial().shadowSide).toBe(DoubleSide);
});

test('things have the same shape in the shadow as in the picture', () => {
  const compile = (m: Material, lib: 'lambert' | 'depth'): { body: string; hole: unknown } => {
    const { vertexShader, fragmentShader } = ShaderLib[lib];
    const s = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> };
    m.onBeforeCompile(s as unknown as WebGLProgramParametersWithUniforms, null as unknown as WebGLRenderer);
    const code = s.vertexShader;
    return { body: code.slice(code.indexOf('#include <begin_vertex>'), code.indexOf('#include <morphtarget_vertex>')).trim(), hole: s.uniforms['uHole'] };
  };
  const seen = compile(cityMaterial(), 'lambert');
  const cast = compile(cityShadowMaterial(), 'depth');
  // Boats sink with the water around the hole. If their shadows did not, they would shade themselves.
  expect(seen.body).toContain('funnel(');
  expect(cast.body).toBe(seen.body);
  expect(cast.hole).toBe(shared.uHole);
});
