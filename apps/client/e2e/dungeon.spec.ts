// custom (owner 2026-12-01, the daily dungeon): the Dungeons window, the ready prompt and the chest window, played against a
// scripted world server, on the desktop and as a phone: Start -> Events -> Dungeons, a solo run to the chests, the leader's
// ready check, a member's prompt, and the windows whole on the screen above the task bar. Webby is player 500; Lead, player
// 70002. Pictures of each window are written to the folder in DUNGEON_SHOTS, when that is set, as the tests drive them.
// 2026-12-06 (Dark Ivillis): the big rows with the clears left, the Easy/Medium/Hard buttons beside the list (Enter goes in
// at the one pressed), and the chest's 2 s reveal: the picked kind shows and shakes, then all four open.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { PartyBlock } from '@flyffweb/protocol';
import {
  DARK_IVILLIS_DIFFICULTIES, createWorldScript, writeAddSelf, writeDungeonChestOffer, writeDungeonChestResult, writeDungeonList,
  writeDungeonLoot, writeDungeonRank, writeDungeonReady,
  writeDungeonRun, writePartyMember,
} from '@flyffweb/testkit';
import type { DungeonEntryInput, WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const LEAD = 70002;
const IVILLIS = 245;
const IVILLIS_ENTRY: DungeonEntryInput = {
  worldId: IVILLIS, name: 'Ivillis', kind: 'daily', minLevel: 15, maxLevel: 120, minPlayers: 1, maxPlayers: 4, clearsPerReset: 1,
  myClears: 0, secondsToReset: 3600,
};
const SHOTS = process.env.DUNGEON_SHOTS; // a folder: pictures are written only when it is set
/** 2026-12-07: RunDungeon.lua's SetDescription for Dark Ivillis. */
const DARK_DESCRIPTION = 'Darkness has swallowed the Temple of Ivillis, and its guardians wait in the shadows for a party brave enough to face them.';

const scriptOf = (): WorldScript => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [],
});
const partyOf = (members: number[]): PartyBlock => ({
  partyId: 1, kind: 0, level: 1, exp: 0, point: 0, expMode: 0, itemMode: 0, duelPartyId: 0, modeTime: [0, 0, 0, 0, 0], name: '',
  members: members.map((playerId) => ({ playerId, removed: false })),
});
const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const decoded = (gateway: Gateway, type: number) => sentOf(gateway, type).map(({ body }) => decodeWorldPacket(new Uint8Array(body)));

/** Waits until the window is fully shown (no fade-in running, opaque), then takes the picture. */
async function shot(page: Page, name: string, selector: string): Promise<void> {
  if (SHOTS === undefined) return;
  await expect.poll(() => page.locator(selector).first().evaluate((e) => e.getAnimations().length === 0 && Number(getComputedStyle(e).opacity) === 1)).toBe(true);
  // the pictures (frame, buttons, header bars) load by themselves: wait for every background image in the window
  await page.locator(selector).first().evaluate(async (e) => {
    const urls = [e, ...e.querySelectorAll('*')].map((n) => /url\("?([^")]+)"?\)/.exec(getComputedStyle(n).backgroundImage)?.[1]).filter((u): u is string => u !== undefined);
    await Promise.all(urls.map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => undefined); }));
  });
  await page.waitForTimeout(500);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-${name}.png`) });
}

async function openDungeons(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Dungeons', exact: true }).click();
  await expect(page.locator('.hud-dungeons')).toBeVisible();
}

/** The window whole on the screen and, on a phone, above the task bar. */
async function expectWhole(page: Page, selector: string): Promise<void> {
  const box = (await page.locator(selector).first().boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
  const bar = await page.locator('.hud-taskbar').first().boundingBox();
  const bottom = bar === null ? view.height : Math.min(view.height, bar.y);
  if (isPhone()) expect(box.y + box.height).toBeLessThanOrEqual(bottom + 0.5);
  else expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
}

const soloList = () => writeDungeonList(SELF_ID, [IVILLIS_ENTRY], 0);
const readyOpen = (canEnter: boolean, leaderId: number, leaderName: string, other: 'waiting' | 'ready', mine: 'waiting' | 'ready' = 'ready') => writeDungeonReady(SELF_ID, {
  worldId: IVILLIS, leaderId, leaderName, secondsLeft: 30, canEnter,
  members: [{ playerId: LEAD, name: 'Lead', state: other, reason: '' }, { playerId: WEBBY, name: 'Webby', state: mine, reason: '' }],
});

test('solo: the list, Enter, the run, and the four chests', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openDungeons(page);
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_LIST).length).toBe(1);
  gateway.pushCache(script.later([soloList()]));
  const row = page.locator('.hud-dungeons [data-dungeon="245"]');
  await expect(row).toBeVisible();
  await expect(row.locator('[data-cell]')).toHaveText(['Ivillis', 'Lv 15-120', '1-4 players', 'Clears left 1/1', /^Resets 12:00 AM\s+in 1 h/]);
  await expectWhole(page, '.hud-dungeons');
  // alone, on a dungeon not cleared, Enter is lit
  await expect(page.locator('.hud-dungeons [data-control="WIDC_ENTER"]')).not.toHaveAttribute('data-unlit');
  // 2026-12-07: none left, the clears badge turns grey and its pips go out
  gateway.pushCache(script.later([writeDungeonList(SELF_ID, [{
    ...IVILLIS_ENTRY, name: 'Dark Ivillis', clearsPerReset: 2, myClears: 2, difficulties: DARK_IVILLIS_DIFFICULTIES, description: DARK_DESCRIPTION,
  }], 0)]));
  await expect(row.locator('[data-cell="clears"]')).toHaveText('Clears left 0/2');
  await expect(row.locator('[data-cell="clears"]')).toHaveAttribute('data-none', '');
  await expect(row.locator('.hud-dungeons-pip')).toHaveCount(2);
  await expect(row.locator('.hud-dungeons-pip[data-on]')).toHaveCount(0);
  await shot(page, 'dungeons-none-left', '.hud-dungeons');
  // and back to the solo list (a clear left) for Enter
  gateway.pushCache(script.later([soloList()]));
  await expect(row.locator('[data-cell="clears"]')).toHaveText('Clears left 1/1');
  await shot(page, 'dungeons', '.hud-dungeons');
  await page.locator('.hud-dungeons [data-control="WIDC_ENTER"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_ENTER).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_ENTER)[0]).toMatchObject({ type: 'dungeonEnter', worldId: IVILLIS });
  // the World teleports the player into the run: the Dungeons window is gone before the chests come
  await page.locator('.hud-dungeons .hud-window-close').click();
  await expect(page.locator('.hud-dungeons')).toBeHidden();
  gateway.pushCache(script.later([
    writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 0 }),
    writeDungeonChestOffer(SELF_ID, 15),
  ]));
  const chests = page.locator('.hud-dungeon-chest [data-chest]');
  await expect(chests).toHaveCount(4);
  await expect(page.locator('.hud-dungeon-chest')).toBeVisible();
  await expectWhole(page, '.hud-dungeon-chest');
  await shot(page, 'chest-offer', '.hud-dungeon-chest');
  await chests.nth(2).click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_CHEST_PICK)[0]).toMatchObject({ type: 'dungeonChestPick', slot: 2 });
  // a second click sends nothing
  await chests.nth(1).click();
  gateway.pushCache(script.later([
    writeDungeonChestResult(SELF_ID, { picked: 2, kinds: ['bronze', 'silver', 'gold', 'platinum'], itemId: 20283, count: 1, mailed: false }),
  ]));
  await expect(chests.nth(0)).toHaveAttribute('data-kind', 'bronze');
  await expect(chests.nth(1)).toHaveAttribute('data-kind', 'silver');
  await expect(chests.nth(2)).toHaveAttribute('data-kind', 'gold');
  await expect(chests.nth(3)).toHaveAttribute('data-kind', 'platinum');
  expect(sentOf(gateway, PacketType.DUNGEON_CHEST_PICK)).toHaveLength(1);
  await expectWhole(page, '.hud-dungeon-chest');
  await shot(page, 'chest-result', '.hud-dungeon-chest');
});

test('party leader: Ready check sends the check; every member ready lights Enter, which sends DUNGEON_ENTER', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writePartyMember(SELF_ID, LEAD, 'Webby', 'Lead', partyOf([WEBBY, LEAD]))]));
  await openDungeons(page);
  gateway.pushCache(script.later([soloList()]));
  await expect(page.locator('.hud-dungeons [data-dungeon="245"]')).toBeVisible();
  const enter = page.locator('.hud-dungeons [data-control="WIDC_ENTER"]');
  await expect(enter).toHaveAttribute('data-unlit');
  // in a party, Enter without a finished check sends nothing
  await page.locator('.hud-dungeons [data-control="WIDC_ENTER"]').click();
  expect(sentOf(gateway, PacketType.DUNGEON_ENTER)).toHaveLength(0);
  await page.locator('.hud-dungeons [data-control="WIDC_READY"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_READY_CHECK).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_READY_CHECK)[0]).toMatchObject({ type: 'dungeonReadyCheck', worldId: IVILLIS });
  gateway.pushCache(script.later([readyOpen(false, WEBBY, 'Webby', 'waiting')]));
  await expect(page.locator('.hud-dungeons [data-member]')).toHaveCount(2);
  await page.locator('.hud-dungeons [data-control="WIDC_ENTER"]').click();
  expect(sentOf(gateway, PacketType.DUNGEON_ENTER)).toHaveLength(0);
  gateway.pushCache(script.later([readyOpen(true, WEBBY, 'Webby', 'ready')]));
  await expect(page.locator('.hud-dungeons')).toContainText('everyone is ready');
  await expect(enter).not.toHaveAttribute('data-unlit');
  await page.locator('.hud-dungeons [data-control="WIDC_ENTER"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_ENTER).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_ENTER)[0]).toMatchObject({ type: 'dungeonEnter', worldId: IVILLIS });
});

test('Leave asks first: No keeps the player in, Yes sends DUNGEON_LEAVE once; the countdown is said in the chat', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openDungeons(page);
  gateway.pushCache(script.later([soloList(), writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 90 })]));
  const leave = page.locator('.hud-dungeons [data-control="WIDC_LEAVE"]');
  await expect(leave).toBeVisible();
  await expect(page.locator('.hud-dungeons')).toContainText(/Leaving in \d+ s\./);
  await expect(page.locator('.hud-messages')).toContainText('Leaving the dungeon in 90 s.');
  await leave.click();
  const box = page.locator('.hud-dungeon-leave');
  await expect(box).toBeVisible();
  await expect(box).toContainText("Leave the dungeon? You can't come back to this run.");
  await expectWhole(page, '.hud-dungeon-leave');
  await shot(page, 'leave-confirm', '.hud-dungeon-leave');
  await box.locator('[data-control="WIDC_NO"]').click();
  await expect(box).toBeHidden();
  expect(sentOf(gateway, PacketType.DUNGEON_LEAVE)).toHaveLength(0);
  await leave.click();
  await box.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_LEAVE).length).toBe(1);
  await expect(box).toBeHidden();
});

test('party member: the prompt shows, Yes sends READY_ANSWER 1, and a closed check closes it', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writePartyMember(SELF_ID, WEBBY, 'Lead', 'Webby', partyOf([LEAD, WEBBY]))]));
  // the dungeon names come with the list
  gateway.pushCache(script.later([soloList()]));
  const open = () => writeDungeonReady(SELF_ID, {
    worldId: IVILLIS, leaderId: LEAD, leaderName: 'Lead', secondsLeft: 30, canEnter: false,
    members: [{ playerId: LEAD, name: 'Lead', state: 'ready', reason: '' }, { playerId: WEBBY, name: 'Webby', state: 'waiting', reason: '' }],
  });
  gateway.pushCache(script.later([open()]));
  const prompt = page.locator('.hud-dungeon-ready');
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('Lead wants to enter Ivillis. Are you ready?');
  await expectWhole(page, '.hud-dungeon-ready');
  await shot(page, 'ready-prompt', '.hud-dungeon-ready');
  await prompt.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_READY_ANSWER).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_READY_ANSWER)[0]).toMatchObject({ type: 'dungeonReadyAnswer', ready: true });
  await expect(prompt).toBeHidden();
  // a new check, then the World closes it: gone, and no answer sent
  gateway.pushCache(script.later([open()]));
  await expect(prompt).toBeVisible();
  gateway.pushCache(script.later([writeDungeonReady(SELF_ID, null)]));
  await expect(prompt).toBeHidden();
  expect(sentOf(gateway, PacketType.DUNGEON_READY_ANSWER)).toHaveLength(1);
});

test('the Dungeons window, the prompt and the chests stay whole on the screen, above the task bar', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writePartyMember(SELF_ID, WEBBY, 'Lead', 'Webby', partyOf([LEAD, WEBBY]))]));
  await openDungeons(page);
  gateway.pushCache(script.later([soloList()]));
  await expect(page.locator('.hud-dungeons [data-dungeon="245"]')).toBeVisible();
  await expectWhole(page, '.hud-dungeons');
  // no title or row cell is cut
  const cut = await page.locator('.hud-dungeons-head [data-cell], .hud-dungeons [data-dungeon] [data-cell]').evaluateAll((cells) =>
    cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent));
  expect(cut).toEqual([]);
  gateway.pushCache(script.later([readyOpen(false, LEAD, 'Lead', 'ready', 'waiting')]));
  await expect(page.locator('.hud-dungeon-ready')).toBeVisible();
  await expectWhole(page, '.hud-dungeon-ready');
  gateway.pushCache(script.later([writeDungeonChestOffer(SELF_ID, 15)]));
  await expect(page.locator('.hud-dungeon-chest')).toBeVisible();
  await expectWhole(page, '.hud-dungeon-chest');
});

test('the chest window holds four chests and the reward, with the mail line too, inside its frame', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writeDungeonChestOffer(SELF_ID, 15)]));
  await expect(page.locator('.hud-dungeon-chest')).toBeVisible();
  gateway.pushCache(script.later([
    writeDungeonChestResult(SELF_ID, { picked: 3, kinds: ['gold', 'bronze', 'silver', 'platinum'], itemId: 20283, count: 1, mailed: true }),
  ]));
  await expect(page.locator('.hud-dungeon-chest')).toContainText('Your chest reward was sent by mail.');
  await expectWhole(page, '.hud-dungeon-chest');
  await shot(page, 'chest-result-mail', '.hud-dungeon-chest');
  const frame = (await page.locator('.hud-dungeon-chest').boundingBox())!;
  const inner = page.locator('.hud-dungeon-chest [data-chest], .hud-dungeon-chest [data-chest-word], .hud-dungeon-chest [data-control="WIDC_REWARD"]');
  for (const box of await inner.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom }; }))) {
    expect(box.x).toBeGreaterThanOrEqual(frame.x + 4);
    expect(box.r).toBeLessThanOrEqual(frame.x + frame.width - 4);
    expect(box.b).toBeLessThanOrEqual(frame.y + frame.height - 8);
  }
});

test('2026-12-06 Dark Ivillis: the difficulty buttons, Enter at Hard, and the chest shown, shaking, then open (12-08: levels, +N, loot lines)', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openDungeons(page);
  const dark: DungeonEntryInput = {
    ...IVILLIS_ENTRY, name: 'Dark Ivillis', clearsPerReset: 2, myClears: 1, difficulties: DARK_IVILLIS_DIFFICULTIES,
    description: DARK_DESCRIPTION, minLevel: 60, maxLevel: 0, // 2026-12-08: the World sends no maximum level
  };
  gateway.pushCache(script.later([writeDungeonList(SELF_ID, [dark], 0)]));
  const row = page.locator('.hud-dungeons [data-dungeon="245"]');
  await expect(row.locator('[data-cell]')).toHaveText(['Dark Ivillis', 'Lv 60+', '1-4 players', 'Clears left 1/2', /^Resets 12:00 AM\s+in 1 h/]);
  await expect(row.locator('.hud-dungeons-pip[data-on]')).toHaveCount(1);
  const levels = page.locator('.hud-dungeons [data-difficulty]');
  await expect(levels.locator('.hud-dungeons-level-name')).toHaveText(['Easy', 'Medium', 'Hard']);
  await expect(levels.locator('.hud-dungeons-level-min')).toHaveText(['Lv 60+', 'Lv 80+', 'Lv 120+']); // 2026-12-08
  await expect(levels.nth(0)).toHaveAttribute('aria-checked', 'true');
  await levels.nth(2).click();
  await expect(levels.nth(2)).toHaveAttribute('aria-checked', 'true');
  // 2026-12-07: the rates are the button's tooltip; under the buttons, the dungeon's description
  await expect(levels.nth(2)).toHaveAttribute('title', 'Lv 120+ · Monsters HP x8, damage x8 · EXP x4 · Boss drops x2 · Mid-bosses 5,000,000 HP x4 bars · Final boss 15,000,000 HP x4 bars · Bosses damage x4');
  await expect(page.locator('.hud-dungeons .hud-dungeons-description')).toHaveText(DARK_DESCRIPTION);
  await expectWhole(page, '.hud-dungeons');
  await shot(page, 'dungeons-dark-hard', '.hud-dungeons');
  await page.locator('.hud-dungeons [data-control="WIDC_ENTER"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_ENTER).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_ENTER)[0]).toMatchObject({ type: 'dungeonEnter', worldId: IVILLIS, difficulty: 2 });
  await page.locator('.hud-dungeons .hud-window-close').click();

  gateway.pushCache(script.later([
    writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 0, difficulty: 2, difficultyName: 'Hard' }),
    writeDungeonChestOffer(SELF_ID, 15),
  ]));
  const chests = page.locator('.hud-dungeon-chest [data-chest]');
  await expect(chests).toHaveCount(4);
  await chests.nth(1).click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).length).toBe(1);
  gateway.pushCache(script.later([
    // 2026-12-08 (VIP perks): with the peek (a VIP3+ player), slot 2's item unknown
    writeDungeonChestResult(SELF_ID, {
      picked: 1, kinds: ['bronze', 'platinum', 'silver', 'gold'], itemId: 20211, count: 1, mailed: false, upgrade: 18,
      peek: [
        { itemId: 20283, count: 5, upgrade: 0 }, { itemId: 20211, count: 1, upgrade: 18 },
        { itemId: 0, count: 0, upgrade: 0 }, { itemId: 20211, count: 1, upgrade: 3 },
      ],
    }),
    // 2026-12-08: every member's green loot line; the own one waits for the chest to open; VIP perks: Lead is a VIP (gold)
    writeDungeonLoot(SELF_ID, { playerId: WEBBY, name: 'Webby', kind: 'platinum', itemId: 20211, count: 1, upgrade: 18, vip: 3 }),
    writeDungeonLoot(SELF_ID, { playerId: LEAD, name: 'Lead', kind: 'gold', itemId: 20283, count: 1, upgrade: 0, vip: 2 }),
  ]));
  // at once: the picked chest's kind, shaking; the other three still closed, no reward yet
  await expect(chests.nth(1)).toHaveClass(/\bis-shaking\b/);
  await expect(chests.nth(1)).toHaveAttribute('data-tier', 'platinum');
  await expect(page.locator('.hud-dungeon-chest [data-chest-word]').nth(1)).toHaveText('Platinum');
  for (const i of [0, 2, 3]) await expect(chests.nth(i)).toHaveAttribute('data-kind', 'closed');
  await expect(page.locator('.hud-dungeon-chest [data-control="WIDC_SECONDS"]')).toHaveText('Platinum chest! Opening...');
  if (SHOTS !== undefined) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-chest-shaking.png`) });
  }
  // 2 s later: all four open, the picked one opening, the reward said
  await expect(chests.nth(1)).toHaveClass(/\bis-opening\b/, { timeout: 4_000 });
  await expect(chests.nth(0)).toHaveAttribute('data-kind', 'bronze');
  await expect(chests.nth(3)).toHaveAttribute('data-kind', 'gold');
  await expect(page.locator('.hud-dungeon-chest [data-control="WIDC_REWARD"]')).toContainText('+18 x1.');
  // 2026-12-08 (VIP perks): the peek, the other chests' items in small type; the picked and the unknown keep their word
  const words = page.locator('.hud-dungeon-chest [data-chest-word]');
  await expect(words.nth(0)).toHaveClass(/\bis-peek\b/);
  await expect(words.nth(0)).toHaveText(/^5 /);
  await expect(words.nth(3)).toHaveText(/ \+3$/);
  await expect(words.nth(1)).toHaveText('Platinum');
  await expect(words.nth(2)).toHaveText('Silver');
  // 2026-12-08: the loot lines in the main chat tab (not only the System window), green
  const own = page.locator('.hud-neuz-chat .neuz-chat-line', { hasText: 'You got' }).filter({ hasText: '+18 from a Platinum Chest' }).first();
  const lead = page.locator('.hud-neuz-chat .neuz-chat-line', { hasText: '[VIP] Lead got' }).filter({ hasText: 'from a Gold Chest' }).first();
  await expect(own).toBeAttached();
  await expect(lead).toBeAttached();
  await expect(page.locator('.hud-neuz-chat-log .neuz-chat-line', { hasText: 'Lead got' })).toHaveCount(0);
  expect(await lead.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(255, 208, 64)'); // VIP perks: a VIP's line is gold
  expect(await own.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(0, 255, 0)'); // the own line stays green, no tag
  await expect(own).not.toContainText('[VIP]');
  await expectWhole(page, '.hud-dungeon-chest');
  if (SHOTS !== undefined) {
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-chest-open.png`) });
  }
});

test('2026-12-16: the Team and Rankings tabs; a long description stays in the details; the ten rows are whole', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openDungeons(page);
  const CIRCUS = 248;
  const circus: DungeonEntryInput = {
    ...IVILLIS_ENTRY, worldId: CIRCUS, name: 'Saint Morning Circus', kind: 'weekly', minLevel: 60, maxLevel: 0, clearsPerReset: 2,
    difficulties: DARK_IVILLIS_DIFFICULTIES,
    description: 'Saint Morning has been taken over by a traveling circus. Follow the cobbled street through the fairground to the town square, where the Queen Popcrank waits for a party strong enough to bring her down.',
  };
  gateway.pushCache(script.later([writeDungeonList(SELF_ID, [circus, IVILLIS_ENTRY], 0)]));
  await expect(page.locator('.hud-dungeons [data-dungeon="248"]')).toBeVisible();
  // the description ends inside the details panel, above the tabs
  const bottomOf = async (selector: string) => {
    const box = (await page.locator(selector).boundingBox())!;
    return box.y + box.height;
  };
  const details = await bottomOf('.hud-dungeons [data-control="WIDC_CUSTOM1"]');
  expect(await bottomOf('.hud-dungeons-description')).toBeLessThanOrEqual(details + 0.5);
  expect(details).toBeLessThanOrEqual((await page.locator('.hud-dungeons [data-control="WIDC_TABS"]').boundingBox())!.y + 0.5);
  gateway.pushCache(script.later([readyOpen(false, WEBBY, 'Webby', 'waiting')]));
  await expect(page.locator('.hud-dungeons [data-member]')).toHaveCount(2);
  await shot(page, 'tab-team', '.hud-dungeons');
  gateway.pushCache(script.later([writeDungeonReady(SELF_ID, null)]));

  await page.locator('.hud-dungeons [data-tab="rankings"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_RANK).length).toBe(1);
  expect(decoded(gateway, PacketType.DUNGEON_RANK)[0]).toEqual({ type: 'dungeonRankAsk', worldId: CIRCUS, difficulty: 0 });
  await expect(page.locator('.hud-dungeons [data-control="WIDC_CUSTOM2"]')).toHaveText('Loading the rankings...');
  // made-up players: names, jobs (first, master and hero ones), grades and times
  const players: Array<[string, number, number, 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS' | null, number]> = [
    ['Nimbus', 24, 130, 'SSS', 342], ['PebbleFox', 17, 121, 'SSS', 358], ['Quillon', 10, 120, 'SS', 401], ['Webby', 16, 120, 'SS', 433],
    ['MintWaffle', 13, 112, 'S', 470], ['Harborly', 6, 97, 'S', 512], ['LongestNameEver1', 31, 129, 'A', 655], ['Tindra', 9, 88, 'B', 801],
    ['Cobalt', 8, 74, 'C', 3599], ['Juniper', 11, 66, null, 3725],
  ];
  const top = players.map(([name, job, level, grade, seconds], i) => ({
    rank: i + 1, playerId: name === 'Webby' ? WEBBY : 900 + i, name, job, level, grade, seconds, deaths: i % 3,
  }));
  gateway.pushCache(script.later([writeDungeonRank(SELF_ID, { worldId: CIRCUS, difficulty: 0, mine: top[3]!, top })]));
  const rows = page.locator('.hud-dungeons-rank-top > *');
  await expect(rows).toHaveCount(10);
  await expect(page.locator('.hud-dungeons-rank-top > [data-own]')).toHaveCount(1);
  await expect(page.locator('.hud-dungeons-rank-row[data-rank-mine]')).toContainText('#4');
  // all ten inside the panel: none scrolled or cut
  const panel = (await page.locator('.hud-dungeons [data-control="WIDC_CUSTOM2"]').boundingBox())!;
  for (const box of await rows.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, b: r.bottom }; }))) {
    expect(box.x).toBeGreaterThanOrEqual(panel.x - 0.5);
    expect(box.r).toBeLessThanOrEqual(panel.x + panel.width + 0.5);
    expect(box.b).toBeLessThanOrEqual(panel.y + panel.height + 0.5);
  }
  await expectWhole(page, '.hud-dungeons');
  await shot(page, 'tab-rankings', '.hud-dungeons');

  // another difficulty: asked, and with no clears there it says so
  await page.locator('.hud-dungeons [data-difficulty="2"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_RANK).length).toBe(2);
  gateway.pushCache(script.later([writeDungeonRank(SELF_ID, { worldId: CIRCUS, difficulty: 2, mine: null, top: [] })]));
  await expect(page.locator('.hud-dungeons [data-control="WIDC_CUSTOM2"]')).toContainText('Nobody has cleared it yet.');
  await shot(page, 'tab-rankings-empty', '.hud-dungeons');
});
