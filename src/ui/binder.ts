/**
 * A binder: tabs, a grid of cards, and a slip at the lower edge that says more about the one that
 * was tapped. Permits, mutations and looks are all shown like this. How it looks is in pages.css.
 */
import { t } from '../lang';
import { Figures, bar, tabs } from './parts';
import { el, type Child } from './dom';

export interface Card {
  id: string;
  /** The stamp, sticker or swatch. Made twice: on the card and, larger, on the slip. */
  sign: () => HTMLElement;
  /** On the slip instead of the sign. */
  large?: () => HTMLElement;
  name: string;
  /** From 0 to 1, if there is a way to go. */
  share?: number;
  /** What stands below the name. A function is asked again whenever the leaf is opened. */
  state?: Child | (() => Child);
  cls?: string;
  /** What the slip says below the name. */
  more: () => Child[];
  /** A tap does this as well. */
  tap?: () => void;
  /** Its slip is out, with or without a tap. */
  told?: () => void;
}

export interface Leaf {
  id: string;
  name: string;
  /** One short word for the tab, if there are too many of them to know by their signs. */
  word?: string;
  sign: string;
  /** How much of it there is: found, and altogether. */
  sum: readonly [number, number];
  cards: readonly Card[];
  /** The card whose slip is out when the leaf is opened. */
  first: string;
  /** What stands there if there are no cards. */
  none?: string;
}

/** Where each binder was left, so that it opens there again. */
const left = new Map<string, { leaf: string; card: Record<string, string> }>();

const share = (of: Card): HTMLElement | null => {
  if (of.share === undefined) return null;
  const b = bar('');
  b.set(of.share);
  // The slip says it with numbers.
  b.el.setAttribute('aria-hidden', 'true');
  return b.el;
};

/** The parts of the page, in reading order. `foot` stands below the cards of every leaf. */
export function binder(id: string, name: string, leaves: readonly Leaf[], foot: HTMLElement | null = null): HTMLElement[] {
  const was = left.get(id) ?? { leaf: leaves[0]!.id, card: {} };
  left.set(id, was);
  const slip = el('div', 'more');
  slip.setAttribute('role', 'status');

  const tell = (c: Card): void => {
    slip.replaceChildren(c.large?.() ?? c.sign(), el('div', '', el('strong', '', c.name), ...c.more().filter((k) => k !== null)));
    c.told?.();
  };

  const page = (leaf: Leaf): Child[] => {
    const grid = el('ul', 'cards');
    const all = leaf.cards.map((c) => {
      const b = el('button', `card ${c.cls ?? ''}`.trim(), c.sign(), el('b', '', c.name), share(c), (typeof c.state === 'function' ? c.state() : c.state) ?? null);
      b.type = 'button';
      b.addEventListener('click', () => {
        pick(c);
        c.tap?.();
      });
      grid.append(el('li', '', b));
      return b;
    });
    const pick = (c: Card): void => {
      was.card[leaf.id] = c.id;
      all.forEach((b, k) => b.setAttribute('aria-pressed', String(leaf.cards[k] === c)));
      tell(c);
    };
    const known = leaf.cards.find((c) => c.id === was.card[leaf.id]) ?? leaf.cards.find((c) => c.id === leaf.first) ?? leaf.cards[0];
    slip.hidden = !known;
    if (known) pick(known);
    else grid.append(el('li', 'empty', leaf.none ?? ''));
    if (leaves.length === 1) return [grid, foot];
    return [el('h3', 'leaf', leaf.name, el('small', '', t('permits.of', { n: leaf.sum[0], all: leaf.sum[1] }))), grid, foot];
  };

  if (leaves.length === 1) return [el('div', 'tab-page', ...page(leaves[0]!)), slip];
  const book = tabs(
    name,
    leaves.map((l) => ({ id: l.id, name: l.word ?? l.name, sign: l.sign, page: () => page(l) })),
    was.leaf,
    (id) => (was.leaf = id),
  );
  book.tabs.classList.add('binder-tabs');
  book.tabs.style.setProperty('--tabs', String(leaves.length));
  return [book.tabs, book.page, slip];
}

/** The number at the head of a page, and what it is a part of. */
export function headCount(n: number, of: string): HTMLElement {
  const figures = new Figures();
  figures.set(String(n));
  return el('p', 'count', figures.el, ' ', el('span', '', of));
}
