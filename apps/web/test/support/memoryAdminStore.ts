// An in-memory AdminStore for the tests and the demo server: it keeps rows in arrays, looks accounts up
// case-insensitively (as SQL Server's collation does), and records each call's name in `calls`.

import type {
  AccountRow, AccountShow, AdminStore, Authority, CharacterDetail, CharacterShow, CharacterRow, EventGmCharacter, LogEntry, LogFilter, LogResult, LogRow, Page, PendingSend,
} from '../../src/admin/adminStore';
import type { BigTrade, CharacterTrade, ItemLogLine, ItemTrade, SharedAddress } from '../../src/admin/trail';
import type { DayCount, Economy, ItemHolderRaw, LoginHistory, LoginStats } from '../../src/admin/insights';
import { worth } from '../../src/admin/insights';
import { localDay } from '../../src/admin/actions/fields';
import { EVENT_GM_MAX, EVENT_GM_TAG, eventGmRows } from '../../src/admin/eventGmLog';
import type { EventGmItem, EventGmLogRow, EventGmTradeRow } from '../../src/admin/eventGmLog';

/** A player's letter, or a VIP's: not staff. */
const PLAYER_LETTERS = 'FABCE';

export interface MemoryAccount extends AccountRow { passwordHash: string }
/** A character, and what it holds besides its penya (for the Event GM wipe, 2026-12-10). */
export interface MemoryCharacter extends CharacterDetail { bagItems?: string[]; bankItems?: string[]; bankPenya?: number; mailItems?: string[]; /** 2026-12-28: his Perins and Red Chips (bag, bank and pocket bags together). */ perins?: number; chips?: number }

/** SQL Server's order for these names (a case-insensitive collation). */
const byText = (a: string, b: string) => a.toLowerCase().localeCompare(b.toLowerCase());
export interface MemorySend extends PendingSend { idPlayer: string; billingNo: string | null; delivered: boolean }

/** A LOG_GAMEMASTER_TBL line (an Event GM's are tagged, the rest is GM chat), and a trade with what `from` gave. */
export interface MemoryGmLine { idPlayer: string; at: string; words: string }
export interface MemoryTrade { tradeId: number; at: string; from: string; toId: string; penya: number; items: EventGmItem[] }

export interface MemorySeed { accounts?: MemoryAccount[]; characters?: MemoryCharacter[]; sends?: MemorySend[]; gmLines?: MemoryGmLine[]; trades?: MemoryTrade[] }

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** `yyyymmdd` of the day `days` from `ms`, in local time (as SQL Server's GETDATE() is). */
export function dayText(ms: number, days = 0): string {
  const d = new Date(ms + days * 86_400_000);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
}

export function memoryAccount(account: string, extra: Partial<MemoryAccount> = {}): MemoryAccount {
  return { account, email: null, authority: 'F', blockTime: '20000101', created: '2026-11-01T00:00:00.000Z', passwordHash: 'x', ...extra };
}

export function memoryCharacter(idPlayer: string, name: string, account: string, extra: Partial<MemoryCharacter> = {}): MemoryCharacter {
  return {
    idPlayer, name, account, level: 15, job: 0, slot: 0, deleted: false, online: false, worldId: 1, gold: 1000,
    x: 6971, y: 100, z: 3336, created: '2026-11-01T00:00:00.000Z', playTimeSeconds: 3600, deletedAt: null, inGuild: false,
    authority: 'F', ...extra,
  };
}

export class MemoryAdminStore implements AdminStore {
  readonly accounts: MemoryAccount[];
  readonly characters: MemoryCharacter[];
  readonly sends: MemorySend[];
  readonly gmLines: MemoryGmLine[];
  readonly trades: MemoryTrade[];
  readonly log: LogRow[] = [];
  readonly calls: string[] = [];
  /** Methods that throw when called (a database error). */
  readonly failing = new Set<keyof AdminStore>();
  sqlDown = false;
  private nextSend = 1;

  constructor(seed: MemorySeed = {}, private readonly now: () => number = Date.now) {
    this.accounts = seed.accounts ?? [];
    this.characters = seed.characters ?? [];
    this.sends = seed.sends ?? [];
    this.gmLines = seed.gmLines ?? [];
    this.trades = seed.trades ?? [];
    this.nextSend = this.sends.reduce((max, s) => Math.max(max, s.no), 0) + 1;
  }

  private call(name: keyof AdminStore): void {
    this.calls.push(name);
    if (this.failing.has(name) || (this.sqlDown && name !== 'sqlAlive')) throw new Error(`${name}: database error`);
  }

  private account(name: string): MemoryAccount | undefined {
    return this.accounts.find((a) => same(a.account, name.trim()));
  }

  private character(idPlayer: string): MemoryCharacter | undefined {
    return this.characters.find((c) => c.idPlayer === idPlayer);
  }

  private static row(a: MemoryAccount): AccountRow {
    return { account: a.account, email: a.email, authority: a.authority, blockTime: a.blockTime, created: a.created };
  }

  private static characterRow(c: MemoryCharacter): CharacterRow {
    return {
      idPlayer: c.idPlayer, name: c.name, account: c.account, level: c.level, job: c.job, slot: c.slot, deleted: c.deleted,
      online: c.online, worldId: c.worldId, authority: c.authority,
    };
  }

  async logBegin(entry: LogEntry): Promise<number> {
    this.call('logBegin');
    const id = this.log.length + 1;
    this.log.push({
      id, at: new Date(this.now()).toISOString(), admin: entry.admin, address: entry.address, action: entry.action,
      account: entry.account ?? null, characterName: entry.characterName ?? null, result: 'started', before: entry.before, after: '',
    });
    return id;
  }

  async logEnd(id: number, result: LogResult, after: string): Promise<void> {
    this.call('logEnd');
    const row = this.log.find((r) => r.id === id);
    if (row !== undefined && row.result === 'started') Object.assign(row, { result, after });
  }

  async logRead(filter: LogFilter): Promise<LogRow[]> {
    this.call('logRead');
    return [...this.log].reverse().filter((r) => (filter.beforeId === undefined || r.id < filter.beforeId)
      && (filter.account === undefined || (r.account !== null && same(r.account, filter.account)))
      && (filter.characterName === undefined || (r.characterName !== null && same(r.characterName, filter.characterName)))
      && (filter.action === undefined || r.action === filter.action)
      && (filter.from === undefined || r.at >= filter.from) && (filter.to === undefined || r.at < filter.to)).slice(0, 50);
  }

  async recentLogins(): Promise<LogRow[]> {
    this.call('recentLogins');
    return [...this.log].reverse().filter((r) => r.action === 'login' || r.action === 'login_failed').slice(0, 10);
  }

  async searchAccounts(q: { account?: string; email?: string }): Promise<AccountRow[]> {
    this.call('searchAccounts');
    return this.accounts.filter((a) => (q.account === undefined || a.account.toLowerCase().startsWith(q.account.toLowerCase()))
      && (q.email === undefined || (a.email !== null && same(a.email, q.email)))).slice(0, 50).map(MemoryAdminStore.row);
  }

  async accountPage(q: { account?: string; email?: string; show?: AccountShow }, offset: number, count: number): Promise<Page<AccountRow>> {
    this.call('accountPage');
    const today = localDay(this.now());
    const all = this.accounts.filter((a) => (q.account === undefined || a.account.toLowerCase().startsWith(q.account.toLowerCase()))
      && (q.email === undefined || (a.email !== null && same(a.email, q.email)))
      && (q.show !== 'banned' || (a.blockTime !== null && a.blockTime >= today))
      && (q.show !== 'staff' || !PLAYER_LETTERS.includes(a.authority))
      && (q.show !== 'vip' || 'ABCE'.includes(a.authority))).sort((x, y) => byText(x.account, y.account));
    return { rows: all.slice(offset, offset + count).map(MemoryAdminStore.row), total: all.length };
  }

  async getAccount(account: string): Promise<AccountRow | undefined> {
    this.call('getAccount');
    const a = this.account(account);
    return a === undefined ? undefined : MemoryAdminStore.row(a);
  }

  async createAccount(account: string, passwordHash: string, email: string): Promise<number> {
    this.call('createAccount');
    if (this.account(account) !== undefined) return 0;
    this.accounts.push(memoryAccount(account, { passwordHash, email: email === '' ? null : email, blockTime: dayText(this.now(), -1), created: new Date(this.now()).toISOString() }));
    return 1;
  }

  async setPassword(account: string, passwordHash: string): Promise<boolean> {
    this.call('setPassword');
    const a = this.account(account);
    if (a !== undefined) a.passwordHash = passwordHash;
    return a !== undefined;
  }

  async setEmail(account: string, email: string): Promise<boolean> {
    this.call('setEmail');
    const a = this.account(account);
    if (a !== undefined) a.email = email;
    return a !== undefined;
  }

  async setLoginAuthority(account: string, authority: Authority): Promise<boolean> {
    this.call('setLoginAuthority');
    const a = this.account(account);
    if (a !== undefined) a.authority = authority;
    return a !== undefined;
  }

  async setCharacterAuthority(account: string, authority: Authority): Promise<number> {
    this.call('setCharacterAuthority');
    const mine = this.characters.filter((c) => same(c.account, account));
    for (const c of mine) c.authority = authority;
    return mine.length;
  }

  async wipeAccountItems(account: string): Promise<number> {
    this.call('wipeAccountItems');
    const mine = this.characters.filter((c) => same(c.account, account));
    for (const c of mine) {
      Object.assign(c, { gold: 0, bagItems: [], bankItems: [], bankPenya: 0, mailItems: [] });
      for (let i = this.sends.length - 1; i >= 0; i--) if (this.sends[i]!.idPlayer === c.idPlayer && !this.sends[i]!.delivered) this.sends.splice(i, 1);
    }
    return mine.length;
  }

  async setOneCharacterAuthority(idPlayer: string, authority: Authority): Promise<boolean> {
    this.call('setOneCharacterAuthority');
    const c = this.character(idPlayer);
    if (c !== undefined) c.authority = authority;
    return c !== undefined;
  }

  async setBlockTime(account: string, blockTime: string | null): Promise<boolean> {
    this.call('setBlockTime');
    const a = this.account(account);
    if (a !== undefined) a.blockTime = blockTime ?? dayText(this.now(), -1);
    return a !== undefined;
  }

  async searchCharacters(q: { name?: string; account?: string }): Promise<CharacterRow[]> {
    this.call('searchCharacters');
    return this.characters.filter((c) => (q.name === undefined || c.name.toLowerCase().startsWith(q.name.toLowerCase()))
      && (q.account === undefined || same(c.account, q.account))).slice(0, 50).map(MemoryAdminStore.characterRow);
  }

  async characterPage(q: { name?: string; account?: string; show?: CharacterShow }, offset: number, count: number): Promise<Page<CharacterRow>> {
    this.call('characterPage');
    const all = this.characters.filter((c) => (q.name === undefined || c.name.toLowerCase().startsWith(q.name.toLowerCase()))
      && (q.account === undefined || same(c.account, q.account))
      && (q.show !== 'online' || c.online) && (q.show !== 'deleted' || c.deleted)
      && (q.show !== 'staff' || !PLAYER_LETTERS.includes(c.authority)))
      .sort((x, y) => byText(x.name, y.name) || x.idPlayer.localeCompare(y.idPlayer));
    return { rows: all.slice(offset, offset + count).map(MemoryAdminStore.characterRow), total: all.length };
  }

  async getCharacter(idPlayer: string): Promise<CharacterDetail | undefined> {
    this.call('getCharacter');
    const c = this.character(idPlayer);
    return c === undefined ? undefined : { ...c };
  }

  async onlineCharacters(): Promise<CharacterRow[]> {
    this.call('onlineCharacters');
    return this.characters.filter((c) => c.online).map((c) => ({ ...MemoryAdminStore.characterRow(c), counted: c.counted !== false }));
  }

  async renameCharacter(idPlayer: string, name: string): Promise<'ok' | 'taken' | 'missing'> {
    this.call('renameCharacter');
    const c = this.character(idPlayer);
    if (c === undefined) return 'missing';
    if (this.characters.some((o) => o !== c && same(o.name, name))) return 'taken';
    c.name = name;
    return 'ok';
  }

  async setGold(idPlayer: string, gold: number): Promise<boolean> {
    this.call('setGold');
    const c = this.character(idPlayer);
    if (c !== undefined) c.gold = gold;
    return c !== undefined;
  }

  async moveCharacter(idPlayer: string, worldId: number, x: number, y: number, z: number): Promise<boolean> {
    this.call('moveCharacter');
    const c = this.character(idPlayer);
    if (c !== undefined) Object.assign(c, { worldId, x, y, z });
    return c !== undefined;
  }

  async deleteCharacter(idPlayer: string): Promise<'ok' | 'guild' | 'missing'> {
    this.call('deleteCharacter');
    const c = this.character(idPlayer);
    if (c === undefined || c.deleted) return 'missing';
    if (c.inGuild) return 'guild';
    c.deleted = true;
    c.deletedAt = `${dayText(this.now())}0000`;
    return 'ok';
  }

  async undeleteCharacter(idPlayer: string): Promise<'ok' | 'slot_taken' | 'name_taken' | 'too_old' | 'missing'> {
    this.call('undeleteCharacter');
    const c = this.character(idPlayer);
    if (c === undefined || !c.deleted) return 'missing';
    if (c.deletedAt === null || c.deletedAt.slice(0, 8) <= dayText(this.now(), -7)) return 'too_old';
    if (this.characters.some((o) => o !== c && !o.deleted && same(o.account, c.account) && o.slot === c.slot)) return 'slot_taken';
    if (this.characters.some((o) => o !== c && !o.deleted && same(o.name, c.name))) return 'name_taken';
    c.deleted = false;
    c.deletedAt = null;
    return 'ok';
  }

  async sendItem(idPlayer: string, item: string, count: number, upgrade: number, billingNo: string): Promise<number> {
    this.call('sendItem');
    const no = this.nextSend++;
    this.sends.push({
      no, idPlayer, item, count, upgrade, received: new Date(this.now()).toISOString(), byPanel: billingNo.startsWith('ADMIN'),
      billingNo, delivered: false,
    });
    return no;
  }

  async pendingSends(idPlayer: string): Promise<PendingSend[]> {
    this.call('pendingSends');
    return this.sends.filter((s) => s.idPlayer === idPlayer && !s.delivered)
      .map(({ no, item, count, upgrade, received, byPanel }) => ({ no, item, count, upgrade, received, byPanel }));
  }

  async pendingSendCount(): Promise<number> {
    this.call('pendingSendCount');
    return this.sends.filter((s) => !s.delivered).length;
  }

  async cancelSend(idPlayer: string, no: number): Promise<boolean> {
    this.call('cancelSend');
    const i = this.sends.findIndex((s) => s.idPlayer === idPlayer && s.no === no && !s.delivered && (s.billingNo ?? '').startsWith('ADMIN'));
    if (i < 0) return false;
    this.sends.splice(i, 1);
    return true;
  }

  async eventGmCharacters(): Promise<EventGmCharacter[]> {
    this.call('eventGmCharacters');
    return this.characters.filter((c) => c.authority === 'K').sort((x, y) => byText(x.name, y.name))
      .map(({ idPlayer, name, account }) => ({ idPlayer, name, account }));
  }

  async eventGmLog(idPlayer: string, from: Date, to: Date, tradesOnly = false): Promise<EventGmLogRow[]> {
    this.call('eventGmLog');
    const newest = <T extends { at: string }>(list: T[]) => list.filter((r) => new Date(r.at) >= from && new Date(r.at) < to)
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, EVENT_GM_MAX);
    const none = { itemId: null, count: 0, upgrade: 0, element: 0, elementLevel: 0, randomOpt: '0' };
    const tradeRows = newest(this.trades.filter((t) => t.from === idPlayer)).flatMap(({ items, from: _from, ...trade }): EventGmTradeRow[] => (
      items.length === 0 ? [{ ...trade, ...none }] : items.map((item) => ({ ...trade, ...item }))));
    return eventGmRows(tradesOnly ? [] : newest(this.gmLines.filter((l) => l.idPlayer === idPlayer && l.words.startsWith(EVENT_GM_TAG))), tradeRows, (id) => this.character(id)?.name);
  }

  // 2026-12-25: the Economy and Reports tabs, an account's history
  /** Day -> character -> penya, as usp_AdminGoldSnapshot keeps them. */
  readonly goldDays = new Map<string, Map<string, number>>();
  /** What itemHolders gives (the tests and the demo fill it). */
  holders: ItemHolderRaw[] = [];
  histories = new Map<string, LoginHistory>();
  stats: LoginStats = { days: [], hours: [] };
  newAccounts: DayCount[] = [];
  /** 2026-12-28: day -> character -> his Perins and Red Chips. A day without an entry was written before they were counted. */
  readonly currencyDays = new Map<string, Map<string, { perins: number; chips: number }>>();
  /** Perins and Red Chips in guild banks and the mail: in the totals only. */
  loosePerins = 0;
  looseChips = 0;
  private total(c: MemoryCharacter): number { return c.gold + (c.bankPenya ?? 0); }

  async goldSnapshot(): Promise<number> {
    this.call('goldSnapshot');
    const day = localDay(this.now());
    if (this.goldDays.has(day)) return 0;
    const kept = this.characters.filter((c) => !c.deleted && (this.total(c) >= 1_000_000 || (c.perins ?? 0) > 0 || (c.chips ?? 0) > 0));
    this.goldDays.set(day, new Map(kept.map((c) => [c.idPlayer, this.total(c)])));
    this.currencyDays.set(day, new Map(kept.map((c) => [c.idPlayer, { perins: c.perins ?? 0, chips: c.chips ?? 0 }])));
    return kept.length;
  }

  async economy(): Promise<Economy> {
    this.call('economy');
    const live = this.characters.filter((c) => !c.deleted);
    const today = localDay(this.now());
    const days = [...this.goldDays.keys()].sort();
    const comparedDay = days.filter((d) => d < today).pop() ?? days.pop() ?? null;
    const base = comparedDay === null ? undefined : this.goldDays.get(comparedDay);
    const who = (c: MemoryCharacter) => ({ idPlayer: c.idPlayer, name: c.name, account: c.account, level: c.level, authority: c.authority });
    // as usp_AdminEconomy: the Perins join the gains only when the compared day counted them
    const then = comparedDay === null ? undefined : this.currencyDays.get(comparedDay);
    const counted = then !== undefined;
    const perins = (c: MemoryCharacter) => c.perins ?? 0, chips = (c: MemoryCharacter) => c.chips ?? 0;
    const chipRow = (c: MemoryCharacter) => ({ ...who(c), now: chips(c), before: counted ? then.get(c.idPlayer)?.chips ?? 0 : null });
    return {
      bagGold: live.reduce((sum, c) => sum + c.gold, 0), bankGold: live.reduce((sum, c) => sum + (c.bankPenya ?? 0), 0), guildGold: 0,
      characters: live.length,
      perins: live.reduce((sum, c) => sum + perins(c), this.loosePerins), chips: live.reduce((sum, c) => sum + chips(c), this.looseChips),
      comparedDay, currenciesCompared: counted,
      richest: [...live].sort((a, b) => worth(this.total(b), perins(b)) - worth(this.total(a), perins(a))).slice(0, 20)
        .map((c) => ({ ...who(c), gold: c.gold, bank: c.bankPenya ?? 0, perins: perins(c), chips: chips(c) })),
      gains: base === undefined ? [] : live.map((c) => {
        const before = counted ? then.get(c.idPlayer)?.perins ?? 0 : 0;
        return { ...who(c), now: worth(this.total(c), counted ? perins(c) : 0), before: worth(base.get(c.idPlayer) ?? 0, before), perins: counted ? perins(c) : 0, perinsBefore: before };
      }).filter((g) => g.now >= 1_000_000 && g.now > g.before).sort((a, b) => (b.now - b.before) - (a.now - a.before)).slice(0, 20),
      chipHolders: live.filter((c) => chips(c) > 0).sort((a, b) => chips(b) - chips(a)).slice(0, 20).map(chipRow),
      chipGains: !counted ? [] : live.map(chipRow).filter((g) => g.now > (g.before ?? 0)).sort((a, b) => (b.now - (b.before ?? 0)) - (a.now - (a.before ?? 0))).slice(0, 20),
    };
  }

  async itemHolders(itemId: number): Promise<ItemHolderRaw[]> {
    this.call('itemHolders');
    return this.holders.filter((h) => h.items === null ? h.num > 0 : h.items.includes(`,${itemId},`));
  }

  async loginHistory(account: string): Promise<LoginHistory> {
    this.call('loginHistory');
    return this.histories.get(account.toLowerCase()) ?? { sessions: [], addresses: [], sameAddress: [] };
  }

  async loginStats(): Promise<LoginStats> { this.call('loginStats'); return this.stats; }
  async newAccountsByDay(): Promise<DayCount[]> { this.call('newAccountsByDay'); return this.newAccounts; }

  // 2026-12-25: the Trail and Watch tabs (the tests and the demo fill these)
  tradesOf = new Map<string, CharacterTrade[]>();
  itemTradeRows: (ItemTrade & { itemId: number })[] = [];
  itemLogLines: ItemLogLine[] = [];
  sharedAddresses: SharedAddress[] = [];
  bigTrades: BigTrade[] = [];
  async characterTrades(idPlayer: string): Promise<CharacterTrade[]> { this.call('characterTrades'); return this.tradesOf.get(idPlayer) ?? []; }
  async itemTrades(itemId: number): Promise<ItemTrade[]> { this.call('itemTrades'); return this.itemTradeRows.filter((t) => t.itemId === itemId); }
  async itemLog(q: { name?: string; itemId?: number }): Promise<ItemLogLine[]> {
    this.call('itemLog');
    return this.itemLogLines.filter((l) => (q.name !== undefined ? same(l.name, q.name) || same(l.other, q.name) : l.item === String(q.itemId)));
  }
  async watchAddresses(_hours: number, min: number): Promise<SharedAddress[]> { this.call('watchAddresses'); return this.sharedAddresses.filter((a) => a.accounts.length >= min); }
  async watchTrades(_hours: number, minGold: number, minChips: number): Promise<BigTrade[]> {
    this.call('watchTrades');
    return this.bigTrades.filter((t) => (minGold > 0 && worth(t.penya, t.perins) >= minGold) || (minChips > 0 && t.chips >= minChips));
  }

  async sqlAlive(): Promise<boolean> {
    this.call('sqlAlive');
    return !this.sqlDown;
  }
}
