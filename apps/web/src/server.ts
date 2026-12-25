// The web service's HTTP server (website spec §3.4), behind Caddy's `/api/*` on 127.0.0.1:8091:
//
// - `GET /api/sign-up/ticket`: `200 {ticket}`, or `429 {error:'too_many'}` past the tickets an address may have an hour;
//   with the browser's `fw_id` cookie when it has none yet (a random ID, for the pre-registration cap, signUpBook.ts);
// - `POST /api/sign-up`: `handleSignUp`, with at most 1025 bytes of the body read (more is a 413, answered without
//   reading the rest);
// - `GET /api/status`: the shared status;
// - `GET /api/siege/weekly` and `GET /api/siege/ranking?board=&span=`: the Guild Siege answers (siege.ts);
// - `GET /api/discord`: the home page's Discord button (discord.ts), or `404 {error:'off'}` without one;
// - `/api/account/*` and `/api/vip*`: Support / VIP (vip/siteVip.ts), or `503 {error:'off'}` without web.config.json's
//   `vip` section;
// - `/api/codes/*` (2026-11-20, redeem codes): through Support / VIP's routes, on the player's session (codes/siteCodes.ts);
// - `POST /api/vote/gtop100` (2026-11-26, GTOP100 daily vote): GTOP100's pingback, no session (vote/pingback.ts), or
//   `503 {error:'off'}` without it; `/api/vote/status|claim` through Support / VIP's routes (vote/siteVote.ts);
// - `/api/invite/status|claim` (2026-12-25, Invite Friends): through Support / VIP's routes (invite/siteInvite.ts);
// - `POST /api/diag` (2026-12-25, diagnostics): a game client's report, kept by `ClientReports` (diag/clientReports.ts);
//   answers 204 with no body, or 400, 403, 413, 429;
// - anything else: `404 {error:'not_found'}`.
//
// Every answer is JSON with `Cache-Control: no-store`, and no CORS headers: only the site's own pages may call it.

import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { resolveClientAddress } from '@flyffweb/protocol';
import { MAX_REPORT_BYTES } from './diag/clientReports';
import type { ClientReports } from './diag/clientReports';
import type { DiscordCache } from './discord';
import type { BadgeFiles } from './worldBoss';
import type { HourlyLimit } from './hourlyLimit';
import { inviteBrowserOf } from './invite/inviteCookie';
import { BROWSER_COOKIE, BROWSER_ID } from './signUpBook';
import { handleSignUp, MAX_BODY_BYTES } from './signUpHandler';
import type { SignUpDeps } from './signUpHandler';
import { handleSiegeRanking, handleSiegeWeekly } from './siege';
import type { SiegeCache } from './siege';
import type { StatusCache } from './status';

/** Support / VIP's routes (vip/siteVip.ts): true when it answered. */
export type VipRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string) => Promise<boolean>;

export type WebServerDeps = SignUpDeps & {
  status: StatusCache; siege: SiegeCache; ticketsByAddress: HourlyLimit; vip?: VipRoutes;
  /** 2026-11-26 (GTOP100 daily vote): GTOP100's pingback (vote/pingback.ts); none: `/api/vote/gtop100` answers off. */
  votePingback?: (req: IncomingMessage, res: ServerResponse, address: string) => Promise<void>;
  /** 2026-11-28 (Quiz Event): GET /api/quiz/public (quiz/quizEngine.ts publicView); none: 200 `{enabled:false, event:null, ...}`. */
  quizPublic?: () => Promise<unknown>;
  /** 2026-12-22: the codes anyone can still redeem, for the site's Codes page (codes/publicCodes.ts). */
  codesPublic?: () => Promise<unknown>;
  /** Without web.config.json's `discord` section, none: `/api/discord` is off. */
  discord?: DiscordCache;
  /** 2026-12-21 (World Boss): GET /api/badges (worldBoss.ts); none: the lists are empty. */
  badges?: BadgeFiles;
  /** 2026-12-25 (diagnostics): POST /api/diag, the game client's reports, and how many an address may send an hour; none: 404. */
  diag?: { reports: ClientReports; byAddress: HourlyLimit };
};

/** Slow clients get this long to send a request (Caddy sends it at once). */
const REQUEST_TIMEOUT_MS = 10_000;
/** How long a browser keeps its `fw_id`: 400 days, the most browsers keep a cookie. */
const BROWSER_COOKIE_SECONDS = 400 * 24 * 3600;

/** The browser's `fw_id` cookie, or '' when it sent none (or one the service never gives). */
export function browserIdOf(cookieHeader: string | undefined): string {
  for (const part of (cookieHeader ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0 || part.slice(0, eq).trim() !== BROWSER_COOKIE) continue;
    const value = part.slice(eq + 1).trim();
    if (BROWSER_ID.test(value)) return value;
  }
  return '';
}

function send(res: ServerResponse, status: number, body: unknown, close = false, headers: Record<string, string> = {}): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...headers,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(close ? { Connection: 'close' } : {}),
  });
  res.end(text);
}

/** The body, or its first `limit + 1` bytes once it is longer than `limit` (the rest is never read). Also the panel's. */
export function readBody(req: IncomingMessage, limit: number): Promise<{ body: Buffer; whole: boolean }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (whole: boolean) => {
      if (done) return;
      done = true;
      req.off('data', onData);
      resolve({ body: Buffer.concat(chunks).subarray(0, limit + 1), whole });
    };
    const onData = (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size > limit) {
        req.pause();
        finish(false);
      }
    };
    req.on('data', onData);
    req.once('end', () => finish(true));
    req.once('close', () => finish(false));
    req.once('error', () => finish(false));
  });
}

export function createWebServer(deps: WebServerDeps): Server {
  const { config, log } = deps;

  const route = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const path = (req.url ?? '/').split('?')[0];
    const address = resolveClientAddress(req.socket.remoteAddress, req.headers['x-forwarded-for'], config.trustedProxies) ?? 'unknown';

    if (path === '/api/sign-up/ticket' && req.method === 'GET') {
      if (!deps.ticketsByAddress.allows(address)) {
        deps.refusals.note(`ticket ${address} too_many`, `ticket ${address} too_many`);
        send(res, 429, { error: 'too_many' });
        return;
      }
      deps.ticketsByAddress.add(address);
      // Only the sign-up paths get it back; HttpOnly, so no page script can read or change it
      const cookie: Record<string, string> = browserIdOf(req.headers.cookie) !== '' ? {} : {
        'Set-Cookie': `${BROWSER_COOKIE}=${randomBytes(16).toString('base64url')}; Path=/api/sign-up; Max-Age=${BROWSER_COOKIE_SECONDS}; ` +
          `HttpOnly; SameSite=Strict${config.siteOrigin.startsWith('https:') ? '; Secure' : ''}`,
      };
      send(res, 200, { ticket: deps.tickets.issue() }, false, cookie);
      return;
    }
    if (path === '/api/sign-up' && req.method === 'POST') {
      const { body, whole } = await readBody(req, MAX_BODY_BYTES);
      const answer = await handleSignUp({
        address, origin: req.headers.origin, contentType: req.headers['content-type'], body, browser: browserIdOf(req.headers.cookie),
        inviteBrowser: inviteBrowserOf(req.headers.cookie),
      }, deps);
      // a body left unread: the connection closes after the answer, so its rest is never taken
      send(res, answer.status, answer.body, !whole);
      if (!whole) res.once('finish', () => req.socket.destroy());
      return;
    }
    if (path === '/api/status' && req.method === 'GET') {
      send(res, 200, await deps.status.get());
      return;
    }
    if (path === '/api/quiz/public' && req.method === 'GET') {
      send(res, 200, deps.quizPublic === undefined
        ? { serverNow: Date.now(), enabled: false, schedule: [], event: null, announcements: [] }
        : await deps.quizPublic());
      return;
    }
    if (path === '/api/codes/public' && req.method === 'GET') {
      send(res, 200, deps.codesPublic === undefined ? { codes: [] } : await deps.codesPublic());
      return;
    }
    if (path === '/api/discord' && req.method === 'GET') {
      const answer = deps.discord === undefined ? 'off' : await deps.discord.get();
      if (answer === 'off') send(res, 404, { error: 'off' });
      else send(res, 200, answer);
      return;
    }
    if (path === '/api/badges' && req.method === 'GET') {
      send(res, 200, deps.badges?.get() ?? { slayers: [], hunters: [], prefs: [] });
      return;
    }
    if (path === '/api/diag' && req.method === 'POST' && deps.diag !== undefined) {
      // no JSON answer: the page sends it as it goes (`sendBeacon`) and reads nothing back
      const { body, whole } = await readBody(req, MAX_REPORT_BYTES);
      let status: number = 429;
      if (deps.diag.byAddress.allows(address)) {
        deps.diag.byAddress.add(address);
        status = deps.diag.reports.take({ address, origin: req.headers.origin, userAgent: req.headers['user-agent'], body, whole }, config.siteOrigin);
      }
      res.writeHead(status, { 'Content-Length': 0, 'Cache-Control': 'no-store', ...(whole ? {} : { Connection: 'close' }) }).end();
      if (!whole) res.once('finish', () => req.socket.destroy());
      return;
    }
    if (path === '/api/siege/weekly' && req.method === 'GET') {
      const answer = await handleSiegeWeekly(deps);
      send(res, answer.status, answer.body);
      return;
    }
    if (path === '/api/siege/ranking' && req.method === 'GET') {
      const answer = await handleSiegeRanking(new URL(req.url ?? '/', 'http://localhost').searchParams, deps);
      send(res, answer.status, answer.body);
      return;
    }
    if (path === '/api/vote/gtop100') {
      // 2026-11-26 (GTOP100 daily vote): GTOP100's pingback, checked by its key (vote/pingback.ts)
      if (deps.votePingback === undefined) {
        send(res, 503, { error: 'off' }, !req.readableEnded);
        if (!req.readableEnded) res.once('finish', () => req.socket.destroy());
        return;
      }
      await deps.votePingback(req, res, address);
      return;
    }
    if (path.startsWith('/api/account/') || path === '/api/vip' || path.startsWith('/api/vip/') || path === '/api/autoplay' || path.startsWith('/api/autoplay/')
      || path.startsWith('/api/codes/') || path.startsWith('/api/vote/') || path.startsWith('/api/quiz/')
      || path.startsWith('/api/vipdrops/') || path.startsWith('/api/invite/')) {
      if (deps.vip === undefined) {
        send(res, 503, { error: 'off' });
        return;
      }
      if (await deps.vip(req, res, path, address)) return;
    }
    send(res, 404, { error: 'not_found' });
  };

  const server = createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      log.warn(`request error: ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
      if (!res.headersSent) send(res, 500, { error: 'server' });
      else res.destroy();
    });
  });
  server.requestTimeout = REQUEST_TIMEOUT_MS;
  server.headersTimeout = REQUEST_TIMEOUT_MS;
  return server;
}
