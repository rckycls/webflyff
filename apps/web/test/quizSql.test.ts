// Quiz Event (2026-11-28): quiz.sql cannot run here (no SQL Server), so its text is checked, as codesSql.test.ts does
// for vip.sql; and the SQL stores (sqlQuizStore.ts) run against a fake runner, so every procedure they call, every
// parameter they pass (name and type) and every column they read is checked against quiz.sql's text.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type sql from 'mssql';
import { describe, expect, it } from 'vitest';
import {
  isoOf, msOf, questionsXml, quizAdminStoreOn, quizMailStoreOn, quizStoreOn, slotsXml, xmlText,
} from '../src/quiz/sqlQuizStore';
import type { QuizRun } from '../src/quiz/sqlQuizStore';
import type { QuizRewardRow } from '../src/quiz/quizStore';
import { DEFAULT_QUIZ_SETTINGS } from '../src/quiz/quizTypes';

const read = (path: string): string => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(/\r\n/g, '\n');
const quiz = read('../sql/quiz.sql');
const vip = read('../sql/vip.sql');
const storeSource = read('../src/quiz/sqlQuizStore.ts');
/** The SQL without its comments (they may name what the code must not do). */
const code = quiz.replace(/--[^\n]*/g, '');
const grants = [...quiz.matchAll(/GRANT EXECUTE ON OBJECT::dbo\.(\w+) TO \[(\w+)\]/g)].map((m) => [m[1]!, m[2]!] as const);
const procedures = [...quiz.matchAll(/^CREATE PROCEDURE dbo\.(\w+)$/gm)].map((m) => m[1]!);

/** The text of one procedure, from its CREATE to the next GO. */
function body(name: string, source = quiz): string {
  const start = source.indexOf(`CREATE PROCEDURE dbo.${name}\n`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  return source.slice(start, source.indexOf('\nGO\n', start));
}

/** The database a position of the file is in (its last USE before it). */
function databaseAt(source: string, index: number): string {
  const uses = [...source.slice(0, index).matchAll(/^USE \[(\w+)\]$/gm)];
  return uses.at(-1)?.[1] ?? '';
}

interface Param { type: string; optional: boolean; output: boolean }

/** A procedure's parameters, from its header: name → SQL type, whether it has a default, whether it is OUTPUT. */
function paramsOf(name: string, source: string): Map<string, Param> {
  const text = body(name, source);
  const header = text.slice(0, text.indexOf('\nAS\n'));
  const params = new Map<string, Param>();
  for (const m of header.matchAll(/@(\w+)\s+(\w+(?:\(\d+\))?)(\s*=\s*[^,\s]+)?(\s+OUTPUT)?/g)) {
    params.set(m[1]!, { type: m[2]!.toLowerCase(), optional: m[3] !== undefined, output: m[4] !== undefined });
  }
  return params;
}

describe('quiz.sql', () => {
  it('makes every table only when missing, and never touches the game tables but by MAIL_STR', () => {
    for (const table of ['WEB_QUIZ_SETTINGS', 'WEB_QUIZ_SLOT', 'WEB_QUIZ_REWARD_ITEM', 'WEB_QUIZ_CATEGORY', 'WEB_QUIZ_QUESTION',
      'WEB_QUIZ_EVENT', 'WEB_QUIZ_EVENT_QUESTION', 'WEB_QUIZ_BOT', 'WEB_QUIZ_PARTICIPANT', 'WEB_QUIZ_ANSWER', 'WEB_QUIZ_REWARD',
      'WEB_QUIZ_ANNOUNCEMENT', 'WEB_QUIZ_SENT']) {
      expect(quiz, table).toContain(`IF OBJECT_ID(N'dbo.${table}', N'U') IS NULL\n\tCREATE TABLE dbo.${table} (`);
    }
    expect(quiz.match(/CREATE TABLE/g)).toHaveLength(13);
    expect(databaseAt(quiz, quiz.indexOf('CREATE TABLE dbo.WEB_QUIZ_SENT'))).toBe('CHARACTER_01_DBF');
    expect(databaseAt(quiz, quiz.indexOf('CREATE TABLE dbo.WEB_QUIZ_EVENT ('))).toBe('ACCOUNT_DBF');
    // every index only when missing
    const indexes = [...code.matchAll(/CREATE (?:UNIQUE )?INDEX (\w+) ON dbo\.(\w+)/g)];
    expect(indexes.length).toBeGreaterThan(5);
    for (const [, index, table] of indexes) {
      expect(quiz, index).toContain(`IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'${index}' AND object_id = OBJECT_ID(N'dbo.${table}'))`);
    }
    expect(code).not.toMatch(/DROP TABLE|TRUNCATE|ALTER TABLE/i);
    expect(code).not.toMatch(/(UPDATE|INSERT|DELETE)\s+(INTO\s+|FROM\s+)?(dbo\.)?(CHARACTER_TBL|INVENTORY|BANK|MAIL_TBL|ACCOUNT_TBL)/i);
  });

  it('keeps the uniques the rules stand on', () => {
    expect(quiz).toContain('CONSTRAINT UQ_WEB_QUIZ_EVENT_slot UNIQUE (eventDate, slotTime)');
    expect(quiz).toContain('CONSTRAINT PK_WEB_QUIZ_EVENT_QUESTION PRIMARY KEY (eventId, position)');
    expect(quiz).toContain('CONSTRAINT UQ_WEB_QUIZ_EVENT_QUESTION_question UNIQUE (eventId, questionId)');
    expect(quiz).toContain("CREATE UNIQUE INDEX UX_WEB_QUIZ_PARTICIPANT_account ON dbo.WEB_QUIZ_PARTICIPANT (eventId, account) WHERE kind = 'H'");
    expect(quiz).toContain("CREATE UNIQUE INDEX UX_WEB_QUIZ_PARTICIPANT_bot ON dbo.WEB_QUIZ_PARTICIPANT (eventId, botId) WHERE kind = 'B'");
    expect(quiz).toContain('CONSTRAINT PK_WEB_QUIZ_ANSWER PRIMARY KEY (participantId, position)');
    expect(quiz).toContain('CONSTRAINT UQ_WEB_QUIZ_REWARD_participant UNIQUE (participantId)');
    expect(quiz).toContain("CHECK (status IN ('waiting', 'sent', 'bot'))");
    expect(quiz).toContain('CONSTRAINT UQ_WEB_QUIZ_ANNOUNCEMENT_kind UNIQUE (eventId, kind)');
    expect(quiz).toContain('rewardId int NOT NULL CONSTRAINT PK_WEB_QUIZ_SENT PRIMARY KEY');
    // the reasons in use (questions, disabled, late, unannounced) are not held to a narrower list
    expect(quiz).toContain('reason varchar(20) NULL,');
    expect(code).not.toMatch(/CHECK \(reason/);
    // the filtered indexes and the xml methods need these when the procedures are made
    expect(quiz.indexOf('SET QUOTED_IDENTIFIER ON')).toBeLessThan(quiz.indexOf('USE [ACCOUNT_DBF]'));
    expect(quiz.indexOf('SET ANSI_NULLS ON')).toBeLessThan(quiz.indexOf('USE [ACCOUNT_DBF]'));
  });

  it('remakes every procedure and grants usp_WebQuiz* to the site, usp_AdminQuiz* to the panel, nothing else', () => {
    expect(procedures.length).toBe(31);
    for (const name of procedures) {
      expect(quiz, name).toContain(`IF OBJECT_ID(N'dbo.${name}', N'P') IS NOT NULL DROP PROCEDURE dbo.${name}\nGO\nCREATE PROCEDURE dbo.${name}\n`);
      const login = name.startsWith('usp_WebQuiz') ? 'flyffweb_site' : name.startsWith('usp_AdminQuiz') ? 'flyffweb_admin' : 'none';
      expect(grants.filter(([p]) => p === name), name).toEqual([[name, login]]);
      // granted in the database it is made in
      const grant = quiz.indexOf(`GRANT EXECUTE ON OBJECT::dbo.${name} TO`);
      expect(databaseAt(quiz, grant), name).toBe(databaseAt(quiz, quiz.indexOf(`CREATE PROCEDURE dbo.${name}\n`)));
    }
    expect(grants.map(([p]) => p).sort()).toEqual([...procedures].sort());
    expect(code.match(/\bGRANT\b/g)).toHaveLength(grants.length);
    expect(code).not.toMatch(/\b(DENY|REVOKE)\b/);
    expect(databaseAt(quiz, quiz.indexOf('CREATE PROCEDURE dbo.usp_AdminQuizMailSend\n'))).toBe('CHARACTER_01_DBF');
    expect(procedures.filter((p) => databaseAt(quiz, quiz.indexOf(`CREATE PROCEDURE dbo.${p}\n`)) === 'CHARACTER_01_DBF')).toEqual(['usp_AdminQuizMailSend']);
  });

  it('builds no SQL from text', () => {
    expect(code).not.toMatch(/EXEC(UTE)?\s*\(/i);
    expect(code).not.toMatch(/sp_executesql/i);
    expect(code).not.toMatch(/STRING_SPLIT|OPENJSON/i);
  });

  it('runs the engine\'s rules on the times it sends, never the server\'s clock', () => {
    for (const name of procedures.filter((p) => p.startsWith('usp_WebQuiz'))) {
      expect(body(name), name).not.toMatch(/SYSUTCDATETIME|GETDATE|GETUTCDATE|SYSDATETIME|CURRENT_TIMESTAMP/i);
    }
    expect(body('usp_WebQuizTimeOut')).toContain("status = 'active' AND deadline < @beforeDt");
  });

  it('counts an answer once, for the current position, in one transaction under the participant row\'s lock', () => {
    const answer = body('usp_WebQuizAnswer');
    expect(answer).toContain('SET XACT_ABORT ON');
    expect(answer).toContain('BEGIN TRANSACTION');
    expect(answer).toContain('COMMIT');
    const lock = answer.indexOf('dbo.WEB_QUIZ_PARTICIPANT WITH (UPDLOCK, HOLDLOCK)');
    const begin = answer.indexOf('BEGIN TRANSACTION');
    expect(lock).toBeGreaterThan(begin);
    expect(answer).toContain("@status <> 'active' OR @current <> @position");
    expect(answer).toContain('dbo.WEB_QUIZ_ANSWER WITH (UPDLOCK, HOLDLOCK) WHERE participantId = @participantId AND position = @position');
    const write = answer.indexOf('INSERT dbo.WEB_QUIZ_ANSWER');
    expect(write).toBeGreaterThan(lock);
    // the win's reward row is written in the same step, from the event's snapshot, once per participant
    const reward = answer.indexOf('INSERT dbo.WEB_QUIZ_REWARD');
    expect(reward).toBeGreaterThan(write);
    expect(reward).toBeLessThan(answer.lastIndexOf('COMMIT'));
    expect(answer).toContain('NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_REWARD WHERE participantId = @participantId)');
    expect(answer).toContain("CASE WHEN @reward = 'mail' THEN 'waiting' ELSE 'bot' END");
    expect(answer).toContain('e.rewardBound');
    expect(answer).toContain("SET status = 'out', outReason = 'wrong', outPosition = @position");
  });

  it('starts and joins under the event row\'s lock, only while the event is open', () => {
    for (const name of ['usp_WebQuizStart', 'usp_WebQuizJoin']) {
      const text = body(name);
      expect(text, name).toContain('SET XACT_ABORT ON');
      const lock = text.indexOf('FROM dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK) WHERE id = @eventId');
      expect(lock, name).toBeGreaterThan(text.indexOf('BEGIN TRANSACTION'));
      expect(text.indexOf("IF @status IS NULL OR @status <> 'open'"), name).toBeGreaterThan(lock);
    }
    const start = body('usp_WebQuizStart');
    expect(start.indexOf("SET status = 'running'")).toBeGreaterThan(start.indexOf("@status <> 'open'"));
    expect(start).toContain('INSERT dbo.WEB_QUIZ_EVENT_QUESTION');
    expect(start).toContain('UPDATE dbo.WEB_QUIZ_PARTICIPANT SET position = 1, opensAt = @quizStartsDt, deadline = @deadlineDt WHERE eventId = @eventId');
    const join = body('usp_WebQuizJoin');
    expect(join).toContain('SET @result = 2');
    expect(join.indexOf('INSERT dbo.WEB_QUIZ_PARTICIPANT')).toBeGreaterThan(join.indexOf("@status <> 'open'"));
  });

  it('changes a status only from the expected one, finishes once, and writes a chat line once', () => {
    expect(body('usp_WebQuizTransition')).toContain('WHERE id = @eventId AND status = @from');
    const finish = body('usp_WebQuizFinish');
    expect(finish).toContain('dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK)');
    expect(finish).toContain("@status <> 'running'");
    expect(finish).toContain("status = 'active'");
    expect(finish).toContain("SET status = 'done'");
    expect(body('usp_WebQuizAnnounce')).toContain('dbo.WEB_QUIZ_ANNOUNCEMENT WITH (UPDLOCK, HOLDLOCK) WHERE eventId = @eventId AND kind = @kind');
    expect(body('usp_WebQuizEnsureEvent')).toContain('dbo.WEB_QUIZ_EVENT WITH (UPDLOCK, HOLDLOCK) WHERE eventDate = @date AND slotTime = @slotTime');
    expect(body('usp_WebQuizEnsureBots')).toContain('dbo.WEB_QUIZ_BOT WITH (UPDLOCK, HOLDLOCK)');
  });

  it('refuses a duplicate question and hides a used one', () => {
    const save = body('usp_AdminQuizQuestionSave');
    expect(save).toContain('UPPER(LTRIM(RTRIM(questionText))) = UPPER(@text)');
    expect(save).toContain('(deleted = 0 OR @newOnly = 1)');
    expect(save).toContain('SELECT -1 AS result, @same AS id');
    expect(save).toContain('@categoryKey varchar(20)');
    const del = body('usp_AdminQuizQuestionDelete');
    expect(del.indexOf('dbo.WEB_QUIZ_EVENT_QUESTION')).toBeLessThan(del.indexOf('SET deleted = 1'));
    expect(del).toContain('DELETE FROM dbo.WEB_QUIZ_QUESTION WHERE id = @id');
  });

  it('replaces the settings, slots and reward in one transaction', () => {
    const save = body('usp_AdminQuizSettingsSave');
    const begin = save.indexOf('BEGIN TRANSACTION');
    expect(begin).toBeGreaterThan(0);
    for (const step of ['UPDATE dbo.WEB_QUIZ_SETTINGS', 'DELETE FROM dbo.WEB_QUIZ_SLOT', 'INSERT dbo.WEB_QUIZ_SLOT',
      'DELETE FROM dbo.WEB_QUIZ_REWARD_ITEM', 'INSERT dbo.WEB_QUIZ_REWARD_ITEM']) {
      expect(save.indexOf(step), step).toBeGreaterThan(begin);
      expect(save.indexOf(step), step).toBeLessThan(save.lastIndexOf('COMMIT'));
    }
    expect(save).toContain("@slots.nodes('/s')");
  });

  it('gives 5 OSF Premium Gacha Boxes by default, not bound, and turns only the untouched first default into them', () => {
    expect(DEFAULT_QUIZ_SETTINGS.reward).toEqual([{ itemId: 20283, count: 5 }]);
    expect(DEFAULT_QUIZ_SETTINGS.rewardBound).toBe(false);
    expect(code).toMatch(/IF NOT EXISTS \(SELECT 1 FROM dbo\.WEB_QUIZ_REWARD_ITEM\)\n\tINSERT dbo\.WEB_QUIZ_REWARD_ITEM \(slot, itemId, itemCount\)\n\tVALUES \(1, 20283, 5\)\n/);
    const at = code.indexOf('(VALUES (1, 10270, 1), (2, 10218, 1), (3, 10207, 1), (4, 10208, 1))');
    expect(at).toBeGreaterThan(0);
    const batch = code.slice(code.lastIndexOf('\nGO\n', at), code.indexOf('\nGO\n', at));
    expect(batch).toContain('COUNT(*) FROM dbo.WEB_QUIZ_REWARD_ITEM WITH (UPDLOCK, HOLDLOCK)) = 4');
    expect(batch.indexOf('DELETE FROM dbo.WEB_QUIZ_REWARD_ITEM')).toBeGreaterThan(batch.indexOf('BEGIN TRANSACTION'));
    expect(batch).toContain('VALUES (1, 20283, 5)');
    expect(batch.indexOf('UPDATE dbo.WEB_QUIZ_SETTINGS SET rewardBound = 0 WHERE id = 1')).toBeGreaterThan(batch.indexOf('VALUES (1, 20283, 5)'));
    expect(batch.indexOf('COMMIT TRANSACTION')).toBeGreaterThan(batch.indexOf('VALUES (1, 20283, 5)'));
  });

  it('mails a reward once, as the vote does, bound with the game\'s binds flag', () => {
    const send = body('usp_AdminQuizMailSend');
    expect(send).toContain('SET XACT_ABORT ON');
    expect(send).toContain('dbo.WEB_QUIZ_SENT WITH (UPDLOCK, HOLDLOCK) WHERE rewardId = @rewardId');
    expect(send).toContain("@iGu = 'A1'");
    expect(send).toContain("@serverindex = '51'");
    expect(send).toContain('SET @flag = CASE WHEN @bound = 1 THEN 2 ELSE 0 END');
    expect(send).toContain('@byFlag = @flag');
    expect(send).toContain('WHILE @slot <= 6');
    expect(send).toContain('@item6 int = 0, @count6 int = 0');
    expect(send.indexOf('INSERT dbo.WEB_QUIZ_SENT')).toBeLessThan(send.lastIndexOf('COMMIT'));
  });

  it('holds no question text, only the 10 categories, the settings row, the 3 slots and the reward, each when missing', () => {
    // the one insert into the questions is the save procedure's (the panel, and the deploy script's loader)
    const inserts = [...code.matchAll(/INSERT (?:INTO )?dbo\.WEB_QUIZ_QUESTION\b/g)];
    expect(inserts).toHaveLength(1);
    const save = quiz.indexOf('CREATE PROCEDURE dbo.usp_AdminQuizQuestionSave\n');
    const at = quiz.indexOf('INSERT dbo.WEB_QUIZ_QUESTION ');
    expect(at).toBeGreaterThan(save);
    expect(at).toBeLessThan(quiz.indexOf('\nGO\n', save));

    const s = DEFAULT_QUIZ_SETTINGS;
    const b = (v: boolean): number => (v ? 1 : 0);
    expect(quiz).toContain('IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_SETTINGS WHERE id = 1)\n\tINSERT dbo.WEB_QUIZ_SETTINGS (id, enabled, announceLeadMin, '
      + 'preCountdownSec, questionSec, questionsPerEvent, recentEvents,\n\t\trewardBound, botsEnabled, botsMin, botsMax, botChance, botJoin, '
      + 'botDelayMinMs, botDelayMaxMs, botRewards)\n\tVALUES (1, '
      + `${b(s.enabled)}, ${s.announceLeadMin}, ${s.preCountdownSec}, ${s.questionSec}, ${s.questionsPerEvent}, ${s.recentEvents}, `
      + `${b(s.rewardBound)}, ${b(s.botsEnabled)}, ${s.botsMin}, ${s.botsMax}, ${s.botChance}, '${s.botJoin}', ${s.botDelayMinMs}, `
      + `${s.botDelayMaxMs}, ${b(s.botRewards)})\n`);
    expect(quiz).toContain('IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_SLOT)\n\tINSERT dbo.WEB_QUIZ_SLOT');
    for (const slot of s.slots) {
      expect(quiz, slot.label).toContain(`(${slot.id}, '${slot.time}', N'${slot.label}', N'${slot.announceText.replace(/'/g, "''")}', ${b(slot.enabled)})`);
    }
    expect(quiz).toContain('IF NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_REWARD_ITEM)\n\tINSERT dbo.WEB_QUIZ_REWARD_ITEM');
    expect(quiz).toContain(`VALUES ${s.reward.map((r, i) => `(${i + 1}, ${r.itemId}, ${r.count})`).join(', ')}\n`);

    const categories: Array<[string, string]> = [['general', 'General Knowledge'], ['jobs', 'Classes and Jobs'],
      ['monsters', 'Monsters and Bosses'], ['npcs', 'NPCs and Locations'], ['equipment', 'Weapons and Equipment'],
      ['skills', 'Skills and Buffs'], ['systems', 'Quests and Systems'], ['dungeons', 'Dungeons and Instances'],
      ['pets', 'Pets and Collectibles'], ['v15', 'v15 Features']];
    categories.forEach(([key, name], i) => expect(quiz, key).toContain(`(${i + 1}, '${key}', N'${name}')`));
    expect(quiz).toContain('WHERE NOT EXISTS (SELECT 1 FROM dbo.WEB_QUIZ_CATEGORY c WHERE c.categoryKey = v.categoryKey)\nORDER BY v.ord');
  });
});

// ---------------------------------------------------------------------------------------------------------------------
// The stores against the procedures
// ---------------------------------------------------------------------------------------------------------------------

interface Call { db: 'ACCOUNT_DBF' | 'CHARACTER_01_DBF'; name: string; inputs: Map<string, { type: string; value: unknown }>; outputs: Map<string, string> }

/** The SQL type an mssql type stands for: sql.Int → int, sql.VarChar(30) → varchar(30). */
function declared(t: unknown): string {
  if (typeof t === 'function') return String((t as unknown as { declaration: string }).declaration);
  const o = t as { type: { declaration: string }; length?: number };
  return o.length === undefined ? o.type.declaration : `${o.type.declaration}(${o.length})`;
}

function fakeRun(db: Call['db'], calls: Call[], answers: Record<string, unknown[][]>): QuizRun {
  return async (name, inputs) => {
    const call: Call = { db, name, inputs: new Map(), outputs: new Map() };
    const request = {
      input(n: string, t: unknown, v: unknown) { call.inputs.set(n, { type: declared(t), value: v }); return request; },
      output(n: string, t: unknown) { call.outputs.set(n, declared(t)); return request; },
    };
    inputs?.(request as unknown as sql.Request);
    calls.push(call);
    const sets = answers[name] ?? [[]];
    return { recordsets: sets, recordset: sets[0], output: { total: 7 }, rowsAffected: [], returnValue: 0 } as unknown as sql.IProcedureResult<Record<string, unknown>>;
  };
}

const T = Date.UTC(2026, 10, 28, 23, 0, 0, 0);
const iso = (ms: number): string => new Date(ms).toISOString();
const eventRow = {
  id: 4, slotId: 3, label: 'Evening', eventDate: '2026-11-29', slotTime: '23:00', announceAt: '2026-11-29T14:45:00.000Z',
  startAt: '2026-11-29T15:00:00.000Z', quizStartsAt: '2026-11-29T15:00:15.000Z', startedAt: '2026-11-29T15:00:00.120Z',
  endedAt: '2026-11-29T15:02:10.500Z', status: 'done', reason: null, botsPlanned: 5, questionSec: 10, questionsTotal: 10,
  item1: 10270, count1: 1, item2: 10218, count2: 2, item3: 0, count3: 0, item4: 0, count4: 0, item5: 0, count5: 0, item6: 0, count6: 0,
  rewardBound: true, botRewards: false, humans: 3, bots: 5, humansOut: 2, botsOut: 4, humanWinners: 1, botWinners: 1,
};
const participantRow = {
  id: 9, eventId: 4, kind: 'H', account: 'hero', idPlayer: '0000042', characterName: 'Hero', botId: null, status: 'active',
  position: 1, opensAt: '1970-01-01T00:00:00.000Z', deadline: '1970-01-01T00:00:00.000Z', outReason: null, outPosition: null,
  joinedAt: '2026-11-29T14:50:00.000Z', endedAt: null, rewardId: null,
};
const questionRow = {
  id: 5, categoryId: 1, position: 1, questionId: 5, questionText: 'Test question 5', choice1: 'A5', choice2: 'B5', choice3: 'C5',
  choice4: 'D5', rightChoice: 1, explanation: 'Because 5.', recent: true, enabled: true, deleted: false, uses: 2,
  lastUsedAt: '2026-11-28T23:00:00.000Z',
};
const rewardRow = { id: 12, eventId: 4, idPlayer: '0000042', characterName: 'Hero', ...{ item1: 10270, count1: 1, item2: 0, count2: 0, item3: 0, count3: 0, item4: 0, count4: 0, item5: 0, count5: 0, item6: 0, count6: 0 }, bound: true, tries: 1 };
const settingsAnswer = [[{
  enabled: true, announceLeadMin: 15, preCountdownSec: 15, questionSec: 10, questionsPerEvent: 10, recentEvents: 5,
  rewardBound: false, botsEnabled: true, botsMin: 3, botsMax: 8, botChance: 100, botJoin: 'spread', botDelayMinMs: 1500,
  botDelayMaxMs: 7000, botRewards: false,
}], DEFAULT_QUIZ_SETTINGS.slots.map((s) => ({ id: s.id, slotTime: s.time, label: s.label, announceText: s.announceText, enabled: s.enabled })),
DEFAULT_QUIZ_SETTINGS.reward.map((r) => ({ itemId: r.itemId, itemCount: r.count }))];

const ANSWERS: Record<string, unknown[][]> = {
  usp_WebQuizSettings: settingsAnswer,
  usp_AdminQuizSettings: settingsAnswer,
  usp_WebQuizEnsureEvent: [[{ made: 1 }]],
  usp_WebQuizLiveEvents: [[{ ...eventRow, status: 'open', humans: null, bots: null, humansOut: null, botsOut: null, humanWinners: null, botWinners: null }]],
  usp_WebQuizLastEnded: [[eventRow]],
  usp_WebQuizTransition: [[{ changed: 1 }]],
  usp_WebQuizQuestionPool: [[questionRow]],
  usp_WebQuizStart: [[{ started: 1 }]],
  usp_WebQuizEventQuestions: [[questionRow]],
  usp_WebCodeCharacter: [[{ characterName: 'Hero' }]],
  usp_WebQuizEnsureBots: [[{ id: 1, label: 'QuizBot1' }]],
  usp_WebQuizJoin: [[{ result: 2, ...participantRow }]],
  usp_WebQuizParticipants: [[participantRow]],
  usp_WebQuizParticipantOf: [[participantRow]],
  usp_WebQuizAnswer: [[{ recorded: 1 }]],
  usp_WebQuizTimeOut: [[{ changed: 2 }]],
  usp_WebQuizFinish: [[{ finished: 1, humans: 3, bots: 5, humansOut: 2, botsOut: 4, humanWinners: 1, botWinners: 1 }]],
  usp_WebQuizAnnounce: [[{ made: 1 }]],
  usp_WebQuizAnnouncements: [[{ id: 1, eventId: 4, kind: 'soon', lineText: 'Soon!', announcedAt: '2026-11-29T14:45:00.000Z' }]],
  usp_WebQuizRegistered: [[{ registered: 8 }]],
  usp_AdminQuizPending: [[rewardRow]],
  usp_AdminQuizPendingOne: [[rewardRow]],
  usp_AdminQuizMailSend: [[{ result: 2, idPlayer: '0000042', characterName: 'Hero' }]],
  usp_AdminQuizMarkSent: [[{ changed: 1 }]],
  usp_AdminQuizMarkFailed: [[{ changed: 1 }]],
  usp_AdminQuizSettingsSave: [[{ result: 1 }]],
  usp_AdminQuizCategories: [[{ id: 1, categoryKey: 'general', name: 'General Knowledge', enabled: true, questions: 10 }]],
  usp_AdminQuizCategorySave: [[{ result: 1, id: 11 }]],
  usp_AdminQuizQuestions: [[questionRow]],
  usp_AdminQuizQuestionSave: [[{ result: -1, id: 5 }]],
  usp_AdminQuizQuestionDelete: [[{ result: 2 }]],
  usp_AdminQuizEvents: [[{ ...eventRow, rewardsSent: 1, rewardsWaiting: 0, rewardsFailed: 0 }]],
};

/** Every method of the three stores, once, through the fake runners; what each returned. */
async function runAll(): Promise<{ calls: Call[]; got: Record<string, unknown> }> {
  const calls: Call[] = [];
  const accounts = fakeRun('ACCOUNT_DBF', calls, ANSWERS);
  const characters = fakeRun('CHARACTER_01_DBF', calls, ANSWERS);
  const site = quizStoreOn(accounts, characters);
  const mail = quizMailStoreOn(accounts, characters);
  const admin = quizAdminStoreOn(accounts);
  const got: Record<string, unknown> = {};
  got.settings = await site.settings();
  got.ensureEvents = await site.ensureEvents([{ slotId: 3, label: 'Evening', date: '2026-11-29', time: '23:00', announceAt: T - 900_000, startAt: T }]);
  got.liveEvents = await site.liveEvents();
  got.lastEnded = await site.lastEnded();
  got.transitionOpen = await site.transition(4, 'scheduled', 'open', { questionSec: 10, questionsTotal: 10, reward: DEFAULT_QUIZ_SETTINGS.reward, rewardBound: true, botRewards: false, botsPlanned: 5 });
  got.transitionMiss = await site.transition(4, 'open', 'missed', { reason: 'late', endedAt: T, quizStartsAt: null, startedAt: T });
  got.questionPool = await site.questionPool(5);
  got.startEvent = await site.startEvent(4, { startedAt: T, quizStartsAt: T + 15_000, deadline: T + 25_000, questions: [
    { position: 1, questionId: 5, text: 'A <b> & c', choices: ['A5', 'B5', 'C5', 'D5'], right: 1, explanation: 'Because 5.' }] });
  got.eventQuestions = await site.eventQuestions(4);
  got.character = await site.character('hero', '0000042');
  got.ensureBots = await site.ensureBots(1);
  got.join = await site.join({ eventId: 4, kind: 'H', account: 'hero', idPlayer: '0000042', characterName: 'Hero', botId: null, joinedAt: T });
  got.participants = await site.participants(4);
  got.participantOf = await site.participantOf(4, 'hero');
  got.answerNext = await site.recordAnswer({ participantId: 9, position: 1, choice: 2, right: true, at: T, outcome: { kind: 'next', opensAt: T + 1500, deadline: T + 11_500 } });
  got.answerWin = await site.recordAnswer({ participantId: 9, position: 10, choice: 2, right: true, at: T, outcome: { kind: 'winner', reward: 'mail' } });
  got.timeOutDue = await site.timeOutDue(4, Number.MAX_SAFE_INTEGER, T);
  got.finishIfEmpty = await site.finishIfEmpty(4, T);
  got.announce = await site.announce(4, 'soon', 'Soon!', T);
  got.announcements = await site.announcements(T - 1_800_000);
  got.registered = await site.registered(4);
  got.pendingRewards = await mail.pendingRewards(50, 0);
  got.pendingReward = await mail.pendingReward(12);
  got.send = await mail.send(got.pendingReward as QuizRewardRow, 'Quiz reward #12', 'Congratulations!');
  got.markSent = await mail.markSent(12, T);
  got.markFailed = await mail.markFailed(12, 'down\r\nnow', T);
  got.adminSettings = await admin.settings();
  got.saveSettings = await admin.saveSettings(DEFAULT_QUIZ_SETTINGS);
  got.categories = await admin.categories();
  got.saveCategory = await admin.saveCategory({ name: 'Lore', enabled: true });
  got.questions = await admin.questions({ page: 2, perPage: 20, categoryId: 1, search: 'wolf' });
  got.saveQuestion = await admin.saveQuestion({ categoryId: 1, text: 'Test question 5', choices: ['A5', 'B5', 'C5', 'D5'], right: 1, explanation: 'Because 5.', enabled: true });
  got.deleteQuestion = await admin.deleteQuestion(5);
  got.events = await admin.events(1, 20);
  return { calls, got };
}

describe('the SQL stores', () => {
  it('call only procedures that exist, in their database, with declared parameters of the declared types', async () => {
    const { calls } = await runAll();
    const called = new Set(calls.map((c) => c.name));
    // every procedure of quiz.sql is used by a store
    for (const name of procedures) expect(called.has(name), name).toBe(true);
    for (const call of calls) {
      const source = call.name === 'usp_WebCodeCharacter' ? vip : quiz;
      const params = paramsOf(call.name, source);
      expect(databaseAt(source, source.indexOf(`CREATE PROCEDURE dbo.${call.name}\n`)), call.name).toBe(call.db);
      for (const [name, input] of call.inputs) {
        const param = params.get(name);
        expect(param, `${call.name} @${name}`).toBeDefined();
        expect(param!.output, `${call.name} @${name}`).toBe(false);
        expect(input.type, `${call.name} @${name}`).toBe(param!.type);
      }
      for (const [name, type] of call.outputs) {
        expect(params.get(name)?.output, `${call.name} @${name} OUTPUT`).toBe(true);
        expect(type, `${call.name} @${name}`).toBe(params.get(name)!.type);
      }
      for (const [name, param] of params) {
        if (param.output) expect(call.outputs.has(name), `${call.name} @${name} OUTPUT`).toBe(true);
        else if (!param.optional) expect(call.inputs.has(name), `${call.name} @${name}`).toBe(true);
      }
    }
  });

  it('read only columns the procedures answer with', () => {
    const events = ['usp_WebQuizLiveEvents', 'usp_WebQuizLastEnded', 'usp_AdminQuizEvents'];
    const readers: Record<string, string[]> = {
      eventOf: events, countsOf: [...events, 'usp_WebQuizFinish'],
      participantOf: ['usp_WebQuizJoin', 'usp_WebQuizParticipants', 'usp_WebQuizParticipantOf'],
      choicesOf: ['usp_WebQuizQuestionPool', 'usp_WebQuizEventQuestions', 'usp_AdminQuizQuestions'],
      poolQuestionOf: ['usp_WebQuizQuestionPool'], eventQuestionOf: ['usp_WebQuizEventQuestions'],
      announcementOf: ['usp_WebQuizAnnouncements'], slotOf: ['usp_WebQuizSettings'], settingsOf: ['usp_WebQuizSettings'],
      rewardRowOf: ['usp_AdminQuizPending', 'usp_AdminQuizPendingOne'], categoryOf: ['usp_AdminQuizCategories'],
      adminQuestionOf: ['usp_AdminQuizQuestions'], adminEventOf: ['usp_AdminQuizEvents'],
    };
    for (const [reader, names] of Object.entries(readers)) {
      const start = storeSource.search(new RegExp(`(function ${reader}\\(|const ${reader} = )`));
      expect(start, reader).toBeGreaterThanOrEqual(0);
      const rest = storeSource.slice(start);
      const text = rest.startsWith('function') ? rest.slice(0, rest.indexOf('\n}\n')) : rest.slice(0, rest.indexOf('\n'));
      const columns = [...new Set([...text.matchAll(/\b[ri]\.(\w+)/g)].map((m) => m[1]!))];
      expect(columns.length, reader).toBeGreaterThan(0);
      for (const name of names) {
        for (const column of columns) expect(body(name), `${reader}: ${name} answers ${column}`).toMatch(new RegExp(`\\b${column}\\b`));
      }
    }
    // the stacks are read as item1/count1 .. item6/count6
    for (const name of [...events, 'usp_AdminQuizPending', 'usp_AdminQuizPendingOne']) {
      for (let i = 1; i <= 6; i++) expect(body(name), name).toContain(`.item${i}, `);
    }
    // the one-value answers
    const answers: Array<[string, string]> = [['usp_WebQuizTransition', 'changed'], ['usp_WebQuizStart', 'started'],
      ['usp_WebQuizJoin', 'result'], ['usp_WebQuizAnswer', 'recorded'], ['usp_WebQuizTimeOut', 'changed'],
      ['usp_WebQuizFinish', 'finished'], ['usp_WebQuizRegistered', 'registered'], ['usp_AdminQuizMailSend', 'result'],
      ['usp_AdminQuizSettingsSave', 'result'], ['usp_AdminQuizCategorySave', 'id'], ['usp_AdminQuizQuestionSave', 'id'],
      ['usp_AdminQuizQuestionDelete', 'result']];
    for (const [name, column] of answers) expect(body(name), name).toContain(` AS ${column}`);
    expect(body('usp_WebCodeCharacter', vip)).toContain('AS characterName');
  });

  it('send the engine\'s times as UTC text and map the answers back', async () => {
    const { calls, got } = await runAll();
    const of = (name: string, n = 0): Call => calls.filter((c) => c.name === name)[n]!;
    expect(of('usp_WebQuizEnsureEvent').inputs.get('startAt')?.value).toBe('2026-11-28T23:00:00.000Z');
    expect(of('usp_WebQuizEnsureEvent').inputs.get('eventDate')?.value).toBe('2026-11-29');
    // the sweep's "everyone" stays inside datetime2
    expect(of('usp_WebQuizTimeOut').inputs.get('before')?.value).toBe('9999-12-31T23:59:59.999Z');

    // a patch writes only its fields: the open snapshot's six stacks, the miss's reason, end and a cleared time
    const open = of('usp_WebQuizTransition', 0).inputs;
    expect(open.get('setReward')?.value).toBe(true);
    expect([1, 2, 3, 4, 5, 6].map((i) => [open.get(`item${i}`)?.value, open.get(`count${i}`)?.value]))
      .toEqual([[20283, 5], [0, 0], [0, 0], [0, 0], [0, 0], [0, 0]]);
    expect(open.get('setBotsPlanned')?.value).toBe(true);
    expect(open.has('setReason')).toBe(false);
    const miss = of('usp_WebQuizTransition', 1).inputs;
    expect(miss.get('reason')?.value).toBe('late');
    expect(miss.get('endedAt')?.value).toBe(iso(T));
    expect(miss.get('setQuizStartsAt')?.value).toBe(true);
    expect(miss.get('quizStartsAt')?.value).toBeNull();
    expect(miss.has('setReward')).toBe(false);

    const next = of('usp_WebQuizAnswer', 0).inputs;
    expect([next.get('outcome')?.value, next.get('opensAt')?.value, next.get('reward')?.value]).toEqual(['next', iso(T + 1500), null]);
    const win = of('usp_WebQuizAnswer', 1).inputs;
    expect([win.get('outcome')?.value, win.get('opensAt')?.value, win.get('reward')?.value]).toEqual(['winner', null, 'mail']);
    expect(of('usp_WebQuizStart').inputs.get('questions')?.value)
      .toBe('<q p="1" id="5" r="1"><t>A &lt;b&gt; &amp; c</t><c>A5</c><c>B5</c><c>C5</c><c>D5</c><e>Because 5.</e></q>');
    expect(of('usp_AdminQuizMarkFailed').inputs.get('error')?.value).toBe('down now');
    expect(of('usp_AdminQuizMailSend').inputs.get('bound')?.value).toBe(true);
    expect(of('usp_AdminQuizQuestions').inputs.get('offset')?.value).toBe(20);
    expect(of('usp_AdminQuizEvents').inputs.get('offset')?.value).toBe(0);

    expect(got.settings).toEqual(DEFAULT_QUIZ_SETTINGS);
    expect(got.adminSettings).toEqual(DEFAULT_QUIZ_SETTINGS);
    expect(got.lastEnded).toEqual({
      id: 4, slotId: 3, label: 'Evening', date: '2026-11-29', time: '23:00', announceAt: Date.UTC(2026, 10, 29, 14, 45),
      startAt: Date.UTC(2026, 10, 29, 15), quizStartsAt: Date.UTC(2026, 10, 29, 15, 0, 15), startedAt: Date.UTC(2026, 10, 29, 15, 0, 0, 120),
      endedAt: Date.UTC(2026, 10, 29, 15, 2, 10, 500), status: 'done', reason: null, botsPlanned: 5, questionSec: 10, questionsTotal: 10,
      reward: [{ itemId: 10270, count: 1 }, { itemId: 10218, count: 2 }], rewardBound: true, botRewards: false,
      counts: { humans: 3, bots: 5, humansOut: 2, botsOut: 4, humanWinners: 1, botWinners: 1 },
    });
    expect((got.liveEvents as Array<{ counts: unknown }>)[0]!.counts).toBeNull();
    expect(got.join).toEqual({ repeat: true, participant: {
      id: 9, eventId: 4, kind: 'H', account: 'hero', idPlayer: '0000042', characterName: 'Hero', botId: null, status: 'active',
      position: 1, opensAt: 0, deadline: 0, outReason: null, outPosition: null, joinedAt: Date.UTC(2026, 10, 29, 14, 50), endedAt: null, rewardId: null,
    } });
    expect(got.questionPool).toEqual([{ id: 5, categoryId: 1, text: 'Test question 5', choices: ['A5', 'B5', 'C5', 'D5'], right: 1, explanation: 'Because 5.', recent: true }]);
    expect(got.eventQuestions).toEqual([{ position: 1, questionId: 5, text: 'Test question 5', choices: ['A5', 'B5', 'C5', 'D5'], right: 1, explanation: 'Because 5.' }]);
    expect([got.character, got.startEvent, got.answerNext, got.timeOutDue, got.registered]).toEqual(['Hero', true, true, 2, 8]);
    expect(got.finishIfEmpty).toEqual({ humans: 3, bots: 5, humansOut: 2, botsOut: 4, humanWinners: 1, botWinners: 1 });
    expect(got.announcements).toEqual([{ id: 1, eventId: 4, kind: 'soon', text: 'Soon!', at: Date.UTC(2026, 10, 29, 14, 45) }]);
    expect(got.pendingReward).toEqual({ id: 12, eventId: 4, idPlayer: '0000042', characterName: 'Hero', items: [{ itemId: 10270, count: 1 }], bound: true, tries: 1 });
    expect(got.send).toEqual({ result: 1 });
    expect(got.categories).toEqual([{ id: 1, key: 'general', name: 'General Knowledge', enabled: true, questions: 10 }]);
    expect(got.saveCategory).toBe(11);
    expect(got.questions).toEqual({ total: 7, rows: [{ id: 5, categoryId: 1, text: 'Test question 5', choices: ['A5', 'B5', 'C5', 'D5'], right: 1,
      explanation: 'Because 5.', enabled: true, deleted: false, uses: 2, lastUsedAt: Date.UTC(2026, 10, 28, 23) }] });
    expect(got.saveQuestion).toBe('duplicate');
    expect(got.deleteQuestion).toBe('hidden');
    expect((got.events as { rows: Array<{ rewardsSent: number }>; total: number }).rows[0]!.rewardsSent).toBe(1);
  });

  it('map a refused join to null and a refused answer to false', async () => {
    const calls: Call[] = [];
    const run = fakeRun('ACCOUNT_DBF', calls, { usp_WebQuizJoin: [[{ result: 0 }]], usp_WebQuizAnswer: [[{ recorded: 0 }]], usp_WebQuizFinish: [[{ finished: 0 }]] });
    const store = quizStoreOn(run, run);
    expect(await store.join({ eventId: 4, kind: 'B', account: null, idPlayer: null, characterName: 'QuizBot1', botId: 1, joinedAt: T })).toBeNull();
    expect(await store.recordAnswer({ participantId: 9, position: 1, choice: 0, right: false, at: T, outcome: { kind: 'out' } })).toBe(false);
    expect(await store.finishIfEmpty(4, T)).toBeNull();
    const bad = quizStoreOn(fakeRun('ACCOUNT_DBF', calls, { usp_WebQuizAnswer: [[{ recorded: -3 }]] }), run);
    await expect(bad.recordAnswer({ participantId: 9, position: 1, choice: 0, right: false, at: T, outcome: { kind: 'out' } })).rejects.toThrow(/-3/);
  });
});

describe('the times and the xml', () => {
  it('sends epoch milliseconds as UTC text and reads them back, with or without the fraction', () => {
    expect(isoOf(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(isoOf(T + 123)).toBe('2026-11-28T23:00:00.123Z');
    expect(isoOf(Number.MAX_SAFE_INTEGER)).toBe('9999-12-31T23:59:59.999Z');
    expect(() => isoOf(Number.NaN)).toThrow();
    expect(msOf(isoOf(T + 123))).toBe(T + 123);
    expect(msOf('2026-11-28T23:00:00Z')).toBe(T);
    expect(msOf('2026-11-28T23:00:00')).toBe(T);
    expect(msOf('2026-11-28T23:00:00.1234567Z')).toBe(T + 123);
    expect(msOf('2026-11-28T23:00:00.5Z')).toBe(T + 500);
    expect(msOf(new Date(T))).toBe(T);
    expect(() => msOf('28/11/2026')).toThrow();
    expect(() => msOf(null)).toThrow();
  });

  it('escapes the text it puts in xml', () => {
    expect(xmlText('a < b && c > d\u0001')).toBe('a &lt; b &amp;&amp; c &gt; d');
    // F7: a lone surrogate half (either one, at either end or inside) and U+FFFE / U+FFFF are left out; a pair stays
    expect(xmlText('x\uD83Dy\uDCE2z￾￿📢\uD83D')).toBe('xyz📢');
    expect(xmlText('\uDCE2📢\uD83D')).toBe('📢');
    expect(slotsXml([{ id: 1, time: '07:00', label: 'Morning & co', announceText: '📢 <go>', enabled: false }]))
      .toBe('<s id="1" time="07:00" on="0"><l>Morning &amp; co</l><a>📢 &lt;go&gt;</a></s>');
    expect(() => slotsXml([{ id: 1, time: '7:00" x="', label: 'x', announceText: 'y', enabled: true }])).toThrow();
    expect(() => questionsXml([{ position: 1.5, questionId: 1, text: 't', choices: ['a', 'b', 'c', 'd'], right: 0, explanation: 'e' }])).toThrow();
  });
});
