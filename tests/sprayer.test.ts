/** The sprayer before the anteroom: it warns, it sprays where it has said, and who looks gets away. */
import { describe, expect, it } from 'vitest';
import { tuning, type Source } from '../src/sim/difficulty';
import { FOUNDRY, type Interior } from '../src/sim/inside/layout';
import { INSIDE, SPRAYER } from '../src/sim/inside/numbers';
import { Room, type RoomEvent, type Visitor } from '../src/sim/inside/room';

const floor = FOUNDRY.floors[0]!;
const post = floor.things.findIndex((t) => t.kind === 'sprayer');
const machine = floor.things[post]!;
const DT = 1 / 30;
/** A hall with nothing in it but the machine, so that no hole grows by the way. */
const BARE: Interior = { ...FOUNDRY, floors: [{ ...floor, vault: null, things: [machine] }] };

function visit(r: number, x: number, z: number, interior = BARE): { room: Room; me: Visitor; hits: number[] } {
  const room = new Room(interior, 1);
  const me = Object.assign(room.admit(), { r, x, z });
  return { room, me, hits: [] };
}

/** A step, with the hole held to the width it was given. */
function step(v: ReturnType<typeof visit>, level: Source['tuning'] = tuning.normal): void {
  v.room.update(DT, [v.me], level, (e: RoomEvent, thing) => {
    if (e === 'hit') v.hits.push(thing);
  });
}

function until(v: ReturnType<typeof visit>, phase: string, level: Source['tuning'] = tuning.normal): number {
  let n = 0;
  while (v.room.sprayer.phase !== phase) {
    step(v, level);
    if (++n > 600) throw new Error(`no ${phase}`);
  }
  return n * DT;
}

describe('the sprayer', () => {
  it('warns in full before the first hit, on every level', () => {
    for (const level of Object.values(tuning)) {
      const v = visit(3, machine.x + 2, machine.z + 10);
      until(v, 'warn', level);
      let warned = 0;
      while (v.me.hurt === 0) {
        step(v, level);
        warned += DT;
        expect(warned).toBeLessThan(5);
      }
      expect(warned).toBeGreaterThanOrEqual(SPRAYER.warn * level.warning);
      expect(v.room.sprayer.yaw).toBeCloseTo(v.room.sprayer.aim, 6);
    }
    expect(SPRAYER.warn * tuning.calm.warning).toBeGreaterThan(SPRAYER.warn * tuning.merciless.warning);
  });

  it('does no harm without its full warning, also to who sits on it or rushes at it', () => {
    for (const level of Object.values(tuning)) {
      for (const rush of [false, true]) {
        // A hall that has been visited for a while, so that the machine rests between blows as usual.
        const v = visit(3, machine.x, machine.z + (rush ? 18 : 1));
        if (rush) Object.assign(v.me, { iz: -1, vz: -INSIDE.speed });
        let warned = 0;
        let cone: number | null = null;
        for (let k = 0; k < 30 * 20; k++) {
          const before = v.me.hurt;
          // Over and over onto it.
          v.me.iz = v.me.z > machine.z + 1 ? -1 : 0;
          step(v, level);
          const s = v.room.sprayer;
          if (s.phase === 'warn') warned += DT;
          if (v.me.hurt > before) expect(warned).toBeGreaterThanOrEqual(SPRAYER.warn * level.warning - DT);
          if (s.phase === 'rest') [warned, cone] = [0, null];
          else {
            cone ??= s.aim;
            expect(s.aim).toBe(cone);
          }
          v.room.gone[0] = 0;
        }
        expect(v.me.hurt).toBeGreaterThan(0);
      }
    }
  });

  it('is felt by a hole of every width that stands still, more on a harder level', () => {
    for (const r of [INSIDE.r, 3, INSIDE.most]) {
      const lost = [tuning.calm, tuning.normal, tuning.merciless].map((level) => {
        const v = visit(r, machine.x + 4, machine.z + 9);
        until(v, 'spray', level);
        until(v, 'rest', level);
        expect(v.hits).toEqual([0]);
        expect(v.me.hurt).toBeCloseTo(SPRAYER.spray, 1);
        return r - v.me.r;
      });
      expect(lost[1]!, `${r}`).toBeGreaterThan(Math.min(r * 0.25, r - INSIDE.least - 1e-6));
      expect(lost[0]!).toBeLessThanOrEqual(lost[1]!);
      expect(lost[2]!).toBeGreaterThanOrEqual(lost[1]!);
    }
  });

  it('can be got away from by who looks, at every width and level, from near and far', () => {
    for (const level of Object.values(tuning)) {
      for (const r of [INSIDE.r, 3, INSIDE.most]) {
        for (const d of [5, 9, 14]) {
          // So near that the hole is on the machine: that is the duel, not a blow from afar.
          if (d - 0.9 < r) continue;
          const v = visit(r, machine.x, machine.z + d);
          until(v, 'warn', level);
          // Half a second to see it, then off to one side.
          for (let t = 0; v.room.sprayer.phase !== 'rest'; t += DT) {
            v.me.ix = t < 0.45 ? 0 : 1;
            step(v, level);
          }
          expect(v.me.hurt, `${level.force} ${r} ${d}`).toBe(0);
        }
      }
    }
  });

  it('catches who carries on without looking', () => {
    for (const r of [INSIDE.r, INSIDE.most]) {
      for (const [ix, iz] of [[1, 0], [-1, 0], [0, -1]] as const) {
        // Going straight past it, not over it: a wide hole would have it in its belly.
        const v = visit(r, machine.x - 12 * ix + (ix ? 0 : 8), machine.z + 14);
        Object.assign(v.me, { ix, iz, vx: ix * INSIDE.speed, vz: iz * INSIDE.speed });
        until(v, 'warn');
        for (let k = 0; k < 200 && v.room.sprayer.phase !== 'rest'; k++) step(v);
        expect(v.me.hurt, `${r} ${ix} ${iz}`).toBeGreaterThan(0);
      }
    }
  });

  it('does not turn while it sprays, and leaves alone who is behind it or beside the cone', () => {
    const v = visit(3, machine.x, machine.z + 9);
    until(v, 'spray');
    const { aim } = v.room.sprayer;
    for (const [x, z] of [[0, -5], [12, 4], [-12, 4], [0, SPRAYER.range + 3]] as const) {
      Object.assign(v.me, { x: machine.x + x, z: machine.z + z, vx: 0, vz: 0 });
      expect(v.room.sprayer.covers(v.me), `${x} ${z}`).toBe(false);
    }
    step(v);
    expect(v.room.sprayer.yaw).toBe(aim);
    expect(v.me.hurt).toBe(0);
  });

  it('rests between blows, and hits once per blow', () => {
    const v = visit(3, machine.x, machine.z + 9);
    until(v, 'spray');
    until(v, 'rest');
    expect(until(v, 'warn')).toBeGreaterThanOrEqual(SPRAYER.rest - DT);
    until(v, 'spray');
    until(v, 'rest');
    expect(v.hits).toEqual([0, 0]);
  });

  it('never narrows below the least width', () => {
    const v = visit(INSIDE.most, machine.x, machine.z + 9);
    for (let k = 0; k < 30 * 90; k++) {
      step(v, tuning.merciless);
      expect(v.me.r).toBeGreaterThanOrEqual(INSIDE.least);
    }
    expect(v.me.r).toBeLessThan(INSIDE.r);
  });

  it('can be eaten, counts, and then does nothing more, also after coming back', () => {
    const v = visit(INSIDE.r, machine.x, machine.z, FOUNDRY);
    for (let k = 0; k < 90 && !v.room.gone[post]; k++) step(v);
    expect(v.room.gone[post]).toBe(1);
    expect(v.room.share).toBeGreaterThan(0);
    const again = new Room(FOUNDRY, 1, v.room.freeze());
    expect(again.gone[post]).toBe(1);
    for (const room of [v.room, again]) {
      const me = Object.assign(room.admit(), { x: machine.x, z: machine.z + 8 });
      for (let k = 0; k < 300; k++) room.update(DT, [me], tuning.normal, () => {});
      expect(room.sprayer.phase).toBe('rest');
      expect(me.hurt).toBe(0);
    }
  });
});
