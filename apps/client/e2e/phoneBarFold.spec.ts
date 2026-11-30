// custom (owner 2026-11-30): "For mobile view. Can we add a collapse to left button and expand view for chat and taskbar?
// Like an extension to their right side of the window that looks part of their window with a left arrow if open and it
// collapses to the left leaving the button only showing with right arrow to expand" (hud/phoneBarFold.ts, style.css).
// On a phone the docked chat and the task bar fold away to the left behind one tab at their right: ◀ while they are out,
// ▶ once folded, the tab alone at the left edge. Folded, they take no taps; the chat's lines still come in. The choice is
// kept on the device, through a reload. The tab never covers the quick slots round Attack. A desktop has no tab.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, writeAddSelf, writePartyChat } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, enterFlaris, playGateway, self, startEntering } from './worldHarness';

test.setTimeout(150_000);

const script = () => createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [] });

const CONTROLS = '.hud-quick-slot, .hud-attack, .hud-jump, .hud-action-trigger, .hud-auto-button';

/** The element a finger at (x, y) would land on, by its class (the HUD's own, not the world's canvas). */
async function landsOn(page: Page, x: number, y: number): Promise<string> {
  return page.evaluate(([px, py]) => {
    const hit = document.elementFromPoint(px!, py!);
    return hit?.getAttribute('class') ?? '';
  }, [x, y]);
}

/** Whether any shown touch control round Attack meets the box. */
async function coversControl(page: Page, box: { x: number; y: number; width: number; height: number }): Promise<string[]> {
  return page.evaluate(([selector, b]) => Array.from(document.querySelectorAll<HTMLElement>(selector as string)).flatMap((element) => {
    const r = element.getBoundingClientRect();
    const box = b as { x: number; y: number; width: number; height: number };
    if (r.width === 0 || r.height === 0) return [];
    const meets = r.left < box.x + box.width && r.right > box.x && r.top < box.y + box.height && r.bottom > box.y;
    return meets ? [`${element.className} ${element.dataset.slot ?? ''}`] : [];
  }), [CONTROLS, box] as const);
}

test("a phone's tab folds the chat and the task bar away to the left and back, kept through a reload", async ({ page, isMobile }, info) => {
  test.skip(!isMobile, "the desktop's chat and bar have no tab");
  // a fresh world for each entry (the reload enters again); the latest kept for the lines pushed
  let current = script();
  const gateway = await playGateway(page, () => (current = script()));
  await enterFlaris(page);
  const tab = page.locator('.hud-bar-fold');
  const chat = page.locator('.hud-neuz-chat');
  const bar = page.locator('.hud-taskbar-strip');
  const start = page.getByRole('button', { name: 'Start' });
  // by its label, not its role: hidden, it leaves the accessibility tree
  const input = chat.locator('input[aria-label="Chat message"]');

  // open: ◀ at their right edge, as tall as the chat and the bar together, covering no control
  await expect(tab).toBeVisible();
  await expect(tab).toHaveAttribute('data-arrow', 'left');
  await expect(tab).toHaveAttribute('aria-expanded', 'true');
  const barBox = (await bar.boundingBox())!, chatBox = (await chat.boundingBox())!, openBox = (await tab.boundingBox())!;
  expect(Math.abs(openBox.x - (barBox.x + barBox.width))).toBeLessThan(1);
  expect(Math.abs(openBox.y - chatBox.y)).toBeLessThan(1);
  expect(Math.abs(openBox.y + openBox.height - (barBox.y + barBox.height))).toBeLessThan(1);
  expect(await coversControl(page, openBox)).toEqual([]);
  await page.screenshot({ path: info.outputPath('fold-open.png') });

  // a tap folds them: the tab alone at the left edge with ▶, the chat and the bar gone
  const startBox = (await start.boundingBox())!, inputBox = (await input.boundingBox())!;
  await tab.tap();
  await expect(tab).toHaveAttribute('data-arrow', 'right');
  await expect(tab).toHaveAttribute('aria-expanded', 'false');
  await expect(tab).toHaveAttribute('aria-label', 'Show chat and task bar');
  await expect(chat).toBeHidden();
  await expect(bar).toBeHidden();
  await expect.poll(async () => (await tab.boundingBox())!.x).toBeLessThan(1);
  const foldedBox = (await tab.boundingBox())!;
  expect(Math.abs(foldedBox.y - openBox.y)).toBeLessThan(1);
  expect(await page.evaluate(() => localStorage.getItem('flyffweb.phoneBarFolded'))).toBe('1');
  await page.screenshot({ path: info.outputPath('fold-folded.png') });

  // they take no taps: a finger where Start and the chat's line were reaches neither
  const startPoint = { x: startBox.x + startBox.width / 2, y: startBox.y + startBox.height / 2 };
  const inputPoint = { x: inputBox.x + inputBox.width / 2, y: inputBox.y + inputBox.height / 2 };
  expect(await landsOn(page, startPoint.x, startPoint.y)).not.toMatch(/hud-taskbar/);
  expect(await landsOn(page, inputPoint.x, inputPoint.y)).not.toMatch(/neuz-chat|hud-window/);
  await page.touchscreen.tap(startPoint.x, startPoint.y);
  await page.touchscreen.tap(inputPoint.x, inputPoint.y);
  await expect(page.getByRole('menuitem', { name: 'Log out' })).toBeHidden();
  await expect(input).not.toBeFocused();

  // a chat line arriving while they are folded is there once they come back
  gateway.pushCache(current.later([writePartyChat(SELF_ID, 2001, 'Lead', 'said while folded')]));
  await expect(chat.locator('.neuz-chat-text')).toContainText('said while folded');
  await tab.tap();
  await expect(tab).toHaveAttribute('data-arrow', 'left');
  await expect(chat).toBeVisible();
  await expect(bar).toBeVisible();
  await expect(chat.locator('.neuz-chat-text')).toContainText('said while folded');
  await expect.poll(async () => (await tab.boundingBox())!.x).toBeCloseTo(openBox.x, 0);
  await expect.poll(async () => (await bar.boundingBox())!.x).toBeCloseTo(barBox.x, 0);
  await start.tap();
  await expect(page.getByRole('menuitem', { name: 'Log out' })).toBeVisible();
  await start.tap();

  // folded again, then a reload: the world comes back folded (the Start button hidden, so entered by hand)
  await tab.tap();
  await expect(tab).toHaveAttribute('data-arrow', 'right');
  await page.reload();
  await startEntering(page);
  await page.evaluate(() => window.__client!.ready());
  await expect(tab).toBeVisible();
  await expect(tab).toHaveAttribute('data-arrow', 'right');
  await expect(chat).toBeHidden();
  await expect(start).toBeHidden();
  await expect.poll(async () => (await tab.boundingBox())!.x).toBeLessThan(1);
  await tab.tap();
  await expect(start).toBeVisible();
  await expect(chat).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('flyffweb.phoneBarFolded'))).toBeNull();
});

// iPhone 8 / SE on its side: the first quick slot stands at the chat's right, so the tab is only the bar's height there
test("on a 667 x 375 phone the tab is the bar's height, clear of the quick slots", async ({ page, isMobile }, info) => {
  test.skip(!isMobile, "the desktop's chat and bar have no tab");
  await page.setViewportSize({ width: 667, height: 375 });
  await playGateway(page, script());
  await enterFlaris(page);
  const tab = page.locator('.hud-bar-fold');
  await expect(tab).toBeVisible();
  const box = (await tab.boundingBox())!, barBox = (await page.locator('.hud-taskbar-strip').boundingBox())!;
  expect(Math.abs(box.x - (barBox.x + barBox.width))).toBeLessThan(1);
  expect(Math.abs(box.y - barBox.y)).toBeLessThan(1);
  expect(Math.abs(box.height - barBox.height)).toBeLessThan(1);
  expect(await coversControl(page, box)).toEqual([]);
  await page.screenshot({ path: info.outputPath('fold-667-open.png') });
  await tab.tap();
  await expect(tab).toHaveAttribute('data-arrow', 'right');
  await expect(page.locator('.hud-neuz-chat')).toBeHidden();
  await page.screenshot({ path: info.outputPath('fold-667-folded.png') });
});

test('a desktop has no tab, and its chat and bar stay as they were', async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone's tab is the test above");
  await playGateway(page, script());
  await enterFlaris(page);
  await expect(page.locator('.hud-neuz-chat')).toBeVisible();
  await expect(page.locator('.hud-bar-fold')).toBeHidden();
  expect(await page.locator('.world-hud').getAttribute('data-bar-fold')).toBeNull();
  const chatBox = (await page.locator('.hud-neuz-chat').boundingBox())!;
  expect(chatBox.width).toBe(528);
});
