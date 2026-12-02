// custom (owner 2026-11-30): public guilds and the Guild Finder, played against a scripted world server
// (docs/superpowers/specs/2026-11-30-guild-finder-design.md): the Finder from Start → Community, its list, a join, a join
// the World refused, and the master's Public guild check box. Webby is player 500; Lead is player 70002.
import { expect, test } from '@playwright/test';
import { PHONE_WINDOW_SCALE } from '../src/world/hud/phoneWindows';
import type { Page } from '@playwright/test';
import { PacketType } from '@flyffweb/protocol';
import type { GuildFinderEntry } from '@flyffweb/protocol';
import {
  createWorldScript, directGuild, guildMember, guildWhole, writeAddSelf, writeAllGuilds, writeGuild, writeGuildAuthority,
  writeGuildFinderList, writeQueryPlayerData, writeSetGuild,
} from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, enterFlaris, hudTexts, playGateway, recordHudTexts, self, sentOf } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const LEAD = 70002;
const GUILD = 77;
const OPEN_GUILD: GuildFinderEntry = { guildId: GUILD, name: 'Bakers', level: 3, members: 1, cap: 32, masterName: 'Lead' };

const scriptOf = (inGuild: boolean): WorldScript => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, others: [],
  self: writeAddSelf(SELF_ID, inGuild ? { ...self, player: { ...self.player!, guildId: GUILD } } : self),
});

async function openFinder(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Community', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guild Finder', exact: true }).click();
  await expect(page.locator('.hud-guild-finder')).toBeVisible();
}

async function openGuild(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Community', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guild', exact: true }).click();
  await expect(page.locator('.hud-guild')).toBeVisible();
}

const finderRows = (page: Page) => page.locator('.hud-guild-finder [data-guild]');

test('the Finder lists the public guilds; Join sends GUILD_FINDER_JOIN, and the guild joined closes it', async ({ page }) => {
  const script = scriptOf(false);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await recordHudTexts(page);
  const bakers = guildWhole(GUILD, LEAD, 'Bakers', [guildMember(LEAD, 0)], { level: 3 });
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, [bakers])]));
  await openFinder(page);
  await expect.poll(() => sentOf(gateway, PacketType.GUILD_FINDER).length).toBe(1);
  await expect(page.locator('.hud-guild-finder')).toContainText('No public guilds right now.');
  gateway.pushCache(script.later([writeGuildFinderList(SELF_ID, [OPEN_GUILD])]));
  await expect(finderRows(page)).toHaveCount(1);
  await expect(finderRows(page).first().locator('[data-cell]')).toHaveText(['Bakers', '3', '1/32', 'Lead']);
  await finderRows(page).first().click();
  await page.locator('.hud-guild-finder [data-control="WIDC_JOIN"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.GUILD_FINDER_JOIN).length).toBe(1);
  expect(sentOf(gateway, PacketType.GUILD_FINDER_JOIN)[0]!.body.readUInt32LE(8)).toBe(GUILD);
  // the Core's answer as after an invite: the core's GUILD, then the world's SET_GUILD on Webby
  gateway.pushCache(directGuild({ ...bakers, members: [guildMember(LEAD, 0), guildMember(WEBBY, 4)] }));
  gateway.pushCache(script.later([writeSetGuild(SELF_ID, GUILD)]));
  await expect.poll(async () => (await hudTexts(page))?.lines ?? []).toContain('You have joined the Bakers guild.');
  await expect(page.locator('.hud-guild-finder')).toBeHidden();
  await openGuild(page);
  await expect(page.locator('.hud-guild-page[data-page="info"] [data-control="WIDC_GUILDNAME"]')).toHaveText('Bakers');
});

test('a join the World refused: its fresh list, the Finder still open', async ({ page }) => {
  const script = scriptOf(false);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openFinder(page);
  gateway.pushCache(script.later([writeGuildFinderList(SELF_ID, [OPEN_GUILD])]));
  await expect(finderRows(page)).toHaveCount(1);
  await finderRows(page).first().dblclick();
  await expect.poll(() => sentOf(gateway, PacketType.GUILD_FINDER_JOIN).length).toBe(1);
  // "That guild is no longer open." (the World's line) and a fresh list without the guild
  gateway.pushCache(script.later([writeGuildFinderList(SELF_ID, [])]));
  await expect(finderRows(page)).toHaveCount(0);
  await expect(page.locator('.hud-guild-finder')).toContainText('No public guilds right now.');
  await expect(page.locator('.hud-guild-finder')).toBeVisible();
});

test("the master's Public guild check box sends GUILD_PUBLIC; V15's rights update ticks it", async ({ page }) => {
  const script = scriptOf(true);
  script.on('guildPublicSet', (p) => (p.type === 'guildPublicSet' ? [writeGuildAuthority(SELF_ID, [0xff, 0, 0, 0, p.isPublic ? 0x10000 : 0])] : []));
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await recordHudTexts(page);
  const bakers = guildWhole(GUILD, WEBBY, 'Bakers', [guildMember(WEBBY, 0), guildMember(LEAD, 4)]);
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, [bakers]), writeGuild(SELF_ID, bakers)]));
  gateway.pushCache(script.later([writeQueryPlayerData(SELF_ID, WEBBY, 'Webby', { job: 6, level: 40, sex: 0, version: 1, login: 1 })]));
  await openGuild(page);
  const check = page.locator('.hud-guild [data-check="public-guild"]');
  await expect(check).toBeVisible();
  await expect(check).toHaveAttribute('aria-checked', 'false');
  await check.click();
  await expect(check).toHaveAttribute('aria-checked', 'true');
  const sent = sentOf(gateway, PacketType.GUILD_PUBLIC);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.body[8]).toBe(1);
  expect((await hudTexts(page))?.lines ?? []).not.toContain('Authority for each title has been changed.');
});

test("a member's press gets V15's master-only line and sends nothing", async ({ page }) => {
  const script = scriptOf(true);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await recordHudTexts(page);
  const bakers = guildWhole(GUILD, LEAD, 'Bakers', [guildMember(LEAD, 0), guildMember(WEBBY, 4)], { power: [0xff, 0, 0, 0, 0x10000] });
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, [bakers]), writeGuild(SELF_ID, bakers)]));
  await openGuild(page);
  const check = page.locator('.hud-guild [data-check="public-guild"]');
  await expect(check).toHaveAttribute('aria-checked', 'true');
  await check.click();
  await expect.poll(async () => (await hudTexts(page))?.lines ?? []).toContain('Only a Guild master can do it.');
  expect(sentOf(gateway, PacketType.GUILD_PUBLIC)).toHaveLength(0);
});

test('the Finder stays whole on the screen, above the task bar', async ({ page }) => {
  const script = scriptOf(false);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openFinder(page);
  gateway.pushCache(script.later([writeGuildFinderList(SELF_ID, [OPEN_GUILD, { ...OPEN_GUILD, guildId: 78, name: 'Longnamedguildofthewest', masterName: 'Kingpin' }])]));
  await expect(finderRows(page)).toHaveCount(2);
  const finder = (await page.locator('.hud-guild-finder').boundingBox())!;
  const view = page.viewportSize()!;
  expect(finder.x).toBeGreaterThanOrEqual(0);
  expect(finder.y).toBeGreaterThanOrEqual(0);
  expect(finder.x + finder.width).toBeLessThanOrEqual(view.width + 0.5);
  const bar = await page.locator('.hud-taskbar').first().boundingBox();
  const bottom = bar === null ? view.height : Math.min(view.height, bar.y);
  if (test.info().project.use.hasTouch === true) expect(finder.y + finder.height).toBeLessThanOrEqual(bottom + 0.5);
  else expect(finder.y + finder.height).toBeLessThanOrEqual(view.height + 0.5);
  // the column titles and the rows are not cut
  const cut = await page.locator('.hud-guild-finder-head [data-cell], .hud-guild-finder [data-guild] [data-cell]').evaluateAll((cells) =>
    cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent));
  expect(cut).toEqual([]);
  if (process.env.GUILD_SHOTS !== undefined) {
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${process.env.GUILD_SHOTS}/${test.info().project.name}-guild-finder.png` });
  }
  if (test.info().project.use.hasTouch === true) {
    // 2026-12-02 (phone-window-scale): at the phone's Window Size (phoneWindows.ts, Medium 0.8)
    expect((await finderRows(page).first().boundingBox())!.height).toBeGreaterThanOrEqual(36 * PHONE_WINDOW_SCALE - 0.5);
    await expect(page.locator('.hud-attack').first()).toBeHidden();
    await page.locator('.hud-guild-finder .hud-window-close').click();
    await expect(page.locator('.hud-attack').first()).toBeVisible();
  }
});
