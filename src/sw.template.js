/*
  Offline support: keep one complete copy of the game and serve everything from it. A new
  version is downloaded as a whole next to it and waits until the page says when to switch.
*/
const VERSION = '__VERSION__';
// The scope keeps two copies of the game on one host apart.
const PREFIX = `downtown-abyss ${self.registration.scope} `;
const CACHE = `${PREFIX}v2 ${VERSION}`;
const FILES = __FILES__;

const mine = async () => (await caches.keys()).filter((k) => k.startsWith(PREFIX));

async function download() {
  const answers = await Promise.all(
    FILES.map(async (f) => {
      // Past every cache on the way: hosts often say nothing about how long a file is good for.
      const r = await fetch(new Request(f, { cache: 'reload' }));
      if (!r.ok || r.redirected) throw new Error(`${f}: ${r.status}`);
      // Some hosts answer with a page when a file is not there yet.
      if (f !== './' && !f.endsWith('.html') && (r.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`${f} is missing`);
      return r;
    }),
  );
  // Caught in the middle of an upload: the page has to belong to these files.
  if (!(await answers[FILES.indexOf('./')].clone().text()).includes(VERSION)) throw new Error('page and files do not match');
  const cache = await caches.open(CACHE);
  await Promise.all(FILES.map((f, i) => cache.put(f, answers[i])));
}

/** Set when a page of the first generation, which knows nothing about updates, has only just opened. */
let nudge = false;

self.addEventListener('install', (event) => {
  const started = Date.now();
  // After a rollback the running version may already use this very cache.
  const kept = caches.has(CACHE);
  event.waitUntil(
    download().then(
      async () => {
        const others = (await mine()).filter((k) => k !== CACHE);
        const first = others.length === 0;
        const old = others.some((k) => !k.startsWith(`${PREFIX}v2 `));
        // Those pages look for a new version only while they load. Later on somebody may be playing.
        nudge = old && Date.now() - started < 8000;
        if (first || old) await self.skipWaiting();
      },
      async (error) => {
        if (!(await kept)) await caches.delete(CACHE);
        throw error;
      },
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      await Promise.all((await mine()).filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
      if (!nudge) return;
      const pages = await self.clients.matchAll({ type: 'window' });
      // Not awaited: the page can only load once this worker has finished activating.
      if (pages.length === 1) pages[0].navigate(pages[0].url).catch(() => undefined);
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'switch') event.waitUntil(self.skipWaiting());
  else if (event.data === 'version') event.ports[0]?.postMessage(VERSION);
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  // Always the truth from the host, never a copy.
  if (request.cache === 'no-store') return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = request.mode === 'navigate' ? await cache.match('./', { ignoreVary: true }) : await cache.match(request, { ignoreSearch: true, ignoreVary: true });
      return hit ?? fetch(request);
    }),
  );
});
