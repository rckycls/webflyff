// Custom (owner 2026-12-14): Christmas Madrigal. With the server's season winter, Flaris has snowy trees and ground,
// falling snow and the decorations; the Video page's Weather sets the snowfall (Off, Low, Normal). Each step leaves a picture.
import { expect, test } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(200_000);

test('Christmas Madrigal in the winter season', async ({ page }, info) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, season: 4,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await page.waitForTimeout(6000);
  // a carol of the Christmas playlist plays (the first tap started the audio)
  await expect.poll(() => page.evaluate(() => window.__client!.played().music.filter((key) => /xmas/.test(key)).length))
    .toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath('square.png') });

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await option.getByRole('tab', { name: 'Video' }).click();
  const weather = (level: number) => option.locator(`.hud-radio[data-option="weather"][data-value="${level}"]`);
  await expect(weather(2)).toHaveAttribute('aria-checked', 'true'); // Normal
  await weather(0).click(); // Off
  await expect(weather(0)).toHaveAttribute('aria-checked', 'true');
  await page.screenshot({ path: info.outputPath('video-page.png') });

  const errors = (await page.evaluate(() => window.__client!.stats())).errors;
  expect(errors.filter((e) => /snow|xmas|presentbox|cf_/i.test(String(e)))).toEqual([]);
});
