// custom (owner 2026-12-23): VIP Drops against the pretend world server and a pretend website (page.route), on the desktop
// and the phone: the gift under the Navigator, the window with a VIP's items, a claim whose mail makes the game ask for its
// item; the locked look without VIP; and the GM Panel's tab, an item added and one sent.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID, PostPacket, decodeWorldPacket } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeMailBox } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

const HOUR = 3600;
const ADMIN = 0x50, PLAYER = 0x46;
const PERIN = 26456, SCROLL = 10270, SUIT = 22419;

function scriptOf(authorization = PLAYER): WorldScript {
  const own = newVagrantOwn();
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, authorization, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const press = (target: Locator): Promise<void> => (isPhone() ? target.tap() : target.click());

const DROPS = [
  { id: 7, itemId: SUIT, count: 1, rarity: 3, claimed: false, leftSec: 23 * HOUR + 600 },
  { id: 8, itemId: PERIN, count: 50, rarity: 2, claimed: false, leftSec: 5 * HOUR },
  { id: 5, itemId: SCROLL, count: 5, rarity: 0, claimed: false, leftSec: 6 * 24 * HOUR },
  { id: 3, itemId: 10218, count: 2, rarity: 1, claimed: true, leftSec: 100 },
];

async function website(page: Page, state: Record<string, unknown>): Promise<unknown[]> {
  const claims: unknown[] = [];
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  // the Vote window stays shut: its 24-hour wait
  await page.route('**/api/vote/status', (route) => route.fulfill({
    json: { state: 'cooldown', token: null, nextAt: '2026-12-24T08:00:00Z', waitSec: 80_000, openedAgoSec: null, verified: false, reason: null, reward: [], cooldownHours: 24, pendingSec: 900 },
  }));
  await page.route('**/api/vipdrops/state', (route) => route.fulfill({ json: state }));
  await page.route('**/api/vipdrops/claim', (route) => {
    claims.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, repeat: false } });
  });
  return claims;
}

async function openDrops(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'VIP Drops', exact: true }).click();
  const win = page.locator('.hud-vip-drops');
  await expect(win).toBeVisible();
  return win;
}

/** The whole window on the screen, and nothing in it written over its edge. */
async function expectWhole(page: Page, win: Locator, inside: string): Promise<void> {
  const box = (await win.boundingBox())!, viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
  const wide = await win.evaluate((root, selector) => [...root.querySelectorAll<HTMLElement>(selector)]
    .filter((el) => el.offsetParent !== null && el.scrollWidth > el.clientWidth + 1 && !['B', 'SPAN', 'SELECT', 'INPUT'].includes(el.tagName))
    .map((el) => `${el.className} ${el.scrollWidth}/${el.clientWidth}`), inside);
  expect(wide).toEqual([]);
}

test('VIP Drops: the gift, the items, and a claim whose mail goes into the bag', async ({ page }, info) => {
  const claims = await website(page, { vip: 2, perDay: 3, random: true, nextSec: 3 * HOUR, drops: DROPS, pool: [] });
  // a quiz too: its badge has the gift's place under the Navigator
  const now = Date.now();
  await page.route('**/api/quiz/public', (route) => route.fulfill({ json: {
    serverNow: now, enabled: true, schedule: [{ time: '15:00', label: 'Afternoon' }], announcements: [],
    event: { id: 5, status: 'open', label: 'Afternoon', announceAt: now - 60_000, startAt: now + 812_000, quizStartsAt: null, registered: 4, humanWinners: null, endedAt: null },
  } }));
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const gift = page.locator('.hud-drops-icon');
  await expect(gift).toBeVisible({ timeout: 20_000 });
  await expect(gift).toHaveAttribute('aria-label', 'VIP Drops: 3 to claim');
  await expect(page.locator('.hud-quiz-icon')).toBeVisible();
  await expect(async () => {
    const at = (await gift.boundingBox())!;
    for (const name of ['.hud-quiz-icon', '.hud-auto-button']) {
      const other = (await page.locator(name).boundingBox())!;
      expect(at.x + at.width <= other.x || other.x + other.width <= at.x || at.y + at.height <= other.y || other.y + other.height <= at.y, `the gift over ${name}`).toBe(true);
    }
  }).toPass({ timeout: 5_000 });
  await page.screenshot({ path: info.outputPath('1-gift.png') });
  await press(gift);
  const win = page.locator('.hud-vip-drops');
  await expect(win).toBeVisible();
  await expect(win.locator('.drops-card')).toHaveCount(4);
  await expect(win.locator('.drops-next')).toHaveText(/^Next drop in [23]h/);
  await expectWhole(page, win, '.drops-foot, .drops-foot *, .drops-grid, .drops-grid *');
  await page.screenshot({ path: info.outputPath('2-window.png') });
  await press(win.locator('[data-drops="claim-7"]'));
  await expect(win.locator('.drops-message')).toHaveText('Claimed. It comes into your bag in a moment.');
  await expect(gift).toHaveAttribute('aria-label', 'VIP Drops: 2 to claim');
  expect(claims).toMatchObject([{ drop: 7, character: SELF_PLAYER.playerId }]);
  await expectWhole(page, win, '.drops-foot, .drops-foot *, .drops-grid, .drops-grid *');
  await page.screenshot({ path: info.outputPath('3-claimed.png') });
  gateway.pushCache(script.later([writeMailBox(SELF_ID, SELF_PLAYER.playerId, [{
    id: 91, senderId: 0, item: { objectId: 0, itemId: SUIT, count: 1 }, gold: 0, age: 1, read: false, title: 'VIP drop #7', text: 'Your VIP Drop.',
  }])]));
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYGETMAILITEM).length).toBeGreaterThan(0);
  expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PostPacket.QUERYGETMAILITEM)[0]!.body))).toEqual({ type: 'queryGetMailItemRequest', mailId: 91 });
});

test('VIP Drops: without VIP the random list is there, locked', async ({ page }, info) => {
  await website(page, {
    vip: 0, perDay: 3, random: true, nextSec: null, drops: [],
    pool: [{ itemId: SUIT, count: 1, rarity: 3 }, { itemId: PERIN, count: 50, rarity: 2 }, { itemId: SCROLL, count: 5, rarity: 1 }, { itemId: 10218, count: 2, rarity: 1 }],
  });
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const win = await openDrops(page);
  await expect(win.locator('.drops-card[data-state="locked"]')).toHaveCount(4);
  await expect(win.locator('[data-drops^="claim"]')).toHaveCount(0);
  await expect(win.locator('[data-drops="see-vip"]')).toBeVisible();
  await expectWhole(page, win, '.drops-foot, .drops-foot *, .drops-grid, .drops-grid *');
  await page.screenshot({ path: info.outputPath('4-locked.png') });
  await expect(page.locator('.hud-drops-icon')).toBeHidden();
});

test('VIP Drops: the GM Panel adds an item to the random list and sends one', async ({ page }, info) => {
  await website(page, { vip: 0, perDay: 3, random: true, nextSec: null, drops: [], pool: [] });
  const ops: Array<Record<string, unknown>> = [];
  const pool = [{ itemId: SUIT, count: 1, rarity: 3 }, { itemId: SCROLL, count: 5, rarity: 1 }];
  await page.route('**/api/vipdrops/gm', (route) => {
    const op = route.request().postDataJSON() as Record<string, unknown>;
    ops.push(op);
    if (op.op === 'add') pool.unshift({ itemId: Number(op.itemId), count: Number(op.count), rarity: Number(op.rarity) });
    const sends = op.op === 'send' ? [{ target: 0, name: null, itemId: op.itemId, count: op.count, sentTo: 12, claimed: 0, at: '' }] : [];
    return route.fulfill({ json: { perDay: 3, vips: [6, 3, 2, 1], pool, sends, ...(op.op === 'send' ? { sentTo: 12 } : {}) } });
  });
  await playGateway(page, scriptOf(ADMIN));
  await enterFlaris(page);
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'GM Panel' }).click();
  const panel = page.locator('.hud-gm-panel');
  const gm = (name: string): Locator => panel.locator(`[data-gm="${name}"]`);
  await press(gm('tab-drops'));
  await expect(gm(`drop-pool-${SUIT}`)).toBeVisible();
  await gm('drop-search').fill('perin');
  await press(gm(`drop-item-${PERIN}`));
  await gm('drop-count').fill('50');
  await gm('drop-rarity').selectOption('2');
  await expectWhole(page, panel, '.gm-page, .gm-page *');
  await page.screenshot({ path: info.outputPath('5-gm-tab.png') });
  await press(gm('drop-add'));
  await expect(panel.locator('.gm-status')).toHaveText('Perin is on the random list.');
  await gm('drop-target').selectOption('9');
  await expect(gm('drop-player')).toBeVisible();
  await expectWhole(page, panel, '.gm-page, .gm-page *');
  await page.screenshot({ path: info.outputPath('6-gm-player.png') });
  await gm('drop-target').selectOption('0');
  await press(gm('drop-send'));
  const box = page.locator('.hud-message:not([hidden])');
  await expect(box).toContainText('Send 50 x Perin to all VIPs (12)?');
  expect(ops.some((op) => op.op === 'send')).toBe(false); // not before the yes
  await press(box.getByRole('button').first());
  await expect(panel.locator('.gm-status')).toHaveText('Sent to 12 VIPs.');
  expect(ops.at(-1)).toMatchObject({ op: 'send', target: 0, itemId: PERIN, count: 50, character: SELF_PLAYER.playerId });
  await page.screenshot({ path: info.outputPath('7-gm-sent.png') });
});
