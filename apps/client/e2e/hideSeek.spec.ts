// custom (owner 2026-12-07): Hide and Seek (docs/superpowers/specs/2026-12-07-hide-and-seek-design.md in the server repo),
// played against a scripted world server on the desktop and on the phone: the notice badge, a round's badge, Openg's
// nameplate when he is close, Found You! in his menu and HIDESEEK_FOUND's bytes, the point in the badge, and the badge
// gone when the event ends. Each step leaves a picture in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { HideSeekState } from '@flyffweb/protocol';
import { createWorldScript, writeAddNpc, writeAddSelf, writeHideSeekState } from '@flyffweb/testkit';
import { MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SQUARE, enterFlaris, julia, playGateway, self, sentOf, tapMover, targetsOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(150_000);

/** `MMI.HIDE_SEEK_FOUND` (hud/moverMenu.ts): the web client's own menu number. */
const ENTRY = 9202;
/** Openg, 6.5 m from Webby (julia's place), in julia's look: only his character key matters to the client. */
const openg = { ...julia, npc: { ...julia.npc!, characterKey: 'MaFl_Openg' } };

const state = (s: Partial<HideSeekState>): HideSeekState =>
  ({ phase: 2, round: 1, rounds: 5, secLeft: 120, points: 0, minPoints: 3, ...s });

const isPhone = (): boolean => test.info().project.use.hasTouch === true;

const tagOf = async (page: Page, objectId: number): Promise<string | null> =>
  (await page.evaluate(() => window.__client!.tags())).find((t) => t.objectId === objectId)?.text ?? null;

/** The badge's words are whole on the screen (they are wider than the Navigator it stands under). */
async function expectOnScreen(page: Page, badge: Locator): Promise<void> {
  const box = await badge.locator('.hud-hideseek-text').boundingBox();
  const width = page.viewportSize()!.width;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
}

async function chooseFound(page: Page, gateway: Gateway): Promise<void> {
  // he came in after the world: wait for his body on the screen before the tap
  await expect.poll(() => page.evaluate((id) => window.__client!.screenOf(id), NPC_ID), ON_FRAMES).not.toBeNull();
  await tapMover(page, NPC_ID);
  const menu = page.locator('.hud-mover-menu');
  if (isPhone() && !(await menu.isVisible())) {
    await expect.poll(() => targetsOf(gateway).some(([target]) => target === NPC_ID), ON_FRAMES).toBe(true);
    if (!(await menu.isVisible())) await tapMover(page, NPC_ID);
  }
  const item = page.locator(`.hud-mover-menu [data-menu-entry="${ENTRY}"]`);
  await expect(item).toBeEnabled(ON_FRAMES);
  await expect(item).toHaveText('Found You!');
  await item.click();
}

test('Hide and Seek: the notice, a round, Openg found, the point, the end', async ({ page }, info) => {
  const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [] });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
  const badge = page.locator('.hud-hideseek-icon');
  await expect(badge).toBeHidden();

  // the 10-minute notice
  gateway.pushCache(script.later([writeHideSeekState(SELF_ID, state({ phase: 1, secLeft: 600 }))]));
  await expect(badge).toBeVisible(ON_FRAMES);
  await expect(badge).toHaveText(/^Hide and Seek (10:00|9:5\d)$/);
  await expect(badge).toHaveAttribute('title', 'Find Openg and click Found You! 3+ points = prize box');
  await shot('1-notice');

  // round 1 starts, and Openg comes into view close by
  gateway.pushCache(script.later([writeHideSeekState(SELF_ID, state({})), writeAddNpc(NPC_ID, openg)]));
  await expect(badge).toContainText('Round 1/5 · 0 pts', ON_FRAMES);
  await expect.poll(() => tagOf(page, NPC_ID), ON_FRAMES).toBe('Openg');
  await expectOnScreen(page, badge);
  await shot('2-round');

  // Found You! sends HIDESEEK_FOUND with his object id
  await chooseFound(page, gateway);
  await expect.poll(() => sentOf(gateway, PacketType.HIDESEEK_FOUND).length, ON_FRAMES).toBe(1);
  const sent = decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.HIDESEEK_FOUND)[0]!.body));
  expect(sent).toEqual({ type: 'hideSeekFound', objectId: NPC_ID });

  // the World's answer: a point
  gateway.pushCache(script.later([writeHideSeekState(SELF_ID, state({ points: 1, secLeft: 90 }))]));
  await expect(badge).toContainText('Round 1/5 · 1 pt ·', ON_FRAMES);
  await expectOnScreen(page, badge);
  await shot('3-found');

  // the break before round 2
  gateway.pushCache(script.later([writeHideSeekState(SELF_ID, state({ phase: 3, round: 2, points: 1, secLeft: 15 }))]));
  await expect(badge).toHaveText(/^Round 2 in 0:1\d$/, ON_FRAMES);

  // the event ends: no badge
  gateway.pushCache(script.later([writeHideSeekState(SELF_ID, state({ phase: 0, round: 0, points: 0, secLeft: 0 }))]));
  await expect(badge).toBeHidden(ON_FRAMES);
  await shot('4-ended');
});
