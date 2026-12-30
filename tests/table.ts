/** A session and its pages in one process, for the tests of a shared city. */
import { expect } from 'vitest';
import { Company, type Line, type Welcome } from '../src/net/company';
import type { Ask, Guest, News } from '../src/net/protocol';
import type { Referee } from '../src/net/referee';
import { Session } from '../src/net/session';
import { Autoplayer } from '../src/sim/autoplayer';
import { Game, NO_HOOKS } from '../src/sim/game';

/** A session and its pages in one process, with a clock of their own. */
export class Table {
  time = 0;
  /** What each line was told in JSON. */
  readonly said = new Map<number, News[]>();
  readonly shut = new Set<number>();
  private readonly lines = new Map<number, Line>();
  readonly session: Session;
  readonly pages: { id: number; line: number; company: Company; game: Game; auto: Autoplayer; own: number }[] = [];
  private last = 0;

  constructor(places = 4) {
    this.session = new Session(
      { seed: 1, season: 'summer', christmas: false },
      41,
      () => this.time,
      {
        post: (line, m) => {
          if (typeof m === 'string') this.said.get(line)!.push(JSON.parse(m) as News);
          this.lines.get(line)?.onmessage?.({ data: typeof m === 'string' ? m : m.slice().buffer } as MessageEvent);
        },
        shut: (line) => void this.shut.add(line),
      },
      'ABC234',
      places,
    );
  }

  get referee(): Referee {
    return this.session.referee;
  }

  tick(): void {
    this.time += 1 / 30;
    this.session.tick();
  }

  /** Another connection, and the first thing that it hears. */
  enter(token = '', who?: Guest): { line: number; news: News } {
    const line = ++this.last;
    this.said.set(line, []);
    this.session.enter(line, token, who);
    return { line, news: this.said.get(line)!.at(-1)! };
  }

  say(line: number, a: Ask): boolean {
    return this.session.hear(line, JSON.stringify(a));
  }

  sit(heading: number): void {
    const { line } = this.enter();
    // The first one does not wait for a friend.
    if (this.said.get(line)!.at(-1)!.t === 'waiting') this.say(line, { t: 'begin' });
    this.sitDown(line, this.said.get(line)!.at(-1) as Welcome, heading);
  }

  /** Somebody who has been let in begins to play. */
  sitDown(line: number, welcome: Welcome, heading: number): void {
    expect(welcome.t).toBe('welcome');
    const socket: Line = { readyState: 1, onmessage: null, onclose: null, send: (m) => void expect(this.session.hear(line, m)).toBe(true) };
    this.lines.set(line, socket);
    const company = new Company(socket, welcome, () => this.time);
    const page = { id: welcome.id, line, company, own: 0 } as (typeof this.pages)[number];
    page.game = new Game({ ...company.opening(), hooks: { ...NO_HOOKS, swallowed: () => void page.own++ } });
    page.game.range = 78;
    company.attach(page.game);
    page.game.prepare();
    page.auto = new Autoplayer(page.game, heading);
    this.pages.push(page);
  }

  play(seconds: number): void {
    for (let k = 0; k < seconds * 30; k++) {
      this.tick();
      for (const p of this.pages) {
        p.auto.update(1 / 30);
        p.game.update(1 / 30, p.auto.ix, p.auto.iz);
        p.company.update(1 / 30);
      }
    }
  }

  /** Stands still until everything has been told. */
  rest(steps = 60): void {
    for (let k = 0; k < steps; k++) {
      this.tick();
      for (const p of this.pages) {
        p.company.update(1 / 30);
        p.company.streets!.update();
      }
    }
  }
}
