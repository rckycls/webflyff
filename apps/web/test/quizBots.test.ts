// Quiz Event (2026-11-28): the bots — their plan (how many, when they join, how long they take, what they guess) and the
// engine running them on a fake clock with the memory store.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Logger } from '../src/log';
import { botAnswerDelay, botGuess, botJoinTimes, plannedBots } from '../src/quiz/quizBots';
import { QuizEngine } from '../src/quiz/quizEngine';
import { manilaInstant } from '../src/quiz/quizTime';
import { DEFAULT_QUIZ_SETTINGS } from '../src/quiz/quizTypes';
import type { ChoiceIndex, QuizSettings } from '../src/quiz/quizTypes';
import { MemoryQuizStore } from './support/memoryQuizStore';

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const S = (o: Partial<QuizSettings> = {}): QuizSettings => ({ ...DEFAULT_QUIZ_SETTINGS, ...o });

describe('the bots plan', () => {
  it('plans none when off or when the chance fails', () => {
    expect(plannedBots(S({ botsEnabled: false }), seeded(1))).toBe(0);
    expect(plannedBots(S({ botChance: 0 }), seeded(1))).toBe(0);
  });

  it('plans min..max over 500 runs, hitting both ends', () => {
    const r = seeded(2);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const n = plannedBots(S({ botsMin: 3, botsMax: 8 }), r);
      expect(n).toBeGreaterThanOrEqual(3);
      expect(n).toBeLessThanOrEqual(8);
      seen.add(n);
    }
    expect(seen.has(3) && seen.has(8)).toBe(true);
  });

  it('puts join times inside [announceAt, startAt), the same twice', () => {
    const a = 1_000_000;
    const b = a + 15 * 60_000;
    for (const mode of ['spread', 'start'] as const) {
      const t = botJoinTimes(9, a, b, 20, mode);
      expect(t).toHaveLength(20);
      for (const x of t) {
        expect(x).toBeGreaterThanOrEqual(a);
        expect(x).toBeLessThan(b);
        if (mode === 'start') expect(x).toBeLessThan(a + 60_000);
      }
      expect(botJoinTimes(9, a, b, 20, mode)).toEqual(t);
    }
    expect(botJoinTimes(1, a, a + 1, 3, 'spread').every((x) => x === a)).toBe(true);
  });

  it('keeps each delay inside [min, max], the same twice', () => {
    for (let bot = 1; bot < 30; bot++) {
      for (let pos = 1; pos <= 10; pos++) {
        const d = botAnswerDelay(5, bot, pos, 1500, 7000);
        expect(d).toBeGreaterThanOrEqual(1500);
        expect(d).toBeLessThanOrEqual(7000);
        expect(botAnswerDelay(5, bot, pos, 1500, 7000)).toBe(d);
      }
    }
  });

  it('guesses every choice over 400 runs', () => {
    const r = seeded(3);
    const q = { position: 1, text: 'Q', choices: ['a', 'b', 'c', 'd'] as [string, string, string, string] };
    const count = [0, 0, 0, 0];
    for (let i = 0; i < 400; i++) count[botGuess(q, r)]!++;
    for (const c of count) expect(c).toBeGreaterThan(60);
  });

  it('never touches the right choice or the explanation (RF5)', () => {
    const text = readFileSync(new URL('../src/quiz/quizBots.ts', import.meta.url), 'utf8');
    expect(text).not.toMatch(/EventQuestion/);
    expect(text).not.toMatch(/\bright\b/);
    expect(text).not.toMatch(/explanation/);
  });
});

const DAY = '2026-12-01';
const at = (time: string, plusSec = 0): number => manilaInstant(DAY, time) + plusSec * 1000;
const START = at('07:00');

function setup(settings: Partial<QuizSettings>, random: () => number) {
  const store = new MemoryQuizStore([], S(settings));
  store.addQuestions(30);
  const clock = { now: at('06:44') };
  const lines = { info: [] as string[], warn: [] as string[] };
  const log: Logger = { info: (l) => lines.info.push(l), warn: (l) => lines.warn.push(l) };
  const engine = new QuizEngine({ store, log, clock: () => clock.now, random });
  const tickAt = async (t: number): Promise<void> => {
    clock.now = t;
    await engine.tick();
  };
  return { store, engine, lines, tickAt, event: () => store.events.find((e) => e.date === DAY && e.time === '07:00')! };
}

describe('the bots in the engine', () => {
  it('joins 5 bots before the start; they answer in the window and can go out wrong, never on timeout', async () => {
    const t = setup({ botsMin: 5, botsMax: 5, botChance: 100 }, seeded(11));
    await t.tickAt(at('06:44'));
    await t.tickAt(at('06:45'));
    expect(t.event().botsPlanned).toBe(5);
    for (let s = 0; s < 15 * 60; s += 5) await t.tickAt(at('06:45', s));
    await t.tickAt(START - 1000);
    const bots = t.store.participantRows.filter((p) => p.kind === 'B');
    expect(bots).toHaveLength(5);
    expect(bots.every((p) => p.joinedAt < START)).toBe(true);
    await t.tickAt(START);
    expect(t.event().status).toBe('running');
    const quiz = START + 15_000;
    for (let s = 0; s < 600 && t.event().status === 'running'; s++) await t.tickAt(quiz + s * 1000);
    expect(t.event().status).toBe('done');
    const rows = t.store.participantRows.filter((p) => p.kind === 'B');
    expect(rows.some((p) => p.outReason === 'wrong')).toBe(true);
    expect(rows.every((p) => p.outReason !== 'timeout')).toBe(true);
    expect(t.lines.warn).toEqual([]);
    // every bot had the same ten questions
    expect(t.store.eventQuestionRows.get(t.event().id)).toHaveLength(10);
  });

  async function winRun(botRewards: boolean) {
    let forced: number | null = null;
    const base = seeded(5);
    const t = setup({ botsMin: 1, botsMax: 1, botChance: 100, botRewards }, () => (forced ?? base()));
    await t.tickAt(at('06:44'));
    await t.tickAt(at('06:45'));
    await t.tickAt(START - 1000);
    await t.tickAt(START);
    const id = t.event().id;
    const questions = t.store.eventQuestionRows.get(id)!;
    for (let s = 0; s < 600 && t.event().status === 'running'; s++) {
      const active = t.store.participantRows.find((p) => p.kind === 'B' && p.status === 'active');
      // a random that "hits": the guess lands on the right choice of the bots' current question
      forced = active === undefined ? null : (questions[active.position - 1]!.right + 0.5) / 4;
      await t.tickAt(START + 15_000 + s * 1000);
    }
    return { t, bots: t.store.participantRows.filter((p) => p.kind === 'B') };
  }

  it('lets a bot win; its reward is null with botRewards off and bot with it on; never a human winner', async () => {
    const off = await winRun(false);
    expect(off.bots.every((p) => p.status === 'winner')).toBe(true);
    expect(off.t.store.rewards.length).toBe(0);
    expect(off.t.event().counts?.humanWinners).toBe(0);
    expect(off.t.event().counts?.botWinners).toBe(1);
    const on = await winRun(true);
    expect(on.bots.every((p) => p.status === 'winner' && p.rewardId !== null)).toBe(true);
    expect(on.t.event().counts?.humanWinners).toBe(0);
  });
});
