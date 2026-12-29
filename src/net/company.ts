/**
 * The other holes in a shared city, as this page has them. It reports ten times a second where its own
 * hole is and what is gone, and lets things fall into the holes of the others. Cars and people are not
 * shared: the hole of somebody else takes those of this page, which only looks like it.
 */
import { packTaken, unpackTaken } from '../sim/frozen';
import type { Game, GameOptions } from '../sim/game';
import type { Gap } from '../sim/gaps';
import { chunkKey, type Loan, type Obj } from '../sim/world';
import { BEAT, MOST_BITES, PROTOCOL, kindOf, packReport, unpackPassed, unpackRefused, type Bite, type News, type Spot } from './protocol';

/** Seconds that the others are shown late, so that there is always a next place to go to. */
const LATE = 0.15;
/** Seconds for which a hole goes straight on when nothing is heard of it. */
const BLIND = 0.3;
/** Seconds in which something slides into the hole of somebody else. */
const TOW = 1.2;

export type Welcome = Extract<News, { t: 'welcome' }>;

/** As much of a WebSocket as is needed here. */
export interface Line {
  readonly readyState: number;
  onmessage: ((e: MessageEvent) => void) | null;
  onclose: ((e: CloseEvent) => void) | null;
  send(data: Uint8Array<ArrayBuffer>): void;
}
const OPEN = 1;

interface Friend {
  /** Where it was, and when that was heard. */
  path: { at: number; spot: Spot }[];
  gap: Gap | null;
}

export class Company {
  readonly friends = new Map<number, Friend>();
  /** For measuring. Bytes are those of the messages, without what the network adds. */
  readonly stats = { sent: 0, sentBytes: 0, got: 0, gotBytes: 0, told: 0, heard: 0, refused: 0, strange: 0 };
  open = true;
  private game: Game | null = null;
  private wait = 0;
  private readonly bites: Bite[] = [];
  private readonly news: { id: number; bite: Bite }[] = [];
  /** What is taken out of the city right now is not our doing. */
  private hearing = false;
  private readonly since: number;

  constructor(
    private readonly line: Line,
    readonly welcome: Welcome,
    private readonly now: () => number,
  ) {
    this.since = now();
    for (const id of welcome.others) this.friends.set(id, { path: [], gap: null });
    line.onmessage = (e) => this.hear(e.data as unknown);
    line.onclose = () => {
      this.open = false;
      for (const id of [...this.friends.keys()]) this.part(id);
    };
  }

  /** Resolves when the session has let us in. */
  static join(url: string, world: number, now = (): number => performance.now() / 1000): Promise<Company> {
    return new Promise((done, fail) => {
      const line = new WebSocket(url);
      line.binaryType = 'arraybuffer';
      line.onerror = line.onclose = () => fail(new Error('No session answers.'));
      line.onmessage = (e) => {
        if (typeof e.data !== 'string') return;
        const n = JSON.parse(e.data) as News;
        if (n.t === 'full') return fail(new Error('The session is full.'));
        if (n.t !== 'welcome') return;
        if (n.protocol !== PROTOCOL || n.world !== world) {
          line.close();
          return fail(new Error('The session has another version of the city.'));
        }
        line.onerror = null;
        done(new Company(line, n, now));
      };
    });
  }

  /** The clock of the city, the same for all. */
  private get time(): number {
    return this.welcome.time + this.now() - this.since;
  }

  /** The run that begins here. */
  opening(): Pick<GameOptions, 'seed' | 'x' | 'z' | 'mode' | 'joined'> & { seed: number } {
    const { seed, x, z, season, christmas, taken } = this.welcome;
    return { seed, x, z, mode: 'sated', joined: { time: this.time, season, christmas, taken: unpackTaken(taken) } };
  }

  /** Has the run begun? Another one needs another page, see `start` in main.ts. */
  get busy(): boolean {
    return !!this.game;
  }

  attach(game: Game): void {
    this.game = game;
    // Nobody hunts yet: there is no Department for two.
    game.gentle = true;
    game.world.onForfeit = (loan, o) => this.lost(loan, o);
  }

  /** Everything that is gone, to compare with others in the city. */
  gone(): string {
    return packTaken([...this.game!.world.missing()].filter(([, , bits]) => bits.some((b) => b > 0)).sort((a, b) => a[0] - b[0] || a[1] - b[1]));
  }

  private lost({ key: at, index, of }: Loan, o: Obj): void {
    if (this.hearing || !this.open) return;
    const { hole, world } = this.game!;
    const c = world.chunks.get(at);
    if (!c) return;
    // People who run away are gone from their place as well.
    const near = o.arch.cat === 'people' ? this.game!.under(o, hole.r) : Math.hypot(o.x - hole.x, o.z - hole.z) < hole.r * 2.5 + o.reach + 4;
    const fell = near && o.need <= hole.r * 1.12;
    this.bites.push({ cx: c.cx, cz: c.cz, index, of, kind: kindOf(c.data.items[index]?.arch.key ?? ''), fell });
  }

  update(dt: number): void {
    const { game } = this;
    if (!game || !this.open) return;
    // A page that draws slowly falls behind, and it would be another time of the day there.
    game.time = Math.max(game.time, this.time);
    for (const { id, bite } of this.news.splice(0)) this.apply(id, bite);
    for (const f of this.friends.values()) this.follow(f);
    this.wait -= dt;
    if (this.wait > 0 || this.line.readyState !== OPEN) return;
    this.wait = Math.max(0, this.wait + BEAT);
    const bites = this.bites.splice(0, MOST_BITES);
    const m = packReport({ spot: game.hole, bites });
    this.line.send(m);
    this.stats.sent++;
    this.stats.sentBytes += m.length;
    this.stats.told += bites.length;
  }

  private hear(data: unknown): void {
    this.stats.got++;
    if (typeof data === 'string') {
      this.stats.gotBytes += data.length;
      const n = JSON.parse(data) as News;
      if (n.t === 'joined') this.friends.set(n.id, { path: [], gap: null });
      else if (n.t === 'left') this.part(n.id);
      return;
    }
    if (!(data instanceof ArrayBuffer)) return;
    const b = new Uint8Array(data);
    this.stats.gotBytes += b.length;
    const refused = unpackRefused(b);
    if (refused) {
      this.stats.refused += refused.length;
      return;
    }
    const r = unpackPassed(b);
    const f = r && this.friends.get(r.id);
    if (!r || !f) return;
    f.path.push({ at: this.now(), spot: r.spot });
    if (f.path.length > 20) f.path.shift();
    for (const bite of r.bites) this.news.push({ id: r.id, bite });
    this.stats.heard += r.bites.length;
  }

  private part(id: number): void {
    const f = this.friends.get(id);
    if (f?.gap) f.gap.life = 0;
    this.friends.delete(id);
  }

  /** Moves the opening of a friend to where it was a moment ago. */
  private follow(f: Friend): void {
    const { path } = f;
    const at = this.now() - LATE;
    while (path.length > 1 && path[1]!.at <= at) path.shift();
    const a = path[0];
    if (!a) return;
    const b = path[1];
    const g = (f.gap ??= this.game!.organs.gaps.open('friend', a.spot.x, a.spot.z, a.spot.r));
    if (!g) return;
    if (b) {
      const k = Math.max(0, Math.min(1, (at - a.at) / Math.max(0.001, b.at - a.at)));
      g.x = a.spot.x + (b.spot.x - a.spot.x) * k;
      g.z = a.spot.z + (b.spot.z - a.spot.z) * k;
      g.full = a.spot.r + (b.spot.r - a.spot.r) * k;
    } else {
      const t = Math.max(0, Math.min(BLIND, at - a.at));
      g.x = a.spot.x + a.spot.vx * t;
      g.z = a.spot.z + a.spot.vz * t;
      g.full = a.spot.r;
    }
    g.r = g.full;
    g.vx = a.spot.vx;
    g.vz = a.spot.vz;
  }

  /** Somebody else has taken this: here it goes as well. */
  private apply(id: number, b: Bite): void {
    const game = this.game!;
    const { world } = game;
    const at = chunkKey(b.cx, b.cz);
    const c = world.chunks.get(at);
    const it = c?.data.items[b.index];
    if (c && (c.objs.length !== b.of || (it && kindOf(it.arch.key) !== b.kind))) {
      this.stats.strange++;
      return;
    }
    this.hearing = true;
    const o = c?.objs[b.index];
    if (!o) world.forfeit({ key: at, index: b.index, of: b.of });
    else {
      const gap = this.friends.get(id)?.gap;
      const seen = !world.hidden(o.x, o.z, o.reach, o.arch.h * o.sy);
      if (b.fell && gap && seen) {
        // It has fitted there, whatever this page thinks.
        o.need = Math.min(o.need, gap.r * 0.95);
        if (!game.claim(o, 0, 0, gap, TOW)) world.destroy(o);
      } else if (b.fell || !seen || !(o.arch.cat === 'people' ? game.people.startle(o) : game.claim(o, 0, 0))) world.destroy(o);
    }
    this.hearing = false;
  }
}
