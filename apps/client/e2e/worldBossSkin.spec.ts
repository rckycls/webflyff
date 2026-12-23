// custom (owner 2026-12-21, 2026-12-23): the World Boss (MI_WORLDBOSS 1348) and two of its minions (1349) as the World sends them, beside
// an ordinary Giant Syliaca. The converted data does not hold them (the Client's packs never did), so world/worldBossData.ts adds them:
// each is drawn, in its skin, and can be targeted with its own name and HP. The picture goes to the test's output folder.
import { expect, test } from '@playwright/test';
import type { AddedMover } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddSelf, writeHpLayer } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, aibatt, enterFlaris, playGateway, self, tapMover } from './worldHarness';

test.setTimeout(120_000);

const GIANT = 9501, BOSS = 9502, MINION = 9503, BAR = 500_000_000;

test('World Boss: the boss and a minion are drawn in their skins and can be targeted', async ({ page }, info) => {
  const at = SQUARE;
  const webby: AddedMover = { ...self, pos: [at[0] + 8, at[1], at[2] + 6], angle: 180 };
  const at2 = (dx: number, dz: number): [number, number, number] => [at[0] + dx, at[1], at[2] + dz];
  const monsters: AddedMover[] = [
    { ...aibatt, index: 571, objectId: GIANT, angle: 160, scale: 2, hitPoint: 1000, pos: at2(-9, 12) },
    { ...aibatt, index: 1348, objectId: BOSS, angle: 180, scale: 10, hitPoint: BAR, pos: at2(12, 42) },
    { ...aibatt, index: 1349, objectId: MINION, angle: 200, scale: 1.2, hitPoint: 10_000_000, pos: at2(3, 12) },
  ];
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: at, self: writeAddSelf(SELF_ID, webby),
    others: [...monsters.map((m) => writeAddMonster(m.objectId, m)), writeHpLayer(BOSS, 100, 100, BAR, BAR)],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await page.waitForTimeout(4000); // the models
  await page.screenshot({ path: info.outputPath('world-boss-skin.png') });

  const target = page.locator('.hud-target');
  await tapMover(page, MINION);
  await expect(target).toContainText('World Boss Minion', ON_FRAMES);
  await tapMover(page, BOSS);
  await expect(target.locator('.hud-target-bars')).toHaveText('x100', ON_FRAMES);
  await expect(target).toContainText('World Boss');
  await expect(target).not.toContainText('Minion');
  await expect(target.locator('.hud-target-info')).toHaveText('500000000 / 500000000');
  await page.screenshot({ path: info.outputPath('world-boss-target.png') });
  // the count is read whole: no window shortcut over it (on the phone "x100" read "x1")
  const covered = await page.evaluate(() => {
    const bars = document.querySelector('.hud-target-bars')!.getBoundingClientRect();
    const icons = [...document.querySelectorAll('.hud-mobile-tools button')].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0);
    if (icons.length < 6) throw new Error(`only ${icons.length} window shortcuts`);
    return icons.filter((b) => b.left < bars.right && b.right > bars.left && b.top < bars.bottom && b.bottom > bars.top).length;
  });
  expect(covered).toBe(0);
  expect(await page.evaluate(() => window.__client!.stats().errors)).toEqual([]);
});
