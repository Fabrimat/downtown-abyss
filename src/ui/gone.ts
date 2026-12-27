/** What the player reads when there is no picture. It must work without the rest of the game. */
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
  const how = phone
    ? 'Close the browser completely, swipe it away from the list of open apps, and open it again. Loading the page again is not enough.'
    : 'Close the browser completely, with all its windows, and open it again. Loading the page again is not enough.';
  const out: Node[] = [el('p', '', how)];
  if (!at) return out;
  const said = el('span');
  said.setAttribute('role', 'status');
  const copy = button('gone-copy', 'Copy', () => {
    // Without a secure address there is no clipboard.
    const done = navigator.clipboard ? navigator.clipboard.writeText(at) : Promise.reject(new Error('no clipboard'));
    done.then(
      () => (said.textContent = 'Copied'),
      () => (said.textContent = 'Please type it'),
    );
  });
  out.push(el('p', '', 'If that does not help, open this address in a new tab. It restarts the browser:'), el('p', 'gone-address', el('code', '', at), copy, said));
  return out;
}

function panel(title: string, ...kids: (Node | null)[]): HTMLElement {
  const s = el('section', 'gone', el('div', 'gone-sheet', el('h1', '', title), ...kids));
  s.setAttribute('role', 'alert');
  return s;
}

/** There is no picture at all, from the start. */
export function noPicture(trouble: Trouble, phone: boolean, reason: string): HTMLElement {
  const details = reason ? el('details', '', el('summary', '', 'What the browser says'), el('p', '', el('code', '', reason))) : null;
  if (trouble === 'missing') {
    return panel(
      'This browser cannot draw the city',
      el('p', '', 'The game needs WebGL 2, and this browser does not have it. Please update it, or try another one.'),
      details,
    );
  }
  return panel(
    'The browser has switched off 3D graphics',
    el('p', '', 'It can draw the city, but it does not at the moment. Browsers do that after a fault in the graphics.'),
    ...restart(phone),
    el('p', '', 'If it stays like this, look for hardware acceleration in the settings of the browser and turn it on. Your records are safe.'),
    details,
  );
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
    this.show(panel('The picture is gone', el('p', '', 'The graphics card has stopped for a moment. The game waits for it.')));
  }

  /** It did not come back. `run` tells whether there is a run that counts, `before` whether this has happened before. */
  giveUp(run: boolean, before: boolean): void {
    const again = button('gone-again', 'Load again', this.again);
    this.show(
      panel(
        'The picture did not come back',
        el(
          'p',
          '',
          run
            ? 'The graphics card has stopped working for this page. Your run is saved up to here and counts.'
            : 'The graphics card has stopped working for this page. Your records are safe.',
        ),
        // After the second time in a row it is the browser that has to begin anew.
        ...(before ? [...restart(this.phone), again] : [again, el('p', '', 'The game will begin with simpler graphics.')]),
      ),
    );
    again.focus({ preventScroll: true });
  }

  close(): void {
    this.el?.remove();
    this.el = null;
  }

  private show(sheet: HTMLElement): void {
    this.close();
    this.app.append(sheet);
    this.el = sheet;
  }
}
