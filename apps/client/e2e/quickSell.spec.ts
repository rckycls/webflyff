// custom (owner 2026-12-08, "a dedicated quick sell/buy window where you can open anywhere you can select items in your
// inventory like you open a shop and then click sell in the window and you can buyback items as well"): the Quick Sell
// window on the desktop and the landscape phone, with no NPC in the world.
// - Start -> Extras -> Quick Sell opens the shop window as Quick Sell, the bag beside it with Select on. It sends no
//   OPENSHOPWND and asks for the buy-back list.
// - The ticked bag items are listed on its Sell tab. Sell asks once and sends one PACKETTYPE_QUICK_SELL per stack.
// - Its Buyback tab buys a sale back with PACKETTYPE_QUICK_BUYBACK.
// - A World refusal (QuickSellRefused's green line) also shows in its status line. Shut, it sends no CLOSESHOPWND.
import { expect, test } from '@playwright/test';
import { ArReader, ArWriter, NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeSetPointParam, writeShopBuybackList } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(120_000);

const POTION = 2800;
const DST_GOLD = 10000;
const OPEN_SHOP = 0xff00b1, CLOSE_SHOP = 0xff00b2, SELL = 0xff00b4;
const BUYBACK_LIST = 0x8fff0160, BUYBACK = 0x8fff0161;
const QUICK_SELL = 0x8fff0162, QUICK_BUYBACK = 0x8fff0163;
const message = (objectId: number, type: number, fields: ArWriter): ScriptMessage => ({ objectId, type, fields: fields.toBytes() });
/** UPDATE_ITEM (0x18): the inventory's item `id`, UI_NUM, its count now (0: gone). */
const updateCount = (id: number, count: number): ScriptMessage => message(SELF_ID, 0x18, new ArWriter().u8(0).u8(id).u8(8).u32(count).u32(0));
/** SNAPSHOTTYPE_TEXT (0xa0): `CUser::AddText`'s green line (TEXT_GENERAL 1). */
const serverText = (text: string): ScriptMessage => message(SELF_ID, 0x00a0, new ArWriter().u8(1).string(text));

test('Quick Sell: opened anywhere from the Start menu, sells the ticked items and buys one back', async ({ page, isMobile }, info) => {
  const own = newVagrantOwn();
  own.inventory = [{ objectId: 6, itemId: POTION, count: 3 }, { objectId: 7, itemId: POTION, count: 5 }, { objectId: 8, itemId: POTION, count: 2 }];
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [], // no NPC anywhere
  });
  const gateway = await playGateway(page, script); await enterFlaris(page);
  await page.evaluate(() => window.__client!.pause());
  gateway.pushCache(script.later([writeSetPointParam(SELF_ID, DST_GOLD, 1000)]));
  const shop = page.locator('.hud-shop'), bag = page.locator('.hud-inventory');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Quick Sell', exact: true }).click();
  await expect(shop).toBeVisible();
  await expect(shop).toHaveAttribute('aria-label', 'Quick Sell');
  await expect(bag).toBeVisible();
  // no vendor: no OPENSHOPWND; the buy-back list asked
  await expect.poll(() => sentOf(gateway, BUYBACK_LIST).length).toBe(1);
  expect(sentOf(gateway, OPEN_SHOP)).toHaveLength(0);
  const select = bag.locator('[data-bag-tool="select"]');
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(shop.locator('.shop-buyback-empty')).toHaveText('Tap the items in your bag to tick them, then press Sell.');
  await expect(shop.getByRole('button', { name: 'Buy', exact: true })).toBeDisabled();
  // the ticks are listed on the Sell tab, with their total
  const cell = (slot: number) => bag.locator(`[data-bag-slot="${slot}"]`);
  await cell(6).click(); await cell(7).click();
  await expect(cell(6)).toHaveClass(/is-ticked/);
  await expect(shop.locator('[data-quick-sell-id]')).toHaveCount(2);
  await expect(shop.locator('[data-quick-sell-id="7"] .shop-buyback-count')).toHaveText('5');
  await expect(shop.locator('[data-shop-price="caption"]')).toHaveText('Total (2)');
  const total = await shop.locator('.shop-price output').textContent();
  expect(Number(total!.replace(/,/g, ''))).toBeGreaterThan(0);
  // the window and the bag side by side, neither covering the other
  const s = (await shop.boundingBox())!, b = (await bag.boundingBox())!;
  expect(s.x + s.width <= b.x + 0.5 || b.x + b.width <= s.x + 0.5 || s.y + s.height <= b.y + 0.5 || b.y + b.height <= s.y + 0.5).toBe(true);
  await page.screenshot({ path: info.outputPath(`quick-sell-ticked-${isMobile ? 'phone' : 'desktop'}.png`) });
  // Sell: one box, OK, one QUICK_SELL per stack (never SELLITEM)
  // the action button (the Sell tab above the list has the same name)
  await shop.locator('[data-shop-action="sell"]').click();
  const box = page.locator('.hud-message:visible');
  await expect(box.locator('.hud-message-text')).toHaveText(`Sell 2 items for about ${total} penya?`);
  expect(sentOf(gateway, QUICK_SELL)).toHaveLength(0);
  await box.locator('[data-button="ok"]').click();
  await expect.poll(() => sentOf(gateway, QUICK_SELL).length).toBe(2);
  const sales = sentOf(gateway, QUICK_SELL).map(({ body }) => { const r = new ArReader(new Uint8Array(body)); r.u32(); r.u32(); return [r.u8(), r.i16()]; });
  expect(sales).toEqual([[6, 3], [7, 5]]);
  expect(sentOf(gateway, SELL)).toHaveLength(0);
  // the World's answers: the stacks gone, the penya up, the buy-back list; Select stays on
  gateway.pushCache(script.later([updateCount(6, 0), updateCount(7, 0), writeSetPointParam(SELF_ID, DST_GOLD, 1000 + Number(total!.replace(/,/g, ''))),
    writeShopBuybackList(SELF_ID, [
      { key: 12, secondsLeft: 1799, price: 20, item: { objectId: 12, itemId: POTION, count: 5 } },
      { key: 11, secondsLeft: 1798, price: 12, item: { objectId: 11, itemId: POTION, count: 3 } },
    ])]));
  await expect(shop.locator('.shop-feedback')).toHaveText('Sold 2 items.');
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  await expect(shop.locator('[data-quick-sell-id]')).toHaveCount(0);
  // the Buyback tab: a sale bought back with QUICK_BUYBACK (never SHOP_BUYBACK)
  const tab = shop.locator('[data-shop-tab="buyback"]');
  await tab.click();
  await expect(tab).toHaveAttribute('aria-pressed', 'true');
  const sold = shop.locator('[data-buyback-key]');
  await expect(sold).toHaveCount(2);
  await sold.first().click();
  await expect(shop.locator('.shop-price output')).toHaveText('20');
  if (isMobile) await page.mouse.click(5, 5); // the phone's tapped tooltip goes at the next press
  await shop.getByRole('button', { name: 'Buy', exact: true }).click();
  await expect(box.locator('.hud-message-text')).toHaveText(/^Buy back .+ ×5 for 20 penya\?$/);
  await page.screenshot({ path: info.outputPath(`quick-sell-buyback-${isMobile ? 'phone' : 'desktop'}.png`) });
  await box.locator('[data-button="ok"]').click();
  await expect.poll(() => sentOf(gateway, QUICK_BUYBACK).length).toBe(1);
  const keys = sentOf(gateway, QUICK_BUYBACK).map(({ body }) => { const r = new ArReader(new Uint8Array(body)); r.u32(); r.u32(); return r.u32(); });
  expect(keys).toEqual([12]);
  expect(sentOf(gateway, BUYBACK)).toHaveLength(0);
  // a World refusal: in the chat and in the window's status line
  gateway.pushCache(script.later([serverText("Quick Sell can't be used while trading or at a personal shop.")]));
  await expect(shop.locator('.shop-feedback')).toHaveText("Quick Sell can't be used while trading or at a personal shop.");
  // shut: no CLOSESHOPWND, no Select in the bag
  await shop.locator(':scope > .hud-window-close').click();
  await expect(shop).toBeHidden();
  expect(sentOf(gateway, CLOSE_SHOP)).toHaveLength(0);
  if (await bag.isVisible()) await expect(select).toHaveCount(0);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
