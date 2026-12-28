/** The rich light comes in small steps behind the plain picture, and finds everything ready when it goes on. */
import { InstancedMesh, Mesh } from 'three';
import { afterAll, beforeAll, describe, expect, test, onTestFinished, vi } from 'vitest';
import type { Lustre } from '../src/render/lustre';
import { EXTRAS } from '../src/render/extras';
import { LEVELS } from '../src/render/quality';
import type { Rehearsal } from '../src/render/rehearsal';
import { View } from '../src/render/view';
import { Game } from '../src/sim/game';
import { Paper } from './paper';

/** Parts of the view that nobody else needs to see. */
interface Inside {
  lustre: Lustre | null;
  rehearsal: Rehearsal;
}

/** The clock of these tests, in milliseconds. It only goes on with a picture. */
let clock = 0;

/** One picture, and the time until it is over. */
const picture = (view: View, game: Game, dt = 1 / 60, ms = 1000 / 60): void => {
  clock += ms;
  view.render(game, dt);
};

const start = (more: Record<string, unknown> = {}): { paper: Paper; view: View; game: Game; inside: Inside } => {
  const paper = new Paper({
    getExtension: (name: string) => (name === 'EXT_color_buffer_float' ? {} : null),
    // Any picture that is not the same everywhere.
    readPixels: (_: number, y: number, __: number, ___: number, ____: number, _____: number, out: Uint8Array) => out.forEach((_v, k) => (out[k] = (k * 7 + y) % 251)),
    ...more,
  });
  const canvas = { width: 960, height: 540, style: {}, addEventListener: () => {}, removeEventListener: () => {}, getContext: () => paper.gl };
  const view = new View(canvas as never, LEVELS[3]!);
  view.resize(960, 540);
  const game = new Game({ seed: 7, stage: view.stage, x: 28, z: 28, mass: 300 });
  view.reset(game);
  game.prepare();
  return { paper, view, game, inside: view as unknown as Inside };
};

describe('the rich light', () => {
  beforeAll(() => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    // The signs of the shops are painted on a canvas.
    const pen = new Proxy({}, { get: () => () => ({ addColorStop: () => undefined }), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => pen, width: 0, height: 0 }) });
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterAll(() => void vi.restoreAllMocks());

  test('makes a few programs at a time, and has drawn with all of them before it goes on', async () => {
    const { paper, view, game, inside } = start();
    for (let k = 0; k < 5; k++) picture(view, game);
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    const programs = (): number => view.renderer.info.programs!.length;
    const plain = programs();
    let most = 0;
    let steps = 0;
    let known = new Set(paper.met);
    for (; !view.lit && steps < 400; steps++) {
      const before = programs();
      known = new Set(paper.met);
      picture(view, game);
      if (!view.lit) most = Math.max(most, programs() - before);
    }
    expect(view.glow).toBe('on');
    expect(programs() - plain).toBeGreaterThan(10);
    // The six passes are short, and come together with the lamps.
    expect(most).toBeLessThanOrEqual(7);
    expect(steps).toBeLessThan(200);
    // The picture in which it went on, and those after it.
    for (let k = 0; k < 30; k++) picture(view, game);
    expect([...paper.met].filter((k) => !known.has(k))).toEqual([]);
  }, 60_000);

  test('rehearses in its own picture, never on the screen', async () => {
    const { paper, view, game, inside } = start();
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    for (let k = 0; k < 400 && !view.lit; k++) picture(view, game);
    expect(view.lit).toBe(true);
    const { rehearsal } = inside;
    const { renderer } = view;
    const step = rehearsal.step.bind(rehearsal);
    const render = renderer.render.bind(renderer);
    const screens: boolean[] = [];
    let trying = false;
    rehearsal.step = (scene, draw) => {
      trying = true;
      step(scene, draw);
      trying = false;
    };
    renderer.render = (scene, camera) => {
      if (trying) screens.push(renderer.getRenderTarget() === null);
      render(scene, camera);
    };
    // One thing in a picture after the light went on, and all at once when a run begins.
    for (let k = 0; k < 10; k++) picture(view, game);
    view.reset(game);
    picture(view, game);
    expect(screens.length).toBeGreaterThan(10);
    expect(screens).not.toContain(true);
    expect(renderer.getRenderTarget()).toBeNull();
    // Only the last pass of the light.
    expect(paper.picture).toHaveLength(1);
  }, 60_000);

  test('waits when a run begins', async () => {
    const { view, game, inside } = start();
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    for (let k = 0; k < 70; k++) picture(view, game);
    expect(view.lit).toBe(false);
    view.reset(game);
    const before = view.renderer.info.programs!.length;
    for (let k = 0; k < 50; k++) picture(view, game);
    expect(view.renderer.info.programs!.length).toBe(before);
    for (let k = 0; k < 400 && !view.lit; k++) picture(view, game);
    expect(view.lit).toBe(true);
  }, 60_000);

  test('has drawn with every program even when the city changes meanwhile', async () => {
    const { paper, view, game, inside } = start();
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    // Still at rest. The plain picture makes its last programs when it is drawn.
    for (let k = 0; k < 5; k++) picture(view, game);
    const plain = view.renderer.info.programs!.length;
    let known = new Set(paper.met);
    let changed = false;
    for (let k = 0; k < 400 && !view.lit; k++) {
      known = new Set(paper.met);
      picture(view, game);
      if (changed || view.renderer.info.programs!.length === plain) continue;
      // It has begun. Now another thing of the same kind takes the place of each, like new blocks when the hole moves on.
      changed = true;
      const all: Mesh[] = [];
      view.scene.traverse((o) => void (o instanceof Mesh && !(o instanceof InstancedMesh) && all.push(o)));
      for (const o of all) {
        o.parent!.add(o.clone(false));
        o.removeFromParent();
      }
    }
    expect(changed).toBe(true);
    expect(view.lit).toBe(true);
    expect([...paper.met].filter((k) => !known.has(k))).toEqual([]);
  }, 60_000);

  test('does without what is not wanted', async () => {
    const { view, game, inside } = start();
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    const come = (): void => {
      for (let k = 0; k < 400 && !view.lit; k++) picture(view, game);
      expect(view.glow).toBe('on');
      picture(view, game);
    };
    come();
    const calls = (): number => {
      const spy = vi.spyOn(view.renderer, 'render');
      picture(view, game);
      const n = spy.mock.calls.length;
      spy.mockRestore();
      return n;
    };
    const all = calls();
    view.choose({ ...EXTRAS, glow: false });
    expect(view.lit).toBe(true);
    // Five steps down and four up again.
    expect(calls()).toBe(all - 9);
    // The mirror needs other programs, so the plain light takes over for a moment.
    view.choose({ ...EXTRAS, corners: false, glow: false, mirror: false, rain: false });
    expect(view.lit).toBe(false);
    come();
    // Without the mirror nobody asks for the last picture and the distances either.
    expect(calls()).toBe(all - 9 - 3);
  }, 60_000);

  test('says so when making it goes wrong', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { view, game, inside } = start();
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    vi.spyOn(inside.lustre as unknown as { paintSky(n: number): void }, 'paintSky').mockImplementation(() => {
      throw new Error('no sky');
    });
    for (let k = 0; k < 120; k++) picture(view, game);
    expect(view.glow).toBe('failed');
    expect(view.lit).toBe(false);
    error.mockRestore();
  }, 60_000);

  test('does not take minutes on a slow device', async () => {
    const { view, game, inside } = start();
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    const from = clock;
    while (!view.lit && clock - from < 90_000) picture(view, game, 0.1, 1000);
    expect(view.lit).toBe(true);
    expect(clock - from).toBeLessThan(30_000);
  }, 60_000);

  test('leaves the plain picture alone while it comes', async () => {
    // Smoke comes by chance: the same chance for both.
    const chance = vi.spyOn(Math, 'random').mockReturnValue(0.4);
    onTestFinished(() => chance.mockRestore());
    const a = start();
    const b = start();
    a.view.enrich(true);
    await vi.waitFor(() => expect(a.inside.lustre).not.toBeNull());
    let compared = 0;
    for (let k = 0; k < 400 && !a.view.lit; k++) {
      for (const { paper, view, game } of [a, b]) {
        paper.picture.length = 0;
        picture(view, game, 0, 1000 / 120);
      }
      if (a.view.lit) break;
      expect(a.paper.picture).toEqual(b.paper.picture);
      compared++;
    }
    expect(compared).toBeGreaterThan(60);
    expect(a.view.lit).toBe(true);
  }, 60_000);

  test('gives a driver that works in the background a few things at once, and never waits for one that is not done', async () => {
    const COMPLETION_STATUS = 0x91b1;
    const TAKES = 300;
    /** Seconds until the light is on, and the most programs under way at once, on a device with so many cores. */
    const come = async (cores: number, again = false): Promise<{ took: number; most: number }> => {
      Object.defineProperty(navigator, 'hardwareConcurrency', { value: cores, configurable: true });
      const born = new Map<object, number>();
      const { paper, view, game, inside } = start({ getExtension: (name: string) => (name === 'EXT_color_buffer_float' || name === 'KHR_parallel_shader_compile' ? {} : null), linkProgram: (p: object) => void born.set(p, clock) });
      for (let k = 0; k < 60; k++) picture(view, game);
      const plain = new Set(born.keys());
      const busy = (p: object): boolean => !plain.has(p) && clock - (born.get(p) ?? -TAKES) < TAKES;
      const own = paper.gl as unknown as Record<string, unknown>;
      const ask = own['getProgramParameter'] as (p: object, k: unknown) => unknown;
      const use = own['useProgram'] as (p: object | null) => void;
      let early = 0;
      // Shadows have programs of their own, which are only made when they are drawn.
      const rich = (p: object): boolean => aside.has(p) || view.renderer.info.programs!.some((q) => (q as unknown as { program: object }).program === p && q.cacheKey.includes(' rich '));
      // Those of the passes, which come first.
      const aside = new Set<object>();
      Object.defineProperty(paper.own, 'getProgramParameter', { value: (p: object, k: unknown) => {
        if (k === COMPLETION_STATUS) return !busy(p);
        if (busy(p) && rich(p)) early++;
        return ask(p, k);
      } });
      Object.defineProperty(paper.own, 'useProgram', { value: (p: object | null) => {
        if (p && busy(p) && rich(p)) early++;
        use(p);
      } });
      view.enrich(true);
      await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
      let most = 0;
      for (let k = 0; k < 3000 && !view.lit; k++) {
        const before = born.size;
        picture(view, game);
        if (again && aside.size === 0 && born.size > before + 3) {
          for (const p of [...born.keys()].slice(before)) aside.add(p);
          // Off and on again, while the driver is still busy with the first ones.
          view.enrich(false);
          view.enrich(true);
        }
        most = Math.max(most, [...born.keys()].filter(busy).length);
      }
      expect(view.lit).toBe(true);
      expect(view.waited).toBe(inside.lustre!.took);
      expect(early).toBe(0);
      return { took: view.waited, most };
    };
    const own = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency');
    onTestFinished(() => void (own ? Object.defineProperty(navigator, 'hardwareConcurrency', own) : delete (navigator as { hardwareConcurrency?: number }).hardwareConcurrency));
    const [few, some, many] = [await come(4), await come(8), await come(16)];
    await come(8, true);
    console.info(`4 cores: ${few.took.toFixed(1)} s, 8 cores: ${some.took.toFixed(1)} s, 16 cores: ${many.took.toFixed(1)} s, at most ${few.most}, ${some.most} and ${many.most} programs at once`);
    expect(some.took).toBeLessThan(few.took * 0.75);
    expect(many.took).toBeLessThan(some.took);
  }, 120_000);

  test('stays away for good when a program is bad', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const bad = new WeakSet<object>();
    const { paper, view, game, inside } = start();
    const own = paper.gl as unknown as Record<string, unknown>;
    const ask = own['getProgramParameter'] as (p: object, k: unknown) => unknown;
    const source = own['shaderSource'] as (s: object, text: string) => void;
    const attach = own['attachShader'] as (p: object, s: object) => void;
    const set = (k: string, f: unknown): void => void Object.defineProperty(paper.own, k, { value: f, configurable: true });
    set('shaderSource', (s: object, text: string) => (text.includes('uSky;') && bad.add(s), source(s, text)));
    set('attachShader', (p: object, s: object) => (bad.has(s) && bad.add(p), attach(p, s)));
    set('getProgramParameter', (p: object, k: unknown) => (k === own['LINK_STATUS'] ? !bad.has(p) : ask(p, k)));
    view.enrich(true);
    await vi.waitFor(() => expect(inside.lustre).not.toBeNull(), 20_000);
    for (let k = 0; k < 120; k++) picture(view, game);
    expect(view.glow).toBe('failed');
    expect(view.lit).toBe(false);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  }, 60_000);
});
