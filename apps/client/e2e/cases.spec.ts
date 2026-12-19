// custom (owner 2026-12-19): case opening against a scripted world server, on the desktop and on the phone: Start -> Events
// -> Cases, the Black Case whole on the screen, Open, the reel stopping on the prize, and the chat line after it. Each
// step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import { ArWriter, CaseResult, NULL_ID, PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { CaseDetail, CasePrize } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeCaseList, writeCaseState } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

const PERIN = 26456;
/** Resource/Cases.txt's Black Case: [item, count, upgrade from, to], a row a tier. */
const TIERS: number[][][] = [
  [[26538,2], [26540,2], [10213,2], [10207,10], [10208,10], [10209,10], [10210,10], [10270,10], [26666,10], [26668,10], [26667,10], [2029,5], [26461,10], [26463,10]], // Common
  [[20212,1,6,12], [20213,1,6,12], [20214,1,6,12], [20216,1,6,12], [20221,1,6,12], [20222,1,6,12], [20220,1,6,12], [20218,1,6,12], [20219,1,6,12], [2029,5], [10432,50], [10431,5], [20781,2], [20782,2], [21030,5], [21031,5], [20800,1]], // Uncommon
  [[20889,1], [20894,1], [20983,1], [20988,1], [20973,1], [20978,1], [20963,1], [20968,1], [20953,1], [20958,1], [20943,1], [20948,1], [20933,1], [20938,1], [20923,1], [20928,1], [20913,1], [20918,1], [20903,1], [20908,1]], // Rare
  [[20780,1], [20764,1], [20763,1], [20762,1], [20761,1], [20896,1], [20897,1], [20898,1], [26910,1], [20989,1], [20990,1], [20991,1]], // Mythical
  [[20765,1], [20766,1], [20767,1], [20768,1], [20769,1], [20770,1], [20771,1], [20772,1], [20773,1], [20774,1]], // Legendary
];
const BLACK: CaseDetail = {
  id: 'black', name: 'Black Case', picture: 20766, price: 1, weights: [6000, 2500, 1000, 400, 100],
  prizes: TIERS.flatMap((items, tier) => items.map(([item, num, up, upMax]): CasePrize => ({ item: item!, num: num!, tier, ...(up ? { up, upMax } : {}) }))),
};
/** Black Sword, the Legendary it wins; a +9 Defender's Ring the second open wins. */
const WON: CasePrize = { item: 20766, num: 1, tier: 4 };
const RING: CasePrize = { item: 20212, num: 1, tier: 1, up: 9 };

test('Cases: the Black Case, an open, the reel and the prize', async ({ page }, info) => {
  const own = newVagrantOwn();
  own.inventory = [{ objectId: 3, itemId: PERIN, count: 5 }];
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Cases', exact: true }).click();
  await expect.poll(() => sentOf(gateway, PacketType.CASE_LIST).length, ON_FRAMES).toBe(1);

  const summary = { id: 'black', name: 'Black Case', picture: 20766, price: 1 };
  gateway.pushCache(script.later([writeCaseList(SELF_ID, [summary, { id: 'two', name: 'Mount Case', picture: 20334, price: 3 }])]));
  await expect.poll(() => sentOf(gateway, PacketType.CASE_VIEW).length, ON_FRAMES).toBe(1);
  gateway.pushCache(script.later([writeCaseState(SELF_ID, { type: 'caseState', result: CaseResult.VIEW, id: 'black', detail: BLACK, won: null })]));

  const cases = page.locator('.hud-cases');
  await expect(cases.locator('.cases-prize')).toHaveCount(BLACK.prizes.length, ON_FRAMES);
  await expect(cases.locator('.cases-odds [data-tier]')).toHaveText(['Common 60%', 'Uncommon 25%', 'Rare 10%', 'Mythical 4%', 'Legendary 1%']);
  await expect(cases.locator('.cases-held')).toHaveText('Perins: 5');
  await expect(cases.locator('.cases-prize img').last()).toHaveJSProperty('complete', true);
  await page.screenshot({ path: info.outputPath('1-case.png') });

  const box = (await cases.boundingBox())!, view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 1);
  // nothing runs past its box but the prizes, which scroll
  const spilled = await cases.evaluate((root) => [...root.querySelectorAll<HTMLElement>('.cases-odds, .cases-bottom, .cases-stage, [data-control="WIDC_BODY"]')]
    .filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.className));
  expect(spilled).toEqual([]);

  await cases.locator('[data-cases="open"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.CASE_OPEN).length, ON_FRAMES).toBe(1);
  expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.CASE_OPEN)[0]!.body))).toEqual({ type: 'caseOpen', id: 'black', price: 1 });

  const after: CaseDetail = { ...BLACK, weights: [5650, 2500, 1200, 500, 150] };
  gateway.pushCache(script.later([writeCaseState(SELF_ID, { type: 'caseState', result: CaseResult.OPENED, id: 'black', detail: after, won: WON })]));
  await expect(cases.locator('.cases-reel')).toBeVisible(ON_FRAMES);
  // the strip is aimed so that the 35th cell, the prize, stops under the marker
  const miss = await cases.locator('.cases-reel').evaluate((reel) => {
    const track = reel.querySelector<HTMLElement>('.cases-track')!, cell = track.children[34] as HTMLElement;
    const moved = Number(/translateX\((-?[\d.]+)px\)/.exec(track.style.transform)![1]);
    return cell.offsetLeft + cell.offsetWidth / 2 + moved - reel.clientWidth / 2;
  });
  expect(Math.abs(miss)).toBeLessThanOrEqual(2);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: info.outputPath('2-spinning.png') });
  await page.waitForTimeout(3300);
  await page.screenshot({ path: info.outputPath('3-stopping.png') });

  await expect(cases.locator('.cases-reel')).toHaveCount(0, ON_FRAMES);
  await expect(page.getByText('You got').first()).toBeVisible(ON_FRAMES);
  await expect(cases.locator('.cases-odds [data-tier="4"]')).toHaveText('Legendary 1.5%');
  await expect(cases.locator('[data-cases="open"]')).toBeEnabled();
  // the winner's own message of a Legendary: highlighted on the screen and in the chat
  await expect(page.locator('.hud-messages [data-tone="legendary"]')).toHaveText('You got Black Sword (Legendary).', ON_FRAMES);
  await expect(page.locator('.neuz-chat-line[data-tone="legendary"], .chat-transcript [data-tone="legendary"]').first()).toContainText('You got Black Sword');
  await page.screenshot({ path: info.outputPath('4-won.png') });

  // "Skip animation": the next open shows its prize at once
  const tick = cases.getByRole('checkbox', { name: 'Skip animation' });
  await tick.click();
  await expect(tick).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(1100);
  await cases.locator('[data-cases="open"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.CASE_OPEN).length, ON_FRAMES).toBe(2);
  gateway.pushCache(script.later([writeCaseState(SELF_ID, { type: 'caseState', result: CaseResult.OPENED, id: 'black', detail: after, won: RING })]));
  await expect(cases.locator('.cases-stage')).toHaveAttribute('data-tier', '1', ON_FRAMES);
  await expect(cases.locator('.cases-stage')).toHaveText("Defender's Ring +9");
  await expect(cases.locator('.cases-reel')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('5-skipped.png') });

  // Mythical and Legendary wins told to everyone: a highlighted line in the chat and the box in the middle, one at a time
  const tell = (text: string) => gateway.pushCache(new ArWriter().u32(PacketType.SYSTEM).string(text).toBytes());
  tell('!CSE|legendary|Ann|20766|1|0|Black Case');
  tell('!CSE|mythical|Bo|20761|1|0|Black Case');
  const banner = page.locator('.hud-clear-banner');
  // the box is under the windows: close this one to see it
  await page.keyboard.press('Escape');
  await expect(cases).toBeHidden(ON_FRAMES);
  await expect(banner).toHaveAttribute('data-grade', 'legendary', ON_FRAMES);
  await expect(banner).toContainText('Ann won LEGENDARY Black Sword from the Black Case');
  await expect(page.locator('[data-tone="mythical"]').first()).toContainText('Bo won Infinity Gauntlet from the Black Case', ON_FRAMES);
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath('6-legendary.png') });
  await expect(banner).toHaveAttribute('data-grade', 'mythical', { timeout: 15_000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath('7-mythical.png') });
});
