// custom (owner 2026-11-29, "a button in inventory when shop is open. The button is select then a bulk sell should happen
// when sell button in shop is clicked with all the selected items in inventory"): the NPC shop's bulk sale, on the desktop
// and the landscape phone. The bag's Select (left of the penya) ticks items; the shop's price box shows their total; Sell
// asks once (CWndMessageBox) and sends one PACKETTYPE_SELLITEM per ticked stack, whole, a little apart. The server's
// answers take the stacks away; the shop says how many sold and Select goes off.
import { expect, test } from '@playwright/test';
import type { Locator } from '@playwright/test';
import { ArReader, ArWriter, NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf, writeSetPointParam } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { MADRIGAL, NPC_ID, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, julia, playGateway, self, sentOf, tapMover } from './worldHarness';

test.setTimeout(120_000);

const POTION = 2800;
const DST_GOLD = 10000;
const SELL = 0xff00b4;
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
/** UPDATE_ITEM (0x18): the inventory's item `id`, UI_NUM, its count now (0: gone). */
const updateCount = (id: number, count: number): ScriptMessage => message(SELF_ID, 0x18, new ArWriter().u8(0).u8(id).u8(8).u32(count).u32(0));

/** Neither box covers the other. */
async function beside(a: Locator, b: Locator): Promise<void> {
  const r = (await a.boundingBox())!, s = (await b.boundingBox())!;
  expect(r.x + r.width <= s.x + 0.5 || s.x + s.width <= r.x + 0.5 || r.y + r.height <= s.y + 0.5 || s.y + s.height <= r.y + 0.5).toBe(true);
}

test('the NPC shop\'s bulk sale: Select in the bag, ticks, one box, one sale per stack', async ({ page, isMobile }, info) => {
  const own = newVagrantOwn();
  own.inventory = [{ objectId: 6, itemId: POTION, count: 3 }, { objectId: 7, itemId: POTION, count: 5 }, { objectId: 8, itemId: POTION, count: 2 }];
  const vendor = { ...julia, pos: [6965, groundAt(6965, 3324), 3324] as [number, number, number], npc: { ...julia.npc!, characterKey: 'MaFl_Luda' } };
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddMonster(NPC_ID, vendor)],
  });
  const gateway = await playGateway(page, script); await enterFlaris(page);
  await page.evaluate(() => window.__client!.pause());
  gateway.pushCache(script.later([writeSetPointParam(SELF_ID, DST_GOLD, 1000)]));
  const shop = page.locator('.hud-shop'), bag = page.locator('.hud-inventory');
  await tapMover(page, NPC_ID);
  await page.locator('.hud-mover-menu [data-menu-entry="2"]').click();
  await expect.poll(() => sentOf(gateway, 0xff00b1).length).toBe(1);
  gateway.pushCache(script.later([message(NPC_ID, 0x14, stock())]));
  await expect(shop.locator('[data-stock-id="1"]')).toBeVisible();
  await expect(bag).toBeVisible();
  const select = bag.locator('[data-bag-tool="select"]');
  await expect(select).toBeVisible();
  await expect(select).toHaveText('Select');
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  // left of the penya, on the bag's bottom row, inside the bag
  const money = bag.locator('.inventory-money');
  await beside(select, money);
  const s = (await select.boundingBox())!, m = (await money.boundingBox())!, b = (await bag.boundingBox())!;
  expect(s.x).toBeLessThan(m.x); expect(s.x).toBeGreaterThanOrEqual(b.x); expect(s.y + s.height).toBeLessThanOrEqual(b.y + b.height);
  expect(Math.abs((s.y + s.height / 2) - (m.y + m.height / 2))).toBeLessThan(6 * (isMobile ? 2 : 1));
  // Select on: the cells tick; the price box shows their total
  await select.click();
  await expect(select).toHaveAttribute('aria-pressed', 'true');
  const cell = (slot: number): Locator => bag.locator(`[data-bag-slot="${slot}"]`);
  await cell(6).click(); await cell(7).click();
  await expect(cell(6)).toHaveClass(/is-ticked/); await expect(cell(7)).toHaveClass(/is-ticked/);
  await expect(cell(8)).not.toHaveClass(/is-ticked/);
  await expect(cell(6).locator('.inventory-tick')).toBeVisible();
  await expect(shop.locator('[data-shop-price="caption"]')).toHaveText('Total (2)');
  const total = await shop.locator('.shop-price output').textContent();
  expect(Number(total!.replace(/,/g, ''))).toBeGreaterThan(0);
  await page.screenshot({ path: info.outputPath(`bulk-sell-ticked-${isMobile ? 'phone' : 'desktop'}.png`) });
  // a second tap unticks, a third ticks again
  await cell(8).click(); await expect(cell(8)).toHaveClass(/is-ticked/);
  await cell(8).click(); await expect(cell(8)).not.toHaveClass(/is-ticked/);
  // Sell: one box, OK; nothing sent before it
  await shop.getByRole('button', { name: 'Sell', exact: true }).click();
  const box = page.locator('.hud-message:visible');
  await expect(box.locator('.hud-message-text')).toHaveText(`Sell 2 items for about ${total} penya?`);
  await page.screenshot({ path: info.outputPath(`bulk-sell-confirm-${isMobile ? 'phone' : 'desktop'}.png`) });
  expect(sentOf(gateway, SELL)).toHaveLength(0);
  await box.locator('[data-button="ok"]').click();
  // one sale per stack, whole, in the bag's order
  await expect.poll(() => sentOf(gateway, SELL).length).toBe(2);
  const sales = sentOf(gateway, SELL).map(({ body }) => { const r = new ArReader(new Uint8Array(body)); r.u32(); r.u32(); return [r.u8(), r.i16()]; });
  expect(sales).toEqual([[6, 3], [7, 5]]);
  // the server's answers: the stacks gone, the penya up
  gateway.pushCache(script.later([updateCount(6, 0), updateCount(7, 0), writeSetPointParam(SELF_ID, DST_GOLD, 1000 + Number(total!.replace(/,/g, '')))]));
  await expect(shop.locator('.shop-feedback')).toHaveText('Sold 2 items.');
  await expect(select).toHaveAttribute('aria-pressed', 'false');
  await expect(bag.locator('.is-ticked')).toHaveCount(0);
  await expect(shop.locator('[data-shop-price="caption"]')).toHaveText('Item Price');
  // Select off: a tap picks one item for the single sale again
  await cell(8).click();
  await shop.getByRole('button', { name: 'Sell', exact: true }).click();
  await expect.poll(() => sentOf(gateway, SELL).length).toBe(3);
  // the shop shut: no Select in the bag
  await shop.locator(':scope > .hud-window-close').click();
  await expect(shop).toBeHidden();
  if (await bag.isVisible()) await expect(select).toHaveCount(0);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
