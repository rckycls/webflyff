// VIP Drops (2026-12-23): the drop stores in memory, doing what apps/web/sql/vipdrops.sql's procedures do, for the tests.
// Each call is one step, as the procedures' transactions are; the clock is the test's.

import { MAX_POOL, RANDOM_KEEP_HOURS, SENT_KEEP_HOURS } from '../../src/vipdrops/dropStore';
import type { DropAdminStore, DropClaim, DropList, DropSend, DropSiteStore, DropState, PendingDrop, PoolItem, SendRow } from '../../src/vipdrops/dropStore';

const HOUR = 3_600_000;

interface Drop {
  id: number; account: string; itemId: number; count: number; rarity: 0 | 1 | 2 | 3; sendId: number | null; expiresAt: number;
  claimedAt: number | null; requestId: string | null; idPlayer: string | null; deliveredAt: number | null;
}
export interface DropCharacter { account: string; idPlayer: string; name: string; letter: string }

export class MemoryDropStore implements DropSiteStore, DropAdminStore {
  perDay = 3;
  pool: PoolItem[] = [];
  readonly letters = new Map<string, string>();
  readonly vips = new Map<string, { level: number; endsAt: number }>();
  readonly next = new Map<string, { at: number; turn: number }>();
  readonly drops: Drop[] = [];
  readonly sends: Array<SendRow & { id: number; requestId: string }> = [];
  readonly mails: Array<{ dropId: number; to: string; title: string; itemId: number; count: number }> = [];
  /** Set to make every call fail (the database down). */
  down: string | null = null;

  constructor(readonly characters: DropCharacter[], private readonly clock: () => number) {}

  private check(): void {
    if (this.down !== null) throw new Error(this.down);
  }

  private live(account: string): number {
    const vip = this.vips.get(account);
    return vip !== undefined && vip.endsAt > this.clock() ? vip.level : 0;
  }

  async state(account: string): Promise<DropState> {
    this.check();
    const now = this.clock();
    const mine = this.drops.filter((d) => d.account === account && (d.claimedAt === null ? d.expiresAt > now : d.claimedAt > now - 24 * HOUR))
      .sort((a, b) => Number(a.claimedAt !== null) - Number(b.claimedAt !== null) || (a.claimedAt === null ? a.expiresAt - b.expiresAt : 0) || b.id - a.id);
    return {
      vip: this.live(account), perDay: this.perDay, pool: [...this.pool],
      nextSec: this.next.has(account) ? Math.max(0, Math.floor((this.next.get(account)!.at - now) / 1000)) : null,
      drops: mine.map((d) => ({
        id: d.id, itemId: d.itemId, count: d.count, rarity: d.rarity, claimed: d.claimedAt !== null, leftSec: Math.max(0, Math.floor((d.expiresAt - now) / 1000)),
      })),
    };
  }

  async claim(request: { account: string; dropId: number; requestId: string; idPlayer: string }): Promise<DropClaim> {
    this.check();
    const drop = this.drops.find((d) => d.id === request.dropId && d.account === request.account);
    if (drop === undefined) return { ok: false, refused: 'gone' };
    if (drop.claimedAt !== null && drop.requestId === request.requestId) return { ok: true, repeat: true };
    if (drop.claimedAt !== null || drop.expiresAt <= this.clock()) return { ok: false, refused: 'gone' };
    if (this.live(request.account) === 0) return { ok: false, refused: 'no_vip' };
    drop.claimedAt = this.clock();
    drop.requestId = request.requestId;
    drop.idPlayer = request.idPlayer;
    return { ok: true, repeat: false };
  }

  async character(account: string, idPlayer: string): Promise<string | undefined> {
    this.check();
    return this.characters.find((c) => c.account === account && c.idPlayer === idPlayer)?.name;
  }

  async letter(account: string): Promise<string | undefined> {
    this.check();
    return this.letters.get(account);
  }

  async findCharacter(by: { name: string } | { idPlayer: string }): Promise<{ account: string; name: string; letter: string } | undefined> {
    this.check();
    return this.characters.find((c) => ('name' in by ? c.name.toLowerCase() === by.name.toLowerCase() : c.idPlayer === by.idPlayer));
  }

  async list(): Promise<DropList> {
    this.check();
    const of = (level: number): number => [...this.vips.keys()].filter((account) => this.live(account) === level).length;
    return {
      perDay: this.perDay, vips: [of(1), of(2), of(3), of(4)], pool: [...this.pool],
      sends: this.sends.map(({ id, requestId: _, ...send }) => ({ ...send, claimed: this.drops.filter((d) => d.sendId === id && d.claimedAt !== null).length })).reverse(),
    };
  }

  async setPerDay(perDay: number): Promise<void> {
    this.check();
    this.perDay = perDay;
  }

  async savePool(item: PoolItem): Promise<boolean> {
    this.check();
    const at = this.pool.findIndex((p) => p.itemId === item.itemId);
    if (at < 0 && this.pool.length >= MAX_POOL) return false;
    if (at < 0) this.pool.push(item);
    else this.pool[at] = item;
    return true;
  }

  async removePool(itemId: number): Promise<void> {
    this.check();
    this.pool = this.pool.filter((p) => p.itemId !== itemId);
  }

  private add(account: string, itemId: number, count: number, rarity: 0 | 1 | 2 | 3, sendId: number | null, hours: number): void {
    this.drops.push({
      id: this.drops.length + 1, account, itemId, count, rarity, sendId, expiresAt: this.clock() + hours * HOUR,
      claimedAt: null, requestId: null, idPlayer: null, deliveredAt: null,
    });
  }

  async send(send: DropSend): Promise<number> {
    this.check();
    const before = this.sends.find((s) => s.requestId === send.requestId);
    if (before !== undefined) return before.sentTo;
    const to = [...this.vips.keys()].filter((account) => this.live(account) > 0
      && (send.target === 0 || (send.target === 9 ? account === send.account : this.live(account) === send.target)));
    if (to.length === 0) return 0;
    const id = this.sends.length + 1;
    for (const account of to) this.add(account, send.itemId, send.count, 0, id, SENT_KEEP_HOURS);
    this.sends.push({
      id, requestId: send.requestId, target: send.target, name: send.name, itemId: send.itemId, count: send.count, sentTo: to.length, claimed: 0,
      at: new Date(this.clock()).toISOString(),
    });
    return to.length;
  }

  async due(max: number): Promise<{ perDay: number; pool: PoolItem[]; accounts: Array<{ account: string; turn: number }> }> {
    this.check();
    if (this.perDay === 0 || this.pool.length === 0) {
      this.next.clear();
      return { perDay: this.perDay, pool: [...this.pool], accounts: [] };
    }
    const accounts = [...this.vips.keys()].filter((account) => this.live(account) > 0 && (this.next.get(account)?.at ?? 0) <= this.clock())
      .slice(0, max).map((account) => ({ account, turn: this.next.get(account)?.turn ?? -1 }));
    return { perDay: this.perDay, pool: [...this.pool], accounts };
  }

  async give(account: string, turn: number, nextSec: number, item: PoolItem | null): Promise<boolean> {
    this.check();
    if ((this.next.get(account)?.turn ?? -1) !== turn) return false;
    this.next.set(account, { at: this.clock() + nextSec * 1000, turn: turn + 1 });
    if (item !== null) this.add(account, item.itemId, item.count, item.rarity, null, RANDOM_KEEP_HOURS);
    return true;
  }

  async pending(max: number, afterId: number, dropId?: number): Promise<PendingDrop[]> {
    this.check();
    return this.drops.filter((d) => d.claimedAt !== null && d.deliveredAt === null && d.id > afterId && (dropId === undefined || d.id === dropId))
      .slice(0, max).map((d) => ({ id: d.id, account: d.account, idPlayer: d.idPlayer!, itemId: d.itemId, count: d.count }));
  }

  async markDelivered(dropId: number): Promise<void> {
    this.check();
    this.drops.find((d) => d.id === dropId)!.deliveredAt = this.clock();
  }

  async mail(drop: PendingDrop, title: string): Promise<{ result: 0 | 1 | 2; idPlayer: string | null; characterName: string | null }> {
    this.check();
    const before = this.mails.find((m) => m.dropId === drop.id);
    if (before !== undefined) return { result: 2, idPlayer: before.to, characterName: null };
    const mine = this.characters.filter((c) => c.account === drop.account);
    const to = mine.find((c) => c.idPlayer === drop.idPlayer) ?? mine[0];
    if (to === undefined) return { result: 0, idPlayer: null, characterName: null };
    this.mails.push({ dropId: drop.id, to: to.idPlayer, title, itemId: drop.itemId, count: drop.count });
    return { result: 1, idPlayer: to.idPlayer, characterName: to.name };
  }
}
