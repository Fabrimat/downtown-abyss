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

export function profilePage(o: Part, back: () => void, draft = '', ideas: readonly string[] = []): void {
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
  field.value = draft;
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
  };
  /** One change after the other, or the answers could come back in another order. */
  let busy = false;
  const change = async (what: Parameters<typeof client.change>[0]): Promise<void> => {
    if (busy) return;
    busy = true;
    status.textContent = say('asking');
    const r = await client.change(what);
    busy = false;
    if (!status.isConnected) return;
    if (r === 'over') return back();
    // Too many requests, but only new names are counted by the day.
    status.textContent = say(r === 'busy' && 'avatar' in what ? 'busy' : r === 'changed' && client.mine?.waiting ? 'name_later' : SAID[r]);
    if (r === 'changed' && 'name' in what) field.value = '';
    show();
    if (r !== 'changed' && 'avatar' in what) for (const i of pictures.querySelectorAll('input')) i.checked = i.value === client.mine?.avatar;
  };
  const save = (): void => {
    const name = field.value.trim();
    if (name) void change({ name });
    else field.focus();
  };
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') save();
  });

  const list = el('div', 'ideas');
  const offer = (names: readonly string[]): void => {
    ideas = names;
    list.replaceChildren(
      ...names.map((n) =>
        button(n, h.tap(() => {
          field.value = n;
          field.focus();
        })),
      ),
    );
  };
  const pictures = choice(say('picture'), AVATARS.map((a) => ({ value: idOf(a), name: say(`picture_${a}`), sign: sign(a) })), client.mine?.avatar ?? '', (avatar) => void change({ avatar }));

  show();
  offer(ideas);
  h.open(
    () => profilePage(o, back, field.value, ideas),
    say('profile'),
    back,
    status,
    el(
      'div',
      'form',
      now,
      el('div', 'line', el('div', '', label, note('online-name-rules', 'name_rules'), note('online-name-real', 'name_real')), field, button(say('save'), h.tap(save))),
      el('div', 'line', el('div', '', el('b', '', say('ideas')), el('small', '', say('ideas_note'))), list),
      el('div', 'line', el('div', '', el('b', '', say('picture'))), pictures),
    ),
  );
  if (ideas.length === 0) void client.names().then(offer);
}
