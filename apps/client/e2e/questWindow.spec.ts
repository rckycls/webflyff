// The quest window as V15 draws it (2026-11-11, the owner's request; docs/2026-11-11-quest-window-research.md), against the
// pretend servers: in the middle of the screen, the tab strip under the tree, the chosen quest's text blue, the detail at
// the list's right edge with no title, the filter's combo box closing the detail. On the phone: the phone's Window Size (phoneWindows.ts), the list
// centred and then the list and its detail centred together above the task bar, 14 px text, finger-sized press areas, and
// a tree that scrolls by finger (the desktop's wheel moves it a row).

import { expect, test } from '@playwright/test';
import { PHONE_WINDOW_SCALE } from '../src/world/hud/phoneWindows';
import type { Page } from '@playwright/test';
import type { OwnQuest } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

const quest = (id: number, kills = 0): OwnQuest => ({ id, state: 0, time: 0, kills: [kills, 0], patrol: false, dialog: false });
/** General quests of the real catalog (Flaris's and others), enough to fill the tree more than once. */
const MANY = [1, 3, 4, 7, 8, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32];

async function enter(page: Page, quests: OwnQuest[]): Promise<void> {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: { ...newVagrantOwn(), quests } } }),
    others: [],
  });
  await playGateway(page, script);
  await enterFlaris(page);
}

async function openQuests(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile) {
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Quest Diary', exact: true }).click();
  } else {
    await page.keyboard.press('KeyQ');
  }
}

const fontSize = (page: Page, selector: string): Promise<number> =>
  page.locator(selector).first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize));

test('quest window: V15\'s look in the middle; on a phone the Window Size, the pair centred, 14 px text', async ({ page, isMobile }) => {
  await enter(page, [quest(151, 3)]);
  await openQuests(page, isMobile);
  const list = page.locator('.hud-quests');
  await expect(list).toBeVisible();
  // 2026-12-02 (phone-window-scale): a phone's windows at its Window Size (Medium 0.8), or less so that the list fits
  const scale = isMobile ? await list.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a) : 1;
  expect(scale).toBeLessThanOrEqual(isMobile ? PHONE_WINDOW_SCALE : 1);
  const layer = await list.evaluate((el) => {
    const r = el.parentElement!.getBoundingClientRect();
    return { x: r.x, width: r.width };
  });
  const bar = (await page.locator('.hud-taskbar-strip').boundingBox())!;
  let box = (await list.boundingBox())!;
  // in the middle (MoveParentCenter), above the task bar
  expect(Math.abs(box.width - 336 * scale)).toBeLessThanOrEqual(1);
  expect(Math.abs(box.x + box.width / 2 - (layer.x + layer.width / 2))).toBeLessThanOrEqual(2);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 1);

  // Scenario first; the strip under the tree; the header bar of WndEditTile200
  await expect(list.locator('[data-quest-tab="6000"]')).toHaveAttribute('aria-pressed', 'true');
  const strip = (await list.locator('.quest-tab-strip').boundingBox())!;
  const tree = (await list.locator('.quest-tree').boundingBox())!;
  expect(strip.y).toBeGreaterThanOrEqual(tree.y + tree.height - 1);
  await expect(list.locator('.quest-header')).toHaveText('Quest List');

  // the chosen quest's text turns blue (no bar), and its detail docks at the list's right edge less 2 px, untitled
  await list.locator('[data-quest-tab="6001"]').click();
  const title = list.locator('[data-quest-id="151"] .quest-title');
  await title.click();
  expect(await title.evaluate((el) => getComputedStyle(el).color)).toBe('rgb(0, 0, 255)');
  expect(await title.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
  const detail = page.locator('.hud-quest-detail');
  await expect(detail).toBeVisible();
  await expect(detail.locator('.hud-window-title')).toHaveText('');
  await expect(detail.locator('.quest-header')).toHaveText(['Quest Contents', 'Requirement', 'Reward']);
  await expect(detail.locator('.quest-conditions')).toContainText('Defeat Small Aibatt (3/10)');
  box = (await list.boundingBox())!;
  const side = (await detail.boundingBox())!;
  expect(Math.abs(side.x - (box.x + 334 * scale))).toBeLessThanOrEqual(1.5);
  expect(Math.abs(side.y - box.y)).toBeLessThanOrEqual(1);
  expect(side.y + side.height).toBeLessThanOrEqual(bar.y + 1);
  expect(side.x + side.width).toBeLessThanOrEqual(page.viewportSize()!.width + 1);
  if (isMobile) {
    // the list and its detail centred together
    expect(Math.abs((box.x + side.x + side.width) / 2 - (layer.x + layer.width / 2))).toBeLessThanOrEqual(2);
    for (const selector of ['.hud-quests .quest-title', '.hud-quests .quest-filter-field', '.hud-quests .hud-tab-title',
      '.hud-quests .quest-header .hud-res-static-text', '.quest-contents', '.quest-conditions .quest-row', '.quest-rewards']) {
      expect(await fontSize(page, selector), selector).toBeGreaterThanOrEqual(14);
    }
    // a finger's press a little under the remove button's picture still lands on it
    const remove = (await list.locator('.quest-remove').boundingBox())!;
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('quest-remove') === true,
      { x: remove.x + remove.width / 2, y: remove.y + remove.height + 4 });
    expect(hit).toBe(true);
  }

  // the filter: a combo box whose list opens under it; a new filter closes the detail (WndQuest.cpp:1230-1234)
  await list.locator('.quest-filter-field').click();
  await expect(list.locator('.quest-filter-list')).toBeVisible();
  await list.locator('.quest-filter-list [data-filter="all"]').click();
  await expect(list.locator('.quest-filter-list')).toBeHidden();
  await expect(list.locator('.quest-filter-field')).toHaveText('All Quests');
  await expect(detail).toBeHidden();
  if (isMobile) {
    // alone again, the list goes back to the middle
    box = (await list.boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - (layer.x + layer.width / 2))).toBeLessThanOrEqual(2);
  }

  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

test('quest window: the tree scrolls, a row a wheel step on the desktop, by finger on a phone', async ({ page, isMobile }) => {
  await enter(page, MANY.map((id) => quest(id)));
  await openQuests(page, isMobile);
  const list = page.locator('.hud-quests');
  await expect(list).toBeVisible();
  await list.locator('[data-quest-tab="6001"]').click();
  const tree = list.locator('.quest-tree');
  await expect.poll(() => tree.locator('[data-quest-id]').count()).toBeGreaterThan(20);
  expect(await tree.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
  const box = (await tree.boundingBox())!;
  if (isMobile) {
    // a finger dragged up over the rows (touch events, as controls.spec.ts drives the joystick; CDP's
    // synthesizeScrollGesture does not scroll an element inside this page, so it proves nothing either way)
    const session = await page.context().newCDPSession(page);
    const x = Math.round(box.x + box.width / 2), y = Math.round(box.y + box.height * 0.75);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
    for (let i = 1; i <= 8; i++) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y - i * 15, id: 1 }] });
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect.poll(() => tree.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    // a drag over the rows opens no quest
    await expect(page.locator('.hud-quest-detail')).toBeHidden();
    // the thumb follows the words
    await expect(list.locator('.quest-page .hud-res-scroll-thumb')).toBeVisible();
  } else {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.wheel(0, 100);
    await expect.poll(() => tree.evaluate((el) => el.scrollTop)).toBe(16);
  }
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
