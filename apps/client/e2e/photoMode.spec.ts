// custom (owner 2026-12-25, Photo Mode, docs/superpowers/specs/2026-12-25-photo-mode-design.md): the Photo Mode button with
// the shortcuts opens Photo Mode: the whole screen hides but for the world and a toolbar; the view buttons swing the game's
// own camera round the character; a drag and the wheel (a finger and a pinch) turn and zoom it; Capture saves one PNG of
// the game's canvas, with a small watermark, and never the toolbar; Exit, Esc and the Back button put the camera and the
// windows back; no key or press reaches the game meanwhile, and a hit taken ends it.

import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { CDPSession, Download, Page } from '@playwright/test';
import { AttackFlag } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writePartyRequest, writeAddPlayer, writeAddSelf, writeDamage } from '@flyffweb/testkit';
import {
  CROWD_PLAYERS, MADRIGAL, MONSTER_ID, SELF_ID, SQUARE, aibatt, destPosOf, distanceXZ, enterFlaris, movesOf, ownAt, playGateway, self,
} from './worldHarness';

test.setTimeout(180_000);

type Photo = NonNullable<ReturnType<NonNullable<NonNullable<typeof window.__client>['photo']>>>;
const photo = (page: Page): Promise<Photo> => page.evaluate(() => window.__client!.photo!());
const steps = (page: Page, count: number): Promise<void> => page.evaluate((n) => window.__client!.step(n), count);
/** The heading as a turn from behind the character (who faces angle 0: behind is pi), 0 to 2 pi. */
const turnFromBehind = (heading: number | null): number => ((((heading ?? 0) - Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

/** Everything a player can see on the page that is not the game's canvas, the toolbar or the flash. */
const seen = (page: Page): Promise<string[]> => page.evaluate(() => {
  const kept = [...document.querySelectorAll('.world-view canvas, .photo-bar, .photo-flash')];
  const out: string[] = [];
  for (const element of document.body.querySelectorAll<HTMLElement>('*')) {
    if (kept.some((keep) => keep === element || keep.contains(element) || element.contains(keep))) continue;
    const box = element.getBoundingClientRect();
    if (box.width < 1 || box.height < 1) continue;
    if (element.closest('#app > header, #app > .status, #app > .notice')) continue; // the lobby's, under the world screen
    if (!element.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    const style = getComputedStyle(element);
    // an empty layer shows nothing: only what paints (a picture, a colour, a border, its own text)
    const paints = style.backgroundImage !== 'none' || style.backgroundColor !== 'rgba(0, 0, 0, 0)' || parseFloat(style.borderTopWidth) > 0
      || element.tagName === 'IMG' || element.tagName === 'CANVAS' || element.tagName === 'svg'
      || [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '');
    if (paints) out.push(`${element.tagName.toLowerCase()}.${element.className}`);
  }
  return out;
});

/** A PNG's size, from its header. */
const pngSize = (png: Buffer): { width: number; height: number } => ({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) });

/** The picture's look: how many different colours a grid of its pixels holds, and its bottom right corner's pixels. */
async function lookOf(page: Page, png: Buffer): Promise<{ colours: number; corner: string; rest: string }> {
  return page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(bitmap, 0, 0);
    const colours = new Set<string>();
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const [r, g, b] = context.getImageData(Math.floor((x + .5) * bitmap.width / 40), Math.floor((y + .5) * bitmap.height / 40), 1, 1).data;
        colours.add(`${r},${g},${b}`);
      }
    }
    const hash = (data: Uint8ClampedArray): string => {
      let h = 0;
      for (let i = 0; i < data.length; i++) h = (h * 31 + data[i]!) | 0;
      return String(h);
    };
    // the watermark's corner: the last 30% across, the last 12% down
    const cw = Math.round(bitmap.width * .3), ch = Math.round(bitmap.height * .12);
    return {
      colours: colours.size,
      corner: hash(context.getImageData(bitmap.width - cw, bitmap.height - ch, cw, ch).data),
      rest: hash(context.getImageData(0, 0, bitmap.width - cw, bitmap.height - ch).data),
    };
  }, png.toString('base64'));
}

/** The phone's share menu, played: what it was given (`window.shared`), as base64 PNGs. */
async function playShareMenu(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record = window as Window & { shared?: Array<{ name: string; type: string; base64: string }> };
    record.shared = [];
    navigator.canShare = () => true;
    navigator.share = async (data?: ShareData) => {
      const file = data!.files![0]!;
      const bytes = new Uint8Array(await file.arrayBuffer());
      let text = '';
      for (const byte of bytes) text += String.fromCharCode(byte);
      record.shared!.push({ name: file.name, type: file.type, base64: btoa(text) });
    };
  });
}
const sharedOf = (page: Page) => page.evaluate(() => (window as Window & { shared?: Array<{ name: string; type: string; base64: string }> }).shared ?? []);

function script() {
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
    others: [writeAddMonster(MONSTER_ID, aibatt), ...CROWD_PLAYERS.map((p) => writeAddPlayer(p.objectId, p))],
  });
}

/** One finger dragged on the world by (dx, dy) from (x, y), then let go. */
async function fingerDrag(session: CDPSession, x: number, y: number, dx: number, dy: number): Promise<void> {
  const start = { id: 7, x, y };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: x + dx / 2, y: y + dy / 2 }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: x + dx, y: y + dy }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Two fingers on the world, moved apart by `spread` pixels, then let go. */
async function pinchOut(session: CDPSession, x: number, y: number, spread: number): Promise<void> {
  const a = { id: 1, x: x - 30, y }, b = { id: 2, x: x + 30, y };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a, b] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...a, x: a.x - spread / 4 }, { ...b, x: b.x + spread / 4 }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...a, x: a.x - spread / 2 }, { ...b, x: b.x + spread / 2 }] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('Photo Mode: the screen hides, the views swing the camera, one clean picture is saved, and all of it comes back', async ({ page, isMobile }, info) => {
  const device = isMobile ? 'phone' : 'desktop';
  if (isMobile) await playShareMenu(page);
  const world = script();
  const gateway = await playGateway(page, world);
  await enterFlaris(page);
  const press = (name: string) => {
    const button = page.getByRole('toolbar', { name: 'Photo Mode' }).getByRole('button', { name, exact: true });
    return isMobile ? button.tap() : button.click();
  };
  const downloads: Download[] = [];
  page.on('download', (download) => downloads.push(download));
  /** The pictures saved so far: a PC's downloads, a phone's share menu. */
  const pictures = async (): Promise<Array<{ name: string; png: Buffer }>> => {
    if (isMobile) return (await sharedOf(page)).map((s) => ({ name: s.name, png: Buffer.from(s.base64, 'base64') }));
    return Promise.all(downloads.map(async (d) => ({ name: d.suggestedFilename(), png: readFileSync(await d.path()) })));
  };

  // a window open before: it must be there after
  const shortcuts = page.getByRole('toolbar', { name: 'Window shortcuts' });
  const bag = shortcuts.getByRole('button', { name: 'Bag', exact: true });
  // a phone's Bag covers the shortcuts, the Photo Mode button with them: the window kept is a PC's check
  if (!isMobile) {
    await bag.click();
    await expect(page.locator('.hud-inventory')).toBeVisible();
  }
  await page.evaluate(() => window.__client!.pause());
  await steps(page, 40);
  const before = await photo(page);
  const stood = await ownAt(page);
  const framesBefore = await page.locator('.hud-window:not([hidden])').count();
  expect(before.on).toBe(false);
  await page.screenshot({ path: info.outputPath(`${device}-0-before.png`) });

  // the button, with the shortcuts
  const open = shortcuts.getByRole('button', { name: 'Photo Mode', exact: true });
  await expect(open).toBeVisible();
  if (isMobile) await open.tap();
  else await open.click();
  await expect.poll(async () => (await photo(page)).on).toBe(true);
  await expect(page.getByRole('toolbar', { name: 'Photo Mode' })).toBeVisible();
  expect((await photo(page)).options).toEqual({ players: true, names: true, watermark: true });
  // nothing of the screen but the world and the toolbar
  expect(await seen(page)).toEqual([]);
  // the toolbar whole on the screen
  const bar = (await page.locator('.photo-tools').boundingBox())!;
  const size = page.viewportSize()!;
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(size.width + .5);
  expect(bar.y + bar.height).toBeLessThanOrEqual(size.height + .5);

  // the views: round the character, the short way, inside the camera's limits
  const sides: Array<[string, number]> = [['Front', Math.PI], ['Left', Math.PI / 2], ['Back', 0], ['Right', Math.PI * 1.5]];
  const cameras: string[] = [];
  for (const [name, turn] of sides) {
    await press(name);
    await steps(page, 50);
    const at = await photo(page);
    expect(turnFromBehind(at.heading), name).toBeCloseTo(turn, 3);
    expect(at.rotY + at.zoom * 4, name).toBeCloseTo(10, 3);
    cameras.push((await page.evaluate(() => window.__client!.camera())).map((v) => v.toFixed(1)).join());
    await page.screenshot({ path: info.outputPath(`${device}-view-${name.toLowerCase()}.png`) });
  }
  expect(new Set(cameras).size).toBe(4); // the camera itself went to four places
  const level = (await page.evaluate(() => window.__client!.camera()))[1];
  await press('Drone');
  await steps(page, 50);
  let at = await photo(page);
  expect(at.rotY + at.zoom * 4).toBeCloseTo(70, 3);
  expect(at.zoom).toBe(7);
  expect((await page.evaluate(() => window.__client!.camera()))[1]).toBeGreaterThan(level + 5); // high over the character
  await page.screenshot({ path: info.outputPath(`${device}-view-drone.png`) });
  await press('Default');
  await steps(page, 50);
  at = await photo(page);
  expect(turnFromBehind(at.heading)).toBeCloseTo(0, 3);
  expect(at).toMatchObject({ rotY: -12, zoom: 6 });

  // the zoom buttons, inside the wheel's limits
  await press('Zoom In');
  expect((await photo(page)).zoom).toBe(5);
  await press('Zoom Out');
  await press('Zoom Out');
  expect((await photo(page)).zoom).toBe(7);
  await press('Zoom Out');
  expect((await photo(page)).zoom).toBe(7);
  await press('Default');
  await steps(page, 50);

  // the player's own turn and zoom: a left drag and the wheel, or a finger and a pinch
  const middle = { x: size.width / 2, y: size.height * .35 };
  const session = isMobile ? await page.context().newCDPSession(page) : null;
  if (session !== null) {
    await fingerDrag(session, middle.x, middle.y, 80, 0);
    await steps(page, 5);
    expect(turnFromBehind((await photo(page)).heading)).not.toBeCloseTo(0, 2);
    const zoom = (await photo(page)).zoom;
    await pinchOut(session, middle.x, middle.y, 100);
    expect((await photo(page)).zoom).toBeLessThan(zoom - 1); // fingers apart: in
  } else {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down();
    await page.mouse.move(middle.x + 40, middle.y);
    await page.mouse.move(middle.x + 80, middle.y);
    await page.mouse.up();
    await steps(page, 5);
    expect(turnFromBehind((await photo(page)).heading)).not.toBeCloseTo(0, 2);
    const zoom = (await photo(page)).zoom;
    await page.mouse.wheel(0, 200); // rolled toward the player: in
    await expect.poll(async () => (await photo(page)).zoom).toBeLessThan(zoom);
  }
  // a swing gives way to the player's own turn
  await press('Front');
  await steps(page, 5);
  if (session !== null) await fingerDrag(session, middle.x, middle.y, 30, 0);
  else {
    await page.mouse.move(middle.x, middle.y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(middle.x + 30, middle.y);
    await page.mouse.up({ button: 'right' });
  }
  const held = (await photo(page)).heading;
  await steps(page, 50);
  expect((await photo(page)).heading).toBe(held);

  // nothing reaches the game: a press on the ground walks nowhere, a key opens nothing and moves no one
  const sentBefore = movesOf(gateway).length + destPosOf(gateway).length;
  if (session !== null) await page.touchscreen.tap(size.width * .7, size.height * .45);
  else {
    await page.mouse.click(size.width * .7, size.height * .45);
    for (const key of ['KeyH', 'KeyI', 'KeyK', 'KeyM', 'KeyT']) await page.keyboard.press(key); // the windows' keys
    await page.keyboard.down('KeyW');
    await steps(page, 30);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('F1');
  }
  await steps(page, 30);
  expect(distanceXZ(await ownAt(page), stood)).toBeLessThan(.01);
  expect(movesOf(gateway).length + destPosOf(gateway).length).toBe(sentBefore);
  expect(await page.locator('.hud-window:not([hidden])').count()).toBe(framesBefore); // the windows as before
  expect(await seen(page)).toEqual([]);

  // Capture, pressed again and again: one picture, the canvas' size, not blank, the watermark in its corner
  await press('Default');
  await steps(page, 50);
  const canvas = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('.world-view canvas')!;
    return { width: c.width, height: c.height };
  });
  const capture = page.getByRole('toolbar', { name: 'Photo Mode' }).getByRole('button', { name: 'Capture', exact: true });
  await capture.evaluate((button: HTMLButtonElement) => { button.click(); button.click(); button.click(); });
  await expect.poll(async () => (await pictures()).length).toBe(1);
  await expect(capture).toBeEnabled({ timeout: 5000 });
  expect((await pictures()).length).toBe(1);
  const [marked] = await pictures();
  expect(marked!.name).toMatch(/^oldskool-\d{8}-\d{6}\.png$/);
  expect(pngSize(marked!.png)).toEqual(canvas);
  const markedLook = await lookOf(page, marked!.png);
  expect(markedLook.colours).toBeGreaterThan(40);
  if (!isMobile) await expect(page.locator('.photo-line')).toHaveText('Picture saved.');
  info.attach(`${device}-picture-watermark.png`, { body: marked!.png, contentType: 'image/png' });

  // the watermark's switch off: the same picture but for its corner
  await press('Watermark');
  expect((await photo(page)).options.watermark).toBe(false);
  await capture.evaluate((button: HTMLButtonElement) => button.click());
  await expect.poll(async () => (await pictures()).length).toBe(2);
  await expect(capture).toBeEnabled({ timeout: 5000 });
  const plain = (await pictures())[1]!;
  const plainLook = await lookOf(page, plain.png);
  expect(plainLook.corner).not.toBe(markedLook.corner);
  info.attach(`${device}-picture-plain.png`, { body: plain.png, contentType: 'image/png' });
  await press('Watermark');

  // the other switches: the players and the name tags out of the world, and in again
  const drawnTags = async (): Promise<number> => (await page.evaluate(() => window.__client!.tags())).filter((t) => t.text !== null).length;
  const others = async (): Promise<number[]> => (await page.evaluate(() => window.__client!.tags()))
    .filter((t) => t.objectId >= 9201 && t.objectId <= 9203).map((t) => t.alpha);
  await steps(page, 2);
  const tagsBefore = await drawnTags();
  expect(tagsBefore).toBeGreaterThan(0);
  await press('Players');
  await steps(page, 2);
  expect(await others()).toEqual([0, 0, 0]);
  await page.screenshot({ path: info.outputPath(`${device}-no-players.png`) });
  await press('Names');
  await steps(page, 2);
  expect(await drawnTags()).toBe(0);
  await page.screenshot({ path: info.outputPath(`${device}-no-names.png`) });
  await press('Players');
  await press('Names');
  await steps(page, 2);
  expect(await others()).toEqual([1, 1, 1]);
  expect(await drawnTags()).toBe(tagsBefore);

  // Exit: the camera, the windows and the bars as they were
  await press('Reset');
  await steps(page, 50);
  expect(await photo(page)).toMatchObject({ rotY: before.rotY, zoom: before.zoom });
  await press('Drone');
  await steps(page, 50);
  await press('Exit');
  await expect.poll(async () => (await photo(page)).on).toBe(false);
  await expect(page.locator('.photo-bar')).toBeHidden();
  await expect(page.locator('.hud-inventory')).toBeVisible({ visible: !isMobile });
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
  await steps(page, 50);
  at = await photo(page);
  expect(at).toMatchObject({ rotY: before.rotY, zoom: before.zoom });
  expect(turnFromBehind(at.heading)).toBeCloseTo(turnFromBehind(before.heading), 3);
  expect(await page.evaluate(() => (history.state as { photoMode?: boolean } | null)?.photoMode === true)).toBe(false);
  await page.screenshot({ path: info.outputPath(`${device}-9-after.png`) });

  // Esc (a PC) and the Back button leave it too, and the page stays the game
  const reopen = async (): Promise<void> => {
    if (isMobile) await open.tap();
    else await open.click();
    await expect.poll(async () => (await photo(page)).on).toBe(true);
  };
  if (!isMobile) {
    await reopen();
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await photo(page)).on).toBe(false);
    await expect(page.getByRole('menu')).toHaveCount(0); // Escape left Photo Mode, and did not open the Start menu too
  }
  await reopen();
  await page.goBack();
  await expect.poll(async () => (await photo(page)).on).toBe(false);
  await expect(page.locator('.hud-inventory')).toBeVisible({ visible: !isMobile });

  // a hit taken ends it
  await reopen();
  gateway.pushCache(world.later([writeDamage(SELF_ID, MONSTER_ID, 3, AttackFlag.GENERIC)]));
  await steps(page, 5);
  await expect.poll(async () => { await steps(page, 2); return (await photo(page)).on; }).toBe(false);
  await expect(page.locator('.hud-inventory')).toBeVisible({ visible: !isMobile });
  // a window the server opens ends it: a popup hidden under Photo Mode would run out unanswered
  await reopen();
  gateway.pushCache(world.later([writePartyRequest(SELF_ID, { id: 9001, level: 75, job: 0, sex: 0 }, { id: SELF_ID, level: 15, job: 0, sex: 0 }, 'Lead')]));
  await expect.poll(async () => { await steps(page, 16); return (await photo(page)).on; }).toBe(false);
  await session?.detach();
});

test('Photo Mode on a phone held upright: the game is on its side, the toolbar is on the screen, the picture is wide', async ({ page, hasTouch }, info) => {
  test.skip(!hasTouch, "a touch screen's: a PC's tall window is covered");
  await playShareMenu(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await playGateway(page, script());
  await enterFlaris(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.hasAttribute('data-turned'))).toBe(true);
  await page.evaluate(() => window.__client!.pause());
  await page.evaluate(() => window.__client!.step(20));
  await page.getByRole('toolbar', { name: 'Window shortcuts' }).getByRole('button', { name: 'Photo Mode', exact: true }).tap();
  await expect.poll(async () => (await photo(page)).on).toBe(true);
  expect(await seen(page)).toEqual([]);
  // every button of the toolbar takes a tap where it is drawn
  const covered = await page.evaluate(() => [...document.querySelectorAll('.photo-tools button')].filter((button) => {
    const box = button.getBoundingClientRect();
    const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    return top === null || !button.contains(top);
  }).map((button) => button.getAttribute('aria-label')));
  expect(covered).toEqual([]);
  await page.getByRole('toolbar', { name: 'Photo Mode' }).getByRole('button', { name: 'Front', exact: true }).tap();
  await page.evaluate(() => window.__client!.step(50));
  expect(turnFromBehind((await photo(page)).heading)).toBeCloseTo(Math.PI, 3);
  await page.screenshot({ path: info.outputPath('upright-front.png') });
  await page.getByRole('toolbar', { name: 'Photo Mode' }).getByRole('button', { name: 'Capture', exact: true }).tap();
  await expect.poll(async () => (await sharedOf(page)).length).toBe(1);
  const png = Buffer.from((await sharedOf(page))[0]!.base64, 'base64');
  const { width, height } = pngSize(png);
  expect(width).toBeGreaterThan(height); // wide, as the game is
  expect((await lookOf(page, png)).colours).toBeGreaterThan(40);
  info.attach('upright-picture.png', { body: png, contentType: 'image/png' });
  await page.getByRole('toolbar', { name: 'Photo Mode' }).getByRole('button', { name: 'Exit', exact: true }).tap();
  await expect.poll(async () => (await photo(page)).on).toBe(false);
  await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
});
