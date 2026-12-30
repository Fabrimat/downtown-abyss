/**
 * Playing with a friend: the entry on the title, the page where one waits, and what is shown of the
 * others during the run. Only a build with the address of a session server has any of this, see
 * docs/coop.md. A shared city has a page load of its own, with #play behind the address: so it can
 * never touch the run and the records of the player.
 */
import './coop.css';
import { number } from '../lang';
import { knock, Refused, type Company, type Visit } from '../net/company';
import { SIGNS, readCode, type Hello, type News } from '../net/protocol';
import type { Frozen } from '../sim/frozen';
import type { Game } from '../sim/game';
import { el, icon, type Child } from '../ui/dom';
import { svg } from '../ui/icons';
import { button } from '../ui/parts';
import { say } from './words';

/** What is kept of a visit, for a page that is loaded again. Only as long as the window is open. */
const KEY = 'downtown-abyss visit';
/** Seconds between two times that the run is kept. */
const KEEPING = 4;
/** Seconds until the next try, and for how long it is tried: a little longer than the place is kept. */
const PAUSES = [0.5, 1, 2, 4];
const PATIENCE = 130;
/** Seconds for which a sign stands beside a friend. */
const SHOWN = 4;
const SIGN = svg('<circle cx="8" cy="14" r="5"/><circle cx="17.500" cy="8" r="3.500"/>');
const ARROW = svg('<path d="M4 5l16 7-16 7 4-7z"/>');

interface Kept {
  code: string;
  token: string;
  run: Frozen | null;
  /** The hole was closed then. */
  closed: boolean;
}

/** What the menus lend to a page. */
export interface Sheets {
  /** `again` draws it anew, in another language. */
  open(again: () => void, name: string, ...kids: Child[]): void;
  tap(run: () => void): () => void;
}

/** What the game does for a shared city. */
export interface Stage {
  readonly world: number;
  city(): Pick<Hello, 'seed' | 'season' | 'christmas'>;
  game(): Game;
  /** A question or a list over the city. */
  show(again: () => void, title: string, ...kids: Child[]): void;
  begin(company: Company, run: Frozen | null): void;
  /** The hole has opened somewhere else. */
  moved(): void;
  /** The report. Whatever is given is added to it. */
  finish(...kids: Child[]): void;
  notice(title: string, note: string): void;
  click(): void;
  project(x: number, z: number, out: { x: number; y: number }): boolean;
  readonly root: HTMLElement;
}

const home = (): string => location.origin + location.pathname + location.search;

const read = (): Kept | null => {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Kept | null;
  } catch {
    return null;
  }
};
const write = (k: Kept | null): void => {
  try {
    if (k) sessionStorage.setItem(KEY, JSON.stringify(k));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Without it only the way back after loading the page again is lost.
  }
};

/** Loads the page as one of a shared city. */
function visit(code = ''): void {
  write(null);
  location.hash = code ? `play=${code}` : 'play';
  location.reload();
}

/** Back to the title and to the own run. */
export function goHome(): void {
  write(null);
  history.replaceState(null, '', home());
  location.reload();
}

/** One more file on the title. */
export function entry(screen: HTMLElement, sheets: Sheets): void {
  const page = (): void => {
    const input = el('input');
    input.type = 'text';
    input.id = 'friend-code';
    input.autocomplete = 'off';
    input.autocapitalize = 'characters';
    input.spellcheck = false;
    input.maxLength = 9;
    const label = el('label', '', say('code'));
    label.htmlFor = input.id;
    const wrong = el('p', 'aside');
    wrong.setAttribute('role', 'status');
    const join = (): void => {
      const code = readCode(input.value);
      if (code) visit(code);
      else wrong.textContent = say('bad_code');
    };
    input.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.isComposing) return;
      e.preventDefault();
      join();
    });
    const open = button(say('open'), sheets.tap(() => visit()), { kind: 'main' });
    sheets.open(page, say('title'), el('div', 'form', el('p', '', say('why')), el('p', '', say('why_closed')), el('p', '', say('why_dept')), el('div', 'go', open), el('div', 'typed', label, input, button(say('join'), sheets.tap(join))), wrong, el('p', 'aside', say('not_yet'))));
  };
  const b = el('button', 'dossier friend', icon(SIGN), el('b', '', say('title')), ' ', el('small', '', say('note')));
  b.type = 'button';
  b.addEventListener('click', sheets.tap(page));
  screen.querySelector('.files .settings')?.before(b);
}

/** Is this page one of a shared city? The code, or an empty text for a new one. */
export function asked(hash: string): string | null {
  const m = /^#play(?:=(.*))?$/.exec(hash);
  return m ? (readCode(m[1] ?? '') ?? '') : null;
}

/** Everything about the others during a run. */
export class Together {
  company: Company | null = null;
  private visit: Visit | null = null;
  private code: string;
  private kept: Kept | null;
  private since = 0;
  /** What was last said about a common file. */
  private file: 'close' | 'apart' | null = null;
  /** Those whose operation has been ended by eating, until it is. */
  private readonly ending = new Set<number>();
  private trying = false;
  private done = false;
  private readonly bar = el('div', 'team');
  private readonly rows = el('dl');
  private readonly state = el('p', 'team-state');
  private readonly marks = new Map<number, { el: HTMLElement; arrow: HTMLElement; text: HTMLElement; until: number }>();
  private written = '';
  private readonly spot = { x: 0, y: 0 };

  constructor(
    private readonly url: string,
    private readonly stage: Stage,
  ) {
    this.code = asked(location.hash) ?? '';
    const kept = read();
    // Another link in the same window is another city.
    this.kept = kept && (!this.code || kept.code === this.code) ? kept : null;
    this.state.setAttribute('role', 'status');
    this.bar.hidden = true;
    const signs = el('details', 'team-signs', el('summary', '', say('signs')));
    SIGNS.forEach((s, k) => {
      signs.append(
        button(say(s), () => {
          this.stage.click();
          this.company?.sign(k);
          signs.open = false;
        }),
      );
    });
    this.bar.append(this.rows, signs, this.state);
    stage.root.classList.add('shared-city');
    stage.root.append(this.bar);
    window.addEventListener('pagehide', () => this.keep());
    // A phone that sends the link has put this page aside, and its connection with it.
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.company && this.kept) this.enter();
    });
    this.enter();
  }

  private name(id: number): string {
    return (this.company?.friends.size ?? 1) > 1 ? say('friend_n', { n: id }) : say('friend');
  }

  /** The way in, also for a page that is loaded again. */
  private enter(): void {
    const { stage } = this;
    const asking = (): void => stage.show(asking, say('title'), el('p', '', say('asking')), this.out());
    asking();
    void this.ask().catch((e: unknown) => {
      const why = e instanceof Refused ? e.why : 'away';
      if (why === 'gone' || why === 'over') {
        this.kept = null;
        write(null);
      }
      const page = (): void => stage.show(page, say('title'), el('p', '', say(`no_${why}`)), el('div', 'go', button(say('again'), () => this.enter(), { kind: 'main' }), this.out()));
      page();
    });
  }

  private async ask(): Promise<void> {
    const { kept, stage } = this;
    const token = kept?.token ?? '';
    const v = (this.visit = knock(this.url, { world: stage.world, code: kept?.code ?? this.code, token, ...stage.city() }, (n) => this.wait(n)));
    try {
      const company = await v.company;
      if (this.visit !== v) return;
      this.start(company);
    } catch (e) {
      // A later try has taken its place.
      if (this.visit === v) throw e;
    }
  }

  private wait({ code, token }: Extract<News, { t: 'waiting' }>): void {
    this.code = code;
    this.kept = { code, token, run: null, closed: false };
    write(this.kept);
    history.replaceState(null, '', `${home()}#play=${code}`);
    const link = location.href;
    const told = el('p', 'aside');
    told.setAttribute('role', 'status');
    const share = 'share' in navigator;
    const send = (): void => {
      const copy = (): Promise<void> => navigator.clipboard.writeText(link).then(() => void (told.textContent = say('copied')));
      // Whoever closes the list of friends has not asked for anything else.
      void (share ? navigator.share({ title: 'Downtown Abyss', url: link }) : copy()).catch(() => undefined);
    };
    const page = (): void => this.stage.show(page, say('wait'), el('p', '', say('wait_what')), el('p', 'code', code), told, el('div', 'go', button(say(share ? 'share' : 'copy'), send, { kind: 'main' }), button(say('alone'), () => this.visit?.begin()), this.out()), el('p', 'aside', say('alone_note')));
    page();
  }

  private out(): HTMLButtonElement {
    return button(say('leave'), () => this.leave());
  }

  leave(): void {
    this.done = true;
    if (this.company) this.company.leave();
    else this.visit?.leave();
    goHome();
  }

  /** After the report: another city, for whoever gets the new link. */
  again(): void {
    if (this.done) visit();
  }

  private start(company: Company): void {
    const { welcome } = company;
    const { kept } = this;
    this.company = company;
    this.trying = false;
    this.file = null;
    this.ending.clear();
    const run = kept?.token === welcome.token ? kept.run : null;
    this.kept = { code: welcome.code, token: welcome.token, run, closed: false };
    this.code = welcome.code;
    history.replaceState(null, '', `${home()}#play=${welcome.code}`);
    company.on = (n) => this.happened(n);
    company.onlost = () => this.lost();
    this.stage.begin(company, run);
    // It has opened again while nobody was here.
    if (kept?.closed && !welcome.wait) {
      this.stage.game().reopen(welcome.x, welcome.z, welcome.r);
      this.stage.moved();
    }
    this.bar.hidden = false;
    this.keep();
    if (!company.shares) for (const { id, siege } of welcome.mates) if (siege) this.needed(id);
  }

  /** The run stands still until the connection is there again. */
  get still(): boolean {
    return this.trying || this.done;
  }

  private keep(): void {
    const { company, kept } = this;
    if (!company || !kept || this.done) return;
    if (company.open) {
      // What is eaten and where one has been comes from the session.
      kept.run = { ...this.stage.game().freeze(this.stage.world), taken: '', trail: '' };
      kept.closed = company.opens > 0;
    }
    write(kept);
  }

  private lost(): void {
    if (this.done) return;
    this.trying = true;
    this.keepLast();
    const until = performance.now() + PATIENCE * 1000;
    const attempt = (n: number): void => {
      if (this.done) return;
      void this.ask().catch((e: unknown) => {
        const why = e instanceof Refused ? e.why : 'away';
        if (why === 'away' && performance.now() < until) setTimeout(() => attempt(n + 1), PAUSES[Math.min(n, PAUSES.length - 1)]! * 1000);
        else this.finish(say(`no_${why}`));
      });
    };
    setTimeout(() => attempt(0), 200);
  }

  /** The line is gone already, but the game is as it was. */
  private keepLast(): void {
    const { company, kept } = this;
    if (!company || !kept) return;
    kept.run = { ...this.stage.game().freeze(this.stage.world), taken: '', trail: '' };
    kept.closed = company.opens > 0;
    write(kept);
  }

  private finish(note = ''): void {
    const c = this.company!;
    this.done = true;
    this.trying = false;
    this.bar.hidden = true;
    for (const m of this.marks.values()) m.el.remove();
    write(null);
    const own = Math.round(this.stage.game().score);
    const row = (name: string, n: number): HTMLElement => el('div', '', el('dt', '', name), el('dd', '', number(n)));
    const all = [...c.friends].map(([id, f]) => row(this.name(id), f.score));
    this.stage.finish(note ? el('p', 'aside', note) : null, el('dl', 'team-result', row(say('you'), own), ...all, row(say('team'), c.total)));
  }

  /** Our own hole has closed. */
  closed(): void {
    this.company?.close();
    this.keep();
  }

  private happened(n: News): void {
    const { stage } = this;
    const c = this.company!;
    if (n.t === 'over') return this.finish();
    if (n.t === 'joint') return this.shared();
    if (n.t === 'helped') {
      if (n.left === 0) for (const id of n.ids) this.ending.add(id);
      const by = n.by === c.welcome.id ? say('you_helped') : say('helped', { who: this.name(n.by) });
      return stage.notice(by, n.left > 0 ? say('helped_note', { n: n.left }) : say('helped_all'));
    }
    if (!('id' in n)) return;
    if (n.id === c.welcome.id) {
      if (n.t === 'open') {
        stage.moved();
        this.keep();
      }
      return;
    }
    const who = this.name(n.id);
    if (n.t === 'joined' || n.t === 'back') stage.notice(say(n.t, { who }), '');
    else if (n.t === 'left') {
      this.marks.get(n.id)?.el.remove();
      this.marks.delete(n.id);
      stage.notice(say('left', { who }), '');
    } else if (n.t === 'away') stage.notice(say('away', { who }), say('away_note'));
    else if (n.t === 'siege') {
      // With one common file they are after all of us.
      this.ending.delete(n.id);
      if (n.on && !c.shares) this.needed(n.id);
    } else if (n.t === 'closed') stage.notice(say('closed', { who }), say('closed_note', { n: Math.round(n.wait) }));
    else if (n.t === 'sign') {
      const what = say(SIGNS[n.sign] ?? 'here');
      const m = this.mark(n.id);
      m.text.textContent = what;
      m.until = performance.now() + SHOWN * 1000;
      stage.notice(say('says', { who, what }), '');
    }
  }

  private needed(id: number): void {
    this.stage.notice(say('siege', { who: this.name(id) }), say('siege_note'));
  }

  /** The common file has been opened or closed, or we have come closer to each other, or gone apart. */
  private shared(): void {
    const c = this.company!;
    const was = this.file;
    this.file = c.shares ? (c.joint.close ? 'close' : 'apart') : null;
    if (this.file === was) return;
    if (this.file) this.stage.notice(say(was ? this.file : 'joint'), say(`${this.file}_note`));
    // Whoever is through with it can still help the others.
    else if (!c.opens) for (const [id, f] of c.friends) if (f.siege && !this.ending.has(id)) this.needed(id);
  }

  /** The Department puts fences on the way to a friend. */
  fenced(): void {
    this.stage.notice(say('fenced'), say('fenced_note'));
  }

  private mark(id: number): NonNullable<ReturnType<typeof this.marks.get>> {
    let m = this.marks.get(id);
    if (!m) {
      const arrow = icon(ARROW);
      const text = el('b');
      m = { el: el('div', 'friend-mark', arrow, text), arrow, text, until: 0 };
      // Everything it says is said by the notices as well.
      m.el.setAttribute('aria-hidden', 'true');
      this.stage.root.append(m.el);
      this.marks.set(id, m);
    }
    return m;
  }

  /** Every picture. */
  update(dt: number): void {
    const c = this.company;
    if (!c || this.done) return;
    this.since += dt;
    if (this.since > KEEPING) {
      this.since = 0;
      this.keep();
    }
    const now = performance.now() / 1000;
    const left = Number.isFinite(c.opens) ? Math.max(0, Math.ceil(c.opens - now)) : 15;
    const state = this.trying ? say('lost') : c.opens ? say('you_open', { n: left }) : '';
    if (this.state.textContent !== state) this.state.textContent = state;
    const rows = [...c.friends].map(([id, f]): [string, string] => [this.name(id), number(f.score)]);
    rows.push([say('team'), number(c.total)]);
    const text = rows.flat().join('|');
    if (text !== this.written) {
      this.written = text;
      this.rows.replaceChildren(...rows.map(([a, b]) => el('div', '', el('dt', '', a), el('dd', '', b))));
    }
    for (const id of c.friends.keys()) this.point(id, now * 1000);
  }

  /** Where a friend is: an arrow at the edge, or the sign above the hole. */
  private point(id: number, now: number): void {
    const m = this.mark(id);
    const at = this.company!.where(id);
    const says = m.until > now;
    m.el.classList.toggle('says', says);
    if (!at) return void (m.el.hidden = true);
    const { root } = this.stage;
    const [w, h] = [root.clientWidth, root.clientHeight];
    const { hole } = this.stage.game();
    const ahead = this.stage.project(at.x, at.z - at.r, this.spot);
    const inside = ahead && this.spot.x > 30 && this.spot.x < w - 30 && this.spot.y > 60 && this.spot.y < h - 40;
    m.el.hidden = inside && !says;
    m.arrow.hidden = inside;
    let { x, y } = this.spot;
    if (!inside) {
      const a = Math.atan2(at.z - hole.z, at.x - hole.x);
      const k = 1 / Math.max(Math.abs(Math.cos(a)) / (w / 2 - 48), Math.abs(Math.sin(a)) / (h / 2 - 110));
      [x, y] = [w / 2 + Math.cos(a) * k, h / 2 + Math.sin(a) * k];
      m.arrow.style.transform = `rotate(${a}rad)`;
    }
    m.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
  }

  /** The friends for the map. */
  get places(): { x: number; z: number }[] {
    const c = this.company;
    return c ? [...c.friends.keys()].flatMap((id) => c.where(id) ?? []) : [];
  }
}

/** The socket of a session server. In development it is the server of the page itself. */
export function lineTo(address: string): string {
  const u = new URL('/session', address === '/' ? location.href : address);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  return u.href;
}
