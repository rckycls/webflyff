// Custom (owner 2026-12-14, "add option to show which icons only to show on top button shortcuts and change their order";
// then "add the other icons like awaken, party finder etc as options, only show max of 12"): the Option window's Top Icons
// page hides, adds and moves the shortcuts at the top right at once, on the phone and the desktop, and the choice is kept.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

/** The shown shortcuts, as they read on screen: left to right, row by row (Stats and Full Screen left out). */
const shown = (page: Page): Promise<string[]> => page.evaluate(() =>
  [...document.querySelectorAll<HTMLElement>('.hud-mobile-tools > button[data-icon]:not(.hud-fullscreen)')]
    .filter((b) => b.getClientRects().length > 0)
    .map((b) => ({ name: b.getAttribute('aria-label')!, box: b.getBoundingClientRect() }))
    .sort((a, b) => a.box.top - b.box.top || a.box.left - b.box.left)
    .map((b) => b.name));

async function openTopIcons(page: Page) {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await option.getByRole('tab', { name: 'Top Icons' }).click();
  return option;
}

test('Top Icons: at most 12, a window swapped for another, an arrow moves one, and the choice is kept', async ({ page }, info) => {
  await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }),
    others: [],
  }));
  await enterFlaris(page);
  await expect.poll(async () => (await shown(page)).length).toBe(12);
  const before = await shown(page);
  expect(before.slice(0, 3)).toEqual(['Character', 'Bag', 'Skill']);

  const option = await openTopIcons(page);
  const awaken = option.getByRole('checkbox', { name: 'Show Awaken' });
  await expect(awaken).toBeDisabled(); // 12 are shown
  await option.getByRole('checkbox', { name: 'Show Party', exact: true }).click();
  await awaken.scrollIntoViewIfNeeded();
  await awaken.click();
  await option.getByRole('button', { name: 'Move Awaken up' }).click();
  await option.getByRole('button', { name: 'Move Bag up' }).click();
  await expect(awaken).toHaveAttribute('aria-checked', 'true');
  await expect(option.getByRole('checkbox', { name: 'Show Party Finder' })).toBeDisabled();
  await page.screenshot({ path: `${process.env.SHOTS}/top-icons-${info.project.name}.png` });
  await option.locator('.hud-window-close').click();

  const after = await shown(page);
  expect(after).toHaveLength(12);
  expect(after.slice(0, 3)).toEqual(['Bag', 'Character', 'Skill']);
  expect(after.slice(-2)).toEqual(['Awaken', 'Redeem Code']);
  expect(after).not.toContain('Party');
  await page.mouse.move(5, 200); // off the icons: no tooltip in the picture
  await page.screenshot({ path: `${process.env.SHOTS}/top-icons-row-${info.project.name}.png` });

  // the new one opens its window
  await page.locator('.hud-mobile-tools').getByRole('button', { name: 'Awaken', exact: true }).click();
  await expect(page.locator('.hud-awaken')).toBeVisible();

  await page.reload();
  await enterFlaris(page);
  await expect.poll(() => shown(page)).toEqual(after);
});

test('the two Finders have their own icons at the top, beside Party and Guild', async ({ page }, info) => {
  await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }),
    others: [],
  }));
  await page.addInitScript(() => localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ shortcuts: ['party', 'partyFinder', 'guild', 'guildFinder'] })));
  await enterFlaris(page);
  const tools = page.locator('.hud-mobile-tools');
  for (const [name, file] of [['Party', 'icon_troupe'], ['Party Finder', 'icon_partyfinder'], ['Guild', 'icon_troupe'], ['Guild Finder', 'icon_guildfinder']] as const) {
    await expect(tools.getByRole('button', { name, exact: true }).locator('.hud-mobile-tool-icon')).toHaveCSS('background-image', new RegExp(`/bare/${file}\\b`));
  }
  await page.screenshot({ path: `${process.env.SHOTS}/top-icons-finders-${info.project.name}.png` });
});
