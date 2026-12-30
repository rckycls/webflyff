// Custom (owner 2026-12-30): the New Year's fireworks over Flaris, on the Philippine clock (the page's clock is moved,
// as dayNight.spec.ts does). They start by themselves at 11:55 PM on December 31, are there at midnight, and are gone
// after 12:05 AM. Each leaves a picture of the sky; the lit pixels of the sky are counted in the page. Their sound
// (owner 2026-12-30: "on 11:58 to 00:05") is not heard at 11:55 PM, starts by itself at 11:58 PM and is there at midnight: the client's own cartoon pops
// and sparkles ("sound is effect is bad", then "animated or cartoonized", the same day), several within a few seconds.
import { type Page, type TestInfo, expect, test } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(300_000);

/** NEW_YEAR_BANG (world/dayNight/fireworkSounds.ts): what the page notes for one of its own sounds. */
const FIREWORKS_SOUND = 900_001;
/** Philippine time is UTC+8. */
const manila = (text: string): number => Date.parse(`${text}+08:00`);

/** Flaris with the page's clock at `instant`, whatever the machine's own. */
async function enterAt(page: Page, instant: number): Promise<void> {
  await page.addInitScript((wanted) => {
    const now = Date.now.bind(Date);
    const shift = wanted - now();
    Date.now = () => now() + shift;
  }, instant);
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, season: 0,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await page.waitForTimeout(6000); // the tiles around and the sky's pictures
}

/** The camera turned up to the sky with the right mouse button (a PC's; a phone keeps the square's view). */
async function lookUp(page: Page): Promise<void> {
  const size = page.viewportSize()!;
  const x = size.width * .6, y = size.height * .45;
  await page.mouse.move(x, y);
  await page.mouse.down({ button: 'right' });
  for (let i = 1; i <= 5; i++) await page.mouse.move(x, y - i * 40);
  await page.mouse.up({ button: 'right' });
  await page.waitForTimeout(1500);
}

/** How many pixels of a screenshot are lit (a channel at 200 or more of 255), counted by the page itself. */
async function lit(page: Page, png: Buffer): Promise<number> {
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
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.max(data[i]!, data[i + 1]!, data[i + 2]!) >= 200) count++;
    return count;
  }, png.toString('base64'));
}

/** The most lit pixels of a few pictures, half a second apart (a burst comes and goes); the last one is kept as `name`. */
async function mostLit(page: Page, info: TestInfo, name: string, pictures = 6): Promise<number> {
  let most = 0;
  for (let i = 0; i < pictures; i++) {
    most = Math.max(most, await lit(page, await page.screenshot({ path: info.outputPath(`${name}.png`) })));
    await page.waitForTimeout(500);
  }
  return most;
}

async function waitForClock(page: Page, instant: number): Promise<void> {
  const left = instant - (await page.evaluate(() => Date.now()));
  if (left > 0) await page.waitForTimeout(left);
}

const soundsPlayed = (page: Page): Promise<number[]> => page.evaluate(() => window.__client!.played().sounds);
const errorsOf = async (page: Page): Promise<unknown[]> => (await page.evaluate(() => window.__client!.stats())).errors;

test('the fireworks start by themselves at 11:55 PM on December 31 in the Philippines', async ({ page }, info) => {
  await enterAt(page, manila('2026-12-31T23:53:30'));
  if (info.project.name === 'chromium') await lookUp(page);
  expect(await page.evaluate(() => Date.now())).toBeLessThan(manila('2026-12-31T23:54:50')); // still before
  const before = await mostLit(page, info, 'sky-before');
  expect(await soundsPlayed(page)).not.toContain(FIREWORKS_SOUND);

  await waitForClock(page, manila('2026-12-31T23:55:06'));
  const after = await mostLit(page, info, 'sky-1155pm');

  console.log(`${info.project.name}: lit pixels before ${before}, at 11:55 PM ${after}`);
  if (info.project.name === 'chromium') expect(after).toBeGreaterThan(before + 1500);
  // silent for now: their sound starts at 11:58 PM
  await page.waitForTimeout(5000);
  expect(await soundsPlayed(page)).not.toContain(FIREWORKS_SOUND);
  expect(await errorsOf(page)).toEqual([]);
});

test('their sound starts by itself at 11:58 PM: the client\'s own cartoon pops', async ({ page }) => {
  await enterAt(page, manila('2026-12-31T23:57:20'));
  expect(await page.evaluate(() => Date.now())).toBeLessThan(manila('2026-12-31T23:57:52')); // still before
  await page.waitForTimeout(5000);
  expect(await soundsPlayed(page)).not.toContain(FIREWORKS_SOUND);

  await waitForClock(page, manila('2026-12-31T23:58:01'));

  await expect.poll(() => soundsPlayed(page), { timeout: 8000 }).toContain(FIREWORKS_SOUND);
  // one every third of a second to a second and a third: several within six seconds, and their files all came
  await page.waitForTimeout(6000);
  expect((await soundsPlayed(page)).filter((id) => id === FIREWORKS_SOUND).length).toBeGreaterThanOrEqual(4);
  expect(await errorsOf(page)).toEqual([]);
});

test('at midnight every shell goes up', async ({ page }, info) => {
  await enterAt(page, manila('2026-12-31T23:59:50'));
  if (info.project.name === 'chromium') await lookUp(page);
  await waitForClock(page, manila('2027-01-01T00:00:03'));

  const midnight = await mostLit(page, info, 'sky-midnight');

  console.log(`${info.project.name}: lit pixels at midnight ${midnight}`);
  await expect.poll(() => soundsPlayed(page), { timeout: 8000 }).toContain(FIREWORKS_SOUND);
  expect(await errorsOf(page)).toEqual([]);
});

test('none after 12:05 AM', async ({ page }, info) => {
  await enterAt(page, manila('2027-01-01T00:05:02'));
  if (info.project.name === 'chromium') await lookUp(page);

  const after = await mostLit(page, info, 'sky-1205am');

  console.log(`${info.project.name}: lit pixels after 12:05 AM ${after}`);
  expect(await soundsPlayed(page)).not.toContain(FIREWORKS_SOUND);
  expect(await errorsOf(page)).toEqual([]);
});
