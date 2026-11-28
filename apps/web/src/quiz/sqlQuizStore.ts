// Quiz Event's SQL Server stores (apps/web/sql/quiz.sql, 2026-11-28): the engine's, as `flyffweb_site` (ACCOUNT_DBF,
// and CHARACTER_01_DBF's usp_WebCodeCharacter for the join's character), the reward mails', as `flyffweb_admin`
// (ACCOUNT_DBF for the waiting rewards, CHARACTER_01_DBF for usp_AdminQuizMailSend), and the panel's Quiz tab's, as
// `flyffweb_admin` (ACCOUNT_DBF). Typed parameters only; the start's questions and the settings' slots go as xml text.
// Times are epoch milliseconds here and UTC text ending in Z on the way (isoOf / msOf). Checked by the owner's run in
// the VM, as the other SQL stores are; quizSql.test.ts checks every call against the procedures' parameters.

import sql from 'mssql';
import type { AdminConfig } from '../admin/config';
import type { WebConfig } from '../config';
import { lazyPool } from '../sqlAccountStore';
import type {
  AdminQuestion, AdminQuizEvent, EventPatch, QuizAdminStore, QuizCategory, QuizMailStore, QuizRewardRow, QuizStore,
} from './quizStore';
import type {
  AnnouncementKind, ChoiceIndex, Choices, EventQuestion, PoolQuestion, QuizAnnouncement, QuizCounts, QuizEvent,
  QuizEventStatus, QuizItem, QuizKind, QuizOutReason, QuizParticipant, QuizParticipantStatus, QuizSettings, QuizSlot,
} from './quizTypes';

type Row = Record<string, unknown>;
/** Runs one procedure with its inputs (a test gives its own). */
export type QuizRun = (name: string, inputs?: (r: sql.Request) => sql.Request) => Promise<sql.IProcedureResult<Row>>;
type Closable<T> = T & { close(): Promise<void> };

/** The most item stacks a reward holds (the procedures' @item1..@item6). */
export const QUIZ_ITEM_SLOTS = 6;

/** datetime2's last millisecond: a later time (the sweep's "everyone", Number.MAX_SAFE_INTEGER) is sent as this. */
const LAST_MS = Date.UTC(9999, 11, 31, 23, 59, 59, 999);
const UTC_TEXT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?Z?$/;

/** Epoch milliseconds as the UTC text the procedures take (2026-11-28T23:00:00.000Z), kept inside datetime2's range. */
export function isoOf(ms: number): string {
  if (Number.isNaN(ms)) throw new Error('not a time: NaN');
  return new Date(Math.min(Math.max(Math.round(ms), 0), LAST_MS)).toISOString();
}

/** The procedures' UTC text (with or without the milliseconds and the Z) as epoch milliseconds. */
export function msOf(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  const m = UTC_TEXT.exec(String(value ?? '').trim());
  if (m === null) throw new Error(`not a UTC time: ${String(value)}`);
  const ms = Number((m[7] ?? '').padEnd(3, '0').slice(0, 3));
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), ms);
}

const msOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : msOf(value));
/** A char column's text (padded by SQL Server): trimmed. */
const text = (value: unknown): string => String(value ?? '').trim();
const textOrNull = (value: unknown): string | null => (value === null || value === undefined ? null : String(value).trim());
/** An nvarchar column's text as it is. */
const words = (value: unknown): string => String(value ?? '');
const num = (value: unknown): number => Number(value ?? 0);
const numOrNull = (value: unknown): number | null => (value === null || value === undefined ? null : Number(value));
const bool = (value: unknown): boolean => value === true || value === 1;

function oneOf<T extends string>(value: unknown, allowed: readonly T[], what: string): T {
  const v = text(value);
  if (!(allowed as readonly string[]).includes(v)) throw new Error(`unexpected quiz ${what} ${JSON.stringify(v)}`);
  return v as T;
}

function choiceOf(value: unknown): ChoiceIndex {
  const n = num(value);
  if (n !== 0 && n !== 1 && n !== 2 && n !== 3) throw new Error(`unexpected quiz choice index ${n}`);
  return n;
}

const EVENT_STATUSES: readonly QuizEventStatus[] = ['scheduled', 'open', 'running', 'done', 'cancelled', 'missed'];
const PARTICIPANT_STATUSES: readonly QuizParticipantStatus[] = ['active', 'out', 'winner'];
const OUT_REASONS: readonly QuizOutReason[] = ['wrong', 'timeout'];
const KINDS: readonly QuizKind[] = ['H', 'B'];
const ANNOUNCEMENT_KINDS: readonly AnnouncementKind[] = ['soon', 'end', 'cancel', 'missed'];

function rowsOf(result: sql.IProcedureResult<Row>, index = 0): Row[] {
  return (result.recordsets[index] ?? (index === 0 ? result.recordset : undefined) ?? []) as Row[];
}

const firstRow = (result: sql.IProcedureResult<Row>): Row => rowsOf(result)[0] ?? {};

/** A page procedure's `@total` OUTPUT. */
const totalOf = (result: sql.IProcedureResult<Row>): number => num((result.output as Row | undefined)?.total);

/**
 * Text safe inside an xml element; the characters xml cannot hold are left out: the control characters, a lone half of a
 * surrogate pair (an emoji's two halves together stay), U+FFFE and U+FFFF.
 */
export function xmlText(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function whole(value: number, what: string): number {
  if (!Number.isInteger(value)) throw new Error(`quiz ${what} is not a whole number: ${value}`);
  return value;
}

/** The start's questions for usp_WebQuizStart's @questions. */
export function questionsXml(questions: EventQuestion[]): string {
  return questions.map((q) => `<q p="${whole(q.position, 'position')}" id="${whole(q.questionId, 'question id')}" r="${choiceOf(q.right)}">`
    + `<t>${xmlText(q.text)}</t>${q.choices.map((c) => `<c>${xmlText(c)}</c>`).join('')}<e>${xmlText(q.explanation)}</e></q>`).join('');
}

/** The settings' slots for usp_AdminQuizSettingsSave's @slots. */
export function slotsXml(slots: QuizSlot[]): string {
  return slots.map((s) => {
    if (!/^\d{2}:\d{2}$/.test(s.time)) throw new Error(`quiz slot time ${JSON.stringify(s.time)} is not HH:MM`);
    return `<s id="${whole(s.id, 'slot id')}" time="${s.time}" on="${s.enabled ? 1 : 0}"><l>${xmlText(s.label)}</l><a>${xmlText(s.announceText)}</a></s>`;
  }).join('');
}

/** @item1/@count1 .. @item6/@count6 (the slots left out are 0). */
function itemInputs(r: sql.Request, items: QuizItem[]): sql.Request {
  if (items.length > QUIZ_ITEM_SLOTS) throw new Error(`a quiz reward holds at most ${QUIZ_ITEM_SLOTS} stacks, not ${items.length}`);
  for (let i = 0; i < QUIZ_ITEM_SLOTS; i++) {
    r.input(`item${i + 1}`, sql.Int, items[i]?.itemId ?? 0).input(`count${i + 1}`, sql.Int, items[i]?.count ?? 0);
  }
  return r;
}

/** The six stack columns (item1/count1 ..) of an event or a reward row: the stacks that are there. */
function itemsOf(r: Row): QuizItem[] {
  const items: QuizItem[] = [];
  for (let i = 1; i <= QUIZ_ITEM_SLOTS; i++) {
    const itemId = num(r[`item${i}`]);
    const count = num(r[`count${i}`]);
    if (itemId > 0 && count > 0) items.push({ itemId, count });
  }
  return items;
}

function countsOf(r: Row): QuizCounts | null {
  if (r.humans === null || r.humans === undefined) return null;
  return {
    humans: num(r.humans), bots: num(r.bots), humansOut: num(r.humansOut), botsOut: num(r.botsOut),
    humanWinners: num(r.humanWinners), botWinners: num(r.botWinners),
  };
}

/** One row of usp_WebQuizLiveEvents / usp_WebQuizLastEnded / usp_AdminQuizEvents. */
export function eventOf(r: Row): QuizEvent {
  return {
    id: num(r.id), slotId: num(r.slotId), label: words(r.label), date: text(r.eventDate), time: text(r.slotTime),
    announceAt: msOf(r.announceAt), startAt: msOf(r.startAt), quizStartsAt: msOrNull(r.quizStartsAt),
    startedAt: msOrNull(r.startedAt), endedAt: msOrNull(r.endedAt), status: oneOf(r.status, EVENT_STATUSES, 'event status'),
    reason: textOrNull(r.reason), botsPlanned: num(r.botsPlanned), questionSec: num(r.questionSec),
    questionsTotal: num(r.questionsTotal), reward: itemsOf(r), rewardBound: bool(r.rewardBound), botRewards: bool(r.botRewards),
    counts: countsOf(r),
  };
}

/** One row of usp_WebQuizJoin / usp_WebQuizParticipants / usp_WebQuizParticipantOf. */
export function participantOf(r: Row): QuizParticipant {
  return {
    id: num(r.id), eventId: num(r.eventId), kind: oneOf(r.kind, KINDS, 'kind'), account: textOrNull(r.account),
    idPlayer: textOrNull(r.idPlayer), characterName: textOrNull(r.characterName), botId: numOrNull(r.botId),
    status: oneOf(r.status, PARTICIPANT_STATUSES, 'participant status'), position: num(r.position),
    opensAt: msOf(r.opensAt), deadline: msOf(r.deadline),
    outReason: r.outReason === null || r.outReason === undefined ? null : oneOf(r.outReason, OUT_REASONS, 'out reason'),
    outPosition: numOrNull(r.outPosition), joinedAt: msOf(r.joinedAt), endedAt: msOrNull(r.endedAt), rewardId: numOrNull(r.rewardId),
  };
}

const choicesOf = (r: Row): Choices => [words(r.choice1), words(r.choice2), words(r.choice3), words(r.choice4)];

/** One row of usp_WebQuizQuestionPool. */
export function poolQuestionOf(r: Row): PoolQuestion {
  return {
    id: num(r.id), categoryId: num(r.categoryId), text: words(r.questionText), choices: choicesOf(r), right: choiceOf(r.rightChoice),
    explanation: words(r.explanation), recent: bool(r.recent),
  };
}

/** One row of usp_WebQuizEventQuestions. */
export function eventQuestionOf(r: Row): EventQuestion {
  return {
    position: num(r.position), questionId: num(r.questionId), text: words(r.questionText), choices: choicesOf(r),
    right: choiceOf(r.rightChoice), explanation: words(r.explanation),
  };
}

/** One row of usp_WebQuizAnnouncements. */
export function announcementOf(r: Row): QuizAnnouncement {
  return { id: num(r.id), eventId: num(r.eventId), kind: oneOf(r.kind, ANNOUNCEMENT_KINDS, 'announcement kind'), text: words(r.lineText), at: msOf(r.announcedAt) };
}

function slotOf(r: Row): QuizSlot {
  return { id: num(r.id), time: text(r.slotTime), label: words(r.label), announceText: words(r.announceText), enabled: bool(r.enabled) };
}

/** usp_WebQuizSettings' three answers: the row, the slots, the reward's stacks. */
export function settingsOf(result: sql.IProcedureResult<Row>): QuizSettings {
  const r = rowsOf(result, 0)[0];
  if (r === undefined) throw new Error('the quiz settings row is missing (run quiz.sql)');
  return {
    enabled: bool(r.enabled), slots: rowsOf(result, 1).map(slotOf), announceLeadMin: num(r.announceLeadMin),
    preCountdownSec: num(r.preCountdownSec), questionSec: num(r.questionSec), questionsPerEvent: num(r.questionsPerEvent),
    recentEvents: num(r.recentEvents), reward: rowsOf(result, 2).map((i) => ({ itemId: num(i.itemId), count: num(i.itemCount) })),
    rewardBound: bool(r.rewardBound), botsEnabled: bool(r.botsEnabled), botsMin: num(r.botsMin), botsMax: num(r.botsMax),
    botChance: num(r.botChance), botJoin: oneOf(r.botJoin, ['spread', 'start'] as const, 'bot join'),
    botDelayMinMs: num(r.botDelayMinMs), botDelayMaxMs: num(r.botDelayMaxMs), botRewards: bool(r.botRewards),
  };
}

/** One row of usp_AdminQuizPending / usp_AdminQuizPendingOne. */
export function rewardRowOf(r: Row): QuizRewardRow {
  return {
    id: num(r.id), eventId: num(r.eventId), idPlayer: text(r.idPlayer), characterName: words(r.characterName), items: itemsOf(r),
    bound: bool(r.bound), tries: num(r.tries),
  };
}

/** One row of usp_AdminQuizCategories. */
export function categoryOf(r: Row): QuizCategory {
  return { id: num(r.id), key: text(r.categoryKey), name: words(r.name), enabled: bool(r.enabled), questions: num(r.questions) };
}

/** One row of usp_AdminQuizQuestions. */
export function adminQuestionOf(r: Row): AdminQuestion {
  return {
    id: num(r.id), categoryId: num(r.categoryId), text: words(r.questionText), choices: choicesOf(r), right: choiceOf(r.rightChoice),
    explanation: words(r.explanation), enabled: bool(r.enabled), deleted: bool(r.deleted), uses: num(r.uses),
    lastUsedAt: msOrNull(r.lastUsedAt),
  };
}

/** One row of usp_AdminQuizEvents. */
export function adminEventOf(r: Row): AdminQuizEvent {
  return { ...eventOf(r), rewardsSent: num(r.rewardsSent), rewardsWaiting: num(r.rewardsWaiting), rewardsFailed: num(r.rewardsFailed) };
}

function runner(pool: ReturnType<typeof lazyPool>): QuizRun {
  return async (name, inputs = (r) => r) => inputs((await pool.get()).request()).execute(`dbo.${name}`);
}

/** usp_WebQuizTransition's inputs for a patch: each field there goes with its @setX = 1. */
function patchInputs(r: sql.Request, patch: EventPatch): sql.Request {
  const time = (key: 'quizStartsAt' | 'startedAt' | 'endedAt', flag: string): void => {
    const value = patch[key];
    if (value === undefined) return;
    r.input(flag, sql.Bit, true).input(key, sql.VarChar(30), value === null ? null : isoOf(value));
  };
  const int = (key: 'botsPlanned' | 'questionSec' | 'questionsTotal', flag: string): void => {
    const value = patch[key];
    if (value !== undefined) r.input(flag, sql.Bit, true).input(key, sql.Int, value);
  };
  const bit = (key: 'rewardBound' | 'botRewards', flag: string): void => {
    const value = patch[key];
    if (value !== undefined) r.input(flag, sql.Bit, true).input(key, sql.Bit, value);
  };
  time('quizStartsAt', 'setQuizStartsAt');
  time('startedAt', 'setStartedAt');
  time('endedAt', 'setEndedAt');
  if (patch.reason !== undefined) r.input('setReason', sql.Bit, true).input('reason', sql.VarChar(20), patch.reason);
  int('botsPlanned', 'setBotsPlanned');
  int('questionSec', 'setQuestionSec');
  int('questionsTotal', 'setQuestionsTotal');
  if (patch.reward !== undefined) itemInputs(r.input('setReward', sql.Bit, true), patch.reward);
  bit('rewardBound', 'setRewardBound');
  bit('botRewards', 'setBotRewards');
  return r;
}

/** The engine's store on two runners (ACCOUNT_DBF and CHARACTER_01_DBF, as `flyffweb_site`). */
export function quizStoreOn(runAccounts: QuizRun, runCharacters: QuizRun): QuizStore {
  const participantsOf = (result: sql.IProcedureResult<Row>): QuizParticipant[] => rowsOf(result).map(participantOf);
  return {
    async settings() {
      return settingsOf(await runAccounts('usp_WebQuizSettings'));
    },
    async ensureEvents(events) {
      // one at a time: each is its own conditional insert, so a failure part way leaves the others right
      for (const e of events) {
        await runAccounts('usp_WebQuizEnsureEvent', (r) => r
          .input('slotId', sql.Int, e.slotId)
          .input('label', sql.NVarChar(40), e.label)
          .input('eventDate', sql.VarChar(10), e.date)
          .input('slotTime', sql.Char(5), e.time)
          .input('announceAt', sql.VarChar(30), isoOf(e.announceAt))
          .input('startAt', sql.VarChar(30), isoOf(e.startAt)));
      }
    },
    async liveEvents() {
      return rowsOf(await runAccounts('usp_WebQuizLiveEvents')).map(eventOf);
    },
    async lastEnded() {
      const row = rowsOf(await runAccounts('usp_WebQuizLastEnded'))[0];
      return row === undefined ? undefined : eventOf(row);
    },
    async transition(eventId, from, to, patch) {
      const row = firstRow(await runAccounts('usp_WebQuizTransition', (r) => patchInputs(r
        .input('eventId', sql.Int, eventId)
        .input('from', sql.VarChar(10), from)
        .input('to', sql.VarChar(10), to), patch)));
      return num(row.changed) > 0;
    },
    async questionPool(recentEvents) {
      return rowsOf(await runAccounts('usp_WebQuizQuestionPool', (r) => r.input('recentEvents', sql.Int, recentEvents))).map(poolQuestionOf);
    },
    async startEvent(eventId, s) {
      const row = firstRow(await runAccounts('usp_WebQuizStart', (r) => r
        .input('eventId', sql.Int, eventId)
        .input('startedAt', sql.VarChar(30), isoOf(s.startedAt))
        .input('quizStartsAt', sql.VarChar(30), isoOf(s.quizStartsAt))
        .input('deadline', sql.VarChar(30), isoOf(s.deadline))
        .input('questions', sql.Xml, questionsXml(s.questions))));
      return num(row.started) === 1;
    },
    async eventQuestions(eventId) {
      return rowsOf(await runAccounts('usp_WebQuizEventQuestions', (r) => r.input('eventId', sql.Int, eventId))).map(eventQuestionOf);
    },
    async character(account, idPlayer) {
      const row = rowsOf(await runCharacters('usp_WebCodeCharacter', (r) => r
        .input('account', sql.VarChar(32), account)
        .input('idPlayer', sql.Char(7), idPlayer)))[0];
      return row === undefined ? undefined : text(row.characterName);
    },
    async ensureBots(count) {
      return rowsOf(await runAccounts('usp_WebQuizEnsureBots', (r) => r.input('count', sql.Int, count)))
        .map((r) => ({ id: num(r.id), label: words(r.label) }));
    },
    async join(p) {
      const row = firstRow(await runAccounts('usp_WebQuizJoin', (r) => r
        .input('eventId', sql.Int, p.eventId)
        .input('kind', sql.Char(1), p.kind)
        .input('account', sql.VarChar(32), p.account)
        .input('idPlayer', sql.Char(7), p.idPlayer)
        .input('characterName', sql.NVarChar(32), p.characterName)
        .input('botId', sql.Int, p.botId)
        .input('joinedAt', sql.VarChar(30), isoOf(p.joinedAt))));
      const result = num(row.result);
      if (result === 0) return null;
      if (result !== 1 && result !== 2) throw new Error(`unexpected quiz join answer ${result}`);
      return { participant: participantOf(row), repeat: result === 2 };
    },
    async participants(eventId) {
      return participantsOf(await runAccounts('usp_WebQuizParticipants', (r) => r.input('eventId', sql.Int, eventId)));
    },
    async participantOf(eventId, account) {
      return participantsOf(await runAccounts('usp_WebQuizParticipantOf', (r) => r
        .input('eventId', sql.Int, eventId)
        .input('account', sql.VarChar(32), account)))[0];
    },
    async recordAnswer(a) {
      const o = a.outcome;
      const row = firstRow(await runAccounts('usp_WebQuizAnswer', (r) => r
        .input('participantId', sql.Int, a.participantId)
        .input('position', sql.Int, a.position)
        .input('choice', sql.TinyInt, a.choice)
        .input('right', sql.Bit, a.right)
        .input('at', sql.VarChar(30), isoOf(a.at))
        .input('outcome', sql.VarChar(10), o.kind)
        .input('opensAt', sql.VarChar(30), o.kind === 'next' ? isoOf(o.opensAt) : null)
        .input('deadline', sql.VarChar(30), o.kind === 'next' ? isoOf(o.deadline) : null)
        .input('reward', sql.VarChar(10), o.kind === 'winner' ? o.reward : null)));
      const recorded = num(row.recorded);
      if (recorded === 1) return true;
      if (recorded === 0) return false;
      throw new Error(`unexpected quiz answer ${recorded}`);
    },
    async timeOutDue(eventId, before, at) {
      return num(firstRow(await runAccounts('usp_WebQuizTimeOut', (r) => r
        .input('eventId', sql.Int, eventId)
        .input('before', sql.VarChar(30), isoOf(before))
        .input('at', sql.VarChar(30), isoOf(at)))).changed);
    },
    async finishIfEmpty(eventId, at) {
      const row = firstRow(await runAccounts('usp_WebQuizFinish', (r) => r
        .input('eventId', sql.Int, eventId)
        .input('at', sql.VarChar(30), isoOf(at))));
      return num(row.finished) === 1 ? countsOf(row) : null;
    },
    async announce(eventId, kind, lineText, at) {
      await runAccounts('usp_WebQuizAnnounce', (r) => r
        .input('eventId', sql.Int, eventId)
        .input('kind', sql.VarChar(10), kind)
        .input('text', sql.NVarChar(400), lineText)
        .input('at', sql.VarChar(30), isoOf(at)));
    },
    async announcements(since) {
      return rowsOf(await runAccounts('usp_WebQuizAnnouncements', (r) => r.input('since', sql.VarChar(30), isoOf(since)))).map(announcementOf);
    },
    async registered(eventId) {
      return num(firstRow(await runAccounts('usp_WebQuizRegistered', (r) => r.input('eventId', sql.Int, eventId))).registered);
    },
  };
}

export function sqlQuizStore(settings: WebConfig['sql']): Closable<QuizStore> {
  const accounts = lazyPool(settings, settings.accountDatabase);
  const characters = lazyPool(settings, settings.characterDatabase);
  return {
    ...quizStoreOn(runner(accounts), runner(characters)),
    close: async () => { await Promise.all([accounts.close(), characters.close()]); },
  };
}

/** The reward mails' store on two runners (ACCOUNT_DBF and CHARACTER_01_DBF, as `flyffweb_admin`). */
export function quizMailStoreOn(runAccounts: QuizRun, runCharacters: QuizRun): QuizMailStore {
  return {
    async pendingRewards(limit, afterId) {
      return rowsOf(await runAccounts('usp_AdminQuizPending', (r) => r.input('max', sql.Int, limit).input('afterId', sql.Int, afterId))).map(rewardRowOf);
    },
    async pendingReward(id) {
      const row = rowsOf(await runAccounts('usp_AdminQuizPendingOne', (r) => r.input('rewardId', sql.Int, id)))[0];
      return row === undefined ? undefined : rewardRowOf(row);
    },
    async send(reward, title, mailText) {
      const row = firstRow(await runCharacters('usp_AdminQuizMailSend', (r) => itemInputs(r
        .input('rewardId', sql.Int, reward.id)
        .input('idPlayer', sql.Char(7), reward.idPlayer)
        .input('title', sql.VarChar(128), title)
        .input('text', sql.VarChar(255), mailText)
        .input('bound', sql.Bit, reward.bound), reward.items)));
      const result = num(row.result);
      // 2: written before (a run twice at once, or a mark lost after the mails): nothing more to write
      if (result === 1 || result === 2) return { result: 1 };
      if (result === 0) return { result: 0 };
      throw new Error(`unexpected quiz mail answer ${result}`);
    },
    async markSent(id, at) {
      await runAccounts('usp_AdminQuizMarkSent', (r) => r.input('rewardId', sql.Int, id).input('at', sql.VarChar(30), isoOf(at)));
    },
    async markFailed(id, error, at) {
      await runAccounts('usp_AdminQuizMarkFailed', (r) => r
        .input('rewardId', sql.Int, id)
        .input('error', sql.NVarChar(200), error.replace(/[\r\n]+/g, ' ').slice(0, 200))
        .input('at', sql.VarChar(30), isoOf(at)));
    },
  };
}

export function sqlQuizMailStore(settings: WebConfig['sql'], login: AdminConfig['sql']): Closable<QuizMailStore> {
  const asAdmin = { ...settings, user: login.user, password: login.password };
  const accounts = lazyPool(asAdmin, settings.accountDatabase);
  const characters = lazyPool(asAdmin, settings.characterDatabase);
  return {
    ...quizMailStoreOn(runner(accounts), runner(characters)),
    close: async () => { await Promise.all([accounts.close(), characters.close()]); },
  };
}

/** usp_AdminQuizQuestionSave's refusals; -1 (the text is there) is the 'duplicate' answer. */
const QUESTION_REFUSALS: Record<number, string> = { [-2]: 'no such category', [-3]: 'an empty or bad value', [-4]: 'no such question' };

/** The panel's store on one runner (ACCOUNT_DBF, as `flyffweb_admin`). Pages are counted from 1. */
export function quizAdminStoreOn(run: QuizRun): QuizAdminStore {
  const offsetOf = (page: number, perPage: number): number => (Math.max(1, Math.floor(page)) - 1) * perPage;
  return {
    async settings() {
      return settingsOf(await run('usp_AdminQuizSettings'));
    },
    async saveSettings(s) {
      const row = firstRow(await run('usp_AdminQuizSettingsSave', (r) => itemInputs(r
        .input('enabled', sql.Bit, s.enabled)
        .input('announceLeadMin', sql.Int, s.announceLeadMin)
        .input('preCountdownSec', sql.Int, s.preCountdownSec)
        .input('questionSec', sql.Int, s.questionSec)
        .input('questionsPerEvent', sql.Int, s.questionsPerEvent)
        .input('recentEvents', sql.Int, s.recentEvents)
        .input('rewardBound', sql.Bit, s.rewardBound)
        .input('botsEnabled', sql.Bit, s.botsEnabled)
        .input('botsMin', sql.Int, s.botsMin)
        .input('botsMax', sql.Int, s.botsMax)
        .input('botChance', sql.Int, s.botChance)
        .input('botJoin', sql.VarChar(10), s.botJoin)
        .input('botDelayMinMs', sql.Int, s.botDelayMinMs)
        .input('botDelayMaxMs', sql.Int, s.botDelayMaxMs)
        .input('botRewards', sql.Bit, s.botRewards)
        .input('slots', sql.Xml, slotsXml(s.slots)), s.reward)));
      const result = num(row.result);
      if (result !== 1) throw new Error(`the quiz settings were not saved (answer ${result})`);
    },
    async categories() {
      return rowsOf(await run('usp_AdminQuizCategories')).map(categoryOf);
    },
    async saveCategory(c) {
      const row = firstRow(await run('usp_AdminQuizCategorySave', (r) => r
        .input('id', sql.Int, c.id ?? null)
        .input('name', sql.NVarChar(60), c.name)
        .input('enabled', sql.Bit, c.enabled)));
      const result = num(row.result);
      if (result === 1 && numOrNull(row.id) !== null) return num(row.id);
      throw new Error(result === -1 ? `no quiz category ${c.id}` : `the quiz category was not saved (answer ${result})`);
    },
    async questions(q) {
      const result = await run('usp_AdminQuizQuestions', (r) => r
        .input('offset', sql.Int, offsetOf(q.page, q.perPage))
        .input('count', sql.Int, q.perPage)
        .input('categoryId', sql.Int, q.categoryId ?? null)
        .input('search', sql.NVarChar(100), q.search ?? null)
        .input('showDeleted', sql.Bit, q.showDeleted === true)
        .output('total', sql.Int));
      return { rows: rowsOf(result).map(adminQuestionOf), total: totalOf(result) };
    },
    async saveQuestion(q) {
      const row = firstRow(await run('usp_AdminQuizQuestionSave', (r) => r
        .input('id', sql.Int, q.id ?? null)
        .input('categoryId', sql.Int, q.categoryId)
        .input('text', sql.NVarChar(200), q.text)
        .input('choice1', sql.NVarChar(60), q.choices[0])
        .input('choice2', sql.NVarChar(60), q.choices[1])
        .input('choice3', sql.NVarChar(60), q.choices[2])
        .input('choice4', sql.NVarChar(60), q.choices[3])
        .input('right', sql.TinyInt, q.right)
        .input('explanation', sql.NVarChar(300), q.explanation)
        .input('enabled', sql.Bit, q.enabled)));
      const result = num(row.result);
      if (result === 1 && numOrNull(row.id) !== null) return num(row.id);
      if (result === -1) return 'duplicate';
      throw new Error(`the quiz question was not saved: ${QUESTION_REFUSALS[result] ?? `answer ${result}`}`);
    },
    async deleteQuestion(id) {
      const result = num(firstRow(await run('usp_AdminQuizQuestionDelete', (r) => r.input('id', sql.Int, id))).result);
      // 3: not there (deleted before, a second click): it is gone either way
      if (result === 1 || result === 3) return 'deleted';
      if (result === 2) return 'hidden';
      throw new Error(`unexpected quiz question delete answer ${result}`);
    },
    async events(page, perPage) {
      const result = await run('usp_AdminQuizEvents', (r) => r
        .input('offset', sql.Int, offsetOf(page, perPage))
        .input('count', sql.Int, perPage)
        .output('total', sql.Int));
      return { rows: rowsOf(result).map(adminEventOf), total: totalOf(result) };
    },
  };
}

export function sqlQuizAdminStore(settings: WebConfig['sql'], login: AdminConfig['sql']): Closable<QuizAdminStore> {
  const accounts = lazyPool({ ...settings, user: login.user, password: login.password }, settings.accountDatabase);
  return {
    ...quizAdminStoreOn(runner(accounts)),
    close: async () => { await accounts.close(); },
  };
}
