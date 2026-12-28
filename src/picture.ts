/** The connection to the graphics card: whether there is one, whether it broke before, and how careful to be. */

const KEY = 'downtown-abyss picture';
/** After this many seconds of play without a fault an old one counts less. */
export const HEALED = 600;

interface History {
  /** Has a city ever been drawn in this browser? */
  drawn: boolean;
  /** Faults that are not healed yet. */
  faults: number;
  /** Seconds of play since the last one. */
  good: number;
  /** The rich light was being started, and nobody has said yet that it went well. */
  trial: boolean;
}

/** Works without storage as well, it only remembers nothing then. */
export class PictureLog {
  private history: History = { drawn: false, faults: 0, good: 0, trial: false };

  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    try {
      const h = JSON.parse(storage?.getItem(KEY) ?? 'null') as Partial<History> | null;
      if (h) this.history = { drawn: h.drawn === true, faults: Number.isInteger(h.faults) ? Math.min(3, Math.max(0, h.faults!)) : 0, good: Number.isFinite(h.good) ? Math.max(0, h.good!) : 0, trial: h.trial === true };
    } catch {
      // Unreadable: as if this was the first time.
    }
  }

  get drawn(): boolean {
    return this.history.drawn;
  }

  /** Levels to begin lower than usual. */
  get caution(): number {
    return this.history.faults;
  }

  /** Written down before the rich light is tried. If the page dies of it, the next one finds the note. */
  get trial(): boolean {
    return this.history.trial;
  }

  set trial(on: boolean) {
    if (on === this.history.trial) return;
    this.history.trial = on;
    this.keep();
  }

  worked(): void {
    if (this.history.drawn) return;
    this.history.drawn = true;
    this.keep();
  }

  broke(): void {
    this.history.faults = Math.min(3, this.history.faults + 1);
    this.history.good = 0;
    this.keep();
  }

  /** Play without a fault, in seconds. It adds up over several visits, if `keep` is called at the end of each. */
  played(dt: number): void {
    const h = this.history;
    if (h.faults === 0) return;
    h.good += dt;
    if (h.good < HEALED) return;
    h.good = 0;
    h.faults--;
    this.keep();
  }

  keep(): void {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.history));
    } catch {
      // Full or not allowed.
    }
  }
}

/** The storage of this site, if the browser lets anybody have it. */
export function siteStorage(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Why there is no picture: this browser has no WebGL 2 at all, or it has it and does not hand it out. */
export type Trouble = 'missing' | 'off';

export function troubleOf(known: boolean, drawn: boolean): Trouble {
  return known || drawn ? 'off' : 'missing';
}

/**
 * The level to begin with. A picture that is drawn by the processor, or by a small chip without
 * memory of its own, begins low, and so does one that broke before.
 */
export function firstLevel(phone: boolean, renderer: string, caution: number): { from: number; to: number } {
  const software = /swiftshader|llvmpipe|softpipe|basic render|software|warp/i.test(renderer);
  const small = /intel(?!.*\barc\b)|mali-[4t]|adreno \(tm\) [3-5]\d\d|powervr/i.test(renderer);
  const to = Math.max(0, (software ? 1 : phone ? 2 : 3) - Math.max(0, caution - 1));
  const from = software ? 0 : phone || small ? 1 : 2;
  return { from: Math.min(to, Math.max(0, from - caution)), to };
}

/**
 * Asks for the connection before the renderer does, which then finds it on the canvas. This way
 * the first level can be chosen by the card, and the browser's own words are known if there is none.
 */
export function openPicture(canvas: HTMLCanvasElement): { gl: WebGL2RenderingContext | null; reason: string } {
  let reason = '';
  const refused = (e: Event): void => {
    reason = (e as WebGLContextEvent).statusMessage;
  };
  canvas.addEventListener('webglcontextcreationerror', refused);
  const gl = canvas.getContext('webgl2', { alpha: true, depth: true, stencil: false, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  canvas.removeEventListener('webglcontextcreationerror', refused);
  return { gl, reason };
}

/** What the graphics card calls itself, as far as the browser tells. */
export function rendererName(gl: WebGLRenderingContext | WebGL2RenderingContext): string {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
}
