// custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab against a scripted world server
// (docs/superpowers/specs/2026-12-15-guild-buffs-design.md, outer repo), desktop and phone: Webby (500), a Rookie of a
// level 20 guild, buys the Battle Banner for everybody. With `GUILD_SHOTS` set to a folder, the pictures are saved there.
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PacketType } from '@flyffweb/protocol';
import type { GuildBuffEntry, GuildBuffPurchase } from '@flyffweb/protocol';
import {
  createWorldScript, guildMember, guildWhole, newVagrantOwn, writeAddSelf, writeAllGuilds, writeGuild, writeGuildBuffState,
  writeQueryPlayerData, writeSetSkillState,
} from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500, LEAD = 70002, GUILD = 77;
const BATTLE = 20591;
const shots = process.env.GUILD_SHOTS;
if (shots !== undefined) test.use({ deviceScaleFactor: 2 });
const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const guildWindow = (page: Page) => page.locator('.hud-guild');

async function shoot(page: Page, name: string): Promise<void> {
  if (shots === undefined) return;
  await page.waitForTimeout(3000); // the window's pictures in
  const target = isPhone() ? page : guildWindow(page);
  await target.screenshot({ path: path.join(shots, `${name}-${isPhone() ? 'phone' : 'desktop'}.png`) });
}

const buffs = (left: readonly number[]): GuildBuffEntry[] =>
  left.map((secondsLeft, i) => ({ guildLevel: 10 * (i + 1), price: 1_000_000, secondsLeft }));
const now = Math.floor(Date.now() / 1000);
const BEFORE: GuildBuffPurchase[] = [
  { name: 'Lira', buff: 0, boughtAt: now - 1070, hours: 714 }, { name: 'Webby', buff: 1, boughtAt: now - 9000, hours: 168 },
  { name: 'Tomas', buff: 0, boughtAt: now - 80_000, hours: 1 }, { name: '', buff: 1, boughtAt: now - 84_000, hours: 1 },
  { name: 'Lira', buff: 0, boughtAt: now - 170_000, hours: 1 }, { name: 'Kestrel', buff: 0, boughtAt: now - 260_000, hours: 1 },
  { name: 'Webby', buff: 1, boughtAt: now - 350_000, hours: 1 }, { name: 'Tomas', buff: 0, boughtAt: now - 420_000, hours: 1 },
];

test('a Rookie buys the Battle Banner for the guild: asked once, paid once, up for everybody', async ({ page }) => {
  const own = newVagrantOwn();
  own.gold = 50_000_000;
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, others: [],
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, guildId: GUILD, own } }),
  });
  let bought = false;
  const state = () => writeGuildBuffState(SELF_ID, bought ? buffs([2530, 3600, 0]) : buffs([2530, 0, 0]),
    bought ? [{ name: 'Webby', buff: 1, boughtAt: now, hours: 24 }, ...BEFORE] : BEFORE);
  script.on('guildBuffAsk', () => [state()]);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const bakers = guildWhole(GUILD, LEAD, 'Bakers', [guildMember(LEAD, 0), guildMember(WEBBY, 4)],
    { level: 20, logo: 7, gold: 250_000, notice: 'Welcome to the Bakers!\nGuild hunt every Saturday at nine.' });
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, [bakers]), writeGuild(SELF_ID, bakers)]));
  gateway.pushCache(script.later([writeQueryPlayerData(SELF_ID, LEAD, 'Lira', { job: 6, level: 60, sex: 0, version: 1, login: 1 })]));

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Social', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Guild', exact: true }).click();
  await expect(guildWindow(page).locator('[data-control="WIDC_GUILDNAME"]')).toHaveText('Bakers');
  await expect(guildWindow(page).locator('[data-control="WIDC_GUILDLEVEL"]')).toHaveText('20 Sapphire');
  await shoot(page, 'web-info');
  expect(sentOf(gateway, PacketType.GUILD_BUFF_ASK)).toHaveLength(0);
  await guildWindow(page).locator('.hud-guild-tab', { hasText: 'Buffs' }).click();
  await expect.poll(() => sentOf(gateway, PacketType.GUILD_BUFF_ASK).length).toBe(1);

  const status = guildWindow(page).locator('.hud-guild-buff-status');
  // 2026-12-16: a buff that is up shows its time over a button that adds an hour
  await expect(status.nth(0)).toHaveText(/^1M penyaBuy1hr1d1w2wMax4[12]:\d\d left$/);
  await expect(status.nth(0).locator('button')).toBeEnabled();
  await expect(status.nth(1)).toHaveText('1M penyaBuy1hr1d1w2wMax');
  await expect(status.nth(2)).toHaveText('Guild level 30');
  // the tab's pictures, and every word of it whole
  await expect.poll(() => guildWindow(page).locator('.hud-guild-buff img').evaluateAll((imgs) =>
    imgs.map((img) => (img as HTMLImageElement).naturalWidth))).toEqual([32, 32, 32]);
  expect(await guildWindow(page).locator('.hud-guild-tab, .hud-guild-buff > div, .hud-guild-buff-row span').evaluateAll((all) =>
    all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent))).toEqual([]);
  if (isPhone()) {
    const box = (await guildWindow(page).boundingBox())!, view = page.viewportSize()!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
  }
  // the tab's parts keep clear of each other: the cards end above the heading, the list inside the window's page
  const bottom = async (selector: string): Promise<number> => Math.max(...await guildWindow(page).locator(selector)
    .evaluateAll((all) => all.map((e) => e.getBoundingClientRect().bottom)));
  const top = async (selector: string): Promise<number> => (await guildWindow(page).locator(selector).boundingBox())!.y;
  expect(await bottom('.hud-guild-buff-status')).toBeLessThanOrEqual(await top('.hud-guild-buff-heading'));
  expect(await bottom('.hud-guild-buff-list')).toBeLessThanOrEqual(await bottom('.hud-guild-page[data-page="buffs"]') + 0.5);
  await shoot(page, 'web-buffs');

  // the dropdown beside Buy (owner 2026-12-20): 1hr chosen, here 1d
  await expect(status.nth(1).locator('select')).toHaveValue('1');
  // nothing in the game may swallow the press that opens the list
  expect(await status.nth(1).locator('select').evaluate((select) => ['pointerdown', 'mousedown', 'touchstart', 'click'].filter((type) => {
    const press = new MouseEvent(type, { bubbles: true, cancelable: true });
    select.dispatchEvent(press);
    return press.defaultPrevented;
  }))).toEqual([]);
  await status.nth(1).locator('select').selectOption({ label: '1d' });
  await expect(status.nth(1).locator('.hud-guild-buff-cost')).toHaveText('24M penya');
  await status.nth(1).locator('button').click();
  const box = page.locator('.hud-message:visible');
  await expect(box.locator('.hud-message-text')).toHaveText('Buy 1 day of the Battle Banner for your whole guild for 24,000,000 penya?');
  expect(sentOf(gateway, PacketType.GUILD_BUFF_BUY)).toHaveLength(0);
  await box.locator('.hud-message-button[data-button="ok"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.GUILD_BUFF_BUY).length).toBe(1);
  await expect(status.nth(1).locator('button')).toBeDisabled();

  // the World: the buff on Webby, as on every member, and the state
  bought = true;
  gateway.pushCache(script.later([writeSetSkillState(SELF_ID, SELF_ID, 0, BATTLE, 0, 3_600_000), state()]));
  await expect(status.nth(1)).toHaveText(/^24M penyaBuy1hr1d1w2wMax(60:00|59:5\d) left$/);
  await expect(guildWindow(page).locator('.hud-guild-buff-row').first().locator('span').nth(1)).toHaveText('Webby');
  await expect(guildWindow(page).locator('.hud-guild-buff-row').first().locator('span').nth(2)).toHaveText('Battle Banner +1d');
  const icon = page.locator('.hud-buffs .hud-buff').first();
  await expect(icon).toHaveAttribute('title', /Battle Banner/, ON_FRAMES);
  expect(await icon.locator('img').getAttribute('src')).toMatch(/gbuff_battle/);
  const sent = sentOf(gateway, PacketType.GUILD_BUFF_BUY);
  expect(sent.map(({ body }) => [...body.subarray(8)])).toEqual([[1, 24, 0]]);
});
