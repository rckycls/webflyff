// custom (owner 2026-12-02): Advance Assist, played against scripted servers on the desktop and as a phone: Start -> Systems
// -> Advance Assist, the support account's log-in on the page's second connection (its one Ringmaster entered by itself),
// the pair asked by both sides, the World's answer, Summon and its cooldown on the button, and Log out. The password field
// is emptied at once and the password is in none of the page's storage. Webby is player 500; Helper, player 501.
// 2026-12-07 (Advance Assist 2): Remember password kept only the hash CERTIFY sent; the HUD icon while logged in; after Log
// out, "Log in as <account>", and Forget takes the kept login away.
// 2026-12-08 (Advance Assist 3): every Log in asks the price first (Yes logs in, No nothing); Summon's price in its line;
// an account already logged in is refused and nobody is kicked (no CLOSE_EXISTING_CONNECTION).
import { expect, test } from '@playwright/test';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { AddedMover, AssistState, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddPlayer, writeAddSelf, writeAssistState } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import {
  BASE, MADRIGAL, MALE_VAGRANT, MI_MALE, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, errorPacket, groundAt, playGateway, playerList, self,
  serverList,
} from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const HELPER = 501;
const HELPER_ID = 9300;
const ACCOUNT = 'helperacct';
const PASSWORD = 'assistpass1';
const HELPER_AT: Vec3 = [SQUARE[0] + 2, groundAt(SQUARE[0] + 2, SQUARE[2]), SQUARE[2]];
const WORN = MALE_VAGRANT.map((itemId, i) => ({ part: [2, 4, 5][i]!, itemId, flag: 0 }));
const helper: AddedMover = {
  ...BASE, index: MI_MALE, pos: HELPER_AT, angle: 0, objectId: HELPER_ID, isPlayer: true,
  player: { ...SELF_PLAYER, name: 'Helper', playerId: HELPER, job: 10, level: 60 },
};
/** The other side as the own world sees it: a player in view. */
const asOther = (m: AddedMover): AddedMover => ({ ...m, player: { ...m.player!, self: false, equipmentObjectIds: [], worn: WORN } });

/**
 * Webby's world, Helper beside it; Helper's world, Webby beside it. Webby is a plain player (authorization 'F'): admins
 * only from 2026-12-03, Advance Assist is open to everyone again (owner 2026-12-08: "open this feature for public").
 */
const mainScript = (main: AddedMover = self): WorldScript => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, main), others: [writeAddPlayer(HELPER_ID, asOther(helper))],
});

test('2026-12-08: open to everyone: a player who is no game master opens Advance Assist from Start -> Systems', async ({ page }) => {
  await playGateway(page, mainScript());
  await enterFlaris(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Advance Assist', exact: true }).click();
  await expect(page.locator('.hud-advance-assist')).toBeVisible();
  await expect(page.getByText('Advance Assist is for admins only for now.')).toHaveCount(0);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
const assistScript = (): WorldScript => createWorldScript({
  playerObjectId: HELPER_ID, worldId: MADRIGAL, pos: HELPER_AT, self: writeAddSelf(HELPER_ID, helper), others: [writeAddPlayer(SELF_ID, asOther(self))],
});

const ASSIST_TYPES: readonly number[] = [PacketType.ASSIST_BIND, PacketType.ASSIST_SUMMON, PacketType.ASSIST_UNBIND];
/** The Advance Assist packets the page sent on one connection, read as the World reads them. */
const assistPackets = (gateway: Gateway, connection: number) => gateway.sent
  .filter((s) => s.connection === connection && ASSIST_TYPES.includes(s.type))
  .map(({ body }) => decodeWorldPacket(new Uint8Array(body)));
const pair = (role: 0 | 1, over: Partial<AssistState>): AssistState => ({
  state: 2, role, mainPlayerId: WEBBY, supportPlayerId: HELPER, withMain: true, cooldownLeftSec: 0, cooldownTotalSec: 600, note: 1, ...over,
});

test('an Assist logs in on the page, pairs, is summoned, cools down and logs out', async ({ page }) => {
  const main = mainScript(), assist = assistScript();
  const gateway = await playGateway(page, (entry) => (entry === 1 ? main : assist), {
    certify: (n) => (n === 1 ? serverList() : serverList(undefined, ACCOUNT)), // the certifier echoes the account
    playerList: (entry) => (entry === 1 ? playerList() : playerList({ level: 60, equipment: MALE_VAGRANT }, { name: 'Helper', playerId: HELPER, job: 10 })),
  });
  /** The World's ASSIST_STATE to both sides, each under its own id. */
  const tell = (over: Partial<AssistState>): void => {
    gateway.pushCacheTo(1, main.later([writeAssistState(SELF_ID, pair(0, over))]));
    gateway.pushCacheTo(2, assist.later([writeAssistState(HELPER_ID, pair(1, over))]));
  };
  await enterFlaris(page);

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Advance Assist', exact: true }).click();
  const win = page.locator('.hud-advance-assist');
  await expect(win).toBeVisible();
  await win.locator('[data-assist="account"]').fill(ACCOUNT);
  await win.locator('[data-assist="password"]').fill(PASSWORD);
  const remember = win.locator('[data-assist="remember"]');
  await expect(remember).toHaveAttribute('aria-checked', 'false'); // off by default
  await remember.click();
  await expect(remember).toHaveAttribute('aria-checked', 'true');
  await expect(win.locator('[data-assist="cost"]')).toContainText('100,000 penya a minute');
  await win.locator('[data-assist="login"]').click();
  await expect(win.locator('[data-assist="password"]')).toHaveValue('');
  // 2026-12-08: the price first, whose penya pays; nothing logs in before Yes
  const confirm = page.locator('.hud-assist-cost-confirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('100,000 penya a minute');
  await expect(confirm).toContainText('taken from Webby');
  await expect(confirm).toContainText('Summon costs 1,000,000 penya');
  expect(gateway.caches.length).toBe(1);
  await confirm.locator('[data-control="WIDC_YES"]').click();
  await expect(confirm).toBeHidden();

  // the Assist enters on the page's second cache connection; each side asks the World for the pair
  await expect.poll(() => gateway.caches.length, { timeout: 30_000 }).toBe(2);
  const [mainCache, assistCache] = gateway.caches as [number, number];
  await expect.poll(() => assistPackets(gateway, assistCache)).toEqual([{ type: 'assistBind', otherPlayerId: WEBBY, role: 1 }]);
  await expect.poll(() => assistPackets(gateway, mainCache)).toEqual([{ type: 'assistBind', otherPlayerId: HELPER, role: 0 }]);

  // the World pairs them: the control page, Summon ready, the notice said once (both sides hear it)
  tell({ note: 1 });
  const summon = win.locator('[data-assist="summon"]');
  await expect(summon).toHaveText('Summon Assist');
  await expect(summon).toBeEnabled();
  // the HUD icon beside Auto Play's while the Assist is logged in; the notices on the Log tab
  await expect(page.locator('.hud-assist-button')).toHaveJSProperty('hidden', false);
  await win.locator('[role="tab"]').nth(3).click();
  await expect(win.locator('.assist-notices > div', { hasText: 'Your Assist is ready.' })).toHaveCount(1);

  // Summon goes on the main's connection only; the World's cooldown then shows on the button, which waits
  await summon.click();
  await expect.poll(() => assistPackets(gateway, mainCache).map((p) => p.type)).toEqual(['assistBind', 'assistSummon']);
  tell({ note: 10, cooldownLeftSec: 600 });
  await expect(summon).toHaveText(/^Summon \((10:00|9:5\d)\)$/);
  await expect(summon).toBeDisabled();
  await expect(win.locator('.assist-notices > div', { hasText: 'Your Assist was summoned (1,000,000 penya).' })).toHaveCount(1);
  expect(assistPackets(gateway, assistCache).map((p) => p.type)).toEqual(['assistBind']);

  // the support password is in none of the page's storage; the account's name is remembered for this main
  const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
  expect(stored).not.toContain(PASSWORD);
  expect(stored).toContain(ACCOUNT);
  // Remember password: the account and the hash CERTIFY sent, under this main
  const kept = (): Promise<string | null> => page.evaluate((key) => localStorage.getItem(key), `flyffweb.assist.login.${WEBBY}`);
  await expect.poll(kept).not.toBeNull();
  expect(JSON.parse((await kept())!)).toEqual({ account: ACCOUNT, hash: expect.stringMatching(/^[0-9a-f]{32}$/i) });

  // Log out: both sides unpair, the Assist's connection closes, the window is back at its log-in page
  await win.locator('[data-assist="logout"]').click();
  await expect.poll(() => assistPackets(gateway, mainCache).map((p) => p.type)).toEqual(['assistBind', 'assistSummon', 'assistUnbind']);
  await expect.poll(() => assistPackets(gateway, assistCache).map((p) => p.type)).toEqual(['assistBind', 'assistUnbind']);
  await expect.poll(() => gateway.closed.includes(assistCache)).toBe(true);
  await expect(win.locator('[data-assist="login"]')).toBeVisible();
  await expect(page.locator('.hud-assist-button')).toHaveJSProperty('hidden', true);
  // the kept login: "Log in as helperacct"; Forget takes it away
  await expect(win.locator('[data-assist="login-saved"]')).toHaveText(`Log in as ${ACCOUNT}`);
  // it asks the price too: No logs in nothing
  await win.locator('[data-assist="login-saved"]').click();
  await expect(confirm).toBeVisible();
  await confirm.locator('[data-control="WIDC_NO"]').click();
  await expect(confirm).toBeHidden();
  expect(gateway.caches.length).toBe(2);
  await win.locator('[data-assist="forget"]').click();
  await expect.poll(kept).toBeNull();
  await expect(win.locator('[data-assist="login-saved"]')).toBeHidden();
});

// custom (owner 2026-12-08, "Advance assist cost: Non vip 100k per minute / Vip 1 80k ..."; "Add the designated error
// messages when using this on their limits"; "Do not include the amounts or limits for other vips"): a VIP1 main reads its
// own price (80,000 a minute) in the cost line and the box; the World's note 32 (no penya for the next minute) logs the
// Assist out and says why in a message box and the window's status line, with that price
test('2026-12-08: a VIP1 main\'s own minute price; out of penya, the Assist logs out and a box says why', async ({ page }, info) => {
  const VIP1 = 0x41; // 'A' (_Common/authorization.h)
  const main = mainScript({ ...self, player: { ...self.player!, authorization: VIP1 } }), assist = assistScript();
  const gateway = await playGateway(page, (entry) => (entry === 1 ? main : assist), {
    certify: (n) => (n === 1 ? serverList() : serverList(undefined, ACCOUNT)),
    playerList: (entry) => (entry === 1 ? playerList() : playerList({ level: 60, equipment: MALE_VAGRANT }, { name: 'Helper', playerId: HELPER, job: 10 })),
  });
  const tell = (over: Partial<AssistState>): void => {
    gateway.pushCacheTo(1, main.later([writeAssistState(SELF_ID, pair(0, over))]));
    gateway.pushCacheTo(2, assist.later([writeAssistState(HELPER_ID, pair(1, over))]));
  };
  await enterFlaris(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Advance Assist', exact: true }).click();
  const win = page.locator('.hud-advance-assist');
  await expect(win.locator('[data-assist="cost"]'))
    .toHaveText('Costs 80,000 penya a minute (VIP 1) while your Assist is with you; Summon 1,000,000 penya.');
  await win.locator('[data-assist="account"]').fill(ACCOUNT);
  await win.locator('[data-assist="password"]').fill(PASSWORD);
  await win.locator('[data-assist="login"]').click();
  const confirm = page.locator('.hud-assist-cost-confirm');
  await expect(confirm).toContainText('Advance Assist costs 80,000 penya a minute (VIP 1) while your Assist is with you, taken from Webby.');
  await expect(confirm).not.toContainText('100,000');
  await confirm.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => gateway.caches.length, { timeout: 30_000 }).toBe(2);
  tell({ note: 1 });
  await expect(win.locator('[data-assist="summon"]')).toBeEnabled();

  tell({ state: 0, note: 32 });
  const why = 'Your Assist logged out: you ran out of penya. You need 80,000 penya (VIP 1) for a minute of Advance Assist.';
  // the game's message box (other windows' message boxes are in the page too, empty and hidden)
  await expect(page.getByRole('group', { name: 'Message Box' }).locator('.hud-message-text', { hasText: why })).toBeVisible();
  await expect(win.locator('.assist-login-state')).toHaveText(why);
  await expect(win.locator('[data-assist="login"]')).toBeVisible();
  await page.screenshot({ path: info.outputPath('assist-out-of-penya.png') });
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

// custom (owner 2026-12-08, "add safety net for logging in account that is already logged in and do not add an option to log
// it out"): the certifier answers ERROR_DUPLICATE_ACCOUNT (103): the window says so, and no CLOSE_EXISTING_CONNECTION is sent
test('2026-12-08: an account already logged in is refused; nobody is kicked', async ({ page }) => {
  const gateway = await playGateway(page, mainScript(), { certify: (n) => (n === 1 ? serverList() : errorPacket(103)) });
  await enterFlaris(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Advance Assist', exact: true }).click();
  const win = page.locator('.hud-advance-assist');
  await win.locator('[data-assist="account"]').fill(ACCOUNT);
  await win.locator('[data-assist="password"]').fill(PASSWORD);
  await win.locator('[data-assist="login"]').click();
  await page.locator('.hud-assist-cost-confirm [data-control="WIDC_YES"]').click();
  await expect(win.locator('.assist-login-state'))
    .toHaveText('This account is already logged in. Whoever is playing on it must log out first, then try again.');
  await expect(win.locator('[data-assist="login"]')).toBeEnabled();
  expect(gateway.sent.filter((p) => p.type === PacketType.CLOSE_EXISTING_CONNECTION)).toEqual([]);
  expect(gateway.caches.length).toBe(1);
  await expect(win.getByText('disconnect', { exact: false })).toHaveCount(0);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
