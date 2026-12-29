/**
 * Talks to the online service. Nothing here draws, and nothing is asked before the player opens the
 * page of the account or comes back from signing in. Without an answer the game goes on as it was.
 */
import type { Shelf } from '../shelf';

/** Whoever has it is the player: it goes into no address, no message, no save and no copy of the progress. */
export const SESSION_KEY = 'downtown-abyss session';
/** What the way back from the page that signs in has to fit to. */
export const TRY_KEY = 'downtown-abyss signing-in';
/** Milliseconds that a sign-in may take. */
const TRY = 10 * 60_000;
/** Milliseconds to wait for an answer. */
const PATIENCE = 5000;

/**
 * `away`: no answer, or none that makes sense. `busy`: asked too often. `over`: the session has ended.
 * `no`: the service does not want this.
 */
export type Trouble = 'away' | 'busy' | 'over' | 'no';
type Answer = { ok: true; body: unknown } | { ok: false; why: Trouble };

export interface Player {
  /** The day the account was made, as 2026-01-31. Empty as long as it is not known. */
  since: string;
  /** Made with an invented name, on a service for trying things out. */
  test: boolean;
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

export class Client {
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
    const { session } = parse(this.shelf.read(SESSION_KEY));
    return typeof session === 'string' ? session : '';
  }

  private keep(session: string, player: Player): boolean {
    return this.shelf.write(SESSION_KEY, JSON.stringify({ session, ...player }));
  }

  /** Only the one that was asked about: another window may have signed in again since. */
  private forget(session: string): void {
    if (this.session === session) this.shelf.remove(SESSION_KEY);
  }

  private async ask(method: 'GET' | 'POST', path: string, body?: unknown, session = ''): Promise<Answer> {
    try {
      const r = await fetch(this.base + path, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(session ? { authorization: `Bearer ${session}` } : {}) },
        body: body === undefined ? null : JSON.stringify(body),
        // No cookies, no copies, and nothing about the page it comes from.
        credentials: 'omit',
        cache: 'no-store',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        // Signing out arrives also when the page is closed right after it.
        keepalive: method === 'POST',
        signal: AbortSignal.timeout(PATIENCE),
      });
      if (r.status === 204) return { ok: true, body: null };
      if (r.ok) return { ok: true, body: (await r.json()) as unknown };
      return { ok: false, why: r.status === 401 ? 'over' : r.status === 429 ? 'busy' : r.status >= 500 ? 'away' : 'no' };
    } catch {
      return { ok: false, why: 'away' };
    }
  }

  /** Is there somebody, and can one sign in? */
  async meta(): Promise<{ test: boolean } | Trouble> {
    const a = await this.ask('GET', '/v1/meta');
    if (!a.ok) return a.why;
    const { signIn, playClientId } = isObject(a.body) ? a.body : {};
    if (!Array.isArray(signIn) || !signIn.includes('google')) return 'no';
    // The sign-in with invented names says so itself.
    return { test: playClientId === 'fake' };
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
    return this.keep(session, { since: day(isObject(me) ? me['createdAt'] : ''), test: test === true }) ? 'in' : 'room';
  }

  /** Is the session still good? */
  async check(): Promise<'in' | Trouble> {
    const { session, player } = this;
    if (!session || !player) return 'over';
    const a = await this.ask('GET', '/v1/me', undefined, session);
    if (a.ok) {
      const since = day(isObject(a.body) ? a.body['createdAt'] : '');
      if (since && since !== player.since && this.session === session) this.keep(session, { ...player, since });
      return 'in';
    }
    if (a.why === 'over') this.forget(session);
    return a.why;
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
    const { session } = this;
    return async () => {
      if (!session || this.session !== session) return 'over';
      const a = await this.ask('POST', '/v1/me/delete', { confirm: 'delete' }, session);
      if (a.ok || a.why === 'over') this.forget(session);
      return a.ok ? 'gone' : a.why;
    };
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
