/**
 * The survey sheet: a map of the city around the hole. The run stands still while it is
 * open. Streets and districts are painted into tiles, a few per frame, region by region as
 * they are surveyed. Every tile is given back when the map closes. The outlines of the survey
 * stay with the run, so that nothing is planned twice.
 */
import { TAU, clamp, lerp } from '../core/math';
import { distance, holeSize, list, measuredIn, t, thingSize, type Plain } from '../lang';
import type { Act } from '../keys';
import { BARS } from '../measures';
import { MARGIN, Survey, appetite, arrival, cover, heading, worthPainting, type Grade, type Halt, type Name, type Sheet } from '../sim/atlas';
import type { Game } from '../sim/game';
import { AREAS, type Area } from '../sim/plan/face';
import type { Route } from '../sim/plan/ferries';
import { FINDS, RUMOUR, isFind, isListed } from '../sim/plan/finds';
import { OLDTOWN, RURAL } from '../sim/plan/macro';
import type { Pts } from '../sim/plan/shape';
import type { Weather } from '../sim/seasons';
import { CH } from '../sim/terrain';
import { DIM, Greyscale, PALE, Rim, type Around } from './around';
import { el, icon, marked, onPress } from './dom';
import { DISTRICT_PATH, ICON, MAP_PATH, UNKNOWN_PATH, svg } from './icons';
import { lettering } from './lettering';
import { sportOf } from '../sim/plan/stadium';
import { around, footprint, meet, pinned, type Pinned, type Rect, type Size } from './margin';
import { brief, full, postAt, postsOf, wayTo, type Post } from './posts';
import { areaName, signText } from './texts';

export interface Goal {
  x: number;
  z: number;
  area: Area;
}

export interface MapHost {
  close(): void;
  /** The player picked a destination, or dropped it. */
  course(goal: Goal | null): void;
  click(): void;
  /** Has the player been to such a place, in this run or an earlier one? */
  known(area: Area): boolean;
  /** What a key does by the settings, and the key of the map that means the same. */
  key(code: string): { act: Act | null; code: string };
  /** What lies around the real city that is played in. Null without a connection. */
  around(): Promise<Around | null>;
  /** Whose work the map of this real city is, in full. Null in any other city. */
  sources(): string | null;
}


/** The hole, and signs on a bright badge, in both themes. */
const SOOT = '#261a3f';
const WHITE = '#fffdf3';
interface Inks {
  ink: string;
  paper: string;
  chalk: string;
  road: string;
  state: string;
  fast: string;
  cycle: string;
  /** The middle of a bus stop, and how far the bus lines go towards the dark. */
  stop: string;
  bus: number;
  /** Borders of fields, height lines, and ground that has been dug under. */
  field: string;
  height: string;
  dug: string;
}
const LIGHT: Inks = { ink: SOOT, paper: '#e2f1df', chalk: WHITE, road: WHITE, state: '#2f6fb0', fast: '#1f7a45', cycle: '#b0432f', stop: WHITE, bus: 0, field: 'rgb(38 26 63 / 0.22)', height: 'rgb(110 72 40 / 0.6)', dug: 'rgb(38 26 63 / 0.6)' };
/** The dark theme, with the colours of tokens.css. */
const DARK: Inks = { ink: '#efe4cd', paper: '#20323a', chalk: '#1b1330', road: '#b8b0c9', state: '#2c4a86', fast: '#5fbf86', cycle: '#ff9a84', stop: '#efe4cd', bus: 0.55, field: 'rgb(239 228 205 / 0.16)', height: 'rgb(222 178 138 / 0.4)', dug: 'rgb(239 228 205 / 0.45)' };
/** Metres over which the map of the city goes over into the simple shapes around it. */
const BLEND = 12;
/** What every area is dyed with in the dark theme, and how much. */
const DYE = '#191430';
const DYED = 0.64;
const YELLOW = '#ffe07a';
const HAZARD = '#f2703a';
const PINK = '#f9c6d2';
/** Like the road signs that lead to something worth a visit. */
const BROWN = '#7a4a2b';
/** The colour of the Department: square and dark, so that nobody takes an office for one of the vehicles that it sends. */
const NAVY = '#39467c';
const WATER = '#4fa3c0';
/** What no longer runs, and the line through its sign. */
const GREY = '#b9b7c2';
const SHUT = '#c8402f';
export const TINT: Record<Area, string> = {
  water: WATER,
  suburbs: '#cfe39a',
  oldtown: '#f3bf92',
  park: '#86c98a',
  downtown: '#c9b3ea',
  harbour: '#b4cfd8',
  industrial: '#d6c8a6',
  village: '#f4d98a',
  fields: '#ece3a4',
  forest: '#6fae7c',
  meadow: '#b9dca0',
  shore: '#f6ebc2',
  beach: '#fbe3a2',
  fishing: '#e9c9a6',
  mountain: '#b9b59a',
  food: '#f59a86',
  camping: '#9fd6a4',
  power: '#e3c65a',
  wind: '#a5dfd0',
  solar: '#8fb4e8',
  landfill: '#c2a878',
  site: '#eeb06a',
  hospital: '#f3b9b4',
  precinct: '#a9c0ee',
  firestation: '#f08a78',
  prison: '#b8b4ac',
  school: '#f7cf7a',
  sports: '#8fdc8a',
  cemetery: '#a8bfa0',
  airfield: '#c4dde6',
  walled: '#e2b48c',
  alpine: '#c4e0a0',
  yule: '#e8b8b8',
  dam: '#a9c3c9',
  funfair: '#f49ac1',
  launch: '#d5d9a4',
  mall: '#f0b27a',
  bureau: '#8f9bc4',
  branch: '#b3bbd6',
  stadium: '#6fcf97',
  zoo: '#8bd17c',
};

/** How much of the season shows in an area: trees and grass, and snow. All water stays as it is, since the sea does not freeze. */
const GREEN: Partial<Record<Area, number>> = { suburbs: 0.7, park: 1, village: 0.6, fields: 0.35, forest: 1, meadow: 0.6, shore: 0.25, mountain: 0.4, beach: 0.1, fishing: 0.3, camping: 0.9, landfill: 0.2, prison: 0.3, power: 0.2, wind: 0.7, solar: 0.3, school: 0.3, sports: 0.8, cemetery: 0.9, airfield: 0.6, walled: 0.2, alpine: 0.8, yule: 0.6, dam: 0.5, funfair: 0.2, launch: 0.5, mall: 0.2, bureau: 0.2, branch: 0.2, stadium: 0.3, zoo: 0.7 };

const mix = (a: string, b: string, t: number): string => {
  const at = (hex: string, k: number): number => parseInt(hex.slice(k, k + 2), 16);
  return `#${[1, 3, 5].map((k) => Math.round(lerp(at(a, k), at(b, k), t)).toString(16).padStart(2, '0')).join('')}`;
};

/** The colours of the areas at this time of the year. Snow is pale blue, so that white streets stay clear on it. */
export function tintOf(w: Weather): Record<Area, string> {
  const out = { ...TINT };
  for (const a of AREAS) {
    if (a === 'water') continue;
    const g = GREEN[a] ?? 0;
    const grown = mix(mix(TINT[a], '#a9e06a', 0.35 * w.fresh * g), '#e8964a', 0.45 * w.fall * g);
    out[a] = mix(grown, '#c3d6ee', w.snow * (g > 0 ? 0.62 : 0.3));
  }
  return out;
}

/** The same areas in the dark theme. They keep their order and enough of their colour to be told apart. */
export function dyed(tint: Record<Area, string>): Record<Area, string> {
  const out = { ...tint };
  for (const a of AREAS) out[a] = mix(tint[a], DYE, DYED);
  return out;
}

/** A bus line on the paler streets of the dark theme. */
export const inked = (colour: string, t: number): string => mix(colour, '#1b1330', t);

/** The line of the trams, in the light and in the dark theme. */
const TRAMS = ['#0b6470', '#0a5560'] as const;
/** Metres from the middle of the mark of a tram stop to its edge. */
const HALT = 7;

const GRADE_PIPS: Record<Grade, number> = { easy: 3, fair: 2, hard: 1 };

/** Screen pixels per chunk. The far end keeps the map useful and cheap: a phone shows about 3 km. */
const NEAR = 84;
const FAR = 7;
const HOME = 17;
/** From this scale on restaurants and tram stops show their names. */
const SIGNS = 48;
/** Tiles are this many CSS pixels wide at their own scale. */
const TILE = 256;
const TAP_SLOP = 10;
const TAP_TIME = 450;
/** Milliseconds per frame for the survey, and again for painting tiles. The run stands still meanwhile. */
const BUDGET = 12;
/** How far the view gives way beyond its limit, and in how many milliseconds it comes back. */
const GIVE = 0.5;
const BACK = 90;
/** The same for the survey while nothing on the sheet moves, so that nobody can see a frame that comes late. */
const STILL = 24;
/** Painting for the first picture: what is surveyed already is there at once. */
const FIRST = 50;
/** Metres between two looks at the ground where nothing is surveyed yet, at the first zoom. */
const COARSE = 120;
/** Pixels from the middle of the sign of an office to its sides. */
const POST = 13;
/** From this scale on the offices show their names. */
const NAMES = 12;
/** Ferries are asked for in squares of so many metres. */
const SEA = 800;

interface Tile {
  canvas: HTMLCanvasElement;
  used: number;
  /** The faces that are on it, as long as some are missing. Null once it is complete. */
  has: Set<number> | null;
  /** How often it was painted in part. */
  parts: number;
}

/** Where a tile goes on the paper. */
interface Place {
  tx: number;
  tz: number;
  px: number;
  py: number;
  pw: number;
  ph: number;
}

/** A sheet of the survey, ready to be painted at any scale. */
interface Plate {
  areas: Map<Area, Path2D>;
  fields: Path2D;
  rivers: Map<number, Path2D>;
  roads: Map<number, Path2D>;
  rails: Path2D;
  /** State roads, which are streets as well. */
  states: Path2D;
  /** Motorways and expressways. */
  fast: Path2D;
  /** Ways for cycles alone. */
  routes: Path2D;
  contours: Path2D;
  bus: { colour: string; way: Path2D; stops: Path2D } | null;
  trams: Path2D;
}

function trace(path: Path2D, p: Pts): void {
  path.moveTo(p[0]!, p[1]!);
  for (let k = 2; k < p.length; k += 2) path.lineTo(p[k]!, p[k + 1]!);
}

function plateOf(s: Sheet): Plate {
  const plate: Plate = { areas: new Map(), fields: new Path2D(), rivers: new Map(), roads: new Map(), rails: new Path2D(), states: new Path2D(), fast: new Path2D(), routes: new Path2D(), contours: new Path2D(), bus: null, trams: new Path2D() };
  const on = <K>(m: Map<K, Path2D>, key: K): Path2D => {
    let p = m.get(key);
    if (!p) m.set(key, (p = new Path2D()));
    return p;
  };
  for (const a of s.areas) {
    const p = on(plate.areas, a.area);
    trace(p, a.pts);
    p.closePath();
  }
  for (const l of s.lines) trace(l.kind === 'river' ? on(plate.rivers, l.half) : l.kind === 'rail' ? plate.rails : l.kind === 'route' ? plate.routes : l.kind === 'fast' ? plate.fast : l.kind === 'edge' ? plate.fields : on(plate.roads, l.half), l.pts);
  for (const l of s.lines) if (l.rank === 'state') trace(plate.states, l.pts);
  const c = s.contours;
  for (let k = 0; k < c.length; k += 4) {
    plate.contours.moveTo(c[k]!, c[k + 1]!);
    plate.contours.lineTo(c[k + 2]!, c[k + 3]!);
  }
  if (s.bus) {
    const way = new Path2D();
    const stops = new Path2D();
    for (const w of s.bus.ways) trace(way, w);
    const p = s.bus.stops;
    for (let k = 0; k < p.length; k += 2) {
      stops.moveTo(p[k]! + 6, p[k + 1]!);
      stops.arc(p[k]!, p[k + 1]!, 6, 0, TAU);
    }
    plate.bus = { colour: `#${s.bus.tint.toString(16).padStart(6, '0')}`, way, stops };
  }
  for (const w of s.tram?.ways ?? []) trace(plate.trams, w);
  return plate;
}

/** The sign of an office as it is drawn, and what it says, line by line. */
interface Plaque {
  post: Post;
  at: Pinned;
  lines: { text: string; hole: boolean }[];
}

const clock = (): number => performance.now();

export class CityMap {
  readonly root: HTMLElement;
  on = false;
  private readonly canvas = el('canvas', 'map-paper');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sheetNo = el('p', 'map-sheet');
  private readonly scaleBar = el('i');
  private readonly scaleText = el('span');
  private readonly card = el('div', 'map-card');
  private readonly live = el('div', 'sr-only');
  private readonly title = el('h2');
  private readonly legend = el('div', 'map-legend');
  /** The line about the trams. It is only shown once some have been found, in the city of this survey. */
  private trams = el('li');
  private trammed: Survey | null = null;
  private readonly legendButton: HTMLButtonElement;
  /** How many offices are on its list. */
  private listed = 0;
  /** What is only read out: written anew for every language. */
  private readonly names: [HTMLElement, Plain][] = [];
  private game: Game | null = null;
  private goal: Goal | null = null;
  private calm = false;
  /** The colours of the season. */
  private tint: Record<Area, string> = TINT;
  private inks = LIGHT;
  /** The line about the next town. It is only shown to a hungry hole. */
  private meal = el('li');
  /** The signs of the offices as they were drawn last, and how many of them were known. */
  private plaques: Plaque[] = [];
  private posted = 0;
  /** The slips on the sheet, until something changes their size. */
  private slips: Rect[] | null = null;
  /** How long the bar of the scale is. */
  private scaleWide = '';

  /** Middle of the view in metres, and the scale in pixels per chunk. */
  private x = 0;
  private z = 0;
  private scale = HOME;
  private w = 0;
  private h = 0;
  /** Height of the middle of the view on screen. In portrait the card takes the lower part. */
  private mid = 0;
  private ratio = 1;
  private dirty = true;
  /** Shown for people who steer the map with keys. */
  private cross = false;

  private survey: Survey | null = null;
  /** One survey for each run, for as long as the run lasts. */
  private readonly surveys = new WeakMap<Game, Survey>();
  /** Nothing has been painted since the map opened. */
  private fresh = false;
  /** The rough ground that was drawn last, and what it shows. */
  private wash: { key: string; canvas: HTMLCanvasElement } | null = null;
  private readonly ground = new Map<string, string>();
  private plates = new WeakMap<Sheet, Plate>();
  private surveyed = false;
  private retry = 0;
  private parcels = 0;
  /** Only for a real city: where it ends, and what is around it, if that has arrived. */
  private rim: Rim | null = null;
  private around: Greyscale | null = null;
  /** Two sheets for painting it, one with the greys and one with the paper that covers them. */
  private readonly layers = [el('canvas'), el('canvas')] as const;
  private readonly ways = new Map<string, readonly Route[]>();
  private readonly tiles = new Map<string, Tile>();
  private readonly spare: HTMLCanvasElement[] = [];
  private clock = 0;
  /** How many times a tile was painted, whole or in part. */
  private painted = 0;

  private readonly fingers = new Map<number, { x: number; y: number }>();
  private downAt = 0;
  private travelled = 0;
  private many = false;
  private vx = 0;
  private vz = 0;
  private lastMove = 0;
  private lastFrame = 0;
  private flight: { x: number; z: number; s: number; fx: number; fz: number; fs: number; t: number } | null = null;
  private readonly boxes: number[] = [];
  private readonly widths = new Map<string, number>();
  private family = '';
  /** Size of the letters on the map in CSS pixels. */
  private letter = 14;
  private readonly paths = new Map<string, Path2D>();

  constructor(
    parent: HTMLElement,
    private readonly host: MapHost,
  ) {
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'application');
    this.names.push([this.canvas, 'map.said']);

    const button = (cls: string, mark: string, label: Plain, run: () => void): HTMLButtonElement => {
      const b = el('button', `btn sign ${cls}`.trim(), icon(mark));
      b.type = 'button';
      this.names.push([b, label]);
      onPress(b, () => {
        this.host.click();
        run();
      });
      return b;
    };
    this.legend.hidden = true;
    this.legendButton = button('map-key', ICON.legend, 'map.legend',() => this.toggleLegend());
    this.legendButton.setAttribute('aria-expanded', 'false');
    const bar = el('div', 'map-scale', this.scaleBar, this.scaleText);
    this.live.setAttribute('aria-live', 'polite');
    this.root = el(
      'div',
      'map',
      this.canvas,
      el('header', 'map-title', this.title, this.sheetNo, bar),
      button('map-close', ICON.close, 'map.close', () => this.host.close()),
      el(
        'div',
        'map-foot',
        this.card,
        el(
          'div',
          'map-tools',
          this.legendButton,
          button('', ICON.plus, 'map.in', () => this.zoomBy(1.7)),
          button('', ICON.minus, 'map.out', () => this.zoomBy(1 / 1.7)),
          button('', ICON.home, 'map.home', () => this.home()),
        ),
      ),
      this.legend,
      this.live,
    );
    this.root.setAttribute('role', 'dialog');
    this.names.push([this.root, 'hud.map']);
    this.words();
    this.root.setAttribute('aria-modal', 'true');
    this.root.tabIndex = -1;
    this.root.hidden = true;
    parent.append(this.root);

    const c = this.canvas;
    c.addEventListener('pointerdown', this.down);
    c.addEventListener('pointermove', this.move);
    c.addEventListener('pointerup', this.up);
    c.addEventListener('pointercancel', this.drop);
    c.addEventListener('lostpointercapture', this.drop);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    c.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    this.root.addEventListener('wheel', this.wheel, { passive: false });
    window.addEventListener('keydown', this.key, true);
  }

  /** Writes everything in the language of the moment. */
  words(): void {
    for (const [node, key] of this.names) node.setAttribute('aria-label', t(key));
    this.title.replaceChildren(lettering(t('map.title'), { weight: 1.5 }));
    this.fillLegend();
    this.widths.clear();
    if (!this.on) return;
    this.describe();
    this.dirty = true;
  }

  open(game: Game, goal: Goal | null, calm: boolean, keyboard: boolean): void {
    this.game = game;
    let survey = this.surveys.get(game);
    if (!survey) this.surveys.set(game, (survey = new Survey(game.seed, game.plan.christmas, game.plan.again(), game.plan)));
    this.survey = survey;
    this.surveyed = false;
    this.rim = game.plan.fence ? new Rim(game.plan.fence.pts) : null;
    this.around = null;
    if (this.rim) {
      void this.host.around().then((a) => {
        if (!a || this.game !== game || !this.on) return;
        this.around = new Greyscale(a);
        this.discard();
        this.dirty = true;
      });
    }
    this.fresh = true;
    this.goal = goal;
    const dark = document.documentElement.classList.contains('dark');
    this.inks = dark ? DARK : LIGHT;
    this.tint = dark ? dyed(tintOf(game.weather)) : tintOf(game.weather);
    this.fillLegend();
    this.calm = calm;
    this.on = true;
    this.cross = false;
    this.root.hidden = false;
    this.x = game.hole.x;
    this.z = game.hole.z;
    this.scale = HOME;
    this.vx = this.vz = 0;
    this.flight = null;
    this.fingers.clear();
    this.lastFrame = 0;
    this.w = 0;
    this.legend.hidden = true;
    this.toggleLegend(false);
    this.describe();
    // Always somewhere inside, or screen readers stay behind on the run.
    (keyboard ? this.canvas : this.root).focus({ preventScroll: true });
    this.frame(performance.now());
  }

  close(): void {
    this.on = false;
    this.root.hidden = true;
    this.fingers.clear();
    this.game = null;
    this.survey = null;
    this.rim = this.around = null;
    this.plates = new WeakMap();
    this.ways.clear();
    this.ground.clear();
    if (this.wash) this.wash.canvas.width = this.wash.canvas.height = 0;
    this.wash = null;
    this.discard();
    this.canvas.width = this.canvas.height = 0;
  }

  /** Throws away what was painted. Hands the memory back right away instead of waiting for the garbage collector. */
  private discard(): void {
    for (const t of this.tiles.values()) t.canvas.width = t.canvas.height = 0;
    for (const c of [...this.spare, ...this.layers]) c.width = c.height = 0;
    this.tiles.clear();
    this.spare.length = 0;
  }

  /** What the tests want to know. */
  get stats(): { tiles: number; x: number; z: number; scale: number; pending: boolean; painted: number; drawn: number; planned: number } {
    return { tiles: this.tiles.size + this.spare.length, x: this.x, z: this.z, scale: this.scale, pending: this.dirty, painted: this.painted, drawn: this.survey?.work.drawn ?? 0, planned: this.survey?.work.planned ?? 0 };
  }

  /** Screen position of a place, in CSS pixels. */
  locate(x: number, z: number): { x: number; y: number } {
    return { x: this.w / 2 + ((x - this.x) / CH) * this.scale, y: this.mid + ((z - this.z) / CH) * this.scale };
  }

  // Moving around

  private home(): void {
    const h = this.game!.hole;
    this.fly(h.x, h.z, Math.max(this.scale, HOME));
  }

  private fly(x: number, z: number, s: number): void {
    this.vx = this.vz = 0;
    if (this.rim) [x, z] = this.rim.hold(x, z);
    if (this.calm) {
      this.x = x;
      this.z = z;
      this.scale = s;
    } else this.flight = { x, z, s, fx: this.x, fz: this.z, fs: this.scale, t: 0 };
    this.dirty = true;
  }

  private zoomBy(k: number): void {
    const to = clamp((this.flight?.s ?? this.scale) * k, FAR, NEAR);
    this.fly(this.flight?.x ?? this.x, this.flight?.z ?? this.z, to);
  }

  /** Zooms and keeps the place under (px, py) where it is. */
  private zoomAt(px: number, py: number, scale: number): void {
    const to = clamp(scale, FAR, NEAR);
    const dx = px - this.w / 2;
    const dy = py - this.mid;
    this.x += (dx / this.scale - dx / to) * CH;
    this.z += (dy / this.scale - dy / to) * CH;
    this.scale = to;
    this.rein(GIVE);
    this.dirty = true;
  }

  private pan(dx: number, dy: number): void {
    this.x -= (dx / this.scale) * CH;
    this.z -= (dy / this.scale) * CH;
    this.rein(GIVE);
    this.dirty = true;
  }

  /** Around a real city the view goes only so far. It gives way a little, unless nothing is to move by itself. */
  private rein(give: number): void {
    if (!this.rim) return;
    const [x, z] = this.rim.hold(this.x, this.z);
    const k = this.calm ? 0 : give;
    this.x = x + (this.x - x) * k;
    this.z = z + (this.z - z) * k;
  }

  private readonly down = (e: PointerEvent): void => {
    if (e.button > 0) return;
    if (this.fingers.size === 0) {
      // When the finger came down, not when a busy page got to know of it.
      this.downAt = e.timeStamp;
      this.travelled = 0;
      this.many = false;
    } else this.many = true;
    this.canvas.setPointerCapture(e.pointerId);
    this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.vx = this.vz = 0;
    this.flight = null;
    this.cross = false;
    this.dirty = true;
  };

  private readonly move = (e: PointerEvent): void => {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x;
    const dy = e.clientY - f.y;
    if (this.fingers.size === 1) {
      this.travelled += Math.hypot(dx, dy);
      // The first few pixels may still be a tap.
      if (this.travelled > TAP_SLOP || this.many) {
        this.pan(dx, dy);
        const now = performance.now();
        const dt = Math.max(8, now - this.lastMove);
        this.lastMove = now;
        this.vx += (clamp(dx / dt, -4, 4) - this.vx) * 0.35;
        this.vz += (clamp(dy / dt, -4, 4) - this.vz) * 0.35;
      }
      f.x = e.clientX;
      f.y = e.clientY;
      return;
    }
    // Two fingers: the places under them stay under them.
    const [a, b] = [...this.fingers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    if (f !== a && f !== b) return;
    const before = Math.hypot(a.x - b.x, a.y - b.y);
    const mx = (a.x + b.x) / 2;
    const my = (a.y + b.y) / 2;
    f.x = e.clientX;
    f.y = e.clientY;
    const nx = (a.x + b.x) / 2;
    const ny = (a.y + b.y) / 2;
    this.pan(nx - mx, ny - my);
    if (before > 12) this.zoomAt(nx, ny, (this.scale * Math.hypot(a.x - b.x, a.y - b.y)) / before);
  };

  private readonly up = (e: PointerEvent): void => {
    if (!this.fingers.delete(e.pointerId) || this.fingers.size > 0) return;
    const now = performance.now();
    if (!this.many && this.travelled <= TAP_SLOP && e.timeStamp - this.downAt < TAP_TIME) this.pick(e.clientX, e.clientY);
    else if (this.many || this.calm || now - this.lastMove > 60) this.vx = this.vz = 0;
  };

  private readonly drop = (e: PointerEvent): void => {
    if (this.fingers.delete(e.pointerId)) this.vx = this.vz = 0;
  };

  private readonly wheel = (e: WheelEvent): void => {
    if (!e.ctrlKey && this.legend.contains(e.target as Node)) return;
    e.preventDefault();
    if (e.target !== this.canvas) return;
    this.flight = null;
    this.vx = this.vz = 0;
    // Mice report steps of about 100, trackpads many small ones, some browsers lines.
    const d = clamp(e.deltaY * (e.deltaMode === 1 ? 30 : 1), -160, 160);
    this.zoomAt(e.clientX, e.clientY, this.scale * Math.exp(-d * (e.ctrlKey ? 0.01 : 0.0022)));
  };

  private readonly key = (e: KeyboardEvent): void => {
    if (!this.on || e.metaKey || e.ctrlKey || e.altKey) return;
    // The legend is read, and scrolled, like any page.
    const { act, code } = this.host.key(e.code);
    if (!this.legend.hidden && act !== 'map' && act !== 'pause') return;
    const onButton = e.target instanceof HTMLButtonElement;
    const step = 70;
    switch (code) {
      case 'Escape':
        if (e.repeat) break;
        // The key that opened the map closes all of it.
        if (!this.legend.hidden && act !== 'map') this.toggleLegend(false);
        else this.host.close();
        break;
      case 'ArrowLeft':
        this.nudge(step, 0);
        break;
      case 'ArrowRight':
        this.nudge(-step, 0);
        break;
      case 'ArrowUp':
        this.nudge(0, step);
        break;
      case 'ArrowDown':
        this.nudge(0, -step);
        break;
      case 'Equal':
      case 'NumpadAdd':
        this.zoomBy(1.5);
        break;
      case 'Minus':
      case 'NumpadSubtract':
        this.zoomBy(1 / 1.5);
        break;
      case 'KeyC':
      case 'Home':
        this.home();
        break;
      case 'Enter':
      case 'Space':
        if (onButton) return;
        if (!e.repeat) this.pick(this.w / 2, this.mid);
        break;
      default:
        return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private nudge(dx: number, dy: number): void {
    this.flight = null;
    this.cross = true;
    this.pan(dx, dy);
  }

  private toggleLegend(on = this.legend.hidden !== false): void {
    const was = !this.legend.hidden;
    // Where the offices are is known a moment after the map has opened.
    if (on) this.fillLegend();
    this.legend.hidden = !on;
    this.legendButton.setAttribute('aria-expanded', String(on));
    this.root.classList.toggle('keyed', on);
    if (on) this.legend.querySelector('button')!.focus({ preventScroll: true });
    else if (was) this.legendButton.focus({ preventScroll: true });
  }

  /** Another office is known while the legend is open. Whoever is on one of its buttons stays there. */
  private relist(): void {
    const { activeElement } = document;
    const name = (e: Element): string => e.getAttribute('aria-label') ?? e.querySelector('b')?.textContent ?? '';
    const on = activeElement && this.legend.contains(activeElement) ? name(activeElement) : null;
    this.fillLegend();
    if (on !== null) [...this.legend.querySelectorAll('button')].find((b) => name(b) === on)?.focus({ preventScroll: true });
  }

  // Destination

  private pick(px: number, py: number): void {
    if (!this.legend.hidden) {
      this.toggleLegend(false);
      return;
    }
    // The sign of an office stands for the office, also at the edge, and so does what is written there.
    const far = ({ at }: Plaque): number => Math.hypot(at.x - px, at.y - py);
    const near = this.plaques.filter(({ at }) => Math.abs(at.x - px) <= POST + 9 && Math.abs(at.y - py) <= POST + 9).sort((a, b) => far(a) - far(b))[0];
    const office = near ?? this.plaques.find(({ at }) => at.text !== null && meet(at.text, around(px, py, 1)));
    if (office) return this.head(office.post);
    const x = this.x + ((px - this.w / 2) / this.scale) * CH;
    const z = this.z + ((py - this.mid) / this.scale) * CH;
    if (this.rim && this.rim.beyond(x, z) > 0) {
      this.host.click();
      return this.describe(t('map.beyond'));
    }
    this.steer(x, z, this.shown(this.survey!.at(x, z)));
  }

  /** Sets the course to an office. */
  private head({ x, z, office }: Post): void {
    this.steer(x, z, office.branch ? 'branch' : 'bureau');
  }

  private steer(x: number, z: number, d: Area): void {
    // Somebody who points at themselves is not going anywhere.
    const { hole } = this.game!;
    this.goal = Math.hypot(x - hole.x, z - hole.z) < arrival(hole.r) ? null : { x, z, area: d };
    this.host.click();
    this.host.course(this.goal);
    this.describe();
    this.dirty = true;
  }

  /** Is this one of the rare places, and nobody has found one yet? Then the map shows open country there. The Department hides from nobody. */
  private secret(d: Area): boolean {
    return isFind(d) && !isListed(d) && !this.host.known(d);
  }

  /** Is there a question mark for the rare place at this spot? It stands in the middle of the place, and that has to be near enough. */
  private rumoured(d: Area, x: number, z: number): boolean {
    const { hole } = this.game!;
    let best = Infinity;
    let far = Math.hypot(x - hole.x, z - hole.z);
    for (const s of this.survey!.drawn(x, z, x, z)) {
      for (const q of s.names) {
        const e = Math.hypot(q.x - x, q.z - z);
        if (q.area !== d || e >= best) continue;
        best = e;
        far = Math.hypot(q.x - hole.x, q.z - hole.z);
      }
    }
    return far < RUMOUR;
  }

  private shown(d: Area): Area {
    return this.secret(d) ? 'fields' : d;
  }

  /** The card at the bottom: where you are, or what is waiting at the destination. `note` is about what was pointed at. */
  private describe(note?: string): void {
    const g = this.game!;
    const { hole } = g;
    const at = this.goal ?? hole;
    const real = this.survey!.at(at.x, at.z);
    const rumour = this.secret(real) && this.rumoured(real, at.x, at.z);
    const d = this.shown(real);
    const a = appetite(d, hole.r, sportOf(g.seed));
    const post = isListed(d) || g.plan.fence ? postAt(g, at.x, at.z) : undefined;
    const place = rumour ? t('map.rumour') : (post?.name ?? areaName(d, g.seed));
    const way = this.goal ? t(`way.${heading(at.x - hole.x, at.z - hole.z)}`, { distance: distance(Math.hypot(at.x - hole.x, at.z - hole.z)) }) : t('map.here');
    const go = el('button', 'btn main map-go', el('span', 'btn-text', t('map.go')));
    const clear = el('button', 'btn plain map-clear', el('span', 'btn-text', t('map.clear')));
    go.type = clear.type = 'button';
    onPress(go, () => {
      this.host.click();
      this.host.close();
    });
    onPress(clear, () => {
      this.host.click();
      this.goal = null;
      this.host.course(null);
      this.describe();
      this.dirty = true;
      this.canvas.focus({ preventScroll: true });
    });
    this.card.replaceChildren(
      ...(note ? [el('p', 'map-note', note)] : []),
      el('h3', '', sign(rumour ? UNKNOWN_PATH : (post?.path ?? DISTRICT_PATH[d])), el('span', '', place), el('small', '', way)),
      post ? el('p', 'map-grade', full(post)) : rumour ? el('p', 'map-grade', t('map.rumour_note')) : el('p', 'map-grade', pips(a.grade), t(`map.${a.grade}_at`, { size: holeSize(hole.r) })),
      ...(a.fits.length && !rumour && !post ? [el('p', 'map-fits', ...marked(t('map.fits', { what: list(a.fits.map((k) => t(`many.${k}`))) })))] : []),
      ...(a.tooBig.length && !rumour && !post ? [el('p', 'map-big', ...marked(t('map.big', { what: list(a.tooBig.map((k) => t(`many.${k}`))) })))] : []),
      this.goal ? el('div', 'map-act', go, clear) : el('p', 'map-hint', t('map.hint')),
    );
    // Later, because text that arrives together with its container is not announced.
    this.slips = null;
    const news = note ?? t('map.news', { place, way, grade: post ? full(post) : t(rumour ? 'map.rumour_note' : `map.${a.grade}`) });
    if (note) this.live.textContent = '';
    setTimeout(() => (this.live.textContent = news), 150);
  }

  /** The offices as a list, for whoever cannot see the signs or wants to go there without looking for them. */
  private directory(): HTMLElement[] {
    const g = this.game;
    const posts = g ? postsOf(g) : [];
    this.listed = posts.length;
    if (!g || posts.length === 0) return [];
    const rows = posts.map((p) => {
      const b = el('button', 'map-office', el('span', `map-swatch office${p.left === 0 ? ' shut' : ''}`, sign(p.path)), el('span', '', el('b', '', p.name), ' ', el('small', '', `${wayTo(g, p)}. ${full(p)}`)));
      b.type = 'button';
      onPress(b, () => {
        this.toggleLegend(false);
        this.head(p);
      });
      return el('li', '', b);
    });
    return [el('h4', '', t('hud.department')), el('p', '', t(g.department.closed ? 'casefile.dissolved' : 'casefile.closable')), el('ul', 'map-offices', ...rows)];
  }

  private fillLegend(): void {
    const rows = el('ul');
    const row = (mark: Node, text: string | Node): void => rows.append(el('li', '', mark, text));
    for (const d of AREAS) {
      if (this.secret(d) || (d === 'yule' && !this.game?.plan.christmas)) continue;
      const s = el('span', 'map-swatch', sign(DISTRICT_PATH[d]));
      s.style.background = this.tint[d];
      row(s, this.game ? areaName(d, this.game.seed) : t(`area.${d}`));
    }
    if (FINDS.some((d) => this.secret(d))) row(el('span', 'map-swatch rumour', sign(UNKNOWN_PATH)), t('map.rumour'));
    if (this.game?.plan.postings.any) row(el('span', 'map-swatch office', sign(DISTRICT_PATH.bureau)), t('map.post'));
    const drawn = (cls: string): Node => el('span', `map-swatch ${cls}`);
    row(drawn('roads'), t('map.roads'));
    row(drawn('fast'), t('map.fast'));
    row(drawn('states'), t('map.states'));
    row(drawn('contours'), t('map.contours', { height: thingSize(15) }));
    row(drawn('routes'), t('map.routes'));
    row(drawn('rails'), t('map.rails'));
    row(drawn('buses'), t('map.buses'));
    this.trams = el('li', '', drawn('trams'), t('map.trams'));
    this.trams.hidden = !this.survey || this.trammed !== this.survey;
    rows.append(this.trams);
    row(el('span', 'map-swatch station', sign(MAP_PATH.station)), t('map.station'));
    row(el('span', 'map-swatch ferry', sign(MAP_PATH.ferry)), t('map.ferry'));
    row(el('span', 'map-swatch ferry shut', sign(MAP_PATH.ferry)), t('map.ferry_shut'));
    row(drawn('been'), t('map.been'));
    row(el('span', 'map-swatch you'), t('map.you'));
    row(el('span', 'map-swatch event', sign(MAP_PATH.event)), t('map.event'));
    this.meal = el('li', '', el('span', 'map-swatch meal', sign(MAP_PATH.meal)), t('map.meal'));
    this.meal.hidden = this.game?.rules.hunger === false;
    rows.append(this.meal);
    row(el('span', 'map-swatch civic', sign(MAP_PATH.mixer)), t('map.mixer'));
    row(el('span', 'map-swatch civic', sign(MAP_PATH.heli)), t('map.heli'));
    row(el('span', 'map-swatch civic', sign(MAP_PATH.crawler)), t('map.crawler'));
    row(el('span', 'map-swatch civic', sign(MAP_PATH.tender)), t('map.tender'));
    row(el('span', 'map-swatch civic', sign(MAP_PATH.inspector)), t('map.inspector'));
    row(el('span', 'map-swatch civic', sign(MAP_PATH.lookout)), t('map.lookout'));
    row(el('span', 'map-swatch civic', sign(MAP_PATH.quiet)), t('map.quiet'));
    row(el('span', 'map-swatch event', sign(MAP_PATH.fire)), t('map.fire'));
    for (const g of ['easy', 'fair', 'hard'] as const) row(pips(g), t(`map.${g}`));
    const shut = el('button', 'btn sign', icon(ICON.close));
    shut.type = 'button';
    shut.setAttribute('aria-label', t('map.legend_close'));
    onPress(shut, () => {
      this.host.click();
      this.toggleLegend(false);
    });
    this.legend.replaceChildren(el('header', '', el('h3', '', t('map.legend')), shut), ...this.directory(), rows);
    // The licences ask that they can be found: here they are always, the line at the lower edge is their short form.
    const from = this.host.sources();
    if (from) this.legend.append(el('p', 'map-from', from));
  }

  // Drawing

  frame(now: number): void {
    if (!this.on) return;
    const dt = this.lastFrame ? clamp(now - this.lastFrame, 0, 50) : 16;
    this.lastFrame = now;
    if (this.root.clientWidth !== this.w || this.root.clientHeight !== this.h) this.resize();
    if (this.flight) {
      const f = this.flight;
      f.t = Math.min(1, f.t + dt / 260);
      const k = 1 - (1 - f.t) ** 3;
      this.x = f.fx + (f.x - f.fx) * k;
      this.z = f.fz + (f.z - f.fz) * k;
      this.scale = f.fs * (f.s / f.fs) ** k;
      if (f.t >= 1) this.flight = null;
      this.dirty = true;
    } else if (this.fingers.size === 0 && (this.vx || this.vz)) {
      this.pan(this.vx * dt, this.vz * dt);
      const k = Math.exp(-dt / 180);
      this.vx *= k;
      this.vz *= k;
      if (Math.hypot(this.vx, this.vz) < 0.02) this.vx = this.vz = 0;
    } else if (this.fingers.size === 0 && this.rim) {
      const [x, z] = this.rim.hold(this.x, this.z);
      const over = (Math.hypot(this.x - x, this.z - z) / CH) * this.scale;
      if (over > 0.01) {
        this.rein(over < 0.5 ? 0 : Math.exp(-dt / BACK));
        this.dirty = true;
      }
    }
    if (!this.dirty) return;
    this.dirty = this.flight !== null;
    this.draw();
  }

  private resize(): void {
    this.w = this.root.clientWidth;
    this.h = this.root.clientHeight;
    this.mid = this.h * (this.h > this.w ? 0.37 : 0.5);
    this.ratio = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.w * this.ratio);
    this.canvas.height = Math.round(this.h * this.ratio);
    this.slips = null;
    this.widths.clear();
    this.family = getComputedStyle(this.root).fontFamily;
    const page = getComputedStyle(document.documentElement);
    this.letter = parseFloat(page.fontSize) * 0.84 * (parseFloat(page.getPropertyValue('--grow')) || 1);
    this.dirty = true;
  }

  private draw(): void {
    const { ctx, w, mid } = this;
    const g = this.game!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.inks.paper;
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    // Before the sheets: these places may be far from what is in view.
    if (!g.plan.postings.work(BUDGET, clock)) this.dirty = true;
    if (!this.legend.hidden && g.plan.postings.offices.length !== this.listed) this.relist();
    this.sheets();
    ctx.setTransform(this.ratio, 0, 0, this.ratio, 0, 0);

    const ferries = this.ferries(g);
    this.courses(g, ferries);
    const { hole } = g;
    const me = this.locate(hole.x, hole.z);
    if (this.goal) {
      const p = this.locate(this.goal.x, this.goal.z);
      ctx.beginPath();
      ctx.moveTo(me.x, me.y);
      ctx.lineTo(p.x, p.y);
      ctx.lineCap = 'round';
      ctx.setLineDash([]);
      ctx.strokeStyle = this.inks.chalk;
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.setLineDash([1, 9]);
      ctx.strokeStyle = this.inks.ink;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    this.boxes.length = 0;
    this.block(me.x, me.y, 17, 17);
    if (this.goal) {
      const p = this.locate(this.goal.x, this.goal.z);
      this.block(p.x, p.y - 14, 13, 18);
    }
    // Before the signs of the offices, which keep clear of this paper.
    this.caption(g);
    // Badges are drawn last, but names make room for them.
    this.plaques = this.place(g);
    this.crews(g, false);
    this.labels(g);
    this.stations();
    this.berths(g, ferries);
    if (this.scale >= SIGNS) {
      this.halts();
      this.signs();
    }
    this.crews(g, true);
    for (const p of this.plaques) this.plaque(p, hole.r);
    this.you(g, me.x, me.y);
    // A flag on an office stands on its sign, not in front of it.
    if (this.goal) this.pin(this.goal, this.plaques.some(({ at, post }) => at.to === null && post.x === this.goal!.x && post.z === this.goal!.z) ? POST : 0);
    if (this.cross) {
      ctx.strokeStyle = this.inks.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(w / 2 - 13, mid);
      ctx.lineTo(w / 2 + 13, mid);
      ctx.moveTo(w / 2, mid - 13);
      ctx.lineTo(w / 2, mid + 13);
      ctx.stroke();
    }
  }

  /** The scale and the number of the sheet, on the paper with the title. */
  private caption(g: Game): void {
    const { scale } = this;
    const bars = BARS[measuredIn()];
    const bar = bars.find((m) => (m / CH) * scale > 52) ?? bars.at(-1)!;
    const wide = `${((bar / CH) * scale).toFixed(1)}px`;
    const sx = Math.round(this.x / 1000);
    const sz = Math.round(this.z / 1000);
    const at = { x: t(sx < 0 ? 'map.west' : 'map.east', { n: Math.abs(sx) }), z: t(sz < 0 ? 'map.north' : 'map.south', { n: Math.abs(sz) }) };
    const far = distance(bar);
    const sheet = t(g.rush > 0 ? 'map.sheet_rush' : 'map.sheet', at);
    if (this.scaleWide === wide && this.scaleText.textContent === far && this.sheetNo.textContent === sheet) return;
    this.scaleBar.style.width = this.scaleWide = wide;
    this.scaleText.textContent = far;
    this.sheetNo.textContent = sheet;
    // The paper may have another size now.
    this.slips = null;
  }

  /** Puts the painted tiles on the paper and paints missing ones while there is time. */
  private sheets(): void {
    const { ctx, scale } = this;
    const { level, n, x0, z0, x1, z1, reach: wide, deep } = cover(this.x, this.z, this.w, this.h, this.mid, scale);
    const size = n * scale * this.ratio;
    const moving = this.fingers.size > 0 || this.flight !== null || this.vx !== 0 || this.vz !== 0;
    this.surveyed = this.survey!.prepare(this.x, this.z, wide, moving || this.fresh ? BUDGET : STILL, clock, deep, this.view(0));
    if (!this.surveyed) this.dirty = true;
    // Something did not come. It is asked for again in a while, without anybody moving the map.
    else if (!this.retry && !this.survey!.here(this.x, this.z, wide, deep)) {
      this.retry = window.setTimeout(() => {
        this.retry = 0;
        this.dirty = true;
      }, 1000);
    }
    if (this.parcels !== this.survey!.parcels) {
      this.parcels = this.survey!.parcels;
      this.discard();
    }
    const budget = this.fresh ? FIRST : BUDGET;
    this.fresh = false;
    const t0 = performance.now();
    this.clock++;
    let painted = 0;
    const cz = Math.floor((z0 + z1) / 2);
    const cx = Math.floor((x0 + x1) / 2);
    const reach = Math.max(cx - Math.floor(x0), Math.floor(x1) - cx, cz - Math.floor(z0), Math.floor(z1) - cz);
    const places: Place[] = [];
    // From the middle outwards, so that what you look at is there first.
    for (let ring = 0; ring <= reach; ring++) {
      for (let tz = cz - ring; tz <= cz + ring; tz++) {
        const edge = Math.abs(tz - cz) === ring;
        for (let tx = cx - ring; tx <= cx + ring; tx += edge || ring === 0 ? 1 : ring * 2) {
          if (tx < Math.floor(x0) || tx > Math.floor(x1) || tz < Math.floor(z0) || tz > Math.floor(z1)) continue;
          const px = Math.round((tx - x0) * size);
          const py = Math.round((tz - z0) * size);
          places.push({ tx, tz, px, py, pw: Math.round((tx + 1 - x0) * size) - px, ph: Math.round((tz + 1 - z0) * size) - py });
        }
      }
    }
    let washed = false;
    const [west, north, east, south] = this.view(0);
    for (const { tx, tz, px, py, pw, ph } of places) {
      const key = `${level}:${tx}:${tz}`;
      let t = this.tiles.get(key);
      // At least one tile per frame, however slow the machine is.
      if ((!t || t.has) && (painted === 0 || performance.now() - t0 < budget)) {
        const m = n * CH;
        const beyond = this.rim?.beyond((tx + 0.5) * m, (tz + 0.5) * m) ?? -Infinity;
        // Far out there is nothing to survey.
        const { have, missing } = this.rim && beyond - m * 0.71 > this.rim.soft ? { have: [], missing: 0 } : this.survey!.under(tx * m - MARGIN, tz * m - MARGIN, (tx + 1) * m + MARGIN, (tz + 1) * m + MARGIN);
        if (have.some(([, s]) => s.tram)) {
          this.trammed = this.survey;
          this.trams.hidden = false;
        }
        const all = missing === 0;
        const news = all ? have : have.filter(([k]) => !t?.has?.has(k));
        // Seen is what lies on the part of the tile that is on the screen.
        const shown = (): boolean => news.some(([, { bounds: b }]) => b[0] <= Math.min(east, (tx + 1) * m) && b[2] >= Math.max(west, tx * m) && b[1] <= Math.min(south, (tz + 1) * m) && b[3] >= Math.max(north, tz * m));
        if (all || worthPainting(t?.parts ?? 0, news.length, missing, shown(), this.flight !== null)) {
          painted++;
          if (!t) this.tiles.set(key, (t = { canvas: this.blank(), used: 0, has: new Set(), parts: 0 }));
          this.paint(t.canvas, level, tx, tz, news.map((h) => h[1]), all);
          if (all) {
            t.has = null;
            if (beyond + m * 0.71 > 0) this.surround(t.canvas, tx * m, tz * m, m, beyond);
          } else {
            t.parts++;
            for (const [k] of news) t.has!.add(k);
          }
        }
      }
      if (!t || t.has) {
        this.dirty = true;
        // Under all that is missing: the ground as far as it is known without a plan.
        if (!washed) this.rough(places);
        washed = true;
        this.stopgap(level, tx, tz, px, py, pw, ph);
      }
      if (t) {
        t.used = this.clock;
        ctx.drawImage(t.canvas, px, py, pw, ph);
      }
    }
    const keep = places.length * 2 + 6;
    if (this.tiles.size > keep) {
      for (const [k, t] of [...this.tiles].sort((a, b) => a[1].used - b[1].used).slice(0, this.tiles.size - keep)) {
        if (t.used === this.clock) break;
        this.tiles.delete(k);
        this.spare.push(t.canvas);
      }
      while (this.spare.length > 6) {
        const c = this.spare.pop()!;
        c.width = c.height = 0;
      }
    }
  }

  /** A canvas for one more tile, empty. */
  private blank(): HTMLCanvasElement {
    const c = this.spare.pop() ?? document.createElement('canvas');
    const px = Math.round(TILE * Math.min(this.ratio, 1.5));
    if (c.width !== px) c.width = c.height = px;
    else c.getContext('2d')!.clearRect(0, 0, px, px);
    return c;
  }

  /**
   * Water, town and country roughly, from the big plan alone, which costs next to nothing. It lies
   * under the tiles that are not complete. A real city is surveyed at once and needs none.
   */
  private rough(places: readonly Place[]): void {
    const { ctx } = this;
    const { plan } = this.game!;
    if (plan.fence) return;
    const [x0, z0, x1, z1] = this.view(0);
    const step = COARSE * 2 ** Math.max(0, Math.round(Math.log2(HOME / this.scale)));
    const i0 = Math.floor(x0 / step);
    const j0 = Math.floor(z0 / step);
    const cols = Math.ceil(x1 / step) - i0;
    const rows = Math.ceil(z1 / step) - j0;
    const key = `${step}:${i0}:${j0}:${cols}:${rows}`;
    if (this.wash?.key !== key) {
      const canvas = this.wash?.canvas ?? document.createElement('canvas');
      canvas.width = cols;
      canvas.height = rows;
      const small = canvas.getContext('2d')!;
      const { macro } = plan;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++) {
          const at = `${step}:${i0 + i}:${j0 + j}`;
          let colour = this.ground.get(at);
          if (!colour) {
            const x = (i0 + i + 0.5) * step;
            const z = (j0 + j + 0.5) * step;
            const built = macro.density(x, z);
            colour = this.tint[macro.site(...macro.nearest(x, z)).sea ? 'water' : built > OLDTOWN ? 'oldtown' : built > RURAL ? 'suburbs' : 'fields'];
            this.ground.set(at, colour);
          }
          small.fillStyle = colour;
          small.fillRect(i, j, 1, 1);
        }
      }
      this.wash = { key, canvas };
    }
    const at = this.locate(i0 * step, j0 * step);
    const wide = (step / CH) * this.scale * this.ratio;
    ctx.save();
    ctx.beginPath();
    for (const q of places) ctx.rect(q.px, q.py, q.pw, q.ph);
    ctx.clip();
    ctx.drawImage(this.wash.canvas, at.x * this.ratio, at.y * this.ratio, cols * wide, rows * wide);
    ctx.restore();
  }

  /** Until a tile is painted, a part of a coarser one will do. */
  private stopgap(level: number, tx: number, tz: number, px: number, py: number, pw: number, ph: number): void {
    for (let l = level - 1; l >= 0; l--) {
      const k = 1 << (level - l);
      const bx = Math.floor(tx / k);
      const bz = Math.floor(tz / k);
      const t = this.tiles.get(`${l}:${bx}:${bz}`);
      if (!t) continue;
      const s = t.canvas.width / k;
      t.used = this.clock;
      this.ctx.drawImage(t.canvas, (tx - bx * k) * s, (tz - bz * k) * s, s, s, px, py, pw, ph);
      return;
    }
  }

  /**
   * Paints a tile: areas, relief, visited ground, water, roads and rails, all from the same outlines
   * as the city itself. Until all of its sheets are there, they are added to what is on it, without
   * the hatching. The last time the whole tile is painted over.
   */
  private paint(c: HTMLCanvasElement, level: number, tx: number, tz: number, sheets: readonly Sheet[], whole: boolean): void {
    const { trail } = this.game!;
    const n = 32 >> level;
    const ctx = c.getContext('2d')!;
    const s = c.width / n;
    this.painted++;
    const x0 = tx * n;
    const z0 = tz * n;
    // From here on everything is in metres.
    const u = s / CH;
    const thin = 1 / u;
    ctx.setTransform(u, 0, 0, u, -x0 * s, -z0 * s);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    const plates = sheets.map((q) => {
      let p = this.plates.get(q);
      if (!p) this.plates.set(q, (p = plateOf(q)));
      return p;
    });
    if (whole) {
      ctx.fillStyle = this.tint.fields;
      ctx.fillRect(x0 * CH, z0 * CH, n * CH, n * CH);
    }
    ctx.lineWidth = thin;
    for (const p of plates) {
      for (const [area, path] of p.areas) {
        // The outline as well, or the paper shows between neighbours.
        ctx.fillStyle = ctx.strokeStyle = this.tint[this.shown(area)];
        ctx.fill(path);
        ctx.stroke(path);
      }
    }
    ctx.strokeStyle = this.inks.field;
    ctx.lineWidth = Math.max(1.4, thin * 0.8);
    for (const p of plates) ctx.stroke(p.fields);
    ctx.strokeStyle = this.inks.height;
    ctx.lineWidth = Math.max(1.6, thin);
    for (const p of plates) ctx.stroke(p.contours);
    ctx.strokeStyle = this.tint.water;
    for (const p of plates) {
      for (const [half, path] of p.rivers) {
        ctx.lineWidth = Math.max(half * 2, thin * 2);
        ctx.stroke(path);
      }
    }

    // Undermined ground: hatched, as on any honest survey.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = this.inks.dug;
    ctx.lineWidth = Math.max(1, s / 22);
    ctx.beginPath();
    for (let j = 0; j < (whole ? n : 0); j++) {
      for (let i = 0; i < n; i++) {
        if (!trail.has(x0 + i, z0 + j)) continue;
        for (let k = 1; k < 6; k += 2) {
          const t = (k / 3) * s;
          ctx.moveTo(i * s + Math.max(0, t - s), j * s + Math.min(t, s));
          ctx.lineTo(i * s + Math.min(t, s), j * s + Math.max(0, t - s));
        }
      }
    }
    ctx.stroke();

    ctx.setTransform(u, 0, 0, u, -x0 * s, -z0 * s);
    ctx.lineCap = 'round';
    ctx.strokeStyle = this.inks.road;
    for (const p of plates) {
      for (const [half, path] of p.roads) {
        // Lanes disappear first when the map gets smaller.
        ctx.lineWidth = Math.max(half * 2, thin * (half < 3 ? 0.8 : half < 5 ? 1.2 : 2.4));
        ctx.stroke(path);
      }
    }
    // A state road is wider than the others, with a line in its middle, so that nobody needs the colour.
    ctx.lineWidth = Math.max(9.4, thin * 3.2);
    for (const p of plates) ctx.stroke(p.states);
    ctx.strokeStyle = this.inks.state;
    ctx.lineWidth = Math.max(3, thin * 1.1);
    for (const p of plates) ctx.stroke(p.states);
    // Two bands with a light gap between them: the carriageways of a motorway, above everything that it crosses.
    ctx.strokeStyle = this.inks.fast;
    ctx.lineWidth = Math.max(24, thin * 5.4);
    for (const p of plates) ctx.stroke(p.fast);
    ctx.strokeStyle = this.inks.road;
    ctx.lineWidth = Math.max(5, thin * 1.2);
    for (const p of plates) ctx.stroke(p.fast);
    // Ways for cycles in short dashes, so that nobody needs the colour to tell them from a bus line.
    ctx.strokeStyle = this.inks.cycle;
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(3.8, thin * 1.2);
    ctx.setLineDash([Math.max(9, thin * 3.4), Math.max(5, thin * 1.8)]);
    for (const p of plates) ctx.stroke(p.routes);
    ctx.setLineDash([]);
    ctx.lineCap = 'round';
    this.tramway(ctx, plates, thin);
    // Bus lines only where the streets are wide enough to tell them apart.
    if (level > 0) {
      for (const p of plates) {
        if (!p.bus) continue;
        ctx.strokeStyle = inked(p.bus.colour, this.inks.bus);
        ctx.lineWidth = Math.max(1.8, thin * 1.7);
        ctx.stroke(p.bus.way);
        if (level < 2) continue;
        ctx.fillStyle = this.inks.stop;
        ctx.lineWidth = Math.max(2.4, thin * 1.7);
        ctx.fill(p.bus.stops);
        ctx.stroke(p.bus.stops);
      }
    }
    if (level > 0) this.platforms(ctx, sheets, thin);
    // Across the line: sleepers. Along it: the track.
    ctx.strokeStyle = this.inks.ink;
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(9, thin * 6);
    ctx.setLineDash([Math.max(1.8, thin * 1.4), Math.max(9, thin * 6)]);
    for (const p of plates) ctx.stroke(p.rails);
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(2.6, thin * 1.5);
    for (const p of plates) ctx.stroke(p.rails);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /** Lays the greys over a tile at the border of a real city, and the paper over those. `beyond` is how far out its middle lies. */
  private surround(tile: HTMLCanvasElement, x: number, z: number, m: number, beyond: number): void {
    const rim = this.rim!;
    const px = tile.width;
    const u = px / m;
    const [grey, cover] = this.layers.map((c) => {
      if (c.width !== px) c.width = c.height = px;
      const ctx = c.getContext('2d')!;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, px, px);
      ctx.setTransform(u, 0, 0, u, -x * u, -z * u);
      return ctx;
    }) as [CanvasRenderingContext2D, CanvasRenderingContext2D];
    const far = beyond + m * 0.71;
    const tiled = tile.getContext('2d', { alpha: false })!;
    tiled.setTransform(1, 0, 0, 1, 0, 0);
    const close = beyond - m * 0.71 < rim.soft;
    if (this.around && close) {
      // Streets and houses go on in their colours while these fade, so that the city does not end at a line.
      const { inks, tint } = this;
      this.around.paint(cover, x, z, m, 1 / u, { land: tint.meadow, sea: tint.water, green: tint.park, built: tint.oldtown, hill: inks.height, road: inks.road, kerb: inks.road, rail: inks.ink });
      rim.cut(cover, 0, BLEND, 1 / u);
      tiled.drawImage(cover.canvas, 0, 0);
      cover.clearRect(x, z, m, m);
    }
    if (this.around) this.around.paint(grey, x, z, m, 1 / u, this.inks === DARK ? DIM : PALE);
    if (!this.around || far > rim.margin) {
      cover.fillStyle = this.inks.paper;
      cover.fillRect(x, z, m, m);
      if (this.around) rim.cut(cover, rim.margin, rim.margin + rim.end, 1 / u);
      grey.setTransform(1, 0, 0, 1, 0, 0);
      grey.drawImage(cover.canvas, 0, 0);
      grey.setTransform(u, 0, 0, u, -x * u, -z * u);
    }
    if (close) rim.cut(grey, 0, rim.soft, 1 / u);
    tiled.drawImage(grey.canvas, 0, 0);
  }

  // Labels and symbols

  private block(x: number, y: number, hw: number, hh: number): void {
    this.boxes.push(x - hw, y - hh, x + hw, y + hh);
  }

  private taken(x: number, y: number, hw: number, hh: number): boolean {
    const b = this.boxes;
    for (let k = 0; k < b.length; k += 4) if (x + hw > b[k]! && x - hw < b[k + 2]! && y + hh > b[k + 1]! && y - hh < b[k + 3]!) return true;
    return false;
  }

  private stroke(path: string, x: number, y: number, size: number, colour: string, width = 2.4): void {
    let p = this.paths.get(path);
    if (!p) this.paths.set(path, (p = new Path2D(path)));
    const { ctx } = this;
    ctx.save();
    ctx.translate(x - size / 2, y - size / 2);
    ctx.scale(size / 24, size / 24);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke(p);
    ctx.restore();
  }

  /** The rectangle in view, and some more around it. */
  private view(more: number): [number, number, number, number] {
    const k = CH / this.scale;
    return [this.x - (this.w / 2 + more) * k, this.z - (this.mid + more) * k, this.x + (this.w / 2 + more) * k, this.z + (this.h - this.mid + more) * k];
  }

  private labels(g: Game): void {
    const { ctx } = this;
    const px = this.letter;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.lineJoin = 'round';
    const names: Name[] = [];
    const sport = sportOf(g.seed);
    for (const s of this.survey!.drawn(...this.view(260))) names.push(...s.names);
    // Large areas first, also those just out of view, so that names do not hop around while panning.
    // Question marks come before all of them: they are small, and a name in their place would hide them.
    names.sort((a, b) => Number(this.secret(b.area)) - Number(this.secret(a.area)) || b.size - a.size || a.x - b.x);
    const placed: [number, number, Area][] = [];
    for (const { x, z, area: d } of names) {
      if (this.rim && this.rim.beyond(x, z) > 0) continue;
      // The offices have signs of their own.
      if (isListed(d)) continue;
      const p = this.locate(x, z);
      if (this.secret(d)) {
        if (Math.hypot(x - g.hole.x, z - g.hole.z) >= RUMOUR) continue;
        this.badge(p.x, p.y, 13, UNKNOWN_PATH, BROWN, WHITE);
        this.block(p.x, p.y, 15, 15);
        continue;
      }
      const name = areaName(d, g.seed);
      ctx.font = `800 ${px}px ${this.family}`;
      let tw = this.widths.get(name);
      if (tw === undefined) this.widths.set(name, (tw = ctx.measureText(name).width));
      const mark = px * 1.35;
      const hw = (tw + mark + 4) / 2 + 3;
      const hh = px * 1.15;
      // One name is enough for neighbours of the same kind.
      if (placed.some((q) => q[2] === d && Math.abs(q[0] - p.x) < hw * 2 + 50 && Math.abs(q[1] - p.y) < 90)) continue;
      if (this.taken(p.x, p.y, hw, hh)) continue;
      this.block(p.x, p.y, hw, hh);
      placed.push([p.x, p.y, d]);
      const left = p.x - hw + 3;
      const top = p.y - px * 0.4;
      this.stroke(DISTRICT_PATH[d], left + mark / 2, top, mark, this.tint[d], 7);
      this.stroke(DISTRICT_PATH[d], left + mark / 2, top, mark, this.inks.ink, 2.5);
      ctx.strokeStyle = this.tint[d];
      ctx.lineWidth = 4.5;
      ctx.strokeText(name, left + mark + 4, top);
      ctx.fillStyle = this.inks.ink;
      ctx.fillText(name, left + mark + 4, top);
      const full = GRADE_PIPS[appetite(d, g.hole.r, sport).grade];
      for (let k = 0; k < 3; k++) {
        const cx = left + mark + 8 + k * px * 0.72;
        ctx.beginPath();
        ctx.arc(cx, p.y + px * 0.62, px * 0.25, 0, 7);
        ctx.fillStyle = k < full ? this.inks.ink : this.inks.chalk;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = this.inks.ink;
        ctx.stroke();
      }
    }
  }

  private badge(x: number, y: number, r: number, path: string, fill: string, ink: string): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = fill === this.inks.ink ? this.inks.chalk : SOOT;
    ctx.stroke();
    this.stroke(path, x, y, r * 1.35, ink, 2.6);
  }

  /** Names of restaurants, once there is room for them. */
  private signs(): void {
    const { ctx } = this;
    const px = this.letter * 0.82;
    ctx.font = `700 ${px}px ${this.family}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    for (const s of this.survey!.drawn(...this.view(60))) {
      for (const sign of s.signs) {
        const name = signText(sign);
        const p = this.locate(sign.x, sign.z);
        const hw = ctx.measureText(name).width / 2 + 3;
        if (this.taken(p.x, p.y, hw, px * 0.7)) continue;
        this.block(p.x, p.y, hw, px * 0.7);
        ctx.strokeStyle = this.inks.chalk;
        ctx.lineWidth = 3.5;
        ctx.strokeText(name, p.x, p.y);
        ctx.fillStyle = this.inks.ink;
        ctx.fillText(name, p.x, p.y);
      }
    }
  }

  /** Trams run on two lines with light between them, their stops are square. Nothing else on the map looks like that, whatever its colour. */
  private tramway(ctx: CanvasRenderingContext2D, plates: readonly Plate[], thin: number): void {
    const dark = TRAMS[this.inks === DARK ? 1 : 0];
    // Every street is a line of its own: round ends leave no notch where two of them meet at a corner.
    ctx.lineCap = 'round';
    for (const [colour, wide, least] of [[dark, 9, 5], [this.inks.stop, 4.6, 2]] as const) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = Math.max(wide, thin * least);
      for (const p of plates) ctx.stroke(p.trams);
    }
  }

  private platforms(ctx: CanvasRenderingContext2D, sheets: readonly Sheet[], thin: number): void {
    const r = Math.max(HALT, thin * 3.2);
    ctx.fillStyle = this.inks.stop;
    ctx.strokeStyle = TRAMS[this.inks === DARK ? 1 : 0];
    ctx.lineWidth = Math.max(3, thin * 1.7);
    for (const s of sheets) {
      for (const q of s.tram?.stops ?? []) {
        ctx.fillRect(q.x - r, q.z - r, r * 2, r * 2);
        ctx.strokeRect(q.x - r, q.z - r, r * 2, r * 2);
      }
    }
  }

  /** Names of tram stops, below their marks, where nothing else needs the room. */
  private halts(): void {
    const { ctx } = this;
    const px = this.letter * 0.82;
    ctx.font = `700 ${px}px ${this.family}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    const half = (HALT / CH) * this.scale;
    // Neither over another mark, nor over a station, nor into the hole, which may be a large one.
    const { hole } = this.game!;
    const me = this.locate(hole.x, hole.z);
    const wide = (hole.r / CH) * this.scale + 6;
    this.block(me.x, me.y, wide, wide);
    const r = clamp(this.scale * 0.5, 7, 12);
    for (const s of this.survey!.drawn(...this.view(60))) {
      for (const [x, z] of s.stations) {
        const p = this.locate(x, z);
        this.block(p.x, p.y, r, r);
      }
      for (const q of s.tram?.stops ?? []) {
        const p = this.locate(q.x, q.z);
        this.block(p.x, p.y, half, half);
      }
    }
    const done: Halt[] = [];
    for (const s of this.survey!.drawn(...this.view(60))) {
      for (const q of s.tram?.stops ?? []) {
        // The platforms of a stop may be in two streets, and a street may be on two sheets.
        if (!q.name || done.some((o) => o.name === q.name && Math.hypot(o.x - q.x, o.z - q.z) < 150)) continue;
        const p = this.locate(q.x, q.z);
        const y = p.y + half + px * 0.9;
        const hw = ctx.measureText(q.name).width / 2 + 3;
        if (this.taken(p.x, y, hw, px * 0.7)) continue;
        this.block(p.x, y, hw, px * 0.7);
        done.push(q);
        ctx.strokeStyle = this.inks.chalk;
        ctx.lineWidth = 3.5;
        ctx.strokeText(q.name, p.x, y);
        ctx.fillStyle = this.inks.ink;
        ctx.fillText(q.name, p.x, y);
      }
    }
  }

  private stations(): void {
    const r = clamp(this.scale * 0.5, 7, 12);
    for (const s of this.survey!.drawn(...this.view(20))) {
      for (const [x, z] of s.stations) {
        const p = this.locate(x, z);
        if (!this.taken(p.x, p.y, r, r)) this.badge(p.x, p.y, r, MAP_PATH.station, this.inks.ink, this.inks.chalk);
      }
    }
  }

  /** The ways of all ferries in view. Those that are not known yet follow in the next frames. */
  private ferries(g: Game): Route[] {
    const [x0, z0, x1, z1] = this.view(20);
    const out = new Map<number, Route>();
    const from = clock();
    for (let j = Math.floor(z0 / SEA); j <= Math.floor(z1 / SEA); j++) {
      for (let i = Math.floor(x0 / SEA); i <= Math.floor(x1 / SEA); i++) {
        const key = `${i}:${j}`;
        let ways = this.ways.get(key);
        if (!ways) {
          if (clock() - from > BUDGET) {
            this.dirty = true;
            continue;
          }
          this.ways.set(key, (ways = g.world.plan.macro.routes((i + 0.5) * SEA, (j + 0.5) * SEA)));
        }
        for (const r of ways) out.set(r.id, r);
      }
    }
    return [...out.values()];
  }

  /** Is a ferry still running? Not without its ship, or without one of its berths. */
  private runs(g: Game, r: Route): boolean {
    return g.ferries.timetable.standing({ id: r.id, from: r.from.id, to: r.to.id, pts: r.pts }).open;
  }

  /** Ferries are white dashes on the water, and thin grey ones when they no longer run. */
  private courses(g: Game, ferries: readonly Route[]): void {
    const { ctx } = this;
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (const r of ferries) {
      const open = this.runs(g, r);
      ctx.beginPath();
      for (let k = 0; k < r.pts.length; k += 2) {
        const p = this.locate(r.pts[k]!, r.pts[k + 1]!);
        ctx.lineTo(p.x, p.y);
      }
      ctx.setLineDash(open ? [9, 6] : [4, 7]);
      ctx.strokeStyle = SOOT;
      ctx.lineWidth = open ? 5.5 : 4;
      ctx.stroke();
      ctx.strokeStyle = open ? WHITE : GREY;
      ctx.lineWidth = open ? 3 : 2.5;
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  /** A sign at both ends of a ferry. When it no longer runs they are crossed out, and one more stands halfway. */
  private berths(g: Game, ferries: readonly Route[]): void {
    const r = clamp(this.scale * 0.55, 8, 12);
    for (const f of ferries) {
      const open = this.runs(g, f);
      const m = (f.pts.length >> 2) * 2;
      const at: [number, number][] = [
        [f.from.x, f.from.z],
      ];
      if (!f.to.sea) at.push([f.to.x, f.to.z]);
      if (!open) at.push([f.pts[m]!, f.pts[m + 1]!]);
      for (const [x, z] of at) {
        const p = this.locate(x, z);
        if (this.taken(p.x, p.y, r, r)) continue;
        this.block(p.x, p.y, r, r);
        this.badge(p.x, p.y, r, MAP_PATH.ferry, open ? WHITE : GREY, SOOT);
        if (open) continue;
        this.cancel(p.x, p.y, r * 0.75);
      }
    }
  }

  /** A line through a sign: this is no more. */
  private cancel(x: number, y: number, r: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.moveTo(x - r, y - r);
    ctx.lineTo(x + r, y + r);
    ctx.lineCap = 'round';
    ctx.lineWidth = 5;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = SHUT;
    ctx.stroke();
  }

  /** What lies on the sheet. Nobody can see what is below. */
  private papers(): Rect[] {
    return (this.slips ??= ['.map-title', '.map-close', '.map-card', '.map-tools'].map((cls): Rect => {
      const r = this.root.querySelector(cls)!.getBoundingClientRect();
      return [r.left, r.top, r.right, r.bottom];
    }));
  }

  /** Where the signs of the offices go in this frame: on their places, or at the edge of the sheet if those cannot be seen. */
  private place(g: Game): Plaque[] {
    const { ctx } = this;
    const posts = postsOf(g);
    if (posts.length !== this.posted) {
      this.posted = posts.length;
      this.describe();
    }
    if (posts.length === 0) return [];
    const px = this.letter * 0.86;
    ctx.font = `800 ${px}px ${this.family}`;
    const size = (lines: Plaque['lines']): Size => ({ wide: 2 * Math.max(...lines.map((l) => ctx.measureText(l.text).width / 2 + 4 + (l.hole ? px * 0.5 : 0))), high: lines.length * px * 1.15 + 4 });
    const made = posts.map((post) => {
      const line = { text: brief(post), hole: post.left > 0 && !post.locked };
      const far = distance(Math.hypot(post.x - g.hole.x, post.z - g.hole.z));
      const home = [...(this.scale >= NAMES ? [{ text: post.name, hole: false }] : []), line];
      const edge = [[{ text: far, hole: false }, line], [line]];
      return { post, home, edge, place: { ...this.locate(post.x, post.z), home: size(home), edge: edge.map(size) } };
    });
    const me = this.locate(g.hole.x, g.hole.z);
    const at = pinned(made.map((m) => m.place), [0, 0, this.w, this.h], this.papers(), [this.w / 2, this.mid], around(me.x, me.y, 22));
    return made.map(({ post, home, edge }, k) => {
      const q = at[k]!;
      // Names of districts and the like make room for all of it.
      for (const r of [...footprint(q), ...(q.text ? [q.text] : [])]) this.boxes.push(...r);
      return { post, at: q, lines: q.to === null ? home : (edge[q.short] ?? []) };
    });
  }

  /** The sign of an office. A small hole in front of the size: that is what has to grow. It is filled once it has. */
  private plaque({ post, at, lines }: Plaque, r: number): void {
    const { ctx } = this;
    const { x, y } = at;
    const shut = post.left === 0;
    if (at.to !== null) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(at.to);
      ctx.beginPath();
      // Outside of the corners of the square, whichever way it points.
      ctx.moveTo(POST + 13, 0);
      ctx.lineTo(POST + 2, -9);
      ctx.lineTo(POST + 2, 9);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = WHITE;
      ctx.stroke();
      ctx.fillStyle = shut ? GREY : NAVY;
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.roundRect(x - POST, y - POST, POST * 2, POST * 2, 5);
    ctx.fillStyle = shut ? GREY : NAVY;
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = WHITE;
    ctx.stroke();
    this.stroke(post.path, x, y, POST * 1.55, shut ? SOOT : WHITE, 2.4);
    if (shut) this.cancel(x, y, POST * 0.75);
    const { text: room } = at;
    if (!room) return;
    const px = this.letter * 0.86;
    ctx.font = `800 ${px}px ${this.family}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.lineJoin = 'round';
    lines.forEach(({ text, hole }, k) => {
      const ty = room[1] + 2 + (k + 0.5) * px * 1.15;
      const tx = (room[0] + room[2]) / 2 + (hole ? px * 0.5 : 0);
      ctx.strokeStyle = this.inks.chalk;
      ctx.lineWidth = 4.5;
      ctx.strokeText(text, tx, ty);
      ctx.fillStyle = this.inks.ink;
      ctx.fillText(text, tx, ty);
      if (!hole) return;
      ctx.beginPath();
      ctx.arc(tx - ctx.measureText(text).width / 2 - px * 0.55, ty, px * 0.32, 0, TAU);
      ctx.lineWidth = 5;
      ctx.stroke();
      ctx.fillStyle = r >= post.first ? this.inks.ink : this.inks.chalk;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = this.inks.ink;
      ctx.stroke();
    });
  }

  private crews(g: Game, draw: boolean): void {
    const spot = (x: number, z: number, path: string, fill: string, r: number): void => {
      if (this.rim && this.rim.beyond(x, z) > 0) return;
      const p = this.locate(x, z);
      if (draw) this.badge(p.x, p.y, r, path, fill, SOOT);
      else this.block(p.x, p.y, r + 2, r + 2);
    };
    for (const c of g.traffic.cars) if (c.active && c.obj.arch.key === 'mixer') spot(c.obj.x, c.obj.z, MAP_PATH.mixer, HAZARD, 9);
    const { rover } = g.field;
    if (rover.active) spot(rover.obj!.x, rover.obj!.z, MAP_PATH.crawler, HAZARD, 9);
    if (g.tender.boat) spot(g.tender.boat.obj.x, g.tender.boat.obj.z, MAP_PATH.tender, HAZARD, 9);
    const { obj } = g.inspection.visit;
    if (obj) spot(obj.x, obj.z, MAP_PATH.inspector, HAZARD, 9);
    const up = g.lookout.balloon.obj;
    if (up) spot(up.x, up.z, MAP_PATH.lookout, HAZARD, 9);
    const { zone } = g.quiet;
    if (zone.phase !== 'none') spot(zone.x, zone.z, MAP_PATH.quiet, HAZARD, 9);
    for (const f of g.services.fires) if (f.active && f.lit) spot(f.x, f.z, MAP_PATH.fire, YELLOW, 10);
    if (g.crews.heli.active) spot(g.crews.heli.x, g.crews.heli.z, MAP_PATH.heli, HAZARD, 11);
    if (g.larder.town) spot(g.larder.town.x, g.larder.town.z, MAP_PATH.meal, PINK, 13);
    if (g.beacon.active) spot(g.beacon.x, g.beacon.z, MAP_PATH.event, YELLOW, 13);
  }

  /** A depression on a survey map is a closed line with ticks that point downhill. */
  private you(g: Game, x: number, y: number): void {
    const { ctx, scale } = this;
    const { hole } = g;
    const r = Math.max(11, (hole.r / CH) * scale);
    const v = Math.hypot(hole.vx, hole.vz);
    if (v > 0.4) {
      const a = Math.atan2(hole.vz, hole.vx);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(r + 14, 0);
      ctx.lineTo(r + 3, -8);
      ctx.lineTo(r + 3, 8);
      ctx.closePath();
      ctx.fillStyle = HAZARD;
      ctx.strokeStyle = SOOT;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(x, y, r + 3, 0, 7);
    ctx.fillStyle = WHITE;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = SOOT;
    ctx.fill();
    ctx.beginPath();
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      ctx.moveTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
      ctx.lineTo(x + Math.cos(a) * r * 0.55, y + Math.sin(a) * r * 0.55);
    }
    ctx.lineCap = 'butt';
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.strokeStyle = YELLOW;
    ctx.stroke();
  }

  private pin(goal: Goal, up: number): void {
    const { ctx } = this;
    const p = this.locate(goal.x, goal.z);
    p.y -= up;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x, p.y - 28);
    ctx.lineTo(p.x + 17, p.y - 21);
    ctx.lineTo(p.x, p.y - 14);
    ctx.lineJoin = 'round';
    ctx.lineWidth = 6;
    ctx.strokeStyle = this.inks.chalk;
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.strokeStyle = this.inks.ink;
    ctx.fillStyle = HAZARD;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, 7);
    ctx.fillStyle = this.inks.ink;
    ctx.fill();
  }
}

const sign = (path: string): HTMLElement => icon(svg(`<path d="${path}"/>`));

function pips(grade: Grade): HTMLElement {
  const s = el('span', 'pips');
  for (let k = 0; k < 3; k++) s.append(el('i', k < GRADE_PIPS[grade] ? 'on' : ''));
  s.setAttribute('aria-hidden', 'true');
  return s;
}
