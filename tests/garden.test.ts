/** A city garden: what it has goes down into the hole, and it is cheap enough to draw on a phone. */
import { describe, expect, test } from 'vitest';
import { buildModel } from '../src/render/geometry';
import { CityStage } from '../src/render/stage';
import { ARCH, type ArchKey } from '../src/sim/archetypes';
import { State } from '../src/sim/world';
import { DT, empty } from './places';

const KINDS: ArchKey[] = ['parkrail', 'parkgate', 'longplanter', 'noticeboard', 'camerapole', 'rodcluster', 'bust', 'rockgrotto', 'papyrus', 'turtle', 'goldfish', 'pigeon', 'aquarium', 'aviary', 'playtower2', 'playslide', 'kidride', 'triplelamp', 'banyan', 'greatfig', 'columnpine', 'podocarp'];

describe('what a garden has', () => {
  test('goes down into a hole that is large enough, also when only its edge is over the rim', { timeout: 120_000 }, () => {
    const game = empty({ r: 1, mode: 'sated' });
    const { world, hole, bodies } = game;
    for (const c of world.chunks.values()) for (const o of [...c.objs]) if (o) world.destroy(o);
    for (const o of [...world.strays]) world.destroy(o);
    for (const key of KINDS) {
      const { need, w } = ARCH[key];
      for (const beside of [0, 1]) {
        const r = need * 1.1;
        const o = world.spawn(ARCH[key], hole.x + beside * (r * 0.5 + w / 2), hole.z, 0, 1, 1, 1, 0xffffff, State.Still);
        world.abandon(o);
        const from = { x: hole.x, z: hole.z };
        for (let t = 0; t < 16 && (t < DT || bodies.count > 0); t += DT) {
          hole.r = r;
          hole.vx = hole.vz = 0;
          // Something wide and low may wait on the rim: then the hole goes on to it, as whoever plays does.
          const body = t > 8 ? bodies.list.find((b) => b.active) : undefined;
          if (body) [hole.x, hole.z] = [body.px, body.pz];
          (game as unknown as { capture(): void }).capture();
          bodies.step(DT, hole, 1);
        }
        [hole.x, hole.z] = [from.x, from.z];
        expect([o.state, bodies.count], `${key}, ${beside ? 'beside' : 'in the middle'}`).toEqual([State.Gone, 0]);
      }
    }
  });

  test('its small and thin things cast no shadow of their own, the rest does', () => {
    const stage = new CityStage();
    stage.flush(1, true);
    const casts = (key: ArchKey): boolean => stage.pools[ARCH[key].id]!.mesh.castShadow;
    for (const key of ['parkrail', 'parkgate', 'aviary', 'rodcluster', 'longplanter', 'noticeboard', 'camerapole', 'bust', 'papyrus', 'turtle', 'goldfish', 'pigeon', 'playslide', 'flowers', 'bloom'] as const) expect(casts(key), key).toBe(false);
    for (const key of ['rockgrotto', 'aquarium', 'banyan', 'ficus', 'bush', 'triplelamp', 'lamp'] as const) expect(casts(key), key).toBe(true);
  });

  test('a length of its railing, of which there are a hundred, has few triangles', () => {
    expect(buildModel('parkrail').triangles).toBeLessThan(140);
  });
});
