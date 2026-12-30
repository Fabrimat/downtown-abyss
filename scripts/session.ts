/**
 * The session server for developing, inside the development server. Only with SESSION=1, and only for
 * pages on the same computer. The real one runs by itself and has the same `Session`. See docs/coop.md.
 */
import type { IncomingMessage } from 'node:http';
import type { Plugin } from 'vite';
import { WebSocketServer, type WebSocket } from 'ws';
import type * as Protocol from '../src/net/protocol.ts';
import type * as Net from '../src/net/session.ts';
import type * as Saves from '../src/save.ts';

const PATH = '/session';
/** More than the largest report has. */
const LARGEST = 4096;
const TICK = 1000 / 20;
/** Cities at once. */
const MOST = 4;
const HERE = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
/** Any other name could be one that somebody else has pointed at this computer. */
const NAMES = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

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
      const sockets = new WebSocketServer({ noServer: true, maxPayload: LARGEST });
      const cities = new Map<string, Net.Session>();
      const lines = new Map<number, WebSocket>();
      let last = 0;
      const now = (): number => performance.now() / 1000;
      const out: Net.Outlet = {
        post: (line, m) => lines.get(line)?.send(m),
        shut: (line) => lines.get(line)?.close(),
      };
      const clock = setInterval(() => {
        for (const [code, s] of cities) {
          s.tick();
          if (s.over) cities.delete(code);
        }
      }, TICK);
      /** The first words decide which city it is. */
      const admit = async (page: WebSocket, text: string): Promise<{ city: Net.Session; line: number } | null> => {
        const { LETTERS, CODE, PROTOCOL, readHello } = (await server.ssrLoadModule('/src/net/protocol.ts')) as typeof Protocol;
        const { Session } = (await server.ssrLoadModule('/src/net/session.ts')) as typeof Net;
        const { WORLD } = (await server.ssrLoadModule('/src/save.ts')) as typeof Saves;
        const hello = readHello(text);
        const no = (why: Protocol.Why): null => {
          page.send(JSON.stringify({ t: 'no', why }));
          page.close();
          return null;
        };
        if (!hello) return no('version');
        if (hello.protocol !== PROTOCOL || hello.world !== WORLD) return no('version');
        let city = cities.get(hello.code);
        if (hello.code && !city) return no(hello.token ? 'gone' : 'unknown');
        if (!city) {
          if (cities.size >= MOST) return no('busy');
          const code = Array.from({ length: CODE }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
          city = new Session(hello, WORLD, now, out, code);
          cities.set(code, city);
        }
        const line = ++last;
        lines.set(line, page);
        // Nobody here can check a ticket.
        city.enter(line, hello.token, hello);
        return { city, line };
      };
      server.httpServer?.on('upgrade', (req, socket, head) => {
        // The others are for Vite.
        if (req.url !== PATH) return;
        if (!ownPage(req)) return void socket.destroy();
        sockets.handleUpgrade(req, socket, head, (page) => {
          let at: { city: Net.Session; line: number } | null = null;
          let greeted = false;
          page.on('error', () => page.terminate());
          page.on('message', (data, packed) => {
            const m = Buffer.isBuffer(data) ? (packed ? data : data.toString()) : '';
            if (greeted) return void at?.city.hear(at.line, m);
            greeted = true;
            void admit(page, String(m)).then(
              (a) => {
                at = a;
                if (a && page.readyState !== page.OPEN) a.city.lost(a.line);
              },
              (e: unknown) => {
                server.config.logger.error(String(e));
                page.terminate();
              },
            );
          });
          page.on('close', () => {
            if (!at) return;
            lines.delete(at.line);
            at.city.lost(at.line);
          });
        });
      });
      server.httpServer?.on('close', () => clearInterval(clock));
    },
  };
}
