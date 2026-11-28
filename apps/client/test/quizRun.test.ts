// custom (owner 2026-11-28, Quiz Event): a joined player's run through the quiz (world/quiz/quizRun.ts) against a fake
// web service that alone holds the answer key and the clock's deadlines: join, the 15 s countdown, the questions with
// their timer, right / Game Over / Time's Up / Victory, a reload that keeps the timer, a 409 that re-reads the state,
// and a lost session; and the quiz reward mails' kind.
import { describe, expect, it, vi } from 'vitest';
import type {
  Answer, QuizAnswerResult, QuizChoiceIndex, QuizChoices, QuizEventView, QuizJoinResult, QuizMeView, QuizQuestion,
} from '../src/site/vipApi';
import { QUIZ_MAILS, expectedQuizRewards } from '../src/world/codes/codeMailTaker';
import { QuizRun, timerClass } from '../src/world/quiz/quizRun';
import type { QuizApiLike } from '../src/world/quiz/quizRun';

const START = 1_800_000_000_000;
const QUIZ_STARTS = START + 15_000;
const event = (over: Partial<QuizEventView> = {}): QuizEventView => ({
  id: 7, status: 'open', label: 'afternoon', announceAt: START - 900_000, startAt: START, quizStartsAt: QUIZ_STARTS,
  registered: 4, humanWinners: null, endedAt: null, ...over,
});
const question = (position: number): QuizQuestion => ({
  position, text: `Question ${position}?`, choices: [`${position}a`, `${position}b`, `${position}c`, `${position}d`] as QuizChoices,
});

/** The web service as the contract has it: it alone knows the answer key and decides; `*InMs` from its own clock. */
function fakeServer(clock: { now: number }, key: QuizChoiceIndex[]) {
  const s = {
    joined: true, status: 'active' as 'active' | 'out' | 'winner', position: 1, opensAt: QUIZ_STARTS, deadlineAt: QUIZ_STARTS + 10_000,
    out: null as QuizMeView['out'], rewardId: null as number | null, answered: new Set<number>(),
  };
  const outFor = (reason: 'wrong' | 'timeout') => {
    s.status = 'out';
    s.out = { reason, position: s.position, rightChoice: key[s.position - 1]!, explanation: `Because of ${s.position}.` };
  };
  const me = (): QuizMeView => {
    const now = clock.now;
    if (s.joined && s.status === 'active' && now > s.deadlineAt + 500) outFor('timeout');
    const active = s.joined && s.status === 'active';
    return {
      eventId: 7, joined: s.joined, status: s.joined ? s.status : 'none', position: s.position, total: key.length,
      opensInMs: active ? s.opensAt - now : null, deadlineInMs: active ? s.deadlineAt - now : null,
      question: active && now >= s.opensAt ? question(s.position) : null, out: s.out, character: s.joined ? '3' : null, rewardId: s.rewardId,
    };
  };
  const answer = (position: number, choice: QuizChoiceIndex): Answer<QuizAnswerResult> => {
    const now = clock.now;
    if (s.answered.has(position)) return { ok: false, error: 'answered' };
    if (s.status !== 'active') return { ok: false, error: 'not_active' };
    if (position !== s.position) return { ok: false, error: 'position' };
    s.answered.add(position);
    if (now > s.deadlineAt + 500) {
      outFor('timeout');
      return { ok: true, value: { result: 'timeout', rightChoice: s.out!.rightChoice, explanation: s.out!.explanation } };
    }
    if (choice !== key[position - 1]) {
      outFor('wrong');
      return { ok: true, value: { result: 'wrong', rightChoice: s.out!.rightChoice, explanation: s.out!.explanation } };
    }
    if (position === key.length) {
      s.status = 'winner';
      s.rewardId = 42;
      return { ok: true, value: { result: 'winner', rewardId: 42 } };
    }
    s.position++;
    s.opensAt = now + 1_500;
    s.deadlineAt = s.opensAt + 10_000;
    return { ok: true, value: { result: 'right', nextInMs: 1_500, position: s.position } };
  };
  return { state: s, me, answer };
}

function setUp(key: QuizChoiceIndex[] = [1, 2, 0, 3, 1, 2, 0, 3, 1, 2], options: { at?: number; joined?: boolean } = {}) {
  const clock = { now: options.at ?? START };
  const server = fakeServer(clock, key);
  server.state.joined = options.joined ?? true;
  const expected: number[] = [];
  const api = {
    session: vi.fn(async () => 'Tester1'),
    login: vi.fn(async () => ({ ok: true, value: 'tester1' }) as Answer<string>),
    quizMe: vi.fn(async (eventId: number) => { expect(eventId).toBe(7); return { ok: true, value: server.me() } as Answer<QuizMeView>; }),
    quizJoin: vi.fn(async (eventId: number, character: number) => {
      expect([eventId, character]).toEqual([7, 3]);
      server.state.joined = true;
      return { ok: true, value: { joined: true, repeat: false, registered: 5 } } as Answer<QuizJoinResult>;
    }),
    quizAnswer: vi.fn(async (_eventId: number, position: number, choice: QuizChoiceIndex) => server.answer(position, choice)),
  } satisfies QuizApiLike;
  const make = () => new QuizRun({ api, account: () => 'tester1', playerId: () => 3, expectMails: (id) => { expected.push(id); } }, () => clock.now);
  const run = make();
  return { run, make, api, server, clock, expected, advance: (ms: number) => { clock.now += ms; } };
}

describe('QuizRun', () => {
  it('joins in the open state, then waits for the start', async () => {
    const { run, api, advance } = setUp(undefined, { at: START - 600_000, joined: false });
    run.sync(event());
    await run.opened();
    expect(run.view).toMatchObject({ step: 'lobby', canJoin: true, joined: false, registered: 4 });
    await run.join();
    expect(api.quizJoin).toHaveBeenCalledTimes(1);
    expect(run.view).toMatchObject({ step: 'waiting', joined: true, canJoin: false, registered: 5, startsInMs: 600_000 });
    advance(1_000);
    await run.tick();
    expect(run.view.startsInMs).toBe(599_000);
  });

  it('goes countdown, question, right, question with the server deciding, the timer from deadlineInMs', async () => {
    const { run, api, advance } = setUp(undefined, { at: START - 2_000 });
    run.sync(event());
    await run.opened();
    expect(run.view.step).toBe('waiting');
    // the start: the 15 s countdown (the server asked again), 15, 14, 13 ...
    advance(2_000);
    run.sync(event({ status: 'running' }));
    await run.tick();
    expect(run.view).toMatchObject({ step: 'countdown', secondsLeft: 15 });
    advance(1_000);
    await run.tick();
    expect(run.view.secondsLeft).toBe(14);
    advance(13_500);
    await run.tick();
    expect(run.view.secondsLeft).toBe(1);
    // the quiz starts: question 1 of 10, its text from the server, 10 s on the clock
    advance(500);
    await run.tick();
    expect(run.view).toMatchObject({ step: 'question', position: 1, total: 10, secondsLeft: 10, timer: 'is-normal' });
    expect(run.view.question?.text).toBe('Question 1?');
    advance(4_000);
    await run.tick();
    expect(run.view).toMatchObject({ secondsLeft: 6, timer: 'is-normal' });
    advance(1_000);
    await run.tick();
    expect(run.view).toMatchObject({ secondsLeft: 5, timer: 'is-warning' });
    advance(3_000);
    await run.tick();
    expect(run.view).toMatchObject({ secondsLeft: 2, timer: 'is-critical' });
    // the right answer (the server's key says B): Correct, 1.5 s, then question 2 asked from the server
    await run.answer(1);
    expect(api.quizAnswer).toHaveBeenLastCalledWith(7, 1, 1);
    expect(run.view).toMatchObject({ step: 'right', position: 2, question: null });
    advance(1_000);
    await run.tick();
    expect(run.view.step).toBe('right');
    advance(500);
    await run.tick();
    expect(run.view).toMatchObject({ step: 'question', position: 2, secondsLeft: 10 });
    expect(run.view.question?.text).toBe('Question 2?');
    // a second press while one is on its way: one answer only
    const meCalls = api.quizMe.mock.calls.length;
    const first = run.answer(2);
    const second = run.answer(3);
    await Promise.all([first, second]);
    expect(api.quizAnswer).toHaveBeenCalledTimes(2);
    expect(run.view.step).toBe('right');
    expect(api.quizMe.mock.calls.length).toBe(meCalls);
  });

  it('shows Game Over with the right choice and the explanation the server gave', async () => {
    const { run, advance } = setUp(undefined, { at: QUIZ_STARTS + 1_000 });
    run.sync(event({ status: 'running' }));
    await run.opened();
    expect(run.view.step).toBe('question');
    await run.answer(3);
    expect(run.view).toMatchObject({
      step: 'out-wrong', out: { reason: 'wrong', position: 1, rightChoice: 1, explanation: 'Because of 1.', chosen: 3 },
    });
    expect(run.view.out?.question?.choices[1]).toBe('1b');
    // it stays (no more asking), whatever the clock does
    advance(60_000);
    await run.tick();
    expect(run.view.step).toBe('out-wrong');
  });

  it("says Time's Up when no answer came by the deadline (the server's word)", async () => {
    const { run, api, advance } = setUp(undefined, { at: QUIZ_STARTS });
    run.sync(event({ status: 'running' }));
    await run.opened();
    advance(10_000);
    await run.tick();
    expect(run.view).toMatchObject({ step: 'question', secondsLeft: 0, timer: 'is-critical' });
    // past the deadline and its grace: the server is asked, and it says timeout
    const before = api.quizMe.mock.calls.length;
    advance(1_100);
    await run.tick();
    expect(api.quizMe.mock.calls.length).toBe(before + 1);
    expect(run.view).toMatchObject({ step: 'out-timeout', out: { reason: 'timeout', rightChoice: 1, explanation: 'Because of 1.' } });
  });

  it('survives a reload: a new run on the same server state keeps the timer', async () => {
    const { run, make, advance } = setUp(undefined, { at: QUIZ_STARTS });
    run.sync(event({ status: 'running' }));
    await run.opened();
    expect(run.view).toMatchObject({ step: 'question', position: 1, secondsLeft: 10 });
    advance(3_000);
    await run.tick();
    expect(run.view.secondsLeft).toBe(7);
    // the page reloads (or a second tab): nothing of the old run is kept but the server
    const reloaded = make();
    reloaded.sync(event({ status: 'running' }));
    await reloaded.opened();
    expect(reloaded.view).toMatchObject({ step: 'question', position: 1, secondsLeft: 7 });
    expect(reloaded.view.question?.text).toBe('Question 1?');
    advance(2_000);
    await reloaded.tick();
    expect(reloaded.view).toMatchObject({ secondsLeft: 5, timer: 'is-warning' });
  });

  it('turns a 409 answered into a re-read of the state', async () => {
    const { run, api, server, clock } = setUp(undefined, { at: QUIZ_STARTS + 2_000 });
    run.sync(event({ status: 'running' }));
    await run.opened();
    expect(run.view.step).toBe('question');
    // another tab answered question 1 right meanwhile
    expect(server.answer(1, 1)).toMatchObject({ ok: true, value: { result: 'right' } });
    const before = api.quizMe.mock.calls.length;
    await run.answer(0);
    expect(await api.quizAnswer.mock.results.at(-1)!.value).toEqual({ ok: false, error: 'answered' });
    expect(api.quizMe.mock.calls.length).toBe(before + 1);
    // what the server says now: question 2 on its way, never a verdict made up here
    expect(run.view).toMatchObject({ step: 'right', position: 2, out: null });
    clock.now += 1_500;
    await run.tick();
    expect(run.view).toMatchObject({ step: 'question', position: 2 });
  });

  it('wins on the last right answer and expects the reward mails', async () => {
    const { run, expected, advance } = setUp([2, 0], { at: QUIZ_STARTS });
    run.sync(event({ status: 'running' }));
    await run.opened();
    await run.answer(2);
    advance(1_500);
    await run.tick();
    expect(run.view).toMatchObject({ step: 'question', position: 2, total: 2 });
    await run.answer(0);
    expect(run.view).toMatchObject({ step: 'winner', rewardId: 42 });
    expect(expected).toEqual([42]);
    // a reload after the win: the server's rewardId is expected again (the page's set was lost)
    const { run: again, expected: expectedAgain, server } = setUp([2, 0], { at: QUIZ_STARTS + 30_000 });
    Object.assign(server.state, { status: 'winner', position: 2, rewardId: 42 });
    again.sync(event({ status: 'done', endedAt: QUIZ_STARTS + 30_000 }));
    await again.opened();
    expect(again.view.step).toBe('winner');
    expect(expectedAgain).toEqual([42]);
  });

  it('shows the end for a player who did not join, and no JOIN once it started', async () => {
    const { run } = setUp(undefined, { at: START + 20_000, joined: false });
    run.sync(event({ status: 'running' }));
    await run.opened();
    expect(run.view).toMatchObject({ step: 'ended', canJoin: false, joined: false });
  });

  it('asks the password after a lost session, then goes on', async () => {
    const { run, api } = setUp(undefined, { at: START - 60_000 });
    api.session.mockResolvedValue(undefined as unknown as string);
    run.sync(event());
    await run.opened();
    expect(run.view.step).toBe('password');
    api.session.mockResolvedValue('tester1');
    await run.password('secret');
    expect(api.login).toHaveBeenCalledWith('tester1', 'secret');
    expect(run.view.step).toBe('waiting');
  });

  it('checks quietly whether the player joined (never the password row)', async () => {
    const { run, api } = setUp(undefined, { at: START - 60_000 });
    run.sync(event());
    expect(await run.check()).toBe(true);
    expect(run.view.step).toBe('waiting');
    const { run: other, api: otherApi } = setUp(undefined, { at: START - 60_000 });
    otherApi.session.mockResolvedValue(undefined as unknown as string);
    other.sync(event());
    expect(await other.check()).toBe(false);
    expect(other.view.step).not.toBe('password');
    expect(otherApi.quizMe).not.toHaveBeenCalled();
    expect(api.quizMe).toHaveBeenCalledTimes(1);
  });

  it('names the timer states by the seconds left', () => {
    expect([10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(timerClass)).toEqual([
      'is-normal', 'is-normal', 'is-normal', 'is-normal', 'is-normal', 'is-warning', 'is-warning', 'is-warning', 'is-critical', 'is-critical', 'is-critical',
    ]);
  });
});

describe('the quiz reward mails', () => {
  it('are their own kind, titled Quiz reward #<id>', () => {
    expect(QUIZ_MAILS.expected).toBe(expectedQuizRewards);
    expect(QUIZ_MAILS.title.exec('Quiz reward #42')?.[1]).toBe('42');
    expect(QUIZ_MAILS.title.test('Vote reward #42')).toBe(false);
    expect(QUIZ_MAILS.title.test('Quiz reward #42 ')).toBe(false);
  });
});
