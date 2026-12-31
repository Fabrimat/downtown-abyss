/** What the map says about the offices of the Department: where they are, how large one has to be, and what is left of them. */
import { distance, goalLength, t } from '../lang';
import { ARCH } from '../sim/archetypes';
import { heading } from '../sim/atlas';
import type { Game } from '../sim/game';
import { BRANCHES, PARTS, sizeOf, type Posted } from '../sim/plan/offices';
import { siteOf } from '../sim/plan/site';
import { DISTRICT_PATH, MAP_PATH } from './icons';

export interface Post {
  office: Posted;
  /** The middle of its ground. */
  x: number;
  z: number;
  name: string;
  locked: number;
  path: string;
  /** Buildings that still stand, and how many there were. */
  left: number;
  all: number;
  /** Of a building that has been entered: the share that has gone in there, and whether that was enough. */
  inside?: { share: number; weak: boolean };
  /** The radius that swallows the first of them, and the last. */
  first: number;
  last: number;
}

/** What stands for each of them: whatever it sends out, or takes its orders from. */
const PATH = { motorpool: MAP_PATH.mixer, heliport: MAP_PATH.heli, foundry: MAP_PATH.cork } as const;

/** Never rounded down: with the size that it says it has to work. */
const enough = (r: number): string => goalLength(Math.ceil(r * 10 - 1e-6) / 10);

/** What the list of offices and the card say changes with this: another group, or progress. */
export const listed = (posts: readonly Post[]): string => posts.map((p) => `${p.office.x} ${p.office.z} ${p.left} ${p.locked} ${p.inside ? visited(p) : ''}`).join();

/** "40% destroyed" or "Weakened", while the building that was entered still stands. */
const visited = ({ inside, left }: Post): string | null => (!inside || left === 0 ? null : inside.weak ? t('map.post_weak') : inside.share > 0 ? t('map.post_share', { n: Math.floor(inside.share * 100) }) : null);

/** The offices of the nearest group, the headquarters first. A branch that fell is only there, crossed out, where it stood. */
export function postsOf(g: Game): Post[] {
  if (g.department.closed) return [];
  return g.plan.postings.offices
    .filter((q) => !q.branch || !g.department.without(q.branch) || g.department.fell(q))
    .map((office): Post => {
      const { branch } = office;
      const [x, z] = siteOf(office, 0, sizeOf(office).deep / 2);
      const needs = g.department.standingAt(office).map((k) => ARCH[k].need / g.bite);
      const locked = !branch && g.department.locked ? BRANCHES.length - g.department.offices : 0;
      const { id } = office;
      const inside = branch === 'foundry' && id !== undefined ? { share: g.insides.share(id), weak: g.insides.weak(id) } : undefined;
      return { office, x, z, locked, inside, name: t(branch ? `map.${branch}` : 'area.bureau'), path: locked ? 'M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3' : branch ? PATH[branch] : DISTRICT_PATH.bureau, left: needs.length, all: branch ? 1 : PARTS.bureau.length, first: Math.min(...needs), last: Math.max(...needs) };
    })
    .sort((a, b) => Number(a.office.branch !== null) - Number(b.office.branch !== null) || a.name.localeCompare(b.name));
}

/** For the sign itself: the size, and at the headquarters how many of the buildings are left. */
export const brief = (p: Post): string => visited(p) ?? (p.locked ? t('map.locked', { n: p.locked }) : p.left === 0 ? t('map.post_closed') : p.all > 1 ? `${t('map.open')} · ${enough(p.first)} · ${p.left}/${p.all}` : enough(p.first));

/** The same as a sentence. */
export function full(p: Post): string {
  if (p.left === 0) return t('map.post_closed');
  const seen = visited(p);
  if (p.all === 1) return `${seen ? `${seen}. ` : ''}${t('map.post_need', { size: enough(p.first) })}`;
  const status = p.locked ? t('map.locked', { n: p.locked }) : t('map.open');
  return `${status}. ${t('map.post_left', { n: p.left, all: p.all })}. ${p.first < p.last ? t('map.post_range', { size: enough(p.first), last: enough(p.last) }) : t('map.post_need', { size: enough(p.last) })}`;
}

/** Which way it is from the hole, and how far. */
export const wayTo = (g: Game, p: Post): string => t(`way.${heading(p.x - g.hole.x, p.z - g.hole.z)}`, { distance: distance(Math.hypot(p.x - g.hole.x, p.z - g.hole.z)) });

/** The office on whose ground this place is, or right beside it. */
export const postAt = (g: Game, x: number, z: number): Post | undefined => postsOf(g).find((p) => Math.hypot(p.x - x, p.z - z) < sizeOf(p.office).deep * 0.75);
