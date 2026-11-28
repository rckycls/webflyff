// @vitest-environment jsdom
// custom (owner 2026-11-28, Quiz Event): the Quiz window (world/quiz/quizWindow.ts) and the HUD icon (quizIcon.ts): JOIN
// only while the player can join, the window opening by itself at the start for a joined player with the owner's two
// lines over the countdown, the question's timer in its three looks, a press sent as the shown index, the owner's three
// victory lines, and the icon's label and countdown.

import { afterEach, expect, it, vi } from 'vitest';
import type { Answer, QuizAnswerResult, QuizChoices, QuizEventView, QuizJoinResult, QuizMeView, QuizPublicView } from '../src/site/vipApi';
import type { UiArt } from '../src/world/hud/art';
import { QuizIcon } from '../src/world/quiz/quizIcon';
import type { QuizApiLike } from '../src/world/quiz/quizRun';
import { QUIZ_TEXTS } from '../src/world/quiz/quizTexts';
import { QuizWatch } from '../src/world/quiz/quizWatch';
import { QuizWindow, scheduleText } from '../src/world/quiz/quizWindow';

const art: UiArt = { url: (key) => `/assets/${key}`, sheets: null };
const flush = async () => { for (let i = 0; i < 5; i++) await new Promise((resolve) => setTimeout(resolve, 0)); };
afterEach(() => document.body.replaceChildren());

const START = 1_800_000_000_000;
const event = (over: Partial<QuizEventView> = {}): QuizEventView => ({
  id: 7, status: 'open', label: 'afternoon', announceAt: START - 900_000, startAt: START, quizStartsAt: START + 15_000,
  registered: 6, humanWinners: null, endedAt: null, ...over,
});

function setUp(joined: boolean) {
  let local = 0;
  let server = START - 60_000;
  let pub: QuizPublicView = { serverNow: server, enabled: true, schedule: [{ time: '15:00', label: 'afternoon' }], event: event(), announcements: [] };
  // the server's own times; `*InMs` counted from its clock at each answer (none until it has started the event), the
  // question shown once open
  const opensAt = START + 15_000;
  const deadlineAt = opensAt + 10_000;
  let me: QuizMeView = {
    eventId: 7, joined, status: joined ? 'active' : 'none', position: 1, total: 10, opensInMs: null, deadlineInMs: null,
    question: null, out: null, character: joined ? '3' : null, rewardId: null,
  };
  const QUESTION = { position: 1, text: 'Who is the Flarine guard?', choices: ['A1', 'B1', 'C1', 'D1'] as QuizChoices };
  const meNow = (): QuizMeView => (me.status !== 'active' || server < START ? me : {
    ...me, opensInMs: opensAt - server, deadlineInMs: deadlineAt - server, question: server >= opensAt ? QUESTION : null,
  });
  const api = {
    session: vi.fn(async () => 'tester1'),
    login: vi.fn(async () => ({ ok: true, value: 'tester1' }) as Answer<string>),
    quizMe: vi.fn(async () => ({ ok: true, value: meNow() }) as Answer<QuizMeView>),
    quizJoin: vi.fn(async () => ({ ok: true, value: { joined: true, repeat: false, registered: 7 } }) as Answer<QuizJoinResult>),
    quizAnswer: vi.fn(async () => ({ ok: true, value: { result: 'winner', rewardId: 42 } }) as Answer<QuizAnswerResult>),
  } satisfies QuizApiLike;
  const watch = new QuizWatch({ quizPublic: async () => ({ ok: true, value: { ...pub, serverNow: server } }) }, () => local, null);
  const expected: number[] = [];
  const window = new QuizWindow({
    api, account: () => 'tester1', playerId: () => 3, expectMails: (id) => { expected.push(id); }, now: () => local,
  }, watch, art);
  document.body.append(window.element);
  const panel = () => window.element.querySelector<HTMLElement>('.quiz-panel')!;
  const join = () => window.element.querySelector<HTMLButtonElement>('[data-quiz="join"]')!;
  return {
    window, watch, api, expected, panel, join,
    setMe: (next: Partial<QuizMeView>) => { me = { ...me, ...next }; },
    setEvent: (next: Partial<QuizEventView>) => { pub = { ...pub, event: event(next) }; },
    advance: (ms: number) => { local += ms; server += ms; },
  };
}

it('shows JOIN only while the player can join, and joins', async () => {
  const w = setUp(false);
  await w.watch.poll();
  w.window.open();
  await flush();
  w.window.update();
  expect(w.join().hidden).toBe(false);
  expect(w.join().disabled).toBe(false);
  expect(w.panel().textContent).toContain('6 joined');
  expect(w.panel().textContent).toContain('Starts in 01:00');
  w.setMe({ joined: true, status: 'active' });
  w.join().click();
  await flush();
  w.window.update();
  expect(w.api.quizJoin).toHaveBeenCalledWith(7, 3);
  expect(w.join().hidden).toBe(true);
  expect(w.panel().textContent).toContain('7 joined');
  expect(w.panel().textContent).toContain(QUIZ_TEXTS.waiting);
});

it('opens by itself at the start for a joined player, counts down, asks, and shows the victory', async () => {
  const w = setUp(true);
  await w.watch.poll();
  w.window.update(); // the quiet check: joined, still before the start
  await flush();
  w.window.update();
  expect(w.window.isOpen).toBe(false);
  // the start: the countdown with the owner's two lines, the window open by itself
  w.advance(60_000);
  w.setEvent({ status: 'running' });
  await w.watch.poll();
  w.window.update();
  await flush();
  w.window.update();
  expect(w.window.isOpen).toBe(true);
  expect(w.panel().textContent).toContain('⚔️ THE FLYFF QUIZ EVENT IS ABOUT TO BEGIN!');
  expect(w.panel().textContent).toContain('Prepare yourself, Madrigalian! Answer 10 questions correctly to win!');
  expect(w.panel().querySelector('.quiz-count')!.textContent).toBe('15');
  await flush(); // the opening's own `me` answered
  w.advance(2_000);
  w.window.update();
  expect(w.panel().querySelector('.quiz-count')!.textContent).toBe('13');
  // closed during the quiz: it stays closed (CLOSE only hides it)
  w.window.close();
  w.window.update();
  expect(w.window.isOpen).toBe(false);
  w.window.open();
  await flush();
  // the quiz: question 1 of 10, the timer from the server's deadline
  w.advance(13_000);
  w.window.update();
  await flush();
  w.window.update();
  expect(w.panel().textContent).toContain('Question 1/10');
  expect(w.panel().textContent).toContain('Who is the Flarine guard?');
  const timer = () => w.panel().querySelector<HTMLElement>('.quiz-timer')!;
  expect([timer().textContent, timer().className]).toEqual(['10', 'quiz-timer is-normal']);
  w.advance(5_000);
  w.window.update();
  expect([timer().textContent, timer().className]).toEqual(['5', 'quiz-timer is-warning']);
  w.advance(3_000);
  w.window.update();
  expect([timer().textContent, timer().className]).toEqual(['2', 'quiz-timer is-critical']);
  const choices = [...w.panel().querySelectorAll<HTMLButtonElement>('.quiz-choice')];
  expect(choices.map((b) => b.dataset.choice)).toEqual(['A', 'B', 'C', 'D']);
  // the server says right: Correct! under the question just answered (1/10), the next one named
  w.api.quizAnswer.mockResolvedValueOnce({ ok: true, value: { result: 'right', nextInMs: 1_500, position: 2 } } as Answer<QuizAnswerResult>);
  choices[2]!.click();
  await flush();
  w.window.update();
  expect(w.api.quizAnswer).toHaveBeenCalledWith(7, 1, 2);
  expect([...w.panel().children].map((c) => c.textContent)).toEqual(['Question 1/10', '', '✔ Correct!', 'Next: question 2/10…']);
  // 1.5 s later the server is asked: it says the player won (its word, not this window's)
  w.setMe({ status: 'winner', rewardId: 42 });
  w.advance(1_500);
  w.window.update();
  await flush();
  w.window.update();
  expect([...w.panel().children].map((c) => c.textContent)).toEqual([
    '🏆 CONGRATULATIONS!', 'YOU HAVE SUCCESSFULLY COMPLETED THE FLYFF QUIZ EVENT!', 'You are one of the winners!', QUIZ_TEXTS.reward,
  ]);
  expect(w.expected).toEqual([42]);
});

// review round 1: a lapsed site session at the start asks for the password; the joined player must see it
it('opens by itself for the password when the site session lapsed at the start, then goes on', async () => {
  const w = setUp(true);
  await w.watch.poll();
  w.window.update(); // the quiet check: joined
  await flush();
  w.window.update();
  expect(w.window.isOpen).toBe(false);
  // the start's `me` is refused for the session, and no fresh session comes
  w.api.quizMe.mockResolvedValueOnce({ ok: false, error: 'session' } as Answer<QuizMeView>);
  w.api.session.mockResolvedValue(undefined as unknown as string);
  w.advance(60_000);
  w.setEvent({ status: 'running' });
  await w.watch.poll();
  w.window.update();
  await flush();
  w.window.update();
  expect(w.window.isOpen).toBe(true);
  const input = w.window.window.input('WIDC_PASSWORD');
  expect(input.closest<HTMLElement>('[data-control]')!.hidden).toBe(false);
  expect(w.panel().textContent).toContain(QUIZ_TEXTS.password);
  // the password: the run goes on, to the countdown
  w.api.session.mockResolvedValue('tester1');
  input.value = 'secret';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
  await flush();
  w.window.update();
  expect(w.api.login).toHaveBeenCalledWith('tester1', 'secret');
  expect(input.closest<HTMLElement>('[data-control]')!.hidden).toBe(true);
  expect(w.panel().querySelector('.quiz-count')!.textContent).toBe('15');
});

// F1 (final review): the server holds the right answer while somebody may still answer that question
it('Game Over with the right answer held: the waiting line, then the answer from a later me', async () => {
  const w = setUp(true);
  w.advance(70_000); // the quiz runs
  w.setEvent({ status: 'running' });
  w.setMe({ status: 'out', out: { reason: 'wrong', position: 1, rightChoice: null, explanation: null } });
  await w.watch.poll();
  w.window.open();
  await flush();
  w.window.update();
  expect(w.panel().textContent).toContain(QUIZ_TEXTS.gameOver);
  expect(w.panel().textContent).toContain(QUIZ_TEXTS.answerHeld);
  expect(w.panel().querySelector('.quiz-answer')).toBeNull();
  const asked = w.api.quizMe.mock.calls.length;
  w.setMe({ out: { reason: 'wrong', position: 1, rightChoice: 2, explanation: 'Because the guard says so.' } });
  w.advance(2_000);
  w.window.update();
  await flush();
  w.window.update();
  expect(w.api.quizMe.mock.calls.length).toBe(asked + 1);
  expect(w.panel().textContent).toContain(QUIZ_TEXTS.gameOver);
  expect(w.panel().textContent).not.toContain(QUIZ_TEXTS.answerHeld);
  expect(w.panel().querySelector('.quiz-answer')!.textContent).toBe('The right answer: C');
  expect(w.panel().querySelector('.quiz-explain')!.textContent).toBe('Because the guard says so.');
});

it("names the schedule's times in Manila time", () => {
  const base = { serverNow: 0, event: null, announcements: [] };
  expect(scheduleText({ ...base, enabled: true, schedule: [{ time: '07:00', label: 'm' }, { time: '15:00', label: 'a' }, { time: '23:00', label: 'e' }] }))
    .toBe('Every day at 7:00 AM, 3:00 PM and 11:00 PM (Manila time)');
  expect(scheduleText({ ...base, enabled: false, schedule: [] })).toBe(QUIZ_TEXTS.off);
});

it('the icon: hidden with no event, then the label and the countdown', () => {
  let state = { visible: false, label: 'QUIZ EVENT' as const, countdown: '' };
  const press = vi.fn();
  const icon = new QuizIcon(() => state, press);
  expect(icon.element.hidden).toBe(true);
  state = { visible: true, label: 'QUIZ EVENT', countdown: '14:59' };
  icon.refresh();
  expect(icon.element.hidden).toBe(false);
  expect(icon.element.querySelector('.hud-quiz-label')!.textContent).toBe('QUIZ EVENT');
  expect(icon.element.querySelector('.hud-quiz-countdown')!.textContent).toBe('14:59');
  // owner 2026-11-29: transparent, words only (no drawn picture)
  expect(icon.element.querySelector('svg')).toBeNull();
  icon.element.click();
  expect(press).toHaveBeenCalledTimes(1);
  state = { visible: true, label: 'QUIZ EVENT', countdown: 'LIVE' };
  icon.refresh();
  expect(icon.element.hasAttribute('data-live')).toBe(true);
});
