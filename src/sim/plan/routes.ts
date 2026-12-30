/**
 * Where the ways for cycles meet the roads. For everything with an engine such a road simply goes on: `junction` knows
 * nothing of the way that crosses it. Cyclists see the same node with the ends of their ways as further arms.
 */
import { ROADS, type Line, type Node } from './net';
import { broad } from './profile';
import { along } from './shape';
import { WALK, junction, type Arm, type Junction } from './streets';

/** Metres from the middle of the way at which those who turn between it and the road leave the road. */
const SIDE = 5;

const isRoute = (l: Line): boolean => l.kind === 'route';

/** Does a way for cycles come to this place? */
export function routed(n: Node): boolean {
  return n.lines.some(isRoute);
}

/** Metres from a node to the back of the pavement of the road there. 0 where there is no road. */
export function reach(n: Node): number {
  let by = 0;
  for (const l of n.lines) if (ROADS[l.kind]) by = Math.max(by, l.half + (l.kind === 'lane' ? 0 : WALK));
  return by;
}

/** Do cycles that ride straight on over the road here go first? On a wide road they wait, and so do those whose way ends. */
export function first(n: Node): boolean {
  let ways = 0;
  for (const l of n.lines) {
    if (isRoute(l)) ways++;
    else if (ROADS[l.kind] && broad(l)) return false;
  }
  return ways > 1;
}

const cache = new WeakMap<Node, { of: Junction; lines: number; j: Junction }>();

/** The junction at a node as cyclists see it. */
export function knot(node: Node): Junction {
  const of = junction(node);
  if (!routed(node)) return of;
  const old = cache.get(node);
  if (old && old.of === of && old.lines === node.lines.length) return old.j;
  // The arms of the roads keep their numbers, by which the lights are found.
  const arms: Arm[] = of.arms.map((a) => ({ ...a, clear: Math.min(Math.max(a.clear, SIDE), a.line.length * 0.42) }));
  const clear = of.arms.length > 0 ? reach(node) + 0.6 : 0;
  // By number: which of them was built first depends on where somebody came from.
  for (const line of node.lines.filter(isRoute).sort((p, q) => p.id - q.id)) {
    const start = line.a === node;
    const [, , dx, dz] = along(line.pts, start ? 0 : line.length);
    arms.push({ line, start, dx: start ? dx : -dx, dz: start ? dz : -dz, half: line.half, clear: Math.min(clear, line.length * 0.42), group: 1, gives: false });
  }
  const j: Junction = { ...of, arms, through: of.arms.length === 0 && arms.length === 2 };
  cache.set(node, { of, lines: node.lines.length, j });
  return j;
}
