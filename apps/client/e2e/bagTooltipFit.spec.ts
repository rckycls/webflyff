// 2026-12-03 (owner: "Inventory tool tip cannot close and going over the screen"): the bag's long tooltips, on the phone
// (a tap) and the desktop (hover). A +10 Hyper Suit with 4 cards and 3 awakenings while the 3 other Hyper pieces are worn
// (its set list), and an Ultimate Vampire Blade with jewels, cards and awakenings: each tooltip stays whole on the screen,
// its close button too, and it goes away on a tap outside, a second tap on the item, and when the bag is closed.
// Each step leaves a picture in the test's output folder (and in E2E_SHOTS_DIR when it is set).
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

/** PARTS_CAP, PARTS_HAND, PARTS_FOOT (defineNeuz.h). */
const PARTS_CAP = 6;
const PARTS_HAND = 4;
const PARTS_FOOT = 5;
/** Hyper Helmet/Suit/Gauntlet/Boots (the Hyper Set), the Ultimate Vampire Blade, and Volcano Card(7%). */
const HYPER = { helmet: 18072, suit: 18073, gauntlet: 18074, boots: 18075 };
const ULTIMATE_VAMPIRE_BLADE = 22510;
const VOLCANO_CARD = 3208;

/** `m_iRandomOptItemId`'s options (randomoption.cpp): DST in bits 10-16 and the value in 0-8 of each 18-bit option. */
function awakening(...options: Array<[number, number]>): bigint {
  return options.reduce((raw, [dst, adj], i) => raw | (BigInt((dst << 10) | adj) << BigInt(8 + 18 * i)), 0n);
}

function scriptOf() {
  const own = newVagrantOwn();
  own.inventory = [
    {
      objectId: 3, itemId: HYPER.suit, count: 1, abilityOption: 10,
      piercing: [VOLCANO_CARD, VOLCANO_CARD, VOLCANO_CARD, VOLCANO_CARD], randomOption: awakening([1, 30], [8, 25], [24, 9]),
    },
    {
      objectId: 4, itemId: ULTIMATE_VAMPIRE_BLADE, count: 1, abilityOption: 10,
      piercing: [VOLCANO_CARD, VOLCANO_CARD, VOLCANO_CARD], ultimate: [1, 1, 2, 2, 3],
      randomOption: awakening([2, 30], [3, 25], [47, 9]),
    },
    { objectId: 40, itemId: HYPER.helmet, count: 1, abilityOption: 10 },
    { objectId: 41, itemId: HYPER.gauntlet, count: 1, abilityOption: 10 },
    { objectId: 42, itemId: HYPER.boots, count: 1, abilityOption: 10 },
  ];
  const worn = new Map([[PARTS_CAP, 40], [PARTS_HAND, 41], [PARTS_FOOT, 42]]);
  const equipmentObjectIds = Array.from({ length: 31 }, (_, part) => worn.get(part) ?? NULL_ID);
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, others: [],
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } }),
  });
}

/** The box is whole on the screen (1 px of rounding). */
async function expectOnScreen(page: Page, box: Locator): Promise<void> {
  const view = page.viewportSize()!;
  const r = (await box.boundingBox())!;
  expect(r.x, 'left edge').toBeGreaterThanOrEqual(-1);
  expect(r.y, 'top edge').toBeGreaterThanOrEqual(-1);
  expect(r.x + r.width, 'right edge').toBeLessThanOrEqual(view.width + 1);
  expect(r.y + r.height, 'bottom edge').toBeLessThanOrEqual(view.height + 1);
}

test('the bag\'s long tooltips stay on the screen and close', async ({ page, isMobile }, info) => {
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const device = isMobile ? 'phone' : 'pc';
  const shot = async (name: string) => {
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
    const dir = process.env.E2E_SHOTS_DIR;
    if (dir !== undefined) await page.screenshot({ path: path.join(dir, `${process.env.E2E_SHOTS_TAG ?? 'after'}-bag-tooltip-${name}-${device}.png`) });
  };
  const bag = page.locator('.hud-inventory');
  const openBag = async () => {
    if (isMobile) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
    else await page.keyboard.press('i');
    await expect(bag).toBeVisible();
  };
  await openBag();
  const details = page.locator('.inventory-details');
  const cell = (slot: number) => bag.locator(`[data-bag-slot="${slot}"]`);
  const show = async (slot: number) => {
    if (isMobile) await cell(slot).tap();
    else await cell(slot).hover();
  };

  for (const [slot, name, text] of [[3, 'suit', 'Hyper Set'], [4, 'blade', 'Ultimate Vampire Blade']] as const) {
    await show(slot);
    await expect(details).toBeVisible();
    await expect(details).toContainText(text);
    await shot(name);
    await expectOnScreen(page, details);
    if (isMobile) {
      const close = details.locator('.inventory-details-close');
      await expect(close).toBeVisible();
      await expectOnScreen(page, close);
      // 2026-12-07 (owner: "in one whole display ... without scrollers"): the whole card shows, drawn smaller when it must,
      // its text with nothing to scroll, its last line and its buttons inside the card, the card over every window
      const text = details.locator('.hud-item-tooltip-text');
      expect(await text.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
      expect(await details.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
      const card = (await details.boundingBox())!;
      for (const part of [details.locator('.hud-item-tooltip-line').last(), details.locator('[data-item-action]').last()]) {
        const r = (await part.boundingBox())!;
        expect(r.y + r.height).toBeLessThanOrEqual(card.y + card.height + 1);
        expect(r.y + r.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
      }
      expect(await details.evaluate((el) => el.matches(':popover-open'))).toBe(true);
      // the tooltip's frame (its background) covers the whole card
      const frame = (await details.locator('.hud-item-tooltip-frame').boundingBox())!;
      expect(Math.abs(frame.width - card.width) + Math.abs(frame.height - card.height)).toBeLessThanOrEqual(2);
    } else {
      // the desktop's tooltip shows every line: none is cut off below its box
      const box = (await details.boundingBox())!;
      const last = (await details.locator('.hud-item-tooltip-line').last().boundingBox())!;
      expect(last.y + last.height).toBeLessThanOrEqual(box.y + box.height + 1);
      await page.mouse.move(2, 2);
      await expect(details).toHaveCount(0);
    }
  }

  if (!isMobile) return;
  // a second tap on the same item closes its tooltip
  await expect(details).toBeVisible();
  await cell(4).tap();
  await expect(details).toHaveCount(0);
  // a tap outside the bag closes it
  await cell(3).tap();
  await expect(details).toBeVisible();
  // (2026-12-07: the card now stands beside the bag, up to the screen's top, so the tap goes left of both)
  const view = page.viewportSize()!;
  const left = Math.min((await details.boundingBox())!.x, (await bag.boundingBox())!.x);
  await page.touchscreen.tap(left / 2, view.height * 0.45);
  await expect(details).toHaveCount(0);
  // a tap on an empty place of the bag closes it
  await cell(3).tap();
  await expect(details).toBeVisible();
  await cell(20).tap();
  await expect(details).toHaveCount(0);
  // closing the bag closes it, and the bag opens again without it
  await cell(3).tap();
  await expect(details).toBeVisible();
  await bag.locator(':scope > .hud-window-close').tap();
  await expect(bag).toBeHidden();
  await expect(details).toHaveCount(0);
  await openBag();
  await expect(details).toHaveCount(0);
  await shot('reopened');
});
