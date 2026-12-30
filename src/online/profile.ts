/** The page for the name and the picture that other players see. */
import { el } from '../ui/dom';
import { button, choice } from '../ui/parts';
import { AVATARS, idOf, picture, sign } from './avatars';
import type { Part } from './index';
import { say, type Word } from './words';

/** Characters that the service takes. */
const LONGEST = 16;

/** What is said about a change. */
const SAID = { changed: 'saved', length: 'name_length', characters: 'name_characters', refused: 'name_refused', busy: 'name_busy', away: 'away', no: 'not_saved', over: 'over' } as const satisfies Record<string, Word>;

type Change = Parameters<Part['client']['change']>[0];
/** A change that is not finished yet. It goes along when the page is drawn anew. */
interface Job {
  what: Change;
  done: ReturnType<Part['client']['change']>;
}

/** What stays when the page is drawn anew, in another language. */
interface State {
  /** Whose profile it is. Another window may sign in somebody else, who has not asked for any change. */
  who: string;
  draft: string;
  ideas: readonly string[];
  running: Job | null;
  /** What was wanted while something else was running: the newest name and the newest picture. */
  next: Change[];
}

export function profilePage(o: Part, back: (news?: Word) => void, state: State = { who: o.client.id, draft: '', ideas: [], running: null, next: [] }): void {
  const { host: h, client } = o;
  const status = el('p', 'aside');
  status.setAttribute('role', 'status');
  const field = el('input');
  field.type = 'text';
  field.id = 'online-name';
  field.maxLength = LONGEST;
  field.autocomplete = 'off';
  field.spellcheck = false;
  field.autocapitalize = 'words';
  field.value = state.draft;
  field.setAttribute('aria-describedby', 'online-name-rules online-name-real');
  const label = el('label', '', say('name_new'));
  label.htmlFor = field.id;
  const note = (id: string, word: Word): HTMLElement => {
    const s = el('small', '', say(word));
    s.id = id;
    return s;
  };

  const now = el('div', 'line who');
  const show = (): void => {
    const { mine } = client;
    if (mine) now.replaceChildren(picture(mine.avatar, mine.name), el('div', '', el('b', '', mine.name), mine.waiting ? el('small', '', say('name_waiting').replace('{name}', mine.waiting)) : ''));
    for (const i of pictures.querySelectorAll('input')) i.checked = i.value === mine?.avatar;
  };
  /** One change after the other, or the answers could come back in another order. */
  const change = (what: Change): void => {
    if (state.running) {
      state.next = [...state.next.filter((c) => 'name' in c !== 'name' in what), what];
      return;
    }
    if (client.id !== state.who) return back(client.player ? 'other_account' : 'over');
    void follow({ what, done: client.change(what) });
  };
  const follow = async (job: Job): Promise<void> => {
    const { what, done } = (state.running = job);
    status.textContent = say('asking');
    const r = await done;
    if (!status.isConnected) return;
    state.running = null;
    if (r === 'over') return back('over');
    // Too many requests, but only new names are counted by the day.
    status.textContent = say(r === 'busy' && 'avatar' in what ? 'busy' : r === 'changed' && 'name' in what && client.mine?.waiting ? 'name_later' : SAID[r]);
    if (r === 'changed' && 'name' in what) field.value = '';
    const next = state.next.shift();
    if (next) change(next);
    else show();
  };
  const save = (): void => {
    const name = field.value.trim();
    if (name) change({ name });
    else field.focus();
  };
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') save();
  });

  const list = el('div', 'ideas');
  const offer = (names: readonly string[]): void => {
    state.ideas = names;
    list.replaceChildren(
      ...names.map((n) =>
        button(n, h.tap(() => {
          field.value = n;
          field.focus();
        })),
      ),
    );
  };
  const pictures = choice(say('picture'), AVATARS.map((a) => ({ value: idOf(a), name: say(`picture_${a}`), sign: sign(a) })), client.mine?.avatar ?? '', (avatar) => change({ avatar }));

  show();
  offer(state.ideas);
  h.open(
    () => profilePage(o, back, { ...state, draft: field.value }),
    say('profile'),
    () => back(),
    status,
    el(
      'div',
      'form',
      now,
      el('div', 'line', el('div', '', label, note('online-name-rules', 'name_rules'), note('online-name-real', 'name_real')), el('div', 'typed', field, button(say('save'), h.tap(save)))),
      el('div', 'line', el('div', '', el('b', '', say('ideas')), el('small', '', say('ideas_note'))), list),
      el('div', 'line', el('div', '', el('b', '', say('picture'))), pictures),
    ),
  );
  if (state.running) void follow(state.running);
  if (state.ideas.length === 0) void client.names().then(offer);
}
