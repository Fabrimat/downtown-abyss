/**
 * What the players of a shared city are called. Whoever has no account has a name from this list, and only
 * its number goes over the line: so nobody can write anything to anybody. A page shows it in its own
 * language. The other names are those of profiles, which a session server has checked.
 */
import type { Lang } from '../lang';

/** Never in another order, and new ones only at the end: a number is kept on the device. English, and Italian. */
export const NAMES: readonly (readonly [string, string])[] = [
  ['Shy Pothole', 'Buca Timida'],
  ['Grand Drain', 'Gran Tombino'],
  ['Sir Sinkhole', 'Don Voragine'],
  ['Lady Manhole', 'Donna Botola'],
  ['Madam Crater', 'Madama Cratere'],
  ['Count Cavity', 'Conte Carie'],
  ['Baron Gap', 'Baron Crepa'],
  ['Captain Pit', 'Capitan Fossa'],
  ['Doctor Ditch', 'Dottor Fosso'],
  ['Major Dent', 'Maggior Bozza'],
  ['Uncle Burrow', 'Zio Tana'],
  ['Aunt Cellar', 'Zia Cantina'],
  ['Little Chasm', 'Piccolo Baratro'],
  ['Polite Abyss', 'Abisso Gentile'],
  ['Sleepy Well', 'Pozzo Assonnato'],
  ['Humble Hollow', 'Umile Conca'],
  ['Midnight Snack', 'Spuntino'],
  ['Last Crumb', 'Ultima Briciola'],
  ['Second Helping', 'Doppia Porzione'],
  ['Loose Cobble', 'Sampietrino'],
  ['Lost Umbrella', 'Ombrello Perso'],
  ['Flat Tyre', 'Gomma a Terra'],
  ['Wet Cement', 'Cemento Fresco'],
  ['Missing Cone', 'Cono Disperso'],
  ['Brave Bollard', 'Paletto Audace'],
  ['Late Tram', 'Tram in Ritardo'],
  ['Free Parking', 'Sosta Gratis'],
  ['Rush Hour', 'Ora di Punta'],
  ['Urgent Memo', 'Nota Urgente'],
  ['Form 27B', 'Modulo 27B'],
  ['Rubber Stamp', 'Timbro Tondo'],
  ['Small Print', 'Postilla'],
  ['Open Case', 'Caso Aperto'],
  ['Lunch Break', 'Pausa Pranzo'],
  ['Loud Burp', 'Gran Rutto'],
  ['Endless Mug', 'Tazza Infinita'],
];

/** The number of a name from the list, or the name of a profile. */
export type Called = number | string;

/** The most letters that a profile can have in its name. */
export const LONGEST_NAME = 24;

export const isListed = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < NAMES.length;

/** As it is written in this language. */
export function written(name: Called, lang: Lang): string {
  if (typeof name === 'string') return name;
  const [en, it] = NAMES[name] ?? NAMES[0]!;
  return lang === 'it' ? it : en;
}

/** All that somebody may read for it, in small letters. */
const forms = (name: Called): string[] => (typeof name === 'string' ? [name] : [...(NAMES[name] ?? [])]).map((t) => t.normalize('NFKC').trim().toLowerCase());

/** The name that somebody gets who comes to these others: the wanted one, or the next of the list that nobody has. */
export function distinct(wanted: Called, others: readonly Called[]): Called {
  const used = new Set(others.flatMap(forms));
  const free = (n: Called): boolean => forms(n).every((t) => !used.has(t));
  if (free(wanted)) return wanted;
  const from = typeof wanted === 'number' ? wanted : wanted.length;
  for (let k = 1; k <= NAMES.length; k++) if (free((from + k) % NAMES.length)) return (from + k) % NAMES.length;
  return from % NAMES.length;
}
