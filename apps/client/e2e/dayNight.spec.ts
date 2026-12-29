// Custom (owner 2026-12-30): day and night on the Philippine clock. Flaris at noon, at sunset, at night and at sunrise
// (the page's clock is moved, as winter.spec.ts does for the carols); each leaves a picture. Night is dimmer than noon
// but not black, and with the Video page's Day and night off the picture is noon's at any hour.
import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(300_000);
// one after the other in one worker: the last test compares what the others measured
test.describe.configure({ mode: 'serial' });

/** Flaris with the page's clock at `hour`:`minute` in the Philippines, whatever the machine's own time and zone. */
async function enterAt(page: Page, hour: number, minute: number): Promise<void> {
  await page.addInitScript((wanted) => {
    const now = Date.now.bind(Date);
    const shift = (wanted - ((now() / 3_600_000 + 8) % 24)) * 3_600_000;
    Date.now = () => now() + shift;
  }, hour + minute / 60);
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, season: 0,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await page.waitForTimeout(6000); // the tiles around and the sky's pictures
}

/** The mean brightness of a screenshot, 0 (black) to 1 (white), worked out by the page itself. */
async function brightness(page: Page, png: Buffer): Promise<number> {
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d')!;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += data[i]! + data[i + 1]! + data[i + 2]!;
    return sum / ((data.length / 4) * 3 * 255);
  }, png.toString('base64'));
}

async function picture(page: Page, info: TestInfo, name: string): Promise<number> {
  return brightness(page, await page.screenshot({ path: info.outputPath(`${name}.png`) }));
}

/** Turns the Video page's Day and night off, leaves a picture of the page, and closes the window. */
async function turnOff(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await option.getByRole('tab', { name: 'Video' }).click();
  const check = option.locator('.hud-six-frame[data-option="dayNight"]');
  await expect(check).toHaveAttribute('aria-checked', 'true'); // on for a new player
  await check.click();
  await expect(check).toHaveAttribute('aria-checked', 'false');
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  await expect(option).toBeHidden();
  await page.waitForTimeout(500);
}

/**
 * The camera turned up to the sky with the right mouse button (a PC's; the phone's picture stays the square's), for a
 * picture of the sky itself: its pictures the right way up, the clouds, the sun or the moon.
 */
async function lookUp(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const x = size.width * .6, y = size.height * .45;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 5; i++) await page.mouse.move(x, y - i * 40);
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(1500);
}

async function noSkyErrors(page: Page): Promise<void> {
  const errors = (await page.evaluate(() => window.__client!.stats())).errors;
  expect(errors.filter((e) => /sky|cloud|moon|sundisk/i.test(String(e)))).toEqual([]);
}

/** What the tests measured, by picture name. */
const seen: Record<string, number> = {};

for (const [name, hour, minute, alsoOff] of [
  ['noon', 12, 0, true], ['sunset', 18, 0, false], ['night', 21, 0, true], ['sunrise', 6, 30, false],
] as const) {
  test(`Flaris at ${hour}:${String(minute).padStart(2, '0')} in the Philippines (${name})`, async ({ page }, info) => {
    await enterAt(page, hour, minute);
    seen[name] = await picture(page, info, `square-${name}`);
    await noSkyErrors(page);
    if (info.project.name === 'chromium') {
      await lookUp(page);
      await page.screenshot({ path: info.outputPath(`sky-${name}.png`) });
    }
    if (!alsoOff) return;
    await turnOff(page, info, name === 'night' ? 'video-page' : 'video-page-noon');
    seen[`${name}-off`] = await picture(page, info, `square-${name}-off`);
    await noSkyErrors(page);
  });
}

test('night is dimmer than noon but not black; with Day and night off, any hour is noon', () => {
  for (const name of ['noon', 'sunset', 'night', 'sunrise', 'noon-off', 'night-off']) expect(seen[name], name).toBeGreaterThan(0);
  expect(seen.night!).toBeLessThan(seen.noon! * 0.8);
  expect(seen.night!).toBeGreaterThan(seen.noon! * 0.3);
  // sunrise at 6:30 is still the night's light on its way up; sunset at 18:00 is nearly the day's
  expect(seen.sunrise!).toBeLessThan(seen.noon! * 0.9);
  expect(seen.sunset!).toBeGreaterThan(seen.night!);
  // off: no sky and the noon light, at noon and at night alike
  expect(Math.abs(seen['night-off']! - seen['noon-off']!)).toBeLessThan(seen['noon-off']! * 0.02);
});
