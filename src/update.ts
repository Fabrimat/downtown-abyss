/**
 * Brings new versions to the player. Looks for one at the start, when the game comes back
 * to the front or online, and now and then while it is open. Switches by itself when
 * nothing can get lost, and otherwise waits for a good moment.
 */
import { OfflineCopy, type Trouble } from './offline';

/** Identifies the files of this build. Empty while developing. */
export const BUILD = import.meta.env.PROD ? (document.querySelector<HTMLMetaElement>('meta[name="build"]')?.content ?? '') : '';
declare const __BUILD_LABEL__: string;
/** For people: commit and day. */
export const BUILD_LABEL: string = __BUILD_LABEL__;

/**
 * `held`: a newer version is here, but a reload has not brought it, so it only starts when the
 * player says so. `broken`: there is one, and it did not arrive whole. `mute`: the host answers,
 * but not with a version. `failed`: no answer at all.
 */
export type Found = 'current' | 'ready' | 'held' | 'broken' | 'mute' | 'failed';

export interface UpdateHost {
  /** May the page reload right now without anybody losing anything? */
  safe(): boolean;
  /** There is a new version, but this is not the moment. */
  offer(): void;
}

const EVERY = 15 * 60 * 1000;
const PAUSE = 5000;
const MARK = 'downtown-abyss reload';
/** Before the same version is tried a second time. */
const REST = 10 * 60 * 1000;

/** A reload that brought nothing new must not be tried again and again. */
function tried(target: string): boolean {
  try {
    const [version, when] = (sessionStorage.getItem(MARK) ?? '').split(' ');
    return version === target && Date.now() - Number(when) < REST;
  } catch {
    return performance.getEntriesByType('navigation').some((n) => (n as PerformanceNavigationTiming).type === 'reload');
  }
}

function versionOf(worker: ServiceWorker): Promise<string> {
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (e) => done(String(e.data));
    worker.postMessage('version', [port2]);
    setTimeout(() => done(''), 3000);
  });
}

export class Updater {
  private registration: ServiceWorkerRegistration | null = null;
  /** Version that is ready to be used, or empty. */
  private target = '';
  private opened = false;
  private leaving = false;
  private last = 0;
  private offered = false;
  /** Version that a reload did not bring, or empty. It is not tried again by itself for a while. */
  private held = '';
  /** How far the copy for playing offline is. */
  readonly copy = new OfflineCopy(() => void this.check());

  constructor(private readonly host: UpdateHost) {}

  /** A new version is waiting. */
  get ready(): boolean {
    return this.target !== '';
  }

  start(): void {
    if (!BUILD) return;
    try {
      if (sessionStorage.getItem(MARK)?.startsWith(BUILD)) sessionStorage.removeItem(MARK);
    } catch {
      // No storage: `tried` has another way to tell.
    }
    const sw = 'serviceWorker' in navigator ? navigator.serviceWorker : null;
    sw?.addEventListener('message', (e: MessageEvent<{ failed?: Trouble }>) => {
      if (e.data?.failed) this.copy.gaveUp(e.data.failed);
    });
    const open = async (): Promise<void> => {
      await this.enrol();
      this.opened = true;
      this.last = Date.now();
      await this.look();
    };
    if (document.readyState === 'complete') void open();
    else window.addEventListener('load', () => void open());
    // Another tab has switched, or the very first worker has taken over.
    sw?.addEventListener('controllerchange', () => {
      void this.compare();
      if (this.registration) this.copy.look(this.registration);
    });
    const again = (): void => {
      // Before that nobody knows yet whether there is a worker.
      if (this.opened && !document.hidden && Date.now() - this.last > PAUSE) void this.check();
    };
    document.addEventListener('visibilitychange', again);
    window.addEventListener('pageshow', again);
    window.addEventListener('online', again);
    setInterval(again, EVERY);
  }

  /** Gets the worker going, which starts the first download. False if there cannot be one now. */
  private async enrol(): Promise<boolean> {
    if (!('serviceWorker' in navigator)) {
      this.copy.refuse(window.isSecureContext ? 'blocked' : 'insecure');
      return false;
    }
    let r: ServiceWorkerRegistration | undefined;
    try {
      r = await navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' });
    } catch (e) {
      // The game works without one, and so does looking for new versions.
      this.copy.refuse(e instanceof TypeError ? 'lost' : 'blocked');
      return false;
    }
    if (!r) {
      this.copy.refuse('blocked');
      return false;
    }
    if (r !== this.registration) {
      const now = r;
      this.registration = r;
      r.addEventListener('updatefound', () => this.watch(now, now.installing));
    }
    this.watch(r, r.installing);
    this.copy.look(r);
    return true;
  }

  /** Asks the host for a new version and waits until it is here. */
  async check(): Promise<Found> {
    if (this.ready) {
      this.settle();
      return 'ready';
    }
    this.last = Date.now();
    try {
      const old = this.registration;
      // Browsers forget about a worker whose very first download has failed.
      const alive = old !== null && (old.active ?? old.waiting ?? old.installing) !== null;
      if (alive) await old.update();
      else {
        // What is left of that one knows nothing. If there cannot be a new one now, the host is asked directly.
        this.registration = null;
        await this.enrol();
      }
      const r = this.registration;
      if (r) {
        const coming = r.installing ?? r.waiting;
        if (coming && !(await this.arrived(coming))) return await this.without();
        this.copy.look(r);
      }
      return (await this.look()) ? 'ready' : this.held ? 'held' : r ? 'current' : await this.without();
    } catch {
      return this.without();
    }
  }

  /** What can be said when the worker brought nothing. It may also have been the copy of this very version that broke off. */
  private async without(): Promise<Found> {
    const there = await this.ask();
    if (there === null) return 'failed';
    return there === '' ? 'mute' : there === BUILD ? 'current' : 'broken';
  }

  /** Call whenever nothing can get lost any more. Switches if there is something to switch to. */
  settle(): void {
    if (this.ready && this.host.safe()) this.apply();
  }

  /** Switches now, also to a version that did not come the last time. False if there is none any more. */
  apply(): boolean {
    this.target ||= this.held;
    if (!this.ready || this.leaving) return this.leaving;
    this.leaving = true;
    const waiting = this.registration?.waiting;
    if (!waiting) {
      this.reload();
      return true;
    }
    navigator.serviceWorker.addEventListener('controllerchange', () => this.reload(), { once: true });
    waiting.postMessage('switch');
    // Should the worker never answer, a reload is still worth a try.
    setTimeout(() => this.reload(), 5000);
    return true;
  }

  private reloading = false;

  private reload(): void {
    if (this.reloading) return;
    this.reloading = true;
    try {
      sessionStorage.setItem(MARK, `${this.target} ${Date.now()}`);
    } catch {
      // See `tried`.
    }
    location.reload();
  }

  private readonly watched = new WeakSet<ServiceWorker>();

  private watch(r: ServiceWorkerRegistration, worker: ServiceWorker | null): void {
    if (!worker || this.watched.has(worker)) return;
    this.watched.add(worker);
    if (!r.active) this.copy.look(r);
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' || worker.state === 'activated') void this.look();
      // While an update comes in or fails, the old copy is as good as before.
      if (worker.state === 'activated' || !r.active) this.copy.look(r);
    });
  }

  /** True once the worker is complete, false if the download broke off. */
  private arrived(worker: ServiceWorker): Promise<boolean> {
    return new Promise((done) => {
      const look = (): void => {
        if (worker.state === 'redundant') done(false);
        else if (worker.state !== 'installing') done(true);
      };
      worker.addEventListener('statechange', look);
      look();
    });
  }

  /** Is there a version ready that is not this one? */
  private async look(): Promise<boolean> {
    const waiting = this.registration?.waiting;
    if (waiting) return this.found(await versionOf(waiting));
    if (this.registration) return this.compare();
    return this.found((await this.ask()) ?? '');
  }

  /** The page can be older than its worker, when an old copy of it came out of the browser's own cache. */
  private async compare(): Promise<boolean> {
    if (this.leaving) return true;
    const worker = navigator.serviceWorker.controller;
    // Until a copy in a folder below another one has its own worker, it belongs to that of the other, which says nothing about it.
    if (worker?.scriptURL !== new URL('./sw.js', document.baseURI).href) return false;
    return this.found(await versionOf(worker));
  }

  /**
   * Without a worker, for example on a plain HTTP address: ask the host directly. Empty if it
   * answers with anything but a version, null if it does not answer.
   */
  private async ask(): Promise<string | null> {
    let r: Response;
    try {
      r = await fetch('./version.json', { cache: 'no-store' });
    } catch {
      return null;
    }
    try {
      const v = r.ok ? ((await r.json()) as { build?: unknown } | null) : null;
      return typeof v?.build === 'string' ? v.build : '';
    } catch {
      return '';
    }
  }

  private found(version: string): boolean {
    // No answer in time says nothing about what was known before.
    if (!version) return false;
    this.held = version !== BUILD && tried(version) ? version : '';
    if (version === BUILD || this.held) return false;
    this.target = version;
    if (this.host.safe()) this.apply();
    else if (!this.offered) {
      this.offered = true;
      this.host.offer();
    }
    return true;
  }
}
