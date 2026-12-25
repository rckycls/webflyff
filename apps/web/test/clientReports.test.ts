import { once } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { request as httpRequest } from 'node:http';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ClientReports, MAX_REPORT_BYTES, REPORTS_FILE, cleanReport } from '../src/diag/clientReports';
import type { DiagRequest } from '../src/diag/clientReports';
import { HourlyLimit } from '../src/hourlyLimit';

const ORIGIN = 'https://play.example.com';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const dirs: string[] = [];
const servers: Server[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) server.close();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function folder(): string {
  const dir = mkdtempSync(join(tmpdir(), 'flyffweb-diag-'));
  dirs.push(dir);
  return dir;
}
const good = { k: 'fps', p: '0123abcd', a: 'Webby', n: 3, t: 612, d: { fps: 58.4321, step: 2, hist: [10, 200, 3], gpu: 'Mali-G78', hidden: false } };
const asRequest = (body: unknown, more: Partial<DiagRequest> = {}): DiagRequest =>
  ({ address: '10.0.0.7', origin: ORIGIN, userAgent: ANDROID, body: Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)), whole: true, ...more });

describe('cleanReport', () => {
  it('keeps a report, with numbers rounded to three places', () => {
    expect(cleanReport(good)).toEqual({ ...good, d: { ...good.d, fps: 58.432 } });
  });

  it.each([
    ['not an object', [good]],
    ['an unknown kind', { ...good, k: 'login' }],
    ['a page id that is not 8 hex characters', { ...good, p: '0123abcd0' }],
    ['an account with a space', { ...good, a: 'We bby' }],
    ['no fields', { ...good, d: undefined }],
    ['a negative count', { ...good, n: -1 }],
  ])('refuses %s', (_name, body) => {
    expect(cleanReport(body)).toBeUndefined();
  });

  it('cuts texts to plain characters, and leaves out what is not a flat value or has an odd name', () => {
    const report = cleanReport({ ...good, d: {
      message: `line one\r\nclose 9.9.9.9 \u202e ${'x'.repeat(400)}`,
      nested: { a: 1 }, 'bad name': 1, __proto__x: 1, list: [1, 'two'], nan: Number.NaN, ok: 1,
    } })!;
    expect(Object.keys(report.d)).toEqual(['message', 'ok']);
    expect(report.d.message).toHaveLength(200);
    expect(report.d.message).toMatch(/^line one  close 9\.9\.9\.9 {3}x+$/);
  });

  it('keeps 32 fields at most', () => {
    const d = Object.fromEntries(Array.from({ length: 50 }, (_, n) => [`f${n}`, n]));
    expect(Object.keys(cleanReport({ ...good, d })!.d)).toHaveLength(32);
  });
});

describe('ClientReports', () => {
  it('keeps a line with the time, the address and the kind of device, never the header', () => {
    const dir = folder();
    const reports = ClientReports.beside(join(dir, 'signups.jsonl'), { warn: () => undefined }, () => Date.UTC(2026, 11, 25));
    expect(reports.take(asRequest(good), ORIGIN)).toBe(204);
    const text = readFileSync(join(dir, REPORTS_FILE), 'utf8');
    expect(text).not.toContain('Mozilla');
    expect(JSON.parse(text)).toMatchObject({ at: '2026-12-25T00:00:00.000Z', ip: '10.0.0.7', dev: 'android-chrome', k: 'fps', a: 'Webby' });
    expect(reports.read(0)).toHaveLength(1);
    expect(reports.read(Date.UTC(2026, 11, 26))).toEqual([]);
  });

  it('answers 403 from another origin, 413 too long, 400 not a report, and keeps none of them', () => {
    const dir = folder();
    const reports = ClientReports.beside(join(dir, 'signups.jsonl'), { warn: () => undefined });
    expect(reports.take(asRequest(good, { origin: 'https://evil.example' }), ORIGIN)).toBe(403);
    expect(reports.take(asRequest(good, { origin: undefined }), ORIGIN)).toBe(403);
    expect(reports.take(asRequest(good, { whole: false }), ORIGIN)).toBe(413);
    expect(reports.take(asRequest({ ...good, d: { big: 'x'.repeat(MAX_REPORT_BYTES) } }), ORIGIN)).toBe(413);
    expect(reports.take(asRequest('{not json'), ORIGIN)).toBe(400);
    expect(reports.take(asRequest({ ...good, k: 'nope' }), ORIGIN)).toBe(400);
    expect(reports.read(0)).toEqual([]);
  });

  it('starts the file again at its size limit, keeping the one before', () => {
    const dir = folder();
    const reports = new ClientReports(join(dir, REPORTS_FILE), { warn: () => undefined }, () => 5, 400);
    for (let n = 0; n < 6; n++) expect(reports.take(asRequest({ ...good, n }), ORIGIN)).toBe(204);
    expect(readFileSync(join(dir, REPORTS_FILE), 'utf8').length).toBeLessThanOrEqual(400);
    expect(readFileSync(join(dir, `${REPORTS_FILE}.1`), 'utf8').length).toBeLessThanOrEqual(400);
    const kept = reports.read(0).map((report) => report.n);
    expect(kept.at(-1)).toBe(5);
    expect(kept).toEqual([...kept].sort((a, b) => a - b));
  });

  it('keeps nothing with nowhere to keep it, and still answers 204', () => {
    const reports = ClientReports.beside(undefined, { warn: () => undefined });
    expect(reports.take(asRequest(good), ORIGIN)).toBe(204);
    expect(reports.read(0)).toEqual([]);
  });

  it('says a disk that refuses once, and goes on', () => {
    const lines: string[] = [];
    const dir = folder();
    // a folder where the file should be
    const reports = new ClientReports(dir, { warn: (line) => lines.push(line) });
    expect(reports.take(asRequest(good), ORIGIN)).toBe(204);
    expect(reports.take(asRequest(good), ORIGIN)).toBe(204);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('client reports: cannot write');
  });
});

// The route itself (server.ts), over a real socket: the status, the hourly limit, and a body cut at the limit.
describe('POST /api/diag', () => {
  async function start(perHour = 3): Promise<{ port: number; reports: ClientReports }> {
    const { createWebServer } = await import('../src/server');
    const { parseWebConfig } = await import('../src/config');
    const { fileURLToPath } = await import('node:url');
    const config = parseWebConfig({
      ...JSON.parse(readFileSync(fileURLToPath(new URL('../web.config.example.json', import.meta.url)), 'utf8')),
      siteOrigin: ORIGIN, ticketSecret: 'k'.repeat(40),
    });
    const clock = () => 1_000_000;
    const reports = new ClientReports(join(folder(), REPORTS_FILE), { warn: () => undefined }, clock);
    // only what the route reads: every other dependency is left out, and the route must not touch one
    const server = createWebServer({ config, log: { info: () => undefined, warn: () => undefined },
      diag: { reports, byAddress: new HourlyLimit(perHour, clock) } } as unknown as Parameters<typeof createWebServer>[0]);
    servers.push(server);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return { port: (server.address() as AddressInfo).port, reports };
  }
  const post = (port: number, body: string, origin: string = ORIGIN): Promise<number> => new Promise((resolve, reject) => {
    const req = httpRequest({ host: '127.0.0.1', port, method: 'POST', path: '/api/diag', headers: { Origin: origin, 'User-Agent': ANDROID } }, (res) => {
      res.resume();
      res.on('end', () => resolve(res.statusCode!));
    });
    req.on('error', reject);
    req.end(body);
  });

  it('keeps a report with 204, refuses a long one with 413, and stops an address at its hourly limit with 429', async () => {
    const { port, reports } = await start();
    expect(await post(port, JSON.stringify(good))).toBe(204);
    expect(await post(port, JSON.stringify({ ...good, d: { big: 'x'.repeat(4000) } }))).toBe(413);
    expect(await post(port, JSON.stringify(good), 'https://evil.example')).toBe(403);
    expect(await post(port, JSON.stringify(good))).toBe(429);
    expect(reports.read(0)).toHaveLength(1);
    expect(reports.read(0)[0]).toMatchObject({ ip: '127.0.0.1', dev: 'android-chrome', k: 'fps' });
  });
});


