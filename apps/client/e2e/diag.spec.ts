import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { createWorldScript, writeAddMonster, writeAddNpc, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, MONSTER_ID, NPC_ID, SELF_ID, SQUARE, aibatt, enterFlaris, julia, playGateway, self } from './worldHarness';

// 2026-12-25 (diagnostics): the game's reports to the website (src/diag/clientDiag.ts), in a real browser: the device
// once a page, a drop with its message, and the reconnect that got back in.
test.setTimeout(150_000);

const flaris = () => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
  self: writeAddSelf(SELF_ID, self), others: [writeAddMonster(MONSTER_ID, aibatt), writeAddNpc(NPC_ID, julia)],
});

interface Report { k: string; p: string; a?: string; n: number; t: number; d: Record<string, unknown>; origin: string | null }

/** Answers `/api/diag` as the website does, and keeps what the page sent. */
async function reportsOf(page: Page): Promise<Report[]> {
  const reports: Report[] = [];
  await page.route('**/api/diag', async (route) => {
    reports.push({ ...(JSON.parse(route.request().postData() ?? '{}') as Report), origin: await route.request().headerValue('origin') });
    await route.fulfill({ status: 204 });
  });
  return reports;
}

test('diagnostics: the page reports its device, a drop and the reconnect, and nothing secret', async ({ page, isMobile }) => {
  const reports = await reportsOf(page);
  const gateway = await playGateway(page, flaris);
  await enterFlaris(page);
  await expect.poll(() => reports.filter((r) => r.k === 'start').length, { timeout: 15_000 }).toBe(1);
  const start = reports.find((r) => r.k === 'start')!;
  expect(start.p).toMatch(/^[0-9a-f]{8}$/);
  // the website takes a report only from its own pages, told by this header
  expect(start.origin).toBe(new URL(page.url()).origin);
  expect(start.d).toMatchObject({ last: 'first', lastWorld: false, touch: isMobile });
  expect(typeof start.d.gpu).toBe('string');
  expect(typeof start.d.w).toBe('number');

  await gateway.closeCache(4002);
  await expect.poll(() => reports.filter((r) => r.k === 'drop').length).toBe(1);
  const drop = reports.find((r) => r.k === 'drop')!;
  expect(drop.a).toBe('webtester');
  expect(drop.d).toMatchObject({ text: 'The connection to the game was lost.', hidden: false, online: true });
  expect(drop.d.early).toBeUndefined();

  const button = page.getByRole('button', { name: 'Reconnect' });
  if (isMobile) await button.tap();
  else await button.click();
  await expect.poll(() => reports.filter((r) => r.k === 'back').length, { timeout: 30_000 }).toBe(1);
  expect(reports.find((r) => r.k === 'back')!.d.ms).toBeGreaterThan(0);

  for (const report of reports) expect(JSON.stringify(report)).not.toMatch(/password|[0-9a-f]{32}/i);
});

test('diagnostics: the first minute in the world is reported with its frame times', async ({ page, isMobile }) => {
  test.skip(isMobile, 'once is enough: the counting is the same on a phone');
  const reports = await reportsOf(page);
  await playGateway(page, flaris);
  await enterFlaris(page);
  await expect.poll(() => reports.filter((r) => r.k === 'fps').length, { timeout: 100_000, intervals: [2_000] }).toBe(1);
  const fps = reports.find((r) => r.k === 'fps')!;
  expect(fps.d).toMatchObject({ first: true, freezes: expect.any(Number), step: expect.any(Number), cap: expect.any(Number) });
  const hist = fps.d.hist as number[];
  expect(hist).toHaveLength(8);
  expect(hist.reduce((sum, count) => sum + count, 0)).toBe(fps.d.frames);
  expect(fps.d.sec).toBeGreaterThanOrEqual(60);
  expect(fps.d.frames as number).toBeGreaterThan(600); // over 10 frames a second, whatever the machine
  expect(fps.d.bw as number).toBeGreaterThan(0);
  expect(fps.d.draws as number).toBeGreaterThan(0);
});
