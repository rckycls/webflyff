// GTOP100 daily vote's SQL Server stores (apps/web/sql/vote.sql, 2026-11-26): the site's, as `flyffweb_site`
// (ACCOUNT_DBF, and CHARACTER_01_DBF's usp_WebCodeCharacter for the claim's character), and the mail side, as
// `flyffweb_admin` (ACCOUNT_DBF for the pending claims, CHARACTER_01_DBF for usp_AdminVoteMailSend). Typed parameters
// only. Checked by the owner's run in the VM, as the other SQL stores are.

import sql from 'mssql';
import type { AdminConfig } from '../admin/config';
import type { WebConfig } from '../config';
import { lazyPool } from '../sqlAccountStore';
import { VOTE_COOLDOWN_HOURS, VOTE_REWARD } from './voteStore';
import type { PendingClaim, PingbackResult, VoteAdminStore, VoteMailStore, VoteRow, VoteSiteStore } from './voteStore';

type Row = Record<string, unknown>;
type Run = (name: string, inputs?: (r: sql.Request) => sql.Request) => Promise<sql.IProcedureResult<Row>>;

const text = (value: unknown): string => String(value ?? '').trim();
const textOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value).trim());
const num = (value: unknown): number => Number(value ?? 0);
const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));

const firstRow = (result: sql.IProcedureResult<Row>): Row => ((result.recordsets[0] ?? result.recordset ?? []) as Row[])[0] ?? {};

function runner(pool: ReturnType<typeof lazyPool>): Run {
  return async (name, inputs = (r) => r) => inputs((await pool.get()).request()).execute(`dbo.${name}`);
}

/** usp_WebVoteState's one row. */
export function voteRowOf(row: Row): VoteRow {
  const voteId = numOrNull(row.voteId);
  return {
    nowAt: text(row.nowAt), lastClaimAt: textOrNull(row.lastClaimAt), nextAt: textOrNull(row.nextAt), waitSec: num(row.waitSec),
    vote: voteId === null ? null : {
      id: voteId, token: text(row.token), openedAt: textOrNull(row.openedAt), openedAgoSec: numOrNull(row.openedAgoSec),
      verifiedAt: textOrNull(row.verifiedAt), failedAt: textOrNull(row.failedAt), failReason: textOrNull(row.failReason),
    },
  };
}

export function sqlVoteSiteStore(settings: WebConfig['sql']): VoteSiteStore & { close(): Promise<void> } {
  const accounts = lazyPool(settings, settings.accountDatabase);
  const characters = lazyPool(settings, settings.characterDatabase);
  const runAccounts = runner(accounts);
  const runCharacters = runner(characters);
  return {
    async state(account, newToken, opened) {
      return voteRowOf(firstRow(await runAccounts('usp_WebVoteState', (r) => r
        .input('account', sql.VarChar(32), account)
        .input('newToken', sql.Char(16), newToken)
        .input('opened', sql.Bit, opened)
        .input('cooldownHours', sql.Int, VOTE_COOLDOWN_HOURS))));
    },
    async pingback(token, counted, reason, ip, pingbackId) {
      const result = num(firstRow(await runAccounts('usp_WebVotePingback', (r) => r
        .input('token', sql.Char(16), token)
        .input('counted', sql.Bit, counted)
        .input('reason', sql.NVarChar(100), reason)
        .input('ip', sql.VarChar(45), ip)
        .input('pingbackId', sql.Int, pingbackId))).result);
      if (result !== 0 && result !== 1 && result !== 2 && result !== 3) throw new Error(`unexpected pingback answer ${result}`);
      return result as PingbackResult;
    },
    async claim(request) {
      const row = firstRow(await runAccounts('usp_WebVoteClaim', (r) => r
        .input('account', sql.VarChar(32), request.account)
        .input('requestId', sql.VarChar(64), request.requestId)
        .input('idPlayer', sql.Char(7), request.idPlayer)
        .input('characterName', sql.VarChar(32), request.characterName)
        .input('address', sql.VarChar(45), request.address.slice(0, 45))
        .input('cooldownHours', sql.Int, VOTE_COOLDOWN_HOURS)));
      const result = num(row.result);
      const nextAt = textOrNull(row.nextAt);
      const waitSec = num(row.waitSec);
      if ((result === 1 || result === 3) && numOrNull(row.claimId) !== null && nextAt !== null) {
        return { ok: true, claimId: num(row.claimId), repeat: result === 3, nextAt, waitSec };
      }
      if (result === -1) return { ok: false, refused: 'not_verified', nextAt, waitSec };
      if (result === -2) return { ok: false, refused: 'cooldown', nextAt, waitSec };
      throw new Error(`unexpected claim answer ${result}`);
    },
    async character(account, idPlayer) {
      const result = await runCharacters('usp_WebCodeCharacter', (r) => r.input('account', sql.VarChar(32), account).input('idPlayer', sql.Char(7), idPlayer));
      const row = ((result.recordsets[0] ?? result.recordset ?? []) as Row[])[0];
      return row === undefined ? undefined : text(row.characterName);
    },
    close: async () => { await Promise.all([accounts.close(), characters.close()]); },
  };
}

const claimOf = (r: Row): PendingClaim => ({ id: num(r.id), account: text(r.account), idPlayer: text(r.idPlayer) });

export function sqlVoteAdminStore(settings: WebConfig['sql'], login: AdminConfig['sql']): VoteAdminStore & { close(): Promise<void> } {
  const accounts = lazyPool({ ...settings, user: login.user, password: login.password }, settings.accountDatabase);
  const run = runner(accounts);
  return {
    async pending(max, afterId) {
      const result = await run('usp_AdminVotePending', (r) => r.input('max', sql.Int, max).input('afterId', sql.Int, afterId));
      return ((result.recordsets[0] ?? result.recordset ?? []) as Row[]).map(claimOf);
    },
    async pendingOne(claimId) {
      const result = await run('usp_AdminVotePendingOne', (r) => r.input('claimId', sql.Int, claimId));
      const row = ((result.recordsets[0] ?? result.recordset ?? []) as Row[])[0];
      return row === undefined ? undefined : claimOf(row);
    },
    async markDelivered(claimId, idPlayer, characterName) {
      const row = firstRow(await run('usp_AdminVoteMarkDelivered', (r) => r
        .input('claimId', sql.Int, claimId).input('idPlayer', sql.Char(7), idPlayer).input('characterName', sql.VarChar(32), characterName)));
      return num(row.changed) > 0;
    },
    close: async () => { await accounts.close(); },
  };
}

export function sqlVoteMailStore(settings: WebConfig['sql'], login: AdminConfig['sql']): VoteMailStore & { close(): Promise<void> } {
  const characters = lazyPool({ ...settings, user: login.user, password: login.password }, settings.characterDatabase);
  const run = runner(characters);
  return {
    async send(claim, title, mailText) {
      const row = firstRow(await run('usp_AdminVoteMailSend', (r) => {
        r.input('claimId', sql.Int, claim.id)
          .input('account', sql.VarChar(32), claim.account)
          .input('idPlayer', sql.Char(7), claim.idPlayer)
          .input('title', sql.VarChar(128), title)
          .input('text', sql.VarChar(255), mailText);
        VOTE_REWARD.forEach((stack, i) => { r.input(`item${i + 1}`, sql.Int, stack.itemId).input(`count${i + 1}`, sql.Int, stack.count); });
        return r;
      }));
      const result = num(row.result);
      if (result !== 0 && result !== 1 && result !== 2) throw new Error(`unexpected mail answer ${result}`);
      return { result: result as 0 | 1 | 2, idPlayer: textOrNull(row.idPlayer), characterName: textOrNull(row.characterName) };
    },
    close: async () => { await characters.close(); },
  };
}
