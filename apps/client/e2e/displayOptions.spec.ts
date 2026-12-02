// 2026-11-27 (display-options, docs/2026-11-27-display-options.md): the Option window's Video page, on the desktop and on
// the phone, against the pretend servers: each option applied at once (the name tags dropped and made again, the weapon
// glow ended, fewer movers drawn, the 3D view's pixels) and kept in the browser; and the camera's zoom on the phone, a
// two-finger pinch, out to V15's 7 and, with Expand Camera Viewpoint, to 15.

import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddPlayer, writeAddSelf } from '@flyffweb/testkit';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MI_FEMALE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, groundAt,
  playGateway, self,
} from './worldHarness';

test.setTimeout(150_000);

const LEAD_ID = 9300;
const LEAD_AT: Vec3 = [6967, groundAt(6967, 3323), 3323];
/** II_WEA_SWO_WOODEN on PARTS_RWEAPON, +10: it glows (weaponGlow.ts: a weapon without an element from +6). */
const SWORD = 21;
const lead: AddedMover = {
  ...BASE, index: MI_FEMALE, pos: LEAD_AT, angle: 180, objectId: LEAD_ID, isPlayer: true,
  player: {
    ...SELF_PLAYER, self: false, name: 'Lead', sex: 1, playerId: 70002, level: 75, job: 16, equipmentObjectIds: [],
    worn: [...FEMALE_VAGRANT, { part: 10, itemId: SWORD, flag: 0, option: 10 }],
  },
};

const isPhone = (): boolean => test.info().project.use.hasTouch === true;
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}-${isPhone() ? 'phone' : 'desktop'}.png`) });
const tagOf = async (page: Page, objectId: number): Promise<string | null> =>
  (await page.evaluate(() => window.__client!.tags())).find((t) => t.objectId === objectId)?.text ?? null;
const display = (page: Page) => page.evaluate(() => window.__client!.display!()!);
const kept = async (page: Page): Promise<Record<string, unknown>> =>
  JSON.parse((await page.evaluate(() => localStorage.getItem('flyffweb.gameOptions'))) ?? '{}') as Record<string, unknown>;

async function enter(page: Page): Promise<void> {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddPlayer(LEAD_ID, lead), writeAddMonster(aibatt.objectId, aibatt)],
  });
  await playGateway(page, script);
  await enterFlaris(page);
}

/** The Option window opened from the Start menu, on its Video page; the whole window on the screen. */
async function openVideo(page: Page): Promise<ReturnType<Page['locator']>> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await expect(option).toBeVisible();
  await option.getByRole('tab', { name: 'Video' }).click();
  // (a page is a box of no size holding its placed controls: they are what is seen)
  await expect(option.locator('[data-page="video"] [data-static="objectRange"]')).toBeVisible();
  await expect(option.locator('[data-page="game"] [data-static="trade"]')).toBeHidden();
  await expect(option.getByRole('tab', { name: 'Video' })).toHaveAttribute('aria-selected', 'true');
  const panel = (await option.boundingBox())!;
  const size = page.viewportSize()!;
  expect(panel.x).toBeGreaterThanOrEqual(0);
  expect(panel.y).toBeGreaterThanOrEqual(0);
  expect(panel.x + panel.width).toBeLessThanOrEqual(size.width + .5);
  expect(panel.y + panel.height).toBeLessThanOrEqual(size.height + .5);
  return option;
}

test('the Video page: names, glow, characters, resolution and object range applied at once, and kept', async ({ page }) => {
  // 2026-11-28 (graphics-presets): last week's settings kept (Custom), so that phones do not start at Balanced
  await page.addInitScript(() => {
    if (sessionStorage.getItem('kept') !== null) return;
    sessionStorage.setItem('kept', '1');
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1 }));
  });
  await enter(page);
  await expect.poll(() => tagOf(page, LEAD_ID), ON_FRAMES).toBe('Lead');
  await expect.poll(() => tagOf(page, aibatt.objectId), ON_FRAMES).toBe('Aibatt');
  await expect.poll(() => tagOf(page, SELF_ID), ON_FRAMES).not.toBeNull();
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBeGreaterThan(0);
  const before = await display(page);
  expect(before.drawnLimit).toBe(isPhone() ? 30 : 60);

  const option = await openVideo(page);
  await shot(page, 'video-page');
  const check = (id: string) => option.locator(`.hud-six-frame[data-option="${id}"]`);
  const radio = (id: string, level: 0 | 1 | 2) => option.locator(`.hud-radio[data-option="${id}"][data-value="${level}"]`);
  for (const id of ['showMyName', 'showOthersName', 'showMonsterName', 'showPetName', 'myItemGlow', 'othersItemGlow', 'cameraLock']) {
    await expect(check(id)).toHaveAttribute('aria-checked', 'true');
  }
  await expect(check('zoomExpand')).toHaveAttribute('aria-checked', 'false');
  await expect(radio('objectRange', 1)).toHaveAttribute('aria-checked', 'true');

  // the names: each check drops its own tags at once, and only those
  await check('showOthersName').click();
  await expect.poll(() => tagOf(page, LEAD_ID), ON_FRAMES).toBeNull();
  expect(await tagOf(page, aibatt.objectId)).toBe('Aibatt');
  await check('showMonsterName').click();
  await expect.poll(() => tagOf(page, aibatt.objectId), ON_FRAMES).toBeNull();
  await check('showMyName').click();
  await expect.poll(() => tagOf(page, SELF_ID), ON_FRAMES).toBeNull();
  // the glow of Lead's +10 sword ends
  await check('othersItemGlow').click();
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBe(0);
  // fewer movers a frame, and the 3D view at half its pixel ratio
  await radio('crowd', 2).click();
  await radio('resolution', 2).click();
  await radio('objectRange', 2).click();
  await expect.poll(async () => (await display(page)).drawnLimit).toBe(isPhone() ? 10 : 15);
  await expect.poll(async () => (await display(page)).pixelRatio).toBeCloseTo(before.pixelRatio / 2, 5);
  await check('zoomExpand').click();
  await shot(page, 'video-page-changed');
  expect(await kept(page)).toMatchObject({
    showMyName: false, showOthersName: false, showMonsterName: false, showPetName: true, myItemGlow: true, othersItemGlow: false,
    crowd: 2, resolution: 2, objectRange: 2, zoomLimit: false, cameraLock: true,
  });
  // the page drew on with nothing hidden left behind, and nothing went wrong
  await page.waitForTimeout(500);
  expect((await page.evaluate(() => window.__client!.perf())).errors).toEqual([]);

  // shown as kept when the window opens again; back on, the tags come back
  await option.locator('.hud-window-close').click();
  await expect(option).toBeHidden();
  const again = await openVideo(page);
  await expect(again.locator('.hud-six-frame[data-option="showOthersName"]')).toHaveAttribute('aria-checked', 'false');
  await expect(again.locator('.hud-radio[data-option="crowd"][data-value="2"]')).toHaveAttribute('aria-checked', 'true');
  await again.locator('.hud-six-frame[data-option="showOthersName"]').click();
  await again.locator('.hud-six-frame[data-option="othersItemGlow"]').click();
  await again.locator('.hud-radio[data-option="resolution"][data-value="0"]').click();
  await expect.poll(() => tagOf(page, LEAD_ID), ON_FRAMES).toBe('Lead');
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBeGreaterThan(0);
  await expect.poll(async () => (await display(page)).pixelRatio).toBeCloseTo(before.pixelRatio, 5);
  expect(await tagOf(page, aibatt.objectId)).toBeNull();
});

test('the options kept are drawn from the start of the next visit', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('kept') !== null) return;
    sessionStorage.setItem('kept', '1');
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ showOthersName: false, crowd: 1, resolution: 1 }));
  });
  await enter(page);
  await expect.poll(() => tagOf(page, aibatt.objectId), ON_FRAMES).toBe('Aibatt');
  expect(await tagOf(page, LEAD_ID)).toBeNull();
  const now = await display(page);
  expect(now.drawnLimit).toBe(isPhone() ? 20 : 30);
  const screen = await page.evaluate(() => Math.min(window.devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
  expect(now.pixelRatio).toBeCloseTo(screen * 0.75, 5);
});

test('2026-11-28 (graphics-presets): the Graphics slider sets every setting at once, a hand change makes it Custom', async ({ page }) => {
  await enter(page);
  const option = await openVideo(page);
  const slider = option.locator('[data-option="graphics"]');
  const stepName = option.locator('[data-static="graphicsStep"]');
  const radio = (id: string, level: number) => option.locator(`.hud-radio[data-option="${id}"][data-value="${level}"]`);
  // the first visit: a PC at Best Looking, a phone at Balanced
  await expect(slider).toHaveAttribute('aria-valuenow', isPhone() ? '2' : '4');
  await expect(stepName).toHaveText(isPhone() ? 'Balanced' : 'Best Looking');
  await shot(page, 'graphics-first');
  // (the phone's Balanced has Resolution Auto, which may have softened the view already: the screen's own ratio is used)
  const screen = await page.evaluate(() => Math.min(window.devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
  const before = { pixelRatio: screen };
  // to Fastest: every setting the slider covers at its Fastest value, at once
  await slider.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowLeft');
  await expect(stepName).toHaveText('Fastest');
  await expect(radio('crowd', 2)).toHaveAttribute('aria-checked', 'true');
  await expect(radio('detail', 2)).toHaveAttribute('aria-checked', 'true');
  await expect(radio('frameRate', 0)).toHaveAttribute('aria-checked', 'true');
  await expect.poll(async () => (await display(page)).drawnLimit).toBe(isPhone() ? 10 : 15);
  await expect.poll(async () => (await display(page)).pixelRatio).toBeCloseTo(before.pixelRatio / 2, 5);
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBe(0);
  await shot(page, 'graphics-fastest');
  expect(await kept(page)).toMatchObject({
    graphics: 0, resolution: 2, objectRange: 2, crowd: 2, detail: 2, effects: 2, othersItemGlow: false, frameRate: 0, antiAliasing: false,
  });
  // Anti-Aliasing changed on a PC (on at Best Looking): the reload line; a phone's renderer was made without it (Balanced)
  if (isPhone()) await expect(option.locator('[data-static="reloadNote"]')).toBeHidden();
  else await expect(option.locator('[data-static="reloadNote"]')).toBeVisible();
  // a hand change: Custom; the names are not the slider's
  await option.locator('.hud-six-frame[data-option="showOthersName"]').click();
  await expect(stepName).toHaveText('Fastest');
  await radio('detail', 0).click();
  await expect(stepName).toHaveText('Custom');
  expect(await kept(page)).toMatchObject({ graphics: 'custom', detail: 0 });
  await page.waitForTimeout(300);
  expect((await page.evaluate(() => window.__client!.perf())).errors).toEqual([]);
});

test('2026-11-28 (graphics-presets): a kept step is drawn from the start of the next visit', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('kept') !== null) return;
    sessionStorage.setItem('kept', '1');
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({
      graphics: 0, resolution: 2, objectRange: 2, crowd: 2, detail: 2, effects: 2, myItemGlow: true, othersItemGlow: false,
      frameRate: 0, antiAliasing: false,
    }));
  });
  await enter(page);
  const now = await display(page);
  expect(now.drawnLimit).toBe(isPhone() ? 10 : 15);
  const screen = await page.evaluate(() => Math.min(window.devicePixelRatio, matchMedia('(pointer: coarse)').matches ? 1.5 : 2));
  expect(now.pixelRatio).toBeCloseTo(screen * 0.5, 5);
  const option = await openVideo(page);
  await expect(option.locator('[data-static="graphicsStep"]')).toHaveText('Fastest');
  // made without antialiasing, as kept: no reload line
  await expect(option.locator('[data-static="reloadNote"]')).toBeHidden();
});

test('custom (owner 2026-12-02): Animation: the status face and the bag\'s body play their motion; off, the still picture', async ({ page }) => {
  await enter(page);
  const live = () => page.evaluate(() => window.__client!.livePortraits!());
  const bag = page.locator('.hud-inventory');
  // the status window's face (open from the start) plays: picture after picture read back
  await expect.poll(async () => (await live()).face.shown, ON_FRAMES).toBe(true);
  await expect.poll(async () => (await live()).face.pictures, ON_FRAMES).toBeGreaterThan(3);
  await expect(page.locator('.hud-status-face canvas')).toHaveCount(1);
  // the bag closed: no model for it, nothing drawn
  expect((await live()).body).toEqual({ shown: false, pictures: 0 });
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  else await page.keyboard.press('i');
  await expect(bag).toBeVisible();
  await expect.poll(async () => (await live()).body.shown, ON_FRAMES).toBe(true);
  await expect.poll(async () => (await live()).body.pictures, ON_FRAMES).toBeGreaterThan(3);
  await expect(bag.locator('.inventory-preview canvas')).toBeVisible();
  await shot(page, 'animation-bag');
  // closed: its model let go, no more pictures
  await bag.locator('.hud-window-close').click();
  await expect(bag).toBeHidden();
  await expect.poll(async () => (await live()).body.shown, ON_FRAMES).toBe(false);
  const closed = (await live()).body.pictures;
  await page.waitForTimeout(500);
  expect((await live()).body.pictures).toBe(closed);

  // both checks off: the face's model let go too, the still pictures kept in their boxes
  const option = await openVideo(page);
  const check = (id: string) => option.locator(`.hud-six-frame[data-option="${id}"]`);
  await expect(check('statusAnimation')).toHaveAttribute('aria-checked', 'true');
  await expect(check('inventoryAnimation')).toHaveAttribute('aria-checked', 'true');
  await shot(page, 'animation-options');
  await check('statusAnimation').click();
  await check('inventoryAnimation').click();
  expect(await kept(page)).toMatchObject({ statusAnimation: false, inventoryAnimation: false });
  await expect.poll(async () => (await live()).face.shown, ON_FRAMES).toBe(false);
  await option.locator('.hud-window-close').click();
  if (isPhone()) await page.getByRole('button', { name: 'Bag', exact: true }).tap();
  else await page.keyboard.press('i');
  await expect(bag).toBeVisible();
  await expect(bag.locator('.inventory-preview canvas')).toBeVisible(ON_FRAMES);
  await page.waitForTimeout(500);
  expect(await live()).toMatchObject({ face: { shown: false }, body: { shown: false } });
  await expect(page.locator('.hud-status-face canvas')).toHaveCount(1);
  expect((await page.evaluate(() => window.__client!.perf())).errors).toEqual([]);
});

/** Two fingers on the world, `from` px apart, moved to `to` px apart, then let go (CDP touches, as a phone's). */
async function pinch(page: Page, session: CDPSession, from: number, to: number): Promise<void> {
  const size = page.viewportSize()!;
  const y = size.height * .4;
  const at = (spread: number) => [{ id: 1, x: size.width / 2 - spread / 2, y }, { id: 2, x: size.width / 2 + spread / 2, y }];
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at(from)[0]!] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
  for (let i = 1; i <= 6; i++) {
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(from + ((to - from) * i) / 6) });
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** The scale an open window is drawn at (frame.ts: a phone's windows at the chosen Window Size, phoneWindows.ts). */
const drawnScale = (frame: ReturnType<Page['locator']>): Promise<number> =>
  frame.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).a);

test('custom (owner 2026-12-02): a phone\'s Window Size, Medium by default; Small and Large redraw the open windows at once, kept', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone\'s option: a PC keeps Neuz\'s sizes');
  await enter(page);
  const option = await openVideo(page);
  const radio = (level: 0 | 1 | 2) => option.locator(`.hud-radio[data-option="windowSize"][data-value="${level}"]`);
  await expect(option.locator('[data-static="windowSize"]')).toHaveText('Window Size');
  await expect(radio(1)).toHaveAttribute('aria-checked', 'true');
  expect(await drawnScale(option)).toBeCloseTo(0.8, 3);
  await radio(0).click();
  await expect.poll(() => drawnScale(option)).toBeCloseTo(0.7, 3);
  await shot(page, 'window-size-small');
  await radio(2).click();
  await expect.poll(() => drawnScale(option)).toBeCloseTo(0.9, 3);
  await shot(page, 'window-size-large');
  // still whole on the screen, 8 px down
  const box = (await option.boundingBox())!;
  const size = page.viewportSize()!;
  expect(Math.round(box.y)).toBe(8);
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(size.width + 0.5);
  expect(await kept(page)).toMatchObject({ windowSize: 2 });
  expect((await page.evaluate(() => window.__client!.perf())).errors).toEqual([]);
});

test('custom (owner 2026-12-02): a kept Window Size draws a phone\'s windows from the start of the next visit', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone\'s option: a PC keeps Neuz\'s sizes');
  await page.addInitScript(() => {
    if (sessionStorage.getItem('kept') !== null) return;
    sessionStorage.setItem('kept', '1');
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 2, windowSize: 0 }));
  });
  await enter(page);
  const option = await openVideo(page);
  await expect(option.locator('.hud-radio[data-option="windowSize"][data-value="0"]')).toHaveAttribute('aria-checked', 'true');
  expect(await drawnScale(option)).toBeCloseTo(0.7, 3);
});

test('the phone: a pinch zooms in and out, to 7 and with Expand Camera Viewpoint to 15', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'the pinch is the phone\'s');
  await enter(page);
  const session = await page.context().newCDPSession(page);
  const zoom = async () => (await display(page)).zoom;
  expect(await zoom()).toBe(6);
  // fingers apart: in
  await pinch(page, session, 80, 280);
  const zoomedIn = await zoom();
  expect(zoomedIn).toBeLessThan(3);
  // fingers together: out, as far as V15's ZOOMLIMIT lets it (7)
  await pinch(page, session, 300, 60);
  await pinch(page, session, 300, 60);
  expect(await zoom()).toBe(7);
  const option = await openVideo(page);
  await option.locator('.hud-six-frame[data-option="zoomExpand"]').click();
  await option.locator('.hud-window-close').click();
  await pinch(page, session, 300, 60);
  await pinch(page, session, 300, 60);
  expect(await zoom()).toBeGreaterThan(10);
  await page.screenshot({ path: test.info().outputPath('pinch-zoomed-out-phone.png') });
  await session.detach();
});
