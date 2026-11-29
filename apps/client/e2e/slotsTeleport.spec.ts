// 2026-11-29 (owner, "on mobile, the skill slots sometimes get emptied when I teleport"): the task bar's shortcuts, the
// phone's quick slots round Attack (bar 8) among them, stay through a teleport within the world (SETPOS: the Teleport
// window, a Blinkwing, an NPC teleporter in Madrigal) and through a world change (REPLACE then the own ADD_OBJ, with no
// TASKBAR: `CWorld::_replace`, `_Common/World.cpp:1612-1650`, sends none, as Neuz's task bar window lives on).

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { ArWriter, NULL_ID, PacketType, ShortcutKind } from '@flyffweb/protocol';
import type { AddedMover, OwnCharacter, Shortcut, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeReplace, writeSetPos, writeTaskBar } from '@flyffweb/testkit';
import { ASSETS, MADRIGAL, MALE_VAGRANT, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, ownAt, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(180_000);

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
const MARS = 200;
const manifest: WorldManifest = JSON.parse(readFileSync(path.join(ASSETS, index.files['worlds/duflmas/manifest.json']!), 'utf8'));
const side = manifest.mapSize * manifest.mpu;
const mx = 850, mz = 686, tx = Math.floor(mx / side), tz = Math.floor(mz / side);
const tileFile = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
const tile = decodeTileBin(new Uint8Array(readFileSync(tileFile)), tileFile);
const MARS_POS: Vec3 = [mx, sampleHeight(tile, mx - tx * side, mz - tz * side, manifest.mpu), mz];
const replacePacket = (worldId: number, pos: Vec3) => new ArWriter().u32(PacketType.REPLACE).u32(worldId).vec3(pos).toBytes();

const CLEAN_HIT: Shortcut = { kind: ShortcutKind.SKILL, id: 0, type: 0, index: 3, userId: 0, data: 1, text: '' };
const POTION: Shortcut = { kind: ShortcutKind.ITEM, id: 2, type: 0, index: 0, userId: 0, data: 1, text: '' };

/** Webby at level 5 with Clean Hit at level 1 (slot 0 of `m_aJobSkill`), and the new Vagrant's bag. */
function webby(): OwnCharacter {
  const own = newVagrantOwn();
  return { ...own, skills: own.skills.map((slot, i) => (i === 0 ? { ...slot, level: 1 } : slot)) };
}

const own = webby();
const mover: AddedMover = { ...self, hitPoint: 230, player: { ...SELF_PLAYER, level: 5, own, sta: own.sta, dex: own.dex } };

async function enter(page: Page) {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, mover),
    // the server's TASKBAR after the own ADD_OBJ (CUser::Open, WORLDSERVER/User.cpp:346): Clean Hit on F1 and on the quick
    // slot above Attack (bar 8's slot 4), the potion on the quick slot at Attack's left (bar 8's slot 1), Clean Hit in the
    // action slot
    others: [writeTaskBar(SELF_ID, {
      applets: [],
      items: [{ bar: 0, slot: 0, shortcut: CLEAN_HIT }, { bar: 7, slot: 0, shortcut: POTION }, { bar: 7, slot: 3, shortcut: CLEAN_HIT }],
      queue: [{ ...CLEAN_HIT, data: 2 }],
      actionPoint: 0,
    })],
  });
  const gateway = await playGateway(page, script, { listed: { level: 5, equipment: [...MALE_VAGRANT, 21] } });
  await enterFlaris(page);
  return { script, gateway };
}

const circle = (page: Page, i: number): Locator => page.locator(`.hud-quick-slot[data-slot="${i}"]`);
const itemSlot = (page: Page, slot: number): Locator => page.locator(`.hud-slot[data-row="item"][data-slot="${slot}"]`);
const queueSlot = (page: Page, slot: number): Locator => page.locator(`.hud-slot[data-row="queue"][data-slot="${slot}"]`);

/** The slots as the server's TASKBAR put them: F1 and the action slot on both, the quick slots on the phone. */
async function expectSlotsKept(page: Page, isMobile: boolean): Promise<void> {
  await expect(itemSlot(page, 0)).toHaveAttribute('aria-label', 'Clean Hit');
  await expect(queueSlot(page, 0)).toHaveAttribute('aria-label', 'Clean Hit');
  if (isMobile) {
    await expect(circle(page, 3)).toHaveAttribute('aria-label', 'Clean Hit');
    await expect(circle(page, 0)).toHaveAttribute('data-kind', 'item');
  }
}

/** What the browser told the server about the bars: none of it, as nobody edited them. */
const barEdits = (gateway: Gateway): number[] =>
  [PacketType.ADDITEMTASKBAR, PacketType.REMOVEITEMTASKBAR, PacketType.SKILLTASKBAR, PacketType.ADDAPPLETTASKBAR, PacketType.REMOVEAPPLETTASKBAR]
    .map((type) => sentOf(gateway, type).length);

test('the task bar and the quick slots keep their shortcuts through a teleport within the world (SETPOS)', async ({ page, isMobile }) => {
  const { script, gateway } = await enter(page);
  await expectSlotsKept(page, isMobile);
  const there: Vec3 = [SQUARE[0] + 30, SQUARE[1], SQUARE[2] + 20];
  gateway.pushCache(script.later([writeSetPos(SELF_ID, there)]));
  await expect.poll(async () => { const pos = await ownAt(page); return [pos[0], pos[2]]; }).toEqual([there[0], there[2]]);
  await expectSlotsKept(page, isMobile);
  expect(barEdits(gateway)).toEqual([0, 0, 0, 0, 0]);
});

test('the task bar and the quick slots keep their shortcuts through a world change and back (REPLACE, no TASKBAR)', async ({ page, isMobile }, info) => {
  const { script, gateway } = await enter(page);
  await expectSlotsKept(page, isMobile);
  gateway.pushCache(replacePacket(MARS, MARS_POS));
  gateway.pushCache(script.later([writeAddSelf(SELF_ID, { ...mover, pos: MARS_POS })]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(MARS));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });
  await expectSlotsKept(page, isMobile);
  await page.screenshot({ path: info.outputPath('slots-after-world-change.png') });
  // and back to Madrigal
  gateway.pushCache(script.later([writeReplace(NULL_ID, MADRIGAL, SQUARE), writeAddSelf(SELF_ID, mover)]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(MADRIGAL));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });
  await expectSlotsKept(page, isMobile);
  expect(barEdits(gateway)).toEqual([0, 0, 0, 0, 0]);
});
