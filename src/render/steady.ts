/** Keeps real shadows still while the light follows the hole. */
import { DirectionalLight, ShaderChunk, Vector3 } from 'three';

const UP = new Vector3(0, 1, 0);

/**
 * Where the light looks. It moves in whole texels of the shadow map, along the axes of the map and
 * not of the world: any other step moves every edge in the picture by a part of a texel, and walls
 * that hardly see the sun flicker all over.
 */
export class Steady {
  /** Kept in world coordinates, so a new origin of the scene does not move it. */
  private readonly at = new Vector3();
  private readonly right = new Vector3();
  private readonly top = new Vector3();
  private readonly way = new Vector3();
  private texel = 0;

  /** The place next to (x, y, z) to look at. `sun` points at the light, `texel` is in metres. */
  follow(x: number, y: number, z: number, sun: Vector3, texel: number): Vector3 {
    const { at, right, top, way } = this;
    way.set(x, y, z).sub(at);
    if (texel !== this.texel || way.lengthSq() > 1e6) {
      this.texel = texel;
      return at.set(x, y, z);
    }
    // The axes that three.js gives the camera of the light.
    right.crossVectors(UP, sun).normalize();
    top.crossVectors(sun, right);
    const a = Math.round(way.dot(right) / texel) * texel;
    const b = Math.round(way.dot(top) / texel) * texel;
    // Its depth has no texels, but the hole must stay in the middle of it.
    const c = way.dot(sun);
    return at.addScaledVector(right, a).addScaledVector(top, b).addScaledVector(sun, c);
  }
}

/**
 * The shadow filter of three.js turns its samples by a noise that is fixed to the screen. Every
 * pixel that is only half in the shadow then changes with every step of the camera. Here all of them
 * are turned the same way.
 */
const NOISY = 'interleavedGradientNoise( gl_FragCoord.xy ) * PI2';
export function calmShadows(): void {
  ShaderChunk.shadowmap_pars_fragment = ShaderChunk.shadowmap_pars_fragment.replaceAll(NOISY, '.6');
}

/** The sun and the moon, with everything that keeps their shadows still. */
export class Sunlight extends DirectionalLight {
  private readonly steady = new Steady();
  private size = 1;

  constructor() {
    super(0xffffff, 2);
    calmShadows();
  }

  /** Texels along each side of the shadow map. */
  resolve(size: number): void {
    if (size === this.size) return;
    this.size = size;
    this.shadow.mapSize.set(size, size);
    this.forget();
  }

  /** Frees the shadow map. The next picture makes a new one. */
  forget(): void {
    this.shadow.map?.dispose();
    this.shadow.map = null;
  }

  /**
   * Shines from `way` on everything within `reach` of (x, y, z), a place in the city. `origin` is
   * where the scene has its zero.
   */
  shine(way: Vector3, x: number, y: number, z: number, reach: number, origin: { x: number; z: number }): void {
    const { shadow, target } = this;
    const c = shadow.camera;
    if (this.castShadow && Math.abs(c.right - reach) > reach * 0.04) {
      c.left = -reach;
      c.right = reach;
      c.top = reach;
      c.bottom = -reach;
      c.near = 1;
      c.far = reach * 4;
      c.updateProjectionMatrix();
    }
    const texel = (c.right * 2) / this.size;
    // The filter reaches nearly two texels to the side. A wall that hardly sees the sun would shade itself with less.
    shadow.normalBias = texel * 1.7;
    // Another 1.2 texels, as a part of the depth of the map.
    shadow.bias = -0.6 / this.size;
    const at = this.steady.follow(x, y, z, way, texel);
    target.position.set(at.x - origin.x, at.y, at.z - origin.z);
    this.position.copy(target.position).addScaledVector(way, reach * 2);
  }
}
