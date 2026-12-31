import { CLOSING_TIME } from '../sim/rules';
import { difficultyPicker } from './difficulty';
/** Screens and heads-up display, as plain DOM on top of the canvas. */
import type { NoMap } from '../cities/maps';
import type { PlaceName, RealName } from '../cities/names';
import type { Look } from '../looks';
import { EARLY, LANGS, date, distance, holeSize, list, measureIn, number, t, type Key, type Lang, type Plain } from '../lang';
import type { Kept } from '../kept';
import type { Online } from '../online';
import type { Copy } from '../transfer';
import type { Installer, OfflineState } from '../offline';
import type { Fullscreen } from '../fullscreen';
import { countStamps, stampOf, type Grant, type Live } from '../permits';
import { SYSTEMS } from '../measures';
import { MODES, type ModeId } from '../modes';
import type { Save, Settings } from '../save';
import type { LightState } from '../render/quality';
import { ARCH, CATEGORIES, type ArchKey } from '../sim/archetypes';
import { clamp } from '../core/math';
import type { Moment } from '../demo';
import { REACH } from '../input';
import type { StepId } from '../guide';
import { actOf, isOwn, type Act, type Keys } from '../keys';
import type { Hand } from './steps';
import { heading } from '../sim/atlas';
import { CABLE, CABLE_BIG } from '../sim/airlift';
import type { Ending, Game } from '../sim/game';
import { BRANCHES, BUREAU } from '../sim/plan/offices';
import { siteOf } from '../sim/plan/site';
import { FINDS } from '../sim/plan/finds';
import { ZOOM } from '../sim/lens';
import type { Mutation } from '../sim/mutations';
import { byline } from './byline';
import { sourcesBody } from './sources';
import { InsideHud } from './inside';
import { el, icon, marked, onPress, type Child } from './dom';
import { accessLines, keyLines, type Switch } from './access';
import { effectLines } from './effects';
import { Folder, caseSheet } from './folder';
import { Acting } from './acting';
import { GuideSlip, type GuideNote, type Pointer } from './guide';
import { CATEGORY_ICON, ICON } from './icons';
import { Craving } from './craving';
import { Papers } from './edge';
import { Signs } from './heard';
import { lettering } from './lettering';
import { fullDoor, fullLine, homeSlip, installSlip } from './full';
import { installLine } from './install';
import type { Goal } from './map';
import { museumPage, type Keeper } from './museum';
import { Figures, bar, choice as pickOne, fill, reserve, signButton } from './parts';
import { Passing } from './passing';
import { Loud, QUEUE, enqueue, interrupt, reading, same, slipTime, type News, type Rank, type Waiting } from './reading';
import { DOOR, known, tools, turn } from '../tools';
import { BUILD_LABEL, type Found } from '../update';
import { findPage, lookPage, mutationPage, permitPage, recordPage, seal } from './pages';
import { copies, messageSlip, pauseSlip, questionSlip, reportSlip, verdictSlip } from './slips';
import { areaName, clockText, offlineText, type Sounds } from './texts';
import { mapSlip, placeSlip, titlePage, type Seat } from './title';

export interface Actions extends Keeper {
  start(): void;
  /** The run that was left, if there is one, and going on with it. */
  left(): Kept | null;
  goOn(): void;
  /** Whether there was one of which only the score is left, and why. Tells it once. */
  spoilt(): 'city' | 'copy' | null;
  pause(): void;
  resume(): void;
  /** The real city of the run, or the one behind the title. */
  visiting(): RealName | null;
  quit(): void;
  gulp(): void;
  /** Somebody has the hole in sight, after a while without. */
  seen(): void;
  map(): void;
  /** Goes once around the landmark close by. */
  sight(): void;
  /** And back again. */
  sightDone(): void;
  /** Opens the case file and stops the run. */
  department(): void;
  choose(m: Mutation): void;
  /** Takes none of the cards. */
  stay(): void;
  /** Cards for the rest of this run, or none. */
  cards(on: boolean): void;
  /** Deals other cards. */
  reroll(): void;
  /** The Department is closed: is the run complete, or does it go on? */
  settle(done: boolean): void;
  settings(s: Settings): void;
  look(id: string): void;
  /** Where the title leaves room for the hole. */
  seat(at: Seat): void;
  /** The name of a city for the next run: letters as they come, a name that is taken over, or back to the one of the settings. */
  city(name: string, how: 'typing' | 'chosen' | 'kept'): void;
  click(): void;
  back(): void;
  /** A volume was moved. */
  slide(): void;
  /** Switches to the new version now. */
  update(): boolean;
  /** Looks for a new version. */
  check(): Promise<Found>;
  updateReady(): boolean;
  /** Another language was chosen. False if it could not be loaded. */
  language(): Promise<boolean>;
  offline(): OfflineInfo;
  /** The whole screen, where the browser can do that. */
  readonly full: Fullscreen;
  /** The way to install the game, where there is one. */
  readonly installer: Installer;
  /** How far out the camera may stand on this device, see ZOOM. */
  farthest(): number;
  /** How the new graphics are doing. */
  light(): LightState;
  /** Saves the frame times as a file. False if there are none. */
  report(): boolean;
  /** Stamps that were given for older runs, once. */
  backlog(): Grant[];
  /** What the run in progress adds, if there is one. */
  live(): Live | null;
  /** All progress as a text, or as a file. */
  copyOut(): string;
  fileOut(): void;
  /** Null if the text is not such a copy. */
  read(text: string): Copy | null;
  bringIn(by: Copy): void;
  wipe(): void;
  /** Explains everything once more from the next run on. */
  relearn?(): void;
}

export interface OfflineInfo {
  now: OfflineState;
  /** Another attempt makes sense. */
  retry: boolean;
  /** Sounds that could not be loaded. */
  silent: Sounds;
}

export interface OverInfo {
  /** The name of the run. */
  id?: string;
  score: number;
  best: number;
  rank: number;
  time: number;
  radius: number;
  day: number;
  biggest: ArchKey | '';
  meals: number;
  /** People swallowed, and how many of them were inside something. */
  people: number;
  aboard: number;
  downs: number;
  corks: number;
  /** Operation Cork ended it, the crew with the spades, or the player, once the Department was closed. */
  end: Ending | null;
  mode: ModeId;
  city: string;
  epitaph: Key & Plain;
  unlocked: Look[];
  /** Stamps of this run. */
  stamped: Grant[];
}

/** The build, with its day as people write it. */
const versionText = (): string => BUILD_LABEL.replace(/\d{4}-\d\d-\d\d$/, date);

/** The one to show when there is room for a single picture. */
const best = (news: readonly Grant[]): Grant => news.reduce((a, b) => (b.step > a.step ? b : a));

/** All stamps of a run on one line. */
const stampLine = (news: readonly Grant[]): HTMLElement => {
  const all = [...new Set(news.map((g) => t(`permit.${g.permit.id}`)))];
  const top = best(news);
  const some = list(all.slice(0, 3));
  const names = all.length > 3 ? t('permits.run_more', { names: some, n: all.length - 3 }) : some;
  return el('p', 'unlock', seal(top.permit, top.step), el('span', '', t('permits.run', { n: news.reduce((n, g) => n + g.stamps, 0), names })));
};

const grantText = (news: readonly Grant[]): [string, string] => {
  // Two short lines: the hole is not far below.
  if (news.length > 1) return [t('permits.several', { n: news.length }), t('permits.several_note', { name: t(`permit.${best(news).permit.id}`), n: news.length - 1 })];
  const { permit, step } = news[0]!;
  const stamp = stampOf(permit, step);
  return [t(`permit.${permit.id}`), t(stamp === 'plain' ? 'permits.got' : `permits.got_${stamp}`)];
};

const POPS = 12;

interface Slip extends Waiting {
  urgent?: boolean;
  afterOffice?: boolean;
  kind: 'plain' | 'pink' | 'yellow';
}

/** Who it is from: the Department, the city, or nobody in particular. */
const SLIP_ICON: Readonly<Record<Slip['kind'], string>> = { plain: ICON.legend, pink: ICON.letter, yellow: ICON.news };

/** Steps of the tutorial in which something has to be pressed. */
const PRESSED: Partial<Record<StepId, Act>> = { gulp: 'gulp', map: 'map', stamp: 'case' };
/** Milliseconds for which the next bite is also there in words. */
const BITE_NEWS = 5000;
/** Milliseconds before new cards can be picked. */
const FRESH = 500;

/** Seconds until the note about an office comes: the building falls, and the slow motion is over. */
const OFFICE_WAIT = 2.2;

export class Ui {
  /** Writes the labels that never change during a run, in the language of the moment. */
  private readonly labels: (() => void)[] = [];
  private readonly root: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly notices: HTMLElement;
  /** Lets slips leave, and the others move up. */
  private readonly passing: Passing;
  /** One slip at a time goes in here. */
  private readonly slot = el('div', 'slot');
  private readonly score = new Figures('score');
  private readonly size = el('span', 'size');
  private readonly crowdCount = el('b', '', '0');
  private readonly crowd = el('span', 'crowd', icon(CATEGORY_ICON.people), this.crowdCount);
  private readonly folk = el('span', 'folk');
  private folkSum = 0;
  private folkUntil = 0;
  /** Whether the mode of the run has hunger. */
  private hungry = true;
  /** What is the right size next. In words only while it is news. */
  private readonly biteSign = el('span');
  private readonly bite = bar('', 'bite');
  private readonly biteLabel = el('span', 'bite-label');
  private biteUntil = 0;
  private readonly hunger = bar('', 'hunger');
  private readonly diet = el('div', 'diet');
  private readonly plates: HTMLElement[] = [];
  private readonly multiplier = new Figures('multiplier');
  private readonly chain = bar('', 'chain');
  private readonly folder = new Folder();
  /** Operation Cork: bites taken, and how long the budget lasts. */
  private readonly plan = el('div', 'plan');
  private readonly planBites = el('span', 'plan-bites');
  private readonly planTime = el('span');
  /** Only where the operation can end the run: hits so far, and what to do now. */
  private readonly planHits = el('span');
  private readonly planTodo = el('span');
  private readonly planDo = el('strong', 'plan-do', this.planTodo);
  private readonly tug = el('div', 'tug');
  private readonly strain = bar('', 'strain');
  private readonly cable = bar('', 'cable');
  private readonly heave = el('div', 'heave', el('i'), el('i'), el('i'));
  /** Gulps in reserve, and the dish of the day. */
  private readonly spare = el('b', 'spare');
  private readonly today = el('div', 'today');
  private readonly gulpButton: HTMLButtonElement;
  private readonly stick = el('div', 'stick', el('i'));
  private readonly acting = new Acting();
  private readonly arrow = el('div', 'arrow', el('i'));
  /** What shows of a building that can be entered. */
  readonly inside = new InsideHud();
  private readonly chart = el('button', 'round chart', icon(ICON.map));
  private readonly sightLabel = el('span', 'sight-label');
  private readonly sightButton = el('button', 'round sight', icon(ICON.sight), this.sightLabel);
  /** What the camera goes around. Pressing it goes back, like everything else then: it is there for those who need something to press. */
  private readonly tourName = el('button', 'tour-name');
  private readonly course: HTMLButtonElement;
  private readonly courseArrow = icon(ICON.course);
  private readonly courseText = el('span');
  private readonly courseRoom = el('span', '', this.courseText);
  private readonly flag = el('div', 'flag', icon(ICON.flag));
  private bound = false;
  private readonly fresh: HTMLButtonElement;
  private readonly alarm = el('div', 'alarm');
  private readonly alarmText = el('span');
  private readonly alarmCount = el('b');
  private readonly bulletin = el('div', 'office-news');
  private readonly lockText = el('span', '');
  private readonly lock = el('div', 'office-lock', icon(ICON.lock), this.lockText);
  private readonly offices: News[] = [];
  private officeTime = 0;
  private officeWait = 0;
  private readonly warning = el('div', 'office-warning');
  private warningTime = 0;
  private readonly banner = el('div', 'banner');
  private readonly live = el('div', 'sr-only');
  /** What lies on the picture. Signs that point out of it keep clear of these. */
  private readonly papers = new Papers(() => [...this.hud.querySelectorAll('.tally, .plan, .notices > *, .file, .today, .diet.on, .hands > *, .round.pause')]);
  private readonly signs = new Signs(this.papers);
  private readonly craving = new Craving(this.papers);
  private readonly guideSlip = new GuideSlip((at) => this.part(at), this.live);
  private readonly pops: { el: HTMLElement; busy: number }[] = [];
  private popAt = 0;
  private readonly loud = new Loud();
  private lastPop = 0;
  /** Slips waiting for their turn: only one is on screen at a time. */
  private readonly queue: Slip[] = [];
  private slip: (Slip & { el: HTMLElement; age: number }) | null = null;
  private slipClock = 0;
  /** Stamps to be announced, and the slip that does it. */
  private readonly grants: Grant[] = [];
  private readonly grantSlip = el('div', 'grant');
  private grantAge = 0;
  private grantTime = 0;
  /** What the device asks for, when the theme follows it. */
  private readonly dusk = matchMedia('(prefers-color-scheme: dark)');
  /** The same condition as for the small phones in hud.css. */
  private readonly tight = matchMedia('(orientation: portrait) and (max-height: 700px)');
  private shown: Record<string, string> = {};
  /** News for the title screen that nobody has put away yet. A new run ends it as well. */
  private readonly untold: { spoilt: 'city' | 'copy' | null; backlog: number } = { spoilt: null, backlog: 0 };
  /** Focus is only moved for people who use a keyboard. */
  private keyboard = false;
  /** They go from button to button with it. Steering the hole or a key for the pause is not that, and shows no ring. */
  private walking = false;
  /** Called by Escape or the back button of the current screen. */
  private onBack: (() => void) | null = null;
  /** Writes the current screen anew. */
  private page: (() => void) | null = null;
  /** Only in a build with an address for it, see docs/online.md. Declared, so that other builds have no trace of it. */
  declare online?: Online;

  constructor(
    parent: HTMLElement,
    private readonly actions: Actions,
    private readonly save: Save,
  ) {
    this.root = parent;
    const pause = el('button', 'round pause', icon(ICON.pause));
    pause.type = 'button';
    this.name(pause, 'hud.pause');
    onPress(pause, () => this.actions.pause());

    this.gulpButton = el('button', 'round gulp', icon(ICON.gulp), this.say(el('span', 'gulp-label'), 'hud.gulp'), this.spare);
    this.labels.push(() => this.gulpButton.style.setProperty('--letters', String(t('hud.gulp').length)));
    this.spare.hidden = this.today.hidden = true;
    this.gulpButton.type = 'button';
    this.gulpButton.tabIndex = -1;
    this.gulpButton.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.actions.gulp();
    });
    // Keyboard and assistive technology activate buttons without a pointer.
    this.gulpButton.addEventListener('click', (e) => {
      if (e.detail === 0) this.actions.gulp();
    });

    const map = this.chart;
    map.type = 'button';
    this.name(map, 'hud.map');
    this.course = el('button', 'course', this.courseArrow, this.courseRoom);
    this.course.type = 'button';
    this.course.hidden = true;
    for (const b of [map, this.course]) onPress(b, () => this.actions.map());

    this.sightButton.type = 'button';
    this.sightButton.hidden = true;
    onPress(this.sightButton, () => this.actions.sight());
    this.name(this.hunger.el, 'hud.fullness');
    // How long something still lasts is for the eye only: read out, it would never stop.
    for (const b of [this.chain, this.strain, this.cable]) b.el.setAttribute('aria-hidden', 'true');

    const row = el('div', 'plates');
    for (const c of CATEGORIES) {
      const p = el('span', 'plate', icon(CATEGORY_ICON[c]));
      this.labels.push(() => (p.title = t(`food.${c}`)));
      this.plates.push(p);
      row.append(p);
    }
    this.diet.append(this.multiplier.el, row, this.chain.el);

    // Touches go through to the steering, which sorts out the calm taps. This is for everything else.
    this.folder.el.addEventListener('click', () => this.actions.department());
    this.plan.append(this.say(el('strong'), 'hud.cork'), this.planBites, this.planTime, this.planHits, this.planDo);
    this.tug.append(this.say(el('strong'), 'hud.pull'), this.strain.el, this.cable.el);
    // Whatever counts or changes while it is shown has its full size from the start.
    this.labels.push(() => {
      reserve(this.planDo, [t('hud.do_move'), t('hud.do_dodge'), t('hud.do_bite'), t('hud.do_pull')]);
      reserve(this.courseRoom, [distance(290), distance(880), distance(8880)]);
    });
    this.alarm.append(this.alarmText, this.alarmCount);
    this.grantSlip.hidden = true;
    this.notices = el('div', 'notices', this.slot, this.guideSlip.el, this.grantSlip);
    this.passing = new Passing([this.plan, this.alarm, this.slot, this.guideSlip.el, this.grantSlip], () => this.reduced, () => !this.hud.hidden && !this.hud.classList.contains('away'));
    this.guideSlip.passing = this.passing;
    this.live.setAttribute('aria-live', 'polite');
    this.warning.setAttribute('role', 'alert');
    this.bulletin.setAttribute('role', 'status');
    this.lock.setAttribute('role', 'status');

    this.hud = el(
      'div',
      'hud',
      el('div', 'tape'),
      this.heave,
      this.arrow,
      this.folder.eye.ring,
      this.craving.el,
      this.signs.el,
      this.flag,
      el(
        'div',
        'side',
        el('div', 'tally', el('div', 'row head', this.score.el, this.crowd), el('div', 'row fullness', icon(ICON.eat), this.hunger.el), el('div', 'row', this.biteSign, this.bite.el, this.size), this.biteLabel),
        this.plan,
        this.alarm,
        el('div', 'office-stack', this.bulletin, this.lock, this.warning),
        this.notices,
      ),
      pause,
      this.banner,
      el('div', 'bottom', el('div', 'mid', this.diet, this.tug), el('div', 'desk', this.today, this.folder.el), el('div', 'hands', this.sightButton, this.course, map, this.gulpButton)),
    );
    for (let k = 0; k < POPS; k++) {
      const p = el('span', 'pop');
      this.pops.push({ el: p, busy: 0 });
      this.hud.append(p);
    }
    this.hud.append(this.folk, this.inside.el);
    this.fresh = el('button', 'fresh', this.say(el('strong'), 'hud.fresh'), this.say(el('span'), 'hud.fresh_note'));
    this.fresh.type = 'button';
    this.fresh.tabIndex = -1;
    this.fresh.hidden = true;
    this.fresh.addEventListener('click', () => this.actions.update());
    this.hud.append(this.fresh, this.guideSlip.ring, this.acting.el);
    this.crowd.setAttribute('role', 'img');
    this.screen = el('div', 'screen');
    this.tourName.type = 'button';
    this.tourName.hidden = true;
    this.tourName.addEventListener('click', () => this.actions.sightDone());
    this.root.append(this.stick, this.hud, this.tourName, this.screen, this.live);
    this.hud.hidden = true;
    this.words();
    this.applySettings();
    this.dusk.addEventListener('change', () => this.applySettings());
    window.addEventListener('keydown', (e) => this.typed(e), true);
    window.addEventListener('keydown', (e) => {
      // The key that pressed a button may still be down when the next one has the focus.
      if (e.repeat && e.key === 'Enter' && e.target instanceof Element && e.target.closest('button, summary')) e.preventDefault();
    }, true);
    window.addEventListener('pointerdown', () => (this.keyboard = this.walking = false), true);
    window.addEventListener('keydown', (e) => this.keys(e));
  }

  /** A label that stays the same during a run. */
  private say<E extends HTMLElement>(node: E, key: Plain): E {
    this.labels.push(() => (node.textContent = t(key)));
    return node;
  }

  /** The same for a name that is only read out. */
  private name(node: HTMLElement, key: Plain): void {
    this.labels.push(() => node.setAttribute('aria-label', t(key)));
  }

  /** Writes everything again: the language has changed. The open page stays where it was. */
  words(): void {
    for (const write of this.labels) write();
    // What is only written when it changes has to be written too.
    this.shown = {};
    this.folder.words();
    this.hush(true);
    this.grantAge = this.grantTime;
    if (!this.page) return;
    const controls = (): HTMLElement[] => [...this.screen.querySelectorAll<HTMLElement>('button, input, select, textarea, summary, a[href]')];
    const { scrollTop } = this.screen;
    const open = this.screen.querySelector('details')?.open ?? false;
    const at = controls().indexOf(document.activeElement as HTMLElement);
    this.page();
    const news = this.screen.querySelector('details');
    if (news) news.open = open;
    this.screen.scrollTop = scrollTop;
    controls()[at]?.focus({ preventScroll: true });
  }

  applySettings(): void {
    measureIn(this.save.settings.units);
    // Up to a quarter everything grows. Beyond that only the texts do, or nothing would fit beside them.
    const { text } = this.save.settings;
    document.documentElement.classList.toggle('big-text', text > 1);
    document.documentElement.classList.toggle('huge-text', text > 1.25);
    document.documentElement.style.setProperty('--grow', String(Math.max(1, text / 1.25)));
    document.documentElement.classList.toggle('calm', this.reduced);
    document.documentElement.classList.toggle('contrast', this.stark);
    document.documentElement.classList.toggle('dark', this.dark);
    // The bar of the browser has the colour of the page that index.html begins with.
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue(this.dark ? '--ground' : '--day-ledger').trim());
    document.documentElement.classList.toggle('left-hand', this.save.settings.leftHand);
  }

  /** Whether a page that makes pictures of its own lies over all of the city. */
  get hides(): boolean {
    return this.screen.classList.contains('museum-page');
  }

  /** What lies over the city. */
  get layer(): Element {
    return this.screen;
  }

  /** Dark papers, by the setting or the device. */
  get dark(): boolean {
    const c = this.save.settings.theme;
    return c === 'dark' || (c === 'auto' && this.dusk.matches);
  }

  /** More contrast, by the setting or the device. */
  get stark(): boolean {
    const c = this.save.settings.contrast;
    return c === 'more' || (c === 'auto' && matchMedia('(prefers-contrast: more)').matches);
  }

  get reduced(): boolean {
    const m = this.save.settings.motion;
    return m === 'reduced' || (m === 'auto' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  // Heads-up display

  private set(node: HTMLElement, key: string, value: string): void {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    node.textContent = value;
  }

  private style(node: HTMLElement, key: string, prop: string, value: string): void {
    if (this.shown[key] === value) return;
    this.shown[key] = value;
    node.style.setProperty(prop, value);
  }

  update(g: Game, stick: { active: boolean; ox: number; oy: number; x: number; y: number }, project: (x: number, z: number, out: { x: number; y: number }, up?: number) => boolean): void {
    const now = performance.now();
    this.score.set(number(g.score));
    this.set(this.size, 'size', holeSize(g.hole.r));
    const people = g.counts.people;
    if (this.shown['crowd'] !== number(people)) {
      this.set(this.crowdCount, 'crowd', number(people));
      this.crowd.setAttribute('aria-label', t('hud.swallowed', { n: people }));
      this.crowd.classList.remove('go');
      if (people > 0) {
        void this.crowd.offsetWidth;
        this.crowd.classList.add('go');
      }
    }
    this.hunger.set(g.hunger / 100);
    this.hunger.el.classList.toggle('low', g.hunger < 25);
    if (this.hungry !== g.rules.hunger) {
      this.hungry = g.rules.hunger;
      this.hud.classList.toggle('no-hunger', !this.hungry);
    }
    const next = g.nextBite;
    this.bite.el.hidden = this.biteSign.hidden = !next;
    if (next) {
      const text = t('hud.bite', { what: t(`many.${next.key}`) });
      if (this.shown['bite'] !== text) {
        this.set(this.biteLabel, 'bite', text);
        this.biteSign.replaceChildren(icon(CATEGORY_ICON[ARCH[next.key].cat]));
        this.bite.el.setAttribute('aria-label', text);
        this.biteUntil = now + BITE_NEWS;
      }
      this.bite.set(next.progress);
    }
    // A step of the tutorial needs the room on a small screen, and the panel of an operation is not to be pushed down.
    const old = !next || now > this.biteUntil || this.guideSlip.note !== null || g.crews.air.siege.phase === 'on';
    if (this.biteLabel.hidden !== old) this.passing.change(() => (this.biteLabel.hidden = old));
    const chain = g.chain;
    const on = chain.count > 1;
    this.diet.classList.toggle('on', on);
    if (on) {
      this.multiplier.set(`x${chain.multiplier}`);
      this.chain.set(chain.timer / chain.span);
    }
    CATEGORIES.forEach((c, i) => this.plates[i]!.classList.toggle('full', chain.has(c)));
    if (this.folder.eye.update(g, now / 1000, project)) this.actions.seen();
    this.folder.update(g);
    const ready = g.gulpWait <= 0;
    this.gulpButton.classList.toggle('ready', ready);
    this.style(this.gulpButton, 'gulp', '--wait', (g.gulpWait / g.gulpCooldown).toFixed(2));

    const { spare, dish } = g.organs;
    if (this.shown['spare'] !== String(spare)) {
      this.set(this.spare, 'spare', String(spare));
      this.spare.hidden = spare === 0;
      this.gulpButton.setAttribute('aria-label', spare > 0 ? t('hud.gulp_spare', { n: spare }) : t('hud.gulp'));
    }
    if (this.shown['dish'] !== String(dish)) {
      this.shown['dish'] = String(dish);
      this.today.hidden = dish === null;
      if (dish) this.today.replaceChildren(icon(CATEGORY_ICON[dish]), el('span', '', t(`food.${dish}_today`)));
    }

    const closing = g.hunger <= 0 && !g.over;
    // The same panel counts down a sale, smaller and in a calmer colour.
    const sale = !closing && !g.over && g.shopping.sale > 0;
    const shown = closing || sale;
    if (this.alarm.classList.contains('on') !== shown || (shown && this.alarm.classList.contains('sale') !== sale)) {
      this.passing.change(() => {
        // What leaves keeps its colour.
        if (!shown) this.passing.leave(this.alarm);
        this.alarm.classList.toggle('on', shown);
        this.alarm.classList.toggle('sale', sale);
      });
    }
    // News only ages while it can be read. Time spent paused shows up as one long gap.
    const passed = this.hud.classList.contains('away') ? 0 : Math.min(0.25, (now - this.slipClock) / 1000);
    this.officeUpdate(g, passed);
    if (!this.offices.length && this.loud.news && !this.loud.pass(passed)) this.lower();
    const quiet = this.offices.length > 0 || closing || this.loud.news !== null;
    this.notices.classList.toggle('quiet', quiet);
    if (this.slip && !quiet) this.slip.age += passed;
    // Where there is only room for one slip above the hole, new stamps wait for the news, and a step
    // of the tutorial for the stamps, unless it is about them.
    const single = this.tight.matches && this.save.settings.text > 1;
    // They also wait until an operation is over: there is no room for them below its panel.
    const held = g.crews.air.siege.phase === 'on';
    const wait = held || (single && this.slip !== null);
    if (this.grantSlip.classList.contains('waits') !== wait) {
      this.passing.change(() => {
        if (wait) this.passing.leave(this.grantSlip);
        else this.passing.enter(this.grantSlip);
        this.grantSlip.classList.toggle('waits', wait);
      });
    }
    if (!quiet && !wait) this.grantAge += passed;
    this.slipClock = now;
    this.turnSlip();
    if (!held && !this.offices.length) this.turnGrant();
    const stamped = single && !held && !this.grantSlip.hidden && this.guideSlip.note?.at !== 'permit';
    this.guideSlip.update(now, quiet || this.slip !== null || stamped);
    if (closing) {
      this.set(this.alarmText, 'alarm', t('hud.closing'));
      this.set(this.alarmCount, 'alarmN', String(Math.max(0, Math.ceil(g.closing * (g.tuning.seconds / CLOSING_TIME)))));
    } else if (sale) {
      this.set(this.alarmText, 'alarm', t('hud.sale'));
      this.set(this.alarmCount, 'alarmN', String(Math.ceil(g.shopping.sale)));
    }

    this.siege(g, project);

    // Moved by nobody, it shows how it is done.
    const idle = !stick.active;
    if (idle) stick = this.acting.stick;
    this.stick.classList.toggle('shown', idle);
    this.stick.classList.toggle('on', stick.active);
    this.stick.style.opacity = idle && stick.active ? this.acting.here.toFixed(3) : '';
    if (stick.active) {
      this.stick.style.transform = `translate(${stick.ox}px, ${stick.oy}px)`;
      (this.stick.firstChild as HTMLElement).style.transform = `translate(${stick.x - stick.ox}px, ${stick.y - stick.oy}px)`;
    }

    // What is going on comes first, then the way to the next meal.
    const { town } = g.larder;
    const b = g.beacon.active ? g.beacon : town;
    const meal = b !== null && b === town;
    let pointing = false;
    if (b) {
      const p = this.spot;
      const ahead = project(b.x, b.z, p);
      const w = this.root.clientWidth;
      const h = this.root.clientHeight;
      const inside = ahead && p.x > 40 && p.x < w - 40 && p.y > 90 && p.y < h - 60;
      if (!inside) {
        pointing = true;
        const a = Math.atan2(b.z - g.hole.z, b.x - g.hole.x);
        // The right hand side belongs to the buttons.
        const rx = w / 2 - 44 - 64 * clamp(Math.cos(a) * 2, 0, 1);
        const ry = h / 2 - 120;
        const k = 1 / Math.max(Math.abs(Math.cos(a)) / rx, Math.abs(Math.sin(a)) / ry);
        this.arrow.style.transform = `translate(${w / 2 + Math.cos(a) * k}px, ${h / 2 + Math.sin(a) * k}px) rotate(${a}rad)`;
      }
    }
    this.signs.update(g, now, this.save.settings.signs, this.stark, this.root.clientWidth, this.root.clientHeight, project);
    this.craving.update(g, now, this.root.clientWidth, this.root.clientHeight, project);
    this.arrow.classList.toggle('on', pointing);
    this.arrow.classList.toggle('meal', pointing && meal);
    const lost = String(town !== null);
    if (this.shown['meal'] !== lost) {
      this.shown['meal'] = lost;
      if (town) {
        const [dx, dz] = [town.x - g.hole.x, town.z - g.hole.z];
        this.live.textContent = t('hud.town', { way: t(`way.${heading(dx, dz)}`, { distance: distance(Math.hypot(dx, dz)) }) });
      }
    }
  }

  /** Progress of the operation, and which way to pull while the cable is taut. */
  private siege(g: Game, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
    const { air, lid } = g.crews;
    const { siege } = air;
    const on = siege.phase === 'on';
    const plan = on ? (siege.limit > 0 ? 'decisive' : 'on') : '';
    if (this.shown['plan'] !== plan) {
      this.shown['plan'] = plan;
      this.passing.change(() => {
        if (!on) this.passing.leave(this.plan);
        this.hud.classList.toggle('besieged', on);
        this.hud.classList.toggle('decisive', plan === 'decisive');
      });
    }
    if (on) {
      const key = `${siege.bites}/${siege.need}`;
      if (this.shown['bites'] !== key) {
        this.shown['bites'] = key;
        this.planBites.replaceChildren(...Array.from({ length: siege.need }, (_, k) => el('i', k < siege.bites ? 'bitten' : '')));
      }
      const time = clockText(Math.max(0, Math.ceil(siege.t * g.tuning.force)));
      if (this.shown['budget'] !== time) {
        this.shown['budget'] = time;
        this.planTime.replaceChildren(...marked(t('hud.budget', { time })).filter((c) => c !== null));
      }
      const { hits, limit } = siege;
      const hit = limit > 0 ? t('hud.corked', { n: hits, all: limit }) : '';
      if (this.shown['corked'] !== hit) {
        this.shown['corked'] = hit;
        this.planHits.replaceChildren(...marked(hit).filter((c) => c !== null));
        this.planHits.classList.toggle('last', limit > 0 && hits >= limit - 1);
      }
      const todo = limit > 0 ? t(`hud.do_${air.todo}`) : '';
      if (this.shown['todo'] !== todo) {
        const first = !this.shown['todo'];
        this.planTodo.textContent = this.shown['todo'] = todo;
        if (!first && todo) this.planTodo.animate({ opacity: [0, 1] }, 160);
      }
    }
    const tug = lid.phase === 'tug';
    this.tug.classList.toggle('on', tug);
    this.heave.classList.toggle('on', tug);
    // The chain goes on counting while the drawn keys are in its place.
    this.diet.classList.toggle('aside', tug || this.acting.low);
    if (!tug) return;
    this.strain.set(air.strain);
    this.cable.set(lid.t / (lid.big ? CABLE_BIG : CABLE));
    // Arrows on the street, on the side away from the helicopter.
    const h = g.hole;
    const a = Number.isNaN(air.pullFrom) ? 0 : air.pullFrom + Math.PI;
    const p = this.spot;
    project(h.x + Math.cos(a) * h.r * 1.5, h.z + Math.sin(a) * h.r * 1.5, p);
    const { x, y } = p;
    project(h.x + Math.cos(a) * h.r * 2.5, h.z + Math.sin(a) * h.r * 2.5, p);
    this.heave.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(p.y - y, p.x - x).toFixed(3)}rad)`;
  }

  /** Is this point on the folder of the Department? */
  onStamps(x: number, y: number): boolean {
    const b = this.folder.el.getBoundingClientRect();
    return x >= b.left && x <= b.right && y >= b.top && y <= b.bottom;
  }

  private readonly spot = { x: 0, y: 0 };

  /** When the last large gain was written, and how far down. */
  private burst = { at: -Infinity, row: 0 };

  /** Floating points over something that was just swallowed, with a closed eye if nobody will report it. */
  pop(x: number, y: number, text: string, big: boolean, unseen = false): void {
    const now = performance.now();
    const p = this.pops[this.popAt++ % POPS]!;
    if (!big && (now < p.busy || now - this.lastPop < 170)) return;
    this.lastPop = now;
    p.busy = now + 500;
    p.el.replaceChildren(text, ...(unseen ? [icon(ICON.unseen)] : []));
    p.el.className = big ? 'pop big' : 'pop';
    p.el.style.left = `${x}px`;
    // Whatever goes down right after something large is written below it: that one is already on its way up.
    const row = big && now - this.burst.at < 500 ? (this.burst.row + 1) % 4 : 0;
    if (big) this.burst = { at: now, row };
    p.el.style.top = `${y + (row > 0 ? row * p.el.offsetHeight : 0)}px`;
    // Restart the animation.
    void p.el.offsetWidth;
    p.el.classList.add('go');
  }

  /** A sticker that counts the people of the last moment, however large the hole is. */
  people(x: number, y: number, n: number): void {
    const now = performance.now();
    this.folkSum = now < this.folkUntil ? this.folkSum + n : n;
    this.folkUntil = now + 700;
    const f = this.folk;
    f.textContent = t('hud.people', { n: this.folkSum });
    f.style.left = `${x}px`;
    f.style.top = `${y}px`;
    f.classList.remove('go');
    void f.offsetWidth;
    f.classList.add('go');
  }

  /** Paper slip from the Department or the city. Urgent ones jump the queue. */
  notice(title: string, note: string, kind: Slip['kind'] = 'plain', urgent = false): void {
    const next: Slip = { title, note, kind, urgent };
    if (this.officeBusy) return urgent ? this.warn(next) : this.defer(next);
    if (!urgent) return this.wait(next);
    // Slips cannot be seen while there is large lettering, so that has to go as well.
    const cut = this.loud.cut();
    this.lower();
    const { slip } = this;
    // It is there already, and can be seen now.
    if (slip && same(slip, next)) return this.keep(cut);
    interrupt(this.queue, next, slip && slip.age < reading(slip) ? slip : null, cut && { ...cut, kind: 'yellow', kept: true });
    this.passing.change(() => {
      this.dropSlip();
      this.nextSlip();
    });
  }

  destroyed(title: string, note: string): void {
    this.offices.push({ title, note });
    // The building has to be seen going down before anything is written over it.
    if (this.offices.length === 1) this.officeWait = OFFICE_WAIT;
    if (this.offices.length === 1) this.showOffice();
  }

  private warn(news: News): void {
    this.warningTime = /^\d+$/.test(news.title) ? 1 : reading(news);
    this.warning.textContent = news.note ? t('hud.said', { title: news.title, note: news.note }) : news.title;
  }

  private showOffice(): void {
    this.officeTime = 5;
    for (const slip of this.queue) slip.afterOffice = true;
    if (this.slip) this.slip.afterOffice = true;
    if (this.slip?.urgent) {
      this.warn(this.slip);
      this.passing.change(() => this.dropSlip());
    }
    if (this.loud.live) {
      this.warn(this.loud.live);
      this.loud.cut();
      this.lower();
    }
    this.banner.hidden = true;
    this.notices.classList.add('quiet');
    if (this.officeWait <= 0) this.writeOffice();
  }

  private writeOffice(): void {
    const { title, note } = this.offices[0]!;
    this.bulletin.replaceChildren(el('strong', '', t('news.destroyed')), el('b', '', title), el('span', '', note));
  }

  private officeUpdate(g: Game, passed: number): void {
    if (this.warningTime > 0 && (this.warningTime -= passed) <= 0) this.warning.replaceChildren();
    if (this.offices.length && this.officeWait > 0) {
      if ((this.officeWait -= passed) <= 0) this.writeOffice();
    } else if (this.offices.length && (this.officeTime -= passed) <= 0) {
      this.offices.shift();
      if (this.offices.length) this.showOffice();
      else {
        this.bulletin.replaceChildren();
        this.banner.hidden = false;
      }
    }
    if (this.offices.length || !g.department.locked) {
      this.lock.hidden = true;
      return;
    }
    for (const q of g.world.offices.values()) {
      if (q.branch) continue;
      const [x, z] = siteOf(q, 0, BUREAU.deep / 2);
      if (Math.hypot(g.hole.x - x, g.hole.z - z) < 55 + g.hole.r) {
        this.lock.hidden = false;
        this.set(this.lockText, 'locked', t('map.locked', { n: BRANCHES.length - g.department.offices }));
        return;
      }
      break;
    }
    this.lock.hidden = true;
  }

  /** Keep interruptions separate until the last waiting slip has been read. */
  private get officeBusy(): boolean {
    return this.offices.length > 0 || !!this.slip?.afterOffice || this.queue.some((s) => s.afterOffice);
  }

  private defer(next: Slip): void {
    if ((this.slip && same(this.slip, next)) || this.queue.some((s) => same(s, next))) return;
    if (this.queue.length < QUEUE) {
      this.queue.push({ ...next, afterOffice: true });
      return;
    }
    // When both places are taken, print the extra line on the last slip.
    const last = this.queue[QUEUE - 1]!;
    const line = next.note ? t('hud.said', { title: next.title, note: next.note }) : next.title;
    last.note = last.note ? `${last.note} · ${line}` : line;
  }

  private wait(next: Slip): void {
    if ((this.slip && same(this.slip, next)) || this.queue.some((q) => same(q, next))) return;
    enqueue(this.queue, next);
    this.turnSlip();
  }

  /**
   * Takes away whatever is being said on slips: the situation has changed. What was in large letters before stays,
   * as it tells what has happened. With `all` that goes too, and the large lettering, for a step of the tutorial that has to be seen now.
   */
  hush(all = false): void {
    if (this.officeBusy) return;
    this.queue.splice(0, this.queue.length, ...(all ? [] : this.queue.filter((q) => q.kept)));
    if (all || !this.slip?.kept) this.passing.change(() => this.dropSlip());
    if (!all) return;
    this.loud.cut();
    this.lower();
  }

  /** What could not be read in large letters goes on as a slip. */
  private keep(news: News | null): void {
    if (news) this.wait({ ...news, kind: 'yellow', kept: true });
  }

  /** Lets the large lettering leave. */
  private lower(): void {
    this.banner.classList.replace('go', 'going');
  }

  private dropSlip(): void {
    if (!this.slip) return;
    this.passing.leave(this.slip.el);
    this.slip.el.remove();
    this.slip = null;
  }

  /** Replaces the slip on screen when its time is up. */
  private turnSlip(): void {
    if (this.offices.length) return;
    const waiting = this.queue.length;
    if (this.slip ? this.slip.age < slipTime(this.slip, waiting > 0) : !waiting) return;
    this.passing.change(() => {
      this.dropSlip();
      this.nextSlip();
    });
  }

  private nextSlip(): void {
    const q = this.queue.shift();
    if (!q) return;
    const e = el('div', `notice ${q.kind}`, icon(SLIP_ICON[q.kind]), el('div', '', el('strong', '', q.title), el('span', '', q.note)));
    this.passing.enter(e);
    this.slot.replaceChildren(e);
    this.slip = { ...q, el: e, age: 0 };
    this.live.textContent = t('hud.said', { title: q.title, note: q.note });
  }

  /** A step of the tutorial, until it is called with null. In another language it has to be called again. */
  guide(note: GuideNote | null, skip: () => void = () => undefined): void {
    if (this.guideSlip.show(note, skip)) this.seatGuide();
  }

  /** Where the hole, the threat or the place of the step is on the screen, or null. */
  guideAt(x: number | null, y = 0, r = 0): void {
    this.guideSlip.at(x, y, r);
  }

  /** Somebody shows how to steer. Every frame, and null when nobody does. */
  act(m: Moment | null, by: Hand, input: { by: Hand; keys: Keys; reach: number; holds(code: string): boolean }): void {
    const { clientWidth: width, clientHeight: height } = this.root;
    const id = this.guideSlip.note?.scene;
    const press = id && PRESSED[id];
    // A step about a button points at the real one.
    const button = press && !m && this.guideSeen ? this.guideSlip.middle : null;
    if (press && button) return this.acting.press(performance.now(), input.by, press, input.keys, input.holds, button, this.reduced);
    this.acting.show(m, by, input.keys, input.holds, { width, height, reach: REACH * input.reach, left: this.save.settings.leftHand });
    this.guideSlip.way(m && (m.x !== 0 || m.z !== 0) ? Math.atan2(m.z, m.x) : null);
  }

  /** False while news or something urgent is in the place of the step. */
  get guideSeen(): boolean {
    return this.guideSlip.note !== null && !this.guideSlip.el.hidden;
  }

  /** The play view is hidden behind the cards, so a step about them goes on their page. */
  private seatGuide(): void {
    const { el: slip, note } = this.guideSlip;
    const head = note?.at === 'cards' ? this.screen.querySelector('.mutate-head') : null;
    if (head) {
      head.after(slip);
      slip.hidden = false;
    } else this.slot.after(slip);
  }

  /** The part of the play view that a step of the tutorial is about. */
  private part(at: Pointer): HTMLElement | null {
    if (at === 'fullness') return this.hungry ? this.hunger.el : null;
    if (at === 'level') return this.bite.el.hidden ? null : this.bite.el;
    if (at === 'gulp') return this.gulpButton;
    if (at === 'map') return this.chart;
    if (at === 'chain') return this.diet.classList.contains('on') && !this.diet.classList.contains('aside') ? this.diet : null;
    if (at === 'stamps') return this.folder.el;
    if (at === 'permit') return this.grantSlip.hidden ? null : this.grantSlip;
    return null;
  }

  /** New stamps. Those that come close together share one slip. */
  grant(news: readonly Grant[]): void {
    this.grants.push(...news);
  }

  private turnGrant(): void {
    const s = this.grantSlip;
    if (s.hidden ? this.grants.length === 0 : this.grantAge < this.grantTime) return;
    this.passing.change(() => {
      this.passing.leave(s);
      s.hidden = true;
      if (this.grants.length > 0) this.nextGrant();
    });
  }

  private nextGrant(): void {
    const s = this.grantSlip;
    const news = this.grants.splice(0);
    const [title, note] = grantText(news);
    const top = best(news);
    s.replaceChildren(seal(top.permit, top.step), el('div', '', el('strong', '', title), el('span', '', note)));
    this.passing.enter(s);
    s.hidden = false;
    this.grantAge = 0;
    this.grantTime = slipTime({ title, note }, false);
    this.live.textContent = t('hud.said', { title, note });
  }

  /**
   * Large lettering in the middle of the screen, for as long as it takes to read. If somebody may still be reading
   * the last one, only one of them has the place, and the other goes on as a slip, see reading.ts.
   */
  shout(title: string, note = '', rank: Rank = 'news'): void {
    if (this.officeBusy) {
      if (rank !== 'news') return this.warn({ title, note });
      return this.defer({ title, note, kind: 'yellow', kept: true });
    }
    const news = { title, note };
    this.keep(this.loud.say(news, rank));
    if (this.loud.news !== news) return;
    this.banner.replaceChildren(lettering(title, { weight: 1.5 }), el('span', '', note));
    this.banner.classList.remove('go', 'going');
    void this.banner.offsetWidth;
    this.banner.classList.add('go');
  }

  /** Where the chosen destination lies: an arrow with the distance, and a flag once it is in sight. The camera is `turned` so far. */
  heading(goal: Goal | null, from: { x: number; z: number }, project: (x: number, z: number, out: { x: number; y: number }) => boolean, seed: number, turned: number): void {
    const on = goal !== null;
    if (on !== this.bound) {
      this.bound = on;
      this.course.hidden = !on;
      this.flag.classList.remove('on');
    }
    if (!goal) return;
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const text = distance(Math.hypot(dx, dz));
    if (this.shown['course'] !== text) {
      this.set(this.courseText, 'course', text);
      this.course.setAttribute('aria-label', t('hud.course', { place: areaName(goal.area, seed), way: t(`way.${heading(dx, dz)}`, { distance: text }) }));
    }
    this.style(this.courseArrow, 'courseArrow', 'transform', `rotate(${(Math.atan2(dz, dx) + turned).toFixed(2)}rad)`);
    const p = this.spot;
    const seen = project(goal.x, goal.z, p) && p.x > 0 && p.y > 0 && p.x < this.root.clientWidth && p.y < this.root.clientHeight;
    this.flag.classList.toggle('on', seen);
    if (seen) this.flag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
  }

  /** Shows the button for the building that is near, or takes it away. `loud`: it stands out, with the name beside it. */
  sight(name: string | null, loud = false): void {
    const { sightButton: b } = this;
    b.classList.toggle('loud', loud);
    if (b.hidden === (name === null) && (name === null || this.shown['sight'] === name)) return;
    // Whoever has just pressed it must not lose their place on the page.
    if (name === null && document.activeElement === b) b.blur();
    b.hidden = name === null;
    if (name === null) return;
    this.shown['sight'] = name;
    this.sightLabel.textContent = name;
    b.setAttribute('aria-label', t('hud.sight', { building: name }));
  }

  /** The name of what the camera goes around, or null when it is back. */
  touring(name: string | null): void {
    this.tourName.hidden = name === null;
    this.tourName.textContent = name ?? '';
    this.cover(name !== null);
    if (name === null) return;
    this.tourName.setAttribute('aria-label', t('hud.sight_said', { building: name }));
    this.tourName.focus({ preventScroll: true });
  }

  /** Hides everything that belongs to the run while something else covers the screen. */
  cover(on: boolean): void {
    this.hud.classList.toggle('away', on);
    if (on) this.stick.classList.remove('on');
  }

  get usesKeyboard(): boolean {
    return this.keyboard;
  }

  /** A small slip under the pause button. It goes away by itself, the pause menu keeps the offer. */
  offerUpdate(): void {
    this.fresh.hidden = false;
    this.live.textContent = t('hud.fresh_said');
    setTimeout(() => {
      // It stands at the right edge.
      this.passing.leave(this.fresh, 1);
      this.fresh.hidden = true;
    }, 9000);
  }

  /** The news was about progress that has gone, or a run has begun. */
  forgetNews(): void {
    Object.assign(this.untold, { spoilt: null, backlog: 0 });
  }

  /**
   * Draws the play view for a moment behind the title, almost without colour. The browser makes what
   * it needs for it then, and not in the first pictures of a run.
   */
  warm(): void {
    if (!this.hud.hidden) return;
    const { hud } = this;
    hud.classList.add('warm');
    // Nobody is to reach or hear it yet, also where a browser does not know `inert`.
    hud.inert = true;
    hud.setAttribute('aria-hidden', 'true');
    hud.hidden = false;
    let left = 3;
    const next = (): void => {
      // A run may have begun meanwhile.
      if (!hud.classList.contains('warm')) return;
      if (left-- > 0) return void requestAnimationFrame(next);
      this.cool();
      hud.hidden = true;
    };
    requestAnimationFrame(next);
  }

  private cool(): void {
    this.hud.classList.remove('warm');
    this.hud.inert = false;
    this.hud.removeAttribute('aria-hidden');
  }

  showHud(on: boolean): void {
    this.cool();
    this.passing.clear();
    // The last run may have ended with these, and the next one must not see them leave.
    this.alarm.classList.remove('on');
    this.hud.classList.remove('besieged', 'decisive');
    this.shown['plan'] = '';
    this.hud.hidden = !on;
    if (on) this.forgetNews();
    else this.stick.classList.remove('on');
    // Every run says its first bite in words, also when it is the one the last run ended with.
    delete this.shown['bite'];
    this.slot.replaceChildren();
    this.queue.length = 0;
    this.slip = null;
    this.grants.length = 0;
    this.grantSlip.hidden = true;
    this.guide(null);
    this.loud.cut();
    this.bulletin.replaceChildren();
    this.lock.hidden = true;
    this.banner.hidden = false;
    this.warning.replaceChildren();
    this.warningTime = 0;
    this.offices.length = 0;
    this.banner.classList.remove('go', 'going');
    this.folk.classList.remove('go');
  }

  // Screens

  private open(cls: string, back: (() => void) | null, ...kids: Child[]): void {
    this.screen.className = `screen on ${cls}`;
    // What lies behind a page is not to be reached with keys or read out.
    this.hud.inert = true;
    this.hud.classList.toggle('away', cls === 'mutate' || cls.includes('casefile'));
    this.screen.replaceChildren(...kids.filter((k): k is Node | string => k !== null));
    this.onBack = back;
    this.screen.scrollTop = 0;
    const first = this.screen.querySelector<HTMLElement>('[data-focus]') ?? this.screen.querySelector<HTMLElement>('button');
    if (this.keyboard) first?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
    // Who only steers has the focus as well, for Enter and for screen readers. The ring shows once a key moves it, see typed().
    this.screen.classList.toggle('still', !this.walking);
  }

  close(): void {
    this.hud.classList.remove('away');
    this.hud.inert = false;
    this.screen.className = 'screen';
    this.screen.replaceChildren();
    // It may have been on the page with the cards.
    this.slot.after(this.guideSlip.el);
    this.onBack = this.page = null;
  }

  get busy(): boolean {
    return this.screen.classList.contains('on');
  }

  /** What a button does, with its click. */
  private tap(run: () => void): () => void {
    return () => {
      this.actions.click();
      run();
    };
  }

  private button(label: string, cls: string, run: () => void, focus = false): HTMLButtonElement {
    const b = el('button', cls, label);
    b.type = 'button';
    if (focus) b.dataset['focus'] = '';
    b.addEventListener('click', () => {
      this.actions.click();
      run();
    });
    return b;
  }

  title(): void {
    this.page = () => this.title();
    const back = (): void => this.title();
    titlePage({
      ...this.actions,
      save: this.save,
      open: (cls, back, ...kids) => {
        // A page of its own is drawn again by itself, when the language changes.
        if (cls !== 'title') this.page = back;
        this.open(cls, back, ...kids);
      },
      drawer: (which, from = back) => {
        if (which === 'permits') this.permits(back);
        else if (which === 'settings') this.settings(back);
        else if (which === 'mutations') this.collection(from);
        else if (which === 'looks') this.looks();
        else if (which === 'museum') this.museum(back);
        else this.records();
      },
      title: back,
      installHow: () => this.howToInstall(back),
      progress: () => this.progress(back),
      spoilt: () => (this.untold.spoilt ??= this.actions.spoilt()),
      backlog: () => (this.untold.backlog += this.actions.backlog().reduce((n, g) => n + g.stamps, 0)),
      told: (which) => {
        if (which === 'spoilt') this.untold.spoilt = null;
        else this.untold.backlog = 0;
      },
    });
    if (__ONLINE__)
      this.online?.entry(this.screen, {
        open: (again, name, out, ...kids) => {
          this.page = again;
          this.open('sheet account-page', out ?? back, this.header(name, out ?? back), ...kids);
        },
        ask: (...given) => this.ask(...given),
        tap: (run) => this.tap(run),
      });
  }

  /** The papers dim with the city, and the step back is a small one, or they would flicker at dusk. */
  dim(night: number): void {
    const { classList } = document.documentElement;
    classList.toggle('night', night > (classList.contains('night') ? 0.45 : 0.55));
  }

  /** A switch for one of the yes or no settings. */
  private toggle(key: Switch, changed: () => void): HTMLInputElement {
    const s = this.save.settings;
    const i = el('input', 'switch');
    i.type = 'checkbox';
    i.setAttribute('role', 'switch');
    i.checked = s[key];
    i.addEventListener('change', () => {
      s[key] = i.checked;
      changed();
    });
    return i;
  }

  private header(text: string, back: () => void, count: HTMLElement | null = null): HTMLElement {
    const b = el('button', 'round back', icon(ICON.back));
    b.type = 'button';
    b.setAttribute('aria-label', t('page.back'));
    b.addEventListener('click', () => {
      this.actions.back();
      back();
    });
    return el('header', '', b, el('h2', '', lettering(text)), count);
  }

  /** One of the files: see pages.ts for what is in it. */
  private openFile(name: 'permits' | 'mutations' | 'finds' | 'looks' | 'records', back: () => void, page: { count?: HTMLElement; body: HTMLElement[] }): void {
    this.open(`sheet binder ${name}-page`, back, this.header(t(`page.${name}`), back, page.count), ...page.body);
  }

  private looks(): void {
    this.page = () => this.looks();
    const page = lookPage(this.save, (id) => {
      this.actions.click();
      this.actions.look(id);
      const { scrollTop } = this.screen;
      this.looks();
      this.screen.scrollTop = scrollTop;
      this.screen.querySelector<HTMLElement>('.look.on')?.focus({ preventScroll: true });
    });
    this.openFile('looks', () => this.title(), page);
  }

  private permits(back: () => void): void {
    this.page = () => this.permits(back);
    this.openFile('permits', back, permitPage(this.save, this.actions.live()));
  }

  private collection(back: () => void): void {
    this.page = () => this.collection(back);
    this.openFile('mutations', back, mutationPage(this.save));
  }

  private places(): void {
    this.page = () => this.places();
    this.openFile('finds', () => this.records(), findPage(this.save));
  }

  private museum(back: () => void): void {
    this.page = () => this.museum(back);
    // It has several pages: how one gets from one to the other is up to the museum.
    museumPage(this.actions, back, (title, leave, count, beside, ...body) =>
      this.open('sheet museum-page', leave, el('div', 'finding', this.header(title, leave, count), ...beside), ...body),
    );
  }

  private records(): void {
    this.page = () => this.records();
    const sights = this.button(t('settings.progress_open'), 'link', () => this.places());
    // What can be read on it comes first, for those who say aloud what they want to press.
    sights.setAttribute('aria-label', `${t('settings.progress_open')}: ${t('page.finds')}`);
    const seen = FINDS.filter((k) => this.save.feats.areas.includes(k)).length;
    const line = el('div', 'line', el('div', '', el('b', '', t('page.finds')), el('small', '', t('permits.of', { n: seen, all: FINDS.length }))), sights);
    this.openFile('records', () => this.title(), { body: [line, ...recordPage(this.save)] });
  }

  /** Moving all progress to another device or address, and throwing it away. */
  private progress(back: () => void): void {
    const again = (): void => this.progress(back);
    this.page = again;
    const state = el('p', 'aside');
    state.setAttribute('role', 'status');
    const text = el('textarea', 'code');
    text.rows = 4;
    text.spellcheck = false;
    text.setAttribute('aria-label', t('progress.text'));
    text.placeholder = t('progress.text_empty');
    const copy = this.button(t('progress.copy'), 'link', () => {
      const code = this.actions.copyOut();
      const done = (): string => (state.textContent = t('progress.copied'));
      const byHand = (): void => {
        text.value = code;
        text.select();
        state.textContent = t('progress.by_hand');
      };
      if (!navigator.clipboard) return byHand();
      navigator.clipboard.writeText(code).then(done, byHand);
    });
    const file = this.button(t('progress.file'), 'link', () => {
      this.actions.fileOut();
      state.textContent = t('progress.filed');
    });
    const take = (code: string): void => {
      const by = this.actions.read(code);
      if (!by) {
        state.textContent = t('progress.broken');
        return;
      }
      const sums = (s: Save): { runs: string; best: number; stamps: string } => ({
        runs: t('progress.runs', { n: s.totals.runs }),
        best: Math.max(0, ...MODES.flatMap((m) => m.records(s)).map((r) => r.score)),
        stamps: t('progress.stamps', { n: countStamps(s.permits) }),
      });
      const left = this.actions.left();
      const lines = [
        t('progress.replace_copy', sums(by.save)),
        by.kept ? t('progress.replace_copy_left', { n: by.kept.run.score }) : null,
        t('progress.replace_mine', sums(this.save)),
        left ? t('progress.replace_mine_left', { n: left.run.score }) : null,
      ].filter((l) => l !== null);
      this.ask(t('progress.replace'), lines, t('progress.replace_do'), again, () => {
        this.actions.bringIn(by);
        this.permits(() => this.title());
      });
      if (__ONLINE__) this.online?.warn(this.screen, true);
    };
    const pick = el('input', 'sr-only');
    pick.type = 'file';
    pick.accept = '.txt,text/plain';
    pick.tabIndex = -1;
    pick.setAttribute('aria-hidden', 'true');
    pick.addEventListener('change', () => {
      const f = pick.files?.[0];
      if (f) void f.text().then(take, () => take(''));
      pick.value = '';
    });
    this.open(
      'sheet',
      back,
      this.header(t('page.progress'), back),
      el('p', 'aside', t('progress.note')),
      el('h3', '', t('progress.out')),
      el('div', 'links start', copy, file),
      el('h3', '', t('progress.in')),
      text,
      el('div', 'links start', this.button(t('progress.use'), 'link', () => take(text.value)), this.button(t('progress.pick'), 'link', () => pick.click()), pick),
      state,
      el('h3', '', t('progress.over')),
      el('div', 'links start', this.button(t('progress.wipe'), 'link', () => {
        this.ask(t('progress.wipe_sure'), [t('progress.wipe_what'), t('progress.wipe_final')], t('progress.wipe_do'), again, () => {
          this.actions.wipe();
          this.title();
        });
        if (__ONLINE__) this.online?.warn(this.screen, true);
      })),
    );
    if (__ONLINE__) this.online?.warn(this.screen, false);
  }

  /** A question before something that cannot be undone. The safe answer comes first. */
  private ask(title: string, lines: readonly string[], yes: string, no: () => void, run: () => void): void {
    this.page = no;
    this.open('dialog', no, questionSlip(title, lines, yes, this.tap(no), this.tap(run)));
  }

  /** How a page of settings writes its lines. */
  private lines(form: HTMLElement, commit: () => void) {
    const line = (label: string, control: HTMLElement, note = ''): void => {
      const id = `f${form.childElementCount}`;
      control.id = id;
      const l = el('label', '', label);
      l.htmlFor = id;
      form.append(el('div', 'line', el('div', '', l, note ? el('small', '', note) : null), control));
    };
    const toggle = (label: string, key: Switch, note = ''): void => line(label, this.toggle(key, commit), note);
    const choice = <T extends string>(label: string, value: T, options: readonly [T, string][], set: (v: T) => void, note = '', langs = false): HTMLElement => {
      const row = pickOne(label, options.map(([v, name]) => ({ value: v, name, ...(langs && v !== '' && { lang: v }) })), value, (v) => {
        set(v);
        commit();
      });
      const small = note ? el('small', '', note) : null;
      if (small) {
        small.id = `f${form.childElementCount}-note`;
        row.setAttribute('aria-describedby', small.id);
      }
      form.append(el('div', 'line', el('div', '', el('b', '', label), small), row));
      return row;
    };
    return { line, toggle, choice };
  }

  private settings(back: () => void): void {
    this.page = () => this.settings(back);
    const s = this.save.settings;
    const commit = (): void => {
      this.actions.settings(s);
      this.applySettings();
    };
    const form = el('div', 'form');
    const { line, toggle, choice } = this.lines(form, commit);
    const slider = (label: string, key: 'sound' | 'music' | 'ambience', note = ''): void => {
      const i = el('input');
      i.type = 'range';
      i.min = '0';
      i.max = '100';
      i.step = '5';
      i.value = String(Math.round(s[key] * 100));
      i.addEventListener('input', () => {
        s[key] = Number(i.value) / 100;
        fill(i);
        commit();
        this.actions.slide();
      });
      fill(i);
      line(label, i, note);
    };
    // What belongs to the next run is chosen on the title.
    const part = (name: string, sign: string): void => form.append(el('h3', '', icon(sign), name));
    part(t('settings.part_text'), ICON.legend);
    this.languages(choice, commit);
    choice(t('settings.units'), s.units, SYSTEMS.map((v) => [v, t(`settings.units_${v}`)]), (v) => (s.units = v), t('settings.units_note'));
    const door = (label: string, note: string, open: string, go: () => void): void => {
      const b = this.button(open, 'link', go);
      b.setAttribute('aria-label', label);
      form.append(el('div', 'line', el('div', '', el('b', '', label), el('small', '', note)), b));
    };
    accessLines(s, { part, choice, toggle, door }, () => this.keyPage(() => this.settings(back)));
    part(t('settings.part_sound'), ICON.news);
    slider(t('settings.effects'), 'sound');
    slider(t('settings.music'), 'music');
    slider(t('settings.ambience'), 'ambience', t('settings.ambience_note'));
    part(t('settings.part_picture'), ICON.look);
    choice(t('settings.theme'), s.theme, (['auto', 'light', 'dark'] as const).map((v) => [v, t(`settings.theme_${v}`)]), (v) => (s.theme = v), t('settings.theme_note'));
    const refit = this.distance(line, commit);
    const { full } = this.actions;
    if (full.way !== 'none') form.append(fullLine(full, () => this.actions.click(), () => this.howToHome(() => this.settings(back))));
    if (full.way === 'button') toggle(t('full.runs'), 'fullscreen', t('full.runs_note'));
    toggle(t('settings.marks'), 'marks', t('settings.marks_note'));
    toggle(t('settings.sights'), 'sights', t('settings.sights_note'));
    toggle(t('settings.charms'), 'charms', t('settings.charms_note'));
    choice(t('settings.quality'), s.quality, (['auto', 'low', 'medium', 'high', 'ultra'] as const).map((v) => [v, t(`settings.quality_${v}`)]), (v) => {
      s.quality = v;
      commit();
      // How far the camera may go depends on it.
      refit();
      this.lightChanged();
    });
    toggle(t('settings.rich'), 'rich', ' ');
    const light = form.lastElementChild!.querySelector('small')!;
    light.setAttribute('role', 'status');
    this.lightChanged = () => {
      light.textContent = t(`settings.rich_${this.actions.light()}`);
    };
    this.lightChanged();
    door(t('page.effects'), t('settings.effects_note'), t('settings.effects_open'), () => this.effectPage(() => this.settings(back)));
    toggle(t('settings.meter'), 'meter', t('settings.meter_note'));
    const told = el('small', '', t('settings.report_note'));
    told.setAttribute('role', 'status');
    form.append(
      el(
        'div',
        'line',
        el('div', '', el('b', '', t('settings.report')), told),
        this.button(t('progress.file'), 'link', () => {
          told.textContent = this.actions.report() ? t('progress.filed') : t('settings.report_empty');
        }),
      ),
    );
    part(t('settings.part_game'), ICON.settings);
    form.append(difficultyPicker(s.difficulty, value => {
      s.difficulty = value;
      commit();
    }));
    const version = versionText();
    const state = el('small', '', t('settings.version_is', { version }));
    state.setAttribute('role', 'status');
    let held = false;
    const look = this.button(t('settings.check'), 'link', () => {
      if (held && this.actions.update()) return;
      state.textContent = t('settings.check_now');
      void this.actions.check().then((r) => {
        held = r === 'held';
        look.textContent = t(held ? 'settings.check_start' : 'settings.check');
        state.textContent = r === 'ready' ? t('settings.check_ready') : t(`settings.check_${r}`, { version });
      });
    });
    // Not in the middle of a run: that one would have to end first.
    if (!this.actions.live()) form.append(el('div', 'line to-progress', el('div', '', el('b', '', t('page.progress')), el('small', '', t('settings.progress_note'))), this.button(t('settings.progress_open'), 'link', () => this.progress(() => this.settings(back)))));
    if (this.actions.relearn) {
      const said = el('small');
      said.setAttribute('role', 'status');
      const again = this.button(t('settings.tutorial_do'), 'link', () => {
        this.actions.relearn?.();
        said.textContent = t('settings.tutorial_done');
      });
      form.append(el('div', 'line', el('div', '', el('b', '', t('settings.tutorial')), said), again));
    }
    form.append(el('div', 'line to-sources', el('div', '', el('b', '', t('sources.title')), el('small', '', `${t('title.real_messina')}, ${t('title.real_gent')}`)), this.button(t('sources.show'), 'link', () => this.sources(['messina', 'gent'], () => this.settings(back)))));
    form.append(...this.offlineLines(() => this.settings(back)), el('div', 'line', el('div', '', el('b', '', t('settings.version')), state, byline()), look));
    // Only where somebody has opened them before.
    if (known()) form.append(el('div', 'line', el('div', '', el('b', '', DOOR.title), el('small', '', DOOR.note)), this.button(tools ? DOOR.close : DOOR.open, 'link', () => turn(!tools))));
    this.open('sheet', back, this.header(t('page.settings'), back), form);
  }

  private sources(cities: readonly RealName[], back: () => void): void {
    this.page = () => this.sources(cities, back);
    this.open('sheet', back, this.header(t('sources.title'), back), sourcesBody(cities));
  }

  /** What of the new graphics can be done without. */
  private effectPage(back: () => void): void {
    this.page = () => this.effectPage(back);
    const form = el('div', 'form');
    effectLines(this.save.settings, this.lines(form, () => {
      this.actions.settings(this.save.settings);
      this.applySettings();
    }));
    this.open('sheet', back, this.header(t('page.effects'), back), el('p', 'aside', t('settings.effects_aside')), form);
  }

  /** Which key does what. */
  private keyPage(back: () => void): void {
    this.page = () => this.keyPage(back);
    const commit = (): void => {
      this.actions.settings(this.save.settings);
      this.applySettings();
    };
    this.open('sheet', back, this.header(t('page.keys'), back), ...keyLines(this.save.settings, commit, () => this.actions.click()));
  }

  /** The choice of the language. The page is written anew as soon as the words are there, or says that they are not. */
  private languages(choice: (label: string, value: Lang | '', options: readonly [Lang | '', string][], set: (v: Lang | '') => void, note: string, langs: boolean) => HTMLElement, commit: () => void): void {
    const s = this.save.settings;
    const box = choice(t('settings.language'), s.lang, [['', t('settings.language_auto')], ...LANGS.map((l): [Lang, string] => [l, EARLY[l].name])], (v) => {
      const was = s.lang;
      s.lang = v;
      void this.actions.language().then((there) => {
        if (there || s.lang !== v) return;
        s.lang = was;
        for (const i of box.querySelectorAll('input')) i.checked = i.value === was;
        commit();
        trouble.textContent = t('settings.language_failed');
      });
      // Each name is read out in its own language.
    }, '', true);
    const trouble = el('small');
    trouble.setAttribute('role', 'status');
    box.previousElementSibling!.append(trouble);
  }

  /**
   * The distance of the camera. While it is being moved, the rest of the page makes room for the
   * city. Gives back what brings the slider up to date when the graphics have changed.
   */
  private distance(line: (label: string, control: HTMLElement, note?: string) => void, commit: () => void): () => void {
    const s = this.save.settings;
    const i = el('input');
    i.type = 'range';
    i.min = String(ZOOM.min * 100);
    i.step = '5';
    const say = (): void => {
      fill(i);
      i.setAttribute('aria-valuetext', t('settings.distance_said', { n: Number(i.value) }));
    };
    let timer = 0;
    let finger = false;
    const later = (): void => {
      clearTimeout(timer);
      if (finger) return;
      timer = window.setTimeout(() => {
        // Another page may be open by now, or the same one anew.
        if (!i.isConnected) return;
        this.screen.classList.remove('peek');
        i.closest('.line')?.classList.remove('held');
      }, 1100);
    };
    const peek = (): void => {
      this.screen.classList.add('peek');
      i.closest('.line')?.classList.add('held');
      later();
    };
    i.addEventListener('pointerdown', () => (finger = true));
    // The city stays in view for as long as the finger rests on the slider.
    for (const end of ['pointerup', 'pointercancel', 'change'] as const) {
      i.addEventListener(end, () => {
        finger = false;
        if (this.screen.classList.contains('peek')) later();
      });
    }
    i.addEventListener('input', () => {
      s.distance = Number(i.value) / 100;
      say();
      commit();
      peek();
      this.actions.slide();
    });
    line(t('settings.distance'), i, ' ');
    const refit = (): void => {
      const far = this.actions.farthest();
      i.max = String(Math.round(far * 100));
      i.value = String(Math.round(Math.min(s.distance, far) * 100));
      say();
      const note = i.closest('.line')?.querySelector('small');
      if (note) note.textContent = t(far < ZOOM.max ? 'settings.distance_low' : 'settings.distance_note');
    };
    refit();
    return refit;
  }

  /** Says in the settings what became of the new graphics. */
  lightChanged: () => void = () => undefined;

  /** Brings the lines about playing offline up to date while the settings are open. */
  offlineChanged: () => void = () => undefined;

  private offlineLines(again: () => void): HTMLElement[] {
    const state = el('small');
    state.setAttribute('role', 'status');
    const retry = this.button(t('offline.retry'), 'link', () => {
      void this.actions.check().then(() => this.offlineChanged());
    });
    const note = el('small');
    const { installer } = this.actions;
    const install = this.button(t('offline.install_do'), 'link', () => (installer.way === 'ask' ? void installer.ask() : this.howToInstall(again)));
    const lines = [el('div', 'line', el('div', '', el('b', '', t('offline.label')), state), retry), el('div', 'line', el('div', '', el('b', '', t('offline.install')), note), install)];
    this.offlineChanged = () => {
      const { now, retry: again, silent } = this.actions.offline();
      const { way } = installer;
      state.textContent = offlineText(now, silent);
      retry.hidden = !again;
      note.textContent = t(way === 'apple' ? 'offline.install_apple' : way === 'inside' ? 'offline.install_inside' : 'offline.install_note');
      install.hidden = way !== 'ask' && way !== 'steps';
      lines[1]!.hidden = way === 'none';
    };
    this.offlineChanged();
    return lines;
  }

  paused(g: Game): void {
    this.page = () => this.paused(g);
    const { actions } = this;
    const again = (): void => this.paused(g);
    const city = actions.visiting();
    this.open(
      'dialog',
      () => actions.resume(),
      pauseSlip(g, {
        difficulty: value => {
          this.save.settings.difficulty = value;
          actions.settings(this.save.settings);
        },
        resume: this.tap(() => actions.resume()),
        permits: this.tap(() => this.permits(again)),
        museum: this.tap(() => this.museum(again)),
        settings: this.tap(() => this.settings(again)),
        sources: city && this.tap(() => this.sources([city], again)),
        quit: this.tap(() => actions.quit()),
        cards: (on) => {
          actions.click();
          actions.cards(on);
        },
        full: fullDoor(actions.full, () => actions.click(), () => this.howToHome(again)),
        update: actions.updateReady() ? this.tap(() => actions.update()) : null,
      }),
    );
  }

  /** How to get rid of the bars where a page cannot. */
  private howToHome(back: () => void): void {
    this.page = () => this.howToHome(back);
    this.open('dialog', back, homeSlip(this.tap(back)));
  }

  /** The same for a browser on Android that has no window for it. */
  private howToInstall(back: () => void): void {
    this.page = () => this.howToInstall(back);
    this.open('dialog', back, installSlip(this.tap(back)));
  }

  /** The case file: how far the Department is, and what helps against it. */
  department(g: Game): void {
    this.page = () => this.department(g);
    const again = (): void => this.actions.resume();
    const shut = signButton(ICON.close, t('page.back'), () => {
      this.actions.click();
      again();
    });
    const resume = this.button('', 'btn main primary case-resume', again, true);
    resume.append(lettering(t('pause.resume')));
    // The run that is being played has not been counted yet.
    this.open('casefile', again, caseSheet(g, this.save.totals.runs + 1, shut, resume));
  }

  /** The three carbon copies: pick a mutation. */
  choose(g: Game): void {
    this.page = () => this.choose(g);
    const { actions } = this;
    const { head, table } = copies(g, {
      pick: (m) => actions.choose(m),
      again: () => actions.reroll(),
      stay: () => actions.stay(),
      enough: this.tap(() => actions.cards(false)),
      known: this.save.feats.mutations,
    });
    this.open('mutate', null, head, table);
    this.settled(table);
    this.seatGuide();
  }

  /** A thumb that was steering, or a key that was being tapped, must not pick anything by accident. */
  private settled(page: HTMLElement): void {
    page.inert = true;
    // The browser takes the focus away only with the next picture. Until then Space would still press the button.
    const { activeElement } = document;
    if (activeElement instanceof HTMLElement && page.contains(activeElement)) activeElement.blur();
    window.setTimeout(() => {
      page.inert = false;
      if (!this.keyboard || !page.isConnected) return;
      // Enter takes this one, so it is marked for everybody with a keyboard.
      this.screen.classList.remove('still');
      page.querySelector('button')?.focus({ preventScroll: true });
    }, FRESH);
  }

  /** The Department is closed. Nothing else leads away from this page than one of the two answers. */
  verdict(g: Game): void {
    this.page = () => this.verdict(g);
    const slip = verdictSlip(g, this.tap(() => this.actions.settle(false)), this.tap(() => this.actions.settle(true)));
    this.open('dialog', null, slip);
    this.settled(slip);
  }

  over(i: OverInfo): void {
    this.page = () => this.over(i);
    const quit = (): void => this.actions.quit();
    this.open('dialog', quit, reportSlip(i, i.stamped.length > 0 ? stampLine(i.stamped) : null, this.tap(() => this.actions.start()), this.tap(() => this.museum(() => this.over(i))), this.tap(quit), installLine(this.actions.installer, () => this.actions.click(), () => this.howToInstall(() => this.over(i)))));
    if (__ONLINE__) this.online?.report(this.screen, i.id ?? '');
  }

  /** Where to begin in a large real city. */
  choosePlace(name: RealName, places: readonly PlaceName[], back: () => void, choose: (at: PlaceName) => void): void {
    this.page = () => this.choosePlace(name, places, back, choose);
    const pick = (at: PlaceName): void => {
      this.actions.click();
      choose(at);
    };
    this.open('dialog picker', back, placeSlip(name, places, signButton(ICON.close, t('page.back'), this.tap(back), 'shut'), pick));
  }

  /** The map of a real city is on its way, or did not come. */
  waitForMap(name: RealName, failed: NoMap | null, back: () => void, again: () => void): void {
    this.page = () => this.waitForMap(name, failed, back, again);
    this.open('dialog picker', back, mapSlip(name, failed, this.tap(back), this.tap(again)));
  }

  message(title: string, note: string, action?: [string, () => void]): void {
    this.open('dialog', null, messageSlip(title, note, action && [action[0], this.tap(action[1])]));
  }

  /** Tells the keys that go from button to button from those that only steer the hole. */
  private typed(e: KeyboardEvent): void {
    this.keyboard = true;
    const on = (what: string): boolean => e.target instanceof Element && e.target.matches(what);
    const press = (e.key === 'Enter' || e.key === ' ') && on(':is(button,summary,input):not([type="text"])');
    const move = /^(Arrow|Home$|End$)/.test(e.key) && on(':is(input,.copy,[role="tab"]):not([type="text"])');
    if (e.key === 'Tab' || press || move) {
      this.walking = true;
      this.screen.classList.remove('still');
    } else if (!this.busy) this.walking = false;
  }

  private keys(e: KeyboardEvent): void {
    if (e.code === 'Escape' && this.onBack) {
      e.stopImmediatePropagation();
      this.onBack();
      return;
    }
    const cards = this.screen.querySelectorAll<HTMLButtonElement>('.copy');
    if (cards.length === 0 || cards[0]!.closest('[inert]')) return;
    if (e.repeat) {
      // A key held since before the cards came up is not a choice.
      if (e.code === 'Enter' || e.code === 'Space') e.preventDefault();
      return;
    }
    // A key that steers may still be tapped when the cards come up.
    if (isOwn(e.code) && actOf(e.code, this.save.settings.keys)) return;
    if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.altKey) return void this.screen.querySelector<HTMLButtonElement>('.again')?.click();
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n >= 0) cards[n]?.click();
    // From here a key goes from card to card, so whoever presses it has to see where it is.
    if (/^Arrow/.test(e.code)) this.screen.classList.remove('still');
    const at = [...cards].indexOf(document.activeElement as HTMLButtonElement);
    if (e.code === 'ArrowRight' || e.code === 'ArrowDown') cards[(at + 1) % cards.length]!.focus();
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') cards[(at + cards.length - 1) % cards.length]!.focus();
  }
}
