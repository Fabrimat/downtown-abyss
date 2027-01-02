/**
 * The warm light of the open office, out of its door and around the desk, and what whirls up when the desk is
 * eaten: papers, pens and stamps. One draw each, and nothing drawn while there is nothing to show.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  ShaderMaterial,
} from 'three';
import type { Floor } from '../../sim/inside/layout';
import type { Room } from '../../sim/inside/room';
import { disc } from './hole';

/** Seconds the whirl lasts. */
const WHIRL = 1.7;
/** Seconds the light flares as the door opens. */
const FLARE = 1.5;
const PIECES = 60;

/** Papers, pens, stamps: size and colour. */
const SORTS = [
  { x: 0.9, y: 0.04, z: 1.15, tint: 0xfff8e6 },
  { x: 0.14, y: 0.14, z: 1.3, tint: 0x2f62ad },
  { x: 0.55, y: 0.7, z: 0.55, tint: 0xd9453c },
] as const;

/** Floor and wall pieces of the light. `uv.y` runs from where it is bright to where it fades. */
function light(door: number, desk: { x: number; z: number }): BufferGeometry {
  const position: number[] = [];
  const fade: number[] = [];
  /** Four corners, the first two bright, the last two dark. */
  const sheet = (c: readonly (readonly [number, number, number])[]): void => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      position.push(...c[k]!);
      fade.push(k < 2 ? 0 : 1);
    }
  };
  // Out of the door across the floor, and up in the doorway.
  sheet([[-2.9, 0.05, door], [2.9, 0.05, door], [6.5, 0.05, door + 11], [-6.5, 0.05, door + 11]]);
  sheet([[-2.9, 0.05, door], [2.9, 0.05, door], [4, 5, door - 0.5], [-4, 5, door - 0.5]]);
  const { x, z } = desk;
  // A pool around the desk and a column of light over it.
  const round = 16;
  for (let k = 0; k < round; k++) {
    const [a, b] = [(k / round) * Math.PI * 2, ((k + 1) / round) * Math.PI * 2];
    const at = (r: number, angle: number, y: number): [number, number, number] => [x + Math.cos(angle) * r, y, z + Math.sin(angle) * r];
    sheet([at(0.2, a, 0.06), at(0.2, b, 0.06), at(5.5, b, 0.06), at(5.5, a, 0.06)]);
    sheet([at(2.4, a, 0.1), at(2.4, b, 0.1), at(3.2, b, 7), at(3.2, a, 7)]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('aFade', new BufferAttribute(new Float32Array(fade), 1));
  return g;
}

export class Prize {
  readonly group = new Group();
  private readonly glow: Mesh | null = null;
  private readonly whirl: InstancedMesh;
  private readonly uStrength = { value: 0 };
  private readonly at = new Object3D();
  private readonly desk: { x: number; z: number };
  private flare = FLARE;
  private age = WHIRL;
  private clock = 0;
  private open = false;
  private weak = false;

  constructor(floor: Floor) {
    const desk = floor.things.find((t) => t.kind === 'boss');
    this.desk = { x: desk?.x ?? 0, z: desk?.z ?? 0 };
    if (desk && floor.vault) {
      const material = new ShaderMaterial({
        name: 'hall-prize',
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
        uniforms: { ...disc, uStrength: this.uStrength },
        vertexShader: /* glsl */ `
attribute float aFade;
varying float vFade;
varying vec3 vW;
void main(){
  vFade = aFade;
  vec4 w = modelMatrix * vec4(position, 1.);
  vW = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
        fragmentShader: /* glsl */ `
uniform vec3 uDisc;
uniform float uStrength;
varying float vFade;
varying vec3 vW;
void main(){
  if (vW.y < .5 && length(vW.xz - uDisc.xy) < uDisc.z) discard;
  float a = (1. - vFade) * uStrength;
  gl_FragColor = vec4(1., .6, .16, a * .38);
  #include <colorspace_fragment>
}`,
      });
      this.glow = new Mesh(light(floor.vault.z1, this.desk), material);
      this.glow.name = 'hall-prize';
      this.glow.frustumCulled = false;
      this.group.add(this.glow);
    }
    this.whirl = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertMaterial(), PIECES);
    this.whirl.name = 'hall-whirl';
    this.whirl.frustumCulled = false;
    const tint = new Color();
    for (let i = 0; i < PIECES; i++) this.whirl.setColorAt(i, tint.set(SORTS[i % SORTS.length]!.tint));
    this.group.add(this.whirl);
    this.whirl.visible = false;
    if (this.glow) this.glow.visible = false;
  }

  /** A room as it is when it is first seen: no moment is played again. */
  meet(room: Room): void {
    this.open = room.open;
    this.weak = room.weak;
    this.flare = FLARE;
    this.age = WHIRL;
    this.whirl.visible = false;
  }

  update(room: Room, dt: number, calm: boolean): void {
    this.clock += dt;
    if (room.open && !this.open) this.flare = 0;
    if (room.weak && !this.weak && !calm) this.age = 0;
    this.open = room.open;
    this.weak = room.weak;
    this.flare = Math.min(FLARE, this.flare + dt);
    if (this.glow) {
      this.glow.visible = room.open && !room.weak;
      const pulse = calm ? 0.75 : 0.65 + 0.25 * Math.sin(this.clock * 3);
      this.uStrength.value = pulse + (calm ? 0 : 1 - this.flare / FLARE);
    }
    this.spin(dt);
  }

  private spin(dt: number): void {
    this.age = Math.min(WHIRL, this.age + dt);
    this.whirl.visible = this.age < WHIRL;
    if (!this.whirl.visible) return;
    const t = this.age;
    const { x, z } = this.desk;
    for (let i = 0; i < PIECES; i++) {
      const sort = SORTS[i % SORTS.length]!;
      // Spread evenly, and the same every time.
      const a = i * 2.39996;
      const k = (i * 0.618) % 1;
      const out = 0.8 + t * (2.5 + k * 5);
      const turn = a + t * (6 - k * 2);
      const y = Math.max(0.1, 1 + t * (7 + k * 8) - t * t * (6 + k * 3));
      const size = Math.min(1, (WHIRL - t) * 3);
      this.at.position.set(x + Math.cos(turn) * out, y, z + Math.sin(turn) * out);
      this.at.rotation.set(t * (4 + k * 6) + a, a, t * 5 * (1 - k));
      this.at.scale.set(sort.x * size, sort.y * size, sort.z * size);
      this.at.updateMatrix();
      this.whirl.setMatrixAt(i, this.at.matrix);
    }
    this.whirl.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.glow, this.whirl]) {
      if (!mesh) continue;
      mesh.geometry.dispose();
      (mesh.material as ShaderMaterial).dispose();
    }
  }
}
