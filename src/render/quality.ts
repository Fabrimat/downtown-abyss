/** Quality levels and the governor that moves between them by measuring frames. */

import { ZOOM } from '../sim/lens';

export interface QualityLevel {
  name: 'low' | 'medium' | 'high' | 'ultra';
  /** Device pixel ratio cap. */
  pixelRatio: number;
  /** Most pixels in the whole picture, in millions: a very large screen is drawn a little coarser. */
  pixels: number;
  /** Shadow map size, 0 for contact shadows only. */
  shadow: number;
  /** Fraction of people and cars. */
  density: number;
  /** Most people on foot at once. */
  crowd: number;
  /** Pixels per metre from which on people are drawn in detail. */
  detail: number;
  /** Fraction of particles. */
  effects: number;
  /** Long and high things come apart in the hole: most parts at once, and most of one thing. */
  parts: readonly [all: number, each: number];
  /** Small things on the roofs of houses. */
  roofs: boolean;
  /** Waves in several layers on open water. */
  waves: boolean;
  /** 0 the plain light, 1 the rich one of lustre.ts, 2 with everything it has. */
  light: 0 | 1 | 2;
  /** How far out the camera may stand, see ZOOM. More city in the picture is more to draw. */
  zoom: number;
}

export const LEVELS: readonly QualityLevel[] = [
  { name: 'low', pixelRatio: 1, pixels: 2.1, shadow: 0, density: 0.6, crowd: 50, detail: 34, effects: 0.5, parts: [9, 3], roofs: false, waves: false, light: 0, zoom: 1.25 },
  { name: 'medium', pixelRatio: 1.35, pixels: 3.7, shadow: 1024, density: 0.8, crowd: 70, detail: 30, effects: 0.8, parts: [16, 4], roofs: true, waves: false, light: 0, zoom: 1.45 },
  { name: 'high', pixelRatio: 1.75, pixels: 6, shadow: 1536, density: 1, crowd: 90, detail: 27, effects: 1, parts: [28, 6], roofs: true, waves: true, light: 1, zoom: ZOOM.max },
  { name: 'ultra', pixelRatio: 2, pixels: 8.3, shadow: 2048, density: 1, crowd: 90, detail: 24, effects: 1, parts: [36, 7], roofs: true, waves: true, light: 2, zoom: ZOOM.max },
];

/** How the rich light is doing. While it is `coming`, or after it has `failed`, the plain one is drawn. */
export type LightState = 'off' | 'coming' | 'on' | 'failed';

/** Steps down quickly when frames are slow and up reluctantly when there is headroom. */
export class Governor {
  private slow = 0;
  private fast = 0;
  private settle = 2;
  /** Levels that turned out to be too expensive are not tried again. */
  private ceiling: number;

  constructor(
    public level: number,
    max = LEVELS.length - 1,
  ) {
    this.ceiling = max;
  }

  /** Feed the time between two frames in seconds. Returns true when the level changed. */
  sample(dt: number): boolean {
    // Long gaps are tab switches or hiccups, not rendering cost.
    if (dt > 0.25) return false;
    if (this.settle > 0) {
      this.settle -= dt;
      return false;
    }
    if (dt > 1 / 45) {
      this.slow += dt;
      this.fast = 0;
    } else {
      this.slow = Math.max(0, this.slow - dt * 0.7);
      this.fast = dt < 1 / 55 ? this.fast + dt : 0;
    }
    if (this.slow > 1.6 && this.level > 0) {
      this.level--;
      this.ceiling = this.level;
      this.rest();
      return true;
    }
    if (this.fast > 14 && this.level < this.ceiling) {
      this.level++;
      this.rest();
      return true;
    }
    return false;
  }

  /** The card has given up at this level: one lower, and never up again. */
  drop(): void {
    this.level = Math.max(0, this.level - 1);
    this.ceiling = this.level;
    this.rest();
  }

  private rest(): void {
    this.slow = this.fast = 0;
    this.settle = 1.5;
  }
}
