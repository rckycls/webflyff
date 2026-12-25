// The game client's reports (2026-12-25, diagnostics): `POST /api/diag`, kept one line each in `client-reports.jsonl`
// beside the sign-ups file. Until now nothing about a player's device, frame rate, drops or crashes left the browser,
// so "it lags" and "I got disconnected" could not be told apart by cause or by phone.
//
// The service is a careful sink, not a reader: it knows the five kinds, the page's short id and the account, and takes
// the rest (`d`) as a flat list of numbers, booleans, short texts and short lists of numbers, whatever their names. The
// client can then say more without a change here. Nothing is trusted: sizes are capped, names and texts are cut down to
// plain characters, and the address and the device's kind are the service's own (never the body's).
//
// The file is the owner's to read (the admin panel's Health tab, `healthOf`). It never holds a password, a hash or what a
// player typed. At `MAX_FILE_BYTES` it is renamed to `.1` (the one before is dropped) and started again.

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { deviceClass } from '@flyffweb/protocol';
import type { Logger } from '../log';

export const REPORTS_FILE = 'client-reports.jsonl';
/** The most a report's body may be. Caddy passes at most 4 KB to `/api/*` (docs/hosting.md). */
export const MAX_REPORT_BYTES = 2048;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
/**
 * Reports an address may send an hour. A page in the world sends about 13 (one every five minutes of play, and its
 * drops); an internet cafe's players share one address, so there is room for some forty of them.
 */
export const REPORTS_PER_HOUR = 600;

export const REPORT_KINDS = ['start', 'drop', 'back', 'fps', 'error'] as const;
export type ReportKind = typeof REPORT_KINDS[number];
export type ReportValue = number | boolean | string | number[];

/** A report as the client sent it, cleaned. */
export interface CleanReport {
  k: ReportKind;
  /** The page's short id: the first 8 characters of the one its gateway connections carry (`page=` in the gateway log). */
  p: string;
  /** The account logged in, when one is. */
  a?: string;
  /** The report's number on its page, and the seconds since the page loaded. */
  n: number;
  t: number;
  d: Record<string, ReportValue>;
}

/** A kept line: when it came, from where and from what kind of device, then the report. */
export interface StoredReport extends CleanReport {
  at: string;
  ip: string;
  dev: string;
}

const PAGE = /^[0-9a-f]{8}$/;
const ACCOUNT = /^[A-Za-z0-9_.\-]{1,32}$/;
const NAME = /^[a-z][A-Za-z0-9]{0,19}$/;
const MAX_FIELDS = 32;
const MAX_TEXT = 200;
const MAX_LIST = 24;

const number = (value: unknown): number | undefined =>
  (typeof value === 'number' && Number.isFinite(value) ? Math.round(value * 1000) / 1000 : undefined);

/** A text with everything but plain printable characters turned to a space, and cut to `MAX_TEXT`. */
function text(value: string): string {
  return value.slice(0, MAX_TEXT).replace(/[^\x20-\x7e]/g, ' ');
}

/** The report in `body` (the parsed JSON), or undefined when it is not one. */
export function cleanReport(body: unknown): CleanReport | undefined {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return undefined;
  const { k, p, a, n, t, d } = body as Record<string, unknown>;
  if (typeof k !== 'string' || !(REPORT_KINDS as readonly string[]).includes(k)) return undefined;
  if (typeof p !== 'string' || !PAGE.test(p)) return undefined;
  if (a !== undefined && (typeof a !== 'string' || !ACCOUNT.test(a))) return undefined;
  const count = number(n);
  const seconds = number(t);
  if (count === undefined || seconds === undefined || count < 0 || seconds < 0) return undefined;
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return undefined;
  const fields: Record<string, ReportValue> = {};
  let kept = 0;
  for (const [name, value] of Object.entries(d)) {
    if (kept >= MAX_FIELDS) break;
    if (!NAME.test(name)) continue;
    if (typeof value === 'boolean') fields[name] = value;
    else if (typeof value === 'string') fields[name] = text(value);
    else if (typeof value === 'number') {
      const one = number(value);
      if (one === undefined) continue;
      fields[name] = one;
    } else if (Array.isArray(value)) {
      const list = value.slice(0, MAX_LIST).map(number);
      if (list.some((item) => item === undefined)) continue;
      fields[name] = list as number[];
    } else continue;
    kept++;
  }
  return { k: k as ReportKind, p, ...(a !== undefined ? { a } : {}), n: Math.floor(count), t: Math.floor(seconds), d: fields };
}

export interface DiagRequest {
  address: string;
  origin: string | undefined;
  userAgent: string | string[] | undefined;
  body: Buffer;
  /** False when the body was longer than `MAX_REPORT_BYTES` (the rest was not read). */
  whole: boolean;
}

/** Where the reports are kept; none (`path` undefined: the service runs without `--signups`) keeps nothing. */
export class ClientReports {
  private size: number | undefined;
  private failed = false;

  constructor(
    private readonly path: string | undefined,
    private readonly log: Pick<Logger, 'warn'>,
    private readonly now: () => number = () => Date.now(),
    private readonly maxBytes = MAX_FILE_BYTES,
  ) {}

  /** The file beside the sign-ups file `signUpsPath`. */
  static beside(signUpsPath: string | undefined, log: Pick<Logger, 'warn'>, now?: () => number): ClientReports {
    return new ClientReports(signUpsPath === undefined ? undefined : join(dirname(signUpsPath), REPORTS_FILE), log, now);
  }

  /**
   * Takes a `POST /api/diag`: the HTTP status to answer. 204 kept (or nowhere to keep it), 400 not a report, 403 not
   * from the site's own pages, 413 too long.
   */
  take(request: DiagRequest, siteOrigin: string): 204 | 400 | 403 | 413 {
    if (request.origin !== siteOrigin) return 403;
    if (!request.whole || request.body.byteLength > MAX_REPORT_BYTES) return 413;
    let parsed: unknown;
    try {
      parsed = JSON.parse(request.body.toString('utf8'));
    } catch {
      return 400;
    }
    const report = cleanReport(parsed);
    if (report === undefined) return 400;
    this.add({ at: new Date(this.now()).toISOString(), ip: request.address, dev: deviceClass(request.userAgent) ?? 'none', ...report });
    return 204;
  }

  /** Keeps a line. A disk that refuses is said once in the log and never stops an answer. */
  add(report: StoredReport): void {
    if (this.path === undefined) return;
    const line = `${JSON.stringify(report)}\n`;
    try {
      if (this.size === undefined) {
        mkdirSync(dirname(this.path), { recursive: true });
        this.size = existsSync(this.path) ? statSync(this.path).size : 0;
      }
      if (this.size + Buffer.byteLength(line) > this.maxBytes) {
        renameSync(this.path, `${this.path}.1`);
        this.size = 0;
      }
      appendFileSync(this.path, line);
      this.size += Buffer.byteLength(line);
    } catch (error) {
      if (!this.failed) this.log.warn(`client reports: cannot write ${this.path}: ${String((error as Error).message).replace(/[\r\n]+/g, ' ')}`);
      this.failed = true;
    }
  }

  /** The kept reports from `since` (ms) on, oldest first: the file and the one before it. A line that cannot be read is left out. */
  read(since: number): StoredReport[] {
    if (this.path === undefined) return [];
    const reports: StoredReport[] = [];
    for (const file of [`${this.path}.1`, this.path]) {
      let content: string;
      try {
        content = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      for (const line of content.split('\n')) {
        if (line === '') continue;
        try {
          const report = JSON.parse(line) as StoredReport;
          if (Date.parse(report.at) >= since) reports.push(report);
        } catch { /* a line cut short by a stop */ }
      }
    }
    return reports;
  }
}
