/** What the player gets to know about playing without a connection: is the copy complete, and can the game be installed? */

/** `off` means that this page never keeps a copy, for example while developing. */
export type CopyState = 'off' | 'saving' | 'ready' | 'failed';
/** The first three come from the worker, see sw.template.js. */
export type Trouble = 'full' | 'lost' | 'host' | 'insecure' | 'blocked';

/** Where things stand. The words for it are in src/lang. */
export interface OfflineState {
  state: CopyState;
  /** Only means something after a failure. */
  why: Trouble;
}

/** Before the first copy is tried again. Doubles every time. */
const REST = 30_000;
const LONGEST = 15 * 60_000;

export class OfflineCopy {
  state: CopyState = 'off';
  private why: Trouble | '' = '';
  private rest = REST;
  private timer = 0;
  changed: () => void = () => undefined;

  /** `again` starts another attempt. */
  constructor(private readonly again: () => void) {}

  /** The browser does not even try. */
  refuse(why: Trouble): void {
    this.set('failed', why);
  }

  /** A worker has given up. Only matters as long as there is no other copy. */
  gaveUp(why: Trouble): void {
    this.why = why;
  }

  /** Works out where things stand. Call whenever something about the workers has changed. */
  look(r: ServiceWorkerRegistration): void {
    if (r.active) this.ask(r.active);
    // One that has just failed can still be in its place.
    else if (r.waiting || (r.installing && r.installing.state !== 'redundant')) this.set('saving');
    else this.set('failed', this.why || 'host');
  }

  /** The worker counts its files, and gets those that are gone. */
  private ask(worker: ServiceWorker): void {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e: MessageEvent<'ready' | 'saving' | Trouble>) => {
      if (e.data === 'ready' || e.data === 'saving') this.set(e.data);
      else this.set('failed', e.data);
      if (e.data !== 'saving') port1.close();
    };
    worker.postMessage('whole', [port2]);
  }

  private set(state: CopyState, why: Trouble | '' = ''): void {
    clearTimeout(this.timer);
    if (state === 'ready') this.rest = REST;
    if (state === 'failed' && this.retries(why)) {
      this.timer = window.setTimeout(this.again, this.rest);
      this.rest = Math.min(LONGEST, this.rest * 2);
    }
    if (state === this.state && why === this.why) return;
    this.state = state;
    this.why = why;
    this.changed();
  }

  private retries(why: Trouble | ''): boolean {
    return why === 'full' || why === 'lost' || why === 'host';
  }

  /** Is there any point in a button for it? */
  get canRetry(): boolean {
    return this.state === 'failed' && this.retries(this.why);
  }

  get now(): OfflineState {
    return { state: this.state, why: this.why || 'host' };
  }
}

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Does the game run in a window of its own already? */
export function installed(): boolean {
  if ((navigator as { standalone?: boolean }).standalone) return true;
  if (['standalone', 'minimal-ui', 'window-controls-overlay'].some((m) => matchMedia(`(display-mode: ${m})`).matches)) return true;
  // Phones. On computers it only means that somebody has made the browser fill the screen.
  return matchMedia('(display-mode: fullscreen)').matches && matchMedia('(pointer: coarse)').matches && !document.fullscreenElement;
}

/** iPads pretend to be computers, but no computer of that make has a touch screen. */
export const apple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

export const android = (agent: string): boolean => agent.includes('Android');

/** The browser that an app opens inside itself. It cannot install anything. */
export const insideApp = (agent: string): boolean => /; wv\)|FBA[NV]|FB_IAB|Instagram|Line\/|MicroMessenger|Snapchat|Pinterest|LinkedInApp|Twitter|BytedanceWebview|musical_ly|TikTok/.test(agent);

/** Whose words and signs the steps have to use. */
export const browserOf = (agent: string): 'samsung' | 'firefox' | 'chrome' => (agent.includes('SamsungBrowser') ? 'samsung' : agent.includes('Firefox') ? 'firefox' : 'chrome');

/** Belongs to this device, like the one in home.ts: the game has been installed, and the browser shares its memory with it. */
const OWNED = 'downtown-abyss app';
/** When somebody has said not now. It belongs to this visit, and a new version that loads the page again does not end that. */
const LATER = 'downtown-abyss later';
/** Milliseconds. Phones keep a page open for days, and whoever comes back to it is on another visit. */
const VISIT = 3 * 3_600_000;

function recall(store: () => Storage, key: string): string | null {
  try {
    return store().getItem(key);
  } catch {
    // Nothing can be stored here.
    return null;
  }
}

function note(store: () => Storage, key: string, what: string | null): void {
  try {
    if (what === null) store().removeItem(key);
    else store().setItem(key, what);
  } catch {
    // Then it asks again.
  }
}

/** `ask` for a button, `steps` and `apple` for instructions, `inside` where only another browser helps, `none` for nothing at all. */
export type InstallWay = 'ask' | 'steps' | 'apple' | 'inside' | 'none';

export function installWay(has: { own: boolean; offer: boolean; apple: boolean; android: boolean; inside: boolean }): InstallWay {
  if (has.own) return 'none';
  if (has.offer) return 'ask';
  if (has.apple) return 'apple';
  if (!has.android) return 'none';
  return has.inside ? 'inside' : 'steps';
}

export class Installer {
  private offer: InstallEvent | null = null;
  // The app for Android is a page inside a window of its own.
  private done = installed() || 'Capacitor' in window;
  private readonly android = android(navigator.userAgent);
  private later = Number(recall(() => sessionStorage, LATER) ?? -Infinity);
  changed: () => void = () => undefined;
  private shown: () => void = () => undefined;

  constructor() {
    if (this.done) note(() => localStorage, OWNED, 'yes');
    window.addEventListener('beforeinstallprompt', (e) => {
      // Shown when the player asks for it, not over the game.
      e.preventDefault();
      this.offer = e as InstallEvent;
      // Browsers only offer what is not there, or no longer.
      note(() => localStorage, OWNED, null);
      this.tell();
    });
    window.addEventListener('appinstalled', () => {
      this.offer = null;
      this.done = true;
      note(() => localStorage, OWNED, 'yes');
      void persist();
      this.tell();
    });
  }

  get way(): InstallWay {
    return installWay({ own: this.done, offer: this.offer !== null, apple: apple(), android: this.android, inside: insideApp(navigator.userAgent) });
  }

  /** Whether there can be an offer at some time while this page is open. */
  get possible(): boolean {
    return this.android && this.way !== 'none';
  }

  /** Whether the game offers it by itself: only on Android, at every visit, until somebody says not now. */
  get offered(): boolean {
    return this.possible && Date.now() - this.later > VISIT && (this.offer !== null || recall(() => localStorage, OWNED) === null);
  }

  /** Until the next visit. */
  notNow(): void {
    this.later = Date.now();
    note(() => sessionStorage, LATER, String(this.later));
    this.tell();
  }

  /** Calls back whenever something changes, for as long as the element is on the page. Only one page is open at a time. */
  follow(e: HTMLElement, show: () => void): void {
    this.shown = () => {
      if (e.isConnected) show();
    };
  }

  private tell(): void {
    this.changed();
    this.shown();
  }

  async ask(): Promise<void> {
    const { offer } = this;
    if (!offer) return;
    // Good for one time. After a no, the browser decides when to offer it again.
    this.offer = null;
    await offer.prompt();
    await offer.userChoice;
    // Either way it has been answered.
    this.notNow();
  }
}

let asked = false;
/** Asks the browser not to throw away the saved data when room gets short. Some of them ask the player. */
export async function persist(): Promise<void> {
  if (asked) return;
  asked = true;
  try {
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not every browser knows this. Everything works without it.
  }
}
