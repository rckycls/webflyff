// 2026-11-30: the Hero skill's level-up (items/heroSkillUpWindow.ts, CWndHeroSkillUp) against the pretend world server, on the
// desktop (a double-click on each bag jewel) and on the phone (a tap on each). Webby is a Blade Hero at 121 whose Hero skill,
// Ultimate Defense (slot 44), is at level 0, as the World's job change leaves it. The Mysterious Robed Girl's "Level-up
// Hero Skill!" (MaDa_RedRobeGirl, MMI_LEGEND_SKILLUP 56) opens the window; the five jewels go in; OK sends
// LEGENDSKILLUP_START 0xf000f500 with them, Diamond to Topaz; the World's answers as CDPSrvr::OnLegendSkillStart sends them on
// a success (DOUSESKILLPOINT with the skill at 1, then LEGENDSKILLUP_RESULT 1) show the box, close the window, and the Skill
// window has the Hero skill at 1. Each step leaves a picture in the test's output folder.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import type { OwnCharacter, SkillSlot } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeDoUseSkillPoint, writeLegendSkillUpResult } from '@flyffweb/testkit';
import {
  MADRIGAL, MALE_VAGRANT, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover,
  targetsOf,
} from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

/** `JOB_BLADE_HERO`, `SI_BLD_MASTER_ONEHANDMASTER`, `SI_BLD_HERO_DEFFENCE`, and the two skills' slots (43, 44). */
const BLADE_HERO = 25;
const MASTER_SKILL = 309;
const HERO_SKILL = 237;
/** `MMI_LEGEND_SKILLUP` (`Resource/defineNeuz.h:152`) and `PACKETTYPE_LEGENDSKILLUP_START` (`MsgHdr.h:623`). */
const LEGEND_SKILLUP = 56;
const LEGENDSKILLUP_START = 0xf000f500;
/** II_GEN_MAT_DIAMOND .. TOPAZ, at bag slots 3 to 7, in the window's order. */
const JEWELS = [2029, 2030, 2031, 2032, 2033];
const BAG_SLOTS = [3, 4, 5, 6, 7];

/** A Blade Hero's slots: the Vagrant's three, the Master skill at its last level, the Hero skill at `hero`. */
function heroSlots(hero: number): SkillSlot[] {
  return newVagrantOwn().skills.map((slot, i) => (
    i === 43 ? { skill: MASTER_SKILL, level: 5 } : i === 44 ? { skill: HERO_SKILL, level: hero } : { ...slot, level: i < 3 ? 1 : 0 }
  ));
}

function heroScript(): { own: OwnCharacter; script: ReturnType<typeof createWorldScript> } {
  const own: OwnCharacter = {
    ...newVagrantOwn(), skills: heroSlots(0),
    // the five jewels in the bag (in a different order: the window puts each in its own slot) and a potion
    inventory: [
      { objectId: 3, itemId: JEWELS[0]!, count: 1 }, { objectId: 4, itemId: JEWELS[1]!, count: 1 },
      { objectId: 5, itemId: JEWELS[2]!, count: 1 }, { objectId: 6, itemId: JEWELS[3]!, count: 2 },
      { objectId: 7, itemId: JEWELS[4]!, count: 1 }, { objectId: 8, itemId: 2800, count: 3 },
    ],
  };
  const girl = { ...julia, npc: { ...julia.npc!, characterKey: 'MaDa_RedRobeGirl' } };
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, {
      ...self, hitPoint: 4000,
      player: { ...SELF_PLAYER, job: BLADE_HERO, level: 121, own, sta: own.sta, dex: own.dex, equipmentObjectIds: Array(31).fill(NULL_ID) },
    }),
    others: [writeAddNpc(NPC_ID, girl)],
  });
  return { own, script };
}

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const bagCell = (page: Page, slot: number): Locator => page.locator(`.hud-inventory [data-bag-slot="${slot}"]`);
/** The words after LEGENDSKILLUP_START's DPID_UNKNOWN and type. */
const idsSent = (gateway: Gateway): number[][] => sentOf(gateway, LEGENDSKILLUP_START).map((s) => {
  const out: number[] = [];
  for (let at = 8; at + 4 <= s.body.length; at += 4) out.push(s.body.readUInt32LE(at));
  return out;
});

/** The NPC's entry: a click on the desktop; on the phone a tap to select and a second to open the menu. */
async function chooseEntry(page: Page, gateway: Gateway, entry: number): Promise<Locator> {
  await tapMover(page, NPC_ID);
  const menu = page.locator('.hud-mover-menu');
  if (isPhone() && !(await menu.isVisible())) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (!(await menu.isVisible())) await tapMover(page, NPC_ID);
  }
  const item = page.locator(`.hud-mover-menu [data-menu-entry="${entry}"]`);
  await expect(item).toBeEnabled(ON_FRAMES);
  return item;
}

test('the Mysterious Robed Girl: the five jewels, OK sends them, a success raises the Hero skill to 1', async ({ page }, info) => {
  const { own, script } = heroScript();
  const gateway = await playGateway(page, script, { listed: { level: 121, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}-${info.project.name}.png`) });

  // the menu: Dialog and "Level-up Hero Skill!" (TID_MMI_LEGEND_SKILLUP), lit
  const entry = await chooseEntry(page, gateway, LEGEND_SKILLUP);
  await expect(entry).toHaveText('Level-up Hero Skill!');
  await entry.click();
  const win = page.locator('.hud-hero-skill-up');
  await expect(win).toBeVisible();
  await expect(win.locator('.hud-window-title')).toHaveText('Hero Skill Level');
  await expect(win.locator('[data-control="WIDC_TEXT1"]')).toContainText('You can level up your Hero Skill by using 1 of each kind of Jewel');
  await expect(win.locator('[data-control="WIDC_OK"]')).toBeDisabled();

  // the jewels in, from the bag (the desktop opens it with I; the phone's window opened it): Topaz first, Diamond last
  const bag = page.locator('.hud-inventory');
  if (!(await bag.isVisible())) await page.keyboard.press('i');
  await expect(bag).toBeVisible();
  for (const slot of [...BAG_SLOTS].reverse()) {
    if (isPhone()) await bagCell(page, slot).tap();
    else await bagCell(page, slot).dblclick();
  }
  await expect(win.locator('[data-slot][data-filled]')).toHaveCount(5);
  for (const [i, jewel] of ['diamond', 'emerald', 'sapphire', 'ruby', 'topaz'].entries()) {
    await expect(win.locator(`[data-slot="${i}"] img`)).toHaveAttribute('src', new RegExp(`itm_genmat${jewel}`));
  }
  // whole on the screen, and beside the bag on the phone
  const size = page.viewportSize()!, box = (await win.boundingBox())!;
  const inside = (a: { x: number; y: number; width: number; height: number }, b = box): boolean =>
    a.x >= b.x - 1 && a.y >= b.y - 1 && a.x + a.width <= b.x + b.width + 1 && a.y + a.height <= b.y + b.height + 1;
  expect(inside(box, { x: 0, y: 0, ...size })).toBe(true);
  if (isPhone()) expect(box.x + box.width).toBeLessThanOrEqual((await bag.boundingBox())!.x + 1);
  // each slot under the jewel it wants, in its column (m_PicJewel over m_SlotID), all inside the window
  for (let i = 0; i < 5; i++) {
    const picture = (await win.locator(`[data-control="WIDC_CUSTOM${i + 1}"]`).boundingBox())!;
    const slot = (await win.locator(`[data-slot="${i}"]`).boundingBox())!;
    expect(slot.y).toBeGreaterThanOrEqual(picture.y + picture.height - 1);
    expect(Math.abs(slot.x + slot.width / 2 - (picture.x + picture.width / 2))).toBeLessThanOrEqual(2);
    expect(inside(picture) && inside(slot)).toBe(true);
  }
  // OK and Cancel side by side under the words, inside the window
  const ok = (await win.locator('[data-control="WIDC_OK"]').boundingBox())!;
  const cancel = (await win.locator('[data-control="WIDC_CANCEL"]').boundingBox())!;
  const words = (await win.locator('[data-control="WIDC_TEXT1"]').boundingBox())!;
  expect(inside(ok) && inside(cancel) && inside(words)).toBe(true);
  expect(Math.abs(ok.y - cancel.y)).toBeLessThanOrEqual(1);
  expect(ok.x + ok.width).toBeLessThanOrEqual(cancel.x);
  expect(ok.y).toBeGreaterThanOrEqual(words.y + words.height - 1);
  await shot('hero-skill-up');

  // OK: LEGENDSKILLUP_START with the five, Diamond to Topaz
  await win.locator('[data-control="WIDC_OK"]').click();
  await expect.poll(() => idsSent(gateway)).toEqual([BAG_SLOTS]);

  // the World's success (CDPSrvr::OnLegendSkillStart): the skills with the Hero skill at 1, then the result
  gateway.pushCache(script.later([writeDoUseSkillPoint(SELF_ID, heroSlots(1), own.skillPoint), writeLegendSkillUpResult(SELF_ID, 1)]));
  const message = page.locator('.hud-message:visible');
  await expect(message.locator('.hud-message-text')).toHaveText('Hero Skill Level-up Successful!', ON_FRAMES);
  await expect(win).toBeHidden();
  await shot('hero-skill-up-success');
  await message.locator('[data-button="ok"]').click();

  // the Skill window: Ultimate Defense at 1, its icon drawn
  if (isPhone()) {
    if (await bag.isVisible()) await bag.locator('.hud-window-close').click();
    await page.getByRole('button', { name: 'Start' }).tap();
    await page.getByRole('menuitem', { name: 'Skills' }).tap();
  } else {
    await page.keyboard.press('k');
  }
  const hero = page.locator(`.hud-skills .hud-skill[data-skill="${HERO_SKILL}"]`);
  await expect(hero).toHaveAttribute('data-level', '1');
  await expect(hero.locator('.hud-skill-icon')).toHaveCSS('background-image', /skill_ragdefence/);
  await shot('hero-skill-up-skill-window');
  expect(idsSent(gateway)).toHaveLength(1);
});

test('at its last level the World answers -1: "Your Hero Skill is at the maximum level." and the window closes', async ({ page }) => {
  const { script } = heroScript();
  const gateway = await playGateway(page, script, { listed: { level: 121, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  await (await chooseEntry(page, gateway, LEGEND_SKILLUP)).click();
  const win = page.locator('.hud-hero-skill-up');
  await expect(win).toBeVisible();
  const bag = page.locator('.hud-inventory');
  if (!(await bag.isVisible())) await page.keyboard.press('i');
  for (const slot of BAG_SLOTS) {
    if (isPhone()) await bagCell(page, slot).tap();
    else await bagCell(page, slot).dblclick();
  }
  await win.locator('[data-control="WIDC_OK"]').click();
  await expect.poll(() => idsSent(gateway).length).toBe(1);
  gateway.pushCache(script.later([writeLegendSkillUpResult(SELF_ID, -1)]));
  await expect(page.locator('.hud-message:visible .hud-message-text')).toHaveText('Your Hero Skill is at the maximum level.', ON_FRAMES);
  await expect(win).toBeHidden();
});
