/**
 * The floor of the hall and the hole in it. The floor leaves out the disc of the hole, below it hangs the shaft in
 * the layers of the city's abyss, and in it the same eyes. Everything flat on the floor is painted by its shader,
 * so that nothing lies over the hole.
 */
import { BackSide, CircleGeometry, Color, CylinderGeometry, Group, Mesh, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4 } from 'three';
import { damp } from '../../core/math';
import type { Floor } from '../../sim/inside/layout';
import type { Visitor } from '../../sim/inside/room';
import { Eyes, type Mood } from '../eyes';
import { wallUniforms } from '../materials';

const DEPTH = 2.3;

/** Middle and width of the hole, shared by all that leaves it free. */
export const disc = { uDisc: { value: new Vector3(0, 0, 1) } };

/** Rows of the belts that the floor can mark. */
const ROWS = 4;

const lit = (hex: number): { value: Color } => ({ value: new Color(hex) });

function floorMaterial(floor: Floor): ShaderMaterial {
  const rows = [...new Set(floor.things.filter((t) => t.kind === 'belt').map((t) => t.z))];
  const { door, vault } = floor;
  return new ShaderMaterial({
    name: 'hall-floor',
    uniforms: {
      ...disc,
      uGlow: wallUniforms.uGlow,
      uRows: { value: Array.from({ length: ROWS }, (_, i) => rows[i] ?? 1e4) },
      uDoor: { value: new Vector3(door?.x ?? 1e4, door?.z ?? 1e4, door?.half ?? 0) },
      uVault: { value: vault ? new Vector4(vault.x0, vault.z0, vault.x1, vault.z1) : new Vector4(1e4, 1e4, 1e4, 1e4) },
      uHalf: { value: new Vector2(floor.w / 2, floor.d / 2) },
      uStone: lit(0xa7a196),
      uJoint: lit(0x918b82),
      uLane: lit(0x857f7a),
      uYellow: lit(0xf0b63c),
      uNavy: lit(0x3b4a6b),
      uRug: lit(0x56607f),
    },
    vertexShader: /* glsl */ `
varying vec2 vP;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.);
  vP = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uDisc, uDoor, uGlow;
uniform float uRows[${ROWS}];
uniform vec4 uVault;
uniform vec2 uHalf;
uniform vec3 uStone, uJoint, uLane, uYellow, uNavy, uRug;
varying vec2 vP;
float within(vec2 p, vec2 half_, float w){ vec2 e = smoothstep(half_ + w, half_ - w, abs(p)); return e.x * e.y; }
void main(){
  float away = length(vP - uDisc.xy);
  if (away < uDisc.z) discard;
  float w = max(fwidth(vP.x), fwidth(vP.y));
  vec3 c = uStone;
  vec2 t = abs(fract(vP / 4.) - .5) * 4.;
  c = mix(c, uJoint, smoothstep(1.95 - w, 1.95 + w, max(t.x, t.y)));
  // The ways along the belts, with their yellow edges.
  for (int i = 0; i < ${ROWS}; i++) {
    float d = abs(vP.y - uRows[i]);
    float along = smoothstep(26.3 + w, 26.3 - w, abs(vP.x));
    c = mix(c, uLane, smoothstep(1.3 + w, 1.3 - w, d) * along);
    c = mix(c, uYellow, smoothstep(.11 + w, .11 - w, abs(d - 1.3)) * along * .85);
  }
  // The carpet of the office.
  vec2 mid = (uVault.xy + uVault.zw) * .5, size = (uVault.zw - uVault.xy) * .5;
  c = mix(c, uRug, within(vP - mid, size, w));
  c = mix(c, uYellow, within(vP - mid, size - .5, w) - within(vP - mid, size - .75, w));
  // The way out: a lit mat with stripes and an arrow, so that it is not told by its colour alone.
  vec2 m = vP - vec2(uDoor.x, uDoor.y - 2.);
  float mat = within(m, vec2(uDoor.z, 2.), w);
  float stripe = step(.5, fract((m.x + m.y) * .9));
  vec3 lamp = mix(uYellow, uNavy, stripe * step(uDoor.z - .55, abs(m.x)));
  lamp = mix(lamp, vec3(1.), .25);
  float head = step(.1, m.y) * step(abs(m.x), (1.6 - m.y) * .95) * step(m.y, 1.6);
  float shaft = within(m - vec2(0., -.65), vec2(.38, .85), w);
  lamp = mix(lamp, uNavy, max(head, shaft));
  c = mix(c, lamp, mat);
  // Darker towards the walls, and around the hole a lip with the glow from below.
  vec2 edge = uHalf - abs(vP);
  c *= mix(1., .84 + .16 * smoothstep(0., 2.5, min(edge.x, edge.y)), 1. - mat);
  float out_ = away - uDisc.z;
  c = mix(c, uNavy * .25, smoothstep(.55, .0, out_) * .75);
  c = mix(c, uGlow, smoothstep(.16 + w, .16 - w, out_));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  });
}

function shaftMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'hall-shaft',
    side: BackSide,
    uniforms: { uStrata: wallUniforms.uStrata, uGlow: wallUniforms.uGlow },
    vertexShader: /* glsl */ `
varying vec3 vL;
void main(){
  vL = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uStrata[5];
uniform vec3 uGlow;
varying vec3 vL;
void main(){
  float a = atan(vL.z, vL.x);
  float depth = -vL.y;
  float wob = depth + .045 * sin(a * 3. + 1.) + .03 * sin(a * 7.);
  float s = .013;
  vec3 c = uStrata[0];
  c = mix(c, uStrata[1], smoothstep(.085 - s, .085 + s, wob));
  c = mix(c, uStrata[2], smoothstep(.24 - s, .24 + s, wob));
  c = mix(c, uStrata[3], smoothstep(.44 - s, .44 + s, wob));
  c = mix(c, uStrata[4], smoothstep(.68 - s, .68 + s, wob));
  float band = fract(wob * 11.);
  c *= .84 + .24 * smoothstep(.0, .35, band) - .16 * smoothstep(.8, 1., band);
  float dark = pow(1. - clamp(depth, 0., 1.), 1.35);
  c *= mix(.62 + .38 * sin(a + 2.6), 1., .3) * (dark * 1.05 + .05);
  float deep = smoothstep(.25, 1., depth);
  c += uGlow * deep * deep * .45;
  if (depth > .985) c = uStrata[4] * .25 + uGlow * .4;
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  });
}

export class Hole {
  readonly floor: Mesh;
  /** The shaft and the eyes, at the hole. */
  readonly group = new Group();
  private readonly shaft = new Group();
  private readonly eyes = new Eyes();
  private readonly mood: Mood = { hungry: false, hurt: false, busy: false, gape: 0, x: 0, z: 0 };
  private hurt = 0;
  private clock = 0;

  constructor(floor: Floor) {
    this.floor = new Mesh(new PlaneGeometry(floor.w, floor.d).rotateX(-Math.PI / 2), floorMaterial(floor));
    const mat = shaftMaterial();
    const wall = new CylinderGeometry(1, 0.88, 1, 40, 1, true).translate(0, -0.5, 0).scale(1, DEPTH, 1);
    const bottom = new CircleGeometry(0.9, 24).rotateX(Math.PI / 2).translate(0, -DEPTH, 0);
    // The bottom is told by its height, so it may be a shade lower than the shader reads.
    for (const geometry of [wall, bottom]) {
      const at = geometry.getAttribute('position');
      for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) / DEPTH);
      this.shaft.add(new Mesh(geometry, mat));
    }
    this.group.add(this.shaft, this.eyes);
  }

  /** `gape` is 1 right after something went down. */
  update(dt: number, me: Visitor, calm: boolean, gape: number): void {
    this.clock += dt;
    disc.uDisc.value.set(me.x, me.z, me.r);
    this.group.position.set(me.x, 0, me.z);
    this.shaft.scale.set(me.r, me.r * DEPTH, me.r);
    const speed = Math.hypot(me.vx, me.vz);
    const lx = speed > 0.5 ? me.vx / (speed + 2) : Math.sin(this.clock * 0.6) * 0.5;
    const lz = speed > 0.5 ? me.vz / (speed + 2) : Math.sin(this.clock * 0.43) * 0.4;
    const follow = damp(7, dt);
    this.mood.x += (lx - this.mood.x) * follow;
    this.mood.z += (lz - this.mood.z) * follow;
    const size = me.r * (0.9 + gape * 0.22);
    this.eyes.scale.setScalar(size);
    this.eyes.position.set(this.mood.x * me.r * 0.12, -me.r * 0.95, -me.r * 0.42 + this.mood.z * me.r * 0.1);
    this.eyes.rotation.x = -1.012 * 0.92;
    this.mood.hurt = me.hurt > this.hurt;
    this.hurt = me.hurt;
    this.mood.gape = gape;
    this.eyes.blink.calm = calm;
    this.eyes.update(dt, this.mood);
  }
}
