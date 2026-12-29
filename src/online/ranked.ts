/**
 * Runs that count for the boards. Each has a ticket, and what came of it so far is kept beside the
 * save: a run may be left, the page may close, and the service may be away when it ends.
 */
import type { Shelf } from '../shelf';
import type { Client, Result, Ticket, Verdict } from './client';

export const RANKED_KEY = 'downtown-abyss ranked';
/** More cannot wait: the oldest make room. */
const MOST = 8;

interface Run {
  /** The name of the run in the save. */
  id: string;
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
      return Array.isArray(all) ? (all as Run[]).filter((r) => typeof r?.id === 'string' && typeof r.ticket === 'string' && r.until > this.now()) : [];
    } catch {
      return [];
    }
  }

  private set runs(all: Run[]) {
    if (all.length) this.shelf.write(RANKED_KEY, JSON.stringify(all.slice(-MOST)));
    else this.shelf.remove(RANKED_KEY);
  }

  /** The run with this name has begun, in the city of the ticket. Whatever ran before is over. */
  began(id: string, { ticket, until }: Ticket): void {
    // The city of the day has the same ticket when it is begun again before the first point.
    this.runs = [...this.runs.filter((r) => r.ticket !== ticket), { id, ticket, until, last: null, over: false }];
    this.settle(id);
  }

  has(id: string): boolean {
    return this.runs.some((r) => r.id === id);
  }

  /** The game keeps this run, or it has ended. */
  note(id: string, last: Result, over = false): void {
    const all = this.runs;
    const run = all.find((r) => r.id === id && !r.over);
    if (!run) return;
    Object.assign(run, { last, over });
    this.runs = all;
  }

  /** Runs that nobody can go on with are over, as they were kept last. `left` is the one that still can. */
  settle(left: string): void {
    const all = this.runs;
    if (all.every((r) => r.over || r.id === left)) return;
    this.runs = all.map((r) => ({ ...r, over: r.over || r.id !== left })).filter((r) => !r.over || r.last);
  }

  forget(): void {
    this.runs = [];
  }

  /** Sends every run that is over. What cannot be sent now waits. Gives the answer for the one with this name. */
  async send(id = ''): Promise<Verdict | null> {
    let said: Verdict | null = null;
    for (const { id: name, ticket, last, over } of this.runs) {
      if (!over || !last) continue;
      const verdict = await this.client.submit(ticket, last, this.version);
      if (name === id) said = verdict;
      if (verdict === 'away' || verdict === 'busy' || verdict === 'over') return said ?? (this.has(id) ? verdict : null);
      this.runs = this.runs.filter((r) => r.ticket !== ticket);
    }
    return said;
  }
}
