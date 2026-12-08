// custom (owner 2026-12-08, "Always show sort and penya convert to non vip but add limits / Non vip 5 uses of each button
// per day"; "Do not include the amounts or limits for other vips. Just specify the limit for the current status of user"):
// the bag's Sort and Penya -> Perin buttons for a player who is not VIP, against the pretend world server: both there with
// the player's own uses a day in their names, and Sort sent as VIP_SORT_INVENTORY 0x8fff0102 (the World counts the uses).

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const VIP_SORT_INVENTORY = 0x8fff0102;
const REGULAR = 0x46; // 'F' (_Common/authorization.h)

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function openBag(page: Page): Promise<void> {
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).click();
  else await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory [data-bag-slot="0"]')).toBeVisible(ON_FRAMES);
}

test('Bag: a regular player has Sort and Penya -> Perin, 5 uses a day each, and Sort is sent', async ({ page }, info) => {
  const own = newVagrantOwn();
  own.gold = 250_000_000;
  const gateway = await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, authorization: REGULAR, own } }),
    others: [],
  }));
  await enterFlaris(page);
  await openBag(page);
  const sort = page.getByRole('button', { name: 'Sort the bag (5 uses a day)', exact: true });
  const perin = page.getByRole('button', { name: 'Turn penya into Perins (5 uses a day)', exact: true });
  await expect(sort).toBeVisible();
  await expect(perin).toBeVisible();
  await expect(sort).toHaveAttribute('title', 'Sort the bag (5 uses a day)');
  await page.screenshot({ path: info.outputPath('bag-sort-perin.png') });
  if (isPhone()) await sort.tap();
  else await sort.click();
  await expect.poll(() => sentOf(gateway, VIP_SORT_INVENTORY).length).toBe(1);
});
