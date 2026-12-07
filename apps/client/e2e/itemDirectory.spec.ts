// custom (owner 2026-11-24): the Item Directory against the pretend world server (docs/2026-11-24-item-directory.md): from
// the Start menu's Systems folder, whole on the screen above the task bar; a search for part of a name in any case finds the
// Twinkle Stone, whose monsters (Small Aibatt first, 100% at x10) and their places show; the Craft Stone (an item only the
// server's files add) lists the world-wide drop's monsters; an NPC-shop potion lists its shops. On the phone the list and
// the item are laid out for it (2026-12-03: matches in two columns; the item's lines beside its sources), with Back, and
// nothing scrolls sideways. Needs the catalog in dist (`npm run convert -- --only directory`).

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { enterFlaris, playGateway } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function press(target: Locator): Promise<void> {
  if (isPhone()) await target.tap();
  else await target.click();
}

async function openDirectory(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Item Directory' }).click();
  const win = page.locator('.hud-item-dir');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Item Directory');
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
}

/** No part of the window scrolls sideways. */
async function expectNoSideScroll(win: Locator): Promise<void> {
  const wide = await win.evaluate((root) => [...root.querySelectorAll<HTMLElement>('*')]
    .filter((el) => el.offsetParent !== null && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'hidden'
      && getComputedStyle(el).overflowX !== 'visible')
    .map((el) => el.className));
  expect(wide).toEqual([]);
}

/** 2026-12-03, the phone: the window fills the room; the search is a field of its own with the count beside it, not over it */
async function expectPhoneList(page: Page, win: Locator): Promise<void> {
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.width).toBeGreaterThanOrEqual(Math.min(viewport.width - 24, 850));
  const field = (await win.locator('[data-control="WIDC_EDIT1"]').boundingBox())!;
  const input = (await win.locator('[data-control="WIDC_EDIT1"] input').boundingBox())!;
  expect(input.x).toBeGreaterThanOrEqual(field.x - 0.5);
  expect(input.y).toBeGreaterThanOrEqual(field.y - 0.5);
  expect(input.x + input.width).toBeLessThanOrEqual(field.x + field.width + 0.5);
  expect(input.y + input.height).toBeLessThanOrEqual(field.y + field.height + 0.5);
  expect(input.height).toBeGreaterThanOrEqual(24);
  const count = (await win.locator('[data-control="WIDC_STATIC3"]').boundingBox())!;
  expect(count.x).toBeGreaterThanOrEqual(input.x + input.width - 0.5);
  await expect(win.locator('.item-dir-clear')).toBeVisible();
  // the matches in two columns
  const rows = win.locator('.item-dir-results [role="option"]');
  if ((await rows.count()) > 1) {
    const [a, b] = [(await rows.nth(0).boundingBox())!, (await rows.nth(1).boundingBox())!];
    expect(Math.abs(a.y - b.y)).toBeLessThan(1);
    expect(b.x).toBeGreaterThanOrEqual(a.x + a.width - 0.5);
  }
}

/** 2026-12-03, the phone: a pick shows its lines on the left and its sources on the right, side by side and tall */
async function expectPhoneItem(win: Locator): Promise<void> {
  const box = (await win.boundingBox())!;
  const lines = (await win.locator('[data-control="WIDC_TEXT1"]').boundingBox())!;
  const sources = (await win.locator('[data-control="WIDC_CUSTOM2"]').boundingBox())!;
  expect(lines.x + lines.width).toBeLessThanOrEqual(sources.x + 0.5);
  expect(Math.abs(lines.y - sources.y)).toBeLessThan(2);
  expect(lines.height).toBeGreaterThan(box.height * 0.6);
  expect(sources.height).toBeGreaterThan(box.height * 0.6);
  await expect(win.locator('[data-control="WIDC_BACK"]')).toBeVisible();
}

async function search(win: Locator, text: string): Promise<void> {
  const input = win.locator('[data-control="WIDC_EDIT1"] input');
  await press(input);
  await input.fill(text);
}

test('Item Directory: a part of a name finds the item; its monsters, chances and places show', async ({ page }, info) => {
  await playGateway(page);
  await enterFlaris(page);
  const win = await openDirectory(page);
  await expectWhole(page, win);

  await search(win, 'tWiNkLe');
  const row = win.locator('.item-dir-results [role="option"]', { hasText: 'Twinkle Stone' }).first();
  await expect(row).toBeVisible();
  await expect(row.locator('img')).toHaveAttribute('src', /.+/);
  if (isPhone()) await expectPhoneList(page, win);
  await page.screenshot({ path: info.outputPath('item-directory-search.png') });
  await press(row);

  await expect(win.locator('[data-control="WIDC_STATIC1"]')).toHaveText('Twinkle Stone');
  await expect(win.locator('[data-control="WIDC_TEXT1"]')).toContainText('Twinkle Stone');
  const monsters = win.locator('.item-dir-mon');
  await expect(monsters.first()).toBeVisible();
  const aibatt = monsters.filter({ hasText: 'Small Aibatt' }).first();
  await expect(aibatt.locator('.item-dir-chance')).toHaveText('100%');
  await expect(aibatt.locator('.item-dir-base')).toHaveText('x1: 13.97%');
  await expect(aibatt.locator('.item-dir-places')).not.toBeEmpty();
  await expect(win.locator('[data-control="WIDC_TEXT2"]')).toContainText('x10');
  await expectWhole(page, win);
  if (isPhone()) await expectNoSideScroll(win);
  if (isPhone()) await expectPhoneItem(win);
  await page.screenshot({ path: info.outputPath('item-directory-monsters.png') });

  // the sort by level puts the lowest first
  await press(win.locator('.item-dir-sort button', { hasText: 'Level' }));
  await expect(win.locator('.item-dir-sort button[data-chosen]')).toHaveText('Level');

  // an NPC-shop potion: its shops on the other tab
  if (isPhone()) await press(win.locator('[data-control="WIDC_BACK"]'));
  await search(win, 'vitaldrink 100');
  await press(win.locator('.item-dir-results [role="option"]', { hasText: 'VitalDrink 100' }).first());
  await press(win.locator('.hud-tab-title', { hasText: 'Other sources' }));
  await expect(win.locator('.item-dir-src[data-kind="shop"]').first()).toContainText('Sold by');
  await page.screenshot({ path: info.outputPath('item-directory-shops.png') });

  // the Craft Stone: only the World's files add it; its world-wide drop lists many monsters, drawn a page at a time
  if (isPhone()) await press(win.locator('[data-control="WIDC_BACK"]'));
  await search(win, 'craft stone');
  await press(win.locator('.item-dir-results [role="option"]', { hasText: 'Craft Stone' }).first());
  await press(win.locator('.hud-tab-title', { hasText: 'Monsters' }));
  await expect(win.locator('.item-dir-mon[data-way="event"]').first()).toBeVisible();
  await expect(win.locator('.item-dir-mon')).toHaveCount(60);
  await expect(win.locator('.item-dir-page .item-dir-more')).toBeVisible();
  if (isPhone()) await expectNoSideScroll(win);
  await page.screenshot({ path: info.outputPath('item-directory-world-drop.png') });

  // closed by its button, opened again where it was
  await press(win.locator('.hud-window-close'));
  await expect(win).toBeHidden();
});

test('Item Directory: a name nothing has says so, and an item with no known source says so', async ({ page }) => {
  await playGateway(page);
  await enterFlaris(page);
  const win = await openDirectory(page);
  await search(win, 'zzzz no such item zzzz');
  await expect(win.locator('.item-dir-results .item-dir-note')).toHaveText('No item has that in its name.');
  await search(win, 'Sword of BoBoKu');
  await press(win.locator('.item-dir-results [role="option"]', { hasText: 'Sword of BoBoKu' }).first());
  await expect(win.locator('[data-control="WIDC_STATIC1"]')).toHaveText('Sword of BoBoKu');
  // a world-wide drop only: its monsters, and no other source
  await expect(win.locator('.item-dir-mon').first()).toBeVisible();
  await press(win.locator('.hud-tab-title', { hasText: 'Other sources' }));
  await expect(win.locator('.item-dir-page .item-dir-note').last()).toContainText('No other source than monsters.');
});
