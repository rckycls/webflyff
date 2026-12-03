// 2026-12-03 (owner: "Dungeon exit and entrance circle missing"): the instance dungeons' circles are a `.lnd`'s SFX
// objects (lod.cpp:1398-1418), which the converter now lists in the manifest's `effects` (worldEffects.ts
// WORLD_SFX_OBJECTS). Aminus (WI_INSTANCE_OMINOUS, 121) draws its exit circle, "sfx_exit01" at (1358, 100, 1302.3) scaled
// 1.8, over the region that sends the player back to Madrigal; Madrigal draws Aminus's entrance circle, "sfx_gate01" at
// (6640.1, 57.5, 6481.1), over the portal to 121. Each picture shows the circle in front of Webby.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddSelf } from '@flyffweb/testkit';
import { ASSETS, MADRIGAL, SELF_ID, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(180_000);

/** WI_INSTANCE_OMINOUS (Resource/defineWorld.h), the Aminus dungeon's first map. */
const OMINOUS = 121;

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const manifestOf = (web: string): WorldManifest =>
  JSON.parse(readFileSync(path.join(ASSETS, index.files[`worlds/${web}/manifest.json`]!), 'utf8'));

function groundOf(manifest: WorldManifest, x: number, z: number): Vec3 {
  const side = manifest.mapSize * manifest.mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  const tile = decodeTileBin(new Uint8Array(readFileSync(file)), file);
  return [x, sampleHeight(tile, x - tx * side, z - tz * side, manifest.mpu), z];
}

const circles = (manifest: WorldManifest, name: string) =>
  (manifest.effects ?? []).filter((e) => e.effect === `effects/${name}.json`).map((e) => [Math.round(e.pos[0]), Math.round(e.pos[2])]);

/** Webby at `at`, turned by `angle` (0 faces -z, 180 faces +z) to face the circle. */
async function shoot(
  page: import('@playwright/test').Page, worldId: number, at: Vec3, angle: number, effect: string, name: string, out: (f: string) => string,
) {
  const webby: AddedMover = { ...self, pos: at, angle };
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId, pos: at, self: writeAddSelf(SELF_ID, webby), others: [] });
  await playGateway(page, script);
  const effectFile = page.waitForResponse((response) => response.url().includes(effect) && response.ok());
  await enterFlaris(page);
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(worldId));
  await effectFile;
  await page.waitForTimeout(1500); // a few loops of its particles
  await page.screenshot({ path: out(`${name}.png`) });
  const view = page.viewportSize()!;
  await page.screenshot({ path: out(`${name}-zoom.png`), clip: { x: view.width / 2 - 200, y: view.height / 2 - 150, width: 400, height: 200 } });
  const errors = await page.evaluate(() => window.__client!.stats().errors);
  expect(errors.filter((e) => /sfx_|effect/i.test(e))).toEqual([]);
}

test('Aminus draws its exit circle (the SFX object "sfx_exit01")', async ({ page }, info) => {
  const manifest = manifestOf('duominous');
  expect(circles(manifest, 'sfx_exit01')).toEqual([[1358, 1302]]);
  // 14 m north of the exit, facing south
  await shoot(page, OMINOUS, groundOf(manifest, 1358, 1316), 0, 'sfx_exit01', 'aminus-exit', (f) => info.outputPath(f));
});

test('Madrigal draws the Aminus entrance circle (the SFX object "sfx_gate01")', async ({ page }, info) => {
  const manifest = manifestOf('wdmadrigal');
  expect(circles(manifest, 'sfx_gate01')).toEqual([[6640, 6481]]);
  expect(circles(manifest, 'sfx_gate02')).toEqual([[6812, 6065]]);
  expect(circles(manifest, 'sfx_rustiagate01')).toEqual([[4887, 3462], [5270, 4746]]);
  // 12 m south of the gate, facing north (the north side is a slope 14 m above the circle, in the trees)
  await shoot(page, MADRIGAL, groundOf(manifest, 6640, 6469), 180, 'sfx_gate01', 'aminus-entrance', (f) => info.outputPath(f));
});
