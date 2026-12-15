// 2026-12-15 (owner: "armor glows not showing", the +10 sets): a full armor set (body armor, gloves, boots, helmet) at +3 and
// up glows on the body, as Neuz V15 draws it (render/setItemGlow.ts), on the own character and on other players, with the
// Video page's My Items and Others' Items checks (the weapons' and the wing capes' too) ending and starting it at once.
// Webby wears a +10 set; Lead a +10 set; Mixed a set whose helmet is +5 (the set's level is its smallest upgrade); Plain a
// set with a +2 pair of boots (no glow).

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import type { AddedMover, Vec3, WornPart } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddPlayer, writeAddSelf } from '@flyffweb/testkit';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MI_FEMALE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, playGateway, self,
} from './worldHarness';

test.setTimeout(150_000);

/** Effects a +10 set makes (setItemPoints(10)), and a +5 set. */
const TEN = 14;
const FIVE = 4;
/** II_ARM_M_VAG_HELMET (Pike Helmet, men's) and the women's Silk Helmet. */
const MALE_CAP = 500;
const FEMALE_CAP = 501;
const CAP_OBJECT = 47;

const ground = (x: number, z: number): Vec3 => [x, groundAt(x, z), z];

/** A woman in the vagrant's clothes and helmet, each piece with the upgrade `ups` (body, gloves, boots, helmet). */
function wearer(objectId: number, name: string, pos: Vec3, ups: [number, number, number, number]): AddedMover {
  const worn: WornPart[] = [...FEMALE_VAGRANT, { part: 6, itemId: FEMALE_CAP, flag: 0 }].map((w, i) => ({ ...w, option: ups[i]! }));
  return {
    ...BASE, index: MI_FEMALE, pos, angle: 180, objectId, isPlayer: true,
    player: { ...SELF_PLAYER, self: false, name, sex: 1, playerId: objectId, level: 75, job: 16, equipmentObjectIds: [], worn },
  };
}
const LEAD = wearer(9300, 'Lead', ground(6967, 3323), [10, 10, 10, 10]);
const MIXED = wearer(9301, 'Mixed', ground(6971, 3323), [10, 10, 10, 5]);
const PLAIN = wearer(9302, 'Plain', ground(6975, 3323), [10, 10, 2, 10]);

/** Webby in the same clothes (the bag's 502, 506, 510 and a helmet), each +10. */
function webby(): AddedMover {
  const own = newVagrantOwn();
  for (const item of own.inventory!) if ([0, 42, 43].includes(item.objectId)) item.abilityOption = 10;
  own.inventory!.push({ objectId: CAP_OBJECT, itemId: MALE_CAP, count: 1, abilityOption: 10 });
  own.inventory!.sort((a, b) => a.objectId - b.objectId); // the testkit wants the slots in rising order
  const wornAt: Record<number, number> = { 2: 0, 4: 42, 5: 43, 6: CAP_OBJECT };
  const equipmentObjectIds = Array.from({ length: 31 }, (_, part) => wornAt[part] ?? NULL_ID);
  return { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } };
}

async function enter(page: Page, kept: Record<string, unknown> = {}): Promise<void> {
  // 2026-11-28 (graphics-presets): the glow checks kept as the Custom setting, so that a phone does not start at Balanced
  await page.addInitScript((options) => {
    if (sessionStorage.getItem('kept') !== null) return;
    sessionStorage.setItem('kept', '1');
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1, ...options }));
  }, kept);
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby()),
    others: [LEAD, MIXED, PLAIN].map((p) => writeAddPlayer(p.objectId, p)),
  });
  await playGateway(page, script);
  await enterFlaris(page);
}

const setGlows = (page: Page) => page.evaluate(() => window.__client!.display!()!.setGlows);

test('a +10 set glows on the own character and on another, a +5 helmet makes it a +5 set, a +2 pair of boots none', async ({ page }) => {
  await enter(page);
  // Webby 14 + Lead 14 + Mixed 4 (Plain none)
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN + TEN + FIVE);
  await page.waitForTimeout(500);
  expect(await setGlows(page)).toBe(TEN + TEN + FIVE);
  expect((await page.evaluate(() => window.__client!.perf())).errors).toEqual([]);
  await page.screenshot({ path: test.info().outputPath(`armor-glow-${test.info().project.use.hasTouch === true ? 'phone' : 'desktop'}.png`) });
});

test('My Items off: only the others glow', async ({ page }) => {
  await enter(page, { myItemGlow: false });
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN + FIVE);
});

test('Others\' Items off: only the own glows', async ({ page }) => {
  await enter(page, { othersItemGlow: false });
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN);
});

test('the Video page\'s checks end and start the glow of the sets at once, and are kept', async ({ page }) => {
  await enter(page);
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN + TEN + FIVE);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await expect(option).toBeVisible();
  await option.getByRole('tab', { name: 'Video' }).click();
  const check = (id: string) => option.locator(`.hud-six-frame[data-option="${id}"]`);
  await expect(check('myItemGlow')).toHaveAttribute('aria-checked', 'true');
  await expect(check('othersItemGlow')).toHaveAttribute('aria-checked', 'true');
  await check('myItemGlow').click();
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN + FIVE);
  await check('othersItemGlow').click();
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(0);
  await check('myItemGlow').click();
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN);
  await check('othersItemGlow').click();
  await expect.poll(() => setGlows(page), ON_FRAMES).toBe(TEN + TEN + FIVE);
  const kept = JSON.parse((await page.evaluate(() => localStorage.getItem('flyffweb.gameOptions'))) ?? '{}') as Record<string, unknown>;
  expect(kept).toMatchObject({ myItemGlow: true, othersItemGlow: true });
});
