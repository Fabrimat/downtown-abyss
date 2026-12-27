/**
 * Every shader has to survive the compiler of the machine it runs on. On Windows that is the one of
 * Direct3D 11, which refuses things that all others let pass, some of them only when something is
 * drawn. This loads the title and plays a short run at every level, by day and by night, in the
 * plain light and in the rich one, and leaves the translated source of whatever failed or was
 * warned about in test-results/.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { t } from './words';

interface Hook {
  mode: string;
  game: { time: number; hole: { x: number; z: number }; gulp(): void; people: { count: number } };
  view: { glow: string; renderer: { getContext(): WebGL2RenderingContext } };
  advance(seconds: number, dt?: number, draw?: boolean): void;
}
interface Program {
  p: WebGLProgram;
  source: string;
  /** As three.js wrote them: for the corners, for the pixels. */
  raw: string[];
}
type Spied = { abyss: Hook; programs: Program[] };

const CASES = [
  ['low', false],
  ['medium', false],
  ['high', false],
  ['ultra', false],
  ['high', true],
  ['ultra', true],
] as const;

/**
 * Prints how long the compiler needs for each program, one after the other. It runs on the processor,
 * so a machine without a graphics card tells as much as any other. Only for reading: machines differ.
 */
async function clock(page: Page): Promise<void> {
  const end = Date.now() + 90_000;
  const count = await page.evaluate(() => (window as unknown as Spied).programs.length);
  const rows: { ms: number; what: string }[] = [];
  for (let k = 0; k < count && Date.now() < end; k++) {
    const row = await page.evaluate((k) => {
      const { programs } = window as unknown as Spied;
      const { raw } = programs[k]!;
      if (programs.findIndex((q) => q.raw.join() === raw.join()) < k) return null;
      const gl = document.createElement('canvas').getContext('webgl2')!;
      const p = gl.createProgram();
      const from = performance.now();
      [gl.VERTEX_SHADER, gl.FRAGMENT_SHADER].forEach((kind, n) => {
        const s = gl.createShader(kind)!;
        // Not the same text as before, or the answer would come from a cache.
        gl.shaderSource(s, `${raw[n]!}\n// ${Math.random()}\n`);
        gl.compileShader(s);
        gl.attachShader(p, s);
      });
      gl.linkProgram(p);
      gl.getProgramParameter(p, gl.LINK_STATUS);
      const ms = performance.now() - from;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      const rich = /uSky;|uPlan;/.test(raw[1]!) ? ' rich' : '';
      return { ms, what: `${/#define SHADER_NAME (\S+)/.exec(raw[1]!)?.[1] ?? '?'}${rich}, ${raw[0]!.length} and ${raw[1]!.length} characters` };
    }, k);
    if (row) rows.push(row);
  }
  rows.sort((a, b) => b.ms - a.ms);
  console.log([`${rows.length} programs take ${Math.round(rows.reduce((n, r) => n + r.ms, 0))} ms:`, ...rows.map((r) => `  ${Math.round(r.ms)} ms: ${r.what}`)].join('\n'));
}

for (const [level, rich] of CASES) {
  const name = `${level}, ${rich ? 'rich' : 'plain'} light`;
  test(`every shader compiles and the picture survives a run, ${name}`, async ({ page }, info) => {
    // Direct3D without a graphics card takes its time.
    test.setTimeout(480_000);
    // A small picture: this is about compilers, and the strong levels are slow without a graphics card.
    await page.setViewportSize({ width: 640, height: 400 });
    const said: string[] = [];
    page.on('pageerror', (e) => said.push(e.message));
    page.on('console', (m) => {
      // Reading pixels back is slow, and some drivers say so. Nobody is harmed.
      // The machines of the tests have no loudspeakers either.
      if ((m.type() === 'error' || m.type() === 'warning') && !/GPU stall|AudioContext encountered an error from the audio device/.test(m.text())) said.push(m.text().slice(0, 4000));
    });
    await page.addInitScript(() => {
      // Room between the pictures, or a slow machine never gets to answer what the test asks.
      window.requestAnimationFrame = (f) => window.setTimeout(() => f(performance.now()), 400);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
      const programs: Program[] = ((window as unknown as Spied).programs = []);
      const gl = WebGL2RenderingContext.prototype;
      const link = gl.linkProgram;
      gl.linkProgram = function (p) {
        const spy = this.getExtension('WEBGL_debug_shaders');
        const raw: string[] = [];
        const part = (kind: number): string => {
          const s = this.getAttachedShaders(p)!.find((k) => this.getShaderParameter(k, this.SHADER_TYPE) === kind)!;
          raw.push(this.getShaderSource(s)!);
          return `${this.getShaderSource(s)}\n\n// Translated\n\n${spy?.getTranslatedShaderSource(s) ?? ''}`;
        };
        // The shaders are thrown away after this.
        programs.push({ p, raw, source: `// Vertex shader\n\n${part(this.VERTEX_SHADER)}\n\n// Pixel shader\n\n${part(this.FRAGMENT_SHADER)}` });
        link.call(this, p);
      };
    });
    const glow = (): Promise<string> => page.evaluate(() => (window as unknown as Spied).abyss.view.glow);

    const look = async (when: string): Promise<void> => {
      const { count, all, bad, lost, on } = await page.evaluate(() => {
        const { abyss, programs } = window as unknown as Spied;
        const gl = abyss.view.renderer.getContext();
        const names = gl.getExtension('WEBGL_debug_renderer_info');
        const alive = programs.filter(({ p }) => gl.isProgram(p));
        return {
          count: alive.length,
          // Nothing can be asked any more once the context is gone.
          all: gl.isContextLost() ? programs.map((q) => q.source) : [],
          bad: alive.map(({ p, source }) => ({ ok: gl.getProgramParameter(p, gl.LINK_STATUS) as boolean, log: (gl.getProgramInfoLog(p) ?? '').trim(), source })).filter((l) => !l.ok || l.log),
          lost: gl.isContextLost(),
          on: names ? String(gl.getParameter(names.UNMASKED_RENDERER_WEBGL)) : '',
        };
      });
      console.log(`${name}, ${when}: ${count} programs on ${on}`);
      if (process.env['ANGLE']?.startsWith('d3d11') && !lost) expect.soft(on).toContain('Direct3D11');
      mkdirSync(info.outputDir, { recursive: true });
      bad.forEach((l, k) => writeFileSync(info.outputPath(`${when}-${k}-${l.ok ? 'warned' : 'failed'}.txt`), `${l.log}\n\n${l.source}`));
      all.forEach((source, k) => writeFileSync(info.outputPath(`${when}-all-${k}.txt`), source));
      expect.soft(bad.map((l) => l.log), `what the compiler said, ${when}`).toEqual([]);
      expect.soft(lost, `context lost, ${when}`).toBe(false);
      expect.soft(said.splice(0), `what the page said, ${when}`).toEqual([]);
    };

    await page.goto(`./?debug&nosw&fixed=${level}&light=${rich ? 1 : 0}&seed=7`);
    await page.waitForFunction(() => 'abyss' in window);
    // The rich light comes in a file of its own and is made in small steps, one in each picture.
    if (rich) await expect.poll(glow, { message: 'the rich light is on', timeout: 240_000 }).toBe('on');
    await page.waitForTimeout(2000);
    await look('title');
    // Without waiting for the button to stand still: that takes pictures, and each may take a second.
    await page.getByRole('button', { name: t('title.start') }).dispatchEvent('click');
    await expect.poll(() => page.evaluate(() => (window as unknown as Spied).abyss.mode), { timeout: 60_000 }).toBe('play');
    // From here on only what is asked for is drawn. The run is long, the pictures of it are few.
    await page.evaluate(() => void (window.requestAnimationFrame = () => 0));
    for (let k = 0; k < 5; k++) {
      await page.evaluate((night) => {
        const { abyss } = window as unknown as Spied;
        if (night) abyss.game.time = 135;
        abyss.advance(2, 1 / 30, false);
        abyss.advance(0.1);
        abyss.game.gulp();
        abyss.advance(0.2);
      }, k === 3);
      await page.waitForTimeout(100);
    }
    expect.soft(await page.evaluate(() => (window as unknown as Spied).abyss.game.people.count), 'somebody to draw').toBeGreaterThan(0);
    expect.soft(await glow()).toBe(rich ? 'on' : 'off');
    await look('run');
    if (level === 'ultra' && rich && process.env['ANGLE']?.startsWith('d3d11')) await clock(page);
  });
}

interface Stage {
  abyss: {
    view: {
      rehearsal: { open: boolean; step(): void };
      armMesh: { visible: boolean; count: number };
      scene: object;
      camera: object;
      renderer: { render(scene: object, camera: object): void; getContext(): WebGL2RenderingContext };
    };
  };
}

/**
 * Direct3D finishes a program at its first draw, which once stopped the game for 0.2 s at the first
 * level crossing. This tells how long a picture takes when the barrier comes into it, with the
 * rehearsal behind the title and without. Machines differ too much to ask for a number.
 */
test('the first barrier', async ({ playwright, launchOptions, channel, headless, baseURL }) => {
  // One after the other, or they would slow each other down.
  for (const rehearsed of [false, true]) {
    // A browser of its own, because programs are kept for as long as one is open.
    const browser = await playwright.chromium.launch({ ...launchOptions, ...(channel ? { channel } : {}), ...(headless === undefined ? {} : { headless }) });
    const page = await browser.newPage(baseURL ? { baseURL } : {});
    if (!rehearsed) {
      // Before the first picture.
      await page.addInitScript(() => {
        let kept: Stage['abyss'];
        Object.defineProperty(window, 'abyss', {
          get: () => kept,
          set: (v: Stage['abyss']) => {
            kept = v;
            v.view.rehearsal.step = () => {};
          },
        });
      });
    }
    await page.goto('./?debug&nosw&fixed=high&seed=7');
    await page.waitForFunction(() => !!(window as unknown as Stage).abyss);
    if (rehearsed) await page.waitForFunction(() => !(window as unknown as Stage).abyss.view.rehearsal.open, undefined, { timeout: 60_000 });
    else await page.waitForTimeout(3000);
    const ms = await page.evaluate(() => {
      const { view } = (window as unknown as Stage).abyss;
      const gl = view.renderer.getContext();
      const draw = (): number => {
        const t = performance.now();
        view.renderer.render(view.scene, view.camera);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        return Math.round(performance.now() - t);
      };
      draw();
      const before = draw();
      view.armMesh.visible = true;
      view.armMesh.count = 1;
      return { before, first: draw(), second: draw(), lost: gl.isContextLost() };
    });
    console.log(`barrier ${rehearsed ? 'rehearsed' : 'unprepared'}: ${ms.before} ms before it, ${ms.first} ms the first time, ${ms.second} ms the second time`);
    expect(ms.lost).toBe(false);
    await browser.close();
  }
});
