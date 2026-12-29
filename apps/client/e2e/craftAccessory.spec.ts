// custom (owner 2026-12-23): Bozman's Craft Accessory, played against a scripted world server on the desktop and on the phone: the menu
// line under Craft Card, the three pieces' counts, choosing the necklace's, a VIP3's 59%, Craft -> Yes -> CRAFT_ACCESSORY's bytes, the
// World's answer. Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeCraftAccessory } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover, targetsOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

const CRAFT_ACCESSORY = 0x8fff0111;
/** `MMI.CRAFT_CARD`, `MMI.CRAFT_ACCESSORY` (hud/moverMenu.ts). */
const CARD_ENTRY = 9201, ENTRY = 9205;

/** Webby (a VIP3, letter 'C') with 8 + 6 ring pieces, 4 earring and 12 necklace pieces, and 25 Craft Stones. */
function scriptOf(): WorldScript {
  const own = newVagrantOwn();
  own.inventory = [
    { objectId: 3, itemId: 20612, count: 8 },
    { objectId: 4, itemId: 20280, count: 25 },
    { objectId: 5, itemId: 20612, count: 6 },
    { objectId: 6, itemId: 20613, count: 4 },
    { objectId: 7, itemId: 20614, count: 12 },
  ];
  const bozman = { ...julia, npc: { ...julia.npc!, characterKey: 'MaSa_Bozman' } };
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, authorization: 0x43, own, equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddNpc(NPC_ID, bozman)],
  });
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

async function openMenu(page: Page, gateway: Gateway): Promise<void> {
  await tapMover(page, NPC_ID);
  const menu = page.locator('.hud-mover-menu');
  if (isPhone() && !(await menu.isVisible())) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (!(await menu.isVisible())) await tapMover(page, NPC_ID);
  }
  await expect(menu.locator(`[data-menu-entry="${ENTRY}"]`)).toBeEnabled(ON_FRAMES);
}

test('Craft Accessory at Bozman: the counts, the VIP chance, Craft, the answer', async ({ page }, info) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const press = (target: Locator) => (isPhone() ? target.tap() : target.click());
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });

  await openMenu(page, gateway);
  const entries = await page.locator('.hud-mover-menu [data-menu-entry]').evaluateAll((all) => all.map((e) => [Number((e as HTMLElement).dataset.menuEntry), e.textContent]));
  expect(entries.slice(-2)).toEqual([[CARD_ENTRY, 'Craft Card'], [ENTRY, 'Craft Accessory']]);
  await shot('craft-accessory-menu');
  await page.locator(`.hud-mover-menu [data-menu-entry="${ENTRY}"]`).click();

  const craft = page.locator('.hud-craft-accessory');
  await expect(craft).toBeVisible();
  await expect(craft.locator('.hud-window-title')).toHaveText('Craft Accessory');
  const kinds = craft.locator('[data-control="WIDC_KINDS"] [data-kind]');
  await expect(kinds).toHaveText(['Ring14 / 10', 'Earring4 / 10', 'Necklace12 / 10']);
  await expect(kinds.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(craft.locator('[data-control="WIDC_ST_STONE"]')).toContainText('25 / 10');
  await expect(craft.locator('[data-control="WIDC_INFO"]')).toContainText('Chance: 59%');
  // every picture is there: the three pieces, the Craft Stone and the kind's 8 accessories (4 before 2026-12-29)
  await expect.poll(() => craft.locator('.hud-res-slot img').evaluateAll((all) => all.filter((i) => (i as HTMLImageElement).naturalWidth === 32).length)).toBe(12);
  await expect(craft.locator('.craft-accessory-set')).toHaveText(['Valor', 'Aegis', 'Arcane', 'Gale', 'Colossus', 'Falcon', 'Masquerade', 'Oracle']);
  // no set name runs past its cell, nor a cell past the result box
  const cramped = await craft.locator('.craft-accessory-cell').evaluateAll((all) => all.filter((cell) => {
    const box = cell.getBoundingClientRect(), name = document.createRange(), result = cell.closest('[data-control="WIDC_RESULT"]')!.getBoundingClientRect();
    name.selectNodeContents(cell.querySelector('.craft-accessory-set')!);
    return name.getBoundingClientRect().width > box.width + 0.5 || box.left < result.left || box.right > result.right || box.bottom > result.bottom;
  }).map((cell) => cell.textContent));
  expect(cramped).toEqual([]);
  // nothing runs out of the window
  const outside = await craft.evaluate((el) => {
    const w = el.getBoundingClientRect();
    return [...el.querySelectorAll('[data-control], .craft-accessory-kind, .craft-accessory-count, .craft-accessory-grid')].filter((c) => {
      const r = c.getBoundingClientRect();
      return r.left < w.left - 1 || r.top < w.top - 1 || r.right > w.right + 1 || r.bottom > w.bottom + 1;
    }).map((c) => (c as HTMLElement).dataset.control ?? c.className);
  });
  expect(outside).toEqual([]);
  // no word of a piece runs past its box
  const wide = await kinds.evaluateAll((all) => all.flatMap((box) => [...box.children].filter((line) => {
    const words = document.createRange();
    words.selectNodeContents(line);
    return words.getBoundingClientRect().width > box.getBoundingClientRect().width - 2;
  }).map((line) => line.textContent)));
  expect(wide).toEqual([]);
  await shot('craft-accessory-open');

  await press(kinds.nth(1)); // 4 earring pieces are not enough
  await expect(craft.locator('[data-craft="craft"]')).toBeDisabled();
  await press(kinds.nth(2));
  await expect(craft.locator('[data-control="WIDC_INFO"]')).toContainText('one random Aurora necklace');

  await press(craft.locator('[data-craft="craft"]'));
  await expect(page.locator('.hud-message:visible .hud-message-text'))
    .toHaveText('Craft a random Aurora necklace with a 59% chance? On a fail the 10 necklace pieces and the 10 Craft Stones are lost.');
  await press(page.locator('.hud-message:visible [data-button="ok"]'));
  await expect.poll(() => sentOf(gateway, CRAFT_ACCESSORY).length).toBe(1);
  const body = sentOf(gateway, CRAFT_ACCESSORY)[0]!.body;
  expect(body.length).toBe(13);
  expect(body.readUInt32LE(8)).toBe(NPC_ID);
  expect(body.readUInt8(12)).toBe(2); // a necklace

  gateway.pushCache(script.later([writeCraftAccessory(SELF_ID, 0, 20611)]));
  await expect(craft.locator('[data-control="WIDC_RESULT"]')).toContainText('Success!');
  await expect(craft.locator('[data-control="WIDC_RESULT"]')).toContainText('Aurora Gale Necklace');
  await expect(craft.locator('[data-made]')).toHaveCount(1);
  await expect(craft.locator('[data-craft="craft"]')).toBeEnabled(); // 12 and 25 are still in this bag
  await expect(craft.locator('.hud-trade-tooltip')).toHaveCount(0); // no item card over the answer
  await shot('craft-accessory-success');
  gateway.pushCache(script.later([writeCraftAccessory(SELF_ID, 0, 0)]));
  await expect(craft.locator('[data-control="WIDC_RESULT"]')).toContainText('Failed');
});
