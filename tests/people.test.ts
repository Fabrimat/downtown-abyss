/** The figures: feet that stay where they stand, clothes that differ, tables that fit. */
import { describe, expect, test } from 'vitest';
import { Motion } from '../src/render/figures';
import { BODY, BONE, BONES, CLIPS, UPPER, bake, rotate, type Clip, type ClipName, type Turn, type Vec } from '../src/render/gait';
import { COLOURS, DYE, LEFT, PIECES, STEP, Shape, body, make, pieces, type Slot } from '../src/render/tailor';
import { ROLES, alike, dress, dressApart, type Look } from '../src/render/wardrobe';

const moves = bake();

/** A bone as the graphics card finds it: a row between two others, both parts mixed. */
function read(clip: ClipName, t: number, bone: number): { q: Turn; p: Vec } {
  // Rows are sent as 16 bits.
  const row = (Math.round(((moves.first[clip] + t * CLIPS[clip].frames) / moves.rows) * 65535) / 65535) * moves.rows;
  const i = Math.min(moves.rows - 2, Math.floor(row));
  const f = row - i;
  const at = (k: number): number => {
    const j = (i * moves.width + bone * 2) * 4 + k;
    return moves.data[j]! * (1 - f) + moves.data[j + moves.width * 4]! * f;
  };
  const q = [at(0), at(1), at(2), at(3)];
  const n = Math.hypot(...q);
  return { q: q.map((v) => v / n) as unknown as Turn, p: [at(4), at(5), at(6)] };
}

/** Corners of the sole, seen from the ankle. */
const SOLE: Vec[] = [
  [0, -BODY.ankle, -BODY.heel],
  [0, -BODY.ankle, BODY.ball],
];
const sole = (clip: ClipName, t: number, foot: number): Vec[] => {
  const { q, p } = read(clip, t, foot);
  return SOLE.map((v) => {
    const r = rotate(q, v);
    return [r[0] + p[0], r[1] + p[1], r[2] + p[2]];
  });
};

const GAITS = ['walk', 'stroll', 'brisk', 'shuffle', 'laden', 'skip', 'jog', 'flee', 'back', 'hobble'] as const;

describe('walking', () => {
  test.each(GAITS)('%s: the foot on the ground stays where it is', (clip) => {
    const { stride } = CLIPS[clip];
    const forward = clip === 'back' ? -1 : 1;
    let slid = 0;
    let stood = 0;
    for (const foot of [BONE.footL, BONE.footR]) {
      let from: number[] | null = null;
      let part = -1;
      for (let k = 0; k <= 800; k++) {
        const t = k / 400;
        const corners = sole(clip, t % 1, foot);
        // Whatever part of the sole touches the ground, heel or ball.
        const low = corners.findIndex((c) => c[1] < 0.004);
        const holds = part >= 0 && corners[part]![1] < 0.004 ? part : low;
        if (holds < 0) {
          from = null;
          part = -1;
          continue;
        }
        stood++;
        const c = corners[holds]!;
        const place = [c[0], c[2] + forward * stride * t];
        if (!from || holds !== part) from = place;
        part = holds;
        slid = Math.max(slid, Math.hypot(place[0]! - from[0]!, place[1]! - from[1]!));
      }
    }
    expect(stood).toBeGreaterThan(400);
    // For somebody 1.8 m tall, while one foot stands.
    expect(slid).toBeLessThan(0.025);
  });

  test.each(GAITS)('%s: nobody sinks into the ground, and hips and feet move evenly', (clip) => {
    let last: Vec | null = null;
    for (let k = 0; k <= 400; k++) {
      const t = (k / 400) % 1;
      for (const foot of [BONE.footL, BONE.footR]) for (const c of sole(clip, t, foot)) expect(c[1]).toBeGreaterThan(-0.012);
      const { p } = read(clip, t, BONE.hips);
      if (last) expect(Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2])).toBeLessThan(0.004);
      last = p;
    }
  });

  test('legs and arms keep their length, so nothing comes apart at the joints', () => {
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip: Clip = CLIPS[name];
      if (['rest', 'chair', 'pram', 'trot', 'heel'].includes(name)) continue;
      for (let k = 0; k <= clip.frames; k++) {
        const b = clip.at(k / clip.frames);
        const gap = (upper: number, length: number, lower: number): number => {
          const end = rotate(b[upper]!.q, [0, -length, 0]).map((v, i) => v + b[upper]!.p[i]!);
          return Math.hypot(...end.map((v, i) => v - b[lower]!.p[i]!));
        };
        for (const [u, l] of [
          [BONE.thighL, BODY.thigh],
          [BONE.shinL, BODY.shin],
          [BONE.thighR, BODY.thigh],
          [BONE.shinR, BODY.shin],
          [BONE.armL, BODY.upper],
          [BONE.armR, BODY.upper],
        ] as const)
          expect(gap(u, l, u + 1), `${name} ${k} ${u}`).toBeLessThan(1e-6);
        // What is held is in the hand.
        expect(gap(BONE.foreR, BODY.fore, BONE.holdR)).toBeLessThan(1e-6);
        expect(gap(BONE.foreL, BODY.fore, BONE.holdL)).toBeLessThan(1e-6);
      }
    }
  });

  test('movements that go round end where they begin', () => {
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip: Clip = CLIPS[name];
      if (clip.once) continue;
      const [a, b] = [clip.at(0), clip.at(1)];
      for (let k = 0; k < BONES; k++) {
        expect(Math.hypot(...a[k]!.p.map((v, i) => v - b[k]!.p[i]!)), `${name} ${k}`).toBeLessThan(1e-6);
        expect(Math.abs(a[k]!.q.reduce((s, v, i) => s + v * b[k]!.q[i]!, 0)), `${name} ${k}`).toBeGreaterThan(1 - 1e-6);
      }
    }
  });

  test('the table has no jumps and only gestures take over an arm', () => {
    for (const name of Object.keys(CLIPS) as ClipName[]) {
      const clip: Clip = CLIPS[name];
      for (let f = 1; f <= clip.frames; f++)
        for (let b = 0; b < BONES; b++) {
          const i = ((moves.first[name] + f) * moves.width + b * 2) * 4;
          const j = i - moves.width * 4;
          const same = [0, 1, 2, 3].reduce((s, k) => s + moves.data[i + k]! * moves.data[j + k]!, 0);
          // Arms that go round like a windmill are the fastest.
          expect(same, `${name} ${f} ${b}`).toBeGreaterThan(name === 'fall' ? 0.7 : 0.88);
          if (b < UPPER) expect(moves.data[i + 7]).toBe(0);
        }
    }
  });
});

describe('changing over', () => {
  test('a change is finished before the next one starts, and gaits keep their step', () => {
    const m = new Motion('walk', 5);
    m.step(0.1, 0.1);
    const before = m.rows[0]! * moves.rows - moves.first.walk;
    m.play('jog');
    m.step(0, 0);
    expect(m.mix).toBeLessThan(0.01);
    expect(m.rows[2]! * moves.rows - moves.first.walk).toBeCloseTo(before, 3);
    expect((m.rows[0]! * moves.rows - moves.first.jog) / CLIPS.jog.frames).toBeCloseTo(before / CLIPS.walk.frames, 3);
    m.play('stand', 'call');
    m.play('stand', 'wave');
    expect(m.clip).toBe('stand');
    let mix = 0;
    for (let k = 0; k < 60; k++) {
      m.step(1 / 60, 0);
      // Only ever up, or back to the start with the old movement in full.
      expect(m.mix > mix || m.mix < 0.05 || mix === 1).toBe(true);
      mix = m.mix;
    }
    expect(m.mix).toBe(1);
    expect(m.rows[1]! * moves.rows).toBeGreaterThanOrEqual(moves.first.wave);
  });

  test('a fall runs once and stays at its end', () => {
    const m = new Motion('stand', 1);
    m.play('fall');
    for (let k = 0; k < 200; k++) m.step(1 / 60, 0);
    expect(m.done).toBe(true);
  });

  test('two people do not walk in step', () => {
    const phase = (seed: number): number => (new Motion('walk', seed).rows[0]! * moves.rows - moves.first.walk) / CLIPS.walk.frames;
    const all = Array.from({ length: 200 }, (_, k) => phase(k));
    for (let k = 0; k < 10; k++) expect(all.filter((t) => t >= k / 10 && t < (k + 1) / 10).length).toBeGreaterThan(8);
  });
});

describe('looks', () => {
  test('the same number is always the same person, in clothes that exist', () => {
    for (let seed = 0; seed < 400; seed++) {
      const look = dress(seed);
      expect(dress(seed)).toEqual(look);
      for (const c of look.dyes) expect(COLOURS[c]).toBeDefined();
      expect(look.dyes.length).toBe(12);
    }
  });

  test('neighbours rarely look alike', () => {
    let twins = 0;
    let sum = 0;
    const street: Look[] = [];
    for (let k = 0; k < 600; k++) {
      const look = dressApart(k * 31, street.slice(-12), 'casual');
      for (const other of street.slice(-12)) {
        const a = alike(look, other);
        sum += a;
        if (a > 0.6) twins++;
      }
      street.push(look);
    }
    expect(twins).toBe(0);
    expect(sum / (600 * 12)).toBeLessThan(0.3);
  });

  test('everybody has all ages, tones and jobs around them', () => {
    const all = Array.from({ length: 1500 }, (_, k) => dress(k));
    expect(new Set(all.map((l) => l.role)).size).toBe(ROLES.length);
    expect(new Set(all.map((l) => l.age)).size).toBe(3);
    expect(new Set(all.map((l) => l.dyes[DYE.skin])).size).toBe(9);
    expect(new Set(all.map((l) => l.hair)).size).toBeGreaterThan(18);
    for (const l of all) if (['builder', 'police', 'nurse', 'office', 'farmer'].includes(l.role)) expect(l.age).toBe('adult');
  });
});

describe('meshes', () => {
  test('a figure has few triangles, and far fewer from far away', () => {
    const count = (far: boolean): number => {
      const s = new Shape(far);
      body(s);
      const most = (slot: Slot): number => Math.max(...pieces(slot).map(([, p]) => make(p, far).triangles));
      return s.triangles + most('hair') + most('face') + most('skirt') + most('load') + most('item') + Math.min(LEFT, most('item'));
    };
    expect(count(false)).toBeLessThan(900);
    expect(count(true)).toBeLessThan(count(false) * 0.4);
    expect(make(PIECES.item.bag, false).triangles).toBeLessThanOrEqual(LEFT);
  });

  test('all pieces hang on bones that exist and are painted with colours that exist', () => {
    const paints = 12 + Object.keys(COLOURS).length;
    expect(paints).toBeLessThan(256);
    for (const slot of ['hair', 'face', 'skirt', 'load', 'item', 'gear'] as const)
      for (const [name, piece] of pieces(slot))
        for (const far of [false, true]) {
          const { data } = make(piece, far);
          if (!far) expect(data.length, name).toBeGreaterThan(0);
          for (let i = 0; i < data.length; i += STEP) {
            expect(data.slice(i, i + STEP).every(Number.isFinite), name).toBe(true);
            expect(data[i + 3]!).toBeLessThan(BONES);
            expect(data[i + 6]!).toBeLessThan(paints);
          }
        }
  });
});
