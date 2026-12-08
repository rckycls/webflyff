// The phone's window shortcuts at the top right (2026-11-10, owner): the Start menu's icons of the important windows, alone,
// with no box or border, smoothed; since 2026-11-13 two rows left of the Navigator, 4 px between the icons (owner:
// "reduce the space"), the target bar back at the top centre clear of them, the quest list at the left; since 2026-11-18
// (owner, "2 rows of 5 include pet filter and autoplay") two rows of five, the target bar stepping left of them where the
// centre would meet them. Stats keeps its text, in a third row. 2026-11-20 (owner, "add the 10 icons like mobile in
// desktop as well"): the desktop shows the same ten in the same two rows, left of the Navigator, with the task bar's tooltip.

import { devices, expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddMonster, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, ownAt, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

/** The shortcuts in the Start menu's order, and the Client/Icon picture of each. */
// 2026-11-15 (owner, Guild Siege C2): the Siege Ranking icon first, in Status's place (nine icons in rows of five and four
// failed at 730 px: the target bar over an icon); 2026-11-17 (owner): FlyffWeb's own Start-menu icon (src/icons/), no longer the trophy
// 2026-11-20 (owner, "replace autoplay icon with teleporter and rearrange the 10 icons"): the first row the player's own
// windows and the Teleport, the second the map, the others and the extras; Auto Play's icon is the AUTO button's
// 2026-11-28 (owner, "make the icons above 2x6, add item directory and redeem code"): two rows of six, the Item
// Directory last of the first, the Redeem Code last of the second, each with its own icon
// 2026-12-08 (owner, "replace quest icon on shortcut on top right with dungeons icon"): Dungeons in Quest's place, its own icon
// 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): the Item Time window's
// (Duration, APP_COMM_ITEM's icon) in the third row, beside the full screen button
const SHORTCUTS = [
  ['Character', 'icon_character'], ['Bag', 'icon_inventory'], ['Skill', 'icon_skill'], ['Dungeons', 'icon_dungeons'],
  ['Teleport', 'icon_teleport'], ['Item Directory', 'icon_itemdirectory'],
  ['World Map', 'icon_applet'], ['Party', 'icon_troupe'], ['Messenger', 'icon_messenger'], ['Pet Filter', 'icon_petfilter'],
  ['Siege Ranking', 'icon_siegeranking'], ['Redeem Code', 'icon_redeemcode'],
  ['Duration', 'icon_citemtime'],
] as const;
// custom (owner 2026-11-27): the full screen button after them, in a third row under the first (e2e/fullscreen.spec.ts)
const LABELS = [...SHORTCUTS.map(([label]) => label), 'Stats', 'Full Screen'];
/** 2026-11-17 (owner): the Start-menu lines of the client's own windows and their own icons (src/icons/). */
const OWN_ICON_LINES = [['Teleport', 'icon_teleport']] as const; // 2026-12-08: the others' in the Events and Systems folders

type Box = { x: number; y: number; width: number; height: number };
/** Whether two boxes share any area. */
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The boxes of the visible shortcuts, the toolbar, the icons, the status window, the Navigator and the target bar; and of
 * the other things at the top or under the rows that the icons must leave clear (2026-11-18): the buffs, Auto Play's AUTO
 * button and the Action Slot button, where shown.
 */
async function layout(page: Page): Promise<{
  labels: string[]; tools: Box; icons: Box[]; status: Box; navigator: Box; target: Box | null; others: Record<string, Box>;
}> {
  return page.evaluate(() => {
    const box = (element: Element): Box => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    const tools = document.querySelector('.hud-mobile-tools')!;
    const labels = [...tools.querySelectorAll('button')].filter((b) => b.getClientRects().length > 0)
      .map((b) => b.getAttribute('aria-label')!);
    const target = document.querySelector('.hud-target');
    const others: Record<string, Box> = {};
    for (const selector of ['.hud-buffs', '.hud-auto-button', '.hud-action-trigger']) {
      const element = document.querySelector(selector);
      if (element !== null && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden') {
        others[selector] = box(element);
      }
    }
    return {
      others,
      labels, tools: box(tools), icons: [...tools.querySelectorAll('button[data-icon]')].map(box),
      status: box(document.querySelector('.hud-status')!), navigator: box(document.querySelector('.hud-navigator')!),
      target: target !== null && target.getClientRects().length > 0 ? box(target) : null,
    };
  });
}

test('top-right shortcuts: the important Start-menu icons in two rows of six, on the phone and the desktop, named everywhere', async ({ page, isMobile }, info) => {
  await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }),
    others: [writeAddMonster(aibatt.objectId, aibatt)],
  }));
  await enterFlaris(page);
  await page.evaluate(() => window.__client!.pause());
  const tools = page.getByRole('toolbar', { name: 'Window shortcuts', includeHidden: true });
  // each shortcut's name is its accessible name, on the desktop too (2026-11-20: an icon's tooltip is the task bar's, below)
  for (const name of LABELS) {
    await expect(tools.getByRole('button', { name, exact: true, includeHidden: true })).toHaveCount(1);
  }
  const size = page.viewportSize()!;
  const top = { x: 0, y: 0, width: size.width, height: 150 };
  if (!isMobile) {
    // the website's answer stands in for the Siege Ranking window's route
    await page.route('**/api/siege/ranking*', (route) => route.fulfill({
      json: { rows: [{ rank: 1, name: 'Zed', job: 1, guild: 'Alpha', points: 9 }], checkedAt: '2026-11-15T12:00:00+08:00' },
    }));
    await expectDesktopIcons(page, info);
    // 2026-11-20 (owner, "remove ranking icon on top right for desktop"): no Siege Ranking button left of the Navigator
    // (its icon is among the ten now); its window opens from the Start menu too (below)
    await expect(page.locator('.hud-siege-button')).toHaveCount(0);
    await expectAutoButton(page, info, 'desktop');
    await page.getByRole('button', { name: 'Start' }).click();
    // 2026-11-17 (owner): the client's own windows' Start-menu lines show FlyffWeb's own icons, framed as Client/Icon's
    for (const [name, file] of OWN_ICON_LINES) {
      await expect(page.getByRole('menuitem', { name }).locator('.hud-menu-icon')).toHaveCSS('background-image', new RegExp(`/icons/${file}\\.png`));
    }
    await page.getByRole('menu').screenshot({ path: info.outputPath('start-menu-desktop.png') });
    // 2026-11-19 (custom): the Pet Filter's, the Awaken window's and the Teleport window's lines were in the Extras folder;
    // 2026-11-20 (owner): each with its own icon. 2026-12-08 (owner, "rearrange/regroup icons on start menu"): the Systems
    // and Events folders, Dungeons and Quiz Event with their own icons too (Events last: Siege Ranking opens from it)
    for (const [folder, lines] of [
      ['Systems', [['Auto Play', 'icon_autoplay'], ['Pet Filter', 'icon_petfilter'], ['Awaken', 'icon_awaken'], ['Job Change', 'icon_jobchange']]],
      ['Events', [['Dungeons', 'icon_dungeons'], ['Quiz Event', 'icon_quiz'], ['Siege Ranking', 'icon_siegeranking'], ['Redeem Code', 'icon_redeemcode']]],
    ] as const) {
      await page.getByRole('menuitem', { name: folder, exact: true }).click();
      const submenu = page.getByRole('menu', { name: folder });
      for (const [name, file] of lines) {
        await expect(submenu.getByRole('menuitem', { name }).locator('.hud-menu-icon')).toHaveCSS('background-image', new RegExp(`/icons/${file}\\.png`));
      }
      await submenu.screenshot({ path: info.outputPath(`start-menu-${folder.toLowerCase()}-desktop.png`) });
    }
    await page.getByRole('menuitem', { name: 'Siege Ranking' }).click();
    await expect(page.locator('.hud-sr')).toBeVisible();
    await expect(page.locator('.hud-sr .hud-sr-row')).toContainText('Zed');
    await page.screenshot({ path: info.outputPath('top-desktop.png'), clip: top });
    return;
  }
  await expect(tools).toBeVisible();
  let previous: Box | null = null;
  const icons: Box[] = [];
  for (const [name, file] of SHORTCUTS) {
    const button = tools.getByRole('button', { name, exact: true });
    await expect(button).toHaveText('');
    const look = await button.evaluate(async (element) => {
      const style = getComputedStyle(element);
      const icon = element.querySelector<HTMLElement>('.hud-mobile-tool-icon')!;
      const iconStyle = getComputedStyle(icon);
      const url = /^url\("(.*)"\)$/.exec(iconStyle.backgroundImage)?.[1] ?? '';
      const picture = await new Promise<number>((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image.naturalWidth);
        image.onerror = () => resolve(0);
        image.src = url;
      });
      const { x, y, width, height } = icon.getBoundingClientRect();
      return {
        background: style.backgroundColor, backgroundImage: style.backgroundImage,
        borders: [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth],
        shadow: style.boxShadow, url, picture, rendering: iconStyle.imageRendering, icon: { x, y, width, height },
        devicePixels: width * devicePixelRatio,
        // Chromium lays out in 1/64 CSS px (LayoutUnit): a size is that close to the one asked for, and painted snapped
        layoutUnit: devicePixelRatio / 64,
      };
    });
    // no box, no border: the icon alone
    expect(look.background).toBe('rgba(0, 0, 0, 0)');
    expect(look.backgroundImage).toBe('none');
    expect(look.borders).toEqual(['0px', '0px', '0px', '0px']);
    expect(look.shadow).toBe('none');
    // Client/Icon's picture without its white panel and rim (ui/bare/), loaded (32 x 32), smoothed, at a whole number of
    // device pixels a picture pixel
    expect(look.url).toContain(`/bare/${file}.`);
    expect(look.picture).toBe(32);
    expect(look.rendering).toBe('auto');
    expect(Math.abs(look.devicePixels - Math.round(look.devicePixels))).toBeLessThan(look.layoutUnit);
    expect(Math.round(look.devicePixels) % 32).toBe(0);
    // 2026-11-13 (owner, "reduce the space"): 4 px between two icons of a row, each press area the icon and 4 px
    if (previous !== null && Math.abs(previous.y - look.icon.y) < 1) {
      expect(look.icon.x - (previous.x + previous.width)).toBeCloseTo(4, 1);
    }
    previous = look.icon;
    icons.push(look.icon);
    expect((await button.boundingBox())!.height).toBeCloseTo(look.icon.height + 4, 0);
  }
  // Stats has no Start-menu icon: its text, 14 px at least, no box either, after the icons
  const stats = tools.getByRole('button', { name: 'Stats', exact: true });
  await expect(stats).toHaveText('Stats');
  const statsLook = await stats.evaluate((element) => {
    const style = getComputedStyle(element);
    return { font: parseFloat(style.fontSize), background: style.backgroundColor, border: style.borderTopWidth };
  });
  expect(statsLook.font).toBeGreaterThanOrEqual(14);
  expect(statsLook.background).toBe('rgba(0, 0, 0, 0)');
  expect(statsLook.border).toBe('0px');
  expect((await stats.boundingBox())!.height).toBeGreaterThanOrEqual(32);

  // 2026-11-13 (owner): two rows left of the Navigator, the second an icon and 4 px under the first, column under column;
  // Stats under them; the target bar at the top centre; the quest list at the left, under the status window. 2026-11-18
  // (owner): two rows of five; 2026-11-28 (owner): of six.
  const [first, second] = [icons.slice(0, 6), icons.slice(6, 12)];
  expect([first.length, second.length]).toEqual([6, 6]);
  for (const row of [first, second]) for (const icon of row) expect(icon.y).toBeCloseTo(row[0]!.y, 0);
  expect(second[0]!.y - first[0]!.y).toBeCloseTo(first[0]!.height + 4, 0);
  expect((await stats.boundingBox())!.y).toBeGreaterThanOrEqual(second[0]!.y + second[0]!.height);
  second.forEach((icon, i) => expect(icon.x).toBeCloseTo(first[i]!.x, 0));
  // 2026-12-08 (owner): Duration in the third row, under the second column
  const duration = icons[12]!;
  expect(duration.y).toBeGreaterThanOrEqual(second[0]!.y + second[0]!.height - 0.5);
  expect(duration.x).toBeCloseTo(first[1]!.x, 0);
  const row = await layout(page);
  expect(row.labels).toEqual(LABELS);
  expect(row.tools.x).toBeGreaterThanOrEqual(row.status.x + row.status.width);
  expect(row.tools.x + row.tools.width).toBeLessThanOrEqual(row.navigator.x);
  const point = (await page.evaluate((id) => window.__client!.screenOf(id), aibatt.objectId))!;
  const canvas = (await page.locator('.world-view canvas').boundingBox())!;
  await page.touchscreen.tap(canvas.x + point[0] * canvas.width, canvas.y + point[1] * canvas.height);
  await page.evaluate(() => window.__client!.step(1));
  await expect(page.locator('.hud-target')).toBeVisible();
  const target = (await page.locator('.hud-target').boundingBox())!;
  expect(target.y).toBeCloseTo(0, 0);
  expect(target.x + target.width / 2).toBeCloseTo(size.width / 2, 0);
  for (const icon of row.icons) expect(overlap(target, icon), 'target over an icon').toBe(false);
  const tracker = await page.locator('.hud-quest-tracker').evaluate((element) => {
    const style = getComputedStyle(element);
    return { top: parseFloat(style.top), left: parseFloat(style.left), font: parseFloat(style.fontSize) };
  });
  expect(tracker.top).toBeGreaterThanOrEqual(row.status.y + row.status.height);
  expect(tracker.left).toBeLessThan(row.status.x + row.status.width);
  expect(tracker.font).toBe(10);
  await page.screenshot({ path: info.outputPath('top-phone.png'), clip: top });

  // an icon's press opens its window
  await tools.getByRole('button', { name: 'Bag', exact: true }).tap();
  await expect(page.locator('.hud-inventory')).toBeVisible();
  await page.locator('.hud-inventory .hud-window-close').tap();
  await tools.getByRole('button', { name: 'Siege Ranking', exact: true }).tap();
  await expect(page.locator('.hud-sr')).toBeVisible();
  await page.locator('.hud-sr .hud-window-close').tap();
  // 2026-11-18 (owner): Pet Filter's icon opens its window, as the Start menu's line does; 2026-11-20: the Teleport's too
  for (const [name, selector] of [['Pet Filter', '.hud-pet-filter'], ['Teleport', '.hud-teleport']] as const) {
    await tools.getByRole('button', { name, exact: true }).tap();
    await expect(page.locator(selector), name).toBeVisible();
    await page.locator(`${selector} .hud-window-close`).tap();
    await expect(page.locator(selector), name).toBeHidden();
  }
  // 2026-11-20 (owner, "never hide the icons above when a window is open", "can the icons go under the windows?"): a
  // window over them leaves them shown, under it (the Character window and the bag hid them before)
  for (const [name, selector] of [['Character', '.hud-character-landscape'], ['Bag', '.hud-inventory']] as const) {
    await tools.getByRole('button', { name, exact: true }).tap();
    await expect(page.locator(selector), name).toBeVisible();
    await expect(tools, `the icons with ${name} open`).toBeVisible();
    await page.screenshot({ path: info.outputPath(`window-open-${name.toLowerCase()}.png`) });
    await page.locator(`${selector} .hud-window-close`).tap(); // its icon may be under it
    await expect(page.locator(selector), name).toBeHidden();
  }
  // 2026-11-20 (owner, "allow opening a window while walking on mobile"): a second finger on an icon while the first walks
  // with the joystick opens its window, and the walk goes on
  const session = await page.context().newCDPSession(page);
  const left = { id: 1, x: 100, y: size.height * .4 };
  const held = { ...left, y: left.y - 60 };
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [left] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [held] });
  await page.evaluate(() => window.__client!.step(5));
  const walking = await ownAt(page);
  const bag = (await tools.getByRole('button', { name: 'Bag', exact: true }).boundingBox())!;
  const finger = { id: 2, x: bag.x + bag.width / 2, y: bag.y + bag.height / 2 };
  const tapAt = Date.now() / 1000;
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: tapAt, touchPoints: [held, finger] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: tapAt + .08, touchPoints: [finger] });
  await expect(page.locator('.hud-inventory')).toBeVisible();
  await page.evaluate(() => window.__client!.step(10));
  const walked = await ownAt(page);
  expect(Math.hypot(walked[0] - walking[0], walked[2] - walking[2]), 'the walk goes on').toBeGreaterThan(.5);
  // and its X (the open bag covers its own icon) closes it with a second finger too, the walk going on: every button
  // takes a second finger's tap (2026-11-20, owner: "make every window button work with a second finger while walking")
  const close = (await page.locator('.hud-inventory .hud-window-close').boundingBox())!;
  const closeFinger = { id: 3, x: close.x + close.width / 2, y: close.y + close.height / 2 };
  const closeAt = Date.now() / 1000;
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: closeAt, touchPoints: [held, closeFinger] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: closeAt + .08, touchPoints: [closeFinger] });
  await expect(page.locator('.hud-inventory')).toBeHidden();
  await page.evaluate(() => window.__client!.step(10));
  const still = await ownAt(page);
  expect(Math.hypot(still[0] - walked[0], still[2] - walked[2]), 'the walk goes on after the X').toBeGreaterThan(.5);
  // the Start button too: its menu opens
  const start = (await page.getByRole('button', { name: 'Start' }).boundingBox())!;
  const startFinger = { id: 4, x: start.x + start.width / 2, y: start.y + start.height / 2 };
  const startAt = Date.now() / 1000;
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', timestamp: startAt, touchPoints: [held, startFinger] });
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', timestamp: startAt + .08, touchPoints: [startFinger] });
  await expect(page.getByRole('menu').first()).toBeVisible();
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.getByRole('button', { name: 'Start' }).tap();
  await expect(page.getByRole('menu')).toHaveCount(0);
  await session.detach();
  await expectAutoButton(page, info, 'phone');

  // two rows of five fit every phone: all of them at 844, 750, an iPhone's 730 with its address bar, 667 and 568
  for (const [width, height] of [[844, 390], [750, 342], [730, 320], [667, 375], [568, 320]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.__client!.step(1));
    await expectClearTop(page, `${width} x ${height}`);
    if (width === 568 || width === 667) {
      await page.screenshot({ path: info.outputPath(`top-phone-${width}.png`), clip: { x: 0, y: 0, width, height: 150 } });
    }
  }
});

/**
 * 2026-11-20 (owner, "add the 10 icons like mobile in desktop as well"): the desktop shows the phone's ten, in the same
 * two rows of five, at Client/Icon's 32 px in cells of 36, left of the Navigator (6 px between) at the top; clear of the
 * status window, the target bar, the buffs and the AUTO button; under the mouse, the task bar's tooltip of an applet
 * (the Start menu's name, "[Hotkey I]" in blue); a click opens the window, as the hotkey does.
 */
async function expectDesktopIcons(page: Page, info: { outputPath: (name: string) => string }): Promise<void> {
  const size = page.viewportSize()!;
  const tools = page.getByRole('toolbar', { name: 'Window shortcuts' });
  await expect(tools).toBeVisible();
  // Stats is the diagnostics panel's own button on the desktop
  await expect(tools.getByRole('button', { name: 'Stats', exact: true, includeHidden: true })).toBeHidden();
  for (const [name, file] of SHORTCUTS) {
    const button = tools.getByRole('button', { name, exact: true });
    await expect(button).toHaveText('');
    await expect(button).not.toHaveAttribute('title', /./);
    const icon = button.locator('.hud-mobile-tool-icon');
    await expect(icon).toHaveCSS('background-image', new RegExp(`/bare/${file}\\.`));
    const box = (await icon.boundingBox())!;
    expect([box.width, box.height]).toEqual([38, 38]); // 2026-11-29 (owner): 20% bigger than Client/Icon's 32
  }
  // pick the Aibatt, so the target bar shows at the top centre
  const point = (await page.evaluate((id) => window.__client!.screenOf(id), aibatt.objectId))!;
  const canvas = (await page.locator('.world-view canvas').boundingBox())!;
  await page.mouse.click(canvas.x + point[0] * canvas.width, canvas.y + point[1] * canvas.height);
  await page.evaluate(() => window.__client!.step(1));
  await expect(page.locator('.hud-target')).toBeVisible();
  const at = await layout(page);
  // custom (owner 2026-11-27): the full screen button after the ten, in a third row (e2e/fullscreen.spec.ts)
  expect(at.labels).toEqual([...SHORTCUTS.map(([label]) => label), 'Full Screen']);
  const [first, second] = [at.icons.slice(0, 6), at.icons.slice(6, 12)]; // 2026-11-28: rows of six
  for (const row of [first, second]) {
    row.forEach((icon, i) => {
      expect(icon.y).toBeCloseTo(row[0]!.y, 0);
      if (i > 0) expect(icon.x - row[i - 1]!.x).toBeCloseTo(42, 0);
    });
  }
  expect(second[0]!.y - first[0]!.y).toBeCloseTo(42, 0);
  second.forEach((icon, i) => expect(icon.x).toBeCloseTo(first[i]!.x, 0));
  expect(first[0]!.y).toBeCloseTo(2, 0);
  expect(at.navigator.x - (at.tools.x + at.tools.width)).toBeCloseTo(6, 0);
  expect(at.tools.x).toBeGreaterThanOrEqual(at.status.x + at.status.width);
  for (const icon of at.icons) {
    expect(overlap(at.target!, icon), 'target over an icon').toBe(false);
    for (const [name, other] of Object.entries(at.others)) expect(overlap(other, icon), `an icon over ${name}`).toBe(false);
  }
  await page.screenshot({ path: info.outputPath('icons-desktop.png'), clip: { x: 0, y: 0, width: size.width, height: 150 } });
  await page.screenshot({ path: info.outputPath('screen-desktop.png') });
  // 2026-11-29: a window under 1012 px wide keeps the icons at 32 px in cells of 36, clear of the target bar
  await page.setViewportSize({ width: 1000, height: size.height });
  await page.evaluate(() => window.__client!.step(1));
  const narrow = await layout(page);
  expect(narrow.icons[0]!.width).toBeCloseTo(36, 0);
  for (const icon of narrow.icons) expect(overlap(narrow.target!, icon), 'target over an icon at 1000 px').toBe(false);
  await page.setViewportSize(size);
  await page.evaluate(() => window.__client!.step(1));

  // the task bar's tooltip of an applet under the mouse
  await tools.getByRole('button', { name: 'Bag', exact: true }).hover();
  const tip = page.locator('.hud-shortcut-tooltip');
  await expect(tip).toBeVisible();
  await expect(tip.locator('.hud-item-tooltip-line')).toHaveText(['Inventory', '[Hotkey I]']);
  await expect(tip.locator('.hud-item-tooltip-line').nth(1).locator('span')).toHaveCSS('color', 'rgb(0, 0, 255)');
  const tipBox = (await tip.boundingBox())!, bagBox = (await tools.getByRole('button', { name: 'Bag', exact: true }).boundingBox())!;
  expect(tipBox.y).toBeGreaterThanOrEqual(bagBox.y + bagBox.height);
  await page.screenshot({ path: info.outputPath('tooltip-desktop.png'), clip: { x: size.width / 2, y: 0, width: size.width / 2, height: 180 } });
  await tools.getByRole('button', { name: 'Teleport', exact: true }).hover();
  await expect(tip.locator('.hud-item-tooltip-line')).toHaveText(['Teleport']);
  await page.mouse.move(size.width / 2, size.height / 2);
  await expect(tip).toHaveCount(0);

  // a click opens the window (and closes it), as the Start menu's line and the hotkey do
  for (const [name, selector] of [
    ['Character', '.hud-character'], ['Bag', '.hud-inventory'], ['Skill', '.hud-skills'], ['Dungeons', '.hud-dungeons'],
    ['Teleport', '.hud-teleport'], ['World Map', '.hud-worldmap'], ['Party', '.hud-party'], ['Messenger', '.hud-messenger'],
    ['Pet Filter', '.hud-pet-filter'], ['Siege Ranking', '.hud-sr'],
  ] as const) {
    await tools.getByRole('button', { name, exact: true }).click();
    await expect(page.locator(selector).first(), name).toBeVisible();
    if (name === 'Bag') await page.screenshot({ path: info.outputPath('window-open-desktop.png') });
    // a second click closes it (dispatched: the window may lie over its icon)
    await tools.getByRole('button', { name, exact: true }).dispatchEvent('click');
    await expect(page.locator(selector).first(), name).toBeHidden();
  }
  await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory')).toBeVisible();
  await page.keyboard.press('i');
  await expect(page.locator('.hud-inventory')).toBeHidden();
}

/**
 * 2026-11-20 (owner, "move Autoplay button icon to the place of Auto icon. Add an active autoplay indicator"): the AUTO
 * button is Auto Play's own round icon, no word; while the farm bot runs a gold ring turns round it.
 */
async function expectAutoButton(page: Page, info: { outputPath: (name: string) => string }, where: string): Promise<void> {
  const auto = page.getByRole('button', { name: 'Auto Play', exact: true }).and(page.locator('.hud-auto-button'));
  await expect(auto).toBeVisible();
  await expect(auto).toHaveText('');
  await expect(auto.locator('.hud-auto-icon')).toHaveCSS('background-image', /\/big\/icon_autoplay\./);
  const box = (await auto.boundingBox())!;
  expect(box.width).toBeCloseTo(box.height, 0);
  if (where === 'desktop') expect(box.width).toBeCloseTo(48, 0); // 2026-11-29 (owner): 20% bigger on the desktop
  expect(await auto.evaluate((element) => getComputedStyle(element, '::before').animationName)).toBe('none');
  // the look while it runs (the state set by hand: the scripted world has no monster to farm)
  await auto.evaluate((element) => { (element as HTMLElement).dataset.state = 'running'; });
  expect(await auto.evaluate((element) => getComputedStyle(element, '::before').animationName)).toBe('hud-auto-spin');
  const pad = 14;
  await page.screenshot({
    path: info.outputPath(`auto-running-${where}.png`),
    clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad },
  });
  await auto.evaluate((element) => { (element as HTMLElement).dataset.state = 'off'; });
}

/**
 * All the shortcuts shown, in one block between the status window and the Navigator, and no icon over the target bar, the
 * buffs, the AUTO button or the Action Slot button; the target bar at the top, right of the status window.
 */
async function expectClearTop(page: Page, at: string): Promise<void> {
  const top = await layout(page);
  expect(top.labels, at).toEqual(LABELS);
  expect(top.tools.x, at).toBeGreaterThanOrEqual(top.status.x + top.status.width);
  expect(top.tools.x + top.tools.width, at).toBeLessThanOrEqual(top.navigator.x);
  expect(top.target, at).not.toBeNull();
  expect(top.target!.y, at).toBeCloseTo(0, 0);
  expect(top.target!.x, at).toBeGreaterThanOrEqual(top.status.x + top.status.width);
  for (const icon of top.icons) {
    expect(overlap(top.target!, icon), `${at}: target over an icon`).toBe(false);
    for (const [name, other] of Object.entries(top.others)) expect(overlap(other, icon), `${at}: an icon over ${name}`).toBe(false);
  }
}

// 2026-11-18 (owner): an iPhone held on its side, at its own pixel ratio: 844 x 390 at 3 with the notch's 47 px either side
// and the home bar's 21 px (an iPhone 12 to 14), and 667 x 375 at 2 with none (an iPhone 8 or SE)
for (const { width, height, scale, safe } of [
  { width: 844, height: 390, scale: 3, safe: { left: 47, right: 47, bottom: 21 } },
  { width: 667, height: 375, scale: 2, safe: { left: 0, right: 0, bottom: 0 } },
]) {
  test(`top-right shortcuts on an iPhone of ${width} x ${height} at ${scale}x: two rows of six, clear of the top`, async ({ browser, baseURL, isMobile }, info) => {
    test.skip(!isMobile, 'the phone project only');
    const context = await browser.newContext({
      ...devices['Pixel 7 landscape'], viewport: { width, height }, deviceScaleFactor: scale, baseURL,
    });
    const page = await context.newPage();
    await playGateway(page, createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
      self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }),
      others: [writeAddMonster(aibatt.objectId, aibatt)],
    }));
    await enterFlaris(page);
    await page.evaluate(() => window.__client!.pause());
    await page.locator('.world').evaluate((element, insets) => {
      const style = (element as HTMLElement).style;
      style.setProperty('--game-safe-left', `${insets.left}px`);
      style.setProperty('--game-safe-right', `${insets.right}px`);
      style.setProperty('--game-safe-bottom', `${insets.bottom}px`);
      window.dispatchEvent(new Event('resize'));
    }, safe);
    await page.evaluate(() => window.__client!.step(1));
    const point = (await page.evaluate((id) => window.__client!.screenOf(id), aibatt.objectId))!;
    const canvas = (await page.locator('.world-view canvas').boundingBox())!;
    await page.touchscreen.tap(canvas.x + point[0] * canvas.width, canvas.y + point[1] * canvas.height);
    await page.evaluate(() => window.__client!.step(1));
    await expect(page.locator('.hud-target')).toBeVisible();
    // the icons at 32 px, 4 px apart: an iPhone's whole pixel ratio draws them at their own size
    const icon = (await page.locator('.hud-mobile-tool-icon').first().boundingBox())!;
    expect(icon.width).toBeCloseTo(32, 1);
    await expectClearTop(page, `iPhone ${width} x ${height}`);
    await page.screenshot({ path: info.outputPath(`top-iphone-${width}.png`), clip: { x: 0, y: 0, width, height: 150 } });
    await context.close();
  });
}

// custom (owner 2026-11-30, "add a red dot on shortcuts on top right corner icons if there are something to be done on that
// icon ... positioned on bottom right of the icon"): stat points to spend mark Character, a skill to raise marks Skill
test('top-right shortcuts: a red dot at the bottom right of Character with stat points and of Skill with a skill to raise', async ({ page }, info) => {
  await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: { ...newVagrantOwn(), remainGP: 3, skillPoint: 2 } } }),
    others: [writeAddMonster(aibatt.objectId, aibatt)],
  }));
  await enterFlaris(page);
  const tools = page.getByRole('toolbar', { name: 'Window shortcuts', includeHidden: true });
  const shortcut = (name: string) => tools.getByRole('button', { name, exact: true, includeHidden: true });
  await expect(shortcut('Character')).toHaveAttribute('data-alert', '');
  await expect(shortcut('Skill')).toHaveAttribute('data-alert', '');
  for (const name of ['Bag', 'Dungeons', 'Teleport', 'World Map']) await expect(shortcut(name)).not.toHaveAttribute('data-alert');
  await page.evaluate(() => window.__client!.pause());
  // the dot sits in the icon's bottom right corner, about a third of its size
  const geometry = await shortcut('Character').locator('.hud-mobile-tool-icon').evaluate((icon) => {
    const dot = getComputedStyle(icon, '::after');
    const box = icon.getBoundingClientRect();
    return { content: dot.content, right: parseFloat(dot.right), bottom: parseFloat(dot.bottom), width: parseFloat(dot.width), icon: box.width };
  });
  expect(geometry.content).toBe('""');
  expect(geometry.right).toBeLessThanOrEqual(0);
  expect(geometry.bottom).toBeLessThanOrEqual(0);
  expect(geometry.width / geometry.icon).toBeGreaterThan(0.25);
  expect(geometry.width / geometry.icon).toBeLessThan(0.4);
  await tools.screenshot({ path: info.outputPath('red-dots.png') });
});
