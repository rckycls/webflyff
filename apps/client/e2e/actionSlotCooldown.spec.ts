// The action slot as Neuz draws it (`CWndTaskBar::OnDraw`, WndTaskBar.cpp:1035-1079). 2026-12-09 (owner: "make action
// slot work like how they work on original v15"): the action points not reached yet are one flat half-black box from the
// second slot to the fifth's end, whatever the slots hold, and a pulsing violet lamp goes round the slots the points reach
// (`RenderOutLineLamp`, :2856-2903); the points rise by 2 each 3 s (`CMover::ProcessActionPoint`). (2026-12-08's shade
// inside each skill's square is gone.) A skill's cool-down still sweeps over its square as on the bars (`RenderCollTime`,
// :2819-2842; custom 2026-12-08). On the desktop and a phone, held on its side and upright (the game turned).

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { NULL_ID, ShortcutKind } from '@flyffweb/protocol';
import type { AddedMover, OwnCharacter, Shortcut, TaskBar } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf, writeSetActionPoint, writeTaskBar, writeUseSkill,
} from '@flyffweb/testkit';
import { Sut } from '../src/world/sim/constants';
import {
  MADRIGAL, MALE_VAGRANT, MONSTER_ID, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, playGateway, self,
} from './worldHarness';

test.describe.configure({ timeout: 180_000 });

/** Power Swing (`propSkill.txt`, id 131): a 10 s cool-down at level 1 (the skills catalog's `levels[0].cooldown`). */
const POWER_SWING = 131;
/** A phone held upright: the game is turned (turnedFrame.ts), as turnedTooltip.spec.ts has it. */
const UPRIGHT = { width: 390, height: 844 };
/** `SKILL_SIZE` (WndTaskBar.cpp:184) and the lamp's `thick` (:2859), in the bar's own pixels. */
const SKILL_SIZE = 28;
const THICK = 10;

/** Webby with Clean Hit, Flurry and Over Cut, and Power Swing in its 4th skill slot. */
function own(): OwnCharacter {
  const base = newVagrantOwn();
  const skills = base.skills.map((slot, i) => (i < 3 ? { ...slot, level: [3, 3, 1][i]! } : i === 3 ? { skill: POWER_SWING, level: 1 } : slot));
  return { ...base, skills };
}

const queued = (skillIndex: number, slot: number): Shortcut =>
  ({ kind: ShortcutKind.SKILL, id: skillIndex, type: 0, index: slot, userId: 0, data: 2, text: '' });

const queueSlot = (page: Page, slot: number): Locator => page.locator(`.hud-slot[data-row="queue"][data-slot="${slot}"]`);
const apBox = (page: Page): Locator => page.locator('.hud-taskbar-ap');
const lamp = (page: Page): Locator => page.locator('.hud-taskbar-lamp');
const coolDone = (page: Page, slot: number): Promise<number> =>
  queueSlot(page, slot).evaluate((e) => parseFloat(e.style.getPropertyValue('--cool-done')));
const actionPoint = async (page: Page): Promise<number> => (await page.evaluate(() => window.__client!.own()))?.actionPoint ?? -1;

type Box = { x: number; y: number; width: number; height: number };

/** The box round `locators`, in the page's pixels. */
async function boxOf(locators: Locator[]): Promise<Box> {
  const boxes = await Promise.all(locators.map(async (l) => (await l.boundingBox())!));
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  const right = Math.max(...boxes.map((b) => b.x + b.width)), bottom = Math.max(...boxes.map((b) => b.y + b.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** `inner` lies inside `outer`, to `margin` pixels. */
function expectInside(inner: Box, outer: Box, margin = 0.5): void {
  expect(inner.x).toBeGreaterThan(outer.x - margin);
  expect(inner.y).toBeGreaterThan(outer.y - margin);
  expect(inner.x + inner.width).toBeLessThan(outer.x + outer.width + margin);
  expect(inner.y + inner.height).toBeLessThan(outer.y + outer.height + margin);
}

/**
 * Where the box and the lamp stand against the action slot's first slot (the bar not turned): the box `SKILL_SIZE + 2`
 * high at the slots' top, ending at the fifth slot's end, its left edge `SKILL_SIZE` + the lit width past the first
 * slot's; the lamp `THICK` round the first `show` slots, from one px below their top. The lit width it has, in the bar's
 * pixels (all four slots' with no box).
 */
async function expectDrawn(page: Page, show: number): Promise<number> {
  const first = (await queueSlot(page, 0).boundingBox())!;
  const scale = first.width / SKILL_SIZE;
  const near = (a: number, b: number, what: string): void => expect(Math.abs(a - b), what).toBeLessThan(1);
  await expect(lamp(page)).toHaveAttribute('data-show', String(show));
  const glow = (await lamp(page).boundingBox())!;
  near(glow.x, first.x - THICK * scale, 'lamp x');
  near(glow.y, first.y + (1 - THICK) * scale, 'lamp y');
  near(glow.width, (SKILL_SIZE * show + 2 * THICK) * scale, 'lamp width');
  near(glow.height, (SKILL_SIZE + 2 * THICK) * scale, 'lamp height');
  if (await apBox(page).isHidden()) return SKILL_SIZE * 4;
  const box = (await apBox(page).boundingBox())!;
  near(box.y, first.y, 'box y');
  near(box.height, (SKILL_SIZE + 2) * scale, 'box height');
  near(box.x + box.width, first.x + SKILL_SIZE * 5 * scale, 'box right');
  return (box.x - first.x) / scale - SKILL_SIZE;
}

/** The action slot (its button and five slots) as a picture in `E2E_SHOTS_DIR`, when it is set. */
async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.E2E_SHOTS_DIR;
  if (dir === undefined) return;
  const box = await boxOf([page.locator('.hud-taskbar-action'), queueSlot(page, 0), queueSlot(page, 4)]);
  const pad = 16;
  await page.screenshot({
    path: `${dir}/${process.env.E2E_SHOTS_TAG ?? 'after'}-${name}-${test.info().project.name}.png`,
    clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
    // the lamp at its brightest (its pulse stopped), not wherever the pulse is
    animations: 'disabled',
  });
}

test("the action slot: V15's box over the points not reached and the lamp round those reached; a skill's cool-down", async ({ page }) => {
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
  // nothing of the action points inside the slots any more (2026-12-08's per-skill shade)
  await expect(page.locator('.hud-slot-ap')).toHaveCount(0);

  // 30 points (and the few the clock has added since, below 50): 61 to 82 px lit, the box from 5 px into the fourth
  // slot over the empty fifth; the lamp round three slots, pulsing
  gateway.pushCache(script.later([writeSetActionPoint(NULL_ID, 30)]));
  await expect(apBox(page)).toBeVisible();
  const lit30 = await expectDrawn(page, 3);
  expect(lit30).toBeGreaterThan(61 - 1);
  expect(lit30).toBeLessThan(82 + 1);
  expect(await lamp(page).evaluate((e) => getComputedStyle(e).animationName)).toBe('hud-lamp');
  await shot(page, 'action-slot-ap30');

  // 100 points: no box; the lamp round the four skills held, not the empty fifth slot
  gateway.pushCache(script.later([writeSetActionPoint(NULL_ID, 100)]));
  await expect(apBox(page)).toBeHidden();
  await expectDrawn(page, 4);
  await shot(page, 'action-slot-ap100');

  // 0 points: the box over the four slots after the first, the lamp round the first; then the clock adds 2 each 3 s
  gateway.pushCache(script.later([writeSetActionPoint(NULL_ID, 0)]));
  await expect(lamp(page)).toHaveAttribute('data-show', '1');
  await expect.poll(() => actionPoint(page), { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
  const lit = await expectDrawn(page, 1);
  expect(lit).toBeGreaterThan(5 - 1); // at least 2 points: (2 * 28) / 10
  expect(lit).toBeLessThan(SKILL_SIZE);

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

  // a phone held upright: the game is turned, and the box and the lamp with the slots
  if (test.info().project.use.hasTouch === true) {
    await page.setViewportSize(UPRIGHT);
    await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-turned'))).toBe(true);
    await expect(apBox(page)).toBeVisible();
    await expect(lamp(page)).toBeVisible();
    const slots = await boxOf([0, 1, 2, 3, 4].map((i) => queueSlot(page, i)));
    // the box is 2 px taller than the slots (SKILL_SIZE + 2), turned with them
    expectInside((await apBox(page).boundingBox())!, slots, 2.5);
    expectInside((await queueSlot(page, 0).boundingBox())!, (await lamp(page).boundingBox())!);
    await shot(page, 'action-slot-cooling-turned');
  }

  // gone the moment the skill is ready (10 s after the hit)
  await expect(queueSlot(page, 3)).not.toHaveAttribute('data-cooling', '', { timeout: 15_000 });
});
