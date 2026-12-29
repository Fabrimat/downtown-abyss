/**
 * What goes by the real date. The simulation never asks for it: whoever begins a run says whether
 * it is Christmas, and the run stays as it began, also when it is taken up again weeks later.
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

/** What is only there at Christmas. Nobody may need any of it for something that has to be complete. */
export const CHRISTMAS_ONLY: readonly ArchKey[] = ['gingerhouse', 'yuletree', 'sleigh', 'giftpile', 'gift', 'candycane', 'reindeer', 'cocoastand', 'nutcracker', 'xmasstall'];
