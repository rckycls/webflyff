// custom (owner 2026-12-17, "Add check/uncheck on fashion to toggle display"): the bag's Fashion check beside the fashion
// slots: on at first, a click turns it off and the choice is kept in the page's storage; a click turns it on again.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function openBag(page: Page): Promise<void> {
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).click();
  else await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory [data-bag-slot="0"]')).toBeVisible(ON_FRAMES);
}

test('Bag: each fashion slot has a check at its top right, on at first, kept when turned off and on', async ({ page }, info) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }), others: [],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await openBag(page);
  const boxes = page.locator('.hud-inventory input.inventory-fashion-check');
  if (isPhone() && (await boxes.count()) === 0) return; // the phone's bag shows the items alone while its equipment is hidden
  await expect(boxes).toHaveCount(4);
  const glove = page.getByRole('checkbox', { name: 'Show fashion glove' });
  await expect(glove).toBeChecked();
  await page.screenshot({ path: info.outputPath('fashion-checks-on.png') });
  await glove.uncheck();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('flyffweb.fashionHidden'))).toBe('[28]');
  await expect(page.getByRole('checkbox', { name: 'Show fashion hat' })).toBeChecked();
  await page.screenshot({ path: info.outputPath('fashion-checks-glove-off.png') });
  await glove.check();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('flyffweb.fashionHidden'))).toBe('[]');
});
