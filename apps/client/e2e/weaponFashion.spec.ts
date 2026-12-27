// 2026-12-16 (weapon fashion slots, custom): a fashion's model and its own fixed glow are drawn in place of the weapon's,
// on the own character and on another, and both equipment windows have a box for each of the two places (17 main, 18 off).
// Webby holds two plain Wooden Swords, each under the Ultimate Ancient fashion (a +10 glow); Lead a +10 axe under the
// Bloody Axe fashion, which has no glow of its own. Owner 2026-12-26: the weapon's glow goes over to its fashion, so the
// axe's +10 glow shows on the Bloody Axe.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddPlayer, writeAddSelf, writeQueryEquip } from '@flyffweb/testkit';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MI_FEMALE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, playGateway,
  self, tapMover, targetsOf,
} from './worldHarness';

test.setTimeout(150_000);

const SWORD = 21, AXE = 81, SWORD_FASHION = 20750, AXE_FASHION = 20751, JOB_BLADE = 7, LEAD_ID = 9300;
const LEAD_AT: Vec3 = [6967, groundAt(6967, 3323), 3323];
const row = (id: number, name: string, file: string, referTarget1: number, referTarget2?: number) => ({
  id, name, description: 'Changes the look and glow of a weapon.', cost: 4, packMax: 1, kind1: 2, kind2: 10, kind3: 150,
  handed: -1, part: 17, abilityMin: -1, abilityMax: -1, weaponType: -1, attackSpeed: -1, attackRange: -1,
  destParams: [-1, -1, -1], adjParams: [-1, -1, -1], sfxHit: -1, sfxMissile: -1, linkKindBullet: -1,
  model: `models/item_${file}.glb`, dropModel: `models/item_${file}.glb`, icon: `ui/item/itm_${file}.png`,
  referTarget1, ...(referTarget2 === undefined ? {} : { referTarget2 }), charged: 1,
});
/** As `tools/sync_resource_gear_catalog.ts` writes them from Resource. */
const FASHIONS = [
  row(SWORD_FASHION, 'Weapon Fashion: Ultimate Ancient One-hand Sword', 'weaswoancient', 2, 100010),
  row(AXE_FASHION, 'Weapon Fashion: Bloody Axe', 'weaaxebloody', 3),
];

const lead: AddedMover = {
  ...BASE, index: MI_FEMALE, pos: LEAD_AT, angle: 180, objectId: LEAD_ID, isPlayer: true,
  player: {
    ...SELF_PLAYER, self: false, name: 'Lead', sex: 1, playerId: 70002, level: 75, job: 1, equipmentObjectIds: [],
    worn: [...FEMALE_VAGRANT, { part: 10, itemId: AXE, flag: 0, option: 10 }, { part: 17, itemId: AXE_FASHION, flag: 0 }],
  },
};

function webby(): AddedMover {
  const own = newVagrantOwn();
  own.inventory = [...own.inventory!,
    { objectId: 10, itemId: SWORD, count: 1 }, { objectId: 11, itemId: SWORD, count: 1 },
    { objectId: 12, itemId: SWORD_FASHION, count: 1 }, { objectId: 13, itemId: SWORD_FASHION, count: 1 },
  ].sort((a, b) => a.objectId - b.objectId);
  const worn: Record<number, number> = { 2: 0, 4: 42, 5: 43, 10: 10, 9: 11, 17: 12, 18: 13 };
  return {
    ...self, hitPoint: 230,
    player: { ...SELF_PLAYER, job: JOB_BLADE, level: 91, own, equipmentObjectIds: Array.from({ length: 31 }, (_, part) => worn[part] ?? NULL_ID) },
  };
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}-${isPhone() ? 'phone' : 'desktop'}.png`) });

/** The box is on the screen, its middle is its own (nothing lies over it) and it lies over none of the other boxes. */
async function expectFree(page: Page, window: Locator, box: Locator, others: string): Promise<void> {
  const view = page.viewportSize()!, r = (await box.boundingBox())!;
  expect(r.x).toBeGreaterThanOrEqual(0);
  expect(r.y).toBeGreaterThanOrEqual(0);
  expect(r.x + r.width).toBeLessThanOrEqual(view.width);
  expect(r.y + r.height).toBeLessThanOrEqual(view.height);
  expect(await box.evaluate((el) => getComputedStyle(el).borderTopWidth), 'its own frame').toBe('1px');
  expect(await box.evaluate((el) => {
    const b = el.getBoundingClientRect(), top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    return el === top || el.contains(top);
  }), 'nothing lies over it').toBe(true);
  for (const other of await window.locator(others).all()) {
    const o = (await other.boundingBox())!;
    if (Math.abs(o.x - r.x) < 0.5 && Math.abs(o.y - r.y) < 0.5) continue; // itself
    expect(o.x + o.width <= r.x + 1 || r.x + r.width <= o.x + 1 || o.y + o.height <= r.y + 1 || r.y + r.height <= o.y + 1,
      `clear of ${await other.getAttribute('aria-label')}`).toBe(true);
  }
}

test('a weapon fashion: its model and glow are drawn, and both windows have its two boxes', async ({ page }) => {
  await page.route(/\/data\/itemProps\.[^/]+\.json/i, async (route) => {
    const response = await route.fetch();
    const props = (await response.json() as Array<{ id: number }>).filter((prop) => !FASHIONS.some((f) => f.id === prop.id));
    await route.fulfill({ response, json: [...props, ...FASHIONS] });
  });
  await page.addInitScript(() => localStorage.setItem('flyffweb.gameOptions',
    JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1 })));
  const models = new Set<string>();
  page.on('request', (request) => { const m = /\/models\/(item_[a-z0-9]+)\./.exec(request.url()); if (m) models.add(m[1]!); });
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby()), others: [writeAddPlayer(LEAD_ID, lead)],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);

  // Webby's two plain swords glow as the fashion does; Lead's +10 axe glows on its fashion (owner 2026-12-26)
  const glows = () => page.evaluate(() => window.__client!.display!()!.glows);
  await expect.poll(glows, ON_FRAMES).toBe(3);
  await page.waitForTimeout(500);
  expect(await glows()).toBe(3);
  await expect.poll(() => [...models], ON_FRAMES).toEqual(expect.arrayContaining(['item_weaswoancient', 'item_weaaxebloody']));
  expect(await glows()).toBe(3);
  expect((await page.evaluate(() => window.__client!.perf())).errors).toEqual([]);
  await shot(page, 'fashion-world');

  // View Equipment: the fashion in its box, the other box empty
  if (isPhone()) {
    await tapMover(page, LEAD_ID);
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === LEAD_ID)).toBe(true);
    await tapMover(page, LEAD_ID);
  } else {
    const at = (await page.evaluate((id) => window.__client!.screenOf(id), LEAD_ID))!;
    const view = (await page.locator('.world-view canvas').boundingBox())!;
    await page.mouse.click(view.x + view.width * at[0], view.y + view.height * at[1], { button: 'right' });
  }
  await page.locator('.hud-mover-menu [data-menu-entry="24"]').click();
  gateway.pushCache(script.later([writeQueryEquip(LEAD_ID, [{ part: 10 }, { part: 17 }])]));
  const view = page.locator('.hud-query-equip');
  await expect(view).toBeVisible(ON_FRAMES);
  await expect(view.locator('.hud-query-equip-model canvas')).toBeAttached(ON_FRAMES);
  await expect(view.locator('[aria-label="Weapon Fashion: Bloody Axe"]')).toBeEnabled();
  for (const box of await view.locator('.weapon-fashion-slot').all()) await expectFree(page, view, box, '.hud-query-equip-slot');
  expect(await view.locator('.weapon-fashion-slot').count()).toBe(2);
  await page.waitForTimeout(1500);
  await shot(page, 'fashion-view');
  await view.locator('.hud-window-close').click();

  // the bag's own window
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  else await page.keyboard.press('i');
  const bag = page.locator('.hud-inventory');
  await expect(bag).toBeVisible();
  for (const part of [17, 18]) {
    const box = bag.locator(`[data-equipment-part="${part}"]`);
    await expect(box).toHaveAttribute('aria-label', 'Equipped Weapon Fashion: Ultimate Ancient One-hand Sword');
    await expectFree(page, bag, box, '.inventory-equipped-cell, [data-bag-slot]');
  }
  await page.waitForTimeout(1500);
  await shot(page, 'fashion-bag');
});
