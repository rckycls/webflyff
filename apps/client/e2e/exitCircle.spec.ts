// 2026-12-02 (owner: "forsaken tower cant see the exit circle"): the Forsaken Tower's floor B1 (WI_WORLD_HEAVEN01, 21)
// draws its exit's swirl, the world objects of the effect model "enterdungeon" (mdlObj.inc 635) at (250-254, 100, 62),
// over the region that sends the player back to Flaris. The world loads the effect file its manifest's `effects` name,
// and the picture shows the swirl in front of Webby.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddSelf } from '@flyffweb/testkit';
import { ASSETS, SELF_ID, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(180_000);

/** WI_WORLD_HEAVEN01 (Resource/defineWorld.h:11). */
const HEAVEN01 = 21;

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const manifest: WorldManifest = JSON.parse(readFileSync(path.join(ASSETS, index.files['worlds/wdheaven01/manifest.json']!), 'utf8'));
function groundOf(x: number, z: number): Vec3 {
  const side = manifest.mapSize * manifest.mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  const tile = decodeTileBin(new Uint8Array(readFileSync(file)), file);
  return [x, sampleHeight(tile, x - tx * side, z - tz * side, manifest.mpu), z];
}

test('the Forsaken Tower B1 draws its exit circle (the "enterdungeon" effect objects)', async ({ page }, info) => {
  // the converted manifest lists the three of the exit
  expect((manifest.effects ?? []).map((e) => [e.effect, Math.round(e.pos[0]), Math.round(e.pos[2])])).toEqual([
    ['effects/obj_enterdungeon.json', 254, 62], ['effects/obj_enterdungeon.json', 252, 62], ['effects/obj_enterdungeon.json', 250, 62],
  ]);
  // Webby 14 m north of the exit, facing it (angle 0 faces -z): the circle at the corridor's end, before the wall
  const at = groundOf(252, 76);
  const webby: AddedMover = { ...self, pos: at, angle: 0 };
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: HEAVEN01, pos: at, self: writeAddSelf(SELF_ID, webby), others: [],
  });
  await playGateway(page, script);
  const effectFile = page.waitForResponse((response) => response.url().includes('obj_enterdungeon') && response.ok());
  await enterFlaris(page);
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(HEAVEN01));
  await effectFile;
  await page.waitForTimeout(1500); // a few loops of its particles
  await page.screenshot({ path: info.outputPath('exit-circle.png') });
  const view = page.viewportSize()!;
  await page.screenshot({ path: info.outputPath('exit-circle-zoom.png'), clip: { x: view.width / 2 - 200, y: view.height / 2 - 150, width: 400, height: 200 } });
  const errors = await page.evaluate(() => window.__client!.stats().errors);
  expect(errors.filter((e) => /enterdungeon|effect/i.test(e))).toEqual([]);
});
