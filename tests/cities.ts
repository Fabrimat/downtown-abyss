/** The maps of real cities for the tests, with all of their sheets. */
import { readFileSync } from 'node:fs';
import type { Face } from '../src/sim/plan/face';
import { Net } from '../src/sim/plan/net';
import { Parts, type Sheet } from '../src/sim/plan/parts';
import type { CityMap, RealPlan, Timetable } from '../src/sim/plan/real';

export const read = <T>(file: string): T => JSON.parse(readFileSync(`src/cities/${file}.json`, 'utf8')) as T;

export const gent = read<CityMap>('gent');
export const messina: CityMap = { ...read<CityMap>('messina'), timetable: read<Timetable>('messina_buses') };
/** What the source has in the centre of Messina: number, name, kind, why it is not in the game, and where it is. */
export const streets = JSON.parse(readFileSync('tools/cities/messina_streets.json', 'utf8')) as { ways: [id: number, name: string, kind: string, why: string | null, pts: number[]][] };
/** The ways of the source behind each line of the city, by its number. */
export const ways = JSON.parse(readFileSync('tools/cities/messina_ways.json', 'utf8')) as { lines: number[][] };
/** What somebody who knows the city has corrected. */
export const { corrections } = JSON.parse(readFileSync('tools/cities/messina.json', 'utf8')) as { corrections: { why: string; date: string; foot?: number[] }[] };
export const sheets = messina.sheets!.list.map((_, n) => read<Sheet>(`messina_${n}`));

/** All sheets, or only some. */
export function parts(which = sheets.map((_, n) => n)): Parts {
  const p = new Parts(messina.sheets);
  for (const n of which) p.take(n, sheets[n]!);
  return p;
}

/** Everything in a city as if it were one face. */
export function everything(plan: RealPlan): Face {
  const [w, n, e, s] = plan.map.bounds;
  const faces = plan.around(w - 2000, n - 2000, e + 2000, s + 2000);
  const net = new Net(0);
  net.blocks.push(...new Set(faces.flatMap((f) => f.net.blocks)));
  net.lines.push(...new Set(faces.flatMap((f) => f.net.lines)));
  net.nodes.push(...new Set(net.lines.flatMap((l) => [l.a, l.b])));
  return { ...plan.face(), net };
}
