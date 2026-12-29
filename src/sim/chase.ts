/**
 * The vehicles of the Department in a shared city. Each hole has a file of its own, kept by its page, and
 * pursuers of its own: they only follow the one they were sent for. What they do there is worked out on
 * that page, see crews.ts and cordon.ts.
 *
 * During the big operation there is a site: trucks that stand around the hole that is to be closed. When a
 * friend eats one of them, the operation is held up, and when they are all gone it is over. So the
 * Department sends vans to the friends, to keep them away.
 *
 * When several are highly wanted at once there is one file for all of them, and the big operation is
 * against all of them. Then nobody is kept away. As long as they are close to each other everything
 * comes at them, otherwise the Department has to divide itself.
 */
import type { Eye } from './around';
import type { ArchKey } from './archetypes';
import { mixerScale, sending } from './crews';
import type { Car, Traffic, TrafficEnv } from './traffic';

/** Seconds until the first one comes after a file was opened, and until the next try when there was no place for it. */
const FIRST = 4;
const AGAIN = 0.1;
/** Trucks of a site, and vans for each friend. */
export const SITE = 3;
const GUARDS = 2;
/** Seconds between two of them. */
const NEXT = 1.5;
/** Places that are tried at once: most have no road, or somebody can see it. */
const TRIES = 5;
/** Metres from the rim at which they stop, and more until they follow again. */
const TRUCKS = 12;
const VANS = 9;
const SLACK = 10;
/** Seconds that one tries to get there. */
const TRYING = 40;
/** Mixers for each hole of a joint operation, when they are close to each other and when they are not. */
const TOGETHER = 4;
const DIVIDED = 2;
/** Metres between two rims at which they are close, and at which they no longer are. */
export const NEAR = 40;
export const FAR = 60;
const LOOKS = {
  site: { key: 'truck', tint: 0xf2a03a, riders: 2 },
  guard: { key: 'van', tint: 0xf2703a, riders: 2 },
} as const satisfies Record<string, { key: ArchKey; tint: number; riders: number }>;

interface Sent {
  readonly car: Car;
  readonly eye: Eye;
  readonly what: keyof typeof LOOKS;
  /** Seconds on the way. */
  t: number;
}

export class Chase {
  private readonly waits = new Map<Eye, number>();
  /** How many trucks each site has left. */
  private readonly sites = new Map<Eye, number>();
  private readonly out: Sent[] = [];
  /** Seconds until the next of each kind. */
  private readonly next = { site: 0, guard: 0 };
  /** The holes with one common file. The value is true as soon as the operation has begun there. */
  readonly joint = new Map<Eye, boolean>();
  /** Is everybody of the joint operation close to somebody else of it? */
  close = false;

  constructor(private readonly traffic: Traffic) {}

  update(dt: number, all: readonly TrafficEnv[]): void {
    this.share(all);
    this.mixers(dt, all);
    this.operation(dt, all);
  }

  /** Opens one file for all who are highly wanted at once, and takes out those who are through with it. */
  private share(all: readonly TrafficEnv[]): void {
    const { joint, sites } = this;
    const hot = all.filter((e) => e.eye && e.r > 0 && (e.eye.siege || e.eye.high)).map((e) => e.eye!);
    for (const [e, begun] of joint) {
      if (!hot.includes(e) || (begun && !e.siege)) joint.delete(e);
      else if (e.siege) joint.set(e, true);
    }
    if (hot.length > 1) for (const e of hot) if (!joint.has(e)) joint.set(e, false);
    if (joint.size < 2) {
      // Whoever is left can still be helped.
      for (const e of joint.keys()) if (sites.get(e) === 0) sites.set(e, 1);
      joint.clear();
      this.close = false;
      return;
    }
    const most = this.close ? FAR : NEAR;
    const here = [...joint.keys()];
    this.close = here.every((e) => here.some((o) => o !== e && Math.hypot(o.x - e.x, o.z - e.z) - o.r - e.r < most));
  }

  /** How many mixers this one gets. */
  private mixing(eye: Eye): number {
    const n = eye.wanted ?? 0;
    return n > 0 && this.joint.has(eye) ? (this.close ? TOGETHER : DIVIDED) : n;
  }

  private mixers(dt: number, all: readonly TrafficEnv[]): void {
    const { traffic, waits } = this;
    for (const e of waits.keys()) if (!all.some((o) => o.eye === e)) waits.delete(e);
    for (const c of traffic.cars) {
      // Case closed, or whoever it was after has left the city.
      if (c.active && c.hunter && c.prey && !(all.some((o) => o.eye === c.prey) && c.prey.wanted)) this.dismiss(c);
    }
    for (const env of all) {
      const { eye } = env;
      if (!eye) continue;
      const wanted = env.r > 0 ? this.mixing(eye) : 0;
      const wait = Math.max(0, (waits.get(eye) ?? FIRST) - dt);
      waits.set(eye, wait);
      if (wait > 0 || traffic.cars.filter((c) => c.active && c.hunter && c.prey === eye).length >= wanted) continue;
      const c = traffic.spawn(env, 0.8, true, mixerScale(env.r));
      if (c) c.prey = eye;
      waits.set(eye, c ? sending(wanted) : AGAIN);
    }
  }

  /** This one drives home like everybody else. */
  dismiss(c: Car): void {
    c.hunter = false;
    c.duty = null;
    c.prey = null;
  }

  private operation(dt: number, all: readonly TrafficEnv[]): void {
    const { sites, out } = this;
    const open = all.filter((e) => e.eye && e.r > 0);
    // Alone there is nobody to be kept away, and nobody who could help.
    const shut = open.length > 1 ? open.filter((e) => e.eye!.siege) : [];
    for (const e of sites.keys()) if (!shut.some((s) => s.eye === e)) sites.delete(e);
    for (const s of shut) if (!sites.has(s.eye!)) sites.set(s.eye!, SITE);
    const wanted = (e: TrafficEnv, what: Sent['what']): number => {
      if (what === 'site') return sites.get(e.eye!) ?? 0;
      return !this.joint.has(e.eye!) && shut.some((s) => s !== e) ? GUARDS : 0;
    };
    for (let k = out.length - 1; k >= 0; k--) {
      const s = out[k]!;
      const env = open.find((e) => e.eye === s.eye);
      const mine = s.car.active && s.car.prey === s.eye;
      if (mine && env && wanted(env, s.what) > 0 && this.follow(s, env, dt)) continue;
      if (mine) this.dismiss(s.car);
      out.splice(k, 1);
    }
    for (const what of ['site', 'guard'] as const) {
      this.next[what] -= dt;
      if (this.next[what] > 0) continue;
      this.next[what] = AGAIN;
      const env = open.find((e) => out.filter((o) => o.eye === e.eye && o.what === what).length < wanted(e, what));
      if (env && this.send(env, what)) this.next[what] = NEXT;
    }
  }

  private send(env: TrafficEnv, what: Sent['what']): boolean {
    const duty = { x: env.x, z: env.z, near: env.r + (what === 'site' ? TRUCKS : VANS), there: false };
    for (let k = 0; k < TRIES; k++) {
      const car = this.traffic.spawn(env, 0.7, false, 1, { ...LOOKS[what], duty });
      if (!car) continue;
      car.prey = env.eye!;
      car.top = 13;
      this.out.push({ car, eye: env.eye!, what, t: 0 });
      return true;
    }
    return false;
  }

  /** One step of somebody who was sent. Returns false when there is no way there. */
  private follow(s: Sent, env: TrafficEnv, dt: number): boolean {
    const { duty, obj, turn } = s.car;
    if (!duty) return false;
    duty.x = env.x;
    duty.z = env.z;
    duty.near = env.r + (s.what === 'site' ? TRUCKS : VANS);
    const d = Math.hypot(obj.x - env.x, obj.z - env.z);
    if (duty.there) duty.there = d < duty.near + SLACK;
    else if (d < duty.near + 1.5 && turn < 0) duty.there = true;
    s.t = duty.there ? 0 : s.t + dt;
    return s.t < TRYING;
  }

  /**
   * Somebody has eaten this one. When it belonged to the site of a friend: whom that helps, and how many
   * are left there. With one common file it helps all of them, and all trucks count.
   */
  eaten(c: Car, by: Eye): { of: Eye[]; left: number } | null {
    const s = this.out.find((o) => o.car === c);
    const left = s && this.sites.get(s.eye);
    if (s?.what !== 'site' || s.eye === by || !left) return null;
    this.sites.set(s.eye, left - 1);
    if (!this.joint.has(s.eye)) return { of: [s.eye], left: left - 1 };
    const of = [...this.joint.keys()];
    // Where they have not arrived yet they are still to come.
    return { of, left: of.reduce((n, e) => n + (this.sites.get(e) ?? SITE), 0) };
  }
}
