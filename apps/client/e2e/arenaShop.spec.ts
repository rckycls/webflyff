// custom (owner 2026-12-23): the Arena 6v6 window with its ladder: the rank's tier on the Ranked tab (the Match tab until 2026-12-26), the Arena Points and the
// offers on the Shop tab, an offer's tooltip, and Buy, which asks first. The Start menu has no Arena entry for now, so the
// window opens from a shortcut on the task bar. Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PacketType, ShortcutKind, decodeWorldPacket } from '@flyffweb/protocol';
import type { ArenaLadder } from '@flyffweb/protocol';
import { createWorldScript, writeAddSelf, writeArenaLadder, writeArenaQueue, writeTaskBar } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

/** AppId.ARENA_6V6 (src/world/hud/applets.ts, which a test cannot load: its pictures). */
const ARENA_APPLET = 9026;
const OBSIDIAN = 26970, DIAMOND = 2029, CAPSULE = 20992;
const LADDER: ArenaLadder = {
  news: 'now', gain: { match: 0, firstWin: 0, tier: 0 }, item: 0, open: true, points: 470, weekPoints: 480, weekCap: 1500,
  weekMatches: 7, bonusMatches: 10, tierBonus: 60, firstWin: 80,
  offers: [
    { item: OBSIDIAN, num: 1, price: 150, limit: 1, bought: 0 }, { item: DIAMOND, num: 3, price: 100, limit: 1, bought: 1 },
    { item: CAPSULE, num: 1, price: 100, limit: 2, bought: 0 },
  ],
};

/** What of the window sticks out of the screen, is cut, or lies over its neighbour ([]: all in order). */
const untidy = (page: Page): Promise<string[]> => page.evaluate(() => {
  const win = document.querySelector('.hud-arena-window')!;
  const w = win.getBoundingClientRect(), wrong: string[] = [];
  if (w.x < 0 || w.y < 0 || w.right > innerWidth || w.bottom > innerHeight) wrong.push(`off the screen: ${w.x},${w.y} ${w.right},${w.bottom}`);
  const seen = [...win.querySelectorAll<HTMLElement>('.arena-page:not([hidden]) :is(.hud-res-text-body, .hud-arena-shop > p, .arena-offer > *, .hud-word-button), .arena-tabs')]
    .filter((e) => e.offsetWidth > 0);
  for (const e of seen) {
    const q = e.getBoundingClientRect();
    const name = `${e.className} "${(e.textContent ?? '').slice(0, 24)}"`;
    if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0 || e.scrollHeight > e.clientHeight + 1 && e.clientHeight > 0) wrong.push(`cut: ${name}`);
    if (q.right > w.right || q.bottom > w.bottom) wrong.push(`out of the window: ${name}`);
    for (const other of seen) {
      if (other === e || other.contains(e) || e.contains(other)) continue;
      const p = other.getBoundingClientRect();
      if (Math.min(p.right, q.right) - Math.max(p.x, q.x) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.y, q.y) > 1) wrong.push(`over: ${name} / ${other.className}`);
    }
  }
  return wrong;
});

const SIZES = [
  { name: 'desktop', phone: false, size: { width: 1440, height: 900 } },
  { name: 'phone', phone: true, size: null },
  { name: 'small phone', phone: true, size: { width: 667, height: 375 } },
];

for (const { name, phone, size } of SIZES) {
  test(`the Arena window's tier and its shop, ${name}`, async ({ page }, info) => {
    test.skip((info.project.use.hasTouch === true) !== phone, 'the other device');
    if (size !== null) await page.setViewportSize(size);
    const press = (target: Locator) => (phone ? target.tap() : target.click());
    const script = createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
      others: [writeTaskBar(SELF_ID, {
        applets: [], queue: [], actionPoint: 0,
        items: [{ bar: 0, slot: 0, shortcut: { kind: ShortcutKind.APPLET, id: ARENA_APPLET, type: 0, index: 0, userId: 0, data: 0, text: '' } }],
      })],
    });
    const gateway = await playGateway(page, script);
    await enterFlaris(page);
    const push = (...messages: Parameters<typeof script.later>[0]) => gateway.pushCache(script.later(messages));
    const shot = (step: string) => page.screenshot({ path: info.outputPath(`${name}-${step}.png`) });
    const win = page.locator('.hud-arena-window');

    // the Ranked tab: the tier by the rank
    await page.keyboard.press('F1');
    await expect(win).toBeVisible(ON_FRAMES);
    await expect.poll(() => sentOf(gateway, PacketType.ARENA_RANK).length, ON_FRAMES).toBe(1);
    push(writeArenaQueue(SELF_ID, { state: 'out', seconds: 0, rank: 420, wins: 31, losses: 24 }), writeArenaLadder(SELF_ID, LADDER));
    await expect(win).toContainText('Silver · rank 420 (280 to Gold)', ON_FRAMES);
    await shot('1-match');
    expect.soft(await untidy(page)).toEqual([]);

    // the Shop tab (the last of four since 2026-12-26): what is bought out or too dear has no Buy
    await press(win.locator('.hud-tab-title[data-tab="3"]'));
    await expect(win.locator('.arena-points')).toHaveText('470 Arena Points');
    await expect(win.locator('.arena-offer img')).toHaveCount(3);
    await expect.poll(() => win.locator('.arena-offer img').evaluateAll((all) => all.every((i) => (i as HTMLImageElement).naturalWidth > 0)), ON_FRAMES).toBe(true);
    const buy = (item: number) => win.locator(`.arena-offer[data-item="${item}"] [data-arena="buy"]`);
    await expect(buy(DIAMOND)).toBeDisabled();
    await expect(buy(OBSIDIAN)).toBeEnabled();
    await shot('2-shop');
    expect.soft(await untidy(page)).toEqual([]);

    // the item as it comes: soul-linked (owner 2026-12-25: and no word of gear, no stone soul-links gear)
    const picture = win.locator(`.arena-offer[data-item="${OBSIDIAN}"] .arena-offer-icon`);
    if (phone) await picture.tap();
    else await picture.hover();
    const tip = page.locator('.hud-item-tooltip-text').filter({ hasText: 'Obsidian Stone' });
    await expect(tip).toBeVisible(ON_FRAMES);
    await expect(tip).not.toContainText('Gear you use');
    await shot('3-item');
    if (phone) await win.locator('.arena-points').tap();
    else await win.locator('.arena-points').hover();
    await expect(tip).toBeHidden(ON_FRAMES);

    // Buy asks, and Buy again sends the item and the price shown
    await press(buy(OBSIDIAN));
    const prompt = page.locator('.hud-arena-prompt');
    await expect(prompt).toContainText('Buy Obsidian Stone for 150 Arena Points?');
    await shot('4-ask');
    await press(prompt.locator('[data-arena="yes"]'));
    await expect(prompt).toBeHidden();
    await expect.poll(() => sentOf(gateway, PacketType.ARENA_BUY).length, ON_FRAMES).toBe(1);
    expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.ARENA_BUY)[0]!.body))).toEqual({ type: 'arenaBuy', item: OBSIDIAN, price: 150 });
    push(writeArenaLadder(SELF_ID, { ...LADDER, news: 'bought', item: OBSIDIAN, points: 320, offers: LADDER.offers.map((o) => (o.item === OBSIDIAN ? { ...o, bought: 1 } : o)) }));
    await expect(win.locator('.arena-points')).toHaveText('320 Arena Points', ON_FRAMES);
    await expect(buy(OBSIDIAN)).toBeDisabled();
    await shot('5-bought');
  });
}
