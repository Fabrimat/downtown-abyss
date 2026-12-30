/** A fingerprint of everything that stands in some cities, one line for each square. See engines.js. */
import gent from '../src/cities/gent.json';
import messina from '../src/cities/messina.json';
import { dress } from '../src/sim/seasonal';
import { Cutter } from '../src/sim/plan/chunk';
import { Land } from '../src/sim/plan/land';
import { Plan } from '../src/sim/plan/plan';
import { RealPlan, type CityMap } from '../src/sim/plan/real';

/** Squares from the middle to each side. */
const FAR = 12;
/** The number of a city, or the name of a real one. */
const cities = process.argv.slice(2);
const MAPS = { gent, messina } as unknown as Record<string, CityMap | undefined>;

function print(v: unknown): string {
  // A number is written with as many digits as it needs, so two that differ in the last bit look different.
  const s = JSON.stringify(v, (key, value: unknown) => (key === 'arch' ? (value as { key: string }).key : value));
  let h = 0x811c9dc5;
  for (let k = 0; k < s.length; k++) h = Math.imul(h ^ s.charCodeAt(k), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

for (const city of cities) {
  const map = MAPS[city];
  const plan = map ? new RealPlan(map, 7) : new Plan(Number(city));
  const cutter = new Cutter(plan, map ? plan.land() : new Land(plan));
  const out: string[] = [];
  for (let cx = -FAR; cx < FAR; cx++) {
    for (let cz = -FAR; cz < FAR; cz++) {
      const t = cutter.cut(cx, cz);
      const extras = (['spring', 'summer', 'autumn', 'winter'] as const).map((s) => dress(t, cutter, s));
      out.push(`city ${city} square ${cx},${cz}: ${t.items.length} things ${print(t.items)}, ground ${print([t.polys, t.walls, t.drifts])}, seasons ${print(extras)}`);
    }
  }
  console.log(out.join('\n'));
}
