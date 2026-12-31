import { defineConfig } from '@playwright/test';

const port = Number(process.env['PORT'] ?? 4173);
/** Which way to draw. ANGLE=d3d11-warp is Direct3D without a graphics card, on Windows only. */
const angle = process.env['ANGLE'] ?? 'swiftshader';

/** What has to pass before anything is merged. */
const SMOKE = ['smoke.spec.ts', 'update.spec.ts', 'permits.spec.ts', 'picture.spec.ts', 'rich.spec.ts', 'parts.spec.ts', 'title.spec.ts', 'titlecity.spec.ts', 'edges.spec.ts', 'pages.spec.ts', 'slips.spec.ts', 'ring.spec.ts', 'fullscreen.spec.ts', 'install.spec.ts', 'guide.spec.ts', 'tutorial.spec.ts', 'acting.spec.ts', 'access.spec.ts', 'dark.spec.ts', 'museum.spec.ts', 'languages.spec.ts', 'dev.spec.ts', 'blank.spec.ts', 'passing.spec.ts', 'steady.spec.ts', 'craving.spec.ts', 'gaze.spec.ts', 'contrast.spec.ts', 'sights.spec.ts', 'posts.spec.ts', 'online.spec.ts', 'boards.spec.ts', 'saves.spec.ts', 'units.spec.ts', 'foundry.spec.ts'];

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
    // Another copy of the project may already be there, with another build.
    reuseExistingServer: false,
  },
  projects: [
    { name: 'smoke', testMatch: SMOKE },
    // The full browser: the light one without a window knows no Direct3D.
    // One after the other: two of them share one slow processor on Windows, and neither gets done in time.
    { name: 'shaders', testMatch: 'shaders.spec.ts', workers: 1, timeout: 420_000, use: angle === 'swiftshader' ? {} : { channel: 'chromium' } },
    { name: 'long', testMatch: 'long.spec.ts', timeout: 900_000 },
    // Every other file draws pictures to look at.
    { name: 'shots', testIgnore: [...SMOKE, 'shaders.spec.ts', 'long.spec.ts'], timeout: 300_000 },
  ],
});
