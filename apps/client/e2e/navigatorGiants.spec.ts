// custom (owner 2026-12-08, "Add giant indicator on navigation"): on the desktop and as a phone, a giant (RANK_BOSS) on
// the Navigator is a gold diamond, bigger than a monster's dot and over it, and a boss (RANK_MIDBOSS, RANK_SUPER) the same
// in violet; a plain monster keeps ImgNavObj.bmp's dot. Webby stands in Flaris's square with an Aibatt, a Giant Aibatt and
// Big Muscle around him. Pictures go to the folder in NAVIGATOR_SHOTS, when that is set.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, aibatt, enterFlaris, groundAt, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

const SHOTS = process.env.NAVIGATOR_SHOTS; // a folder: pictures are written only when it is set
/** Giant Aibatt (RANK_BOSS 4) and Big Muscle (RANK_MIDBOSS 5) in the game data's movers. */
const GIANT_AIBATT = 23;
const BIG_MUSCLE = 165;
const PLAIN_ID = 9301, GIANT_ID = 9302, BOSS_ID = 9303;
const near = (dx: number, dz: number): Vec3 => [SQUARE[0] + dx, groundAt(SQUARE[0] + dx, SQUARE[2] + dz), SQUARE[2] + dz];
const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  await page.evaluate(() => { const box = document.getElementById('overlay'); if (box !== null) box.style.visibility = 'hidden'; });
  fs.mkdirSync(SHOTS, { recursive: true });
  const prefix = isPhone() ? 'phone' : 'desktop';
  await page.screenshot({ path: path.join(SHOTS, `${prefix}-${name}.png`) });
  await page.locator('.hud-navigator').screenshot({ path: path.join(SHOTS, `${prefix}-${name}-navigator.png`) });
}

test('a giant and a boss stand out on the Navigator; a plain monster keeps its dot', async ({ page }) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [
      writeAddMonster(PLAIN_ID, { ...aibatt, objectId: PLAIN_ID, pos: near(-14, -18) }),
      writeAddMonster(GIANT_ID, { ...aibatt, objectId: GIANT_ID, index: GIANT_AIBATT, pos: near(30, 22) }),
      writeAddMonster(BOSS_ID, { ...aibatt, objectId: BOSS_ID, index: BIG_MUSCLE, pos: near(-34, 26) }),
    ],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  const nav = page.locator('.hud-navigator');
  await expect(nav).toBeVisible();
  const plain = nav.locator(`[data-marker="${PLAIN_ID}"]`), giant = nav.locator(`[data-marker="${GIANT_ID}"]`);
  const boss = nav.locator(`[data-marker="${BOSS_ID}"]`);
  await expect(giant).toHaveAttribute('data-big', 'giant');
  await expect(boss).toHaveAttribute('data-big', 'boss');
  await expect(plain).toBeVisible();
  await expect(plain).not.toHaveAttribute('data-big');
  await page.evaluate(() => window.__client!.pause());

  const look = (selector: string) => nav.locator(selector).evaluate((el) => {
    const style = getComputedStyle(el), box = el.getBoundingClientRect();
    return { width: box.width, background: style.backgroundColor, image: style.backgroundImage, z: Number(style.zIndex) };
  });
  const plainLook = await look(`[data-marker="${PLAIN_ID}"]`);
  const giantLook = await look(`[data-marker="${GIANT_ID}"]`);
  const bossLook = await look(`[data-marker="${BOSS_ID}"]`);
  // the plain monster: V15's sprite; the giant: gold, the boss: violet, with no sprite, bigger and over the other dots
  expect(plainLook.image).toContain('imgnavobj');
  expect(giantLook.background).toBe('rgb(255, 194, 26)');
  expect(bossLook.background).toBe('rgb(230, 92, 255)');
  expect(giantLook.image).toBe('none');
  for (const big of [giantLook, bossLook]) {
    expect(big.width).toBeGreaterThan(plainLook.width * 1.6);
    expect(big.z).toBeGreaterThan(plainLook.z);
  }
  // all three inside the Navigator's map
  const map = (await nav.locator('.navigator-map').boundingBox())!;
  for (const marker of [plain, giant, boss]) {
    const box = (await marker.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(map.x); expect(box.y).toBeGreaterThanOrEqual(map.y);
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width); expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);
  }
  await shot(page, 'navigator-giants');
});
