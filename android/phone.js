/* global console, setTimeout, clearTimeout, WebSocket, fetch */
/** What check.js and rate.js need to talk to an Android and to the page in the app. */
import { execFileSync } from 'node:child_process';

export const PKG = 'io.github.fabrimat.abyss.prototype';
export const ACTIVITY = `${PKG}/io.github.fabrimat.abyss.MainActivity`;
export const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 1e8, timeout: 120_000 }).trim();
export const shell = (line) => adb('shell', line);
export const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export async function until(what, f, ms = 60_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500)) {
    const v = await f();
    if (v) return v;
  }
  throw new Error(`waited in vain for ${what}`);
}

/**
 * Takes hold of the page without Playwright, which tells every page that it is in front, so that
 * nothing would happen in the background.
 */
export async function direct(extra = '') {
  shell(`am start -W -n ${ACTIVITY} --ez inspect true ${extra}`);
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
    const { result, error } = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (error || result.exceptionDetails) throw new Error(JSON.stringify(error ?? result.exceptionDetails));
    return result.result.value;
  };
  const press = (name) => run(`(() => { const b = [...document.querySelectorAll('button')].find((b) => b.innerText.trim().startsWith('${name}') && b.checkVisibility()); b?.click(); return Boolean(b); })()`);
  return { send, run, press, close: () => socket.close() };
}
