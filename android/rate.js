/* global process, console */
/**
 * How many pictures per second Android lets a page in the app have, on an emulator with a screen of 120:
 * `node rate.js first-way.apk new.apk`. The first is built like the first package: debuggable, and declared
 * as a game. The page is a plain text, so the emulator is quick enough. `asis` leaves out that the app asks for more.
 */
import { PKG, adb, direct, shell, wait } from './phone.js';

const [game, plain] = process.argv.slice(2);
shell('settings put secure immersive_mode_confirmations confirmed');
console.log(`limit for games: ${shell('getprop ro.surface_flinger.game_default_frame_rate_override') || 'not set'}, enabled: ${shell('getprop persist.graphics.game_default_frame_rate.enabled') || 'not set'}`);
console.log(shell("dumpsys display | grep -o 'fps=[0-9.]*' | sort | uniq -c"));
for (const [name, apk] of [['declared as a game, debuggable', game], ['new package', plain]]) {
  adb('install', '-r', '-d', apk);
  for (const extra of ['--ez asis true', '']) {
    const app = await direct(extra);
    await wait(3000);
    await app.send('Page.navigate', { url: 'https://localhost/licences.txt' });
    await wait(4000);
    const steps = await app.run(`new Promise((done) => { const at = []; const f = (t) => (at.push(t) < 360 ? requestAnimationFrame(f) : done(at.slice(60).map((v, k) => v - at[k + 59]).sort((a, b) => a - b))); requestAnimationFrame(f); })`);
    const middle = steps[steps.length >> 1];
    const about = await app.run(`window.Capacitor.nativePromise('Shell', 'about', {}).then((r) => r.lines)`);
    console.log(`${name}, ${extra ? 'asks for nothing' : 'asks for the most'}: ${(1000 / middle).toFixed(0)} per second (${middle.toFixed(1)} ms)\n    ${about.join('\n    ')}`);
    app.close();
    shell(`am force-stop ${PKG}`);
    await wait(1000);
  }
}
