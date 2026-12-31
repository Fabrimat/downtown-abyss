/** Places that a city has only one of, or a few far apart. Nobody is told about them before they have been found once, in any run. */
import { hash01 } from '../../core/rng';
import type { Area } from './face';
import type { Block, Line } from './net';
import { along } from './shape';

export const FINDS = ['dam', 'funfair', 'launch', 'mall', 'stadium', 'branch', 'bureau'] as const satisfies readonly Area[];
export type Find = (typeof FINDS)[number];

export const isFind = (a: Area): a is Find => (FINDS as readonly Area[]).includes(a);

/** These are the exception: everybody may know where the Department is. */
const LISTED: ReadonlySet<Area> = new Set<Area>(['branch', 'bureau']);
export const isListed = (a: Area): boolean => LISTED.has(a);

/** So close to one of them the map says that there is something, but not what. */
export const RUMOUR = 400;

/** Metres to a place between which roads have brown signs, and how many of the main roads and of the others have one. */
export const SIGNED = [70, 480] as const;
const SHARE = { link: 0.6, other: 0.14 } as const;

/** The middle of the front of such a place, if the block has one. */
export function sightOf(b: Block): { x: number; z: number } | undefined {
  return b.dam ?? b.fair ?? b.pad ?? b.mall ?? b.arena ?? b.office;
}

/** A brown sign beside a road: which way along it leads there, 1 or -1, and where it stands. */
export interface Guide {
  to: 1 | -1;
  s: number;
}

/** Does a road lead towards one of these places? Then those who drive that way see a sign soon after they turn in. */
export function guide(l: Line, seed: number, sights: readonly { x: number; z: number }[]): Guide | null {
  if (sights.length === 0 || l.length < 30) return null;
  if (hash01(seed, l.id % 4294967296, Math.floor(l.id / 4294967296), 783) > (l.kind === 'link' ? SHARE.link : SHARE.other)) return null;
  const [x, z, dx, dz] = along(l.pts, l.length / 2);
  let least: number = SIGNED[1];
  let best: Guide | null = null;
  for (const q of sights) {
    const d = Math.sqrt((q.x - x) * (q.x - x) + (q.z - z) * (q.z - z));
    if (d >= least || d < SIGNED[0]) continue;
    const ahead = ((q.x - x) * dx + (q.z - z) * dz) / d;
    // A road across the direction leads nowhere.
    if (Math.abs(ahead) < 0.6) continue;
    least = d;
    best = { to: ahead > 0 ? 1 : -1, s: l.length * (ahead > 0 ? 0.35 : 0.65) };
  }
  return best;
}
