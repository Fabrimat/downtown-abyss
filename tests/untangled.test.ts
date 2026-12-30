/** After an accident those who ran into each other do not stay inside each other. TELL=1 prints what is left. */
import { describe, expect, test } from 'vitest';
import { depth } from '../src/sim/boxes';
import { Game } from '../src/sim/game';
import type { Car } from '../src/sim/traffic';

const DT = 1 / 30;
/** Seconds after the blow in which they come to rest. */
const REST = 1.5;

/** How far a car or what it pulls is inside another car or what that pulls. */
function inside(c: Car, o: Car): number {
  let d = depth(c.box, o.box);
  if (o.tow) d = Math.max(d, depth(c.box, o.tow.box));
  if (c.tow) d = Math.max(d, depth(c.tow.box, o.box));
  if (c.tow && o.tow) d = Math.max(d, depth(c.tow.box, o.tow.box));
  return d;
}

describe('after an accident', () => {
  test('the cars stand beside each other', { timeout: 300_000 }, () => {
    const left: { d: number; note: string }[] = [];
    let blows = 0;
    let leap = 0;
    let swung = 0;
    for (const seed of [1, 7, 21]) {
      const game = new Game({ seed, mode: 'sated' });
      game.range = 90;
      game.prepare();
      const since = new Map<Car, number>();
      const was = new Map<Car, [number, number, number]>();
      const seen = new Set<string>();
      for (let t = 0; t < 150; t += DT) {
        game.attention = 0;
        game.mass = 0;
        // Nobody looks at a junction any more.
        for (const c of game.traffic.cars) if (c.active && c.crash <= 0 && c.turn < 0 && !c.visit) c.blind = c.spared <= 0;
        game.update(DT, 0, 0);
        const { cars } = game.traffic;
        for (const c of cars) {
          if (!c.active || c.crash <= 0) {
            since.delete(c);
            was.delete(c);
            continue;
          }
          if (!since.has(c)) blows++;
          since.set(c, (since.get(c) ?? 0) + DT);
          const w = was.get(c);
          if (w) leap = Math.max(leap, Math.hypot(c.obj.x - w[0], c.obj.z - w[1]));
          // The blow turns it, and another one may do so again. Rolling does not.
          if (w && c.tangled < 1.1) swung = Math.max(swung, Math.abs(Math.sin(c.yaw - w[2])));
          was.set(c, [c.obj.x, c.obj.z, c.yaw]);
        }
        for (const [c, a] of since) {
          const n = cars.indexOf(c);
          for (const [o, b] of since) {
            const m = cars.indexOf(o);
            if (n >= m || Math.min(a, b) < REST) continue;
            const key = `${n} ${m} ${Math.floor(t / 20)}`;
            const d = inside(c, o);
            if (d < 0.01 || seen.has(key)) continue;
            seen.add(key);
            left.push({ d, note: `${seed} second ${t.toFixed(1)} ${d.toFixed(2)} m: ${[c, o].map((k) => `${k.obj.arch.key}${k.tow ? ' with a caravan' : ''} turn ${k.turn.toFixed(1)}/${k.turnLen.toFixed(1)} s ${k.s.toFixed(1)}/${k.line.length.toFixed(0)}${k.inside ? ' inside' : ''}${k.swing > 0 ? ' swing' : ''}`).join(' | ')}` });
          }
        }
      }
    }
    left.sort((a, b) => b.d - a.d);
    const note = `${blows} cars, ${left.length} pairs left, moved at most ${leap.toFixed(3)} m a step\n${left.map((k) => k.note).join('\n')}`;
    if (process.env['TELL']) console.log(note);
    // Enough of them to say something.
    expect(blows).toBeGreaterThan(15);
    expect(left.length ? left[0]!.d : 0, note).toBeLessThan(0.1);
    // They roll there, nobody is put somewhere else.
    expect(leap, note).toBeLessThan(0.08);
    expect(swung, note).toBeLessThan(1e-6);
  });
});
