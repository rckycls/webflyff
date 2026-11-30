// Quiz Event (2026-11-28): the engine on a fake clock with the memory store — the schedule, joins, answers, timeouts,
// the end, a restart, a late start and the public view. The questions are made up (the real ones never go in this repo).

import { describe, expect, it } from 'vitest';
import type { Logger } from '../src/log';
import { QuizEngine } from '../src/quiz/quizEngine';
import type { AnswerResult } from '../src/quiz/quizEngine';
import { CANCEL_TEXT, endText, MISSED_TEXT, QUIZ_ANNOUNCE_TEXTS } from '../src/quiz/quizTexts';
import { manilaInstant } from '../src/quiz/quizTime';
import { DEFAULT_QUIZ_SETTINGS } from '../src/quiz/quizTypes';
import type { ChoiceIndex, EventQuestion, QuizEvent, QuizParticipant, QuizSettings } from '../src/quiz/quizTypes';
import { MemoryQuizStore } from './support/memoryQuizStore';

const DAY = '2026-12-01';
/** UTC ms of a Manila wall time on DAY, plus some seconds. */
const at = (time: string, plusSec = 0): number => manilaInstant(DAY, time) + plusSec * 1000;
const START = at('07:00');
/** Question 1 opens at the start + the 15 s countdown; its deadline is 10 s later. */
const QUIZ = START + 15_000;

// A small seeded random (mulberry32) so the runs repeat.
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

const PLAYERS = [
  { account: 'alice', idPlayer: '0000001', name: 'Alice' },
  { account: 'bob', idPlayer: '0000002', name: 'Bob' },
  { account: 'carol', idPlayer: '0000003', name: 'Carol' },
];
const idOf = (account: string): string => PLAYERS.find((p) => p.account === account)!.idPlayer;

function setup(o: { questions?: number; settings?: Partial<QuizSettings> } = {}) {
  const store = new MemoryQuizStore(PLAYERS, { ...DEFAULT_QUIZ_SETTINGS, ...o.settings });
  store.addQuestions(o.questions ?? 30);
  const clock = { now: at('06:44') };
  const lines = { info: [] as string[], warn: [] as string[] };
  const log: Logger = { info: (l) => lines.info.push(l), warn: (l) => lines.warn.push(l) };
  const rewards: number[] = [];
  const make = (seed: number) => new QuizEngine({ store, log, clock: () => clock.now, random: seeded(seed), onReward: (id) => rewards.push(id) });
  const engine = make(7);
  const tickAt = async (t: number): Promise<void> => {
    clock.now = t;
    await engine.tick();
  };
  const event = (time: string): QuizEvent => store.events.find((e) => e.date === DAY && e.time === time)!;
  const row = (account: string): QuizParticipant => store.participantRows.find((p) => p.account === account)!;
  return { store, engine, clock, lines, rewards, make, tickAt, event, row, morning: () => event('07:00') };
}

/** The morning event opened at 06:45, joined by these accounts, started at 07:00. */
async function running(accounts: string[], o: { questions?: number } = {}) {
  const t = setup(o);
  await t.tickAt(at('06:44'));
  await t.tickAt(at('06:45'));
  const id = t.morning().id;
  for (const account of accounts) expect((await t.engine.join(account, id, idOf(account))).ok).toBe(true);
  await t.tickAt(START);
  const questions = (): EventQuestion[] => t.store.eventQuestionRows.get(id)!;
  const rightAt = (position: number): ChoiceIndex => questions()[position - 1]!.right;
  const wrongAt = (position: number): ChoiceIndex => ((rightAt(position) + 1) % 4) as ChoiceIndex;
  return { ...t, id, questions, rightAt, wrongAt };
}

type Running = Awaited<ReturnType<typeof running>>;

/** Each account answers every question right, 1 s after it opens. */
async function allRight(t: Running, accounts: string[]): Promise<AnswerResult[]> {
  const results: AnswerResult[] = [];
  let opens = QUIZ;
  for (let position = 1; position <= 10; position++) {
    t.clock.now = opens + 1000;
    for (const account of accounts) results.push(await t.engine.answer(account, t.id, position, t.rightAt(position)));
    opens = t.clock.now + 1500;
  }
  return results;
}

describe('the schedule', () => {
  it('opens at 06:45 Manila with the morning text; one soon announcement even after 3 ticks in the same second (RF3)', async () => {
    const t = setup();
    await t.tickAt(at('06:44'));
    expect(t.morning().status).toBe('scheduled');
    expect(t.store.events.filter((e) => e.status === 'scheduled')).toHaveLength(6); // today's three and tomorrow's
    t.clock.now = at('06:45');
    const other = t.make(8); // a second engine on the same store (the tick firing twice)
    await Promise.all([t.engine.tick(), t.engine.tick(), t.engine.tick(), other.tick()]);
    await t.engine.tick();
    await other.tick();
    await t.engine.tick();
    expect(t.morning()).toMatchObject({ status: 'open', questionSec: 10, questionsTotal: 10, reward: DEFAULT_QUIZ_SETTINGS.reward, rewardBound: false });
    expect(t.store.announcementRows).toEqual([{ id: 1, eventId: t.morning().id, kind: 'soon', text: QUIZ_ANNOUNCE_TEXTS.morning, at: at('06:45') }]);
    expect(t.lines.info.filter((l) => / open,/.test(l))).toHaveLength(1);
    expect(t.store.events).toHaveLength(6);
  });

  it('starts at 07:00: joins after that get started; questions saved; quizStartsAt = start + 15 s', async () => {
    const t = await running(['alice']);
    expect(t.morning()).toMatchObject({ status: 'running', startedAt: START, quizStartsAt: START + 15_000 });
    expect(await t.engine.join('bob', t.id, idOf('bob'))).toEqual({ ok: false, error: 'started' });
    expect(t.questions()).toHaveLength(10);
    expect(new Set(t.questions().map((q) => q.questionId)).size).toBe(10);
    expect(t.store.participantRows).toHaveLength(1);
    expect(t.row('alice')).toMatchObject({ status: 'active', position: 1, opensAt: QUIZ, deadline: QUIZ + 10_000, characterName: 'Alice' });
    expect(t.lines.info).toContainEqual(expect.stringMatching(/started with 1 player\(s\) and 0 bot\(s\)/));
  });

  it('no participants at the start → done at once, 0 winners, the 0-winner text', async () => {
    const t = await running([]);
    expect(t.morning()).toMatchObject({
      status: 'done', endedAt: START,
      counts: { humans: 0, bots: 0, humansOut: 0, botsOut: 0, humanWinners: 0, botWinners: 0 },
    });
    expect(t.store.announcementRows.filter((a) => a.kind === 'end')).toEqual([expect.objectContaining({ text: endText(0), at: START })]);
  });

  it('a start 1 s late still counts the quiz from start + 15 s; a failing start leaves the event open and the next tick starts it', async () => {
    const t = setup();
    await t.tickAt(at('06:45'));
    const id = t.morning().id;
    await t.engine.join('alice', id, idOf('alice'));
    t.store.failNext('startEvent');
    await t.tickAt(START);
    expect(t.morning()).toMatchObject({ status: 'open', startedAt: null, quizStartsAt: null });
    expect(t.store.eventQuestionRows.size).toBe(0);
    expect(t.row('alice')).toMatchObject({ status: 'active', opensAt: 0, deadline: 0 });
    expect(t.lines.warn).toEqual([expect.stringMatching(/^quiz: event 1 \(Morning 2026-12-01 07:00 Manila\).*the database is down/)]);
    await t.tickAt(START + 1000);
    expect(t.morning()).toMatchObject({ status: 'running', startedAt: START + 1000, quizStartsAt: QUIZ });
    expect(t.row('alice')).toMatchObject({ status: 'active', position: 1, opensAt: QUIZ, deadline: QUIZ + 10_000 });
    expect(t.store.eventQuestionRows.get(id)).toHaveLength(10);
    expect(t.lines.info.filter((l) => /started/.test(l))).toHaveLength(1);
    // nobody is timed out before question 1 opens, whatever a row says
    t.row('alice').deadline = 0;
    await t.tickAt(QUIZ - 1);
    expect(t.row('alice').status).toBe('active');
    expect(t.store.announcementRows.map((a) => a.kind)).toEqual(['soon']);
  });

  it('two engines ticking at the start start it once, with one set of questions and deadlines', async () => {
    const t = setup();
    await t.tickAt(at('06:45'));
    const id = t.morning().id;
    await t.engine.join('alice', id, idOf('alice'));
    await t.engine.join('bob', id, idOf('bob'));
    t.clock.now = START;
    const other = t.make(99); // another seed: it would pick other questions
    await Promise.all([t.engine.tick(), other.tick()]);
    expect(t.lines.info.filter((l) => /started/.test(l))).toHaveLength(1);
    expect(t.morning()).toMatchObject({ status: 'running', startedAt: START, quizStartsAt: QUIZ });
    expect(t.store.participantRows.map((p) => [p.position, p.opensAt, p.deadline])).toEqual([[1, QUIZ, QUIZ + 10_000], [1, QUIZ, QUIZ + 10_000]]);
    t.clock.now = QUIZ + 1000;
    const q1 = t.store.eventQuestionRows.get(id)![0]!;
    for (const engine of [t.engine, other]) {
      expect((await engine.me('alice', id)).question).toEqual({ position: 1, text: q1.text, choices: q1.choices });
    }
    expect(await other.answer('alice', id, 1, q1.right)).toMatchObject({ ok: true, result: 'right' });
    expect(await t.engine.answer('bob', id, 1, q1.right)).toMatchObject({ ok: true, result: 'right' });
  });
});

describe('a participant\'s run', () => {
  it('right answer → right, next opens 1.5 s later, me shows no question before then and the next one after', async () => {
    const t = await running(['alice']);
    t.clock.now = QUIZ - 1;
    expect(await t.engine.me('alice', t.id)).toMatchObject({ status: 'active', position: 1, question: null, opensInMs: 1 });
    t.clock.now = QUIZ + 2000;
    const first = await t.engine.me('alice', t.id);
    expect(first).toEqual({
      eventId: t.id, joined: true, status: 'active', position: 1, total: 10, opensInMs: 0, deadlineInMs: 8000,
      question: { position: 1, text: t.questions()[0]!.text, choices: t.questions()[0]!.choices }, out: null, character: 'Alice', rewardId: null,
    });
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toEqual({ ok: true, result: 'right', nextInMs: 1500, position: 2 });
    expect(t.row('alice')).toMatchObject({ position: 2, opensAt: QUIZ + 3500, deadline: QUIZ + 13_500 });
    t.clock.now = QUIZ + 3499;
    expect(await t.engine.me('alice', t.id)).toMatchObject({ position: 2, question: null, opensInMs: 1, deadlineInMs: 10_001 });
    t.clock.now = QUIZ + 3500;
    expect((await t.engine.me('alice', t.id)).question).toEqual({ position: 2, text: t.questions()[1]!.text, choices: t.questions()[1]!.choices });
  });

  it('wrong answer → wrong, the key held while bob is still on question 1; the next me shows out, then the key once bob answered (F1)', async () => {
    const t = await running(['alice', 'bob']);
    const q1 = t.questions()[0]!;
    t.clock.now = QUIZ + 1000;
    expect(await t.engine.answer('alice', t.id, 1, t.wrongAt(1))).toEqual({ ok: true, result: 'wrong', rightChoice: null, explanation: null });
    expect(await t.engine.me('alice', t.id)).toMatchObject({
      status: 'out', question: null, opensInMs: null, deadlineInMs: null,
      out: { reason: 'wrong', position: 1, rightChoice: null, explanation: null },
    });
    await t.tickAt(QUIZ + 2000); // a tick reads who is in play again: bob still is
    expect((await t.engine.me('alice', t.id)).out).toEqual({ reason: 'wrong', position: 1, rightChoice: null, explanation: null });
    expect(t.morning().status).toBe('running'); // bob is still in
    t.clock.now = QUIZ + 3000;
    expect(await t.engine.answer('bob', t.id, 1, t.rightAt(1))).toMatchObject({ result: 'right' });
    // nobody is on question 1 any more: the key, with no tick in between
    expect((await t.engine.me('alice', t.id)).out).toEqual({ reason: 'wrong', position: 1, rightChoice: q1.right, explanation: q1.explanation });
    expect((await t.engine.me('bob', t.id)).out).toBeNull(); // bob, still in, has no key at all
  });

  it('no answer → after deadline + 500 ms a tick makes it timeout (250 ms margin); an answer then gets timeout', async () => {
    const t = await running(['alice']);
    const deadline = QUIZ + 10_000;
    const q1 = t.questions()[0]!;
    await t.tickAt(deadline + 500);
    expect(t.row('alice').status).toBe('active');
    // the answer window is shut, but the sweep keeps 250 ms more for answers still on their way: alice is still active on
    // question 1 in the store until then, so its key is held (F1)
    await t.tickAt(deadline + 750);
    expect(t.row('alice').status).toBe('active');
    expect(await t.engine.me('alice', t.id)).toMatchObject({
      status: 'out', question: null, deadlineInMs: null, out: { reason: 'timeout', position: 1, rightChoice: null, explanation: null },
    });
    await t.tickAt(deadline + 751);
    expect(t.row('alice')).toMatchObject({ status: 'out', outReason: 'timeout', outPosition: 1, endedAt: deadline + 751 });
    expect(await t.engine.answer('alice', t.id, 1, q1.right)).toEqual({ ok: true, result: 'timeout', rightChoice: q1.right, explanation: q1.explanation });
    expect((await t.engine.me('alice', t.id)).out).toEqual({ reason: 'timeout', position: 1, rightChoice: q1.right, explanation: q1.explanation });
    expect(t.store.answers).toEqual([]);
    expect(t.morning().status).toBe('done');
  });

  it('an answer 400 ms after the deadline still counts; 600 ms after does not', async () => {
    const t = await running(['alice', 'bob']);
    const deadline = QUIZ + 10_000;
    t.clock.now = deadline + 400;
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toMatchObject({ ok: true, result: 'right' });
    t.clock.now = deadline + 600;
    // bob's window shut, but the sweep has not written him out yet: still active on 1, so the key is held (F1)
    expect(await t.engine.answer('bob', t.id, 1, t.rightAt(1))).toEqual({ ok: true, result: 'timeout', rightChoice: null, explanation: null });
    expect(await t.engine.answer('bob', t.id, 1, t.rightAt(1))).toMatchObject({ ok: true, result: 'timeout' }); // a second tab
    expect((await t.engine.me('bob', t.id)).out).toMatchObject({ reason: 'timeout', position: 1 });
    await t.tickAt(deadline + 751);
    expect(t.row('bob')).toMatchObject({ status: 'out', outReason: 'timeout', outPosition: 1 });
    expect(t.store.answers.map((a) => a.participantId)).toEqual([t.row('alice').id]);
    // the sweep's tick read who is in play: alice alone, on 2
    expect((await t.engine.me('bob', t.id)).out).toEqual({ reason: 'timeout', position: 1, rightChoice: t.rightAt(1), explanation: t.questions()[0]!.explanation });
  });

  it('a late answer from a stale read (a second tab) gets answered, not timeout, while the player is on the next question', async () => {
    const t = await running(['alice']);
    t.clock.now = QUIZ + 1000;
    const stale = structuredClone(t.row('alice')); // position 1, deadline QUIZ + 10 s
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toMatchObject({ result: 'right' }); // on 2 until QUIZ + 12.5 s
    const read = t.store.participantOf.bind(t.store);
    t.store.participantOf = async () => structuredClone(stale);
    t.clock.now = QUIZ + 10_600; // past question 1's deadline + 500 ms
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toEqual({ ok: false, error: 'answered' });
    t.store.participantOf = read;
    expect(t.row('alice')).toMatchObject({ status: 'active', position: 2, deadline: QUIZ + 12_500 });
  });

  it('all 10 right → winner, a reward row for a human; onReward called with its id', async () => {
    const t = await running(['alice']);
    const results = await allRight(t, ['alice']);
    expect(results.slice(0, 9).every((r) => r.ok && r.result === 'right')).toBe(true);
    const alice = t.row('alice');
    expect(alice.status).toBe('winner');
    expect(alice.rewardId).not.toBeNull();
    expect(results[9]).toEqual({ ok: true, result: 'winner', rewardId: alice.rewardId });
    expect(t.store.rewards).toEqual([{
      id: alice.rewardId, participantId: alice.id, eventId: t.id, kind: 'mail', idPlayer: '0000001', characterName: 'Alice',
      items: DEFAULT_QUIZ_SETTINGS.reward, bound: false,
    }]);
    expect(t.rewards).toEqual([alice.rewardId]);
    expect(await t.engine.me('alice', t.id)).toMatchObject({ status: 'winner', position: 10, question: null, out: null, rewardId: alice.rewardId });
  });

  it('two answers for the same position at once (Promise.all) → one right, one answered (RF1)', async () => {
    const t = await running(['alice']);
    t.clock.now = QUIZ + 1000;
    const both = await Promise.all([t.engine.answer('alice', t.id, 1, t.rightAt(1)), t.engine.answer('alice', t.id, 1, t.rightAt(1))]);
    expect(both).toHaveLength(2);
    expect(both).toEqual(expect.arrayContaining([{ ok: true, result: 'right', nextInMs: 1500, position: 2 }, { ok: false, error: 'answered' }]));
    expect(t.store.answers).toHaveLength(1);
    expect(t.row('alice')).toMatchObject({ status: 'active', position: 2 });
  });

  it('a position ahead or behind → position; a second answer after wrong → not_active', async () => {
    const t = await running(['alice', 'bob']);
    t.clock.now = QUIZ - 1000; // the countdown: question 1 is not open yet
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toEqual({ ok: false, error: 'position' });
    t.clock.now = QUIZ + 1000;
    expect(await t.engine.answer('alice', t.id, 2, 0)).toEqual({ ok: false, error: 'position' });
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toMatchObject({ ok: true, result: 'right' });
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toEqual({ ok: false, error: 'position' });
    expect(await t.engine.answer('alice', t.id, 3, 0)).toEqual({ ok: false, error: 'position' });
    expect(await t.engine.answer('bob', t.id, 1, t.wrongAt(1))).toMatchObject({ ok: true, result: 'wrong' });
    expect(await t.engine.answer('bob', t.id, 1, t.rightAt(1))).toEqual({ ok: false, error: 'not_active' });
    expect(await t.engine.answer('bob', t.id, 2, 0)).toEqual({ ok: false, error: 'not_active' });
    expect(await t.engine.answer('carol', t.id, 1, 0)).toEqual({ ok: false, error: 'not_active' }); // never joined
    expect(await t.engine.answer('alice', t.id, 2, 4)).toEqual({ ok: false, error: 'invalid' });
    expect(await t.engine.answer('alice', t.id, 1.5, 0)).toEqual({ ok: false, error: 'invalid' });
    expect(t.store.answers).toHaveLength(2);
  });
});

// F1 (final review): a player out on question n gets its right choice and explanation only once nobody (player or bot) is
// still active on n or before it, or the event no longer runs; each player has their own clock, the letters are the
// same for everyone
describe('the right answer held until nobody can still use it (F1)', () => {
  it('held while another player is on an earlier question, still while on the same one, shown once past it', async () => {
    const t = await running(['alice', 'bob']);
    const q3 = t.questions()[2]!;
    t.clock.now = QUIZ + 1000;
    await t.engine.answer('alice', t.id, 1, t.rightAt(1)); // alice: question 2 opens at QUIZ + 2.5 s
    t.clock.now = QUIZ + 3000;
    await t.engine.answer('alice', t.id, 2, t.rightAt(2)); // question 3 opens at QUIZ + 4.5 s
    t.clock.now = QUIZ + 5000;
    await t.engine.answer('bob', t.id, 1, t.rightAt(1)); // bob: question 2 opens at QUIZ + 6.5 s
    t.clock.now = QUIZ + 5500;
    expect(await t.engine.answer('alice', t.id, 3, t.wrongAt(3))).toEqual({ ok: true, result: 'wrong', rightChoice: null, explanation: null });
    t.clock.now = QUIZ + 7000;
    await t.engine.answer('bob', t.id, 2, t.rightAt(2)); // bob is on question 3 now: he can still use it
    expect((await t.engine.me('alice', t.id)).out).toMatchObject({ position: 3, rightChoice: null, explanation: null });
    t.clock.now = QUIZ + 9000;
    await t.engine.answer('bob', t.id, 3, t.rightAt(3));
    expect((await t.engine.me('alice', t.id)).out).toEqual({ reason: 'wrong', position: 3, rightChoice: q3.right, explanation: q3.explanation });
  });

  it('shown after the other player on that question times out (the tick), or once the event ends', async () => {
    const t = await running(['alice', 'bob', 'carol']);
    const q1 = t.questions()[0]!;
    const shown = { reason: 'wrong', position: 1, rightChoice: q1.right, explanation: q1.explanation };
    t.clock.now = QUIZ + 1000;
    await t.engine.answer('alice', t.id, 1, t.wrongAt(1));
    await t.engine.answer('carol', t.id, 1, t.rightAt(1));
    expect((await t.engine.me('alice', t.id)).out?.rightChoice).toBeNull(); // bob never answers
    await t.tickAt(QUIZ + 10_751); // the sweep: bob out timeout; carol alone, on 2
    expect(t.row('bob')).toMatchObject({ status: 'out', outReason: 'timeout' });
    expect((await t.engine.me('alice', t.id)).out).toEqual(shown);
    expect((await t.engine.me('bob', t.id)).out).toEqual({ ...shown, reason: 'timeout' });

    const ends = await running(['alice', 'bob']);
    ends.clock.now = QUIZ + 1000;
    expect(await ends.engine.answer('alice', ends.id, 1, ends.wrongAt(1))).toMatchObject({ rightChoice: null });
    await ends.tickAt(QUIZ + 10_751); // bob out timeout: nobody left, the event is done
    expect(ends.morning().status).toBe('done');
    const first = ends.questions()[0]!;
    expect((await ends.engine.me('alice', ends.id)).out).toEqual({ reason: 'wrong', position: 1, rightChoice: first.right, explanation: first.explanation });
  });

  it('a bot still on the question holds it too', async () => {
    const t = setup({ settings: { botJoin: 'start', botsMin: 1, botsMax: 1 } });
    await t.tickAt(at('06:44'));
    await t.tickAt(at('06:45'));
    await t.engine.join('alice', t.morning().id, idOf('alice'));
    await t.tickAt(at('06:46')); // the bot joins within a minute of the opening
    await t.tickAt(START);
    const id = t.morning().id;
    const bot = () => t.store.participantRows.find((p) => p.kind === 'B')!;
    expect(bot()).toMatchObject({ status: 'active', position: 1 });
    const q1 = t.store.eventQuestionRows.get(id)![0]!;
    t.clock.now = QUIZ + 1000; // the bot answers 1.5 s to 7 s after the question opens
    expect(await t.engine.answer('alice', id, 1, ((q1.right + 1) % 4) as ChoiceIndex)).toMatchObject({ result: 'wrong', rightChoice: null, explanation: null });
    await t.tickAt(QUIZ + 1200);
    expect(bot()).toMatchObject({ status: 'active', position: 1 });
    expect((await t.engine.me('alice', id)).out).toMatchObject({ rightChoice: null, explanation: null });
    await t.tickAt(QUIZ + 7000); // the bot's guess, right or wrong: it is off question 1 either way
    expect(bot().status === 'active' ? bot().position : bot().status).not.toBe(1);
    expect((await t.engine.me('alice', id)).out).toEqual({ reason: 'wrong', position: 1, rightChoice: q1.right, explanation: q1.explanation });
  });
});

describe('the end', () => {
  it('everyone out at question 3 → the event is done right then, end text written once (RF4)', async () => {
    const t = await running(['alice', 'bob']);
    let opens = QUIZ;
    for (const position of [1, 2]) {
      t.clock.now = opens + 1000;
      for (const account of ['alice', 'bob']) expect(await t.engine.answer(account, t.id, position, t.rightAt(position))).toMatchObject({ result: 'right' });
      opens = t.clock.now + 1500;
    }
    t.clock.now = opens + 1000;
    expect(await t.engine.answer('alice', t.id, 3, t.wrongAt(3))).toMatchObject({ result: 'wrong' });
    expect(t.morning().status).toBe('running');
    t.clock.now += 500;
    const endedAt = t.clock.now;
    expect(await t.engine.answer('bob', t.id, 3, t.wrongAt(3))).toMatchObject({ result: 'wrong' });
    expect(t.morning()).toMatchObject({
      status: 'done', endedAt,
      counts: { humans: 2, bots: 0, humansOut: 2, botsOut: 0, humanWinners: 0, botWinners: 0 },
    });
    await t.tickAt(endedAt + 1000);
    await t.tickAt(endedAt + 60_000);
    expect(t.store.announcementRows.filter((a) => a.kind === 'end')).toEqual([expect.objectContaining({ eventId: t.id, text: endText(0), at: endedAt })]);
    expect(t.lines.info.filter((l) => / done:/.test(l))).toHaveLength(1);
  });

  it('3 human winners → the end text says 3; counts.humanWinners 3', async () => {
    const t = await running(['alice', 'bob', 'carol']);
    await allRight(t, ['alice', 'bob', 'carol']);
    expect(t.morning()).toMatchObject({ status: 'done', counts: { humans: 3, humansOut: 0, humanWinners: 3, bots: 0, botWinners: 0 } });
    const end = t.store.announcementRows.filter((a) => a.kind === 'end');
    expect(end.map((a) => a.text)).toEqual([endText(3)]);
    expect(end[0]!.text).toContain('our 3 winners');
    expect(t.rewards).toHaveLength(3);
    expect((await t.store.lastEnded())?.counts?.humanWinners).toBe(3);
  });

  it('a new engine on the same store mid-quiz (restart): a player past their deadline is timeout, others carry on, nobody\'s deadline changed (RF2)', async () => {
    const t = await running(['alice', 'bob', 'carol']);
    t.clock.now = QUIZ + 2000;
    expect(await t.engine.answer('alice', t.id, 1, t.rightAt(1))).toMatchObject({ result: 'right' }); // Q2 until QUIZ + 13.5 s
    t.clock.now = QUIZ + 9000;
    expect(await t.engine.answer('carol', t.id, 1, t.rightAt(1))).toMatchObject({ result: 'right' }); // Q2 until QUIZ + 20.5 s
    // bob never answers: his deadline is QUIZ + 10 s
    const deadlines = t.store.participantRows.map((p) => p.deadline);
    // the service stops here; a new one starts on the same store at QUIZ + 11 s
    t.clock.now = QUIZ + 11_000;
    const restarted = t.make(9);
    await restarted.tick();
    expect(t.row('bob')).toMatchObject({ status: 'out', outReason: 'timeout', outPosition: 1 });
    expect(t.row('alice')).toMatchObject({ status: 'active', position: 2 });
    expect(t.row('carol')).toMatchObject({ status: 'active', position: 2 });
    expect(t.store.participantRows.map((p) => p.deadline)).toEqual(deadlines);
    expect(await restarted.answer('alice', t.id, 2, t.rightAt(2))).toEqual({ ok: true, result: 'right', nextInMs: 1500, position: 3 });
    expect(await restarted.me('carol', t.id)).toMatchObject({ status: 'active', position: 2, deadlineInMs: 9500, question: { position: 2 } });
    expect(t.morning().status).toBe('running');
  });

  it('down at 07:00, back at 07:01:30 → starts late; back at 07:03 → missed with MISSED_TEXT', async () => {
    const late = setup();
    await late.tickAt(at('06:45'));
    await late.engine.join('alice', late.morning().id, idOf('alice'));
    await late.tickAt(at('07:01', 30));
    expect(late.morning()).toMatchObject({ status: 'running', startedAt: at('07:01', 30), quizStartsAt: at('07:01', 45) });
    expect(late.row('alice')).toMatchObject({ status: 'active', opensAt: at('07:01', 45), deadline: at('07:01', 55) });

    const gone = setup();
    await gone.tickAt(at('06:45'));
    await gone.engine.join('alice', gone.morning().id, idOf('alice'));
    await gone.tickAt(at('07:03'));
    expect(gone.morning()).toMatchObject({ status: 'missed', reason: 'late', startedAt: null, endedAt: at('07:03') });
    expect(gone.store.announcementRows.filter((a) => a.kind === 'missed')).toEqual([expect.objectContaining({ text: MISSED_TEXT, at: at('07:03') })]);
    expect(gone.lines.warn).toContainEqual(expect.stringMatching(/missed/));
    expect(gone.store.eventQuestionRows.size).toBe(0);
  });

  it('9 enabled questions → cancelled reason questions, a warn line, no running', async () => {
    const t = setup({ questions: 9 });
    t.store.addQuestions(3, false); // turned off in the panel: not counted
    await t.tickAt(at('06:45'));
    expect(t.morning()).toMatchObject({ status: 'cancelled', reason: 'questions', endedAt: at('06:45') });
    expect(t.lines.warn).toEqual([expect.stringMatching(/cancelled: 9 enabled question\(s\), 10 needed/)]);
    expect(t.store.announcementRows).toEqual([]); // it was never announced
    expect(await t.engine.join('alice', t.morning().id, idOf('alice'))).toEqual({ ok: false, error: 'closed' });
    await t.tickAt(START);
    expect(t.store.events.some((e) => e.status === 'running')).toBe(false);
    expect(t.store.eventQuestionRows.size).toBe(0);
  });

  it('too few questions at the start with players in → cancelled with the cancel line', async () => {
    const t = setup({ questions: 10 });
    await t.tickAt(at('06:45'));
    expect(await t.engine.join('alice', t.morning().id, idOf('alice'))).toMatchObject({ ok: true });
    t.store.questionRows[0]!.enabled = false; // the panel turns one off before the start
    await t.tickAt(START);
    expect(t.morning()).toMatchObject({ status: 'cancelled', reason: 'questions', endedAt: START });
    expect(t.store.announcementRows.filter((a) => a.kind === 'cancel')).toEqual([expect.objectContaining({ text: CANCEL_TEXT, at: START })]);
    expect(t.lines.warn).toHaveLength(1);
  });

  it('a chat line lost to a failure after its status change is written by a later tick (at most every 10 s)', async () => {
    const t = setup();
    await t.tickAt(at('06:44'));
    t.store.failNext('announce');
    await t.tickAt(at('06:45'));
    expect(t.morning().status).toBe('open');
    expect(t.store.announcementRows).toEqual([]);
    expect(t.lines.warn).toEqual([expect.stringMatching(/^quiz: event 1 \(Morning .*the database is down/)]);
    await t.tickAt(at('06:45', 9));
    expect(t.store.announcementRows).toEqual([]);
    await t.tickAt(at('06:45', 10));
    expect(t.store.announcementRows).toEqual([expect.objectContaining({ kind: 'soon', text: QUIZ_ANNOUNCE_TEXTS.morning, at: at('06:45', 10) })]);

    await t.engine.join('alice', t.morning().id, idOf('alice'));
    await t.tickAt(START);
    t.store.failNext('announce');
    const endedAt = QUIZ + 10_751; // alice never answers
    await t.tickAt(endedAt);
    expect(t.morning()).toMatchObject({ status: 'done', endedAt });
    expect(t.store.announcementRows.filter((a) => a.kind === 'end')).toEqual([]);
    await t.tickAt(endedAt + 5000);
    expect(t.store.announcementRows.filter((a) => a.kind === 'end')).toEqual([]);
    await t.tickAt(endedAt + 10_000);
    expect(t.store.announcementRows.filter((a) => a.kind === 'end')).toEqual([expect.objectContaining({ text: endText(0), at: endedAt + 10_000 })]);
    await t.tickAt(endedAt + 20_000);
    expect(t.store.announcementRows).toHaveLength(2);
  });

  it('one failing event does not stop the others in the same tick', async () => {
    const t = await running(['alice']);
    t.row('alice').deadline = at('20:00'); // the morning event is stuck, so 14:45 also has to end it
    t.store.failNext('timeOutDue');
    await t.tickAt(at('14:45'));
    expect(t.lines.warn).toContainEqual(expect.stringMatching(/^quiz: event 1 \(Morning .*the database is down/));
    expect(t.event('15:00').status).toBe('open');
  });

  it('the morning event still running when the afternoon one is due to open → the old one ends first', async () => {
    const t = await running(['alice']);
    t.row('alice').deadline = at('20:00'); // stuck (a clock jump): no timeout would end it by itself
    await t.tickAt(at('14:45'));
    expect(t.morning()).toMatchObject({ status: 'done', endedAt: at('14:45') });
    expect(t.row('alice')).toMatchObject({ status: 'out', outReason: 'timeout', outPosition: 1 });
    const afternoon = t.event('15:00');
    expect(afternoon.status).toBe('open');
    expect(t.store.announcementRows.filter((a) => a.at === at('14:45')).map((a) => [a.eventId, a.kind]))
      .toEqual([[t.id, 'end'], [afternoon.id, 'soon']]);
  });
});

describe('joins and the public view', () => {
  it('a join needs an open event, the quiz on and the account\'s own character; once per account', async () => {
    const t = setup();
    await t.tickAt(at('06:44'));
    const id = t.morning().id;
    expect(await t.engine.join('alice', id, idOf('alice'))).toEqual({ ok: false, error: 'closed' }); // not open yet
    await t.tickAt(at('06:45'));
    expect(await t.engine.join('alice', id, idOf('bob'))).toEqual({ ok: false, error: 'character' });
    expect(await t.engine.join('alice', id, idOf('alice'))).toEqual({ ok: true, repeat: false, registered: 1 });
    expect(await t.engine.join('ALICE', id, idOf('alice'))).toEqual({ ok: true, repeat: true, registered: 1 });
    expect(await t.engine.join('bob', id, idOf('bob'))).toEqual({ ok: true, repeat: false, registered: 2 });
    expect(await t.engine.join('alice', 999, idOf('alice'))).toEqual({ ok: false, error: 'closed' });
    expect(await t.engine.answer('alice', id, 1, 0)).toEqual({ ok: false, error: 'not_running' });
    expect(await t.engine.me('carol', id)).toEqual({
      eventId: id, joined: false, status: 'none', position: 0, total: 10, opensInMs: null, deadlineInMs: null,
      question: null, out: null, character: null, rewardId: null,
    });

    const off = setup({ settings: { enabled: false } });
    await off.tickAt(at('06:45'));
    expect(off.store.events).toEqual([]);
    expect(await off.engine.join('alice', 1, idOf('alice'))).toEqual({ ok: false, error: 'off' });
  });

  it('a join still on its way at the start gets started (closed once it ended) and writes no row; no me shows a key', async () => {
    for (const others of [['alice'], []]) {
      const t = setup();
      await t.tickAt(at('06:45'));
      const id = t.morning().id;
      for (const account of others) await t.engine.join(account, id, idOf(account));
      const lookup = t.store.character.bind(t.store);
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      t.store.character = async (account, idPlayer) => { await gate; return lookup(account, idPlayer); };
      t.clock.now = START - 100; // bob presses JOIN just before the start; his character check is slow
      const late = t.engine.join('bob', id, idOf('bob'));
      await t.tickAt(START);
      release();
      expect(await late).toEqual({ ok: false, error: others.length > 0 ? 'started' : 'closed' });
      expect(t.store.participantRows.map((p) => p.account)).toEqual(others);
      expect(t.morning().status).toBe(others.length > 0 ? 'running' : 'done');
      for (const now of [QUIZ - 14_000, QUIZ + 30_000]) {
        await t.tickAt(now);
        expect(await t.engine.me('bob', id)).toMatchObject({ joined: false, status: 'none', out: null, question: null });
      }
    }
  });

  it('publicView never contains right or explanation (JSON text check)', async () => {
    const t = await running(['alice']);
    const texts: string[] = [];
    for (const now of [START + 2000, QUIZ + 2000]) {
      t.clock.now = now;
      texts.push(JSON.stringify(await t.engine.publicView()));
    }
    t.clock.now = QUIZ + 5000;
    await t.engine.answer('alice', t.id, 1, t.wrongAt(1)); // out: the event ends
    t.clock.now = QUIZ + 7000;
    const view = await t.engine.publicView();
    texts.push(JSON.stringify(view));
    expect(Object.keys(view)).toEqual(['serverNow', 'enabled', 'schedule', 'event', 'announcements']);
    expect(Object.keys(view.event!)).toEqual(['id', 'status', 'label', 'announceAt', 'startAt', 'quizStartsAt', 'registered', 'humanWinners', 'endedAt']);
    for (const text of texts) {
      expect(text).not.toMatch(/"right"|explanation|Because/);
      for (const q of t.questions()) expect(text).not.toContain(q.text);
    }
  });

  it('publicView: the live event, then the ended one for 10 minutes; announcements of the last 30 minutes; a 1 s cache', async () => {
    const t = setup();
    await t.tickAt(at('06:45'));
    const id = t.morning().id;
    const open = await t.engine.publicView();
    expect(open).toMatchObject({
      serverNow: at('06:45'), enabled: true,
      schedule: [{ time: '07:00', label: 'Morning' }, { time: '15:00', label: 'Afternoon' }, { time: '23:00', label: 'Evening' }],
      event: { id, status: 'open', label: 'Morning', announceAt: at('06:45'), startAt: START, quizStartsAt: null, registered: 0, humanWinners: null, endedAt: null },
      announcements: [{ id: 1, kind: 'soon', text: QUIZ_ANNOUNCE_TEXTS.morning, at: at('06:45') }],
    });
    await t.engine.join('alice', id, idOf('alice'));
    t.clock.now = at('06:45') + 999;
    const cached = await t.engine.publicView();
    expect(cached.serverNow).toBe(at('06:45') + 999);
    expect(cached.event?.registered).toBe(0);
    t.clock.now = at('06:45') + 1000;
    expect((await t.engine.publicView()).event?.registered).toBe(1);

    await t.tickAt(START);
    t.clock.now = QUIZ + 30_000; // alice never answers
    await t.engine.tick();
    const endedAt = t.morning().endedAt!;
    expect(endedAt).toBe(QUIZ + 30_000);
    t.clock.now = endedAt + 10 * 60_000;
    expect((await t.engine.publicView()).event).toMatchObject({ id, status: 'done', humanWinners: 0, endedAt });
    t.clock.now = endedAt + 10 * 60_000 + 1000;
    const later = await t.engine.publicView();
    expect(later.event).toBeNull();
    expect(later.announcements.map((a) => a.kind)).toEqual(['soon', 'end']);
    t.clock.now = at('07:15', 1); // the 06:45 one is now over 30 minutes old
    expect((await t.engine.publicView()).announcements.map((a) => a.kind)).toEqual(['end']);
    t.clock.now = endedAt + 30 * 60_000 + 1000;
    expect((await t.engine.publicView()).announcements).toEqual([]);
  });

  it('callers while the public view is being made wait for that one: one round of reads; a failed one is not kept (F3)', async () => {
    const t = setup();
    await t.tickAt(at('06:45'));
    let reads = 0;
    const live = t.store.liveEvents.bind(t.store);
    t.store.liveEvents = async () => { reads++; return live(); };
    t.clock.now = at('06:45', 5);
    const views = await Promise.all([t.engine.publicView(), t.engine.publicView(), t.engine.publicView()]);
    expect(reads).toBe(1);
    expect(views.map((v) => [v.serverNow, v.event?.status])).toEqual([[at('06:45', 5), 'open'], [at('06:45', 5), 'open'], [at('06:45', 5), 'open']]);
    t.clock.now = at('06:45', 7);
    t.store.failNext('announcements');
    expect((await Promise.allSettled([t.engine.publicView(), t.engine.publicView()])).map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(reads).toBe(2);
    expect((await t.engine.publicView()).event?.status).toBe('open'); // made again
    expect(reads).toBe(3);
  });
});

// F4 (final review): the database down must not write a warning every second
describe('failure lines (F4)', () => {
  const DOWN = 'the database is down';

  it('a tick that keeps failing: the first line, then one a minute with how many were not logged, one line once it works', async () => {
    const t = setup();
    await t.tickAt(at('06:44'));
    const live = t.store.liveEvents.bind(t.store);
    t.store.liveEvents = async () => { throw new Error(DOWN); };
    for (let s = 1; s <= 126; s++) await t.tickAt(at('06:44', s));
    const tick = `quiz: the tick failed (tried again in a second): ${DOWN}`;
    expect(t.lines.warn.filter((l) => l.startsWith('quiz: the tick'))).toEqual([
      tick, `${tick} (59 more failure(s) not logged since the last line)`, `${tick} (59 more failure(s) not logged since the last line)`,
    ]);
    // the chat lines' check (every 10 s) fails on its own too: at 06:44:10, then a minute later
    const mend = `quiz: the chat lines could not be checked (tried again in 10 s): ${DOWN}`;
    expect(t.lines.warn.filter((l) => l.startsWith('quiz: the chat lines'))).toEqual([mend, `${mend} (5 more failure(s) not logged since the last line)`]);
    expect(t.lines.warn).toHaveLength(5);
    t.store.liveEvents = live;
    await t.tickAt(at('06:44', 127));
    expect(t.lines.info).toContain('quiz: the tick works again (after 126 failure(s) in a row)');
    await t.tickAt(at('06:46', 10));
    expect(t.lines.info).toContain('quiz: the chat lines can be checked again (after 12 failure(s) in a row)');
    await t.tickAt(at('06:46', 11));
    expect(t.lines.warn).toHaveLength(5);
    expect(t.lines.info.filter((l) => / again /.test(l))).toHaveLength(2);
  });

  it('one event that keeps failing: its first line, then one a minute, one line once it works again', async () => {
    const t = await running(['alice']);
    const sweep = t.store.timeOutDue.bind(t.store);
    t.store.timeOutDue = async () => { throw new Error(DOWN); };
    for (let s = 0; s <= 61; s++) await t.tickAt(QUIZ + s * 1000);
    const line = `quiz: event 1 (Morning 2026-12-01 07:00 Manila): ${DOWN} (tried again next tick)`;
    expect(t.lines.warn).toEqual([line, `${line} (59 more failure(s) not logged since the last line)`]);
    t.store.timeOutDue = sweep;
    await t.tickAt(QUIZ + 62_000); // alice never answered: out, the event done
    expect(t.morning().status).toBe('done');
    expect(t.lines.info).toContain('quiz: event 1 (Morning 2026-12-01 07:00 Manila) works again (after 62 failure(s) in a row)');
    expect(t.lines.warn).toHaveLength(2);
  });
});
