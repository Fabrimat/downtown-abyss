/** Finds the words for what the game hands out: ids, numbers and states. The words themselves are in src/lang. */
import { duration, goalLength, goalWritten, list, number, reached, t, type Given, type Key, type Name } from '../lang';
import type { Look } from '../looks';
import type { OfflineState } from '../offline';
import type { Permit } from '../permits';
import type { Kitchen } from '../sim/eateries';
import type { Ending } from '../sim/game';
import type { Mutation } from '../sim/mutations';
import type { Area } from '../sim/plan/face';
import { sportOf, type Sport } from '../sim/plan/stadium';
import type { Season } from '../sim/seasons';

export type Slip = [title: string, note: string];

/** News that has a second line, and nothing to fill in on the first. */
type News = Exclude<{ [K in Name<'news'>]: `${K}_note` extends Name<'news'> ? K : never }[Name<'news'>], 'dawn' | 'menu'>;

export const news = <K extends News>(key: K, ...given: Given<`news.${K}_note`>): Slip => [t(`news.${key}` as `news.${News}`), t<`news.${K}_note`>(`news.${key}_note`, ...given)];

const TIPS = ['diet', 'long', 'lid', 'snack', 'cement', 'file', 'unseen', 'train', 'timing', 'aboard', 'freight', 'map', 'platforms', 'tape', 'plug', 'street', 'police'] as const;
/** These only make sense while there is something to starve of. */
const HUNGRY_TIPS = ['hungry_cement', 'hungry_night', 'hungry_crumbs'] as const;

export function tip(hunger: boolean): string {
  const all = hunger ? [...TIPS, ...HUNGRY_TIPS] : TIPS;
  return t(`tip.${all[Math.floor(Math.random() * all.length)]!}`);
}

/** What a part of the city is called. A stadium goes by what is played there, which is up to the city. */
const nameOf = (a: Area, seed: number): Area | Exclude<Sport, 'football'> => {
  const sport = sportOf(seed);
  return a === 'stadium' && sport !== 'football' ? sport : a;
};
export const areaName = (a: Area, seed: number): string => t(`area.${nameOf(a, seed)}`);
export const areaNews = (a: Area, seed: number): Slip => [areaName(a, seed), t(`area.${nameOf(a, seed)}_note`)];
export const seasonNews = (s: Season): Slip => [t(`season.${s}`), t(`season.${s}_note`)];

/** The name over the door of a restaurant. */
export const signText = (s: { kitchen: Kitchen; name: number }): string => t(`eateries.${s.kitchen}`).split(' | ')[s.name] ?? '';

/** One line of obituary, picked by how the run went. */
export function epitaph(run: { time: number; radius: number; people: number; buildings: number; nature: number; meals: number; day: number }, hunger: boolean, end: Ending | null): Key & `over.end_${string}` {
  if (end) return `over.end_${end}`;
  if (run.time < 45) return 'over.end_short';
  if (run.radius > 13) return 'over.end_huge';
  if (run.day >= 3 && hunger) return 'over.end_long';
  if (run.nature > run.buildings * 4 && run.nature > 60) return 'over.end_green';
  if (run.people > 150) return 'over.end_people';
  if (run.meals >= 8) return 'over.end_meals';
  if (run.radius > 6) return 'over.end_big';
  return hunger ? 'over.end_plain' : 'over.end_left';
}

/** Mutations whose second level does something else, not just more of the same. */
const SECOND = ['pup', 'lungs', 'echo', 'helping', 'crowd', 'breath'] as const;

/** Mutations that also feed the hole. Without hunger only the rest of what they do is worth a word. */
const FEEDING = ['crumbs', 'decoy'] as const;

/** What a mutation does at a level, in plain words and with the exact number. */
export function effectText(m: Mutation, level: number, hunger = true): string {
  const k = Math.min(m.max, Math.max(1, level)) - 1;
  const feeding = hunger ? undefined : FEEDING.find((id) => id === m.id);
  if (feeding) return t(`mutation.${feeding}_sated`, { n: m.dose[k]! });
  const own = k > 0 ? SECOND.find((id) => id === m.id) : undefined;
  return own ? t(`mutation.${own}_effect2`) : t(`mutation.${m.id}_effect`, { n: m.dose[k]! });
}

/** How far a permit is, as a number of whatever it counts. */
export const amountText = (p: Pick<Permit, 'unit'>, n: number): string => (p.unit === 'metres' ? reached(n) : p.unit === 'time' ? duration(n) : number(Math.floor(n)));
/** How far it has to be. */
export const wholeText = (p: Pick<Permit, 'unit'>, n: number): string => (p.unit === 'metres' ? goalLength(n) : amountText(p, n));

/** Minutes and seconds, like on a stop watch. */
export function clockText(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** What the given step asks for. Steps count from 1. */
export function goalText(p: Permit, step: number): string {
  const n = p.steps[Math.min(step, p.steps.length) - 1]!;
  return t(`permit.${p.id}_goal`, { n, amount: p.asks ? goalWritten(p.asks) : wholeText(p, n) });
}

/** How to earn a look. */
export const lookGoal = (l: Look, need: number): string => t(`look.${l.id}_goal`, { amount: goalWritten(need) });

/** Sounds that come together. */
export type Sounds = readonly ('effects' | 'places' | 'music')[];

export function offlineText({ state, why }: OfflineState, silent: Sounds): string {
  const now = state === 'failed' ? t(`offline.failed_${why}`) : t(`offline.${state}`);
  return silent.length > 0 ? t('offline.silent', { state: now, what: list(silent.map((s) => t(`offline.${s}`))) }) : now;
}
