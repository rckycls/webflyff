// 2026-11-30 (owner's recording: a Blade on a phone taps Unequip on each of two worn Guardian Swords and nothing happens):
// the client's half of a two-sword unequip. The phone's item card (and the desktop's double-click) sends DOEQUIP with the
// worn item and the hand it is in (`SendDoEquip( pItemElem, i )`, WndField.cpp:2744-2762: 10 for the right, 9 for the
// left), and the World's answer empties that hand. The recording's refusal is the World's (OnDoEquip, EquipItem, DoEquip).
import { expect, test } from '@playwright/test';
import { ArWriter, NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';

test.setTimeout(120_000);

const GUARDIAN_SWORD = 22026;
const JOB_BLADE = 7;
const BOUND = 2; // the job change's gear (CItemElem::binds), "Event Reward:" in its name
/** The World's DOEQUIP for the own Blade: item `id` off part `part` (CUserMng::AddDoEquip). */
const unequipped = (id: number, part: number): ScriptMessage => ({ objectId: SELF_ID, type: 6,
  fields: new ArWriter().u8(id).u32(0).u8(0).u32(GUARDIAN_SWORD).i32(0).u8(BOUND).bytes(new Uint8Array(3)).i32(part).toBytes() });

test('a Blade takes off each of two worn swords: DOEQUIP names its hand, the answer empties it', async ({ page, isMobile }, info) => {
  const own = newVagrantOwn();
  own.inventory = [...own.inventory ?? [], { objectId: 50, itemId: GUARDIAN_SWORD, count: 1 }, { objectId: 51, itemId: GUARDIAN_SWORD, count: 1 }];
  const equipmentObjectIds = Array<number>(31).fill(NULL_ID);
  equipmentObjectIds[10] = 50; equipmentObjectIds[9] = 51;
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, others: [],
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, job: JOB_BLADE, level: 67, own, equipmentObjectIds } }),
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const bag = page.locator('.hud-inventory');
  if (isMobile) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  else await page.keyboard.press('i');
  await expect(bag).toBeVisible();
  for (const part of [10, 9]) {
    const cell = bag.locator(`[data-equipment-part="${part}"]`);
    await expect(cell).toHaveAttribute('aria-label', 'Equipped Guardian Sword');
    if (isMobile) {
      await cell.click();
      await page.screenshot({ path: info.outputPath(`card-${part}.png`) });
      await bag.locator('[data-item-action="unequip"]').click();
    } else await cell.dblclick();
  }
  await expect.poll(() => sentOf(gateway, 0xff000b).length).toBe(2);
  const sent = sentOf(gateway, 0xff000b).map((p) => ({ id: p.body.readUInt32LE(8), part: p.body.readInt32LE(12) }));
  expect(sent).toEqual([{ id: 50, part: 10 }, { id: 51, part: 9 }]);
  gateway.pushCache(script.later([unequipped(50, 10), unequipped(51, 9)]));
  await expect(bag.locator('[data-equipment-part="10"]')).toHaveAttribute('aria-label', /^Empty equipment slot/);
  await expect(bag.locator('[data-equipment-part="11"]')).toHaveAttribute('aria-label', /^Empty equipment slot/);
  await expect(bag.getByRole('button', { name: 'Equipped Guardian Sword' })).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('after.png') });
});
