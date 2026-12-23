// custom (owner 2026-11-26, GTOP100 daily vote; docs/2026-11-26-gtop-vote.md): the Vote window against the pretend world
// server and a pretend vote service (page.route), and a pretend GTOP100 (no request leaves the PC): by itself at the log-in
// while no vote was made yet (never during the 24-hour wait), and from the Start menu's Events folder, whole on the screen above the task bar; Vote Now opens GTOP100's listing with the vote's token in one
// tab of its own, however often it is pressed, and tells the service; the confirmed vote's Claim Reward sends the playing
// character, shows the next reward's wait, and the reward's mail (`Vote reward #5`) makes the game ask for its item. A
// blocked tab shows a link; the service being off, or not answering, is never a success.

import { expect, test } from '@playwright/test';
import type { Locator, Page, Route } from '@playwright/test';
import { NULL_ID, PostPacket, decodeWorldPacket } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeMailBox } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const LISTING = 'https://gtop100.com/Flyff/server-107338';
const TOKEN = 'K7Q2M9X4ZP3W8R5T';
// 2026-11-27: with the two 2-hour scrolls (items/voteScrolls.ts); 2026-12-22: and the 1-hour Auto Play capsule
const REWARD = [
  { itemId: 10270, count: 1 }, { itemId: 10218, count: 1 }, { itemId: 10207, count: 1 }, { itemId: 10208, count: 1 },
  { itemId: 20281, count: 1 }, { itemId: 20282, count: 1 }, { itemId: 20992, count: 1 },
];
const status = (over: Record<string, unknown> = {}) => ({
  state: 'vote', token: TOKEN, nextAt: null, waitSec: 0, openedAgoSec: null, verified: false, reason: null, reward: REWARD, cooldownHours: 24, pendingSec: 900, ...over,
});

function scriptOf(): WorldScript {
  const own = newVagrantOwn();
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function press(target: Locator): Promise<void> {
  if (isPhone()) await target.tap();
  else await target.click();
}

/** A pretend GTOP100 for the whole browser: nothing goes to the real site. */
async function fakeGtop100(page: Page): Promise<string[]> {
  const asked: string[] = [];
  await page.context().route('https://gtop100.com/**', (route: Route) => {
    asked.push(route.request().url());
    return route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>GTOP100 (pretend)</title><p>Vote for OldSkool</p>' });
  });
  return asked;
}

async function openVote(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Vote', exact: true }).click();
  const win = page.locator('.hud-vote');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Vote for OldSkool');
  return win;
}

/** The window the log-in opened by itself (owner 2026-11-26: "Vote should pop up on login if not voted yet"). */
async function popped(page: Page): Promise<Locator> {
  const win = page.locator('.hud-vote');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Vote for OldSkool');
  return win;
}

async function expectWhole(page: Page, win: Locator): Promise<void> {
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  const bar = await page.locator('.hud-taskbar-strip').boundingBox();
  if (bar !== null) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5);
  // nothing inside runs out of the window: the buttons and the lines fit their boxes
  // (the frame's own close button is the V15 sprite every window has: left out)
  const overflow = await win.evaluate((element) => [...element.querySelectorAll<HTMLElement>('[data-control], [data-control] button')]
    .filter((e) => !e.hidden && e.offsetParent !== null && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'hidden')
    .map((e) => `${e.tagName.toLowerCase()}.${e.className}[${e.dataset.control ?? ''}] "${e.textContent ?? ''}" ${e.scrollWidth}/${e.clientWidth}`));
  expect(overflow).toEqual([]);
  // and no line is cut or runs down into the next part (2026-11-26: the bound line once wrapped over the state)
  const cut = await win.evaluate((element) => ['WIDC_HEAD', 'WIDC_INTRO', 'WIDC_BOUND', 'WIDC_STATE', 'WIDC_MESSAGE', 'WIDC_FOOT']
    .map((id) => element.querySelector<HTMLElement>(`[data-control="${id}"]`)!)
    .filter((e) => !e.hidden && (e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1))
    .map((e) => `${e.dataset.control} ${e.scrollWidth}x${e.scrollHeight} in ${e.clientWidth}x${e.clientHeight}`));
  expect(cut).toEqual([]);
  // 2026-11-27: the six reward names are whole (a long one in two lines beside its icon), the rows inside their box
  const gifts = await win.evaluate((element) => {
    const box = element.querySelector<HTMLElement>('[data-control="WIDC_REWARD"]')!.getBoundingClientRect();
    return [...element.querySelectorAll<HTMLElement>('.vote-gift')].map((row) => {
      const name = row.querySelector<HTMLElement>('.vote-gift-name')!;
      const r = row.getBoundingClientRect();
      const inside = r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5 && r.left >= box.left - 0.5 && r.right <= box.right + 0.5;
      return name.scrollHeight > name.clientHeight + 1 || name.scrollWidth > name.clientWidth + 1 || !inside ? `${name.textContent} ${name.scrollWidth}x${name.scrollHeight} in ${name.clientWidth}x${name.clientHeight}${inside ? '' : ' outside'}` : null;
    }).filter((x) => x !== null);
  });
  expect(gifts).toEqual([]);
  for (const button of await win.locator('[data-control="WIDC_BUTTONS"] button').all()) {
    const b = (await button.boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(box.x);
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
  }
}

test('Vote: it pops up at the log-in before a vote; Vote Now opens GTOP100 once with the token; the confirmed vote is claimed and its mail goes into the bag', async ({ page }, info) => {
  const gtop = await fakeGtop100(page);
  const statusCalls: unknown[] = [];
  const claims: unknown[] = [];
  let answer = status();
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  await page.route('**/api/vote/status', (route) => {
    statusCalls.push(route.request().postDataJSON());
    return route.fulfill({ json: answer });
  });
  await page.route('**/api/vote/claim', (route) => {
    claims.push(route.request().postDataJSON());
    return route.fulfill({ json: { ok: true, claimId: 5, repeat: false, nextAt: '2026-11-27T08:00:00Z', waitSec: 86_400, reward: REWARD } });
  });
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  // no vote yet: the log-in opens it by itself (its quiet check, then the window's own)
  const win = await popped(page);
  await expect(win).toContainText('Support Our Server!');
  await expect(win).toContainText('Enjoying the server? Vote for us on GTOP100 and receive a daily reward!');
  await expect(win).toContainText('Daily reward: once every 24 hours after a verified vote.');
  await expect(win).toContainText('Bound to your character: no trade, no shop, no bank.');
  await expect(win.locator('.vote-gift')).toHaveText(['Upcut Stone ×1', 'Activition ×1', 'Refresher Hold ×1', 'Vital Drink X ×1',
    'Scroll of Amplification ES (2h) ×1', 'Scroll of Acquisition Low (2h) ×1', 'APT Capsule (1h) ×1']);
  await expect(win).toContainText('Press Vote Now, vote on GTOP100, then come back here.');
  await expect(win.locator('button[data-vote="claim"]')).toBeDisabled();
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('vote-not-voted.png') });

  // Vote Now: one tab, at the listing with the token; the service is told
  answer = status({ state: 'pending', openedAgoSec: 0 });
  const popup = page.waitForEvent('popup');
  await press(win.locator('button[data-vote="vote"]'));
  await press(win.locator('button[data-vote="vote"]'));
  const tab = await popup;
  await tab.waitForURL(`${LISTING}?vote=1&pingUsername=${TOKEN}`);
  expect(await tab.evaluate(() => window.opener)).toBeNull();
  await page.bringToFront();
  await expect(win).toContainText('Waiting for GTOP100 to confirm your vote');
  await expect(win).toContainText('GTOP100 opened in your browser.');
  expect(statusCalls).toEqual([{}, {}, { opened: true }]);
  // a press again a moment later, the tab still open: no second tab, it says where the vote is
  await page.waitForTimeout(2_100);
  await press(win.locator('button[data-vote="vote"]'));
  await expect(win).toContainText('GTOP100 is already open in another tab');
  expect(page.context().pages()).toHaveLength(2);
  expect(gtop).toEqual([`${LISTING}?vote=1&pingUsername=${TOKEN}`]);
  await page.screenshot({ path: info.outputPath('vote-pending.png') });
  // the player closed that tab: the next press opens a new one, with the token again
  await tab.close();
  await page.waitForTimeout(2_100);
  const reopened = page.waitForEvent('popup');
  await press(win.locator('button[data-vote="vote"]'));
  await (await reopened).waitForURL(`${LISTING}?vote=1&pingUsername=${TOKEN}`);
  expect(page.context().pages()).toHaveLength(2);
  await page.bringToFront();

  // GTOP100's pingback came: the game's tab is in front again and asks
  answer = status({ state: 'ready', token: null, verified: true });
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(win).toContainText('Vote confirmed! Press Claim Reward.');
  await expect(win.locator('button[data-vote="claim"]')).toBeEnabled();
  await expect(win.locator('button[data-vote="vote"]')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('vote-verified.png') });

  await press(win.locator('button[data-vote="claim"]'));
  await expect(win).toContainText('Reward claimed! It is going into your bag now.');
  await expect(win).toContainText(/Next reward: .+ \(in 24h\)\./);
  await expect(win.locator('button[data-vote="claim"]')).toBeDisabled();
  // owner 2026-12-09, "Disable vote now button if already voted"
  await expect(win.locator('button[data-vote="vote"]')).toBeDisabled();
  expect(claims).toEqual([{ character: SELF_PLAYER.playerId, requestId: expect.any(String) }]);
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('vote-claimed.png') });

  // the reward's mail arrives (the Database server's real-time mail): the game asks for its item
  gateway.pushCache(script.later([writeMailBox(SELF_ID, SELF_PLAYER.playerId, [{
    id: 91, senderId: 0, item: { objectId: 0, itemId: 10270, count: 1 }, gold: 0, age: 5, read: false,
    title: 'Vote reward #5', text: 'Thank you for voting',
  }])]));
  await expect.poll(() => sentOf(gateway, PostPacket.QUERYGETMAILITEM).length).toBe(1);
  expect(decodeWorldPacket(new Uint8Array(sentOf(gateway, PostPacket.QUERYGETMAILITEM)[0]!.body))).toEqual({ type: 'queryGetMailItemRequest', mailId: 91 });

  // Close, and the Start menu line opens it again on the wait
  await press(win.locator('button[data-vote="close"]'));
  await expect(win).toBeHidden();
  answer = status({ state: 'cooldown', token: null, nextAt: '2026-11-27T08:00:00Z', waitSec: 86_000 });
  await openVote(page);
  await expect(win).toContainText(/Reward claimed\. Next reward: .+ \(in 23h 54m\)\./);
});

test('Vote: a blocked tab shows a link; a failed claim keeps the vote; off and no answer are never a success', async ({ page }, info) => {
  await fakeGtop100(page);
  // a pop-up blocker: window.open gives nothing
  await page.addInitScript(() => { window.open = () => null; });
  let answer: Record<string, unknown> = status();
  let claimed = 0;
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  await page.route('**/api/vote/status', (route) => route.fulfill({ json: answer }));
  await page.route('**/api/vote/claim', (route) => { claimed++; return route.fulfill({ status: 500, json: { error: 'server' } }); });
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const win = await popped(page);
  await expect(win).toContainText('Press Vote Now');
  await press(win.locator('button[data-vote="vote"]'));
  await expect(win).toContainText("Your browser blocked GTOP100's tab");
  const link = win.getByRole('link', { name: 'Open GTOP100' });
  await expect(link).toHaveAttribute('href', `${LISTING}?vote=1&pingUsername=${TOKEN}`);
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  await expect(link).toHaveAttribute('target', '_blank');
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('vote-blocked.png') });
  // the link (a plain tap a blocker lets through) opens GTOP100 with the token, without the game as its opener
  const fromLink = page.waitForEvent('popup');
  await press(link);
  const linked = await fromLink;
  await linked.waitForURL(`${LISTING}?vote=1&pingUsername=${TOKEN}`);
  expect(await linked.evaluate(() => window.opener)).toBeNull();
  await linked.close();
  await page.bringToFront();
  await expect(win).toContainText('GTOP100 opened in your browser.');

  // a confirmed vote whose claim the service fails: nothing claimed, Claim Reward stays for a press again
  answer = status({ state: 'ready', token: null, verified: true });
  await press(win.locator('button[data-vote="close"]'));
  await openVote(page);
  await expect(win).toContainText('Vote confirmed!');
  await press(win.locator('button[data-vote="claim"]'));
  await expect(win).toContainText('Something went wrong. Nothing was claimed. Try again.');
  await expect(win.locator('button[data-vote="claim"]')).toBeEnabled();
  expect(claimed).toBe(1);

  // the vote off (no admin section, or no pingback key), then the service not answering
  await page.unroute('**/api/vote/status');
  await page.route('**/api/vote/status', (route) => route.fulfill({ status: 503, json: { error: 'off' } }));
  await press(win.locator('button[data-vote="close"]'));
  await openVote(page);
  await expect(win).toContainText('Vote rewards are not available right now.');
  await expect(win.locator('button[data-vote="claim"]')).toBeDisabled();
  await page.unroute('**/api/vote/status');
  await page.route('**/api/vote/status', (route) => route.abort('connectionrefused'));
  await press(win.locator('button[data-vote="close"]'));
  await openVote(page);
  await expect(win).toContainText("Can't reach the vote service.");
  await expect(win.locator('button[data-vote="claim"]')).toBeDisabled();
  await page.screenshot({ path: info.outputPath('vote-unreachable.png') });
});

test('Vote: no pop-up at the log-in during the 24-hour wait; the Start menu still opens it', async ({ page }) => {
  const statusCalls: unknown[] = [];
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  await page.route('**/api/vote/status', (route) => {
    statusCalls.push(route.request().postDataJSON());
    return route.fulfill({ json: status({ state: 'cooldown', token: null, nextAt: '2026-11-27T08:00:00Z', waitSec: 7_200 }) });
  });
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  // the log-in asked once, and the window stays shut
  await expect.poll(() => statusCalls.length).toBe(1);
  await page.waitForTimeout(1_000);
  await expect(page.locator('.hud-vote')).toBeHidden();
  const win = await openVote(page);
  await expect(win).toContainText(/Reward claimed\. Next reward: .+ \(in 2h\)\./);
  await expect(win.locator('button[data-vote="vote"]')).toBeDisabled();
  expect(statusCalls).toEqual([{}, {}]);
});

// owner 2026-12-09, "Do not show the pop up for vote if already claimed reward": a reward claimed in this browser (any
// account on it) keeps the log-in pop-up shut until the next reward time; the Start menu still opens it, Vote Now on
test('Vote: no pop-up at the log-in while this browser remembers a claimed reward', async ({ page }) => {
  await page.addInitScript(() => { localStorage.setItem('flyffweb.voteClaimedUntil', String(Date.now() + 2 * 3_600_000)); });
  const statusCalls: unknown[] = [];
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  await page.route('**/api/vote/status', (route) => {
    statusCalls.push(route.request().postDataJSON());
    return route.fulfill({ json: status() });
  });
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  await expect.poll(() => statusCalls.length).toBe(1);
  await page.waitForTimeout(1_000);
  await expect(page.locator('.hud-vote')).toBeHidden();
  const win = await openVote(page);
  await expect(win).toContainText('Press Vote Now, vote on GTOP100, then come back here.');
  await expect(win.locator('button[data-vote="vote"]')).toBeEnabled();
});

// 2026-11-28 (owner, "make the item box responsive so it gets bigger if more items are displayed")
test('Vote: eight reward items make the box a row taller, and the window with it; all of it whole', async ({ page }, info) => {
  const eight = [...REWARD, { itemId: 10206, count: 5 }];
  await page.route('**/api/account/session', (route) => route.fulfill({ json: { account: 'webtester', csrf: 'tok' } }));
  await page.route('**/api/vote/status', (route) =>
    route.fulfill({ json: status({ state: 'cooldown', token: null, nextAt: '2026-11-27T08:00:00Z', waitSec: 7_200, reward: eight }) }));
  await playGateway(page, scriptOf());
  await enterFlaris(page);
  const win = await openVote(page);
  await expect(win.locator('.vote-gift')).toHaveCount(8);
  await expect(win.locator('.vote-gift').last()).not.toContainText('Item ');
  const look = await win.evaluate((element) => {
    const box = (id: string) => element.querySelector<HTMLElement>(`[data-control="${id}"]`)!;
    const style = (id: string) => ({ top: parseFloat(box(id).style.top), height: parseFloat(box(id).style.height) });
    return { reward: style('WIDC_REWARD'), bound: style('WIDC_BOUND'), foot: style('WIDC_FOOT'), height: parseFloat(element.style.height) };
  });
  // the box a row (26 px) taller than its six-item 86, the bound line right under it, the foot and the window as much lower
  expect(look.reward.height).toBe(86 + 26);
  expect(look.bound.top).toBe(143 + 26);
  expect(look.foot.top).toBe(269 + 26);
  if (!isPhone()) expect(look.height).toBe(328 + 26);
  await expectWhole(page, win);
  await page.screenshot({ path: info.outputPath('vote-eight.png') });
});
