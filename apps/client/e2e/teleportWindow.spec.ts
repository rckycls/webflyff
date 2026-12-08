// custom (owner 2026-11-19): the Teleport window against the pretend world server (docs/superpowers/plans/2026-11-19-
// teleport-window.md): from the Start menu (its own line since 2026-12-08), whole on the screen above the task bar.
// 2026-12-08 (owner, "Remove vip for teleporting. Make it 100k per teleport 80k for vip1 and 2 the. 50k for 3 and 4"; "Add
// the designated error messages when using this on their limits"; "Do not include the amounts or limits for other vips"):
// a regular player's far place (Volcane, once VIP only) sent as TELEPORT_WINDOW 0x8fff0120 with 11 and the window closed;
// a VIP1 player's own price; penya short of the player's price said in the window and the chat, nothing sent.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeSetPos } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const TELEPORT_WINDOW = 0x8fff0120;
const REGULAR = 0x46, VIP1 = 0x41; // 'F', 'A' (_Common/authorization.h)
/** Where the pretend World puts the player after the teleport: a SETPOS near the square, so no far map is streamed. */
const NEARBY: [number, number, number] = [SQUARE[0] + 20, SQUARE[1], SQUARE[2] + 20];

function script(authorization: number, gold = 1_000_000) {
  const own = newVagrantOwn();
  own.gold = gold;
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, authorization, own } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
/** The places sent: the int after DPID_UNKNOWN and the type. */
const places = (gateway: Gateway): number[] => sentOf(gateway, TELEPORT_WINDOW).map((s) => s.body.readInt32LE(8));

async function press(page: Page, target: Locator): Promise<void> {
  if (isPhone()) await target.tap();
  else await target.click();
}

async function openTeleport(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Teleport', exact: true }).click(); // 2026-12-08: a line of its own, no folder
  const win = page.locator('.hud-teleport');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Teleport');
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

test('Teleport: every place open to a regular player at 100,000; Volcane is sent as 11 and the window closes', async ({ page }, info) => {
  const s = script(REGULAR);
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  const win = await openTeleport(page);
  await expect(win.locator('[role="option"]')).toHaveCount(14);
  await expect(win.locator('[role="option"][data-locked]')).toHaveCount(0);
  await expect(win.locator('.teleport-vip')).toHaveCount(0);
  await expect(win.locator('[data-control="WIDC_STATIC1"]')).toHaveText('Flaris');
  await expect(win.locator('[data-control="WIDC_STATIC2"]')).toHaveText('100,000 Penya');
  await expectWhole(page, win);

  await press(page, win.locator('[role="option"][data-place="11"]'));
  await expect(win.locator('[data-control="WIDC_STATIC1"]')).toHaveText('Volcane');
  await expect(win.locator('[data-control="WIDC_TEXT1"]')).not.toContainText('VIP');
  await page.screenshot({ path: info.outputPath('teleport-window.png') });
  await press(page, win.locator('[data-control="WIDC_APPLY"]'));
  await expect.poll(() => places(gateway)).toEqual([11]);
  // 2026-11-20 (owner): open until the World moves the player (its SETPOS), then closed
  await expect(win).toBeVisible();
  gateway.pushCache(s.later([writeSetPos(SELF_ID, NEARBY)]));
  await expect(win).toBeHidden();
});

test('Teleport: a VIP1 player reads only its own price and sends Darkon as 2', async ({ page }, info) => {
  const s = script(VIP1);
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  const win = await openTeleport(page);
  await expect(win.locator('[data-control="WIDC_STATIC2"]')).toHaveText('80,000 Penya (VIP 1)');
  await press(page, win.locator('[role="option"][data-place="2"]'));
  await expect(win.locator('[data-control="WIDC_STATIC1"]')).toHaveText('Darkon');
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('teleport-vip1.png') });
  await press(page, win.locator('[data-control="WIDC_APPLY"]'));
  await expect.poll(() => places(gateway)).toEqual([2]);
  gateway.pushCache(s.later([writeSetPos(SELF_ID, NEARBY)]));
  await expect(win).toBeHidden();
});

test('Teleport: penya short of the player\'s price is said in the window and the chat, and nothing is sent', async ({ page }, info) => {
  const s = script(REGULAR, 50_000);
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  const win = await openTeleport(page);
  await press(page, win.locator('[role="option"][data-place="11"]'));
  await press(page, win.locator('[data-control="WIDC_APPLY"]'));
  const short = 'Not enough penya to teleport: it costs 100,000 and you have 50,000.';
  await expect(win.locator('[data-control="WIDC_TEXT1"]')).toHaveText(short);
  await expect(page.locator('.hud-messages')).toContainText(short);
  await page.screenshot({ path: info.outputPath('teleport-short-penya.png') });
  await expect(win).toBeVisible();
  expect(places(gateway)).toEqual([]);
});
