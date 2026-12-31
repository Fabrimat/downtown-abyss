import { LEVEL_ICON, levelName } from './difficulty';
/**
 * The title screen: the name of the game, the form for the next run, and the files with everything
 * else. The city behind it is the picture, so the hole stands in whatever the papers leave free.
 */
import type { NoMap } from '../cities/maps';
import { CITY_NAMES, realCityOf, type PlaceName, type RealName } from '../cities/names';
import { holeSize, list, number, t } from '../lang';
import type { Kept } from '../kept';
import type { Installer } from '../offline';
import { LOOKS } from '../looks';
import { MODES, type ModeId } from '../modes';
import { COUNTED, found, type Museum } from '../museum';
import { ALL_STAMPS, countStamps } from '../permits';
import { CITIES, WORLD, elsewhere, type Save, type Settings } from '../save';
import { dayAt } from '../sim/game';
import { MUTATIONS } from '../sim/mutations';
import { radiusForMass } from '../sim/rules';
import { SEASONS, nextSeason } from '../sim/seasons';
import { byline } from './byline';
import { el, icon, type Child } from './dom';
import { homeHint, newsSlip } from './home';
import { ICON, SEASON_ICON } from './icons';
import { installCard } from './install';
import { lettering } from './lettering';
import { bar, button, signButton, stampCards } from './parts';
import { PERMIT_ICON } from './permit-icons';

/** A place in the picture, as a share of its width and height. */
export interface Seat {
  x: number;
  y: number;
}

export type Drawer = 'permits' | 'mutations' | 'looks' | 'records' | 'museum' | 'settings';

export interface Host {
  readonly save: Save;
  readonly museum: Museum;
  open(cls: string, back: (() => void) | null, ...kids: Child[]): void;
  /** Opens one of the pages. The way back leads to the title, or to where it was opened. */
  drawer(which: Drawer, back?: () => void): void;
  /** Shows the title again. */
  title(): void;
  click(): void;
  settings(s: Settings): void;
  start(): void;
  goOn(): void;
  left(): Kept | null;
  /** Why the last run could not come along. */
  spoilt(): 'city' | 'copy' | null;
  /** Stamps given for older runs. */
  backlog(): number;
  /** These news have been put away. */
  told(which: 'spoilt' | 'backlog'): void;
  /** Where the hole should stand. */
  seat(at: Seat): void;
  /** The city behind the title follows the name: see Actions in ui.ts. */
  city(name: string, how: 'typing' | 'chosen' | 'kept'): void;
  readonly installer: Installer;
  /** The steps to install the game by hand. */
  installHow(): void;
  /** All progress as a text, and the page where it can be copied by hand. */
  copyOut(): string;
  progress(): void;
}

export const MODE_ICON: Record<ModeId, string> = { hungry: ICON.eat, sated: ICON.cup };

/** The name of the game. The second word goes under, letter by letter. */
function logo(city: string): HTMLElement {
  const sink = lettering('Abyss', { gap: 2.5, weight: 1.6, label: '', drop: (i) => [0.1, 0.8, 0.35, 1.2, 1.75][i] ?? 0 });
  sink.setAttribute('aria-hidden', 'true');
  const name = el('h1', '', lettering('Downtown', { gap: 2.15, label: 'Downtown Abyss' }), el('span', 'sink', sink));
  const real = realCityOf(city);
  return el('div', 'logo', name, real ? el('p', 'whereabouts', CITY_NAMES[real]) : '', byline());
}

/** One line for each mode, to be ticked: what it is called, what it is, and the best run in it. */
function modes(h: Host): HTMLElement {
  const s = h.save.settings;
  const rows = el('div', 'modes');
  rows.setAttribute('role', 'radiogroup');
  rows.setAttribute('aria-label', t('mode.label'));
  for (const m of MODES) {
    const pick = el('input', 'sr-only');
    pick.type = 'radio';
    pick.name = 'mode';
    pick.value = m.id;
    pick.checked = m.id === s.mode;
    pick.setAttribute('aria-label', t(`mode.${m.id}`));
    pick.addEventListener('change', () => {
      s.mode = m.id;
      h.click();
      h.settings(s);
    });
    const line = el('small', '', t(`mode.${m.id}_line`));
    line.id = `mode-${m.id}-line`;
    const top = m.records(h.save).find(r => (r.lowest ?? 'normal') === s.difficulty);
    const best = top ? el('span', 'best', t('title.best', { n: top.score })) : null;
    if (best) best.id = `mode-${m.id}-best`;
    // The difficulty sits on the sign of the chosen mode, beside its name, and takes no room of its own.
    const level = el('span', 'level-now', icon(LEVEL_ICON[s.difficulty]));
    level.id = `mode-${m.id}-level`;
    level.setAttribute('role', 'img');
    level.setAttribute('aria-label', levelName(s.difficulty));
    pick.setAttribute('aria-describedby', [level.id, line.id, ...(best ? [best.id] : [])].join(' '));
    rows.append(el('label', 'mode', pick, el('span', 'tick', icon(MODE_ICON[m.id]), level), el('span', 'words', el('b', '', t(`mode.${m.id}`)), line), best));
  }
  return rows;
}

/** A slip about one thing. On a phone it comes up from below, where the thumb is. */
function slip(h: Host, cls: string, name: string, back: () => void, ...kids: Child[]): void {
  const shut = press(h, signButton(ICON.close, t('page.back'), back, 'shut'));
  const paper = el('div', `paper ask ${cls}`, el('div', 'ask-head', el('h2', '', lettering(name)), shut), ...kids);
  paper.setAttribute('role', 'dialog');
  paper.setAttribute('aria-modal', 'true');
  paper.setAttribute('aria-label', name);
  h.open('dialog picker', back, paper);
}

/** The season of the next run. */
function seasonSlip(h: Host, back: () => void): void {
  const s = h.save.settings;
  const cards = (['next', ...SEASONS] as const).map((k) => ({ value: k, name: k === 'next' ? t('season.turn') : t(`season.${k}`), sign: k === 'next' ? ICON.again : SEASON_ICON[k], cls: `in-${k}` }));
  slip(h, 'seasons', t('season.label'), back, stampCards(t('season.label'), cards, s.season, (k) => {
    s.season = k;
    h.click();
    // The city behind turns at once.
    h.settings(s);
    back();
  }), el('p', '', t('season.turn_note')));
}

function cardsSlip(h: Host, back: () => void): void {
  const s = h.save.settings;
  const cards = [
    { value: 'on', name: t('title.cards_on'), note: t('title.cards_on_note'), sign: ICON.cards },
    { value: 'off', name: t('title.cards_off'), note: t('title.cards_off_note'), sign: ICON.close },
  ] as const;
  slip(h, 'with-cards', t('title.cards'), back, stampCards(t('title.cards'), cards, s.cards ? 'on' : 'off', (v) => {
    s.cards = v === 'on';
    h.click();
    h.settings(s);
    back();
  }), press(h, button(t('title.cards_see'), () => h.drawer('mutations', () => cardsSlip(h, back)), { sign: ICON.cards })));
}

/** The name that is chosen, those used last, and those of the best runs. */
export const lastCities = (save: Save): string[] => [...new Set([save.settings.city, ...save.settings.cities, ...MODES.flatMap((m) => m.records(save)).map((r) => r.city)])].filter((c) => c !== '').slice(0, CITIES);

/** The name of the city: a new one, one from before, or one to type in. */
function citySlip(h: Host, back: () => void): void {
  const s = h.save.settings;
  const name = (city: string): void => {
    s.city = city;
    if (city) s.cities = [...new Set([city, ...s.cities])].slice(0, CITIES);
    h.settings(s);
    h.city(city, 'chosen');
    back();
  };
  const leave = (): void => {
    h.city('', 'kept');
    back();
  };
  const cards = stampCards(t('settings.city'), [{ value: '', name: t('title.city_new'), sign: ICON.city }, ...lastCities(h.save).map((c) => ({ value: c, name: c, ...(realCityOf(c) ? { note: t('title.city_real') } : {}) }))], s.city, (c) => {
    h.click();
    name(c);
  });
  const input = el('input');
  input.type = 'text';
  input.id = 'city-name';
  input.maxLength = 24;
  input.placeholder = t('settings.city_empty');
  input.autocomplete = 'off';
  input.value = s.city;
  const done = (): void => name(input.value.trim());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      // Or the same key would press the button that has the focus next, and start the run.
      e.preventDefault();
      done();
    }
  });
  const label = el('label', '', t('title.city_name'));
  label.htmlFor = input.id;
  const note = el('p');
  note.id = 'city-note';
  // Whoever cannot see it hears when the name is one of those.
  note.setAttribute('aria-live', 'polite');
  const tell = (): void => {
    const real = realCityOf(input.value) !== null;
    const text = t(real ? 'title.city_real' : 'settings.city_note');
    if (note.textContent !== text) note.textContent = text;
    note.classList.toggle('real', real);
  };
  input.addEventListener('input', () => {
    tell();
    h.city(input.value.trim(), 'typing');
  });
  tell();
  input.setAttribute('aria-describedby', note.id);
  slip(h, 'cities', t('settings.city'), leave, cards, el('div', 'typed', label, input, press(h, button(t('title.city_done'), done, { kind: 'main' }))), note);
}

/** Where to begin in a large real city. */
export function placeSlip(name: RealName, places: readonly PlaceName[], back: HTMLElement, choose: (at: PlaceName) => void): HTMLElement {
  const cards = stampCards(t('title.where'), places.map((k) => ({ value: k, name: t(`title.at_${k}`) })), null, choose);
  return el('div', 'paper ask cities', el('div', 'ask-head', el('h2', '', lettering(t(`title.real_${name}`))), back), el('p', '', t('title.where')), cards);
}

/** While the map of a real city is on its way, or when it did not come. */
export function mapSlip(name: RealName, failed: NoMap | null, back: () => void, again: () => void): HTMLElement {
  const text = el('p', '', t(failed ? `title.map_${failed}` : 'title.map_loading'));
  text.setAttribute('role', 'status');
  const leave = button(t('page.back'), back);
  leave.dataset['focus'] = '';
  return el('div', 'paper ask', el('h2', '', lettering(t(`title.real_${name}`))), text, el('div', 'go', failed ? button(t('offline.retry'), again, { kind: 'main' }) : null, leave));
}

/** What a run needs to know before it starts. Each tile opens a slip of its own. */
function form(h: Host, again: () => void): HTMLElement[] {
  const s = h.save.settings;
  const tile = (cls: string, sign: string, name: string, state: string, set: boolean, open: (h: Host, back: () => void) => void): HTMLElement => {
    // The space is for whoever hears it: the name and what is chosen are two things.
    const b = el('button', `tile ${cls}${set ? ' set' : ''}`, icon(sign), el('b', '', name), ' ', el('small', '', state));
    b.type = 'button';
    b.setAttribute('aria-haspopup', 'dialog');
    b.addEventListener('click', () => open(h, () => {
      again();
      // Whoever uses a keyboard goes on where they were, and not on the button that starts the run.
      if (document.activeElement?.matches('[data-focus]')) document.querySelector<HTMLElement>(`.paper .${cls}`)?.focus();
    }));
    return press(h, b);
  };
  // Dashed as long as it goes round by itself.
  const season = s.season === 'next' ? nextSeason(h.save.season) : s.season;
  return [
    modes(h),
    el(
      'div',
      'options',
      tile('cards', ICON.cards, t('title.cards'), t(s.cards ? 'title.cards_on' : 'title.cards_off'), s.cards, cardsSlip),
      tile('season', SEASON_ICON[season], t('season.label'), t(`season.${season}`), s.season !== 'next', seasonSlip),
      tile('city', realCityOf(s.city) ? ICON.map : ICON.city, t(realCityOf(s.city) ? 'title.city_real' : 'over.city'), s.city || t('title.city_new'), s.city !== '', citySlip),
    ),
  ];
}

/** Every button of this page sounds the same. */
function press<T extends HTMLElement>(h: Host, b: T): T {
  // First, or the page it leads to would already be there.
  b.addEventListener('click', () => h.click(), { capture: true });
  return b;
}

/** The run that was left. Its mode is fixed, so there is nothing to choose. */
function leftRun(h: Host, { run, city }: Kept): HTMLElement[] {
  const facts = [levelName(run.difficulty ?? 'normal'), t('title.left_points', { n: run.score }), holeSize(radiusForMass(run.mass)), t('over.reached_day', { n: dayAt(run.time) })];
  if (city) facts.push(city);
  const about = el('div', 'left', el('span', 'tick', icon(MODE_ICON[run.mode])), el('span', 'words', el('b', '', t(`mode.${run.mode}`)), el('small', '', list(facts))));
  about.id = 'title-left';
  const go = press(h, button(t('title.go_on'), () => h.goOn(), { kind: 'main' }));
  go.classList.add('primary');
  go.setAttribute('aria-describedby', about.id);
  go.dataset['focus'] = '';
  const anew = press(h, button(t('title.anew'), () => newRun(h, run.score)));
  anew.classList.add('anew');
  return [about, el('div', 'go', go, anew)];
}

/** The form again, for whoever leaves a run behind. */
function newRun(h: Host, score: number): void {
  const back = (): void => h.title();
  const start = press(h, button(t('title.anew_do'), () => h.start(), { kind: 'main' }));
  start.classList.add('primary');
  const keep = press(h, button(t('progress.keep'), back));
  // The safe answer has the focus.
  keep.dataset['focus'] = '';
  h.open('dialog', back, el('div', 'paper ask', el('h2', '', lettering(t('title.anew_sure'))), realCityOf(h.save.settings.city) ? null : el('p', '', t('title.anew_what', { n: score })), ...form(h, () => newRun(h, score)), el('div', 'go', start, keep)));
}

/** One of the files, with how much of it is full. */
function dossier(h: Host, which: Drawer, sign: string, note = '', share?: number): HTMLButtonElement {
  const gauge = share === undefined ? null : bar('');
  if (gauge && share !== undefined) {
    gauge.set(share);
    // The note says the same in words.
    gauge.el.setAttribute('aria-hidden', 'true');
  }
  const small = note ? el('small', '', note) : null;
  const b = el('button', which === 'settings' ? 'dossier settings' : 'dossier', icon(sign), el('b', '', t(`page.${which}`)), small, gauge?.el ?? null);
  b.type = 'button';
  b.addEventListener('click', () => h.drawer(which));
  return press(h, b);
}

function files(h: Host): HTMLElement {
  const { save } = h;
  const part = (have: number, all: number): [string, number] => [t('permits.of', { n: number(have), all: number(all) }), have / all];
  const worn = new Set(save.feats.mutations);
  const e = el(
    'nav',
    'files',
    dossier(h, 'permits', PERMIT_ICON['file']!, ...part(countStamps(save.permits), ALL_STAMPS)),
    dossier(h, 'mutations', ICON.cards, ...part(MUTATIONS.filter((m) => worn.has(m.id)).length, MUTATIONS.length)),
    dossier(h, 'looks', ICON.looks, ...part(LOOKS.filter((l) => l.unlocked(save)).length, LOOKS.length)),
    dossier(h, 'records', ICON.records, save.totals.runs > 0 ? t('title.runs', { n: save.totals.runs }) : ''),
    dossier(h, 'museum', ICON.museum, ...part(found(h.museum), COUNTED.length)),
    dossier(h, 'settings', ICON.settings),
  );
  e.setAttribute('aria-label', t('title.files'));
  return e;
}

const pitch = (h: Host): HTMLElement | null => (h.save.totals.runs === 0 && !h.left() ? el('p', 'pitch', t('title.pitch')) : null);

/** One piece of news at a time, and a word of welcome for whoever is new. */
function news(h: Host): HTMLElement | null {
  const { save } = h;
  /** The bold part is the line, and the rest opens on a tap. */
  const say = (text: string, closed = (): void => {}): HTMLElement => {
    const [, title = '', more = ''] = text.split('*');
    return newsSlip(title, [el('p', '', more)], (sheet) => {
      h.click();
      closed();
      const next = news(h);
      if (next) sheet?.prepend(next);
    });
  };
  // Some news is only told once, so nothing is asked for before it is its turn.
  const spoilt = h.spoilt();
  if (spoilt) return say(t(`title.spoilt_${spoilt}`), () => h.told('spoilt'));
  if (elsewhere(save.world)) {
    return say(t('title.news'), () => {
      save.world = WORLD;
      h.settings(save.settings);
    });
  }
  const old = h.backlog();
  if (old > 0) return say(t('title.stamps', { n: old }), () => h.told('backlog'));
  if (h.installer.way === 'apple') return homeHint(save.totals.runs, () => h.copyOut(), () => h.progress(), () => h.click()) ?? pitch(h);
  return pitch(h);
}

let watch: ResizeObserver | null = null;

/** The middle of what the papers leave free. The same question as in title.css: beside or below each other. */
function seat(h: Host, name: HTMLElement, sheet: HTMLElement, drawers: HTMLElement): void {
  const measure = (): void => {
    if (!sheet.isConnected) return void watch?.disconnect();
    const w = innerWidth;
    const high = innerHeight;
    const paper = sheet.getBoundingClientRect();
    // The stamp can hang below the name. Beside the middle it is not in the way of the hole.
    const stamp = name.querySelector('.byline')!.getBoundingClientRect();
    const under = Math.max(name.getBoundingClientRect().bottom, stamp.left < w * 0.6 ? stamp.bottom : 0);
    if (w > high) {
      const other = drawers.getBoundingClientRect();
      const end = other.left > paper.right ? other.left : w;
      h.seat({ x: (paper.right + end) / 2 / w, y: 0.5 });
    } else h.seat({ x: 0.5, y: (under + Math.min(paper.top, high)) / 2 / high });
  };
  watch?.disconnect();
  watch = new ResizeObserver(measure);
  for (const e of [document.body, name, sheet, drawers]) watch.observe(e);
}

export function titlePage(h: Host): void {
  const left = h.left();
  const name = logo(h.save.settings.city);
  const kids = left ? leftRun(h, left) : form(h, () => h.title());
  if (!left) {
    const go = press(h, button(t('title.start'), () => h.start(), { kind: 'main' }));
    go.classList.add('primary');
    go.dataset['focus'] = '';
    kids.push(el('div', 'go', go));
  }
  const sheet = el('div', 'paper run', installCard(h.installer, () => h.click(), () => h.installHow()), news(h), ...kids);
  const drawers = files(h);
  h.open('title', null, name, sheet, drawers);
  seat(h, name, sheet, drawers);
}
