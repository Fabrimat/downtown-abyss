/** Keeps real shadows still while the light follows the hole. */
import { ShaderChunk, Vector3 } from 'three';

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
