// Renders public/icon.svg to the PNG sizes the manifest needs. Run after editing the icon: npm run icons
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const svg = readFileSync('public/icon.svg', 'utf8');
const browser = await chromium.launch();
const page = await browser.newPage();

async function render(size, file, { square = false, inset = 0 } = {}) {
  await page.setViewportSize({ width: size, height: size });
  const art = square ? svg.replace('rx="96"', '') : svg;
  const body = `<body style="margin:0;background:${square ? '#8fb56a' : 'transparent'}"><div style="padding:${inset}px;width:${size - inset * 2}px;height:${size - inset * 2}px">${art}</div></body>`;
  await page.setContent(body);
  writeFileSync(`public/${file}`, await page.screenshot({ omitBackground: !square }));
  console.log(file);
}

await render(192, 'icon-192.png');
await render(512, 'icon-512.png');
await render(180, 'icon-180.png', { square: true });
await render(512, 'icon-maskable-512.png', { square: true, inset: 40 });
await browser.close();
