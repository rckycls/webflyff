// 2026-12-09 (bot service): the manager's control API, for the admin panel's Bots tab: on 127.0.0.1 only, every
// request with the secret in `x-townbots-secret` (compared as SHA-256 digests, in constant time).
//   GET  /status   -> 200, the manager's status
//   POST /command  -> 200 { ok: true }, or 400 { reason }; a body of at most 4 KB
// A missing or wrong secret: 401; any other path or method: 404; a bigger body: 413.
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { BotsStatus } from '../manager/manager';
import type { TownBotsSettings } from '../settings';
import { parseCommand } from './commands';
import type { BotsCommand } from './commands';

export interface ControlHandlers {
  status(): BotsStatus;
  command(c: BotsCommand): { ok: true } | { ok: false; reason: string };
}

const MAX_BODY = 4096;
const digest = (text: string): Buffer => createHash('sha256').update(text, 'utf8').digest();

function send(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': Buffer.byteLength(text), 'cache-control': 'no-store' });
  res.end(text);
}

/** The body as text, or undefined once it passes `MAX_BODY` (the rest is not read). */
function readBody(req: IncomingMessage): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    const parts: Buffer[] = [];
    let size = 0;
    let over = false;
    req.on('data', (chunk: Buffer) => {
      if (over) return;
      size += chunk.length;
      if (size > MAX_BODY) {
        over = true;
        resolve(undefined);
        return;
      }
      parts.push(chunk);
    });
    req.on('end', () => { if (!over) resolve(Buffer.concat(parts).toString('utf8')); });
    req.on('error', reject);
  });
}

export function startControl(port: number, secret: string, settings: TownBotsSettings, handlers: ControlHandlers, log: (line: string) => void): Promise<{ port: number; close(): Promise<void> }> {
  const want = digest(secret);
  const server = createServer((req, res) => {
    void (async () => {
      const given = req.headers['x-townbots-secret'];
      if (typeof given !== 'string' || !timingSafeEqual(digest(given), want)) {
        send(res, 401, { reason: 'a missing or wrong secret' });
        req.resume();
        return;
      }
      const path = (req.url ?? '').split('?')[0];
      if (req.method === 'GET' && path === '/status') {
        send(res, 200, handlers.status());
        return;
      }
      if (req.method !== 'POST' || path !== '/command') {
        send(res, 404, { reason: 'not found' });
        req.resume();
        return;
      }
      const text = await readBody(req);
      if (text === undefined) {
        send(res, 413, { reason: `a command is at most ${MAX_BODY} bytes` });
        req.resume();
        return;
      }
      let json: unknown;
      try {
        json = JSON.parse(text);
      } catch {
        send(res, 400, { reason: 'the body is not JSON' });
        return;
      }
      const command = parseCommand(json, settings);
      if ('reason' in command) {
        send(res, 400, { reason: command.reason });
        return;
      }
      const result = handlers.command(command);
      if (result.ok) send(res, 200, { ok: true });
      else send(res, 400, { reason: result.reason });
    })().catch((error: Error) => {
      log(`control API: ${error.message}`);
      if (!res.headersSent) send(res, 500, { reason: 'the bot service failed on this request' });
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.off('error', reject);
      server.on('error', (error) => log(`control API: ${error.message}`));
      resolve({
        port: (server.address() as AddressInfo).port,
        close: () => new Promise<void>((done) => { server.closeAllConnections(); server.close(() => done()); }),
      });
    });
  });
}
