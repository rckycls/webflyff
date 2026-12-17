// custom (owner 2026-12-18, "Add inventory lock item"): a locked bag item (flag bit 0x08) shows a lock at about half
// strength over its icon, and the item card offers Unlock (a phone's Lock / Unlock button, a PC's right click).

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

test('Bag: a locked item shows a lock at about 45% strength, others none', async ({ page }, info) => {
  const own = newVagrantOwn();
  own.inventory = (own.inventory ?? []).map((item) => (item.objectId === 2 ? { ...item, flag: 0x08 } : item));
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await openBag(page);
  const marks = page.locator('.hud-inventory .inventory-cell.is-item-locked .inventory-itemlock');
  await expect(marks).toHaveCount(1);
  expect(await marks.evaluate((el) => getComputedStyle(el).opacity)).toBe('0.45');
  await expect(page.locator('.hud-inventory .inventory-itemlock')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('item-lock-icon.png') });
  const box = (await page.locator('.hud-inventory [data-bag-slot="1"]').boundingBox())!;
  await page.screenshot({ path: info.outputPath('item-lock-grid.png'), clip: { x: box.x - 4, y: box.y - 4, width: box.width * 3 + 8, height: box.height + 8 } });
  if (!isPhone()) {
    const cell = page.locator('.hud-inventory .inventory-cell.is-item-locked');
    await cell.hover();
    await expect(page.locator('.inventory-lock-hint')).toHaveText('Right-click to unlock');
    await page.screenshot({ path: info.outputPath('item-lock-card.png') });
  } else {
    await page.locator('.hud-inventory .inventory-cell.is-item-locked').click();
    await expect(page.locator('[data-item-action="unlock-item"]')).toHaveText('Unlock');
    await page.screenshot({ path: info.outputPath('item-lock-card.png') });
  }
});
