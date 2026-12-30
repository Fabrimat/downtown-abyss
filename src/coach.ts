/** Watches a run for the tutorial: what is around the hole, what the player has done, and where the thing is that a step is about. */
import { Guide, type Learned, type Scene } from './guide';
import type { Game } from './sim/game';
import { CH } from './sim/terrain';
import { watchers } from './sim/watch';
import { State, type Obj } from './sim/world';

/** Seconds between two looks around. */
const LOOK = 0.25;
/** Seconds that are gentle in any case, also for somebody who learns fast. */
const FIRST = 60;
/** Metres beyond the rim at which a mixer is worth a word. It pours from 24. */
const NEAR = 32;

/** What the player does on the page and not in the city. */
export type Deed = 'gulps' | 'maps' | 'files' | 'permits';

export class Coach {
  readonly guide: Guide;
  private readonly scene: Scene = {
    time: 0, moved: 0, eaten: 0, larger: 0, fits: 0, hunger: 100, gulps: 0, reach: 0, maps: 0, level: 1, cards: false,
    variety: 0, stamps: 0, files: 0, threat: 'none', seen: false, afloat: false, fire: false, permits: 0,
  };
  private wait = 0;
  private bite = '';
  private x: number;
  private z: number;
  private readonly spot = { x: 0, z: 0, r: 0 };

  constructor(
    private readonly game: Game,
    learned: Learned,
    marks: boolean,
  ) {
    this.guide = new Guide(learned, { hunger: game.rules.hunger, cards: game.cards, marks });
    this.x = game.hole.x;
    this.z = game.hole.z;
    this.bite = game.nextBite?.key ?? '';
  }

  did(what: Deed): void {
    this.scene[what]++;
  }

  /**
   * True when another step is shown, or none any more. `seen` is false while something else is in its place.
   * `shown` while somebody else steers to show how it is done: nobody has learned anything by that.
   */
  update(dt: number, seen: boolean, shown = false): boolean {
    const { game, scene, guide } = this;
    const { hole } = game;
    scene.time = game.time;
    if (!shown) scene.moved += Math.hypot(hole.x - this.x, hole.z - this.z);
    this.x = hole.x;
    this.z = hole.z;
    scene.hunger = game.hunger;
    scene.level = game.level;
    scene.cards = game.choice !== null;
    scene.variety = game.chain.variety;
    scene.stamps = game.attentionLevel;
    if ((this.wait -= dt) <= 0) {
      this.wait = LOOK;
      this.look();
    }
    const changed = guide.update(dt, scene, seen, game.tuning.hints);
    game.gentle = !guide.basic || (guide.early && game.time < FIRST);
    return changed;
  }

  private look(): void {
    const { game, scene } = this;
    const { hole, world } = game;
    const { x, z } = hole;
    let eaten = -game.aboard;
    for (const n of Object.values(game.counts)) eaten += n;
    scene.eaten = eaten;
    const bite = game.nextBite?.key ?? '';
    if (bite !== this.bite) scene.larger++;
    this.bite = bite;
    scene.fits = scene.reach = 0;
    const cx = Math.floor(x / CH);
    const cz = Math.floor(z / CH);
    for (let i = cx - 1; i <= cx + 1; i++) {
      for (let j = cz - 1; j <= cz + 1; j++) {
        const chunk = world.chunkAt((i + 0.5) * CH, (j + 0.5) * CH);
        if (chunk) for (const o of chunk.objs) if (o) this.weigh(o);
      }
    }
    for (const o of world.strays) this.weigh(o);
    scene.afloat = world.land.ground(x, z) < world.land.tide(x, z) && !world.land.deck(x, z);
    scene.threat = this.threat();
    scene.seen = watchers(game).length > 0;
    scene.fire = this.fire() !== null;
  }

  /** Counts what is around, by whether it falls in by itself or needs a gulp. */
  private weigh(o: Obj): void {
    if (o.state !== State.Still || o.keepsake) return;
    const { hole, bite } = this.game;
    const d = Math.hypot(o.x - hole.x, o.z - hole.z) - o.reach;
    if (d > hole.r * 2.6 + 6) return;
    const size = o.need / (hole.r * bite);
    if (size <= 1) this.scene.fits++;
    if (d > hole.r * 0.93 && d < hole.r * 2.2 + 3 && size <= 1.12) this.scene.reach++;
  }

  /** What is about to happen to the hole. The big operation has announcements of its own. */
  private threat(): Scene['threat'] {
    const { crews, tender, field, hole } = this.game;
    if (crews.air.siege.phase !== 'none') return 'none';
    if (crews.lid.phase === 'aim' || crews.lid.phase === 'fall' || crews.lid.phase === 'rest') return 'lid';
    if (tender.plug.phase === 'aim' || tender.plug.phase === 'swing') return 'tender';
    if (field.ring.phase !== 'none') return 'crawler';
    return crews.closest(hole.x, hole.z, hole.r + NEAR) ? 'mixer' : 'none';
  }

  /** Whether the tutorial is about to explain this threat, so that the news need not. Only one is looked at: see threat(). */
  tells(kind: 'lid' | 'tender' | 'crawler'): boolean {
    const now = this.threat();
    return this.guide.tells(kind) && this.game.choice === null && (now === kind || now === 'none' || now === 'mixer');
  }

  /** The nearest fire that the hole could put out. */
  private fire(): { x: number; z: number; size: number } | null {
    const { services, hole, range } = this.game;
    let best = null;
    let least = range * 0.8;
    for (const f of services.fires) {
      if (!f.active || !f.lit) continue;
      const d = Math.hypot(f.x - hole.x, f.z - hole.z);
      if (d > least) continue;
      least = d;
      best = f;
    }
    return best;
  }

  /** The place in the city that the step is about, or null if there is none. */
  where(): { x: number; z: number; r: number } | null {
    const { step } = this.guide;
    if (!step) return null;
    const { hole, crews, tender, field } = this.game;
    const at = (o: { x: number; z: number } | null | undefined, r: number): typeof this.spot | null => (o ? Object.assign(this.spot, { x: o.x, z: o.z, r }) : null);
    switch (step.id) {
      case 'move':
      case 'water':
        return at(hole, hole.r);
      case 'lid':
        return at(crews.lid, crews.lid.r);
      case 'crawler':
        return at(field.ring, field.ring.r);
      case 'tender':
        return at(tender.plug, tender.plug.r);
      case 'mixer':
        return at(crews.closest(hole.x, hole.z, hole.r + NEAR)?.obj, 3);
      case 'fire': {
        const f = this.fire();
        return at(f, f ? f.size / 2 : 0);
      }
      default:
        return null;
    }
  }
}
