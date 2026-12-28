/** A crossing remembers what it is like. While the city is still being built, its roads can change after somebody has asked. */
import { expect, test } from 'vitest';
import { ROADS, type Node } from '../src/sim/plan/net';
import { Plan } from '../src/sim/plan/plan';
import { forget, junction } from '../src/sim/plan/streets';

test('a road that is divided takes its new piece to the crossing, though there are as many as before', () => {
  const plan = new Plan(1);
  const nodes = new Set<Node>();
  for (const l of plan.lines(plan.face(0, 0))) if (ROADS[l.kind]) nodes.add(l.a).add(l.b);
  let asked = 0;
  for (const node of nodes) {
    const k = node.lines.findIndex((l) => ROADS[l.kind]);
    const whole = node.lines[k]!;
    expect(junction(node).arms.map((a) => a.line)).toContain(whole);
    // As when a road is cut in two: this end of it belongs to another line from now on.
    const piece = { ...whole };
    node.lines[k] = piece;
    const now = junction(node).arms.map((a) => a.line);
    expect(now).toContain(piece);
    expect(now).not.toContain(whole);
    node.lines[k] = whole;
    forget(node);
    asked++;
  }
  expect(asked).toBeGreaterThan(20);
});

test('nothing is worked out twice as long as the roads stay', () => {
  const plan = new Plan(1);
  const line = plan.lines(plan.face(0, 0)).find((l) => ROADS[l.kind])!;
  expect(junction(line.a)).toBe(junction(line.a));
});
