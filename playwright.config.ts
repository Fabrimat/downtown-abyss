import { defineConfig } from '@playwright/test';

const port = Number(process.env['PORT'] ?? 4173);
/** Which way to draw. ANGLE=d3d11-warp is Direct3D without a graphics card, on Windows only. */
const angle = process.env['ANGLE'] ?? 'swiftshader';

export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  workers: process.env['CI'] ? 2 : 3,
  timeout: 180_000,
  // A frame can take a second when everything is drawn by the processor.
  expect: { timeout: 20_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${port}/`,
    // Software rendering: these machines have no graphics card. The map is painted by the processor
    // directly, or its tiles queue up in front of the frames of the city.
    launchOptions: { args: [`--use-angle=${angle}`,'--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-accelerated-2d-canvas'] },
  },
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    port,
    reuseExistingServer: true,
  },
  projects: [
    { name: 'smoke', testMatch: ['smoke.spec.ts', 'update.spec.ts', 'permits.spec.ts', 'picture.spec.ts', 'parts.spec.ts', 'title.spec.ts', 'pages.spec.ts', 'slips.spec.ts', 'ring.spec.ts', 'guide.spec.ts', 'access.spec.ts', 'dark.spec.ts', 'languages.spec.ts', 'dev.spec.ts'] },
    // The full browser: the light one without a window knows no Direct3D.
    // One after the other: two of them share one slow processor on Windows, and neither gets done in time.
    { name: 'shaders', testMatch: 'shaders.spec.ts', workers: 1, timeout: 420_000, use: angle === 'swiftshader' ? {} : { channel: 'chromium' } },
    { name: 'long', testMatch: 'long.spec.ts', timeout: 900_000 },
    { name: 'shots', testMatch: ['shots.spec.ts', 'screens.spec.ts', 'props.spec.ts', 'life.spec.ts', 'map.spec.ts', 'department.spec.ts', 'mutations.spec.ts', 'hills.spec.ts', 'camera.spec.ts', 'drawings.spec.ts', 'sirens.spec.ts', 'people.spec.ts', 'folk.spec.ts', 'seasons.spec.ts', 'harbour.spec.ts', 'trains.spec.ts', 'flicker.spec.ts', 'patches.spec.ts', 'interface.spec.ts', 'eyes.spec.ts'], timeout: 300_000 },
  ],
});
