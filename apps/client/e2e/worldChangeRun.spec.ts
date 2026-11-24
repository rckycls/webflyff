// 2026-11-24 (owner, "Exiting and entering other worlds like arena, forsaken tower, coral island etc removes the awakening
// effects. I have to reequip the items"; only the run checked): the own run is the World's HIGH_RATE_STATS run (values[12],
// GetSpeed with every awakening's DST_SPEED), and the World sends HIGH_RATE_STATS again only when a number changes
// (CUser::Notify). A world change (REPLACE, then the own ADD_OBJ in the new world, World.cpp _replace) changes none, so
// the run must stay the World's in the new world. Played against the scripted world server on the desktop and the phone.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { ArWriter, NULL_ID } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeReplace } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { ASSETS, MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, ownAt, playGateway, self } from './worldHarness';

test.setTimeout(180_000);

/** WI_WORLD_ARENA (Resource/defineWorld.h:63). */
const ARENA = 208;
/** SNAPSHOTTYPE_HIGH_RATE_STATS (_Network/MsgHdr.h:1604). */
const HIGH_RATE_STATS = 0x8871;
/** A run three times a Male's 0.1 a step: what a speed awakening gives on this server. */
const AWAKENED_RUN = 300000;

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
function groundOf(folder: string, x: number, z: number): Vec3 {
  const manifest: WorldManifest = JSON.parse(readFileSync(path.join(ASSETS, index.files[`worlds/${folder}/manifest.json`]!), 'utf8'));
  const side = manifest.mapSize * manifest.mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  const tile = decodeTileBin(new Uint8Array(readFileSync(file)), file);
  return [x, sampleHeight(tile, x - tx * side, z - tz * side, manifest.mpu), z];
}

/** HIGH_RATE_STATS as CUser::Notify writes it: the 14 numbers, values[12] the run times 1000000. */
function highRateStats(run: number): ScriptMessage {
  const w = new ArWriter();
  for (const v of [15, 15, 15, 15, 230, 63, 31, 49, 24, 1, 42, 840000, run, 0]) w.i32(v);
  return { objectId: SELF_ID, type: HIGH_RATE_STATS, fields: w.toBytes() };
}

const webby: AddedMover = { ...self, hitPoint: 230, player: { ...SELF_PLAYER, own: newVagrantOwn() } };
const IN_ARENA = groundOf('wdarena', 540, 485);

/** The metres a step the own mover covers running forward for 20 steps (W held, the rules paused and stepped). */
async function runPerStep(page: Page): Promise<number> {
  await page.evaluate(() => window.__client!.pause());
  await page.keyboard.down('KeyW');
  await page.evaluate(() => window.__client!.step(2));
  const from = await ownAt(page);
  await page.evaluate(() => window.__client!.step(20));
  const to = await ownAt(page);
  await page.keyboard.up('KeyW');
  await page.evaluate(() => window.__client!.step(5));
  return Math.hypot(to[0] - from[0], to[2] - from[2]) / 20;
}

test('the World\'s run (an awakening\'s speed) stays over a world change, as the World sends it only when it changes', async ({ page }) => {
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby), others: [] });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([highRateStats(AWAKENED_RUN)]));
  await expect.poll(() => runPerStep(page), { timeout: 20_000 }).toBeCloseTo(0.3, 2);

  // the World's world change (World.cpp _replace): REPLACE, then the own ADD_OBJ in the new world, and no HIGH_RATE_STATS.
  // Before the fix the loading screen's disposeWorld had dropped the own numbers, and the run was a Male's 0.1 again
  gateway.pushCache(script.later([writeReplace(NULL_ID, ARENA, IN_ARENA), writeAddSelf(SELF_ID, { ...webby, pos: IN_ARENA })]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(ARENA));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });
  expect(await runPerStep(page)).toBeCloseTo(0.3, 2);

  // and back to Flaris: a second world change keeps them too
  gateway.pushCache(script.later([writeReplace(NULL_ID, MADRIGAL, SQUARE), writeAddSelf(SELF_ID, webby)]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(MADRIGAL));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });
  expect(await runPerStep(page)).toBeCloseTo(0.3, 2);

  // the World's numbers still rule: a new HIGH_RATE_STATS (the awakened item taken off) sets the run
  gateway.pushCache(script.later([highRateStats(100000)]));
  await expect.poll(() => runPerStep(page), { timeout: 20_000 }).toBeCloseTo(0.1, 2);
});
