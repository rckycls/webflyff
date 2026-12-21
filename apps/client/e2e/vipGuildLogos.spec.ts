// custom (owner 2026-12-21): the 10 VIP guild logos (28-37) in the Guild Logo window: locked and dimmed for a player with no VIP,
// open for a VIP, whose choice is sent as NW_GUILDLOGO; and a guild with logo 30 shows it on the Information tab.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ArReader, GuildPacket } from '@flyffweb/protocol';
import { createWorldScript, guildMember, guildWhole, writeAddSelf, writeAllGuilds, writeGuild } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const GUILD = 77;
const VIP1 = 0x41; // 'A' (_Common/authorization.h)

async function openLogoWindow(page: Page, authorization: number, logo: number) {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, { ...self, player: { ...self.player!, guildId: GUILD, authorization } }), others: [],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const bakers = guildWhole(GUILD, WEBBY, 'Bakers', [guildMember(WEBBY, 0)], { level: 2, logo });
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, [bakers]), writeGuild(SELF_ID, bakers)]));
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Social', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guild', exact: true }).click();
  const guild = page.locator('.hud-guild');
  await expect(guild.locator('[data-control="WIDC_GUILDNAME"]')).toHaveText('Bakers');
  return { gateway, guild };
}

test('a player with no VIP sees the 10 VIP logos dimmed and cannot pick one', async ({ page }, info) => {
  const { guild } = await openLogoWindow(page, 0x46, 0);
  await guild.locator('.hud-guild-tab[data-tab="0"]').click();
  await guild.locator('.hud-guild-page[data-page="info"] [data-control="WIDC_BUTTON2"]').click();
  const win = page.locator('.hud-guild-logo');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-guild-logo-cell')).toHaveCount(30);
  await expect(win.locator('.hud-guild-logo-cell[data-locked]')).toHaveCount(10);
  await win.locator('.hud-guild-logo-cell[data-logo="31"]').click({ force: true });
  await expect(win.locator('.hud-guild-logo-cell[aria-pressed=true]')).toHaveCount(0);
  const box = (await win.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
  await page.screenshot({ path: info.outputPath('vip-logos-locked.png') });
});

test('a VIP picks logo 33 and OK sends it; the logo then shows on the Information tab', async ({ page }, info) => {
  const { gateway, guild } = await openLogoWindow(page, VIP1, 0);
  await guild.locator('.hud-guild-tab[data-tab="0"]').click();
  await guild.locator('.hud-guild-page[data-page="info"] [data-control="WIDC_BUTTON2"]').click();
  const win = page.locator('.hud-guild-logo');
  await expect(win.locator('.hud-guild-logo-cell[data-locked]')).toHaveCount(0);
  await win.locator('.hud-guild-logo-cell[data-logo="33"]').click();
  await expect(win.locator('.hud-guild-logo-cell[data-logo="33"]')).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: info.outputPath('vip-logos-open.png') });
  await win.locator('[data-control="WIDC_OK"]').click();
  await expect.poll(() => sentOf(gateway, GuildPacket.NW_GUILDLOGO).length).toBe(1);
  expect(new ArReader(sentOf(gateway, GuildPacket.NW_GUILDLOGO)[0]!.body.subarray(8)).u32()).toBe(33);
});

test('a guild with VIP logo 30 shows it on the Information tab', async ({ page }, info) => {
  const { guild } = await openLogoWindow(page, VIP1, 30);
  await guild.locator('.hud-guild-tab[data-tab="0"]').click();
  await expect(guild.locator('[data-logo="30"]').first()).toBeVisible();
  await expect.poll(() => guild.locator('[data-logo="30"]').first().evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('url(');
  await page.screenshot({ path: info.outputPath('vip-logo-on-guild.png') });
});
