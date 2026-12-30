/**
 * The online part: an entry among the files on the title, and the page of the account behind it.
 * Only a build with an address for it has any of this, see docs/online.md.
 */
import './online.css';
import { date } from '../lang';
import { loadSave, type RunSummary, type Save } from '../save';
import type { Shelf } from '../shelf';
import { el, icon, type Child } from '../ui/dom';
import { svg } from '../ui/icons';
import { button } from '../ui/parts';
import { BUILD_LABEL } from '../update';
import { picture } from './avatars';
import { boardsPage } from './boards';
import { Client, SESSION_KEY, returned, type Outcome, type Result, type Ticket, type Verdict } from './client';
import { profilePage } from './profile';
import { Keeper, progressLines } from './progress';
import { Ranked } from './ranked';
import { Saves, type Player } from './saves';
import { say, type Word } from './words';

/** What the menus lend to the pages. */
export interface Host {
  /** Shows a page. `back` is the way out of it, or null for the title. `again` draws it anew, in another language. */
  open(again: () => void, name: string, back: (() => void) | null, ...kids: Child[]): void;
  /** A question before something that cannot be undone. */
  ask(title: string, lines: readonly string[], yes: string, no: () => void, run: () => void): void;
  /** What a button does, with its click. */
  tap(run: () => void): () => void;
}

/** What the game does for a run that counts. */
export interface Game extends Pick<Player, 'idle'> {
  /** Begins a run with hunger in this city, and gives its name. Empty when it cannot begin now. */
  begin(city: Pick<Ticket, 'seed' | 'season' | 'on'>): string;
  /** The name of the run that can be gone on with, also in another window, or empty. */
  left(): string;
  /** A run that could not be gone on with when the page was opened. */
  cut: RunSummary | null;
  /** The shelf has this save now, with a run and a museum. `other` when it is the progress of somebody else. */
  take(now: Save, other: boolean): void;
  /** A run is in progress in this window. */
  playing(): boolean;
}

/** What every page needs. */
export interface Part {
  host: Host;
  client: Client;
  ranked: Ranked;
  game: Game;
  saves: Saves;
  keeper: Keeper;
}

const SIGN = svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.500-8 8-8s8 3 8 8z"/>');

/** What is said after coming back. */
const ENDED: Record<Outcome, Word> = { in: 'signed_in', cancelled: 'cancelled', late: 'late', room: 'room', failed: 'failed', away: 'away', busy: 'busy', over: 'failed', no: 'failed' };

/** Exactly the address that the service knows: nothing behind it, and the page itself is not named. */
const home = (): string => location.origin + location.pathname.replace(/index\.html$/, '');

/** Every window in which somebody plays holds a lock with this name and one of its own. */
const PLAYING = 'downtown-abyss playing ';
/** Milliseconds that signing out waits for the last progress. */
const LAST = 3000;

interface Job {
  during: Word;
  done: Promise<Word>;
}

/** Looks again at the page that was opened last, after another window or an earlier visit has come in between. */
let lookAgain: (news?: Word) => void = () => undefined;
/** Says anew how it stands with the progress. */
let redraw = (): void => undefined;

function page(o: Part, news: Word | null = null, job?: Job): void {
  const { host: h, client, ranked, saves, keeper } = o;
  /** The last thing that happened. It stays until something else does. */
  let told = news;
  /** What is not finished yet. It goes along when the page is drawn anew. */
  let running = job;
  /** Counts what was begun, so that a late answer to something older says nothing any more. */
  let turn = 0;
  const box = el('div', 'form');
  box.tabIndex = -1;
  const progress = progressLines(o);
  redraw = progress.draw;
  /** The ways to the other pages, for those that this service has. */
  const ways = el('div', 'form ways');
  const mark = el('p', 'test-mark');
  mark.hidden = true;
  const status = el('p', 'aside');
  status.setAttribute('role', 'status');

  const put = (...kids: Child[]): void => {
    // Whoever uses a keyboard stays in this part of the page when its buttons change.
    const inside = box.contains(document.activeElement);
    box.replaceChildren(...kids.filter((k) => k !== null));
    if (inside) (box.querySelector('button') ?? box).focus({ preventScroll: true });
  };
  const door = (what: 'sign_out' | 'remove', run: () => void): HTMLElement => {
    const b = button(say(what), h.tap(run));
    const note = el('small', '', say(`${what}_note`));
    note.id = `account-${what}`;
    b.setAttribute('aria-describedby', note.id);
    return el('div', 'line', el('div', '', note), b);
  };
  const who = (): HTMLElement => {
    const { player } = client;
    const note = !player ? say('why') : player.since ? say('since').replace('{day}', date(player.since)) : '';
    return el('div', 'line', el('div', '', el('b', '', say(player ? 'in' : 'out')), note ? el('small', '', note) : null));
  };
  const markTest = (test: boolean): void => {
    mark.hidden = !test;
    mark.replaceChildren(el('b', '', say('test')), ` ${say('test_note')}`);
  };
  const back = (news: Word | null = null): void => page(o, news);
  const way = (name: string, note: string, open: string, about: string, run: () => void, before: HTMLElement | null = null): HTMLElement => {
    const b = button(open, h.tap(run));
    b.setAttribute('aria-label', `${open}: ${about}`);
    return el('div', 'line', before, el('div', '', el('b', '', name), el('small', '', note)), b);
  };
  const lead = (boards: boolean): void => {
    const { mine, player } = client;
    const at = [...ways.querySelectorAll('button')].findIndex((b) => b === document.activeElement);
    ways.replaceChildren(
      ...(player && mine ? [way(mine.name, say('profile_note'), say('profile_open'), say('profile'), () => profilePage(o, back), picture(mine.avatar, mine.name))] : []),
      ...(boards ? [way(say('boards'), say('boards_note'), say('boards_open'), say('boards'), () => boardsPage(o, () => back()))] : []),
    );
    // Whoever uses a keyboard stays where they were.
    if (at >= 0) [...ways.querySelectorAll('button')].at(at)?.focus({ preventScroll: true });
  };

  const work = async (job: Job): Promise<void> => {
    turn++;
    running = job;
    status.textContent = say(job.during);
    // On the way in it is neither one nor the other.
    put(job.during === 'signing_in' ? null : who());
    ways.replaceChildren();
    told = await job.done;
    running = undefined;
    // What is less than a second old does not have to be asked again.
    if (box.isConnected) await look(told === 'signed_in');
  };

  const leave = async (): Promise<Word> => {
    // What is new here goes along, but nobody waits long for it.
    await Promise.race([saves.note(true), new Promise((go) => setTimeout(go, LAST))]);
    const heard = await client.signOut();
    await saves.left();
    return heard ? 'signed_out' : 'signed_out_here';
  };
  const signOut = (): void => void work({ during: 'asking', done: leave() });
  const remove = (): void => {
    const removal = client.removal();
    const { id } = client;
    const done = async (): Promise<Word> => {
      const r = await removal();
      if (r === 'gone') {
        ranked.forget(id);
        await saves.forget(id);
      }
      return r === 'gone' || r === 'busy' ? r : r === 'over' ? 'over_before' : 'kept';
    };
    h.ask(say('remove_sure'), [say('remove_what'), say(saves.apart ? 'remove_apart' : 'remove_stays')], say('remove_do'), () => back(), () => page(o, null, { during: 'asking', done: done() }));
  };

  const signedIn = async (test: boolean, sure: boolean): Promise<void> => {
    markTest(test);
    put(who(), door('sign_out', signOut), door('remove', remove));
    const mine = ++turn;
    const [answer, meta] = await Promise.all([sure ? ('in' as const) : client.check(), client.meta()]);
    if (mine !== turn || !box.isConnected) return;
    if (answer === 'in') {
      status.textContent = told ? say(told) : '';
      // Not the buttons: one of them may have the focus.
      box.firstElementChild?.replaceWith(who());
      lead(typeof meta !== 'string' && meta.boards);
    } else if (answer === 'over') {
      told = 'over';
      await look();
    } else status.textContent = say(told ?? answer);
  };

  const signedOut = async (): Promise<void> => {
    put(who());
    ways.replaceChildren();
    const mine = ++turn;
    const meta = await client.meta();
    if (mine !== turn || !box.isConnected) return;
    if (typeof meta === 'string') {
      status.textContent = say(told ?? (meta === 'over' ? 'no' : meta));
      const again = (): void => {
        told = null;
        void look();
      };
      put(who(), button(say('again'), h.tap(again)));
      return;
    }
    markTest(meta.test);
    status.textContent = told ? say(told) : '';
    let leaving = false;
    const go = async (): Promise<void> => {
      // Twice would keep the text of one try and leave with the other.
      if (leaving) return;
      leaving = true;
      const to = await client.leave(home(), meta.test);
      if (to) location.assign(to);
      else {
        leaving = false;
        status.textContent = say('room');
      }
    };
    put(who(), button(say(meta.test ? 'sign_in_test' : 'sign_in'), h.tap(() => void go()), { kind: 'main' }));
    lead(meta.boards);
  };

  /** Shows how things stand, and asks the service whether it agrees. */
  const look = (sure = false): Promise<void> => {
    const { player } = client;
    status.textContent = say(told ?? 'asking');
    progress.draw();
    if (player) keeper.soon();
    return player ? signedIn(player.test, sure) : signedOut();
  };

  lookAgain = (news) => {
    if (!box.isConnected || running) return;
    told = news ?? null;
    void look();
  };
  h.open(() => page(o, told, running), say('title'), null, mark, status, box, progress.box, ways);
  void (job ? work(job) : look());
}

/** What is said about a result, once there is an answer. */
function verdict(v: Verdict | 'other' | null): string {
  if (v === null || v === 'lost') return say('sent_lost');
  if (v === 'rejected') return say('sent_rejected');
  if (v === 'old') return say('sent_old');
  if (v === 'over') return say('sent_out');
  if (v === 'other') return say('sent_other');
  if (v === 'busy') return say('sent_wait');
  if (typeof v === 'string') return say('sent_later');
  const { day, yesterday, week, all } = v.ranks;
  if (day) return say('sent_day').replace('{n}', String(day));
  if (yesterday) return say('sent_yesterday').replace('{n}', String(yesterday));
  return week && all ? say('sent_open').replace('{n}', String(week)).replace('{m}', String(all)) : say('sent');
}

/** What the game tells the online part. */
export interface Online {
  /** Adds the entry to the files of the title. Called every time the title has been drawn. */
  entry(screen: HTMLElement, h: Host): void;
  /** A new run begins, and what was left has been counted as it was. */
  started(): void;
  /** The run has been kept, or is over. Nothing happens unless it counts for the boards. */
  note(run: string, result: Result, over?: boolean): void;
  /** This run is over, and is about to be counted. */
  ended(run: RunSummary): void;
  /** Progress has been kept. `now` when it may be the last time. */
  kept(now: boolean): void;
  /** All progress has been deleted, or another one was brought in. */
  replaced(): void;
  /** There is something new for the other devices. */
  sync(): void;
  /** A run begins or goes on in this window. */
  playing(): void;
  /** Says on a page about all progress that it is not only that of this device. `all` when it is about to be replaced everywhere. */
  warn(screen: HTMLElement, all: boolean): void;
  /** Adds what became of the last run to the report about it. Called every time that has been drawn. */
  report(screen: HTMLElement, run: string): void;
}

export function connect(base: string, shelf: Shelf, game: Game): Online {
  const client = new Client(base, shelf);
  const ranked = new Ranked(shelf, client, BUILD_LABEL.slice(0, 40));
  let back = returned(location.hash);
  // The code works once, and only together with what this browser has kept. It has no business in the address all the same.
  if (back) history.replaceState(history.state, '', location.pathname + location.search);
  const { locks } = navigator as { locks?: LockManager };
  const here = PLAYING + crypto.randomUUID();
  let held = false;
  const playing = (): void => {
    if (held || !game.playing()) return;
    held = true;
    const done = locks?.request(here, async () => {
      while (game.playing()) await new Promise((go) => setTimeout(go, 2000));
    });
    void Promise.resolve(done).finally(() => {
      held = false;
      playing();
    });
  };
  const elsewhere = async (): Promise<boolean> => {
    const { held: all = [] } = (await locks?.query()) ?? {};
    return all.some(({ name = '' }) => name.startsWith(PLAYING) && name !== here);
  };
  const saves = new Saves(shelf, client, ranked, { idle: () => game.idle(), take: (other) => game.take(loadSave(shelf), other), elsewhere });
  let note = el('small');
  const keeper = new Keeper(saves, client, () => {
    note.textContent = state();
    redraw();
    if (saves.closed) {
      saves.closed = false;
      void ranked.send();
    }
    if (client.player) return;
    void saves.left();
    if (keeper.how === 'over') lookAgain('over');
  });
  const state = (): string => say(!client.player ? 'out' : keeper.how === 'both' || keeper.how === 'runs' ? 'progress_question' : 'in');
  const changed = (): void => {
    client.mine = null;
    note.textContent = state();
    lookAgain();
    void keeper.sync();
  };
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === null) changed();
  });
  // The browser had put the page aside as it was, for example before signing in.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) changed();
  });
  // Somebody comes back, perhaps from another device.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && client.player && game.idle()) keeper.soon();
  });
  /** Sends what is over and still here. Without any, nobody is asked. */
  const settle = (): void => {
    ranked.settle(game.left(), ...saves.waiting());
    if (client.player) void ranked.send();
  };
  saves.recover();
  settle();
  if (game.cut) saves.ended(game.cut);
  playing();

  /** The run that ended last, and what is known about its result. */
  let sent: { run: string; answer?: Promise<Verdict | 'other' | null> } | null = null;
  return {
    entry(screen, h) {
      const o: Part = { host: h, client, ranked, game, saves, keeper };
      note = el('small', '', state());
      const b = el('button', 'dossier account', icon(SIGN), el('b', '', say('title')), ' ', note);
      b.type = 'button';
      b.addEventListener('click', h.tap(() => page(o)));
      screen.querySelector('.files .settings')?.before(b);
      if (!back) {
        if (client.player) keeper.soon();
        // Not before the title stands.
        else setTimeout(() => void saves.left());
        return;
      }
      const done = client.finish(back).then((r) => {
        if (r === 'in') {
          // First what waited for this player, or a run that can still be gone on with would be over.
          void keeper.sync().then(settle);
        }
        return ENDED[r];
      });
      back = null;
      page(o, null, { during: 'signing_in', done });
    },
    started: settle,
    note(run, result, over = false) {
      if (!ranked.has(run)) return;
      ranked.note(run, result, over);
      if (over) sent = { run };
    },
    ended: (run) => saves.ended(run),
    kept: (now) => void keeper.note(now),
    replaced() {
      saves.replaced();
      void keeper.sync();
    },
    sync: () => void keeper.sync(),
    playing,
    warn(screen, all) {
      if (!saves.shared) return;
      const line = el('p', all ? '' : 'aside', say(all ? 'progress_all' : 'progress_where'));
      if (all) screen.querySelector('.question .go')?.before(line);
      else screen.querySelector('.aside')?.after(line);
    },
    report(screen, run) {
      const mine = sent;
      if (mine?.run !== run) return;
      const line = el('p', 'aside sent', say('sending'));
      line.setAttribute('role', 'status');
      screen.querySelector('.result')?.after(line);
      // Once, also when the report is drawn anew in another language.
      mine.answer ??= ranked.send(run);
      void mine.answer.then((answer) => (line.textContent = verdict(answer)));
    },
  };
}
