/**
 * Runs that count for the boards. Each has a ticket, and what came of it so far is kept beside the
 * save: a run may be left, the page may close, and the service may be away when it ends.
 */
import type { Shelf } from '../shelf';
import type { Client, Result, Ticket, Verdict } from './client';

export const RANKED_KEY = 'downtown-abyss ranked';
/** The name under which the next ticket for a new city is asked for. */
export const NEXT_KEY = 'downtown-abyss next-ticket';
/** More cannot wait: the oldest make room. */
const MOST = 8;
/** Whether a result comes too late is for the service to say: the clock of the device may be wrong. After this it is hopeless. */
const HOPELESS = 7 * 86_400_000;

interface Run {
  /** The name of the run in the save. */
  id: string;
  /** The player it belongs to. */
  who: string;
  ticket: string;
  until: number;
  /** What it was when the game last kept it. Null before the first point. */
  last: Result | null;
  over: boolean;
}

export class Ranked {
  constructor(
    private readonly shelf: Shelf,
    private readonly client: Client,
    private readonly version: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** Always read anew: another window may have sent some of them. */
  private get runs(): Run[] {
    try {
      const all: unknown = JSON.parse(this.shelf.read(RANKED_KEY) ?? '[]');
      return Array.isArray(all) ? (all as Run[]).filter((r) => typeof r?.id === 'string' && typeof r.ticket === 'string' && r.until + HOPELESS > this.now()) : [];
    } catch {
      return [];
    }
  }

  private set runs(all: Run[]) {
    if (all.length) this.shelf.write(RANKED_KEY, JSON.stringify(all.slice(-MOST)));
    else this.shelf.remove(RANKED_KEY);
  }

  /**
   * The same until a run has begun with it, so that asking again gives the same city. The service
   * only keeps a few unused tickets, and one of them may be that of a run that was left.
   */
  key(): string {
    const kept = this.shelf.read(NEXT_KEY);
    if (kept) return kept;
    const key = crypto.randomUUID();
    this.shelf.write(NEXT_KEY, key);
    return key;
  }

  /** The city of today has been begun: `left` can still be gone on with, `over` waits to be sent. */
  holds(ticket: string): 'left' | 'over' | null {
    const run = this.runs.find((r) => r.ticket === ticket && r.last);
    return run ? (run.over ? 'over' : 'left') : null;
  }

  /** The run with this name has begun, in the city of the ticket. */
  began(id: string, { who, ticket, until }: Ticket): void {
    this.shelf.remove(NEXT_KEY);
    // The city of the day can be begun again as long as there was no point.
    this.runs = [...this.runs.filter((r) => r.ticket !== ticket || r.last), { id, who, ticket, until, last: null, over: false }];
  }

  has(id: string): boolean {
    return this.runs.some((r) => r.id === id);
  }

  /** What another device needs to send the result of this run. */
  of(id: string): object | null {
    const run = this.runs.find((r) => r.id === id && !r.over);
    return run ? { ticket: run.ticket, until: run.until, last: run.last } : null;
  }

  /** A run that began on another device goes on here. */
  adopt(id: string, who: string, from: unknown): void {
    const { ticket, until, last } = (from ?? {}) as Partial<Run>;
    if (typeof ticket !== 'string' || typeof until !== 'number') return;
    const all = this.runs;
    const known = all.find((r) => r.id === id);
    if (known?.over) return;
    // It may have come further there.
    if (known) known.last = last ?? known.last;
    else all.push({ id, who, ticket, until, last: last ?? null, over: false });
    this.runs = all;
  }

  /** It has ended on another device, which sends the result. */
  drop(id: string): void {
    this.runs = this.runs.filter((r) => r.id !== id || r.over);
  }

  /** Nobody goes on with it. It counts with what it had reached. */
  finish(id: string): void {
    this.runs = this.runs.flatMap((r) => (r.id !== id ? [r] : r.last ? [{ ...r, over: true }] : []));
  }

  /** The game keeps this run, or it has ended. */
  note(id: string, last: Result, over = false): void {
    const all = this.runs;
    const run = all.find((r) => r.id === id && !r.over);
    if (!run) return;
    Object.assign(run, { last, over });
    this.runs = all;
  }

  /**
   * Runs that nobody can go on with are over, as they were kept last. `left` are those that still
   * can. Those without a point are left alone: another window may have just begun one.
   */
  settle(...left: string[]): void {
    const all = this.runs;
    const ended = all.filter((r) => !r.over && r.last && !left.includes(r.id));
    if (ended.length === 0) return;
    for (const r of ended) r.over = true;
    this.runs = all;
  }

  /** The account is gone, and its runs with it. */
  forget(who: string): void {
    this.runs = this.runs.filter((r) => r.who !== who);
  }

  /** Sends every run of this player that is over. What cannot be sent now waits. Gives the answer for the one with this name. */
  async send(id = ''): Promise<Verdict | 'other' | null> {
    let said: Verdict | 'other' | null = null;
    for (const { id: name, who: whose, ticket, last, over } of this.runs) {
      if (!over || !last) continue;
      // Asked each time: another window may have signed in somebody else since the last one.
      const verdict = whose === this.client.id ? await this.client.submit(ticket, last, this.version) : this.client.player ? 'other' : 'over';
      if (name === id) said = verdict;
      if (verdict === 'over' || verdict === 'other') continue;
      if (verdict === 'away' || verdict === 'busy') return said ?? (this.has(id) ? verdict : null);
      this.runs = this.runs.filter((r) => r.ticket !== ticket);
    }
    return said;
  }
}
