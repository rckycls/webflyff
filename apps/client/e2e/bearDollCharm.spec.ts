// 2026-12-21 (Bear Doll charm, owner: "Add the wisp effect for dolls ... same category just different look"): a Bear Doll
// cape shows the wing cards in it as a charm of hearts, paws, stars and sparkles (render/dollGlow.ts), more of them with
// each card and each kind in its own colour, as a wing cape's wisps are. Webby wears a Bear Doll with two Strength cards and
// a Dexterity card (3/4); in front five players wear dolls of 0/4 to 4/4, as the server tells another player's cards.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AddedMover, Vec3, WornPart } from '@flyffweb/protocol';
import { NULL_ID } from '@flyffweb/protocol';
import { wingMixCode } from '../src/world/items/wingCards';
import { createWorldScript, newVagrantOwn, writeAddPlayer, writeAddSelf } from '@flyffweb/testkit';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MALE_VAGRANT, MI_FEMALE, MI_MALE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris,
  groundAt, playGateway, self,
} from './worldHarness';

test.setTimeout(180_000);

/** II_ARM_S_CLO_CFCAPE10 and 11: the Bear Dolls (Mage, Lady); II_ARM_S_CLO_CFCAPE01 is an arena cloak, no doll. */
const MAGE = 20409, LADY = 20410, ARENA = 20400;
/** II_GEN_MAT_WINGCARD_STR, _DEX, _INT, _STA. */
const STR = 20290, DEX = 20291;
const PARTS_CLOAK = 8;

const ground = (x: number, z: number): Vec3 => [x, groundAt(x, z), z];
const clothes = (female: boolean): WornPart[] =>
  female ? FEMALE_VAGRANT : MALE_VAGRANT.map((itemId, i) => ({ part: [2, 4, 5][i]!, itemId, flag: 0 }));
const optionOf = (mix: number[]): number => wingMixCode(mix) << 8;

function wearer(objectId: number, female: boolean, cape: number, pos: Vec3, option: number): AddedMover {
  return {
    ...BASE, index: female ? MI_FEMALE : MI_MALE, pos, angle: 0, objectId, isPlayer: true,
    player: {
      ...SELF_PLAYER, self: false, sex: female ? 1 : 0, name: `Doll${objectId}`, playerId: objectId, hairMesh: female ? 2 : 0,
      equipmentObjectIds: [], worn: [...clothes(female), { part: PARTS_CLOAK, itemId: cape, flag: 0, option }],
    },
  };
}

/** 0/4 to 4/4: none; STR; DEX and INT; 3 INT; 4 golden. The last also wears an arena cloak: no doll, no charm. */
const MIXES = [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 1, 1, 0, 0], [0, 0, 3, 0, 0], [0, 0, 0, 0, 4]];
const ROW: AddedMover[] = MIXES.map((mix, i) =>
  wearer(9500 + i, i % 2 === 1, i === 4 ? ARENA : i % 2 === 1 ? LADY : MAGE, ground(SQUARE[0] - 4 + 2 * i, SQUARE[2] - 4.5), optionOf(mix)));

const CAPE_OBJECT = 46;
function webby(): AddedMover {
  const own = newVagrantOwn();
  own.inventory!.push({ objectId: CAPE_OBJECT, itemId: MAGE, count: 1, piercing: [STR, STR, DEX, 0] });
  own.inventory!.sort((a, b) => a.objectId - b.objectId);
  const wornAt: Record<number, number> = { 2: 0, 4: 42, 5: 43, [PARTS_CLOAK]: CAPE_OBJECT };
  const equipmentObjectIds = Array.from({ length: 31 }, (_, part) => wornAt[part] ?? NULL_ID);
  return { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } };
}
const script = () => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby()),
  others: ROW.map((p) => writeAddPlayer(p.objectId, p)),
});

const dollsOf = async (page: Page) => page.evaluate(() => window.__client!.dollGlows?.() ?? []);

test('Bear Doll charm: motes float up by the cards in a doll, the own from the bag, the others from the server', async ({ page }, info) => {
  await playGateway(page, script());
  await enterFlaris(page);
  await expect.poll(async () => (await dollsOf(page)).find((d) => d.objectId === SELF_ID)?.glow, ON_FRAMES)
    .toEqual({ count: 3, mix: [2, 1, 0, 0, 0] });
  await expect.poll(async () => (await dollsOf(page)).length, ON_FRAMES).toBe(4); // Webby and the dolls with cards
  const dolls = await dollsOf(page);
  const of = (objectId: number) => dolls.find((d) => d.objectId === objectId);
  expect(of(SELF_ID)?.motes).toBe(11);
  expect(of(ROW[0]!.objectId)).toBeUndefined(); // no cards: no charm
  expect(of(ROW[4]!.objectId)).toBeUndefined(); // an arena cloak, not a doll
  expect([1, 2, 3].map((i) => of(ROW[i]!.objectId)?.motes)).toEqual([4, 7, 11]);
  await page.waitForTimeout(2000);
  const later = await dollsOf(page);
  expect(later.find((d) => d.objectId === SELF_ID)!.points).toBe(11);
  await page.screenshot({ path: info.outputPath('charm.png') });
  if (test.info().project.use.hasTouch !== true) {
    // a close view of Webby's charm
    await page.mouse.move(640, 370);
    for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -400); await page.waitForTimeout(60); }
    await page.waitForTimeout(1200);
    await page.screenshot({ path: info.outputPath('charm-close.png') });
  }
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
