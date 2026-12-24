// Invite Friends' SQL Server stores (apps/web/sql/invite.sql, 2026-12-25): the site's, as `flyffweb_site` (ACCOUNT_DBF,
// and CHARACTER_01_DBF for the level and usp_WebCodeCharacter), and the mail side, as `flyffweb_admin` (ACCOUNT_DBF for the
// pending claims, CHARACTER_01_DBF for usp_AdminInviteMailSend). Typed parameters only. The `...On` makers take a runner,
// so test/inviteSql.test.ts checks every call against invite.sql's text; the rest is checked by the owner's run in the VM,
// as the other SQL stores are.

import sql from 'mssql';
import type { AdminConfig } from '../admin/config';
import type { WebConfig } from '../config';
import { lazyPool } from '../sqlAccountStore';
import { INVITE_REWARD } from './inviteRules';
import type { InviteKind } from './inviteRules';
import type { InviteAdminStore, InviteMailStore, InviteSiteStore, InviteState, InviteTopRow, PendingInvite } from './inviteStore';

type Row = Record<string, unknown>;
export type InviteRun = (name: string, inputs?: (r: sql.Request) => sql.Request) => Promise<sql.IProcedureResult<Row>>;
type Closable<T> = T & { close(): Promise<void> };

const text = (value: unknown): string => String(value ?? '').trim();
const textOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value).trim());
const num = (value: unknown): number => Number(value ?? 0);
const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const flag = (value: unknown): boolean => value === true || value === 1;

const rows = (result: sql.IProcedureResult<Row>): Row[] => (result.recordsets[0] ?? result.recordset ?? []) as Row[];
const firstRow = (result: sql.IProcedureResult<Row>): Row => rows(result)[0] ?? {};

function runner(pool: ReturnType<typeof lazyPool>): InviteRun {
  return async (name, inputs = (r) => r) => inputs((await pool.get()).request()).execute(`dbo.${name}`);
}

const kindOf = (value: unknown): InviteKind => {
  const kind = text(value);
  if (kind !== 'S' && kind !== 'W' && kind !== 'F') throw new Error(`unexpected claim kind ${kind}`);
  return kind;
};
const pendingOf = (r: Row): PendingInvite => ({ id: num(r.id), account: text(r.account), kind: kindOf(r.kind), idPlayer: textOrNull(r.idPlayer) });

export function inviteSiteStoreOn(runAccounts: InviteRun, runCharacters: InviteRun): InviteSiteStore {
  return {
    async state(q) {
      const row = firstRow(await runAccounts('usp_WebInviteState', (r) => r
        .input('account', sql.VarChar(32), q.account)
        .input('newCode', sql.Char(6), q.newCode)
        .input('ip', sql.VarChar(45), q.address.slice(0, 45))
        .input('browser', sql.VarChar(64), q.browser.slice(0, 64))
        .input('week', sql.Char(10), q.week)
        .input('perWeek', sql.Int, q.perWeek)));
      if (num(row.result) === 0) return 'code_taken';
      const welcome = text(row.welcome);
      const state: InviteState = {
        code: text(row.code), shareClaimed: flag(row.shareClaimed),
        welcome: welcome === 'open' || welcome === 'claimed' ? welcome : 'none',
        invited: num(row.invited), reached: num(row.reached), paidThisWeek: num(row.paidThisWeek), claimable: num(row.claimable),
      };
      return state;
    },
    async waiting(account, max, skip = 0) {
      return rows(await runAccounts('usp_WebInviteWaiting', (r) => r.input('account', sql.VarChar(32), account).input('max', sql.Int, max).input('skip', sql.Int, skip)))
        .map((r) => text(r.newAccount));
    },
    async level(account) {
      return numOrNull(firstRow(await runCharacters('usp_WebInviteLevel', (r) => r.input('account', sql.VarChar(32), account))).maxLevel);
    },
    async reached(inviter, friend) {
      await runAccounts('usp_WebInviteReached', (r) => r.input('inviter', sql.VarChar(32), inviter).input('friend', sql.VarChar(32), friend));
    },
    async join(q) {
      const result = num(firstRow(await runAccounts('usp_WebInviteJoin', (r) => r
        .input('newAccount', sql.VarChar(32), q.newAccount)
        .input('code', sql.Char(6), q.code)
        .input('ip', sql.VarChar(45), q.address.slice(0, 45))
        .input('browser', sql.VarChar(64), q.browser.slice(0, 64)))).result);
      if (result !== 0 && result !== 1 && result !== 2) throw new Error(`unexpected join answer ${result}`);
      return result;
    },
    async claim(q) {
      const row = firstRow(await runAccounts('usp_WebInviteClaim', (r) => r
        .input('account', sql.VarChar(32), q.account)
        .input('kind', sql.Char(1), q.kind)
        .input('requestId', sql.VarChar(64), q.requestId)
        .input('idPlayer', sql.Char(7), q.idPlayer)
        .input('address', sql.VarChar(45), q.address.slice(0, 45))
        .input('week', sql.Char(10), q.week)
        .input('perWeek', sql.Int, q.perWeek)));
      const result = num(row.result);
      if ((result === 1 || result === 3) && numOrNull(row.claimId) !== null) return { ok: true, claimId: num(row.claimId), repeat: result === 3 };
      if (result === -1) return { ok: false, refused: 'nothing' };
      if (result === -2) return { ok: false, refused: 'limit' };
      throw new Error(`unexpected claim answer ${result}`);
    },
    async character(account, idPlayer) {
      const row = rows(await runCharacters('usp_WebCodeCharacter', (r) => r.input('account', sql.VarChar(32), account).input('idPlayer', sql.Char(7), idPlayer)))[0];
      return row === undefined ? undefined : text(row.characterName);
    },
  };
}

export function inviteAdminStoreOn(run: InviteRun): InviteAdminStore {
  return {
    async pending(max, afterId) {
      return rows(await run('usp_AdminInvitePending', (r) => r.input('max', sql.Int, max).input('afterId', sql.Int, afterId))).map(pendingOf);
    },
    async pendingOne(claimId) {
      const row = rows(await run('usp_AdminInvitePendingOne', (r) => r.input('claimId', sql.Int, claimId)))[0];
      return row === undefined ? undefined : pendingOf(row);
    },
    async markDelivered(claimId, idPlayer, characterName) {
      const row = firstRow(await run('usp_AdminInviteMarkDelivered', (r) => r
        .input('claimId', sql.Int, claimId).input('idPlayer', sql.Char(7), idPlayer).input('characterName', sql.VarChar(32), characterName)));
      return num(row.changed) > 0;
    },
    async top(max) {
      return rows(await run('usp_AdminInviteTop', (r) => r.input('max', sql.Int, max))).map((r): InviteTopRow => ({
        inviter: text(r.inviter), friends: num(r.friends), sameOrigin: num(r.sameOrigin), reached: num(r.reached), paid: num(r.paid),
      }));
    },
  };
}

export function inviteMailStoreOn(run: InviteRun): InviteMailStore {
  return {
    async send(claim, title, mailText) {
      const reward = INVITE_REWARD[claim.kind];
      const row = firstRow(await run('usp_AdminInviteMailSend', (r) => r
        .input('claimId', sql.Int, claim.id)
        .input('account', sql.VarChar(32), claim.account)
        .input('idPlayer', sql.Char(7), claim.idPlayer)
        .input('title', sql.VarChar(128), title)
        .input('text', sql.VarChar(255), mailText)
        .input('item', sql.Int, reward.itemId)
        .input('count', sql.Int, reward.count)));
      const result = num(row.result);
      if (result !== 0 && result !== 1 && result !== 2) throw new Error(`unexpected mail answer ${result}`);
      return { result, idPlayer: textOrNull(row.idPlayer), characterName: textOrNull(row.characterName) };
    },
  };
}

export function sqlInviteSiteStore(settings: WebConfig['sql']): Closable<InviteSiteStore> {
  const accounts = lazyPool(settings, settings.accountDatabase);
  const characters = lazyPool(settings, settings.characterDatabase);
  return { ...inviteSiteStoreOn(runner(accounts), runner(characters)), close: async () => { await Promise.all([accounts.close(), characters.close()]); } };
}

export function sqlInviteAdminStore(settings: WebConfig['sql'], login: AdminConfig['sql']): Closable<InviteAdminStore> {
  const accounts = lazyPool({ ...settings, user: login.user, password: login.password }, settings.accountDatabase);
  return { ...inviteAdminStoreOn(runner(accounts)), close: async () => { await accounts.close(); } };
}

export function sqlInviteMailStore(settings: WebConfig['sql'], login: AdminConfig['sql']): Closable<InviteMailStore> {
  const characters = lazyPool({ ...settings, user: login.user, password: login.password }, settings.characterDatabase);
  return { ...inviteMailStoreOn(runner(characters)), close: async () => { await characters.close(); } };
}
