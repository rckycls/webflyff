// VIP Drops' SQL Server stores (apps/web/sql/vipdrops.sql, 2026-12-23): the site's, as `flyffweb_site`, and the GM Panel's,
// the job's and the mails', as `flyffweb_admin`. Typed parameters only.

import sql from 'mssql';
import type { AdminConfig } from '../admin/config';
import type { WebConfig } from '../config';
import { lazyPool } from '../sqlAccountStore';
import { MAX_POOL, RANDOM_KEEP_HOURS, SENT_KEEP_HOURS } from './dropStore';
import type { DropAdminStore, DropSiteStore, PoolItem, Rarity, SendTarget } from './dropStore';

type Row = Record<string, unknown>;
type Run = (name: string, inputs?: (r: sql.Request) => sql.Request) => Promise<Row[][]>;

const text = (value: unknown): string => String(value ?? '').trim();
const textOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value).trim());
const num = (value: unknown): number => Number(value ?? 0);

function runner(pool: ReturnType<typeof lazyPool>): Run {
  return async (name, inputs = (r) => r) => {
    const result = await inputs((await pool.get()).request()).execute(`dbo.${name}`);
    return result.recordsets as unknown as Row[][];
  };
}

const poolItem = (r: Row): PoolItem => ({ itemId: num(r.itemId), count: num(r.itemCount), rarity: num(r.rarity) as Rarity });

export function sqlDropSiteStore(settings: WebConfig['sql']): DropSiteStore & { close(): Promise<void> } {
  const accounts = lazyPool(settings, settings.accountDatabase);
  const characters = lazyPool(settings, settings.characterDatabase);
  const run = runner(accounts);
  const runCharacters = runner(characters);
  return {
    async state(account) {
      const [head, drops, pool] = await run('usp_WebVipDropState', (r) => r.input('account', sql.VarChar(32), account));
      return {
        vip: num(head?.[0]?.vip), perDay: num(head?.[0]?.perDay),
        nextSec: head?.[0]?.nextSec === null || head?.[0]?.nextSec === undefined ? null : num(head[0].nextSec),
        drops: (drops ?? []).map((r) => ({
          id: num(r.id), itemId: num(r.itemId), count: num(r.itemCount), rarity: num(r.rarity) as 0 | Rarity, claimed: num(r.claimed) === 1, leftSec: num(r.leftSec),
        })),
        pool: (pool ?? []).map(poolItem),
      };
    },
    async claim(request) {
      const [rows] = await run('usp_WebVipDropClaim', (r) => r
        .input('account', sql.VarChar(32), request.account)
        .input('dropId', sql.Int, request.dropId)
        .input('requestId', sql.VarChar(64), request.requestId)
        .input('idPlayer', sql.Char(7), request.idPlayer)
        .input('characterName', sql.VarChar(32), request.characterName)
        .input('address', sql.VarChar(45), request.address.slice(0, 45)));
      const result = num(rows?.[0]?.result);
      if (result === 1 || result === 3) return { ok: true, repeat: result === 3 };
      if (result === -1) return { ok: false, refused: 'gone' };
      if (result === -2) return { ok: false, refused: 'no_vip' };
      throw new Error(`unexpected claim answer ${result}`);
    },
    async character(account, idPlayer) {
      const [rows] = await runCharacters('usp_WebCodeCharacter', (r) => r.input('account', sql.VarChar(32), account).input('idPlayer', sql.Char(7), idPlayer));
      return rows?.[0] === undefined ? undefined : text(rows[0].characterName);
    },
    close: async () => { await Promise.all([accounts.close(), characters.close()]); },
  };
}

export function sqlDropAdminStore(settings: WebConfig['sql'], login: AdminConfig['sql']): DropAdminStore & { close(): Promise<void> } {
  const as = { ...settings, user: login.user, password: login.password };
  const accounts = lazyPool(as, settings.accountDatabase);
  const characters = lazyPool(as, settings.characterDatabase);
  const run = runner(accounts);
  const runCharacters = runner(characters);
  return {
    async letter(account) {
      const [rows] = await run('usp_AdminVipDropLetter', (r) => r.input('account', sql.VarChar(32), account));
      return rows?.[0] === undefined ? undefined : text(rows[0].letter);
    },
    async findCharacter(by) {
      const [rows] = await runCharacters('usp_AdminVipDropCharacter', (r) => ('name' in by
        ? r.input('name', sql.VarChar(32), by.name) : r.input('idPlayer', sql.Char(7), by.idPlayer)));
      const row = rows?.[0];
      return row === undefined ? undefined : { account: text(row.account), name: text(row.characterName), letter: text(row.letter) };
    },
    async list() {
      const [head, vips, pool, sends] = await run('usp_AdminVipDropList');
      const of = (level: number): number => num(vips?.find((r) => num(r.level) === level)?.accounts);
      return {
        perDay: num(head?.[0]?.perDay), vips: [of(1), of(2), of(3), of(4)], pool: (pool ?? []).map(poolItem),
        sends: (sends ?? []).map((r) => ({
          target: num(r.target) as SendTarget, name: textOrNull(r.targetName), itemId: num(r.itemId), count: num(r.itemCount), sentTo: num(r.sentTo),
          claimed: num(r.claimed), at: text(r.createdAt),
        })),
      };
    },
    async setPerDay(perDay) {
      await run('usp_AdminVipDropPerDay', (r) => r.input('perDay', sql.Int, perDay));
    },
    async savePool(item, by) {
      const [rows] = await run('usp_AdminVipDropPoolSave', (r) => r
        .input('itemId', sql.Int, item.itemId).input('itemCount', sql.Int, item.count).input('rarity', sql.TinyInt, item.rarity)
        .input('by', sql.VarChar(32), by).input('max', sql.Int, MAX_POOL));
      return num(rows?.[0]?.result) === 1;
    },
    async removePool(itemId) {
      await run('usp_AdminVipDropPoolRemove', (r) => r.input('itemId', sql.Int, itemId));
    },
    async send(send) {
      const [rows] = await run('usp_AdminVipDropSend', (r) => r
        .input('requestId', sql.VarChar(64), send.requestId).input('by', sql.VarChar(32), send.by).input('target', sql.TinyInt, send.target)
        .input('account', sql.VarChar(32), send.account).input('name', sql.VarChar(32), send.name)
        .input('itemId', sql.Int, send.itemId).input('itemCount', sql.Int, send.count).input('keepHours', sql.Int, SENT_KEEP_HOURS));
      return num(rows?.[0]?.sentTo);
    },
    async due(max) {
      const [head, pool, due] = await run('usp_AdminVipDropDue', (r) => r.input('max', sql.Int, max));
      return {
        perDay: num(head?.[0]?.perDay), pool: (pool ?? []).map(poolItem),
        accounts: (due ?? []).map((r) => ({ account: text(r.account), turn: num(r.turn) })),
      };
    },
    async give(account, turn, nextSec, item) {
      const [rows] = await run('usp_AdminVipDropGive', (r) => r
        .input('account', sql.VarChar(32), account).input('turn', sql.Int, turn).input('nextSec', sql.Int, nextSec)
        .input('itemId', sql.Int, item?.itemId ?? null).input('itemCount', sql.Int, item?.count ?? null).input('rarity', sql.TinyInt, item?.rarity ?? null)
        .input('keepHours', sql.Int, RANDOM_KEEP_HOURS));
      return num(rows?.[0]?.done) === 1;
    },
    async pending(max, afterId, dropId) {
      const [rows] = await run('usp_AdminVipDropPending', (r) => r
        .input('max', sql.Int, max).input('afterId', sql.Int, afterId).input('dropId', sql.Int, dropId ?? null));
      return (rows ?? []).map((r) => ({ id: num(r.id), account: text(r.account), idPlayer: text(r.idPlayer), itemId: num(r.itemId), count: num(r.itemCount) }));
    },
    async markDelivered(dropId, idPlayer, characterName) {
      await run('usp_AdminVipDropMarkDelivered', (r) => r
        .input('dropId', sql.Int, dropId).input('idPlayer', sql.Char(7), idPlayer).input('characterName', sql.VarChar(32), characterName));
    },
    async mail(drop, title, mailText) {
      const [rows] = await runCharacters('usp_AdminVipDropMailSend', (r) => r
        .input('dropId', sql.Int, drop.id).input('account', sql.VarChar(32), drop.account).input('idPlayer', sql.Char(7), drop.idPlayer)
        .input('title', sql.VarChar(128), title).input('text', sql.VarChar(255), mailText)
        .input('itemId', sql.Int, drop.itemId).input('itemCount', sql.Int, drop.count));
      const row = rows?.[0];
      const result = num(row?.result);
      if (result !== 0 && result !== 1 && result !== 2) throw new Error(`unexpected mail answer ${result}`);
      return { result, idPlayer: textOrNull(row?.idPlayer), characterName: textOrNull(row?.characterName) };
    },
    close: async () => { await Promise.all([accounts.close(), characters.close()]); },
  };
}
