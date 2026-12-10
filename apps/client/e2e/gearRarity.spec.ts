// custom (owner 2026-12-10, docs/superpowers/specs/2026-12-10-gear-rarity-glow-design.md): the inventory's rarity light
// against the pretend world server and the converted data (dist/assets: propItem's referStat1 and `data/shopSold.json`):
// Ultimate purple, Unique green, Rare blue (no NPC shop sells it), Common none; in the bag and on a worn slot, with a
// selected cell beside them on the desktop. The screenshots of the bag are attached for the look check.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

/** objects 3-7 in bag places 3-7, and what each should show */
const BAG: ReadonlyArray<[itemId: number, rarity: string | null]> = [
  [20148, 'ultimate'], // Lusaka's Sword (referStat1 2)
  [22029, 'unique'], // Legendary Golden Sword (referStat1 1)
  [136, 'rare'], // Clock Slayer, no shop sells it
  [61, null], // Crimson Sword, an NPC shop sells it
  [767, 'rare'], // Revantu Helmet, no shop sells it
];
const WORN_SWORD = { objectId: 8, itemId: 136, count: 1 }; // a second Clock Slayer, in the hand (part 10)
const PARTS_RWEAPON = 10;

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

function script() {
  const own = newVagrantOwn();
  own.inventory = [
    ...(own.inventory ?? []),
    ...BAG.map(([itemId], i) => ({ objectId: 3 + i, itemId, count: 1 })),
    WORN_SWORD,
  ].sort((a, b) => a.objectId - b.objectId) as typeof own.inventory; // the World lists them by object id
  const equipmentObjectIds = SELF_PLAYER.equipmentObjectIds.map((id, part) => (part === PARTS_RWEAPON ? WORN_SWORD.objectId : id));
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } }),
    others: [],
  });
}

async function openBag(page: Page): Promise<void> {
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).click();
  else await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory [data-bag-slot="0"]')).toBeVisible(ON_FRAMES);
}

test('rarity light: Ultimate, Unique and Rare gear glow in the bag and on a worn slot, Common does not', async ({ page }, info) => {
  await playGateway(page, script());
  await enterFlaris(page);
  await openBag(page);
  const bag = page.locator('.hud-inventory');

  for (const [i, [, rarity]] of BAG.entries()) {
    const cell = bag.locator(`[data-bag-slot="${3 + i}"]`);
    await expect(cell.locator('img')).toBeVisible();
    const classes = (await cell.getAttribute('class'))!.split(/\s+/).filter((name) => name.startsWith('rarity-'));
    expect(classes, `bag place ${3 + i}`).toEqual(rarity === null ? [] : [`rarity-${rarity}`]);
  }
  const worn = bag.locator(`[data-equipment-part="${PARTS_RWEAPON}"]`);
  await expect(worn.locator('img')).toBeVisible();
  await expect(worn).toHaveClass(/\brarity-rare\b/);

  // the light is drawn: a gradient behind the icon, the icon over it, the count still on top
  const look = await page.evaluate(() => {
    const cell = document.querySelector<HTMLElement>('.hud-inventory [data-bag-slot="3"]')!;
    const before = getComputedStyle(cell, '::before');
    const wornCell = document.querySelector<HTMLElement>('.hud-inventory [data-equipment-part="10"]')!;
    const wornBefore = getComputedStyle(wornCell, '::before');
    return {
      image: before.backgroundImage, position: before.position, events: before.pointerEvents,
      icon: getComputedStyle(cell.querySelector('img')!).position, count: getComputedStyle(cell.querySelector('span')!).position,
      wornImage: wornBefore.backgroundImage, wornWidth: parseFloat(wornBefore.width),
      wornSlot: wornCell.getBoundingClientRect().width,
    };
  });
  expect(look.image).toContain('radial-gradient');
  expect(look.image).toContain('rgba(150, 70, 255, 0.6)');
  expect(look).toMatchObject({ position: 'absolute', events: 'none', icon: 'relative', count: 'absolute' });
  expect(look.wornImage).toContain('rgba(40, 130, 235, 0.6)');
  // the worn light sits under the 32 px icon box, not across the whole 44 px weapon slot
  expect(look.wornWidth).toBeLessThanOrEqual(32);
  expect(look.wornSlot).toBeGreaterThan(look.wornWidth);

  // a Common item has no light at all
  const common = await page.evaluate(() =>
    getComputedStyle(document.querySelector('.hud-inventory [data-bag-slot="6"]')!, '::before').backgroundImage);
  expect(common).toBe('none');

  // the desktop: a selected lit cell still reads as selected (its outline), beside the others
  if (!isPhone()) {
    await bag.locator('[data-bag-slot="5"]').click();
    await expect(bag.locator('[data-bag-slot="5"]')).toHaveClass(/\bis-selected\b/);
    await page.mouse.move(1, 1);
  }
  const shot = info.outputPath(`rarity-bag-${info.project.name}.png`);
  await bag.screenshot({ path: shot });
  await info.attach('rarity bag', { path: shot, contentType: 'image/png' });
  await page.screenshot({ path: info.outputPath(`rarity-screen-${info.project.name}.png`) });
});
