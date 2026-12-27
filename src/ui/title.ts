/**
 * The title screen: the name of the game, the form for the next run, and the files with everything
 * else. The city behind it is the picture, so the hole stands in whatever the papers leave free.
 */
import { list, metres, number, t } from '../lang';
import type { Kept } from '../kept';
import { LOOKS } from '../looks';
import { MODES, type ModeId } from '../modes';
import { ALL_STAMPS, countStamps } from '../permits';
import { WORLD, type Save, type Settings } from '../save';
import { dayAt } from '../sim/game';
import { MUTATIONS } from '../sim/mutations';
import { radiusForMass } from '../sim/rules';
import { SEASONS, nextSeason, type Season } from '../sim/seasons';
import { el, icon, type Child } from './dom';
import { homeHint, newsSlip } from './home';
import { ICON, SEASON_ICON } from './icons';
import { lettering } from './lettering';
import { bar, button, tile } from './parts';
import { PERMIT_ICON } from './permit-icons';

/** A place in the picture, as a share of its width and height. */
export interface Seat {
  x: number;
  y: number;
}

export type Drawer = 'permits' | 'mutations' | 'looks' | 'records' | 'settings';

export interface Host {
  readonly save: Save;
  open(cls: string, back: (() => void) | null, ...kids: Child[]): void;
  /** Opens one of the pages. */
  drawer(which: Drawer): void;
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
  offline(): { install: 'ask' | 'apple' | 'none' };
  /** All progress as a text, and the page where it can be copied by hand. */
  copyOut(): string;
  progress(): void;
}

export const MODE_ICON: Record<ModeId, string> = { hungry: ICON.eat, sated: ICON.cup };

/** The name of the game. The second word goes under, letter by letter. */
function logo(): HTMLElement {
  const sink = lettering('Abyss', { gap: 2.5, weight: 1.6, label: '', drop: (i) => [0.1, 0.8, 0.35, 1.2, 1.75][i] ?? 0 });
  sink.setAttribute('aria-hidden', 'true');
  return el('h1', 'logo', lettering('Downtown', { gap: 2.15, label: 'Downtown Abyss' }), el('span', 'sink', sink));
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
    const top = m.records(h.save)[0];
    const best = top ? el('span', 'best', t('title.best', { n: top.score })) : null;
    if (best) best.id = `mode-${m.id}-best`;
    pick.setAttribute('aria-describedby', best ? `${line.id} ${best.id}` : line.id);
    rows.append(el('label', 'mode', pick, el('span', 'tick', icon(MODE_ICON[m.id])), el('span', 'words', el('b', '', t(`mode.${m.id}`)), line), best));
  }
  return rows;
}

/** The season of the next run. A list of the device lies over the tile, so it opens the way people know. */
function season(h: Host): HTMLElement {
  const s = h.save.settings;
  const pick = el('select');
  pick.setAttribute('aria-label', t('season.label'));
  pick.append(...(['next', ...SEASONS] as const).map((k) => new Option(k === 'next' ? t('season.each') : t(`season.${k}_always`), k, false, k === s.season)));
  const sign = el('span', 'sign');
  const state = el('small');
  const refresh = (): void => {
    const now = s.season === 'next' ? nextSeason(h.save.season) : s.season;
    sign.replaceChildren(icon(SEASON_ICON[now]));
    state.textContent = t(`season.${now}`);
    // Dashed as long as it goes round by itself.
    box.classList.toggle('set', s.season !== 'next');
  };
  const box = el('div', 'tile pick', sign, el('b', '', t('season.label')), state, pick);
  pick.addEventListener('change', () => {
    s.season = pick.value as 'next' | Season;
    h.click();
    // The city behind turns at once.
    h.settings(s);
    refresh();
  });
  refresh();
  return box;
}

/** The name of the city: a page of its own, because a keyboard takes half of a phone. */
function cityPage(h: Host, back: () => void): void {
  const s = h.save.settings;
  const input = el('input');
  input.type = 'text';
  input.id = 'city-name';
  input.maxLength = 24;
  input.placeholder = t('settings.city_empty');
  input.autocomplete = 'off';
  input.value = s.city;
  input.dataset['focus'] = '';
  input.addEventListener('input', () => {
    s.city = input.value.trim();
    h.settings(s);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      // Or the same key would press the button that has the focus next, and start the run.
      e.preventDefault();
      back();
    }
  });
  const name = el('label', '', lettering(t('settings.city')));
  name.htmlFor = input.id;
  const note = el('p', '', t('settings.city_note'));
  note.id = 'city-note';
  input.setAttribute('aria-describedby', note.id);
  h.open('dialog', back, el('div', 'paper ask', el('h2', '', name), input, note, press(h, button(t('title.city_done'), back, { kind: 'main' }))));
  // Also after a tap: there is nothing else to do here.
  input.focus({ preventScroll: true });
}

/** What a run needs to know before it starts. */
function form(h: Host, again: () => void): HTMLElement[] {
  const s = h.save.settings;
  const cards = tile(ICON.cards, t('title.cards'), s.cards, (on) => t(on ? 'title.cards_on' : 'title.cards_off'), (on) => {
    s.cards = on;
    h.click();
    h.settings(s);
  });
  const city = el('button', s.city ? 'tile city set' : 'tile city', icon(ICON.city), el('b', '', t('over.city')), el('small', '', s.city || t('title.city_new')));
  city.type = 'button';
  city.addEventListener('click', () => cityPage(h, () => {
    again();
    // Whoever uses a keyboard goes on where they were, and not on the button that starts the run.
    if (document.activeElement?.matches('[data-focus]')) document.querySelector<HTMLElement>('.paper .city')?.focus();
  }));
  city.addEventListener('keydown', (e) => {
    // The key that ended the name may still be down.
    if (e.repeat) e.preventDefault();
  });
  return [modes(h), el('div', 'options', cards, season(h), press(h, city))];
}

/** Every button of this page sounds the same. */
function press<T extends HTMLElement>(h: Host, b: T): T {
  // First, or the page it leads to would already be there.
  b.addEventListener('click', () => h.click(), { capture: true });
  return b;
}

/** The run that was left. Its mode is fixed, so there is nothing to choose. */
function leftRun(h: Host, { run, city }: Kept): HTMLElement[] {
  const facts = [t('title.left_points', { n: run.score }), metres(radiusForMass(run.mass)), t('over.reached_day', { n: dayAt(run.time) })];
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
  h.open('dialog', back, el('div', 'paper ask', el('h2', '', lettering(t('title.anew_sure'))), el('p', '', t('title.anew_what', { n: score })), ...form(h, () => newRun(h, score)), el('div', 'go', start, keep)));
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
  if (small) {
    // The name of the button is the name of the page. How full it is comes after it.
    small.id = `file-${which}`;
    b.setAttribute('aria-label', t(`page.${which}`));
    b.setAttribute('aria-describedby', small.id);
  }
  b.addEventListener('click', () => h.drawer(which));
  return press(h, b);
}

function files(h: Host): HTMLElement {
  const { save } = h;
  const part = (have: number, all: number): [string, number] => [t('permits.of', { n: number(have), all: number(all) }), have / all];
  const found = new Set(save.feats.mutations);
  const e = el(
    'nav',
    'files',
    dossier(h, 'permits', PERMIT_ICON['file']!, ...part(countStamps(save.permits), ALL_STAMPS)),
    dossier(h, 'mutations', ICON.cards, ...part(MUTATIONS.filter((m) => found.has(m.id)).length, MUTATIONS.length)),
    dossier(h, 'looks', ICON.looks, ...part(LOOKS.filter((l) => l.unlocked(save)).length, LOOKS.length)),
    dossier(h, 'records', ICON.records, save.totals.runs > 0 ? t('title.runs', { n: save.totals.runs }) : ''),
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
  if (save.world < WORLD) {
    return say(t('title.news'), () => {
      save.world = WORLD;
      h.settings(save.settings);
    });
  }
  const old = h.backlog();
  if (old > 0) return say(t('title.stamps', { n: old }), () => h.told('backlog'));
  if (h.offline().install === 'apple') return homeHint(save.totals.runs, () => h.copyOut(), () => h.progress(), () => h.click()) ?? pitch(h);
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
    if (w > high) {
      const other = drawers.getBoundingClientRect();
      const end = other.left > paper.right ? other.left : w;
      h.seat({ x: (paper.right + end) / 2 / w, y: 0.5 });
    } else h.seat({ x: 0.5, y: (name.getBoundingClientRect().bottom + Math.min(paper.top, high)) / 2 / high });
  };
  watch?.disconnect();
  watch = new ResizeObserver(measure);
  for (const e of [document.body, name, sheet, drawers]) watch.observe(e);
}

export function titlePage(h: Host): void {
  const left = h.left();
  const name = logo();
  const kids = left ? leftRun(h, left) : form(h, () => h.title());
  if (!left) {
    const go = press(h, button(t('title.start'), () => h.start(), { kind: 'main' }));
    go.classList.add('primary');
    go.dataset['focus'] = '';
    kids.push(el('div', 'go', go));
  }
  const sheet = el('div', 'paper run', news(h), ...kids);
  const drawers = files(h);
  h.open('title', null, name, sheet, drawers);
  seat(h, name, sheet, drawers);
}
