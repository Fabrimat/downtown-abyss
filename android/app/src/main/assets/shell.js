/*
  Runs in the web view before the game does. The game itself is the unchanged web build; this file
  stands in for what a browser has and a web view has not.
*/
/* global window, document, navigator, location, localStorage, Storage, HTMLAnchorElement, KeyboardEvent, MessagePort, URLSearchParams, fetch, console */
'use strict';
(() => {
  // All files are in the app, so there is nothing to copy and nothing to look for. A real worker would keep
  // a second copy of the game, and show the old one once more after an update of the app.
  const build = () => document.querySelector('meta[name="build"]')?.content ?? '';
  const answers = { whole: () => 'ready', version: build };
  const quiet = { addEventListener() {}, removeEventListener() {} };
  const worker = {
    ...quiet,
    state: 'activated',
    postMessage(what, ports) {
      const port = ports?.[0];
      if (port instanceof MessagePort) port.postMessage(answers[what]?.() ?? '');
    },
  };
  const registration = { ...quiet, active: worker, waiting: null, installing: null, update: async () => registration };
  const container = { ...quiet, controller: worker, ready: Promise.resolve(registration), register: async () => registration, getRegistration: async () => registration };
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });

  // A web view has no downloads. The app asks where to put the file instead.
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (!this.download || !this.href.startsWith('blob:')) return click.call(this);
    const name = this.download;
    fetch(this.href)
      .then((r) => r.text())
      .then((text) => window.Capacitor.nativePromise('Shell', 'save', { name, text }))
      .catch((e) => console.warn('file', String(e?.message ?? e)));
  };

  // The back button is the Escape key. True if the game has done something with it.
  window.shellBack = () => {
    // Open developer tools lie on top of the game, so they go first.
    const tools = document.getElementById('dev-tools')?.shadowRoot;
    if (tools?.querySelector('.box:not([hidden])')) {
      [...tools.querySelectorAll('button')].find((b) => b.textContent === 'Fold')?.click();
      return true;
    }
    let passed = false;
    const last = () => (passed = true);
    const key = new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true, cancelable: true });
    window.addEventListener('keydown', last);
    (document.activeElement ?? document.body ?? window).dispatchEvent(key);
    window.removeEventListener('keydown', last);
    return !passed || key.defaultPrevented;
  };

  // A web view cannot share. The app does it.
  if (!navigator.share) Object.defineProperty(navigator, 'share', { value: ({ text }) => window.Capacitor.nativePromise('Shell', 'share', { text }), configurable: true });

  // More for the frame time report than the page can know, see src/meter.ts.
  window.abyssHost = {
    watch: () => void window.Capacitor.nativePromise('Shell', 'watch', {}).catch(() => {}),
    about: () => window.Capacitor.nativePromise('Shell', 'about', {}).then((r) => r.lines),
  };

  // The scene for measuring plays by itself, without the developer tools, which cost time. It gets a save
  // of its own, so it can neither end the player's run nor get into the records.
  if (new URLSearchParams(location.search).has('debug')) {
    const { getItem, setItem, removeItem } = Storage.prototype;
    const own = (store, k) => (store === localStorage ? `measure ${k}` : k);
    Storage.prototype.getItem = function (k) {
      return getItem.call(this, own(this, k));
    };
    Storage.prototype.setItem = function (k, v) {
      setItem.call(this, own(this, k), v);
    };
    Storage.prototype.removeItem = function (k) {
      removeItem.call(this, own(this, k));
    };
  } else if (localStorage.getItem('shell tools') === null) {
    // Developer tools from the start, folded. Whoever closes them has the last word.
    localStorage.setItem('shell tools', 'given');
    localStorage.setItem('downtown-abyss dev', 'on');
  }
})();
