// custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter window against the pretend world server
// (docs/superpowers/plans/2026-11-29-pet-filter-2.md): from the Start menu (and U with a keyboard), its 35 boxes, Check All
// and Clear All, Apply keeping the filter and telling the World server (two DWORDs), and the kept filter (round 1's number
// too) sent on the next entry.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PacketType } from '@flyffweb/protocol';
import { createWorldScript, writeAddSelf, writePetFilterSaved } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const script = () => createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [] });

/** PET_FILTER's two DWORDs: after DPID_UNKNOWN and the type. */
const masks = (gateway: Awaited<ReturnType<typeof playGateway>>): Array<[number, number]> =>
  sentOf(gateway, PacketType.PET_FILTER).map((s) => [s.body.readUInt32LE(8), s.body.readUInt32LE(12)]);

async function openFromStart(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click(); // 2026-11-19: in the Systems folder
  await page.getByRole('menuitem', { name: 'Pet Filter' }).click();
  await expect(page.locator('.hud-pet-filter')).toBeVisible();
}

test('Pet Filter: the Start menu opens the 35 boxes; Apply keeps 3% and D cards, Keys and Egg and tells the World server', async ({ page, isMobile }, info) => {
  const gateway = await playGateway(page, script());
  await enterFlaris(page);
  await openFromStart(page);
  const win = page.locator('.hud-pet-filter');
  const checks = win.getByRole('checkbox');
  await expect(checks).toHaveCount(35);
  for (const box of await checks.all()) await expect(box).toHaveAttribute('aria-checked', 'false');
  await expect(win).toContainText('Choose the items you DO NOT want to pick up');
  // the whole window on screen, above the task bar, every check and button inside it
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  const bar = await page.locator('.hud-taskbar-strip').boundingBox();
  if (bar !== null) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5);
  const buttons = ['Apply', 'Check All', 'Clear All'].map((name) => win.getByRole('button', { name, exact: true }));
  for (const el of [...await checks.all(), ...buttons]) {
    const b = (await el.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
    expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 0.5);
  }
  // Apply, Check All and Clear All side by side, none over another
  const rects = await Promise.all(buttons.map(async (b) => (await b.boundingBox())!));
  for (const [i, a] of rects.entries()) {
    for (const b of rects.slice(i + 1)) expect(a.x + a.width <= b.x + 0.5 || b.x + b.width <= a.x + 0.5).toBe(true);
  }
  // no label runs into the next column: each check's words end inside its own box
  const overflow = await win.locator('.hud-six-frame').evaluateAll((els) => els.filter((el) => {
    const label = el.querySelector('.hud-radio-label');
    return label !== null && label.getBoundingClientRect().right > el.getBoundingClientRect().right + 1;
  }).map((el) => el.getAttribute('aria-label')));
  expect(overflow).toEqual([]);
  await page.screenshot({ path: info.outputPath('pet-filter.png') });
  // Check All, then Clear All
  await win.getByRole('button', { name: 'Check All', exact: true }).click();
  for (const c of await checks.all()) await expect(c).toHaveAttribute('aria-checked', 'true');
  await win.getByRole('button', { name: 'Clear All', exact: true }).click();
  for (const c of await checks.all()) await expect(c).toHaveAttribute('aria-checked', 'false');
  // nothing left behind is what the server starts with: nothing sent on entering
  expect(masks(gateway)).toEqual([]);
  for (const name of ['3% Cards', 'D Cards', 'Keys', 'Egg']) await win.getByRole('checkbox', { name, exact: true }).click();
  await expect(win.getByRole('checkbox', { name: '3% Cards', exact: true })).toHaveAttribute('aria-checked', 'true');
  // not sent before Apply
  expect(masks(gateway)).toEqual([]);
  await win.getByRole('button', { name: 'Apply' }).click();
  await expect(win).toBeHidden();
  // 3% Cards bit 16, D Cards 19, Keys 31; Egg 32, the second DWORD's first bit
  await expect.poll(() => masks(gateway), ON_FRAMES).toEqual([[0x80090000, 1]]);
  expect(await page.evaluate(() => localStorage.getItem('flyffweb.petFilter'))).toBe('["card3","cardD","keys","egg"]');
  // opened again (U with a keyboard): the kept filter checked
  if (isMobile) await openFromStart(page);
  else {
    await page.keyboard.press('u');
    await expect(win).toBeVisible();
  }
  for (const name of ['3% Cards', 'D Cards', 'Keys', 'Egg']) {
    await expect(win.getByRole('checkbox', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
  }
  // a change closed away is dropped, and nothing more is sent
  await win.getByRole('checkbox', { name: 'Scrolls', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(win).toBeHidden();
  expect(masks(gateway)).toEqual([[0x80090000, 1]]);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

test("Pet Filter: round 1's kept filter goes to the World server, as boxes, once the account has none saved", async ({ page }) => {
  // round 1 kept a number: FILTER_HPFOOD 1 | FILTER_QUESTITEM 8192
  await page.addInitScript(() => { localStorage.setItem('flyffweb.petFilter', String(1 | 8192)); });
  const s = script();
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  // 2026-12-03 (pet-filter-save): nothing goes before the World says what the account has saved
  await page.waitForTimeout(500);
  expect(masks(gateway)).toEqual([]);
  gateway.pushCache(s.later([writePetFilterSaved(SELF_ID, false, 0, 0)]));
  // none saved: the browser's copy, HP Food bit 0 and Quest Items bit 28, once (the World saves it for the account)
  await expect.poll(() => masks(gateway), ON_FRAMES).toEqual([[(1 | (1 << 28)) >>> 0, 0]]);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

// 2026-12-03 (owner: "pet filter settings not saving per account but per browser", pet-filter-save)
test('Pet Filter: the account\'s saved filter, from the World, wins over the browser\'s copy and is shown', async ({ page, isMobile }) => {
  await page.addInitScript(() => { localStorage.setItem('flyffweb.petFilter', '["scroll"]'); });
  const s = script();
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  // saved on the server: 3% Cards (bit 16), D Cards (19), Keys (31) and Egg (32)
  gateway.pushCache(s.later([writePetFilterSaved(SELF_ID, true, 0x80090000, 1)]));
  await expect.poll(() => page.evaluate(() => localStorage.getItem('flyffweb.petFilter')), ON_FRAMES)
    .toBe('["card3","cardD","keys","egg"]');
  // the World has it: nothing is sent back
  expect(masks(gateway)).toEqual([]);
  if (isMobile) await openFromStart(page);
  else {
    await page.keyboard.press('u');
    await expect(page.locator('.hud-pet-filter')).toBeVisible();
  }
  const win = page.locator('.hud-pet-filter');
  for (const name of ['3% Cards', 'D Cards', 'Keys', 'Egg']) {
    await expect(win.getByRole('checkbox', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
  }
  await expect(win.getByRole('checkbox', { name: 'Scrolls', exact: true })).toHaveAttribute('aria-checked', 'false');
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
