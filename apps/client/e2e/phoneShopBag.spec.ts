// 2026-11-25 (owner: "I cant buy anything since the whole big inventory is showing. maybe remove the equips like we do in
// upgrades and just to the inventory and shop"): on a phone, the bag beside a shop shows its items alone, without the worn
// equipment, as it does beside the upgrade windows (inventoryWindow.ts `itemsOnly`): the shop and the bag both fit on the
// screen, apart, and a buy and a sale go out by taps. The desktop's bag keeps its equipment, as before. The phone runs at
// the Pixel 7's landscape size and at a small phone's (667 x 375, an iPhone SE on its side).
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ArWriter, NULL_ID, VendorPacket } from '@flyffweb/protocol';
import type { AddedMover } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddMonster, writeAddPlayer, writeAddSelf, writePVendorItems, writeSetPointParam,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import {
  BASE, MADRIGAL, MALE_VAGRANT, MI_MALE, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, julia,
  playGateway, self, sentOf, tapMover,
} from './worldHarness';

test.setTimeout(120_000);

const POTION = 2800;
const DST_GOLD = 10000;
const SELLER_ID = 9300;
const message = (objectId: number, type: number, fields: ArWriter): ScriptMessage => ({ objectId, type, fields: fields.toBytes() });
function item(id: number, count: number): Uint8Array {
  return new ArWriter().u32(id).u32(POTION).u32(0).string('').i16(count).u8(0).i32(100).i32(0).u8(0)
    .i32(0).u32(0).u8(0).i32(0).i32(0).u32(0).u32(0).u32(0).i32(0).i64(0n).u32(0).u8(0).i32(0).toBytes();
}
/** OPENSHOPWND's four tabs (0x14): one potion on the first. */
function stock(): ArWriter {
  const w = new ArWriter();
  for (let tab = 0; tab < 4; tab++) {
    for (let i = 0; i < 100; i++) w.u32(tab === 0 && i === 0 ? 1 : NULL_ID);
    w.u8(tab === 0 ? 1 : 0); if (tab === 0) w.u8(1).bytes(item(1, 99));
    w.bytes(new Uint8Array(400));
  }
  return w;
}

/** The two windows on the screen, apart (neither covers the other), each inside the page. */
async function apart(page: Page, shop: Locator, bag: Locator): Promise<void> {
  const a = (await shop.boundingBox())!, b = (await bag.boundingBox())!, view = page.viewportSize()!;
  expect(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1).toBe(true);
  for (const r of [a, b]) {
    expect(r.x).toBeGreaterThanOrEqual(-1); expect(r.x + r.width).toBeLessThanOrEqual(view.width + 1);
    expect(r.y).toBeGreaterThanOrEqual(-1); expect(r.y + r.height).toBeLessThanOrEqual(view.height + 1);
  }
}

/** The phone's bag beside a shop: its items alone, the equipment hidden. */
async function itemsOnly(bag: Locator): Promise<void> {
  await expect(bag).toHaveClass(/inventory-items-only/);
  await expect(bag.locator('.inventory-equipment-box')).toBeHidden();
  await expect(bag.locator('.inventory-bag')).toBeVisible();
}

const SIZES = [{ name: 'pixel7', size: null }, { name: 'small', size: { width: 667, height: 375 } }] as const;

for (const { name, size } of SIZES) {
  test(`the NPC shop (${name}): on a phone the bag beside it shows its items alone; a tap buys, a tap sells`, async ({ page, isMobile }, info) => {
    test.skip(!isMobile && size !== null, 'the desktop at its own size only');
    if (size !== null) await page.setViewportSize(size);
    const own = newVagrantOwn(); own.inventory = [{ objectId: 6, itemId: POTION, count: 3 }];
    const vendor = { ...julia, pos: [6965, groundAt(6965, 3324), 3324] as [number, number, number], npc: { ...julia.npc!, characterKey: 'MaFl_Luda' } };
    const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
      self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
      others: [writeAddMonster(NPC_ID, vendor)],
    });
    const gateway = await playGateway(page, script); await enterFlaris(page);
    await page.evaluate(() => window.__client!.pause());
    gateway.pushCache(script.later([writeSetPointParam(SELF_ID, DST_GOLD, 1000)]));
    // the NPC's menu, Trade, and the stock
    await tapMover(page, NPC_ID);
    await page.locator('.hud-mover-menu [data-menu-entry="2"]').click();
    await expect.poll(() => sentOf(gateway, 0xff00b1).length).toBe(1);
    gateway.pushCache(script.later([message(NPC_ID, 0x14, stock())]));
    const shop = page.locator('.hud-shop'), bag = page.locator('.hud-inventory');
    await expect(shop.locator('[data-stock-id="1"]')).toBeVisible();
    await expect(bag).toBeVisible();
    await page.screenshot({ path: info.outputPath(`npc-shop-${isMobile ? 'phone' : 'desktop'}-${name}.png`) });
    if (isMobile) await itemsOnly(bag);
    else {
      // the desktop, as before: the whole bag with its equipment, the shop beside it
      await expect(bag).not.toHaveClass(/inventory-items-only/);
      await expect(bag.locator('.inventory-equipment-box')).toBeVisible();
    }
    await apart(page, shop, bag);
    // a buy: the potion tapped (the phone's tap shows its tooltip until the next tap), then Buy
    await shop.locator('[data-stock-id="1"]').click();
    await shop.getByRole('button', { name: 'Buy', exact: true }).click();
    await expect.poll(() => sentOf(gateway, 0xff00b3).length).toBe(1);
    // the server's answer (the shop waits for it before the next request): the stack of 4, the penya less
    gateway.pushCache(script.later([
      message(SELF_ID, 0x18, new ArWriter().u8(0).u8(6).u8(8).u32(4).u32(0)), writeSetPointParam(SELF_ID, DST_GOLD, 990),
    ]));
    await expect(bag.locator('.inventory-money')).toHaveText('990');
    // a sale: the bag's potion tapped (picked for the shop), then Sell
    await bag.locator('[data-bag-slot]').filter({ hasText: '4' }).first().click();
    await shop.getByRole('button', { name: 'Sell', exact: true }).click();
    await expect.poll(() => sentOf(gateway, 0xff00b4).length).toBe(1);
    // the shop shut: the whole bag again
    await shop.locator(':scope > .hud-window-close').click();
    await expect(shop).toBeHidden();
    if (isMobile && await bag.isVisible()) await expect(bag).not.toHaveClass(/inventory-items-only/);
    expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
  });
}

test('the personal shop on a phone: the own shop and another\'s, each beside the bag of items alone', async ({ page, isMobile }, info) => {
  test.skip(!isMobile, 'the phone only (personalShop.spec.ts has the desktop)');
  const seller: AddedMover = {
    ...BASE, index: MI_MALE, pos: [SQUARE[0] + 2, groundAt(SQUARE[0] + 2, SQUARE[2]), SQUARE[2]], angle: 0, objectId: SELLER_ID,
    isPlayer: true,
    player: {
      ...SELF_PLAYER, self: false, name: 'Seller', playerId: 700, equipmentObjectIds: [], shopTitle: 'Cheap potions here',
      worn: MALE_VAGRANT.map((itemId, part) => ({ part: [2, 4, 5][part]!, itemId, flag: 0 })),
    },
  };
  const own = newVagrantOwn(); own.inventory = [{ objectId: 6, itemId: POTION, count: 5 }]; own.gold = 100_000;
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddPlayer(SELLER_ID, seller)],
  });
  const gateway = await playGateway(page, script); await enterFlaris(page);
  const shop = page.locator('.hud-vendor'), bag = page.locator('.hud-inventory');
  // the own shop being set up: a tap on the bag's potion puts it up
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click(); // 2026-12-08: in the Systems folder
  await page.getByRole('menuitem', { name: 'Private Shop', exact: true }).click();
  await expect(shop).toBeVisible(); await expect(bag).toBeVisible();
  await page.screenshot({ path: info.outputPath('own-shop-phone.png') });
  await itemsOnly(bag);
  await apart(page, shop, bag);
  await bag.locator('[data-bag-slot="6"]').tap();
  await expect(page.locator('.hud-vendor-sell')).toBeVisible();
  await page.locator('.hud-vendor-sell [data-vendor-button="cancel"], .hud-vendor-sell .hud-window-close').first().tap();
  await shop.locator('.hud-window-close').tap();
  await expect(shop).toBeHidden();
  if (await bag.isVisible()) await bag.locator(':scope > .hud-window-close').tap();
  // another's shop: its balloon tapped, the stock, a buy
  const sign = page.locator(`.vendor-sign[data-object-id="${SELLER_ID}"]`);
  await expect(sign).toBeVisible(ON_FRAMES);
  await sign.tap();
  await expect.poll(() => sentOf(gateway, VendorPacket.QUERY_PVENDOR_ITEM).length).toBe(1);
  gateway.pushCache(script.later([writePVendorItems(SELLER_ID, [
    { slot: 0, item: { objectId: 3, itemId: POTION, count: 20 }, count: 10, cost: 50, currency: 0 },
  ], true)]));
  await expect(shop).toHaveAttribute('data-vendor-mode', 'buyer');
  await expect(bag).toBeVisible();
  await page.screenshot({ path: info.outputPath('buyer-shop-phone.png') });
  await itemsOnly(bag);
  await apart(page, shop, bag);
  await shop.locator('.vendor-phone-row[data-slot="0"]').tap();
  // 2026-12-02 (phone-items): the tap shows the item's card first; its Buy opens the buy pad
  const card = page.locator('.phone-item-card');
  await expect(card).toBeVisible();
  await card.locator('[data-item-action="buy"]').tap();
  const buy = page.locator('.hud-vendor-buy');
  await expect(buy).toBeVisible();
  await buy.locator('[data-vendor-button="ok"]').tap();
  await expect.poll(() => sentOf(gateway, VendorPacket.BUY_PVENDOR_ITEM).length).toBe(1);
});
