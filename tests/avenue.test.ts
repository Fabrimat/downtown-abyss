/** Viale San Martino south of Viale Europa in Messina: an old avenue for cars under tall trees, with one track of the tram on either side. */
import { describe, expect, test } from 'vitest';
import { Lens, ZOOM } from '../src/sim/lens';
import { motorLane } from '../src/sim/plan/profile';
import { RealPlan } from '../src/sim/plan/real';
import { railed, trackAt } from '../src/sim/plan/tracks';
import { everything, messina, parts } from './cities';

const plan = new RealPlan(messina, 7, false, parts());
const { net } = everything(plan);
const avenue = net.lines.filter((l) => l.profile === 'boulevard');
/** Where the rails end, at the end of the map. */
const end = avenue.flatMap((l) => [l.a, l.b]).reduce((a, b) => (b.z > a.z ? b : a));

describe('Viale San Martino south of Viale Europa', () => {
  test('has the cars in the middle and a track on either side, on to the end of the map', () => {
    expect(avenue.reduce((sum, l) => sum + l.length, 0)).toBeGreaterThan(195);
    expect(avenue.every((l) => !l.foot && railed(l) && trackAt(l) === 9 && motorLane(l, 0).at < 2)).toBe(true);
  });

  // The trams turn back at the end of the map, and their switch lies within 45 m of it.
  test('ends where nobody can see a tram turn back from the border', () => {
    const fence = plan.fence!;
    const land = plan.land();
    let south = -Infinity;
    for (let k = 0; k < fence.pts.length / 2; k++) {
      const h = { x: fence.pts[k * 2]!, z: fence.pts[k * 2 + 1]!, r: 22, vx: 0, vz: 0 };
      if (Math.hypot(h.x - end.x, h.z - end.z) > 500) continue;
      fence.hold(h);
      for (const aspect of [0.46, 2.17, 1.78]) {
        const lens = new Lens(land);
        lens.wish = ZOOM.max;
        lens.cut(h);
        lens.follow(h, 0, aspect);
        const tanY = Math.tan((lens.fov * Math.PI) / 360);
        const [sin, cos] = [Math.sin(lens.pitch), Math.cos(lens.pitch)];
        // The lower edge of the picture is its southern one.
        const t = (lens.y - land.surface(h.x, h.z)) / (sin + tanY * cos);
        const z = lens.z + (tanY * sin - cos) * t;
        const wide = tanY * aspect * t;
        if (Math.abs(lens.x - end.x) < wide + 60) south = Math.max(south, z);
      }
    }
    expect(south).toBeGreaterThan(-Infinity);
    expect(south).toBeLessThan(end.z - 45);
  });
});
