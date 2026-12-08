// custom (owner 2026-12-08, "Always show sort and penya convert to non vip but add limits / Non vip 5 uses of each button
// per day"; "Do not include the amounts or limits for other vips. Just specify the limit for the current status of user"):
// the bag's Sort and Penya -> Perin buttons for a player who is not VIP, against the pretend world server: both there,
// and Sort sent as VIP_SORT_INVENTORY 0x8fff0102 (the World counts the uses).
// custom (owner 2026-12-09, "instead of saying "5 uses a day" just saying "Uses left: 5""): the names carry the uses left
// today as the World tells them (SNAPSHOTTYPE_VIP_BAG_USES 0x9A13, at the log-in and after each press), no count before.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ArWriter, VIP_BAG_USES } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const VIP_SORT_INVENTORY = 0x8fff0102;
const REGULAR = 0x46; // 'F' (_Common/authorization.h)

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

/** VIP_BAG_USES as `CUser::AddVipBagUses` writes it: Sort left, Penya -> Perin left (-1: no limit), seconds to the next day. */
const usesLeft = (sort: number, perin: number, resetSec = 40_000): ScriptMessage =>
  ({ objectId: SELF_ID, type: VIP_BAG_USES, fields: new ArWriter().i32(sort).i32(perin).u32(resetSec).toBytes() });

async function openBag(page: Page): Promise<void> {
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).click();
  else await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory [data-bag-slot="0"]')).toBeVisible(ON_FRAMES);
}

test('Bag: a regular player has Sort and Penya -> Perin with the uses left the World tells, and Sort is sent', async ({ page }, info) => {
  const own = newVagrantOwn();
  own.gold = 250_000_000;
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, authorization: REGULAR, own } }),
    others: [],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openBag(page);
  // before the World says: the names alone
  await expect(page.getByRole('button', { name: 'Sort the bag', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn penya into Perins', exact: true })).toBeVisible();

  gateway.pushCache(script.later([usesLeft(5, 5)]));
  const sort = page.getByRole('button', { name: 'Sort the bag (Uses left: 5)', exact: true });
  const perin = page.getByRole('button', { name: 'Turn penya into Perins (Uses left: 5)', exact: true });
  await expect(sort).toBeVisible();
  await expect(perin).toBeVisible();
  await expect(sort).toHaveAttribute('title', 'Sort the bag (Uses left: 5)');
  await page.screenshot({ path: info.outputPath('bag-sort-perin.png') });
  if (isPhone()) await sort.tap();
  else await sort.click();
  await expect.poll(() => sentOf(gateway, VIP_SORT_INVENTORY).length).toBe(1);

  // the World counted the press: one Sort fewer, Penya -> Perin as it was
  gateway.pushCache(script.later([usesLeft(4, 5)]));
  await expect(page.getByRole('button', { name: 'Sort the bag (Uses left: 4)', exact: true })).toBeVisible();
  await expect(perin).toBeVisible();
});

test('Bag: no daily limit reads "Uses left: unlimited"', async ({ page }) => {
  const own = newVagrantOwn();
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, authorization: REGULAR, own } }),
    others: [],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openBag(page);
  gateway.pushCache(script.later([usesLeft(-1, -1)]));
  await expect(page.getByRole('button', { name: 'Sort the bag (Uses left: unlimited)', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn penya into Perins (Uses left: unlimited)', exact: true })).toBeVisible();
});
