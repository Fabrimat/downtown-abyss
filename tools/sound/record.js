// Records a minute of the built game exactly as it goes to the speaker, however slow the machine is.
//
// The game runs unchanged, but time is ours: its audio context is an offline one that stops thirty times a second, lets the
// game draw one frame (without a picture) and goes on. Needs `npm run build` and the browser of the tests.
//
// usage: node tools/sound/record.js OUT.f32 [seconds] [query] [settings]      two channels, 48 kHz, 32 bit float
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const [, , out, seconds = '60', query = '&mass=400', settings = '{}'] = process.argv;
const port = process.env['PORT'] ?? '4173';
const server = spawn('npx', ['vite', 'preview', '--port', port, '--strictPort'], { stdio: 'ignore', detached: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

/** Runs in the page before the game does. */
const prepare = ({ seconds, settings }) => {
  if (location.protocol === 'http:') localStorage.setItem('downtown-abyss', JSON.stringify({ taught: true, settings: { quality: 'low', ...settings } }));
  const offline = new OfflineAudioContext(2, 48000 * seconds, 48000);
  const pass = { state: 'running', resume: async () => undefined, suspend: async () => undefined };
  window.AudioContext = function () {
    return new Proxy(offline, {
      get(t, k) {
        if (k in pass) return pass[k];
        const v = Reflect.get(t, k);
        return typeof v === 'function' ? v.bind(t) : v;
      },
    });
  };
  const own = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (f) => {
    window.tape.frame = f;
    return window.tape.held ? 0 : own(f);
  };
  window.tape = { offline, held: false, frame: null };
};

/** Lets the game play by itself, with everything that can happen in one minute. */
const play = async (seconds) => {
  const { abyss, tape } = window;
  const { sound, game } = abyss;
  tape.held = true;
  await new Promise((r) => setTimeout(r, 200));
  abyss.view.renderer.render = () => undefined;
  abyss.useAutoplayer();
  const { director } = sound;
  const ask = director.ask.bind(director);
  const names = {};
  const log = [];
  let asked = 0;
  let cut = 0;
  let most = 0;
  director.ask = (name, now, where) => {
    asked++;
    const v = ask(name, now, where);
    if (v) {
      names[name] = (names[name] ?? 0) + 1;
      cut += v.drop.length;
      most = Math.max(most, director.count(now));
    }
    return v;
  };
  const { offline } = tape;
  const t0 = performance.now();
  let k = 0;
  const step = () => {
    const now = offline.currentTime;
    // Attention for the middle of the minute, hunger for the last seconds.
    if (now > seconds * 0.3 && now < seconds * 0.85) game.attention = 5;
    game.hunger = now > seconds - 7 ? 14 : Math.max(game.hunger, 50);
    tape.frame(t0 + now * 1000);
    if (k % 300 === 0) log.push(`${now.toFixed(0)} s: radius ${game.hole.r.toFixed(1)}, siege ${game.crews.air.siege.phase}, lid ${game.crews.lid.phase}, score ${game.score}, ${abyss.mode}`);
    k++;
    if ((k + 1) / 30 < seconds) offline.suspend(k / 30).then(next);
  };
  const next = () => {
    try {
      step();
    } catch (e) {
      log.push(String(e));
    }
    offline.resume();
  };
  offline.suspend(0).then(next);
  const b = await offline.startRendering();
  const [l, r] = [b.getChannelData(0), b.getChannelData(1)];
  const all = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) {
    all[i * 2] = l[i];
    all[i * 2 + 1] = r[i];
  }
  const u = new Uint8Array(all.buffer);
  let bin = '';
  for (let i = 0; i < u.length; i += 32768) bin += String.fromCharCode(...u.subarray(i, i + 32768));
  return { data: btoa(bin), log, asked, played: sound.started, cut, most, names, siege: { downs: game.downs, corks: game.corks } };
};

try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.on('pageerror', (e) => console.log('error in the page:', e.message));
  await page.addInitScript(prepare, { seconds: Number(seconds), settings: JSON.parse(settings) });
  for (let i = 0; ; i++) {
    const ok = await page.goto(`http://localhost:${port}/?debug&nosw&fixed&seed=7${query}`).catch(() => null);
    if (ok) break;
    if (i > 20) throw new Error('the preview does not answer');
    await new Promise((r) => setTimeout(r, 500));
  }
  await page.getByRole('button', { name: 'Open up' }).click();
  await page.waitForFunction(() => window.abyss.sound.ready.length === 3, null, { timeout: 60_000 });
  const { data, ...rest } = await page.evaluate(play, Number(seconds));
  writeFileSync(out, Buffer.from(data, 'base64'));
  console.log(rest);
} finally {
  await browser.close();
  process.kill(-server.pid);
}
