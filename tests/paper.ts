/** Takes every call and draws nothing, but writes down which program meets which vertices for the first time. */
export class Paper {
  readonly met = new Set<string>();
  /** What is on the screen, in order: how long the code is, how many corners, how many times. */
  readonly picture: string[] = [];
  /** Drawing into something else than the screen. */
  private aside = false;
  private readonly steps = new Map<object | null, Set<number>>();
  private readonly names = new Map<string, number>();
  private readonly codes = new Map<object, string[]>();
  private readonly layouts = new Map<object | null, Map<number, string>>();
  private readonly ids = new Map<object, number>();
  private vao: object | null = null;
  private program: object | null = null;
  readonly gl: WebGL2RenderingContext;
  /** The answers, for whoever wants another one. */
  readonly own: Record<string, unknown>;

  constructor(more: Record<string, unknown> = {}) {
    const own: Record<string, unknown> = (this.own = {
      canvas: null,
      drawingBufferWidth: 960,
      drawingBufferHeight: 540,
      drawingBufferColorSpace: 'srgb',
      getContextAttributes: () => ({ alpha: false, antialias: true, depth: true, stencil: false }),
      isContextLost: () => false,
      getExtension: () => null,
      getSupportedExtensions: () => [],
      getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
      getParameter: (k: number) => (k === this.code('VERSION') ? 'WebGL 2.0' : k === this.code('SCISSOR_BOX') || k === this.code('VIEWPORT') ? [0, 0, 1, 1] : 4096),
      checkFramebufferStatus: () => this.code('FRAMEBUFFER_COMPLETE'),
      getError: () => 0,
      getShaderInfoLog: () => '',
      getProgramInfoLog: () => '',
      getShaderParameter: () => true,
      createVertexArray: () => ({}),
      bindVertexArray: (v: object | null) => void (this.vao = v),
      shaderSource: (s: object, text: string) => void this.codes.set(s, [text]),
      attachShader: (p: object, s: object) => void this.codes.set(p, [...(this.codes.get(p) ?? []), ...this.codes.get(s)!]),
      useProgram: (p: object | null) => void (this.program = p),
      getProgramParameter: (p: object, k: number) => (k === this.code('ACTIVE_ATTRIBUTES') ? this.inputs(p).length : k === this.code('ACTIVE_UNIFORMS') ? 0 : true),
      getActiveAttrib: (p: object, k: number) => ({ name: this.inputs(p)[k]!, type: this.code('FLOAT_VEC4'), size: 1 }),
      getAttribLocation: (p: object, name: string) => this.inputs(p).indexOf(name) * 4,
      vertexAttribPointer: (at: number, size: number, type: number, normalized: boolean) => this.layout().set(at, `${size}x${type}${normalized ? 'n' : ''}`),
      vertexAttribIPointer: (at: number, size: number, type: number) => this.layout().set(at, `${size}x${type}i`),
    });
    own['vertexAttribDivisor'] = (at: number, n: number) => {
      const set = this.steps.get(this.vao) ?? new Set();
      this.steps.set(this.vao, set);
      if (n > 0) set.add(at);
      else set.delete(at);
    };
    own['bindFramebuffer'] = (_: number, f: object | null) => void (this.aside = !!f);
    // Whatever was on the screen is gone.
    own['clear'] = () => void (!this.aside && (this.picture.length = 0));
    own['drawArrays'] = (_: number, __: number, n: number) => this.drawn(n, 1);
    own['drawElements'] = (_: number, n: number) => this.drawn(n, 1);
    own['drawArraysInstanced'] = (_: number, __: number, n: number, many: number) => this.drawn(n, many);
    own['drawElementsInstanced'] = (_: number, n: number, __: number, ___: number, many: number) => this.drawn(n, many);
    Object.assign(own, more);
    this.gl = new Proxy(own, {
      get: (o, k) => {
        if (typeof k !== 'string' || k in o) return o[k as string];
        if (/^[A-Z][A-Z0-9_]*$/.test(k)) return this.code(k);
        return k.startsWith('create') ? () => ({}) : () => undefined;
      },
    }) as never;
  }

  private code(name: string): number {
    if (!this.names.has(name)) this.names.set(name, 1000 + this.names.size);
    return this.names.get(name)!;
  }

  /** Vertex inputs, as the source declares them. */
  private inputs(p: object): string[] {
    const text = this.codes.get(p)!.find((s) => s.includes('gl_Position'))!;
    return [...new Set([...text.matchAll(/^\s*(?:attribute|in)\s+(?:\w+\s+)?\w+\s+(\w+)\s*;/gm)].map((m) => m[1]!))].filter((k) => (text.match(new RegExp(`\\b${k}\\b`, 'g')) ?? []).length > 1);
  }

  private layout(): Map<number, string> {
    if (!this.layouts.has(this.vao)) this.layouts.set(this.vao, new Map());
    return this.layouts.get(this.vao)!;
  }

  private drawn(count: number, many: number): void {
    const p = this.program!;
    if (!this.ids.has(p)) this.ids.set(p, this.ids.size);
    const layout = [...this.layout()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}=${v}${this.steps.get(this.vao)?.has(k) ? 'i' : ''}`);
    this.met.add(`${this.ids.get(p)} ${layout.join(' ')}`);
    // Programs are numbered by when they are used first, so the code tells which one it is.
    if (!this.aside) this.picture.push(`${this.codes.get(p)!.join('').length} ${count} ${many}`);
  }
}
