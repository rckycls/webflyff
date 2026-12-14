// 2026-11-26 (wing cape cards, a custom feature of this server, items/wingCards.ts): a wing cape takes up to 4 wing
// cards (+30 to one stat each), and more glowing wisps go round its wings with each card, each card kind in its own
// colour, mixed as the cards are (render/wingGlow.ts).
// Webby wears the Elegant Black Wings Cape with two Strength cards and a Dexterity card (3/4: red and green); in front of
// it five players wear capes of 0/4 to 4/4 with other mixes, as the server tells another player's cards (the cape's
// equip option, bits 8-15, the mix code). The bag holds another cape (4/4) and wing cards, whose tooltips are checked. Each test leaves
// pictures in its output folder. The capes are Resource-only items: without the gear sync the tests are skipped.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WebItemProp } from '@flyffweb/formats';
import type { AddedMover, Vec3, WornPart } from '@flyffweb/protocol';
import { NULL_ID } from '@flyffweb/protocol';
import { wingMixCode } from '../src/world/items/wingCards';
import { createWorldScript, newVagrantOwn, writeAddPlayer, writeAddSelf } from '@flyffweb/testkit';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MALE_VAGRANT, MI_FEMALE, MI_MALE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris,
  groundAt, playGateway, readAsset, self,
} from './worldHarness';

test.setTimeout(180_000);

/** II_ARM_S_CLO_WING_FEATHER02 (Elegant Black Wings Cape), _ANGEL01 (Angelic Wings Cape): Resource/defineItem.h. */
const ELEGANT = 20251;
const ANGELIC = 20252;
/** II_GEN_MAT_WINGCARD_STR, _DEX, _INT, _STA. */
const STR = 20290, DEX = 20291, INT = 20292, STA = 20293;
/** II_GEN_MAT_WINGCARD_SPEED, _HP (owner 2026-12-15: the golden cards, +15%). */
const SPEED = 20294, VITALITY = 20296;
const PARTS_CLOAK = 8;

const isTouch = (): boolean => test.info().project.use.hasTouch === true;
const catalog = (): WebItemProp[] => readAsset<WebItemProp[]>(readAsset<AssetIndex>('index.json').files['data/itemProps.json']!);
const hasCapes = (): boolean => catalog().some((item) => item.id === ELEGANT);

const ground = (x: number, z: number): Vec3 => [x, groundAt(x, z), z];
const clothes = (female: boolean): WornPart[] =>
  female ? FEMALE_VAGRANT : MALE_VAGRANT.map((itemId, i) => ({ part: [2, 4, 5][i]!, itemId, flag: 0 }));
/** A cape's equip option holding `mix` (how many STR, DEX, INT, STA, golden cards: WingCapeGlowBits, WingCapeCards.h). */
const optionOf = (mix: number[]): number => wingMixCode(mix) << 8;

/** A player wearing `cape` with the glow `option`, its back to the camera. */
function wearer(objectId: number, female: boolean, cape: number, pos: Vec3, option: number): AddedMover {
  return {
    ...BASE, index: female ? MI_FEMALE : MI_MALE, pos, angle: 0, objectId, isPlayer: true,
    player: {
      ...SELF_PLAYER, self: false, sex: female ? 1 : 0, name: `Glow${objectId}`, playerId: objectId, hairMesh: female ? 2 : 0,
      equipmentObjectIds: [], worn: [...clothes(female), { part: PARTS_CLOAK, itemId: cape, flag: 0, option }],
    },
  };
}

/** 0/4 to 4/4: none; STR (red); DEX and INT; 3 INT (violet); 4 golden. */
const MIXES = [[0, 0, 0, 0, 0], [1, 0, 0, 0, 0], [0, 1, 1, 0, 0], [0, 0, 3, 0, 0], [0, 0, 0, 0, 4]];
const ROW: AddedMover[] = MIXES.map((mix, i) =>
  wearer(9400 + i, i % 2 === 1, i % 2 === 1 ? ANGELIC : ELEGANT, ground(SQUARE[0] - 4 + 2 * i, SQUARE[2] - 4.5), optionOf(mix)));

/** Webby's worn cape, and in the bag another cape and two kinds of card. */
const CAPE_OBJECT = 46;
const BAG_CAPE = 7;
const BAG_CARD = 8;
const BAG_GOLDEN = 9;
function webby(): AddedMover {
  const own = newVagrantOwn();
  own.inventory!.push(
    { objectId: CAPE_OBJECT, itemId: ELEGANT, count: 1, piercing: [STR, STR, DEX, 0] },
    { objectId: BAG_CAPE, itemId: ANGELIC, count: 1, piercing: [INT, STA, SPEED, VITALITY] },
    { objectId: BAG_CARD, itemId: STR, count: 3 },
    { objectId: BAG_GOLDEN, itemId: SPEED, count: 1 },
  );
  own.inventory!.sort((a, b) => a.objectId - b.objectId); // the testkit wants the slots in rising order
  const wornAt: Record<number, number> = { 2: 0, 4: 42, 5: 43, [PARTS_CLOAK]: CAPE_OBJECT };
  const equipmentObjectIds = Array.from({ length: 31 }, (_, part) => wornAt[part] ?? NULL_ID);
  return { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } };
}
const script = () => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby()),
  others: ROW.map((p) => writeAddPlayer(p.objectId, p)),
});

const capesOf = async (page: Page) => page.evaluate(() => window.__client!.wingCapes?.() ?? []);

test.beforeEach(() => {
  test.skip(!hasCapes(), 'the catalog lacks the wing capes: run the gear sync after `npm run convert -- --only data`');
});

test('wing cape cards: wisps go round the wings by the cards in them, mixed colours, the own from the bag, the others from the server', async ({ page }, info) => {
  await playGateway(page, script());
  await enterFlaris(page);
  await expect.poll(async () => (await capesOf(page)).length, ON_FRAMES).toBe(6);
  await expect.poll(async () => (await capesOf(page)).find((c) => c.objectId === SELF_ID)?.glow, ON_FRAMES)
    .toEqual({ count: 3, mix: [2, 1, 0, 0, 0] });
  const capes = await capesOf(page);
  for (const [i, mover] of ROW.entries()) {
    const mix = MIXES[i]!;
    const count = mix.reduce((sum, n) => sum + n, 0);
    expect(capes.find((c) => c.objectId === mover.objectId)?.glow).toEqual({ count, mix });
  }
  // 2026-11-26 later (the owner: wisps rather than a glow): 0, 2, 4, 7 and 12 wisps, each drawing its head and tail
  const of = (objectId: number) => capes.find((c) => c.objectId === objectId)!;
  expect(ROW.map((mover) => of(mover.objectId).wisps)).toEqual([0, 2, 4, 7, 12]);
  expect(of(SELF_ID).wisps).toBe(7);
  await page.waitForTimeout(2000);
  const later = await capesOf(page);
  const points = (objectId: number) => later.find((c) => c.objectId === objectId)!.points;
  expect(points(ROW[0]!.objectId)).toBe(0);
  expect(points(ROW[1]!.objectId)).toBeGreaterThan(2); // the heads and their tails
  expect(points(ROW[4]!.objectId)).toBeGreaterThan(points(ROW[1]!.objectId));
  expect(points(SELF_ID)).toBeGreaterThan(7);
  await page.screenshot({ path: info.outputPath('wisps.png') });
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

test("wing cape cards: a cape's tooltip shows its cards (4/4) and their stats; a card's its own", async ({ page }, info) => {
  await playGateway(page, script());
  await enterFlaris(page);
  const bag = page.locator('.hud-inventory');
  if (isTouch()) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  else await page.keyboard.press('i');
  await expect(bag).toBeVisible();
  const show = async (slot: number) => {
    const cell = bag.locator(`[data-bag-slot="${slot}"]`);
    if (isTouch()) await cell.tap();
    else await cell.hover();
  };
  const details = bag.locator('.inventory-details');
  await show(BAG_CAPE);
  await expect(details).toBeVisible();
  await expect(details).toContainText('Angelic Wings Cape');
  await expect(details).toContainText('(4/4)');
  await expect(details).toContainText(/INT\s*\+\s*30/);
  await expect(details).toContainText(/STA\s*\+\s*30/);
  await expect(details).toContainText(/Speed\s*\+\s*15\s*%/i);
  await expect(details).toContainText(/HP\s*\+\s*15\s*%/i);
  await page.screenshot({ path: info.outputPath('cape-tooltip.png') });
  if (isTouch()) await bag.locator('.inventory-details-close').tap();
  await show(BAG_CARD);
  await expect(details).toContainText('Wing Card of Strength');
  await expect(details).toContainText('+30 STR when placed in a wing cape');
  await page.screenshot({ path: info.outputPath('card-tooltip.png') });
  if (isTouch()) await bag.locator('.inventory-details-close').tap();
  await show(BAG_GOLDEN);
  await expect(details).toContainText('Wing Card of Speed');
  await expect(details).toContainText('+15% speed when placed in a wing cape');
  await page.screenshot({ path: info.outputPath('golden-tooltip.png') });
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
