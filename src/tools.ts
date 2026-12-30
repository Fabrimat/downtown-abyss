/**
 * The door to the developer tools. The tools themselves are in `src/dev`, and are only loaded, together
 * with a copy of the game in which every number can be changed, when the page is opened with ?dev. In
 * that copy `src/dev/tools.ts` stands in the place of this file. See docs/tools.md.
 */
import type { Save } from './save';
import { shelf } from './shelf';
import type { Game, GameOptions } from './sim/game';
import type { View } from './render/view';

/** What the tools get to work with. */
export interface Handle {
  readonly app: HTMLElement;
  readonly view: View;
  readonly save: Save;
  readonly game: Game;
  readonly mode: 'title' | 'play' | 'map' | 'tour' | 'paused' | 'over';
  /** Name of the city, if it has one. */
  readonly city: string;
  /** Begins a new run. */
  start(): void;
  /** Puts the run away as it is, and stops keeping books about it. */
  keep(): void;
  unbook(): void;
  /** Applies the settings again, the graphics included. */
  refit(): void;
}

export interface Tools {
  /** Nothing that happens now may count. */
  readonly marked: boolean;
  /** Storage in which a session that does not count leaves no traces. */
  readonly storage: Pick<Storage, 'getItem' | 'setItem'>;
  attach(h: Handle): void;
  /** Lets time pass, in steps of its own. Returns how much of it. */
  run(dt: number, step: (dt: number) => void): number;
  /** The day it is for the next run, like 10-31. Empty for that of the device. */
  readonly date: string;
  /** Where the next run begins, if the tools have a say in it. */
  opening(): Partial<Pick<GameOptions, 'seed' | 'x' | 'z' | 'mass'>>;
  /** Back at the title screen. */
  home(): void;
}

/** Null in the game that everybody plays. */
export const tools: Tools | null = null;

const KEY = 'downtown-abyss dev';

function flag(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

/** Reads the address. ?dev opens the tools from now on, ?dev=reset forgets everything they know, ?dev=off closes them for good. */
function asked(): boolean {
  const url = new URL(location.href);
  const how = url.searchParams.get('dev');
  if (how === null) return flag() === 'on';
  try {
    if (how === 'reset') for (const k of Object.keys(localStorage)) if (k.startsWith(`${KEY} `)) localStorage.removeItem(k);
    if (how === 'off') localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, 'on');
    // Once is enough: the page may be loaded again.
    url.searchParams.delete('dev');
    history.replaceState(history.state, '', url);
  } catch {
    // Without storage the address has to say it every time.
  }
  return how !== 'off';
}

/** The line in the settings. Everything about the tools is in English only, so it is not in `src/lang`. */
export const DOOR = { title: 'Developer tools', note: 'Numbers and shortcuts for testing', open: 'Open', close: 'Close' } as const;

/** Has somebody opened the tools on this device before? Only then is there a switch for them. */
export const known = (): boolean => flag() !== null;

/** Opens or closes the tools, which takes a fresh page. A run in progress is kept on the way. */
export function turn(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    return;
  }
  location.reload();
}

/** Closes the tools as if they had never been open: only ?dev brings them back. Changed values wait until then. */
export function leave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Then the address asked for them, and does not any more.
  }
  const url = new URL(location.href);
  url.searchParams.delete('dev');
  history.replaceState(history.state, '', url);
  location.reload();
}

/** The key left of the 1, or F2. */
export const isKey = (e: KeyboardEvent): boolean => (e.code === 'F2' || e.code === 'Backquote') && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement);

/** Starts the game: this one, or the copy with the tools. */
export function launch(boot: () => Promise<void>): void {
  if (!asked()) {
    if (known()) window.addEventListener('keydown', (e) => isKey(e) && turn(true));
    void boot();
    return;
  }
  const again = `${KEY} again`;
  import('./main?tune').then(
    () => shelf.remove(again),
    (e: unknown) => {
      console.error(e);
      // With changed values one more try leaves them out. If that is no better there is no copy here, for example offline.
      if (shelf.read(`${KEY} trial`) !== null && shelf.read(again) === null && shelf.write(again, '1')) return location.reload();
      shelf.remove(again);
      void boot();
    },
  );
}
