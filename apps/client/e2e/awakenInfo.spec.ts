// custom (owner 2026-12-08): the Awakening Info window against the pretend world server: the Awaken window from the Start
// menu, a suit put in, Info opens the window on the Suit tab beside it (the phone: where its windows go), the stats with their
// values and chances from the converted table (dist/assets, `data/randomOption.json`) in words (`+5  1 in 30 lines`, the value
// and its chance one unit), the Gauntlet tab, OK closes it.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const COTTON_SUIT = 502;

function script() {
  const own = newVagrantOwn();
  own.gold = 1_000_000;
  own.inventory = [{ objectId: 3, itemId: COTTON_SUIT, count: 1 }] as typeof own.inventory;
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function press(page: Page, locator: ReturnType<Page['locator']>): Promise<void> {
  if (isPhone()) await locator.tap();
  else await locator.click();
}

test('Awakening Info: Info on the Awaken window lists what each stat can roll, on the item kind tab', async ({ page }, info) => {
  await playGateway(page, script());
  await enterFlaris(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Awaken' }).click();
  const awaken = page.locator('.hud-awaken');
  await expect(awaken).toBeVisible();
  const cell = page.locator('.hud-inventory [data-bag-slot="3"]');
  if (isPhone()) await cell.tap();
  else await cell.dblclick();
  await expect(awaken.locator('[data-slot][data-filled]')).toHaveCount(1);

  const button = awaken.locator('[data-control="WIDC_INFO"] button');
  await expect(button).toHaveText('Info');
  await press(page, button);
  const win = page.locator('.hud-awaken-info');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Awakening Info');
  await expect(win.locator('.awaken-info-lines')).toHaveText('Each awakening gives 1, 2 or 3 lines (about equally likely).');
  // a suit rolls on the whole block: the 14 stats of this server's table; STR is 7 of its 100, its values the owner's count
  await expect(win.locator('.hud-tab-title[aria-pressed="true"]')).toHaveText('Suit');
  await expect(win.locator('.awaken-info-stat')).toHaveCount(14);
  const str = win.locator('.awaken-info-stat').first();
  await expect(str.locator('.awaken-info-name')).toHaveText('STR');
  await expect(str.locator('.awaken-info-chance')).toHaveText('(any value: 1 in 14 lines)');
  const first = str.locator('.awaken-info-value').first();
  await expect(first.locator('b')).toHaveText('+5');
  await expect(first.locator('i')).toHaveText('1 in 30 lines');
  await expect(str.locator('.awaken-info-value').last().locator('i')).toHaveText('1 in 71,000 lines');
  // the value and its chance are one unit: the chance right after the value, not off at the far side
  const words = (await first.locator('b').boundingBox())!;
  const odds = (await first.locator('i').boundingBox())!;
  expect(odds.x - (words.x + words.width)).toBeLessThan(12);
  expect(Math.abs(odds.y - words.y)).toBeLessThan(2);

  // on screen whole, above the task bar; on the desktop beside the Awaken window, not over it
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  const bar = await page.locator('.hud-taskbar-strip').boundingBox();
  if (bar !== null) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5);
  if (!isPhone()) {
    const beside = (await awaken.boundingBox())!;
    expect(box.x >= beside.x + beside.width || box.x + box.width <= beside.x).toBe(true);
  }
  await page.screenshot({ path: info.outputPath('awaken-info-suit.png') });

  await press(page, win.locator('.hud-tab-title', { hasText: 'Gauntlet' }));
  await expect(win.locator('.hud-tab-title[aria-pressed="true"]')).toHaveText('Gauntlet');
  await expect(win.locator('.awaken-info-stat')).toHaveCount(6);
  await page.screenshot({ path: info.outputPath('awaken-info-gauntlet.png') });

  await press(page, win.locator('[data-control="WIDC_OK"]'));
  await expect(win).toBeHidden();
  await expect(awaken).toBeVisible();
});
