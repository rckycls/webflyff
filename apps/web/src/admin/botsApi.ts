// 2026-12-09 (bot service): the admin panel's way to the bot service's control API (apps/townbots, src/control/api.ts),
// on 127.0.0.1 with the shared secret TOWNBOTS_CONTROL_SECRET from the --env file. The log never shows the secret.

import { readFileSync } from 'node:fs';
import type { HostPort } from '../configHelpers';
import type { Logger } from '../log';

const KEY_NAME = 'TOWNBOTS_CONTROL_SECRET';
const READ_EVERY_MS = 5_000;
const TIMEOUT_MS = 3_000;

function value(raw: string): string {
  const text = raw.trim();
  const quote = text[0];
  // a quoted value ends at its closing quote (a comment may follow)
  const close = quote === '"' || quote === "'" ? text.indexOf(quote, 1) : -1;
  if (close > 0) return text.slice(1, close).trim();
  return text.replace(/\s+#.*$/, '').trim();
}

/** The secret in the text of a `.env` file (key in any case, the last line wins); null: none. */
export function parseBotsSecretEnv(text: string): string | null {
  let found: string | undefined;
  for (const line of text.replace(/^﻿/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq).trim().replace(/^export\s+/i, '').toUpperCase() === KEY_NAME) found = value(trimmed.slice(eq + 1));
  }
  return found === undefined || found === '' ? null : found;
}

/** Reads the `--env` file (at most every 5 seconds); no path, no file or no line: the Bots tab is off. */
export class BotsSecretSetting {
  private kept: { at: number; secret: string | null } | undefined;
  private lastLine: string | undefined;

  constructor(private readonly path: string | undefined, private readonly log: Logger, private readonly now: () => number = Date.now) {}

  current(): string | null {
    const now = this.now();
    if (this.kept !== undefined && now - this.kept.at < READ_EVERY_MS) return this.kept.secret;
    let secret: string | null = null;
    let line: string;
    if (this.path === undefined) line = 'admin bots tab: off (no --env file given)';
    else {
      try {
        secret = parseBotsSecretEnv(readFileSync(this.path, 'utf8'));
        line = secret === null ? `admin bots tab: off (no ${KEY_NAME})` : 'admin bots tab: on (the bot service secret is set)';
      } catch (error) {
        line = `admin bots tab: off (cannot read ${this.path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
      }
    }
    if (line !== this.lastLine) {
      this.log.info(line);
      this.lastLine = line;
    }
    this.kept = { at: now, secret };
    return secret;
  }
}

/**
 * What the bot service answered. Not ok: `status` 503 (no secret here), 401 (it refused the secret), 400 (it refused
 * the command, `reason` its own words) or 502 (no answer in time, refused, or an answer it should not give).
 */
export type BotsReply = { ok: true; body: unknown } | { ok: false; status: number; reason: string };

export interface BotsClient {
  status(): Promise<BotsReply>;
  command(body: unknown): Promise<BotsReply>;
}

export function botsClient(target: HostPort, secret: () => string | null, fetchImpl: typeof fetch = fetch, timeoutMs = TIMEOUT_MS): BotsClient {
  const base = `http://${target.host}:${target.port}`;
  const call = async (path: string, init: { method: string; body?: string }): Promise<BotsReply> => {
    const key = secret();
    if (key === null) return { ok: false, status: 503, reason: `no ${KEY_NAME}` };
    const headers: Record<string, string> = { 'x-townbots-secret': key };
    if (init.body !== undefined) headers['content-type'] = 'application/json';
    let res: Response;
    let text: string;
    const signal = AbortSignal.timeout(timeoutMs);
    try {
      // the timeout also covers a fetch that never settles by itself (the race), not only one that heeds the signal
      const settled = await Promise.race([
        (async () => {
          const r = await fetchImpl(`${base}${path}`, { ...init, headers, signal });
          return { r, t: await r.text() };
        })(),
        new Promise<never>((_, reject) => {
          signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true });
        }),
      ]);
      res = settled.r;
      text = settled.t;
    } catch {
      return { ok: false, status: 502, reason: 'not answering' };
    }
    let body: unknown;
    try {
      body = text === '' ? undefined : JSON.parse(text);
    } catch {
      body = undefined;
    }
    if (res.status === 200) return { ok: true, body };
    const said = typeof (body as { reason?: unknown } | undefined)?.reason === 'string' ? (body as { reason: string }).reason : `HTTP ${res.status}`;
    if (res.status === 400 || res.status === 401) return { ok: false, status: res.status, reason: said };
    return { ok: false, status: 502, reason: said };
  };
  return {
    status: () => call('/status', { method: 'GET' }),
    command: (body) => call('/command', { method: 'POST', body: JSON.stringify(body) }),
  };
}
