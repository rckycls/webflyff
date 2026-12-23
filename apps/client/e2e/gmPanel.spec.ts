// custom (owner 2026-12-23): the GM Panel against the pretend world server, on the desktop and the phone: opened from
// Start -> Systems, an item made, a bag item set and applied with the World's answer, a monster made, the GM's tools; an
// Event GM's shorter panel; and no line in a player's menu.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ArReader, NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf, writeUpdateItem, writeUpdateItemEx } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, MONSTER_ID, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

const ADMIN = 0x50, EVENT_GM = 0x4b, PLAYER = 0x46;
const CHAT = 0xff0000; // PACKETTYPE_CHAT
/** Cruentus Suit (level 120) and an Ultimate weapon of the same bag, a Perin beside them. */
const SUIT = 22419, PERIN = 26456;
const UI_AO = 3, UI_RAO = 4, UI_IR = 5, UI_PIERCING_SIZE = 6, UI_PIERCING = 7, UI_RANDOMOPTITEMID = 10; // _Common/Mover.h:67-74

function scriptOf(authorization: number): WorldScript {
  const own = newVagrantOwn();
  own.inventory = [{ objectId: 3, itemId: SUIT, count: 1 }, { objectId: 4, itemId: 22372, count: 1 }, { objectId: 5, itemId: PERIN, count: 5 }];
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, authorization, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddMonster(MONSTER_ID, aibatt)],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const press = (target: Locator): Promise<void> => (isPhone() ? target.tap() : target.click());
const lines = (gateway: Gateway): string[] => sentOf(gateway, CHAT).map((sent) => {
  const reader = new ArReader(sent.body); reader.bytes(8); return reader.string(1024);
});

async function openSystems(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click();
  await expect(page.getByRole('menuitem', { name: 'Item Directory' })).toBeVisible();
}

async function openPanel(page: Page): Promise<Locator> {
  await openSystems(page);
  await page.getByRole('menuitem', { name: 'GM Panel' }).click();
  const panel = page.locator('.hud-gm-panel');
  await expect(panel).toBeVisible();
  return panel;
}

/** The whole window on the screen, above the task bar, and no part of it scrolling sideways or written over its edge. */
async function expectWhole(page: Page, panel: Locator): Promise<void> {
  const box = (await panel.boundingBox())!, viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
  const wide = await panel.evaluate((root) => [...root.querySelectorAll<HTMLElement>('.gm-page, .gm-page *')]
    .filter((el) => el.offsetParent !== null && el.scrollWidth > el.clientWidth + 1 && !['B', 'SPAN', 'SELECT', 'INPUT'].includes(el.tagName))
    .map((el) => `${el.className} ${el.dataset.gm ?? ''}`));
  expect(wide).toEqual([]);
}

test('GM Panel: an administrator makes an item, sets one, makes a monster and uses the tools', async ({ page }, info) => {
  const script = scriptOf(ADMIN);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const panel = await openPanel(page);
  const gm = (name: string): Locator => panel.locator(`[data-gm="${name}"]`);
  const shot = (name: string): Promise<Buffer> => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await expect(panel.getByRole('tab')).toHaveText(['Create', 'Edit item', 'Monsters', 'GM tools', 'VIP Drops']);
  await expectWhole(page, panel);
  expect((await gm('item-search').boundingBox())!.height).toBeLessThan((await gm('tab-create').boundingBox())!.height + 4);
  await shot('1-create');

  await gm('item-search').fill('cruentus');
  await press(gm(`item-${SUIT}`));
  await gm('item-count').fill('3');
  await expectWhole(page, panel);
  await shot('2-create-search');
  await press(gm('create'));
  await expect.poll(() => lines(gateway)).toEqual([`/createitem ${SUIT} 3`]);

  await press(gm('tab-edit'));
  await expect(panel.locator('.gm-slot')).toHaveCount(2); // the Perin has nothing to set
  await press(gm('bag-3'));
  await gm('option').selectOption('10');
  await gm('element').selectOption('1');
  await gm('sockets').selectOption('4');
  await press(gm('cards-0'));
  await expect(panel.locator('.gm-chooser .gm-cell').first()).toBeVisible();
  await expectWhole(page, panel);
  await shot('3-edit-cards');
  const card = Number((await panel.locator('.gm-chooser .gm-cell').first().getAttribute('data-gm'))!.replace('choose-', ''));
  await press(gm(`choose-${card}`));
  await press(gm('fill'));
  await press(gm('done'));
  await press(gm('add-stat'));
  // the open list, in V15's look for a mouse (a phone shows its own)
  if (!isPhone()) {
    await gm('stat-0').click();
    const dex = gm('stat-0').locator('option', { hasText: /^DEX$/ });
    await expect(dex).toBeVisible();
    await dex.hover();
    await shot('4-list');
    await dex.click();
    await expect(gm('stat-0')).toHaveValue('2');
    await gm('stat-0').selectOption('1');
  }
  await gm('amount-0').fill('28');
  await expectWhole(page, panel);
  await shot('4-edit');
  await press(gm('apply'));
  await expect.poll(() => lines(gateway).slice(1)).toEqual([`/gmedit 3 10 1 10 4 ${card} ${card} ${card} ${card} -1`, '/gmstat 3 1 28']);
  // the World's answer, as GmEdit.cpp sends it
  gateway.pushCache(script.later([
    writeUpdateItem(SELF_ID, 3, UI_AO, 10), writeUpdateItem(SELF_ID, 3, UI_IR, 1), writeUpdateItem(SELF_ID, 3, UI_RAO, 10),
    writeUpdateItem(SELF_ID, 3, UI_PIERCING_SIZE, 4),
    ...[0, 1, 2, 3].map((i) => writeUpdateItem(SELF_ID, 3, UI_PIERCING, ((card << 16) | i) >>> 0)),
    writeUpdateItemEx(SELF_ID, 3, UI_RANDOMOPTITEMID, BigInt((1 << 10) | 28) << 8n),
  ]));
  await expect(panel.locator('.gm-status')).toHaveText('Applied.');
  await expect(gm('bag-3')).toContainText('+10');
  await expect(gm('undo')).toBeDisabled();
  await shot('5-applied');

  await press(gm('bag-4'));
  await expectWhole(page, panel);
  await shot('6-weapon');

  await press(gm('tab-monsters'));
  await gm('monster-search').fill('aibatt');
  await press(gm('monster-21'));
  await gm('monster-count').fill('5');
  await expectWhole(page, panel);
  await shot('7-monsters');
  await press(gm('spawn'));
  await expect.poll(() => lines(gateway).at(-1)).toMatch(/^\/createnpc 21 5/);

  await press(gm('tab-tools'));
  await expectWhole(page, panel);
  await shot('8-tools');
  // ten digits, the most there are, whole in their field
  await gm('penya').fill('2000000000');
  expect(await gm('penya').evaluate((input: HTMLInputElement) => input.scrollWidth - input.clientWidth)).toBeLessThanOrEqual(1);
  await press(gm('undying'));
  await expect.poll(() => lines(gateway).at(-1)).toBe('/undying');
  const sent = lines(gateway).length;
  await press(gm('set-level'));
  const box = page.locator('.hud-message:not([hidden])');
  await expect(box).toContainText('Your stats and skills start again.');
  await shot('9-level');
  expect(lines(gateway)).toHaveLength(sent); // not before the yes
});

test('GM Panel: an Event GM has the stats only, and no level or Penya', async ({ page }, info) => {
  await playGateway(page, scriptOf(EVENT_GM));
  await enterFlaris(page);
  const panel = await openPanel(page);
  await panel.locator('[data-gm="tab-edit"]').click();
  await panel.locator('[data-gm="bag-3"]').click();
  await expect(panel.locator('[data-gm="add-stat"]')).toBeVisible();
  await expect(panel.locator('[data-gm="option"], [data-gm="sockets"], [data-gm="element"]')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('event-gm.png') });
  await panel.locator('[data-gm="tab-tools"]').click();
  await expect(panel.locator('[data-gm="set-level"], [data-gm="add-penya"], [data-gm="onekill"]')).toHaveCount(0);
});

test('GM Panel: not in a player\'s menu', async ({ page }) => {
  await playGateway(page, scriptOf(PLAYER));
  await enterFlaris(page);
  await openSystems(page);
  await expect(page.getByRole('menuitem', { name: 'GM Panel' })).toHaveCount(0);
});
