/** When progress is brought together, and what the page of the account says about it. */
import { number } from '../lang';
import type { RunSummary } from '../save';
import { el, type Child } from '../ui/dom';
import { button } from '../ui/parts';
import { clockText } from '../ui/texts';
import type { Client } from './client';
import type { Part } from './index';
import type { Answer, Saves, Settled } from './saves';
import { say, type Word } from './words';

/** Milliseconds before the same is asked again without a reason. */
const REST = 15_000;
/** The same when something is still to be done. */
const SHORT_REST = 3000;

export class Keeper {
  /** How it went the last time, or null before the first one. */
  how: Settled | null = null;
  private asked = -Infinity;

  constructor(
    private readonly saves: Saves,
    private readonly client: Client,
    /** Something else is true now. */
    private readonly heard: () => void,
  ) {}

  async sync(answer?: Answer): Promise<void> {
    if (!this.client.player) return this.tell(null);
    this.asked = performance.now();
    this.tell(await this.saves.settle(answer));
  }

  /** Only if it was not done just now. */
  soon(): void {
    if (performance.now() - this.asked > (this.how === 'later' ? SHORT_REST : REST)) void this.sync();
  }

  /** While somebody plays, or when the page goes away. */
  async note(now: boolean): Promise<void> {
    // It has nothing to say until the game is updated.
    if (this.how === 'old') return;
    const how = await this.saves.note(now);
    if (how) this.tell(how);
  }

  private tell(how: Settled | null): void {
    this.how = how;
    this.heard();
  }
}

/** Of a service that does not keep progress nothing is said, as of everything else that it does not have. */
const NOTES: Record<Exclude<Settled, 'both' | 'runs' | 'over' | 'other' | 'no'>, Word> = {
  same: 'progress_same',
  later: 'progress_later',
  old: 'progress_old',
  room: 'progress_room',
  refused: 'progress_refused',
  away: 'progress_away',
  busy: 'busy',
};

export interface Lines {
  box: HTMLElement;
  draw(): void;
}

/** The lines about the progress, on the page of the account. */
export function progressLines({ host: h, client, saves, keeper }: Part): Lines {
  const box = el('div', 'form progress');
  box.tabIndex = -1;
  /** Only what is said, not the buttons: they would be read out each time. */
  const said = el('div');
  said.setAttribute('role', 'status');
  box.append(said);
  let working = false;

  const reply = (text: string, answer: Answer): HTMLElement =>
    button(text, h.tap(() => {
      if (working) return;
      working = true;
      draw();
      void keeper.sync(answer).finally(() => {
        working = false;
        draw();
      });
    }));
  const line = (title: Word, note: Word): HTMLElement => el('div', 'line', el('div', '', el('b', '', say(title)), el('small', '', say(note))));
  const run = (key: 'progress_run_here' | 'progress_run_there', r: RunSummary): string => say(key).replace('{score}', number(Math.round(r.score))).replace('{time}', clockText(r.time));

  const lines = (): Child[] => {
    const { how } = keeper;
    if (!client.player || how === 'no' || how === 'over' || how === 'other') return [];
    if (working || how === null) return [line('progress', 'progress_asking')];
    if (how === 'both') return [saves.foreign ? line('progress_foreign', 'progress_foreign_note') : line('progress_both', 'progress_both_note'), el('div', 'answers', reply(say('progress_together'), 'together'), reply(say('progress_theirs'), 'theirs'))];
    const { runs } = saves;
    if (how === 'runs') return runs ? [line('progress_runs', 'progress_runs_note'), el('div', 'answers', reply(run('progress_run_here', runs.here), 'here'), reply(run('progress_run_there', runs.there), 'there'))] : [];
    return [line('progress', NOTES[how])];
  };
  const draw = (): void => {
    // Whoever uses a keyboard stays in this part of the page.
    const inside = box.contains(document.activeElement);
    const [first, ...buttons] = lines().filter((k) => k !== null);
    said.replaceChildren(...(first ? [first] : []));
    // It stays where it is, or a screen reader would not notice that something else stands in it.
    while (said.nextSibling) said.nextSibling.remove();
    box.append(...buttons);
    if (inside) (box.querySelector('button') ?? box).focus({ preventScroll: true });
  };
  draw();
  return { box, draw };
}
