/** A fingerprint of everything that stands in some cities, one line for each square. See engines.js. */
import gent from '../src/cities/gent.json';
import messina from '../src/cities/messina.json';
import timetable from '../src/cities/messina_buses.json';
import { dress } from '../src/sim/seasonal';
import { Cutter } from '../src/sim/plan/chunk';
import { ODDS } from '../src/sim/plan/oddities';
import { Plan } from '../src/sim/plan/plan';
import { RealPlan, type CityMap } from '../src/sim/plan/real';
import { CH } from '../src/sim/terrain';

/** Squares from the middle to each side. */
const FAR = 12;
/** Regions around the beginning in which a rare place is looked for. */
const AROUND = 4;
/** The number of a city, the name of a real one, or a rare place: then it is the first one that turns up. */
const cities = process.argv.slice(2);
const MAPS = { gent, messina: { ...messina, timetable } } as unknown as Record<string, CityMap | undefined>;

/** A city with such a place, and the square that it stands in. */
function rare(what: string): [Plan, number, number] {
  for (let seed = 1; seed < 30; seed++) {
    const plan = new Plan(seed);
    for (let i = -AROUND; i < AROUND; i++) {
      for (let j = -AROUND; j < AROUND; j++) {
        for (const { zoo, odd } of plan.face(i, j).net.blocks) {
          const q = what === 'zoo' ? zoo : odd?.kind === what ? odd : null;
          if (q) return [plan, Math.floor(q.x / CH), Math.floor(q.z / CH)];
        }
      }
    }
  }
  throw new Error(`There is no ${what} in any city`);
}

function print(v: unknown): string {
  // A number is written with as many digits as it needs, so two that differ in the last bit look different.
  const s = JSON.stringify(v, (key, value: unknown) => (key === 'arch' ? (value as { key: string }).key : value));
  let h = 0x811c9dc5;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

for (const city of cities) {
  const map = MAPS[city];
  const [plan, x, z] = city === 'zoo' || ODDS.some((k) => k === city) ? rare(city) : [map ? new RealPlan(map, 7) : new Plan(Number(city)), 0, 0];
  const cutter = new Cutter(plan, plan.land());
  const out: string[] = [];
  for (let cx = x - FAR; cx < x + FAR; cx++) {
    for (let cz = z - FAR; cz < z + FAR; cz++) {
      const t = cutter.cut(cx, cz);
      const extras = (['spring', 'summer', 'autumn', 'winter'] as const).map((s) => dress(t, cutter, s));
      out.push(`city ${city} square ${cx},${cz}: ${t.items.length} things ${print(t.items)}, ground ${print([t.polys, t.walls, t.drifts])}, seasons ${print(extras)}`);
    }
  }
  console.log(out.join('\n'));
}
