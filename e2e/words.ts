/** What the browser tests look for on the page. They run in English, but take the words from where the game has them. */
import type { Locator, Page } from '@playwright/test';
import { t, type Entry, type Key } from '../src/lang';
import { en } from '../src/lang/en';

export { number, t } from '../src/lang';

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** One of several buttons, whichever is there. */
export const either = (...keys: ('title.start' | 'title.go_on' | 'hud.do_move' | 'hud.do_dodge')[]): RegExp => new RegExp(`^(${keys.map((key) => escape(t(key))).join('|')})$`);

/** A text as a pattern. What the game fills in can be anything, unless it is given here. */
export function like(key: Key, given: Record<string, string> = {}): RegExp {
  const [section, name] = key.split('.') as [keyof typeof en, string];
  const entry = (en[section] as Record<string, Entry>)[name]!;
  const one = (text: string): string =>
    text
      .replaceAll('*', '')
      .split(/\{(\w+)\}/)
      .map((part, k) => (k % 2 ? (given[part] ?? '.+?') : escape(part)))
      .join('');
  return new RegExp(typeof entry === 'string' ? one(entry) : `(${Object.values(entry).map(one).join('|')})`);
}

/** One of the buttons that stand side by side in the settings. */
export const choose = (page: Page, group: string, value: string): Promise<void> => page.getByRole('radiogroup', { name: group }).locator(`label:has(input[value="${value}"])`).click();

/** The one of them that is chosen. */
export const chosen = (page: Page, group: string): Locator => page.getByRole('radiogroup', { name: group }).locator('input:checked');

/** Opens the slip of a tile on the title and takes one of its cards. */
export async function card(page: Page, tile: 'cards' | 'season' | 'city', name: string): Promise<void> {
  await page.locator(`.paper .tile.${tile}`).click();
  await page.locator('.picker .stamp-card').filter({ has: page.locator('b').getByText(name, { exact: true }) }).click();
}

/** Every system has its own letters. These are wider and taller than most. */
export const BROAD = `
  @font-face { font-family: Broad; src: local('Liberation Sans'), local('DejaVu Sans'); size-adjust: 112%; ascent-override: 105%; descent-override: 32%; }
  :root { --font: Broad, sans-serif; }`;
