/** The end of a hall: nobody hunts for the last scraps. And the echo, which is taken apart once. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '../src/audio/sound';
import { tuning } from '../src/sim/difficulty';
import { FOUNDRY, type Interior, type Thing } from '../src/sim/inside/layout';
import { INSIDE } from '../src/sim/inside/numbers';
import { Room, type RoomEvent } from '../src/sim/inside/room';

const DT = 1 / 30;

/** A hundred crates in a row far apart, so the share is their number. */
const things: Thing[] = Array.from({ length: 100 }, (_, i) => ({ kind: 'crate', x: -75 + (i % 25) * 6, z: -30 + Math.floor(i / 25) * 20, turn: 0 }));
const HALL: Interior = { ...FOUNDRY, floors: [{ ...FOUNDRY.floors[0]!, vault: null, things }] };

/** With the first `gone` eaten, and a hole `away` metres before the last crate. */
function visit(gone: number, away: number): { room: Room; heard: RoomEvent[]; run: (seconds: number) => void } {
  const before = new Room(HALL, 1);
  before.gone.fill(1, 0, gone);
  const room = new Room(HALL, 1, before.freeze());
  const last = things[99]!;
  const me = Object.assign(room.admit(), { x: last.x, z: last.z + away });
  const heard: RoomEvent[] = [];
  const run = (seconds: number): void => {
    for (let k = 0; k < Math.round(seconds / DT); k++) room.update(DT, [me], tuning.normal, (e) => void heard.push(e));
  };
  return { room, heard, run };
}

describe('the last scraps', () => {
  it('slide to a hole that is near, from 90 percent on', () => {
    const early = visit(89, 6);
    early.run(3);
    expect(early.room.gone[99]).toBe(0);
    const late = visit(90, 6);
    late.run(3);
    expect(late.room.gone[99]).toBe(1);
  });

  it('do not come from across the hall', () => {
    const v = visit(90, INSIDE.reach + 6);
    v.run(3);
    expect(v.room.gone[99]).toBe(0);
    expect(v.room.zs[99]).toBe(things[99]!.z);
  });

  it('above 97 percent all count as eaten, once', () => {
    const at = visit(97, 30);
    at.run(1);
    expect(at.room.share).toBeCloseTo(0.97);
    const above = visit(98, 30);
    above.run(1);
    expect(above.room.share).toBe(1);
    expect(above.heard).toEqual(['all']);
    expect(above.room.swept).toBe(2 * INSIDE.points);
  });
});

describe('the echo of a hall', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is cut off once, however often one pauses', () => {
    vi.useFakeTimers();
    const route = (): { connect: () => void; disconnect: ReturnType<typeof vi.fn> } => ({ connect: () => {}, disconnect: vi.fn() });
    const effects = route();
    const back = route();
    const sound = new Sound();
    Object.assign(sound, {
      ctx: { currentTime: 0 },
      bus: { effects, back },
      echo: { send: {}, hall: {}, wet: { gain: { setTargetAtTime: () => {} } } },
    });
    const reverb = (on: boolean): void => (sound as unknown as { reverb(on: boolean): void }).reverb(on);
    for (const on of [true, false, true, false]) {
      reverb(on);
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(2000);
    expect(effects.disconnect).toHaveBeenCalledTimes(1);
    expect(back.disconnect).toHaveBeenCalledTimes(1);
  });
});
