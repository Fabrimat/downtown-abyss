/**
 * What goes by the real date. The simulation never asks for it: whoever begins a run says whether
 * it is Christmas and which event there is, and the run stays as it began, also when it is taken up
 * again weeks later.
 */
import type { ArchKey } from './archetypes';

/** First and last day of Christmas, as month and day. Both belong to it. */
export const CHRISTMAS = { from: [12, 10], to: [1, 6] } as const;

/** Is there a Christmas village on this day? Months count from 1. */
export function christmasOn(month: number, day: number): boolean {
  const { from, to } = CHRISTMAS;
  return (month === from[0] && day >= from[1]) || (month === to[0] && day <= to[1]);
}

/** The month and the day of a date like 12-24 or 2026-12-24, or null. */
export function monthAndDay(text: string): [month: number, day: number] | null {
  const m = /^(?:\d{4}-)?(\d{1,2})-(\d{1,2})$/.exec(text);
  if (!m) return null;
  const [month, day] = [Number(m[1]), Number(m[2])];
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? [month, day] : null;
}

/**
 * The events of the year. They are free and come by themselves, in every city: visits from space in April, launches in
 * July, and the Long Night at the end of October. None of them changes the city, the points or anybody's chances: what
 * they bring is there to be looked at, see feasts.ts. They are back every year.
 */
export const FEASTS = ['visits', 'launches', 'night'] as const;
export type Feast = (typeof FEASTS)[number];

/** First and last day of each, as month and day. Both belong to it. */
export const FEAST_DAYS: Readonly<Record<Feast, { readonly from: readonly [number, number]; readonly to: readonly [number, number] }>> = {
  visits: { from: [4, 1], to: [4, 30] },
  launches: { from: [7, 1], to: [7, 31] },
  night: { from: [10, 24], to: [11, 2] },
};

/** Which event there is on this day. Months count from 1. */
export function feastOn(month: number, day: number): Feast | null {
  const at = month * 100 + day;
  return FEASTS.find((f) => at >= FEAST_DAYS[f].from[0] * 100 + FEAST_DAYS[f].from[1] && at <= FEAST_DAYS[f].to[0] * 100 + FEAST_DAYS[f].to[1]) ?? null;
}

/** An event of one year, in a form that grows with time. */
export const feastName = (year: number, f: Feast): string => `${year}-${String(FEAST_DAYS[f].from[0]).padStart(2, '0')}`;

/** What only an event brings, for each of them. Nobody may need any of it for something that has to be complete either. */
export const FEAST_ONLY = {
  visits: ['wokdish', 'starpost'],
  launches: ['cardrocket', 'stargazer'],
  night: ['moonlantern', 'broomrack'],
} as const satisfies Record<Feast, readonly ArchKey[]>;

/** What is only there at Christmas. Nobody may need any of it for something that has to be complete. */
export const CHRISTMAS_ONLY: readonly ArchKey[] = ['gingerhouse', 'yuletree', 'sleigh', 'giftpile', 'gift', 'candycane', 'reindeer', 'cocoastand', 'nutcracker', 'xmasstall'];
