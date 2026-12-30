/** The page of the leaderboards: who is on them, how to get there, and reporting a name. */
import { number } from '../lang';
import { WORLD } from '../save';
import { el } from '../ui/dom';
import { ICON, SEASON_ICON, svg } from '../ui/icons';
import { button, signButton, tabs } from '../ui/parts';
import { clockText } from '../ui/texts';
import { picture } from './avatars';
import { BOARDS, type Board, type Place, type Profile, type Ticket } from './client';
import type { Part } from './index';
import { say, type Word } from './words';

const SIGNS: Record<Board, string> = {
  day: SEASON_ICON.summer,
  yesterday: svg('<path d="M19 14.500A8 8 0 1 1 10 4a6.500 6.500 0 0 0 9 10.500z"/>'),
  week: svg('<path d="M4 6h16v14H4zM4 10.500h16M8 3.500V7M16 3.500V7"/>'),
  all: ICON.flag,
};
const REPORT = svg('<path d="M12 4L2.500 20h19zM12 10v5M12 17.500v.1"/>');

/** The board that was open last. */
let last: Board = 'day';

/** A question with a page of its own. */
function question(o: Part, title: string, lines: readonly string[], yes: string, no: () => void, run: () => void): void {
  const { host: h } = o;
  h.open(() => question(o, title, lines, yes, no, run), title, no, ...lines.map((l) => el('p', '', l)), el('div', 'answers', button(say('not_now'), h.tap(() => no())), button(yes, h.tap(run), { kind: 'main' })));
}

export function boardsPage(o: Part, back: () => void, news: Word | Promise<Word> | null = null): void {
  const { host: h, client, ranked, game, saves } = o;
  const again = (told: Word | Promise<Word> | null = null): void => boardsPage(o, back, told);
  const status = el('p', 'aside', news ? say(typeof news === 'string' ? news : 'asking') : '');
  status.setAttribute('role', 'status');
  if (news instanceof Promise) void news.then((word) => (status.textContent = say(word)));
  // Runs that ended while nobody answered go first, so that they are on the boards.
  ranked.settle(game.left(), ...saves.waiting());
  const sent = client.player ? ranked.send() : null;
  let busy = false;

  const begin = (t: Ticket): void => {
    // Another window may have signed in somebody else while the question was open.
    if (client.id !== t.who) return again(client.player ? 'other_account' : null);
    const run = game.begin(t);
    if (run) ranked.began(run, t);
    else again('no_begin');
  };
  const play = async (board: 'day' | 'open'): Promise<void> => {
    if (busy) return;
    busy = true;
    status.textContent = say('asking');
    // A result on its way may be that of today.
    await sent;
    const t = await client.ticket(board, WORLD, ranked.key());
    busy = false;
    if (!status.isConnected) return;
    // The page itself says then that one has to sign in.
    if (t === 'over') return again();
    if (typeof t === 'string') {
      status.textContent = say(t === 'old' ? 'old_city' : t === 'no' ? 'no_boards' : t === 'used' ? 'used' : t);
      return;
    }
    const held = ranked.holds(t.ticket);
    if (held) {
      status.textContent = say(held === 'left' ? 'day_left' : 'sent_later');
      return;
    }
    const lines = [say(board === 'day' ? 'day_rules' : 'open_rules'), say('rules_all'), ...(game.left() ? [say('left_counts')] : [])];
    question(o, say(board === 'day' ? 'day_city' : 'open_city'), lines, say('begin'), again, () => begin(t));
  };

  const report = ({ id, name }: Profile): void =>
    question(o, say('report_sure'), [say('report_name').replace('{name}', name), say('report_what')], say('report_do'), again, () =>
      again(client.report(id).then((r) => (r === 'over' ? 'sign_in_to_play' : r === 'no' ? 'no_boards' : r === 'reported' ? 'reported' : r))),
    );

  const row = ({ rank, profile, score, time }: Place): HTMLElement => {
    const own = profile.id === client.id;
    const li = el('li', own ? 'own' : '', picture(profile.avatar, profile.name), el('b', '', profile.name), ' ', el('span', '', `${say('row').replace('{score}', number(score)).replace('{time}', clockText(time))}${own ? ` ${say('you')}` : ''}`));
    li.value = rank;
    if (client.player && !own) li.append(signButton(REPORT, say('report').replace('{name}', profile.name), h.tap(() => report(profile))));
    return li;
  };
  const load = async (board: Board, box: HTMLElement, told: HTMLElement, list: HTMLElement): Promise<void> => {
    told.textContent = say('asking');
    await sent;
    const r = await client.board(board, WORLD);
    if (!box.isConnected) return;
    if (typeof r === 'string') {
      told.textContent = say(r === 'old' ? 'old_city' : r === 'no' || r === 'over' ? 'no_boards' : r);
      // The button stays while it asks again, and the focus with it.
      if (!list.querySelector('.btn')) list.replaceChildren(button(say('again'), h.tap(() => void load(board, box, told, list))));
      return;
    }
    const { places, me } = r;
    told.textContent = me ? say('your_place').replace('{rank}', number(me.rank)).replace('{score}', number(me.score)) : places.length ? '' : say('nobody');
    told.className = me ? 'mine' : 'empty';
    const inside = list.contains(document.activeElement);
    list.replaceChildren(...(places.length ? [el('ol', 'records board', ...places.map(row))] : []));
    if (inside) list.focus({ preventScroll: true });
  };

  const book = tabs(
    say('boards'),
    BOARDS.map((b) => ({
      id: b,
      name: say(`board_${b}`),
      sign: SIGNS[b],
      page: () => {
        const told = el('p', 'empty');
        told.setAttribute('role', 'status');
        const list = el('div', 'board-list');
        list.tabIndex = -1;
        const box = el('div', 'board-page', told, list);
        // Once it stands on the page.
        queueMicrotask(() => void load(b, box, told, list));
        return [box];
      },
    })),
    last,
    (b) => (last = b),
  );
  book.tabs.classList.add('mode-tabs');

  const way = (board: 'day' | 'open'): HTMLElement => {
    const b = button(say('play'), h.tap(() => void play(board)), { kind: 'main' });
    const name = say(board === 'day' ? 'day_city' : 'open_city');
    b.setAttribute('aria-label', `${say('play')}: ${name}`);
    return el('div', 'line', el('div', '', el('b', '', name), el('small', '', say(board === 'day' ? 'day_note' : 'open_note'))), b);
  };
  h.open(
    () => again(news),
    say('boards'),
    back,
    status,
    client.player ? el('div', 'form', way('day'), way('open')) : el('p', 'aside', say('sign_in_to_play')),
    book.tabs,
    book.page,
    el('p', 'aside', say('checked')),
  );
}
