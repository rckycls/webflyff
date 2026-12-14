// custom (owner 2026-12-12/13): the Christmas exchange against a scripted world server, on the desktop and on the phone: a press
// on Santa asks for his offers, the window shows them whole on the screen, Trade sends the offer, and the new offer comes in.
// Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import { NULL_ID, PacketType, XmasResult, decodeWorldPacket } from '@flyffweb/protocol';
import type { XmasBoard } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeXmasState } from '@flyffweb/testkit';
import {
  MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover, targetsOf,
} from './worldHarness';

test.setTimeout(150_000);

/** MI_MAFL_SANTA (Resource/defineObj.h). */
const santa = { ...julia, index: 236, npc: { ...julia.npc!, characterKey: 'MaFl_XmasSanta' } };
const BOARD: XmasBoard = {
  rerolls: 2, dropsLeft: 12 * 86400 + 4 * 3600, closeLeft: 16 * 86400 + 4 * 3600, kinds: [20316, 20317, 20318], chances: [50, 35, 10, 5],
  offers: [
    { serial: 11, item: 10211, num: 1, tier: 0, price: [5, 15, 0] },
    { serial: 12, item: 21081, num: 1, tier: 1, price: [17, 21, 12] },
    { serial: 13, item: 26341, num: 1, tier: 1, price: [0, 0, 50] },
    { serial: 14, item: 20404, num: 1, tier: 2, price: [60, 0, 40] },
    { serial: 15, item: 21043, num: 1, tier: 3, price: [63, 63, 64] },
  ],
  tasks: [{ quest: 5112, state: 1, count: 12, need: 30 }, { quest: 5113, state: 2, count: 20, need: 20 }],
};

test('Santa: his offers, a trade, the new offer', async ({ page }, info) => {
  const own = newVagrantOwn();
  own.inventory = [{ objectId: 3, itemId: 20316, count: 12 }, { objectId: 4, itemId: 20317, count: 33 }, { objectId: 5, itemId: 20318, count: 60 }];
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddNpc(NPC_ID, santa)],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);

  // one press: no menu, the offers are asked for
  await tapMover(page, NPC_ID);
  if (info.project.use.hasTouch === true && sentOf(gateway, PacketType.XMAS_OPEN).length === 0) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (sentOf(gateway, PacketType.XMAS_OPEN).length === 0) await tapMover(page, NPC_ID);
  }
  await expect.poll(() => sentOf(gateway, PacketType.XMAS_OPEN).length, ON_FRAMES).toBeGreaterThan(0);

  gateway.pushCache(script.later([writeXmasState(SELF_ID, { result: XmasResult.OPEN, item: 0, num: 0, board: BOARD })]));
  const exchange = page.locator('.hud-xmas');
  await expect(exchange).toBeVisible(ON_FRAMES);
  await expect(exchange.locator('.xmas-kind b')).toHaveText(['12', '33', '60']);
  // owner 2026-12-15: a pet is offered as the perfect one, and a cape by the icon drawn from its model
  await expect(exchange.locator('.xmas-offer .xmas-name').nth(4)).toHaveText('Unicorn Corral (S, 1-3-5-7-9)');
  await expect(exchange.locator('.xmas-offer .xmas-reward img').nth(3)).toHaveJSProperty('naturalWidth', 32);
  await page.screenshot({ path: info.outputPath('1-open.png') });
  const box = (await exchange.boundingBox())!, view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 1);
  // nothing runs past its box
  const spilled = await exchange.evaluate((root) => [...root.querySelectorAll<HTMLElement>('.xmas-box, .xmas-offer, [data-control="WIDC_BODY"]')]
    .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.className));
  expect(spilled).toEqual([]);

  // the third offer: 50 Mistletoe
  await exchange.locator('[data-xmas="trade"]').nth(2).click();
  await page.screenshot({ path: info.outputPath('2-confirm.png') });
  const ask = page.locator('.hud-message').filter({ hasText: 'Trade 50 Mistletoe for Flower Hair (M) Gold?' });
  await ask.locator('[data-button="ok"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.XMAS_TRADE).length, ON_FRAMES).toBe(1);
  expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.XMAS_TRADE)[0]!.body))).toEqual({ type: 'xmasTrade', npcId: NPC_ID, serial: 13 });

  const offers = BOARD.offers.map((offer, i) => (i === 2 ? { serial: 16, item: 10212, num: 1, tier: 0, price: [0, 20, 0] } : offer));
  gateway.pushCache(script.later([writeXmasState(SELF_ID, { result: XmasResult.TRADED, item: 26341, num: 1, board: { ...BOARD, offers } })]));
  await expect(exchange.locator('[data-xmas="trade"]').nth(2)).toBeEnabled(ON_FRAMES);
  await page.screenshot({ path: info.outputPath('3-traded.png') });
});
