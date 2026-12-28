/** What the browser tests look for on the page. They run in English, but take the words from where the game has them. */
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
