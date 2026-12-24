// Invite Friends (2026-12-25): the invite stores in memory, doing what apps/web/sql/invite.sql's procedures do, for the
// tests. Each call is one step, as the procedures' transactions under the account's lock are; the clock is the test's.

import { INVITE_REWARD } from '../../src/invite/inviteRules';
import type { InviteKind } from '../../src/invite/inviteRules';
import type {
  InviteAdminStore, InviteClaim, InviteMailResult, InviteMailStore, InviteSiteStore, InviteState, InviteTopRow, PendingInvite,
} from '../../src/invite/inviteStore';

const HOUR = 3_600_000;

interface CodeRow { account: string; code: string; lastIp: string | null; lastBrowser: string | null }
interface JoinRow { newAccount: string; inviter: string; joinedAt: number; sameOrigin: boolean; reachedAt: number | null }
export interface MemoryInviteClaim {
  id: number; account: string; kind: InviteKind; slot: string; week: string | null; friend: string | null; requestId: string;
  idPlayer: string | null; address: string; claimedAt: number; deliveredAt: number | null; deliveredName: string | null;
}
interface Character { account: string; idPlayer: string; name: string; level: number }

export class MemoryInviteStore implements InviteSiteStore, InviteAdminStore, InviteMailStore {
  readonly codes: CodeRow[] = [];
  readonly joins: JoinRow[] = [];
  readonly claims: MemoryInviteClaim[] = [];
  readonly characters: Character[] = [];
  /** The mails written, as usp_AdminInviteMailSend writes them (always bound). */
  readonly sentMails: Array<{ claimId: number; idPlayer: string; itemId: number; count: number; title: string; text: string }> = [];
  private readonly sent = new Map<number, { idPlayer: string; name: string }>();
  /** Every call's name, in order (a test checks the store was not touched). */
  readonly calls: string[] = [];
  /** Set to make the next call fail (the database down). */
  failNext: string | null = null;

  constructor(private readonly clock: () => number) {}

  addCharacter(account: string, idPlayer: string, name: string, level: number): void {
    this.characters.push({ account, idPlayer, name, level });
  }

  private step(name: string): void {
    this.calls.push(name);
    if (this.failNext !== null) {
      const text = this.failNext;
      this.failNext = null;
      throw new Error(text);
    }
  }

  private same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  private perWeek = (n: number): number => (!Number.isInteger(n) || n < 0 || n > 5 ? 5 : n);
  private has = (account: string, slot: string): boolean => this.claims.some((c) => this.same(c.account, account) && c.slot === slot);
  private friendsOf = (account: string): JoinRow[] => this.joins.filter((j) => this.same(j.inviter, account) && !j.sameOrigin);
  private unpaid(account: string): JoinRow[] {
    return this.friendsOf(account).filter((j) => j.reachedAt !== null && !this.has(account, `F${j.newAccount}`))
      .sort((a, b) => a.reachedAt! - b.reachedAt! || a.newAccount.localeCompare(b.newAccount));
  }

  private paid = (account: string, week: string): number =>
    this.claims.filter((c) => this.same(c.account, account) && c.kind === 'F' && c.week === week).length;

  async state(q: { account: string; newCode: string; address: string; browser: string; week: string; perWeek: number }): Promise<InviteState | 'code_taken'> {
    this.step('state');
    let row = this.codes.find((c) => this.same(c.account, q.account));
    if (row === undefined) {
      if (this.codes.some((c) => c.code === q.newCode)) return 'code_taken';
      row = { account: q.account, code: q.newCode, lastIp: q.address, lastBrowser: q.browser === '' ? null : q.browser };
      this.codes.push(row);
    } else {
      row.lastIp = q.address;
      if (q.browser !== '') row.lastBrowser = q.browser;
    }
    const friends = this.friendsOf(q.account);
    const paidThisWeek = this.paid(q.account, q.week);
    const left = Math.max(0, this.perWeek(q.perWeek) - paidThisWeek);
    const joined = this.joins.find((j) => this.same(j.newAccount, q.account) && !j.sameOrigin);
    return {
      code: row.code, shareClaimed: this.has(q.account, `S${q.week}`),
      welcome: joined === undefined ? 'none' : this.has(q.account, 'W') ? 'claimed' : 'open',
      invited: friends.length, reached: friends.filter((j) => j.reachedAt !== null).length, paidThisWeek,
      claimable: Math.min(this.unpaid(q.account).length, left),
    };
  }

  async waiting(account: string, max: number, skip = 0): Promise<string[]> {
    this.step('waiting');
    return this.friendsOf(account).filter((j) => j.reachedAt === null)
      .sort((a, b) => a.joinedAt - b.joinedAt || a.newAccount.localeCompare(b.newAccount)).slice(skip, skip + max).map((j) => j.newAccount);
  }

  async level(account: string): Promise<number | null> {
    this.step('level');
    const levels = this.characters.filter((c) => this.same(c.account, account)).map((c) => c.level);
    return levels.length === 0 ? null : Math.max(...levels);
  }

  async reached(inviter: string, friend: string): Promise<void> {
    this.step('reached');
    const join = this.joins.find((j) => this.same(j.newAccount, friend) && this.same(j.inviter, inviter) && !j.sameOrigin);
    if (join !== undefined && join.reachedAt === null) join.reachedAt = this.clock();
  }

  async join(q: { newAccount: string; code: string; address: string; browser: string }): Promise<0 | 1 | 2> {
    this.step('join');
    const inviter = this.codes.find((c) => c.code === q.code);
    if (inviter === undefined || this.same(inviter.account, q.newAccount)) return 0;
    if (this.joins.some((j) => this.same(j.newAccount, q.newAccount))) return 0;
    const sameOrigin = (q.address !== '' && q.address !== 'unknown' && q.address === inviter.lastIp) || (q.browser !== '' && q.browser === inviter.lastBrowser);
    this.joins.push({ newAccount: q.newAccount, inviter: inviter.account, joinedAt: this.clock() + this.joins.length, sameOrigin, reachedAt: null });
    return sameOrigin ? 2 : 1;
  }

  async claim(q: { account: string; kind: InviteKind; requestId: string; idPlayer: string | null; address: string; week: string; perWeek: number }): Promise<InviteClaim> {
    this.step('claim');
    const now = this.clock();
    const before = this.claims.find((c) => this.same(c.account, q.account) && c.requestId === q.requestId && c.claimedAt > now - HOUR);
    if (before !== undefined) return { ok: true, claimId: before.id, repeat: true };
    let slot: string | undefined;
    let friend: string | null = null;
    if (q.kind === 'S') {
      if (!this.has(q.account, `S${q.week}`)) slot = `S${q.week}`;
    } else if (q.kind === 'W') {
      if (this.joins.some((j) => this.same(j.newAccount, q.account) && !j.sameOrigin) && !this.has(q.account, 'W')) slot = 'W';
    } else {
      const next = this.unpaid(q.account)[0];
      if (next !== undefined) {
        if (this.paid(q.account, q.week) >= this.perWeek(q.perWeek)) return { ok: false, refused: 'limit' };
        friend = next.newAccount;
        slot = `F${friend}`;
      }
    }
    if (slot === undefined) return { ok: false, refused: 'nothing' };
    const claim: MemoryInviteClaim = {
      id: this.claims.length + 1, account: q.account, kind: q.kind, slot, week: q.kind === 'W' ? null : q.week, friend,
      requestId: q.requestId, idPlayer: q.idPlayer, address: q.address, claimedAt: now, deliveredAt: null, deliveredName: null,
    };
    this.claims.push(claim);
    return { ok: true, claimId: claim.id, repeat: false };
  }

  async character(account: string, idPlayer: string): Promise<string | undefined> {
    this.step('character');
    return this.characters.find((c) => this.same(c.account, account) && c.idPlayer === idPlayer)?.name;
  }

  private pendingRow = (c: MemoryInviteClaim): PendingInvite => ({ id: c.id, account: c.account, kind: c.kind, idPlayer: c.idPlayer });

  async pending(max: number, afterId: number): Promise<PendingInvite[]> {
    this.step('pending');
    return this.claims.filter((c) => c.deliveredAt === null && c.id > afterId).slice(0, max).map(this.pendingRow);
  }

  async pendingOne(claimId: number): Promise<PendingInvite | undefined> {
    this.step('pendingOne');
    const claim = this.claims.find((c) => c.id === claimId && c.deliveredAt === null);
    return claim === undefined ? undefined : this.pendingRow(claim);
  }

  async markDelivered(claimId: number, idPlayer: string, characterName: string | null): Promise<boolean> {
    this.step('markDelivered');
    const claim = this.claims.find((c) => c.id === claimId && c.deliveredAt === null);
    if (claim === undefined) return false;
    claim.deliveredAt = this.clock();
    claim.idPlayer = idPlayer;
    claim.deliveredName = characterName;
    return true;
  }

  async top(max: number): Promise<InviteTopRow[]> {
    this.step('top');
    const inviters = [...new Set(this.joins.map((j) => j.inviter))];
    return inviters.map((inviter): InviteTopRow => {
      const all = this.joins.filter((j) => j.inviter === inviter);
      return {
        inviter, friends: all.filter((j) => !j.sameOrigin).length, sameOrigin: all.filter((j) => j.sameOrigin).length,
        reached: all.filter((j) => !j.sameOrigin && j.reachedAt !== null).length,
        paid: this.claims.filter((c) => this.same(c.account, inviter) && c.kind === 'F').length,
      };
    }).sort((a, b) => b.friends - a.friends || b.sameOrigin - a.sameOrigin || a.inviter.localeCompare(b.inviter)).slice(0, max);
  }

  async send(claim: PendingInvite, title: string, text: string): Promise<InviteMailResult> {
    this.step('send');
    const before = this.sent.get(claim.id);
    if (before !== undefined) return { result: 2, idPlayer: before.idPlayer, characterName: before.name };
    const own = this.characters.filter((c) => this.same(c.account, claim.account));
    const to = own.find((c) => c.idPlayer === claim.idPlayer) ?? own[0];
    if (to === undefined) return { result: 0, idPlayer: null, characterName: null };
    const reward = INVITE_REWARD[claim.kind];
    this.sentMails.push({ claimId: claim.id, idPlayer: to.idPlayer, itemId: reward.itemId, count: reward.count, title, text });
    this.sent.set(claim.id, { idPlayer: to.idPlayer, name: to.name });
    return { result: 1, idPlayer: to.idPlayer, characterName: to.name };
  }
}
