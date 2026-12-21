// custom (owner 2026-12-21): the World Boss's skin on a Giant Syliaca (the boss is a copy of it) and two of its small ones, beside an
// ordinary Giant Syliaca. The preview test sets `__bbBossSkin` itself (index to strength) because the converted data does not hold
// the boss's own ids until the Client's packs are rebuilt. The picture goes to the test's output folder.
import { expect, test } from '@playwright/test';
import type { AddedMover } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, aibatt, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

test('World Boss skin: a plain Giant Syliaca, the boss skin, a minion skin', async ({ page }, info) => {
  await page.addInitScript(() => { (window as unknown as { __bbBossSkin: Record<number, number> }).__bbBossSkin = { 571: 1, 570: 0.6 }; });
  const at = SQUARE;
  const webby: AddedMover = { ...self, pos: [at[0] + 8, at[1], at[2] + 6], angle: 180 };
  const at2 = (dx: number, dz: number): [number, number, number] => [at[0] + dx, at[1], at[2] + dz];
  const monsters: AddedMover[] = [
    { ...aibatt, index: 569, objectId: 9501, angle: 160, scale: 3, hitPoint: 1000, pos: at2(-9, 12) },
    { ...aibatt, index: 571, objectId: 9502, angle: 180, scale: 10, hitPoint: 1000, pos: at2(12, 42) },
    { ...aibatt, index: 570, objectId: 9503, angle: 200, scale: 3, hitPoint: 1000, pos: at2(-1, 0) },
  ];
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: at, self: writeAddSelf(SELF_ID, webby),
    others: monsters.map((m) => writeAddMonster(m.objectId, m)),
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: info.outputPath('world-boss-skin.png') });
  const errors = await page.evaluate(() => window.__client!.stats().errors);
  expect(errors).toEqual([]);
});
