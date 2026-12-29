/**
 * Everything about the rich light that costs time and can be done without, in one place: how much of
 * it a level gets, and what the player may switch off. The settings only have to change `Extras`.
 */

/** How much of the rich light there is at a level. */
export interface Splendour {
  /** Most pixels of the city. Beyond that the picture is enlarged a little, which nobody sees at that size. */
  pixels: number;
  /** Looks into the shadow map for one soft edge. */
  taps: number;
  /** Looks around for one dark corner. */
  corners: number;
  /** Water and puddles show the town, not only the sky. */
  mirror: boolean;
  /** How far the picture behind the title is blurred in front of the hole and behind it, as a share of its height. Never in a run. */
  blur: number;
  /** Share of all drops of rain. */
  rain: number;
}

/** By `light` of a level, see LEVELS. */
export const SPLENDOUR: Readonly<Record<1 | 2, Splendour>> = {
  1: { pixels: 3.4e6, taps: 10, corners: 8, mirror: false, blur: 0, rain: 0.6 },
  2: { pixels: 5.2e6, taps: 12, corners: 10, mirror: true, blur: 0.007, rain: 1 },
};

/** What can be switched off by itself. A level that does not have something does not get it here either. */
export interface Extras {
  /** Darker corners, where walls meet the ground. */
  corners: boolean;
  /** Lamps, windows and headlights glow. */
  glow: boolean;
  /** Boats and houses in the water. */
  mirror: boolean;
  /** Showers. */
  rain: boolean;
  /** Most pictures per second, against heat and an empty battery. 0 is as many as the screen shows. */
  pictures: number;
}

export const EXTRAS = { corners: true, glow: true, mirror: true, rain: true, pictures: 0 } as const satisfies Extras;

/** The limits that make sense: whole parts of what screens show. */
export const LIMITS = [0, 60, 40, 30] as const;

/** Milliseconds by which a screen may be off. */
const EARLY = 2.5;

/** Leaves out pictures of the screen, so that no more than `most` are drawn in a second. */
export class Pace {
  private next = 0;
  /** When it was asked before, and the longest wait between two times since the last picture. */
  private seen = 0;
  private long = 0;
  /** The same for the picture that is due now. */
  private took = 0;

  /** Is it time for a picture? `now` in milliseconds, asked once for every picture of the screen. */
  due(now: number, most: number): boolean {
    this.long = Math.max(this.long, now - this.seen);
    this.seen = now;
    const beat = 1000 / most;
    // Screens are not exact to the millisecond. A little early is better than one picture of the screen late.
    if (most > 0 && now < this.next - EARLY && this.next - now <= beat) return false;
    // After a stop it does not hurry to catch up.
    if (most > 0) this.next = Math.abs(now - this.next) > beat ? now + beat : this.next + beat;
    this.took = this.long;
    this.long = 0;
    return true;
  }

  /**
   * Seconds for whoever judges how fast the device is, instead of the `dt` between two pictures. The pictures that
   * were left out say nothing about it, but the screen waits while one is made: only if it waited for longer than
   * the limit asks for, the device is slow.
   */
  strain(dt: number, most: number): number {
    if (most <= 0) return dt;
    return this.took <= 1000 / most + EARLY ? Math.min(dt, 1 / 60) : this.took / 1000;
  }
}
