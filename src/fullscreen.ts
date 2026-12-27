/**
 * The whole screen for the game, without the bars of the browser. What counts is whether the browser
 * offers it, never what it is called. Pages on an iPhone cannot have it, but a game that was added
 * to the home screen opens without bars: there the way to that is shown instead.
 */
import { apple, installed } from './offline';

/** Older versions of Safari on the iPad only know the names with a prefix. */
interface OldDocument {
  webkitFullscreenEnabled?: boolean;
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => void;
}
interface OldElement {
  webkitRequestFullscreen?: () => void;
}

/** `button` where the browser can do it, `home` where only the home screen helps, `none` where there is nothing to gain. */
export type FullWay = 'button' | 'home' | 'none';

export function wayFor(has: { own: boolean; can: boolean; apple: boolean }): FullWay {
  if (has.own) return 'none';
  if (has.can) return 'button';
  return has.apple ? 'home' : 'none';
}

const CHANGES = ['fullscreenchange', 'webkitfullscreenchange'];

export class Fullscreen {
  readonly way: FullWay;
  /** The player has left it with a gesture, the back key or Escape, and not with a button of the game. */
  onLeft: () => void = () => undefined;
  private was = false;
  /** The game itself has asked to leave. */
  private asked = false;

  constructor() {
    const d = document as Document & OldDocument;
    const e = document.documentElement as HTMLElement & OldElement;
    this.way = wayFor({
      // A window of its own, or the app for Android, has no bars.
      own: installed() || 'Capacitor' in window,
      can: (typeof e.requestFullscreen === 'function' && document.fullscreenEnabled) || (typeof e.webkitRequestFullscreen === 'function' && d.webkitFullscreenEnabled === true),
      apple: apple(),
    });
    if (this.way !== 'button') return;
    for (const name of CHANGES) document.addEventListener(name, () => this.look());
  }

  get on(): boolean {
    return Boolean(document.fullscreenElement ?? (document as OldDocument).webkitFullscreenElement);
  }

  /** Only works right after a tap or a key. A browser that refuses leaves everything as it was. */
  set(on: boolean): void {
    if (this.way !== 'button' || on === this.on) return;
    try {
      if (on) {
        const e = document.documentElement as HTMLElement & OldElement;
        if (typeof e.requestFullscreen === 'function') void e.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
        else e.webkitRequestFullscreen!();
      } else {
        this.asked = true;
        if (typeof document.exitFullscreen === 'function') void document.exitFullscreen().catch(() => (this.asked = false));
        else (document as OldDocument).webkitExitFullscreen!();
      }
    } catch {
      this.asked = false;
    }
  }

  /** Calls back whenever it changes, for as long as the element is on the page. */
  follow(e: HTMLElement, show: (on: boolean) => void): void {
    const change = (): void => {
      if (e.isConnected) return show(this.on);
      for (const name of CHANGES) document.removeEventListener(name, change);
    };
    for (const name of CHANGES) document.addEventListener(name, change);
  }

  private look(): void {
    const { on, was, asked } = this;
    this.was = on;
    if (on) return;
    this.asked = false;
    if (was && !asked) this.onLeft();
  }
}
