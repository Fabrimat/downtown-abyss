/**
 * A test language, made from English: every vowel comes twice, once with an accent. That is about
 * 40 percent longer, as many languages are, and whatever is still plain has not been translated.
 * Open the game with ?debug&lang=xx to see it.
 */
import type { Entry, Words } from './index';

const ACCENTS: Record<string, string> = { a: 'à', e: 'é', i: 'î', o: 'ö', u: 'ù', A: 'Å', E: 'È', I: 'Í', O: 'Õ', U: 'Ú' };

/** Leaves the names in braces alone. */
export const stretch = (text: string): string => text.replace(/\{\w+\}|[aeiou]/gi, (m) => (m.length > 1 ? m : `${ACCENTS[m]}${m.toLowerCase()}`));

const each = <T>(of: object, run: (v: T) => unknown): object => Object.fromEntries(Object.entries(of).map(([k, v]) => [k, run(v as T)]));

export const stretched = (words: Words): Words => each<object>(words, (section) => each<Entry>(section, (e) => (typeof e === 'string' ? stretch(e) : each<string>(e, stretch)))) as Words;
