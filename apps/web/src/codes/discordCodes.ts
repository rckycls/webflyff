// Redeem codes posted to Discord #codes (2026-12-01, docs/superpowers/specs/2026-12-01-discord-codes-design.md): the
// panel's Codes view posts a code to the #codes channel through a channel webhook when the owner ticks "Post to Discord
// #codes" or presses a code's "Post to Discord". The webhook link is a secret (anyone with it can post there): it lives
// only in the web service's `--env` file (C:\flyff-web\.env on the VPS), never in git, a log line, the Log tab or an
// answer to the panel:
//
//   DISCORD_CODES_WEBHOOK_URL=https://discord.com/api/webhooks/<id>/<token>
//
// The file is read again at most every 5 seconds, so a change counts without a restart. One-use codes are never posted
// (their keys are private). A Discord failure never stops a code from being made: the panel shows the reason.

import { readFileSync } from 'node:fs';
import type { Logger } from '../log';
import type { CodeKind } from './codeStore';

export const DISCORD_POST_TIMEOUT_MS = 5000;
const READ_EVERY_MS = 5_000;
const KEY_NAME = 'DISCORD_CODES_WEBHOOK_URL';
const WEBHOOK = /^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/api(?:\/v\d{1,2})?\/webhooks\/(\d{5,25})\/([A-Za-z0-9_-]{20,128})\/?(?:\?[^#\s]*)?$/i;
const PH_ZONE = 'Asia/Manila';
const GOLD = 0xf1c40f;
const GREEN = 0x2ecc71;

/** The value of one `KEY=VALUE` line: quotes taken off, or a ` #` comment after an unquoted value (as voteSettings.ts). */
function value(raw: string): string {
  const text = raw.trim();
  const quote = text[0];
  if ((quote === '"' || quote === "'") && text.length >= 2 && text.endsWith(quote)) return text.slice(1, -1).trim();
  return text.replace(/\s+#.*$/, '').trim();
}

/** The webhook link in the text of a `.env` file (key in any case, the last line wins); null: off, with why when it is bad. */
export function parseWebhookEnv(text: string, keyName: string): { url: string | null; problem?: string } {
  let found: string | undefined;
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq).trim().replace(/^export\s+/i, '').toUpperCase() === keyName) found = value(trimmed.slice(eq + 1));
  }
  if (found === undefined || found === '') return { url: null };
  const match = WEBHOOK.exec(found);
  if (match === null) return { url: null, problem: `${keyName} is not a Discord webhook link (https://discord.com/api/webhooks/...)` };
  return { url: `https://discord.com/api/webhooks/${match[1]}/${match[2]}` };
}

export const parseCodesWebhookEnv = (text: string): { url: string | null; problem?: string } => parseWebhookEnv(text, KEY_NAME);

/**
 * A webhook link in the `--env` file (read at most every 5 seconds); no path, no file or no line: off. The log says on or
 * off with `label` and never shows the link. 2026-12-10: for any key, #gm-trades too (admin/gmTradesDiscord.ts).
 */
export class WebhookSetting {
  private kept: { at: number; url: string | null } | undefined;
  private lastLine: string | undefined;

  constructor(
    private readonly path: string | undefined, private readonly log: Logger, private readonly keyName: string,
    private readonly label: string, private readonly now: () => number = Date.now, private readonly webhook = 'webhook',
  ) {}

  current(): string | null {
    const now = this.now();
    if (this.kept !== undefined && now - this.kept.at < READ_EVERY_MS) return this.kept.url;
    let url: string | null = null;
    let line: string;
    let warn = false;
    if (this.path === undefined) line = `${this.label}: off (no --env file given)`;
    else {
      try {
        const parsed = parseWebhookEnv(readFileSync(this.path, 'utf8'), this.keyName);
        url = parsed.url;
        warn = parsed.problem !== undefined;
        line = parsed.problem !== undefined ? `${this.label}: off: ${parsed.problem}`
          : url === null ? `${this.label}: off (no ${this.keyName})` : `${this.label}: on (the ${this.webhook} is set)`;
      } catch (error) {
        line = `${this.label}: off (cannot read ${this.path}: ${(error as NodeJS.ErrnoException).code ?? (error as Error).message})`;
      }
    }
    if (line !== this.lastLine) {
      if (warn) this.log.warn(line);
      else this.log.info(line);
      this.lastLine = line;
    }
    this.kept = { at: now, url };
    return url;
  }
}

/** The #codes webhook. */
export class CodesWebhookSetting extends WebhookSetting {
  constructor(path: string | undefined, log: Logger, now: () => number = Date.now) {
    super(path, log, KEY_NAME, 'discord codes', now, '#codes webhook');
  }
}

/** What a post says about a code: its stored values, the key as players type it, items named from the item list. */
export interface PostedCode {
  label: string;
  kind: CodeKind;
  /** As shown (showKey). */
  key: string;
  vipLevel: number;
  vipDays: number;
  items: { itemId: number; count: number; name: string | null }[];
  bound: boolean;
  maxUses: number | null;
  /** Uses so far (0 for a new code). */
  uses: number;
  /** How many accounts a kind L code lists (their names are never posted). */
  accounts: number;
  expiresAt: string;
}

export interface DiscordEmbed {
  title: string;
  description: string;
  color: number;
  fields: { name: string; value: string; inline?: boolean }[];
  footer: { text: string };
  timestamp: string;
}

/** A webhook's JSON body (discord.com/developers/docs/resources/webhook#execute-webhook). */
export interface DiscordMessage {
  content?: string;
  embeds: DiscordEmbed[];
  allowed_mentions: { parse: ('everyone')[] };
}

/** Text with Discord's Markdown, mention and link marks shown as they are. */
export function escapeMarkdown(text: string): string {
  return text.replace(/([\\`*_~|>#[\]()<:@-])/g, '\\$1');
}

/** `December 3, 2026, 11:59 PM PH time` (Asia/Manila, UTC+8, no daylight time). */
export function phTime(iso: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: PH_ZONE, month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true,
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('month')} ${part('day')}, ${part('year')}, ${part('hour')}:${part('minute')} ${part('dayPeriod').toUpperCase()} PH time`;
}

const plural = (n: number, word: string) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

function rewards(code: PostedCode): string {
  const lines: string[] = [];
  if (code.vipLevel > 0) lines.push(`• **VIP ${code.vipLevel}** for ${plural(code.vipDays, 'day')}`);
  for (const item of code.items) lines.push(`• ${escapeMarkdown(item.name ?? `Item ${item.itemId}`)} ×${item.count.toLocaleString('en-US')}`);
  if (code.bound && code.items.length > 0) lines.push('*The items are bound to your character: they can\'t be traded.*');
  return lines.join('\n');
}

function who(code: PostedCode): string {
  if (code.kind === 'L') return `Only the ${plural(code.accounts, 'account')} on its list`;
  return 'Everyone';
}

function uses(code: PostedCode): string {
  if (code.kind === 'L') return 'Once per listed account';
  if (code.maxUses === null) return 'Unlimited (once per account)';
  const left = Math.max(0, code.maxUses - code.uses);
  return `First ${plural(code.maxUses, 'account')}${code.uses > 0 ? ` (${left.toLocaleString('en-US')} left)` : ''}`;
}

/** The #codes post for a code: one embed, with `@everyone` only when `ping`. */
export function codeMessage(code: PostedCode, ping: boolean, now: number): DiscordMessage {
  const endsUnix = Math.floor(Date.parse(code.expiresAt) / 1000);
  const redeem = 'In game: **Start → Events → Redeem Code**, type the code, press **Check**, then **Redeem**.'
    + (code.items.length > 0 ? '\nThe items arrive by in-game mail.' : '');
  return {
    ...(ping ? { content: '@everyone' } : {}),
    embeds: [{
      // the owner's name for the code goes in the description, where Markdown escapes are sure to work (not the title)
      title: '🎁 New redeem code',
      description: `**${escapeMarkdown(code.label)}**\n## \`${code.key}\``,
      color: code.vipLevel > 0 ? GOLD : GREEN,
      fields: [
        { name: 'What you get', value: rewards(code) },
        { name: 'Who can use it', value: who(code), inline: true },
        { name: 'Uses', value: uses(code), inline: true },
        { name: 'Valid until', value: `${phTime(code.expiresAt)}\nEnds <t:${endsUnix}:R>` },
        { name: 'How to redeem', value: redeem },
      ],
      footer: { text: 'osflyff.online' },
      timestamp: new Date(now).toISOString(),
    }],
    allowed_mentions: { parse: ping ? ['everyone'] : [] },
  };
}

export type PostResult = { posted: true } | { posted: false; problem: string };

export interface CodePoster {
  /** Whether the webhook is set. */
  on(): boolean;
  /** Never throws. */
  post(message: DiscordMessage): Promise<PostResult>;
}

export const DISCORD_OFF = `Discord is off: C:\\flyff-web\\.env has no good ${KEY_NAME} line`;
const MAX_PROBLEM = 200;

/** A one-line reason with any webhook link (or its token) taken out. */
function scrub(text: string, url: string): string {
  const token = url.split('/').pop() ?? '';
  let clean = text.replace(/[\r\n]+/g, ' ').replace(/https?:\/\/\S*webhooks\/\S*/gi, '(the webhook link)');
  if (token !== '') clean = clean.split(token).join('...');
  return clean.slice(0, MAX_PROBLEM);
}

function answerProblem(status: number, body: unknown, retryAfter: string | null): string {
  const said = typeof body === 'object' && body !== null && typeof (body as { message?: unknown }).message === 'string'
    ? (body as { message: string }).message : undefined;
  const with_ = said === undefined ? '' : ` (${said})`;
  if (status === 404) return `Discord answered 404${with_}: the webhook was deleted; make a new one and put it in C:\\flyff-web\\.env`;
  if (status === 401 || status === 403) return `Discord answered ${status}${with_}: the webhook link is wrong`;
  if (status === 429) {
    const wait = Number((body as { retry_after?: unknown } | undefined)?.retry_after ?? retryAfter);
    return `Discord says too many posts${Number.isFinite(wait) && wait > 0 ? ` (wait ${Math.ceil(wait)} s)` : ''}: try again in a minute`;
  }
  if (status === 400) return `Discord refused the message (400${said === undefined ? '' : `: ${said}`})`;
  return `Discord answered ${status}${with_}`;
}

/** Posts to the webhook `url()` gives (`?wait=true`, so Discord says whether the message was made). */
export function webhookPoster(
  url: () => string | null, fetchFn: typeof fetch, timeoutMs = DISCORD_POST_TIMEOUT_MS, offProblem = DISCORD_OFF,
): CodePoster {
  return {
    on: () => url() !== null,
    async post(message) {
      const target = url();
      if (target === null) return { posted: false, problem: offProblem };
      try {
        const res = await fetchFn(`${target}?wait=true`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(message),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (res.ok) return { posted: true };
        const body: unknown = await res.json().catch(() => undefined);
        return { posted: false, problem: scrub(answerProblem(res.status, body, res.headers.get('retry-after')), target) };
      } catch (error) {
        const name = (error as Error)?.name;
        if (name === 'TimeoutError' || name === 'AbortError') {
          return { posted: false, problem: `Discord did not answer within ${timeoutMs / 1000} s` };
        }
        const cause = (error as { cause?: { code?: unknown; message?: unknown } })?.cause;
        const why = typeof cause?.code === 'string' ? cause.code : typeof cause?.message === 'string' ? cause.message : (error as Error)?.message;
        return { posted: false, problem: scrub(`cannot reach Discord (${String(why ?? 'unknown error')})`, target) };
      }
    },
  };
}
