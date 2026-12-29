// custom (owner 2026-12-29): the Combine Stone against the pretend world server (docs/2026-12-29-combine-stone.md): a
// double-click on the stone in the bag (a phone's tap and Use) opens the Combine window with the stone in its slot, two
// blessed suits go in from the bag, a hat and a suit with no blessing are refused in a line on the screen, the three boxes of words, the
// Yes/No box, COMBINE_BLESSING 0x8fff0272 sent, the World's answer drawn (both pieces leave their slots, the main suit holds
// both lines), and the window closing when the stone stack is used up. From the task bar the Combine window and the transfer
// windows close each other.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID, ShortcutKind } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeTaskBar, writeUpdateItem, writeUpdateItemEx } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

/** `II_ARM_M_CLO_CAT01SUIT`, `II_ARM_F_CLO_CAT01SUIT` (`PARTS_CLOTH`) and `II_ARM_M_CLO_CAT01HAT` (`PARTS_HAT`). */
const SUIT_M = 10332, SUIT_F = 10336, HAT_M = 10331;
const COMBINE_STONE = 20787, TRANSFER_PIERCE = 20998;
const COMBINE_BLESSING = 0x8fff0272;
const UI_NUM = 0, UI_RANDOMOPTITEMID = 10;
/** One option as `SetParam` packs it: dst << 10 | adj, at bit 8 + 18 * place (DST_STR 1, DST_DEX 2). */
const line = (dst: number, adj: number, place = 0): bigint => ((BigInt(dst) << 10n) | BigInt(adj)) << BigInt(8 + 18 * place);
const STR_35 = line(1, 35), DEX_20 = line(2, 20);
const BOTH = STR_35 | line(2, 20, 1);

function script() {
  const own = newVagrantOwn();
  own.inventory = [
    { objectId: 3, itemId: SUIT_M, count: 1, randomOption: STR_35 },
    { objectId: 4, itemId: SUIT_F, count: 1, randomOption: DEX_20 },
    { objectId: 5, itemId: HAT_M, count: 1, randomOption: STR_35 },
    { objectId: 6, itemId: SUIT_M, count: 1 },
    { objectId: 7, itemId: COMBINE_STONE, count: 2 },
    { objectId: 8, itemId: TRANSFER_PIERCE, count: 1 },
  ] as typeof own.inventory;
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
/** The packets' three DWORDs, after DPID_UNKNOWN and the type. */
const words = (gateway: Gateway): number[][] => sentOf(gateway, COMBINE_BLESSING).map((s) => [8, 12, 16].map((at) => s.body.readUInt32LE(at)));

async function openBag(page: Page): Promise<void> {
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).click();
  else await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory [data-bag-slot="0"]')).toBeVisible(ON_FRAMES);
}

/** A bag item pressed as the player does: the desktop's double-click, the phone's tap. */
async function putIn(page: Page, slot: number): Promise<void> {
  const cell = page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
  if (isPhone()) await cell.tap();
  else await cell.dblclick();
}

/** The stone used from the bag: the desktop's double-click; on a phone its card's Use. */
async function useStone(page: Page, slot: number): Promise<void> {
  const cell = page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
  if (!isPhone()) {
    await cell.dblclick();
    return;
  }
  await cell.tap();
  await page.locator('[data-item-action="use"]').tap();
}

async function expectOnScreen(page: Page, win: Locator): Promise<void> {
  const box = (await win.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y).toBeGreaterThanOrEqual(0);
  const bar = await page.locator('.hud-taskbar-strip').boundingBox();
  if (bar !== null) expect(box.y + box.height).toBeLessThanOrEqual(bar.y + 0.5);
}

test('Combine: the stone opens its window; two blessed suits go in, a hat and a plain suit do not; Yes sends the three ids; the answer is drawn', async ({ page }, info) => {
  const s = script();
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  await openBag(page);
  await useStone(page, 7);
  const win = page.locator('.hud-combine');
  const filled = win.locator('[data-slot][data-filled]');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Combine');
  await expect(filled).toHaveCount(1); // the stone, put in by itself
  await expect(win.locator('[data-slot="2"] img')).toHaveAttribute('alt', 'Combine Stone');
  await expect(page.locator('.hud-inventory')).toBeVisible();
  await expect(win.locator('[data-control="WIDC_AFTER"] .hud-combine-line')).toHaveText(['No blessing']);

  // the info button: left of the X on its line, apart from it; a press shows How it works, a second press hides it
  const infoButton = win.locator(':scope > .hud-window-help');
  const helpBox = page.locator('.hud-combine-help');
  const infoAt = (await infoButton.boundingBox())!, closeAt = (await win.locator(':scope > .hud-window-close').boundingBox())!;
  expect(infoAt.x + infoAt.width).toBeLessThanOrEqual(closeAt.x + 0.5);
  expect(closeAt.x - (infoAt.x + infoAt.width)).toBeLessThan(24);
  expect(Math.abs(infoAt.y - closeAt.y)).toBeLessThan(1);
  expect(await infoButton.evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('buttwndhelp');
  await infoButton.click();
  await expect(helpBox).toBeVisible();
  await expect(helpBox.locator('.hud-window-title')).toHaveText('How it works');
  await expect(helpBox.locator('[data-control="WIDC_TEXT1"]')).toContainText('Put the piece to keep in Main.');
  await expect(helpBox.locator('[data-control="WIDC_TEXT1"]')).toContainText('Main keeps its look and its own stats');
  // all its words are in view: the box of words needs no scroll
  expect(await helpBox.locator('.hud-res-text-body').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
  await expectOnScreen(page, helpBox);
  await expect(win).toBeVisible();
  // nothing lies over the box: its middle is its own (a phone shows it over the Combine panel and the bag)
  expect(await helpBox.evaluate((el) => {
    const at = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(at.left + at.width / 2, at.top + at.height / 2));
  })).toBe(true);
  await page.screenshot({ path: info.outputPath('combine-help.png') });
  if (info.project.name === 'phone') await helpBox.locator('[data-control="WIDC_CLOSE"]').click();
  else {
    // a PC shows it beside the Combine window, clear of it: the info button is still in reach and hides it again
    const boxAt = (await helpBox.boundingBox())!, winAt = (await win.boundingBox())!;
    expect(boxAt.x >= winAt.x + winAt.width || boxAt.x + boxAt.width <= winAt.x).toBe(true);
    await infoButton.click();
  }
  await expect(helpBox).toBeHidden();
  await expect(win).toBeVisible();

  await putIn(page, 6); // a suit with no blessing: refused, in a line on the screen
  await expect(page.locator('.hud-messages')).toContainText('This piece has no blessing.', ON_FRAMES);
  await expect(filled).toHaveCount(1);
  await putIn(page, 3);
  await expect(filled).toHaveCount(2);
  await expect(win.locator('[data-control="WIDC_MAIN"] .hud-combine-line')).toHaveText(['STR +35']);
  expect(await win.locator('[data-control="WIDC_MAIN"] .hud-combine-line').first().evaluate((el) => getComputedStyle(el).color)).toBe('rgb(0, 0, 255)');
  await putIn(page, 5); // a hat beside a suit: refused, in a line on the screen
  await expect(page.locator('.hud-messages')).toContainText('Both pieces must be of the same kind: suit with suit, hat with hat, and so on.', ON_FRAMES);
  await expect(filled).toHaveCount(2);
  await putIn(page, 4);
  await expect(filled).toHaveCount(3);
  await expect(win.locator('[data-control="WIDC_SECOND"] .hud-combine-line')).toHaveText(['DEX +20']);
  await expect(win.locator('[data-control="WIDC_AFTER"] .hud-combine-line')).toHaveText(['STR +35', 'DEX +20']);
  // each slot's name is under its slot, centred on it
  for (const [slot, name] of [['WIDC_STATIC5', 'WIDC_STATIC1'], ['WIDC_STATIC6', 'WIDC_STATIC2'], ['WIDC_STATIC7', 'WIDC_STATIC3']] as const) {
    const cell = (await win.locator(`[data-control="${slot}"]`).first().boundingBox())!;
    const word = (await win.locator(`[data-control="${name}"]`).first().boundingBox())!;
    expect(word.y).toBeGreaterThanOrEqual(cell.y + cell.height - 1);
    expect(Math.abs(word.x + word.width / 2 - (cell.x + cell.width / 2))).toBeLessThanOrEqual(2);
  }
  await expectOnScreen(page, win);
  await page.screenshot({ path: info.outputPath('combine-window.png') });

  const combine = win.locator('[data-control="WIDC_COMBINE"] button');
  await combine.click();
  const confirm = page.locator('.hud-combine-confirm');
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText('The second piece and 1 Combine Stone are used up. The main piece gets both blessings. Combine?');
  await expect(confirm.getByRole('checkbox')).toHaveCount(0); // no "Don't ask again"
  await page.screenshot({ path: info.outputPath('combine-confirm.png') });
  await confirm.locator('[data-control="WIDC_NO"]').click();
  await expect(confirm).toBeHidden();
  expect(words(gateway)).toEqual([]);
  await combine.click();
  await confirm.locator('[data-control="WIDC_YES"]').click();
  await expect(confirm).toBeHidden();
  await expect.poll(() => words(gateway), ON_FRAMES).toEqual([[7, 3, 4]]);
  await expect(combine).toBeDisabled();

  // the World's answer: the main suit holds both lines, the second suit is gone, one stone used; the window stays (one left)
  gateway.pushCache(s.later([
    writeUpdateItemEx(SELF_ID, 3, UI_RANDOMOPTITEMID, BOTH),
    writeUpdateItem(SELF_ID, 4, UI_NUM, 0),
    writeUpdateItem(SELF_ID, 7, UI_NUM, 1),
  ]));
  await expect(filled).toHaveCount(1, ON_FRAMES);
  await expect(win).toBeVisible();
  await expect(win.locator('[data-slot="2"] img')).toHaveAttribute('alt', 'Combine Stone');
  await expect(win.locator('[data-control="WIDC_AFTER"] .hud-combine-line')).toHaveText(['No blessing']);
  await expect(combine).toBeEnabled();
  await page.screenshot({ path: info.outputPath('combine-done.png') });

  // the last stone used: the window closes, and the main suit's tooltip shows both blessing lines
  gateway.pushCache(s.later([writeUpdateItem(SELF_ID, 7, UI_NUM, 0)]));
  await expect(win).toBeHidden(ON_FRAMES);
  const cell = page.locator('.hud-inventory [data-bag-slot="3"]');
  if (isPhone()) await cell.tap();
  else await cell.hover();
  const tip = page.locator('.hud-item-tooltip-text').filter({ hasText: 'STR +35' });
  await expect(tip).toBeVisible(ON_FRAMES);
  await expect(tip).toContainText('DEX +20');
  await page.screenshot({ path: info.outputPath('combine-tooltip.png') });
});

test('from the task bar, the Combine window and a transfer window close each other', async ({ page }) => {
  test.skip(isPhone(), 'the task bar keys are the desktop\'s; the same code runs on a phone');
  const s = script();
  const gateway = await playGateway(page, s);
  await enterFlaris(page);
  gateway.pushCache(s.later([writeTaskBar(SELF_ID, {
    applets: [], queue: [], actionPoint: 0,
    items: [7, 8].map((id, slot) => ({ bar: 0, slot, shortcut: { kind: ShortcutKind.ITEM, id, type: 0, index: 0, userId: 0, data: 1, text: '' } })),
  })]));
  const combine = page.locator('.hud-combine'), transfer = page.locator('.hud-transfer-pierce');
  await expect(page.locator('.hud-slot[data-row="item"][data-slot="1"]')).toHaveAttribute('data-kind', 'item', ON_FRAMES);
  await page.keyboard.press('F1');
  await expect(combine).toBeVisible(ON_FRAMES);
  await page.keyboard.press('F2');
  await expect(transfer).toBeVisible(ON_FRAMES);
  await expect(combine).toBeHidden();
  await page.keyboard.press('F1');
  await expect(combine).toBeVisible(ON_FRAMES);
  await expect(transfer).toBeHidden();
  expect(words(gateway)).toEqual([]);
});
