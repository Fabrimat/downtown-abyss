/*
  Offline support: keep one complete copy of the game and serve everything from it. A new
  version is downloaded as a whole next to it and waits until the page says when to switch.
*/
const VERSION = '__VERSION__';
// The scope keeps two copies of the game on one host apart.
const PREFIX = `downtown-abyss ${self.registration.scope} `;
const CACHE = `${PREFIX}v2 ${VERSION}`;
/** Every file, with the start of the SHA-256 of what is in it. A page, whose name ends with a slash, has a stamp instead: some hosts add to it. */
const SUMS = __FILES__;
const FILES = Object.keys(SUMS);
/** The same for the maps of real cities. They are only kept once somebody has opened one. */
const MAPS = __MAPS__;
/** What can be opened from the copy: the page of the game, without and with its name, and the files that belong to it. */
const OWN = new Set([...FILES, './index.html'].map((f) => new URL(f, self.registration.scope).pathname));

const mine = async () => (await caches.keys()).filter((k) => k.startsWith(PREFIX));

/** These names change with what is in the file, so an old copy is as good as a new one. */
const named = (f) => f.startsWith('./assets/');

/** Is this the file that was built, down to the last byte? */
async function sound(f, r) {
  const known = SUMS[f] ?? MAPS[f];
  if (!known) return true;
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()));
  return known === Array.from(sum.subarray(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** A file that is here already. While mending, everything in this version's own copy counts. */
async function kept(f, mending) {
  const from = mending ? [CACHE] : named(f) ? (await mine()).filter((k) => k.startsWith(`${PREFIX}v2 `)) : [];
  for (const k of from) {
    const hit = await (await caches.open(k)).match(f, { ignoreVary: true });
    if (hit && (await sound(f, hit))) return hit;
  }
  return null;
}

/** One file from the host, exactly as it was built. */
async function get(f, cache) {
  const r = await fetch(new Request(f, { cache }));
  if (!r.ok || r.redirected) throw new Error(`${f}: ${r.status}`);
  // Some hosts answer with a page when a file is not there yet.
  if (!f.endsWith('/') && !f.endsWith('.html') && (r.headers.get('content-type') ?? '').includes('text/html')) throw new Error(`${f} is missing`);
  if (await sound(f, r)) return r;
  // The browser may have kept a damaged one from before.
  if (cache !== 'reload') return get(f, 'reload');
  throw new Error(`${f} is damaged`);
}

/** The maps of the cities that an older version has here, by the names they have in this one. All files of a city belong together. */
async function opened() {
  const place = (f) => f.replace(/^.*\/|-[^/]*$/g, '').replace(/_(\d+|buses)$/, '');
  const had = new Set();
  for (const k of await mine()) for (const r of await (await caches.open(k)).keys()) if (r.url.endsWith('.json')) had.add(place(r.url));
  return Object.keys(MAPS).filter((f) => had.has(place(f)));
}

/** Keeps a map from now on. It has just been loaded, so mostly it comes out of the browser's own cache. */
async function keep(f) {
  const cache = await caches.open(CACHE);
  if (!(await cache.match(f, { ignoreVary: true }))) await cache.put(f, (await kept(f, false)) ?? (await get(f, 'default')));
}

/** All or nothing: only when every file has arrived is anything stored. */
async function download(mending = false) {
  const all = mending ? FILES : [...FILES, ...(await opened())];
  const answers = await Promise.all(
    all.map(async (f) => {
      const old = await kept(f, mending);
      if (old) return old;
      // Past every cache on the way: hosts often say nothing about how long a file is good for. The page has just
      // loaded some of the named ones, so for those it is enough to ask whether they are still the same.
      return get(f, named(f) ? 'no-cache' : 'reload');
    }),
  );
  // Caught in the middle of an upload: the pages have to belong to these files.
  for (const [i, f] of all.entries()) if (f.endsWith('/') && !(await answers[i].clone().text()).includes(VERSION)) throw new Error('page and files do not match');
  const cache = await caches.open(CACHE);
  await Promise.all(all.map((f, i) => cache.put(f, answers[i])));
}

async function whole() {
  const cache = await caches.open(CACHE);
  const all = await Promise.all(
    FILES.map(async (f) => {
      const hit = await cache.match(f, { ignoreVary: true });
      return hit !== undefined && (await sound(f, hit));
    }),
  );
  return all.every(Boolean);
}

/** What the page tells the player: no room, connection lost, or trouble at the host. */
const reason = (error) => (error?.name === 'QuotaExceededError' ? 'full' : error instanceof TypeError ? 'lost' : 'host');

/** Is the copy complete and undamaged? If not, gets what is missing again. */
async function report(port) {
  if (await whole()) return port.postMessage('ready');
  port.postMessage('saving');
  try {
    await download(true);
    port.postMessage('ready');
  } catch (error) {
    port.postMessage(reason(error));
  }
}

/** Set when a page of the first generation, which knows nothing about updates, has only just opened. */
let nudge = false;

self.addEventListener('install', (event) => {
  const started = Date.now();
  // After a rollback the running version may already use this very cache.
  const there = caches.has(CACHE);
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
        if (!(await there)) await caches.delete(CACHE);
        for (const page of await self.clients.matchAll({ type: 'window', includeUncontrolled: true })) page.postMessage({ failed: reason(error) });
        throw error;
      },
    ),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // One that was opened while this version was waiting.
      await Promise.all((await opened()).map((f) => keep(f).catch(() => undefined)));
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
  else if (event.data?.keep) {
    const f = Object.keys(MAPS).find((m) => new URL(m, self.registration.scope).href === event.data.keep);
    if (f) event.waitUntil(keep(f).catch(() => undefined));
  } else if (event.data === 'whole' && event.ports[0]) event.waitUntil(report(event.ports[0]));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== self.location.origin) return;
  // A folder below this one may hold something else, even another copy of the game. Its pages come from the host.
  if (request.mode === 'navigate' && !OWN.has(pathname)) return;
  // Always the truth from the host, never a copy.
  if (request.cache === 'no-store') return;
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const same = { ignoreSearch: true, ignoreVary: true };
      const hit = (await cache.match(request, same)) ?? (request.mode === 'navigate' ? await cache.match('./', same) : undefined);
      if (hit) return hit;
      // Without a copy, for example because a newer version has just thrown it away, the page must not come
      // out of the browser's own cache: that one may be older than the host.
      return request.mode === 'navigate' ? fetch(request, { cache: 'no-cache' }) : fetch(request);
    }),
  );
});
