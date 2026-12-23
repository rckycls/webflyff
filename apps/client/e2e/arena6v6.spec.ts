// custom (owner 2026-12-17): Arena 6v6 (docs/superpowers/specs/2026-12-17-arena-5v5-design.md in the server repo, the
// 6v6 design) against a scripted world server, on the desktop and on the phone: the window from the Start menu's Events
// folder, Join Queue's ARENA_JOIN and the searching line, a match found (the 15 s popup) answered with Accept's
// ARENA_ACCEPT, the padlock from Accept, and the scoreboard of a running match at the top centre, whole on the screen.
// Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import {
  createWorldScript, writeAddSelf, writeArenaLock, writeArenaPrompt, writeArenaQueue, writeArenaState, writeArenaTeams,
} from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function press(target: Locator): Promise<void> {
  if (isPhone()) await target.tap();
  else await target.click();
}

/** The element is whole inside the page. */
async function expectOnScreen(page: Page, element: Locator): Promise<void> {
  const box = await element.boundingBox();
  const { width, height } = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(height);
}

async function openArena(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Arena 6v6', exact: true }).click();
  const win = page.locator('.hud-arena-window');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Arena 6v6');
  return win;
}

// OFF for now (owner 2026-12-20): Arena 6v6 has no menu entry, so these tests are skipped
test.skip(true, 'Arena 6v6 is off for now');

test('Arena 6v6: the window, Join Queue, the match found, Accept, the lock and the scoreboard', async ({ page }, info) => {
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [] });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  const board = page.locator('.hud-arena-board');
  await expect(board).toBeHidden();

  // the window from the Start menu: the rules, the rank before any queue
  const win = await openArena(page);
  await expect(win).toContainText('First to 30 kills');
  await expectOnScreen(page, win);
  await shot('1-window');

  // Join Queue sends ARENA_JOIN; the World's answer: searching, the rank and record
  await press(win.locator('[data-arena="join"]'));
  await expect.poll(() => sentOf(gateway, PacketType.ARENA_JOIN).length, ON_FRAMES).toBe(1);
  gateway.pushCache(script.later([writeArenaQueue(SELF_ID, { state: 'searching', seconds: 0, rank: 120, wins: 14, losses: 9 })]));
  await expect(win).toContainText('Bronze · rank 120 (280 to Silver)', ON_FRAMES);
  await expect(win).toContainText(/Queue: searching\.\.\. 0:0\d/);
  await expect(win.locator('[data-arena="join"]')).toBeDisabled();
  await shot('2-searching');

  // a match found: the 15 s popup; Accept sends ARENA_ACCEPT 1 and the lock shows
  gateway.pushCache(script.later([writeArenaPrompt(SELF_ID, { kind: 'accept', seconds: 15 })]));
  const prompt = page.locator('.hud-arena-prompt');
  await expect(prompt).toBeVisible(ON_FRAMES);
  await expect(win).toBeHidden();
  await expect(prompt).toContainText('locks your equipment, skills and pets');
  await expect(prompt).toContainText(/1[0-5] s/);
  await expectOnScreen(page, prompt);
  await shot('3-accept');
  await press(prompt.locator('[data-arena="yes"]'));
  await expect(prompt).toBeHidden();
  await expect.poll(() => sentOf(gateway, PacketType.ARENA_ACCEPT).length, ON_FRAMES).toBe(1);
  const accept = decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.ARENA_ACCEPT)[0]!.body));
  expect(accept).toEqual({ type: 'arenaAccept', ok: true });
  gateway.pushCache(script.later([writeArenaLock(SELF_ID, { locked: true })]));
  await expect(board.locator('.hud-arena-lock')).toBeVisible(ON_FRAMES);
  await expect(board.locator('.hud-arena-lock')).toHaveText('LOCKED');

  // a running match: the scoreboard at the top centre, the clock counting, the own side marked
  gateway.pushCache(script.later([
    writeArenaTeams(SELF_ID, { teams: [{ playerId: SELF_PLAYER.playerId, team: 0 }] }),
    writeArenaState(SELF_ID, { phase: 'live', myTeam: 0, score: [3, 2], swapped: false, sincePhaseMs: 0, sinceLiveMs: 272_000 }),
  ]));
  await expect(board.locator('.hud-arena-score')).toBeVisible(ON_FRAMES);
  await expect(board.locator('.arena-side-name')).toHaveText(['TEAM A', 'TEAM B']);
  await expect(board.locator('.arena-side-kills')).toHaveText(['3', '2']);
  await expect(board.locator('.hud-arena-clock')).toHaveText(/^04:3\d$/);
  await expect(board.locator('.hud-arena-sub')).toBeHidden();
  await expect(board.locator('.hud-arena-side[data-side="0"]')).toHaveClass(/is-own/);
  await expectOnScreen(page, board);
  const box = (await board.boundingBox())!;
  const middle = page.viewportSize()!.width / 2;
  expect(Math.abs(box.x + box.width / 2 - middle)).toBeLessThan(box.width / 2);
  await shot('4-scoreboard');
});
