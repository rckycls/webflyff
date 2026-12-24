// Invite Friends (2026-12-25): the Invite Friends window against the pretend world server and a pretend website
// (page.route), on the desktop and the phone: the link, the four share buttons, the counts; a share that opens the
// network's page and claims the weekly reward, whose mail makes the game ask for its item; and the closed look.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID, PostPacket, decodeWorldPacket } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeMailBox } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

const CAPSULE_1H = 20992;

function scriptOf(): WorldScript {
  const own = newVagrantOwn();
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const press = (target: Locator): Promise<void> => (isPhone() ? target.tap() : target.click());

async function website(page: Page, status: Record<string, unknown>): Promise<unknown[]> {
  const claims: unknown[] = [];
  let now = { ...status };
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  // the Vote window stays shut: its 24-hour wait
  await page.route('**/api/vote/status', (route) => route.fulfill({
    json: { state: 'cooldown', token: null, nextAt: '2026-12-26T08:00:00Z', waitSec: 80_000, openedAgoSec: null, verified: false, reason: null, reward: [], cooldownHours: 24, pendingSec: 900 },
  }));
  await page.route('**/api/vipdrops/state', (route) => route.fulfill({ json: { vip: 0, perDay: 3, random: true, nextSec: null, drops: [], pool: [] } }));
  await page.route('**/api/invite/status', (route) => route.fulfill({ json: now }));
  await page.route('**/api/invite/claim', (route) => {
    const body = route.request().postDataJSON() as { kind: string };
    claims.push(body);
    if (body.kind === 'share') now = { ...now, shareClaimed: true };
    return route.fulfill({ json: { ok: true, claimId: 31, repeat: false } });
  });
  // the network's own page is never loaded: an empty page in its place
  await page.context().route(/facebook\.com|x\.com|threads\.net/, (route) => route.fulfill({ contentType: 'text/html', body: '<title>share</title>' }));
  return claims;
}

async function openInvite(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Invite Friends', exact: true }).click();
  const win = page.locator('.hud-invite');
  await expect(win).toBeVisible();
  return win;
}

/** The whole window on the screen, nothing in it written over its edge, and no control over another. */
async function expectWhole(page: Page, win: Locator): Promise<void> {
  const box = (await win.boundingBox())!, viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
  const problems = await win.evaluate((root) => {
    const found: string[] = [];
    const controls = [...root.querySelectorAll<HTMLElement>('[data-control]')].filter((el) => el.offsetParent !== null);
    for (const el of controls) {
      if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1) found.push(`${el.dataset.control} overflows ${el.scrollWidth}x${el.scrollHeight} in ${el.clientWidth}x${el.clientHeight}`);
    }
    const rects = controls.map((el) => ({ id: el.dataset.control, r: el.getBoundingClientRect() }));
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i]!.r, b = rects[j]!.r;
        if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) found.push(`${rects[i]!.id} over ${rects[j]!.id}`);
      }
    }
    return found;
  });
  expect(problems).toEqual([]);
}

const STATUS = {
  on: true, code: 'K7M2QX', shareClaimed: false, welcome: 'open', invited: 4, reached: 2, paidThisWeek: 1, claimable: 1,
  perWeek: 5, level: 100, hasCharacter: true,
};

test('Invite Friends: the link, a share that claims the weekly reward, and its mail into the bag', async ({ page }, info) => {
  const claims = await website(page, STATUS);
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const win = await openInvite(page);
  await expect(win.locator('[data-control="WIDC_LINK"] input')).toHaveValue(/\/\?ref=K7M2QX$/);
  await expect(win.locator('[data-share]')).toHaveCount(4);
  await expect(win.locator('.invite-share-name')).toHaveText(['Facebook', 'X', 'Threads', 'TikTok']);
  await expect(win).toContainText('Friends invited: 4');
  await expect(win).toContainText('Rewards this week: 1 of 5');
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('1-window.png') });

  const popup = page.waitForEvent('popup');
  await press(win.locator('[data-share="facebook"]'));
  // the tab opens empty and is then sent to the network's share page
  await (await popup).waitForURL(/facebook\.com\/sharer\/sharer\.php\?u=/);
  await expect(win.locator('[data-control="WIDC_NOTE"]')).toHaveText('Thanks for sharing! Your APT Capsule (1h) is on its way by mail.');
  await expect(win.locator('[data-control="WIDC_SHARELINE"]')).toHaveText('Claimed - resets Monday');
  expect(claims).toMatchObject([{ kind: 'share', character: SELF_PLAYER.playerId }]);
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('2-shared.png') });

  gateway.pushCache(script.later([writeMailBox(SELF_ID, SELF_PLAYER.playerId, [{
    id: 93, senderId: 0, item: { objectId: 0, itemId: CAPSULE_1H, count: 1 }, gold: 0, age: 1, read: false, title: 'Invite reward #31', text: 'Thank you for sharing.',
  }])]));
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYGETMAILITEM).length).toBeGreaterThan(0);
  expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PostPacket.QUERYGETMAILITEM)[0]!.body))).toEqual({ type: 'queryGetMailItemRequest', mailId: 93 });
});

test('Invite Friends: closed while the feature is off', async ({ page }, info) => {
  await website(page, { on: false });
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const win = await openInvite(page);
  await expect(win.locator('[data-control="WIDC_NOTE"]')).toHaveText('Invite Friends is closed right now.');
  await expect(win.locator('[data-share="facebook"]')).toBeDisabled();
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('3-off.png') });
});
