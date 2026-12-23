// custom (owner 2026-12-23, "EX Protection Scroll"), played against a scripted world server on the desktop and the phone: Peach's Create EX
// Protection Scroll (the menu line, the four counts, Max, START, the answer), then BoBoChan's Safe Upgrade of a +10 Extreme suit with a
// Shining Oricalkum, an EX Protection Scroll and a Greater Smelting. Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID, UltimateResult, UltimateState } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeUltimate } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import {
  MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover, targetsOf,
} from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

const EXPROTECT_CREATE = 0x8fff0231, SMELT_SAFETY = 0x70007000;
/** `MMI.SMELT_SAFETY_GENERAL`, `MMI.EXPROTECT` (hud/moverMenu.ts). */
const SAFE_UPGRADE = 134, ENTRY = 9206;
/** Cruentus Suit (level 120). */
const SUIT = 22419;

function scriptOf(characterKey: string, inventory: ReturnType<typeof newVagrantOwn>['inventory']): WorldScript {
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

async function openMenu(page: Page, gateway: Gateway, id: number): Promise<void> {
  await tapMover(page, NPC_ID);
  const menu = page.locator('.hud-mover-menu');
  if (isPhone() && !(await menu.isVisible())) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (!(await menu.isVisible())) await tapMover(page, NPC_ID);
  }
  await expect(menu.locator(`[data-menu-entry="${id}"]`)).toBeEnabled(ON_FRAMES);
}

test('Create EX Protection Scroll at Peach: the four scrolls, Max, START, the answer', async ({ page }, info) => {
  const script = scriptOf('MaFl_Peach', [
    { objectId: 3, itemId: 10464, count: 12 }, { objectId: 4, itemId: 10488, count: 7 },
    { objectId: 5, itemId: 10465, count: 5 }, { objectId: 6, itemId: 26473, count: 9 }, { objectId: 7, itemId: 26971, count: 2 },
  ]);
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  await openMenu(page, gateway, ENTRY);
  await expect(page.locator(`.hud-mover-menu [data-menu-entry="${ENTRY}"]`)).toHaveText('Create EX Protection Scroll');
  await shot('ex-protect-menu');
  await page.locator(`.hud-mover-menu [data-menu-entry="${ENTRY}"]`).click();

  const window = page.locator('.hud-ex-protect');
  await expect(window).toBeVisible();
  await expect(window.locator('.hud-window-title')).toHaveText('Create EX Protection Scroll');
  await expect(window.locator('.ex-protect-part')).toHaveText(['SProtect12 / 1', 'XProtect7 / 1', 'GProtect5 / 1', 'AProtect9 / 1']);
  // the five icons are there, and nothing runs out of the window
  await expect.poll(() => window.locator('.hud-res-slot img').evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth === 32).length)).toBe(5);
  const outside = await window.evaluate((el) => {
    const w = el.getBoundingClientRect();
    return [...el.querySelectorAll('[data-control], .ex-protect-part, .ex-protect-words, .ex-protect-name, .ex-protect-note')].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.left < w.left - 1 || r.top < w.top - 1 || r.right > w.right + 1 || r.bottom > w.bottom + 1;
    }).map((c) => (c as HTMLElement).dataset.control ?? c.className);
  });
  expect(outside).toEqual([]);
  await window.locator('[data-bulk="max"]').click();
  await expect(window.locator('[data-bulk="count"]')).toHaveValue('5');
  await shot('ex-protect-open');
  await window.locator('[data-control="WIDC_START"]').click();
  await expect.poll(() => sentOf(gateway, EXPROTECT_CREATE).length).toBe(1);
  const body = sentOf(gateway, EXPROTECT_CREATE)[0]!.body;
  expect([body.length, body.readUInt16LE(8)]).toEqual([10, 5]);
  gateway.pushCache(script.later([writeUltimate(SELF_ID, UltimateState.EXPROTECT, UltimateResult.SUCCESS)]));
  await expect(page.locator('.hud-mix-jewel-confirm')).toContainText('Made 5 EX Protection Scrolls.');
  await shot('ex-protect-made');
});

test('Safe Upgrade of an Extreme suit: Shining Oricalkum, EX Protection Scroll, Greater Smelting', async ({ page }, info) => {
  const gateway = await playGateway(page, scriptOf('MaFl_Bobochan', [
    { objectId: 3, itemId: SUIT, count: 1, abilityOption: 10, ultimate: [0] },
    { objectId: 4, itemId: 2035, count: 9 }, { objectId: 5, itemId: 10464, count: 9 },
    { objectId: 6, itemId: 2034, count: 9 }, { objectId: 7, itemId: 26971, count: 9 }, { objectId: 8, itemId: 20289, count: 9 },
  ]));
  await enterFlaris(page);
  await openMenu(page, gateway, SAFE_UPGRADE);
  await page.locator(`.hud-mover-menu [data-menu-entry="${SAFE_UPGRADE}"]`).click();
  const window = page.locator('.hud-smelt-safety');
  await expect(window).toBeVisible();
  const cell = (slot: number) => page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
  const put = (slot: number) => (isPhone() ? cell(slot).tap() : cell(slot).dblclick());
  await put(3);
  await expect(window.locator('[data-control="WIDC_EDIT_MAX_GRADE"] input')).toHaveValue('15');
  await put(4); // a Sunstone does not go in
  await expect(page.getByText('Extreme Armor is upgraded in Safe Upgrade, with Shining Oricalkum and an EX Protection Scroll.').first()).toBeVisible();
  await expect(window.locator('[data-filled="true"]')).toHaveCount(0);
  for (const slot of [6, 7, 8]) await put(slot);
  await expect(window.locator('[data-filled="true"]')).toHaveCount(3);
  await page.screenshot({ path: info.outputPath('ex-upgrade-ready.png') });
  await window.locator('[data-control="WIDC_BUTTON_START"]').click();
  await expect.poll(() => sentOf(gateway, SMELT_SAFETY).length, { timeout: 15_000 }).toBe(1);
  const body = sentOf(gateway, SMELT_SAFETY)[0]!.body;
  expect([0, 1, 2, 3, 4].map((i) => body.readUInt32LE(8 + i * 4))).toEqual([3, 6, 7, NULL_ID, 8]);
});
