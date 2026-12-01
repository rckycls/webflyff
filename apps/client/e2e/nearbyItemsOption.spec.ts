// Custom (owner 2026-12-01, "Make an option to hide it or change position"): the Option window's Controls page shows or
// hides the Nearby items list (items/nearbyItems.ts) on every device, and puts a phone's at the Left (over the docked chat,
// the default) or the Right (under the shortcut icons, left of the round buttons). A PC's list stays on the right either
// way. Three drops lie within the list's 5 m of the player.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ArWriter, NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

/** A drop of `itemId` (two of it) `dx`, `dz` from the player (items.spec.ts's `groundItem`). */
function groundItem(objectId: number, itemId: number, dx: number, dz: number): ScriptMessage {
  const w = new ArWriter().u8(4).u32(itemId).u8(4).u32(itemId).u16(100)
    .vec3([SQUARE[0] + dx, SQUARE[1], SQUARE[2] + dz]).i16(0).u32(objectId);
  w.u32(0).u32(itemId).u32(0).string('').i16(2).u8(0).i32(0).i32(0).u8(0).i32(0).u32(0).u8(0).i32(0).i32(0)
    .u32(0).u32(0).u32(0).i32(0).i64(0n).u32(0).u8(0).i32(0);
  return { objectId, type: 0xf0, fields: w.toBytes() };
}

const scriptOf = () => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
  self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
  // the lollipops, the Town Blinkwings and a Wooden Sword
  others: [groundItem(901, 2800, 1, 0), groundItem(902, 4805, -1, 1), groundItem(903, 21, 0.5, -1.5)],
});

/** The Option window opened on its Controls page. */
async function openControls(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await expect(option).toBeVisible();
  await option.getByRole('tab', { name: 'Controls' }).click();
  await expect(option.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
  return option;
}

/** A radio chosen on the Controls page, then the window closed. */
async function choose(page: Page, name: string): Promise<void> {
  const option = await openControls(page);
  await option.getByRole('radio', { name }).click();
  await expect(option.getByRole('radio', { name })).toHaveAttribute('aria-checked', 'true');
  await option.locator('.hud-window-close').click();
  await expect(option).toBeHidden();
}

/** The phone's controls the list on the Right must leave free: the shortcut icons, the Navigator and the round buttons. */
const OBSTACLES = '.hud-mobile-tools > button, .hud-navigator, .hud-attack, .hud-jump, .hud-action-trigger, .hud-quick-slot, .hud-auto-button';

/** The shown obstacles the list's box crosses, by name. */
function overlaps(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const list = document.querySelector('.hud-nearby-items')!.getBoundingClientRect();
    return [...document.querySelectorAll<HTMLElement>(selector)].filter((e) => {
      if (e.getClientRects().length === 0 || getComputedStyle(e).visibility === 'hidden') return false;
      const r = e.getBoundingClientRect();
      return r.left < list.right && r.right > list.left && r.top < list.bottom && r.bottom > list.top;
    }).map((e) => e.getAttribute('aria-label') ?? e.className);
  }, OBSTACLES);
}

const kept = async (page: Page): Promise<Record<string, unknown>> =>
  JSON.parse((await page.evaluate(() => localStorage.getItem('flyffweb.gameOptions'))) ?? '{}') as Record<string, unknown>;

test('Hide hides the list and Show brings it back; a phone\'s Right puts it on the right half, Left back on the left; kept', async ({ page, isMobile }, info) => {
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const world = page.locator('.world');
  const list = page.getByRole('region', { name: 'Nearby items' });
  await expect(list).toBeVisible();
  await expect(list.locator('button[data-pickup-item]')).toHaveCount(3);
  await expect(world).toHaveAttribute('data-nearby-items', 'shown');
  await expect(world).toHaveAttribute('data-nearby-side', 'left');
  const half = page.viewportSize()!.width / 2;
  const first = (await list.boundingBox())!;
  // a phone's at the left (over the chat), a PC's on the right
  if (isMobile) expect(first.x + first.width).toBeLessThanOrEqual(half);
  else expect(first.x).toBeGreaterThanOrEqual(half);

  // the defaults on the Controls page: Show, Left
  const option = await openControls(page);
  await expect(option.getByRole('radio', { name: 'Nearby Items: Show' })).toHaveAttribute('aria-checked', 'true');
  await expect(option.getByRole('radio', { name: 'Nearby Items Place: Left' })).toHaveAttribute('aria-checked', 'true');
  await expect(option.locator('[data-static="nearbyItemsSideNote"]'))
    .toHaveText('Where the list sits on a phone or tablet; a PC keeps it on the right.');
  await option.locator('.hud-window-close').click();

  // Hide: gone at once, the drops still near; kept
  await choose(page, 'Nearby Items: Hide');
  await expect(world).toHaveAttribute('data-nearby-items', 'hidden');
  await expect(list).toBeHidden();
  await expect(page.getByRole('button', { name: /^Pick up Lollipop/ })).toBeVisible();
  expect(await kept(page)).toMatchObject({ nearbyItems: false, nearbyItemsSide: 'left' });
  // Show: back where it was
  await choose(page, 'Nearby Items: Show');
  await expect(list).toBeVisible();
  expect(await list.boundingBox()).toEqual(first);

  // Right: a phone's on the right half, clear of the icons and the round buttons; a PC's where it was
  await choose(page, 'Nearby Items Place: Right');
  await expect(world).toHaveAttribute('data-nearby-side', 'right');
  await expect(list).toBeVisible();
  const right = (await list.boundingBox())!;
  if (isMobile) {
    expect(right.x).toBeGreaterThanOrEqual(half);
    expect(right.width).toBeCloseTo(first.width, 0);
    expect(await overlaps(page)).toEqual([]);
  } else expect(right).toEqual(first);
  expect(await kept(page)).toMatchObject({ nearbyItems: true, nearbyItemsSide: 'right' });
  await page.screenshot({ path: info.outputPath('nearby-right.png') });

  // Left: back over the chat
  await choose(page, 'Nearby Items Place: Left');
  await expect(world).toHaveAttribute('data-nearby-side', 'left');
  expect(await list.boundingBox()).toEqual(first);
  expect(await kept(page)).toMatchObject({ nearbyItems: true, nearbyItemsSide: 'left' });
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

test('Hide and Right kept from before apply at entry; Show then brings the list back on the right', async ({ page, isMobile }) => {
  await page.addInitScript(() => localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ nearbyItems: false, nearbyItemsSide: 'right' })));
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const world = page.locator('.world');
  const list = page.getByRole('region', { name: 'Nearby items' });
  await expect(world).toHaveAttribute('data-nearby-items', 'hidden');
  await expect(world).toHaveAttribute('data-nearby-side', 'right');
  // the drops are near (their buttons over them), the list not shown
  await expect(page.getByRole('button', { name: /^Pick up Lollipop/ })).toBeVisible();
  await expect(list).toBeHidden();
  const option = await openControls(page);
  await expect(option.getByRole('radio', { name: 'Nearby Items: Hide' })).toHaveAttribute('aria-checked', 'true');
  await expect(option.getByRole('radio', { name: 'Nearby Items Place: Right' })).toHaveAttribute('aria-checked', 'true');
  await option.locator('.hud-window-close').click();
  await choose(page, 'Nearby Items: Show');
  await expect(list).toBeVisible();
  const box = (await list.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(page.viewportSize()!.width / 2);
  if (isMobile) expect(await overlaps(page)).toEqual([]);
  expect(await kept(page)).toMatchObject({ nearbyItems: true, nearbyItemsSide: 'right' });
});
