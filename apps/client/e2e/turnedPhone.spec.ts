// 2026-11-24 (owner: "i want to be able to rotate view in landscape without help of phone rotate settings", then "phones
// should only have landscape mode. no way to go portrait"): a touch phone held upright, its rotation lock on, draws the
// game turned on its side (src/turn/turnedFrame.ts). The phone project's Pixel 7 held upright (390 x 844 CSS px, an
// iPhone 13's): the lobby and the world laid out as on a landscape phone, the floating keyboard typing, the joystick moving
// the player forward for a finger pushed up the turned screen, the Start menu and a window's buttons answering a tap; turned
// on its side for real, the game is as it always was. A PC's tall window keeps its cover (landscape.spec.ts).

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  OBJSTA_FMOVE, OBJSTA_MOVE_ALL, OBJSTA_STAND, ON_FRAMES, enterFlaris, movedState, movesOf, playGateway,
} from './worldHarness';

/** An iPhone 13 upright, and on its side. */
const UPRIGHT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

test.describe.configure({ timeout: 120_000 });
test.skip(({ hasTouch }) => !hasTouch, "a touch screen's: a PC's tall window keeps its cover");

const isTurned = (page: Page): Promise<boolean> => page.evaluate(() => document.documentElement.hasAttribute('data-turned'));
/** The window's size as the game reads it. */
const gameWindow = (page: Page) => page.evaluate(() => ({ width: window.innerWidth, height: window.innerHeight }));
/** The element's box as the game reads it (in the turned frame). */
const frameBox = (locator: Locator) => locator.evaluate((element) => {
  const box = element.getBoundingClientRect();
  return { x: box.x, y: box.y, width: box.width, height: box.height };
});

/** Whether a tap at the middle of `locator` lands on it, asked as the game asks (its boxes and `elementFromPoint`). */
async function tapLandsOn(locator: Locator): Promise<boolean> {
  return locator.evaluate((element) => {
    const box = element.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top !== null && element.contains(top);
  });
}

/** The frame's point (`x`, `y`) on the upright screen of `UPRIGHT`'s width (turnRules.ts: `toPage`, no insets). */
const onScreen = (x: number, y: number): { x: number; y: number } => ({ x: UPRIGHT.width - y, y: x });

test('upright, the lobby is turned on its side: laid out for landscape, its taps and the floating keyboard where the finger is', async ({ page }, info) => {
  await page.setViewportSize(UPRIGHT);
  await page.goto('/play/');
  const logIn = page.getByRole('button', { name: 'Log in' });
  await expect(logIn).toBeVisible();
  expect(await isTurned(page)).toBe(true);
  // no cover: the game sees a landscape window, the frame across the phone's height
  await expect(page.locator('.landscape-cover')).toBeHidden();
  expect(await gameWindow(page)).toEqual(LANDSCAPE);
  expect(await tapLandsOn(logIn)).toBe(true);
  // the Account box, wide in the game, stands tall on the upright screen
  const account = page.getByLabel('Account');
  const onPage = (await account.boundingBox())!;
  const inFrame = await frameBox(account);
  expect(onPage.height).toBeGreaterThan(onPage.width);
  expect(inFrame.width).toBeGreaterThan(inFrame.height);
  expect(inFrame.width).toBeCloseTo(onPage.height, 0);

  // a tap on it brings the game's keyboard, whose keys type where the finger is
  await account.tap();
  const keyboard = page.locator('.floating-keyboard');
  await expect(keyboard).toBeVisible();
  for (const key of ['w', 'e', 'b']) await keyboard.locator(`[data-key="${key}"]`).tap();
  await expect(account).toHaveValue('web');
  await keyboard.locator('[data-key="back"]').tap();
  await expect(account).toHaveValue('we');
  // the keyboard stands inside the turned frame, under the box (clear of it)
  const keys = await frameBox(keyboard), box = await frameBox(account);
  expect(keys.x).toBeGreaterThanOrEqual(0);
  expect(keys.y).toBeGreaterThanOrEqual(0);
  expect(keys.x + keys.width).toBeLessThanOrEqual(LANDSCAPE.width + 0.5);
  expect(keys.y + keys.height).toBeLessThanOrEqual(LANDSCAPE.height + 0.5);
  expect(keys.y >= box.y + box.height || keys.y + keys.height <= box.y).toBe(true);
  await page.screenshot({ path: info.outputPath('turned-lobby-keyboard.png') });
  // its X closes it (over Log in on a landscape phone's short screen). Forced: the keyboard goes at the finger's down, so the
  // tap's click lands on the lobby behind it, which Playwright's check of the tap's target calls a miss
  await keyboard.getByRole('button', { name: 'Close the keyboard' }).tap({ force: true });
  await expect(keyboard).toBeHidden();
  await expect(account).toHaveValue('we');

  // on its side for real: nothing turned, the window the page's own
  await page.setViewportSize(LANDSCAPE);
  await expect.poll(() => isTurned(page)).toBe(false);
  expect(await gameWindow(page)).toEqual(LANDSCAPE);
  expect(await page.evaluate(() => document.body.style.transform)).toBe('');
  await expect(logIn).toBeVisible();
  expect(await tapLandsOn(logIn)).toBe(true);
});

test('upright in the world: the joystick moves the player forward for a finger pushed up the turned screen, the Start menu and a window answer taps', async ({ page }, info) => {
  const gateway = await playGateway(page);
  await page.setViewportSize(UPRIGHT);
  await enterFlaris(page);
  expect(await isTurned(page)).toBe(true);
  expect(await gameWindow(page)).toEqual(LANDSCAPE);
  // the task bar along the frame's bottom, which is the upright screen's left edge
  const bar = await frameBox(page.locator('.hud-taskbar-strip'));
  expect(bar.y + bar.height).toBeCloseTo(LANDSCAPE.height, 0);
  expect((await page.locator('.hud-taskbar-strip').boundingBox())!.x).toBeLessThan(1);

  // a finger down at the frame's (120, 65%) and pushed 40 px up the frame: on the upright screen, 40 px to the right
  const joystick = page.locator('.joystick');
  await expect(joystick).toBeHidden();
  const start = onScreen(120, LANDSCAPE.height * 0.65), pushed = onScreen(120, LANDSCAPE.height * 0.65 - 40);
  const session = await page.context().newCDPSession(page);
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 1, ...start }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ id: 1, ...pushed }] });
  await expect(joystick).toBeVisible();
  // the stick stands where the finger went down, in the frame
  const stick = await frameBox(joystick);
  expect(stick.x).toBeLessThanOrEqual(120);
  expect(stick.x + stick.width).toBeGreaterThanOrEqual(120);
  expect(stick.y).toBeLessThanOrEqual(LANDSCAPE.height * 0.65);
  expect(stick.y + stick.height).toBeGreaterThanOrEqual(LANDSCAPE.height * 0.65 - 40);
  await page.screenshot({ path: info.outputPath('turned-world-joystick.png') });
  // forward, as up the stick is on a landscape phone (a wrong turn would strafe, or walk back)
  await expect.poll(() => movesOf(gateway).length, ON_FRAMES).toBeGreaterThan(0);
  expect(movedState(movesOf(gateway).at(-1)!) & OBJSTA_MOVE_ALL).toBe(OBJSTA_FMOVE);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await session.detach();
  await expect.poll(() => movedState(movesOf(gateway).at(-1)!) & OBJSTA_MOVE_ALL, ON_FRAMES).toBe(OBJSTA_STAND);

  // the Start menu and a window: each tap lands on what the finger is on
  await page.getByRole('button', { name: 'Start' }).tap();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await menu.getByRole('menuitem', { name: 'Character' }).tap();
  const character = page.locator('.hud-character');
  await expect(character).toBeVisible();
  const close = character.locator('.hud-window-close');
  expect(await tapLandsOn(close)).toBe(true);
  await page.screenshot({ path: info.outputPath('turned-world-character.png') });
  await close.tap();
  await expect(character).toBeHidden();

  // on its side for real: the same world, nothing turned, the Start button still answers
  await page.setViewportSize(LANDSCAPE);
  await expect.poll(() => isTurned(page)).toBe(false);
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(menu).toBeVisible();
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(menu).toBeHidden();
  // and upright again
  await page.setViewportSize(UPRIGHT);
  await expect.poll(() => isTurned(page)).toBe(true);
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(menu).toBeVisible();
});
