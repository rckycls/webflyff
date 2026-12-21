// custom (owner 2026-12-21): Forsaken Tower EX Floor 2 (WI_WORLD_HEAVENEX02, 251): the white marble floor loads in its own bright
// light, its two monsters (the Gullah and the Abraxas) stand there in their pearl models, a fifth bigger, and no hud or stage error is kept.
// Needs the files of `npm run ex2:floor` in dist/assets (docs/2026-12-21-ex-floor-2-web.md); the test is skipped without them.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddSelf } from '@flyffweb/testkit';
import { EX_FLOOR_2_FOLDER, EX_FLOOR_2_MOVERS, EX_FLOOR_2_WORLD } from '../src/world/dungeon/exFloorData';
import { ASSETS, SELF_ID, aibatt, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(180_000);

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const file = index.files[`worlds/${EX_FLOOR_2_FOLDER}/manifest.json`];
test.skip(file === undefined, 'the white floor is not converted');
const manifest = file === undefined ? null : JSON.parse(readFileSync(path.join(ASSETS, file), 'utf8')) as WorldManifest;

function groundOf(x: number, z: number): Vec3 {
  const { mapSize, mpu, tiles } = manifest!;
  const side = mapSize * mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const tile = path.join(ASSETS, tiles[`${tx}_${tz}`]!);
  return [x, sampleHeight(decodeTileBin(new Uint8Array(readFileSync(tile)), tile), x - tx * side, z - tz * side, mpu), z];
}

// the entrance (OnTeleportToHeavenTower: 251, 95), and the middle of the map
for (const [name, x, z] of [['entrance', 251, 95], ['hall', 250, 200]] as const) {
  test(`EX Floor 2, ${name}: the white floor and its monsters`, async ({ page }, info) => {
    const at = groundOf(x, z);
    const webby: AddedMover = { ...self, pos: at, angle: 180 }; // facing +z, into the floor
    // three of each, side by side
    const monsters = [0, 1, 2, 3, 4, 5].map((i): AddedMover => {
      const m = EX_FLOOR_2_MOVERS[i % EX_FLOOR_2_MOVERS.length]!;
      return { ...aibatt, index: m.index, objectId: 9401 + i, angle: 0, scale: 1.2, hitPoint: m.hp, pos: groundOf(x - 11 + 4.4 * i, z + 9) };
    });
    const script = createWorldScript({
      playerObjectId: SELF_ID, worldId: EX_FLOOR_2_WORLD, pos: at, self: writeAddSelf(SELF_ID, webby),
      others: monsters.map((m) => writeAddMonster(m.objectId, m)),
    });
    await playGateway(page, script);
    await enterFlaris(page);
    await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(EX_FLOOR_2_WORLD));
    await page.waitForTimeout(4000); // the models
    await page.screenshot({ path: info.outputPath(`ex-floor-2-${name}.png`) });
    await page.screenshot({ path: info.outputPath(`ex-floor-2-${name}-monsters.png`), clip: { x: 200, y: 190, width: 900, height: 180 } });
    const errors = await page.evaluate(() => window.__client!.stats().errors);
    expect(errors).toEqual([]);
  });
}
