/**
 * The door to a shared city: the button beside the one that starts a run, and the slip with the two ways in.
 * It is a part of the title and there at once, while everything else of src/coop is still on its way. A build
 * without the address of a session server has none of it.
 */
import { spoken, wanted } from '../lang';
import { readCode } from '../net/code';
import { el, icon, type Child } from '../ui/dom';
import { ICON, svg } from '../ui/icons';
import { button, signButton } from '../ui/parts';
import { DOOR } from './door-words';
import { drawName, nameText, ownName, passFor } from './who';

/** What is kept of a visit, for a page that is loaded again. Only as long as the window is open. */
export const KEY = 'downtown-abyss visit';
/** Two holes side by side. */
const TWO = /* @__PURE__ */ svg('<circle cx="8" cy="14" r="5"/><circle cx="17.500" cy="8" r="3.500"/>');
const TICKET = /* @__PURE__ */ svg('<path d="M3 7h18v3.500a1.500 1.500 0 0 0 0 3V17H3v-3.500a1.500 1.500 0 0 0 0-3zM8 12h.01M12 12h.01M16 12h.01"/>');

const say = (key: keyof typeof DOOR.en): string => DOOR[wanted(spoken())][key];

/** Loads the page as one of a shared city. */
export function visit(code = ''): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Then there is nothing in it either.
  }
  location.hash = code ? `play=${code}` : 'play';
  location.reload();
}

/** Opens a slip with this name. `back` closes it. */
type Show = (name: string, back: () => void, ...kids: Child[]) => void;

/** What the button that starts a run says of itself, beside the other one. */
export const alone = (): string => say('alone');

/** The button on the title. */
export const door = (open: () => void): HTMLButtonElement => {
  const b = button(say('with'), open, { sign: TWO });
  b.classList.add('along');
  // The short words are for the eye.
  b.setAttribute('aria-label', say('title'));
  b.setAttribute('aria-haspopup', 'dialog');
  return b;
};

/** What the friend will read above the hole, and a button for another name. */
function called(click: () => void): HTMLElement {
  const name = el('b', '', nameText(ownName()));
  name.setAttribute('role', 'status');
  const other = signButton(ICON.again, say('other_name'), () => {
    click();
    name.textContent = nameText(drawName());
  });
  // Whoever has an account is called what their profile says.
  void passFor('').then((pass) => {
    if (!pass) return;
    name.textContent = pass.name;
    other.remove();
  });
  return el('p', 'called', el('span', '', say('called')), ' ', name, other);
}

const LORRY = /* @__PURE__ */ svg('<path d="M2.500 16V6H14v10zM14 9.500h4l3.500 3.500v3H14"/><circle cx="7" cy="17.500" r="2"/><circle cx="17.500" cy="17.500" r="2"/>');

function rules(): HTMLElement {
  const rows = ([[ICON.eat, 'why'], [ICON.again, 'why_closed'], [LORRY, 'why_dept'], [ICON.cards, 'why_cards'], [ICON.records, 'untouched']] as const).map(([sign, key]) => el('li', '', icon(sign), el('span', '', say(key))));
  return el('details', 'rules', el('summary', '', say('how')), el('ul', '', ...rows));
}

/** The two ways in: a new city, or the one of a friend. */
export function ways(show: Show, title: () => void, click: () => void): void {
  const way = (sign: string, name: string, run: () => void): HTMLButtonElement => {
    const b = el('button', 'tile', icon(sign), el('b', '', name));
    b.type = 'button';
    b.addEventListener('click', () => {
      click();
      run();
    });
    return b;
  };
  const open = way(ICON.city, say('open'), () => visit());
  open.dataset['focus'] = '';
  show(say('title'), title, el('div', 'entrances', open, way(TICKET, say('have_code'), () => typed(show, () => ways(show, title, click), click))), called(click), rules());
}

function typed(show: Show, back: () => void, click: () => void): void {
  const input = el('input');
  input.type = 'text';
  input.id = 'friend-code';
  input.autocomplete = 'off';
  input.autocapitalize = 'characters';
  input.spellcheck = false;
  input.dataset['focus'] = '';
  const label = el('label', '', say('code'));
  label.htmlFor = input.id;
  const wrong = el('p');
  wrong.id = 'friend-code-note';
  wrong.setAttribute('role', 'status');
  input.setAttribute('aria-describedby', wrong.id);
  const join = (): void => {
    click();
    // Or the whole link, for whoever has copied that.
    const code = readCode(input.value.replace(/^.*#play=/, ''));
    if (code) visit(code);
    else wrong.textContent = say('bad_code');
  };
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing) return;
    e.preventDefault();
    join();
  });
  show(say('have_code'), back, el('div', 'typed', label, input, button(say('join'), join, { kind: 'main' })), wrong);
}
