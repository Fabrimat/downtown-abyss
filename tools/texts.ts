/**
 * Every text of the game side by side, for somebody who reads them in one go:
 *
 *   node tools/texts.ts it > texts.md
 */
import { readFileSync } from 'node:fs';
import { EARLY, type Lang } from '../src/lang/early.ts';
import { en } from '../src/lang/en.ts';

type Entry = string | Partial<Record<string, string>>;

const lang = (process.argv[2] ?? 'it') as Lang;
if (lang === 'en' || !(lang in EARLY)) throw new Error(`There is no other language called ${lang}`);
const other = ((await import(`../src/lang/${lang}.ts`)) as Record<string, Record<string, Record<string, Entry>>>)[lang]!;
const name = new Intl.DisplayNames('en', { type: 'language' }).of(lang)!;

/** One cell of a table. Forms for different numbers stand below each other. */
function cell(entry: Entry | undefined): string {
  if (entry === undefined) return '**missing**';
  const text = typeof entry === 'string' ? entry : Object.entries(entry).map(([form, s]) => `(${form}) ${s}`).join('\n');
  return text.replaceAll('|', '\\|').replaceAll('*', '\\*').replaceAll('\n', '<br>');
}

const out: string[] = [];
let count = 0;
function table(title: string, first: Record<string, Entry>, second: Record<string, Entry>): void {
  out.push(`## ${title}`, '', `| Key | English | ${name} |`, '| --- | --- | --- |');
  for (const [key, text] of Object.entries(first)) {
    out.push(`| ${key} | ${cell(text)} | ${cell(second[key])} |`);
    count++;
  }
  out.push('');
}

table('early', EARLY.en, EARLY[lang]);
for (const [section, texts] of Object.entries(en as Record<string, Record<string, Entry>>)) table(section, texts, other[section] ?? {});

const terms = /^## Terms\n[\s\S]*?(?=^## |$(?![\s\S]))/m.exec(readFileSync(new URL('../docs/languages.md', import.meta.url), 'utf8'))?.[0].trim() ?? '';
console.log(`# Texts of the game, English and ${name}

${count} texts. Names in braces are filled in by the game, *stars* make bold. Forms for different numbers stand below each other.

${terms}

${out.join('\n')}`);
