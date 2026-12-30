/** What the map says about the offices of the Department: where they are, how large one has to be, and what is left of them. */
import { distance, goalLength, t } from '../lang';
import { ARCH } from '../sim/archetypes';
import { heading } from '../sim/atlas';
import type { Game } from '../sim/game';
import { PARTS, sizeOf, type Posted } from '../sim/plan/offices';
import { siteOf } from '../sim/plan/site';
import { DISTRICT_PATH, MAP_PATH } from './icons';

export interface Post {
  office: Posted;
  /** The middle of its ground. */
  x: number;
  z: number;
  name: string;
  path: string;
  /** Buildings that still stand, and how many there were. */
  left: number;
  all: number;
  /** The radius that swallows the first of them, and the last. */
  first: number;
  last: number;
}

/** What stands for each of them: whatever it sends out, or takes its orders from. */
const PATH = { motorpool: MAP_PATH.mixer, heliport: MAP_PATH.heli, foundry: MAP_PATH.cork } as const;

/** Never rounded down: with the size that it says it has to work. */
const enough = (r: number): string => goalLength(Math.ceil(r * 10 - 1e-6) / 10);

/** All offices that are known, the headquarters first. */
export function postsOf(g: Game): Post[] {
  return g.plan.postings.offices
    .map((office): Post => {
      const { branch } = office;
      const [x, z] = siteOf(office, 0, sizeOf(office).deep / 2);
      const needs = g.department.standingAt(office).map((k) => ARCH[k].need / g.bite);
      return { office, x, z, name: t(branch ? `map.${branch}` : 'area.bureau'), path: branch ? PATH[branch] : DISTRICT_PATH.bureau, left: needs.length, all: branch ? 1 : PARTS.bureau.length, first: Math.min(...needs), last: Math.max(...needs) };
    })
    .sort((a, b) => Number(a.office.branch !== null) - Number(b.office.branch !== null) || a.name.localeCompare(b.name));
}

/** For the sign itself: the size, and at the headquarters how many of the buildings are left. */
export const brief = (p: Post): string => (p.left === 0 ? t('map.post_closed') : p.all > 1 ? `${enough(p.first)} · ${p.left}/${p.all}` : enough(p.first));

/** The same as a sentence. */
export function full(p: Post): string {
  if (p.left === 0) return t('map.post_closed');
  if (p.all === 1) return t('map.post_need', { size: enough(p.first) });
  return `${t('map.post_left', { n: p.left, all: p.all })}. ${p.first < p.last ? t('map.post_range', { size: enough(p.first), last: enough(p.last) }) : t('map.post_need', { size: enough(p.last) })}`;
}

/** Which way it is from the hole, and how far. */
export const wayTo = (g: Game, p: Post): string => t(`way.${heading(p.x - g.hole.x, p.z - g.hole.z)}`, { distance: distance(Math.hypot(p.x - g.hole.x, p.z - g.hole.z)) });

/** The office on whose ground this place is, or right beside it. */
export const postAt = (g: Game, x: number, z: number): Post | undefined => postsOf(g).find((p) => Math.hypot(p.x - x, p.z - z) < sizeOf(p.office).deep * 0.75);
