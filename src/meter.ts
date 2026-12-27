/** A small display of how long pictures take, for those who want to know. Loaded only when it is switched on. */
import { t } from './lang';
import { rendererName } from './picture';
import type { QualityLevel } from './render/quality';
import { Timing, type Act, type Scene } from './timing';
import { BUILD_LABEL } from './update';

export interface Reading extends Scene {
  level: QualityLevel['name'];
  calls: number;
  triangles: number;
}

/** An app that the game runs in may know more about the device than the page does. */
interface Host {
  /** Begin to watch, from nothing. */
  watch(): void;
  /** Lines for the report. */
  about(): Promise<string[]>;
}
const host = (): Host | undefined => (window as { abyssHost?: Host }).abyssHost;

/** What the extension for time on the graphics card is called, and its names for things. */
interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Measures the graphics card itself, where the browser lets anybody do so. */
class CardClock {
  private readonly ext: TimerExtension | null;
  private readonly waiting: WebGLQuery[] = [];
  private open: WebGLQuery | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  }

  begin(): void {
    // The answers come some pictures later. If they pile up, the card has enough to do.
    if (!this.ext || this.waiting.length > 5) return;
    this.open = this.gl.createQuery();
    if (this.open) this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.open);
  }

  end(): void {
    if (!this.ext || !this.open) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.waiting.push(this.open);
    this.open = null;
  }

  /** Milliseconds of a picture that is finished, or null. */
  read(): number | null {
    const { gl, ext } = this;
    const q = this.waiting[0];
    if (!ext || !q || !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) return null;
    this.waiting.shift();
    // Something else had the card in between: the number means nothing.
    const spoilt = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
    gl.deleteQuery(q);
    return spoilt || !(ns > 0) ? null : ns / 1e6;
  }
}

export class Meter {
  private readonly box = document.createElement('pre');
  private clock: CardClock;
  private readonly timing = new Timing();
  private readonly card: string;
  private sum = 0;
  private frames = 0;
  private worst = 0;
  private busy = 0;
  private busyFrames = 0;
  private watched = false;

  constructor(
    parent: HTMLElement,
    private readonly gl: WebGL2RenderingContext,
    private readonly read: () => Reading,
    /** Which copy of the game this is. */
    private readonly copy: string,
  ) {
    this.card = rendererName(gl);
    this.clock = new CardClock(gl);
    this.box.className = 'meter';
    this.box.setAttribute('aria-hidden', 'true');
    this.box.style.cssText = 'position:absolute;left:8px;bottom:8px;margin:0;padding:6px 8px;z-index:50;pointer-events:none;font:11px/1.35 ui-monospace,monospace;color:#e8ffe8;background:#000a;border-radius:6px;white-space:pre-wrap;max-width:60vw';
    parent.append(this.box);
  }

  /** Before and after the drawing of a picture. */
  begin(): void {
    this.clock.begin();
  }

  end(): void {
    this.clock.end();
  }

  /** Something happened in this picture that may cost time. */
  did(what: Act): void {
    this.timing.did(what);
  }

  /** Once per picture: seconds since the last one, milliseconds of work, and whether somebody plays. */
  tick(dt: number, cpu: number, playing: boolean): void {
    // A hidden tab is not a slow picture.
    if (dt > 1) return;
    const r = this.read();
    if (playing) this.timing.add(dt * 1000, cpu, r);
    if (!this.watched && !this.timing.empty) {
      // Not before the game counts itself, or loading would be part of it.
      this.watched = true;
      host()?.watch();
    }
    for (let ms = this.clock.read(); ms !== null; ms = this.clock.read()) {
      if (playing) this.timing.addCard(ms);
      this.busy += ms;
      this.busyFrames++;
    }
    this.sum += dt;
    this.frames++;
    this.worst = Math.max(this.worst, dt);
    if (this.sum < 1) return;
    const mean = (this.sum / this.frames) * 1000;
    const tenth = (v: number): number => Math.round(v * 10) / 10;
    const lines = [t('settings.meter_times', { ms: tenth(mean), worst: tenth(this.worst * 1000), n: Math.round(1000 / mean) })];
    if (this.busyFrames) lines.push(t('settings.meter_card', { ms: tenth(this.busy / this.busyFrames) }));
    lines.push(`${t(`settings.quality_${r.level}`)}${r.light === 'rich' ? `, ${t('settings.rich')}` : ''}, ${r.width} x ${r.height}`);
    lines.push(t('settings.meter_work', { calls: r.calls, triangles: Math.round(r.triangles / 1000) * 1000 }), this.card.slice(0, 90));
    this.box.textContent = lines.join('\n');
    this.sum = this.frames = this.worst = this.busy = this.busyFrames = 0;
  }

  /** Everything measured so far as a text, or null if there is nothing. */
  async report(): Promise<string | null> {
    if (this.timing.empty) return null;
    const { userAgent, hardwareConcurrency } = navigator;
    const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? null;
    return this.timing.report({ version: `${BUILD_LABEL}, ${this.copy}`, card: this.card, browser: userAgent, screen: `${window.innerWidth} x ${window.innerHeight}, ratio ${window.devicePixelRatio.toFixed(2)}`, cores: hardwareConcurrency, memory, host: (await host()?.about().catch(() => [])) ?? [] });
  }

  show(on: boolean): void {
    this.box.hidden = !on;
  }

  /** The card had stopped, and its clock with it. */
  restored(): void {
    this.clock = new CardClock(this.gl);
    this.timing.stopped();
  }
}
