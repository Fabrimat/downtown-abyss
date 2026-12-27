/** Screens and heads-up display, as plain DOM on top of the canvas. */
import { LOOKS, lookById, type Look } from '../looks';
import { ALL_STAMPS, GROUPS, PERMITS, countStamps, goalText, numberText, stampOf, tally, type Grant, type Group, type Live, type Permit } from '../permits';
import type { Kept, State } from '../kept';
import { WORLD, type RunRecord, type Save, type Settings } from '../save';
import { CATEGORIES } from '../sim/archetypes';
import { clamp } from '../core/math';
import { distanceText, heading } from '../sim/atlas';
import { CABLE, CABLE_BIG, type Airlift } from '../sim/airlift';
import { dayAt, type Game } from '../sim/game';
import { radiusForMass } from '../sim/rules';
import { ZOOM } from '../sim/lens';
import { KINDS, MUTATIONS, mutationName, type Mutation } from '../sim/mutations';
import { el, icon, onPress, type Child } from './dom';
import { SEASONS, nextSeason, type Season } from '../sim/seasons';
import { CATEGORY_ICON, CATEGORY_NAME, ICON, SEASON_ICON } from './icons';
import { lettering } from './lettering';
import { KIND_NAME, rarity, sticker } from './mutations';
import { PERMIT_ICON, SEALED_ICON } from './permit-icons';
import { known, tools, turn } from '../tools';
import { BUILD_LABEL, type Found } from '../update';
import { LEVEL_TEXT, SEASON_NAME, tip } from './texts';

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
  update(): void;
  /** Looks for a new version. */
  check(): Promise<Found>;
  updateReady(): boolean;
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
}

export interface OfflineInfo {
  text: string;
  /** Another attempt makes sense. */
  retry: boolean;
  /** Sounds that could not be loaded. */
  silent: readonly string[];
  install: 'ask' | 'apple' | 'none';
}

export interface OverInfo {
  score: number;
  best: number;
  rank: number;
  time: number;
  radius: number;
  day: number;
  biggest: string;
  meals: number;
  /** People swallowed, and how many of them were inside something. */
  people: number;
  aboard: number;
  downs: number;
  corks: number;
  relaxed: boolean;
  city: string;
  epitaph: string;
  unlocked: Look[];
  /** Stamps of this run. */
  stamped: Grant[];
}

export function clockText(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export const metres = (r: number): string => `${r.toFixed(1)} m`;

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

const stampsText = (n: number): string => (n === 1 ? '1 stamp' : `${n} stamps`);

/** The stamp of a permit in the colour of its step. */
const seal = (p: Permit, step: number): HTMLElement => el('span', `seal ${step > 0 ? stampOf(p, step) : 'blank'}`, icon(PERMIT_ICON[p.id] ?? ICON.lock));

/** The one to show when there is room for a single picture. */
const best = (news: readonly Grant[]): Grant => news.reduce((a, b) => (b.step > a.step ? b : a));

/** All stamps of a run on one line. */
const stampLine = (news: readonly Grant[]): HTMLElement => {
  const names = [...new Set(news.map((g) => g.permit.name))];
  const top = best(news);
  const rest = names.length > 3 ? ` and ${names.length - 3} more` : '';
  return el('p', 'unlock', seal(top.permit, top.step), el('span', '', `${stampsText(news.reduce((n, g) => n + g.stamps, 0))} in this run: ${names.slice(0, 3).join(', ')}${rest}`));
};

const grantText = (news: readonly Grant[]): [string, string] => {
  // Two short lines: the hole is not far below.
  if (news.length > 1) return [`${news.length} permits stamped`, `${best(news).permit.name} and ${news.length - 1} more`];
  const { permit, step } = news[0]!;
  const stamp = stampOf(permit, step);
  return [permit.name, stamp === 'plain' ? 'Permit issued' : stamp === 'great' ? 'Great seal' : `Stamped in ${stamp}`];
};

const POPS = 12;

interface Slip {
  title: string;
  note: string;
  kind: 'plain' | 'pink' | 'yellow';
}

/** Seconds a slip stays, alone and when others are waiting. */
const SLIP_TIME = 3.3;
const SLIP_BUSY = 1.9;
/** Milliseconds before new cards can be picked. */
const FRESH = 500;

export class Ui {
  private readonly root: HTMLElement;
  private readonly hud: HTMLElement;
  private readonly screen: HTMLElement;
  private readonly notices: HTMLElement;
  /** One slip at a time goes in here. */
  private readonly slot = el('div');
  private readonly score = el('output', 'score');
  private readonly size = el('span', 'size');
  private readonly crowdCount = el('b', '', '0');
  private readonly crowd = el('span', 'crowd', icon(CATEGORY_ICON.people), this.crowdCount);
  private readonly season = el('span', 'season');
  private readonly folk = el('span', 'folk');
  private folkSum = 0;
  private folkUntil = 0;
  private relaxed = false;
  private readonly bite = el('div', 'gauge slim bite');
  private readonly biteLabel = el('span', 'bite-label');
  private readonly biteFill = el('i');
  private readonly hungerFill = el('i');
  private readonly hungerBar: HTMLElement;
  private readonly diet = el('div', 'diet');
  private readonly plates: HTMLElement[] = [];
  private readonly multiplier = el('b', 'multiplier');
  private readonly chainFill = el('i');
  private readonly caseFile = el('span', 'case');
  private readonly file = el('button', 'file', el('span', 'caption', 'Department'), this.caseFile);
  /** Operation Cork: bites taken, and how long the budget lasts. */
  private readonly plan = el('div', 'plan');
  private readonly planBites = el('span', 'plan-bites');
  private readonly planTime = el('b');
  private readonly tug = el('div', 'tug');
  private readonly tugFill = el('i');
  private readonly tugTime = el('i');
  private readonly heave = el('div', 'heave', el('i'), el('i'), el('i'));
  private readonly stamps: HTMLElement[] = [];
  /** Gulps in reserve, and the dish of the day. */
  private readonly spare = el('b', 'spare');
  private readonly today = el('div', 'today');
  private readonly gulpButton: HTMLButtonElement;
  private readonly stick = el('div', 'stick', el('i'));
  private readonly arrow = el('div', 'arrow', el('i'));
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
  private readonly shown: Record<string, string> = {};
  /** Focus is only moved for people who use a keyboard, so touch never sees a focus ring. */
  private keyboard = false;
  /** Called by Escape or the back button of the current screen. */
  private onBack: (() => void) | null = null;

  constructor(
    parent: HTMLElement,
    private readonly actions: Actions,
    private readonly save: Save,
  ) {
    this.root = parent;
    const pause = el('button', 'round pause', icon(ICON.pause));
    pause.type = 'button';
    pause.setAttribute('aria-label', 'Pause');
    onPress(pause, () => this.actions.pause());

    this.gulpButton = el('button', 'round gulp', icon(ICON.gulp), el('span', 'gulp-label', 'Gulp'), this.spare);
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

    const map = el('button', 'round chart', icon(ICON.map));
    map.type = 'button';
    map.setAttribute('aria-label', 'City map');
    this.course = el('button', 'course', this.courseArrow, this.courseText);
    this.course.type = 'button';
    this.course.hidden = true;
    for (const b of [map, this.course]) onPress(b, () => this.actions.map());

    this.hungerBar = el('div', 'gauge hunger', this.hungerFill);
    this.hungerBar.setAttribute('role', 'meter');
    this.hungerBar.setAttribute('aria-label', 'Fullness');
    this.hungerBar.setAttribute('aria-valuemin', '0');
    this.hungerBar.setAttribute('aria-valuemax', '100');
    this.bite.append(this.biteFill);

    const row = el('div', 'plates');
    for (const c of CATEGORIES) {
      const p = el('span', 'plate', icon(CATEGORY_ICON[c]));
      p.title = CATEGORY_NAME[c];
      this.plates.push(p);
      row.append(p);
    }
    this.diet.append(this.multiplier, row, el('div', 'gauge slim chain', this.chainFill));

    for (let k = 1; k <= 5; k++) {
      const s = el('span', 'stamp', String(k));
      this.stamps.push(s);
      this.caseFile.append(s);
    }
    this.file.type = 'button';
    // Touches go through to the steering, which sorts out the calm taps. This is for everything else.
    this.file.addEventListener('click', () => this.actions.department());
    this.plan.append(el('strong', '', 'Operation Cork'), this.planBites, el('span', '', 'Budget left ', this.planTime));
    this.tug.append(el('strong', '', 'Pull away!'), el('div', 'gauge', this.tugFill), el('div', 'gauge slim', this.tugTime));
    this.alarm.append(this.alarmText, this.alarmCount);
    this.grantSlip.hidden = true;
    this.notices = el('div', 'notices', this.slot, this.grantSlip);
    this.live.setAttribute('aria-live', 'polite');

    this.hud = el(
      'div',
      'hud',
      el('div', 'top', el('div', 'tally', el('div', 'row head', this.score, this.crowd, this.season), el('div', 'row fullness', el('span', 'caption', 'Fullness'), this.hungerBar), el('div', 'row', this.size, this.biteLabel), this.bite), pause),
      this.diet,
      el('div', 'tape'),
      this.plan,
      this.notices,
      this.banner,
      this.alarm,
      this.tug,
      this.heave,
      this.arrow,
      el('div', 'bottom', el('div', 'desk', this.today, this.file), el('div', 'hands', this.course, map, this.gulpButton)),
      this.flag,
    );
    for (let k = 0; k < POPS; k++) {
      const p = el('span', 'pop');
      this.pops.push({ el: p, busy: 0 });
      this.hud.append(p);
    }
    this.hud.append(this.folk);
    this.fresh = el('button', 'fresh', el('strong', '', 'New version'), el('span', '', 'Tap to switch now, or finish this run first'));
    this.fresh.type = 'button';
    this.fresh.tabIndex = -1;
    this.fresh.hidden = true;
    this.fresh.addEventListener('click', () => this.actions.update());
    this.hud.append(this.fresh);
    this.crowd.setAttribute('role', 'img');
    this.season.setAttribute('role', 'img');
    this.screen = el('div', 'screen');
    this.root.append(this.stick, this.hud, this.screen, this.live);
    this.hud.hidden = true;
    this.applySettings();
    window.addEventListener('keydown', () => (this.keyboard = true), true);
    window.addEventListener('pointerdown', () => (this.keyboard = false), true);
    window.addEventListener('keydown', (e) => this.keys(e));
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
    this.set(this.score, 'score', g.score.toLocaleString('en'));
    this.set(this.size, 'size', metres(g.hole.r));
    const people = g.counts.people;
    if (this.shown['crowd'] !== String(people)) {
      this.set(this.crowdCount, 'crowd', String(people));
      this.crowd.setAttribute('aria-label', `People swallowed: ${people}`);
      this.crowd.classList.remove('go');
      if (people > 0) {
        void this.crowd.offsetWidth;
        this.crowd.classList.add('go');
      }
    }
    if (this.shown['season'] !== g.season) {
      this.shown['season'] = g.season;
      this.season.replaceChildren(icon(SEASON_ICON[g.season]));
      this.season.setAttribute('aria-label', SEASON_NAME[g.season]);
    }
    const snowy = String(g.weather.snow > 0.4);
    if (this.shown['snowy'] !== snowy) {
      this.shown['snowy'] = snowy;
      this.hud.classList.toggle('snowy', snowy === 'true');
    }
    const hunger = Math.round(g.hunger);
    this.style(this.hungerFill, 'hunger', 'transform', `scaleX(${hunger / 100})`);
    if (this.shown['aria'] !== String(hunger)) {
      this.shown['aria'] = String(hunger);
      this.hungerBar.setAttribute('aria-valuenow', String(hunger));
    }
    if (this.relaxed !== g.relaxed) {
      this.relaxed = g.relaxed;
      this.hud.classList.toggle('relaxed', g.relaxed);
    }
    this.hungerBar.classList.toggle('low', g.hunger < 25);
    const next = g.nextBite;
    this.bite.hidden = this.biteLabel.hidden = !next;
    if (next) {
      this.set(this.biteLabel, 'bite', `Next bite: ${next.label}`);
      this.style(this.biteFill, 'biteFill', 'transform', `scaleX(${next.progress.toFixed(2)})`);
    }
    const chain = g.chain;
    const on = chain.count > 1;
    this.diet.classList.toggle('on', on);
    if (on) {
      this.set(this.multiplier, 'mult', `x${chain.multiplier}`);
      this.style(this.chainFill, 'chain', 'transform', `scaleX(${Math.max(0, chain.timer / chain.span).toFixed(2)})`);
    }
    CATEGORIES.forEach((c, i) => this.plates[i]!.classList.toggle('full', chain.has(c)));
    const level = g.attentionLevel;
    if (this.shown['case'] !== String(level)) {
      this.shown['case'] = String(level);
      this.stamps.forEach((s, i) => s.classList.toggle('on', i < level));
      this.file.setAttribute('aria-label', `Department attention: ${level} of 5. Read the case file`);
    }
    const ready = g.gulpWait <= 0;
    this.gulpButton.classList.toggle('ready', ready);
    this.style(this.gulpButton, 'gulp', '--wait', (g.gulpWait / g.gulpCooldown).toFixed(2));

    const { spare, dish } = g.organs;
    if (this.shown['spare'] !== String(spare)) {
      this.set(this.spare, 'spare', String(spare));
      this.spare.hidden = spare === 0;
      this.gulpButton.setAttribute('aria-label', spare > 0 ? `Gulp, ${spare} in reserve` : 'Gulp');
    }
    if (this.shown['dish'] !== String(dish)) {
      this.shown['dish'] = String(dish);
      this.today.hidden = dish === null;
      if (dish) this.today.replaceChildren(icon(CATEGORY_ICON[dish]), el('span', '', `Today: ${CATEGORY_NAME[dish].toLowerCase()}`));
    }

    const closing = g.hunger <= 0 && !g.over;
    this.alarm.classList.toggle('on', closing);
    const now = performance.now();
    const quiet = closing || now < this.bannerUntil;
    this.notices.classList.toggle('quiet', quiet);
    // A slip only ages while it can be read. Time spent paused shows up as one long gap.
    const passed = this.hud.classList.contains('away') ? 0 : Math.min(0.25, (now - this.slipClock) / 1000);
    if (this.slip && !quiet) this.slip.age += passed;
    if (!quiet) this.grantAge += passed;
    this.slipClock = now;
    this.turnSlip();
    this.turnGrant();
    if (closing) {
      this.set(this.alarmText, 'alarm', 'Closing up! Eat something');
      this.set(this.alarmCount, 'alarmN', String(Math.max(0, Math.ceil(g.closing))));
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
      if (town) this.live.textContent = `Little to eat here. The next town: ${distanceText(Math.hypot(town.x - g.hole.x, town.z - g.hole.z))} ${heading(town.x - g.hole.x, town.z - g.hole.z)}`;
    }
  }

  /** Progress of the operation, and which way to pull while the cable is taut. */
  private siege(g: Game, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
    const { air, lid } = g.crews;
    const { siege } = air;
    const on = siege.phase === 'on';
    if (this.shown['plan'] !== String(on)) {
      this.shown['plan'] = String(on);
      this.hud.classList.toggle('besieged', on);
    }
    if (on) {
      const key = `${siege.bites}/${siege.need}`;
      if (this.shown['bites'] !== key) {
        this.shown['bites'] = key;
        this.planBites.replaceChildren(...Array.from({ length: siege.need }, (_, k) => el('i', k < siege.bites ? 'gone' : '')));
      }
      this.set(this.planTime, 'budget', clockText(Math.max(0, Math.ceil(siege.t))));
    }
    const tug = lid.phase === 'tug';
    this.tug.classList.toggle('on', tug);
    this.heave.classList.toggle('on', tug);
    this.diet.classList.toggle('aside', tug);
    if (!tug) return;
    this.style(this.tugFill, 'strain', 'transform', `scaleX(${air.strain.toFixed(2)})`);
    this.style(this.tugTime, 'cable', 'transform', `scaleX(${Math.max(0, lid.t / (lid.big ? CABLE_BIG : CABLE)).toFixed(2)})`);
    // Arrows on the street, on the side away from the helicopter.
    const h = g.hole;
    const a = Number.isNaN(air.pullFrom) ? 0 : air.pullFrom + Math.PI;
    const p = this.spot;
    project(h.x + Math.cos(a) * h.r * 1.5, h.z + Math.sin(a) * h.r * 1.5, p);
    const { x, y } = p;
    project(h.x + Math.cos(a) * h.r * 2.5, h.z + Math.sin(a) * h.r * 2.5, p);
    this.heave.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(p.y - y, p.x - x).toFixed(3)}rad)`;
  }

  /** Is this point on the stamps of the Department? */
  onStamps(x: number, y: number): boolean {
    const b = this.file.getBoundingClientRect();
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
    f.textContent = this.folkSum === 1 ? '1 person' : `${this.folkSum} people`;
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
    const e = el('div', `notice ${q.kind}`, el('strong', '', q.title), el('span', '', q.note));
    this.slot.replaceChildren(e);
    this.slip = { title: q.title, note: q.note, el: e, age: 0 };
    this.live.textContent = `${q.title}. ${q.note}`;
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
    this.live.textContent = `${title}. ${note}`;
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
  heading(goal: { x: number; z: number; name: string } | null, from: { x: number; z: number }, project: (x: number, z: number, out: { x: number; y: number }) => boolean): void {
    const on = goal !== null;
    if (on !== this.bound) {
      this.bound = on;
      this.course.hidden = !on;
      this.flag.classList.remove('on');
    }
    if (!goal) return;
    const dx = goal.x - from.x;
    const dz = goal.z - from.z;
    const text = distanceText(Math.hypot(dx, dz));
    if (this.shown['course'] !== text) {
      this.set(this.courseText, 'course', text);
      this.course.setAttribute('aria-label', `${goal.name}, ${text} ${heading(dx, dz)}. Open the map`);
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
    this.live.textContent = 'A new version is ready. You can switch in the pause menu, or finish this run first.';
    setTimeout(() => (this.fresh.hidden = true), 9000);
  }

  showHud(on: boolean): void {
    this.hud.hidden = !on;
    if (!on) this.stick.classList.remove('on');
    this.slot.replaceChildren();
    this.queue.length = 0;
    this.slip = null;
    this.grants.length = 0;
    this.grantSlip.hidden = true;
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
    this.onBack = null;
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
    const s = this.save.settings;
    const best = el('p', 'best');
    const note = el('small', '', '');
    const refresh = (): void => {
      const top = (s.hunger ? this.save.records : this.save.relaxed)[0];
      best.textContent = top ? `${s.hunger ? 'Best so far' : 'Best relaxed run'}: ${top.score.toLocaleString('en')}` : '';
      best.hidden = !top;
      note.textContent = s.hunger ? 'Keep eating, or be filled in' : 'Relaxed: no hunger and no end';
    };
    const hunger = this.toggle('hunger', () => {
      this.actions.settings(s);
      refresh();
    });
    hunger.id = 'title-hunger';
    note.id = 'title-hunger-note';
    hunger.setAttribute('aria-describedby', note.id);
    const label = el('label', '', 'Hunger');
    label.htmlFor = hunger.id;
    refresh();
    const cardNote = el('small', '', '');
    cardNote.id = 'title-cards-note';
    const sayCards = (): void => void (cardNote.textContent = s.cards ? 'Pick one at every new level' : 'None: you stay as you are');
    const cards = this.toggle('cards', () => {
      this.actions.settings(s);
      sayCards();
    });
    cards.id = 'title-cards';
    cards.setAttribute('aria-describedby', cardNote.id);
    const cardLabel = el('label', '', 'Mutations');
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
        el('p', 'pitch', 'You are a very young hole under a very large city. Eat it, one street at a time.'),
        this.save.world < WORLD ? el('p', 'news', el('strong', '', 'New map. '), 'Curved streets, rivers, sea, hills and mountains. A city name you used before now builds a different city. Your records are kept.') : null,
        old.length > 0 ? el('p', 'news', el('strong', '', `${stampsText(old.reduce((n, g) => n + g.stamps, 0))} for your earlier runs. `), 'See Permits.') : null,
        spoilt ? el('p', 'news', el('strong', '', 'Your last run could not come along. '), spoilt === 'city' ? 'This version builds the city in another way. Its score is in your records.' : 'There is no complete copy of it on this device. Its score is in your records.') : null,
        ...(left ? this.goOn(left) : [this.button('Open up', 'primary', () => this.actions.start(), true)]),
        el('div', 'line mode', el('div', '', label, note), hunger),
        el('div', 'line mode', el('div', '', cardLabel, cardNote), cards),
        this.seasons(),
        el(
          'div',
          'links',
          this.button('Permits', 'link', () => this.permits(() => this.title())),
          this.button('Mutations', 'link', () => this.collection()),
          this.button('Looks', 'link', () => this.looks()),
          this.button('Records', 'link', () => this.records()),
          this.button('Settings', 'link', () => this.settings(() => this.title())),
        ),
        best,
      ),
    );
  }

  /** The run that was left, and the way to a new one. The settings below are for the new one. */
  private goOn({ run, city }: Kept): HTMLElement[] {
    const score = run.score.toLocaleString('en');
    const about = el('p', 'left', `${score} points, ${metres(radiusForMass(run.mass))}, day ${dayAt(run.time)}${city ? `, ${city}` : ''}${run.relaxed ? ', relaxed' : ''}`);
    about.id = 'title-left';
    const go = this.button('Continue', 'primary', () => this.actions.goOn(), true);
    go.setAttribute('aria-describedby', about.id);
    const anew = this.button('New run', 'link', () =>
      this.ask('Start a new run?', [`The run you left ends here. Its ${score} points go to your records.`], 'Start a new one', () => this.title(), () => this.actions.start()),
    );
    return [go, about, el('div', 'links', anew)];
  }

  /** Five small signs: whatever comes next, or one season for good. The city behind them turns at once. */
  private seasons(): HTMLElement {
    const s = this.save.settings;
    const note = el('small', '', '');
    const row = el('div', 'seasons');
    row.setAttribute('role', 'radiogroup');
    row.setAttribute('aria-label', 'Season');
    const refresh = (): void => {
      note.textContent = s.season === 'next' ? `${SEASON_NAME[nextSeason(this.save.season)]} is next` : `Always ${s.season}`;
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
    add('next', 'The next season each time', ICON.next);
    for (const k of SEASONS) add(k, SEASON_NAME[k], SEASON_ICON[k]);
    refresh();
    return el('div', 'line mode', el('div', '', el('b', '', 'Season'), note), row);
  }

  /** A switch for one of the yes or no settings. */
  private toggle(key: 'haptics' | 'shake' | 'marks' | 'charms' | 'bigText' | 'hunger' | 'cards', changed: () => void): HTMLInputElement {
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
    b.setAttribute('aria-label', 'Back');
    b.addEventListener('click', () => {
      this.actions.back();
      back();
    });
    return el('header', '', b, el('h2', '', lettering(text)));
  }

  private looks(): void {
    const back = (): void => this.title();
    const list = el('div', 'looks');
    for (const l of LOOKS) {
      const open = l.unlocked(this.save);
      const [have, need] = l.progress(this.save);
      const b = el('button', 'look', swatch(l), el('strong', '', l.name), el('span', 'goal', open ? (this.save.look === l.id ? 'Wearing it now' : 'Tap to wear') : `${l.goal} (${Math.min(have, need)}/${need})`));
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
      list.append(b);
    }
    this.open('sheet', back, this.header('Looks', back), list, el('p', 'aside', 'Size and days only count in runs with hunger.'));
  }

  /** Everything the Department has issued, and what it is still waiting for. */
  private permits(back: () => void): void {
    const issued = this.save.permits;
    const t = tally(this.save, this.actions.live());
    const total = countStamps(issued);
    const out: HTMLElement[] = [];
    for (const group of Object.keys(GROUPS) as Group[]) {
      const all = PERMITS.filter((p) => p.group === group);
      const list = el('ul', 'permits');
      for (const p of all) {
        const step = issued[p.id] ?? 0;
        if (group === 'sealed' && step === 0) {
          list.append(el('li', 'permit shut', el('span', 'seal', icon(SEALED_ICON)), el('div', '', el('strong', '', 'Sealed file'), el('p', '', 'Nobody will tell you what is in it'))));
          continue;
        }
        const done = step === p.steps.length;
        const next = p.steps[Math.min(step, p.steps.length - 1)]!;
        const have = Math.min(p.have(t), next);
        const words = el('div', '', el('strong', '', p.name), step > 0 && p.steps.length === 1 ? el('span', 'sr-only', 'Issued') : null, el('p', '', goalText(p, done ? step : step + 1)));
        if (step > 0) words.append(el('em', '', p.remark));
        if (!done && next > 1) {
          const bar = el('i');
          bar.style.transform = `scaleX(${(have / next).toFixed(3)})`;
          words.append(el('div', 'progress', el('div', 'gauge slim', bar), el('span', '', `${numberText(p, have)} of ${numberText(p, next)}`)));
        }
        if (p.steps.length > 1) {
          const dots = el('span', 'dots', ...p.steps.map((_, k) => el('i', k < step ? stampOf(p, k + 1) : '')));
          dots.setAttribute('role', 'img');
          dots.setAttribute('aria-label', `${step} of ${p.steps.length} stamps`);
          words.append(dots);
        }
        list.append(el('li', `permit${step > 0 ? ' has' : ''}`, seal(p, step), words));
      }
      const got = all.reduce((n, p) => n + (issued[p.id] ?? 0), 0);
      const of = all.reduce((n, p) => n + p.steps.length, 0);
      out.push(el('h3', 'permit-group', GROUPS[group], el('small', '', `${got} of ${of}`)), list);
    }
    const bar = el('i');
    bar.style.transform = `scaleX(${(total / ALL_STAMPS).toFixed(3)})`;
    this.open('sheet permit-page', back, this.header('Permits', back), el('div', 'permit-total', el('p', '', el('b', '', `${total} of ${ALL_STAMPS}`), ' stamps'), el('div', 'gauge slim', bar), el('p', 'aside', 'New looks come with 10, 25 and 45 stamps')), ...out);
  }

  /** Moving all progress to another device or address, and throwing it away. */
  private progress(back: () => void): void {
    const again = (): void => this.progress(back);
    const state = el('p', 'aside');
    state.setAttribute('role', 'status');
    const text = el('textarea', 'code');
    text.rows = 4;
    text.spellcheck = false;
    text.setAttribute('aria-label', 'Text with your progress');
    text.placeholder = 'Paste the text from the other device here';
    const copy = this.button('Copy as text', 'link', () => {
      const code = this.actions.copyOut();
      const done = (): string => (state.textContent = 'Copied. Paste it on the other device, on this same page');
      const byHand = (): void => {
        text.value = code;
        text.select();
        state.textContent = 'Copy the marked text below, then paste it on the other device';
      };
      if (!navigator.clipboard) return byHand();
      navigator.clipboard.writeText(code).then(done, byHand);
    });
    const file = this.button('Save as file', 'link', () => {
      this.actions.fileOut();
      state.textContent = 'The file is with your downloads';
    });
    const take = (code: string): void => {
      const by = this.actions.read(code);
      if (!by) {
        state.textContent = 'This is not a complete copy of your progress. Nothing has changed';
        return;
      }
      const line = ({ save: s, kept }: State): string => {
        const top = Math.max(0, ...[...s.records, ...s.relaxed].map((r) => r.score));
        return `${s.totals.runs.toLocaleString('en')} runs, best ${top.toLocaleString('en')}, ${stampsText(countStamps(s.permits))}${kept ? `, and a run to continue with ${kept.run.score.toLocaleString('en')} points` : ''}`;
      };
      this.ask('Replace progress?', [`The copy: ${line(by)}.`, `On this device: ${line({ save: this.save, kept: this.actions.left() })}. It will be gone.`], 'Replace it', again, () => {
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
      this.header('Progress', back),
      el('p', 'aside', 'Records, permits, looks, settings and the run you left are kept on this device only. Take them along when you move to another device or address.'),
      el('h3', '', 'Take along'),
      el('div', 'links start', copy, file),
      el('h3', '', 'Bring in'),
      text,
      el('div', 'links start', this.button('Use this text', 'link', () => take(text.value)), this.button('Choose a file', 'link', () => pick.click()), pick),
      state,
      el('h3', '', 'Start over'),
      el('div', 'links start', this.button('Delete all progress', 'link', () => {
        this.ask('Delete everything?', ['Records, permits, looks and the run you left will be gone. Settings stay as they are.', 'This cannot be undone.'], 'Delete it', again, () => {
          this.actions.wipe();
          this.title();
        });
      })),
    );
  }

  /** A question before something that cannot be undone. The safe answer comes first. */
  private ask(title: string, lines: readonly string[], yes: string, no: () => void, run: () => void): void {
    this.open('dialog', no, el('div', 'slip', el('h2', '', lettering(title)), ...lines.map((l) => el('p', '', l)), this.button('Keep what I have', 'primary', no, true), el('div', 'links', this.button(yes, 'link', run))));
  }

  private records(): void {
    const back = (): void => this.title();
    const t = this.save.totals;
    const row = (r: RunRecord): HTMLElement => el('li', '', el('b', '', r.score.toLocaleString('en')), el('span', '', `${clockText(r.time)}, ${metres(r.radius)}${r.city ? `, ${r.city}${r.world < WORLD ? ' (old map)' : ''}` : ''}`));
    const { records, relaxed } = this.save;
    const sums = el('dl', 'sums');
    const add = (k: string, v: string): void => sums.append(el('dt', '', k), el('dd', '', v));
    add('Runs', String(t.runs));
    add('Time open', clockText(t.time));
    add('Widest', metres(t.bestRadius));
    add('Square meals', String(t.meals));
    add('Helicopters', String(t.downs));
    add('Operations beaten', String(t.corks));
    for (const c of CATEGORIES) add(CATEGORY_NAME[c], t.swallowed[c].toLocaleString('en'));
    this.open(
      'sheet',
      back,
      this.header('Records', back),
      relaxed.length && records.length ? el('h3', '', 'With hunger') : null,
      records.length ? el('ol', 'records', ...records.map(row)) : null,
      relaxed.length ? el('h3', '', 'Relaxed') : null,
      relaxed.length ? el('ol', 'records', ...relaxed.map(row)) : null,
      records.length || relaxed.length ? null : el('p', 'empty', 'No holes on file yet. Finish a run and it will be listed here.'),
      el('h3', '', 'Swallowed over the years'),
      sums,
    );
  }

  private settings(back: () => void): void {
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
    const toggle = (label: string, key: 'haptics' | 'shake' | 'marks' | 'charms' | 'bigText' | 'hunger' | 'cards', note = ''): void => line(label, this.toggle(key, commit), note);
    toggle('Hunger', 'hunger', 'Off for a relaxed run: you never starve and nobody fills you in. Applies to the next run');
    toggle('Mutations', 'cards', 'Off for runs without any: no cards at a new level. Applies to the next run');
    const choice = <T extends string>(label: string, value: T, options: readonly [T, string][], set: (v: T) => void, note = ''): void => {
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
    };
    slider('Effects', 'sound');
    slider('Music', 'music');
    slider('Ambience', 'ambience', 'Traffic, wind, water, birds');
    const refit = this.distance(line, commit);
    if ('vibrate' in navigator) toggle('Vibration', 'haptics');
    toggle('Screen shake', 'shake');
    choice('Motion', s.motion, [['auto', 'Same as device'], ['reduced', 'Reduced'], ['full', 'Full']], (v) => (s.motion = v), 'Reduced also stops shaking and bobbing');
    toggle('Signs over food', 'marks', 'An arrow fits, a cross is too big');
    toggle('Mutations on the hole', 'charms', 'Shows what you wear around the rim. The pause menu always lists it');
    toggle('Larger text', 'bigText');
    choice('Graphics', s.quality, [['auto', 'Automatic'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], (v) => {
      s.quality = v;
      commit();
      // How far the camera may go depends on it.
      refit();
    });
    const city = el('input');
    city.type = 'text';
    city.maxLength = 24;
    city.placeholder = 'Somewhere new';
    city.autocomplete = 'off';
    city.value = s.city;
    city.addEventListener('input', () => {
      s.city = city.value.trim();
      commit();
    });
    line('City name', city, 'The same name always builds the same city. Applies to the next run');
    const state = el('small', '', `This is ${BUILD_LABEL}`);
    state.setAttribute('role', 'status');
    let held = false;
    const look = this.button('Check for updates', 'link', () => {
      if (held) return this.actions.update();
      state.textContent = 'Asking the Department...';
      void this.actions.check().then((r) => {
        held = r === 'held';
        if (held) look.textContent = 'Start it now';
        state.textContent = {
          failed: `Could not reach the host. This is ${BUILD_LABEL}`,
          broken: `A new version did not arrive whole. This is still ${BUILD_LABEL}`,
          current: `Up to date. This is ${BUILD_LABEL}`,
          held: `A newer version is here already. This is still ${BUILD_LABEL}`,
          ready: 'New version found. It starts as soon as this run is over',
        }[r];
      });
    });
    // Not in the middle of a run: that one would have to end first.
    if (!this.actions.live()) form.append(el('div', 'line', el('div', '', el('b', '', 'Progress'), el('small', '', 'Take it to another device, or start over')), this.button('Open', 'link', () => this.progress(() => this.settings(back)))));
    form.append(...this.offlineLines(), el('div', 'line', el('div', '', el('b', '', 'Version'), state), look));
    // Only where somebody has opened them before.
    if (known()) form.append(el('div', 'line', el('div', '', el('b', '', 'Developer tools'), el('small', '', 'Numbers and shortcuts for testing')), this.button(tools ? 'Close' : 'Open', 'link', () => turn(!tools))));
    this.open('sheet', back, this.header('Settings', back), form);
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
    const say = (): void => i.setAttribute('aria-valuetext', `${i.value} percent`);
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
    line('Camera distance', i, ' ');
    const refit = (): void => {
      const far = this.actions.farthest();
      i.max = String(Math.round(far * 100));
      i.value = String(Math.round(Math.min(s.distance, far) * 100));
      say();
      const note = i.closest('.line')?.querySelector('small');
      if (note) note.textContent = far < ZOOM.max ? 'To the right you see more of the city. Lower graphics keep the camera a little closer' : 'To the right you see more of the city';
    };
    refit();
    return refit;
  }

  /** Brings the lines about playing offline up to date while the settings are open. */
  offlineChanged: () => void = () => undefined;

  private offlineLines(): HTMLElement[] {
    const state = el('small');
    state.setAttribute('role', 'status');
    const retry = this.button('Try again', 'link', () => {
      void this.actions.check().then(() => this.offlineChanged());
    });
    const note = el('small');
    const install = this.button('Install', 'link', () => this.actions.install());
    const lines = [el('div', 'line', el('div', '', el('b', '', 'Offline play'), state), retry), el('div', 'line', el('div', '', el('b', '', 'Install the game'), note), install)];
    this.offlineChanged = () => {
      const { text, retry: again, silent, install: way } = this.actions.offline();
      state.textContent = silent.length ? `${text}. Could not load: ${silent.join(', ')}. The next run tries again` : text;
      retry.hidden = !again;
      note.textContent = way === 'apple' ? 'Tap Share, then Add to Home Screen. In the browser, a week without a visit can delete your records' : 'It gets an icon and a window of its own';
      install.hidden = way !== 'ask';
      lines[1]!.hidden = way === 'none';
    };
    this.offlineChanged();
    return lines;
  }

  paused(g: Game): void {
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
    const label = el('label', '', 'Mutation cards');
    label.htmlFor = cards.id;
    const again = (): void => this.actions.resume();
    const active = MUTATIONS.filter((m) => worn.has(m.id))
      .sort((a, b) => b.tier - a.tier)
      .map((m) => {
        const n = worn.get(m.id)!;
        return el('li', '', sticker(m), el('div', '', el('strong', '', m.name), m.max > 1 ? el('small', '', n === m.max ? 'highest level' : `level ${n} of ${m.max}`) : null, el('p', '', m.effect(n))));
      });
    this.open(
      'dialog',
      again,
      el(
        'div',
        'slip',
        el('h2', '', lettering('Paused')),
        el('p', '', tip(this.relaxed)),
        this.relaxed ? el('p', 'aside', 'This is a relaxed run. It lasts until you end it.') : null,
        this.button('Keep eating', 'primary', again, true),
        this.actions.updateReady() ? el('p', 'aside', 'A new version is ready. You can go on with this run after switching. If the city has changed, only its score comes along.') : null,
        this.actions.updateReady() ? this.button('Switch to the new version', 'link', () => this.actions.update()) : null,
        el('div', 'links', this.button('Permits', 'link', () => this.permits(() => this.paused(g))), this.button('Settings', 'link', () => this.settings(() => this.paused(g))), this.button('End this run', 'link', () => this.actions.quit())),
        el('div', 'line mode', el('div', '', label, el('small', '', g.pure ? 'This run is still without mutations' : 'At every new level of this run')), cards),
        active.length > 0 ? el('h3', '', 'What you have become') : null,
        active.length > 0 ? el('ul', 'worn', ...active) : null,
      ),
    );
  }

  /** What each level of attention means, with the current one marked. */
  department(level: number, air: Airlift): void {
    const again = (): void => this.actions.resume();
    const list = el('ol', 'levels');
    LEVEL_TEXT.forEach(([title, note], k) => {
      const now = k + 1 === level;
      const row = el('li', now ? 'now' : k < level ? 'past' : '', el('span', `stamp${k < level ? ' on' : ''}`, String(k + 1)), el('div', '', el('strong', '', title), now ? el('em', '', 'You are here') : null, el('p', '', note)));
      if (now) row.setAttribute('aria-current', 'true');
      list.append(row);
    });
    const state = air.truce > 0 ? `The case is closed for another ${Math.ceil(air.truce)} seconds.` : level === 0 ? 'Nobody is looking for you yet.' : 'Every bite is evidence. Big ones count most. Lying low, and the night, help them forget.';
    this.open('sheet casefile', again, this.header('Case file', again), el('p', 'aside', state), list, this.button('Keep eating', 'primary', again, true));
  }

  /** The three carbon copies: pick a mutation. */
  choose(g: Game): void {
    const row = el('div', 'copies');
    g.choice!.forEach((m, i) => {
      const have = g.owned.get(m.id) ?? 0;
      const evolved = m.from !== null;
      const step = m.treat ? 'Right now' : have > 0 ? `Upgrade to level ${have + 1}` : evolved ? null : this.save.feats.mutations.includes(m.id) ? null : 'New to you';
      const b = el(
        'button',
        `copy c${i}${evolved ? ' evolved' : ''}`,
        sticker(m),
        el('strong', '', m.name),
        el('span', 'about', el('span', '', KIND_NAME[m.kind]), rarity(m)),
        el('span', 'effect', m.effect(have + 1)),
        el('em', '', m.from ? `${mutationName(m.from[0])} and ${mutationName(m.from[1])} have grown together.` : m.remark),
        step ? el('span', `step${have > 0 ? ' up' : ''}`, have > 0 ? icon(ICON.up) : null, step) : null,
      );
      b.type = 'button';
      b.addEventListener('click', () => this.actions.choose(m));
      row.append(b);
    });
    const again = el('button', 'again', icon(ICON.again), el('span', '', g.rerolls > 1 ? `Deal again (${g.rerolls} left)` : 'Deal again'), el('small', '', 'Once a run'));
    again.type = 'button';
    again.addEventListener('click', () => this.actions.reroll());
    // A thumb that was steering, or a key that was being tapped, must not pick a card by accident.
    const stay = el('button', 'again stay', icon(ICON.back), el('span', '', 'Stay as you are'), el('small', '', g.choice!.some((m) => m.treat) ? 'Take none of them' : 'Take none, lose nothing'));
    stay.type = 'button';
    stay.addEventListener('click', () => this.actions.stay());
    const none = this.button('No more cards in this run', 'link enough', () => this.actions.cards(false));
    const table = el('div', 'table', row, el('div', 'others', g.rerolls > 0 ? again : null, stay), none);
    table.inert = true;
    this.open('mutate', null, el('div', 'mutate-head', el('h2', '', lettering('You are changing', { weight: 1.2 })), el('p', '', g.gifted ? 'The Department left these behind. Pick one' : `Level ${g.level}. Pick one`)), table);
    window.setTimeout(() => {
      table.inert = false;
      if (this.keyboard && table.isConnected) table.querySelector('button')?.focus({ preventScroll: true });
    }, FRESH);
  }

  /** Every mutation there is: what it does if it has been worn once, and a hint if not. */
  private collection(): void {
    const back = (): void => this.title();
    const found = new Set(this.save.feats.mutations);
    const sheet: Child[] = [];
    const page = (title: string, list: readonly Mutation[]): void => {
      if (list.length === 0) return;
      const rows = list.map((m) => {
        const known = found.has(m.id);
        // The halves of an evolved one are named once they have been worn themselves.
        const halves = m.from?.map((k) => (found.has(k) ? mutationName(k) : 'something else'));
        const from = halves ? `${halves[0]![0]!.toUpperCase()}${halves[0]!.slice(1)}, with ${halves[1]}` : '';
        const line = known ? m.effect(1) : (halves ? (halves.every((h) => h === 'something else') ? 'Two others, grown together' : from) : m.remark);
        return el('li', known ? '' : 'hidden-one', sticker(m, known), el('div', '', el('strong', '', known ? m.name : 'Not seen yet'), rarity(m), el('p', '', line), known && m.max > 1 ? el('small', '', `Up to level ${m.max}: ${m.effect(m.max)}`) : null, known && from ? el('small', '', from) : null));
      });
      sheet.push(el('h3', '', title), el('ul', 'album', ...rows));
    };
    for (const k of KINDS) page(KIND_NAME[k], MUTATIONS.filter((m) => m.kind === k && !m.from));
    page('Evolved', MUTATIONS.filter((m) => m.from));
    const n = MUTATIONS.filter((m) => found.has(m.id)).length;
    const head = el('p', 'aside', n === 0 ? 'Nothing yet. Every mutation you pick in a run is pressed and kept here.' : n === MUTATIONS.length ? `All ${n} of them. The Department would like a copy.` : `${n} of ${MUTATIONS.length} found. For the others, this is all the Department has on file.`);
    this.open('sheet collection', back, this.header('Mutations', back), head, ...sheet);
  }

  over(i: OverInfo): void {
    const facts = el('dl', 'sums');
    const add = (k: string, v: string): void => facts.append(el('dt', '', k), el('dd', '', v));
    add('People', i.aboard > 0 ? `${i.people.toLocaleString('en')}, ${i.aboard.toLocaleString('en')} on board something` : i.people.toLocaleString('en'));
    add('Open for', clockText(i.time));
    add('Widest', metres(i.radius));
    add('Reached', `day ${i.day}`);
    if (i.biggest) add('Largest meal', i.biggest);
    add('Square meals', String(i.meals));
    if (i.downs > 0) add('Helicopters', String(i.downs));
    if (i.corks > 0) add('Operations beaten', String(i.corks));
    if (i.city) add('City', i.city);
    this.open(
      'dialog',
      () => this.actions.quit(),
      el(
        'div',
        'slip report',
        el('h2', '', lettering(i.relaxed ? 'Closed up' : 'Filled in')),
        el('p', 'total', i.score.toLocaleString('en')),
        el('p', 'rank', i.rank === 1 ? (i.relaxed ? 'Your best relaxed run yet' : 'Your best run yet') : i.rank > 1 ? `Number ${i.rank} on your ${i.relaxed ? 'relaxed ' : ''}list` : `Your best is ${i.best.toLocaleString('en')}`),
        el('p', 'epitaph', i.epitaph),
        facts,
        i.stamped.length > 0 ? stampLine(i.stamped) : null,
        ...i.unlocked.map((l) => el('p', 'unlock', swatch(l), el('span', '', `New look: ${l.name}`))),
        this.button('Open up again', 'primary', () => this.actions.start(), true),
        el('div', 'links', this.button('Title screen', 'link', () => this.actions.quit())),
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

  get lookName(): string {
    return lookById(this.save.look).name;
  }
}
