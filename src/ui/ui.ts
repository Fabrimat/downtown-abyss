/** Screens and heads-up display, as plain DOM on top of the canvas. */
import { LOOKS, type Look } from '../looks';
import { EARLY, LANGS, date, distance, list, metres, number, t, type Key, type Lang, type Plain } from '../lang';
import type { Kept, State } from '../kept';
import type { OfflineState } from '../offline';
import { ALL_STAMPS, GROUPS, PERMITS, countStamps, stampOf, tally, type Feat, type Grant, type Live, type Permit } from '../permits';
import { MODES, modeOf, split, together, type ModeId, type Split } from '../modes';
import { WORLD, type RunRecord, type Save, type Settings, type Totals } from '../save';
import { ARCH, CATEGORIES, type ArchKey } from '../sim/archetypes';
import { clamp } from '../core/math';
import { heading } from '../sim/atlas';
import { CABLE, CABLE_BIG } from '../sim/airlift';
import { dayAt, type Game } from '../sim/game';
import { FINDS, type Find } from '../sim/plan/finds';
import { radiusForMass } from '../sim/rules';
import { ZOOM } from '../sim/lens';
import { KINDS, MUTATIONS, type Mutation } from '../sim/mutations';
import { el, icon, marked, onPress, type Child } from './dom';
import { SEASONS, nextSeason, type Season } from '../sim/seasons';
import { Folder, caseSheet } from './folder';
import { GuideSlip, type GuideNote, type Pointer } from './guide';
import { CATEGORY_ICON, DISTRICT_PATH, ICON, SEASON_ICON, svg } from './icons';
import { lettering } from './lettering';
import type { Goal } from './map';
import { rarity, sticker } from './mutations';
import { Figures, bar, signButton } from './parts';
import { PERMIT_ICON, SEALED_ICON } from './permit-icons';
import { DOOR, known, tools, turn } from '../tools';
import { BUILD_LABEL, type Found } from '../update';
import { amountText, effectText, goalText, offlineText, tip, type Sounds } from './texts';

/** What counts how often it came to the worst at each of the rare places. */
const FATE = { dam: 'dams', funfair: 'wheels', launch: 'launches', mall: 'malls' } as const satisfies Record<Find, Feat>;

export interface Actions {
  start(): void;
  /** The run that was left, if there is one, and going on with it. */
  left(): Kept | null;
  goOn(): void;
  /** Whether there was one of which only the score is left, and why. Tells it once. */
  spoilt(): 'city' | 'copy' | null;
  pause(): void;
  resume(): void;
  quit(): void;
  gulp(): void;
  map(): void;
  /** Opens the case file and stops the run. */
  department(): void;
  choose(m: Mutation): void;
  /** Takes none of the cards. */
  stay(): void;
  /** Cards for the rest of this run, or none. */
  cards(on: boolean): void;
  /** Deals other cards. */
  reroll(): void;
  settings(s: Settings): void;
  look(id: string): void;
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
  /** Asks the browser to install the game. */
  install(): void;
  /** How far out the camera may stand on this device, see ZOOM. */
  farthest(): number;
  /** Stamps that were given for older runs, once. */
  backlog(): Grant[];
  /** What the run in progress adds, if there is one. */
  live(): Live | null;
  /** All progress as a text, or as a file. */
  copyOut(): string;
  fileOut(): void;
  /** Null if the text is not such a copy. */
  read(text: string): State | null;
  bringIn(by: State): void;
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
  install: 'ask' | 'apple' | 'none';
}

export interface OverInfo {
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
  /** Operation Cork ended it. */
  corked: boolean;
  mode: ModeId;
  city: string;
  epitaph: Key & Plain;
  unlocked: Look[];
  /** Stamps of this run. */
  stamped: Grant[];
}

export function clockText(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The build, with its day as people write it. */
const versionText = (): string => BUILD_LABEL.replace(/\d{4}-\d\d-\d\d$/, date);

/** A cross-section swatch of a look: its layers, seen from the side. */
function swatch(look: Look): HTMLElement {
  const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
  const s = el('span', 'swatch');
  const stops = [0, 14, 32, 54, 76, 100];
  s.style.background = `linear-gradient(${look.strata.map((c, i) => `${hex(c)} ${stops[i]}% ${stops[i + 1]}%`).join(', ')})`;
  const eyes = el('span', 'swatch-eyes', el('i'), el('i'));
  eyes.style.color = hex(look.eyes);
  s.append(eyes);
  return s;
}

/** The stamp of a permit in the colour of its step. */
const seal = (p: Permit, step: number): HTMLElement => el('span', `seal ${step > 0 ? stampOf(p, step) : 'blank'}`, icon(PERMIT_ICON[p.id] ?? ICON.lock));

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

interface Slip {
  title: string;
  note: string;
  kind: 'plain' | 'pink' | 'yellow';
}

/** Who it is from: the Department, the city, or nobody in particular. */
const SLIP_ICON: Readonly<Record<Slip['kind'], string>> = { plain: ICON.legend, pink: ICON.letter, yellow: ICON.news };

/** Milliseconds for which the next bite is also there in words. */
const BITE_NEWS = 5000;
/** Seconds a slip stays, alone and when others are waiting. */
const SLIP_TIME = 3.3;
const SLIP_BUSY = 1.9;
/** Milliseconds before new cards can be picked. */
const FRESH = 500;

export class Ui {
  /** Writes the labels that never change during a run, in the language of the moment. */
  private readonly labels: (() => void)[] = [];
  private readonly root: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly notices: HTMLElement;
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
  private readonly planDo = el('strong', 'plan-do');
  private readonly tug = el('div', 'tug');
  private readonly strain = bar('', 'strain');
  private readonly cable = bar('', 'cable');
  private readonly heave = el('div', 'heave', el('i'), el('i'), el('i'));
  /** Gulps in reserve, and the dish of the day. */
  private readonly spare = el('b', 'spare');
  private readonly today = el('div', 'today');
  private readonly gulpButton: HTMLButtonElement;
  private readonly stick = el('div', 'stick', el('i'));
  private readonly arrow = el('div', 'arrow', el('i'));
  private readonly chart = el('button', 'round chart', icon(ICON.map));
  private readonly course: HTMLButtonElement;
  private readonly courseArrow = icon(ICON.course);
  private readonly courseText = el('span');
  private readonly flag = el('div', 'flag', icon(ICON.flag));
  private bound = false;
  private readonly fresh: HTMLButtonElement;
  private readonly alarm = el('div', 'alarm');
  private readonly alarmText = el('span');
  private readonly alarmCount = el('b');
  private readonly banner = el('div', 'banner');
  private readonly live = el('div', 'sr-only');
  private readonly guideSlip = new GuideSlip((at) => this.part(at), this.live);
  private readonly pops: { el: HTMLElement; busy: number }[] = [];
  private popAt = 0;
  private bannerTimer = 0;
  private lastPop = 0;
  /** Slips waiting for their turn: only one is on screen at a time. */
  private readonly queue: Slip[] = [];
  private slip: { title: string; note: string; el: HTMLElement; age: number } | null = null;
  private slipClock = 0;
  /** Stamps to be announced, and the slip that does it. */
  private readonly grants: Grant[] = [];
  private readonly grantSlip = el('div', 'grant');
  private grantAge = 0;
  /** The same condition as for the small phones in hud.css. */
  private readonly tight = matchMedia('(orientation: portrait) and (max-height: 700px)');
  private shown: Record<string, string> = {};
  /** Focus is only moved for people who use a keyboard, so touch never sees a focus ring. */
  private keyboard = false;
  /** Called by Escape or the back button of the current screen. */
  private onBack: (() => void) | null = null;
  /** Writes the current screen anew. */
  private page: (() => void) | null = null;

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
    this.course = el('button', 'course', this.courseArrow, this.courseText);
    this.course.type = 'button';
    this.course.hidden = true;
    for (const b of [map, this.course]) onPress(b, () => this.actions.map());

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
    this.alarm.append(this.alarmText, this.alarmCount);
    this.grantSlip.hidden = true;
    this.notices = el('div', 'notices', this.slot, this.guideSlip.el, this.grantSlip);
    this.live.setAttribute('aria-live', 'polite');

    this.hud = el(
      'div',
      'hud',
      el('div', 'tape'),
      this.heave,
      this.arrow,
      this.flag,
      el(
        'div',
        'side',
        el('div', 'tally', el('div', 'row head', this.score.el, this.crowd), el('div', 'row fullness', icon(ICON.eat), this.hunger.el), el('div', 'row', this.biteSign, this.bite.el, this.size), this.biteLabel),
        this.plan,
        this.alarm,
        this.notices,
      ),
      pause,
      this.banner,
      el('div', 'bottom', el('div', 'mid', this.diet, this.tug), el('div', 'desk', this.today, this.folder.el), el('div', 'hands', this.course, map, this.gulpButton)),
    );
    for (let k = 0; k < POPS; k++) {
      const p = el('span', 'pop');
      this.pops.push({ el: p, busy: 0 });
      this.hud.append(p);
    }
    this.hud.append(this.folk);
    this.fresh = el('button', 'fresh', this.say(el('strong'), 'hud.fresh'), this.say(el('span'), 'hud.fresh_note'));
    this.fresh.type = 'button';
    this.fresh.tabIndex = -1;
    this.fresh.hidden = true;
    this.fresh.addEventListener('click', () => this.actions.update());
    this.hud.append(this.fresh, this.guideSlip.ring);
    this.crowd.setAttribute('role', 'img');
    this.screen = el('div', 'screen');
    this.root.append(this.stick, this.hud, this.screen, this.live);
    this.hud.hidden = true;
    this.words();
    this.applySettings();
    window.addEventListener('keydown', () => (this.keyboard = true), true);
    window.addEventListener('pointerdown', () => (this.keyboard = false), true);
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
    this.hush();
    this.grantAge = SLIP_TIME;
    if (!this.page) return;
    const controls = (): HTMLElement[] => [...this.screen.querySelectorAll<HTMLElement>('button, input, select, textarea')];
    const { scrollTop } = this.screen;
    const at = controls().indexOf(document.activeElement as HTMLElement);
    this.page();
    this.screen.scrollTop = scrollTop;
    controls()[at]?.focus({ preventScroll: true });
  }

  applySettings(): void {
    document.documentElement.classList.toggle('big-text', this.save.settings.bigText);
    document.documentElement.classList.toggle('calm', this.reduced);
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

  update(g: Game, stick: { active: boolean; ox: number; oy: number; x: number; y: number }, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
    const now = performance.now();
    this.score.set(number(g.score));
    this.set(this.size, 'size', metres(g.hole.r));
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
    // Not exactly at a half, or it would flicker there.
    const dark = g.night > (this.shown['night'] === 'true' ? 0.45 : 0.55);
    if (this.shown['night'] !== String(dark)) {
      this.shown['night'] = String(dark);
      document.documentElement.classList.toggle('night', dark);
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
    // A step of the tutorial needs the room on a small screen.
    const old = !next || now > this.biteUntil || this.guideSlip.note !== null;
    if (this.biteLabel.hidden !== old) this.biteLabel.hidden = old;
    const chain = g.chain;
    const on = chain.count > 1;
    this.diet.classList.toggle('on', on);
    if (on) {
      this.multiplier.set(`x${chain.multiplier}`);
      this.chain.set(chain.timer / chain.span);
    }
    CATEGORIES.forEach((c, i) => this.plates[i]!.classList.toggle('full', chain.has(c)));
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
    this.alarm.classList.toggle('on', closing || sale);
    this.alarm.classList.toggle('sale', sale);
    const quiet = closing || now < this.bannerUntil;
    this.notices.classList.toggle('quiet', quiet);
    // A slip only ages while it can be read. Time spent paused shows up as one long gap.
    const passed = this.hud.classList.contains('away') ? 0 : Math.min(0.25, (now - this.slipClock) / 1000);
    if (this.slip && !quiet) this.slip.age += passed;
    // Where there is only room for one slip above the hole, new stamps wait for the news, and a step
    // of the tutorial for the stamps, unless it is about them.
    const single = this.tight.matches && this.save.settings.bigText;
    // They also wait until an operation is over: there is no room for them below its panel.
    const held = g.crews.air.siege.phase === 'on';
    const wait = held || (single && this.slip !== null);
    this.grantSlip.classList.toggle('waits', wait);
    if (!quiet && !wait) this.grantAge += passed;
    this.slipClock = now;
    this.turnSlip();
    if (!held) this.turnGrant();
    const stamped = single && !held && !this.grantSlip.hidden && this.guideSlip.note?.at !== 'permit';
    this.guideSlip.update(now, quiet || this.slip !== null || stamped);
    if (closing) {
      this.set(this.alarmText, 'alarm', t('hud.closing'));
      this.set(this.alarmCount, 'alarmN', String(Math.max(0, Math.ceil(g.closing))));
    } else if (sale) {
      this.set(this.alarmText, 'alarm', t('hud.sale'));
      this.set(this.alarmCount, 'alarmN', String(Math.ceil(g.shopping.sale)));
    }

    this.siege(g, project);

    this.stick.classList.toggle('on', stick.active);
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
      this.hud.classList.toggle('besieged', on);
      this.hud.classList.toggle('decisive', plan === 'decisive');
    }
    if (on) {
      const key = `${siege.bites}/${siege.need}`;
      if (this.shown['bites'] !== key) {
        this.shown['bites'] = key;
        this.planBites.replaceChildren(...Array.from({ length: siege.need }, (_, k) => el('i', k < siege.bites ? 'gone' : '')));
      }
      const time = clockText(Math.max(0, Math.ceil(siege.t)));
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
      if (this.shown['todo'] !== todo) this.planDo.textContent = this.shown['todo'] = todo;
    }
    const tug = lid.phase === 'tug';
    this.tug.classList.toggle('on', tug);
    this.heave.classList.toggle('on', tug);
    this.diet.classList.toggle('aside', tug);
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

  /** Floating points over something that was just swallowed. */
  pop(x: number, y: number, text: string, big: boolean): void {
    const now = performance.now();
    const p = this.pops[this.popAt++ % POPS]!;
    if (!big && (now < p.busy || now - this.lastPop < 170)) return;
    this.lastPop = now;
    p.busy = now + 500;
    p.el.textContent = text;
    p.el.className = big ? 'pop big' : 'pop';
    p.el.style.left = `${x}px`;
    p.el.style.top = `${y}px`;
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
    const same = (s: { title: string; note: string } | null): boolean => s?.title === title && s.note === note;
    if (same(this.slip) || this.queue.some(same)) return;
    if (urgent) this.hush();
    this.queue.push({ title, note, kind });
    // Old news is no news.
    if (this.queue.length > 2) this.queue.shift();
    this.turnSlip();
  }

  /** Takes away whatever is being said: the situation has changed. */
  hush(): void {
    this.queue.length = 0;
    this.slip?.el.remove();
    this.slip = null;
  }

  /** Replaces the slip on screen when its time is up. */
  private turnSlip(): void {
    if (this.slip) {
      if (this.slip.age < (this.queue.length > 0 ? SLIP_BUSY : SLIP_TIME)) return;
      this.slip.el.remove();
      this.slip = null;
    }
    const q = this.queue.shift();
    if (!q) return;
    const e = el('div', `notice ${q.kind}`, icon(SLIP_ICON[q.kind]), el('div', '', el('strong', '', q.title), el('span', '', q.note)));
    this.slot.replaceChildren(e);
    this.slip = { title: q.title, note: q.note, el: e, age: 0 };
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
    if (!s.hidden && this.grantAge < SLIP_TIME) return;
    s.hidden = true;
    if (this.grants.length === 0) return;
    const news = this.grants.splice(0);
    const [title, note] = grantText(news);
    const top = best(news);
    s.replaceChildren(seal(top.permit, top.step), el('div', '', el('strong', '', title), el('span', '', note)));
    s.hidden = false;
    this.grantAge = 0;
    this.live.textContent = t('hud.said', { title, note });
  }

  private bannerUntil = 0;

  /** Large lettering in the middle of the screen. */
  shout(text: string, note = ''): void {
    this.banner.replaceChildren(lettering(text, { weight: 1.5 }), el('span', '', note));
    this.banner.classList.remove('go');
    void this.banner.offsetWidth;
    this.banner.classList.add('go');
    this.bannerUntil = performance.now() + 1700;
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('go'), 1700);
  }

  /** Where the chosen destination lies: an arrow with the distance, and a flag once it is in sight. */
  heading(goal: Goal | null, from: { x: number; z: number }, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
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
      this.course.setAttribute('aria-label', t('hud.course', { place: t(`area.${goal.area}`), way: t(`way.${heading(dx, dz)}`, { distance: text }) }));
    }
    this.style(this.courseArrow, 'courseArrow', 'transform', `rotate(${Math.atan2(dz, dx).toFixed(2)}rad)`);
    const p = this.spot;
    const seen = project(goal.x, goal.z, p) && p.x > 0 && p.y > 0 && p.x < this.root.clientWidth && p.y < this.root.clientHeight;
    this.flag.classList.toggle('on', seen);
    if (seen) this.flag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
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
    setTimeout(() => (this.fresh.hidden = true), 9000);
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
    this.hud.hidden = !on;
    if (!on) {
      this.stick.classList.remove('on');
      document.documentElement.classList.remove('night');
      delete this.shown['night'];
    }
    // Every run says its first bite in words, also when it is the one the last run ended with.
    delete this.shown['bite'];
    this.slot.replaceChildren();
    this.queue.length = 0;
    this.slip = null;
    this.grants.length = 0;
    this.grantSlip.hidden = true;
    this.guide(null);
    this.banner.classList.remove('go');
    this.folk.classList.remove('go');
  }

  // Screens

  private open(cls: string, back: (() => void) | null, ...kids: Child[]): void {
    this.screen.className = `screen on ${cls}`;
    this.hud.classList.toggle('away', cls === 'mutate' || cls.includes('casefile'));
    this.screen.replaceChildren(...kids.filter((k): k is Node | string => k !== null));
    this.onBack = back;
    this.screen.scrollTop = 0;
    const first = this.screen.querySelector<HTMLElement>('[data-focus]') ?? this.screen.querySelector<HTMLElement>('button');
    if (this.keyboard) first?.focus({ preventScroll: true });
    else (document.activeElement as HTMLElement | null)?.blur();
  }

  close(): void {
    this.hud.classList.remove('away');
    this.screen.className = 'screen';
    this.screen.replaceChildren();
    // It may have been on the page with the cards.
    this.slot.after(this.guideSlip.el);
    this.onBack = this.page = null;
  }

  get busy(): boolean {
    return this.screen.classList.contains('on');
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
    const s = this.save.settings;
    const best = el('p', 'best');
    const note = el('small', '', '');
    const refresh = (): void => {
      const top = modeOf(s.mode).records(this.save)[0];
      best.textContent = top ? t('title.best', { n: top.score }) : '';
      best.hidden = !top;
      note.textContent = t(`mode.${s.mode}_line`);
    };
    const mode = el('select');
    for (const { id } of MODES) mode.append(new Option(t(`mode.${id}`), id, false, id === s.mode));
    mode.addEventListener('change', () => {
      s.mode = modeOf(mode.value).id;
      this.actions.settings(s);
      refresh();
    });
    mode.id = 'title-mode';
    note.id = 'title-mode-note';
    mode.setAttribute('aria-describedby', note.id);
    const label = el('label', '', t('mode.label'));
    label.htmlFor = mode.id;
    refresh();
    const cardNote = el('small', '', '');
    cardNote.id = 'title-cards-note';
    const sayCards = (): void => void (cardNote.textContent = t(s.cards ? 'title.cards_on' : 'title.cards_off'));
    const cards = this.toggle('cards', () => {
      this.actions.settings(s);
      sayCards();
    });
    cards.id = 'title-cards';
    cards.setAttribute('aria-describedby', cardNote.id);
    const cardLabel = el('label', '', t('title.cards'));
    cardLabel.htmlFor = cards.id;
    sayCards();
    // The second word goes under, letter by letter.
    const name = el(
      'h1',
      'logo',
      lettering('Downtown', { gap: 2.15, label: 'Downtown Abyss' }),
      el('span', 'sink', lettering('Abyss', { gap: 2.5, weight: 1.6, label: '', drop: (i) => [0.1, 0.8, 0.35, 1.2, 1.75][i] ?? 0 })),
    );
    name.querySelector('.sink svg')!.setAttribute('aria-hidden', 'true');
    // One piece of news at a time.
    const old = this.save.world < WORLD ? [] : this.actions.backlog();
    const left = this.actions.left();
    const spoilt = this.actions.spoilt();
    this.open(
      'title',
      null,
      name,
      el(
        'div',
        'slip',
        el('p', 'pitch', t('title.pitch')),
        this.save.world < WORLD ? el('p', 'news', ...marked(t('title.news'), 'strong')) : null,
        old.length > 0 ? el('p', 'news', ...marked(t('title.stamps', { n: old.reduce((n, g) => n + g.stamps, 0) }), 'strong')) : null,
        spoilt ? el('p', 'news', ...marked(t(`title.spoilt_${spoilt}`), 'strong')) : null,
        ...(left ? this.goOn(left) : [this.button(t('title.start'), 'primary', () => this.actions.start(), true)]),
        el('div', 'line mode', el('div', '', label, note), mode),
        el('div', 'line mode', el('div', '', cardLabel, cardNote), cards),
        this.seasons(),
        el(
          'div',
          'links',
          this.button(t('page.permits'), 'link', () => this.permits(() => this.title())),
          this.button(t('page.mutations'), 'link', () => this.collection()),
          this.button(t('page.finds'), 'link', () => this.places()),
          this.button(t('page.looks'), 'link', () => this.looks()),
          this.button(t('page.records'), 'link', () => this.records()),
          this.button(t('page.settings'), 'link',() => this.settings(() => this.title())),
        ),
        best,
      ),
    );
  }

  /** The run that was left, and the way to a new one. The settings below are for the new one. */
  private goOn({ run, city }: Kept): HTMLElement[] {
    const facts = [t('title.left_points', { n: run.score }), metres(radiusForMass(run.mass)), t('over.reached_day', { n: dayAt(run.time) })];
    if (city) facts.push(city);
    facts.push(t(`mode.${run.mode}`));
    const about = el('p', 'left', list(facts));
    about.id = 'title-left';
    const go = this.button(t('title.go_on'), 'primary', () => this.actions.goOn(), true);
    go.setAttribute('aria-describedby', about.id);
    const anew = this.button(t('title.anew'), 'link', () =>
      this.ask(t('title.anew_sure'), [t('title.anew_what', { n: run.score })], t('title.anew_do'), () => this.title(), () => this.actions.start()),
    );
    return [go, about, el('div', 'links', anew)];
  }

  /** Five small signs: whatever comes next, or one season for good. The city behind them turns at once. */
  private seasons(): HTMLElement {
    const s = this.save.settings;
    const note = el('small', '', '');
    const row = el('div', 'seasons');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', t('season.label'));
    const refresh = (): void => {
      note.textContent = t(s.season === 'next' ? `season.${nextSeason(this.save.season)}_next` : `season.${s.season}_always`);
      for (const i of row.querySelectorAll('input')) i.checked = i.value === s.season;
    };
    const add = (value: 'next' | Season, text: string, sign: string): void => {
      const i = el('input', 'sr-only');
      i.type = 'radio';
      i.name = 'season';
      i.value = value;
      i.setAttribute('aria-label', text);
      i.addEventListener('change', () => {
        s.season = value;
        this.actions.click();
        this.actions.settings(s);
        refresh();
      });
      const l = el('label', '', i, icon(sign));
      l.title = text;
      row.append(l);
    };
    add('next', t('season.each'), ICON.next);
    for (const k of SEASONS) add(k, t(`season.${k}`), SEASON_ICON[k]);
    refresh();
    return el('div', 'line mode', el('div', '', el('b', '', t('season.label')), note), row);
  }

  /** A switch for one of the yes or no settings. */
  private toggle(key: 'haptics' | 'shake' | 'marks' | 'charms' | 'bigText' | 'cards', changed: () => void): HTMLInputElement {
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

  private header(text: string, back: () => void): HTMLElement {
    const b = el('button', 'round back', icon(ICON.back));
    b.type = 'button';
    b.setAttribute('aria-label', t('page.back'));
    b.addEventListener('click', () => {
      this.actions.back();
      back();
    });
    return el('header', '', b, el('h2', '', lettering(text)));
  }

  private looks(): void {
    this.page = () => this.looks();
    const back = (): void => this.title();
    const rack = el('div', 'looks');
    for (const l of LOOKS) {
      const open = l.unlocked(this.save);
      const [have, need] = l.progress(this.save);
      const goal = open ? t(this.save.look === l.id ? 'looks.worn' : 'looks.wear') : t('looks.left', { goal: t(`look.${l.id}_goal`), have: Math.min(have, need), need });
      const b = el('button', 'look', swatch(l), el('strong', '', t(`look.${l.id}`)), el('span', 'goal', goal));
      b.type = 'button';
      if (!open) {
        b.setAttribute('aria-disabled', 'true');
        b.querySelector('.swatch')!.append(icon(ICON.lock, 'icon padlock'));
      }
      b.setAttribute('aria-pressed', String(this.save.look === l.id));
      b.addEventListener('click', () => {
        if (!open) return;
        this.actions.click();
        this.actions.look(l.id);
        this.looks();
        this.screen.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
      });
      rack.append(b);
    }
    this.open('sheet', back, this.header(t('page.looks'), back), rack, el('p', 'aside', t('looks.note')));
  }

  /** Everything the Department has issued, and what it is still waiting for. */
  private permits(back: () => void): void {
    this.page = () => this.permits(back);
    const issued = this.save.permits;
    const sums = tally(this.save, this.actions.live());
    const total = countStamps(issued);
    const out: HTMLElement[] = [];
    for (const group of GROUPS) {
      const all = PERMITS.filter((p) => p.group === group);
      const rows = el('ul', 'permits');
      for (const p of all) {
        const step = issued[p.id] ?? 0;
        if (group === 'sealed' && step === 0) {
          rows.append(el('li', 'permit shut', el('span', 'seal', icon(SEALED_ICON)), el('div', '', el('strong', '', t('permits.shut')), el('p', '', t('permits.shut_note')))));
          continue;
        }
        const done = step === p.steps.length;
        const next = p.steps[Math.min(step, p.steps.length - 1)]!;
        const have = Math.min(p.have(sums), next);
        const words = el('div', '', el('strong', '', t(`permit.${p.id}`)), step > 0 && p.steps.length === 1 ? el('span', 'sr-only', t('permits.issued')) : null, el('p', '', goalText(p, done ? step : step + 1)));
        if (step > 0) words.append(el('em', '', t(`permit.${p.id}_remark`)));
        if (!done && next > 1) {
          const bar = el('i');
          bar.style.transform = `scaleX(${(have / next).toFixed(3)})`;
          words.append(el('div', 'progress', el('div', 'gauge slim', bar), el('span', '', t('permits.of', { n: amountText(p, have), all: amountText(p, next) }))));
        }
        if (p.steps.length > 1) {
          const dots = el('span', 'dots', ...p.steps.map((_, k) => el('i', k < step ? stampOf(p, k + 1) : '')));
          dots.setAttribute('role', 'img');
          dots.setAttribute('aria-label', t('permits.dots', { n: step, all: p.steps.length }));
          words.append(dots);
        }
        rows.append(el('li', `permit${step > 0 ? ' has' : ''}`, seal(p, step), words));
      }
      const got = all.reduce((n, p) => n + (issued[p.id] ?? 0), 0);
      const of = all.reduce((n, p) => n + p.steps.length, 0);
      out.push(el('h3', 'permit-group', t(`permits.${group}`), el('small', '', t('permits.of', { n: got, all: of }))), rows);
    }
    const bar = el('i');
    bar.style.transform = `scaleX(${(total / ALL_STAMPS).toFixed(3)})`;
    this.open('sheet permit-page', back, this.header(t('page.permits'), back), el('div', 'permit-total', el('p', '', ...marked(t('permits.total', { n: total, all: ALL_STAMPS }))), el('div', 'gauge slim', bar), el('p', 'aside', t('permits.looks'))), ...out);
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
      })),
    );
  }

  /** A question before something that cannot be undone. The safe answer comes first. */
  private ask(title: string, lines: readonly string[], yes: string, no: () => void, run: () => void): void {
    this.page = no;
    this.open('dialog', no, el('div', 'slip', el('h2', '', lettering(title)), ...lines.map((l) => el('p', '', l)), this.button(t('progress.keep'), 'primary', no, true), el('div', 'links', this.button(yes, 'link', run))));
  }

  private records(): void {
    this.page = () => this.records();
    const back = (): void => this.title();
    const totals = together(this.save);
    const row = (r: RunRecord): HTMLElement => {
      const run = { time: clockText(r.time), size: metres(r.radius) };
      return el('li', '', el('b', '', number(r.score)), el('span', '', r.city ? t(r.world < WORLD ? 'records.row_old' : 'records.row_city', { ...run, city: r.city }) : t('records.row', run)));
    };
    const table = (...rows: [string, string][]): HTMLElement => el('dl', 'sums', ...rows.flatMap(([k, v]) => [el('dt', '', k), el('dd', '', v)]));
    const known = (n: number | null, as: (n: number) => string = number): string => (n === null ? '-' : as(n));
    const sums = (of: Totals | Split): [string, string][] => [
      [t('records.runs'), known(of.runs)],
      [t('records.time'), known(of.time, clockText)],
      [t('over.widest'), metres(of.bestRadius)],
      [t('over.meals'), known(of.meals)],
      [t('over.downs'), known(of.downs)],
      [t('over.corks'), known(of.corks)],
    ];
    const played = MODES.filter((m) => m.records(this.save).length > 0 || m.totals(this.save).runs > 0);
    // Somebody who only knows one mode has no use for its name, or for the same sums twice.
    const several = played.length > 1 || played.some((m) => m !== MODES[0]);
    const results = played.flatMap((m) => {
      const list = m.records(this.save);
      const own = split(this.save, m.id);
      return [several ? el('h3', '', t(`mode.${m.id}`)) : null, list.length ? el('ol', 'records', ...list.map(row)) : null, several && own.runs !== 0 ? table(...sums(own)) : null, several && own.since ? el('p', 'since', t('records.since')) : null];
    });
    this.open(
      'sheet',
      back,
      this.header(t('page.records'), back),
      ...results,
      MODES.some((m) => m.records(this.save).length > 0) ? null : el('p', 'empty', t('records.none')),
      el('h3', '', t('records.sums')),
      table(...sums(totals), ...CATEGORIES.map((c): [string, string] => [t(`food.${c}`), number(totals.swallowed[c])])),
    );
  }

  private settings(back: () => void): void {
    this.page = () => this.settings(back);
    const s = this.save.settings;
    const commit = (): void => {
      this.actions.settings(s);
      this.applySettings();
    };
    const form = el('div', 'form');
    const line = (label: string, control: HTMLElement, note = ''): void => {
      const id = `f${form.childElementCount}`;
      control.id = id;
      const l = el('label', '', label);
      l.htmlFor = id;
      form.append(el('div', 'line', el('div', '', l, note ? el('small', '', note) : null), control));
    };
    const slider = (label: string, key: 'sound' | 'music' | 'ambience', note = ''): void => {
      const i = el('input');
      i.type = 'range';
      i.min = '0';
      i.max = '100';
      i.step = '5';
      i.value = String(Math.round(s[key] * 100));
      i.addEventListener('input', () => {
        s[key] = Number(i.value) / 100;
        commit();
        this.actions.slide();
      });
      line(label, i, note);
    };
    const toggle = (label: string, key: 'haptics' | 'shake' | 'marks' | 'charms' | 'bigText' | 'cards', note = ''): void => line(label, this.toggle(key, commit), note);
    const choice = <T extends string>(label: string, value: T, options: readonly [T, string][], set: (v: T) => void, note = ''): HTMLSelectElement => {
      const i = el('select');
      for (const [v, text] of options) {
        const o = el('option', '', text);
        o.value = v;
        o.selected = v === value;
        i.append(o);
      }
      i.addEventListener('change', () => {
        set(i.value as T);
        commit();
      });
      line(label, i, note);
      return i;
    };
    this.languages(choice, commit);
    toggle(t('title.cards'), 'cards', t('settings.cards_note'));
    slider(t('settings.effects'), 'sound');
    slider(t('settings.music'), 'music');
    slider(t('settings.ambience'), 'ambience', t('settings.ambience_note'));
    const refit = this.distance(line, commit);
    if ('vibrate' in navigator) toggle(t('settings.haptics'), 'haptics');
    toggle(t('settings.shake'), 'shake');
    choice(t('settings.motion'), s.motion, (['auto', 'reduced', 'full'] as const).map((v) => [v, t(`settings.motion_${v}`)]), (v) => (s.motion = v), t('settings.motion_note'));
    toggle(t('settings.marks'), 'marks', t('settings.marks_note'));
    toggle(t('settings.charms'), 'charms', t('settings.charms_note'));
    toggle(t('settings.big'), 'bigText');
    choice(t('settings.quality'), s.quality, (['auto', 'low', 'medium', 'high', 'ultra'] as const).map((v) => [v, t(`settings.quality_${v}`)]), (v) => {
      s.quality = v;
      commit();
      // How far the camera may go depends on it.
      refit();
    });
    const city = el('input');
    city.type = 'text';
    city.maxLength = 24;
    city.placeholder = t('settings.city_empty');
    city.autocomplete = 'off';
    city.value = s.city;
    city.addEventListener('input', () => {
      s.city = city.value.trim();
      commit();
    });
    line(t('settings.city'), city, t('settings.city_note'));
    if (this.actions.relearn) {
      const said = el('small');
      said.setAttribute('role', 'status');
      const again = this.button(t('settings.tutorial_do'), 'link', () => {
        this.actions.relearn?.();
        said.textContent = t('settings.tutorial_done');
      });
      form.append(el('div', 'line', el('div', '', el('b', '', t('settings.tutorial')), said), again));
    }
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
    if (!this.actions.live()) form.append(el('div', 'line', el('div', '', el('b', '', t('page.progress')), el('small', '', t('settings.progress_note'))), this.button(t('settings.progress_open'), 'link', () => this.progress(() => this.settings(back)))));
    form.append(...this.offlineLines(), el('div', 'line', el('div', '', el('b', '', t('settings.version')), state), look));
    // Only where somebody has opened them before.
    if (known()) form.append(el('div', 'line', el('div', '', el('b', '', DOOR.title), el('small', '', DOOR.note)), this.button(tools ? DOOR.close : DOOR.open, 'link', () => turn(!tools))));
    this.open('sheet', back, this.header(t('page.settings'), back), form);
  }

  /** The choice of the language. The page is written anew as soon as the words are there, or says that they are not. */
  private languages(choice: (label: string, value: Lang | '', options: readonly [Lang | '', string][], set: (v: Lang | '') => void) => HTMLSelectElement, commit: () => void): void {
    const s = this.save.settings;
    const box = choice(t('settings.language'), s.lang, [['', t('settings.language_auto')], ...LANGS.map((l): [Lang, string] => [l, EARLY[l].name])], (v) => {
      const was = s.lang;
      s.lang = v;
      void this.actions.language().then((there) => {
        if (there || s.lang !== v) return;
        s.lang = box.value = was;
        commit();
        trouble.textContent = t('settings.language_failed');
      });
    });
    // Each name is read out in its own language.
    for (const o of box.options) o.lang = o.value;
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
    const say = (): void => i.setAttribute('aria-valuetext', t('settings.distance_said', { n: Number(i.value) }));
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

  /** Brings the lines about playing offline up to date while the settings are open. */
  offlineChanged: () => void = () => undefined;

  private offlineLines(): HTMLElement[] {
    const state = el('small');
    state.setAttribute('role', 'status');
    const retry = this.button(t('offline.retry'), 'link', () => {
      void this.actions.check().then(() => this.offlineChanged());
    });
    const note = el('small');
    const install = this.button(t('offline.install_do'), 'link', () => this.actions.install());
    const lines = [el('div', 'line', el('div', '', el('b', '', t('offline.label')), state), retry), el('div', 'line', el('div', '', el('b', '', t('offline.install')), note), install)];
    this.offlineChanged = () => {
      const { now, retry: again, silent, install: way } = this.actions.offline();
      state.textContent = offlineText(now, silent);
      retry.hidden = !again;
      note.textContent = t(way === 'apple' ? 'offline.install_apple' : 'offline.install_note');
      install.hidden = way !== 'ask';
      lines[1]!.hidden = way === 'none';
    };
    this.offlineChanged();
    return lines;
  }

  paused(g: Game): void {
    this.page = () => this.paused(g);
    // The level of every active mutation.
    const worn = g.owned;
    const cards = el('input', 'switch');
    cards.type = 'checkbox';
    cards.id = 'pause-cards';
    cards.setAttribute('role', 'switch');
    cards.checked = g.cards;
    cards.addEventListener('change', () => {
      this.actions.click();
      this.actions.cards(cards.checked);
    });
    const label = el('label', '', t('pause.cards'));
    label.htmlFor = cards.id;
    const again = (): void => this.actions.resume();
    const active = MUTATIONS.filter((m) => worn.has(m.id))
      .sort((a, b) => b.tier - a.tier)
      .map((m) => {
        const n = worn.get(m.id)!;
        return el('li', '', sticker(m), el('div', '', el('strong', '', t(`mutation.${m.id}`)), m.max > 1 ? el('small', '', n === m.max ? t('pause.level_top') : t('pause.level', { n, all: m.max })) : null, el('p', '', effectText(m, n, g.rules.hunger))));
      });
    this.open(
      'dialog',
      again,
      el(
        'div',
        'slip',
        el('h2', '', lettering(t('pause.title'))),
        el('p', '', tip(g.rules.hunger)),
        g.rules.hunger ? null : el('p', 'aside', t('pause.endless')),
        this.button(t('pause.resume'), 'primary', again, true),
        this.actions.updateReady() ? el('p', 'aside', t('pause.update')) : null,
        this.actions.updateReady() ? this.button(t('pause.update_do'), 'link', () => this.actions.update()) : null,
        el('div', 'links', this.button(t('page.permits'), 'link', () => this.permits(() => this.paused(g))), this.button(t('page.settings'), 'link', () => this.settings(() => this.paused(g))), this.button(t('pause.end'), 'link', () => this.actions.quit())),
        el('div', 'line mode', el('div', '', label, el('small', '', t(g.pure ? 'pause.cards_pure' : 'pause.cards_note'))), cards),
        active.length > 0 ? el('h3', '', t('pause.worn')) : null,
        active.length > 0 ? el('ul', 'worn', ...active) : null,
      ),
    );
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
    const row = el('div', 'copies');
    g.choice!.forEach((m, i) => {
      const have = g.owned.get(m.id) ?? 0;
      const evolved = m.from !== null;
      const step = m.treat ? t('cards.treat') : have > 0 ? t('cards.upgrade', { n: have + 1 }) : evolved ? null : this.save.feats.mutations.includes(m.id) ? null : t('cards.fresh');
      const b = el(
        'button',
        `copy c${i}${evolved ? ' evolved' : ''}`,
        sticker(m),
        el('strong', '', t(`mutation.${m.id}`)),
        el('span', 'about', el('span', '', t(`album.${m.kind}`)), rarity(m)),
        el('span', 'effect', effectText(m, have + 1, g.rules.hunger)),
        el('em', '', m.from ? t('cards.grown', { one: t(`mutation.${m.from[0]}`), two: t(`mutation.${m.from[1]}`) }) : t(`mutation.${m.id}_remark`)),
        step ? el('span', `step${have > 0 ? ' up' : ''}`, have > 0 ? icon(ICON.up) : null, step) : null,
      );
      b.type = 'button';
      b.addEventListener('click', () => this.actions.choose(m));
      row.append(b);
    });
    const again = el('button', 'again', icon(ICON.again), el('span', '', g.rerolls > 1 ? t('cards.again_left', { n: g.rerolls }) : t('cards.again')), el('small', '', t('cards.again_note')));
    again.type = 'button';
    again.addEventListener('click', () => this.actions.reroll());
    // A thumb that was steering, or a key that was being tapped, must not pick a card by accident.
    const stay = el('button', 'again stay', icon(ICON.back), el('span', '', t('cards.stay')), el('small', '', t(g.choice!.some((m) => m.treat) ? 'cards.stay_treat' : 'cards.stay_note')));
    stay.type = 'button';
    stay.addEventListener('click', () => this.actions.stay());
    const none = this.button(t('cards.enough'), 'link enough', () => this.actions.cards(false));
    const table = el('div', 'table', row, el('div', 'others', g.rerolls > 0 ? again : null, stay), none);
    table.inert = true;
    this.open('mutate', null, el('div', 'mutate-head', el('h2', '', lettering(t('cards.title'), { weight: 1.2 })), el('p', '', g.gifted ? t('cards.gift') : t('cards.level', { n: g.level }))), table);
    this.seatGuide();
    window.setTimeout(() => {
      table.inert = false;
      if (this.keyboard && table.isConnected) table.querySelector('button')?.focus({ preventScroll: true });
    }, FRESH);
  }

  /** Every mutation there is: what it does if it has been worn once, and a hint if not. */
  private collection(): void {
    this.page = () => this.collection();
    const back = (): void => this.title();
    const found = new Set(this.save.feats.mutations);
    const sheet: Child[] = [];
    const page = (title: string, all: readonly Mutation[]): void => {
      if (all.length === 0) return;
      const rows = all.map((m) => {
        const known = found.has(m.id);
        // The halves of an evolved one are named once they have been worn themselves.
        const [one, two] = (m.from ?? []).filter((k) => found.has(k)).map((k) => t(`mutation.${k}`));
        const from = !m.from ? '' : one && two ? t('album.both_seen', { one, two }) : one ? t('album.one_seen', { one }) : t('album.two_unseen');
        const line = known ? effectText(m, 1) : from || t(`mutation.${m.id}_remark`);
        return el('li', known ? '' : 'hidden-one', sticker(m, known), el('div', '', el('strong', '', t(known ? `mutation.${m.id}` : 'album.unseen')), rarity(m), el('p', '', line), known && m.max > 1 ? el('small', '', t('album.top', { n: m.max, effect: effectText(m, m.max) })) : null, known && from ? el('small', '', from) : null));
      });
      sheet.push(el('h3', '', title), el('ul', 'album', ...rows));
    };
    for (const k of KINDS) page(t(`album.${k}`), MUTATIONS.filter((m) => m.kind === k && !m.from));
    page(t('album.evolved'), MUTATIONS.filter((m) => m.from));
    const n = MUTATIONS.filter((m) => found.has(m.id)).length;
    const all = MUTATIONS.length;
    const head = el('p', 'aside', n === 0 ? t('album.none') : n === all ? t('album.all', { n }) : t('album.some', { n, all }));
    this.open('sheet collection', back, this.header(t('page.mutations'), back), head, ...sheet);
  }

  /** The places there are few of: a silhouette and a hint until one has been found, in any run. */
  private places(): void {
    this.page = () => this.places();
    const back = (): void => this.title();
    const { areas, n } = this.save.feats;
    const rows = FINDS.map((k) => {
      const known = areas.includes(k);
      const times = n[FATE[k]];
      return el('li', '', icon(svg(`<path d="${DISTRICT_PATH[k]}"/>`), `icon sticker place${known ? '' : ' unknown'}`), el('div', '', el('strong', '', t(known ? `area.${k}` : 'finds.unseen')), el('p', '', t(known ? `area.${k}_note` : `finds.${k}_hint`)), known && times > 0 ? el('small', '', t(`finds.${k}_fate`, { n: times })) : null));
    });
    const found = FINDS.filter((k) => areas.includes(k)).length;
    const all = FINDS.length;
    const head = el('p', 'aside', found === 0 ? t('finds.none') : found === all ? t('finds.all') : t('finds.some', { n: found, all }));
    this.open('sheet collection', back, this.header(t('page.finds'), back), head, el('ul', 'album', ...rows));
  }

  over(i: OverInfo): void {
    this.page = () => this.over(i);
    const facts = el('dl', 'sums');
    const add = (k: Plain, v: string): void => facts.append(el('dt', '', t(k)), el('dd', '', v));
    add('over.people', i.aboard > 0 ? t('over.people_aboard', { n: i.people, aboard: i.aboard }) : number(i.people));
    add('over.time', clockText(i.time));
    add('over.widest', metres(i.radius));
    add('over.reached', t('over.reached_day', { n: i.day }));
    if (i.biggest) add('over.biggest', t(`thing.${i.biggest}`));
    add('over.meals', number(i.meals));
    if (i.downs > 0) add('over.downs', number(i.downs));
    if (i.corks > 0) add('over.corks', number(i.corks));
    if (i.city) add('over.city', i.city);
    add('mode.label', t(`mode.${i.mode}`));
    const rank = i.rank === 1 ? t('over.first') : i.rank > 1 ? t('over.rank', { n: i.rank }) : t('over.best', { n: i.best });
    this.open(
      'dialog',
      () => this.actions.quit(),
      el(
        'div',
        'slip report',
        el('h2', '', lettering(t(i.corked ? 'over.title_corked' : modeOf(i.mode).hunger ? 'over.title' : 'over.title_left'))),
        el('p', 'total', number(i.score)),
        el('p', 'rank', rank),
        el('p', 'epitaph', t(i.epitaph)),
        facts,
        i.stamped.length > 0 ? stampLine(i.stamped) : null,
        ...i.unlocked.map((l) => el('p', 'unlock', swatch(l), el('span', '', t('over.look', { look: t(`look.${l.id}`) })))),
        this.button(t('over.again'), 'primary', () => this.actions.start(), true),
        el('div', 'links', this.button(t('over.quit'), 'link', () => this.actions.quit())),
      ),
    );
  }

  message(title: string, note: string, action?: [string, () => void]): void {
    this.open('dialog', null, el('div', 'slip', el('h2', '', lettering(title)), el('p', '', note), action ? this.button(action[0], 'primary', action[1], true) : null));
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
    if (e.code === 'KeyR' && !e.metaKey && !e.ctrlKey && !e.altKey) return void this.screen.querySelector<HTMLButtonElement>('.again:not(.stay)')?.click();
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n >= 0) cards[n]?.click();
    const at = [...cards].indexOf(document.activeElement as HTMLButtonElement);
    if (e.code === 'ArrowRight' || e.code === 'ArrowDown') cards[(at + 1) % cards.length]!.focus();
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') cards[(at + cards.length - 1) % cards.length]!.focus();
  }
}
