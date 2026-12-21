// custom (owner 2026-12-21): the Scroll of Transfer Piercing and the Scroll of Transfer Awakening (Same Kind) against the
// pretend world server (docs/2026-12-21-transfer-scrolls.md): a double-click on the scroll in the bag (a phone's tap and Use)
// opens its window with the scroll in its row, the From and To items put in from the bag, the boxes of words, the Yes/No box,
// TRANSFER_WINDOW 0x8fff0270 sent, the World's answer drawn, and the window closing when the scroll stack is used up.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeUpdateItem, writeUpdateItemEx } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const WOODEN_SWORD = 21, LONG_SWORD = 23, PLIM_STICK = 181, COTTON_SUIT = 502;
const TRANSFER_PIERCE = 20998, TRANSFER_AWAKEN = 20999;
const WING_CARD_STR = 20290, WING_CARD_DEX = 20291;
const TRANSFER_WINDOW = 0x8fff0270;
/** STR +20, Attack Speed +15%, Max. HP +250 (itemTooltip.test.ts). */
const AWAKENING = 0x08cfa184b0041400n;
const UI_NUM = 0, UI_RANDOMOPTITEMID = 10;

function script() {
  const own = newVagrantOwn();
  own.inventory = [
    { objectId: 3, itemId: WOODEN_SWORD, count: 1, piercing: [WING_CARD_STR, 0, WING_CARD_DEX] },
    { objectId: 4, itemId: LONG_SWORD, count: 1, piercing: [WING_CARD_DEX] },
    { objectId: 5, itemId: COTTON_SUIT, count: 1 },
    { objectId: 6, itemId: TRANSFER_PIERCE, count: 2 },
    { objectId: 7, itemId: TRANSFER_AWAKEN, count: 1 },
    { objectId: 8, itemId: WOODEN_SWORD, count: 1, randomOption: AWAKENING },
    { objectId: 9, itemId: LONG_SWORD, count: 1 },
    { objectId: 10, itemId: PLIM_STICK, count: 1, randomOption: AWAKENING },
  ] as typeof own.inventory;
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
/** The packets' three DWORDs, after DPID_UNKNOWN and the type. */
const words = (gateway: Gateway): number[][] => sentOf(gateway, TRANSFER_WINDOW).map((s) => [8, 12, 16].map((at) => s.body.readUInt32LE(at)));

async function openBag(page: Page): Promise<void> {
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).click();
  else await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory [data-bag-slot="0"]')).toBeVisible(ON_FRAMES);
}

/** A bag item pressed as the player does: the desktop's double-click, the phone's tap. */
async function putIn(page: Page, slot: number): Promise<void> {
  const cell = page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
  if (isPhone()) await cell.tap();
  else await cell.dblclick();
}

/** The scroll used from the bag: the desktop's double-click; on a phone its card's Use. */
async function useScroll(page: Page, slot: number): Promise<void> {
  const cell = page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
  if (!isPhone()) {
    await cell.dblclick();
    return;
  }
  await cell.tap();
  await page.locator('[data-item-action="use"]').tap();
}

async function expectOnScreen(page: Page, win: Locator): Promise<void> {
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  const bar = await page.locator('.hud-taskbar-strip').boundingBox();
  if (bar !== null) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5);
}

test('Transfer Piercing: the scroll opens its window; a sword and a sword go in, a suit does not; Yes sends the three ids', async ({ page }, info) => {
  const s = script();
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  await openBag(page);
  await useScroll(page, 6);
  const win = page.locator('.hud-transfer-pierce');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Transfer Piercing');
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(1); // the scroll, put in by itself
  await expect(win.locator('[data-control="WIDC_STATIC5"] img')).toHaveAttribute('alt', 'Scroll of Transfer Piercing');
  await expect(page.locator('.hud-inventory')).toBeVisible();
  await expect(page.locator('.hud-awaken')).toHaveCount(0);

  await putIn(page, 3);
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(2);
  await expect(win.locator('[data-control="WIDC_FROM"] .hud-transfer-line').first()).toHaveText('Piercing slots: 3');
  await expect(win.locator('[data-control="WIDC_FROM"] .hud-transfer-line')).toHaveCount(4);
  await putIn(page, 5); // a suit beside a sword: refused, in the chat
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(2);
  await putIn(page, 4);
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(3);
  await expect(win.locator('[data-control="WIDC_TO"] .hud-transfer-line').first()).toHaveText('Piercing slots: 1');
  await expectOnScreen(page, win);
  await page.screenshot({ path: info.outputPath('transfer-piercing-window.png') });

  await win.locator('[data-control="WIDC_TRANSFER"] button').click();
  const confirm = page.locator('.hud-transfer-confirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('Move the piercing of');
  await expect(confirm).toContainText('is replaced');
  await expect(confirm.getByRole('checkbox')).toHaveCount(0); // no "Don't ask again"
  await page.screenshot({ path: info.outputPath('transfer-piercing-confirm.png') });
  await confirm.locator('[data-control="WIDC_NO"]').click();
  await expect(confirm).toBeHidden();
  expect(words(gateway)).toEqual([]);
  await win.locator('[data-control="WIDC_TRANSFER"] button').click();
  await confirm.locator('[data-control="WIDC_YES"]').click();
  await expect(confirm).toBeHidden();
  await expect.poll(() => words(gateway), ON_FRAMES).toEqual([[6, 3, 4]]);

  // a right click (a phone's tap) on To takes it out
  if (!isPhone()) await win.locator('[data-slot="2"]').click({ button: 'right' });
  else await win.locator('[data-slot="2"]').tap();
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(2);

  // the World's answer: one scroll used; the window stays (one is left)
  gateway.pushCache(s.later([writeUpdateItem(SELF_ID, 6, UI_NUM, 1)]));
  await expect(win.locator('[data-slot="0"] img')).toBeVisible(ON_FRAMES);
  await expect(win).toBeVisible();
});

test('Transfer Awakening: the scroll opens its window; the lines in blue; a stick is refused beside a sword; Yes sends; the used-up scroll closes it', async ({ page }, info) => {
  const s = script();
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  await openBag(page);
  await useScroll(page, 7);
  const win = page.locator('.hud-transfer-awaken');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Transfer Awakening');
  await expect(win.locator('[data-control="WIDC_STATIC5"] img')).toHaveAttribute('alt', 'Scroll of Transfer Awakening (Same Kind)');

  await putIn(page, 8);
  await expect(win.locator('[data-control="WIDC_FROM"] .hud-transfer-line')).toHaveText(['STR +20', 'Attack Speed +15%', 'Max. HP +250']);
  expect(await win.locator('[data-control="WIDC_FROM"] .hud-transfer-line').first().evaluate((el) => getComputedStyle(el).color)).toBe('rgb(0, 0, 255)');
  await putIn(page, 10); // a stick beside a sword: refused
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(2);
  await putIn(page, 9);
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(3);
  await expect(win.locator('[data-control="WIDC_TO"] .hud-transfer-line')).toHaveText(['Not awakened']);
  await expectOnScreen(page, win);
  await page.screenshot({ path: info.outputPath('transfer-awakening-window.png') });

  await win.locator('[data-control="WIDC_TRANSFER"] button').click();
  const confirm = page.locator('.hud-transfer-confirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('own awakening is replaced');
  await page.screenshot({ path: info.outputPath('transfer-awakening-confirm.png') });
  await confirm.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => words(gateway), ON_FRAMES).toEqual([[7, 8, 9]]);

  // the World's answer: the long sword is awakened, the wooden sword is not
  gateway.pushCache(s.later([
    writeUpdateItemEx(SELF_ID, 9, UI_RANDOMOPTITEMID, AWAKENING),
    writeUpdateItemEx(SELF_ID, 8, UI_RANDOMOPTITEMID, 0n),
  ]));
  await expect(win.locator('[data-control="WIDC_TO"] .hud-transfer-line').first()).toHaveText('STR +20', ON_FRAMES);
  await expect(win.locator('[data-control="WIDC_FROM"] .hud-transfer-line')).toHaveText(['Not awakened']);
  await page.screenshot({ path: info.outputPath('transfer-awakening-done.png') });
  // that was the last scroll: the window closes
  gateway.pushCache(s.later([writeUpdateItem(SELF_ID, 7, UI_NUM, 0)]));
  await expect(win).toBeHidden(ON_FRAMES);
});
