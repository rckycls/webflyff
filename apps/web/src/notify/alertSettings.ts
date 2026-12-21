// The alert settings of the owner's Support / VIP alerts (2026-12-21, docs/2026-12-21-vip-alerts.md), from the `--env` file
// (never the repo, never the log): read at most every 5 seconds, so a changed line works without a restart.
//
//   DISCORD_VIPALERTS_WEBHOOK_URL=https://discord.com/api/webhooks/...      (a private channel)
//   VIP_ALERT_SMTP_HOST=smtp.gmail.com
//   VIP_ALERT_SMTP_PORT=587                  (default 587; 465 = TLS from the start)
//   VIP_ALERT_SMTP_SECURE=starttls           (tls | starttls | none; default: tls for 465, else starttls)
//   VIP_ALERT_SMTP_USER=me@gmail.com         (optional)
//   VIP_ALERT_SMTP_PASS=app-password         (optional)
//   VIP_ALERT_EMAIL_FROM=me@gmail.com        (default: the user)
//   VIP_ALERT_EMAIL_TO=me@gmail.com, sms@carrier.example   (one or more; an email-to-text address works as an SMS)

import { readFileSync } from 'node:fs';
import type { Logger } from '../log';
import type { SmtpConfig } from './smtp';

export const ALERT_KEYS = {
  discord: 'DISCORD_VIPALERTS_WEBHOOK_URL',
  host: 'VIP_ALERT_SMTP_HOST', port: 'VIP_ALERT_SMTP_PORT', secure: 'VIP_ALERT_SMTP_SECURE', user: 'VIP_ALERT_SMTP_USER',
  pass: 'VIP_ALERT_SMTP_PASS', from: 'VIP_ALERT_EMAIL_FROM', to: 'VIP_ALERT_EMAIL_TO',
} as const;
const READ_EVERY_MS = 5000;
const ADDRESS = /^[^\s<>@,;"]+@[^\s<>@,;"]+\.[^\s<>@,;"]+$/;

function unquote(raw: string): string {
  const text = raw.trim();
  return text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) ? text.slice(1, -1) : text;
}

/** The mail settings in the text of a `.env` file: null when there is no host and no recipient; `problem` says why one is not usable. */
export function parseSmtpEnv(text: string): { smtp: SmtpConfig | null; problem?: string } {
  const values = new Map<string, string>();
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    values.set(trimmed.slice(0, eq).trim().replace(/^export\s+/i, '').toUpperCase(), unquote(trimmed.slice(eq + 1)));
  }
  const get = (key: string): string => values.get(key) ?? '';
  const host = get(ALERT_KEYS.host), toText = get(ALERT_KEYS.to);
  if (host === '' && toText === '') return { smtp: null };
  if (host === '') return { smtp: null, problem: `${ALERT_KEYS.host} is missing` };
  if (toText === '') return { smtp: null, problem: `${ALERT_KEYS.to} is missing` };
  const to = toText.split(/[,;]/).map((part) => part.trim()).filter((part) => part !== '');
  const bad = to.find((part) => !ADDRESS.test(part));
  if (bad !== undefined) return { smtp: null, problem: `${ALERT_KEYS.to} has an address that is not one` };
  const port = get(ALERT_KEYS.port) === '' ? 587 : Number(get(ALERT_KEYS.port));
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { smtp: null, problem: `${ALERT_KEYS.port} is not a port number` };
  const secureText = get(ALERT_KEYS.secure).toLowerCase();
  if (secureText !== '' && secureText !== 'tls' && secureText !== 'starttls' && secureText !== 'none') {
    return { smtp: null, problem: `${ALERT_KEYS.secure} must be tls, starttls or none` };
  }
  const secure = secureText === '' ? (port === 465 ? 'tls' : 'starttls') : secureText;
  const user = get(ALERT_KEYS.user);
  const from = get(ALERT_KEYS.from) || user;
  if (from === '' || !(ADDRESS.test(from) || /<[^<>\s]+@[^<>\s]+>\s*$/.test(from))) return { smtp: null, problem: `${ALERT_KEYS.from} (or the user) must be an email address` };
  return { smtp: { host, port, secure, ...(user === '' ? {} : { user, pass: get(ALERT_KEYS.pass) }), from, to } };
}

/** The mail settings from the `--env` file, read again after 5 seconds; the log says on or off (never the password). */
export class SmtpSetting {
  private kept: { at: number; smtp: SmtpConfig | null } | undefined;
  private lastLine: string | undefined;

  constructor(private readonly path: string | undefined, private readonly log: Logger, private readonly now: () => number = Date.now) {}

  current(): SmtpConfig | null {
    const now = this.now();
    if (this.kept !== undefined && now - this.kept.at < READ_EVERY_MS) return this.kept.smtp;
    let smtp: SmtpConfig | null = null;
    let line: string;
    let warn = false;
    if (this.path === undefined) line = 'vip alerts email: off (no --env file given)';
    else {
      try {
        const parsed = parseSmtpEnv(readFileSync(this.path, 'utf8'));
        smtp = parsed.smtp;
        warn = parsed.problem !== undefined;
        line = parsed.problem !== undefined ? `vip alerts email: off: ${parsed.problem}`
          : smtp === null ? `vip alerts email: off (no ${ALERT_KEYS.host} line)`
            : `vip alerts email: on (${smtp.host}:${smtp.port}, ${smtp.to.length} recipient${smtp.to.length === 1 ? '' : 's'})`;
      } catch (error) {
        line = `vip alerts email: off (cannot read ${this.path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
      }
    }
    if (line !== this.lastLine) {
      if (warn) this.log.warn(line);
      else this.log.info(line);
      this.lastLine = line;
    }
    this.kept = { at: now, smtp };
    return smtp;
  }
}
