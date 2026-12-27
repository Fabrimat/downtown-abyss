/* global process, console, setTimeout, window, document, navigator, localStorage, getComputedStyle, innerWidth, innerHeight, AudioContext */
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

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8 }).trim();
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

async function play() {
  [device] = await android.devices();
  if (!device) throw new Error('no Android here');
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
  // To be able to ask for the state of the sound.
  await page.addInitScript(() => {
    window.sounds = [];
    window.AudioContext = class extends AudioContext {
      constructor(...a) {
        super(...a);
        window.sounds.push(this);
      }
    };
  });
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

  shell('input keyevent KEYCODE_HOME');
  await until('the page to be hidden', () => page.evaluate(() => document.hidden));
  await wait(1000);
  const away = await page.evaluate(() => ({ paused: document.body.innerText.includes('Keep eating'), quiet: window.sounds.every((s) => s.state !== 'running'), run: localStorage.getItem('downtown-abyss run') !== null }));
  check('in the background it is paused, quiet and kept', away.paused && away.quiet && away.run, JSON.stringify(away));
  shell(`am start -W -n ${ACTIVITY}`);
  await until('the page to be back', () => page.evaluate(() => !document.hidden));
  check('comes back paused', await button(page, 'Keep eating').isVisible());

  const before = await page.evaluate(() => localStorage.getItem('downtown-abyss run'));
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

  page = await open('--activity-clear-task --es measure medium');
  await page.waitForFunction(() => window.abyss?.mode === 'play' && window.abyss.stats().quality === 'medium');
  await wait(10_000);
  picture('6-measure');
  const own = await page.evaluate(() => ({ run: localStorage['downtown-abyss run'], stats: window.abyss.stats() }));
  check('the scene for measuring plays by itself and leaves the run alone', own.run === after && own.stats.frames > 0, `${own.stats.calls} draw calls, ${own.stats.triangles} triangles`);
  await close();

  const crash = shell('logcat -b crash -d');
  check('no crash', !crash.includes(PKG), crash.slice(0, 2000));
  check('no error in the page', errors.length === 0, errors.join(' | '));
  await device.close();
}

try {
  await play();
} catch (e) {
  check('went through to the end', false, e.stack);
  picture('9-where-it-stopped');
}
writeFileSync(join(folder, 'log.txt'), shell('logcat -d').split('\n').filter((l) => /Capacitor|chromium|AndroidRuntime|fabrimat/.test(l)).join('\n'));
process.exit(results.every(Boolean) ? 0 : 1);
