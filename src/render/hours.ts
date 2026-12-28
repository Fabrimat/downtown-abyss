/** What the rich light makes of the time of day. */
import { smoothstep } from '../core/math';

/** How golden the light is: 1 at dawn and at dusk, 0 around noon and in the night. `phase` is the `dayPhase` of the game. */
export function golden(phase: number): number {
  const dawn = Math.max(1 - smoothstep(0, 0.13, phase), smoothstep(0.96, 1, phase));
  const dusk = smoothstep(0.36, 0.5, phase) * (1 - smoothstep(0.55, 0.66, phase));
  return Math.max(dawn, dusk);
}
