/** Inside the cork foundry, without the game or a picture: what can be eaten, what opens, what is kept. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { clamp } from '../src/core/math';
import { tuning } from '../src/sim/difficulty';
import { FOUNDRY, HIGH, INTERIORS, SMALL, WALLS, type Interior, type Thing } from '../src/sim/inside/layout';
import { INSIDE, THINGS } from '../src/sim/inside/numbers';
import { DOORWAYS, edges, within } from '../src/sim/inside/plan';
import { HUG, Room, type RoomEvent, type Visitor } from '../src/sim/inside/room';

const floor = FOUNDRY.floors[0]!;
const things = floor.things;
const DT = 1 / 30;
const vault = floor.vault!;

function half(t: Thing): [number, number] {
  const { a, b } = THINGS[t.kind];
  return t.turn ? [b, a] : [a, b];
}
const away = (t: Thing, x: number, z: number): number => {
  const [a, b] = half(t);
  return Math.hypot(Math.max(0, Math.abs(x - t.x) - a), Math.max(0, Math.abs(z - t.z) - b));
};
const inVault = (t: Thing): boolean => t.x > vault.x0 && t.x < vault.x1 && t.z > vault.z0 && t.z < vault.z1;
const weightOf = (list: readonly Thing[]): number => list.reduce((n, t) => n + THINGS[t.kind].w, 0);

function step(room: Room, me: Visitor, told: [RoomEvent, number][] = []): void {
  room.update(DT, [me], tuning.normal, (e, thing) => told.push([e, thing]));
}

/** Holds the hole over a thing until it is gone. */
function eat(room: Room, me: Visitor, i: number, told: [RoomEvent, number][] = []): void {
  for (let k = 0; k < 600 && !room.gone[i]; k++) {
    // The last small ones have moved.
    me.x = room.xs[i]!;
    me.z = room.zs[i]!;
    me.vx = me.vz = 0;
    step(room, me, told);
  }
}

describe('the hall', () => {
  test('is the one of the corkworks', () => {
    expect(INTERIORS.corkworks).toBe(FOUNDRY);
  });

  test('nothing overlaps, and nothing stands on the start or the door', () => {
    things.forEach((a, i) => {
      const [aw, ad] = half(a);
      expect(Math.abs(a.x) + aw).toBeLessThanOrEqual(floor.w / 2);
      expect(Math.abs(a.z) + ad).toBeLessThanOrEqual(floor.d / 2);
      expect(away(a, floor.start.x, floor.start.z)).toBeGreaterThan(INSIDE.r);
      expect(away(a, floor.door!.x, floor.door!.z)).toBeGreaterThan(2 * INSIDE.r);
      for (const b of things.slice(i + 1)) {
        const [bw, bd] = half(b);
        expect(Math.abs(a.x - b.x) < aw + bw - 0.01 && Math.abs(a.z - b.z) < ad + bd - 0.01).toBe(false);
      }
    });
  });

  test('every thing can be reached by the smallest hole and by the widest', () => {
    for (const r of [INSIDE.least, INSIDE.r, INSIDE.most]) {
      things.forEach((t) => {
        const x = clamp(t.x, -floor.w / 2 + r * HUG, floor.w / 2 - r * HUG);
        const z = clamp(t.z, -floor.d / 2 + r * HUG, floor.d / 2 - r * HUG);
        expect(away(t, x, z), `${t.kind} ${t.x} ${t.z}`).toBeLessThan(r * 0.93);
      });
    }
  });

  test('every thing counts, and can be eaten once the office is open', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    const order = things.map((_, i) => i).sort((a, b) => Number(inVault(things[a]!)) - Number(inVault(things[b]!)));
    let share = 0;
    for (const i of order) {
      // Some go together with a neighbour.
      if (room.gone[i]) continue;
      eat(room, me, i);
      expect(room.gone[i], `${things[i]!.kind} ${things[i]!.x} ${things[i]!.z}`).toBe(1);
      expect(room.share).toBeGreaterThan(share);
      share = room.share;
    }
    expect(room.share).toBe(1);
    expect(me.eaten).toBe(weightOf(things));
  });

  test('without the boss office it weighs more than sixty percent', () => {
    expect(weightOf(things.filter((t) => !inVault(t))) / weightOf(things)).toBeGreaterThan(INSIDE.open);
  });
});

describe('the building', () => {
  const total = weightOf(things);
  const areas = floor.areas!;
  const inArea = (a: (typeof areas)[number]): Thing[] => things.filter((t) => within(a.outline, t.x, t.z));

  test('is about 165 by 120 metres, with many areas that all have their things', () => {
    expect([floor.w, floor.d]).toEqual([166, 120]);
    expect(areas.length).toBeGreaterThanOrEqual(15);
    for (const a of areas) expect(inArea(a).length, a.id).toBeGreaterThan(20);
    expect(things.length).toBeGreaterThan(1500);
    // The reader of a kept run takes 512 hex digits and no more.
    expect(things.length).toBeLessThanOrEqual(2048);
  });

  test('is not won in one room: no area weighs a sixth, and sixty percent takes six', () => {
    const shares = areas.map((a) => weightOf(inArea(a)) / total).sort((a, b) => b - a);
    expect(shares[0]).toBeLessThan(1 / 6);
    expect(shares.slice(0, 5).reduce((n, v) => n + v, 0)).toBeLessThan(INSIDE.open);
  });

  test('has a main way from the door to the boss, clear of all that is large but for what its places are built around', () => {
    const way = floor.way!;
    expect(way[0]).toEqual([floor.door!.x, floor.door!.z]);
    expect(way.at(-1)).toEqual([0, vault.z1]);
    const marks = new Set(['sprayer', 'giant', 'greatcork']);
    const met = new Set<string>();
    for (let i = 0; i + 1 < way.length; i++) {
      const [[ax, az], [bx, bz]] = [way[i]!, way[i + 1]!];
      for (let k = 0; k <= 60; k++) {
        for (const t of things) {
          // The box of a slanted partition is wider than the partition itself.
          const least = WALLS.has(t.kind) ? 2.5 : 3;
          if (SMALL.has(t.kind) || inVault(t) || away(t, ax + ((bx - ax) * k) / 60, az + ((bz - az) * k) / 60) >= least) continue;
          if (marks.has(t.kind)) met.add(t.kind);
          else expect.fail(`${t.kind} ${t.x} ${t.z}`);
        }
      }
    }
    expect(met).toEqual(marks);
  });

  test('begins with small food, enough for the hole to have grown after ten seconds', () => {
    const near = things.filter((t) => SMALL.has(t.kind) && Math.hypot(t.x - floor.start.x, t.z - floor.start.z) < 13);
    expect(near.length).toBeGreaterThan(20);
  });

  test('has nothing close behind a high wall, where it could not be seen', () => {
    const high = things.filter((t) => HIGH.has(t.kind));
    expect(high.length).toBeGreaterThan(80);
    for (const wall of high) {
      for (const t of things) {
        if (WALLS.has(t.kind) || t.kind === 'jamb') continue;
        const [a, b] = half(t);
        const [c, d] = half(wall);
        const beside = Math.abs(t.x - wall.x) >= a + c;
        const gap = wall.z - d - (t.z + b);
        expect(beside || t.z > wall.z || gap >= 1.2, `${t.kind} ${t.x} ${t.z}`).toBe(true);
      }
    }
  });

  test('closes every area with partitions that are open only at their doorways', () => {
    const walls = things.filter((t) => WALLS.has(t.kind) || t.kind === 'jamb');
    const all = edges(areas.map((a) => a.outline), floor.w, floor.d, ({ a, b }) => a[1] === b[1] && (a[1] === vault.z1 || (a[1] === -18 && a[0] === -7)));
    let doorways = 0;
    const holes: string[] = [];
    for (const { a, b } of all) {
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Every quarter of a metre: is a partition near, and if not, is it a doorway?
      for (let m = 0.7; m < long - 0.7; m += 0.25) {
        const [x, z] = [a[0] + ((b[0] - a[0]) * m) / long, a[1] + ((b[1] - a[1]) * m) / long];
        const closed = walls.some((t) => away(t, x, z) < 0.5);
        const doorway = DOORWAYS.some(([p, q, w]) => Math.hypot(p - x, q - z) < w / 2);
        if (doorway) doorways++;
        else if (!closed) holes.push(`${x.toFixed(1)} ${z.toFixed(1)}`);
      }
    }
    expect(holes).toEqual([]);
    expect(doorways * 0.25).toBeGreaterThan(DOORWAYS.length * 5);
    // And the doorways are free of partitions.
    for (const [x, z, w] of DOORWAYS) for (const t of walls) expect(away(t, x, z), `${x} ${z}`).toBeGreaterThan(w / 2 - 1);
  });

  test('has no long rows of the same thing, but for racks, belts and walls', () => {
    const rows = new Set(['rack', 'shelf', 'belt', 'jamb', ...WALLS]);
    for (const t of things) {
      if (rows.has(t.kind)) continue;
      const same = things.filter((o) => o.kind === t.kind);
      for (const o of same) {
        const [dx, dz] = [o.x - t.x, o.z - t.z];
        if (o === t || Math.hypot(dx, dz) > 5) continue;
        const next = (k: number): boolean => same.some((q) => Math.abs(q.x - t.x - k * dx) < 0.01 && Math.abs(q.z - t.z - k * dz) < 0.01);
        expect(next(2) && next(3) && next(4), `${t.kind} ${t.x} ${t.z}`).toBe(false);
      }
    }
  });

  test('keeps room for more sprayers and has one', () => {
    expect(things.filter((t) => t.kind === 'sprayer')).toHaveLength(1);
    expect(floor.posts!.length + 1).toBeGreaterThanOrEqual(4);
    expect(floor.posts!.length + 1).toBeLessThanOrEqual(6);
    for (const post of floor.posts!) for (const t of things) expect(away(t, post.x, post.z)).toBeGreaterThanOrEqual(1.5);
  });
});

describe('the boss office', () => {
  test('opens at sixty percent and not at 59.9', () => {
    const crates: Thing[] = Array.from({ length: 1000 }, (_, k) => ({ kind: 'crate', x: -1794 + 12 * (k % 300), z: -20 + 12 * Math.floor(k / 300), turn: 0 }));
    const long: Interior = { id: 'foundry', layout: 1, floors: [{ ...floor, w: 3700, vault: null, things: crates }] };
    const bits = new Uint8Array(125);
    for (let i = 0; i < 598; i++) bits[i >> 3]! |= 1 << (i & 7);
    const gone = Array.from(bits, (b) => b.toString(16).padStart(2, '0')).join('');
    const room = new Room(long, 1, { at: 1, v: 1, gone, weak: false });
    const me = room.admit();
    const told: [RoomEvent, number][] = [];
    eat(room, me, 598, told);
    expect(room.share).toBeCloseTo(0.599);
    expect(room.open).toBe(false);
    eat(room, me, 599, told);
    expect(room.open).toBe(true);
    eat(room, me, 600, told);
    expect(told.filter(([e]) => e === 'open')).toHaveLength(1);
  });

  test('cannot be entered before it opens', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    const cabinet = things.findIndex((t) => t.kind === 'cabinet');
    for (const [fx, fz, ix, iz] of [[0, -35, 0, -1], [-24, -52, 1, 0], [24, -52, -1, 0], [-24, -36, 1, -1], [24, -58, -1, 0]] as const) {
      me.x = fx;
      me.z = fz;
      me.vx = me.vz = 0;
      me.ix = ix;
      me.iz = iz;
      for (let k = 0; k < 150; k++) {
        step(room, me);
        expect(me.x > vault.x0 && me.x < vault.x1 && me.z < vault.z1).toBe(false);
      }
    }
    expect(room.gone[cabinet]).toBe(0);
    expect(room.held[cabinet]).toBe(0);
  });

  test('a hole slides along its wall', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    me.x = -5;
    me.z = vault.z1 + 3;
    me.ix = 0.7;
    me.iz = -0.7;
    for (let k = 0; k < 30; k++) step(room, me);
    expect(me.x).toBeGreaterThan(-1);
    expect(me.z).toBeCloseTo(vault.z1 + me.r, 1);
  });

  test('eating the boss weakens the building, once', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    const told: [RoomEvent, number][] = [];
    const boss = things.findIndex((t) => t.kind === 'boss');
    for (let i = 0; i < things.length && !room.open; i++) if (!inVault(things[i]!)) eat(room, me, i, told);
    expect(room.weak).toBe(false);
    eat(room, me, boss, told);
    expect(room.weak).toBe(true);
    for (let k = 0; k < 30; k++) step(room, me, told);
    expect(told.filter(([e]) => e === 'weak')).toEqual([['weak', boss]]);
  });
});

describe('eating', () => {
  const furnace = things.findIndex((t) => t.kind === 'furnace');

  test('a heavy thing takes a while, and a larger hole less of it', () => {
    for (const r of [INSIDE.r, INSIDE.most]) {
      const room = new Room(FOUNDRY, 1);
      const me = room.admit();
      const t = things[furnace]!;
      let time = 0;
      while (!room.gone[furnace]) {
        Object.assign(me, { x: t.x, z: t.z, r });
        step(room, me);
        time += DT;
      }
      expect(time).toBeCloseTo((THINGS.furnace.hold * INSIDE.r) / r, 1);
    }
  });

  test('what has been started is forgotten at the same rate', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    const t = things[furnace]!;
    for (let k = 0; k < 30; k++) {
      Object.assign(me, { x: t.x, z: t.z });
      step(room, me);
    }
    expect(room.held[furnace]).toBeCloseTo(1);
    Object.assign(me, floor.start);
    for (let k = 0; k < 15; k++) step(room, me);
    expect(room.held[furnace]).toBeCloseTo(0.5);
    for (let k = 0; k < 30; k++) step(room, me);
    expect(room.held[furnace]).toBe(0);
  });

  test('the hole stays between its smallest and its largest', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    expect(me.r).toBe(INSIDE.r);
    me.r = 0.2;
    step(room, me);
    expect(me.r).toBe(INSIDE.least);
    for (let k = 0; k < 30; k++) step(room, me);
    expect(me.r).toBeCloseTo(INSIDE.least + INSIDE.heal);
    for (let i = 0; i < things.length; i++) {
      if (inVault(things[i]!)) continue;
      eat(room, me, i);
      expect(me.r).toBeLessThanOrEqual(INSIDE.most);
    }
    for (let k = 0; k < 900; k++) step(room, me);
    expect(me.r).toBeGreaterThan(INSIDE.r);
    expect(me.r).toBeLessThanOrEqual(INSIDE.most);
  });

  test('the walls hold, and the door lets out on touching it', () => {
    const room = new Room(FOUNDRY, 1);
    const me = room.admit();
    me.x = 10;
    me.iz = 1;
    for (let k = 0; k < 90; k++) step(room, me);
    expect(me.z).toBe(floor.d / 2 - me.r * HUG);
    expect(me.out).toBe(false);
    me.ix = -1;
    for (let k = 0; k < 90 && !me.out; k++) step(room, me);
    expect(me.out).toBe(true);
    expect(Math.abs(me.x - floor.door!.x)).toBeLessThan(floor.door!.half);
  });
});

describe('keeping', () => {
  function some(): Room {
    const room = new Room(FOUNDRY, 42);
    const me = room.admit();
    for (const i of [0, 7, 8, 55]) eat(room, me, i);
    return room;
  }

  test('frozen and read back the same things are gone', () => {
    const room = some();
    const kept = JSON.parse(JSON.stringify(room.freeze()));
    const back = new Room(FOUNDRY, kept.at, kept);
    expect(Array.from(back.gone)).toEqual(Array.from(room.gone));
    expect(back.share).toBe(room.share);
    expect(back.freeze()).toEqual(room.freeze());
    expect(kept.gone).toHaveLength(2 * Math.ceil(things.length / 8));
  });

  test('another layout keeps only that it was weakened', () => {
    const kept = { ...some().freeze(), v: FOUNDRY.layout + 1, weak: true };
    const back = new Room(FOUNDRY, kept.at, kept);
    expect(back.share).toBe(0);
    expect(back.gone.some((g) => g === 1)).toBe(false);
    expect(back.weak).toBe(true);
    expect(back.freeze().v).toBe(FOUNDRY.layout);
  });

  test('nonsense in the bits is nothing gone', () => {
    const back = new Room(FOUNDRY, 1, { at: 1, v: 1, gone: 'zz', weak: false });
    expect(back.share).toBe(0);
  });
});

/**
 * Goes for the nearest thing, the heavier ones first among equals, and for everything in turn. It aims without fault
 * and knows where all of it is, so a person is slower.
 */
function visit(): { sixty: number; time: number; weak: boolean; dry: number } {
  const room = new Room(FOUNDRY, 1);
  const me = room.admit();
  let target = -1;
  let sixty = 0;
  let last = 0;
  let dry = 0;
  while (room.share < 0.9999 && room.time < 600) {
    if (target < 0 || room.gone[target]) {
      let best = Infinity;
      things.forEach((t, i) => {
        if (room.gone[i] || (!room.open && inVault(t))) return;
        const { w, hold } = THINGS[t.kind];
        const d = (Math.hypot(room.xs[i]! - me.x, room.zs[i]! - me.z) / INSIDE.speed + hold) / w ** 0.25;
        if (d < best) {
          best = d;
          target = i;
        }
      });
    }
    const [dx, dz] = [room.xs[target]! - me.x, room.zs[target]! - me.z];
    const d = Math.hypot(dx, dz) || 1;
    me.ix = dx / d;
    me.iz = dz / d;
    room.update(DT, [me], tuning.normal, () => {
      if (room.share < 0.9) dry = Math.max(dry, room.time - last);
      last = room.time;
    });
    if (!sixty && room.share >= INSIDE.open) sixty = room.time;
  }
  return { sixty, time: room.time, weak: room.weak, dry };
}

test('a greedy visitor takes some hundred seconds for sixty percent, and twice that for everything', () => {
  const v = visit();
  console.log(`sixty ${v.sixty.toFixed(0)} s, all ${v.time.toFixed(0)} s, longest without anything ${v.dry.toFixed(1)} s`);
  expect(v.weak).toBe(true);
  expect(v.sixty).toBeGreaterThan(75);
  expect(v.sixty).toBeLessThan(135);
  expect(v.time).toBeGreaterThan(150);
  expect(v.time).toBeLessThan(260);
  expect(v.dry).toBeLessThan(6);
});

test('the room knows nothing of the game, the picture or the page', () => {
  const dir = new URL('../src/sim/inside/', import.meta.url);
  for (const file of readdirSync(dir)) {
    if (file === 'insides.ts') continue;
    const code = readFileSync(new URL(file, dir), 'utf8');
    expect(code).not.toMatch(/from '(three|\.\.\/game|\.\.\/world)'|\b(document|window)\./);
  }
});
