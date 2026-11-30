// 2026-11-30 (owner: "Have to scroll down to see all the contents overlapping ... make the window taller. Make it more
// readable for both desktop and mobile"): the Quiz Event window (world/quiz/quizWindow.ts) against a pretend quiz service
// (page.route): the lobby, the password row of a lapsed session and a question all fit the window without scrolling, the
// password row never covers the panel's words, and the window is whole above the task bar on a PC and a phone.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { enterFlaris, playGateway } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

const EVENT_ID = 5;

function publicView(status: 'open' | 'running'): unknown {
  const now = Date.now();
  return {
    serverNow: now, enabled: true,
    schedule: [{ time: '07:00', label: 'Morning' }, { time: '15:00', label: 'Afternoon' }, { time: '23:00', label: 'Night' }],
    event: {
      id: EVENT_ID, status, label: 'Afternoon', announceAt: now - 60_000, startAt: now + (status === 'open' ? 812_000 : -30_000),
      quizStartsAt: status === 'running' ? now - 20_000 : null, registered: 4, humanWinners: null, endedAt: null,
    },
    announcements: [],
  };
}

const notJoined = { eventId: EVENT_ID, joined: false, status: 'none', position: 0, total: 10, opensInMs: null, deadlineInMs: null, question: null, out: null, character: null, rewardId: null };

async function quizService(page: Page, status: 'open' | 'running', session: boolean, me: unknown): Promise<void> {
  await page.route('**/api/quiz/public', (route) => route.fulfill({ json: publicView(status) }));
  await page.route('**/api/account/session', (route) => (session
    ? route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }) // the harness's account (worldHarness.ts)
    : route.fulfill({ status: 401, json: { error: 'session' } })));
  await page.route('**/api/quiz/me', (route) => (session ? route.fulfill({ json: me }) : route.fulfill({ status: 401, json: { error: 'session' } })));
}

async function openQuiz(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Extras', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Quiz Event' }).click();
  const win = page.locator('.hud-quiz');
  await expect(win).toBeVisible();
  return win;
}

async function expectWhole(page: Page, win: Locator): Promise<void> {
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  const bar = await page.locator('.hud-taskbar-strip').boundingBox();
  if (bar !== null) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5);
}

/** The panel shows all its words: nothing to scroll. */
async function expectNoScroll(win: Locator): Promise<void> {
  const { scroll, client } = await win.locator('.quiz-panel').evaluate((el) => ({ scroll: el.scrollHeight, client: el.clientHeight }));
  expect(scroll, 'the panel scrolls').toBeLessThanOrEqual(client + 1);
}

/** The panel's last line ends above `row` (a row over the panel's foot). */
async function expectAbove(win: Locator, row: Locator): Promise<void> {
  const last = (await win.locator('.quiz-panel > :last-child').boundingBox())!;
  const top = (await row.boundingBox())!.y;
  expect(last.y + last.height, 'the panel\'s last line runs under the row').toBeLessThanOrEqual(top + 0.5);
}

test('the lobby: schedule, countdown, about, joined and JOIN, all shown without scrolling', async ({ page }, info) => {
  await quizService(page, 'open', true, notJoined);
  await playGateway(page);
  await enterFlaris(page);
  const win = await openQuiz(page);
  await expect(win.locator('.quiz-joined')).toHaveText('4 joined');
  await expect(win.locator('button.quiz-join')).toBeVisible();
  await expectNoScroll(win);
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath(isPhone() ? 'quiz-lobby-phone.png' : 'quiz-lobby-desktop.png') });
});

test('a lapsed session: the password row under all the words, nothing scrolls or overlaps', async ({ page }, info) => {
  await quizService(page, 'open', false, notJoined);
  await playGateway(page);
  await enterFlaris(page);
  const win = await openQuiz(page);
  const password = win.locator('[data-control="WIDC_PASSWORD"]');
  await expect(password).toBeVisible();
  await expect(win.locator('.quiz-state')).toHaveText('Type your password to take part in the quiz.');
  await expectNoScroll(win);
  await expectAbove(win, password);
  await expectAbove(win, win.locator('[data-control="WIDC_STATIC1"]'));
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath(isPhone() ? 'quiz-password-phone.png' : 'quiz-password-desktop.png') });
});

test('a question with long words fits: number, timer, question and the four answers', async ({ page }, info) => {
  const question = {
    position: 3,
    text: 'Which monster drops the Bloody Hood in the Flaris Desert, west of the town of Darken, after the sun goes down?',
    choices: ['Giant Lawolf of the northern forest', 'Mia, the Captain of the Mias', 'Bucrow of the Volkane hills', 'Red Mantis of the Darkon desert'],
  };
  await quizService(page, 'running', true, {
    ...notJoined, joined: true, status: 'active', position: 3, deadlineInMs: 8000, question,
  });
  await playGateway(page);
  await enterFlaris(page);
  // a joined player's window opens by itself in the quiz
  const win = page.locator('.hud-quiz');
  await expect(win).toBeVisible();
  await expect(win.locator('.quiz-choice')).toHaveCount(4);
  await expectNoScroll(win);
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath(isPhone() ? 'quiz-question-phone.png' : 'quiz-question-desktop.png') });
});
