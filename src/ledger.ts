/** Keeps the books during a run: what happens is written down, and what is earned gets its stamp. */
import type { Books } from './kept';
import { ASKED, settle, type Feat, type Grant } from './permits';
import type { Save } from './save';
import type { Landing, Lid, SiegeEvent } from './sim/airlift';
import type { ArchKey } from './sim/archetypes';
import { KITCHENS } from './sim/eateries';
import type { FieldEvent } from './sim/field';
import type { Game } from './sim/game';
import type { InspectionEvent } from './sim/inspection';
import type { Service } from './sim/services';
import type { DamEvent } from './sim/dam';
import type { DepartmentEvent } from './sim/department';
import type { FairEvent } from './sim/funfair';
import type { LaunchEvent } from './sim/launch';
import type { MallEvent } from './sim/mall';
import type { GoldEvent } from './sim/goldrun';
import type { MeteorEvent } from './sim/meteor';
import type { StormEvent } from './sim/storm';
import type { MatchEvent } from './sim/stadium';
import type { ZooEvent } from './sim/zoo';
import type { PlugEvent } from './sim/tender';
import { MUTATIONS } from './sim/mutations';
import { SEASONS } from './sim/seasons';
import { ENGINES } from './sim/trains';
import type { Obj } from './sim/world';

const BOATS: ReadonlySet<ArchKey> = new Set<ArchKey>(['boat', 'barge', 'rowboat', 'pedalo', 'sailboat', 'tug', 'trawler', 'ferry', 'freighter', 'yacht']);
const CATCH: ReadonlySet<ArchKey> = new Set<ArchKey>(['nets', 'netrack', 'pots', 'fishbox']);
const TOWELS: ReadonlySet<ArchKey> = new Set<ArchKey>(['towel', 'parasol', 'deckchair']);
const CROPS: ReadonlySet<ArchKey> = new Set<ArchKey>(['wheat', 'corn', 'cabbage', 'pumpkin', 'sunflower', 'vine', 'bale', 'haystack']);
const WAGONS: ReadonlySet<ArchKey> = new Set<ArchKey>(['carriage', 'gravy', 'flatcar', 'expresscar', 'crimsoncar', 'railcoach', 'oldcoach', 'boxcar', 'tankcar', 'hopper', 'railcrane', 'goldwagon']);

/** Seconds between two looks at the books. */
const PAUSE = 0.5;
/** The night of the books, as part of the day: from dusk to dawn. */
const DUSK = 0.55;
/** Metres from the shore that make the open sea. */
const OFFSHORE = 170;
/** Part of the radius of a mountain that is its top. */
const TOP = 0.1;
/** Fullness that counts as almost empty, and as saved. */
const EMPTY = 5;
const SAVED = 25;
const FAST = 40;

export class Ledger {
  private wait = PAUSE;
  private meal = -Infinity;
  private loco = -Infinity;
  private mixer = -Infinity;
  private wagons: number[] = [];
  private readonly services = new Set<ArchKey>();
  private gulps = 0;
  private crops = 0;
  private night = -1;
  private lamps = 0;
  /** Metres on the ice, and where the hole was at the last look if that was on the ice. */
  private skated = 0;
  private ice: { x: number; z: number } | null = null;
  private bites = 0;
  private low = false;
  /** The file has had four stamps, and no operation has closed it since. */
  private hot = false;
  /** When the last bite was. Doing nothing at the very start is no achievement. */
  private bite = Infinity;

  constructor(
    private readonly game: Game,
    private readonly save: Save,
    private readonly issued: (g: Grant[]) => void,
    books: Books | null = null,
  ) {
    if (!books) return;
    const { bite, services, ...rest } = books;
    Object.assign(this, rest);
    this.bite = bite ?? Infinity;
    for (const s of services) this.services.add(s as ArchKey);
  }

  /** For a run that is put away. What has to happen within seconds is not worth a line. */
  get books(): Books {
    const { gulps, crops, night, lamps, bites, skated, low, hot, bite } = this;
    return { gulps, crops, night, lamps, bites, skated, low, hot, bite: bite < Infinity ? bite : null, services: [...this.services] };
  }

  private add(k: Feat, n = 1): void {
    this.save.feats.n[k] += n;
  }

  private best(k: Feat, n: number): void {
    const f = this.save.feats.n;
    if (n > f[k]) f[k] = n;
  }

  private get dark(): boolean {
    return this.game.dayPhase >= DUSK;
  }

  swallowed(o: Obj, people: number): void {
    const { time, chain } = this.game;
    const { key } = o.arch;
    this.bite = time;
    this.best('chain', chain.count);
    if (this.dark) {
      // A night ends with the day it belongs to.
      if (this.night !== this.game.day) {
        this.night = this.game.day;
        this.lamps = this.bites = 0;
      }
      this.best('night', ++this.bites);
      if (key === 'lamp') this.best('lamps', ++this.lamps);
      if (key === 'tent' || key === 'bigtent') this.best('camp', 1);
    }
    if (CROPS.has(key)) this.best('crops', ++this.crops);
    if (BOATS.has(key)) this.add('boats');
    if (key === 'freighter') this.best('ship', 1);
    if (key === 'snowman') this.add('snowmen');
    if (key === 'gantry') this.add('cranes');
    if (key === 'meteorite') this.add('meteors');
    if (key === 'lighthouse') this.best('lighthouse', 1);
    if (CATCH.has(key)) this.add('catch');
    if (key === 'motorhome' || key === 'campervan' || key === 'caravan') this.add('campers');
    if (TOWELS.has(key)) this.add('towels');
    const kitchen = (KITCHENS as readonly ArchKey[]).indexOf(key);
    if (kitchen >= 0) this.save.feats.n.kitchens |= 1 << kitchen;
    if (key === 'ferry' && people > 0) this.best('ferry', 1);
    if ((key === 'bus' || key === 'straitbus') && people >= 12) this.best('bus', 1);
    if (key === 'stand' && people >= 30) this.best('sector', 1);
    if (key === 'buffers') this.best('buffers', 1);
    if (key === 'mixer') {
      if (time - this.mixer <= 10) this.best('convoy', 1);
      this.mixer = time;
    }
    if (key === 'ambulance' || key === 'police' || key === 'engine') {
      this.services.add(key);
      if (this.services.size === 3) this.best('trio', 1);
      if (this.game.services.witness(o)) this.best('witness', 1);
    }
    if (ENGINES.has(key) || WAGONS.has(key)) {
      if (ENGINES.has(key)) this.loco = time;
      else this.wagons.push(time);
      this.wagons = this.wagons.filter((t) => time - t <= 30);
      if (this.wagons.length >= 3 && time - this.loco <= 30) this.best('train', 1);
    }
  }

  squareMeal(): void {
    const { time } = this.game;
    if (time - this.meal <= 30) this.best('twice', 1);
    this.meal = time;
  }

  gulp(ok: boolean): void {
    if (ok) this.gulps++;
  }

  returned(): void {
    this.add('returned');
  }

  field(e: FieldEvent): void {
    if (e === 'cut') this.add('cut');
  }

  plug(e: PlugEvent): void {
    if (e === 'sunk') this.add('plugs');
  }

  inspection(e: InspectionEvent): void {
    if (e === 'caught') this.add('inspectors');
  }

  dam(e: DamEvent): void {
    if (e === 'break') this.add('dams');
  }

  fair(e: FairEvent): void {
    if (e === 'loose') this.add('wheels');
    else if (e === 'caught') this.best('caught', 1);
  }

  launch(e: LaunchEvent): void {
    // Whichever way it goes up.
    if (e === 'up' || e === 'thrust') this.add('launches');
    if (e === 'thrust') this.best('thrust', 1);
    else if (e === 'topple') this.best('toppled', 1);
  }

  mall(e: MallEvent): void {
    if (e === 'down') this.add('malls');
    else if (e === 'sale') this.best('bargain', 1);
  }

  department(e: DepartmentEvent): void {
    if (e === 'branch') this.add('offices');
    else if (e === 'closed') {
      this.add('closings');
      // Nobody lies low from somebody who is not there.
      this.hot = false;
    }
  }

  meteor(e: MeteorEvent): void {
    if (e === 'caught') this.best('bullseye', 1);
  }

  gold(e: GoldEvent): void {
    if (e === 'all') this.best('goldtrain', 1);
  }

  storm(e: StormEvent): void {
    if (e === 'charged') this.add('bolts');
  }

  match(e: MatchEvent): void {
    if (e === 'won') this.add('matches');
  }

  zoo(e: ZooEvent): void {
    if (e === 'out' || e === 'empty') this.add('pens');
    else if (e === 'birds') this.best('aviary', 1);
  }

  doused(by: Service | 'hole' | 'none'): void {
    if (by === 'hole') this.add('fires');
  }

  /** The cork of the big operation hangs on a cable as well, but is no lid. */
  hooked(big: boolean): void {
    if (!big) this.best('lid', 1);
  }

  lidLanded(l: Lid, how: Landing): void {
    const { hole } = this.game;
    if (how === 'miss' && Math.hypot(l.x - hole.x, l.z - hole.z) < l.r + hole.r * 1.6 + 2) this.add('dodged');
  }

  attention(level: number): void {
    this.best('file', level);
    if (level >= 4) this.hot = true;
    else if (level <= 2 && this.hot) {
      this.hot = false;
      this.best('clean', 1);
    }
  }

  siege(e: SiegeEvent): void {
    // The Department closes the case itself: that is not lying low.
    if (e === 'won' || e === 'held') this.hot = false;
  }

  update(dt: number): void {
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = PAUSE;
    this.close();
  }

  /** Stamps what has been earned up to now. The last look comes at the end of a run, however soon after a card. */
  close(): void {
    this.look();
    const { counts, time, meals, downs, corks } = this.game;
    const news = settle(this.save, { counts, time, meals, downs, corks });
    if (news.length > 0) this.issued(news);
  }

  private look(): void {
    const g = this.game;
    const { hole, rules, counts, world } = g;
    const { feats } = this.save;
    this.best('radius', g.widest);
    this.best('level', g.level);
    this.best('day', g.day);
    this.best('score', g.score);
    if (g.widest >= ASKED.nogulp && this.gulps === 0) this.best('nogulp', 1);
    if (g.widest >= ASKED.vegetarian && counts.people + counts.animals === 0) this.best('meatless', 1);
    if (Math.hypot(hole.x - g.startX, hole.z - g.startZ) >= ASKED.far) this.best('far', 1);
    if (rules.hunger) {
      if (hole.r >= ASKED.hungry) this.best('hungry', 1);
      if (g.time - this.bite >= FAST) this.best('fast', 1);
      if (g.hunger < EMPTY) this.low = true;
      else if (this.low && g.hunger >= SAVED) {
        this.low = false;
        this.add('saved');
      }
    }
    if (g.pure && g.corks > 0) this.best('pure', 1);
    let owned = 0;
    let full = 0;
    for (const m of MUTATIONS) {
      const n = g.owned.get(m.id) ?? 0;
      if (n === 0) continue;
      owned += n;
      if (n >= m.max && m.max > 1) full++;
      if (!feats.mutations.includes(m.id)) feats.mutations.push(m.id);
    }
    this.best('mutant', owned);
    this.best('maxed', full);
    // On the title nobody plays, and without a bite nobody was open.
    if (this.bite < Infinity) feats.n.seasons |= 1 << SEASONS.indexOf(g.season);
    if (world.frozen(hole.x, hole.z)) {
      if (this.ice) this.skated += Math.hypot(hole.x - this.ice.x, hole.z - this.ice.z);
      this.ice = { x: hole.x, z: hole.z };
      this.best('skated', this.skated);
    } else this.ice = null;
    const area = world.cutter.areaAt(hole.x, hole.z);
    if (area && !feats.areas.includes(area)) feats.areas.push(area);
    if (feats.n.sea === 0 && world.land.ground(hole.x, hole.z) < world.land.tide(hole.x, hole.z) && world.land.offshore(hole.x, hole.z) >= OFFSHORE) this.best('sea', 1);
    if (feats.n.summit === 0 && this.atTop()) this.best('summit', 1);
  }

  private atTop(): boolean {
    const { macro } = this.game.plan;
    const { x, z } = this.game.hole;
    const [a, b] = macro.nearest(x, z);
    for (let j = b - 1; j <= b; j++) {
      for (let i = a - 1; i <= a; i++) {
        const m = macro.massif(i, j);
        if (m && Math.hypot(x - m.x, z - m.z) < m.r * TOP) return true;
      }
    }
    return false;
  }
}
