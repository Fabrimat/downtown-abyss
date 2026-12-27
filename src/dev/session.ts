/**
 * Does what happens here still count? From the first changed value or the first action on, it does not:
 * nothing goes into the records, permits or finds, and the run that was left stays as it was. That lasts
 * until the page is loaded again.
 */

/** Everything the tools remember is kept under names that begin like this. */
export const PREFIX = 'downtown-abyss dev ';

export const session = {
  marked: false,
  /** What was done, for the report. */
  used: new Set<string>(),
  /** Called right before the first mark, while everything still counts. */
  before: (): void => undefined,
  /** Called right after it. */
  after: (): void => undefined,
};

export function mark(why: string): void {
  session.used.add(why);
  if (session.marked) return;
  session.before();
  session.marked = true;
  session.after();
}

/** How time passes. */
export const clockwork = {
  paused: false,
  speed: 1,
  /** Take one step although it is paused. */
  once: false,
};
