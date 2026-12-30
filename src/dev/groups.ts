/** Which files make up which group of the panel, in this order. Files that are not here get a group of their own. */
import type { Dial } from './numbers';

const GROUPS: readonly (readonly [title: string, files: RegExp])[] = [
  ['Hole, hunger and points', /^sim\/(rules|game|larder)$/],
  ['Camera', /^sim\/lens$/],
  ['Graphics', /^render\/(quality|view|stage)$/],
  ['Mutations', /^sim\/(mutations|organs)$/],
  ['Department', /^sim\/(crews|airlift|field|tender|inspection|quiet|lookout|department|plan\/office(s|yard))$/],
  ['Sirens and fires', /^sim\/services$/],
  ['The dam', /^(sim\/dam|sim\/plan\/dam|render\/torrent)$/],
  ['The amusement park', /^(sim\/funfair|sim\/plan\/funfair|render\/rides)$/],
  ['The launch site', /^sim\/(launch|plan\/launch)$/],
  ['The shopping centre', /^sim\/(mall|plan\/mall)$/],
  ['Large events', /^(sim\/(occasions|meteor|goldrun|storm)|render\/bolt)$/],
  ['Visitors from far away', /^sim\/ufo$/],
  ['The stadium', /^sim\/(stadium|plan\/stadium)$/],
  ['The zoo', /^sim\/(zoo|plan\/(zoo|zooyard|carpark))$/],
  ['Pride of the town', /^sim\/(oddities|oddplace|curios|plan\/oddities)$/],
  ['People', /^sim\/(people|folk)$/],
  ['Traffic and lights', /^sim\/(traffic|signals|halts)$/],
  ['Trains', /^sim\/trains$/],
  ['Boats and birds', /^sim\/(boats|birds)$/],
  ['Animals', /^sim\/animals$/],
  ['Seasons', /^(sim\/(seasons|seasonal)|render\/(season|drift))$/],
  ['Falling things', /^sim\/(bodies|gaps)$/],
  ['Sizes and food', /^sim\/archetypes$/],
  ['Sounds', /^audio\//],
  ['Look', /^render\//],
  ['How the city is built', /^sim\/(plan\/|world$|terrain$|atlas$)/],
];

const titled = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function groupOf(file: string): string {
  return GROUPS.find(([, files]) => files.test(file))?.[0] ?? titled(file.replace(/^.*\//, ''));
}

/** SEASON_LENGTH becomes Season length. Names in the code stay findable: the search looks at both. */
export function wordsOf(name: string): string {
  return titled(name.replaceAll('_', ' ').toLowerCase());
}

export function titleOf(d: Dial): string {
  if (d.line) return d.of;
  return d.name ? `${wordsOf(d.of)}: ${d.name.replaceAll('.', ', ')}` : wordsOf(d.of);
}

export interface Group {
  title: string;
  dials: Dial[];
}

/** All dials by group. Within a group the constants come first, and the numbers in formulas behind them. */
export function grouped(dials: Iterable<Dial>): Group[] {
  const by = new Map<string, Dial[]>(GROUPS.map(([title]) => [title, []]));
  for (const d of dials) {
    const title = groupOf(d.file);
    const list = by.get(title);
    if (list) list.push(d);
    else by.set(title, [d]);
  }
  return [...by].filter(([, list]) => list.length > 0).map(([title, list]) => ({ title, dials: [...list.filter((d) => !d.line), ...list.filter((d) => d.line)] }));
}

/** Does a dial have all these words somewhere in what is known about it? */
export function matches(d: Dial, words: readonly string[]): boolean {
  const text = `${d.id} ${titleOf(d)} ${groupOf(d.file)} ${d.doc} ${d.line?.join(String(d.normal)) ?? ''}`.toLowerCase();
  return words.every((w) => text.includes(w));
}
