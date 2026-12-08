// 2026-12-09 (white-screen, owner: "Why does the white screen happen often?", then "Yes, do both"): the browser drops
// the page's WebGL context (WEBGL_lose_context stands in for a GPU short of memory). Given back in time, the picture
// comes back by itself and no box shows (the 12-08 ContextRecovery); not given back, a box says so with Reload, and goes
// once the picture is back. Reload reloads the page.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PICTURE_LOST_MS, PICTURE_LOST_TEXT } from '../src/world/pictureWatch';
import { enterFlaris, playGateway } from './worldHarness';

test.setTimeout(150_000);

const box = (page: Page) => page.locator('.hud-picture-lost');

/** Drops the world canvas' WebGL context, keeping the extension to give it back (`restore`). */
async function lose(page: Page): Promise<void> {
  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('.world-view canvas')!;
    const gl = canvas.getContext('webgl2')!;
    const ext = gl.getExtension('WEBGL_lose_context')!;
    (window as unknown as { __lose: WEBGL_lose_context }).__lose = ext;
    ext.loseContext();
  });
}

async function restore(page: Page): Promise<void> {
  await page.evaluate(() => (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext());
}

const drawCalls = (page: Page) => page.evaluate(() => window.__client!.perf().drawCalls ?? 0);

test('a lost picture: none if given back in time; else a box with Reload, gone once the picture is back', async ({ page, isMobile }) => {
  await playGateway(page);
  await enterFlaris(page);
  await expect.poll(() => drawCalls(page), { timeout: 30_000 }).toBeGreaterThan(50);

  // given back after a second: the world comes back by itself and no box shows
  await lose(page);
  await page.waitForTimeout(1000);
  await restore(page);
  await expect.poll(() => drawCalls(page), { timeout: 30_000 }).toBeGreaterThan(50);
  await page.waitForTimeout(PICTURE_LOST_MS + 2000);
  await expect(box(page)).toBeHidden();

  // not given back: the box after PICTURE_LOST_MS
  await lose(page);
  await expect(box(page)).toBeVisible({ timeout: PICTURE_LOST_MS + 10_000 });
  await expect(box(page).getByRole('alert')).toHaveText(PICTURE_LOST_TEXT);
  await expect(box(page).getByRole('button', { name: 'Reload' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('picture-lost-box.png') });

  // given back late: the box goes once the world is drawn again
  await restore(page);
  await expect(box(page)).toBeHidden({ timeout: 30_000 });
  await expect.poll(() => drawCalls(page), { timeout: 30_000 }).toBeGreaterThan(50);

  // lost again: Later closes the box and it stays closed while the picture is still lost
  await lose(page);
  await expect(box(page)).toBeVisible({ timeout: PICTURE_LOST_MS + 10_000 });
  const later = box(page).getByRole('button', { name: 'Later' });
  if (isMobile) await later.tap(); else await later.click();
  await expect(box(page)).toBeHidden();
  await page.waitForTimeout(3000);
  await expect(box(page)).toBeHidden();
  await restore(page);
  await expect.poll(() => drawCalls(page), { timeout: 30_000 }).toBeGreaterThan(50);
});

test('Reload in the box reloads the page', async ({ page, isMobile }) => {
  await playGateway(page);
  await enterFlaris(page);
  await page.evaluate(() => { (window as unknown as { __marker: boolean }).__marker = true; });
  await lose(page);
  await expect(box(page)).toBeVisible({ timeout: PICTURE_LOST_MS + 10_000 });
  const reload = box(page).getByRole('button', { name: 'Reload' });
  const loaded = page.waitForEvent('load');
  if (isMobile) await reload.tap(); else await reload.click();
  await loaded;
  expect(await page.evaluate(() => (window as unknown as { __marker?: boolean }).__marker ?? false)).toBe(false);
});
