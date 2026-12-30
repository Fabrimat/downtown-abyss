/** The panel of the developer tools. It lives in a shadow tree, so neither its styles nor those of the game reach over. */
import { en } from '../lang/en';
import { MUTATIONS } from '../sim/mutations';
import { SEASONS } from '../sim/seasons';
import { leave, type Handle } from '../tools';
import { el } from '../ui/dom';
import { DAYS, EVENTS, HOURS, THREATS, type Actions, type Event, type Hour, type Threat } from './actions';
import { grouped, matches, titleOf, type Group } from './groups';
import { $tune, limits, parseValues, type Dial, type Value, type Values } from './numbers';
import css from './panel.css?inline';
import { changeList, faultReport, presetText, valueText } from './report';
import { Search } from './search';
import { PREFIX, clockwork, mark, session } from './session';
import { viewsPage, worldPage, type Kit, type Sight } from './tabs';
import { shelf } from '../shelf';
import { slide, type Held } from './slide';

const PLACE = `${PREFIX}panel`;
const PRESETS = `${PREFIX}presets`;
/** Upright or on its side. */
const PHONE = '(max-width: 699px), (max-height: 480px)';
/** Rows that are drawn in one go. */
const PAGE = 40;
const TABS = ['Values', 'Actions', 'World', 'Views', 'Presets', 'Report'] as const;
type Tab = (typeof TABS)[number];

const WHEN = { now: '', run: 'from the next run', page: 'after reloading' } as const;

/** Reads what somebody has pasted: one of our own texts, or only the values. */
export function parsePreset(text: string): Values | null {
  try {
    const v: unknown = JSON.parse(text);
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    const values = parseValues('values' in v ? v.values : v);
    return Object.keys(values).length > 0 ? values : null;
  } catch {
    return null;
  }
}

function presets(): Record<string, Values> {
  try {
    const v: unknown = JSON.parse(shelf.read(PRESETS) ?? '{}');
    return typeof v === 'object' && v !== null ? Object.fromEntries(Object.entries(v).map(([k, p]) => [k, parseValues(p)])) : {};
  } catch {
    return {};
  }
}

/** A round step that gives a slider about 200 places. */
function stepOf(d: Dial): number {
  const { low, high } = limits(d.normal as number);
  if (Number.isInteger(d.normal) && Math.abs(d.normal as number) >= 20) return Math.max(1, 10 ** Math.floor(Math.log10((high - low) / 100)));
  return 10 ** Math.floor(Math.log10((high - low) / 100));
}

export class Panel implements Kit {
  private readonly host = el('div');
  private readonly box: HTMLElement;
  private readonly body = el('div', 'body');
  private readonly note = el('p', 'note');
  private readonly state = el('p', 'state');
  private readonly head = el('header');
  private readonly bubble: HTMLButtonElement;
  private readonly tabs = new Map<Tab, HTMLButtonElement>();
  private tab: Tab = 'Values';
  private search = '';
  private onlyMine = false;
  /** Groups that are unfolded, with the number of rows shown. */
  private readonly unfolded = new Map<string, number>();
  private open: boolean;
  private at: { x: number; y: number } | null;
  private bare = false;
  private readonly hider = el('style');
  private fps = 60;
  private since = 0;
  /** Brings the rows on show up to date. */
  private live: (() => void)[] = [];
  /** What shows by itself how things are going, twice a second. */
  private pulse: (() => void) | null = null;
  private readonly places = new Search();

  constructor(
    private readonly h: Handle,
    private readonly act: Actions,
    private readonly sight: Sight,
  ) {
    let place: { open?: unknown; x?: unknown; y?: unknown } = {};
    try {
      place = (JSON.parse(shelf.read(PLACE) ?? '{}') ?? {}) as typeof place;
    } catch {
      // Then it opens where it always does.
    }
    // On a phone it would lie on the buttons of the title screen, so there it waits folded, whatever was before.
    this.open = place.open !== false && !matchMedia(PHONE).matches;
    this.at = typeof place.x === 'number' && typeof place.y === 'number' ? { x: place.x, y: place.y } : null;

    const root = this.host.attachShadow({ mode: 'open' });
    this.host.id = 'dev-tools';
    this.host.style.cssText = 'position:fixed;inset:0;z-index:50;pointer-events:none';
    // Not the pane: it shows nothing, and whoever frames a picture still moves the camera with it.
    this.hider.textContent = '#app > :not(canvas, .dev-pane) { visibility: hidden !important; }';

    this.bubble = this.button('Dev', () => this.toggle());
    this.bubble.className = 'bubble';
    this.bubble.setAttribute('aria-label', 'Open the developer tools');
    const fold = this.button('Fold', () => this.toggle());
    const close = this.button('Close tools', leave);
    close.title = 'Until the address has ?dev again';
    this.head.append(this.state, fold, close);
    const bar = el('nav');
    for (const t of TABS) {
      const b = this.button(t, () => {
        this.tab = t;
        this.draw();
      });
      this.tabs.set(t, b);
      bar.append(b);
    }
    this.note.setAttribute('role', 'status');
    this.box = el('section', 'box', this.head, bar, this.note, this.body);
    this.box.setAttribute('aria-label', 'Developer tools');
    const style = el('style');
    style.textContent = css;
    root.append(style, sight.overlay.canvas, this.box, this.bubble);
    document.getElementById('scene')!.after(sight.glass.pane);
    document.body.append(this.host);

    this.keepKeys();
    this.drag();
    this.say('');
    const aside = Object.keys($tune.aside).length;
    if (aside > 0) this.say(`${aside} changed ${aside === 1 ? 'value was' : 'values were'} not used: the game did not get through its start with them. They wait under Presets.`);
    $tune.changed = () => {
      this.refit();
      for (const f of this.live) f();
      this.refresh();
    };
    window.addEventListener('resize', () => this.move());
    // The way back from the picture without anything on it.
    const corner = (e: PointerEvent): void => {
      if (this.bare && e.clientX <= 80 && e.clientY <= 80) this.clean(false);
    };
    window.addEventListener('pointerdown', corner, true);
    this.draw();
    this.show();
  }

  // Around it

  toggle(): void {
    if (this.bare) {
      this.clean(false);
      return;
    }
    this.open = !this.open;
    // Whoever folds it has read what it said.
    if (!this.open) this.say('');
    this.show();
    this.remember();
  }

  /** One line at the top, until the next one comes. */
  say(text: string): void {
    this.note.textContent = text;
    this.note.hidden = text === '';
    // Folded, there has to be a sign that there is something to read.
    this.bubble.textContent = text === '' ? 'Dev' : 'Dev !';
    this.bubble.setAttribute('aria-label', `Open the developer tools${text === '' ? '' : ', there is a message'}`);
  }

  /** What the head says about this session. */
  refresh(): void {
    const n = Object.keys($tune.changes).length;
    this.state.textContent = `${Math.round(this.fps)} fps${clockwork.paused ? ', paused' : clockwork.speed !== 1 ? `, x${clockwork.speed}` : ''}${n > 0 ? `, ${n} changed` : ''}${session.marked ? ', does not count' : ''}`;
    this.bubble.classList.toggle('marked', session.marked);
  }

  /** Once a frame. */
  tick(dt: number): void {
    this.fps += (1 / Math.max(dt, 0.001) - this.fps) * 0.05;
    this.since += dt;
    if (this.since < 0.5 || !this.open) return;
    this.since = 0;
    this.refresh();
    if (!this.bare) this.pulse?.();
  }

  /** Nothing but the city is wanted. */
  get plain(): boolean {
    return this.bare;
  }

  private show(): void {
    this.box.hidden = !this.open || this.bare;
    this.bubble.hidden = this.open || this.bare;
    this.move();
    this.refresh();
  }

  private remember(): void {
    shelf.write(PLACE, JSON.stringify({ open: this.open, ...this.at }));
  }

  /** Only the city, for a picture. */
  private clean(on: boolean): void {
    this.bare = on;
    if (on) document.head.append(this.hider);
    else this.hider.remove();
    this.h.view.marksOn = !on && this.h.save.settings.marks;
    this.show();
  }

  /** Keys that are meant for a field must not steer the hole, and a button must not hold on to them. */
  private keepKeys(): void {
    const field = (e: globalThis.Event): boolean => {
      const t = e.composedPath()[0];
      return t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLInputElement && t.type !== 'checkbox');
    };
    // Letting go of a key still reaches the game: it may have been pressed there.
    this.host.addEventListener('keydown', (e) => {
      if (field(e) || e.code === 'Space') e.stopPropagation();
    });
  }

  private drag(): void {
    let from: { x: number; y: number; left: number; top: number } | null = null;
    this.head.addEventListener('pointerdown', (e) => {
      if (e.composedPath()[0] instanceof HTMLButtonElement) return;
      const r = this.box.getBoundingClientRect();
      from = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
      this.head.setPointerCapture(e.pointerId);
    });
    this.head.addEventListener('pointermove', (e) => {
      if (!from) return;
      this.at = { x: from.left + e.clientX - from.x, y: from.top + e.clientY - from.y };
      this.move();
    });
    for (const type of ['pointerup', 'pointercancel'] as const) {
      this.head.addEventListener(type, () => {
        if (from) this.remember();
        from = null;
      });
    }
  }

  /** Puts it where it was left, but never out of reach. */
  private move(): void {
    const { style } = this.box;
    if (!this.at) return;
    const { width } = this.box.getBoundingClientRect();
    style.left = `${Math.max(0, Math.min(innerWidth - Math.max(width, 200), this.at.x))}px`;
    style.top = `${Math.max(0, Math.min(innerHeight - 90, this.at.y))}px`;
    style.right = style.bottom = 'auto';
  }

  // Bits

  button(text: string, run: () => void, cls = ''): HTMLButtonElement {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', () => {
      run();
      // Space and the arrows belong to the hole again.
      b.blur();
    });
    return b;
  }

  switch(text: string, on: boolean, set: (on: boolean) => void): HTMLLabelElement {
    const i = el('input');
    i.type = 'checkbox';
    i.checked = on;
    i.addEventListener('change', () => {
      set(i.checked);
      i.blur();
    });
    return el('label', 'switch', i, text);
  }

  /** A number with a button. */
  private entry(text: string, value: () => number, set: (n: number) => void): HTMLElement {
    const i = el('input');
    i.type = 'number';
    i.step = 'any';
    i.inputMode = 'decimal';
    i.value = String(Number(value().toFixed(2)));
    i.setAttribute('aria-label', text);
    const go = (): void => {
      if (i.value !== '' && Number.isFinite(i.valueAsNumber)) this.doing(() => set(i.valueAsNumber));
      i.value = String(Number(value().toFixed(2)));
    };
    i.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') go();
    });
    return el('div', 'entry', el('span', '', text), i, this.button('Set', go));
  }

  section(title: string, ...kids: Node[]): HTMLElement {
    return el('div', 'section', el('h3', '', title), ...kids);
  }

  row(...kids: Node[]): HTMLElement {
    return el('div', 'row', ...kids);
  }

  /** Actions need a run to act on. */
  doing(run: () => unknown): void {
    const { mode } = this.h;
    if (mode !== 'play' && mode !== 'paused') return this.say('Start a run first');
    const answer = run();
    this.say(answer === false ? 'There is no place for it around here' : typeof answer === 'string' ? answer : '');
    this.refresh();
  }

  private draw(): void {
    this.live = [];
    this.pulse = null;
    for (const [t, b] of this.tabs) b.setAttribute('aria-pressed', String(t === this.tab));
    const views = (): Node[] => {
      const { nodes, live } = viewsPage(this, this.h, this.sight);
      this.pulse = live;
      return nodes;
    };
    const parts = { Values: () => this.values(), Actions: () => this.actions(), World: () => worldPage(this, this.h, this.act, this.places), Views: views, Presets: () => this.presets(), Report: () => this.report() }[this.tab]();
    this.body.replaceChildren(...parts);
    this.body.scrollTop = 0;
  }

  /** Values that are read only when something is set up are read again. */
  private refit(): void {
    const { game } = this.h;
    game.wear([...game.owned]);
    this.h.refit();
    this.h.view.applyQuality(this.h.view.quality);
  }

  // Values

  private values(): Node[] {
    const find = el('input', 'find');
    find.type = 'search';
    find.placeholder = 'Search: speed, hunger, KINDS.tug...';
    find.setAttribute('aria-label', 'Search the values');
    find.value = this.search;
    const list = el('div');
    const fill = (): void => {
      this.live = [];
      list.replaceChildren(...this.lists());
    };
    find.addEventListener('input', () => {
      this.search = find.value;
      fill();
    });
    fill();
    return [
      find,
      this.row(
        this.switch('Only changed', this.onlyMine, (on) => {
          this.onlyMine = on;
          fill();
        }),
        this.button('All normal', () => {
          $tune.reset($tune.dials.values());
          fill();
        }),
        this.button('Build again', () => this.doing(() => this.act.again())),
        this.button('Reload', () => location.reload()),
      ),
      el('p', 'hint', 'Some values count only from the next run or after reloading, and say so. Build again starts a new run here with the same size.'),
      list,
    ];
  }

  private lists(): Node[] {
    const words = this.search.toLowerCase().split(/\s+/).filter(Boolean);
    const all = grouped($tune.dials.values()).map((g) => ({ ...g, dials: g.dials.filter((d) => (!this.onlyMine || d.mine) && matches(d, words)) }));
    const some = all.filter((g) => g.dials.length > 0);
    if (some.length === 0) return [el('p', 'hint', this.onlyMine ? 'Nothing is changed' : 'Nothing has that name')];
    const narrow = words.length > 0 || this.onlyMine;
    return some.map((g) => this.group(g, narrow));
  }

  private group(g: Group, unfolded: boolean): HTMLElement {
    const box = el('details');
    const count = el('small');
    const back = this.button('All normal', () => $tune.reset(g.dials));
    const head = el('summary', '', el('b', '', g.title), count);
    const rows = el('div');
    let shown = 0;
    const more = this.button('', () => add(PAGE), 'more');
    const add = (n: number): void => {
      rows.append(...g.dials.slice(shown, shown + n).map((d) => this.dial(d)));
      shown = Math.min(g.dials.length, shown + n);
      if (!unfolded) this.unfolded.set(g.title, shown);
      more.textContent = `${g.dials.length - shown} more`;
      more.hidden = shown === g.dials.length;
    };
    const tell = (): void => {
      const n = g.dials.filter((d) => d.mine).length;
      count.textContent = n > 0 ? `${n} of ${g.dials.length} changed` : String(g.dials.length);
      back.hidden = n === 0;
    };
    tell();
    this.live.push(tell);
    box.append(head, back, rows, more);
    box.addEventListener('toggle', () => {
      if (box.open && shown === 0) add(PAGE);
      if (!box.open && !unfolded) this.unfolded.delete(g.title);
    });
    const before = this.unfolded.get(g.title);
    if (before && !unfolded) add(before);
    box.open = unfolded || before !== undefined;
    return box;
  }

  private dial(d: Dial): HTMLElement {
    const mark = el('span', 'mark', 'changed');
    const title = el('div', 'title', el('b', '', titleOf(d)), mark);
    const box = el('div', 'dial', title);
    if (d.line) {
      const now = el('mark');
      box.append(el('code', '', d.line[0], now, d.line[1]));
      const tell = (): void => void (now.textContent = valueText(d.read()));
      tell();
      this.live.push(tell);
    } else if (d.doc) box.append(el('p', 'doc', d.doc));
    const back = this.button('', () => $tune.reset([d]), 'back');
    back.textContent = `Normal ${valueText(d.normal, d.kind === 'colour')}`;
    back.title = 'Put the normal value back';
    const controls: { node: HTMLInputElement; box?: HTMLElement; show: (v: Value) => void }[] = [];
    const set = (v: Value): void => void $tune.set({ [d.id]: v });
    const name = titleOf(d);
    if (d.kind === 'switch') {
      const i = el('input');
      i.type = 'checkbox';
      i.addEventListener('change', () => {
        set(i.checked);
        i.blur();
      });
      controls.push({ node: i, show: (v) => void (i.checked = v === true) });
    } else if (d.kind === 'colour') {
      const i = el('input');
      i.type = 'color';
      i.addEventListener('input', () => set(Number.parseInt(i.value.slice(1), 16)));
      controls.push({ node: i, show: (v) => void (i.value = valueText(v, true)) });
    } else {
      const { low, high } = limits(d.normal as number);
      const slider = el('input');
      slider.type = 'range';
      slider.min = String(low);
      slider.max = String(high);
      slider.step = 'any';
      const step = stepOf(d);
      const near = (v: number): void => set(Number((Math.round(v / step) * step).toPrecision(6)));
      // Only the keys: fingers and the mouse go another way.
      slider.addEventListener('input', () => near(slider.valueAsNumber));
      const hold = (): Held => {
        const { mine } = d;
        const value = d.read() as number;
        return { value, to: near, back: () => (mine ? set(value) : $tune.reset([d])) };
      };
      const field = el('input');
      field.type = 'number';
      field.step = 'any';
      field.inputMode = 'decimal';
      field.addEventListener('change', () => {
        if (field.value !== '' && Number.isFinite(field.valueAsNumber)) set(field.valueAsNumber);
        field.value = valueText(d.read());
      });
      controls.push({ node: slider, box: slide(slider, hold), show: (v) => void (slider.value = String(v)) });
      controls.push({ node: field, show: (v) => void (field.value = valueText(v)) });
    }
    for (const c of controls) c.node.setAttribute('aria-label', name);
    const tell = (): void => {
      const v = d.read();
      box.classList.toggle('mine', d.mine);
      mark.hidden = back.disabled = !d.mine;
      mark.hidden = !d.mine;
      for (const c of controls) if (c.node !== (this.host.shadowRoot?.activeElement ?? null) || c.node.type !== 'number') c.show(v);
    };
    tell();
    this.live.push(tell);
    box.append(el('div', 'set', ...controls.map((c) => c.box ?? c.node), back));
    if (d.when !== 'now') box.append(el('p', 'when', `Counts ${WHEN[d.when]}`));
    else if (d.sum) box.append(el('p', 'when', 'Follows from other values until it is changed'));
    return box;
  }

  // Actions

  private actions(): Node[] {
    const { act, h } = this;
    const game = (): Handle['game'] => h.game;
    const list = <K extends string>(names: Readonly<Record<K, string>>, run: (k: K) => unknown): HTMLElement => this.row(...(Object.keys(names) as K[]).map((k) => this.button(names[k], () => this.doing(() => run(k)))));

    const speeds = [0.1, 0.25, 0.5, 1, 2, 4, 8].map((s) => {
      const b = this.button(`x${s}`, () => {
        mark('time');
        clockwork.speed = s;
        clockwork.paused = false;
        tell();
      });
      return [s, b] as const;
    });
    const stop = this.button('Pause', () => {
      mark('time');
      clockwork.paused = !clockwork.paused;
      tell();
    });
    const tell = (): void => {
      stop.setAttribute('aria-pressed', String(clockwork.paused));
      for (const [s, b] of speeds) b.setAttribute('aria-pressed', String(!clockwork.paused && s === clockwork.speed));
      this.refresh();
    };
    tell();

    const date = el('input');
    date.type = 'text';
    date.placeholder = '10-31';
    date.value = act.date;
    date.setAttribute('aria-label', 'Month and day');
    const where = el('input');
    where.type = 'text';
    where.setAttribute('aria-label', 'Coordinates');
    where.value = `${game().hole.x.toFixed(0)}, ${game().hole.z.toFixed(0)}`;
    const city = el('input');
    city.type = 'text';
    city.maxLength = 24;
    city.placeholder = 'Name of a city';
    city.setAttribute('aria-label', 'Name of a city');

    const worn = el('div', 'worn');
    const wear = (): void => {
      worn.replaceChildren(
        ...MUTATIONS.map((m) => {
          const n = game().owned.get(m.id) ?? 0;
          const by = (d: 1 | -1) => (): void => {
            this.doing(() => act.mutate(m.id, d));
            wear();
          };
          const less = this.button('Less', by(-1));
          const more = this.button('More', by(1));
          less.disabled = n === 0;
          more.disabled = n >= m.max;
          for (const [b, t] of [[less, 'Less'], [more, 'More']] as const) b.setAttribute('aria-label', `${t} ${en.mutation[m.id]}`);
          return el('div', n > 0 ? 'mutation on' : 'mutation', el('span', '', en.mutation[m.id]), el('small', '', `${n} of ${m.max}`), less, more);
        }),
      );
    };
    wear();
    const all = el('details', '', el('summary', '', el('b', '', 'Mutations')), this.row(this.button('Lay out three cards', () => this.doing(() => act.cards()))), worn);

    return [
      this.section(
        'Time',
        this.row(
          stop,
          this.button('One step', () => {
            mark('time');
            clockwork.paused = clockwork.once = true;
            tell();
          }),
        ),
        this.row(...speeds.map(([, b]) => b)),
      ),
      this.section(
        'Hole',
        this.entry('Radius in metres', () => game().hole.r, (n) => act.size(n)),
        this.entry('Level, size goes with it', () => game().level, (n) => act.level(n)),
        this.entry('Score', () => game().score, (n) => act.score(n)),
        this.entry('Fullness, 0 to 100', () => game().hunger, (n) => act.fullness(n)),
        this.entry('Stamps, 0 to 5', () => game().attention, (n) => act.stamps(n)),
        this.row(
          this.switch('No hunger', act.full, (on) => act.keepFull(on)),
          this.switch('Cannot be closed', act.open, (on) => act.keepOpen(on)),
        ),
      ),
      all,
      this.section('Events', list(EVENTS, (e: Event) => act.event(e))),
      this.section('Department and accidents', list(THREATS, (t: Threat) => act.threat(t))),
      this.section('Time of day', list(Object.fromEntries(Object.keys(HOURS).map((k) => [k, k])) as Record<Hour, string>, (k) => act.hour(k))),
      this.section('Season', list(Object.fromEntries(SEASONS.map((s) => [s, s])) as Record<(typeof SEASONS)[number], string>, (s) => act.season(s))),
      this.section(
        'Date, begins the same city again',
        list(DAYS, (k) => act.day(k)),
        el('div', 'entry', date, this.button('Set date', () => this.doing(() => act.day(date.value.trim())))),
      ),
      this.section(
        'Place',
        el(
          'div',
          'entry',
          where,
          this.button('Jump', () => {
            const [x, z] = where.value.split(/[\s,;]+/).map(Number);
            if (x === undefined || z === undefined || !Number.isFinite(x) || !Number.isFinite(z) || Math.hypot(x, z) > 1e6) return this.say('Two numbers, for example 120, -40');
            this.doing(() => act.jump(x, z));
          }),
        ),
        el('div', 'entry', city, this.button('Go there', () => this.doing(() => (city.value.trim() ? act.again(city.value) : 'Give it a name first')))),
        this.row(this.button('Same city again', () => this.doing(() => act.again()))),
      ),
      this.section('Picture', this.row(this.button('Only the city', () => this.clean(true))), el('p', 'hint', 'F2 or a tap in the top left corner brings everything back')),
    ];
  }

  // Presets

  private presets(): Node[] {
    const all = presets();
    const store = (): void => {
      shelf.write(PRESETS, JSON.stringify(all));
      this.draw();
    };
    const use = (values: Values): void => {
      const wrong = $tune.replace(values);
      this.draw();
      this.say(wrong.length > 0 ? `Not in this version: ${wrong.join(', ')}` : 'Values are in place');
    };
    const name = el('input');
    name.type = 'text';
    name.maxLength = 40;
    name.placeholder = 'Name';
    name.setAttribute('aria-label', 'Name of the preset');
    const text = el('textarea');
    text.rows = 4;
    text.placeholder = 'Paste values here';
    text.setAttribute('aria-label', 'Values as text');
    const read = (t: string): void => {
      const values = parsePreset(t);
      if (values) use(values);
      else this.say('There are no values in this');
    };
    const file = el('input');
    file.type = 'file';
    file.accept = '.json,application/json,text/plain';
    file.setAttribute('aria-label', 'File with values');
    file.addEventListener('change', () => void file.files?.[0]?.text().then(read));
    const list = changeList();
    const aside = $tune.aside;
    return [
      this.section(
        'Changed now',
        el('pre', '', list || 'Nothing'),
        this.row(
          this.button('Copy as list', () => void this.copy(list)),
          this.button('Copy as JSON', () => void this.copy(presetText($tune.changes))),
          this.button('Save as file', () => this.download(presetText($tune.changes))),
        ),
        el(
          'div',
          'entry',
          name,
          this.button('Keep', () => {
            const n = name.value.trim();
            if (!n) return this.say('Give it a name first');
            Object.defineProperty(all, n, { value: $tune.changes, enumerable: true, configurable: true, writable: true });
            store();
          }),
        ),
      ),
      this.section(
        'Kept',
        ...Object.entries(all).map(([n, values]) =>
          el(
            'div',
            'entry',
            el('span', '', `${n} (${Object.keys(values).length})`),
            this.button('Use', () => use(values)),
            this.button('Copy', () => void this.copy(presetText(values))),
            this.button('Delete', () => {
              Reflect.deleteProperty(all, n);
              store();
            }),
          ),
        ),
        ...(Object.keys(all).length === 0 ? [el('p', 'hint', 'None yet')] : []),
      ),
      ...(Object.keys(aside).length > 0
        ? [
            this.section(
              'Put aside, because the game stopped with them',
              el('pre', '', Object.entries(aside).map(([id, v]) => `${id}: ${valueText(v)}`).join('\n')),
              this.row(
                this.button('Try again', () => {
                  $tune.forgetAside();
                  use({ ...$tune.changes, ...aside });
                }),
                this.button('Forget them', () => {
                  $tune.forgetAside();
                  this.draw();
                }),
              ),
            ),
          ]
        : []),
      this.section('Bring in', text, this.row(this.button('Use this text', () => read(text.value))), file),
    ];
  }

  // Report

  private report(): Node[] {
    const text = faultReport(this.h);
    return [
      this.row(
        this.button('Copy', () => void this.copy(faultReport(this.h))),
        this.button('Read again', () => this.draw()),
      ),
      el('pre', '', text),
      this.section('Tools', this.row(this.button('Normal values and reload', () => {
        $tune.reset($tune.dials.values());
        location.reload();
      }))),
    ];
  }

  async copy(text: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(text);
      this.say('Copied');
    } catch {
      // Not allowed without HTTPS: then by hand.
      const t = el('textarea');
      t.value = text;
      t.rows = 6;
      this.body.prepend(t);
      t.select();
      this.say('Copy this text by hand');
    }
  }

  private download(text: string): void {
    const a = el('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = 'downtown-abyss-values.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  }
}
