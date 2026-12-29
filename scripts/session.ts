/**
 * The session of a shared city, inside the development server. Only with SESSION=1, and
 * only for pages on the same computer. See docs/coop.md.
 */
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import type * as Net from '../src/net/referee.ts';
import type * as Saves from '../src/save.ts';

const PATH = '/session';
/** More than the largest report has. */
const LARGEST = 4096;
/** Milliseconds between two looks at the clock, and how many of them until the pages are told what moves. */
const TICK = 1000 / 30;
const TELL = 3;
const HERE = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Any other name could be one that somebody else has pointed at this computer. */
const NAMES = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

type Referee = Net.Referee;

/** Does this come from a program on this computer, and for this computer? */
export function local(req: Pick<IncomingMessage, 'headers'> & { socket: { remoteAddress?: string | undefined } }): boolean {
  return HERE.has(req.socket.remoteAddress ?? '') && NAMES.test(req.headers.host ?? '');
}

/** A page of another site can open a socket as well, but it cannot hide where it is from. */
export const ownPage = (req: Parameters<typeof local>[0]): boolean => local(req) && req.headers.origin === `http://${req.headers.host}`;

export function session(): Plugin {
  return {
    name: 'session',
    apply: () => process.env['SESSION'] === '1' && !process.env['VITEST'],
    configureServer(server) {
      const lines = new WebSocketServer({ noServer: true, maxPayload: LARGEST });
      let referee: Promise<Referee> | null = null;
      const pages = new Map<number, WebSocket>();
      const cost = { reports: 0, ms: 0, worst: 0, got: 0, sent: 0, steps: 0, stepMs: 0, stepWorst: 0, tells: 0, tellMs: 0, moves: 0 };
      let clock: NodeJS.Timeout | null = null;
      const begin = async (): Promise<Referee> => {
        const { Referee } = (await server.ssrLoadModule('/src/net/referee.ts')) as typeof Net;
        const { WORLD } = (await server.ssrLoadModule('/src/save.ts')) as typeof Saves;
        return new Referee(Number(process.env['SEED'] ?? 1), WORLD, () => performance.now() / 1000);
      };
      const run = (r: Referee): void => {
        if (clock) return;
        let n = 0;
        clock = setInterval(() => {
          const t = performance.now();
          r.step();
          const ms = performance.now() - t;
          cost.steps++;
          cost.stepMs += ms;
          cost.stepWorst = Math.max(cost.stepWorst, ms);
          if (++n % TELL > 0) return;
          for (const [id, list] of r.tell()) {
            const page = pages.get(id);
            if (!page) continue;
            for (const m of list) {
              post(page, m);
              cost.moves += m.length;
            }
          }
          cost.tells++;
          cost.tellMs += performance.now() - t - ms;
        }, TICK);
      };
      const stop = (): void => {
        if (clock) clearInterval(clock);
        clock = referee = null;
      };
      const post = (to: WebSocket, m: Uint8Array | string): void => {
        if (to.readyState !== to.OPEN) return;
        to.send(m);
        cost.sent += m.length;
      };
      const tell = (m: Uint8Array | string, but: number): void => {
        for (const [id, page] of pages) if (id !== but) post(page, m);
      };
      const admit = async (page: WebSocket): Promise<void> => {
        page.on('error', () => page.terminate());
        let r: Referee;
        try {
          r = await (referee ??= begin());
        } catch (e) {
          // The next page tries again.
          referee = null;
          server.config.logger.error(String(e));
          return page.close();
        }
        if (page.readyState !== page.OPEN) return;
        const news = r.join();
        post(page, JSON.stringify(news));
        if (news.t !== 'welcome') return page.close();
        const { id } = news;
        pages.set(id, page);
        run(r);
        tell(JSON.stringify({ t: 'joined', id }), id);
        page.on('message', (data, packed) => {
          const t = performance.now();
          const answer = packed && Buffer.isBuffer(data) ? r.report(id, data) : null;
          if (!answer) return page.close();
          const ms = performance.now() - t;
          cost.reports++;
          cost.ms += ms;
          cost.worst = Math.max(cost.worst, ms);
          cost.got += (data as Buffer).length;
          tell(answer.others, id);
          if (answer.back) post(page, answer.back);
        });
        page.on('close', () => {
          pages.delete(id);
          r.leave(id);
          tell(JSON.stringify({ t: 'left', id }), id);
          // Nobody is left: the next one begins a new city.
          if (pages.size === 0) stop();
        });
      };
      server.httpServer?.on('upgrade', (req, socket, head) => {
        // The others are for Vite.
        if (req.url !== PATH) return;
        if (!ownPage(req)) return void socket.destroy();
        lines.handleUpgrade(req, socket, head, (page) => void admit(page));
      });
      // For measuring.
      server.middlewares.use(`${PATH}/cost`, (req, res) => {
        if (!local(req)) {
          res.statusCode = 403;
          return void res.end();
        }
        void Promise.resolve(referee).then((r) => {
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ ...cost, gone: r?.gone, sum: r?.sum(), players: r && [...r.players] }));
        }, () => {
          res.statusCode = 503;
          res.end();
        });
      });
      server.httpServer?.on('close', stop);
    },
  };
}
