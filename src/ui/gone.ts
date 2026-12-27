/** What the player reads when there is no picture. It must work without the rest of the game. */
import { t } from '../lang';
import type { Trouble } from '../picture';
import { el, onPress } from './dom';

/** The address that restarts a browser at once. Pages may show it, but not open it. */
export function restartAddress(agent: string): string | null {
  // On phones the address does nothing.
  if (/Mobile|Android/.test(agent)) return null;
  if (/Edg\//.test(agent)) return 'edge://restart';
  if (/OPR\//.test(agent)) return 'opera://restart';
  return /Chrome\//.test(agent) ? 'chrome://restart' : null;
}

function button(cls: string, label: string, run: () => void): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  onPress(b, run);
  return b;
}

function restart(phone: boolean): Node[] {
  const at = phone ? null : restartAddress(navigator.userAgent);
  const out: Node[] = [el('p', '', t(phone ? 'gone.restart_phone' : 'gone.restart'))];
  if (!at) return out;
  const said = el('span');
  said.setAttribute('role', 'status');
  const copy = button('gone-copy', t('gone.copy'), () => {
    // Without a secure address there is no clipboard.
    const done = navigator.clipboard ? navigator.clipboard.writeText(at) : Promise.reject(new Error('no clipboard'));
    done.then(
      () => (said.textContent = t('gone.copied')),
      () => (said.textContent = t('gone.by_hand')),
    );
  });
  out.push(el('p', '', t('gone.address')), el('p', 'gone-address', el('code', '', at), copy, said));
  return out;
}

function panel(title: string, ...kids: (Node | null)[]): HTMLElement {
  const s = el('section', 'gone', el('div', 'gone-sheet', el('h1', '', title), ...kids));
  s.setAttribute('role', 'alert');
  return s;
}

/** There is no picture at all, from the start. */
export function noPicture(trouble: Trouble, phone: boolean, reason: string): HTMLElement {
  const details = reason ? el('details', '', el('summary', '', t('gone.reason')), el('p', '', el('code', '', reason))) : null;
  if (trouble === 'missing') return panel(t('gone.missing'), el('p', '', t('gone.missing_note')), details);
  return panel(t('gone.off'), el('p', '', t('gone.off_note')), ...restart(phone), el('p', '', t('gone.off_more')), details);
}

/** The picture broke while the game was open. First it waits, then it says what to do. */
export class Lost {
  private el: HTMLElement | null = null;

  constructor(
    private readonly app: HTMLElement,
    private readonly phone: boolean,
    private readonly again: () => void,
  ) {}

  wait(): void {
    this.show(panel(t('gone.wait'), el('p', '', t('gone.wait_note'))));
  }

  /**
   * It did not come back. `run` tells whether there is a run and whether it is on the device,
   * `before` whether this has happened before, and `next` what the player should know about the graphics.
   */
  giveUp(run: 'none' | 'kept' | 'unkept', before: boolean, next: 'simpler' | 'chosen' | null): void {
    const again = button('gone-again', t('gone.again'), this.again);
    this.show(
      panel(
        t('gone.lost'),
        el('p', '', t(`gone.lost_${run}`)),
        // After the second time in a row it is the browser that has to begin anew.
        ...(before ? [...restart(this.phone), again] : [again, next === null ? null : el('p', '', t(next === 'simpler' ? 'gone.simpler' : 'gone.chosen'))]),
      ),
    );
    again.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.el) return;
    this.el.remove();
    this.el = null;
    for (const e of this.behind) e.inert = false;
    this.behind = [];
    window.removeEventListener('keydown', this.deaf, true);
    this.focus?.focus({ preventScroll: true });
    this.focus = null;
  }

  /** What was usable before. Nobody should pick a card that cannot be seen, with keys neither. */
  private behind: HTMLElement[] = [];
  private focus: HTMLElement | null = null;
  /** Buttons on this page still work, the keys of the game do not. */
  private readonly deaf = (e: KeyboardEvent): void => e.stopImmediatePropagation();

  private show(sheet: HTMLElement): void {
    if (this.el) this.el.remove();
    else {
      this.focus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      this.behind = [...this.app.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.inert);
      for (const e of this.behind) e.inert = true;
      window.addEventListener('keydown', this.deaf, true);
    }
    this.app.append(sheet);
    this.el = sheet;
  }
}
