import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import type { Plugin, ResolvedConfig } from 'vite';
import { defineConfig } from 'vitest/config';
import { tuning } from './scripts/tuning.ts';
import { ByTime } from './scripts/units.ts';
import { CITY_NAMES } from './src/cities/names.ts';
import { CITY_PAGES, PUBLISHED } from './src/cities/pages.ts';
import { EARLY, LANGS, pick } from './src/lang/early.ts';

/** Commit and day of this build, for people. A plus stands for changes that were not committed. */
function label(): string {
  if (process.env['BUILD_LABEL']) return process.env['BUILD_LABEL'];
  const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return `${git('log', '-1', '--format=%h')}${git('status', '--porcelain') ? '+' : ''}, ${git('log', '-1', '--format=%cs')}`;
  } catch {
    return '?';
  }
}

const LABEL = label();

/** Where the online part asks. Nobody has to set it, and without it the game has no online part at all: see docs/online.md. */
function online(): string {
  const address = process.env['ONLINE_ADDRESS'] ?? '';
  if (!address) return '';
  const { protocol, hostname, origin } = new URL(address);
  if (origin !== address || (protocol !== 'https:' && hostname !== 'localhost')) throw new Error('ONLINE_ADDRESS has to be like https://example.com, without anything behind it');
  return address;
}

/** Every file below a folder, with forward slashes. */
function filesIn(folder: string): string[] {
  if (!folder || !existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => relative(folder, join(f.parentPath, f.name)).split(sep).join('/'))
    .sort();
}

/** Minifying drops the notices, and the licences ask to keep them. */
function notices(): string {
  const read = (file: string): string => readFileSync(file, 'utf8').trim();
  return [`Downtown Abyss\n\n${read('LICENSE')}`, `three.js, https://threejs.org\n\n${read('node_modules/three/LICENSE')}`, read('docs/sound-credits.md'), read('src/cities/LICENCE.md')].join('\n\n\n') + '\n';
}

/** The developer tools, with their copy of the game. */
const TOOLS = 'assets/dev-';

/** The maps of real cities, see src/cities/maps.ts. */
const MAP = /^assets\/[^/]+\.json$/;

/** The page of the game as that of one city: the same files, one folder up, and words of its own for whoever shares it. */
function cityPage(page: string, { city, title, description }: (typeof CITY_PAGES)[number]): string {
  const address = `${PUBLISHED}${city}/`;
  const meta = (key: string, value: string): string => `<meta ${key.startsWith('og:') ? 'property' : 'name'}="${key}" content="${value}" />`;
  const head = [
    // First of all, so that every relative path below starts in the folder of the game.
    '<base href="../" />',
    meta('city', CITY_NAMES[city]),
    `<link rel="canonical" href="${address}" />`,
    meta('og:type', 'website'),
    meta('og:url', address),
    meta('og:title', title),
    meta('og:description', description),
    meta('og:image', `${PUBLISHED}store/${city}.jpg`),
    meta('og:image:width', '1200'),
    meta('og:image:height', '630'),
    meta('twitter:card', 'summary_large_image'),
  ];
  const swap = (html: string, old: RegExp, by: (match: string) => string): string => {
    if (!old.test(html)) throw new Error(`the page of ${city} finds no ${old.source}`);
    return html.replace(old, by);
  };
  const named = swap(page, /<meta charset="utf-8" \/>/, (m) => [m, ...head].join('\n    '));
  const titled = swap(named, /<title>[^<]*<\/title>/, () => `<title>${title}</title>`);
  return swap(titled, /<meta name="description" content="[^"]*" \/>/, () => meta('description', description));
}

/** Stamps the build and writes the service worker with the exact list of built files, so the game works offline. */
function offline(): Plugin {
  /** Always asked of the host: the way to find out about a new version. */
  const never = ['sw.js', 'version.json'];
  let config: ResolvedConfig;
  let list: string[] = [];
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    configResolved(c) {
      config = c;
    },
    generateBundle: {
      // The page itself is only written by the last of the other plugins.
      order: 'post',
      handler(_, bundle) {
        const contents = new Map<string, string | Uint8Array>();
        // The pictures for the shop window are only fetched by a browser that shows it.
        const [front, files] = [true, false].map((shop) => filesIn(config.publicDir).filter((f) => f.startsWith('store/') === shop)) as [string[], string[]];
        for (const f of files) contents.set(f, readFileSync(join(config.publicDir, f)));
        // The developer tools are only fetched by those who open them.
        const tools = Object.keys(bundle).filter((f) => f.startsWith(TOOLS));
        // Maps of real cities come when somebody opens one, and the worker keeps them from then on.
        const maps = Object.keys(bundle).filter((f) => MAP.test(f));
        const extra = [...tools, ...maps];
        for (const [name, item] of Object.entries(bundle)) if (!extra.includes(name)) contents.set(name, item.type === 'chunk' ? item.code : item.source);
        // The page itself, which the addresses of the cities are made of.
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('index.html is missing from the build');
        const towns = CITY_PAGES.map((p) => [`${p.city}/index.html`, cityPage(String(page.source), p)] as const);
        for (const [name, source] of towns) contents.set(name, source);
        const licences = notices();
        this.emitFile({ type: 'asset', fileName: 'licences.txt', source: licences });
        contents.set('licences.txt', licences);
        const template = readFileSync('src/sw.template.js', 'utf8');
        const hash = createHash('sha256').update(template);
        for (const [name, source] of contents) hash.update(name).update(source);
        const version = hash.digest('hex').slice(0, 12);
        // The pages, the worker and version.json all carry the same stamp.
        for (const [name, source] of towns) this.emitFile({ type: 'asset', fileName: name, source: source.replace('__BUILD__', version) });
        page.source = String(page.source).replace('__BUILD__', version);
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: version, label: LABEL }) });
        list = [...contents.keys(), ...extra, ...front];
        const sums = (files: [string, string | Uint8Array][]): string => JSON.stringify(Object.fromEntries(files.map(([f, source]) => (/(^|\/)index\.html$/.test(f) ? [`./${f.slice(0, -'index.html'.length)}`, ''] : [`./${f}`, createHash('sha256').update(source).digest('hex').slice(0, 16)]))));
        const held = maps.flatMap((f): [string, string | Uint8Array][] => {
          const item = bundle[f];
          return item?.type === 'asset' ? [[f, item.source]] : [];
        });
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template.replace('__VERSION__', version).replace('__FILES__', sums([...contents])).replace('__MAPS__', sums(held)),
        });
      },
    },
    writeBundle() {
      const lost = filesIn(resolve(config.root, config.build.outDir)).filter((f) => !list.includes(f) && !never.includes(f));
      if (lost.length) throw new Error(`not in the offline copy: ${lost.join(', ')}`);
    },
  };
}

/** Shaders are strings, so the minifier keeps their comments and indentation. In these files both can go before it runs. */
function shortShaders(): Plugin {
  return {
    name: 'short-shaders',
    // The unit tests read what is shipped: the rich light searches in it.
    apply: (_, { command }) => command === 'build' || !!process.env['VITEST'],
    enforce: 'pre',
    transform(code, id) {
      if (!/\/src\/render\/(materials|season|drift|torrent|lustre|surfaces|street)\.ts$/.test(id)) return null;
      // Not the spaces in a - -b, which would become something else. Behind ${ there may be a negative number.
      return { code: code.replace(/(^|[ \t])\/\/ .*$/gm, '').replace(/^\s+/gm, '').replace(/ ([*/=<>?:]|[-+*/=<>!]=|&&|\|\|) /g, '$1').replace(/ ([+-]) (?![+-]|\$\{)/g, '$1').replace(/ ?([,;{}]) /g, '$1'), map: null };
    },
  };
}

/** Writes the first texts into the page, in English for whoever does not run scripts, and with what it takes to choose another language. */
function firstWords(): Plugin {
  const fill: Record<string, string> = {
    ...EARLY.en,
    noscript: LANGS.map((l) => `<p lang="${l}">${EARLY[l].noscript}</p>`).join(''),
    early: JSON.stringify(EARLY),
    pick: pick.toString(),
  };
  return {
    name: 'first-words',
    transformIndexHtml: {
      order: 'pre',
      handler: (html) =>
        html.replace(/\{\{(\w+)\}\}/g, (_, k: string) => {
          if (!(k in fill)) throw new Error(`index.html asks for ${k}`);
          return fill[k]!;
        }),
    },
  };
}

export default defineConfig({
  // Relative paths: the build runs from any folder of any static host.
  base: './',
  define: { __BUILD_LABEL__: JSON.stringify(LABEL), __ONLINE__: JSON.stringify(online()) },
  plugins: [tuning(), shortShaders(), firstWords(), offline()],
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rolldownOptions: { output: { chunkFileNames: (c) => (c.facadeModuleId?.endsWith('?tune') ? `${TOOLS}[hash].js` : 'assets/[name]-[hash].js') } },
  },
  // Machines that build other things at the same time are slow.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000, sequence: { sequencer: ByTime } },
});
