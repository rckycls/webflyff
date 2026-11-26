// GTOP100 daily vote (2026-11-26): its settings, from the web service's `--env` file (C:\flyff-web\.env on the VPS, which
// only administrators and SYSTEM read; never in git, never sent to a browser):
//
//   GTOP100_PINGBACK_KEY=...    the pingback key set in the GTOP100 account (Edit site, Pingback). Without it the vote
//                               is off: the window says rewards are unavailable and every pingback is refused.
//   GTOP100_SITE_ID=107338      the listing's id (gtop100.com/Flyff/server-107338; the default). A JSON pingback whose
//                               siteid is another listing's is refused.
//   GTOP100_PINGBACK_FROM=      optional: the addresses GTOP100 sends from, split by commas (GTOP100 documents none;
//                               the web log shows each pingback's address). Empty: any address with the right key.
//
// The file is read again at most every 5 seconds, so a change counts without a restart. A line goes to the log when the
// vote turns on or off, and for a setting it cannot use.

import { readFileSync } from 'node:fs';
import type { Logger } from '../log';

export const GTOP100_DEFAULT_SITE_ID = 107338;
const KEY_NAMES = ['GTOP100_PINGBACK_KEY', 'GTOP100_SITE_ID', 'GTOP100_PINGBACK_FROM'] as const;
const READ_EVERY_MS = 5_000;
/** A shorter key still works (GTOP100 may make its own), with a warning in the log (the final review). */
export const SAFE_KEY_LENGTH = 24;

export interface VoteSettings {
  pingbackKey: string;
  siteId: number;
  /** Empty: any address. */
  from: string[];
}

/** The value of one `KEY=VALUE` line: quotes taken off, or a ` #` comment after an unquoted value (as prereg.ts). */
function value(raw: string): string {
  const text = raw.trim();
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.length >= 2 && text.endsWith(quote)) return text.slice(1, -1).trim();
  return text.replace(/\s+#.*$/, '').trim();
}

/** The vote's settings in the text of a `.env` file (keys in any case, the last line wins); null: off (with why). */
export function parseVoteEnv(text: string): { settings: VoteSettings | null; problem?: string } {
  const found = new Map<string, string>();
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const name = trimmed.slice(0, eq).trim().replace(/^export\s+/i, '').toUpperCase();
    if ((KEY_NAMES as readonly string[]).includes(name)) found.set(name, value(trimmed.slice(eq + 1)));
  }
  const key = found.get('GTOP100_PINGBACK_KEY') ?? '';
  if (key === '') return { settings: null };
  if (!/^[\x21-\x7e]{8,128}$/.test(key)) return { settings: null, problem: 'GTOP100_PINGBACK_KEY must be 8 to 128 printable characters without spaces' };
  const siteText = found.get('GTOP100_SITE_ID') ?? '';
  const siteId = siteText === '' ? GTOP100_DEFAULT_SITE_ID : Number(siteText);
  if (!/^\d{1,9}$/.test(siteText === '' ? '0' : siteText) || !(siteId > 0)) return { settings: null, problem: `GTOP100_SITE_ID=${siteText} is not a listing number` };
  const fromText = found.get('GTOP100_PINGBACK_FROM') ?? '';
  const from = fromText.split(',').map((part) => part.trim()).filter((part) => part !== '');
  const bad = from.find((address) => !/^[0-9A-Fa-f.:]{2,45}$/.test(address));
  if (bad !== undefined) return { settings: null, problem: `GTOP100_PINGBACK_FROM has ${bad}, which is not an address` };
  return { settings: { pingbackKey: key, siteId, from } };
}

/** Reads the `--env` file (at most every 5 seconds); no path, no file or no key: off. */
export class VoteSetting {
  private kept: { at: number; settings: VoteSettings | null } | undefined;
  private lastLine: string | undefined;

  constructor(private readonly path: string | undefined, private readonly log: Logger, private readonly now: () => number = Date.now) {}

  current(): VoteSettings | null {
    const now = this.now();
    if (this.kept !== undefined && now - this.kept.at < READ_EVERY_MS) return this.kept.settings;
    let settings: VoteSettings | null = null;
    let line: string;
    let warn = false;
    if (this.path === undefined) line = 'vote: off (no --env file given)';
    else {
      try {
        const parsed = parseVoteEnv(readFileSync(this.path, 'utf8'));
        settings = parsed.settings;
        warn = parsed.problem !== undefined;
        line = parsed.problem !== undefined ? `vote: off: ${parsed.problem}`
          : settings === null ? 'vote: off (no GTOP100_PINGBACK_KEY)'
            : `vote: on, GTOP100 listing ${settings.siteId}${settings.from.length > 0 ? `, pingbacks only from ${settings.from.join(', ')}` : ''}`
              + (settings.pingbackKey.length < SAFE_KEY_LENGTH ? ` (the pingback key is short: ${SAFE_KEY_LENGTH} or more characters are much harder to guess)` : '');
        if (settings !== null && settings.pingbackKey.length < SAFE_KEY_LENGTH) warn = true;
      } catch (error) {
        line = `vote: off (cannot read ${this.path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
      }
    }
    if (line !== this.lastLine) {
      if (warn) this.log.warn(line);
      else this.log.info(line);
      this.lastLine = line;
    }
    this.kept = { at: now, settings };
    return settings;
  }
}
