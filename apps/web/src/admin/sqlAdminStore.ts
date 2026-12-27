// The admin panel's SQL Server store (admin panel spec §5.4): a pool each for ACCOUNT_DBF, CHARACTER_01_DBF and LOGGING_01_DBF, logged in as
// `flyffweb_admin`, which may run the usp_Admin* procedures (apps/web/sql/admin-login.sql) and usp_CreateNewAccount,
// and nothing else. Typed parameters only. Checked by the owner's run in the VM, as sqlAccountStore is.

import sql from 'mssql';
import type { WebConfig } from '../config';
import { firstValue, lazyPool } from '../sqlAccountStore';
import type { AdminConfig } from './config';
import type {
  AccountRow, AdminStore, CharacterDetail, CharacterRow, LogFilter, LogRow, Page, PendingSend,
} from './adminStore';
import { eventGmRows } from './eventGmLog';
import type { ChipRow, GainRow, HolderPlace, RichRow } from './insights';
import type { CharacterTrade, ItemLogLine, SharedAddress } from './trail';
import type { EventGmTradeRow } from './eventGmLog';

type Row = Record<string, unknown>;

const iso = (value: unknown): string => (value instanceof Date ? value.toISOString() : String(value ?? ''));
const isoOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : iso(value));
const textOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value).trim());
const num = (value: unknown): number => Number(value ?? 0);
/** char(n) columns come back padded with spaces. */
const trimmed = (value: unknown): string => String(value ?? '').trim();

function rows(result: sql.IProcedureResult<Row>): Row[] {
  return (result.recordsets[0] ?? result.recordset ?? []) as Row[];
}

function logRow(r: Row): LogRow {
  return {
    id: num(r.id), at: iso(r.at), admin: trimmed(r.admin), address: trimmed(r.address), action: trimmed(r.action),
    account: textOrNull(r.account), characterName: textOrNull(r.characterName),
    result: trimmed(r.result) as LogRow['result'], before: String(r.before ?? ''), after: String(r.after ?? ''),
  };
}

function accountRow(r: Row): AccountRow {
  return {
    account: trimmed(r.account), email: textOrNull(r.email), authority: trimmed(r.authority),
    blockTime: textOrNull(r.blockTime), created: iso(r.created),
  };
}

function characterRow(r: Row): CharacterRow {
  return {
    idPlayer: trimmed(r.idPlayer), name: trimmed(r.name), account: trimmed(r.account), level: num(r.level), job: num(r.job),
    slot: num(r.slot), deleted: r.deleted === true || r.deleted === 1, online: r.online === true || r.online === 1,
    worldId: num(r.worldId), authority: trimmed(r.authority),
    ...(r.counted === undefined ? {} : { counted: r.counted === true || r.counted === 1 }),
  };
}

/** A page procedure's rows and its `@total` OUTPUT. */
function page<T>(result: sql.IProcedureResult<Row>, map: (r: Row) => T): Page<T> {
  return { rows: rows(result).map(map), total: num((result.output as Record<string, unknown> | undefined)?.total) };
}

function characterDetail(r: Row): CharacterDetail {
  return {
    ...characterRow(r), gold: num(r.gold), x: num(r.x), y: num(r.y), z: num(r.z), created: isoOrNull(r.created),
    playTimeSeconds: num(r.playTimeSeconds), deletedAt: textOrNull(r.deletedAt), inGuild: r.inGuild === true || r.inGuild === 1,
  };
}

function pendingSend(r: Row): PendingSend {
  return {
    no: num(r.no), item: trimmed(r.item), count: num(r.count), upgrade: num(r.upgrade), received: iso(r.received),
    byPanel: r.byPanel === true || r.byPanel === 1,
  };
}

function eventGmTradeRow(r: Row): EventGmTradeRow {
  return {
    tradeId: num(r.tradeId), at: iso(r.at), toId: trimmed(r.toId), penya: num(r.penya),
    itemId: r.itemId === null || r.itemId === undefined ? null : num(r.itemId), count: num(r.count), upgrade: num(r.upgrade),
    element: num(r.element), elementLevel: num(r.elementLevel), randomOpt: trimmed(r.randomOpt ?? '0'),
  };
}

export function sqlAdminStore(settings: WebConfig['sql'], login: AdminConfig['sql']): AdminStore & { close(): Promise<void> } {
  const as = { ...settings, user: login.user, password: login.password };
  const accounts = lazyPool(as, settings.accountDatabase);
  const characters = lazyPool(as, settings.characterDatabase);
  const logs = lazyPool(as, settings.loggingDatabase);
  const onAccounts = async () => (await accounts.get()).request();
  const onCharacters = async () => (await characters.get()).request();
  const changed = (result: sql.IProcedureResult<Row>) => Number(firstValue(result)) > 0;
  const word = (result: sql.IProcedureResult<Row>) => String(firstValue(result) ?? '').trim();

  return {
    async logBegin(entry) {
      const result = await (await onAccounts())
        .input('admin', sql.VarChar(32), entry.admin.slice(0, 32))
        .input('address', sql.VarChar(45), entry.address.slice(0, 45))
        .input('action', sql.VarChar(32), entry.action)
        .input('account', sql.VarChar(32), entry.account ?? null)
        .input('characterName', sql.VarChar(32), entry.characterName ?? null)
        .input('before', sql.NVarChar(2000), entry.before)
        .execute('dbo.usp_AdminLogBegin');
      const id = Number(firstValue(result));
      if (!Number.isInteger(id) || id <= 0) throw new Error('usp_AdminLogBegin gave no id');
      return id;
    },
    async logEnd(id, result, after) {
      await (await onAccounts())
        .input('id', sql.Int, id).input('result', sql.VarChar(8), result).input('after', sql.NVarChar(2000), after)
        .execute('dbo.usp_AdminLogEnd');
    },
    async logRead(filter: LogFilter) {
      const request = (await onAccounts())
        .input('beforeId', sql.Int, filter.beforeId ?? null)
        .input('account', sql.VarChar(32), filter.account ?? null)
        .input('characterName', sql.VarChar(32), filter.characterName ?? null)
        .input('action', sql.VarChar(32), filter.action ?? null);
      // 2026-12-25: the new parameters go only when set, so a database without the newer admin-login.sql still answers the rest
      if (filter.from !== undefined) request.input('from', sql.DateTime2, new Date(filter.from));
      if (filter.to !== undefined) request.input('to', sql.DateTime2, new Date(filter.to));
      const result = await request.execute('dbo.usp_AdminLogRead');
      return rows(result).map(logRow);
    },
    async recentLogins() {
      return rows(await (await onAccounts()).execute('dbo.usp_AdminRecentLogins')).map(logRow);
    },
    async searchAccounts(q) {
      const result = await (await onAccounts())
        .input('account', sql.VarChar(32), q.account ?? null).input('email', sql.VarChar(100), q.email ?? null)
        .execute('dbo.usp_AdminAccountSearch');
      return rows(result).map(accountRow);
    },
    async accountPage(q, offset, count) {
      const request = (await onAccounts())
        .input('offset', sql.Int, offset).input('count', sql.Int, count)
        .input('account', sql.VarChar(32), q.account ?? null).input('email', sql.VarChar(100), q.email ?? null)
        .output('total', sql.Int);
      if (q.show !== undefined) request.input('show', sql.VarChar(8), q.show);
      return page(await request.execute('dbo.usp_AdminAccountPage'), accountRow);
    },
    async getAccount(account) {
      const result = await (await onAccounts()).input('account', sql.VarChar(32), account).execute('dbo.usp_AdminAccountGet');
      const row = rows(result)[0];
      return row === undefined ? undefined : accountRow(row);
    },
    async createAccount(account, passwordHash, email) {
      const result = await (await onAccounts())
        .input('account', sql.VarChar(32), account)
        .input('pw', sql.VarChar(32), passwordHash)
        .input('cash', sql.Int, 0)
        .input('email', sql.VarChar(100), email)
        .execute('dbo.usp_CreateNewAccount');
      const made = Number(firstValue(result));
      return Number.isInteger(made) ? made : -1;
    },
    async setPassword(account, passwordHash) {
      return changed(await (await onAccounts())
        .input('account', sql.VarChar(32), account).input('pw', sql.VarChar(32), passwordHash)
        .execute('dbo.usp_AdminSetPassword'));
    },
    async setEmail(account, email) {
      return changed(await (await onAccounts())
        .input('account', sql.VarChar(32), account).input('email', sql.VarChar(100), email)
        .execute('dbo.usp_AdminSetEmail'));
    },
    async setLoginAuthority(account, authority) {
      return changed(await (await onAccounts())
        .input('account', sql.VarChar(32), account).input('authority', sql.Char(1), authority)
        .execute('dbo.usp_AdminSetLoginAuthority'));
    },
    async setCharacterAuthority(account, authority) {
      const result = await (await onCharacters())
        .input('account', sql.VarChar(32), account).input('authority', sql.Char(1), authority)
        .execute('dbo.usp_AdminSetCharacterAuthority');
      return Math.max(0, Number(firstValue(result)));
    },
    async wipeAccountItems(account) {
      const result = await (await onCharacters()).input('account', sql.VarChar(32), account).execute('dbo.usp_AdminWipeAccountItems');
      return Math.max(0, Number(firstValue(result)));
    },
    async setOneCharacterAuthority(idPlayer, authority) {
      return changed(await (await onCharacters())
        .input('idPlayer', sql.Char(7), idPlayer).input('authority', sql.Char(1), authority)
        .execute('dbo.usp_AdminCharacterAuthority'));
    },
    async setBlockTime(account, blockTime) {
      return changed(await (await onAccounts())
        .input('account', sql.VarChar(32), account).input('blockTime', sql.Char(8), blockTime)
        .execute('dbo.usp_AdminSetBlockTime'));
    },
    async searchCharacters(q) {
      const result = await (await onCharacters())
        .input('name', sql.VarChar(32), q.name ?? null).input('account', sql.VarChar(32), q.account ?? null)
        .execute('dbo.usp_AdminCharacterSearch');
      return rows(result).map(characterRow);
    },
    async characterPage(q, offset, count) {
      const request = (await onCharacters())
        .input('offset', sql.Int, offset).input('count', sql.Int, count)
        .input('name', sql.VarChar(32), q.name ?? null).input('account', sql.VarChar(32), q.account ?? null)
        .output('total', sql.Int);
      if (q.show !== undefined) request.input('show', sql.VarChar(8), q.show);
      return page(await request.execute('dbo.usp_AdminCharacterPage'), characterRow);
    },
    async getCharacter(idPlayer) {
      const result = await (await onCharacters()).input('idPlayer', sql.Char(7), idPlayer).execute('dbo.usp_AdminCharacterGet');
      const row = rows(result)[0];
      return row === undefined ? undefined : characterDetail(row);
    },
    async onlineCharacters() {
      return rows(await (await onCharacters()).execute('dbo.usp_AdminOnlineList')).map(characterRow);
    },
    async renameCharacter(idPlayer, name) {
      return word(await (await onCharacters())
        .input('idPlayer', sql.Char(7), idPlayer).input('name', sql.VarChar(32), name)
        .execute('dbo.usp_AdminCharacterRename')) as 'ok' | 'taken' | 'missing';
    },
    async setGold(idPlayer, gold) {
      return changed(await (await onCharacters())
        .input('idPlayer', sql.Char(7), idPlayer).input('gold', sql.Int, gold)
        .execute('dbo.usp_AdminCharacterSetGold'));
    },
    async moveCharacter(idPlayer, worldId, x, y, z) {
      return changed(await (await onCharacters())
        .input('idPlayer', sql.Char(7), idPlayer).input('worldId', sql.Int, worldId)
        .input('x', sql.Real, x).input('y', sql.Real, y).input('z', sql.Real, z)
        .execute('dbo.usp_AdminCharacterMove'));
    },
    async deleteCharacter(idPlayer) {
      return word(await (await onCharacters()).input('idPlayer', sql.Char(7), idPlayer)
        .execute('dbo.usp_AdminCharacterDelete')) as 'ok' | 'guild' | 'missing';
    },
    async undeleteCharacter(idPlayer) {
      return word(await (await onCharacters()).input('idPlayer', sql.Char(7), idPlayer)
        .execute('dbo.usp_AdminCharacterUndelete')) as 'ok' | 'slot_taken' | 'name_taken' | 'too_old' | 'missing';
    },
    async sendItem(idPlayer, item, count, upgrade, billingNo) {
      const result = await (await onCharacters())
        .input('idPlayer', sql.Char(7), idPlayer)
        .input('itemName', sql.VarChar(32), item)
        .input('count', sql.Int, count)
        .input('upgrade', sql.Int, upgrade)
        .input('billingNo', sql.Char(21), billingNo)
        .execute('dbo.usp_AdminItemSend');
      const no = Number(firstValue(result));
      if (!Number.isInteger(no) || no <= 0) throw new Error('usp_AdminItemSend made no row');
      return no;
    },
    async pendingSends(idPlayer) {
      const result = await (await onCharacters()).input('idPlayer', sql.Char(7), idPlayer).execute('dbo.usp_AdminItemSendList');
      return rows(result).map(pendingSend);
    },
    async pendingSendCount() {
      return Number(firstValue(await (await onCharacters()).execute('dbo.usp_AdminItemSendCount')) ?? 0);
    },
    async cancelSend(idPlayer, no) {
      return changed(await (await onCharacters())
        .input('idPlayer', sql.Char(7), idPlayer).input('no', sql.Int, no)
        .execute('dbo.usp_AdminItemSendCancel'));
    },
    async eventGmCharacters() {
      return rows(await (await onCharacters()).execute('dbo.usp_AdminEventGmCharacters'))
        .map((r) => ({ idPlayer: trimmed(r.idPlayer), name: trimmed(r.name), account: trimmed(r.account) }));
    },
    async eventGmLog(idPlayer, from, to, tradesOnly = false) {
      const result = await (await logs.get()).request()
        .input('idPlayer', sql.Char(7), idPlayer).input('from', sql.DateTime, from).input('to', sql.DateTime, to)
        .input('tradesOnly', sql.Bit, tradesOnly)
        .execute('dbo.usp_AdminEventGmLog');
      const sets = result.recordsets as unknown as Row[][];
      const [lines, trades] = tradesOnly ? [[], sets[0]!] : [sets[0]!, sets[1]!];
      const tradeRows = trades.map(eventGmTradeRow);
      const names = new Map<string, string>();
      for (const id of new Set(tradeRows.map((r) => r.toId))) {
        const found = await (await onCharacters()).input('idPlayer', sql.Char(7), id).execute('dbo.usp_AdminCharacterGet');
        const row = rows(found)[0];
        if (row !== undefined) names.set(id, trimmed(row.name));
      }
      return eventGmRows(lines.map((r) => ({ at: iso(r.at), words: String(r.words ?? '') })), tradeRows, (id) => names.get(id));
    },
    async goldSnapshot() {
      return Number(firstValue(await (await onCharacters()).execute('dbo.usp_AdminGoldSnapshot')) ?? 0);
    },
    async economy() {
      const sets = (await (await onCharacters()).execute('dbo.usp_AdminEconomy')).recordsets as unknown as Row[][];
      const t = sets[0]?.[0] ?? {};
      const who = (r: Row) => ({ idPlayer: trimmed(r.idPlayer), name: trimmed(r.name), account: trimmed(r.account), level: num(r.level), authority: trimmed(r.authority) });
      // 2026-12-28: Perins and Red Chips. A database whose admin-login.sql is older gives none of these: they read as 0.
      const chipRow = (r: Row): ChipRow => ({ ...who(r), now: num(r.now), before: r.before === null || r.before === undefined ? null : num(r.before) });
      return {
        bagGold: num(t.bagGold), bankGold: num(t.bankGold), guildGold: num(t.guildGold), characters: num(t.characters),
        perins: num(t.perins), chips: num(t.chips),
        comparedDay: textOrNull(t.comparedDay), currenciesCompared: t.currenciesCompared === true || t.currenciesCompared === 1,
        richest: (sets[1] ?? []).map((r): RichRow => ({ ...who(r), gold: num(r.gold), bank: num(r.bank), perins: num(r.perins), chips: num(r.chips) })),
        gains: (sets[2] ?? []).map((r): GainRow => ({ ...who(r), now: num(r.now), before: num(r.before), perins: num(r.perins), perinsBefore: num(r.perinsBefore) })),
        chipHolders: (sets[3] ?? []).map(chipRow),
        chipGains: (sets[4] ?? []).map(chipRow),
      };
    },
    async itemHolders(itemId) {
      const request = (await onCharacters()).input('itemId', sql.Int, itemId);
      return rows(await request.execute('dbo.usp_AdminItemHolders')).map((r) => ({
        place: trimmed(r.place) as HolderPlace, owner: trimmed(r.owner), name: trimmed(r.name), account: textOrNull(r.account),
        items: r.items === null || r.items === undefined ? null : String(r.items), num: num(r.num),
      }));
    },
    async loginHistory(account) {
      const sets = (await (await logs.get()).request().input('account', sql.VarChar(32), account)
        .execute('dbo.usp_AdminLoginHistory')).recordsets as unknown as Row[][];
      return {
        sessions: (sets[0] ?? []).map((r) => ({
          startTime: trimmed(r.startTime), endTime: trimmed(r.endTime), ip: trimmed(r.ip), idPlayer: trimmed(r.idPlayer), level: num(r.level), seconds: num(r.seconds),
        })),
        addresses: (sets[1] ?? []).map((r) => ({ ip: trimmed(r.ip), times: num(r.times), last: trimmed(r.last) })),
        sameAddress: (sets[2] ?? []).map((r) => ({ account: trimmed(r.account), ip: trimmed(r.ip), times: num(r.times), last: trimmed(r.last) })),
      };
    },
    async loginStats(days) {
      const sets = (await (await logs.get()).request().input('days', sql.Int, days)
        .execute('dbo.usp_AdminLoginStats')).recordsets as unknown as Row[][];
      return {
        days: (sets[0] ?? []).map((r) => ({ day: trimmed(r.day), accounts: num(r.accounts) })),
        hours: (sets[1] ?? []).map((r) => ({ hour: num(r.hour), sessions: num(r.sessions) })),
      };
    },
    async newAccountsByDay(days) {
      return rows(await (await onAccounts()).input('days', sql.Int, days).execute('dbo.usp_AdminNewAccountsByDay'))
        .map((r) => ({ day: trimmed(r.day), made: num(r.made) }));
    },
    async characterTrades(idPlayer) {
      const sets = (await (await logs.get()).request().input('idPlayer', sql.Char(7), idPlayer)
        .execute('dbo.usp_AdminCharacterTrades')).recordsets as unknown as Row[][];
      const trades = new Map<number, CharacterTrade>();
      for (const r of sets[0] ?? []) {
        const tradeId = num(r.tradeId);
        if (trades.has(tradeId)) continue; // a trade has two players: one row
        trades.set(tradeId, {
          tradeId, at: iso(r.at), ip: trimmed(r.ip), otherId: textOrNull(r.otherId), otherIp: trimmed(r.otherIp),
          gavePenya: num(r.gavePenya), gotPenya: num(r.gotPenya), gave: [], got: [],
        });
      }
      for (const r of sets[1] ?? []) {
        const trade = trades.get(num(r.tradeId));
        if (trade === undefined) continue;
        (trimmed(r.giverId) === idPlayer ? trade.gave : trade.got).push({ itemId: num(r.itemId), count: num(r.count), upgrade: num(r.upgrade) });
      }
      return [...trades.values()];
    },
    async itemTrades(itemId) {
      return rows(await (await logs.get()).request().input('itemId', sql.Int, itemId).execute('dbo.usp_AdminItemTrades')).map((r) => ({
        tradeId: num(r.tradeId), at: iso(r.at), giverId: trimmed(r.giverId), otherId: textOrNull(r.otherId), count: num(r.count),
        upgrade: num(r.upgrade), gotPenya: num(r.gotPenya),
      }));
    },
    async itemLog(q) {
      const request = (await logs.get()).request();
      if (q.name !== undefined) request.input('name', sql.VarChar(32), q.name);
      else request.input('itemId', sql.Int, q.itemId ?? 0);
      return rows(await request.execute('dbo.usp_AdminItemLog')).map((r): ItemLogLine => ({
        at: trimmed(r.at), state: trimmed(r.state), name: trimmed(r.name), other: trimmed(r.other), item: trimmed(r.item),
        count: num(r.count), upgrade: num(r.upgrade), gold: num(r.gold), goldAfter: num(r.goldAfter),
      }));
    },
    async watchAddresses(hours, min) {
      const found = new Map<string, SharedAddress>();
      const request = (await logs.get()).request().input('hours', sql.Int, hours).input('min', sql.Int, min);
      for (const r of rows(await request.execute('dbo.usp_AdminWatchAddresses'))) {
        const ip = trimmed(r.ip);
        const entry = found.get(ip) ?? { ip, accounts: [] };
        entry.accounts.push(trimmed(r.account));
        found.set(ip, entry);
      }
      return [...found.values()];
    },
    async watchTrades(hours, minGold, minChips) {
      const ask = async (withChips: boolean) => {
        const request = (await logs.get()).request().input('hours', sql.Int, hours).input('minGold', sql.BigInt, minGold);
        if (withChips) request.input('minChips', sql.BigInt, minChips);
        return rows(await request.execute('dbo.usp_AdminWatchTrades'));
      };
      let found: Row[];
      try {
        found = await ask(true);
      } catch (error) {
        // a database whose admin-login.sql is older than 2026-12-28 has no @minChips: the penya rule goes on as before
        if (minGold <= 0 || !/minChips|too many arguments/i.test(String((error as Error)?.message))) throw error;
        found = await ask(false);
      }
      return found.map((r) => ({
        tradeId: num(r.tradeId), at: iso(r.at), giverId: trimmed(r.giverId), otherId: textOrNull(r.otherId), penya: num(r.penya),
        penyaBack: num(r.penyaBack), itemsBack: num(r.itemsBack),
        perins: num(r.perins), chips: num(r.chips), perinsBack: num(r.perinsBack), chipsBack: num(r.chipsBack),
      }));
    },
    async sqlAlive() {
      try {
        await (await onAccounts()).execute('dbo.usp_AdminRecentLogins');
        return true;
      } catch {
        return false;
      }
    },
    async close() {
      await Promise.all([accounts.close(), characters.close(), logs.close()]);
    },
  };
}
