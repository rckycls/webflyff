// Invite Friends (2026-12-25): its switch, in the web service's `--env` file (C:\flyff-web\.env on the VPS):
//
//   INVITE_FRIENDS=on    the feature is on. Without the line (or with anything but `on`) it is off: the panel is hidden,
//                        a sign-up's invite code is ignored and every claim is refused. Links and rewards already
//                        stored stay, and count again once it is on.
//
// Off is the default, so nothing runs before the owner ran invite.sql (the server repo's deploy\BB_InviteFriends.ps1).
// The file is read again at most every 5 seconds, so a change counts without a restart. A line goes to the log when the
// feature turns on or off.

import { readFileSync } from 'node:fs';
import type { Logger } from '../log';

const READ_EVERY_MS = 5_000;

/** The value of one `KEY=VALUE` line: quotes taken off, or a ` #` comment after an unquoted value (as voteSettings.ts). */
function value(raw: string): string {
  const text = raw.trim();
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.length >= 2 && text.endsWith(quote)) return text.slice(1, -1).trim();
  return text.replace(/\s+#.*$/, '').trim();
}

/** True when the text of a `.env` file has INVITE_FRIENDS=on (the key and `on` in any case; the last line wins). */
export function parseInviteEnv(text: string): boolean {
  let on = false;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const name = trimmed.slice(0, eq).trim().replace(/^export\s+/i, '').toUpperCase();
    if (name === 'INVITE_FRIENDS') on = value(trimmed.slice(eq + 1)).toLowerCase() === 'on';
  }
  return on;
}

/** Reads the `--env` file (at most every 5 seconds); no path, no file or no line: off. */
export class InviteSetting {
  private kept: { at: number; on: boolean } | undefined;
  private lastLine: string | undefined;

  constructor(private readonly path: string | undefined, private readonly log: Logger, private readonly now: () => number = Date.now) {}

  current(): boolean {
    const now = this.now();
    if (this.kept !== undefined && now - this.kept.at < READ_EVERY_MS) return this.kept.on;
    let on = false;
    let line: string;
    if (this.path === undefined) line = 'invite: off (no --env file given)';
    else {
      try {
        on = parseInviteEnv(readFileSync(this.path, 'utf8'));
        line = on ? 'invite: on' : 'invite: off (no INVITE_FRIENDS=on)';
      } catch (error) {
        line = `invite: off (cannot read ${this.path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
      }
    }
    if (line !== this.lastLine) {
      this.log.info(line);
      this.lastLine = line;
    }
    this.kept = { at: now, on };
    return on;
  }
}
