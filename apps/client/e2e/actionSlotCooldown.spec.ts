// 2026-12-08 (owner: "make action slot cooldown proper"): the action slot's shading, inside each skill's own square. Neuz
// shades the action points not reached yet with one flat box from the second slot to the fifth's end (`OnDraw`,
// WndTaskBar.cpp:1035-1060): at 30 points it began 5 px into the fourth icon and ran on over the empty fifth slot. Here
// each skill's square takes its own share of it (taskBar.ts `actionPointShade`), and a skill's cool-down sweeps over its
// square as on the bars (`RenderCollTime`, :2819-2842; custom on the action slot), on the desktop and a phone, held on its
// side and upright (the game turned).

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ShortcutKind } from '@flyffweb/protocol';
import type { AddedMover, OwnCharacter, Shortcut, TaskBar } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf, writeTaskBar, writeUseSkill } from '@flyffweb/testkit';
import { Sut } from '../src/world/sim/constants';
import {
  MADRIGAL, MALE_VAGRANT, MONSTER_ID, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, playGateway, self,
} from './worldHarness';

test.describe.configure({ timeout: 180_000 });

/** Power Swing (`propSkill.txt`, id 131): a 10 s cool-down at level 1 (the skills catalog's `levels[0].cooldown`). */
const POWER_SWING = 131;
/** A phone held upright: the game is turned (turnedFrame.ts), as turnedTooltip.spec.ts has it. */
const UPRIGHT = { width: 390, height: 844 };

/** Webby with Clean Hit, Flurry and Over Cut, and Power Swing in its 4th skill slot. */
function own(): OwnCharacter {
  const base = newVagrantOwn();
  const skills = base.skills.map((slot, i) => (i < 3 ? { ...slot, level: [3, 3, 1][i]! } : i === 3 ? { skill: POWER_SWING, level: 1 } : slot));
  return { ...base, skills };
}

const queued = (skillIndex: number, slot: number): Shortcut =>
  ({ kind: ShortcutKind.SKILL, id: skillIndex, type: 0, index: slot, userId: 0, data: 2, text: '' });

const queueSlot = (page: Page, slot: number): Locator => page.locator(`.hud-slot[data-row="queue"][data-slot="${slot}"]`);
const apShade = (page: Page, slot: number): Locator => queueSlot(page, slot).locator('.hud-slot-ap');
const coolDone = (page: Page, slot: number): Promise<number> =>
  queueSlot(page, slot).evaluate((e) => parseFloat(e.style.getPropertyValue('--cool-done')));

/** The box round `locators`, in the page's pixels. */
async function boxOf(locators: Locator[]): Promise<{ x: number; y: number; width: number; height: number }> {
  const boxes = await Promise.all(locators.map(async (l) => (await l.boundingBox())!));
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width)), bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** `shade` covers exactly `icon`'s square: no more, no less. */
async function expectSameSquare(shade: Locator, icon: Locator): Promise<void> {
  const [a, b] = [(await shade.boundingBox())!, (await icon.boundingBox())!];
  for (const key of ['x', 'y', 'width', 'height'] as const) expect(Math.abs(a[key] - b[key]), key).toBeLessThan(0.5);
}

/** The action slot (its button and five slots) as a picture in `E2E_SHOTS_DIR`, when it is set. */
async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_SHOTS_DIR;
  if (dir === undefined) return;
  const box = await boxOf([page.locator('.hud-taskbar-action'), queueSlot(page, 0), queueSlot(page, 4)]);
  const pad = 12;
  await page.screenshot({
    path: `${dir}/${process.env.E2E_SHOTS_TAG ?? 'after'}-${name}-${test.info().project.name}.png`,
    clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
  });
}

test("the action slot: the action points and a skill's cool-down are shaded inside each skill's own square", async ({ page }) => {
  const character = own();
  const bar: TaskBar = { applets: [], items: [], queue: [queued(0, 0), queued(1, 1), queued(2, 2), queued(3, 3)], actionPoint: 30 };
  const webby: AddedMover = { ...self, hitPoint: 230, player: { ...SELF_PLAYER, level: 60, sta: character.sta, dex: character.dex, own: character } };
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby),
    others: [writeTaskBar(SELF_ID, bar), writeAddMonster(MONSTER_ID, aibatt)],
  });
  const gateway = await playGateway(page, script, { listed: { level: 60, equipment: MALE_VAGRANT } });
  await enterFlaris(page);
  for (const i of [0, 1, 2, 3]) await expect(queueSlot(page, i)).toHaveAttribute('data-kind', 'skill');

  // 30 points light three slots and 5 px of the fourth's 28: the fourth skill's square is shaded, cleared clockwise by
  // 5/28; the first three none, and the empty fifth none (Neuz's box ran on over it)
  await expect(page.locator('.hud-taskbar-ap')).toHaveCount(0);
  for (const i of [0, 1, 2, 4]) await expect(apShade(page, i)).toBeHidden();
  await expect(apShade(page, 3)).toBeVisible();
  expect(await apShade(page, 3).evaluate((e) => e.style.getPropertyValue('--ap-lit'))).toBe('17.9%');
  await expectSameSquare(apShade(page, 3), queueSlot(page, 3).locator('.hud-slot-icon'));
  await shot(page, 'action-slot-ap30');

  // Power Swing confirmed by the server: its 10 s cool-down sweeps over its square in the action slot, and goes on
  gateway.pushCache(script.later([writeUseSkill(SELF_ID, POWER_SWING, 1, MONSTER_ID, Sut.NORMAL, 1)]));
  await expect(queueSlot(page, 3)).toHaveAttribute('data-cooling', '');
  for (const i of [0, 1, 2, 4]) expect(await queueSlot(page, i).getAttribute('data-cooling')).toBeNull();
  const sweep = await queueSlot(page, 3).evaluate((e) => {
    const after = getComputedStyle(e, '::after');
    return [after.position, after.top, after.left, after.width, after.height, getComputedStyle(e).width, getComputedStyle(e).height];
  });
  expect(sweep).toEqual(['absolute', '0px', '0px', '28px', '28px', '28px', '28px']);
  const first = await coolDone(page, 3);
  await expect.poll(() => coolDone(page, 3)).toBeGreaterThan(first + 5);
  await shot(page, 'action-slot-cooling');

  // a phone held upright: the game is turned, and the shading with its slots
  if (test.info().project.use.hasTouch === true) {
    await page.setViewportSize(UPRIGHT);
    await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-turned'))).toBe(true);
    await expect(apShade(page, 3)).toBeVisible();
    await expectSameSquare(apShade(page, 3), queueSlot(page, 3).locator('.hud-slot-icon'));
    await shot(page, 'action-slot-cooling-turned');
  }

  // gone the moment the skill is ready (10 s after the hit)
  await expect(queueSlot(page, 3)).not.toHaveAttribute('data-cooling', '', { timeout: 15_000 });
});
