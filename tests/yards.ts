/** All yards of a city that vehicles use, with everything that the plan has put on the ground near them. */
import { Box, depth } from '../src/sim/boxes';
import { Cutter, type Item } from '../src/sim/plan/chunk';
import type { Drive } from '../src/sim/plan/drives';
import type { Area } from '../src/sim/plan/face';
import { Land } from '../src/sim/plan/land';
import type { Block, Line } from '../src/sim/plan/net';
import { SIZES } from '../src/sim/plan/oddities';
import { Plan } from '../src/sim/plan/plan';
import type { Yard } from '../src/sim/plan/stands';
import { CH } from '../src/sim/terrain';

export interface Ground {
  seed: number;
  area: Area;
  block: Block;
  yard: Yard;
  drives: Drive[];
  items: Item[];
  cutter: Cutter;
}

/** Does the yard belong to the odd thing in its block? There may be a small car park beside that, and a row of dominoes has none. */
const odd = ({ yard, block: { odd: q } }: Pick<Ground, 'yard' | 'block'>): string | null => (q && q.kind !== 'domino' && Math.hypot(yard.x - q.x, yard.z - q.z) < SIZES[q.kind].deep ? q.kind : null);
/** What kind of yard it is: docks for lorries, the odd thing or the errand of its block, or the kind of quarter around a small car park. */
export const kindOf = ({ block, yard, area }: Pick<Ground, 'yard' | 'block' | 'area'>): string => {
  const { kind } = yard.stands[0]!;
  if (kind === 'dock' || kind === 'coach') return kind;
  if (block.office) return block.office.branch ? 'branch' : 'bureau';
  return block.mall ? 'mall' : odd({ yard, block }) ?? (yard.needs.length > 0 ? block.use! : area);
};
/** Metres from its middle to everything that somebody in it may touch. */
export const spanOf = (y: Yard): number => Math.hypot(y.hw, y.hd) + 10;
/** Metres around the middle of a yard in which everything matters. */
export const reachOf = (y: Yard): number => Math.max(45, spanOf(y));
export const nameOf = (g: Ground): string => `${kindOf(g)} of city ${g.seed}, block ${g.block.id}`;

/** Of the small car parks there are hundreds: at most `few` in each kind of quarter. */
export function yardsOf(seed: number, reach = 1000, few = 2): Ground[] {
  const plan = new Plan(seed);
  const cutter = new Cutter(plan, new Land(plan));
  const out: Ground[] = [];
  // By its place: the city forgets a yard now and then, and makes the same one again.
  const seen = new Set<string>();
  const count = new Map<string, number>();
  for (const f of plan.around(-reach, -reach, reach, reach)) {
    for (const l of plan.lines(f)) {
      for (const d of cutter.drives(l)) {
        const yard = cutter.yard(d);
        const block = [l.right, l.left].find((b) => b?.id === d.block);
        // A block of a harbour may have several of them.
        if (!yard || !block || seen.has(`${yard.x} ${yard.z}`)) continue;
        seen.add(`${yard.x} ${yard.z}`);
        const area = plan.areaOf(block);
        const kind = kindOf({ yard, block, area });
        if (yard.needs.length === 0 && kind !== 'dock') {
          const n = count.get(kind) ?? 0;
          if (n >= few) continue;
          count.set(kind, n + 1);
        }
        const items: Item[] = [];
        const r = reachOf(yard);
        for (let i = Math.floor((yard.x - r) / CH); i <= (yard.x + r) / CH; i++) for (let j = Math.floor((yard.z - r) / CH); j <= (yard.z + r) / CH; j++) items.push(...cutter.cut(i, j).items.filter((it) => !it.hung));
        const drives = [...new Set(block.ring.flatMap((s) => cutter.drives(s.line as Line)))].filter((q) => q.block === block.id && cutter.yard(q)?.x === yard.x);
        out.push({ seed, area, block, yard, drives, items, cutter });
      }
    }
  }
  return out;
}

/** The ground under something of the plan, with nothing around it. */
export function under(it: Item): Box {
  const b = new Box();
  b.x = it.x;
  b.z = it.z;
  b.fx = Math.sin(it.yaw);
  b.fz = Math.cos(it.yaw);
  const thin = it.arch.key === 'lamp';
  const crown = it.arch.key === 'tree';
  b.hw = thin ? 0.17 : crown ? 0.2 : (it.arch.w * it.sx) / 2;
  b.hd = thin ? 0.17 : crown ? 0.2 : (it.arch.d * it.sz) / 2;
  return b;
}

export const meets = (list: readonly Box[], b: Box, by = 0): boolean => list.some((o) => depth(b, o) > by);
