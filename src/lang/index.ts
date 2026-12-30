/**
 * All words of the game come from here. English is always there, other languages are loaded when
 * they are wanted. docs/languages.md says how to add one.
 */
import { LENGTHS, type Shown, type System } from '../measures';
import { EARLY, LANGS, pick, type Lang } from './early';
import { en } from './en';

export { EARLY, LANGS, type Lang };

/** A text for each plural form the language has. */
export type Forms = { readonly other: string } & { readonly [F in Intl.LDMLPluralRule]?: string };
/** A text in which a measure is written out: one for each system of units. */
export type Pair = Readonly<Record<System, string>>;
export type Entry = string | Forms | Pair;

type Source = typeof en;
/** What every language has to bring: the same keys as English, nothing missing and nothing else. */
export type Words = { readonly [S in keyof Source]: { readonly [K in keyof Source[S]]: Entry } };

export type Key = { [S in keyof Source]: `${S}.${keyof Source[S] & string}` }[keyof Source];
type EntryOf<K> = K extends `${infer S}.${infer N}` ? (S extends keyof Source ? (N extends keyof Source[S] ? Source[S][N] : never) : never) : never;
type Slots<T> = T extends `${string}{${infer N}}${infer Rest}` ? N | Slots<Rest> : never;
type Names<T> = T extends string ? Slots<T> : T extends Forms ? Slots<T[keyof T]> | 'n' : T extends Pair ? Slots<T[System]> : never;
/** A text of one section. */
export type Name<S extends keyof Source> = keyof Source[S] & string;
/** What has to be filled in, if anything. */
export type Given<K> = [Names<EntryOf<K>>] extends [never] ? [] : [slots: Record<Names<EntryOf<K>>, string | number>];
/** Texts in which nothing has to be filled in. */
export type Plain = { [K in Key]: [Names<EntryOf<K>>] extends [never] ? K : never }[Key];

const LOAD: Record<Exclude<Lang, 'en'>, () => Promise<Words>> = {
  it: () => import('./it').then((m) => m.it),
};

let words: Words = en;
let code = 'en';
let system: System = 'metric';
/** Counts the requests, so that only the last one has a say. */
let asked = 0;
let changed: () => void = () => undefined;

/** Made anew when the language has changed: these are too slow to make for every text. */
function memo<T>(make: (tag: string) => T): () => T {
  let tag = '';
  let made: T;
  return () => {
    if (tag !== code) made = make((tag = code));
    return made;
  };
}

type Digits = [least: number, most: number];
const units = (unit: string, [least, most]: Digits, unitDisplay: 'short' | 'long' = 'short'): (() => Intl.NumberFormat) =>
  memo((tag) => new Intl.NumberFormat(tag, { style: 'unit', unit, unitDisplay, minimumFractionDigits: least, maximumFractionDigits: most }));

const plural = memo((tag) => new Intl.PluralRules(tag));
const plain = memo((tag) => new Intl.NumberFormat(tag));
const minutes = units('minute', [0, 0], 'long');
const hours = units('hour', [0, 1], 'long');
const series = memo((tag) => new Intl.ListFormat(tag, { type: 'unit', style: 'short' }));
const calendar = memo((tag) => new Intl.DateTimeFormat(tag, { dateStyle: 'medium', timeZone: 'UTC' }));

export const number = (n: number): string => plain().format(n);

/** One for each unit and number of digits, made when it is first needed. */
const rulers = memo(() => new Map<string, Intl.NumberFormat>());
function write({ n, unit, digits: [least, most] }: Shown, unitDisplay: 'short' | 'long' = 'short'): string {
  const key = `${unit} ${least} ${most} ${unitDisplay}`;
  let ruler = rulers().get(key);
  if (!ruler) {
    // The game writes "metres".
    ruler = new Intl.NumberFormat(code === 'en' ? 'en-GB' : code, { style: 'unit', unit, unitDisplay, minimumFractionDigits: least, maximumFractionDigits: most });
    rulers().set(key, ruler);
  }
  return ruler.format(n);
}
/** Lengths come in metres, and are written in the units of the player: see src/measures.ts. */
const lengths = (kind: keyof typeof LENGTHS, unitDisplay?: 'long') => (m: number): string => write(LENGTHS[kind][system](m), unitDisplay);
/** The size of a hole. */
export const holeSize = lengths('size');
/** The size of a thing, or how much the ground rises. */
export const thingSize = lengths('thing');
/** How much of a length has been reached: never rounded up. */
export const reached = lengths('reached');
/** A length that has to be reached, in a list and in a sentence. */
export const goalLength = lengths('goal');
export const goalWritten = lengths('goal', 'long');
/** A distance on the map: rounded, so that it does not flicker. */
export const distance = lengths('distance');
export const duration = (s: number): string => (s < 3600 ? minutes().format(Math.floor(s / 60)) : hours().format(Math.floor(s / 360) / 10));
export const list = (items: readonly string[]): string => series().format(items);
/** `day` is written as 2026-01-31. */
export const date = (day: string): string => calendar().format(new Date(day));

/** The words for a key, in the language of the player. The compiler knows which names have to be filled in. */
export function t<K extends Key>(key: K, ...given: Given<K>): string {
  const [section, name] = key.split('.') as [keyof Source, string];
  const find = (all: Words): Entry | undefined => (all[section] as Record<string, Entry> | undefined)?.[name];
  // English has everything: it stands in for whatever a language does not have.
  const entry = find(words) ?? find(en) ?? key;
  const slots = given[0] as Record<string, string | number> | undefined;
  const text = typeof entry === 'string' ? entry : 'metric' in entry ? entry[system] : (entry[plural().select(Number(slots?.['n']))] ?? entry.other);
  if (!slots) return text;
  return text.replace(/\{(\w+)\}(\.?)/g, (_, k: string, stop: string) => {
    const v = slots[k];
    const said = typeof v === 'number' ? number(v) : (v ?? '');
    // A question needs no full stop after it.
    return /[.!?…]$/.test(said) ? said : said + stop;
  });
}

/** The language that is spoken now, as a tag for the page. */
export const spoken = (): string => code;

/** Which language it is with this choice. Empty means the one of the device. */
export const wanted = (chosen: string): Lang => pick(chosen, navigator.languages, LANGS) as Lang;

/** Called whenever another language or other units have taken over: everything that shows text has to say it anew. */
export function onLanguage(run: () => void): void {
  changed = run;
}

function take(next: Words, tag: string): void {
  words = next;
  code = tag;
  changed();
}

/** The units that lengths are written in now. */
export const measuredIn = (): System => system;

/** Switches to other units. Only what is shown changes. */
export function measureIn(next: System): void {
  if (next === system) return;
  system = next;
  changed();
}

/** Switches to a language. False if it could not be loaded, and then everything stays as it was. */
export async function speak(lang: Lang): Promise<boolean> {
  const turn = ++asked;
  try {
    const next = lang === 'en' ? en : await LOAD[lang]();
    if (turn === asked && lang !== code) take(next, lang);
    return true;
  } catch {
    return false;
  }
}

/** Speaks a language that nobody knows: longer than English and full of accents. Only for tests of the layout. */
export async function pretend(): Promise<void> {
  const { stretched } = await import('./stretch');
  asked++;
  take(stretched(en), 'en-XA');
}
