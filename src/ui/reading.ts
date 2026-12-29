/**
 * How long news stays, and what happens to the large lettering when there is more of it than one can read at once.
 */

export interface News {
  title: string;
  note: string;
}

/** Seconds until the eye is there, and letters per second after that, for somebody who is steering a hole. */
const GLANCE = 0.7;
const PACE = 17;
/** Nothing takes longer: a slip lies on the city. */
const MOST = 6;
/** Seconds for one word in large letters, and the last of them, in which it leaves. They are part of its time. */
const SHORTEST = 1.7;
export const LEAVE = 0.37;
/** Seconds a slip stays at least, alone and when others are waiting. */
const SLIP_TIME = 3.3;
const SLIP_BUSY = 1.9;

/** Seconds that it takes to read this, in whatever language it is written. */
export const reading = ({ title, note }: News): number => Math.min(MOST, GLANCE + (title.length + note.length) / PACE);

/** Seconds that large lettering stays. */
export const loudTime = (n: News): number => Math.max(SHORTEST, reading(n));

/** Seconds that a slip stays. */
export const slipTime = (n: News, waiting: boolean): number => Math.max(waiting ? SLIP_BUSY : SLIP_TIME, reading(n));

/**
 * What large lettering says. `news` can also be read a little later. `now` is about this very moment: it takes the
 * place of anything, and is worth nothing afterwards. `end` takes the place as well, but tells how something ended.
 */
export type Rank = 'news' | 'now' | 'end';

/** The large lettering: one at a time. Whatever would not be read there is handed back, to go on as a slip. */
export class Loud {
  news: News | null = null;
  private rank: Rank = 'news';
  private left = 0;

  /** Whether somebody may still be reading. A number of a count-down is read at once. */
  private get unread(): boolean {
    return this.news !== null && this.left > LEAVE && !/^\d+$/.test(this.news.title);
  }

  say(news: News, rank: Rank): News | null {
    if (this.unread && rank === 'news') return news;
    const cut = this.cut();
    this.news = news;
    this.rank = rank;
    this.left = loudTime(news);
    return cut;
  }

  /** Takes it away before its time. */
  cut(): News | null {
    const cut = this.unread && this.rank !== 'now' ? this.news : null;
    this.news = null;
    return cut;
  }

  /** Lets time pass. True as long as it stays, and false once it leaves. */
  pass(seconds: number): boolean {
    if (!this.news) return false;
    this.left -= seconds;
    if (this.left <= 0) this.news = null;
    return this.left > LEAVE;
  }
}

/** A slip in the queue. Kept is what was in large letters, or should have been: it is not old news, only late. */
export interface Waiting extends News {
  kept?: boolean;
}

/** Most slips that wait. */
const QUEUE = 2;

/** Puts a slip into the queue. The oldest one goes if there are too many, but one that is kept only for another one like it. */
export function enqueue<T extends Waiting>(queue: T[], next: T, urgent: boolean): void {
  if (urgent) queue.unshift(next);
  else queue.push(next);
  if (queue.length <= QUEUE) return;
  const old = queue.findIndex((q) => !q.kept && q !== next);
  queue.splice(old < 0 ? (urgent ? 1 : 0) : old, 1);
}
