// The owner's alert for every new Support / VIP request (2026-12-21, docs/2026-12-21-vip-alerts.md): a message in a private
// Discord channel and a mail (an email-to-text address as one of the recipients makes it an SMS). It runs after the request
// is saved and its answer is sent: it never delays the player, never throws, and a failure only writes one log line (no
// link, no password). The receipt picture is not sent; the panel's VIP tab has it. At most ALERTS_PER_HOUR are sent an hour.

import { escapeMarkdown, phTime } from '../codes/discordCodes';
import type { CodePoster } from '../codes/discordCodes';
import { HourlyLimit } from '../hourlyLimit';
import type { Logger } from '../log';
import type { SmtpConfig } from './smtp';

export const ALERTS_PER_HOUR = 60;

export interface NewVipRequest {
  id: number;
  account: string;
  level: number;
  tierName: string | null;
  currency: 'USD' | 'PHP';
  /** What the player was asked to pay, in `currency`'s cents/centavos; null when the tier is not known. */
  priceCents: number | null;
  reference: string;
}

export type MailSender = (config: SmtpConfig, subject: string, text: string) => Promise<void>;

const oneLine = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ').slice(0, 160);

export function priceText(cents: number | null, currency: 'USD' | 'PHP'): string {
  if (cents === null) return '(price unknown)';
  const amount = (cents / 100).toFixed(2);
  return currency === 'PHP' ? `P${amount}` : `US$${amount}`;
}

const tierText = (r: NewVipRequest): string => `VIP ${r.level}${r.tierName === null || r.tierName === '' ? '' : ` (${r.tierName})`}`;

/** The mail's subject and body. */
export function alertMail(r: NewVipRequest, at: string): { subject: string; text: string } {
  return {
    subject: `New VIP request #${r.id}: ${tierText(r)}, ${priceText(r.priceCents, r.currency)}, ${r.account}`,
    text: [
      `A player sent a Support / VIP request (${phTime(at)}).`, '',
      `Request: #${r.id}`, `Account: ${r.account}`, `Tier: ${tierText(r)}`, `Price: ${priceText(r.priceCents, r.currency)}`,
      `Reference: ${r.reference}`, '',
      "It is Processing until you approve or reject it in the admin panel's VIP tab (the receipt picture is there).",
    ].join('\n'),
  };
}

export class VipAlerts {
  private readonly limit: HourlyLimit;

  constructor(
    private readonly discord: CodePoster,
    private readonly smtp: () => SmtpConfig | null,
    private readonly send: MailSender,
    private readonly log: Logger,
    private readonly now: () => number = Date.now,
  ) {
    this.limit = new HourlyLimit(ALERTS_PER_HOUR, now);
  }

  /** Tells the owner of a new request; returns when both channels have answered (the caller does not wait for it). */
  async submitted(r: NewVipRequest): Promise<void> {
    const mail = this.smtp();
    if (!this.discord.on() && mail === null) return;
    if (!this.limit.allows('all')) {
      this.log.warn(`vip alerts: request ${r.id} not announced (over ${ALERTS_PER_HOUR} an hour)`);
      return;
    }
    this.limit.add('all');
    const at = new Date(this.now()).toISOString();
    const { subject, text } = alertMail(r, at);
    await Promise.all([
      (async () => {
        if (!this.discord.on()) return;
        const content = [
          `**New Support / VIP request #${r.id}** · ${phTime(at)}`,
          `**${escapeMarkdown(r.account)}** · ${escapeMarkdown(tierText(r))} · ${priceText(r.priceCents, r.currency)}`,
          `Reference: \`${r.reference.replace(/`/g, "'")}\``,
          "Approve or reject it in the panel's VIP tab.",
        ].join('\n');
        try {
          const result = await this.discord.post({ content, embeds: [], allowed_mentions: { parse: [] } });
          if (result.posted) this.log.info(`vip alerts: discord ok for request ${r.id}`);
          else this.log.warn(`vip alerts: discord failed for request ${r.id}: ${result.problem ?? 'unknown'}`);
        } catch (error) {
          this.log.warn(`vip alerts: discord failed for request ${r.id}: ${oneLine(error)}`);
        }
      })(),
      (async () => {
        if (mail === null) return;
        try {
          await this.send(mail, subject, text);
          this.log.info(`vip alerts: email ok for request ${r.id}`);
        } catch (error) {
          this.log.warn(`vip alerts: email failed for request ${r.id}: ${oneLine(error)}`);
        }
      })(),
    ]);
  }
}
