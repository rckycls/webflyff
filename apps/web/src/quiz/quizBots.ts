// Quiz Event (2026-11-28): the bots' plan. Pure functions: how many bots an event gets, when each joins, how long each
// takes to answer a question and which choice it guesses. Join times and delays come from a small seeded hash of the
// ids, so a restart works out the same plan again without anything stored. A bot only ever sees the public question
// (text and choices): it has no way to know which choice is correct, so it guesses.

import type { BotJoin, ChoiceIndex, PublicQuestion, QuizSettings } from './quizTypes';

/** With `start` the bots join within this long after the event opens. */
const START_JOIN_WINDOW_MS = 60_000;

/** A number in [0, 1) from three whole numbers (a small integer hash, the same every time). */
function unit(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 0x9e3779b1) ^ Math.imul(b | 0, 0x85ebca6b) ^ Math.imul(c | 0, 0xc2b2ae35)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/** 0 when the bots are off or the chance fails; else a number from botsMin to botsMax. */
export function plannedBots(s: QuizSettings, random: () => number): number {
  if (!s.botsEnabled) return 0;
  if (random() * 100 >= s.botChance) return 0;
  return s.botsMin + Math.floor(random() * (s.botsMax - s.botsMin + 1));
}

/** When each of `count` bots joins (UTC ms, ascending); every time is in [announceAt, startAt). */
export function botJoinTimes(eventId: number, announceAt: number, startAt: number, count: number, mode: BotJoin): number[] {
  const window = Math.max(1, mode === 'start' ? Math.min(START_JOIN_WINDOW_MS, startAt - announceAt) : startAt - announceAt);
  const out: number[] = [];
  for (let i = 0; i < count; i++) out.push(announceAt + Math.min(window - 1, Math.floor(unit(eventId, i, 1) * window)));
  return out.sort((x, y) => x - y);
}

/** How long after a question opens this bot answers it (ms, in [minMs, maxMs]). */
export function botAnswerDelay(eventId: number, botId: number, position: number, minMs: number, maxMs: number): number {
  const u = unit(eventId * 1000 + position, botId, 2);
  return minMs + Math.floor(u * (maxMs - minMs + 1));
}

/** A bot's guess: any of the four, evenly. */
export function botGuess(question: PublicQuestion, random: () => number): ChoiceIndex {
  const n = Math.min(4, question.choices.length);
  return Math.min(n - 1, Math.floor(random() * n)) as ChoiceIndex;
}
