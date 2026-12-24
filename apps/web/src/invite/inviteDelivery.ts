// Invite Friends (2026-12-25): a claim's capsule goes by in-game mail, titled `Invite reward #<claim id>` (the game moves
// those mails into the bag, codeMailTaker.ts INVITE_MAILS), with the panel's login: right after the claim
// (deliverInviteClaim), and every 5 minutes for whatever still waits (InviteMailJob, a minute after start).
// usp_AdminInviteMailSend writes a claim's mail once (WEB_INVITE_SENT); the claim is then marked delivered. Nothing here
// throws: a failure is one warning line and the claim waits for the next run, so a reward is never lost and never sent
// twice. A claim of an account with no character yet waits the same way.

import type { Logger } from '../log';
import type { InviteKind } from './inviteRules';
import type { InviteAdminStore, InviteMailStore, PendingInvite } from './inviteStore';

export const CLAIMS_PER_PAGE = 50;
export const MAX_CLAIM_PAGES = 40;
export const INVITE_JOB_FIRST_MS = 60_000;
export const INVITE_JOB_EVERY_MS = 5 * 60_000;

export const inviteMailTitle = (claimId: number): string => `Invite reward #${claimId}`;
export const INVITE_MAIL_TEXT: Record<InviteKind, string> = {
  S: 'Thank you for sharing OldSkool! Bound to your character. Collect within 15 days.',
  W: 'Welcome to OldSkool! A gift from the friend who invited you. Bound to your character. Collect within 15 days.',
  F: 'A friend you invited reached level 100! Bound to your character. Collect within 15 days.',
};

export interface InviteDeliveryStores { admin: InviteAdminStore; mail: InviteMailStore }
export interface InviteDeliveryReport { sent: number; waiting: number }

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

/** One claim: 'sent' (now or before) or 'waiting' (the account has no character). Throws on a store failure. */
async function send(stores: InviteDeliveryStores, claim: PendingInvite): Promise<'sent' | 'waiting'> {
  const sent = await stores.mail.send(claim, inviteMailTitle(claim.id), INVITE_MAIL_TEXT[claim.kind]);
  if (sent.result === 0 || sent.idPlayer === null) return 'waiting';
  await stores.admin.markDelivered(claim.id, sent.idPlayer, sent.characterName);
  return 'sent';
}

/** Every claim not delivered yet, a page at a time. */
export async function deliverInviteClaims(stores: InviteDeliveryStores, log: Logger): Promise<InviteDeliveryReport> {
  const report: InviteDeliveryReport = { sent: 0, waiting: 0 };
  const pending: PendingInvite[] = [];
  try {
    for (let afterId = 0, page = 0; page < MAX_CLAIM_PAGES; page++) {
      const rows = await stores.admin.pending(CLAIMS_PER_PAGE, afterId);
      pending.push(...rows);
      if (rows.length < CLAIMS_PER_PAGE) break;
      afterId = rows[rows.length - 1]!.id;
    }
  } catch (error) {
    log.warn(`invite: the claims waiting for their mail could not be read: ${message(error)}`);
    return report;
  }
  for (const claim of pending) {
    try {
      if ((await send(stores, claim)) === 'sent') report.sent++;
      else report.waiting++;
    } catch (error) {
      log.warn(`invite: claim ${claim.id} not mailed (tried again in 5 minutes): ${message(error)}`);
    }
  }
  if (report.sent > 0) log.info(`invite: ${report.sent} reward(s) mailed, ${report.waiting} waiting`);
  return report;
}

/** One claim, right after it was made. */
export async function deliverInviteClaim(stores: InviteDeliveryStores, log: Logger, claimId: number): Promise<void> {
  try {
    const claim = await stores.admin.pendingOne(claimId);
    if (claim !== undefined) await send(stores, claim);
  } catch (error) {
    log.warn(`invite: claim ${claimId} not mailed now (the mail job tries again): ${message(error)}`);
  }
}

/** The job with its timer: a run asked for while one still goes is skipped, and so is one while the feature is off (the
 * claims wait; before invite.sql is run there is nothing to ask). */
export class InviteMailJob {
  private running = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly stores: InviteDeliveryStores, private readonly log: Logger, private readonly on: () => boolean = () => true) {}

  async run(): Promise<InviteDeliveryReport | undefined> {
    if (this.running || !this.on()) return undefined;
    this.running = true;
    try {
      return await deliverInviteClaims(this.stores, this.log);
    } finally {
      this.running = false;
    }
  }

  start(firstMs = INVITE_JOB_FIRST_MS, everyMs = INVITE_JOB_EVERY_MS): void {
    const tick = () => { void this.run(); };
    this.timers.push(setTimeout(tick, firstMs).unref(), setInterval(tick, everyMs).unref());
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }
}
