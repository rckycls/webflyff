// VIP Drops (custom, owner 2026-12-23; docs/superpowers/specs/2026-12-23-vip-drops-design.md): what they ask of the
// database (apps/web/sql/vipdrops.sql), and the rolls. Each live VIP has their own times and their own random item (the
// owner: "Different item per VIP"). The site's login reads the window and claims; the panel's login rolls, sends and
// writes the mails. The tests use test/support/memoryDropStore.ts.

/** A random drop can be claimed this long; one a GM sent, this long. */
export const RANDOM_KEEP_HOURS = 24;
export const SENT_KEEP_HOURS = 7 * 24;
/** The most items on the random list, and the most random drops a day. */
export const MAX_POOL = 200;
export const MAX_PER_DAY = 24;
export const MAX_COUNT = 9999;

/** 1 common, 2 uncommon, 3 rare. */
export type Rarity = 1 | 2 | 3;
/** The chance of each rarity, in percent; a rarity with no item on the list is left out and the others share its part. */
export const RARITY_CHANCE: Readonly<Record<Rarity, number>> = { 1: 70, 2: 25, 3: 5 };

export interface PoolItem { itemId: number; count: number; rarity: Rarity }
/** `rarity` 0: a GM sent it. */
export interface DropRow { id: number; itemId: number; count: number; rarity: 0 | Rarity; claimed: boolean; leftSec: number }
/** `nextSec`: to the account's next random drop (0: due now, null: no time yet). */
export interface DropState { vip: number; perDay: number; nextSec: number | null; drops: DropRow[]; pool: PoolItem[] }

export type DropClaim = { ok: true; repeat: boolean } | { ok: false; refused: 'gone' | 'no_vip' };

export interface DropSiteStore {
  state(account: string): Promise<DropState>;
  claim(request: { account: string; dropId: number; requestId: string; idPlayer: string; characterName: string; address: string }): Promise<DropClaim>;
  /** The character's name when `idPlayer` (7 digits) is the account's, on server 01, not deleted. */
  character(account: string, idPlayer: string): Promise<string | undefined>;
}

/** Whom a GM sends to: 0 every VIP, 1-4 that level, 9 one player. */
export type SendTarget = 0 | 1 | 2 | 3 | 4 | 9;
export interface DropSend {
  requestId: string; by: string; target: SendTarget; account: string | null; name: string | null; itemId: number; count: number;
}
export interface SendRow { target: SendTarget; name: string | null; itemId: number; count: number; sentTo: number; claimed: number; at: string }
/** `vips`: the live VIPs of level 1 to 4. */
export interface DropList { perDay: number; vips: [number, number, number, number]; pool: PoolItem[]; sends: SendRow[] }

export interface PendingDrop { id: number; account: string; idPlayer: string; itemId: number; count: number }

export interface DropAdminStore {
  /** The account's own letter, or undefined when there is no such account. */
  letter(account: string): Promise<string | undefined>;
  /** A character by its name or its id: its account, its name as written, its own letter. */
  findCharacter(by: { name: string } | { idPlayer: string }): Promise<{ account: string; name: string; letter: string } | undefined>;
  list(): Promise<DropList>;
  setPerDay(perDay: number): Promise<void>;
  /** False when the list is full. */
  savePool(item: PoolItem, by: string): Promise<boolean>;
  removePool(itemId: number): Promise<void>;
  /** How many VIPs got it; 0: nobody it is for has VIP, and nothing was kept. The same request id again sends nothing. */
  send(send: DropSend): Promise<number>;
  /** The live VIPs whose drop is due (`turn`), or who have no time yet (turn -1). */
  due(max: number): Promise<{ perDay: number; pool: PoolItem[]; accounts: Array<{ account: string; turn: number }> }>;
  /** The next time, and the drop due now (`item` null: only the time). False when another job was first. */
  give(account: string, turn: number, nextSec: number, item: PoolItem | null): Promise<boolean>;
  pending(max: number, afterId: number, dropId?: number): Promise<PendingDrop[]>;
  markDelivered(dropId: number, idPlayer: string, characterName: string | null): Promise<void>;
  /** The mail, once: 1 sent, 2 sent before, 0 the account has no character. */
  mail(drop: PendingDrop, title: string, text: string): Promise<{ result: 0 | 1 | 2; idPlayer: string | null; characterName: string | null }>;
}

/** One roll: the rarity by its chance, then any item of it. `random` gives 0 up to 1. */
export function pickDrop(pool: readonly PoolItem[], random: () => number): PoolItem | null {
  const rarities = ([1, 2, 3] as const).filter((rarity) => pool.some((item) => item.rarity === rarity));
  if (rarities.length === 0) return null;
  let roll = random() * rarities.reduce((sum, rarity) => sum + RARITY_CHANCE[rarity], 0);
  const rarity = rarities.find((each) => (roll -= RARITY_CHANCE[each]) < 0) ?? rarities[rarities.length - 1]!;
  const items = pool.filter((item) => item.rarity === rarity);
  return items[Math.min(items.length - 1, Math.floor(random() * items.length))]!;
}

/** Seconds to a VIP's next drop: half to one and a half of an even share of the day, so about `perDay` a day. */
export function nextDropSec(perDay: number, random: () => number): number {
  return Math.round((86_400 / Math.max(1, perDay)) * (0.5 + random()));
}

/** Seconds to a new VIP's first drop: 5 minutes to an hour. */
export const firstDropSec = (random: () => number): number => Math.round(300 + random() * 3_300);
