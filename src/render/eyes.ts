/**
 * The two eyes of the hole. White, pupil, light spot and lids are painted on one domed surface, so
 * that nothing can stick out of a lid that is closed, and no two faces fight for the same place.
 */
import { BufferAttribute, Color, Mesh, ShaderMaterial, SphereGeometry, Vector2 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { damp, smoothstep } from '../core/math';
import { LID, wallUniforms, type LookColours } from './materials';

/** From the middle between the eyes to the middle of one, and how large it is. The hole is 1. */
const APART = 0.27;
const SIZE = 0.2;

const DOWN = 0.08;
const HOLD = 0.05;
const UP = 0.18;
/** How often it closes twice, and the short look in between. */
const TWICE = 0.16;
const BETWEEN = 0.09;
/** With reduced motion it never closes twice, and rests this many times longer. */
const CALM = 2.5;

/** Seconds to open again from closed when something happens in the middle of a blink. */
const STARTLED = 0.06;

/** When the lids go down and up again. Never while something is going on. */
export class Blink {
  /** 0 open, 1 closed. */
  shut = 0;
  private wait = 2;
  private t = -1;
  private again = false;
  /** Reduced motion. */
  calm = false;

  constructor(private readonly random: () => number = Math.random) {}

  update(dt: number, busy: boolean): void {
    if (this.t < 0) {
      this.wait -= dt;
      if (this.wait > 0) return;
      if (busy) {
        this.wait = 0.4;
        this.again = false;
        return;
      }
      this.t = 0;
      if (!this.again) this.again = this.random() < TWICE && !this.calm;
      else this.again = false;
    }
    if (busy) {
      this.again = false;
      this.shut = Math.max(0, this.shut - dt / STARTLED);
      if (this.shut === 0) {
        this.t = -1;
        this.wait = 0.4;
      }
      return;
    }
    this.t += dt;
    if (this.t >= DOWN + HOLD + UP) {
      this.t = -1;
      this.shut = 0;
      this.wait = this.again ? BETWEEN : (1.6 + this.random() * 3.6) * (this.calm ? CALM : 1);
    } else this.shut = this.t < DOWN ? smoothstep(0, DOWN, this.t) : 1 - smoothstep(DOWN + HOLD, DOWN + HOLD + UP, this.t);
  }
}

/** What shows in the eyes. */
export interface Mood {
  hungry: boolean;
  hurt: boolean;
  /** Something is going on that nobody should miss. */
  busy: boolean;
  /** 1 right after a gulp. */
  gape: number;
  /** Where they look, -1 to 1, to the right and down. */
  x: number;
  z: number;
}

export class Eyes extends Mesh<SphereGeometry, ShaderMaterial> {
  readonly blink = new Blink();
  /** How far the lids hang by themselves, and how much lower they are on the outside. */
  private droop = 0;
  private slant = 0;

  constructor() {
    super(eyeGeometry(), eyeMaterial());
  }

  /** `own` has the layers of our hole, which the walls share. A friend has another cover. */
  setLook(look: LookColours, own = true): void {
    const u = this.material.uniforms;
    if (!own) {
      u['uStrata'] = { value: look.strata.map((c) => new Color(c)) };
      u['uGlow'] = { value: new Color(look.glow) };
    }
    (u['uWhite']!.value as Color).set(look.eyes);
  }

  update(dt: number, mood: Mood): void {
    this.blink.update(dt, mood.busy || mood.hurt || mood.gape > 0);
    this.droop += ((mood.hurt ? 0.78 : mood.hungry && mood.gape <= 0 ? 0.36 : 0) - this.droop) * damp(mood.hurt ? 22 : 9, dt);
    this.slant += ((mood.hurt ? -0.22 : mood.hungry ? 0.26 : 0) - this.slant) * damp(9, dt);
    const u = this.material.uniforms;
    u['uShut']!.value = this.droop + (1 - this.droop) * this.blink.shut;
    u['uSlant']!.value = this.slant;
    u['uPupil']!.value = 0.475 * (1 + mood.gape * 0.35);
    (u['uLook']!.value as Vector2).set(mood.x * 0.42, -mood.z * 0.38);
  }
}

/** A hole with a face: where it is on its way to, and how large it is. */
export interface Faced {
  vx: number;
  vz: number;
  r: number;
}

/** What is known about it besides that. */
export type Feels = Partial<Pick<Mood, 'hungry' | 'hurt' | 'busy'>>;

/** The eyes of one hole, in the place that they have in every hole. They look where it goes. */
export class Face {
  readonly eyes = new Eyes();
  /** 1 right after a gulp. */
  gape = 0;
  private x = 0;
  private z = 0;
  /** Filled anew in every frame. */
  private readonly mood: Mood = { hungry: false, hurt: false, busy: false, gape: 0, x: 0, z: 0 };

  /** `glance` is a direction that is more interesting, and `tilt` that of the camera. The place is seen from the middle of the hole. */
  update(dt: number, clock: number, h: Faced, tilt: number, feels: Feels = {}, glance: { x: number; z: number } | null = null): void {
    this.gape = Math.max(0, this.gape - dt * 1.4);
    const speed = Math.hypot(h.vx, h.vz);
    const lx = glance ? glance.x : speed > 0.5 ? h.vx / (speed + 2) : Math.sin(clock * 0.6) * 0.5;
    const lz = glance ? glance.z : speed > 0.5 ? h.vz / (speed + 2) : Math.sin(clock * 0.43) * 0.4;
    this.x += (lx - this.x) * damp(7, dt);
    this.z += (lz - this.z) * damp(7, dt);
    const { eyes, mood } = this;
    eyes.scale.setScalar(h.r * (0.9 + this.gape * 0.22));
    eyes.position.set(this.x * h.r * 0.12, -h.r * 0.95, -h.r * 0.42 + this.z * h.r * 0.1);
    eyes.rotation.x = tilt * 0.92;
    mood.hungry = feels.hungry ?? false;
    mood.hurt = feels.hurt ?? false;
    mood.busy = feels.busy ?? false;
    mood.gape = this.gape;
    mood.x = this.x;
    mood.z = this.z;
    eyes.update(dt, mood);
  }
}

function eyeGeometry(): SphereGeometry {
  const both = [-1, 1].map((side) => {
    const g = new SphereGeometry(SIZE, 24, 16).scale(1, 1, 0.5).translate(side * APART, 0, 0);
    g.setAttribute('aSide', new BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(side), 1));
    return g;
  });
  return mergeGeometries(both) as SphereGeometry;
}

function eyeMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    name: 'eyes',
    uniforms: {
      uStrata: wallUniforms.uStrata,
      uGlow: wallUniforms.uGlow,
      uWhite: { value: new Color(0xfff3c4) },
      uInk: { value: new Color(0x140d22) },
      uLook: { value: new Vector2() },
      uPupil: { value: 0.475 },
      uShut: { value: 0 },
      uSlant: { value: 0 },
    },
    vertexShader: /* glsl */ `
attribute float aSide;
varying vec2 vP;
varying float vSide;
void main(){
  vSide = aSide;
  vP = vec2(position.x - aSide * ${APART}, position.y) / ${SIZE};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`,
    fragmentShader: /* glsl */ `
uniform vec3 uStrata[5];
uniform vec3 uGlow, uWhite, uInk;
uniform vec2 uLook;
uniform float uPupil, uShut, uSlant;
varying vec2 vP;
varying float vSide;
void main(){
  float w = max(fwidth(vP.y), .004);
  float out1 = vP.x * vSide;
  float round1 = sqrt(max(0., 1. - out1 * out1));
  // Both lids hang on the corners of the eye, and meet in a line that is curved like a smile.
  float lean = uSlant * out1 * (1. - uShut * uShut);
  float upper = mix(1.12, -.36, uShut) * round1 - lean;
  float lower = mix(-1.12, -.36, uShut) * round1;

  vec3 c = uWhite;
  // The lid throws a little shade on the white.
  c *= mix(1., .72, smoothstep(.3, .0, upper - vP.y) * smoothstep(.02, .2, uShut));
  c = mix(c, uInk, smoothstep(uPupil + w, uPupil - w, length(vP - uLook)));
  c = mix(c, vec3(1.), smoothstep(.15 + w, .15 - w, length(vP - uLook - vec2(.15, .23))));

  vec3 skin = ${LID} * mix(.72, 1.22, smoothstep(-1., .9, vP.y));
  // Closed lids lie a little over each other, so that nothing shines through where they meet.
  float lap = w * uShut;
  float over = max(smoothstep(upper - lap - w, upper - lap + w, vP.y), smoothstep(lower + lap + w, lower + lap - w, vP.y));
  c = mix(c, skin, over);
  float line = mix(.0, .075, smoothstep(.05, .5, uShut));
  c = mix(c, uInk, smoothstep(line + w, line - w, abs(vP.y - upper)) * smoothstep(.05, .2, uShut));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
}`,
  });
}
