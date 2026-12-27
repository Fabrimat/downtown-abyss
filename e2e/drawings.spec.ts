/** All drawings of the permits on one picture. Output goes to shots/. */
import { test } from '@playwright/test';
import { t } from './words';
import { PERMITS } from '../src/permits';

test('drawings of the permits', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 1100, height: 1500 } })).newPage();
  const permits = Object.fromEntries(PERMITS.map((p, i) => [p.id, 1 + (i % p.steps.length)]));
  await page.addInitScript((s) => localStorage.setItem('downtown-abyss', s), JSON.stringify({ version: 1, taught: true, totals: { runs: 1 }, world: 3, permits }));
  await page.goto('./?debug&nosw&fixed=low&seed=7');
  await page.getByRole('button', { name: t('page.permits') }).click();
  const css = [
    '.permits { grid-template-columns: repeat(4, 1fr) !important }',
    '.sheet { grid-template-columns: 1050px !important; gap: 0.5rem !important }',
    '.permit { border: 0 !important; padding: 0.2rem !important }',
    '.permit p, .permit em, .progress, .dots, .permit-total { display: none !important }',
  ];
  await page.addStyleTag({ content: css.join('\n') });
  await page.screenshot({ path: 'shots/permit-drawings.png' });
});
