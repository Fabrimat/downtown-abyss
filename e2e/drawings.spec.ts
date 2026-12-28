/** All drawings of the permits, one picture for each group. Output goes to shots/. */
import { test } from '@playwright/test';
import { t } from './words';
import { PERMITS } from '../src/permits';

test('drawings of the permits', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 1500 } })).newPage();
  const permits = Object.fromEntries(PERMITS.map((p, i) => [p.id, 1 + (i % p.steps.length)]));
  await page.addInitScript((s) => localStorage.setItem('downtown-abyss', s), JSON.stringify({ version: 1, taught: true, totals: { runs: 1 }, world: 3, permits }));
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await page.getByRole('button', { name: t('page.permits') }).click();
  // Every group has a tab of its own.
  for (const [k, tab] of (await page.getByRole('tab').all()).entries()) {
    await tab.click();
    await page.locator('.cards').screenshot({ path: `shots/permit-drawings-${k}.png` });
  }
});
