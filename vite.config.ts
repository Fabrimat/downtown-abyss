import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** Commit and day of this build, for people. */
function label(): string {
  if (process.env['BUILD_LABEL']) return process.env['BUILD_LABEL'];
  const git = (...args: string[]): string => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    return `${git('log', '-1', '--format=%h')}${git('status', '--porcelain') ? ' with changes' : ''}, ${git('log', '-1', '--format=%cs')}`;
  } catch {
    return 'unknown';
  }
}

const LABEL = label();

/** Stamps the build and writes the service worker with the exact list of built files, so the game works offline. */
function offline(): Plugin {
  const extra = ['manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
  return {
    name: 'offline',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      // The page itself is only written by the last of the other plugins.
      order: 'post',
      handler(_, bundle) {
        // Minifying drops the notices, and the licences ask to keep them.
        const notice = (name: string, file: string): string => `${name}\n\n${readFileSync(file, 'utf8').trim()}\n`;
        this.emitFile({ type: 'asset', fileName: 'licences.txt', source: [notice('Downtown Abyss', 'LICENSE'), notice('three.js, https://threejs.org', 'node_modules/three/LICENSE')].join('\n\n') });
        const files = ['./', ...Object.keys(bundle).map((f) => `./${f}`), ...extra.map((f) => `./${f}`)].filter((f) => f !== './index.html');
        const template = readFileSync('src/sw.template.js', 'utf8');
        const hash = createHash('sha256').update(template);
        for (const [name, item] of Object.entries(bundle)) {
          hash.update(name);
          hash.update(item.type === 'chunk' ? item.code : item.source);
        }
        for (const f of extra) hash.update(readFileSync(`public/${f}`));
        const version = hash.digest('hex').slice(0, 12);
        // The page, the worker and version.json all carry the same stamp.
        const page = bundle['index.html'];
        if (page?.type !== 'asset') throw new Error('index.html is missing from the build');
        page.source = String(page.source).replace('__BUILD__', version);
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: version, label: LABEL }) });
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: template.replace('__VERSION__', version).replace('__FILES__', JSON.stringify(files)),
        });
      },
    },
  };
}

export default defineConfig({
  // Relative paths: the build runs from any folder of any static host.
  base: './',
  define: { __BUILD_LABEL__: JSON.stringify(LABEL) },
  plugins: [offline()],
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
  // Machines that build other things at the same time are slow.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 60_000 },
});
