/**
 * Progress and the run in progress on every device of an account. The service keeps one state and a
 * number that is another one after every change; this file puts the two sides together. See docs/online.md.
 *
 * What is here only changes once the service has confirmed it, and only while nobody plays. `was` in
 * the memory is what this device had when it last sent something that has arrived. So an answer that
 * got lost, or a page that closes in between, never counts anything twice.
 */
import { RUN_KEY, parseKept, type Kept } from '../kept';
import { MUSEUM_KEY, dump, loadMuseum } from '../museum';
import { SAVE_KEY, defaultSave, parseSave, recordRun, type RunSummary } from '../save';
import type { Shelf } from '../shelf';
import type { Client, Stored, Trouble } from './client';
import { FORMAT, OF_DEVICE, alike, played, read, tell, together, type Progress, type Told } from './merge';
import type { Ranked } from './ranked';

/** What this device knows about the state of the account. */
export const SYNC_KEY = 'downtown-abyss sync';
/** Progress of other accounts that were signed in here, and that of the device itself. */
export const ASIDE_KEY = 'downtown-abyss aside';
/** What is being written at the moment. If the page closes in between, the rest is done at the next start. */
export const PLAN_KEY = 'downtown-abyss sync-plan';
/** Milliseconds between two times that a run in progress is sent. */
const PACE = 60_000;
/** Runs that ended here and may be known elsewhere. */
const ENDED = 8;
/** Messages without an answer that are remembered. */
const SENT = 3;

interface Memory {
  /** The account that this progress belongs to. */
  owner: string;
  revision: number;
  /** Counts what this device has sent. */
  n: number;
  /** Null until the account knows this progress. */
  was: Told | null;
  /** Sent, but nobody has said yet that it arrived. One that seemed lost can still arrive after the next one. */
  sent: { by: string; n: number; was: Told }[];
  /** The last thing that each device has sent and that is in the state of the account. */
  seen: Told;
  /** When the run was kept that the account has, or 0. */
  ran: number;
  /** The account has a run that this version cannot read. It must not get lost. */
  strange: boolean;
  ended: RunSummary[];
  /** Everything was deleted or brought in from a file: what is here takes the place of what is there. Until something has arrived that was sent after this one. */
  instead?: number;
}

/** The four texts on the shelf that make up one progress. */
type Pile = Record<string, string | null>;
const PILE = [SAVE_KEY, RUN_KEY, MUSEUM_KEY, SYNC_KEY] as const;

interface Open {
  kept: Kept;
  open: RunSummary;
}

interface Here extends Progress {
  run: Open | null;
}

/**
 * `same`: nothing to do, or done. `later`: not while somebody plays. `old`: a newer version of the game has
 * written there. `both`: here and there is progress, and somebody has to say whether it belongs together.
 * `runs`: two different runs are in progress.
 */
export type Settled = 'same' | 'later' | 'old' | 'both' | 'runs' | 'room' | Trouble;
export type Answer = 'together' | 'theirs' | 'here' | 'there';

export interface Player {
  /** Nobody plays, and nothing is being written: another progress can take the place of this one. */
  idle(): boolean;
  /** The shelf has another progress now. */
  take(): void;
}

const object = (v: unknown): Told | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Told) : null);
const parse = (text: string | null): Told | null => {
  try {
    return object(JSON.parse(text ?? 'null'));
  } catch {
    return null;
  }
};
const begin = (owner: string): Memory => ({ owner, revision: 0, n: 0, was: null, sent: [], seen: {}, ran: 0, strange: false, ended: [] });
/** The name of a device in the counters. The same one may have been part of two accounts that are one now. */
const nameOf = (device: string, owner: string): string => `${device} ${owner.slice(0, 8)}`;

/** The later one of two copies of a run. The clocks of two devices may differ, but each one can count. */
const later = (a: Kept, b: Kept): boolean => (a.device === b.device ? b.n > a.n : b.at > a.at);

export class Saves {
  /** Two runs that somebody has to choose from. */
  runs: { here: RunSummary; there: RunSummary } | null = null;
  private busy: Promise<Settled> | null = null;
  private pushed = 0;

  constructor(
    private readonly shelf: Shelf,
    private readonly client: Client,
    private readonly ranked: Ranked,
    private readonly game: Player,
    private readonly now: () => number = Date.now,
  ) {}

  /** The page was closed while something was being written. */
  recover(): void {
    const plan = parse(this.shelf.read(PLAN_KEY));
    if (!plan) return this.shelf.remove(PLAN_KEY);
    // A game that is being played notices by itself that something else is there now.
    const idle = this.game.idle();
    if (this.write(plan as Pile) && idle) this.game.take();
  }

  private get memory(): Memory | null {
    const m = parse(this.shelf.read(SYNC_KEY)) as Partial<Memory> | null;
    if (!m || typeof m.owner !== 'string' || typeof m.revision !== 'number' || typeof m.n !== 'number') return null;
    const { owner, revision, n } = m;
    return {
      owner,
      revision,
      n,
      was: object(m.was),
      sent: Array.isArray(m.sent) ? m.sent : [],
      seen: object(m.seen) ?? {},
      ran: Number(m.ran) || 0,
      strange: m.strange === true,
      ended: Array.isArray(m.ended) ? m.ended : [],
      ...(typeof m.instead === 'number' && { instead: m.instead }),
    };
  }

  /** All of them or none. */
  private write(pile: Pile): boolean {
    const keys = Object.keys(pile);
    const before = keys.map((k) => [k, this.shelf.read(k)] as const);
    const put = (k: string, text: string | null): boolean => (text === null ? (this.shelf.remove(k), true) : this.shelf.write(k, text));
    if (!this.shelf.write(PLAN_KEY, JSON.stringify(pile))) {
      this.shelf.remove(PLAN_KEY);
      return false;
    }
    const done = keys.every((k) => put(k, pile[k]!));
    if (!done) {
      for (const [k] of before) this.shelf.remove(k);
      for (const [k, text] of before) put(k, text);
    }
    this.shelf.remove(PLAN_KEY);
    return done;
  }

  private here(): Here {
    const save = parseSave(this.shelf.read(SAVE_KEY));
    const kept = parseKept(parse(this.shelf.read(RUN_KEY)));
    const run = kept && save.open?.id === kept.id && !save.filed.includes(kept.id) ? { kept, open: save.open } : null;
    return { save, museum: loadMuseum(this.shelf, save), run };
  }

  /** A run has ended here, before it is taken off the shelf. */
  ended(run: RunSummary): void {
    const m = this.memory;
    if (m) this.shelf.write(SYNC_KEY, JSON.stringify({ ...m, ended: [...m.ended, run].slice(-ENDED) }));
  }

  /** Somebody has deleted all progress, or brought in another one. */
  replaced(): void {
    const m = this.memory;
    if (m) this.shelf.write(SYNC_KEY, JSON.stringify({ ...m, instead: m.n }));
  }

  /** Is the progress here that of the account, or of nobody yet? */
  private get ours(): boolean {
    const m = this.memory;
    return !m || m.owner === this.client.id;
  }

  private get aside(): Record<string, Pile> {
    return (parse(this.shelf.read(ASIDE_KEY)) ?? {}) as Record<string, Pile>;
  }

  /** What was put aside, but not that of this one. */
  private others(who: string): Record<string, Pile> {
    return Object.fromEntries(Object.entries(this.aside).filter(([k]) => k !== who));
  }

  /** Puts the progress here aside and brings back that of somebody else, or begins with nothing. Empty for the device itself. */
  private swap(to: string): boolean {
    const from = this.memory?.owner ?? '';
    if (from === to) return true;
    let pile = this.aside[to];
    const aside = { ...this.others(to), [from]: Object.fromEntries(PILE.map((k) => [k, this.shelf.read(k)])) };
    if (!pile) {
      // Somebody else, but the same screen and speaker.
      const { save } = this.here();
      const blank = defaultSave();
      const settings = { ...blank.settings, ...Object.fromEntries(OF_DEVICE.map((k) => [k, save.settings[k]])), lang: save.settings.lang };
      pile = { [SAVE_KEY]: JSON.stringify({ ...blank, settings, device: save.device }), [RUN_KEY]: null, [MUSEUM_KEY]: null, [SYNC_KEY]: to ? JSON.stringify(begin(to)) : null };
    }
    if (!this.write({ ...pile, [ASIDE_KEY]: Object.keys(aside).length ? JSON.stringify(aside) : null })) return false;
    this.game.take();
    return true;
  }

  /** The player has signed out. The progress stays, unless this device had one of its own that was kept apart. */
  left(): void {
    if (this.game.idle() && this.apart) this.swap('');
  }

  /** The account is gone. What is here belongs to nobody now. */
  forget(who: string): void {
    this.left();
    const aside = this.others(who);
    if (Object.keys(aside).length) this.shelf.write(ASIDE_KEY, JSON.stringify(aside));
    else this.shelf.remove(ASIDE_KEY);
    if (this.memory?.owner === who) this.shelf.remove(SYNC_KEY);
  }

  /** Is there something that comes back after signing out? */
  get apart(): boolean {
    return !!this.aside[''];
  }

  /** Sends the run in progress from time to time. `now` when it may be the last chance. Null when there was nothing to do. */
  async note(now = false): Promise<Settled | null> {
    // Only once it is clear that this progress belongs to the account.
    if (!this.client.player || !this.memory?.was || (!now && this.now() - this.pushed < PACE)) return null;
    this.pushed = this.now();
    return this.settle(undefined, true);
  }

  /** Brings both sides to the same state. One at a time, also with several windows. `quick` sends without asking first whether there is something new. */
  settle(answer?: Answer, quick = false): Promise<Settled> {
    const run = async (): Promise<Settled> => {
      await this.busy;
      const work = (): Promise<Settled> => this.round(answer, quick);
      const { locks } = navigator as { locks?: LockManager };
      return locks ? locks.request(SYNC_KEY, work) : work();
    };
    const mine = run().finally(() => {
      if (this.busy === mine) this.busy = null;
    });
    this.busy = mine;
    return mine;
  }

  private async round(answer: Answer | undefined, quick: boolean): Promise<Settled> {
    this.runs = null;
    // Another device may be faster, but not for ever.
    for (let k = 0; k < 4; k++) {
      const who = this.client.id;
      if (!this.client.player || !who) return 'over';
      const m = this.memory;
      const known = m && this.ours && !m.strange ? m.revision : 0;
      let there: Stored | Trouble = { revision: known, save: null, left: [], joined: [] };
      if (k > 0 || !quick || known === 0 || !m?.was || m.sent.length > 0) there = await this.client.stored(known);
      // What waits has to be put into something.
      if (typeof there !== 'string' && known > 0 && !there.save && there.left.length > 0) there = await this.client.stored(0);
      if (typeof there === 'string') return there;
      // Another window may have signed in somebody else since.
      if (this.client.id !== who) return 'over';
      const done = await this.meet(who, there, answer);
      if (done !== 'again') return done;
    }
    return 'later';
  }

  /** What is here meets what is there. */
  private async meet(who: string, there: Stored, answer?: Answer): Promise<Settled | 'again'> {
    const { shelf, game } = this;
    if ([there.save, ...there.left].some((s) => s && s.format > FORMAT)) return 'old';
    let m = this.memory;
    if (m && m.owner !== who && !there.joined.includes(m.owner)) {
      if (!game.idle()) return 'later';
      return this.swap(who) ? 'again' : 'room';
    }
    const here = this.here();
    const parts = there.save ? [there.save, ...there.left] : there.left;
    if (!m) {
      // It was put aside here before.
      if (this.aside[who]) {
        if (!game.idle()) return 'later';
        return this.swap(who) ? 'again' : 'room';
      }
      if (parts.some((s) => s.run || played(read(s.progress))) && played(here) && (!answer || answer === 'theirs')) {
        if (!answer) return 'both';
        if (!game.idle()) return 'later';
        return this.swap(who) ? 'again' : 'room';
      }
      m = begin(who);
    }
    const by = nameOf(here.save.device, who);
    const seen = Object.assign({}, m.seen, ...parts.map((s) => object(s.progress['seen']))) as Told;
    // The answer got lost, but it had arrived.
    const arrived = m.sent.filter((s) => Number(seen[s.by] ?? 0) >= s.n).at(-1);
    const was = arrived?.was ?? m.was;
    const instead = m.instead !== undefined && (arrived?.n ?? 0) <= m.instead;
    // Nobody misses it yet, and the next device should not have to ask.
    if (parts.length === 0 && there.revision === 0 && !instead && !played(here)) return 'same';

    // The account as it is there, with what waits from accounts that were joined into it.
    let account: Progress | null = null;
    let foreign: { kept: Kept | null; raw: Told } | null = null;
    for (const s of parts) {
      const p = read(s.progress);
      account = account ? together(p, account, { was: null }) : p;
      const raw = s.run;
      if (!raw) continue;
      if (!foreign) foreign = { kept: parseKept(raw['kept']), raw };
      else {
        const open = summary(raw);
        if (open) recordRun(account.save, open);
      }
    }
    // Nothing new there: it is what both had agreed on.
    const still = !there.save && there.left.length === 0;
    if (still && there.revision > 0 && was) account = read(was);

    let all: Progress;
    if (!account || instead) all = { save: structuredClone(here.save), museum: here.museum };
    else all = together(here, account, { was: was && read(was), ended: m.ended });
    all.save.open = null;

    const next = this.run(here, all, still || instead ? null : foreign, answer);
    if (next === 'runs') return 'runs';
    const { run, raw } = next;
    all.save.open = run?.open ?? null;

    /** Would anything change on this device? */
    const moved = !alike(all, here) || run?.kept.id !== here.run?.kept.id || (run && here.run && later(here.run.kept, run.kept));
    if (moved && !game.idle()) return 'later';

    const mine = tell(here);
    const told = raw ?? (run && { open: run.open, kept: run.kept, ticket: this.ranked.of(run.kept.id) ?? foreignTicket(foreign, run.kept.id) });
    const ran = run?.kept.at ?? 0;
    const news = instead || (still ? !was || !alike(here, read(was)) || ran !== m.ran : !there.save || there.left.length > 0 || !account || !alike(all, account) || JSON.stringify(told?.['kept'] ?? null) !== JSON.stringify(foreign?.raw['kept'] ?? null));
    let { revision } = there;
    let { n } = m;
    if (news) {
      n++;
      // `was` stays the old one until this has arrived.
      const sent: Memory = { ...m, owner: who, was, n, sent: [...m.sent, { by, n, was: mine }].slice(-SENT) };
      if (!shelf.write(SYNC_KEY, JSON.stringify(sent))) return 'room';
      seen[by] = n;
      const r = await this.client.store({ revision, format: FORMAT, progress: { ...tell(all), seen }, run: told ?? null, folded: there.left.map((l) => l.id) });
      if (r === 'changed') return 'again';
      if (typeof r === 'string') return r;
      ({ revision } = r);
    }

    // While that was on its way somebody may have begun to play. Then the next time finds out by itself that it has arrived.
    const now = this.here();
    const quiet = alike(now, here) && now.run?.kept.at === here.run?.kept.at;
    const fresh: Memory = { owner: who, revision, n, was: tell(all), sent: [], seen, ran, strange: raw !== null, ended: [] };
    if (!moved) {
      // The game may have gone on, but what was sent is what was here.
      const { ended = [], instead: since } = this.memory ?? {};
      const left: Memory = { ...fresh, ended: ended.filter((e) => !here.save.filed.includes(e.id ?? '')), ...(since !== undefined && since >= n && { instead: since }) };
      return shelf.write(SYNC_KEY, JSON.stringify(left)) ? 'same' : 'room';
    }
    if (!quiet || !game.idle()) return 'later';
    const pile: Pile = {
      [SAVE_KEY]: JSON.stringify(parseSave(JSON.stringify(all.save))),
      [MUSEUM_KEY]: JSON.stringify(dump(all.museum)),
      [RUN_KEY]: run ? JSON.stringify(run.kept) : null,
      [SYNC_KEY]: JSON.stringify(fresh),
    };
    if (!this.write(pile)) return 'room';
    // A run that is over in another place must not send what it had reached here.
    if (here.run && here.run.kept.id !== run?.kept.id && all.save.filed.includes(here.run.kept.id)) this.ranked.drop(here.run.kept.id);
    if (run && !this.ranked.has(run.kept.id)) this.ranked.adopt(run.kept.id, who, foreignTicket(foreign, run.kept.id));
    game.take();
    return 'same';
  }

  /** The run that can be gone on with. Other ones are counted as they are. */
  private run(here: Here, all: Progress, foreign: { kept: Kept | null; raw: Told } | null, answer?: Answer): { run: Open | null; raw: Told | null } | 'runs' {
    const { save } = all;
    const mine = here.run && !save.filed.includes(here.run.kept.id) ? here.run : null;
    const open = foreign && summary(foreign.raw);
    if (!foreign || !open || save.filed.includes(open.id ?? '')) return { run: mine, raw: null };
    if (!foreign.kept || foreign.kept.id !== open.id) {
      // From a version that builds another city. It stays there for whoever can go on with it, unless there is another run here now.
      if (!mine) return { run: null, raw: foreign.raw };
      if (mine.kept.id !== open.id) recordRun(save, open);
      return { run: mine, raw: null };
    }
    const theirs: Open = { kept: foreign.kept, open };
    if (!mine) return { run: theirs, raw: null };
    if (mine.kept.id === theirs.kept.id) return { run: later(mine.kept, theirs.kept) ? theirs : mine, raw: null };
    if (answer !== 'here' && answer !== 'there') {
      this.runs = { here: mine.open, there: open };
      return 'runs';
    }
    const [on, off] = answer === 'here' ? [mine, theirs] : [theirs, mine];
    recordRun(save, off.open);
    return { run: on, raw: null };
  }
}

/** What stood in the save about a run in progress. */
const summary = (raw: Told): RunSummary | null => parseSave(JSON.stringify({ open: raw['open'] })).open;
const foreignTicket = (foreign: { raw: Told } | null, id: string): unknown => (foreign && summary(foreign.raw)?.id === id ? (foreign.raw['ticket'] ?? null) : null);
