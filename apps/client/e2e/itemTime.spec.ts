// 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): V15's Item Time window
// (`CWndCommItem`, APP_COMM_ITEM) against the pretend world server: J, the Start menu's Duration line and, on a phone, the
// Duration shortcut open it; it lists the premium timers (SM modes) by their type, then the cash shop item buffs by type
// and id, an ES scroll's kind one row of its clocks; the times count down; a row's tooltip under the mouse or a finger.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeSmMode } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(150_000);

/** `SM_SHOUT15` 4 (Full Shout 15, 10212) and `SM_REVIVAL` 20 (the Scroll of Blessing, 10430): `_ADDSMMODE::dwSMItemID`. */
const SM_SHOUT15 = 4;
const SM_REVIVAL = 20;

/** Webby with the item buffs kept over a log-out: two ES scrolls of kind A, the Scroll of Return, SProtect; and a skill's. */
function scriptFor() {
  const own = newVagrantOwn();
  own.buffs = [
    { buffType: 0, id: 26205, level: 1, timeLeft: 3_000_000 }, // Scroll of Amplification ES20: 50 min
    { buffType: 0, id: 26206, level: 1, timeLeft: 1_500_000 }, // ES1, the same kind: 25 min
    { buffType: 0, id: 10469, level: 1, timeLeft: 14_400_000 }, // Scroll of Return
    { buffType: 0, id: 10464, level: 1, timeLeft: 3_600_000 }, // Scroll of SProtect
    { buffType: 1, id: 317, level: 2, timeLeft: 3_000_000 }, // a skill's (BUFF_SKILL): not listed
  ];
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [],
  });
}

const errorsOf = async (page: Page): Promise<unknown[]> => (await page.evaluate(() => window.__client!.stats())).errors;
const rowText = (page: Page, i: number, part: 'name' | 'left') => page.locator('.hud-item-time-row').nth(i).locator(`.hud-item-time-${part}`);

test('J, the Start menu and the phone shortcut open the Item Time window: SM timers, then item buffs, counting down', async ({ page, isMobile }, info) => {
  const script = scriptFor();
  const gateway = await playGateway(page, script);
  // custom (owner 2026-12-14): the Duration shortcut is not one of the first 12: ticked here, as the Top Icons page keeps it
  await page.addInitScript(() => localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ shortcuts: ['itemTime'] })));
  await enterFlaris(page);
  gateway.pushCache(script.later([writeSmMode(SM_REVIVAL, 3600), writeSmMode(SM_SHOUT15, 1199)]));
  const itemTime = page.locator('.hud-item-time');
  if (isMobile) {
    // the phone has no J: the Duration shortcut at the top right
    await page.getByRole('toolbar', { name: 'Window shortcuts' }).getByRole('button', { name: 'Duration', exact: true }).tap();
  } else {
    await page.keyboard.press('j');
    await expect(itemTime).toBeVisible();
    await page.keyboard.press('j');
    await expect(itemTime).toBeHidden();
    // the Start menu's Systems folder, after the Item Directory
    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
    await page.getByRole('menu', { name: 'Systems' }).getByRole('menuitem', { name: 'Duration', exact: true }).click();
  }
  await expect(itemTime).toBeVisible();
  await expect(itemTime.locator('.hud-item-time-tabs')).toHaveText('Time Left');
  const rows = page.locator('.hud-item-time-row');
  await expect(rows).toHaveCount(5, ON_FRAMES);
  expect(await rows.locator('.hud-item-time-name').allTextContents()).toEqual([
    'Full Shout 15', 'Scroll of Blessing', 'Scroll of SProtect', 'Scroll of Return', 'Scroll of Amplification ES20',
  ]);
  // Full Shout's time left; Blessing's, SProtect's and Return's texts (TID_GAME_COND_USE, _DEMOL_USE, TID_TOOLTIP_RETURN_USE);
  // the ES kind's two clocks, the map's order
  await expect(rowText(page, 0, 'left')).toHaveText(/^19m5\ds$/);
  await expect(rowText(page, 1, 'left')).toHaveText('Takes effect when player dies.');
  await expect(rowText(page, 2, 'left')).toHaveText('Effective after refining');
  await expect(rowText(page, 3, 'left')).toHaveText('Return to your former position.');
  await expect(rowText(page, 4, 'left')).toHaveText(/^0:(49|50):\d\d \/ 0:(24|25):\d\d $/);
  // custom (owner 2026-12-08, "Yes, widen it"): every name and time fits whole, none cut at the window's edge
  const cut = await rows.locator('.hud-item-time-name, .hud-item-time-left')
    .evaluateAll((lines) => lines.filter((l) => l.scrollWidth > l.clientWidth).map((l) => l.textContent));
  expect(cut).toEqual([]);
  // the icons, Client/Item's
  await expect(rows.first().locator('.hud-item-time-icon')).toHaveAttribute('src', /itm_chrsysscrshoutf/);
  // the times count down
  const before = await rowText(page, 0, 'left').textContent();
  await expect.poll(() => rowText(page, 0, 'left').textContent(), ON_FRAMES).not.toBe(before);
  const kind = isMobile ? 'phone' : 'desktop';
  await page.screenshot({ path: info.outputPath(`item-time-${kind}.png`) });

  // a row's tooltip: the name, its time, its use (under the mouse; a finger's tap on a phone)
  const tip = page.locator('.hud-item-time-tooltip');
  if (isMobile) await rows.nth(4).tap();
  else await rows.nth(4).hover();
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('Scroll of Amplification ES20');
  await expect(tip).toContainText('1h'); // the scroll's whole time (dwSkillTime 3600000)
  await page.screenshot({ path: info.outputPath(`item-time-${kind}-tooltip.png`) });
  if (isMobile) await rows.nth(4).tap();
  else await page.mouse.move(2, 300);
  await expect(tip).toBeHidden();
  expect(await errorsOf(page)).toEqual([]);
});

test('the Item Time window is empty with nothing active', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the window is the same on the phone');
  const own = newVagrantOwn();
  await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [],
  }));
  await enterFlaris(page);
  await page.keyboard.press('j');
  await expect(page.locator('.hud-item-time')).toBeVisible();
  await page.waitForTimeout(500); // frames run: still nothing
  await expect(page.locator('.hud-item-time-row')).toHaveCount(0);
  expect(await errorsOf(page)).toEqual([]);
});
