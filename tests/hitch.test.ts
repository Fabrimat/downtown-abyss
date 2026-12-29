/** What a car pulls hangs on its hook and turns around it. */
import { describe, expect, test } from 'vitest';
import { FOLD, chassis, couple, pull, roll, type Hitch, type Pose } from '../src/sim/steering';

const CAR = chassis(4);
const CARAVAN: Hitch = { hook: 2.1, bar: 3.1, axle: 0.57 };

const pose = (): Pose => ({ x: 0, z: 0, fx: 0, fz: 1 });
const angle = (a: Pose, b: Pose): number => Math.atan2(a.fx * b.fz - a.fz * b.fx, a.fx * b.fx + a.fz * b.fz);
/** Metres between the hook of the one in front and the end of the bar behind it. */
const gap = (front: Pose, p: Pose, h: Hitch): number => {
  const d = h.bar - h.axle;
  return Math.hypot(front.x - front.fx * h.hook - p.x - p.fx * d, front.z - front.fz * h.hook - p.z - p.fz * d);
};
/** How far the wheels behind moved to the side in one step. */
const slip = (was: Pose, now: Pose, h: Hitch): number => {
  const dx = now.x - now.fx * h.axle - was.x + was.fx * h.axle;
  const dz = now.z - now.fz * h.axle - was.z + was.fz * h.axle;
  return Math.abs(dx * -(was.fz + now.fz) + dz * (was.fx + now.fx)) / 2;
};

function pair(): { front: Pose; behind: Pose; drive: (metres: number, curve: number, step?: number, look?: () => void) => void } {
  const front = pose();
  const behind = pose();
  couple(behind, front, CARAVAN);
  const drive = (metres: number, curve: number, step = 0.05, look?: () => void): void => {
    for (let k = 0; k < Math.round(Math.abs(metres) / step); k++) {
      roll(front, CAR, step * Math.sign(metres), curve);
      pull(behind, front, CARAVAN);
      look?.();
    }
  };
  return { front, behind, drive };
}

describe('a hitch', () => {
  test('holds, and the wheels behind only roll', () => {
    for (const side of [1, -1]) {
      const { front, behind, drive } = pair();
      let was = { ...behind };
      let bent = 0;
      const look = (): void => {
        expect(gap(front, behind, CARAVAN)).toBeLessThan(1e-9);
        expect(slip(was, behind, CARAVAN)).toBeLessThan(0.002);
        const now = angle(front, behind);
        // It comes and goes little by little.
        expect(Math.abs(now - bent)).toBeLessThan(0.03);
        bent = now;
        was = { ...behind };
      };
      drive(10, 0, 0.05, look);
      expect(bent).toBeCloseTo(0, 6);
      drive(9, side / 7, 0.05, look);
      // In a bend to the right the caravan still points further to the left.
      expect(bent * side).toBeLessThan(-0.3);
      drive(25, 0, 0.05, look);
      expect(Math.abs(bent)).toBeLessThan(0.01);
    }
  });

  test('takes a slightly tighter line than the car', () => {
    const { front, behind, drive } = pair();
    drive(120, 1 / 9);
    // The rear axle of the car goes round in a circle of 9 metres to its right.
    const [x, z] = [front.x - front.fx * CAR.rear - front.fz * 9, front.z - front.fz * CAR.rear + front.fx * 9];
    const r = Math.hypot(behind.x - behind.fx * CARAVAN.axle - x, behind.z - behind.fz * CARAVAN.axle - z);
    expect(r).toBeLessThan(9);
    expect(r).toBeGreaterThan(7.5);
  });

  test('does not depend on how long the steps are', () => {
    const [a, b] = [pair(), pair()];
    for (const p of [a, b]) {
      const step = p === a ? 0.02 : 0.2;
      p.drive(12, 1 / 8, step);
      p.drive(6, 0, step);
    }
    expect(Math.hypot(a.behind.x - b.behind.x, a.behind.z - b.behind.z)).toBeLessThan(0.05);
  });

  test('never folds up, also in reverse with the wheels turned', () => {
    for (const side of [1, -1]) {
      const { front, behind, drive } = pair();
      drive(3, side / 7);
      let most = 0;
      let last = angle(front, behind);
      drive(-15, side / 6, 0.05, () => {
        const now = angle(front, behind);
        most = Math.max(most, Math.abs(now));
        expect(Math.abs(now - last)).toBeLessThan(0.06);
        last = now;
        expect(gap(front, behind, CARAVAN)).toBeLessThan(1e-9);
      });
      expect(most).toBeLessThan(FOLD + 1e-6);
    }
  });

  test('nothing turns while nobody drives', () => {
    const { front, behind, drive } = pair();
    drive(8, 1 / 8);
    const was = { ...behind };
    for (let k = 0; k < 100; k++) pull(behind, front, CARAVAN);
    expect(Math.hypot(behind.x - was.x, behind.z - was.z)).toBeLessThan(1e-9);
  });
});
