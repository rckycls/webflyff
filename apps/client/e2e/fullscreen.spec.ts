// custom (owner 2026-11-27, "can we do a full screen button?"): the full screen button with the top-right shortcuts, on
// the desktop and the phone: under the first shortcut, clear of what is near, in and out of full screen, Esc held on a PC,
// the landscape lock asked for on a phone; no button where the browser cannot (iPhone Safari).

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { enterFlaris, playGateway } from './worldHarness';

test.setTimeout(120_000);

type Box = { x: number; y: number; width: number; height: number };
const overlap = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Records the keyboard lock's and the orientation lock's calls (`window.locks`), as a real browser would make them. */
async function recordLocks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const record = window as Window & { locks?: string[] };
    record.locks = [];
    const keyboard = (navigator as Navigator & { keyboard?: { lock?: (keys?: string[]) => Promise<void> } }).keyboard;
    if (keyboard !== undefined) {
      keyboard.lock = async (keys?: string[]) => { record.locks!.push(`keyboard ${(keys ?? []).join()}`); };
    }
    const orientation = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    orientation.lock = async (o: string) => { record.locks!.push(`orientation ${o}`); };
  });
}

/** The button's icon's URL, once its picture is loaded (32 x 32; 0 for a picture that cannot load). */
const iconOf = (page: Page) => page.locator('.hud-fullscreen .hud-mobile-tool-icon').evaluate(async (icon) => {
  const url = /^url\("(.*)"\)$/.exec(getComputedStyle(icon).backgroundImage)?.[1] ?? '';
  const image = new Image();
  image.src = url;
  await image.decode().catch(() => {});
  return `${url} ${image.naturalWidth}`;
});

test('the full screen button: under the first shortcut, in and out of full screen', async ({ page, isMobile }, info) => {
  await recordLocks(page);
  await playGateway(page);
  await enterFlaris(page);
  const tools = page.getByRole('toolbar', { name: 'Window shortcuts' });
  const button = tools.getByRole('button', { name: 'Full Screen', exact: true });
  await expect(button).toBeVisible();
  expect(await iconOf(page)).toMatch(/icon_fullscreen.png.* 32$/);

  // its place: the third row, under the first shortcut (Character), as big; clear of the Navigator and the rest (the
  // short phones' sizes: topRightIcons.spec.ts `expectClearTop`, which takes every icon of the toolbar)
  const look = await page.evaluate(() => {
    const box = (element: Element | null): { x: number; y: number; width: number; height: number } | null => {
      if (element === null || element.getClientRects().length === 0 || getComputedStyle(element).visibility === 'hidden') return null;
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return {
      button: box(document.querySelector('.hud-fullscreen'))!,
      first: box(document.querySelector('.hud-mobile-tools > button[aria-label="Character"]'))!,
      second: box(document.querySelector('.hud-mobile-tools > button[aria-label="World Map"]'))!,
      others: Object.fromEntries(['.hud-navigator', '.hud-target', '.hud-buffs', '.hud-auto-button', '.hud-action-trigger', '.hud-status']
        .map((selector) => [selector, box(document.querySelector(selector))])
        .filter(([, found]) => found !== null)),
    };
  });
  expect(look.button.x).toBeCloseTo(look.first.x, 0);
  expect(look.button.width).toBeCloseTo(look.first.width, 0);
  expect(look.button.y).toBeCloseTo(look.second.y + look.second.height, 0);
  for (const [selector, other] of Object.entries(look.others)) {
    expect(overlap(look.button, other as Box), `the button over ${selector}`).toBe(false);
  }
  await page.screenshot({ path: info.outputPath('before.png') });

  // in: the whole page, the corners pointing in, "Exit Full Screen" (the log-in and Enter taps' own landscape lock,
  // landscape.ts, is not this button's)
  await page.evaluate(() => { (window as Window & { locks?: string[] }).locks = []; });
  if (isMobile) await button.tap();
  else await button.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement === document.documentElement)).toBe(true);
  const exit = tools.getByRole('button', { name: 'Exit Full Screen', exact: true });
  await expect(exit).toBeVisible();
  expect(await iconOf(page)).toMatch(/icon_fullscreenexit.png.* 32$/);
  // a PC holds Esc for the game (it clears the target, closes a window); a phone asks for the landscape lock
  await expect.poll(() => page.evaluate(() => (window as Window & { locks?: string[] }).locks))
    .toEqual([isMobile ? 'orientation landscape' : 'keyboard Escape']);
  await page.screenshot({ path: info.outputPath('in.png') });
  if (!isMobile) {
    // under the mouse (moved off and back: the press took the tooltip away): the shortcuts' tooltip with its name
    await page.mouse.move(5, 300);
    await exit.hover();
    await expect(page.locator('.hud-shortcut-tooltip')).toContainText('Exit Full Screen');
  }

  // out: a second press
  if (isMobile) await exit.tap();
  else await exit.click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  await expect(button).toBeVisible();
  expect(await iconOf(page)).toMatch(/icon_fullscreen.png.* 32$/);

  // out by the browser (Esc held, the phone's back): the button follows
  await button.click();
  await expect(exit).toBeVisible();
  await page.evaluate(() => document.exitFullscreen());
  await expect(button).toBeVisible();
});

/**
 * A browser with no full screen for a page, as Safari on an iPhone; `standalone` gives `navigator.standalone` as iOS
 * does (false in Safari, true in the Home Screen app), or leaves it out (any other browser).
 */
async function noFullscreen(page: Page, standalone?: boolean): Promise<void> {
  await page.addInitScript((standalone) => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { configurable: true, get: () => false });
    Object.defineProperty(Element.prototype, 'requestFullscreen', { configurable: true, value: undefined });
    // Chromium has Safari's old names too
    Object.defineProperty(Document.prototype, 'webkitFullscreenEnabled', { configurable: true, get: () => false });
    Object.defineProperty(Element.prototype, 'webkitRequestFullscreen', { configurable: true, value: undefined });
    if (standalone !== undefined) Object.defineProperty(Navigator.prototype, 'standalone', { configurable: true, get: () => standalone });
  }, standalone);
}

const characterShortcut = (page: Page) =>
  page.getByRole('toolbar', { name: 'Window shortcuts' }).getByRole('button', { name: 'Character', exact: true });

test('no full screen button where the browser has neither full screen nor a Home Screen app', async ({ page }) => {
  await noFullscreen(page);
  await playGateway(page);
  await enterFlaris(page);
  await expect(characterShortcut(page)).toBeVisible();
  await expect(page.locator('.hud-fullscreen')).toBeHidden();
});

// 2026-11-27 (owner, "Yes, add it"): the iPhone's way, the Home Screen app
test('an iPhone in Safari: the button tells how to add the game to the Home Screen', async ({ page, isMobile }, info) => {
  await noFullscreen(page, false);
  await playGateway(page);
  await enterFlaris(page);
  const button = page.getByRole('toolbar', { name: 'Window shortcuts' }).getByRole('button', { name: 'Full Screen', exact: true });
  await expect(button).toBeVisible();
  if (isMobile) await button.tap();
  else await button.click();
  const box = page.locator('.hud-message').filter({ hasText: 'Add to Home Screen' });
  await expect(box).toBeVisible();
  await expect(box.locator('.hud-message-text')).toContainText('Add to Home Screen');
  // the text fits the box: nothing cut off at its bottom
  const fits = await box.locator('.hud-message-text').evaluate((text) => text.scrollHeight <= text.clientHeight + 1);
  expect(fits).toBe(true);
  await page.screenshot({ path: info.outputPath('home-screen-hint.png') });
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
  const ok = box.getByRole('button', { name: 'OK' });
  if (isMobile) await ok.tap();
  else await ok.click();
  await expect(box).toBeHidden();
});

test('in the Home Screen app (no browser bars already): no button', async ({ page }) => {
  await noFullscreen(page, true);
  await playGateway(page);
  await enterFlaris(page);
  await expect(characterShortcut(page)).toBeVisible();
  await expect(page.locator('.hud-fullscreen')).toBeHidden();
});

test("the game page's Home Screen app: its manifest and icons", async ({ page }) => {
  await page.goto('/play/');
  const found = await page.evaluate(async () => {
    const href = (rel: string): string => document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`)?.href ?? '';
    const size = async (url: string): Promise<number> => {
      const image = new Image();
      image.src = url;
      await image.decode().catch(() => {});
      return image.naturalWidth;
    };
    const response = await fetch(href('manifest'));
    const manifest = await response.json() as {
      start_url: string; scope: string; display: string; orientation: string; short_name: string;
      icons: Array<{ src: string; sizes: string; purpose: string }>;
    };
    const icons = await Promise.all(manifest.icons.map(async (icon) => `${icon.sizes} ${icon.purpose} ${await size(icon.src)}`));
    return {
      ok: response.ok, manifest: { ...manifest, icons }, appleIcon: await size(href('apple-touch-icon')),
      capable: document.querySelector('meta[name="apple-mobile-web-app-capable"]')?.getAttribute('content'),
      // 2026-11-28: an opaque bar (a translucent one made the iPhone app's taps miss)
      statusBar: document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.getAttribute('content'),
      // 2026-11-28 (the owner's picture): the tab's icons, at their sizes
      favicons: await Promise.all([...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"]')]
        .map(async (link) => `${link.sizes.value} ${await size(link.href)}`)),
    };
  });
  expect(found.ok).toBe(true);
  expect(found.manifest).toMatchObject({
    start_url: '/play/', scope: '/play/', display: 'fullscreen', orientation: 'landscape', short_name: 'FlyFF',
  });
  expect(found.manifest.icons).toEqual(['192x192 any 192', '512x512 any 512', '512x512 maskable 512']);
  expect(found.appleIcon).toBe(180);
  expect(found.capable).toBe('yes');
  expect(found.statusBar).toBe('black');
  expect(found.favicons).toEqual(['32x32 32', '16x16 16']);
});
