/** Direct3D finishes a program at its first draw. That may take 0.2 s, and must not happen in the middle of a run. */
import { InstancedBufferGeometry, InstancedMesh, Mesh, type Object3D } from 'three';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { LEVELS } from '../src/render/quality';
import { signature } from '../src/render/rehearsal';
import { View } from '../src/render/view';
import { Game } from '../src/sim/game';

/** Takes every call and draws nothing, but writes down which program meets which vertices for the first time. */
class Paper {
  readonly met = new Set<string>();
  private readonly names = new Map<string, number>();
  private readonly codes = new Map<object, string[]>();
  private readonly layouts = new Map<object | null, Map<number, string>>();
  private readonly ids = new Map<object, number>();
  private vao: object | null = null;
  private program: object | null = null;
  readonly gl: WebGL2RenderingContext;

  constructor() {
    const own: Record<string, unknown> = {
      canvas: null,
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
    };
    for (const k of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) own[k] = () => this.drawn();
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

  private drawn(): void {
    const p = this.program!;
    if (!this.ids.has(p)) this.ids.set(p, this.ids.size);
    this.met.add(`${this.ids.get(p)} ${[...this.layout()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}=${v}`).join(' ')}`);
  }
}

const start = (level: number): { paper: Paper; view: View; game: Game } => {
  const paper = new Paper();
  const canvas = { width: 960, height: 540, style: {}, addEventListener: () => {}, removeEventListener: () => {}, getContext: () => paper.gl };
  const view = new View(canvas as never, LEVELS[level]!);
  view.resize(960, 540);
  const game = new Game({ seed: 7, stage: view.stage, x: 28, z: 28, mass: 300 });
  view.reset(game);
  game.prepare();
  return { paper, view, game };
};

const each = (view: View, f: (m: Mesh) => void): void => view.scene.traverse((o) => void (o instanceof Mesh && o.geometry.getAttribute('position')?.count > 0 && f(o)));

describe('what waits hidden', () => {
  beforeAll(() => void vi.stubGlobal('window', { devicePixelRatio: 1 }));

  for (const level of [0, 2]) {
    test(`is drawn once before the run, ${LEVELS[level]!.name}`, () => {
      const { paper, view, game } = start(level);
      let pictures = 0;
      for (let last = -1; pictures < 200 && (last !== paper.met.size || pictures < 60); pictures++) {
        last = paper.met.size;
        view.render(game, 1 / 60);
      }
      const known = new Set(paper.met);
      expect(known.size).toBeGreaterThan(5);
      // Now it all comes out.
      each(view, (m) => {
        for (let o: Object3D | null = m; o; o = o.parent) o.visible = true;
        m.frustumCulled = false;
        if (m instanceof InstancedMesh) m.count = Math.max(1, m.count);
        if (m.geometry instanceof InstancedBufferGeometry) m.geometry.instanceCount = Math.max(1, m.geometry.instanceCount);
      });
      view.renderer.render(view.scene, view.camera);
      expect([...paper.met].filter((k) => !known.has(k))).toEqual([]);
    });
  }

  test('comes back exactly as it was', () => {
    const { view, game } = start(2);
    const state = (): string => {
      const all: unknown[] = [];
      each(view, (m) => all.push([signature(m), m.visible, m.frustumCulled, m.matrixWorldAutoUpdate, m.parent?.visible, m.geometry.drawRange.count, m instanceof InstancedMesh ? m.count : 0]));
      return JSON.stringify(all);
    };
    for (let k = 0; k < 80; k++) view.render(game, 0);
    const calm = state();
    const paper = view.scene.children.map((c) => c.visible);
    view.applyQuality(LEVELS[2]!);
    for (let k = 0; k < 80; k++) {
      view.render(game, 0);
      expect(state()).toBe(calm);
    }
    expect(view.scene.children.map((c) => c.visible)).toEqual(paper);
  });
});
