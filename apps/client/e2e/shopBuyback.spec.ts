// custom (owner 2026-12-01, "when you sell an item you can buy it back with a price more than you sold it for"): the NPC
// shop's Buyback tab, on the desktop and the landscape phone. The shop asks the World for the list when it opens
// (PACKETTYPE_SHOP_BUYBACK_LIST); the World's list (SNAPSHOTTYPE_SHOP_BUYBACK) adds a fifth tab after the stock tabs;
// a sale chosen, Buy asks once (CWndMessageBox) and sends PACKETTYPE_SHOP_BUYBACK with the sale's key; the World's next
// list takes it away.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ArReader, ArWriter, NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf, writeSetPointParam, writeShopBuybackList } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { MADRIGAL, NPC_ID, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, julia, playGateway, self, sentOf, tapMover } from './worldHarness';

test.setTimeout(120_000);

const POTION = 2800;
const DST_GOLD = 10000;
const BUYBACK_LIST = 0x8fff0160;
const BUYBACK = 0x8fff0161;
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

/**
 * The light pixels (red over 0x9c) of the strip's rows 3-4 (WndTabTile's 8487b1 band, above the titles) from 2 px in to
 * 2 px before the chosen tab, in device pixels from there; the screenshot is read back in the page's canvas.
 */
async function lightColumns(page: Page, strip: Locator, chosen: Locator): Promise<number[]> {
  const box = (await strip.boundingBox())!, end = (await chosen.boundingBox())!.x;
  const shot = await page.screenshot({ clip: { x: box.x + 2, y: box.y + 3, width: end - box.x - 4, height: 2 } });
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width; canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, Math.floor(image.height / 2), image.width, 1).data;
    const light: number[] = [];
    for (let x = 0; x < image.width; x++) if (pixels[x * 4]! > 0x9c) light.push(x);
    return light;
  }, shot.toString('base64'));
}

test('the NPC shop\'s Buyback tab: the World\'s list, one box, the sale\'s key sent', async ({ page, isMobile }, info) => {
  const own = newVagrantOwn();
  own.inventory = [{ objectId: 6, itemId: POTION, count: 3 }];
  const vendor = { ...julia, pos: [6965, groundAt(6965, 3324), 3324] as [number, number, number], npc: { ...julia.npc!, characterKey: 'MaFl_Luda' } };
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddMonster(NPC_ID, vendor)],
  });
  const gateway = await playGateway(page, script); await enterFlaris(page);
  await page.evaluate(() => window.__client!.pause());
  gateway.pushCache(script.later([writeSetPointParam(SELF_ID, DST_GOLD, 5000)]));
  const shop = page.locator('.hud-shop');
  await tapMover(page, NPC_ID);
  await page.locator('.hud-mover-menu [data-menu-entry="2"]').click();
  await expect.poll(() => sentOf(gateway, 0xff00b1).length).toBe(1);
  // the shop asks for the list as it opens
  await expect.poll(() => sentOf(gateway, BUYBACK_LIST).length).toBe(1);
  gateway.pushCache(script.later([message(NPC_ID, 0x14, stock())]));
  await expect(shop.locator('[data-stock-id="1"]')).toBeVisible();
  // no tab before the World answers
  await expect(shop.locator('[data-shop-tab="buyback"]')).toHaveCount(0);
  gateway.pushCache(script.later([writeShopBuybackList(SELF_ID, [
    { key: 9, secondsLeft: 1795, price: 125, item: { objectId: 9, itemId: POTION, count: 40 } },
    { key: 8, secondsLeft: 600, price: 3, item: { objectId: 8, itemId: POTION, count: 1 } },
  ])]));
  const tab = shop.locator('[data-shop-tab="buyback"]');
  await expect(tab).toBeVisible();
  // Luda's three named stock tabs and Buyback in one row inside the shop (the empty, unnamed fourth stock tab left out)
  const tabs = shop.locator('.shop-tabs button');
  await expect(tabs).toHaveCount(4);
  for (const name of await tabs.allTextContents()) expect(name.trim()).not.toBe('');
  for (const b of await tabs.all()) expect(await b.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  const s = (await shop.boundingBox())!, first = (await tabs.first().boundingBox())!, last = (await tab.boundingBox())!;
  expect(Math.abs(first.y - last.y)).toBeLessThan(1);
  expect(last.x + last.width).toBeLessThanOrEqual(s.x + s.width + 0.5);
  expect(await tab.evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
  await tab.click();
  await expect(tab).toHaveAttribute('aria-pressed', 'true');
  // 2026-12-02 (owner, "There are lines in the tabs of shops"): the strip's band left of the chosen tab, over no title,
  // is the art's blue all along: no light line at a seam between two pieces (the phone drew one every 8 px)
  expect(await lightColumns(page, shop.locator('.shop-tab-strip'), tab)).toEqual([]);
  const cells = shop.locator('[data-buyback-key]');
  await expect(cells).toHaveCount(2);
  await expect(cells.first()).toHaveAttribute('data-buyback-key', '9');
  await expect(cells.first().locator('.shop-buyback-count')).toHaveText('40');
  await expect(cells.first().locator('.shop-buyback-left')).toHaveText('30m');
  await cells.first().click();
  await expect(shop.locator('[data-shop-price="caption"]')).toHaveText('Buyback Price');
  await expect(shop.locator('.shop-price output')).toHaveText('125');
  await page.screenshot({ path: info.outputPath(`shop-buyback-tab-${isMobile ? 'phone' : 'desktop'}.png`) });
  if (isMobile) await page.mouse.click(5, 5); // the phone's tapped tooltip goes at the next press
  await shop.getByRole('button', { name: 'Buy', exact: true }).click();
  const box = page.locator('.hud-message:visible');
  await expect(box.locator('.hud-message-text')).toHaveText(/^Buy back .+ ×40 for 125 penya\?$/);
  await page.screenshot({ path: info.outputPath(`shop-buyback-confirm-${isMobile ? 'phone' : 'desktop'}.png`) });
  expect(sentOf(gateway, BUYBACK)).toHaveLength(0);
  await box.locator('[data-button="ok"]').click();
  await expect.poll(() => sentOf(gateway, BUYBACK).length).toBe(1);
  const keys = sentOf(gateway, BUYBACK).map(({ body }) => { const r = new ArReader(new Uint8Array(body)); r.u32(); r.u32(); return r.u32(); });
  expect(keys).toEqual([9]);
  // the World's answer: the penya down, the list without it
  gateway.pushCache(script.later([writeSetPointParam(SELF_ID, DST_GOLD, 4875), writeShopBuybackList(SELF_ID, [
    { key: 8, secondsLeft: 590, price: 3, item: { objectId: 8, itemId: POTION, count: 1 } },
  ])]));
  await expect(cells).toHaveCount(1);
  await expect(shop.locator('[data-shop-price="caption"]')).toHaveText('Item Price');
  // the stock tabs still work
  await shop.locator('.shop-tabs button').first().click();
  await expect(shop.locator('[data-stock-id="1"]')).toBeVisible();
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
