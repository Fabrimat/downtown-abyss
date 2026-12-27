/* global process, console */
/**
 * Whether one package freezes the emulated Android more often than another: `node freeze.js some.apk`.
 * Starts the game six times, plays a little by blind touches, and looks after every step whether Android
 * still answers. Nothing holds on to the page, so the check itself cannot be the reason.
 */
import { execFileSync } from 'node:child_process';
import { ACTIVITY, PKG, adb, shell, wait } from './phone.js';

const host = (line) => execFileSync('bash', ['-c', line], { encoding: 'utf8' }).trim();
const begin = Date.now();
const say = (text) => console.log(`${String(Math.round((Date.now() - begin) / 1000)).padStart(4)} s  ${text}`);

let step = 'install';
try {
  shell('settings put secure immersive_mode_confirmations confirmed');
  adb('install', '-r', process.argv[2]);
  for (let n = 1; n <= 6; n++) {
    step = `start ${n}`;
    shell(`am start -W -n ${ACTIVITY}`);
    await wait(12_000);
    step = `title ${n}`;
    shell('echo');
    // "Open up", or "Continue" at the same place.
    shell('input tap 540 1288');
    for (let k = 1; k <= 5; k++) {
      await wait(3000);
      step = `run ${n}, touch ${k}`;
      shell(`input swipe 540 1500 ${k % 2 ? 900 : 200} 1300 1500`);
    }
    step = `end ${n}`;
    say(`round ${n} is through, app ${shell(`pidof ${PKG} || true`) ? 'runs' : 'GONE'}, ${shell('cat /proc/meminfo | grep MemAvailable')}`);
    shell(`am force-stop ${PKG}`);
    await wait(1000);
  }
  say('RESULT never froze');
} catch (e) {
  say(`RESULT froze at ${step}: ${e.message.split('\n')[0]}`);
  console.log(host('free -m; ps -eo pid,stat,pcpu,rss,etimes,comm --sort=-pcpu | head -8; adb devices'));
  // Which part of the emulator is busy or waiting.
  console.log(host('p=$(pgrep -f qemu-system | head -1); [ -n "$p" ] && top -H -b -n 1 -p "$p" | head -25 || echo "the emulator is gone"'));
  process.exitCode = 1;
}
