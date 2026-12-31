/**
 * What the sprayer shows while it works. In the warning a striped cone on the floor that fills from the machine
 * outwards, and a lamp that blinks over it; in the blow the cone turns to foam and drops fly through it. The
 * machine itself is a thing of the hall like the others, and scene.ts turns it.
 */
import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  OctahedronGeometry,
  ShaderMaterial,
} from 'three';
import { SPRAYER } from '../../sim/inside/numbers';
import type { Sprayer } from '../../sim/inside/sprayer';
import { disc } from './hole';

const DROPS = 80;
const SEGMENTS = 16;

/** A fan on the floor from the machine towards +z. */
function fan(): BufferGeometry {
  const at: number[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const a = SPRAYER.half * ((2 * i) / SEGMENTS - 1);
    const b = SPRAYER.half * ((2 * (i + 1)) / SEGMENTS - 1);
    at.push(0, 0, 0, Math.sin(a) * SPRAYER.range, 0, Math.cos(a) * SPRAYER.range, Math.sin(b) * SPRAYER.range, 0, Math.cos(b) * SPRAYER.range);
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(at, 3));
}

const state = { uBlow: { value: 0 }, uFill: { value: 0 }, uRun: { value: 0 } };

const floor = new Mesh(
  fan(),
  new ShaderMaterial({
    name: 'hall-spray-cone',
    transparent: true,
    depthWrite: false,
    uniforms: { ...disc, ...state },
    vertexShader: /* glsl */ `
varying vec2 vL, vW;
void main(){
  vL = position.xz;
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uDisc;
uniform float uBlow, uFill, uRun;
varying vec2 vL, vW;
void main(){
  if (length(vW - uDisc.xy) < uDisc.z) discard;
  float d = length(vL), a = atan(vL.x, vL.y);
  float side = (${SPRAYER.half.toFixed(3)} - abs(a)) * d;
  float end = ${SPRAYER.range.toFixed(1)} - d;
  float rim = 1. - smoothstep(.22, .34, min(side, end));
  vec3 red = vec3(.95, .16, .07), yellow = vec3(1., .82, .18), foam = vec3(.86, .97, .95);
  vec3 c;
  float alpha;
  if (uBlow < .5) {
    // Stripes across the way out, so that they are not told by their colour alone.
    float stripe = step(.5, fract((d + abs(a) * d) * .42));
    c = mix(red, yellow, stripe);
    alpha = .26 + .22 * step(d, uFill * ${SPRAYER.range.toFixed(1)});
    c = mix(c, red, rim);
    alpha = mix(alpha, .95, rim);
  } else {
    float wave = .5 + .5 * sin(d * 1.9 - uRun * 14. + sin(a * 17.) * 1.6);
    c = mix(vec3(.45, .8, .82), foam, wave);
    alpha = (.45 + .3 * wave) * smoothstep(.0, 1.2, side);
    c = mix(c, red, rim);
    alpha = mix(alpha, .9, rim);
  }
  gl_FragColor = vec4(c, alpha);
  #include <colorspace_fragment>
}`,
  }),
);
floor.position.y = 0.04;

const lamp = new Mesh(new OctahedronGeometry(0.55), new MeshBasicMaterial({ color: 0xff3b1f }));
lamp.position.y = 3.4;

const drops = new InstancedMesh(new OctahedronGeometry(0.28), new MeshBasicMaterial({ color: 0xdff8f4 }), DROPS);
drops.instanceMatrix.setUsage(DynamicDrawUsage);
drops.frustumCulled = false;

/** In the scene of the hall, at 0, 0, 0. */
export const cone = new Group();
/** Turned to where the blow goes. */
const along = new Group();
along.add(floor, drops);
cone.add(along, lamp);
floor.visible = lamp.visible = drops.visible = false;

const at = new Object3D();

/** `calm` with reduced motion: nothing blinks and nothing flies. */
export function drawSprayer(sprayer: Sprayer, calm: boolean): void {
  const { phase, t } = sprayer;
  floor.visible = phase !== 'rest';
  drops.visible = phase === 'spray';
  lamp.visible = phase === 'spray' || (phase === 'warn' && (calm || t % 0.3 < 0.2));
  if (phase === 'rest') return;
  cone.position.set(sprayer.x, 0, sprayer.z);
  along.rotation.y = sprayer.aim;
  state.uBlow.value = phase === 'spray' ? 1 : 0;
  state.uFill.value = phase === 'warn' ? Math.min(1, t / sprayer.warning) : 1;
  state.uRun.value = calm ? 0 : t;
  lamp.rotation.y = calm ? 0 : t * 6;
  if (phase !== 'spray') return;
  // Each drop flies from the nozzle to the end and starts again.
  for (let i = 0; i < DROPS; i++) {
    const own = (i * 0.618) % 1;
    const far = calm ? (i + 0.5) / DROPS : (own + t * (1.3 + (i % 5) * 0.1)) % 1;
    // The blow needs a moment to get to the end.
    const out = calm ? far : Math.min(far, t * 3.5);
    const a = SPRAYER.half * 0.92 * ((((i * 0.381) % 1) * 2) - 1);
    const d = 1 + out * (SPRAYER.range - 1.5);
    at.position.set(Math.sin(a) * d, 2 * (1 - out) + 0.35 + (i % 3) * 0.2, Math.cos(a) * d);
    at.scale.setScalar(0.5 + out * 1.1);
    at.updateMatrix();
    drops.setMatrixAt(i, at.matrix);
  }
  drops.instanceMatrix.needsUpdate = true;
}
