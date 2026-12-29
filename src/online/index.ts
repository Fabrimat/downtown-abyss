/**
 * The online part: an entry among the files on the title, and the page of the account behind it.
 * Only a build with an address for it has any of this, see docs/online.md.
 */
import './online.css';
import { date } from '../lang';
import type { Shelf } from '../shelf';
import { el, icon, type Child } from '../ui/dom';
import { svg } from '../ui/icons';
import { button } from '../ui/parts';
import { Client, SESSION_KEY, returned, type Outcome } from './client';
import { say, type Word } from './words';

/** What the menus lend to the page. */
export interface Host {
  /** Shows a page with the way back to the title. `again` draws it anew, in another language. */
  open(again: () => void, name: string, ...kids: Child[]): void;
  /** A question before something that cannot be undone. */
  ask(title: string, lines: readonly string[], yes: string, no: () => void, run: () => void): void;
  /** What a button does, with its click. */
  tap(run: () => void): () => void;
}

const SIGN = svg('<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3.500-8 8-8s8 3 8 8z"/>');

/** What is said after coming back. */
const ENDED: Record<Outcome, Word> = { in: 'signed_in', cancelled: 'cancelled', late: 'late', room: 'room', failed: 'failed', away: 'away', busy: 'busy', over: 'failed', no: 'failed' };

/** Exactly the address that the service knows: nothing behind it, and the page itself is not named. */
const home = (): string => location.origin + location.pathname.replace(/index\.html$/, '');

interface Job {
  during: Word;
  done: Promise<Word>;
}

/** Looks again at the page that was opened last, after another window or an earlier visit has come in between. */
let lookAgain = (): void => undefined;

function page(h: Host, client: Client, news: Word | null = null, job?: Job): void {
  /** The last thing that happened. It stays until something else does. */
  let told = news;
  /** What is not finished yet. It goes along when the page is drawn anew. */
  let running = job;
  /** Counts what was begun, so that a late answer to something older says nothing any more. */
  let turn = 0;
  const box = el('div', 'form');
  box.tabIndex = -1;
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

  const work = async (job: Job): Promise<void> => {
    turn++;
    running = job;
    status.textContent = say(job.during);
    put(who());
    told = await job.done;
    running = undefined;
    // What is less than a second old does not have to be asked again.
    if (box.isConnected) await look(told === 'signed_in');
  };

  const signOut = (): void => void work({ during: 'asking', done: client.signOut().then((heard) => (heard ? 'signed_out' : 'signed_out_here')) });
  const remove = (): void => {
    const removal = client.removal();
    h.ask(
      say('remove_sure'),
      [say('remove_what'), say('remove_stays')],
      say('remove_do'),
      () => page(h, client),
      () => page(h, client, null, { during: 'asking', done: removal().then((r) => (r === 'gone' || r === 'busy' ? r : r === 'over' ? 'over_before' : 'kept')) }),
    );
  };

  const signedIn = async (test: boolean, sure: boolean): Promise<void> => {
    markTest(test);
    put(who(), door('sign_out', signOut), door('remove', remove));
    if (sure) return;
    const mine = ++turn;
    const answer = await client.check();
    if (mine !== turn || !box.isConnected) return;
    if (answer === 'in') {
      status.textContent = told ? say(told) : '';
      // Not the buttons: one of them may have the focus.
      box.firstElementChild?.replaceWith(who());
    } else if (answer === 'over') {
      told = 'over';
      await look();
    } else status.textContent = say(told ?? answer);
  };

  const signedOut = async (): Promise<void> => {
    put(who());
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
  };

  /** Shows how things stand, and asks the service whether it agrees. */
  const look = (sure = false): Promise<void> => {
    const { player } = client;
    status.textContent = say(told ?? 'asking');
    return player ? signedIn(player.test, sure) : signedOut();
  };

  lookAgain = () => {
    if (!box.isConnected || running) return;
    told = null;
    void look();
  };
  h.open(() => page(h, client, told, running), say('title'), mark, status, box);
  void (job ? work(job) : look());
}

/** Adds the entry to the files of the title. Called every time the title has been drawn. */
export type Entry = (screen: HTMLElement, h: Host) => void;

export function connect(base: string, shelf: Shelf): Entry {
  const client = new Client(base, shelf);
  let back = returned(location.hash);
  // The code works once, and only together with what this browser has kept. It has no business in the address all the same.
  if (back) history.replaceState(history.state, '', location.pathname + location.search);
  const state = (): string => say(client.player ? 'in' : 'out');
  let note = el('small');
  const changed = (): void => {
    note.textContent = state();
    lookAgain();
  };
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === null) changed();
  });
  // The browser had put the page aside as it was, for example before signing in.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) changed();
  });
  return (screen, h) => {
    note = el('small', '', state());
    const b = el('button', 'dossier account', icon(SIGN), el('b', '', say('title')), ' ', note);
    b.type = 'button';
    b.addEventListener('click', h.tap(() => page(h, client)));
    screen.querySelector('.files .settings')?.before(b);
    if (!back) return;
    const done = client.finish(back).then((o) => ENDED[o]);
    back = null;
    page(h, client, null, { during: 'signing_in', done });
  };
}
