/**
 * The mixers of a shared city. Each hole has a file of its own, kept by its page, and mixers of its own:
 * they only follow the one they were sent for. What they pour is worked out on that page, see crews.ts.
 */
import type { Eye } from './around';
import { mixerScale, sending } from './crews';
import type { Car, Traffic, TrafficEnv } from './traffic';

/** Seconds until the first one comes after a file was opened, and until the next try when there was no place for it. */
const FIRST = 4;
const AGAIN = 0.1;

export class Chase {
  private readonly waits = new Map<Eye, number>();

  constructor(private readonly traffic: Traffic) {}

  update(dt: number, all: readonly TrafficEnv[]): void {
    const { traffic, waits } = this;
    for (const e of waits.keys()) if (!all.some((o) => o.eye === e)) waits.delete(e);
    for (const c of traffic.cars) {
      // Case closed, or whoever it was after has left the city.
      if (c.active && c.prey && !(all.some((o) => o.eye === c.prey) && c.prey.wanted)) this.dismiss(c);
    }
    for (const env of all) {
      const { eye } = env;
      if (!eye) continue;
      const wanted = env.r > 0 ? (eye.wanted ?? 0) : 0;
      const wait = Math.max(0, (waits.get(eye) ?? FIRST) - dt);
      waits.set(eye, wait);
      if (wait > 0 || traffic.cars.filter((c) => c.active && c.prey === eye).length >= wanted) continue;
      const c = traffic.spawn(env, 0.8, true, mixerScale(env.r));
      if (c) c.prey = eye;
      waits.set(eye, c ? sending(wanted) : AGAIN);
    }
  }

  /** This one drives home like everybody else. */
  dismiss(c: Car): void {
    c.hunter = false;
    c.prey = null;
  }
}
