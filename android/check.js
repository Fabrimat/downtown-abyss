/* global process, console, setTimeout, clearTimeout, setInterval, clearInterval, window, document, navigator, localStorage, getComputedStyle, innerWidth, innerHeight, AudioContext, WebSocket, fetch */
/**
 * Plays with the package on an Android that is already running, a phone or an emulator:
 * `node check.js first.apk second.apk pictures/`. The second package is the same game with a
 * higher number, to see that saves outlive an update. The network stays off all the time.
 */
import { _android as android } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [first, second, folder = 'pictures'] = process.argv.slice(2);
const PKG = 'io.github.fabrimat.abyss.prototype';
const ACTIVITY = `${PKG}/io.github.fabrimat.abyss.MainActivity`;
const LONG = 180_000;
mkdirSync(folder, { recursive: true });

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8, timeout: 120_000 }).trim();
const shell = (line) => adb('shell', line);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const picture = (name) => writeFileSync(join(folder, `${name}.png`), execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1e8 }));
const front = () => shell('dumpsys activity activities').match(/topResumedActivity=.*/)?.[0] ?? '';

const results = [];
function check(what, ok, more = '') {
  results.push(Boolean(ok));
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${what}${more === '' ? '' : `: ${more}`}`);
}

async function until(what, f, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500)) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`waited in vain for ${what}`);
}

const errors = [];
let device;
/** Starts the app and takes hold of its page. */
async function open(extra = '') {
  shell(`am start -W -n ${ACTIVITY} ${extra}`);
  const view = await device.webView({ pkg: PKG }, { timeout: LONG });
  const page = await view.page();
  page.setDefaultTimeout(LONG);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return page;
}
const close = async () => {
  shell(`am force-stop ${PKG}`);
  await wait(2000);
};
/**
 * Takes hold of the page without Playwright, which tells every page that it is in front, so that
 * nothing would happen in the background.
 */
async function direct() {
  shell(`am start -W -n ${ACTIVITY}`);
  const pid = shell(`pidof ${PKG}`);
  const port = adb('forward', 'tcp:0', `localabstract:webview_devtools_remote_${pid}`);
  const target = await until('the page', async () => {
    const all = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => []);
    return all.find((p) => p.type === 'page' && p.url.startsWith('http'));
  });
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((done, fail) => {
    socket.onopen = done;
    socket.onerror = fail;
  });
  /** Whether the app has died, or all of Android has stopped answering. */
  const alive = () => {
    try {
      return `Android answers, app ${shell(`pidof ${PKG} || true`) || 'gone'}, was ${pid}`;
    } catch (e) {
      return `Android does not answer (${e.message.trim()})`;
    }
  };
  const waiting = new Map();
  let last = 0;
  socket.onmessage = (m) => {
    const { id, ...answer } = JSON.parse(m.data);
    waiting.get(id)?.(answer);
    waiting.delete(id);
  };
  socket.onclose = () => console.log(`      connection closed, ${alive()}`);
  const send = (method, params = {}) =>
    new Promise((done, fail) => {
      const id = ++last;
      const late = setTimeout(() => fail(new Error(`no answer to ${method}, ${alive()}`)), 30_000);
      waiting.set(id, (answer) => {
        clearTimeout(late);
        done(answer);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  /** With a touch, as far as the page knows. */
  const run = async (expression) => {
    const { result, error } = await send('Runtime.evaluate', { expression, returnByValue: true, userGesture: true });
    if (error || result.exceptionDetails) throw new Error(JSON.stringify(error ?? result.exceptionDetails));
    return result.result.value;
  };
  const press = (name) => run(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith('${name}') && b.checkVisibility()); b?.click(); return Boolean(b); })()`);
  return { run, press, close: () => socket.close() };
}
const button = (page, name) => page.getByRole('button', { name, exact: true });

/** Middle of something on the screen of the system, by its text. */
async function tapText(pattern) {
  const at = await until(String(pattern), () => {
    // Fails while windows are still moving.
    const all = shell('rm -f /sdcard/window.xml; uiautomator dump /sdcard/window.xml > /dev/null 2>&1; cat /sdcard/window.xml 2> /dev/null || true');
    const node = all.match(/<node [^>]*>/g)?.find((n) => pattern.test(n.match(/ text="([^"]*)"/)?.[1] ?? ''));
    return node?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number);
  });
  shell(`input tap ${(at[0] + at[2]) >> 1} ${(at[1] + at[3]) >> 1}`);
}

/** Runs in the page, to be able to ask for the state of the sound. */
function listen() {
  window.sounds = [];
  window.AudioContext = class extends AudioContext {
    constructor(...a) {
      super(...a);
      window.sounds.push(this);
    }
  };
}

async function play() {
  [device] = await android.devices();
  if (!device) throw new Error('no Android here');
  // Otherwise everything waits for an answer that never comes.
  let done = false;
  const watch = setInterval(() => {}, 1000);
  device.on('close', () => {
    if (done) return clearInterval(watch);
    check('went through to the end', false, 'the connection to Android was lost');
    process.exit(1);
  });
  shell('cmd connectivity airplane-mode enable');
  // Android explains full screen once, on top of everything.
  shell('settings put secure immersive_mode_confirmations confirmed');
  const webView = Number(shell('dumpsys webviewupdate').match(/Current WebView package.*?, (\d+)\./)?.[1]);
  console.log(`      Android ${shell('getprop ro.build.version.release')}, web view ${webView}`);
  adb('install', '-r', first);
  shell('logcat -c');

  const wanted = shell(`dumpsys package ${PKG}`).match(/requested permissions:\n((?: {6}.*\n)*)/)?.[1].trim().split(/\s+/) ?? [];
  check('asks only for vibration', wanted.filter((p) => !p.startsWith(PKG)).join() === 'android.permission.VIBRATE', wanted.join(', '));

  let page = await open();
  await page.addInitScript(listen);
  await page.reload();
  await button(page, 'Open up').waitFor();
  check('starts without a network', shell('cmd connectivity airplane-mode').includes('enabled'));
  await wait(5000);
  picture('1-title');

  const size = await page.evaluate(() => ({ w: innerWidth * window.devicePixelRatio, h: innerHeight * window.devicePixelRatio, top: getComputedStyle(document.documentElement).getPropertyValue('--top'), at: document.querySelector('canvas').getBoundingClientRect().top, gl: Boolean(document.createElement('canvas').getContext('webgl2')) }));
  const screen = shell('wm size').match(/(\d+)x(\d+)/).slice(1).map(Number);
  const insets = shell('dumpsys window displays').match(/DisplayCutout\{insets=Rect\([^)]*\)/)?.[0] ?? 'no cutout';
  console.log(`      page ${Math.round(size.w)} x ${Math.round(size.h)}, screen ${screen.join(' x ')}, --top ${size.top}, ${insets}`);
  check('bars of the system are hidden', !/type=(statusBars|navigationBars)[^\n]*visible=true/.test(shell(`dumpsys window ${PKG}`).split('mRequestedVisibleTypes')[0]) && Math.abs(size.w - screen[0]) < 4);
  if (webView >= 140) check('the page fills the screen and knows of the camera hole', Math.abs(size.h - screen[1]) < 4 && Number(size.top.match(/, (\d+)/)?.[1]) > 12, size.top);

  await button(page, 'Settings').click();
  check('says that it is ready offline', await page.getByText('Ready to play offline').isVisible());
  await page.locator('.line', { hasText: 'Progress' }).getByRole('button').click();
  await button(page, 'Save as file').click();
  await until('the dialog of the system', () => front().includes('documentsui'));
  await wait(3000);
  picture('2-save');
  await tapText(/^save$/i);
  await until('the game in front again', () => front().includes(PKG));
  const kept = await until('the file', () => shell('cat /sdcard/Download/downtown-abyss-progress.txt 2>/dev/null || true'), 20_000).catch(() => '');
  check('writes a file where the player wants it', kept.startsWith('ABYSS1:'), `${kept.length} characters`);
  shell('input keyevent KEYCODE_BACK');
  await page.getByText('Ready to play offline').waitFor();
  shell('input keyevent KEYCODE_BACK');
  await button(page, 'Open up').waitFor();
  check('back leaves a page of the menu', true);

  check('no sound before the first touch of a run', await page.evaluate(() => window.sounds.every((s) => s.state !== 'running') || navigator.userActivation.hasBeenActive));
  await button(page, 'Open up').click();
  await button(page, 'Pause').waitFor();
  await wait(15_000);
  picture('3-run');
  check('sound runs', await page.evaluate(() => window.sounds.some((s) => s.state === 'running')));
  check('vibration is allowed', await page.evaluate(() => navigator.vibrate(20)));

  shell('input keyevent KEYCODE_BACK');
  await button(page, 'Keep eating').waitFor();
  picture('4-pause');
  check('back pauses the run', true);
  shell('input keyevent KEYCODE_BACK');
  await button(page, 'Keep eating').waitFor({ state: 'detached' });
  check('back goes on with it', true);

  // The web view writes to disk a little later. How much later is measured further down.
  await wait(15_000);
  await close();
  const plain = await direct();
  // The game makes its sound at the first touch, so this is in time.
  await plain.run(`(${listen})()`);
  await wait(5000);
  let why = '';
  await until('the button to go on', () => plain.press('Continue').catch((e) => ((why = e.message), false)), LONG).finally(() => why && console.log(`      ${why}`));
  await wait(5000);
  await plain.press('Keep eating');
  await wait(5000);
  const STATE = `({ hidden: document.hidden, paused: document.body.innerText.includes('Keep eating'), sound: window.sounds.some((s) => s.state === 'running') })`;
  const playing = await plain.run(STATE);
  check('goes on with the kept run, with sound', !playing.hidden && !playing.paused && playing.sound, JSON.stringify(playing));
  shell('input keyevent KEYCODE_HOME');
  await until('the page to be hidden', () => plain.run('document.hidden'));
  await wait(2000);
  const away = await plain.run(STATE);
  check('in the background it is paused and quiet', away.paused && !away.sound, JSON.stringify(away));
  const before = await plain.run(`localStorage.getItem('downtown-abyss run')`);
  shell(`am start -W -n ${ACTIVITY}`);
  await until('the page to be back', () => plain.run('!document.hidden'));
  check('comes back paused', (await plain.run(STATE)).paused);
  plain.close();
  await wait(15_000);

  // Somebody leaves the game and throws it out of the recent apps at once: is the last save on the disk?
  const lasts = [];
  for (const seconds of [1, 3, 6, 12]) {
    let app = await direct();
    await wait(8000);
    await app.run(`localStorage.setItem('probe', '${seconds}')`);
    shell('input keyevent KEYCODE_HOME');
    await until('the page to be hidden', () => app.run('document.hidden'));
    await wait(seconds * 1000);
    app.close();
    await close();
    app = await direct();
    lasts.push(`${seconds} s ${(await app.run(`localStorage.getItem('probe')`)) === String(seconds) ? 'kept' : 'lost'}`);
    app.close();
    await wait(1000);
  }
  console.log(`      a save, then out of the app and killed after: ${lasts.join(', ')}`);

  await close();
  adb('install', '-r', second);
  page = await open();
  await button(page, 'Continue').waitFor();
  const after = await page.evaluate(() => localStorage.getItem('downtown-abyss run'));
  check('the run is still there after an update of the app', JSON.parse(after).id === JSON.parse(before).id, shell(`dumpsys package ${PKG}`).match(/versionCode=\d+/)[0]);
  picture('5-updated');
  shell('input keyevent KEYCODE_BACK');
  await until('the launcher', () => !front().includes(PKG), 20_000);
  check('back on the title goes to the background', true);
  await close();

  const early = errors.length;
  page = await open('--activity-clear-task --es measure medium');
  await page.waitForFunction(() => window.abyss?.mode === 'play' && window.abyss.stats().quality === 'medium');
  await wait(10_000);
  picture('6-measure');
  const own = await page.evaluate(() => ({ run: localStorage['downtown-abyss run'], stats: window.abyss.stats() }));
  check('the scene for measuring plays by itself and leaves the run alone', own.run === after && own.stats.frames > 0, `${own.stats.calls} draw calls, ${own.stats.triangles} triangles`);
  await close();

  const crash = shell('logcat -b crash -d');
  check('no crash', !crash.includes(PKG), crash.slice(0, 2000));
  // Nobody has touched the scene for measuring, so it may not vibrate.
  const wrong = errors.filter((e, i) => i < early || !e.startsWith('Blocked call to navigator.vibrate'));
  check('no error in the page', wrong.length === 0, wrong.join(' | '));
  done = true;
  await device.close();
}

try {
  await play();
} catch (e) {
  check('went through to the end', false, e.stack);
  try {
    picture('9-where-it-stopped');
  } catch (e) {
    console.log(`      no picture: ${e.message}`);
    process.exit(1);
  }
}
writeFileSync(join(folder, 'log.txt'), shell('logcat -d').split('\n').filter((l) => /Capacitor|chromium|AndroidRuntime|fabrimat/.test(l)).join('\n'));
process.exit(results.every(Boolean) ? 0 : 1);
