// custom (owner 2026-12-19): case opening against a scripted world server, on the desktop and on the phone: Start -> Events
// -> Cases, the starter case whole on the screen, Open, the reel stopping on the prize, and the chat line after it. Each
// step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import { CaseResult, NULL_ID, PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { CaseDetail, CasePrize } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeCaseList, writeCaseState } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

const PERIN = 26456;
const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** Resource/Cases.txt's starter case, by item id. */
const TIERS = [
  [...range(10207, 10218), 26477, 20169, 26539, 26540, 26537, 26538, 10428, 10463, 30057, 26529, 26530, 26681, 26682],
  [10426, 10431, 10432, 26204, 26218, 20037, 20039, 21034],
  range(26341, 26400),
  range(20400, 20408),
  range(20330, 20343),
];
const STARTER: CaseDetail = {
  id: 'starter', name: 'Starter Case', picture: 20283, price: 1, weights: [6000, 2500, 1000, 400, 100],
  prizes: TIERS.flatMap((items, tier) => items.map((item): CasePrize => ({ item, num: 1, tier }))),
};
const WON: CasePrize = { item: 20334, num: 1, tier: 4 };

test('Cases: the starter case, an open, the reel and the prize', async ({ page }, info) => {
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

  const summary = { id: 'starter', name: 'Starter Case', picture: 20283, price: 1 };
  gateway.pushCache(script.later([writeCaseList(SELF_ID, [summary, { id: 'two', name: 'Mount Case', picture: 20334, price: 3 }])]));
  await expect.poll(() => sentOf(gateway, PacketType.CASE_VIEW).length, ON_FRAMES).toBe(1);
  gateway.pushCache(script.later([writeCaseState(SELF_ID, { type: 'caseState', result: CaseResult.VIEW, id: 'starter', detail: STARTER, won: null })]));

  const cases = page.locator('.hud-cases');
  await expect(cases.locator('.cases-prize')).toHaveCount(STARTER.prizes.length, ON_FRAMES);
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
  expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.CASE_OPEN)[0]!.body))).toEqual({ type: 'caseOpen', id: 'starter', price: 1 });

  const after: CaseDetail = { ...STARTER, weights: [6000, 2500, 1200, 500, 0] };
  gateway.pushCache(script.later([writeCaseState(SELF_ID, { type: 'caseState', result: CaseResult.OPENED, id: 'starter', detail: after, won: WON })]));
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
  await expect(cases.locator('.cases-odds [data-tier="4"]')).toHaveText('Legendary 0%');
  await expect(cases.locator('[data-cases="open"]')).toBeEnabled();
  await page.screenshot({ path: info.outputPath('4-won.png') });

  // "Skip animation": the next open shows its prize at once
  const tick = cases.getByRole('checkbox', { name: 'Skip animation' });
  await tick.click();
  await expect(tick).toHaveAttribute('aria-checked', 'true');
  await page.waitForTimeout(1100);
  await cases.locator('[data-cases="open"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.CASE_OPEN).length, ON_FRAMES).toBe(2);
  gateway.pushCache(script.later([writeCaseState(SELF_ID, { type: 'caseState', result: CaseResult.OPENED, id: 'starter', detail: after, won: { item: 26341, num: 1, tier: 2 } })]));
  await expect(cases.locator('.cases-stage')).toHaveAttribute('data-tier', '2', ON_FRAMES);
  await expect(cases.locator('.cases-reel')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('5-skipped.png') });
});
