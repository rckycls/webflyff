// 2026-12-03 (owner: "Clicking equipped items on safe upgrade or piercing or any crafting or enhancing window shouldn't be
// allowed. Although it wont let you upgrade, it is still weird that it is allowed to put the item there"): with the
// Upgrade Specialist's Safe Upgrade open, the worn sword's double-click takes it off (DOEQUIP, as Neuz's
// `CWndInventory::OnLButtonDblClk`) and never puts it in the window (items/bagIntoWindow.ts); a bag sword still goes in, by
// the PC's double-click or a phone's tap. A phone's bag shows no worn equipment beside the window.
import { expect, test } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover } from './worldHarness';

test.setTimeout(120_000);

const WOODEN_SWORD = 21;
/** DOEQUIP (`SendDoEquip`): the item and the part. */
const DOEQUIP = 0xff000b;

test('Safe Upgrade takes no worn item: its double-click takes it off; a bag sword goes in', async ({ page, isMobile }, info) => {
  const own = newVagrantOwn();
  // object 50 is in no bag place (the testkit's bag places hold 0-41 and 73-132): worn only
  own.inventory = [{ objectId: 4, itemId: WOODEN_SWORD, count: 1 }, { objectId: 50, itemId: WOODEN_SWORD, count: 1 }];
  const equipmentObjectIds = Array<number>(31).fill(NULL_ID);
  equipmentObjectIds[10] = 50;
  const bobochan = { ...julia, npc: { ...julia.npc!, characterKey: 'MaFl_Bobochan' } };
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own, equipmentObjectIds } }),
    others: [writeAddNpc(NPC_ID, bobochan)],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await tapMover(page, NPC_ID);
  const entry = page.locator('.hud-mover-menu [data-menu-entry="134"]');
  await expect(entry).toBeEnabled(ON_FRAMES);
  await entry.click();
  const safety = page.locator('.hud-smelt-safety');
  const bag = page.locator('.hud-inventory');
  await expect(safety).toBeVisible();
  await expect(bag).toBeVisible(); // the window opens the bag
  const grade = safety.locator('[data-control="WIDC_NOW_GRADE"]');
  const worn = bag.locator('[data-equipment-part="10"]');
  await expect(grade).toHaveText('--');
  if (isMobile) {
    await expect(worn).toBeHidden(); // the items alone beside the window
    await bag.locator('[data-bag-slot="4"]').click();
  } else {
    await expect(worn).toHaveAttribute('aria-label', 'Equipped Wooden Sword');
    await worn.dblclick();
    await expect.poll(() => sentOf(gateway, DOEQUIP).map((p) => [p.body.readUInt32LE(8), p.body.readInt32LE(12)])).toEqual([[50, 10]]);
    await expect(grade).toHaveText('--');
    await expect(safety.locator('.hud-res-slot img[alt="Wooden Sword"]')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('worn-refused.png') });
    await bag.locator('[data-bag-slot="4"]').dblclick();
  }
  await expect(grade).toHaveText('0');
  await expect(safety.locator('.hud-res-slot img[alt="Wooden Sword"]')).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('bag-sword-in.png') });
  expect(sentOf(gateway, DOEQUIP).length).toBe(isMobile ? 0 : 1);
});
