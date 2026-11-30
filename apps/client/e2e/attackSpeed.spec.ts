// 2026-11-30 (attack-speed, owner's phone: a Lv 91 Blade swings at a Grrr whose HP never moves, "Please wait a moment
// before attacking again." once per swing): the World refuses a MELEE_ATTACK whose float is not its own right hand's
// `fAttackSpeed` (`CDPSrvr::OnMeleeAttack`, WORLDSERVER/DPSrvr.cpp:2040-2047, TID_GAME_MODIFY_ATTACK_SPEED). The browser's
// hand was the character list's of the log-in, handed to every world entered: swords put on in the game were gone at
// the next world (REPLACE, then the new world's own ADD_OBJ), and every swing carried the fists' 0.07. Now the hand is
// the own ADD_OBJ's, and a refusal stops the auto-attack instead of swinging into it again and again.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { ArWriter, NULL_ID, PacketType } from '@flyffweb/protocol';
import type { AddedMover, OwnCharacter, Vec3 } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf, writeDefinedText, writeDoEquip, writeReplace,
} from '@flyffweb/testkit';
import {
  ASSETS, MADRIGAL, MALE_VAGRANT, MONSTER_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, playGateway, self,
  sentOf, tapMover,
} from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(180_000);

const GUARDIAN_SWORD = 22026; // II_WEA_SWO_SUHO, propItem.txt:1488: HD_ONE, fAttackSpeed 0.085
const SWORD_SPEED = Math.fround(0.085);
const JOB_BLADE = 7;
/** "Please wait a moment before attacking again." (Resource/defineText.h:2294). */
const TID_GAME_MODIFY_ATTACK_SPEED = 3456;
/** The two swords' bag objects (bag places 10 and 11). */
const RIGHT = 10, LEFT = 11;

/** A Blade at level 91: the new Vagrant's bag with the two swords in it, worn as `parts` says (part to object). */
function blade(parts: Record<number, number> = {}, pos: Vec3 = SQUARE): AddedMover {
  const own: OwnCharacter = newVagrantOwn();
  own.inventory = [...own.inventory!, { objectId: RIGHT, itemId: GUARDIAN_SWORD, count: 1 }, { objectId: LEFT, itemId: GUARDIAN_SWORD, count: 1 }]
    .sort((a, b) => a.objectId - b.objectId);
  const equipmentObjectIds = SELF_PLAYER.equipmentObjectIds.map((id, part) => parts[part] ?? id);
  return { ...self, pos, hitPoint: 230, player: { ...SELF_PLAYER, job: JOB_BLADE, level: 91, own, sta: own.sta, dex: own.dex, equipmentObjectIds } };
}

/** The floats of the MELEE_ATTACKs the page sent at `targetId` (after the DPID and the type: message, target, 2 params). */
const swingSpeeds = (gateway: Gateway, targetId: number): number[] =>
  sentOf(gateway, PacketType.MELEE_ATTACK).filter((s) => s.body.readUInt32LE(12) === targetId).map((s) => s.body.readFloatLE(24));

// Mars (Duflmas), a world of its own, and a place on its land, as slotsTeleport.spec.ts finds one
const MARS = 200;
const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const manifest: WorldManifest = JSON.parse(readFileSync(path.join(ASSETS, index.files['worlds/duflmas/manifest.json']!), 'utf8'));
const side = manifest.mapSize * manifest.mpu;
function marsAt(x: number, z: number): Vec3 {
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  const tile = decodeTileBin(new Uint8Array(readFileSync(file)), file);
  return [x, sampleHeight(tile, x - tx * side, z - tz * side, manifest.mpu), z];
}
const MARS_POS = marsAt(850, 686);
const replacePacket = (worldId: number, pos: Vec3) => new ArWriter().u32(PacketType.REPLACE).u32(worldId).vec3(pos).toBytes();

test('swords put on in the game still arm the hand after a world change: MELEE_ATTACK carries their speed', async ({ page }, info) => {
  // the log-in: the character list and the ADD_OBJ agree, nothing in the hands
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, blade()), others: [] });
  const gateway = await playGateway(page, script, { listed: { level: 91, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  // both swords put on (the World's DOEQUIP answers, part -1): the first to the right hand, the Blade's second to the left
  // (the same connection as what follows: the page takes them first)
  gateway.pushCache(script.later([writeDoEquip(SELF_ID, RIGHT, GUARDIAN_SWORD, true, -1), writeDoEquip(SELF_ID, LEFT, GUARDIAN_SWORD, true, -1)]));
  // to Mars: REPLACE, then its own ADD_OBJ, with the swords where the World has them
  const worn = { 10: RIGHT, 9: LEFT };
  gateway.pushCache(replacePacket(MARS, MARS_POS));
  gateway.pushCache(script.later([writeAddSelf(SELF_ID, blade(worn, MARS_POS))]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(MARS));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });
  // and back to Flaris' square (another world change), to the Aibatt there
  gateway.pushCache(script.later([writeReplace(NULL_ID, MADRIGAL, SQUARE), writeAddSelf(SELF_ID, blade(worn)), writeAddMonster(MONSTER_ID, aibatt)]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(MADRIGAL));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => page.evaluate((id) => window.__client!.screenOf(id), MONSTER_ID), ON_FRAMES).not.toBeNull();
  await tapMover(page, MONSTER_ID);
  await tapMover(page, MONSTER_ID);
  await expect.poll(() => swingSpeeds(gateway, MONSTER_ID).length, ON_FRAMES).toBeGreaterThan(0);
  // the sword's 0.085, as the World's GetActiveHandItemProp has it; it was the fists' 0.07
  expect(swingSpeeds(gateway, MONSTER_ID)[0]).toBe(SWORD_SPEED);
  await page.screenshot({ path: info.outputPath('after-world-change.png') });
});

test('a swing the World refuses (TID_GAME_MODIFY_ATTACK_SPEED) is not followed by another until the next press', async ({ page }) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, blade({ 10: RIGHT, 9: LEFT })),
    others: [writeAddMonster(MONSTER_ID, aibatt)],
  });
  // the World's answer to every swing: the refusal, no DAMAGE (DPSrvr.cpp:2044-2046)
  script.on('meleeAttack', () => [writeDefinedText(SELF_ID, TID_GAME_MODIFY_ATTACK_SPEED)]);
  const gateway = await playGateway(page, script, { listed: { level: 91, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  await tapMover(page, MONSTER_ID);
  await tapMover(page, MONSTER_ID);
  await expect.poll(() => swingSpeeds(gateway, MONSTER_ID).length, ON_FRAMES).toBe(1);
  // the auto-attack would swing again as each swing ends (well under a second at level 91); it has stopped
  await page.waitForTimeout(4000);
  expect(swingSpeeds(gateway, MONSTER_ID)).toEqual([SWORD_SPEED]);
  // a press on the target swings once more, and no more
  await tapMover(page, MONSTER_ID);
  await expect.poll(() => swingSpeeds(gateway, MONSTER_ID).length, ON_FRAMES).toBe(2);
  await page.waitForTimeout(4000);
  expect(swingSpeeds(gateway, MONSTER_ID)).toHaveLength(2);
});
