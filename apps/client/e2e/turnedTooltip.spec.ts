// 2026-12-08 (owner, "Item tool tip bug in phone"): a phone held upright draws the game turned on its side
// (src/turn/turnedFrame.ts lays the <body> down), but since 2026-12-07 an item's tooltip and the bag's card are shown in the
// browser's top layer, over every window (itemDetails.ts showOnTop), and the top layer is drawn against the screen, which
// no turn of the body reaches: on the owner's iPhone the card stood upright while the game lay on its side, at the frame's
// numbers read on the screen, and mostly off it (the title and Drop cut off, a potion's Use almost all gone).
// Upright (390 x 844, an iPhone 13's), each card here is turned with the game, by its item, whole on the screen, and a
// finger on each of its buttons lands on it: the bag's card of an Ultimate weapon (Equip, Task bar, Drop) and of a potion
// (Use, which is pressed), and the Backpack's card of a pocket item (To Inventory, pressed; positionItemDetails, as the
// bank's, trade's and the shops' cards and tooltips are put). On its side for real the bag's card is as it was. Each step
// leaves a picture in the test's output folder (and in E2E_SHOTS_DIR when it is set).
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { NULL_ID, PocketPacket } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.describe.configure({ timeout: 150_000 });
test.skip(({ hasTouch }) => !hasTouch, "a touch screen's: a PC's tall window keeps its cover");

/** An iPhone 13 upright, and on its side. */
const UPRIGHT = { width: 390, height: 844 };
const LANDSCAPE = { width: 844, height: 390 };

/** The Ultimate Vampire Blade (an Ultimate weapon, as the owner's Ultimate Bloody Stick) and a potion (Use). */
const ULTIMATE_VAMPIRE_BLADE = 22510;
const POTION = 2800;
/** The bag's slots of the two (an item's object id is its slot). */
const BLADE_SLOT = 3;
const POTION_SLOT = 6;

/** A Diamond, in the Backpack's first pocket. */
const DIAMOND = 2029;

function scriptOf() {
  const own = newVagrantOwn();
  own.inventory = [
    { objectId: BLADE_SLOT, itemId: ULTIMATE_VAMPIRE_BLADE, count: 1, abilityOption: 10 },
    { objectId: POTION_SLOT, itemId: POTION, count: 3 },
  ];
  own.pockets = [
    { pocket: 0, expired: false, secondsLeft: null, slots: [0, 1, 2, 3, 4, 5], items: [{ objectId: 0, itemId: DIAMOND, count: 1 }] },
  ];
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

type Rect = { x: number; y: number; width: number; height: number };
/** The element's box as the game reads it (in the turned frame, `getBoundingClientRect`). */
const frameBox = (locator: Locator): Promise<Rect> => locator.evaluate((element) => {
  const box = element.getBoundingClientRect();
  return { x: box.x, y: box.y, width: box.width, height: box.height };
});
/** The element's box on the screen itself (Playwright's, not the page's script). */
const pageBox = async (locator: Locator): Promise<Rect> => (await locator.boundingBox())!;
/** The gap between two boxes, across and down (0 where they overlap). */
const gap = (a: Rect, b: Rect) => ({
  x: Math.max(0, a.x - (b.x + b.width), b.x - (a.x + a.width)),
  y: Math.max(0, a.y - (b.y + b.height), b.y - (a.y + a.height)),
});

/** `rect` inside a screen of `size` (1 px of rounding). */
function expectInside(rect: Rect, size: { width: number; height: number }, what: string): void {
  expect(rect.x, `${what}: left edge`).toBeGreaterThanOrEqual(-1);
  expect(rect.y, `${what}: top edge`).toBeGreaterThanOrEqual(-1);
  expect(rect.x + rect.width, `${what}: right edge`).toBeLessThanOrEqual(size.width + 1);
  expect(rect.y + rect.height, `${what}: bottom edge`).toBeLessThanOrEqual(size.height + 1);
}

/** Whether a finger at the middle of `locator` lands on it, asked as the game asks (its boxes and `elementFromPoint`). */
const tapLandsOn = (locator: Locator): Promise<boolean> => locator.evaluate((element) => {
  const box = element.getBoundingClientRect();
  const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
  return top !== null && element.contains(top);
});

/**
 * The card upright on the turned screen: turned with the game (its first line, wide in the frame, stands tall on the
 * screen), whole on the screen and in the frame, by `near` (its item, or the bag it stands beside: within `reach` px), and
 * every button of it (`buttons`) under a finger at its middle and whole on the screen.
 */
async function expectTurnedCard(card: Locator, near: Locator, reach: number, buttons: Locator): Promise<void> {
  const line = card.locator('.hud-item-tooltip-line').first();
  const lineInFrame = await frameBox(line), lineOnPage = await pageBox(line);
  expect(lineInFrame.width, 'the first line is wide in the frame').toBeGreaterThan(lineInFrame.height);
  expect(lineOnPage.height, 'and stands tall on the upright screen: turned with the game').toBeGreaterThan(lineOnPage.width);
  const inFrame = await frameBox(card), onPage = await pageBox(card);
  // the same box, as the frame and the screen see it (the frame across the screen's height)
  expect(inFrame.width).toBeCloseTo(onPage.height, 0);
  expect(inFrame.height).toBeCloseTo(onPage.width, 0);
  expectInside(onPage, UPRIGHT, 'the card on the screen');
  expectInside(inFrame, LANDSCAPE, 'the card in the frame');
  const by = gap(inFrame, await frameBox(near));
  expect(by.x, 'the card by its item, across').toBeLessThanOrEqual(reach);
  expect(by.y, 'the card by its item, down').toBeLessThanOrEqual(reach);
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const button = buttons.nth(i);
    expectInside(await pageBox(button), UPRIGHT, `button ${i} on the screen`);
    expect(await tapLandsOn(button), `a finger on button ${i} lands on it`).toBe(true);
  }
}

test('upright, the bag\'s and the Backpack\'s item cards are turned with the game, by their item, whole, their buttons under the finger', async ({ page }, info) => {
  const shot = async (name: string) => {
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    const dir = process.env.E2E_SHOTS_DIR;
    if (dir !== undefined) await page.screenshot({ path: path.join(dir, `${process.env.E2E_SHOTS_TAG ?? 'after'}-turned-tooltip-${name}.png`) });
  };
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await page.setViewportSize(UPRIGHT);
  await enterFlaris(page);
  expect(await page.evaluate(() => document.documentElement.hasAttribute('data-turned'))).toBe(true);

  const bag = page.locator('.hud-inventory');
  await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  await expect(bag).toBeVisible();
  const cell = (slot: number) => bag.locator(`[data-bag-slot="${slot}"]`);
  const card = bag.locator('.inventory-details');
  const cardButtons = card.locator('[data-item-action], .inventory-details-close');

  // the Ultimate weapon's card (the owner's 40.webp): Equip, Task bar, Lock (2026-12-18), Drop and the close box
  await cell(BLADE_SLOT).tap();
  await expect(card).toBeVisible();
  await expect(card).toContainText('Ultimate Vampire Blade');
  await shot('blade-card');
  await expectTurnedCard(card, bag, 16, cardButtons);
  await expect(card.locator('[data-item-action]')).toHaveCount(4);
  // its close box answers a real tap
  await card.locator('.inventory-details-close').tap();
  await expect(card).toHaveCount(0);

  // the potion's card (the owner's 39.webp): Use answers a real tap (the item's use goes out)
  await cell(POTION_SLOT).tap();
  await expect(card).toBeVisible();
  await expect(card.locator('[data-item-action="use"]')).toBeVisible();
  await shot('potion-card');
  await expectTurnedCard(card, bag, 16, cardButtons);
  await card.locator('[data-item-action="use"]').tap();
  await expect.poll(() => sentOf(gateway, 0xff0021).length).toBe(1);
  await bag.locator(':scope > .hud-window-close').tap();
  await expect(bag).toBeHidden();

  // the Backpack's card of a pocket item (phoneItemCard.ts, put by positionItemDetails as the bank's, trade's, the shops'
  // cards and tooltips are): by its item, To Inventory answers a real tap (MOVE_ITEM_POCKET goes out)
  await page.getByRole('button', { name: 'Start', exact: true }).tap();
  await page.getByRole('menuitem', { name: 'Backpack', exact: true }).tap();
  const backpack = page.locator('.hud-bagex');
  await expect(backpack).toBeVisible(ON_FRAMES);
  await backpack.locator('[data-pocket-tab="0"]').tap();
  const diamond = backpack.locator(`.hud-bagex-grid[data-pocket="0"] [data-item-id="${DIAMOND}"]`);
  await diamond.tap();
  const pocketCard = page.locator('.phone-item-card');
  await expect(pocketCard).toContainText('Diamond');
  await shot('backpack-card');
  await expectTurnedCard(pocketCard, diamond, 16, pocketCard.locator('[data-item-action], .inventory-details-close'));
  await pocketCard.locator('[data-item-action="inventory"]').tap();
  await expect.poll(() => sentOf(gateway, PocketPacket.MOVE_ITEM_POCKET).length).toBe(1);
  await backpack.locator(':scope > .hud-window-close').tap();
  await expect(backpack).toBeHidden();

  // on its side for real: nothing turned, the bag's card as it always was (the frame's box is the page's)
  await page.setViewportSize(LANDSCAPE);
  await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-turned'))).toBe(false);
  if (!(await bag.isVisible())) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  await expect(bag).toBeVisible();
  await cell(BLADE_SLOT).tap();
  await expect(card).toBeVisible();
  await shot('blade-card-landscape');
  const inFrame = await frameBox(card), onPage = await pageBox(card);
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(inFrame[key]).toBeCloseTo(onPage[key], 0);
  expectInside(onPage, LANDSCAPE, 'the landscape card');
  expect(await card.evaluate((el) => getComputedStyle(el).getPropertyValue('--hud-turned-place').trim())).toBe('');
});
