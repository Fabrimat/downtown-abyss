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
import { FILED, SAVE_KEY, defaultSave, parseSave, recordRun, type RunSummary } from '../save';
import type { Shelf } from '../shelf';
import type { Client, Stored, Trouble } from './client';
import { FORMAT, OF_DEVICE, alike, equal, played, read, tell, together, type Progress, type Told } from './merge';
import type { Ranked } from './ranked';

/** What this device knows about the state of the account. */
export const SYNC_KEY = 'downtown-abyss sync';
/** Progress of other accounts that were signed in here, and that of the device itself. */
export const ASIDE_KEY = 'downtown-abyss aside';
/** What is being written at the moment. If the page closes in between, the rest is done at the next start. */
export const PLAN_KEY = 'downtown-abyss sync-plan';
/** Milliseconds between two times that a run in progress is sent. */
const PACE = 60_000;
/** Milliseconds in which a page that goes away says so more than once. */
const MOMENT = 2000;
/** Messages without an answer that are remembered. */
const SENT = 6;
/** Bytes that the service takes. */
const LARGEST = { progress: 64 * 1024, run: 128 * 1024 };
const bytes = (v: unknown): number => new Blob([JSON.stringify(v)]).size;

interface Memory {
  /** The account that this progress belongs to. */
  owner: string;
  revision: number;
  /** Counts what this device has sent. */
  n: number;
  /** Null until the account knows this progress. */
  was: Told | null;
  /** Sent, but nobody has said yet that it arrived. One that seemed lost can still arrive after the next one. */
  sent: { by: string; n: number; was: Told; ran: number; over: Told[] }[];
  /** The last thing that each device has sent and that is in the state of the account. */
  seen: Told;
  /** When the run was kept that the account has, or 0. Below 0 if it was too large to send. */
  ran: number;
  /** The account has a run that this version cannot read. It must not get lost. */
  strange: boolean;
  /** Runs that have ended here and may be known elsewhere. */
  ended: RunSummary[];
  /** Everything was deleted or brought in from a file: what is here takes the place of what is there. Until something has arrived that was sent after this one. */
  instead?: number;
  /** The account is gone, or the progress here was deleted without it. Nobody will want this back. */
  gone?: boolean;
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
 * `runs`: two different runs are in progress. `refused`: too much, or the service wants none of it.
 * `other`: nobody is signed in, or somebody else than when it began.
 */
export type Settled = 'same' | 'later' | 'old' | 'both' | 'runs' | 'room' | 'refused' | 'other' | Trouble;
export type Answer = 'together' | 'theirs' | 'here' | 'there';

export interface Player {
  /** Nobody plays, and nothing is being written: another progress can take the place of this one. */
  idle(): boolean;
  /** The shelf has something new, or the progress of somebody else. */
  take(other: boolean): void;
  /** Does somebody play in another window? */
  elsewhere(): Promise<boolean>;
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
const nameOf = (device: string, owner: string): string => `${device} ${owner}`;

/** The later one of two copies of a run. The clocks of two devices may differ, but each one can count. */
const later = (a: Kept, b: Kept): boolean => (a.device === b.device ? b.n > a.n : b.at > a.at);

export class Saves {
  /** Two runs that somebody has to choose from. */
  runs: { here: RunSummary; there: RunSummary } | null = null;
  /** What is here was that of another account. */
  foreign = false;
  /** A run that counts for the boards was closed by a choice, and its result waits. */
  closed = false;
  /** The account that the progress here belongs to, as somebody has said since the page was opened. */
  private agreed = '';
  /** Somebody plays in another window. */
  private crowded = false;
  /** Counts how often somebody has left, or has put something else here that is not meant for the account. */
  private turn = 0;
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
    if (this.write(plan as Pile) && idle) this.game.take(false);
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
      ...(m.gone === true && { gone: true }),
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

  private remember(m: Memory): boolean {
    return this.shelf.write(SYNC_KEY, JSON.stringify(m));
  }

  /** Nobody plays, here or in another window. */
  private get idle(): boolean {
    return !this.crowded && this.game.idle();
  }

  /** A run has ended here, before it is taken off the shelf. */
  ended(run: RunSummary): void {
    const m = this.memory;
    if (m) this.remember({ ...m, ended: [...m.ended.filter((r) => r.id !== run.id), run].slice(-FILED) });
  }

  /** Somebody has deleted all progress, or brought in another one. `told`: the account that the question said this is about too, or empty. */
  replaced(told: string): void {
    const m = this.memory;
    if (m && this.shared && m.owner === told) return void this.remember({ ...m, instead: m.n });
    // Nobody is signed in, or the progress became that of the account while the question was open. So the account is not meant. It keeps what it has.
    // What somebody has said about the progress that was here before does not hold for this one.
    this.agreed = '';
    this.turn++;
    if (!m) return;
    if (this.apart) this.remember({ ...m, gone: true });
    else this.shelf.remove(SYNC_KEY);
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

  /** The runs that somebody can go on with after signing in or out. */
  waiting(): string[] {
    return Object.values(this.aside).map((pile) => String(parse(pile[RUN_KEY] ?? null)?.['id'] ?? ''));
  }

  /** Puts the progress here aside and brings back that of somebody else, or begins with nothing. Empty for the device itself. */
  private swap(to: string): boolean {
    const m = this.memory;
    const from = m?.owner ?? '';
    if (from === to) return true;
    let pile = this.aside[to];
    const aside = { ...this.others(to), ...(!m?.gone && { [from]: Object.fromEntries(PILE.map((k) => [k, this.shelf.read(k)])) }) };
    if (!pile) {
      // Somebody else, but the same screen and speaker.
      const { save } = this.here();
      const blank = defaultSave();
      const settings = { ...blank.settings, ...Object.fromEntries(OF_DEVICE.map((k) => [k, save.settings[k]])), lang: save.settings.lang };
      pile = { [SAVE_KEY]: JSON.stringify({ ...blank, settings, device: save.device }), [RUN_KEY]: null, [MUSEUM_KEY]: null, [SYNC_KEY]: to ? JSON.stringify(begin(to)) : null };
    }
    if (!this.write({ ...pile, [ASIDE_KEY]: Object.keys(aside).length ? JSON.stringify(aside) : null })) return false;
    this.game.take(true);
    return true;
  }

  /** Nobody is signed in. The progress stays, unless this device had one of its own that was kept apart. Asked again until nobody plays. */
  async left(): Promise<void> {
    this.agreed = '';
    this.turn++;
    if (this.apart) {
      if (!this.game.idle() || (await this.game.elsewhere())) return;
      if (this.game.idle() && !this.client.player) this.swap('');
    } else if (this.memory?.gone) this.shelf.remove(SYNC_KEY);
  }

  /** The account is gone. What is here belongs to nobody now. */
  async forget(who: string): Promise<void> {
    const aside = this.others(who);
    if (Object.keys(aside).length) this.shelf.write(ASIDE_KEY, JSON.stringify(aside));
    else this.shelf.remove(ASIDE_KEY);
    const m = this.memory;
    if (m?.owner === who) this.remember({ ...m, gone: true });
    await this.left();
  }

  /** Does the progress here belong to the account? Then whatever takes its place here does so there as well, see `replaced`. */
  get shared(): boolean {
    const m = this.memory;
    return !!this.client.player && !!m && !m.gone && m.owner === this.client.id;
  }

  /** Is there something that comes back after signing out? */
  get apart(): boolean {
    return !!this.aside[''];
  }

  /** Sends the run in progress from time to time. `now` when it may be the last chance. Null when there was nothing to do. */
  async note(now = false): Promise<Settled | null> {
    // Only once it is clear that this progress belongs to the account.
    if (!this.client.player || !this.ours || !this.memory?.was || this.now() - this.pushed < (now ? MOMENT : PACE)) return null;
    this.pushed = this.now();
    return this.settle(undefined, true);
  }

  /** Brings both sides to the same state. One at a time, also with several windows. `quick` sends without asking first whether there is something new. */
  settle(answer?: Answer, quick = false): Promise<Settled> {
    const { turn } = this;
    const run = async (): Promise<Settled> => {
      await this.busy;
      const work = (): Promise<Settled> => this.round(this.turn === turn ? answer : undefined, quick);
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
    const shown = this.runs;
    const { turn } = this;
    this.runs = null;
    // Another device may be faster, but not for ever.
    for (let k = 0; k < 4; k++) {
      const who = this.client.id;
      if (!this.client.player || !who) return 'other';
      const m = this.memory;
      const known = m && this.ours && !m.strange && !m.gone ? m.revision : 0;
      let there: Stored | Trouble = { revision: known, save: null, left: [], joined: [] };
      if (k > 0 || !quick || known === 0 || !m?.was || m.sent.length > 0) there = await this.client.stored(known);
      // What waits has to be put into something.
      if (typeof there !== 'string' && known > 0 && !there.save && there.left.length > 0) there = await this.client.stored(0);
      // The session has not ended by itself.
      if (this.turn !== turn) return 'other';
      if (typeof there === 'string') return there;
      this.crowded = await this.game.elsewhere();
      // Another window may have signed in somebody else since.
      if (this.client.id !== who || this.turn !== turn) return 'other';
      const done = await this.meet(who, there, answer, shown);
      if (done !== 'again') return done;
    }
    return 'later';
  }

  /** What is here meets what is there. */
  private async meet(who: string, there: Stored, answer: Answer | undefined, shown: Saves['runs']): Promise<Settled | 'again'> {
    const { ranked } = this;
    if ([there.save, ...there.left].some((s) => s && s.format > FORMAT)) return 'old';
    const here = this.here();
    const parts = there.save ? [there.save, ...there.left] : there.left;
    let m = this.memory;
    if (!m || m.gone || (m.owner !== who && !there.joined.includes(m.owner))) {
      const swap = (): Settled | 'again' => (!this.idle ? 'later' : this.swap(who) ? 'again' : 'room');
      // It was put aside here before.
      if (this.aside[who]) return swap();
      this.foreign = !!m && !m.gone;
      if (played(here) && (this.foreign || parts.some((s) => s.run || played(read(s.progress)))) && this.agreed !== who) {
        if (answer === 'theirs') return swap();
        if (answer !== 'together') return 'both';
        this.agreed = who;
      } else if (this.foreign && !played(here)) return swap();
      m = begin(who);
    }
    const by = nameOf(here.save.device, who);
    const seen = Object.assign({}, m.seen, ...parts.map((s) => object(s.progress['seen']))) as Told;
    // The answer got lost, but it had arrived.
    const arrived = m.sent.filter((s) => Number(seen[s.by] ?? 0) >= s.n).at(-1);
    const { was, ran: ranThen } = arrived ?? m;
    for (const raw of arrived?.over ?? []) this.count(who, raw);
    // The memory may be younger than this device in the account. A number that was there before would seem to have arrived.
    m.n = Math.max(m.n, Number(seen[by] ?? 0));
    const instead = m.instead !== undefined && (arrived?.n ?? 0) <= m.instead;
    // Nobody misses it yet, and the next device should not have to ask.
    if (parts.length === 0 && there.revision === 0 && !instead && !played(here)) return 'same';

    // The account as it is there, with what waits from accounts that were joined into it.
    let account: Progress | null = null;
    let foreign: Foreign | null = null;
    /** Runs that nobody goes on with, for the boards. */
    const over: Told[] = [];
    for (const s of parts) {
      const p = read(s.progress);
      account = account ? together(p, account, { was: null }) : p;
      const raw = s.run;
      if (!raw) continue;
      if (!foreign) foreign = { kept: parseKept(raw['kept']), raw };
      else {
        const open = summary(raw);
        if (!open) continue;
        recordRun(account.save, open);
        over.push(ending(raw));
      }
    }
    // Nothing new there: it is what both had agreed on.
    const still = parts.length === 0;
    if (still && there.revision > 0 && was) account = read(was);
    const before = new Set(still ? [] : account?.save.filed);

    let all: Progress;
    if (!account || instead) all = { save: structuredClone(here.save), museum: here.museum };
    else all = together(here, account, { was: was && read(was), ended: m.ended });
    all.save.open = null;

    /** The account knows this copy of the run. So whatever it has now is newer, also if that is none. */
    const settled = !still && !instead && here.run?.kept.at === ranThen;
    const next = this.run(settled ? null : here.run, all, still || instead ? null : foreign, ranThen, over, answer, shown);
    if (next === 'runs') return 'runs';
    const { run, raw } = next;
    all.save.open = run?.open ?? null;

    /** Would anything change on this device? */
    const moved = !alike(all, here) || run?.kept.id !== here.run?.kept.id || (run && here.run && run !== here.run && run.kept.at !== here.run.kept.at);
    let told = raw ?? (run && { open: run.open, kept: run.kept, ticket: ranked.of(run.kept.id) ?? ticketOf(foreign, run.kept.id) });
    let ran = run?.kept.at ?? 0;
    // Better the progress alone than nothing.
    if (!raw && told && bytes(told) > LARGEST.run) [told, ran] = [null, -ran];
    const news = instead || (still ? !was || !alike(here, read(was)) || ran !== ranThen : !there.save || there.left.length > 0 || !account || !alike(all, account) || !equal(told?.['kept'] ?? null, foreign?.raw['kept'] ?? null));
    let { revision } = there;
    let { n } = m;
    if (news) {
      n++;
      const progress = { ...tell(all), seen: { ...seen, [by]: n } };
      if (bytes(progress) > LARGEST.progress) return 'refused';
      // `was` stays the old one until this has arrived.
      const sent = [...m.sent.filter((s) => s.n > (arrived?.n ?? 0)), { by, n, was: tell(here), ran, over }].slice(-SENT);
      const { instead: since, ...rest } = m;
      if (!this.remember({ ...rest, owner: who, was, ran: ranThen, n, sent, ...(instead && { instead: since }) })) return 'room';
      const r = await this.client.store({ revision, format: FORMAT, progress, run: told, folded: there.left.map((l) => l.id) });
      this.crowded = await this.game.elsewhere();
      // Somebody has signed out meanwhile, or another account is here. What was sent stands in the memory of the one it belongs to, if there still is one.
      const after = this.memory;
      if (this.client.id !== who || after?.owner !== who || after.n !== n || after.gone) return 'other';
      if (r === 'changed') return 'again';
      if (typeof r === 'string') return r === 'no' ? 'refused' : r;
      ({ revision } = r);
      seen[by] = n;
      for (const raw of over) this.count(who, raw);
    }

    // Somebody plays, or has begun to while that was on its way. Then the next time finds out by itself that it has arrived.
    const now = this.here();
    const quiet = alike(now, here) && now.run?.kept.at === here.run?.kept.at;
    const fresh: Memory = { owner: who, revision, n, was: tell(all), sent: [], seen, ran, strange: raw !== null, ended: [] };
    if (!moved) {
      // The game may have gone on, but what was sent is what was here.
      const { ended = [], instead: since } = this.memory ?? {};
      return this.remember({ ...fresh, ended: ended.filter((e) => !here.save.filed.includes(e.id ?? '')), ...(since !== undefined && since >= n && { instead: since }) }) ? 'same' : 'room';
    }
    if (!quiet || !this.idle) return 'later';
    const pile: Pile = {
      [SAVE_KEY]: JSON.stringify(parseSave(JSON.stringify(all.save))),
      [MUSEUM_KEY]: JSON.stringify(dump(all.museum)),
      [RUN_KEY]: run ? JSON.stringify(run.kept) : null,
      [SYNC_KEY]: JSON.stringify(fresh),
    };
    if (!this.write(pile)) return 'room';
    // A run that is over, or goes on, in another place must not send what it had reached here.
    if (here.run && run?.kept.id !== here.run.kept.id && (settled || before.has(here.run.kept.id))) ranked.drop(here.run.kept.id);
    if (run && run !== here.run) ranked.adopt(run.kept.id, who, ticketOf(foreign, run.kept.id));
    this.game.take(false);
    return 'same';
  }

  /** A run is over that nobody has ended. If it counts for the boards, its result is sent from here. */
  private count(who: string, raw: Told): void {
    const id = summary(raw)?.id;
    if (!id) return;
    this.ranked.adopt(id, who, raw['ticket']);
    if (!this.ranked.has(id)) return;
    this.ranked.finish(id);
    this.closed = true;
  }

  /** The run that can be gone on with. Other ones are counted as they are, and go to `over`. */
  private run(here: Open | null, { save }: Progress, foreign: Foreign | null, ranThen: number, over: Told[], answer: Answer | undefined, shown: Saves['runs']): { run: Open | null; raw: Told | null } | 'runs' {
    const mine = here && !save.filed.includes(here.kept.id) ? here : null;
    const open = foreign && summary(foreign.raw);
    if (!foreign || !open || save.filed.includes(open.id ?? '')) return { run: mine, raw: null };
    if (!foreign.kept || foreign.kept.id !== open.id) {
      // From a version that builds another city. It stays there for whoever can go on with it, unless there is another run here now.
      if (!mine) return { run: null, raw: foreign.raw };
      if (mine.kept.id !== open.id) {
        recordRun(save, open);
        over.push(ending(foreign.raw));
      }
      return { run: mine, raw: null };
    }
    const theirs: Open = { kept: foreign.kept, open };
    if (!mine) return { run: theirs, raw: null };
    // The account may still have the copy that this one goes on from. Then no clock has to be asked.
    if (mine.kept.id === theirs.kept.id) return { run: theirs.kept.at !== ranThen && later(mine.kept, theirs.kept) ? theirs : mine, raw: null };
    // The answer is about the two that were shown.
    const asked = shown !== null && shown.here.id === mine.open.id && shown.there.id === open.id;
    if (!asked || (answer !== 'here' && answer !== 'there')) {
      this.runs = { here: mine.open, there: open };
      return 'runs';
    }
    const [on, off] = answer === 'here' ? [mine, theirs] : [theirs, mine];
    recordRun(save, off.open);
    over.push(off === theirs ? ending(foreign.raw) : { open: off.open, ticket: this.ranked.of(off.kept.id) });
    return { run: on, raw: null };
  }
}

/** The run that the account has. `kept` is null when this version cannot go on with it. */
interface Foreign {
  kept: Kept | null;
  raw: Told;
}

/** All that is needed of a run that nobody goes on with. */
const ending = ({ open, ticket }: Told): Told => ({ open, ticket: ticket ?? null });
/** What stood in the save about a run in progress. */
const summary = (raw: Told): RunSummary | null => parseSave(JSON.stringify({ open: raw['open'] })).open;
const ticketOf = (foreign: Foreign | null, id: string): unknown => (foreign && summary(foreign.raw)?.id === id ? (foreign.raw['ticket'] ?? null) : null);
