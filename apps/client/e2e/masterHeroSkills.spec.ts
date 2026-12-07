// 2026-11-30 (owner: "check whether Master skill and Hero skills are showing in skill window for both desktop and mobile"):
// the Skill window's fourth section, V15's "Hero" box (APP_SKILL3's WIDC_STATIC1 and WIDC_STATIC11, resdata.inc), with the
// Master skill at WIDC_CUSTOM5 and the Hero skill at WIDC_CUSTOM6 (CWndSkillTreeEx::GetSkillPoint, _Interface/WndField.cpp),
// against the pretend world server. Webby is a Blade line, its 45 slots as the World fills them (CMover::AddChangeJob,
// _Common/MoverParam.cpp: the Master skill in slot 43 at level 1, the Hero skill in slot 44 at level 0):
// - a Blade Master just made (Quick Job Change sets level 60): the Master skill at level 1, and the Blade skills that need
//   more than level 60 still open, as a Master skips the level test (CMover::CheckSkill, `!IsMaster() && !IsHero()`);
// - a Blade Hero at 121: the Master skill at its last level, the Hero skill at 0 on its picture (Back_Hero_BldDefence.tga),
//   raised to 1 by the jewels' DOUSESKILLPOINT (CDPSrvr::OnLegendSkillStart), then carried to the bar;
// - the Hero on an iPad Air held sideways (the phone layout, `(max-width: 1600px) and (pointer: coarse)`).
// On the desktop with the mouse (K, a drag, the hover), on the phone and the iPad with a finger (Start → Skills, a tap, the
// Task bar button and the quick slots by Attack).

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PacketType, ShortcutKind, decodeWorldPacket } from '@flyffweb/protocol';
import type { AddedMover, OwnCharacter, SkillSlot, WorldPacket } from '@flyffweb/protocol';
import type { WebSkill } from '@flyffweb/formats';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeDoUseSkillPoint } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, MALE_VAGRANT, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, readAsset, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.describe.configure({ timeout: 150_000 });

/** The converted skills catalog (`data/skills.json`), as the client reads it. */
const CATALOG = readAsset<WebSkill[]>(readAsset<{ files: Record<string, string> }>('index.json').files['data/skills.json']!);
const SKILL = new Map(CATALOG.map((skill) => [skill.id, skill]));

/** `JOB_MERCENARY`, `JOB_BLADE`, `JOB_BLADE_MASTER`, `JOB_BLADE_HERO` (`Resource/defineJob.h`). */
const MERCENARY = 1;
const BLADE = 7;
const BLADE_MASTER = 17;
const BLADE_HERO = 25;
/** `SI_BLD_MASTER_ONEHANDMASTER` and `SI_BLD_HERO_DEFFENCE` (`Resource/defineSkill.h:233`, :209). */
const MASTER_SKILL = 309;
const HERO_SKILL = 237;
/** `SI_BLD_SUP_BERSERK`: a Blade skill of level 65, a buff the bar takes (CT_GENERAL). */
const BERSERK = 143;
/** `SI_BLD_DOUBLE_SONICBLADE`: level 70. */
const SONIC_BLADE = 142;
/** The slots of `m_aJobSkill`: 3 + 20 + 20 (`MAX_JOB_SKILL`, `MAX_EXPERT_SKILL`, `MAX_PRO_SKILL`), then 1 and 1. */
const MASTER_SLOT = 43;
const HERO_SLOT = 44;

/** A job's skills in `prj.m_aJobSkill[ nJob ]`'s order: by `dwReqDisLV` (`SortJobSkill`, `_Common/Project.cpp`). */
const jobSkills = (job: number): WebSkill[] =>
  CATALOG.filter((skill) => skill.job === job).sort((a, b) => a.reqLevel - b.reqLevel || a.id - b.id);

/**
 * A Blade line's 45 slots: the Vagrant's, the Mercenary's and the Blade's skills at their last levels (every prerequisite
 * met), the Master skill at `master` and, for a Hero, the Hero skill at `hero`.
 */
function bladeSlots(master: number, hero: number | null): SkillSlot[] {
  const slots = newVagrantOwn().skills.map((slot) => ({ ...slot, level: SKILL.get(slot.skill)?.maxLevel ?? 0 }));
  jobSkills(MERCENARY).forEach((skill, i) => { slots[3 + i] = { skill: skill.id, level: skill.maxLevel }; });
  jobSkills(BLADE).forEach((skill, i) => { slots[23 + i] = { skill: skill.id, level: skill.maxLevel }; });
  slots[MASTER_SLOT] = { skill: MASTER_SKILL, level: master };
  if (hero !== null) slots[HERO_SLOT] = { skill: HERO_SKILL, level: hero };
  return slots;
}

/** Webby as a Blade `job` at `level`, with `skills`. */
function bladeScript(job: number, level: number, skills: SkillSlot[]): { own: OwnCharacter; script: WorldScript } {
  const own: OwnCharacter = { ...newVagrantOwn(), skills, skillPoint: 0, str: 90, sta: 60, dex: 60, manaPoint: 400, fatiguePoint: 600 };
  const webby: AddedMover = { ...self, hitPoint: 4000, player: { ...SELF_PLAYER, job, level, sta: own.sta, dex: own.dex, own } };
  return {
    own,
    script: createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby), others: [] }),
  };
}

type AddItemTaskBar = Extract<WorldPacket, { type: 'addItemTaskBar' }>;
const addItemTaskBar = (gateway: Gateway): AddItemTaskBar[] => sentOf(gateway, PacketType.ADDITEMTASKBAR)
  .map((s) => decodeWorldPacket(new Uint8Array(s.body)))
  .filter((p): p is AddItemTaskBar => p.type === 'addItemTaskBar');

const skillIn = (tree: Locator, skillId: number): Locator => tree.locator(`.hud-skill[data-skill="${skillId}"]`);
const itemSlot = (page: Page, slot: number): Locator => page.locator(`.hud-slot[data-row="item"][data-slot="${slot}"]`);
const quickSlot = (page: Page, slot: number): Locator => page.locator(`.hud-quick-slot[data-slot="${slot}"]`);

/** K on the desktop, Start → Skills with a finger. */
async function openSkillWindow(page: Page, touch: boolean): Promise<Locator> {
  if (touch) {
    await page.getByRole('button', { name: 'Start' }).tap();
    await page.getByRole('menuitem', { name: 'Skills' }).tap();
  } else {
    await page.keyboard.press('k');
  }
  const tree = page.locator('.hud-skills');
  await expect(tree).toBeVisible();
  return tree;
}

/**
 * A skill carried to `slot`: the mouse's drag on the desktop, a tap then the slot's tap with a finger (a skill a tap already
 * picked, for its tooltip, is not tapped again: picked again, it would be let go).
 */
async function carry(page: Page, touch: boolean, skill: Locator, slot: Locator): Promise<void> {
  if (touch) {
    if (await skill.getAttribute('data-picked') === null) await skill.tap();
    await slot.tap();
    return;
  }
  const a = (await skill.boundingBox())!, b = (await slot.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
}

/** The tooltip of `skill`: the mouse over it, or a finger's tap; its lines and their colours. */
async function tooltipOf(page: Page, touch: boolean, tree: Locator, skill: Locator): Promise<Array<[string, string]>> {
  if (touch) await skill.tap();
  else await skill.hover();
  const tip = tree.locator('.hud-skill-tooltip');
  await expect(tip).toBeVisible();
  return tip.locator('> div').evaluateAll((lines) => lines.map((line) => [line.textContent ?? '', (line as HTMLElement).style.color]));
}

/** `a` lies inside `b` (to the pixel). */
async function expectInside(a: Locator, b: Locator | { x: number; y: number; width: number; height: number }): Promise<void> {
  const inner = (await a.boundingBox())!;
  const outer = 'boundingBox' in b ? (await b.boundingBox())! : b;
  expect(inner.x).toBeGreaterThanOrEqual(outer.x - 1);
  expect(inner.y).toBeGreaterThanOrEqual(outer.y - 1);
  expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
  expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height + 1);
}

/** The window whole on the screen, unscrolled, and its Hero section's skills and picture inside it. */
async function expectWhole(page: Page, tree: Locator, skills: Locator[]): Promise<void> {
  const size = page.viewportSize()!;
  await expectInside(tree, { x: 0, y: 0, width: size.width, height: size.height });
  await expect(tree).not.toHaveAttribute('data-scrolls');
  for (const skill of skills) await expectInside(skill, tree);
}

const RED = 'rgb(255, 0, 0)';

/** The window's pictures loaded (the job panels and a Hero's picture), and a frame or two after, for a screenshot. */
async function settled(tree: Locator): Promise<void> {
  await expect.poll(() => tree.locator('img:not([hidden])').evaluateAll((images) =>
    images.every((image) => (image as HTMLImageElement).complete)), ON_FRAMES).toBe(true);
  await tree.page().waitForTimeout(300);
}

async function masterTest(page: Page, touch: boolean, shot: (name: string) => string): Promise<void> {
  const { own, script } = bladeScript(BLADE_MASTER, 60, bladeSlots(1, null));
  const berserkSlot = own.skills.findIndex((slot) => slot.skill === BERSERK);
  const gateway = await playGateway(page, script, { listed: { level: 60, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  const tree = await openSkillWindow(page, touch);

  // 2026-12-07 (skill tabs): the second job's tab, the Master skill in the row under its tree at level 1, open, digit frame 0
  await expect(tree.locator('.hud-skills-tabs .hud-tab-title[data-tab="2"]')).toHaveAttribute('aria-selected', 'true');
  const master = skillIn(tree, MASTER_SKILL);
  await expect(master).toBeVisible();
  await expect(master).toHaveAttribute('data-level', '1');
  await expect(master).toHaveAttribute('data-active', '');
  await expect(master).toHaveAttribute('aria-label', 'Special One-handed Mastery');
  await expect(master.locator('.hud-skill-icon')).toHaveCSS('background-image', /skill_bldonehandmaster/);
  await expect(master.locator('.hud-skill-digit')).toHaveAttribute('data-frame', '0');
  await settled(tree);
  await page.screenshot({ path: shot('master') });
  // no Hero skill yet, and no Hero picture for a Master (m_strHeroSkilBg is a Hero job's only)
  await expect(skillIn(tree, HERO_SKILL)).toHaveCount(0);
  await expect(tree.locator('.hud-skills-hero-picture')).toBeHidden();
  // a Master at 60 keeps the Blade skills of level 62 to 75 open (CheckSkill skips the level for a Master)
  for (const id of [BERSERK, SONIC_BLADE, 136]) await expect(skillIn(tree, id)).toHaveAttribute('data-active', '');
  await expectWhole(page, tree, [master, skillIn(tree, SONIC_BLADE)]);

  // Berserk's level line (65) is not red for a Master at 60
  const berserkTip = await tooltipOf(page, touch, tree, skillIn(tree, BERSERK));
  expect(berserkTip.find(([text]) => text === 'Character Level: 65')?.[1]).not.toBe(RED);
  // the Master skill's tooltip: the name and level, its FP, the level it needs, what it does; inside the window
  expect(await tooltipOf(page, touch, tree, master)).toEqual([
    ['Special One-handed Mastery   Lv 1', 'rgb(47, 190, 109)'], ['FP : 500', 'rgb(255, 255, 255)'],
    ['Character Level: 60', 'rgb(255, 255, 255)'], ['Increases damage while using a one-handed weapon.', 'rgb(255, 255, 255)'],
  ]);
  await expectInside(tree.locator('.hud-skill-tooltip'), tree);
  await page.screenshot({ path: shot('master-tooltip') });

  // Berserk (level 65) onto slot 5 of the bar: a Master's bar takes it (on a phone the tap on Berserk picks it instead of
  // the Master skill the tooltip's tap picked)
  await carry(page, touch, skillIn(tree, BERSERK), itemSlot(page, 5));
  await expect.poll(() => addItemTaskBar(gateway).map((p) => [p.bar, p.slot, p.shortcut.id])).toEqual([[0, 5, berserkSlot]]);
  // the Master skill: dragged onto slot 4 on the desktop; on a phone the Task bar button, then a quick slot by Attack (bar 8)
  if (touch) {
    await master.tap();
    await tree.locator('[data-button="taskbar"]').tap();
    await quickSlot(page, 0).tap();
    await expect.poll(() => addItemTaskBar(gateway).length).toBe(2);
    expect(addItemTaskBar(gateway)[1]).toEqual({
      type: 'addItemTaskBar', bar: 7, slot: 0,
      shortcut: { kind: ShortcutKind.SKILL, id: MASTER_SLOT, type: 0, index: 0, userId: 0, data: 1, text: '' },
    });
    await expect(quickSlot(page, 0)).toHaveAttribute('aria-label', 'Special One-handed Mastery');
  } else {
    await carry(page, touch, master, itemSlot(page, 4));
    await expect.poll(() => addItemTaskBar(gateway).length).toBe(2);
    expect(addItemTaskBar(gateway)[1]).toEqual({
      type: 'addItemTaskBar', bar: 0, slot: 4,
      shortcut: { kind: ShortcutKind.SKILL, id: MASTER_SLOT, type: 0, index: 4, userId: 0, data: 1, text: '' },
    });
    await expect(itemSlot(page, 4)).toHaveAttribute('aria-label', 'Special One-handed Mastery');
  }
  await page.screenshot({ path: shot('master-bar') });
}

async function heroTest(page: Page, touch: boolean, shot: (name: string) => string): Promise<void> {
  const { own, script } = bladeScript(BLADE_HERO, 121, bladeSlots(5, 0));
  const gateway = await playGateway(page, script, { listed: { level: 121, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  const tree = await openSkillWindow(page, touch);

  const master = skillIn(tree, MASTER_SKILL);
  const hero = skillIn(tree, HERO_SKILL);
  await expect(master).toHaveAttribute('data-level', '5');
  await expect(master.locator('.hud-skill-digit')).toHaveAttribute('data-frame', '19'); // its last level: frame 19
  // the Hero skill at level 0, on its picture (Back_Hero_BldDefence.tga at WIDC_CUSTOM6, 2 px up)
  await expect(hero).toHaveAttribute('data-level', '0');
  await expect(hero).toHaveAttribute('aria-label', 'Ultimate Defense');
  const picture = tree.locator('.hud-skills-hero-picture');
  await expect(picture).toBeVisible();
  await expect(picture).toHaveAttribute('src', /back_hero_blddefence/);
  await settled(tree);
  await page.screenshot({ path: shot('hero') });
  await expectWhole(page, tree, [master, hero]);
  // its tooltip, as PutToolTip_Skill writes it (9999999: all the MP and FP, CMover::GetReqMp keeps it)
  expect((await tooltipOf(page, touch, tree, hero)).map(([text]) => text)).toEqual([
    'Ultimate Defense   Lv 0', 'MP : 9999999', 'FP : 9999999', 'Character Level: 120', SKILL.get(HERO_SKILL)!.description,
  ]);
  await expectInside(tree.locator('.hud-skill-tooltip'), tree);
  await page.screenshot({ path: shot('hero-tooltip') });

  // at level 0 it goes nowhere (CWndTaskBar::OnDropIcon); the jewels raise it (OnLegendSkillStart's DOUSESKILLPOINT)
  if (!touch) {
    await carry(page, touch, hero, itemSlot(page, 6));
    expect(addItemTaskBar(gateway)).toEqual([]);
  }
  const raised = own.skills.map((slot, i) => (i === HERO_SLOT ? { ...slot, level: 1 } : slot));
  gateway.pushCache(script.later([writeDoUseSkillPoint(SELF_ID, raised, 0)]));
  await expect(hero).toHaveAttribute('data-level', '1', ON_FRAMES);
  await expect(hero.locator('.hud-skill-icon')).toHaveCSS('background-image', /skill_ragdefence/);
  await expect(hero.locator('.hud-skill-digit')).toHaveAttribute('data-frame', '0');
  await carry(page, touch, hero, itemSlot(page, 6));
  await expect.poll(() => addItemTaskBar(gateway)).toEqual([{
    type: 'addItemTaskBar', bar: 0, slot: 6,
    shortcut: { kind: ShortcutKind.SKILL, id: HERO_SLOT, type: 0, index: 6, userId: 0, data: 1, text: '' },
  }]);
  await expect(itemSlot(page, 6)).toHaveAttribute('aria-label', 'Ultimate Defense');
  await page.screenshot({ path: shot('hero-bar') });
}

test.describe('the Master and Hero skills in the Skill window', () => {
  test('a Blade Master at 60: the Master skill in the Hero section at Lv1, its tooltip, the Blade skills open, onto the bar', async ({ page, hasTouch }, info) => {
    await masterTest(page, hasTouch, (name) => info.outputPath(`${name}-${info.project.name}.png`));
  });

  test('a Blade Hero at 121: the Master skill at its last level, the Hero skill on its picture at Lv0, raised, onto the bar', async ({ page, hasTouch }, info) => {
    await heroTest(page, hasTouch, (name) => info.outputPath(`${name}-${info.project.name}.png`));
  });
});

test.describe('iPad Air landscape (the phone layout)', () => {
  test.use({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  test.beforeEach(() => {
    test.skip(test.info().project.name !== 'chromium', 'the tablet is emulated from the desktop project');
  });

  test('a Blade Hero on an iPad: the Hero section whole, both skills, their tooltip, onto the bar', async ({ page }, info) => {
    await heroTest(page, true, (name) => info.outputPath(`${name}-ipad.png`));
  });

  test('a Blade Master on an iPad: the Master skill, onto a quick slot', async ({ page }, info) => {
    await masterTest(page, true, (name) => info.outputPath(`${name}-ipad.png`));
  });
});
