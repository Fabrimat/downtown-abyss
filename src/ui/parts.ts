/**
 * The parts every screen is made of: buttons, switches, choices, bars, tabs and drawn numbers.
 * Each brings its name, role and state for screen readers. How they look is in parts.css.
 */
import { el, icon, type Child } from './dom';
import { GLYPHS } from './lettering';

type Run = () => void;

function press(b: HTMLButtonElement, run: Run): HTMLButtonElement {
  b.type = 'button';
  b.addEventListener('click', run);
  return b;
}

/** A button with words, and a sign in front of them if it helps. */
export const button = (text: string, run: Run, options: { sign?: string; kind?: 'main' | 'plain' | 'quiet'; note?: string } = {}): HTMLButtonElement =>
  press(el('button', `btn ${options.kind ?? 'plain'}`, options.sign ? icon(options.sign) : null, el('span', 'btn-text', text), options.note ? el('small', '', options.note) : null), run);

/** A button that is only a sign. The name is for whoever cannot see it, and for the pointer that waits. */
export function signButton(sign: string, name: string, run: Run, cls = ''): HTMLButtonElement {
  const b = press(el('button', `btn sign ${cls}`.trim(), icon(sign)), run);
  b.setAttribute('aria-label', name);
  b.title = name;
  return b;
}

export interface Bar {
  readonly el: HTMLElement;
  /** From 0 to 1. The text says it in words where the share alone would not help. */
  set(share: number, text?: string): void;
}

/** A bar that fills up. It only touches the page when a whole percent has changed. */
export function bar(name: string, cls = ''): Bar {
  const fill = el('i');
  const e = el('div', `bar ${cls}`.trim(), fill);
  e.setAttribute('role', 'meter');
  e.setAttribute('aria-label', name);
  e.setAttribute('aria-valuemin', '0');
  e.setAttribute('aria-valuemax', '100');
  e.setAttribute('aria-valuenow', '0');
  let last = -1;
  let said = '';
  return {
    el: e,
    set(share, text = '') {
      const now = Math.round(Math.min(1, Math.max(0, share)) * 100);
      if (now !== last) {
        last = now;
        fill.style.clipPath = `inset(0 ${100 - now}% 0 0)`;
        e.setAttribute('aria-valuenow', String(now));
      }
      if (text === said) return;
      said = text;
      if (text) e.setAttribute('aria-valuetext', text);
      else e.removeAttribute('aria-valuetext');
    },
  };
}

/**
 * A row of stamps: those that have fallen, one that is filling up, and empty places. It is one
 * picture with one name, which whoever shows it has to give it.
 */
export function stampRow(signs: readonly string[]): { el: HTMLElement; set(stamps: number, near: number, name: string): void; fresh(): void } {
  const all = signs.map((sign) => el('span', 'stamp-place', icon(sign)));
  const row = el('span', 'stamp-row', ...all);
  row.setAttribute('role', 'img');
  let last = -1;
  return {
    el: row,
    set(stamps, near, name) {
      all.forEach((p, k) => {
        p.classList.toggle('on', k < stamps);
        p.classList.toggle('next', k === stamps);
        // Not when the row is new: those have been there for a while.
        // Only when the number changes, or filling up the next one would cut the fall short.
        if (stamps !== last) p.classList.toggle('falls', last >= 0 && k >= last && k < stamps);
      });
      all[stamps]?.style.setProperty('--near', `${Math.round(near * 20) * 5}%`);
      row.setAttribute('aria-label', name);
      last = stamps;
    },
    /** Another run: its stamps are not news. */
    fresh() {
      last = -1;
    },
  };
}

/** On or off, as a tile: sign, name, and the state as a word, never by colour alone. */
export function tile(sign: string, name: string, on: boolean, say: (on: boolean) => string, change: (on: boolean) => void): HTMLButtonElement {
  const state = el('small', '', say(on));
  const b = el('button', 'tile', icon(sign), el('b', '', name), state);
  b.setAttribute('role', 'switch');
  // Or the state would be part of the name, and be read out twice.
  b.setAttribute('aria-label', name);
  b.setAttribute('aria-checked', String(on));
  return press(b, () => {
    on = !on;
    b.setAttribute('aria-checked', String(on));
    state.textContent = say(on);
    change(on);
  });
}

export interface Option<T extends string> {
  value: T;
  name: string;
  /** Without one the name is shown. */
  sign?: string;
  /** The language of the name, when it is another one. */
  lang?: string;
}

let groups = 0;

/** One out of a few, side by side, as signs or as words. Real radio buttons, so that the arrow keys work. */
export function choice<T extends string>(name: string, options: readonly Option<T>[], value: T, change: (value: T) => void): HTMLElement {
  const group = `choice-${++groups}`;
  const row = el('div', 'choice');
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', name);
  for (const o of options) {
    const i = el('input', 'sr-only');
    i.type = 'radio';
    i.name = group;
    i.value = o.value;
    i.checked = o.value === value;
    i.setAttribute('aria-label', o.name);
    i.addEventListener('change', () => change(o.value));
    const l = el('label', o.sign ? '' : 'word', i, o.sign ? icon(o.sign) : o.name);
    if (o.sign) l.title = o.name;
    if (o.lang) l.lang = o.lang;
    row.append(l);
  }
  return row;
}

export interface Card<T extends string> extends Option<T> {
  note?: string;
  cls?: string;
}

/** Large cards, one of them stamped. The arrows only move the focus: a tap, Enter or the space bar chooses, and that may close the page. */
export function stampCards<T extends string>(name: string, cards: readonly Card<T>[], value: T | null, choose: (value: T) => void): HTMLElement {
  const row = el('div', 'stamp-cards');
  row.setAttribute('role', 'radiogroup');
  row.setAttribute('aria-label', name);
  const at = Math.max(0, cards.findIndex((c) => c.value === value));
  const all = cards.map((c, k) => {
    const b = el('button', `stamp-card ${c.cls ?? ''}`.trim(), c.sign ? el('span', 'seal', icon(c.sign)) : null, el('b', '', c.name), c.note ? el('small', '', c.note) : null);
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(c.value === value));
    b.tabIndex = k === at ? 0 : -1;
    if (k === at) b.dataset['focus'] = '';
    return press(b, () => choose(c.value));
  });
  row.append(...all);
  row.addEventListener('keydown', (e) => {
    const from = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowRight: from + 1, ArrowDown: from + 1, ArrowLeft: from - 1, ArrowUp: from - 1, Home: 0, End: all.length - 1 }[e.key];
    if (to === undefined || from < 0) return;
    e.preventDefault();
    const next = all[(to + all.length) % all.length]!;
    for (const b of all) b.tabIndex = b === next ? 0 : -1;
    next.focus();
  });
  return row;
}

/** Fills the line of a slider up to its handle. After every change of its value or its ends. */
export const fill = (i: HTMLInputElement): void => i.style.setProperty('--share', String((Number(i.value) - Number(i.min)) / (Number(i.max) - Number(i.min) || 1)));

export interface Tab<T extends string> {
  id: T;
  name: string;
  sign: string;
  note?: string;
  /** Made when it is opened. */
  page: () => Child[];
}

/** Several pages in one place. Arrow keys go from tab to tab, and only the open one is a stop for the tab key. */
export function tabs<T extends string>(name: string, list: readonly Tab<T>[], open: T, turned: (id: T) => void = () => undefined): { tabs: HTMLElement; page: HTMLElement } {
  const group = `tabs-${++groups}`;
  const row = el('div', 'tabs');
  row.setAttribute('role', 'tablist');
  row.setAttribute('aria-label', name);
  const page = el('div', 'tab-page');
  page.setAttribute('role', 'tabpanel');
  page.id = `${group}-page`;
  const all = list.map((x) => {
    const b = el('button', 'tab', icon(x.sign), el('b', '', x.name), x.note ? el('small', '', x.note) : null);
    b.id = `${group}-${x.id}`;
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-controls', page.id);
    press(b, () => show(x));
    row.append(b);
    return b;
  });
  const show = (x: Tab<T>): void => {
    list.forEach((o, k) => {
      const on = o === x;
      all[k]!.setAttribute('aria-selected', String(on));
      all[k]!.tabIndex = on ? 0 : -1;
    });
    page.setAttribute('aria-labelledby', `${group}-${x.id}`);
    page.replaceChildren(...x.page().filter((c) => c !== null));
    turned(x.id);
  };
  row.addEventListener('keydown', (e) => {
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const to = { ArrowRight: at + 1, ArrowDown: at + 1, ArrowLeft: at - 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[e.key];
    if (at < 0 || to === undefined) return;
    e.preventDefault();
    const k = (to + all.length) % all.length;
    show(list[k]!);
    all[k]!.focus();
  });
  show(list.find((x) => x.id === open) ?? list[0]!);
  return { tabs: row, page };
}

/**
 * Keeps the place of all these texts under the one that is shown, so that a box has the size of the
 * longest from the start and does not move with every word. They are neither seen nor read out.
 */
export function reserve(node: HTMLElement, texts: readonly string[]): void {
  for (const old of node.querySelectorAll('.room')) old.remove();
  node.classList.add('steady');
  node.append(
    ...texts.map((text) => {
      const i = el('i', 'room');
      i.dataset['text'] = text;
      i.setAttribute('aria-hidden', 'true');
      return i;
    }),
  );
}

const NS = 'http://www.w3.org/2000/svg';
const WEIGHT = 1.25;
const GAP = 1.8;

/** Characters the lettering does not have, like the thin space some languages put between thousands. */
const glyph = (c: string): (typeof GLYPHS)[string] | undefined => GLYPHS[c.toUpperCase()];
const width = (c: string): number => glyph(c)?.[0] ?? 0.4;
/** All digits take the same room, or a number that counts up would tremble. */
const CELL = 4;
const room = (c: string): number => (/\d/.test(c) ? CELL : width(c));

/** Where each character of a number is drawn, and how wide it is altogether. */
export function layOut(text: string): { at: number[]; width: number } {
  let x = 0;
  const at = [...text].map((c) => {
    const here = x + (room(c) - width(c)) / 2;
    x += room(c) + GAP;
    return here;
  });
  return { at, width: Math.max(0, x - GAP) };
}

/** A number in the lettering of the game. Only the digits that have changed are drawn again. */
export class Figures {
  readonly el = el('span', 'figures');
  private readonly svg = document.createElementNS(NS, 'svg');
  private readonly words = el('span', 'sr-only');
  private readonly paths: SVGPathElement[] = [];
  private text = '';

  constructor(cls = '') {
    if (cls) this.el.classList.add(cls);
    this.svg.setAttribute('aria-hidden', 'true');
    this.el.append(this.svg, this.words);
  }

  set(text: string): void {
    if (text === this.text) return;
    const before = this.text;
    this.text = text;
    this.words.textContent = text;
    const line = layOut(text);
    const same = layOut(before);
    const chars = [...text];
    const old = [...before];
    while (this.paths.length > chars.length) this.paths.pop()!.remove();
    chars.forEach((c, k) => {
      const p = (this.paths[k] ??= this.svg.appendChild(document.createElementNS(NS, 'path')));
      if (old[k] !== c) p.setAttribute('d', glyph(c)?.[1] ?? '');
      if (old[k] === undefined || same.at[k] !== line.at[k]) p.setAttribute('transform', `translate(${line.at[k]!.toFixed(2)} 0)`);
    });
    const m = WEIGHT / 2 + 0.05;
    if (before === '' || same.width !== line.width) {
      this.svg.setAttribute('viewBox', `${-m} ${-m} ${(line.width + m * 2).toFixed(2)} ${6 + m * 2}`);
      this.svg.style.aspectRatio = String((line.width + m * 2) / (6 + m * 2));
    }
  }
}
