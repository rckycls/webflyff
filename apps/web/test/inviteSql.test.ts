// Invite Friends (2026-12-25): invite.sql cannot run here (no SQL Server), so its text is checked, as quizSql.test.ts
// does for quiz.sql; and the SQL stores (sqlInviteStore.ts) run against a fake runner, so every procedure they call,
// every parameter they pass (name and type) and every column they read is checked against invite.sql's text.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type sql from 'mssql';
import { describe, expect, it } from 'vitest';
import { inviteAdminStoreOn, inviteMailStoreOn, inviteSiteStoreOn } from '../src/invite/sqlInviteStore';
import type { InviteRun } from '../src/invite/sqlInviteStore';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const invite = read('../sql/invite.sql');
const vip = read('../sql/vip.sql');
/** The SQL without its comments (they may name what the code must not do). */
const code = invite.replace(/--[^\n]*/g, '');
const grants = [...invite.matchAll(/GRANT EXECUTE ON OBJECT::dbo\.(\w+) TO \[(\w+)\]/g)].map((m) => [m[1]!, m[2]!] as const);
const procedures = [...invite.matchAll(/^CREATE PROCEDURE dbo\.(\w+)$/gm)].map((m) => m[1]!);

/** The text of one procedure, from its CREATE to the next GO. */
function body(name: string, source = invite): string {
  const start = source.indexOf(`CREATE PROCEDURE dbo.${name}\n`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  return source.slice(start, source.indexOf('\nGO\n', start));
}

/** The database a position of the file is in (its last USE before it). */
function databaseAt(source: string, index: number): string {
  const uses = [...source.slice(0, index).matchAll(/^USE \[(\w+)\]$/gm)];
  return uses.at(-1)?.[1] ?? '';
}

interface Param { type: string; optional: boolean }
function paramsOf(name: string, source: string): Map<string, Param> {
  const text = body(name, source);
  const header = text.slice(0, text.indexOf('\nAS\n'));
  const params = new Map<string, Param>();
  for (const m of header.matchAll(/@(\w+)\s+(\w+(?:\(\d+\))?)(\s*=\s*[^,\s]+)?/g)) {
    params.set(m[1]!, { type: m[2]!.toLowerCase(), optional: m[3] !== undefined });
  }
  return params;
}

const SITE = ['usp_WebInviteState', 'usp_WebInviteWaiting', 'usp_WebInviteReached', 'usp_WebInviteJoin', 'usp_WebInviteClaim', 'usp_WebInviteLevel'];
const ADMIN = ['usp_AdminInvitePending', 'usp_AdminInvitePendingOne', 'usp_AdminInviteMarkDelivered', 'usp_AdminInviteTop', 'usp_AdminInviteMailSend'];
const IN_CHARACTERS = ['usp_WebInviteLevel', 'usp_AdminInviteMailSend'];

describe('invite.sql', () => {
  it('makes every table only when missing, in its database', () => {
    for (const table of ['WEB_INVITE_CODE', 'WEB_INVITE_JOIN', 'WEB_INVITE_CLAIM', 'WEB_INVITE_SENT']) {
      expect(invite, table).toContain(`IF OBJECT_ID(N'dbo.${table}', N'U') IS NULL\n\tCREATE TABLE dbo.${table} (`);
    }
    expect(invite.match(/CREATE TABLE/g)).toHaveLength(4);
    expect(databaseAt(invite, invite.indexOf('CREATE TABLE dbo.WEB_INVITE_SENT'))).toBe('CHARACTER_01_DBF');
    for (const table of ['WEB_INVITE_CODE', 'WEB_INVITE_JOIN', 'WEB_INVITE_CLAIM']) {
      expect(databaseAt(invite, invite.indexOf(`CREATE TABLE dbo.${table}`)), table).toBe('ACCOUNT_DBF');
    }
  });

  it('has every procedure, each in its database, each granted to exactly its login', () => {
    expect([...procedures].sort()).toEqual([...SITE, ...ADMIN].sort());
    for (const name of procedures) {
      const want = IN_CHARACTERS.includes(name) ? 'CHARACTER_01_DBF' : 'ACCOUNT_DBF';
      expect(databaseAt(invite, invite.indexOf(`CREATE PROCEDURE dbo.${name}\n`)), name).toBe(want);
      const logins = grants.filter(([proc]) => proc === name).map(([, login]) => login);
      expect(logins, name).toEqual([SITE.includes(name) ? 'flyffweb_site' : 'flyffweb_admin']);
    }
    // no table rights: the procedures reach their tables through ownership chaining
    expect(code).not.toMatch(/GRANT\s+(SELECT|INSERT|UPDATE|DELETE)/i);
  });

  it('can be run again: every procedure is dropped before it is made', () => {
    for (const name of procedures) {
      expect(invite, name).toContain(`IF OBJECT_ID(N'dbo.${name}', N'P') IS NOT NULL DROP PROCEDURE dbo.${name}\nGO\nCREATE PROCEDURE dbo.${name}\n`);
    }
  });

  it('mails bound items through the game\'s own mail, once per claim', () => {
    const mail = body('usp_AdminInviteMailSend');
    expect(mail).toContain('EXEC dbo.MAIL_STR @iGu = \'A1\'');
    expect(mail).toContain('@serverindex = \'51\'');
    expect(mail).toContain('@byFlag = 2');
    expect(mail).toContain('FROM dbo.WEB_INVITE_SENT WITH (UPDLOCK, HOLDLOCK) WHERE claimId = @claimId');
    expect(mail).toContain('INSERT dbo.WEB_INVITE_SENT');
    // nothing else writes a game table
    expect(code.match(/MAIL_STR/g)).toHaveLength(1);
    expect(code).not.toMatch(/(INSERT|UPDATE|DELETE)\s+(dbo\.)?(CHARACTER_TBL|INVENTORY_TBL|MAIL_TBL|ACCOUNT_TBL)/i);
  });

  it('never calls two unread addresses the same connection, and pages the waiting friends', () => {
    expect(body('usp_WebInviteJoin')).toContain('@ip <> \'\' AND @ip <> \'unknown\' AND @ip = @lastIp');
    expect(body('usp_WebInviteWaiting')).toContain('OFFSET @skip ROWS FETCH NEXT @max ROWS ONLY');
  });

  it('never calls two empty browser ids the same browser', () => {
    expect(body('usp_WebInviteJoin')).toContain('@browser <> \'\' AND @browser = @lastBrowser');
  });

  it('makes a second reward impossible whatever a procedure does', () => {
    expect(invite).toContain('CONSTRAINT UQ_WEB_INVITE_CLAIM_slot UNIQUE (account, slot)');
    const claim = body('usp_WebInviteClaim');
    expect(claim).toContain('WITH (UPDLOCK, HOLDLOCK) WHERE account = @account');
    // never more than five friend rewards a week, whatever the caller sends
    expect(claim).toMatch(/IF @perWeek IS NULL OR @perWeek < 0 OR @perWeek > 5 SET @perWeek = 5/);
  });

  it('counts a Master or Hero as past the level, and no deleted character', () => {
    const level = body('usp_WebInviteLevel');
    expect(level).toContain('m_nJob >= 16');
    expect(level).toContain("serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')");
  });

  it('reuses vip.sql\'s character check', () => {
    expect(vip).toContain('CREATE PROCEDURE dbo.usp_WebCodeCharacter\n');
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The stores against the procedures
// ---------------------------------------------------------------------------------------------------------------------

interface Call { db: 'ACCOUNT_DBF' | 'CHARACTER_01_DBF'; name: string; inputs: Map<string, { type: string; value: unknown }> }

/** The SQL type an mssql type stands for: sql.Int → int, sql.VarChar(30) → varchar(30). */
function declared(t: unknown): string {
  if (typeof t === 'function') return String((t as unknown as { declaration: string }).declaration);
  const o = t as { type: { declaration: string }; length?: number };
  return o.length === undefined ? o.type.declaration : `${o.type.declaration}(${o.length})`;
}

function fakeRun(db: Call['db'], calls: Call[], answers: Record<string, unknown[][]>): InviteRun {
  return async (name, inputs) => {
    const call: Call = { db, name, inputs: new Map() };
    const request = { input(n: string, t: unknown, v: unknown) { call.inputs.set(n, { type: declared(t), value: v }); return request; } };
    inputs?.(request as unknown as sql.Request);
    calls.push(call);
    const sets = answers[name] ?? [[]];
    return { recordsets: sets, recordset: sets[0], output: {}, rowsAffected: [], returnValue: 0 } as unknown as sql.IProcedureResult<Record<string, unknown>>;
  };
}

const stateRow = { result: 1, code: 'K7M2QX', shareClaimed: true, welcome: 'open', invited: 4, reached: 2, paidThisWeek: 1, claimable: 1 };
const ANSWERS: Record<string, unknown[][]> = {
  usp_WebInviteState: [[stateRow]],
  usp_WebInviteWaiting: [[{ newAccount: 'friend1' }, { newAccount: 'friend2 ' }]],
  usp_WebInviteReached: [[{ changed: 1 }]],
  usp_WebInviteJoin: [[{ result: 2 }]],
  usp_WebInviteClaim: [[{ result: 1, claimId: 31 }]],
  usp_WebInviteLevel: [[{ maxLevel: 102 }]],
  usp_WebCodeCharacter: [[{ characterName: 'Hero' }]],
  usp_AdminInvitePending: [[{ id: 31, account: 'hero', kind: 'F', idPlayer: null }]],
  usp_AdminInvitePendingOne: [[{ id: 31, account: 'hero', kind: 'S', idPlayer: '0000042' }]],
  usp_AdminInviteMarkDelivered: [[{ changed: 1 }]],
  usp_AdminInviteTop: [[{ inviter: 'hero', friends: 4, sameOrigin: 1, reached: 2, paid: 1 }]],
  usp_AdminInviteMailSend: [[{ result: 1, idPlayer: '0000042', characterName: 'Hero' }]],
};

async function runAll(answers = ANSWERS): Promise<{ calls: Call[]; got: Record<string, unknown> }> {
  const calls: Call[] = [];
  const accounts = fakeRun('ACCOUNT_DBF', calls, answers);
  const characters = fakeRun('CHARACTER_01_DBF', calls, answers);
  const site = inviteSiteStoreOn(accounts, characters);
  const admin = inviteAdminStoreOn(accounts);
  const mail = inviteMailStoreOn(characters);
  const got: Record<string, unknown> = {};
  got.state = await site.state({ account: 'hero', newCode: 'K7M2QX', address: '1.1.1.1', browser: 'b1', week: '2026-12-21', perWeek: 5 });
  got.waiting = await site.waiting('hero', 50, 100);
  got.level = await site.level('friend1');
  await site.reached('hero', 'friend1');
  got.join = await site.join({ newAccount: 'friend3', code: 'K7M2QX', address: '2.2.2.2', browser: '' });
  got.claim = await site.claim({ account: 'hero', kind: 'F', requestId: 'r1', idPlayer: null, address: '1.1.1.1', week: '2026-12-21', perWeek: 5 });
  got.character = await site.character('hero', '0000042');
  got.pending = await admin.pending(50, 0);
  got.pendingOne = await admin.pendingOne(31);
  got.marked = await admin.markDelivered(31, '0000042', 'Hero');
  got.top = await admin.top(50);
  got.sentS = await mail.send({ id: 31, account: 'hero', kind: 'S', idPlayer: '0000042' }, 'Invite reward #31', 'text');
  got.sentF = await mail.send({ id: 32, account: 'hero', kind: 'F', idPlayer: null }, 'Invite reward #32', 'text');
  return { calls, got };
}

describe('sqlInviteStore', () => {
  it('calls only procedures invite.sql (or vip.sql) has, in their database, with their parameters and types', async () => {
    const { calls } = await runAll();
    expect(new Set(calls.map((c) => c.name))).toEqual(new Set(Object.keys(ANSWERS)));
    for (const call of calls) {
      const source = call.name === 'usp_WebCodeCharacter' ? vip : invite;
      expect(databaseAt(source, source.indexOf(`CREATE PROCEDURE dbo.${call.name}\n`)), call.name).toBe(call.db);
      const params = paramsOf(call.name, source);
      for (const [name, input] of call.inputs) {
        expect(params.has(name), `${call.name} @${name}`).toBe(true);
        expect(input.type, `${call.name} @${name}`).toBe(params.get(name)!.type);
      }
      for (const [name, param] of params) {
        if (!param.optional) expect(call.inputs.has(name), `${call.name} needs @${name}`).toBe(true);
      }
    }
  });

  it('reads the answers as the stores promise', async () => {
    const { got } = await runAll();
    expect(got.state).toEqual({ code: 'K7M2QX', shareClaimed: true, welcome: 'open', invited: 4, reached: 2, paidThisWeek: 1, claimable: 1 });
    expect(got.waiting).toEqual(['friend1', 'friend2']);
    expect(got.level).toBe(102);
    expect(got.join).toBe(2);
    expect(got.claim).toEqual({ ok: true, claimId: 31, repeat: false });
    expect(got.character).toBe('Hero');
    expect(got.pending).toEqual([{ id: 31, account: 'hero', kind: 'F', idPlayer: null }]);
    expect(got.pendingOne).toEqual({ id: 31, account: 'hero', kind: 'S', idPlayer: '0000042' });
    expect(got.marked).toBe(true);
    expect(got.top).toEqual([{ inviter: 'hero', friends: 4, sameOrigin: 1, reached: 2, paid: 1 }]);
    expect(got.sentS).toEqual({ result: 1, idPlayer: '0000042', characterName: 'Hero' });
  });

  it('mails each kind its own capsule', async () => {
    const { calls } = await runAll();
    const mails = calls.filter((c) => c.name === 'usp_AdminInviteMailSend');
    expect(mails.map((c) => [c.inputs.get('item')!.value, c.inputs.get('count')!.value, c.inputs.get('idPlayer')!.value]))
      .toEqual([[20992, 1, '0000042'], [20993, 1, null]]);
  });

  it('reads the other answers of the state, the claim and the level', async () => {
    const taken = await runAll({ ...ANSWERS, usp_WebInviteState: [[{ result: 0 }]], usp_WebInviteClaim: [[{ result: 3, claimId: 9 }]], usp_WebInviteLevel: [[{ maxLevel: null }]] });
    expect(taken.got.state).toBe('code_taken');
    expect(taken.got.claim).toEqual({ ok: true, claimId: 9, repeat: true });
    expect(taken.got.level).toBeNull();
    const nothing = await runAll({ ...ANSWERS, usp_WebInviteClaim: [[{ result: -1, claimId: null }]] });
    expect(nothing.got.claim).toEqual({ ok: false, refused: 'nothing' });
    const limit = await runAll({ ...ANSWERS, usp_WebInviteClaim: [[{ result: -2, claimId: null }]] });
    expect(limit.got.claim).toEqual({ ok: false, refused: 'limit' });
    await expect(runAll({ ...ANSWERS, usp_WebInviteClaim: [[{ result: 7 }]] })).rejects.toThrow('unexpected claim answer 7');
  });

  it('selects every column the stores read', () => {
    for (const [name, columns] of Object.entries({
      usp_WebInviteState: ['result', 'code', 'shareClaimed', 'welcome', 'invited', 'reached', 'paidThisWeek', 'claimable'],
      usp_WebInviteWaiting: ['newAccount'], usp_WebInviteJoin: ['result'], usp_WebInviteClaim: ['result', 'claimId'],
      usp_WebInviteLevel: ['maxLevel'], usp_AdminInvitePending: ['id', 'account', 'kind', 'idPlayer'],
      usp_AdminInvitePendingOne: ['id', 'account', 'kind', 'idPlayer'], usp_AdminInviteMarkDelivered: ['changed'],
      usp_AdminInviteTop: ['inviter', 'friends', 'sameOrigin', 'reached', 'paid'],
      usp_AdminInviteMailSend: ['result', 'idPlayer', 'characterName'],
    })) {
      const text = body(name);
      for (const column of columns) expect(text, `${name} ${column}`).toMatch(new RegExp(`\\b(AS ${column}|${column})\\b`));
    }
  });
});
