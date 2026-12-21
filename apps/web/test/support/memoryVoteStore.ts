// GTOP100 daily vote (2026-11-26): the vote stores in memory, doing what apps/web/sql/vote.sql's procedures do, for the
// tests. Each call is one step, as the procedures' transactions under the account's lock are; the clock is the test's.

import { VOTE_COOLDOWN_HOURS, VOTE_REWARD } from '../../src/vote/voteStore';
import type {
  PendingClaim, PingbackResult, VoteAdminStore, VoteClaim, VoteMailResult, VoteMailStore, VoteRow, VoteSiteStore,
} from '../../src/vote/voteStore';

const HOUR = 3_600_000;
const iso = (ms: number): string => `${new Date(Math.floor(ms / 1000) * 1000).toISOString().slice(0, 19)}Z`;

interface Vote {
  id: number; account: string; token: string; createdAt: number; openedAt: number | null; verifiedAt: number | null;
  voterIp: string | null; pingbackId: number | null; failedAt: number | null; failReason: string | null;
  claimedAt: number | null; requestId: string | null; idPlayer: string | null; characterName: string | null; deliveredAt: number | null;
  deliveredName: string | null;
}
export interface MemoryCharacter { account: string; idPlayer: string; name: string }

export class MemoryVoteStore implements VoteSiteStore, VoteAdminStore, VoteMailStore {
  readonly votes: Vote[] = [];
  readonly lastClaim = new Map<string, number>();
  /** The mails written: one per stack, as usp_AdminVoteMailSend. */
  readonly mails: Array<{ claimId: number; to: string; title: string; text: string; itemId: number; count: number; bound: true }> = [];
  readonly sent = new Map<number, { idPlayer: string; name: string }>();
  /** Set to make the next call fail (the database down). */
  failNext: string | null = null;

  constructor(private readonly characters: MemoryCharacter[], private readonly clock: () => number) {}

  private check(): void {
    if (this.failNext !== null) {
      const text = this.failNext;
      this.failNext = null;
      throw new Error(text);
    }
  }

  private key = (account: string): string => account.toLowerCase();

  private open(account: string): Vote | undefined {
    return this.votes.filter((v) => this.key(v.account) === this.key(account) && v.claimedAt === null).sort((a, b) => b.id - a.id)[0];
  }

  async state(account: string, newToken: string | null, opened: boolean): Promise<VoteRow> {
    this.check();
    const now = this.clock();
    const last = this.lastClaim.get(this.key(account)) ?? null;
    const next = last === null ? null : last + VOTE_COOLDOWN_HOURS * HOUR;
    let vote = this.open(account);
    if (vote === undefined && newToken !== null && (next === null || next <= now)) {
      if (this.votes.some((v) => v.token === newToken)) throw new Error('UQ_WEB_VOTE_token');
      vote = {
        id: this.votes.length + 1, account, token: newToken, createdAt: now, openedAt: null, verifiedAt: null, voterIp: null, pingbackId: null,
        failedAt: null, failReason: null, claimedAt: null, requestId: null, idPlayer: null, characterName: null, deliveredAt: null, deliveredName: null,
      };
      this.votes.push(vote);
    }
    if (opened && vote !== undefined && vote.verifiedAt === null) vote.openedAt = now;
    return {
      nowAt: iso(now), lastClaimAt: last === null ? null : iso(last), nextAt: next === null ? null : iso(next),
      waitSec: next !== null && next > now ? Math.floor((next - now) / 1000) : 0,
      vote: vote === undefined ? null : {
        id: vote.id, token: vote.token, openedAt: vote.openedAt === null ? null : iso(vote.openedAt),
        openedAgoSec: vote.openedAt === null ? null : Math.floor((now - vote.openedAt) / 1000),
        verifiedAt: vote.verifiedAt === null ? null : iso(vote.verifiedAt),
        failedAt: vote.failedAt === null ? null : iso(vote.failedAt), failReason: vote.failReason,
      },
    };
  }

  async pingback(token: string, counted: boolean, reason: string | null, ip: string | null, pingbackId: number | null): Promise<PingbackResult> {
    this.check();
    const vote = this.votes.find((v) => v.token === token);
    if (vote === undefined) return 0;
    if (vote.verifiedAt !== null) return 2;
    if (counted) {
      vote.verifiedAt = this.clock();
      vote.voterIp = ip;
      vote.pingbackId = pingbackId;
      return 1;
    }
    vote.failedAt = this.clock();
    vote.failReason = reason;
    return 3;
  }

  async claim(request: { account: string; requestId: string; idPlayer: string; characterName: string; address: string }): Promise<VoteClaim> {
    this.check();
    const now = this.clock();
    // a repeat is the same press within the hour (as usp_WebVoteClaim)
    const before = this.votes.find((v) => this.key(v.account) === this.key(request.account) && v.requestId === request.requestId && v.claimedAt !== null && v.claimedAt > now - HOUR);
    if (before !== undefined) {
      const next = before.claimedAt! + VOTE_COOLDOWN_HOURS * HOUR;
      return { ok: true, claimId: before.id, repeat: true, nextAt: iso(next), waitSec: Math.max(0, Math.floor((next - now) / 1000)) };
    }
    const last = this.lastClaim.get(this.key(request.account)) ?? null;
    const next = last === null ? null : last + VOTE_COOLDOWN_HOURS * HOUR;
    if (next !== null && next > now) return { ok: false, refused: 'cooldown', nextAt: iso(next), waitSec: Math.floor((next - now) / 1000) };
    const vote = this.open(request.account);
    if (vote === undefined || vote.verifiedAt === null) return { ok: false, refused: 'not_verified', nextAt: next === null ? null : iso(next), waitSec: 0 };
    vote.claimedAt = now;
    vote.requestId = request.requestId;
    vote.idPlayer = request.idPlayer;
    vote.characterName = request.characterName;
    this.lastClaim.set(this.key(request.account), now);
    const after = now + VOTE_COOLDOWN_HOURS * HOUR;
    return { ok: true, claimId: vote.id, repeat: false, nextAt: iso(after), waitSec: Math.floor((after - now) / 1000) };
  }

  async character(account: string, idPlayer: string): Promise<string | undefined> {
    this.check();
    return this.characters.find((c) => this.key(c.account) === this.key(account) && c.idPlayer === idPlayer)?.name;
  }

  async pending(max: number, afterId: number): Promise<PendingClaim[]> {
    this.check();
    return this.votes.filter((v) => v.claimedAt !== null && v.deliveredAt === null && v.id > afterId).sort((a, b) => a.id - b.id).slice(0, max)
      .map((v) => ({ id: v.id, account: v.account, idPlayer: v.idPlayer! }));
  }

  async pendingOne(claimId: number): Promise<PendingClaim | undefined> {
    return (await this.pending(1, claimId - 1)).find((c) => c.id === claimId);
  }

  async markDelivered(claimId: number, idPlayer: string, characterName: string | null): Promise<boolean> {
    this.check();
    const vote = this.votes.find((v) => v.id === claimId && v.claimedAt !== null && v.deliveredAt === null);
    if (vote === undefined) return false;
    vote.deliveredAt = this.clock();
    vote.idPlayer = idPlayer;
    vote.deliveredName = characterName;
    return true;
  }

  /** usp_AdminVoteMailSend with the reward's seven stacks (the SQL store passes VOTE_REWARD). */
  async send(claim: PendingClaim, title: string, text: string, items: ReadonlyArray<{ itemId: number; count: number }> = VOTE_REWARD): Promise<VoteMailResult> {
    this.check();
    const before = this.sent.get(claim.id);
    if (before !== undefined) return { result: 2, idPlayer: before.idPlayer, characterName: before.name };
    const mine = this.characters.filter((c) => this.key(c.account) === this.key(claim.account));
    const to = mine.find((c) => c.idPlayer === claim.idPlayer) ?? mine[0];
    if (to === undefined) return { result: 0, idPlayer: null, characterName: null };
    for (const stack of items) this.mails.push({ claimId: claim.id, to: to.idPlayer, title, text, itemId: stack.itemId, count: stack.count, bound: true });
    this.sent.set(claim.id, { idPlayer: to.idPlayer, name: to.name });
    return { result: 1, idPlayer: to.idPlayer, characterName: to.name };
  }
}
