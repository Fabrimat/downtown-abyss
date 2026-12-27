/** What the player gets to know about playing without a connection: is the copy complete, and can the game be installed? */

/** `off` means that this page never keeps a copy, for example while developing. */
export type CopyState = 'off' | 'saving' | 'ready' | 'failed';
/** The first three come from the worker, see sw.template.js. */
export type Trouble = 'full' | 'lost' | 'host' | 'insecure' | 'blocked';

const TROUBLE: Record<Trouble, string> = {
  full: 'There is not enough room on this device',
  lost: 'The connection was lost',
  host: 'The host did not send every file',
  insecure: 'Browsers only allow it on addresses with https',
  blocked: 'This browser does not allow it here. Private windows often do not',
};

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

  get text(): string {
    if (this.state === 'ready') return 'Ready to play offline';
    if (this.state === 'saving') return 'Saving for offline play';
    if (this.state === 'off') return 'Switched off in this copy of the game';
    return `Not saved for offline play. ${this.why ? TROUBLE[this.why] : ''}`;
  }
}

interface InstallEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

/** Does the game run in a window of its own already? */
function installed(): boolean {
  if ((navigator as { standalone?: boolean }).standalone) return true;
  if (['standalone', 'minimal-ui', 'window-controls-overlay'].some((m) => matchMedia(`(display-mode: ${m})`).matches)) return true;
  // Phones. On computers it only means that somebody has made the browser fill the screen.
  return matchMedia('(display-mode: fullscreen)').matches && matchMedia('(pointer: coarse)').matches && !document.fullscreenElement;
}

/** iPads pretend to be computers, but no computer of that make has a touch screen. */
const apple = (): boolean => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);

export class Installer {
  private offer: InstallEvent | null = null;
  private done = installed();
  changed: () => void = () => undefined;

  constructor() {
    window.addEventListener('beforeinstallprompt', (e) => {
      // Shown when the player asks for it, not over the game.
      e.preventDefault();
      this.offer = e as InstallEvent;
      this.changed();
    });
    window.addEventListener('appinstalled', () => {
      this.offer = null;
      this.done = true;
      void persist();
      this.changed();
    });
  }

  /** `ask` for a button, `apple` for instructions, `none` for nothing at all. */
  get way(): 'ask' | 'apple' | 'none' {
    if (this.done) return 'none';
    return this.offer ? 'ask' : apple() ? 'apple' : 'none';
  }

  async ask(): Promise<void> {
    const { offer } = this;
    if (!offer) return;
    // Good for one time. After a no, the browser decides when to offer it again.
    this.offer = null;
    await offer.prompt();
    await offer.userChoice;
    this.changed();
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
