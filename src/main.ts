import './ui/tokens.css';
import './ui/dark.css';
import './ui/style.css';
import './ui/parts.css';
import './ui/hud.css';
import './ui/acting.css';
import './ui/folder.css';
import './ui/pages.css';
import './ui/museum.css';
import './ui/title.css';
import './ui/byline.css';
import './ui/slips.css';
import './ui/map.css';
import type { CueName } from './audio/cues';
import { Ears } from './audio/ears';
import { Sound } from './audio/sound';
import { CHANGE } from './audio/changes';
import { Coach } from './coach';
import { clamp } from './core/math';
import { SlowMotion } from './core/slow';
import { Backdrop, Held, type Outlook } from './backdrop';
import { Maps, type Held as Sheets, type NoMap } from './cities/maps';
import { CITY_NAMES, PLACES, SQUARES, placesOf, realCityOf, type PlaceName, type RealName } from './cities/names';
import { seedOfCity } from './core/rng';
import { Demo } from './demo';
import { Input } from './input';
import { actOf, isOwn, onMap, readKeyboard } from './keys';
import { Pad } from './pad';
import { EARLY, number, onLanguage, pretend, speak, spoken, t, wanted } from './lang';
import { Ledger } from './ledger';
import { LOOKS, lookById } from './looks';
import { Fullscreen } from './fullscreen';
import { Installer, persist } from './offline';
import type { Meter } from './meter';
import { PERMITS, settle, type Grant } from './permits';
import { PictureLog, firstLevel, openPicture, rendererName, siteStorage, troubleOf } from './picture';
import { Pace, SPLENDOUR, type Extras } from './render/extras';
import { Governor, LEVELS } from './render/quality';
import { Tour } from './render/tour';
import { View } from './render/view';
import { RUN_KEY, fileOpen, foreignRun, readKept, takeUp, writeKept, type Kept } from './kept';
import { modeOf } from './modes';
import { WORLD, loadSave, overtaken, recordRun, runId, storeSave, type RunSummary } from './save';
import type { Result, Ticket } from './online/client';
import { shelf } from './shelf';
import { arrival } from './sim/atlas';
import { Autoplayer, CALM_TITLE } from './sim/autoplayer';
import { BRANCHES } from './sim/plan/offices';
import { BUILDINGS } from './sim/department';
import { Game, type GameHooks, type GameOptions } from './sim/game';
import type { OddEvent } from './sim/oddplace';
import { ZOOM } from './sim/lens';
import type { MutationId } from './sim/mutations';
import { Plan } from './sim/plan/plan';
import { christmasOn, feastName, feastOn, monthAndDay } from './sim/calendar';
import { SEASONS, nextSeason, yearOf, type Season } from './sim/seasons';
import { Sights, type Sight } from './sim/sights';
import { el } from './ui/dom';
import { Lost, noPicture } from './ui/gone';
import { CityMap, type Goal } from './ui/map';
import { forget } from './ui/pictures';
import { stepNote, type Hand } from './ui/steps';
import { areaName, areaNews, epitaph, news, seasonNews, signText } from './ui/texts';
import { Ui } from './ui/ui';
import { loadMuseum, openMuseum, storeMuseum, swallow } from './museum';
import { Exhibits } from './render/exhibit';
import { RealPlan } from './sim/plan/real';
import { World } from './sim/world';
import { seek } from './sim/birth';
import { launch, tools } from './tools';
import { FILE_NAME, pack, replace, unpack, wipe } from './transfer';
import { Updater } from './update';

/** Milliseconds to wait for a lost picture to come back by itself. */
const PATIENCE = 4000;
/** Seconds of play after which the run is kept again. */
const KEEPING = 20;
/** Seconds after a danger until the camera steps back for a landmark again. */
const WARY = 4;
/** Graphics that let the camera so far out in the settings also let it go all the way for a landmark. */
const FULL_VIEW = 1.45;
/** Seconds of slow pictures until the camera stays closer to a landmark. */
const TOIL = 1.2;

/** So many pictures in the rich light are enough to trust it. */
const PROOF = 180;

/** What is heard around the hole inside a building: nothing of the city. */
const INDOORS = { size: 0, danger: 0, night: 0, people: 0, green: 0, water: 0, traffic: 0, height: 0, gusts: 0, snow: 0 };

/** Gives the player a text as a file. */
function hand(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

type Mode = 'title' | 'play' | 'map' | 'tour' | 'paused' | 'over';

const params = new URLSearchParams(location.search);
const debug = params.has('debug');
const app = document.getElementById('app')!;
const canvas = document.getElementById('scene') as HTMLCanvasElement;
const save = loadSave(shelf);
/** Metres around the start of the next run that are planned behind the title. */
const PLANNED = 500;
/** Mass of the hole that plays behind the title, and how much further away one sees it. */
const GUEST = 30;
const ORBIT = 0.12;
/** Milliseconds in which one city behind the title gives way to another. */
const FADE = 500;
/** The run to go on with, and whether there was one of which only the score is left. */
const foreign = foreignRun(shelf);
/** What stood in the save about a run in progress. If nobody can go on with it here, it has been counted. */
const open = __ONLINE__ ? save.open : null;
let { left, lost: spoilt } = takeUp({ save, kept: readKept(shelf) });
if (!left) shelf.remove(RUN_KEY);
/** Stamps for what older versions had counted already, and for a run that was cut off. */
let backlog: Grant[] = settle(save);
storeSave(shelf, save);
/** The city whose own address this page is, see src/cities/pages.ts. */
const town = document.querySelector<HTMLMetaElement>('meta[name="city"]')?.content;
const addressed = realCityOf(town ?? '');
// Coming by that address chooses the city, as a tap on the title would. Loading the page again keeps what was chosen since.
const arrived = addressed !== null && performance.getEntriesByType('navigation').every((e) => (e as PerformanceNavigationTiming).type !== 'reload');
if (arrived && realCityOf(save.settings.city) !== addressed) {
  save.settings.city = CITY_NAMES[addressed];
  storeSave(shelf, save);
}
/** Every kind of thing that was ever eaten. Written whenever the save is. */
const museum = loadMuseum(shelf, save);
const sound = new Sound();
const ears = new Ears(sound);

/** What the odd things that a town is proud of sound like, where that is not a crash. */
const ODD_SOUNDS: Readonly<Partial<Record<OddEvent, CueName>>> = {
  roll: 'tumble',
  push: 'stone-l',
  caught: 'soft-s',
  swansong: 'wood-l',
  thread: 'win',
  flip: 'metal-l',
  flop: 'splat',
  treat: 'win',
  mourn: 'gasp',
  tilt: 'wood-l',
  crowd: 'people-many',
};

/** Milliseconds that the start waits for its language. English fills in after that. */
const GREETING = 4000;

/** The language of the settings, or the one a test asks for: `lang=xx` is made up, see src/lang/stretch.ts. */
function greet(): Promise<unknown> {
  const asked = debug ? params.get('lang') : null;
  return asked === 'xx' ? pretend() : speak(wanted(asked ?? save.settings.lang));
}

/** The real city that the address asks for with `place`, see docs/cities.md. */
const place = realCityOf(params.get('place') ?? '');
const maps = new Maps();

/** What the page says about itself. */
function introduce(): void {
  const tag = spoken();
  const lang = wanted(tag);
  const { title, description, scene } = EARLY[lang];
  document.documentElement.lang = tag;
  document.title = town ? `${title}: ${town}` : title;
  // The page of a city has its own, which stays.
  if (!town) document.querySelector('meta[name="description"]')?.setAttribute('content', description);
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = `./manifest${lang === 'en' ? '' : `.${lang}`}.webmanifest`;
  canvas.setAttribute('aria-label', scene);
}

/** From here on there are words, in the language of the player if it came in time. */
async function begin(): Promise<void> {
  await Promise.race([greet(), new Promise((go) => setTimeout(go, GREETING))]);
  introduce();
  document.getElementById('boot')?.remove();
}

async function boot(): Promise<void> {
  // Then it is behind the title as well. Without its map there is another one.
  const missing = place && (await maps.load(place));
  let view: View;
  const phone = matchMedia('(pointer: coarse)').matches;
  const log = new PictureLog(tools?.storage ?? siteStorage());
  const fail = async (reason: string): Promise<void> => {
    await begin();
    app.append(noPicture(troubleOf('WebGL2RenderingContext' in window, log.drawn), phone, reason));
  };
  const { gl, reason } = openPicture(canvas);
  if (!gl) return fail(reason);
  // `fixed` holds the level for tests and pictures, `fixed=low` picks which one.
  const held = LEVELS.findIndex((l) => l.name === params.get('fixed'));
  const { from: first, to: most } = firstLevel(phone, rendererName(gl), log.caution);
  const governor = new Governor(held >= 0 ? held : params.has('fixed') ? (phone ? 1 : 2) : first, most);
  const level = (): (typeof LEVELS)[number] => {
    const q = save.settings.quality;
    return q === 'auto' ? LEVELS[governor.level]! : LEVELS.find((l) => l.name === q)!;
  };
  /** Tests ask for the rich light with `light=1`, or hold it back with `light=0`. */
  const asked = debug ? params.get('light') : null;
  /** Only for levels chosen by hand: nobody has measured yet what it costs, so Automatic leaves it alone. */
  const rich = (): boolean => (asked === null ? save.settings.rich && (save.settings.quality === 'high' || save.settings.quality === 'ultra') : asked === '1');
  /** From the settings. Tests leave some out with `without=glow,rain`, or set a limit with `pictures=30`. */
  const less = debug ? (params.get('without')?.split(',') ?? []) : [];
  const single = (): Extras => {
    const s = save.settings;
    return {
      corners: s.corners && !less.includes('corners'),
      glow: s.glow && !less.includes('glow'),
      mirror: s.mirror && !less.includes('mirror'),
      rain: s.rain && !less.includes('rain'),
      pictures: Math.max(0, (debug && Number(params.get('pictures'))) || s.pictures),
    };
  };
  let extras = single();
  const pace = new Pace();
  /** This device could not carry it. */
  let refused = false;
  const refuse = (): void => {
    refused = true;
    save.settings.rich = log.trial = false;
    storeSave(shelf, save);
  };
  // The last page tried, and did not live to say that it went well.
  if (log.trial) refuse();
  /** Pictures in the rich light since it was tried. */
  let proven = 0;
  try {
    view = new View(canvas, level());
  } catch (e) {
    return fail(String(e));
  }
  await begin();

  let mode: Mode = 'title';
  let city = '';
  let game: Game;
  const slow = new SlowMotion();
  let auto: Autoplayer | null = null;
  /** The books of the run that is being played. */
  let ledger: Ledger | null = null;
  /** Makes the pictures of the museum. Most visits never need it. */
  let exhibits: Exhibits | null = null;
  /** A run needs the memory of the pictures. */
  const lockUp = (): void => {
    forget();
    exhibits?.dispose();
    exhibits = null;
  };
  /** Its name, how often it has been kept, and the seconds since then. */
  let running = { id: '', n: 0, since: 0 };
  /** Looks that could be worn when the run began. */
  let wardrobe = new Set<string>();
  /** Everything that was stamped during the run. */
  let stamped: Grant[] = [];
  const autoplay = params.has('auto');
  const input = new Input(canvas);
  const full = new Fullscreen();
  const want = { x: 0, z: 0 };
  const padGulp = (): void => {
    input.by = 'pad';
    input.onGulp();
  };
  const pad = new Pad(() => save.settings.keys, padGulp, () => save.settings.stays);
  /** Explains the game to those who are new, and the hand its last words were for. */
  let coach: Coach | null = null;
  let told: Hand = 'mouse';
  /** Shows how to steer, until the player does it. */
  const demo = new Demo();
  /** Destination picked on the map. */
  let goal: Goal | null = null;

  const buzz = (pattern: number | number[]): void => {
    if (save.settings.haptics && mode === 'play' && 'vibrate' in navigator) navigator.vibrate(pattern);
  };

  const spot = { x: 0, y: 0 };
  const from = (x: number, z: number): { side: number; far: number } => Ears.where(game, x, z);
  const change = (id: MutationId, where: { side?: number; far?: number } = {}): void => {
    for (const [cue, rate, gain = 0] of CHANGE[id]) sound.play(cue, { ...where, rate, gain });
  };
  const hooks: GameHooks = {
    swallowed(o, points, mult, ratio, people, unseen) {
      if (mode === 'play' && ledger) {
        // First, because a stamp writes down everything there and then.
        swallow(museum, o.arch.key, city);
        if (o.pair) swallow(museum, o.pair, city);
        ledger.swallowed(o, people);
      }
      const { hole } = game;
      const big = ratio > 0.55;
      // It may have gone down one of the small openings.
      const elsewhere = Math.hypot(o.x - hole.x, o.z - hole.z) > hole.r * 1.3;
      const h = elsewhere ? { x: o.x, z: o.z, r: Math.max(o.need, hole.r * 0.3) } : hole;
      view.crumble(h.x, h.z, o.arch.need * o.sx, o.tint === 0xffffff ? 0xb98556 : o.tint, h.r);
      const { land } = game.world;
      if (land.ground(h.x, h.z) < land.tide(h.x, h.z) && !land.deck(h.x, h.z)) view.splash(h.x, h.z, h.r * (0.35 + 0.65 * clamp(ratio, 0, 1)));
      if (o.need > 2) {
        const sin = 2 * (o.qx * o.qz + o.qw * o.qy);
        const cos = 1 - 2 * (o.qy * o.qy + o.qz * o.qz);
        const n = Math.hypot(sin, cos) || 1;
        if (o.arch.cat === 'buildings') view.stage.scar(o, o.x, o.z, sin / n, cos / n);
      }
      if (big) {
        view.shake(0.18 + 0.25 * clamp(ratio, 0, 1));
        view.bump(0.6);
      } else view.bump(0.12);
      if (mode !== 'play') return;
      sound.swallow({ key: o.arch.key, cat: o.arch.cat, need: o.need, ratio, chain: game.chain.count, people }, from(o.x, o.z));
      if (people > 0) {
        if (view.project(h.x, h.r * 0.4, h.z - h.r, spot)) ui.people(spot.x, spot.y - 34, people);
      }
      if (ratio > 0.2 && view.project(h.x, h.r * 0.4, h.z, spot)) {
        ui.pop(spot.x + (Math.random() - 0.5) * 70, spot.y - 20, mult > 1 ? `${number(points / mult)} x${mult}` : `+${number(points)}`, big, unseen);
      }
      const { sign } = o;
      if (sign &&view.project(h.x, h.r * 0.4, h.z + h.r, spot)) ui.pop(spot.x, spot.y + 10, t('news.shut', { name: signText(sign) }), true);
      if (big) buzz(18);
      else if (ratio > 0.25) buzz(7);
    },
    morsel(o, points, ratio) {
      const { hole, world: { land } } = game;
      const { x, z, r } = Math.hypot(o.x - hole.x, o.z - hole.z) > hole.r * 1.3 ? { x: o.x, z: o.z, r: Math.max(o.need, hole.r * 0.3) } : hole;
      if (land.ground(x, z) < land.tide(x, z) && !land.deck(x, z)) view.splash(x, z, r * (0.35 + 0.65 * clamp(ratio * o.share, 0, 1)));
      view.crumble(x, z, o.arch.need * o.share, o.tint === 0xffffff ? 0xb98556 : o.tint, r);
      view.bump(0.12);
      if (mode !== 'play') return;
      sound.swallow({ key: o.arch.key, cat: o.arch.cat, need: o.need * o.share, ratio: ratio * o.share, chain: game.chain.count, people: 0 }, from(o.x, o.z));
      if (ratio > 0.2 && points > 0 && view.project(x, r * 0.4, z, spot)) ui.pop(spot.x + (Math.random() - 0.5) * 70, spot.y - 20, `+${number(points)}`, false);
    },
    kept(o, ratio) {
      const { hole } = game;
      view.crumble(hole.x, hole.z, o.arch.need * o.sx, o.tint === 0xffffff ? 0xb98556 : o.tint, hole.r);
      view.bump(0.12);
      if (mode !== 'play') return;
      // People are in the museum for those of the city.
      if (ledger && o.arch.cat !== 'people') swallow(museum, o.arch.key, city);
      sound.swallow({ key: o.arch.key, cat: o.arch.cat, need: o.need, ratio, chain: game.chain.count, people: 0 }, from(o.x, o.z));
      // Instead of points.
      if (ratio > 0.2 && o.arch.cat !== 'people' && view.project(hole.x, hole.r * 0.4, hole.z, spot)) ui.pop(spot.x, spot.y - 20, t('hud.kept'), false);
    },
    snap(x, y, z, size) {
      if (!view.reducedMotion) view.stage.breaking.crack(x, y, z, size);
    },
    squareMeal(bonus) {
      if (mode === 'play') ledger?.squareMeal();
      view.confetti(game.hole.x, game.hole.z, game.hole.r);
      view.pulse(game.hole.x, game.hole.z, game.hole.r * 4, 0xffe07a, 0.7);
      if (mode !== 'play') return;
      ui.shout(...news('meal', { points: bonus }));
      sound.play('meal');
      buzz([20, 40, 20, 40, 40]);
    },
    inside(e, _thing, points) {
      // The weakened building goes down: a moment to watch it.
      if (e === 'fall' && !view.reducedMotion) slow.start('collapse');
      if (mode !== 'play') return;
      if (e === 'enter' || e === 'leave') {
        ui.inside.cut();
        demo.stop();
        // A direction that stays would carry on in there by itself.
        if (e === 'enter' && input.stays) input.release();
        if (e === 'enter') sound.mood(INDOORS, {});
        keep();
      } else if (e === 'eaten') {
        sound.play('crunch');
        ui.inside.gain(points);
      }
      else if (e === 'all') {
        sound.play('win');
        ui.inside.all();
      }
      else if (e === 'spray') sound.play('steam');
      else if (e === 'hit') {
        view.shake(0.8);
        sound.play('lid-hit');
        buzz([60, 30, 90]);
        ui.inside.hit();
      } else if (e === 'open') {
        sound.play('unlock');
        buzz([40, 40, 80]);
        ui.inside.moment('opened');
      } else if (e === 'weak') {
        // The desk: a breath to watch it go.
        if (!view.reducedMotion) slow.start('desk');
        sound.play('desk-eaten');
        buzz([80, 40, 80, 40, 160]);
        ui.inside.moment('eaten');
      }
      else if (e === 'fall') sound.play('rumble');
    },
    levelUp() {
      view.pulse(game.hole.x, game.hole.z, game.hole.r * 3, 0xffffff, 0.6);
      if (mode !== 'play') return;
      sound.play('level');
      buzz(30);
      if (game.choice && !auto) {
        sound.play('cards');
        input.release();
        ui.choose(game);
        keep();
      }
    },
    gift() {
      if (mode !== 'play') return;
      sound.play('notice');
      if (game.choice && !auto) {
        sound.play('cards');
        input.release();
        ui.choose(game);
        keep();
      }
    },
    menu(key) {
      if (mode !== 'play') return;
      sound.play('grow');
      ui.notice(t('news.menu', { what: t(`many.${key}`) }), t('news.menu_note'), 'yellow');
    },
    district(d) {
      // Not in the place of the first step: names of places can wait until somebody can go there.
      if (mode !== 'play' || coach?.guide.step?.id === 'move') return;
      sound.play('paper');
      ui.notice(...areaNews(d, game.seed));
    },
    attention(n, up) {
      // There is no file any more, and that has an announcement of its own.
      if (mode !== 'play' || game.department.closed) return;
      ledger?.attention(n);
      sound.play('stamp');
      // The last step has an announcement of its own.
      if (up && n > 0 && n < 5) ui.notice(t('news.office'), t(n === 3 && game.department.without('heliport') ? 'news.file_3_late' : `news.file_${n as 1 | 2 | 3 | 4}`), 'pink');
      else if (!up && n < 1) ui.notice(t('news.office'), t('news.file_lost'), 'pink');
    },
    cityEvent(e) {
      if (mode !== 'play') return;
      ui.notice(...news(e), 'yellow');
      sound.play('notice');
      if (e === 'gravy') sound.play('steam');
      else if (e === 'rush') sound.play('horn');
      else if (e !== 'waiting' && e !== 'refused') sound.play('cheer');
    },
    gulp(ok) {
      if (mode === 'play') ledger?.gulp(ok);
      if (mode === 'play') sound.play(ok ? 'gulp' : 'gulp-empty');
      if (!ok) return;
      coach?.did('gulps');
      view.gulp();
      view.pulse(game.hole.x, game.hole.z, game.hole.r * 2.4 + 4, 0xfffdf3, 0.45);
      buzz(12);
    },
    mutation(id, x, z, r) {
      view.mutation(id, x, z, r);
      if (mode === 'play') change(id, from(x, z));
    },
    pour(x, z, tx, tz, time, r) {
      view.pour(x, z, tx, tz, time, r);
      if (mode === 'play') sound.play('pour', from(x, z));
    },
    splat(p) {
      view.splat(p.x, p.z, p.r);
      if (mode === 'play') sound.play('splat', from(p.x, p.z));
    },
    returned(p, x, z, points) {
      view.sendBack(p.x, p.z, x, z, p.r);
      view.pulse(p.x, p.z, p.r * 2, 0xffe07a, 0.4);
      if (mode !== 'play') return;
      ledger?.returned();
      sound.play('splat', from(p.x, p.z));
      ui.notice(...news('returned', { points }), 'yellow', true);
    },
    lidAim(l) {
      if (mode !== 'play') return;
      sound.play('fall', from(l.x, l.z));
      // Whoever sees one for the first time is told by the tutorial, and by nobody else.
      if (!l.big && coach?.tells('lid')) return ui.hush(true);
      const [title, note] = news(l.big ? 'cork' : 'lid');
      ui.notice(title, l.big && game.rules.plug ? t('hud.do_dodge') : note, 'pink', true);
    },
    freed() {
      // A ring around the hole, and a short sound: it can go again. The eyes open by themselves.
      view.pulse(game.hole.x, game.hole.z, game.hole.r * 2.2, 0xaef7c8, 0.5);
      if (mode === 'play') sound.play('grow');
    },
    lidLanded(l, how) {
      view.shake((how === 'hit' ? 0.9 : 0.5) + (l.big ? 0.2 : 0));
      if (how === 'caught') view.pulse(l.x, l.z, l.r * 2.4, 0xffe07a, 0.5);
      else view.splat(l.x, l.z, l.r);
      if (mode !== 'play') return;
      ledger?.lidLanded(l, how);
      if (how === 'caught') return sound.play('gulp');
      sound.play(how === 'hit' ? 'lid-hit' : 'lid-miss', from(l.x, l.z));
      if (how === 'hit') {
        const { hits, limit } = game.crews.air.siege;
        if (!l.big || limit === 0) ui.shout(t(l.big ? 'news.cork_hit' : 'news.lid_hit'), '', 'now');
        // The last one is for the report.
        else if (hits < limit) ui.shout(...news('cork_hit', { n: limit - hits }), 'now');
        buzz([60, 30, 90]);
      } else ui.notice(...news(l.big ? 'cork_missed' : 'lid_missed'), 'yellow', true);
    },
    hooked(big) {
      view.shake(0.5);
      view.pulse(game.hole.x, game.hole.z, game.hole.r * 3, 0xffe07a, 0.6);
      if (mode !== 'play') return;
      ledger?.hooked(big);
      sound.play('hooked');
      ui.hush();
      ui.shout(t('news.hooked'), t(big ? 'news.hooked_big' : 'news.hooked_note'), 'now');
      buzz([20, 30, 20]);
    },
    snapped() {
      view.shake(0.4);
      if (mode !== 'play') return;
      sound.play('snap');
      ui.notice(...news('snapped'), 'plain', true);
    },
    downed(big, points) {
      const h = game.hole;
      view.shake(1);
      view.bump(1);
      view.debris(h.x, h.z, h.r * (big ? 1.4 : 1), big ? 0xb8324a : 0xf08a2c, big ? 40 : 22);
      view.confetti(h.x, h.z, h.r * (big ? 1.6 : 1));
      view.pulse(h.x, h.z, h.r * (big ? 7 : 4), 0xffe07a, 0.9);
      if (mode !== 'play') return;
      sound.play('crash', { rate: big ? 0.85 : 1 });
      buzz(big ? [80, 40, 80, 40, 200] : [60, 40, 120]);
      if (!big) ui.shout(...news('downed', { points }));
    },
    corkBite(left) {
      const { lid } = game.crews;
      view.shake(0.6);
      view.bump(1);
      view.debris(lid.x, lid.z, lid.r, 0xd9a066, 24);
      if (mode !== 'play') return;
      sound.play('crunch');
      buzz(30);
      if (left > 0) ui.shout(...news('crunch', { n: left }), 'now');
    },
    siege(e, points) {
      if (mode !== 'play') return;
      ledger?.siege(e);
      if (e === 'lost') return;
      const { hits, limit } = game.crews.air.siege;
      const [title, note] = news(`siege_${e}`);
      if (e === 'warn') {
        sound.play('siren');
        ui.shout(title, note, 'now');
        buzz([100, 60, 100, 60, 100]);
      } else if (e === 'start') ui.notice(title, limit > 0 ? t('news.siege_plug_note', { n: limit - hits }) : note, 'pink', true);
      else {
        sound.play('win');
        ui.shout(title, points > 0 ? t('hud.earned_after', { note, points }) : note, 'lead');
      }
    },
    scream(n) {
      if (mode === 'play') sound.play('scream', { gain: Math.min(4, n - 1) });
    },
    startled(key, x, z) {
      if (mode === 'play') ears.startled(game, key, x, z);
    },
    knocked(x, z) {
      view.bonk(x, z);
      if (mode === 'play') sound.play('bonk', from(x, z));
    },
    honk(x, z) {
      if (mode === 'play') ears.honk(game, x, z);
    },
    called(what) {
      if (mode === 'play' && what === 'police') ui.notice(...news('police'));
    },
    burning(f) {
      if (mode !== 'play') return;
      ui.notice(...news('fire'));
      sound.play('notice', from(f.x, f.z));
    },
    doused(f, by) {
      if (by === 'none') return;
      view.splash(f.x, f.z, f.size * 0.6);
      if (mode !== 'play') return;
      ledger?.doused(by);
      sound.play('steam', from(f.x, f.z));
    },
    aftermath(what, x, z) {
      if (mode !== 'play') return;
      ui.notice(...news(`lost_${what}`), what === 'jailbreak' || what === 'reactor' ? 'pink' : 'yellow');
      sound.play('notice', from(x, z));
      if (what === 'reactor') sound.play('siren', from(x, z));
    },
    field(e, x, z, points) {
      if (e === 'cut') view.pulse(x, z, game.hole.r * 3, 0xffe07a, 0.5);
      if (mode !== 'play') return;
      ledger?.field(e);
      const [title, note] = news(`field_${e}`);
      if (e === 'taped') {
        ui.shout(title, note, 'now');
        sound.play('strain');
        buzz([40, 30, 40]);
        return;
      }
      if (e === 'cut' || e === 'torn') sound.play('snap');
      else if (e === 'mark') sound.play('fall', from(x, z));
      else sound.play('notice');
      if (e === 'mark' && coach?.tells('crawler')) return ui.hush(true);
      ui.notice(title, points > 0 ? t('hud.earned', { note, points }) : note, e === 'come' || e === 'mark' ? 'pink' : 'yellow', e === 'mark' || e === 'cut');
    },
    shot(x, z, tx, tz, time) {
      view.dart(x, z, tx, tz, time);
    },
    staked(x, z) {
      view.puff(x, 0.2, z, 0.5, 0xd9c4a0, 0, 1.2, 0, 0.6, 0, 2);
      if (mode === 'play') sound.play('stake', from(x, z));
    },
    inspection(e, x, z, points) {
      if (e === 'open') view.pulse(x, z, game.hole.r * 3, 0xffe07a, 0.5);
      if (e === 'caught') {
        view.shake(0.8);
        view.confetti(x, z, game.hole.r);
      }
      if (mode !== 'play') return;
      ledger?.inspection(e);
      // Everybody can see it stand there.
      if (e === 'shut') return sound.play('stake', from(x, z));
      const [title, note] = news(`inspection_${e}`);
      if (e === 'caught') {
        sound.play('crash');
        ui.hush();
        ui.shout(title, t('hud.earned', { note, points }));
        buzz([30, 30, 60]);
        return;
      }
      if (e === 'mark') sound.play('fall', from(x, z));
      else sound.play(e === 'open' || e === 'forced' ? 'snap' : 'notice');
      ui.notice(title, points > 0 ? t('hud.earned', { note, points }) : note, e === 'come' || e === 'mark' ? 'pink' : 'yellow', e === 'mark' || e === 'open');
    },
    quiet(e, x, z) {
      if (mode !== 'play') return;
      // The loudspeaker, from where it stands.
      sound.play(e === 'open' ? 'snap' : 'notice', from(x, z));
      if (e === 'call') return;
      const [title, note] = news(`quiet_${e}`);
      ui.notice(title, note, 'yellow');
    },
    lookout(e, x, z, points) {
      if (e === 'down') view.pulse(x, z, game.hole.r * 3, 0xffe07a, 0.5);
      if (mode !== 'play') return;
      const [title, note] = news(`lookout_${e}`);
      if (e === 'seen') buzz([40, 30, 40]);
      sound.play(e === 'down' || e === 'free' ? 'snap' : 'notice', from(x, z));
      ui.notice(title, points > 0 ? t('hud.earned', { note, points }) : note, e === 'up' || e === 'seen' ? 'pink' : 'yellow', e === 'seen' || e === 'down');
    },
    plug(e, x, z, points) {
      if (e === 'hit') view.shake(0.8);
      if (e === 'hit' || e === 'caught') view.splash(x, z, game.hole.r * 1.2);
      if (e === 'sunk') {
        view.shake(0.8);
        view.splash(x, z, game.hole.r * 2);
        view.confetti(x, z, game.hole.r);
      }
      if (mode !== 'play') return;
      ledger?.plug(e);
      if (e === 'swing') return sound.play('links', from(x, z));
      if (e === 'miss') return;
      const [title, note] = news(`plug_${e}`);
      if (e === 'come' || e === 'aim') {
        sound.play(e === 'come' ? 'ship' : 'fall', from(x, z));
        if (e === 'aim' && coach?.tells('tender')) ui.hush(true);
        else ui.notice(title, note, 'pink', e === 'aim');
        return;
      }
      sound.play(e === 'sunk' ? 'crash' : 'plop');
      if (e === 'caught') sound.play('links');
      ui.hush();
      ui.shout(title, points > 0 ? t('hud.earned', { note, points }) : note, e === 'hit' ? 'now' : 'news');
      buzz(e === 'hit' ? [60, 30, 90] : [30, 30, 60]);
    },
    dam(e, x, z, points) {
      if (e === 'break') {
        view.shake(0.9);
        view.pulse(x, z, 30, 0xbfe6f0, 0.9);
      }
      if (mode !== 'play') return;
      ledger?.dam(e);
      if (e === 'wail') return sound.play('siren', from(x, z));
      const [title, note] = news(`dam_${e}`);
      if (e === 'crack' || e === 'full') {
        sound.play(e === 'crack' ? 'strain' : 'water-l', from(x, z));
        ui.notice(title, note, 'yellow');
        return;
      }
      if (e === 'siren') {
        sound.play('siren', from(x, z));
        ui.notice(title, note, 'pink', true);
        return;
      }
      sound.play('crash', from(x, z));
      sound.play('rumble');
      sound.play('water-l');
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points }));
      buzz([60, 30, 60, 30, 120]);
    },
    fair(e, x, z, points) {
      if (e === 'loose') {
        view.shake(0.5);
        view.balloons(x, z);
      }
      if (e === 'flat') {
        view.shake(0.8);
        view.crumble(x, z, 14, 0xe0cfae, 12);
      }
      if (mode !== 'play') return;
      ledger?.fair(e);
      if (e === 'flat') {
        sound.play('crash', from(x, z));
        sound.play('metal-l', from(x, z));
        return;
      }
      const [title, note] = news(`fair_${e}`);
      if (e === 'power' || e === 'wobble' || e === 'creak') {
        sound.play(e === 'power' ? 'fall' : 'strain', from(x, z));
        ui.notice(title, note, e === 'creak' ? 'pink' : 'yellow', e === 'creak');
        return;
      }
      sound.play(e === 'derail' ? 'scream' : 'rumble', from(x, z));
      sound.play(e === 'caught' ? 'crash' : 'snap', from(x, z));
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points }));
      buzz([40, 30, 80]);
    },
    launch(e, x, z, n) {
      if (e === 'up' || e === 'thrust') {
        view.shake(e === 'up' ? 0.6 : 1);
        view.pulse(x, z, 34, 0xffe2b0, 0.9);
      }
      if (e === 'slam') {
        view.shake(0.8);
        view.crumble(x, z, 14, 0xcdbb96, 12);
      }
      if (mode !== 'play') return;
      ledger?.launch(e);
      if (e === 'slam') {
        sound.play('crash', from(x, z));
        sound.play('metal-l', from(x, z));
        return;
      }
      if (e === 'tick') {
        sound.play('click');
        if (n > 0 && n <= 5) ui.shout(String(n), '', 'now');
        return;
      }
      const [title, note] = news(`launch_${e}`);
      if (n === 0) {
        sound.play(e === 'count' ? 'siren' : e === 'stage' ? 'notice' : e === 'scrub' ? 'closed' : 'steam', from(x, z));
        ui.notice(title, note, e === 'count' ? 'pink' : 'yellow', e === 'count');
        return;
      }
      sound.play(e === 'topple' ? 'strain' : 'rumble', from(x, z));
      sound.play(e === 'topple' ? 'scream' : 'steam', from(x, z));
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points: n }));
      buzz(e === 'thrust' ? [120, 30, 200] : [60, 30, 120]);
    },
    meteor(e, x, z, points) {
      if (e !== 'sign') {
        view.shake(e === 'down' ? 0.9 : 0.4);
        view.pulse(x, z, game.occasions.meteor.r * 5 + 6, 0xffcf8a, 0.8);
      }
      if (e === 'down') view.crumble(x, z, game.occasions.meteor.r * 2, 0x7d5a3c, game.occasions.meteor.r * 1.6);
      if (mode !== 'play') return;
      ledger?.meteor(e);
      const [title, note] = news(`meteor_${e}`);
      if (e !== 'caught') {
        sound.play(e === 'sign' ? 'notice' : 'crash', from(x, z));
        sound.play(e === 'sign' ? 'fall' : 'rumble', from(x, z));
        ui.notice(title, note, 'yellow');
        if (e === 'down') buzz([60, 30, 60]);
        return;
      }
      sound.play('rumble', from(x, z));
      sound.play('gulp', from(x, z));
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points }));
      buzz([60, 30, 120]);
    },
    gold(e, x, z, n, points) {
      if (e === 'all') view.pulse(x, z, game.hole.r * 3 + 10, 0xffdc62, 0.9);
      if (mode !== 'play') return;
      ledger?.gold(e);
      if (e === 'sign') sound.play('steam', from(x, z));
      sound.play(e === 'all' ? 'win' : 'notice');
      if (e !== 'all') {
        const [title, note] = e === 'sign' ? news('gold_sign') : e === 'wagon' ? news('gold_wagon', { n }) : news('gold_missed', { n });
        ui.notice(title, note, 'yellow');
        return;
      }
      const [title, note] = news('gold_all');
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points }));
      buzz([60, 30, 120]);
    },
    storm(e, x, z, points) {
      if (e === 'bolt' || e === 'charged') {
        view.shake(0.35);
        view.pulse(x, z, game.occasions.storm.r * 3 + 4, 0xf4f1ff, 0.6);
      }
      if (mode !== 'play') return;
      ledger?.storm(e);
      sound.play(e === 'over' ? 'notice' : 'rumble', from(x, z));
      if (e === 'bolt') return void sound.play('crash', from(x, z));
      const [title, note] = news(`storm_${e}`);
      if (e !== 'charged') {
        ui.notice(title, note, 'yellow');
        return;
      }
      sound.play('win');
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points }));
      buzz([40, 20, 40, 20, 120]);
    },
    mall(e, x, z, points) {
      if (e === 'glass') {
        view.crumble(x, z, 9, 0xcfe6ee, 9);
        view.shake(0.25);
      }
      if (e === 'down') {
        view.shake(0.9);
        view.crumble(x, z, 26, 0xece7da, 14);
      }
      if (mode !== 'play') return;
      ledger?.mall(e);
      if (e === 'glass') return sound.play('glass-l', from(x, z));
      const [title, note] = news(`mall_${e}`);
      if (e === 'down') {
        sound.play('rumble', from(x, z));
        sound.play('crash', from(x, z));
        ui.hush();
        ui.shout(title, t('hud.earned', { note, points }));
        buzz([60, 30, 120]);
        return;
      }
      sound.play(e === 'alarm' ? 'siren' : e === 'sale' ? 'win' : e === 'wet' ? 'steam' : e === 'creak' ? 'strain' : 'closed', from(x, z));
      if (e === 'sale') {
        ui.hush();
        ui.shout(title, note);
      } else ui.notice(title, note, e === 'alarm' || e === 'creak' ? 'pink' : 'yellow', e === 'alarm' || e === 'creak');
    },
    zoo(e, x, z, n, beast) {
      if (mode !== 'play') return;
      ledger?.zoo(e);
      if (e === 'empty') return;
      const [title, note] = news(e === 'out' ? `zoo_${beast}` : `zoo_${e}`);
      sound.play('people-many', from(x, z));
      if (e === 'all') sound.play('win', from(x, z));
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points: n }));
      buzz([40, 30, 40]);
    },
    department(e, x, z, points, branch) {
      // The archive was full. Now all of it is in the air.
      if (e !== 'stand' && !view.reducedMotion) {
        view.shake(e === 'closed' ? 1 : 0.7);
        view.crumble(x, z, e === 'branch' ? 14 : 20, 0xf4efe2, e === 'branch' ? 8 : 12);
        view.debris(x, z, e === 'branch' ? 6 : 12, 0xffffff, e === 'closed' ? 60 : 30);
      }
      if (e === 'closed' && !view.reducedMotion) view.confetti(x, z, game.hole.r * 1.6);
      if (mode !== 'play') return;
      ledger?.department(e);
      if (e === 'stand') {
        sound.play('siren');
        ui.notice(...news(game.rules.hunger ? 'department_stand' : 'department_stand_mild'), 'pink', true);
        buzz([100, 60, 100]);
        return;
      }
      sound.play('crash', from(x, z));
      if (e === 'part') {
        const n = game.department.buildings;
        ui.shout(t('news.department_part'), t('hud.earned', { note: t('news.department_part_note', { n: BUILDINGS - n }), points }));
        return;
      }
      sound.office();
      if (!view.reducedMotion) slow.start('office');
      const d = game.department;
      const name = t(branch ? `map.${branch}` : 'area.bureau');
      const count = `${d.offices + Number(d.closed)}/${BRANCHES.length + 1}`;
      const effect = branch && d.closed ? '' : news(branch ? `department_${branch}` : 'department_closed')[1];
      const opened = branch && !d.closed && !d.locked ? t('news.unlocked') : '';
      ui.destroyed(`${name} · ${count}`, [effect, opened].filter(Boolean).join('. '));
      buzz(e === 'closed' ? [80, 40, 80, 40, 240] : [60, 30, 120]);
      keep();
    },
    verdict() {
      if (mode !== 'play' || auto) return;
      sound.play('cards');
      input.release();
      ui.verdict(game);
      keep();
    },
    ufo(e, x, z) {
      // It may turn round in the air.
      if (e === 'land' || (e === 'leave' && game.ufo.low)) view.dust(x, z, game.ufo.r);
      if (mode !== 'play') return;
      const at = from(x, z);
      if (e === 'beam') return sound.play('grow', at);
      // They come often in April. One slip at the beginning has told about it.
      if (game.ufo.guest && e !== 'eaten') return sound.play(e === 'land' ? 'air' : 'steam', at);
      const [title, note] = news(`ufo_${e}`);
      sound.play(e === 'land' ? 'air' : e === 'eaten' ? 'crunch' : 'steam', at);
      ui.notice(title, note, 'yellow');
    },
    match(e, x, z, n) {
      if (e === 'panic') view.shake(0.6);
      if (mode !== 'play') return;
      ledger?.match(e);
      if (e === 'goal') {
        // Not the only one who heard it.
        sound.play('cheer', from(x, z));
        return;
      }
      const { sport } = game.match;
      // The stands move in the same way, whatever is played.
      const [title, note] = news(e === 'panic' || sport === 'football' ? `match_${e}` : `${sport}_${e}`);
      if (n === 0) {
        sound.play(e === 'dark' ? 'fall' : 'closed', from(x, z));
        ui.notice(title, note, 'yellow', false);
        return;
      }
      sound.play(e === 'panic' ? 'people-many' : 'cheer', from(x, z));
      if (e !== 'ball') sound.play(e === 'panic' ? 'rumble' : 'win', from(x, z));
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points: n }));
      buzz(e === 'ball' ? [30] : [60, 30, 120]);
    },
    odd(e, x, z, n) {
      if (e === 'slam' || e === 'row') {
        view.shake(0.7);
        view.crumble(x, z, 12, 0xd8d0c0, 9);
      }
      if (e === 'flop' || e === 'upright') {
        view.shake(0.5);
        view.crumble(x, z, 8, e === 'flop' ? 0xe0a34f : 0xc9c5ba, 7);
      }
      if (mode !== 'play') return;
      if (e === 'hop') return sound.play('bonk', from(x, z));
      if (e === 'guest') {
        sound.play('people', from(x, z));
        // From here on it is more than there is room for.
        if (n > 5) ui.shout(String(n));
        return;
      }
      if (e === 'stone') return sound.play('stone-m', from(x, z));
      if (e === 'call') {
        sound.play('cuckoo', from(x, z));
        // It is thirteen o'clock, and later all the time.
        if (n > 12) ui.shout(String(n));
        return;
      }
      const [title, note] = news(`odd_${e}`);
      if (n === 0) {
        sound.play(e === 'alarm' ? 'siren' : 'notice', e === 'rest' || e === 'chime' || e === 'alarm' ? from(x, z) : undefined);
        ui.notice(title, note, 'yellow', false);
        return;
      }
      sound.play(ODD_SOUNDS[e] ?? 'crash', from(x, z));
      ui.hush();
      ui.shout(title, t('hud.earned', { note, points: n }));
      buzz(e === 'row' || e === 'slam' || e === 'flop' || e === 'upright' ? [60, 30, 120] : [40, 30, 80]);
    },
    wrecked(x, z, size) {
      view.crumble(x, z, size, 0xc9c5ba, size);
      const { land } = game.world;
      if (land.tide(x, z) > land.ground(x, z)) view.splash(x, z, size * 1.4);
    },
    splash(x, z, r) {
      view.splash(x, z, r);
      // The waves of somebody who swims are too small to be heard.
      if (mode === 'play' && r > 0.3) sound.play('water-s', from(x, z));
    },
    bubbles: (x, z, r) => view.bubbles(x, z, r),
    flight(x, z) {
      if (mode === 'play') sound.play('gull', from(x, z));
    },
    crashed(x, z, v) {
      view.crash(x, z);
      if (mode !== 'play') return;
      // Tin, not a falling helicopter: further off, and softer when it was slow.
      const at = from(x, z);
      sound.play('crash', { ...at, far: at.far + (v > 6 ? 0.5 : 0.8) });
    },
    closing(on) {
      if (on && mode === 'play') buzz([40, 60, 40]);
    },
    dawn(day) {
      if (mode !== 'play') return;
      sound.play('dawn');
      ui.notice(t('news.dawn', { n: day }), t(game.rules.hunger ? 'news.dawn_note' : 'news.dawn_sated'));
    },
    season(s) {
      if (mode !== 'play') return;
      if (!visiting) save.season = s;
      ui.notice(...seasonNews(s), 'yellow');
      sound.play('dawn');
    },
    over() {
      if (mode !== 'play') return;
      finish();
    },
  };

  /** What the player wants, as far as this device can draw it smoothly. */
  const distance = (): number => Math.min(save.settings.distance, level().zoom);

  /** The landmark that the hole is near, and seconds until the camera steps back for it again after a danger. */
  let sights: Sights | null = null;
  let wary = 0;
  /** How much of that way out this device has turned out to manage, and seconds of slow pictures out there. */
  let nearer = 1;
  let toiling = 0;
  /** Seconds that the camera has stayed where it is although a landmark is near. */
  let missed = 0;
  /** Out there more has to be drawn. A device that is too slow for it stays closer, and keeps the graphics it has. */
  const ease = (strain: number): void => {
    if (strain > 0.25) return;
    toiling = strain > 1 / 45 ? toiling + strain : Math.max(0, toiling - strain * 0.7);
    if (toiling < TOIL) return;
    toiling = 0;
    nearer = Math.max(0.3, nearer * 0.75);
  };
  const sightName = (s: Sight): string => (s.name ? t(`sight.${s.name}`) : t(`thing.${s.kind}`));
  const survey = (dt: number): void => {
    if (!sights) return;
    sights.update(dt, game.hole);
    const { now } = sights;
    wary = now && (game.pressed || game.spectacle > 0) ? WARY : wary - dt;
    game.lens.sight = save.settings.sights && !ui.reduced && wary <= 0 ? now : null;
    game.lens.reach = Math.min(1, level().zoom / FULL_VIEW) * nearer;
    // Where the camera does not show all of it, the button says that there is something to see.
    missed = now && !game.lens.suits && wary <= 0 ? missed + dt : 0;
    ui.sight(now && sightName(now), missed > 0.5);
  };

  /** Season of the next run, as chosen on the title screen. */
  const planned = (): Season => {
    const asked = SEASONS.find((s) => debug && s === params.get('season'));
    const { season } = save.settings;
    return asked ?? (season === 'next' ? nextSeason(save.season) : season);
  };

  /** The date for a run that begins now: that of the device, the one that a run for the boards is given, or the one asked for with `date` or in the developer tools. */
  const day = (): readonly [month: number, day: number] => {
    if (__ONLINE__ && given) return given.on;
    const now = new Date();
    return monthAndDay(tools?.date ?? '') ?? (debug ? monthAndDay(params.get('date') ?? '') : null) ?? [now.getMonth() + 1, now.getDate()];
  };
  const christmas = (): boolean => christmasOn(...day());

  /** The season that the city began with. */
  let shown: Season = 'spring';

  /** Plans of the cities where the next run may begin. A run that was left may be of another day than the next one in the same city. */
  const plans = new Map<string, Plan>();
  const planOf = (seed: number, festive: boolean, real: RealName | null = null): string => `${real ?? seed}/${festive}`;
  const remember = (key: string, plan: Plan): Plan => {
    // The numbers that shape a city can still be changed with these, up to its start.
    if (tools) return plan;
    // Somebody is trying out names of cities.
    if (plans.size > 3 && !plans.has(key)) plans.clear();
    plans.set(key, plan);
    return plan;
  };

  /** The city of a run that counts for the boards, see src/online. Only while such a run begins. */
  let given: Pick<Ticket, 'seed' | 'season' | 'on'> | null = null;

  /** Is this run in a real city? It ends with the page: it is not kept, and does not count for the records. */
  let visiting: RealName | null = null;
  /** Whose map it is, in short: on the title while such a city is there, see hud.css. In full see ui/sources.ts. */
  const source = el('p', 'source');
  source.hidden = true;
  const cite = (): void => void (source.textContent = visiting ? t(`hud.source_${visiting}`) : '');
  app.append(source);

  type Asked = Pick<GameOptions, 'seed' | 'mode' | 'x' | 'z' | 'near' | 'square' | 'mass' | 'from'>;
  const gameOf = (opts: Asked & Pick<GameOptions, 'plan' | 'stage' | 'site'>, season: Season): Game => {
    const shuffle = debug ? 0 : (Math.random() * 0x7fffffff) | 0;
    const g = new Game({ difficulty: save.settings.difficulty, ...opts, hooks, season, christmas: christmas(), feast: feastOn(...day()), cards: save.settings.cards, shuffle, density: level().density });
    g.crowd = level().crowd;
    g.birds.still = g.animals.still = g.ufo.still = view.reducedMotion;
    g.lens.wish = distance();
    return g;
  };

  /** From now on this real city can be seen, or none. */
  const visit = (real: RealName | null): void => {
    visiting = real;
    // Nothing that is eaten there goes into the books under this name: it may be one that was made up before.
    if (visiting) city = '';
    source.hidden = !visiting;
    cite();
  };

  const newGame = (asked: Asked, real: RealName | null, at?: PlaceName): void => {
    const held = real && maps.get(real, at && PLACES[at]);
    visit(held ? real : null);
    const opts = visiting ? { ...asked, seed: seedOfCity(visiting), near: at && PLACES[at] } : asked;
    view.stage.clear();
    shown = __ONLINE__ ? (given?.season ?? planned()) : planned();
    const key = planOf(opts.seed, opts.from?.christmas ?? christmas(), visiting);
    const plan = plans.get(key) ?? (held ? new RealPlan(held.map, opts.seed, christmas(), held.parts) : undefined);
    plans.delete(key);
    slow.stop();
    game = gameOf({ ...opts, plan, stage: view.stage }, shown);
    sights = new Sights(game.world);
    wary = 0;
    view.reset(game);
    game.prepare();
    ears.reset();
    goal = null;
  };

  const debugStart = (): Pick<GameOptions, 'x' | 'z' | 'mass'> => {
    if (!debug) return {};
    const [x, z] = params.get('at')?.split(',').map(Number) ?? [];
    return { ...(x === undefined || z === undefined ? {} : { x, z }), ...(params.has('mass') ? { mass: Number(params.get('mass')) } : {}) };
  };

  const anySeed = (): number => (Math.random() * 0x7fffffff) | 0;
  /** The city of the next run that asks for none by name. */
  let surprise = anySeed();

  const nextSeed = (): number => {
    if (debug && params.has('seed')) return Number(params.get('seed'));
    return save.settings.city ? seedOfCity(save.settings.city) : surprise;
  };

  const seedFor = (): number => {
    const seed = nextSeed();
    if (!debug || !params.has('seed')) city = save.settings.city;
    surprise = anySeed();
    return seed;
  };

  /** The real city where the next run begins, if its name or the address asks for one. */
  const called = (): RealName | null => (debug && params.has('seed') ? null : realCityOf(save.settings.city)) ?? place;

  /** Works on the plan of the next run for a moment, so that its start need not wait for it. True when there is nothing left to do. */
  const planAhead = (budget: number): boolean => {
    // The numbers that shape a city can still be changed with these, up to its start.
    if (tools) return true;
    const end = clock() + budget;
    const ready = (seed: number, festive: boolean, x = 0, z = 0): boolean => {
      const key = planOf(seed, festive);
      const plan = plans.get(key) ?? remember(key, new Plan(seed, festive));
      plan.postings.follow(x, z);
      // The map knows the offices of the Department from the beginning.
      return plan.prepare(x, z, PLANNED, end - clock(), clock) && plan.postings.work(end - clock(), clock);
    };
    return (!left || ready(left.run.seed, left.run.christmas, left.run.x, left.run.z)) && (called() !== null || ready(nextSeed(), christmas()));
  };

  /** What is being typed as the name of a city, before it is taken over. */
  let typed: string | null = null;
  /** A name was entered on this title. Until then a run that was left says nothing about the city behind it. */
  let entered = false;
  /** The address has chosen a city for the first title, which is as good as entered. */
  let byAddress = arrived;

  /** The city that a new run would begin in. */
  const outlook = (): Outlook => {
    const free = debug && params.has('seed');
    const name = typed ?? (left && !entered ? '' : save.settings.city);
    const real = (free ? null : realCityOf(name)) ?? place;
    const seed = free ? Number(params.get('seed')) : real ? seedOfCity(real) : name ? seedOfCity(name) : surprise;
    return { key: real ?? String(seed), seed, real };
  };

  interface Next {
    game: Game;
    held: Held;
    real: RealName | null;
    season: Season;
  }

  /** Builds a city beside the one that can be seen. */
  function* raise({ seed, real }: Outlook): Generator<boolean, Next | null> {
    const got: { map: Sheets | NoMap | null } = { map: real && maps.get(real) };
    if (real && !got.map) {
      void maps.load(real).then((map) => (got.map = map));
      while (!got.map) yield true;
    }
    // Without its map the old picture stays. What that means is said when somebody wants to play there.
    if (typeof got.map === 'string') return null;
    const key = planOf(seed, christmas(), real);
    const plan = plans.get(key) ?? remember(key, got.map ? new RealPlan(got.map.map, seed, christmas(), got.map.parts) : new Plan(seed, christmas()));
    yield false;
    const box = [-PLANNED, -PLANNED, PLANNED, PLANNED] as const;
    // What of a large city is still on its way comes later, like in a run.
    while (!plan.prepare(0, 0, PLANNED, 0, clock) && (plan.here(...box) || !plan.arrived(...box))) yield false;
    const held = new Held();
    const season = planned();
    const world = new World(seed, held, plan);
    yield false;
    const search = seek(world, real ? SQUARES[real] : undefined);
    let at = search.next();
    for (; !at.done; at = search.next()) yield false;
    const next = gameOf({ seed, mass: GUEST, plan, site: { world, at: at.value } }, season);
    yield false;
    while (!next.approach(innerWidth / Math.max(1, innerHeight), ORBIT)) yield false;
    next.prepare();
    yield false;
    return { game: next, held, real, season };
  }
  const backdrop = new Backdrop<Next>(raise, () => performance.now());

  /** The last picture of the city before, while it fades. */
  let still: HTMLElement | null = null;
  const fade = (picture: ImageBitmap): void => {
    still?.remove();
    const old = document.createElement('canvas');
    old.getContext('bitmaprenderer')?.transferFromImageBitmap(picture);
    old.className = 'city-before';
    old.setAttribute('aria-hidden', 'true');
    canvas.after(old);
    old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => old.remove();
    still = old;
  };

  /** Another city takes the place of the one behind the title. */
  const show = (next: Next): void => {
    visit(next.real);
    shown = next.season;
    game = next.game;
    sights = new Sights(game.world);
    wary = 0;
    view.stage.clear();
    game.world.stage = view.stage;
    next.held.handTo(view.stage, () => view.reset(game));
    ears.reset();
    goal = null;
    roam();
    // What was chosen in the meantime counts here as well.
    applySettings();
  };

  /** Counts the cities that were to be shown. Only the last one is, and only while nothing else has begun. */
  let turn = 0;
  const swap = (next: Next): void => {
    const mine = ++turn;
    if (ui.reduced) return show(next);
    // Drawn once more, because a picture can only be copied in the moment in which it was made. This kind of copy does
    // not wait for the graphics card: that can take seconds where it is slow.
    view.render(game, 0);
    void createImageBitmap(canvas).then(
      (picture) => {
        if (mine !== turn) return picture.close();
        fade(picture);
        show(next);
      },
      () => void (mine === turn && show(next)),
    );
  };

  /** The hole behind the title goes its way by itself. */
  const roam = (): void => {
    auto = new Autoplayer(game, Math.random() * 6);
    auto.rest = CALM_TITLE;
  };

  /** The play view has been drawn once. */
  let warmed = false;
  /** The city behind the title. When it has to begin again, whatever page is open stays open. */
  const attract = (again = false): void => {
    mode = 'title';
    turn++;
    ledger = null;
    coach = null;
    if (again) surprise = anySeed();
    else {
      typed = null;
      entered = byAddress;
      byAddress = false;
    }
    const next = outlook();
    // The map of a real city may still have to come. Until then there is another one.
    const there = !next.real || maps.get(next.real) !== null;
    const seed = there ? next.seed : anySeed();
    newGame({ seed, mass: GUEST, square: there && next.real ? SQUARES[next.real] : undefined }, there ? next.real : null);
    // The run can go on with what is planned already.
    remember(planOf(seed, christmas(), visiting), game.plan);
    backdrop.shown = there ? next.key : '';
    backdrop.ask(next);
    roam();
    view.orbit = ORBIT;
    view.marksOn = false;
    input.enable(false);
    ui.showHud(false);
    sound.run(false);
    if (!again) ui.title();
    // Once the title itself is there and somebody is reading it.
    if (!warmed) setTimeout(() => {
      if (mode !== 'title' || document.hidden) return;
      warmed = true;
      ui.warm();
    }, 1500);
    // Nothing to lose here: the moment for a new version.
    updater.settle();
    tools?.home();
  };

  /** The page is on its way out: it needs no picture any more and writes nothing that is old. */
  let leaving = false;
  /**
   * Asked before anything is changed or written. When another window has saved in the meantime,
   * this one would undo it: then it writes nothing, and begins again with what is there now.
   */
  const upToDate = (): boolean => {
    if (!overtaken(shelf, save)) return true;
    if (!leaving) {
      leaving = true;
      location.reload();
    }
    return false;
  };

  /** Brings the map of a real city and begins there, unless somebody has gone back to the title in the meantime. */
  const fetchMap = async (name: RealName, failed: NoMap | null = null, at?: PlaceName): Promise<void> => {
    let gone = false;
    const back = (): void => {
      gone = true;
      if (mode === 'title') ui.title();
      else attract();
    };
    const again = (): void => {
      gone = true;
      start(null, at);
    };
    ui.waitForMap(name, failed, back, again);
    if (failed) return;
    const map = await maps.load(name, at && PLACES[at]);
    if (gone) return;
    if (typeof map === 'string') void fetchMap(name, map, at);
    else start(null, at);
  };

  /** Where the last run in a large city began. The next one after its report begins there again. */
  let begun: PlaceName | undefined;

  /** Begins a run, or goes on with the one that was left. A new one counts the old one as it is. */
  const start = (from: Kept | null = null, at: PlaceName | undefined = mode === 'over' ? begun : undefined): void => {
    if (lost || !upToDate()) return;
    if (updater.ready) return void updater.apply();
    // First of all, while the browser still remembers the tap.
    if (save.settings.fullscreen) full.set(true);
    sound.unlock();
    // A run that was left goes on in its own city, also when that has the name of a real one.
    // One that counts for the boards is in the city that everybody has there.
    const real = from ? null : __ONLINE__ && given ? null : called();
    const choice = real ? placesOf(real) : [];
    if (real && choice.length > 0 && !at) {
      if (!autoplay && debugStart().x === undefined) return ui.choosePlace(real, choice, () => (mode === 'title' ? ui.title() : attract()), (k) => start(null, k));
      at = choice[0];
    }
    begun = at;
    if (real && !maps.get(real, at && PLACES[at])) return void fetchMap(real, null, at);
    // Nothing of a visit to a real city is kept.
    if (!real) save.world = WORLD;
    if (from) {
      city = from.city;
      newGame({ seed: from.run.seed, from: from.run }, null);
      save.settings.difficulty = game.difficulty;
      running = { id: from.id, n: from.n, since: 0 };
    } else {
      if (!real) {
        if (__ONLINE__ && save.open) ui.online?.ended(save.open);
        fileOpen(save);
        left = null;
        shelf.remove(RUN_KEY);
        if (__ONLINE__) ui.online?.started();
        settle(save);
      }
      if (__ONLINE__ && given) {
        city = '';
        newGame({ seed: given.seed, mode: 'hungry' }, null);
      } else newGame({ seed: seedFor(), mode: save.settings.mode, ...debugStart(), ...tools?.opening() }, real, at);
      // To see it at once, without waiting for a run in which it comes.
      if (debug && !(__ONLINE__ && given) && params.has('ufo')) game.ufo.due = 1;
      running = { id: runId(), n: 0, since: 0 };
    }
    if (!visiting) save.season = game.season;
    storeSave(shelf, save);
    lockUp();
    backdrop.drop();
    turn++;
    still?.remove();
    mode = 'play';
    if (__ONLINE__) ui.online?.playing();
    auto = autoplay ? new Autoplayer(game) : null;
    wardrobe = new Set(LOOKS.filter((l) => l.unlocked(save)).map((l) => l.id));
    stamped = (from?.stamped ?? []).flatMap(([id, step, stamps]) => {
      const permit = PERMITS.find((p) => p.id === id);
      return permit ? { permit, step, stamps } : [];
    });
    ledger = new Ledger(
      game,
      save,
      (news) => {
        stamped.push(...news);
        sound.play('stamp');
        ui.grant(news);
        coach?.did('permits');
        // The run and what it has earned go together.
        keep();
      },
      from?.books,
    );
    if (tools?.marked || visiting) ledger = null;
    view.orbit = 0;
    view.seat = null;
    view.marksOn = save.settings.marks;
    ui.close();
    ui.showHud(true);
    input.enable(true);
    canvas.focus();
    sound.run(true, true);
    input.by = ui.usesKeyboard ? 'keys' : phone ? 'touch' : 'mouse';
    coach = auto ? null : new Coach(game, save.learned, save.settings.marks);
    if (coach?.guide.finished) coach = null;
    if (save.taught) ui.notice(...seasonNews(game.season));
    // Once, when an event is met for the first time in a year. Not when a run of another month goes on.
    const event = game.feast && feastOn(...day()) === game.feast && feastName(new Date().getFullYear(), game.feast);
    if (save.taught && game.feast && event && event !== save.feast) {
      ui.notice(...news(`feast_${game.feast}`), 'yellow');
      save.feast = event;
      storeSave(shelf, save);
    }
    if (save.taught) ui.notice(...(game.rules.hunger ? areaNews(game.district, game.seed) : news('endless')));
    // The cards that were on the table still are.
    if (asking() && !auto) {
      input.release();
      ask();
    }
  };

  /** Does the run wait for an answer: for one of the cards, or for what comes after the Department? */
  const asking = (): boolean => game.choice !== null || game.verdict;
  const ask = (): void => {
    if (game.choice) ui.choose(game);
    else ui.verdict(game);
  };

  const pause = (): void => {
    if (mode === 'tour') endTour();
    if (mode !== 'play') return;
    mode = 'paused';
    input.enable(false);
    sound.run(false);
    if (!asking()) ui.paused(game);
    keep();
  };

  const resume = (): void => {
    if (mode !== 'paused' || lost || !upToDate()) return;
    lockUp();
    mode = 'play';
    sound.unlock();
    sound.run(true);
    if (asking() && !auto) ask();
    else ui.close();
    input.enable(true);
    canvas.focus();
    last = 0;
  };

  /** What the Department knows. Reading it stops the run. */
  const openCase = (): void => {
    if (mode !== 'play' || asking() || game.over || game.insides.room) return;
    coach?.did('files');
    pause();
    sound.play('paper');
    ui.department(game);
  };

  /** The run stands still while the map is open. */
  const openMap = (): void => {
    if (mode !== 'play' || asking() || game.over || game.insides.room) return;
    coach?.did('maps');
    mode = 'map';
    input.enable(false);
    sound.run(false);
    sound.play('paper');
    ui.cover(true);
    chart.open(game, goal, ui.reduced, ui.usesKeyboard);
  };

  const closeMap = (): void => {
    if (mode !== 'map') return;
    chart.close();
    ui.cover(false);
    mode = 'play';
    sound.unlock();
    sound.run(true);
    input.enable(true, true);
    canvas.focus();
    last = 0;
    if (lost) pause();
  };

  /** The camera goes around the landmark close by, and the run stands still. */
  const openTour = (): void => {
    if (mode !== 'play' || asking() || game.over || game.insides.room || !sights?.now) return;
    mode = 'tour';
    input.enable(false);
    sound.run(false);
    ui.touring(sightName(sights.now));
    view.tour = new Tour(sights.now, game.hole, ui.reduced);
  };

  const endTour = (): void => {
    if (mode !== 'tour') return;
    view.tour = null;
    ui.touring(null);
    mode = 'play';
    sound.unlock();
    sound.run(true);
    input.enable(true, true);
    canvas.focus();
    last = 0;
  };
  // Whatever is pressed or touched only ends it.
  for (const type of ['pointerdown', 'keydown'] as const) {
    window.addEventListener(
      type,
      (e) => {
        if (mode !== 'tour') return;
        // Those of the browser and of the system keep their meaning.
        if (e instanceof KeyboardEvent && (e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Shift|Control|Alt|Meta|Tab)$/.test(e.key))) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (!(e instanceof KeyboardEvent && e.repeat)) view.tour?.leave();
      },
      { capture: true },
    );
  }

  const summary = (): RunSummary => ({ id: running.id, score: game.score, time: game.time, radius: game.widest, city, world: WORLD, day: game.day, meals: game.meals, mode: game.mode, lowest: game.lowest, downs: game.downs, corks: game.corks, counts: { ...game.counts }, ...(game.completed && { completed: true }) });

  /** The same for the boards. Of a build without them nothing is left of it. */
  const result = (): Result => {
    const { score, time, mass, level, meals, downs, corks, counts } = game;
    return { score: Math.round(score), time, mass, level, meals, downs, corks, counts: { ...counts }, world: WORLD };
  };

  /** Whether there was room for the run when it was last kept. */
  let stored = true;
  /** Phones throw away hidden pages without asking, and batteries run out. Keeps the run and what has been achieved so far. */
  const keep = (): void => {
    // Nobody has to see a hidden page load again. It does when somebody comes back to it.
    if (document.hidden || leaving ? overtaken(shelf, save) : !upToDate()) return;
    if ((mode === 'play' || mode === 'map' || mode === 'tour' || mode === 'paused') && ledger && !game.over && game.score > 0) {
      running.since = 0;
      save.open = summary();
      left = { id: running.id, device: save.device, at: Date.now(), n: ++running.n, city, run: game.freeze(WORLD), books: ledger.books, stamped: stamped.map((g) => [g.permit.id, g.step, g.stamps]) };
      // The run first: without it the summary would be counted, and with it the summary is only a note.
      stored = writeKept(shelf, left);
      if (__ONLINE__) ui.online?.note(running.id, result());
    } else if (!left) save.open = null;
    storeSave(shelf, save);
    storeMuseum(shelf, museum);
    if (log.caution > 0) log.keep();
    if (__ONLINE__) ui.online?.kept(document.hidden || mode === 'paused');
  };

  function finish(): void {
    if (!upToDate()) return;
    const run = summary();
    // The last bites count as well, while they are not yet part of the totals.
    ledger?.close();
    ledger = null;
    coach = null;
    if (!visiting) save.open = left = null;
    const { rank } = tools?.marked || visiting ? { rank: 0 } : recordRun(save, run);
    const unlocked = LOOKS.filter((l) => l.unlocked(save) && !wardrobe.has(l.id));
    if (__ONLINE__ && !visiting) ui.online?.ended(run);
    // First it counts, then it goes. The other way round it could be lost in between.
    storeSave(shelf, save);
    storeMuseum(shelf, museum);
    if (!visiting) shelf.remove(RUN_KEY);
    if (__ONLINE__ && !visiting) {
      if (!tools?.marked) ui.online?.note(running.id, result(), true);
      ui.online?.sync();
    }
    // From now on there is something to lose.
    if (run.score > 0) void persist();
    mode = 'over';
    input.enable(false);
    sound.run(false);
    sound.play('closed');
    if (save.settings.haptics && 'vibrate' in navigator) navigator.vibrate([80, 60, 160]);
    ui.showHud(false);
    ui.over({
      ...run,
      best: modeOf(game.mode).records(save).find(r => (r.lowest ?? 'normal') === game.lowest)?.score ?? 0,
      people: game.counts.people,
      aboard: game.aboard,
      downs: game.downs,
      corks: game.corks,
      rank,
      biggest: game.biggest,
      end: game.end,
      epitaph: epitaph({ ...run, ...run.counts }, game.rules.hunger, game.end),
      unlocked,
      stamped,
    });
  }

  const updater = new Updater({
    // Not while a slip of the title is open: a name that was typed there is only taken over at the end.
    safe: () => (mode === 'title' && !document.querySelector('.picker') && !(document.activeElement instanceof HTMLInputElement && document.activeElement.type === 'text')) || (mode === 'over' && document.hidden),
    offer: () => ui.offerUpdate(),
  });
  document.addEventListener('focusout', () => setTimeout(() => updater.settle()));
  // The map of a real city may come now.
  window.addEventListener('online', () => void (mode === 'title' && backdrop.ask(outlook())));
  const installer = new Installer();
  // Leaving it takes a gesture or a key that somebody may have pressed by accident: nothing goes on behind it.
  full.onLeft = () => {
    if (mode === 'map') closeMap();
    if (!asking()) pause();
  };
  updater.copy.changed = installer.changed = () => ui.offlineChanged();

  /** The cards have been answered: the next ones, or on with the run. */
  const answered = (): void => {
    // The arrows that went through the cards have not steered.
    if (input.stays) input.release();
    // The run may have been paused behind the cards, for example by a phone call.
    if (mode === 'paused') resume();
    else if (asking()) ask();
    else {
      ui.close();
      canvas.focus();
    }
  };

  const ui = new Ui(
    app,
    {
      start: () => start(),
      left: () => left,
      goOn: () => start(left),
      spoilt: () => {
        const was = spoilt;
        spoilt = false;
        return was ? (foreign ? 'city' : 'copy') : null;
      },
      pause,
      resume,
      quit: () => {
        if (!upToDate()) return;
        if (mode === 'paused' && game.score > 0) {
          mode = 'play';
          finish();
        } else {
          // Without a point there is no report, but what was tried stays in the collection.
          ledger?.close();
          storeSave(shelf, save);
          storeMuseum(shelf, museum);
          attract();
        }
      },
      gulp: () => {
        if (mode === 'play') game.gulp();
      },
      seen: () => sound.play('notice', { rate: 1.35, gain: -6 }),
      map: openMap,
      sight: openTour,
      sightDone: () => view.tour?.leave(),
      department: openCase,
      choose: (m) => {
        sound.play('stamp');
        if (!m.treat) change(m.id as MutationId);
        game.choose(m);
        keep();
        answered();
      },
      stay: () => {
        sound.play('back');
        game.decline();
        keep();
        answered();
      },
      cards: (on) => {
        const open = game.choice !== null;
        game.deals(on);
        keep();
        if (!open) return;
        answered();
        ui.notice(...news('stay'));
      },
      reroll: () => {
        if (!game.reroll()) return;
        keep();
        sound.play('cards');
        ui.choose(game);
      },
      settle: (done) => {
        sound.play('stamp');
        // The end of a run is only heard while it is played.
        if (done && mode === 'paused') mode = 'play';
        game.settle(done);
        if (done) return;
        keep();
        answered();
      },
      settings: () => {
        if (!upToDate()) return;
        if (mode === 'paused' && game.difficulty !== save.settings.difficulty) {
          game.difficulty = save.settings.difficulty;
          keep();
        } else storeSave(shelf, save);
        applySettings();
      },
      look: (id) => {
        if (!upToDate()) return;
        save.look = id;
        storeSave(shelf, save);
        view.setLook(lookById(id));
      },
      seat: (at) => (view.seat = at),
      city: (name, how) => {
        if (mode !== 'title') return;
        typed = how === 'typing' ? name : null;
        if (how === 'chosen') entered = name !== '';
        backdrop.ask(outlook(), how === 'typing');
      },
      // The run is kept when the page goes away, like any other that is cut off.
      update: () => updater.apply(),
      check: () => updater.check(),
      updateReady: () => updater.ready,
      language: () => speak(wanted(save.settings.lang)),
      offline: () => ({ now: updater.copy.now, retry: updater.copy.canRetry, silent: sound.lacking }),
      full,
      installer,
      farthest: () => level().zoom,
      light: () => (refused && !rich() ? 'failed' : view.glow),
      report: () => {
        const text = meter?.report();
        if (text) hand('downtown-abyss-frame-times.txt', text);
        return !!text;
      },
      click: () => {
        sound.unlock();
        sound.play('click');
      },
      back: () => {
        sound.unlock();
        sound.play('back');
      },
      slide: () => sound.play('slide'),
      backlog: () => {
        const news = backlog;
        backlog = [];
        return news;
      },
      live: () => (ledger ? game : null),
      visiting: () => visiting,
      museum,
      exhibit: (key, on, turn, bare, guest) => (exhibits ??= new Exhibits(view.renderer)).draw(key, on, turn, bare, guest),
      aside: (key, on) => (exhibits ??= new Exhibits(view.renderer)).side(key, on),
      looked: (key) => {
        const known = museum.kinds[key];
        if (!known?.fresh || !upToDate()) return;
        known.fresh = false;
        storeMuseum(shelf, museum);
      },
      copyOut: () => pack(save, left, museum),
      fileOut: () => hand(FILE_NAME, pack(save, left, museum)),
      read: unpack,
      bringIn: (by) => {
        if (!upToDate()) return;
        replace(save, by.save);
        if (by.museum) Object.assign(museum, by.museum);
        ({ left } = takeUp({ save, kept: by.kept }));
        if (left) stored = writeKept(shelf, left);
        else shelf.remove(RUN_KEY);
        changed();
        if (__ONLINE__) ui.online?.replaced();
      },
      wipe: () => {
        if (!upToDate()) return;
        wipe(save);
        Object.assign(museum, openMuseum(save));
        left = null;
        shelf.remove(RUN_KEY);
        changed();
        if (__ONLINE__) ui.online?.replaced();
      },
      relearn: () => {
        if (!upToDate()) return;
        // The next run begins at the beginning. The one in progress must not write what it knows over that.
        if (coach) {
          coach = null;
          game.gentle = false;
          explain();
        }
        save.learned = {};
        save.taught = false;
        storeSave(shelf, save);
      },
    },
    save,
  );

  const chart = new CityMap(app, {
    close: closeMap,
    course: (g) => {
      goal = g;
    },
    click: () => sound.play('click'),
    known: (a) => save.feats.areas.includes(a),
    key: (code) => onMap(code, save.settings.keys),
    around: () => (visiting ? maps.around(visiting) : Promise.resolve(null)),
  });
  void readKeyboard();

  // Nothing is lost by it: whatever is on screen is written again.
  onLanguage(() => {
    introduce();
    ui.words();
    chart.words();
    cite();
    explain();
  });

  /** All progress has been replaced or thrown away. Only happens on the title screen. */
  const changed = (): void => {
    // What there was to tell was about the progress that has gone.
    backlog = [];
    spoilt = false;
    ui.forgetNews();
    settle(save);
    storeSave(shelf, save);
    storeMuseum(shelf, museum);
    void speak(wanted(save.settings.lang));
    view.setLook(lookById(save.look));
    ui.applySettings();
    applySettings();
    // It may ask for another city.
    entered = false;
    backdrop.ask(outlook());
  };

  /** Frame times, when somebody wants to see them. What was measured stays when the display goes. */
  let meter: Meter | null = null;
  let metered = false;
  const measure = async (on: boolean): Promise<void> => {
    if (on === metered) return;
    metered = on;
    meter?.show(on);
    if (!on || meter) return;
    try {
      const { Meter } = await import('./meter');
      meter ??= new Meter(app, gl, () => ({ ...view.stats(), level: view.quality.name, light: view.lit ? 'rich' : 'plain', waited: view.waited, ratio: view.renderer.getPixelRatio(), ...view.drawn }));
      meter.show(metered);
    } catch {
      metered = false;
    }
  };

  const applySettings = (): void => {
    const s = save.settings;
    void measure(s.meter);
    const mirrors = (): boolean => extras.mirror && level().light > 0 && SPLENDOUR[level().light as 1 | 2].mirror;
    const mirror = mirrors();
    extras = single();
    // Another level brings other programs, and so does the mirror, so it is on trial again.
    if (rich() && (view.glow !== 'on' || view.quality !== level() || mirrors() !== mirror)) {
      log.trial = true;
      proven = 0;
    }
    view.choose(extras);
    view.enrich(rich());
    sound.volumes(s);
    input.keys = s.keys;
    input.stays = s.stays;
    input.reach = s.reach;
    view.shakeOn = s.shake;
    view.charmsOn = s.charms;
    view.reducedMotion = game.birds.still = game.animals.still = game.ufo.still = ui.reduced;
    if (mode !== 'title') view.marksOn = s.marks;
    else if (shown !== planned()) {
      // Only when another one has been chosen: the title may have moved on by itself.
      shown = planned();
      game.setYear(yearOf(shown));
      view.stage.jump(game.weather);
    }
    if (view.quality !== level()) view.applyQuality(level());
    if (!game) return;
    game.density = level().density;
    game.crowd = level().crowd;
    const was = game.lens.wish;
    game.lens.wish = distance();
    if (game.lens.wish !== was) view.refit(game);
  };

  input.onGulp = () => {
    if (mode === 'play') game.gulp();
  };

  input.onTap = (x, y) => {
    if (mode !== 'play' || !ui.onStamps(x, y)) return false;
    openCase();
    return true;
  };

  window.addEventListener('keydown', (e) => {
    const act = actOf(e.code, save.settings.keys);
    if (act === 'pause' && mode === 'play' && !asking()) {
      e.preventDefault();
      pause();
    } else if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    else if (act === 'map') openMap();
    else if (act === 'case') openCase();
    else if (act === 'sight') openTour();
    else if (e.code === 'KeyF' && !(e.target instanceof HTMLInputElement && e.target.type === 'text') && !(e.target instanceof HTMLTextAreaElement)) full.set(!full.on);
    else if (act === 'pause' && isOwn(e.code) && mode === 'paused' && !asking() && !(e.target instanceof HTMLInputElement)) resume();
  });
  // Nobody plays in a window that is not in front.
  window.addEventListener('blur', () => {
    if (!asking()) pause();
  });

  window.addEventListener('pointerdown', () => sound.wake(), { once: true, capture: true });

  const resize = (): void => view.resize(app.clientWidth, app.clientHeight);
  new ResizeObserver(resize).observe(app);
  resize();

  // Never play on in a hidden tab.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      pause();
      keep();
      updater.settle();
      sound.suspend();
    } else if (upToDate()) {
      last = 0;
      if (mode === 'play' || mode === 'title') sound.resume();
    }
  });
  window.addEventListener('pagehide', (e) => {
    leaving = true;
    keep();
    // It did not die, somebody left.
    log.trial = false;
    if (!e.persisted) view.release();
  });
  // The browser had put the page aside as it was, and brings it back.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    leaving = false;
    upToDate();
  });

  let lost = false;
  let waiting = 0;
  const gone = new Lost(app, phone, () => location.reload());
  canvas.addEventListener('webglcontextlost', (e) => {
    if (leaving) return;
    e.preventDefault();
    lost = true;
    const before = log.caution > 0;
    const dear = rich() && !document.hidden;
    const next = dear ? 'simpler' : save.settings.quality !== 'auto' ? 'chosen' : governor.level > 0 && !document.hidden ? 'simpler' : null;
    // The rich light asks the most of the card. It has to be switched on again by hand.
    if (dear) refuse();
    // Phones take the picture away from hidden pages. That is no fault.
    if (!document.hidden) {
      log.broke();
      if (!params.has('fixed')) governor.drop();
    }
    pause();
    keep();
    gone.wait();
    // Nor does it come back while nobody is looking.
    const wait = (): void => {
      clearTimeout(waiting);
      waiting = window.setTimeout(() => (document.hidden ? wait() : gone.giveUp(left === null ? 'none' : stored ? 'kept' : 'unkept', before, next)), PATIENCE);
    };
    wait();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(waiting);
    gone.close();
    lost = false;
    last = 0;
    view.restored();
    meter?.restored();
    applySettings();
  });

  const clock = (): number => performance.now();
  let last = 0;
  let polled = 0;
  let cpu = 0;
  let worst = 0;
  let frames = 0;

  const step = (dt: number): void => {
    if (mode === 'play' || mode === 'title') {
      if (auto) {
        auto.update(dt);
        want.x = auto.ix;
        want.z = auto.iz;
        demo.stop();
      } else {
        input.read(want);
        const padded = pad.x !== 0 || pad.z !== 0;
        if (padded) {
          input.by = 'pad';
          Object.assign(want, { x: pad.x, z: pad.z });
        }
        // Not with the developer tools: there the picture has to stay where it is.
        const due = !tools && mode === 'play' && coach?.guide.step?.id === 'move' && ui.guideSeen;
        // Inside a building nothing is shown that would move the hole, and north is always up.
        if (game.insides.room) demo.stop();
        else {
          if (demo.update(dt, due, input.busy || padded, input.by, ui.reduced)) Object.assign(want, { x: demo.now!.x, z: demo.now!.z });
          game.lens.steer(want);
        }
      }
      game.fasting = demo.shows;
      game.update(dt, want.x, want.z);
      if (mode === 'play' && game.insides.room) {
        if ((running.since += dt) > KEEPING) keep();
      } else if (mode === 'play') {
        ledger?.update(dt);
        // The camera takes a few steps back when something large goes on. Slow devices see a little less of it.
        game.lens.event = ui.reduced ? 0 : (game.spectacle * level().zoom) / ZOOM.max;
        survey(dt);
        if ((running.since += dt) > KEEPING) keep();
      }
      if (mode === 'title' && game.over) attract(true);
    }
  };

  /** Writes the step of the tutorial that is due, or takes the last one away. */
  const explain = (): void => {
    const step = coach?.guide.step ?? null;
    told = input.by;
    ui.guide(step && stepNote(step, told, save.settings.keys),() => {
      coach?.guide.skip();
      explain();
      schooled();
    });
  };

  /** Who has seen the first steps, or does not want to, is not new here any more. */
  const schooled = (): void => {
    if (!coach || coach.guide.early) return;
    if (coach.guide.finished) {
      game.gentle = false;
      coach = null;
    }
    if (save.taught) return;
    save.taught = true;
    keep();
  };

  /** Explains one thing at a time, when it starts to matter. */
  const teach = (dt: number): void => {
    if (auto && coach) {
      // Somebody else is playing now.
      coach = null;
      game.gentle = false;
      explain();
    }
    if (!coach) return;
    if (coach.update(dt, ui.guideSeen, demo.steers) || told !== input.by) explain();
    const at = coach.where();
    const low = at && at.x === game.hole.x && at.z === game.hole.z ? view.edge(at) : 0;
    if (!at || !view.project(at.x, low, at.z, spot)) ui.guideAt(null);
    else {
      const { x, y } = spot;
      ui.guideAt(x, y, view.project(at.x + at.r, low, at.z, spot) ? Math.abs(spot.x - x) : 0);
    }
    schooled();
  };

  const ambience = (dt: number): void => {
    if (mode === 'play' && !asking() && !game.insides.room) ears.update(dt, game);
  };

  /** Screen position of a place on the ground, or above it. */
  const ground = (x: number, z: number, out: { x: number; y: number }, up = 0): boolean => view.project(x, up, z, out);

  const projectCity = (x: number, y: number, z: number, out: { x: number; y: number }): boolean => view.project(x, y, z, out);
  const projectHall = (x: number, y: number, z: number, out: { x: number; y: number }): boolean => view.projectInside(x, y, z, out);

  const frame = (now: number): void => {
    requestAnimationFrame(frame);
    if (document.hidden) return;
    pad.poll(clamp((now - polled) / 1000, 0, 0.1), mode === 'map' || mode === 'tour' ? mode : mode === 'play' && !asking() ? 'play' : 'page', mode === 'map' ? chart.root : ui.layer);
    polled = now;
    if (mode === 'map') chart.frame(now);
    if (lost || mode === 'map' || !pace.due(now, extras.pictures)) return;
    const real = last === 0 ? 1 / 60 : (now - last) / 1000;
    last = now;
    const strain = pace.strain(real, extras.pictures);
    const t0 = performance.now();
    // A slower run is slower as a whole, with everything that moves in it.
    let dt = clamp(real, 0.001, 0.05) * (mode === 'play' ? save.settings.speed : 1);
    if (mode === 'play') dt *= slow.step(real);
    if (tools) dt = tools.run(dt, step);
    else step(dt);
    // Inside a building the city stands still, and nothing of it is looked after.
    const within = !!game.insides.room;
    // A large hall sounds like one, and its machines hum less the less there is of it. The weakest devices do without the echo.
    sound.hall(within && mode === 'play', 1 - (game.insides.room?.share ?? 0), level().name !== 'low');
    if (!within) game.plan.postings.follow(game.hole.x, game.hole.z, !!goal || game.department.attacking);
    // A slow machine draws few pictures, so it does more in each.
    const spare = clamp(real * 180, 2.5, 10);
    if (mode === 'title' && !ui.hides && backdrop.busy) {
      // Somebody waits for this one.
      const next = backdrop.work(clamp(real * 400, 6, 250));
      if (next) swap(next);
    } else if (!within && ((mode !== 'title' && mode !== 'over') || planAhead(spare))) game.world.prepare(game.hole.x, game.hole.z, 2.5, clock);
    ambience(dt);
    // The pictures of the museum come from the same graphics card, and would each wait for a city that nobody sees.
    const seen = !ui.hides;
    if (seen) {
      if (metered) meter?.begin();
      view.strain = mode === 'paused' ? 0 : Math.min(strain, 0.05);
      view.render(game, mode === 'paused' ? 0 : dt);
      if (metered) meter?.end();
      if (view.tour?.over) endTour();
    }
    ui.dim(game.skyNight);
    if (frames === 60) log.worked();
    if (seen && log.trial) {
      proven = view.lit ? proven + 1 : 0;
      if (proven > PROOF || view.glow === 'failed' || view.glow === 'off') log.trial = false;
    }
    if (mode === 'play') {
      log.played(dt);
      if (!within) teach(dt);
      ui.act(demo.now, demo.by, input);
      ui.update(game, input.stick, ground);
      ui.inside.update(game, projectCity, projectHall);
      if (!within && goal && Math.hypot(goal.x - game.hole.x, goal.z - game.hole.z) < arrival(game.hole.r)) {
        // The map may have kept to itself what is really there.
        ui.notice(...news('arrived', { place: areaName(game.world.cutter.areaAt(goal.x, goal.z) ?? goal.area, game.seed) }), 'yellow');
        sound.play('notice');
        goal = null;
      }
      if (!within) ui.heading(goal, game.hole, ground, game.seed, game.lens.yaw);
    }
    const spent = performance.now() - t0;
    if (metered) meter?.tick(real, spent, mode === 'play');
    cpu += (spent - cpu) * 0.05;
    worst = Math.max(worst * 0.995, spent);
    frames++;
    if (within) {
      // The hall says nothing about what the city can be drawn with.
    } else if (mode === 'play' && game.lens.moved) {
      if (!params.has('fixed')) ease(strain);
    } else if (mode === 'play' && save.settings.quality === 'auto' && !params.has('fixed') && governor.sample(strain)) {
      view.applyQuality(level());
      game.density = level().density;
      game.crowd = level().crowd;
      game.lens.wish = distance();
    }
  };

  view.onLight = () => ui.lightChanged();
  tools?.attach({
    app,
    view,
    save,
    get game() {
      return game;
    },
    get mode() {
      return mode;
    },
    get city() {
      return city;
    },
    start: () => start(),
    keep,
    unbook: () => {
      ledger = null;
    },
    refit: applySettings,
  });

  view.setLook(lookById(save.look));
  attract();
  if (place && typeof missing === 'string') void fetchMap(place, missing);
  if (__ONLINE__)
    void import('./online').then(({ connect }) => {
      ui.online = connect(__ONLINE__, shelf, {
        begin(city) {
          // Not a run that somebody else plays, or in which the numbers can be changed.
          if (autoplay || tools) return '';
          given = city;
          try {
            start();
          } finally {
            given = null;
          }
          return mode === 'play' ? running.id : '';
        },
        // Another window may have begun one since.
        left: () => (overtaken(shelf, save) ? readKept(shelf) : left)?.id ?? '',
        cut: left ? null : open,
        // On the title or the page of the account, and nobody is writing or choosing something there.
        idle: () => mode === 'title' && !leaving && !overtaken(shelf, save) && !!app.querySelector('.screen.title, .account-page .progress') && !document.querySelector('.picker') && !(document.activeElement instanceof HTMLInputElement),
        playing: () => mode === 'play' || mode === 'map' || mode === 'paused',
        take(now, other) {
          // Everybody keeps the same object. It is written below, and from then on this window knows what is on the shelf.
          Object.assign(save, now);
          Object.assign(museum, loadMuseum(shelf, save));
          ({ left } = takeUp({ save, kept: readKept(shelf) }));
          if (!left) shelf.remove(RUN_KEY);
          if (other) changed();
          else {
            // What there was to tell stays, and what both have earned together may be worth a stamp.
            backlog.push(...settle(save));
            storeSave(shelf, save);
            storeMuseum(shelf, museum);
            void speak(wanted(save.settings.lang));
            view.setLook(lookById(save.look));
            ui.applySettings();
            applySettings();
          }
          if (app.querySelector('.screen.title')) ui.words();
        },
      });
      // Not over a slip in which somebody may be writing. The way back from there draws the title again.
      if (mode === 'title' && app.querySelector('.screen.title')) ui.words();
    }, () => undefined);
  applySettings();
  if (autoplay) start();
  requestAnimationFrame(frame);
  // The first picture comes first.
  setTimeout(() => void sound.load(), 1500);

  if (debug) {
    // Hooks for the automated tests. Only present when the page is opened with ?debug.
    Object.assign(window, {
      abyss: {
        get game() {
          return game;
        },
        get mode() {
          return mode;
        },
        view,
        ui,
        sound,
        chart,
        get goal() {
          return goal;
        },
        save,
        museum,
        looks: LOOKS.map((l) => l.id),
        setLook: (id: string) => view.setLook(lookById(id)),
        useAutoplayer: () => {
          auto = new Autoplayer(game);
        },
        /** Runs the simulation ahead without drawing every step, and the tutorial with it. */
        advance: (seconds: number, dt = 1 / 30, draw = true) => {
          for (let t = 0; t < seconds && mode === 'play'; t += dt) {
            step(dt);
            if (!game.insides.room) teach(dt);
          }
          view.strain = 0;
          if (draw) view.render(game, dt);
          ui.inside.update(game, projectCity, projectHall);
        },
        stats: () => ({
          ...view.stats(),
          mode,
          frames,
          cpu,
          worst,
          time: game.time,
          radius: game.hole.r,
          range: game.range,
          x: game.hole.x,
          z: game.hole.z,
          score: game.score,
          hunger: game.hunger,
          day: game.day,
          chunks: game.world.chunks.size,
          pending: game.world.pending,
          strays: game.world.strays.length,
          bodies: game.bodies.count,
          cars: game.traffic.count,
          people: game.people.count,
          instances: view.stage.instances,
          decals: view.stage.decals.count,
          allocated: game.world.allocated,
          spareGrounds: view.stage.spareGrounds,
          quality: view.quality.name,
        }),
      },
    });
  }
  if (!params.has('nosw')) updater.start();
}

launch(boot);
