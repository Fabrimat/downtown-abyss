/**
 * Talks to the online service. Nothing here draws. Without an answer the game goes on as it was.
 * When it is asked is in docs/online.md.
 */
import type { Shelf } from '../shelf';
import { SEASONS, type Season } from '../sim/seasons';

/** Whoever has it is the player: it goes into no address, no message, no save and no copy of the progress. */
export const SESSION_KEY = 'downtown-abyss session';
/** What the way back from the page that signs in has to fit to. */
export const TRY_KEY = 'downtown-abyss signing-in';
/** Milliseconds that a sign-in may take. */
const TRY = 10 * 60_000;
/** Milliseconds to wait for an answer. */
const PATIENCE = 5000;
/** The same for a whole save on a slow connection. */
const LONG_PATIENCE = 20_000;
/** Bytes that a browser still sends for a page that has been closed. */
const LAST_WORDS = 60_000;
const DAY = 86_400_000;
const SAVE = '/v1/me/save';
const PASS = '/v1/coop/tickets';
/** Milliseconds that the way into a shared city waits for a name. */
const SHORT_PATIENCE = 2000;

/**
 * `away`: no answer, or none that makes sense. `busy`: asked too often. `over`: the session has ended.
 * `no`: the service does not want this.
 */
export type Trouble = 'away' | 'busy' | 'over' | 'no';
type Method = 'GET' | 'POST' | 'PATCH' | 'PUT';
/** `code` and `reason` are what the service calls the trouble, or empty. */
type Refusal = { ok: false; why: Trouble; code: string; reason: string };
type Answer = { ok: true; body: unknown } | Refusal;

export interface Player {
  /** The day the account was made, as 2026-01-31. Empty as long as it is not known. */
  since: string;
  /** Made with an invented name, on a service for trying things out. */
  test: boolean;
}

export interface Profile {
  id: string;
  name: string;
  avatar: string;
}

/** The profile of the player. A new name that is still being looked at waits, and the old one stays until then. */
export interface Mine extends Profile {
  waiting: string;
}

export const BOARDS = ['day', 'yesterday', 'week', 'all'] as const;
export type Board = (typeof BOARDS)[number];

export interface Place {
  rank: number;
  profile: Profile;
  score: number;
  time: number;
}

export interface Ticket {
  /** The player it was given to. */
  who: string;
  ticket: string;
  seed: number;
  season: Season;
  /** The month and the day of the city, the same for everybody. In some there is a Christmas village. */
  on: [month: number, day: number];
  /** Milliseconds since 1970 until which the result is taken. */
  until: number;
}

/** What came out of a run, as the service wants to know it. */
export interface Result {
  score: number;
  time: number;
  mass: number;
  level: number;
  meals: number;
  downs: number;
  corks: number;
  counts: Record<string, number>;
  world: number;
}

/** `lost`: the ticket is over, or is that of another account. `old`: the boards want another version of the city. */
export type Verdict = { ranks: Partial<Record<Board, number>> } | 'rejected' | 'lost' | 'old' | Trouble;

/** A state of the progress, see merge.ts for what is in it. */
export interface State {
  format: number;
  progress: Record<string, unknown>;
  run: Record<string, unknown> | null;
}

/** What the service has. `save` is null when there is none, or none that is newer than the known one. */
export interface Stored {
  revision: number;
  save: State | null;
  /** States of accounts that were joined into this one, and the ids of those accounts. */
  left: (State & { id: string })[];
  joined: string[];
}

/** How a sign-in ended. `late`: it took too long, or began somewhere else. `room`: nothing can be kept here. */
export type Outcome = 'in' | 'cancelled' | 'late' | 'room' | 'failed' | Trouble;

const base64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const parse = (text: string | null): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(text ?? '');
    return isObject(v) ? v : {};
  } catch {
    return {};
  }
};
const day = (v: unknown): string => (typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) && !Number.isNaN(Date.parse(v)) ? v.slice(0, 10) : '');
const words = (v: unknown): string => (typeof v === 'string' ? v : '');
const amount = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

function stateOf(v: unknown): State | null {
  if (!isObject(v) || !isObject(v['progress']) || typeof v['format'] !== 'number') return null;
  return { format: v['format'], progress: v['progress'], run: isObject(v['run']) ? v['run'] : null };
}

/** Null when it is not a profile, as from a service that has none. */
function profileOf(v: unknown): Profile | null {
  if (!isObject(v)) return null;
  const [id, name] = [words(v['id']), words(v['name'])];
  return id && name ? { id, name: name.slice(0, 40), avatar: words(v['avatar']) } : null;
}

function placeOf(v: unknown): Place | null {
  if (!isObject(v)) return null;
  const profile = profileOf(v['profile']);
  return profile && { rank: amount(v['rank']), profile, score: amount(v['score']), time: amount(v['time']) };
}

export class Client {
  /** What the service said last about the player, only in memory. Null as long as it has said nothing, or knows no names. */
  mine: Mine | null = null;

  constructor(
    private readonly base: string,
    private readonly shelf: Shelf,
    private readonly now: () => number = Date.now,
  ) {}

  /** Who is signed in on this device. Always read anew: another window may have changed it. */
  get player(): Player | null {
    const s = parse(this.shelf.read(SESSION_KEY));
    return typeof s['session'] === 'string' ? { since: day(s['since']), test: s['test'] === true } : null;
  }

  private get session(): string {
    return words(parse(this.shelf.read(SESSION_KEY))['session']);
  }

  /** Whose session it is, or empty as long as that is not known. */
  get id(): string {
    return words(parse(this.shelf.read(SESSION_KEY))['id']);
  }

  private keep(session: string, player: Player, id: string): boolean {
    return this.shelf.write(SESSION_KEY, JSON.stringify({ session, ...player, id }));
  }

  /** Only the one that was asked about: another window may have signed in again since. */
  private forget(session: string): void {
    if (this.session !== session) return;
    this.shelf.remove(SESSION_KEY);
    this.mine = null;
  }

  private learn(me: unknown): void {
    const profile = profileOf(me);
    this.mine = profile && { ...profile, waiting: isObject(me) ? words(me['waitingName']) : '' };
  }

  private async ask(method: Method, path: string, body?: unknown, session = ''): Promise<Answer> {
    const text = body === undefined ? null : JSON.stringify(body);
    try {
      const r = await fetch(this.base + path, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(session ? { authorization: `Bearer ${session}` } : {}) },
        body: text,
        // No cookies, no copies, and nothing about the page it comes from.
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        // Signing out and the result of a run arrive also when the page is closed right after them.
        keepalive: method === 'POST' || (method === 'PUT' && new Blob([text ?? '']).size < LAST_WORDS),
        signal: AbortSignal.timeout(path.startsWith(SAVE) ? LONG_PATIENCE : path === PASS ? SHORT_PATIENCE : PATIENCE),
      });
      if (r.status === 204) return { ok: true, body: null };
      if (r.ok) return { ok: true, body: (await r.json()) as unknown };
      const { error } = parse(await r.text());
      const { code, reason } = isObject(error) ? error : {};
      return { ok: false, why: r.status === 401 ? 'over' : r.status === 429 ? 'busy' : r.status >= 500 ? 'away' : 'no', code: words(code), reason: words(reason) };
    } catch {
      return { ok: false, why: 'away', code: '', reason: '' };
    }
  }

  /** Asks as the player. A session that has ended is forgotten. */
  private async askAsPlayer(method: Method, path: string, body?: unknown): Promise<Answer> {
    const { session } = this;
    if (!session) return { ok: false, why: 'over', code: '', reason: '' };
    const a = await this.ask(method, path, body, session);
    if (!a.ok && a.why === 'over') this.forget(session);
    return a;
  }

  /** Is there somebody, can one sign in, and are there boards? */
  async meta(): Promise<{ test: boolean; boards: boolean } | Trouble> {
    const a = await this.ask('GET', '/v1/meta');
    if (!a.ok) return a.why;
    const { signIn, playClientId, worlds } = isObject(a.body) ? a.body : {};
    if (!Array.isArray(signIn) || !signIn.includes('google')) return 'no';
    // The sign-in with invented names says so itself.
    return { test: playClientId === 'fake', boards: Array.isArray(worlds) };
  }

  /** The address of the page that signs in, or null when this browser does not keep what the way back needs. */
  async leave(home: string, test: boolean): Promise<string | null> {
    const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
    if (!this.shelf.write(TRY_KEY, JSON.stringify({ verifier, test, until: this.now() + TRY }))) return null;
    const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
    return `${this.base}/v1/auth/google?${new URLSearchParams({ challenge, return: home })}`;
  }

  /** Back from that page, with what stood behind the # of the address. */
  async finish({ code, error }: Return): Promise<Outcome> {
    const { verifier, test, until } = parse(this.shelf.read(TRY_KEY));
    this.shelf.remove(TRY_KEY);
    if (error) return error === 'cancelled' ? 'cancelled' : 'failed';
    if (typeof verifier !== 'string' || typeof until !== 'number' || until < this.now()) return 'late';
    const a = await this.ask('POST', '/v1/auth/finish', { code, verifier });
    if (!a.ok) return a.why === 'no' || a.why === 'over' ? 'failed' : a.why;
    const { session, me } = isObject(a.body) ? a.body : {};
    if (typeof session !== 'string' || !session) return 'away';
    const { id, createdAt } = isObject(me) ? me : {};
    if (!this.keep(session, { since: day(createdAt), test: test === true }, words(id))) return 'room';
    this.learn(me);
    return 'in';
  }

  /** Is the session still good? Also brings the profile. */
  async check(): Promise<'in' | Trouble> {
    const { session, player } = this;
    const a = await this.askAsPlayer('GET', '/v1/me');
    if (!a.ok) return a.why;
    // Another window may have signed in as somebody else in between.
    if (!player || this.session !== session) return 'in';
    this.learn(a.body);
    const { id, createdAt } = isObject(a.body) ? a.body : {};
    const since = day(createdAt) || player.since;
    if (since !== player.since || words(id) !== this.id) this.keep(session, { ...player, since }, words(id));
    return 'in';
  }

  /** This device forgets it in any case. False when the service could not be told. */
  async signOut(): Promise<boolean> {
    const { session } = this;
    this.forget(session);
    if (!session) return true;
    const a = await this.ask('POST', '/v1/auth/sign-out', undefined, session);
    return a.ok || a.why === 'over';
  }

  /**
   * Deletes the account and everything that belongs to it: the one that is signed in now, and not one
   * that takes its place while the player thinks about it. Only forgotten here when it is gone there.
   */
  removal(): () => Promise<'gone' | Trouble> {
    const { session, id } = this;
    return async () => {
      if (!session || this.session !== session) return 'over';
      const a = await this.ask('POST', '/v1/me/delete', { confirm: 'delete', ...(id && { id }) }, session);
      if (a.ok || a.why === 'over') this.forget(session);
      return a.ok ? 'gone' : a.why;
    };
  }

  /** Names from a list, for whoever cannot think of one. */
  async names(): Promise<string[]> {
    const a = await this.askAsPlayer('GET', '/v1/me/names');
    const { names } = a.ok && isObject(a.body) ? a.body : {};
    return Array.isArray(names) ? names.filter((n) => typeof n === 'string').slice(0, 5) : [];
  }

  /** `length`, `characters` and `refused` are about the name. */
  async change(change: { name: string } | { avatar: string }): Promise<'changed' | 'length' | 'characters' | 'refused' | Trouble> {
    const { session } = this;
    const a = await this.askAsPlayer('PATCH', '/v1/me', change);
    if (a.ok) {
      if (this.session === session) this.learn(a.body);
      return 'changed';
    }
    if (a.code !== 'bad_name') return a.why;
    return a.reason === 'length' || a.reason === 'characters' ? a.reason : 'refused';
  }

  /** A board, for everybody. `me` is the place of the player, also when it is further down. */
  async board(board: Board, world: number): Promise<{ places: Place[]; me: Place | null } | 'old' | Trouble> {
    const path = `/v1/boards/${board}?mode=hungry&world=${world}&limit=50`;
    let a = this.session ? await this.askAsPlayer('GET', path) : await this.ask('GET', path);
    // A session that has ended is no reason to show nothing.
    if (!a.ok && a.why === 'over') a = await this.ask('GET', path);
    if (!a.ok) return a.code === 'old_world' ? 'old' : a.why;
    const { entries, me } = isObject(a.body) ? a.body : {};
    if (!Array.isArray(entries)) return 'away';
    return { places: entries.map(placeOf).filter((p) => p !== null), me: placeOf(me) };
  }

  /** A city for a run that counts. `used`: that of today has been played already. */
  async ticket(board: 'day' | 'open', world: number, key: string): Promise<Ticket | 'used' | 'old' | Trouble> {
    const { id: who } = this;
    const a = await this.askAsPlayer('POST', '/v1/runs/tickets', { board, mode: 'hungry', world, key });
    if (!a.ok) return a.code === 'old_world' ? 'old' : a.why;
    const t = isObject(a.body) ? a.body : {};
    if (t['used'] === true) return 'used';
    // Another device of the player has a newer game, and the city of today is that of the newer one.
    if (typeof t['world'] === 'number' && t['world'] !== world) return 'old';
    const [ticket, seed, until] = [words(t['ticket']), t['seed'], Date.parse(words(t['submitBy']))];
    const season = SEASONS.find((s) => s === t['season']);
    if (!ticket || !Number.isInteger(seed) || !season || !until) return 'away';
    // The ticket of a day ends a day after it.
    const date = new Date(board === 'day' ? until - 2 * DAY : this.now());
    return { who, ticket, seed: seed as number, season, on: [date.getUTCMonth() + 1, date.getUTCDate()], until };
  }

  /** Sends what came out of a run. Doing it again changes nothing. */
  async submit(ticket: string, result: Result, version: string): Promise<Verdict> {
    const a = await this.askAsPlayer('POST', '/v1/runs', { ticket, ...result, version });
    // Without a code it was not the service that answered, but something in front of it.
    if (!a.ok) return a.code === 'old_world' ? 'old' : a.why === 'no' && a.code ? 'lost' : a.why === 'no' ? 'away' : a.why;
    const { state, ranks } = isObject(a.body) ? a.body : {};
    if (state === 'rejected') return 'rejected';
    if (state !== 'accepted') return 'away';
    const places = isObject(ranks) ? ranks : {};
    return { ranks: Object.fromEntries(BOARDS.filter((b) => amount(places[b]) > 0).map((b) => [b, amount(places[b])])) };
  }

  /** The progress that the account has. Only whole when it is not the one with the known number. */
  async stored(known: number): Promise<Stored | Trouble> {
    const a = await this.askAsPlayer('GET', `${SAVE}?known=${known}`);
    if (!a.ok) return a.why;
    const { revision, save, left, joined } = isObject(a.body) ? a.body : {};
    if (typeof revision !== 'number' || !Array.isArray(left) || !Array.isArray(joined)) return 'away';
    const state = stateOf(save);
    // Something is there that cannot be read. Better nothing than writing over it.
    if (!state && (save || (revision > 0 && revision !== known))) return 'away';
    const waiting = left.map((l) => ({ ...stateOf(l)!, id: words((l as Record<string, unknown> | null)?.['id']) }));
    if (waiting.some((l) => !l.progress || !l.id)) return 'away';
    return { revision, save: state, left: waiting, joined: joined.filter((j) => typeof j === 'string') };
  }

  /** Sends one that was made from the state with this number. `changed`: there is another one meanwhile. */
  async store(change: State & { revision: number; folded: string[] }): Promise<{ revision: number } | 'changed' | 'old' | Trouble> {
    const a = await this.askAsPlayer('PUT', SAVE, change);
    if (!a.ok) return a.code === 'save_changed' ? 'changed' : a.code === 'newer_save' ? 'old' : a.why;
    const { revision } = isObject(a.body) ? a.body : {};
    return typeof revision === 'number' ? { revision } : 'away';
  }

  /**
   * What lets the player into a shared city under the name of the profile: the city with this code, or a
   * new one. Null without an account or an answer. Then a name from the list of the game will do.
   */
  async pass(code = ''): Promise<{ ticket: string; name: string } | null> {
    const a = await this.askAsPlayer('POST', PASS, { sid: `city-${code || 'open'}` });
    const ticket = a.ok && isObject(a.body) ? words(a.body['ticket']) : '';
    try {
      const said = atob(ticket.split('.')[0]!.replace(/-/g, '+').replace(/_/g, '/'));
      const name = words(parse(new TextDecoder().decode(Uint8Array.from(said, (c) => c.charCodeAt(0))))['name']);
      return name ? { ticket, name } : null;
    } catch {
      return null;
    }
  }

  /** Tells whoever runs the service that the name of somebody is not right. */
  async report(player: string): Promise<'reported' | Trouble> {
    const a = await this.askAsPlayer('POST', `/v1/profiles/${encodeURIComponent(player)}/report`);
    return a.ok ? 'reported' : a.why;
  }
}

export type Return = { code: string; error?: never } | { code?: never; error: string };

/** What the page that signs in has put behind the # of the address, if anything. */
export function returned(hash: string): Return | null {
  const given = new URLSearchParams(hash.replace(/^#/, ''));
  const code = given.get('signin');
  if (code) return { code };
  const error = given.get('signin-error');
  return error ? { error } : null;
}
