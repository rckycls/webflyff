// custom (owner 2026-12-20, "Extreme Armor"): BoBoChan's Create Extreme Armor (the safe upgrade's window), played against a
// scripted world server on the desktop and the phone: a piece and three tries put in, one Start, two fails and the success.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID, UltimateResult, UltimateState } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeUltimate, writeUpdateItem } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import {
  MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover, targetsOf,
} from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

/** Cruentus Suit (level 120), Valkaris Helmet (level 129), Shining Oricalkum, Diamond, Obsidian Stone, Scroll of SProtect. */
const SUIT = 22419;
const HELMET = 20650;
const CREATE = 0x8fff0230;
/** UI_ULTIMATE_PIERCING_SIZE (`CMover::UpdateItem`). */
const UI_ULTIMATE_PIERCING_SIZE = 13;
const EXARMOR_MENU = 9204;

const BATCH = [
  { objectId: 3, itemId: SUIT, count: 1, abilityOption: 10 },
  { objectId: 4, itemId: HELMET, count: 1, abilityOption: 10 },
  { objectId: 5, itemId: 2034, count: 20 },
  { objectId: 6, itemId: 2029, count: 12 },
  { objectId: 7, itemId: 26970, count: 8 },
  { objectId: 8, itemId: 10488, count: 20 },
];

function scriptOf(characterKey = 'MaFl_Bobochan', inventory: ReturnType<typeof newVagrantOwn>['inventory'] = BATCH): WorldScript {
  const own = newVagrantOwn();
  own.inventory = inventory;
  const npc = { ...julia, npc: { ...julia.npc!, characterKey } };
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddNpc(NPC_ID, npc)],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const bagCell = (page: Page, slot: number) => page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
const words = (gateway: Gateway, i: number): number[] => {
  const body = sentOf(gateway, CREATE)[i]!.body;
  const out: number[] = [];
  for (let at = 8; at + 4 <= body.length; at += 4) out.push(body.readUInt32LE(at));
  return out;
};

async function openMenu(page: Page, gateway: Gateway, id: number): Promise<void> {
  await tapMover(page, NPC_ID);
  const menu = page.locator('.hud-mover-menu');
  if (isPhone() && !(await menu.isVisible())) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (!(await menu.isVisible())) await tapMover(page, NPC_ID);
  }
  const entry = page.locator(`.hud-mover-menu [data-menu-entry="${id}"]`);
  await expect(entry).toBeEnabled(ON_FRAMES);
  await entry.click();
}

test('Create Extreme Armor: one Start tries the piece until it is Extreme', async ({ page }, info) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await openMenu(page, gateway, EXARMOR_MENU);
  const window = page.locator('.hud-smelt-safety');
  await expect(window).toBeVisible();
  await expect(window.locator('.hud-window-title')).toHaveText('Create Extreme Armor');
  const bag = page.locator('.hud-inventory');
  await expect(bag).toBeVisible();
  const put = async (slot: number): Promise<void> => {
    if (isPhone()) await bagCell(page, slot).tap();
    else await bagCell(page, slot).dblclick();
  };
  await put(3); // the suit
  // three tries: an Oricalkum, a Diamond and a Scroll of XProtect each (the desktop's Shift fills all ten at once)
  for (const slot of [5, 6, 8]) {
    if (isPhone()) for (let i = 0; i < 3; i++) await put(slot);
    else await bagCell(page, slot).dblclick({ modifiers: ['Shift'] });
  }
  await expect(window.locator('[data-control="MATERIAL2"][data-filled="true"]')).toHaveCount(1);
  await expect(window.locator('[data-control="SCROLL2_2"][data-filled="true"]')).toHaveCount(1);
  await shot('ex-armor-ready');
  await window.locator('[data-control="WIDC_BUTTON_START"]').click();
  for (let i = 0; i < 3; i++) {
    await expect.poll(() => sentOf(gateway, CREATE).length, { timeout: 15_000 }).toBe(i + 1);
    expect(words(gateway, i)).toEqual([3, 5, 6, 8]);
    if (i === 1) await shot('ex-armor-running');
    const made = i === 2;
    gateway.pushCache(script.later([
      ...(made ? [writeUpdateItem(SELF_ID, 3, UI_ULTIMATE_PIERCING_SIZE, 1)] : []),
      writeUltimate(SELF_ID, UltimateState.EXARMOR, made ? UltimateResult.SUCCESS : UltimateResult.FAILED),
    ]));
    await expect(window.locator(`[data-control="RESULT${i}"]`)).toHaveAttribute('data-result', made ? 'success' : 'failure');
  }
  await expect(page.getByText('Cruentus Suit (M) is now Extreme Armor!')).toBeVisible();
  await shot('ex-armor-done');

  await window.locator('.hud-window-close').click();
  if (!(await bag.isVisible())) await page.keyboard.press('i');
  await expect(bag).toBeVisible();
  if (isPhone()) await bagCell(page, 3).tap();
  else await bagCell(page, 3).hover();
  const details = bag.locator('.inventory-details');
  await expect(details.locator('.hud-item-tooltip-ultimate[alt="EX"]')).toBeVisible();
  await expect(details.locator('.hud-item-tooltip-socket')).toHaveCount(1);
  expect(sentOf(gateway, CREATE)).toHaveLength(3); // nothing more once it is Extreme
  await shot('ex-armor-tooltip');
});

// Jewel Setting takes the armor and its stone: a level 129 helmet and an Obsidian Stone, then the set slot in the tooltip.
/** Diamond's first ability jewel: the slot holds the stat rolled, whichever stone set it. */
const ABILITY = 2037;
const SETGEM = 0xf000f114;
const UI_ULTIMATE_PIERCING = 14;

test('Jewel Setting sets an Obsidian Stone in a level 129 Extreme armor', async ({ page }, info) => {
  const script = scriptOf('MaFl_Peach', [
    { objectId: 3, itemId: HELMET, count: 1, abilityOption: 10, ultimate: [0] },
    { objectId: 4, itemId: 26970, count: 2 },
  ]);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await openMenu(page, gateway, 52);
  const setting = page.locator('.hud-jewel-setting');
  await expect(setting).toBeVisible();
  const bag = page.locator('.hud-inventory');
  if (!(await bag.isVisible())) await page.keyboard.press('i');
  // the armor is dragged in on the desktop and tapped on the phone, as a weapon is; then the stone
  if (isPhone()) await bagCell(page, 3).tap();
  else await bagCell(page, 3).dragTo(setting.locator('[data-control="WIDC_CUSTOM1"]'));
  if (isPhone()) await bagCell(page, 4).tap();
  else await bagCell(page, 4).dblclick();
  await expect(setting.locator('[data-socket="usable"] img')).toBeVisible();
  await expect(setting.locator('[data-control="WIDC_CUSTOM1"] img')).toBeVisible();
  await shot('ex-jewel-setting');
  await setting.locator('[data-control="WIDC_START"]').click();
  await expect.poll(() => sentOf(gateway, SETGEM).length, { timeout: 15_000 }).toBe(1);
  gateway.pushCache(script.later([
    writeUpdateItem(SELF_ID, 3, UI_ULTIMATE_PIERCING, (ABILITY << 16) | 0),
    writeUltimate(SELF_ID, UltimateState.SETGEM, UltimateResult.SUCCESS),
  ]));
  await expect(page.locator('.hud-message:visible .hud-message-text')).toHaveText('Jewel creation succeeded!');
  await page.locator('.hud-message:visible [data-button="ok"]').click();
  if (!(await bag.isVisible())) await page.keyboard.press('i');
  if (isPhone()) await bagCell(page, 3).tap();
  else await bagCell(page, 3).hover();
  const details = bag.locator('.inventory-details');
  await expect(details.locator(`.hud-item-tooltip-socket[data-jewel="${ABILITY}"] img`)).toBeVisible();
  await shot('ex-jewel-tooltip');
});
