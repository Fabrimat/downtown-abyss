/** Direct3D finishes a program at its first draw. That may take 0.2 s, and must not happen in the middle of a run. */
import { InstancedBufferGeometry, InstancedMesh, Mesh, type Object3D } from 'three';
import { beforeAll, describe, expect, test, vi } from 'vitest';
import { LEVELS } from '../src/render/quality';
import type { Decals } from '../src/render/stage';
import { View } from '../src/render/view';
import { Game } from '../src/sim/game';
import { MUTATIONS } from '../src/sim/mutations';

/** Takes every call and draws nothing, but writes down which program meets which vertices for the first time. */
class Paper {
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

/** Parts of the view that nobody else needs to see. */
interface Inside {
  rehearsal: { step(): void };
  wide: Decals;
  armMesh: InstancedMesh;
}

const each = (view: View, f: (m: Mesh) => void): void => view.scene.traverse((o) => void (o instanceof Mesh && o.geometry.getAttribute('position')?.count > 0 && f(o)));

describe('what waits hidden', () => {
  beforeAll(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    // The signs of the shops are painted on a canvas.
    const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => pen, width: 0, height: 0 }) });
  });

  // From one level to the next the waves change, or the shadows go: both make new programs.
  for (const levels of [[0], [2], [2, 1], [1, 0]]) {
    test(`is drawn once in the first pictures, ${levels.map((k) => LEVELS[k]!.name).join(' to ')}`, () => {
      const { paper, view, game } = start(levels[0]!);
      for (const level of levels) {
        view.applyQuality(LEVELS[level]!);
        // After a change of level one thing comes with each picture, and about thirty wait hidden.
        for (let k = 0; k < 40; k++) view.render(game, 1 / 60);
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

  test('is never seen, and comes back exactly as it was', () => {
    const real = start(2);
    const plain = start(2);
    (plain.view as unknown as Inside).rehearsal.step = () => {};
    const state = (view: View): unknown[] => {
      const all: unknown[] = [];
      view.scene.traverse((o) => {
        const g = o instanceof Mesh ? (o.geometry as InstancedBufferGeometry) : null;
        all.push([o.visible, o.frustumCulled, o.matrixWorld.elements.join(), g?.drawRange.count, g?.instanceCount, o instanceof InstancedMesh ? o.count : 0].join(' '));
      });
      return all;
    };
    const same = (): void => {
      // Smoke rises by chance. The same chance for both, or one of them has a puff more.
      const chance = vi.spyOn(Math, 'random').mockReturnValue(0.4);
      // Large things are taken apart in advance for a moment in each picture. How far that gets must not depend on the machine.
      const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
      for (const { view, game } of [real, plain]) view.render(game, 0);
      clock.mockRestore();
      chance.mockRestore();
      expect(real.paper.picture).toEqual(plain.paper.picture);
      expect(state(real.view)).toEqual(state(plain.view));
    };
    for (let k = 0; k < 25; k++) same();
    // Something was marked and is gone again, but its numbers are still in the buffer.
    for (const { view } of [real, plain]) {
      const { wide } = view as unknown as Inside;
      wide.set(wide.add(null), 30, 30, 5, 5, 0, 1, 0, 0, 1, 1, 1, 1);
      wide.flush();
      wide.reset();
      wide.flush();
      // Fewer waves are another program, so all begins again.
      view.applyQuality(LEVELS[1]!);
    }
    for (let k = 0; k < 25; k++) same();
    expect(real.paper.met.size).toBeGreaterThan(plain.paper.met.size);
  });

  test('is all that a run needs, over a level crossing and with everything worn', () => {
    const { paper, view, game } = start(2);
    view.charmsOn = true;
    // One picture has to be enough: some start at once.
    view.render(game, 1 / 60);
    const known = new Set(paper.met);
    let barriers = 0;
    MUTATIONS.forEach((m) => void (game.choice = [m], game.choose(m)));
    for (let k = 0; k < 720; k++) {
      game.mass = 300;
      game.hunger = 100;
      if (game.choice) game.choose(game.choice[0]!);
      game.update(1 / 30, 0.8, 0.6);
      if (k % 12 > 0) continue;
      view.render(game, 0.4);
      if ((view as unknown as Inside).armMesh.visible) barriers++;
    }
    expect(barriers).toBeGreaterThan(0);
    expect([...paper.met].filter((k) => !known.has(k))).toEqual([]);
  });
});
