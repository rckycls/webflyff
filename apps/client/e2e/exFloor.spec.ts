// custom (owner 2026-12-12): Forsaken Tower EX Floor 1 (WI_WORLD_HEAVENEX01, 246): the lava floor loads in its own light
// with its flames, its monsters stand there in their ember models, a fifth bigger, and no hud or stage error is kept.
// Needs the lava files in dist/assets (docs/2026-12-14-ex-floor-1.md); the test is skipped without them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddSelf } from '@flyffweb/testkit';
import { EX_FLOOR_FOLDER, EX_FLOOR_MOVERS, EX_FLOOR_WORLD } from '../src/world/dungeon/exFloorData';
import { ASSETS, SELF_ID, aibatt, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(180_000);

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const file = index.files[`worlds/${EX_FLOOR_FOLDER}/manifest.json`];
test.skip(file === undefined, 'the lava floor is not converted');
const manifest = file === undefined ? null : JSON.parse(readFileSync(path.join(ASSETS, file), 'utf8')) as WorldManifest;

function groundOf(x: number, z: number): Vec3 {
  const { mapSize, mpu, tiles } = manifest!;
  const side = mapSize * mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const tile = path.join(ASSETS, tiles[`${tx}_${tz}`]!);
  return [x, sampleHeight(decodeTileBin(new Uint8Array(readFileSync(tile)), tile), x - tx * side, z - tz * side, mpu), z];
}

// the entrance (OnTeleportToHeavenTower: 253, 78), and the middle of the hall
for (const [name, x, z] of [['entrance', 253, 78], ['hall', 253, 190]] as const) {
  test(`EX Floor 1, ${name}: the lava floor and its monsters`, async ({ page }, info) => {
    const at = groundOf(x, z);
    const webby: AddedMover = { ...self, pos: at, angle: 180 }; // facing +z, into the floor
    const monsters = EX_FLOOR_MOVERS.map((m, i): AddedMover => ({
      ...aibatt, index: m.index, objectId: 9301 + i, angle: 0, scale: 1.2, hitPoint: m.hp,
      pos: groundOf(x - 10.5 + 3 * i, z + 9),
    }));
    const script = createWorldScript({
      playerObjectId: SELF_ID, worldId: EX_FLOOR_WORLD, pos: at, self: writeAddSelf(SELF_ID, webby),
      others: monsters.map((m) => writeAddMonster(m.objectId, m)),
    });
    await playGateway(page, script);
    await enterFlaris(page);
    await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(EX_FLOOR_WORLD));
    await page.waitForTimeout(4000); // the models, and a few loops of the flames
    await page.screenshot({ path: info.outputPath(`ex-floor-${name}.png`) });
    const errors = await page.evaluate(() => window.__client!.stats().errors);
    expect(errors).toEqual([]);
  });
}
