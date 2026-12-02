// 2026-12-02 (asset-cache, owner: "optimize the map loadings, object loadings and other things that loads repeatedly by
// caching efficiently and helps player play smoother and faster"): how long the page takes to have what it loads again
// and again, phase by phase, as a player meets it. Entering Flaris; a crowd walking into view (30 monsters of 3 kinds, 30
// players of 3 looks); 60 more of the same (a respawn, a crowd growing); a teleport 4 tiles west and back within Madrigal
// (the stage is kept); the arena and back to Flaris (a world change, the stage made again), and the first crowd back in
// view. Each phase is the ms from the push to its condition, read in the page (`performance.now()`), but the entry's,
// read here round `enterFlaris`.
// `npx playwright test -c apps/client/playwright.config.ts --project=perf loadTimes` (twice: the first warms the disk
// cache). Before/after: docs/2026-12-02-asset-cache.md.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { MAP_SIZE, decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { NULL_ID } from '@flyffweb/protocol';
import type { AddedMover, Vec3, WornPart } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddPlayer, writeAddSelf, writeReplace } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  ASSETS, BASE, FEMALE_VAGRANT, MADRIGAL, MALE_VAGRANT, MI_FEMALE, MI_MALE, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris,
  groundAt, playGateway, self,
} from './worldHarness';

/** WI_WORLD_ARENA (Resource/defineWorld.h:63). */
const ARENA = 208;
/**
 * MI_AIBATT2, MI_BURUDENG2, MI_DORIDOMA1 (Resource/defineObj.h:1029-1040): three monster models (the Pukepukes' texture
 * sets are not in the converted assets).
 */
const KINDS = [21, 25, 32];
/** A wing cape (CUSTOM 20250), on the third look. */
const WING_CAPE = 20250;
const PARTS_CLOAK = 8;
/** Movers a batch: half monsters, half players. */
const BATCH = 60;
/** The model loads count as in once none was asked for this long after the last came in. */
const QUIET_MS = 500;
const GIVE_UP_MS = 120_000;

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const manifestOf = (folder: string): WorldManifest =>
  JSON.parse(readFileSync(path.join(ASSETS, index.files[`worlds/${folder}/manifest.json`]!), 'utf8'));
function groundOf(folder: string, x: number, z: number): Vec3 {
  const manifest = manifestOf(folder);
  const side = MAP_SIZE * manifest.mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  const tile = decodeTileBin(new Uint8Array(readFileSync(file)), file);
  return [x, sampleHeight(tile, x - tx * side, z - tz * side, manifest.mpu), z];
}
const MADRIGAL_SIDE = MAP_SIZE * manifestOf('wdmadrigal').mpu;
const tileOf = (pos: Vec3): string => `${Math.floor(pos[0] / MADRIGAL_SIDE)}_${Math.floor(pos[2] / MADRIGAL_SIDE)}`;

/** 4 tiles west of the square, in Madrigal (its tile is in the manifest, or groundAt throws). */
const WEST: Vec3 = [SQUARE[0] - 2048, groundAt(SQUARE[0] - 2048, SQUARE[2]), SQUARE[2]];
const IN_ARENA = groundOf('wdarena', 540, 485);
const webby: AddedMover = { ...self, hitPoint: 230, player: { ...SELF_PLAYER, own: newVagrantOwn() } };

/** Spot `i` of a spiral round the square, 3 to about 20 m out. */
function spot(i: number): Vec3 {
  const r = 3 + 17 * Math.sqrt(i / (2 * BATCH));
  const a = i * 2.39996;
  const x = SQUARE[0] + r * Math.sin(a), z = SQUARE[2] + r * Math.cos(a);
  return [x, groundAt(x, z), z];
}

/** Batch `b`'s movers: monsters of the 3 kinds and players of 3 looks (male, female, male with a wing cape), 10 each. */
function batch(b: number): ScriptMessage[] {
  const out: ScriptMessage[] = [];
  for (let k = 0; k < BATCH / 2; k++) {
    const objectId = 30_000 + b * 1_000 + k;
    out.push(writeAddMonster(objectId, { ...aibatt, index: KINDS[k % 3]!, objectId, pos: spot(b * BATCH + 2 * k) }));
  }
  for (let i = 0; i < BATCH / 2; i++) {
    const objectId = 20_000 + b * 1_000 + i;
    const look = i % 3;
    const female = look === 1;
    const worn: WornPart[] = female ? [...FEMALE_VAGRANT] : MALE_VAGRANT.map((itemId, j) => ({ part: [2, 4, 5][j]!, itemId, flag: 0 }));
    if (look === 2) worn.push({ part: PARTS_CLOAK, itemId: WING_CAPE, flag: 0 });
    const player: AddedMover = {
      ...BASE, index: female ? MI_FEMALE : MI_MALE, pos: spot(b * BATCH + 2 * i + 1), angle: (i * 37) % 360, objectId, isPlayer: true,
      player: {
        ...SELF_PLAYER, self: false, sex: female ? 1 : 0, name: `Loader${b}_${i}`, playerId: objectId, hairMesh: female ? 2 : 0,
        equipmentObjectIds: [], worn,
      },
    };
    out.push(writeAddPlayer(objectId, player));
  }
  return out;
}

const pageNow = (page: Page): Promise<number> => page.evaluate(() => performance.now());

/**
 * The ms from `from` until the mover models asked for are all in, at least `atLeast` asked for, and none asked for in
 * the QUIET_MS after (the time read is the start of that quiet).
 */
function modelsIn(page: Page, from: number, atLeast: number): Promise<number> {
  return page.evaluate(({ from, atLeast, quiet, giveUp }) => new Promise<number>((resolve, reject) => {
    let since: number | null = null;
    let total = -1;
    const end = performance.now() + giveUp;
    const step = (now: number): void => {
      const m = window.__client!.models!();
      if (m.total >= atLeast && m.done === m.total) {
        if (since === null || m.total !== total) {
          since = now;
          total = m.total;
        }
        if (now - since >= quiet) {
          resolve(since - from);
          return;
        }
      } else {
        since = null;
      }
      if (now > end) reject(new Error(`models ${m.done} of ${m.total}, ${atLeast} wanted`));
      else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { from, atLeast, quiet: QUIET_MS, giveUp: GIVE_UP_MS });
}

/** The ms from `from` until the stage has `tile` on screen and the tiles round the player are in (`mapReady`). */
function mapIn(page: Page, from: number, tile: string): Promise<number> {
  return page.evaluate(async ({ from, tile, giveUp }) => {
    const end = performance.now() + giveUp;
    while (!window.__client!.perf().loadedTiles.includes(tile)) {
      if (performance.now() > end) throw new Error(`tile ${tile} never on screen`);
      await new Promise(requestAnimationFrame);
    }
    await window.__client!.mapReady!();
    return performance.now() - from;
  }, { from, tile, giveUp: GIVE_UP_MS });
}

/** The ms from `from` until the page shows world `worldId` and its loading screen is gone (fading out). */
function worldIn(page: Page, from: number, worldId: number): Promise<number> {
  return page.evaluate(async ({ from, worldId, giveUp }) => {
    const end = performance.now() + giveUp;
    const shown = (): boolean => document.querySelector('.world')?.getAttribute('data-world-id') === String(worldId)
      && [...document.querySelectorAll('.world-loading')].every((el) => el.classList.contains('world-loading-fading'));
    while (!shown()) {
      if (performance.now() > end) throw new Error(`world ${worldId} never shown`);
      await new Promise(requestAnimationFrame);
    }
    return performance.now() - from;
  }, { from, worldId, giveUp: GIVE_UP_MS });
}

test('load times: entering, crowds, teleports and world changes', { tag: '@perf' }, async ({ page }) => {
  test.setTimeout(300_000);
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby), others: [] });
  const gateway = await playGateway(page, script);
  const lines: string[] = [];
  const log = (name: string, ms: number): void => {
    const text = `${name}: ${ms.toFixed(0)} ms`;
    lines.push(text);
    console.log(`  ${text}`);
  };
  const start = page.getByRole('button', { name: 'Start', exact: true });

  const entering = Date.now();
  await enterFlaris(page);
  log('enter', Date.now() - entering);

  // a crowd walks into view, then 60 more of the same kinds and looks
  for (const [name, b] of [['crowd', 0], ['more of the same', 1]] as const) {
    const asked = (await page.evaluate(() => window.__client!.models!())).total;
    const from = await pageNow(page);
    gateway.pushCache(script.later(batch(b)));
    log(name, await modelsIn(page, from, asked + BATCH));
  }

  // a teleport within Madrigal (REPLACE, the same world: the stage is kept) 4 tiles west, and back
  for (const [name, to] of [['teleport away', WEST], ['teleport back', SQUARE]] as const) {
    const from = await pageNow(page);
    gateway.pushCache(script.later([writeReplace(NULL_ID, MADRIGAL, to)]));
    log(name, await mapIn(page, from, tileOf(to)));
  }

  // a world change into the arena and back to Flaris (World.cpp _replace: REPLACE, then the own ADD_OBJ)
  {
    const from = await pageNow(page);
    gateway.pushCache(script.later([writeReplace(NULL_ID, ARENA, IN_ARENA), writeAddSelf(SELF_ID, { ...webby, pos: IN_ARENA })]));
    log('arena', await worldIn(page, from, ARENA));
    await expect(start).toBeVisible({ timeout: 60_000 });
  }
  {
    const from = await pageNow(page);
    gateway.pushCache(script.later([writeReplace(NULL_ID, MADRIGAL, SQUARE), writeAddSelf(SELF_ID, webby)]));
    log('back to Flaris', await worldIn(page, from, MADRIGAL));
    await expect(start).toBeVisible({ timeout: 60_000 });
  }
  {
    const asked = (await page.evaluate(() => window.__client!.models!())).total;
    const from = await pageNow(page);
    gateway.pushCache(script.later(batch(0)));
    log('crowd after a world change', await modelsIn(page, from, asked + BATCH));
  }

  test.info().annotations.push({ type: 'load times', description: lines.join(' | ') });
  // the arena's edge tiles are not in its manifest (flat ground there): data, not this test's
  const errors = (await page.evaluate(() => window.__client!.perf())).errors;
  expect(errors.filter((e) => !e.includes('not in the world manifest'))).toEqual([]);
});
