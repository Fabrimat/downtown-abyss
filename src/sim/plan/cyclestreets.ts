/**
 * Streets that belong to the bicycles: red from kerb to kerb, and whoever drives a car is a guest who stays behind them.
 * In a quiet district one of them leads over the local streets from one cycle path to another, so nobody on a bicycle comes
 * to an end of the red. Chosen last, when the district knows all of its streets and what lies between them.
 */
import type { Area } from './face';
import type { Block, Line, Node } from './net';
import { laneFor } from './profile';
import { dist } from './shape';

/** Where people live, and hardly anybody else drives. */
const QUIET: ReadonlySet<Area> = new Set<Area>(['suburbs', 'oldtown', 'park', 'village', 'walled', 'alpine', 'yule', 'school', 'sports', 'cemetery', 'hospital', 'firestation', 'precinct']);
/** Metres from one end to the other, as the crow flies and along the streets, and how much longer the way may be than that. */
const NEAREST = 130;
const FURTHEST = 700;
const DETOUR = 1.5;

/** Does a cycle path pass this place, or a way for cycles end here? Only looks at lines that are there whoever asks first. */
function met(n: Node, own: ReadonlySet<Line>): boolean {
  return n.lines.some((l) => own.has(l) && (l.kind === 'route' || (l.kind === 'link' && laneFor(l, 'cycle') !== null)));
}

/** Marks the streets of a district among `lines`, which include those on its border. */
export function cycleStreets(lines: readonly Line[], area: ReadonlyMap<number, Area>): void {
  const own = new Set(lines);
  const quiet = (b: Block | null): boolean => b !== null && QUIET.has(area.get(b.id) ?? 'fields');
  const calm = (n: Node): boolean => !n.lines.some((l) => own.has(l) && l.kind === 'rail');
  const local = new Set(lines.filter((l) => l.kind === 'street' && !l.climb && quiet(l.right) && quiet(l.left) && calm(l.a) && calm(l.b)));
  const ends = [...new Set([...local].flatMap((l) => [l.a, l.b]))].filter((n) => met(n, own)).sort((p, q) => p.id - q.id);
  let best: Line[] = [];
  let score = 0;
  for (const from of ends) {
    const way = shortest(from, local, (n) => n !== from && met(n, own));
    for (const to of ends) {
      if (to.id <= from.id) continue;
      const far = dist(from.x, from.z, to.x, to.z);
      const found = way(to);
      if (!found || far < NEAREST || found.long > FURTHEST || found.long > far * DETOUR || far <= score) continue;
      score = far;
      best = found.path;
    }
  }
  for (const l of best) l.guests = true;
}

/** The shortest way over these streets from one place to any other. It goes on through no place that is an end itself. */
function shortest(from: Node, local: ReadonlySet<Line>, end: (n: Node) => boolean): (to: Node) => { path: Line[]; long: number } | null {
  const far = new Map<Node, { long: number; by: Line | null; back: Node | null }>([[from, { long: 0, by: null, back: null }]]);
  const open = new Set([from]);
  while (open.size > 0) {
    let n: Node | null = null;
    for (const o of open) if (!n || far.get(o)!.long < far.get(n)!.long) n = o;
    open.delete(n!);
    if (end(n!)) continue;
    const { long } = far.get(n!)!;
    for (const l of n!.lines) {
      if (!local.has(l)) continue;
      const to = l.a === n ? l.b : l.a;
      const old = far.get(to);
      if (old && old.long <= long + l.length) continue;
      far.set(to, { long: long + l.length, by: l, back: n });
      open.add(to);
    }
  }
  return (to) => {
    const last = far.get(to);
    if (!last) return null;
    const path: Line[] = [];
    for (let at = last; at.by; at = far.get(at.back!)!) path.push(at.by);
    return { path, long: last.long };
  };
}
