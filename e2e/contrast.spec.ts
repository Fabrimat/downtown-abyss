/**
 * What lies straight on the city, without a paper under it, can be read there: on snow, sand, streets and at
 * night. Everything is measured on real pictures, on the brightest, the darkest and a middling place of each.
 * SHOTS=1 also takes the pictures to shots/contrast-*.png and prints every value.
 */
import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { WORLD } from '../src/save';
import { t } from './words';

interface Hook {
  mode: string;
  game: {
    time: number;
    hunger: number;
    attention: number;
    hole: { x: number; z: number; r: number };
    world: { land: { offshore(x: number, z: number): number; ground(x: number, z: number): number } };
  };
  ui: { shout(text: string): void };
  view: { markMesh: { visible: boolean }; render(g: unknown, dt: number): void; project(x: number, y: number, z: number, out: { x: number; y: number }): boolean };
  advance(s: number, dt?: number, draw?: boolean): void;
}
type Win = { abyss: Hook; hold(): void; draw(pictures: number): void };

const shots = process.env['SHOTS'] !== undefined;
const SIZE = { width: 640, height: 480 };
/** The place in which something is shown and measured. */
const SPOT = { width: 150, height: 116 };

const SCENES = [
  { name: 'snow', query: '&season=winter&mass=300', clock: 30, settings: {} },
  { name: 'summer', query: '&season=summer&mass=300', clock: 30, settings: {} },
  { name: 'night', query: '&season=autumn&mass=300', clock: 135, settings: {} },
  { name: 'dark-snow', query: '&season=winter&mass=300', clock: 30, settings: { theme: 'dark' } },
  { name: 'stark-snow', query: '&season=winter&mass=300', clock: 30, settings: { contrast: 'more' } },
];

/** Letters need 4.5 to 1. A sign needs 3 to 1 along its outline, or most of it: something may lie there. */
const LETTERS = 4.5;
const SIGN = 3;
const SHAPE = 0.8;

/** Everything of the play view that has no paper of its own. */
const THINGS: { name: string; html: string; text?: string }[] = [
  { name: 'points', html: '<span class="pop" style="opacity:1">+120</span>', text: '.pop' },
  { name: 'many points', html: '<span class="pop big" style="opacity:1">+120</span>', text: '.pop' },
  { name: 'arrow', html: '<div class="arrow on"><i></i></div>' },
  { name: 'arrow to food', html: '<div class="arrow meal on"><i></i></div>' },
  { name: 'chevrons', html: '<div class="heave on"><i></i><i></i><i></i></div>' },
  { name: 'from where it is seen', html: '<div class="gazes"><i class="on"></i></div>' },
  { name: 'ring around the hole', html: '<div class="heard"><div class="hole-ring" style="width:60px;height:60px;margin:-30px"></div></div>' },
  { name: 'sound', html: '<div class="heard"><div><i style="--turn:0deg"></i></div></div>' },
  { name: 'what it fancies', html: '<div class="cravings"><div class="craving on"><span class="craving-tag">x2</span><i></i></div></div>' },
  { name: 'flag', html: 'copy .flag' },
  { name: 'large lettering', html: 'copy .banner' },
  { name: 'where the thumb is', html: '<div class="stick on"><i></i></div>' },
];

/** Contrast of all points that differ between two pictures of the same place. */
interface Found {
  points: number;
  /** Of the core of the letters: what nine of ten points reach. */
  low: number;
  /** Part of the outline with enough contrast for a sign, there or at most six points beside it: behind a line of ink. */
  part: number;
}

async function measure(bench: Page, a: Buffer, b: Buffer): Promise<Found> {
  return bench.evaluate(
    async ([one, two, sign]) => {
      let wide = 0;
      const read = async (s: string): Promise<Uint8ClampedArray> => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${s}`)).blob());
        const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        c.drawImage(image, 0, 0);
        wide = image.width;
        return c.getImageData(0, 0, image.width, image.height).data;
      };
      const light = (d: Uint8ClampedArray, k: number): number => {
        const [r, g, bl] = [d[k]!, d[k + 1]!, d[k + 2]!].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const [p, q] = [await read(one as string), await read(two as string)];
      const all: { by: number; ratio: number }[] = [];
      /** The contrast of every point, and 0 where nothing has changed. */
      const map = new Float32Array(p.length / 4);
      for (let k = 0; k < p.length; k += 4) {
        const by = Math.abs(p[k]! - q[k]!) + Math.abs(p[k + 1]! - q[k + 1]!) + Math.abs(p[k + 2]! - q[k + 2]!);
        if (by < 12) continue;
        const [x, y] = [light(p, k), light(q, k)];
        const ratio = (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
        map[k / 4] = ratio;
        all.push({ by, ratio });
      }
      const high = map.length / wide;
      let [edge, seen] = [0, 0];
      for (let y = 1; y < high - 1; y++) {
        for (let x = 1; x < wide - 1; x++) {
          const k = y * wide + x;
          if (map[k] === 0 || (map[k - 1] !== 0 && map[k + 1] !== 0 && map[k - wide] !== 0 && map[k + wide] !== 0)) continue;
          edge++;
          let best = 0;
          for (let j = Math.max(0, y - 6); j <= Math.min(high - 1, y + 6); j++) for (let i = Math.max(0, x - 6); i <= Math.min(wide - 1, x + 6); i++) best = Math.max(best, map[j * wide + i]!);
          if (best >= (sign as number)) seen++;
        }
      }
      // The edge of a letter is half of what is behind it.
      const most = all.reduce((m, v) => Math.max(m, v.by), 0);
      const core = all.filter((v) => v.by > most * 0.8).map((v) => v.ratio).sort((v, w) => v - w);
      return { points: all.length, low: core[Math.floor(core.length * 0.1)] ?? 0, part: seen / (edge || 1) };
    },
    [a.toString('base64'), b.toString('base64'), SIGN] as const,
  );
}

/** Runs in the page before the game: after `hold` it only draws when `draw` is called, always 50 milliseconds apart. */
function byHand(): void {
  const real = window.requestAnimationFrame.bind(window);
  let held = false;
  let now = 0;
  /** All that wait for the next picture, also before `hold`: one that is on its way then must not be lost. */
  let waiting: FrameRequestCallback[] = [];
  const next = (time: number): void => {
    const due = waiting;
    waiting = [];
    for (const f of due) f(time);
  };
  const turn = (time: number): void => {
    if (held) return;
    real(turn);
    next(time);
  };
  real(turn);
  window.requestAnimationFrame = (f) => waiting.push(f);
  Object.assign(window, {
    hold: () => {
      held = true;
      now = performance.now() + 1000;
      // Smoke and drops are thrown by chance.
      let seed = 7;
      Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    },
    draw: (pictures: number) => {
      for (let k = 0; k < pictures; k++) {
        if (waiting.length === 0) throw new Error('nothing waits for a picture');
        next((now += 50));
      }
    },
  });
}

/** The brightest, the darkest and a middling place of the city, clear of the hole. */
async function spots(page: Page, bench: Page): Promise<{ name: string; x: number; y: number }[]> {
  const taken = await page.evaluate(() => {
    const { view, game } = (window as never as Win).abyss;
    const at = { x: 0, y: 0 };
    view.project(game.hole.x, 0, game.hole.z, at);
    return [at.x - 60, at.y - 60, at.x + 60, at.y + 60];
  });
  const whole = (await page.screenshot()).toString('base64');
  return bench.evaluate(
    async ([picture, away, w, h]) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture as string}`)).blob());
      const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
      c.drawImage(image, 0, 0);
      const found: { x: number; y: number; light: number }[] = [];
      const [left, top, right, bottom] = away as number[];
      for (let y = 0; y + (h as number) <= image.height; y += 12) {
        for (let x = 0; x + (w as number) <= image.width; x += 12) {
          if (x < right! && x + (w as number) > left! && y < bottom! && y + (h as number) > top!) continue;
          const { data } = c.getImageData(x + (w as number) / 4, y + (h as number) / 4, (w as number) / 2, (h as number) / 2);
          let sum = 0;
          for (let k = 0; k < data.length; k += 4) sum += 0.3 * data[k]! + 0.59 * data[k + 1]! + 0.11 * data[k + 2]!;
          found.push({ x, y, light: (sum * 4) / data.length });
        }
      }
      found.sort((p, q) => p.light - q.light);
      return ([['dark', 0], ['middling', found.length >> 1], ['bright', found.length - 1]] as const).map(([name, k]) => ({ name, x: found[k]!.x, y: found[k]!.y }));
    },
    [whole, taken, SPOT.width, SPOT.height] as const,
  );
}

for (const { name, query, clock, settings } of SCENES) {
  test(`what lies on the city can be seen, ${name}`, async ({ browser }) => {
    test.setTimeout(420_000);
    const context = await browser.newContext({ viewport: SIZE });
    const page = await context.newPage();
    const bench = await context.newPage();
    await bench.goto('about:blank');
    await page.bringToFront();
    await page.addInitScript((s) => (localStorage['downtown-abyss'] ??= JSON.stringify(s)), { version: 1, world: WORLD, taught: true, settings });
    await page.addInitScript(byHand);
    await page.goto(`./?debug&nosw&fixed=low&seed=7&lang=en${query}`);
    // From here to the measuring no picture depends on the speed of the machine, so the places are always the same.
    await page.getByRole('button', { name: t('title.start') }).evaluate((start: HTMLElement) => {
      (window as never as Win).hold();
      start.click();
    });
    expect(await page.evaluate(() => (window as never as Win).abyss.mode)).toBe('play');
    await page.evaluate((time) => {
      const { abyss, draw } = window as never as Win;
      abyss.game.time = time;
      for (let k = 0; k < 3; k++) {
        abyss.game.hunger = 90;
        abyss.game.attention = 0;
        abyss.advance(1, 1 / 30, false);
      }
      abyss.advance(0.1);
      // Until the camera has come to rest. From then on it stands still.
      draw(50);
    }, clock);
    await page.waitForTimeout(1000);
    await page.evaluate(() => {
      const box = document.createElement('div');
      box.className = 'bench';
      box.style.cssText = 'position:absolute;z-index:9;left:0;top:0;width:0;height:0';
      document.querySelector('.hud')!.append(box);
      (window as never as Win).abyss.ui.shout('Gulp');
      // Only the city, and what is put onto it here.
      const bare = document.createElement('style');
      bare.textContent = '.hud > :not(.bench, .heard) { visibility: hidden !important; }';
      document.head.append(bare);
    });
    const wrong: string[] = [];
    const say = (what: string, found: Found, good: boolean): void => {
      const line = `${name}, ${what}: letters ${found.low.toFixed(2)}, shape ${(found.part * 100).toFixed(0)} %, ${found.points} points`;
      if (shots) console.log(good ? 'ok ' : 'BAD', line);
      if (!good) wrong.push(line);
    };
    if (shots) mkdirSync('shots', { recursive: true });

    for (const spot of await spots(page, bench)) {
      const clip = { x: spot.x, y: spot.y, ...SPOT };
      const show = (html: string, css = ''): Promise<void> =>
        page.evaluate(
          ([inner, style, x, y]) => {
            const box = document.querySelector<HTMLElement>('.bench')!;
            box.style.left = `${x}px`;
            box.style.top = `${y}px`;
            // The button of the game itself, with everything that belongs to it.
            if ((inner as string).startsWith('gulp')) {
              const b = document.querySelector('.gulp')!.cloneNode(true) as HTMLElement;
              b.classList.remove('ready');
              b.style.setProperty('--wait', '0.5');
              b.style.position = 'absolute';
              b.style.translate = '-50% -50%';
              box.replaceChildren(b);
              void b.offsetWidth;
              if (inner !== 'gulp waits') b.classList.add('ready');
              void getComputedStyle(b).backgroundColor;
              // The first moment of the change, and its end.
              for (const a of b.getAnimations()) if (inner === 'gulp turns ready') { a.pause(); a.currentTime = 40; } else a.finish();
            } else if ((inner as string).startsWith('copy ')) {
              const copy = document.querySelector((inner as string).slice(5))!.cloneNode(true) as HTMLElement;
              copy.classList.remove('go');
              copy.classList.add('on');
              Object.assign(copy.style, { opacity: '1', top: '0', left: '0', transform: 'translate(-50%, -50%)' });
              box.replaceChildren(copy);
            } else box.innerHTML = inner as string;
            for (const a of box.getAnimations({ subtree: true })) if (a instanceof CSSAnimation) { a.pause(); a.currentTime = 0; }
            document.querySelector('.bench-style')?.remove();
            const s = document.createElement('style');
            s.className = 'bench-style';
            s.textContent = style as string;
            document.head.append(s);
          },
          [html, css, spot.x + SPOT.width / 2, spot.y + SPOT.height / 2] as const,
        );
      await show('');
      const empty = await page.screenshot({ clip });
      for (const thing of THINGS) {
        await show(thing.html);
        const path = shots ? { path: `shots/contrast-${name}-${spot.name}-${thing.name.replaceAll(' ', '-')}.png` } : {};
        const there = await page.screenshot({ clip, ...path });
        const what = `${thing.name} on a ${spot.name} place`;
        if (thing.text) {
          await show(thing.html, `.bench ${thing.text} { color: transparent !important; }`);
          const found = await measure(bench, there, await page.screenshot({ clip }));
          say(what, found, found.points > 40 && found.low >= LETTERS);
        } else {
          const found = await measure(bench, there, empty);
          say(what, found, found.points > 40 && found.part >= SHAPE);
        }
      }
      for (const state of ['gulp waits', 'gulp turns ready', 'gulp is ready']) {
        await show(state);
        const there = await page.screenshot({ clip, ...(shots ? { path: `shots/contrast-${name}-${spot.name}-${state.replaceAll(' ', '-')}.png` } : {}) });
        await page.evaluate(() => {
          document.querySelector<HTMLElement>('.bench .gulp-label')!.style.color = 'transparent';
        });
        const found = await measure(bench, there, await page.screenshot({ clip }));
        say(`${state} on a ${spot.name} place`, found, found.points > 40 && found.low >= LETTERS);
      }
      await show('');
    }

    // The signs over food are drawn with the city.
    const marks = async (on: boolean): Promise<Buffer> => {
      await page.evaluate((seen) => {
        const { view, game } = (window as never as Win).abyss;
        view.render(game, 0);
        if (seen) return;
        view.markMesh.visible = false;
        view.render(game, 0);
      }, on);
      await page.waitForTimeout(300);
      return page.screenshot();
    };
    const found = await measure(bench, await marks(true), await marks(false));
    if (found.points > 200) say('signs over food', found, found.part >= SHAPE);

    // All around the hole something of its rim or its wall stands out from the ground beside it.
    await page.evaluate(() => {
      const { view, game } = (window as never as Win).abyss;
      view.render(game, 0);
    });
    await page.waitForTimeout(300);
    const around = await page.evaluate(() => {
      const { view, game } = (window as never as Win).abyss;
      const { x, z, r } = game.hole;
      const at = { x: 0, y: 0 };
      return Array.from({ length: 48 }, (_, k) =>
        Array.from({ length: 25 }, (_, n) => {
          const far = r * (0.6 + n * 0.03);
          view.project(x + Math.cos((k * Math.PI) / 24) * far, 0, z + Math.sin((k * Math.PI) / 24) * far, at);
          return [Math.round(at.x), Math.round(at.y)] as const;
        }),
      );
    });
    const least = await bench.evaluate(
      async ([picture, rays]) => {
        const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture as string}`)).blob());
        const c = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
        c.drawImage(image, 0, 0);
        const light = ([x, y]: readonly [number, number]): number => {
          const [r, g, b] = [...c.getImageData(x, y, 1, 1).data].map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        return (rays as (readonly [number, number])[][]).map((ray) => {
          const all = ray.map(light);
          const out = all.slice(18).sort((p, q) => p - q)[3]!;
          return Math.max(...all.slice(0, 17).map((v) => (Math.max(v, out) + 0.05) / (Math.min(v, out) + 0.05)));
        });
      },
      [(await page.screenshot(shots ? { path: `shots/contrast-${name}.png` } : {})).toString('base64'), around] as const,
    );
    // The rim is a dashed line: a gap in it counts with the dashes on both sides.
    const good = least.filter((v, k) => Math.max(v, least.at(k - 1)!, least[(k + 1) % least.length]!) >= SIGN).length / least.length;
    if (shots) console.log(name, 'edge of the hole', least.map((v) => v.toFixed(1)).join(' '));
    // Its dark inside shows the hole anywhere. On light ground a part of the rim is weak: more contrast puts a ring there.
    if (good < ('contrast' in settings ? 0.95 : 0.75)) wrong.push(`${name}: only ${(good * 100).toFixed(0)} % of the edge of the hole stands out`);
    await context.close();
    expect(wrong).toEqual([]);
  });
}
