// 2026-11-30: the guild window in V15's look (docs/2026-11-30-guild-window.md), desktop and phone: the tabs of a guild
// of sixteen with a notice of several lines. With `GUILD_SHOTS` set to a folder, each tab's picture (and on the phone the
// whole screen) is saved there, for the before/after pictures.
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { GuildPacket } from '@flyffweb/protocol';
import type { PlayerDataRecord } from '@flyffweb/protocol';
import { createWorldScript, guildMember, guildWhole, writeAddSelf, writeAllGuilds, writeGuild, writeQueryPlayerData } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const GUILD = 77;
const OTHERS = Array.from({ length: 15 }, (_, i) => 70002 + i);
const NAMES = ['Lead', 'Bread', 'Crust', 'Dough', 'Yeast', 'Flour', 'Rye', 'Bagel', 'Scone', 'Muffin', 'Pretzel', 'Brioche', 'Focaccia', 'Ciabatta', 'Pita'];
const shots = process.env.GUILD_SHOTS;
const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const guildWindow = (page: Page) => page.locator('.hud-guild');

async function shoot(page: Page, name: string): Promise<void> {
  if (shots === undefined) return;
  const project = test.info().project.name;
  await page.waitForTimeout(400);
  await guildWindow(page).screenshot({ path: path.join(shots, `${project}-${name}.png`) });
  if (isPhone()) await page.screenshot({ path: path.join(shots, `${project}-${name}-screen.png`) });
}

test('the guild window\'s six tabs', async ({ page }) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, { ...self, player: { ...self.player!, guildId: GUILD } }), others: [],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const bakers = guildWhole(GUILD, WEBBY, 'Bakers', [
    guildMember(WEBBY, 0), ...OTHERS.map((id, i) => guildMember(id, i < 2 ? 1 : i < 5 ? 2 : i < 9 ? 3 : 4, { alias: i % 3 === 0 ? 'Crumbs' : '' })),
  ], { level: 6, notice: 'Welcome to the Bakers!\nGuild hunt every Saturday at nine.\nBring potions and a good mood.\nAsk Lead for help.' });
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, [bakers]), writeGuild(SELF_ID, bakers)]));
  await expect.poll(() => sentOf(gateway, GuildPacket.QUERY_PLAYER_DATA2).length).toBeGreaterThan(0);
  const data = (level: number, job: number, login: number): PlayerDataRecord => ({ job, level, sex: 0, version: 1, login });
  gateway.pushCache(script.later([
    writeQueryPlayerData(SELF_ID, WEBBY, 'Webby', data(60, 6, 1)),
    ...OTHERS.map((id, i) => writeQueryPlayerData(SELF_ID, id, NAMES[i]!, data(20 + i * 5, [1, 2, 3, 4, 6, 7, 8, 9][i % 8]!, i % 4 === 3 ? 0 : 1))),
  ]));

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Social', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guild', exact: true }).click();
  await expect(guildWindow(page)).toBeVisible();
  await expect(guildWindow(page).locator('[data-control="WIDC_GUILDNAME"]')).toHaveText('Bakers');
  await page.waitForTimeout(2500);
  const pages = ['info', 'member', 'title', 'war', 'power', 'buffs'];
  for (let tab = 0; tab < pages.length; tab++) {
    await guildWindow(page).locator(`.hud-guild-tab[data-tab="${tab}"]`).click();
    await expect(guildWindow(page).locator(`.hud-guild-tab[data-tab="${tab}"]`)).toHaveAttribute('aria-pressed', 'true');
    if (tab === 1) await expect(guildWindow(page).locator('.hud-guild-member')).toHaveCount(16);
    await shoot(page, `${tab}-${pages[tab]}`);
  }
  // final review (2026-11-30): the window whole above the task bar on a phone, and the Public guild box a finger can hit
  // below its picture (the tab strip under it)
  if (isPhone()) {
    const box = (await guildWindow(page).boundingBox())!;
    const view = page.viewportSize()!;
    const bar = await page.locator('.hud-taskbar').first().boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual((bar === null ? view.height : Math.min(view.height, bar.y)) + 0.5);
    await guildWindow(page).locator('.hud-guild-tab[data-tab="0"]').click();
    const check = (await guildWindow(page).locator('[data-check="public-guild"]').boundingBox())!;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('[data-check]')?.getAttribute('data-check') ?? null,
      [check.x + 8, check.y + check.height + 4]);
    expect(hit).toBe('public-guild');
    // the six tab titles whole (custom, owner 2026-12-15: the sixth is Buffs)
    const cut = await guildWindow(page).locator('.hud-guild-tab').evaluateAll((tabs) =>
      tabs.filter((tab) => tab.scrollWidth > tab.clientWidth + 1).map((tab) => tab.textContent));
    expect(cut).toEqual([]);
  }
});
