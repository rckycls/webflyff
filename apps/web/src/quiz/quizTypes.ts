// Quiz Event (2026-11-28, docs/superpowers/specs/2026-11-28-quiz-event-design.md): the shapes every quiz part shares,
// the default settings and the settings check. Times are UTC milliseconds unless a field says Manila.

import { QUIZ_ANNOUNCE_TEXTS } from './quizTexts';

export type QuizEventStatus = 'scheduled' | 'open' | 'running' | 'done' | 'cancelled' | 'missed';
export type QuizParticipantStatus = 'active' | 'out' | 'winner';
export type QuizOutReason = 'wrong' | 'timeout';
export type QuizKind = 'H' | 'B';
export type BotJoin = 'spread' | 'start';
export type AnnouncementKind = 'soon' | 'end' | 'cancel' | 'missed';
export type Choices = [string, string, string, string];
export type ChoiceIndex = 0 | 1 | 2 | 3;
export interface QuizItem { itemId: number; count: number }
export interface QuizSlot { id: number; time: string /* 'HH:MM' Manila */; label: string; announceText: string; enabled: boolean }
export interface QuizSettings {
  enabled: boolean; slots: QuizSlot[]; announceLeadMin: number; preCountdownSec: number; questionSec: number;
  questionsPerEvent: number; recentEvents: number; reward: QuizItem[]; rewardBound: boolean;
  botsEnabled: boolean; botsMin: number; botsMax: number; botChance: number /* 0-100 */; botJoin: BotJoin;
  botDelayMinMs: number; botDelayMaxMs: number; botRewards: boolean;
}
export interface QuizCounts { humans: number; bots: number; humansOut: number; botsOut: number; humanWinners: number; botWinners: number }
export interface QuizEvent {
  id: number; slotId: number; label: string; date: string /* Manila YYYY-MM-DD */; time: string;
  announceAt: number; startAt: number; quizStartsAt: number | null; startedAt: number | null; endedAt: number | null;
  status: QuizEventStatus; reason: string | null; botsPlanned: number;
  // snapshot taken when the event opens
  questionSec: number; questionsTotal: number; reward: QuizItem[]; rewardBound: boolean; botRewards: boolean;
  counts: QuizCounts | null;
}
export interface PoolQuestion { id: number; categoryId: number; text: string; choices: Choices; right: ChoiceIndex; explanation: string; recent: boolean }
export interface EventQuestion { position: number; questionId: number; text: string; choices: Choices /* shown order */; right: ChoiceIndex /* shown index */; explanation: string }
export interface PublicQuestion { position: number; text: string; choices: Choices }
export interface QuizParticipant {
  id: number; eventId: number; kind: QuizKind; account: string | null; idPlayer: string | null; characterName: string | null;
  botId: number | null; status: QuizParticipantStatus; position: number; opensAt: number; deadline: number;
  outReason: QuizOutReason | null; outPosition: number | null; joinedAt: number; endedAt: number | null; rewardId: number | null;
}
export interface QuizAnnouncement { id: number; eventId: number; kind: AnnouncementKind; text: string; at: number }

/** The spec's defaults table, the owner's three announcement texts; the reward (owner 2026-11-30) 5 Quiz Gacha Boxes
 * (II_SYS_SYS_SCR_QUIZGACHA 20283: 1 of 25 items per open), not bound so that they trade (owner 2026-11-30), before that
 * the vote's four items, bound. */
export const DEFAULT_QUIZ_SETTINGS: QuizSettings = {
  enabled: true,
  slots: [
    { id: 1, time: '07:00', label: 'Morning', announceText: QUIZ_ANNOUNCE_TEXTS.morning, enabled: true },
    { id: 2, time: '15:00', label: 'Afternoon', announceText: QUIZ_ANNOUNCE_TEXTS.afternoon, enabled: true },
    { id: 3, time: '23:00', label: 'Evening', announceText: QUIZ_ANNOUNCE_TEXTS.evening, enabled: true },
  ],
  announceLeadMin: 15,
  preCountdownSec: 15,
  questionSec: 10,
  questionsPerEvent: 10,
  recentEvents: 5,
  reward: [{ itemId: 20283, count: 5 }],
  rewardBound: false,
  botsEnabled: true,
  botsMin: 3,
  botsMax: 8,
  botChance: 100,
  botJoin: 'spread',
  botDelayMinMs: 1500,
  botDelayMaxMs: 7000,
  botRewards: false,
};

/** An answer counts if the server gets it by the deadline + this. */
export const ANSWER_GRACE_MS = 500;
/** After a correct answer the next question opens this much later (the feedback). */
export const NEXT_QUESTION_PAUSE_MS = 1500;
/** A service that was down at the start time still starts the event if it is back within this. */
export const LATE_START_MS = 120_000;
/** The slowest bot delay is at most the question time minus this: the 1 s tick and the 500 ms grace. */
export const BOT_DELAY_MARGIN_MS = 1000 + ANSWER_GRACE_MS;

/** The question without its answer or explanation: all a player may see while it runs. */
export function publicOf(q: EventQuestion): PublicQuestion {
  return { position: q.position, text: q.text, choices: q.choices };
}

type Bad = { error: string; field: string };

function isInt(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;
}

function isText(v: unknown, max: number): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= max;
}

/** Checks a whole settings object (the panel's save); returns a clean copy, or the first field that is wrong. */
export function validateSettings(s: unknown): QuizSettings | Bad {
  const bad = (field: string, error: string): Bad => ({ field, error });
  if (typeof s !== 'object' || s === null) return bad('settings', 'Settings must be an object.');
  const o = s as Record<string, unknown>;
  if (typeof o.enabled !== 'boolean') return bad('enabled', 'enabled must be true or false.');

  if (!Array.isArray(o.slots) || o.slots.length < 1 || o.slots.length > 6) return bad('slots', 'Between 1 and 6 slots are needed.');
  const slots: QuizSlot[] = [];
  const times = new Set<string>();
  const ids = new Set<number>();
  for (const raw of o.slots) {
    const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    if (!isInt(r.id, 1, 1_000_000) || ids.has(r.id)) return bad('slots', 'Every slot needs its own id.');
    if (typeof r.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)) return bad('slots', 'A slot time must be HH:MM (00:00 to 23:59).');
    if (times.has(r.time)) return bad('slots', 'Two slots have the same time.');
    if (!isText(r.label, 40)) return bad('slots', 'A slot label must be 1 to 40 characters.');
    if (!isText(r.announceText, 300)) return bad('slots', 'A slot text must be 1 to 300 characters.');
    if (typeof r.enabled !== 'boolean') return bad('slots', 'A slot enabled must be true or false.');
    ids.add(r.id);
    times.add(r.time);
    slots.push({ id: r.id, time: r.time, label: r.label, announceText: r.announceText, enabled: r.enabled });
  }

  if (!isInt(o.announceLeadMin, 1, 60)) return bad('announceLeadMin', 'announceLeadMin must be 1 to 60.');
  if (!isInt(o.preCountdownSec, 3, 60)) return bad('preCountdownSec', 'preCountdownSec must be 3 to 60.');
  if (!isInt(o.questionSec, 5, 30)) return bad('questionSec', 'questionSec must be 5 to 30.');
  if (!isInt(o.questionsPerEvent, 1, 20)) return bad('questionsPerEvent', 'questionsPerEvent must be 1 to 20.');
  if (!isInt(o.recentEvents, 0, 20)) return bad('recentEvents', 'recentEvents must be 0 to 20.');

  if (!Array.isArray(o.reward) || o.reward.length < 1 || o.reward.length > 6) return bad('reward', 'Between 1 and 6 reward items are needed.');
  const reward: QuizItem[] = [];
  for (const raw of o.reward) {
    const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
    if (!isInt(r.itemId, 1, 99_999_999)) return bad('reward', 'A reward itemId must be 1 to 99999999.');
    if (!isInt(r.count, 1, 9999)) return bad('reward', 'A reward count must be 1 to 9999.');
    reward.push({ itemId: r.itemId, count: r.count });
  }
  if (typeof o.rewardBound !== 'boolean') return bad('rewardBound', 'rewardBound must be true or false.');

  if (typeof o.botsEnabled !== 'boolean') return bad('botsEnabled', 'botsEnabled must be true or false.');
  if (!isInt(o.botsMin, 0, 50)) return bad('botsMin', 'botsMin must be 0 to 50.');
  if (!isInt(o.botsMax, 0, 50)) return bad('botsMax', 'botsMax must be 0 to 50.');
  if (o.botsMin > o.botsMax) return bad('botsMin', 'botsMin cannot be above botsMax.');
  if (!isInt(o.botChance, 0, 100)) return bad('botChance', 'botChance must be 0 to 100.');
  if (o.botJoin !== 'spread' && o.botJoin !== 'start') return bad('botJoin', 'botJoin must be spread or start.');
  if (!isInt(o.botDelayMinMs, 300, 1_000_000)) return bad('botDelayMinMs', 'botDelayMinMs must be at least 300.');
  if (!isInt(o.botDelayMaxMs, 300, 1_000_000)) return bad('botDelayMaxMs', 'botDelayMaxMs must be at least 300.');
  if (o.botDelayMinMs > o.botDelayMaxMs) return bad('botDelayMinMs', 'botDelayMinMs cannot be above botDelayMaxMs.');
  // the slowest bot still answers in time: the tick that makes it answer comes up to 1 s late, then the 500 ms grace
  if (o.botDelayMaxMs > o.questionSec * 1000 - BOT_DELAY_MARGIN_MS) {
    return bad('botDelayMaxMs', `botDelayMaxMs must be at most the question time minus 1.5 s (${o.questionSec * 1000 - BOT_DELAY_MARGIN_MS}).`);
  }
  if (typeof o.botRewards !== 'boolean') return bad('botRewards', 'botRewards must be true or false.');

  return {
    enabled: o.enabled, slots, announceLeadMin: o.announceLeadMin, preCountdownSec: o.preCountdownSec,
    questionSec: o.questionSec, questionsPerEvent: o.questionsPerEvent, recentEvents: o.recentEvents,
    reward, rewardBound: o.rewardBound, botsEnabled: o.botsEnabled, botsMin: o.botsMin, botsMax: o.botsMax,
    botChance: o.botChance, botJoin: o.botJoin, botDelayMinMs: o.botDelayMinMs, botDelayMaxMs: o.botDelayMaxMs,
    botRewards: o.botRewards,
  };
}
