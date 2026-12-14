// 2026-12-14 (chest-open): a dungeon's treasure chest, clicked (tapped on the phone): the player walks to it with
// PLAYERSETDESTOBJ, which the server opens it on; COMMONPLACE then plays its lid. Each step leaves a picture.
import { expect, test } from '@playwright/test';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { Vec3 } from '@flyffweb/protocol';
import { writeAddCtrl, writeCommonPlace } from '@flyffweb/testkit';
import { ON_FRAMES, enterFlaris, flaris, groundAt, playGateway, sentOf, tapMover } from './worldHarness';

test.setTimeout(180_000);

const CHEST_ID = 0x7100;
const CHEST_AT: Vec3 = [6968, groundAt(6968, 3322), 3322];

test('a treasure chest: a click walks to it, and it opens', async ({ page }, info) => {
  const gateway = await playGateway(page, flaris);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  gateway.pushCache(flaris.later([writeAddCtrl({ index: 25, scale: 1, pos: CHEST_AT, angle: 0, objectId: CHEST_ID })]));
  await expect.poll(() => page.evaluate((id) => window.__client!.screenOf(id), CHEST_ID), ON_FRAMES).not.toBeNull();
  await shot('closed');

  await tapMover(page, CHEST_ID);
  await expect.poll(() => sentOf(gateway, PacketType.PLAYERSETDESTOBJ).length, ON_FRAMES).toBe(1);
  const request = decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.PLAYERSETDESTOBJ)[0]!.body));
  expect(request).toMatchObject({ targetId: CHEST_ID, range: 0 });
  await page.waitForTimeout(2500);
  await shot('walked');

  gateway.pushCache(flaris.later([writeCommonPlace(CHEST_ID, 0)]));
  await page.waitForTimeout(2500);
  await shot('open');
});
