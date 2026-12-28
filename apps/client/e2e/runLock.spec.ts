// custom (owner 2026-12-28): the phone's stick always goes at the character's gait (a part push no longer walks), the small
// Walk / Run button switches it, and the run lock: a push lifted on the padlock over the stick goes on running ahead of the
// camera until the stick's side of the screen is touched again.

import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { PacketType } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, ownAt, playGateway, self, sentOf } from './worldHarness';

/** `OBJSTAF_WALK`. */
const WALK = 0x2;
const LOCK_AT = 104;

test.setTimeout(120_000);
test.skip(({ hasTouch }) => !hasTouch, "the stick and its buttons are a touch screen's");

interface Finger { id: number; x: number; y: number }
const touch = (session: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: Finger[]): Promise<unknown> =>
  session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
const steps = (page: Page, n: number): Promise<void> => page.evaluate((count) => window.__client!.step(count), n);
const own = async (page: Page) => (await page.evaluate(() => window.__client!.movers())).find((m) => m.objectId === SELF_ID)!;
/** How far the character goes in `n` steps, and which way (radians). */
async function went(page: Page, n: number): Promise<{ far: number; way: number }> {
  const from = await ownAt(page);
  await steps(page, n);
  const to = await ownAt(page);
  return { far: Math.hypot(to[0] - from[0], to[2] - from[2]), way: Math.atan2(to[0] - from[0], to[2] - from[2]) };
}

async function enter(page: Page, stateFlag = 0) {
  const gateway = await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, stateFlag, player: { ...SELF_PLAYER, own: newVagrantOwn() } }), others: [],
  }));
  await enterFlaris(page);
  await page.evaluate(() => window.__client!.pause());
  return { gateway, session: await page.context().newCDPSession(page) };
}

test('a part push runs, Walk / Run switches it, and a character saved walking enters running', async ({ page }, info) => {
  const { gateway, session } = await enter(page, WALK);
  await steps(page, 2);
  expect((await own(page)).stateFlag & WALK).toBe(0);
  const gait = page.getByRole('button', { name: 'Walk / Run', exact: true });
  await expect(gait).toHaveAttribute('data-gait', 'run');
  await expect(gait).toHaveText('RUN');

  const thumb = { id: 1, x: 120, y: page.viewportSize()!.height * .65 };
  await touch(session, 'touchStart', thumb);
  await touch(session, 'touchMove', { ...thumb, y: thumb.y - 20 }); // a third of the way
  await steps(page, 5);
  const ran = await went(page, 20);
  expect((await own(page)).stateFlag & WALK).toBe(0);
  await touch(session, 'touchMove', { ...thumb, y: thumb.y - 58 });
  expect((await went(page, 20)).far).toBeCloseTo(ran.far, 1);

  // the button with the stick still held: a quarter of the run, and back
  const box = (await gait.boundingBox())!;
  const press = { id: 2, x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const push = { ...thumb, y: thumb.y - 58 };
  const behaviors = sentOf(gateway, PacketType.PLAYERBEHAVIOR).length;
  await touch(session, 'touchStart', push, press);
  await touch(session, 'touchEnd', press);
  await steps(page, 2);
  await expect(gait).toHaveAttribute('data-gait', 'walk');
  await expect(gait).toHaveText('WALK');
  await expect.poll(() => sentOf(gateway, PacketType.PLAYERBEHAVIOR).length).toBe(behaviors + 1);
  expect((await went(page, 20)).far / ran.far).toBeCloseTo(.25, 1);
  await page.screenshot({ path: info.outputPath('walking.png') });
  await touch(session, 'touchStart', push, press);
  await touch(session, 'touchEnd', press);
  await steps(page, 2);
  await expect(gait).toHaveAttribute('data-gait', 'run');
  await touch(session, 'touchEnd');
  await steps(page, 2);
  expect((await went(page, 20)).far).toBeLessThan(.01);
});

test('the run lock: lifted on the padlock the run goes on, the camera steers it, a touch on the stick stops it', async ({ page }, info) => {
  const { gateway, session } = await enter(page);
  const size = page.viewportSize()!;
  const thumb = { id: 1, x: 120, y: size.height * .65 };
  const onLock = { ...thumb, y: thumb.y - LOCK_AT };
  await touch(session, 'touchStart', thumb);
  await touch(session, 'touchMove', { ...thumb, y: thumb.y - 50 });
  await steps(page, 1);
  await expect(page.locator('.joystick-lock')).toBeVisible();
  await page.screenshot({ path: info.outputPath('pushing.png') });
  // the padlock is where the finger must go, on the screen
  const lock = (await page.locator('.joystick-lock').boundingBox())!;
  expect(lock.y).toBeGreaterThanOrEqual(0);
  expect(lock.y + lock.height / 2).toBeCloseTo(onLock.y, 0);
  await touch(session, 'touchMove', onLock);
  await touch(session, 'touchEnd');
  await steps(page, 5);
  const ran = await went(page, 20);
  expect(ran.far).toBeGreaterThan(.5);
  await expect(page.locator('.joystick')).toBeVisible();
  await page.screenshot({ path: info.outputPath('locked.png') });

  // a drag on the right turns the camera, and the run with it
  const look = { id: 2, x: size.width * .55, y: size.height * .6 };
  await touch(session, 'touchStart', look);
  await touch(session, 'touchMove', { ...look, x: look.x + 40 });
  await touch(session, 'touchMove', { ...look, x: look.x + 80 });
  await touch(session, 'touchEnd');
  await steps(page, 5);
  const turned = await went(page, 20);
  expect(turned.far).toBeCloseTo(ran.far, 0);
  expect(Math.abs(turned.way - ran.way)).toBeGreaterThan(.1);

  // a quick tap on the stick: it stops there, with no walk to the ground behind the stick
  const walks = sentOf(gateway, PacketType.SNAPSHOT).length;
  const now = Date.now() / 1000;
  const tap = { id: 3, x: thumb.x + 10, y: thumb.y + 10 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: now, touchPoints: [tap] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: now + .05, touchPoints: [] });
  await steps(page, 3);
  expect((await went(page, 30)).far).toBeLessThan(.01);
  expect(sentOf(gateway, PacketType.SNAPSHOT).length).toBe(walks);
  await expect(page.locator('.joystick')).toBeHidden();

  // locked again, a held touch on the stick's side steers at once, and lifted it stops
  await touch(session, 'touchStart', thumb);
  await touch(session, 'touchMove', { ...thumb, y: thumb.y - 50 });
  await touch(session, 'touchMove', onLock);
  await touch(session, 'touchEnd');
  await steps(page, 10);
  await touch(session, 'touchStart', thumb);
  await touch(session, 'touchMove', { ...thumb, x: thumb.x + 50 });
  await steps(page, 5);
  expect((await went(page, 10)).far).toBeGreaterThan(.2);
  await touch(session, 'touchEnd');
  await steps(page, 3);
  expect((await went(page, 20)).far).toBeLessThan(.01);

  // locked, and the phone put away: the run ends (a frozen page would leave the server's copy running on)
  await touch(session, 'touchStart', thumb);
  await touch(session, 'touchMove', { ...thumb, y: thumb.y - 50 });
  await touch(session, 'touchMove', onLock);
  await touch(session, 'touchEnd');
  await steps(page, 5);
  expect((await went(page, 10)).far).toBeGreaterThan(.2);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await steps(page, 3);
  expect((await went(page, 20)).far).toBeLessThan(.01);
  await expect(page.locator('.joystick')).toBeHidden();
});

for (const size of [{ width: 667, height: 320 }, { width: 750, height: 342 }, { width: 844, height: 390 }, { width: 932, height: 430 }]) {
  test(`Walk / Run covers no other control at ${size.width} x ${size.height}`, async ({ page }, info) => {
    await page.setViewportSize(size);
    const { session } = await enter(page);
    const thumb = { id: 1, x: 120, y: size.height * .65 };
    await touch(session, 'touchStart', thumb);
    await touch(session, 'touchMove', { ...thumb, y: thumb.y - 50 });
    await steps(page, 1);
    await page.screenshot({ path: info.outputPath('layout.png') });
    const hits = await page.evaluate(() => {
      const gait = document.querySelector('.hud-gait')!.getBoundingClientRect();
      const out: string[] = [];
      if (gait.left < 0 || gait.top < 0 || gait.right > innerWidth || gait.bottom > innerHeight) out.push('off the screen');
      for (const el of document.querySelectorAll('.joystick, .joystick-lock, .hud-attack, .hud-jump, .hud-action-trigger, .hud-quick-slot, .hud-auto-button, .hud-navigator, .hud-mobile-tools > button, .hud-taskbar-strip, .hud-neuz-chat, .hud-bar-fold')) {
        const b = el.getBoundingClientRect();
        if (b.width > 0 && getComputedStyle(el).visibility !== 'hidden' && gait.left < b.right && b.left < gait.right && gait.top < b.bottom && b.top < gait.bottom) out.push(el.className);
      }
      return out;
    });
    expect(hits).toEqual([]);
    await touch(session, 'touchEnd');
  });
}
