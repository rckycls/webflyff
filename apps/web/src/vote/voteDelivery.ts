// GTOP100 daily vote (2026-11-26): a claim's reward goes by in-game mail, one mail per stack, titled `Vote reward #<claim
// id>` (the game moves those mails into the bag), with the panel's login: right after the claim (deliverVoteClaim), and
// every 5 minutes for whatever still waits (VoteMailJob, a minute after start). usp_AdminVoteMailSend writes a claim's
// mails once (WEB_VOTE_SENT); the claim is then marked delivered. Nothing here throws: a failure is one warning line and
// the claim waits for the next run, so a reward is never lost and never sent twice.

import type { Logger } from '../log';
import type { PendingClaim, VoteAdminStore, VoteMailStore } from './voteStore';

export const CLAIMS_PER_PAGE = 50;
export const MAX_CLAIM_PAGES = 40;
export const VOTE_JOB_FIRST_MS = 60_000;
export const VOTE_JOB_EVERY_MS = 5 * 60_000;

export const voteMailTitle = (claimId: number): string => `Vote reward #${claimId}`;
export const VOTE_MAIL_TEXT = 'Thank you for voting for osflyff.online on GTOP100! Bound to your character. Collect within 15 days.';

export interface VoteDeliveryStores { admin: VoteAdminStore; mail: VoteMailStore }
export interface VoteDeliveryReport { sent: number; waiting: number }

const message = (error: unknown): string => String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ');

/** One claim: 'sent' (now or before) or 'waiting' (the account has no character). Throws on a store failure. */
async function send(stores: VoteDeliveryStores, claim: PendingClaim): Promise<'sent' | 'waiting'> {
  const sent = await stores.mail.send(claim, voteMailTitle(claim.id), VOTE_MAIL_TEXT);
  if (sent.result === 0 || sent.idPlayer === null) return 'waiting';
  await stores.admin.markDelivered(claim.id, sent.idPlayer, sent.characterName);
  return 'sent';
}

/** Every claim not delivered yet, a page at a time. */
export async function deliverVoteClaims(stores: VoteDeliveryStores, log: Logger): Promise<VoteDeliveryReport> {
  const report: VoteDeliveryReport = { sent: 0, waiting: 0 };
  const pending: PendingClaim[] = [];
  try {
    for (let afterId = 0, page = 0; page < MAX_CLAIM_PAGES; page++) {
      const rows = await stores.admin.pending(CLAIMS_PER_PAGE, afterId);
      pending.push(...rows);
      if (rows.length < CLAIMS_PER_PAGE) break;
      afterId = rows[rows.length - 1]!.id;
    }
  } catch (error) {
    log.warn(`vote: the claims waiting for their mail could not be read: ${message(error)}`);
    return report;
  }
  for (const claim of pending) {
    try {
      if ((await send(stores, claim)) === 'sent') report.sent++;
      else report.waiting++;
    } catch (error) {
      log.warn(`vote: claim ${claim.id} not mailed (tried again in 5 minutes): ${message(error)}`);
    }
  }
  if (report.sent > 0) log.info(`vote: ${report.sent} reward(s) mailed, ${report.waiting} waiting`);
  return report;
}

/** One claim, right after it was made. */
export async function deliverVoteClaim(stores: VoteDeliveryStores, log: Logger, claimId: number): Promise<void> {
  try {
    const claim = await stores.admin.pendingOne(claimId);
    if (claim !== undefined) await send(stores, claim);
  } catch (error) {
    log.warn(`vote: claim ${claimId} not mailed now (the mail job tries again): ${message(error)}`);
  }
}

/** The job with its timer: a run asked for while one still goes is skipped. */
export class VoteMailJob {
  private running = false;
  private timers: NodeJS.Timeout[] = [];

  constructor(private readonly stores: VoteDeliveryStores, private readonly log: Logger) {}

  async run(): Promise<VoteDeliveryReport | undefined> {
    if (this.running) return undefined;
    this.running = true;
    try {
      return await deliverVoteClaims(this.stores, this.log);
    } finally {
      this.running = false;
    }
  }

  start(firstMs = VOTE_JOB_FIRST_MS, everyMs = VOTE_JOB_EVERY_MS): void {
    const tick = () => { void this.run(); };
    this.timers.push(setTimeout(tick, firstMs).unref(), setInterval(tick, everyMs).unref());
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer);
    this.timers = [];
  }
}
