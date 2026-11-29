// 2026-11-29 (owner: "make looter pets ignore collisions and go thru them"): a pick-up pet goes through objects. East of
// a Flaris house (world.spec.ts's MaSaHo25, whose east wall stands at x 6998.5), a Kitty (index 724, dwAI AII_PET) and an
// Aibatt beside it are both sent west into the house (DESTPOS, as the World's CAIPet::MoveToDst sends a pet's walk to an
// item). The browser walks the pet through the wall, as the patched World does (bColl FALSE for an AII_PET mover); the
// Aibatt still stops at it. Desktop and phone; a picture of each in the test's output folder.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddNpc, writeAddSelf, writeDestPos } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { BASE, MADRIGAL, MI_AIBATT, NPC_PART, ON_FRAMES, SELF_ID, enterFlaris, groundAt, playGateway, self } from './worldHarness';

test.setTimeout(150_000);

/** The house's east wall (world.spec.ts): x 6998.5, from z 3325.4 to 3331.6, 3.6 m up. */
const WALL_X = 6998.5;
/** Kitty, a pick-up pet's mover (`propMover.txt`'s dwAI 5, AII_PET). */
const MI_PET_KITTY = 724;
const PET_ID = 9060;
const AIBATT_ID = 9061;
const PET_AT: Vec3 = [7003, groundAt(7003, 3327.5), 3327.5];
const AIBATT_AT: Vec3 = [7003, groundAt(7003, 3329.5), 3329.5];
/** Where both are sent: 2.5 m inside the wall, each on its own line. */
const INSIDE_X = 6996;
/** Webby behind them, facing west (angle 270: D3D -x), the house ahead. */
const OWN_AT: Vec3 = [7009, groundAt(7009, 3328.5), 3328.5];

const pet: AddedMover = { ...BASE, index: MI_PET_KITTY, pos: PET_AT, angle: 270, objectId: PET_ID, isPlayer: false, npc: NPC_PART };
const aibatt: AddedMover = { ...BASE, index: MI_AIBATT, pos: AIBATT_AT, angle: 270, objectId: AIBATT_ID, isPlayer: false, npc: NPC_PART };

function scriptOf(): WorldScript {
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: OWN_AT,
    self: writeAddSelf(SELF_ID, { ...self, pos: OWN_AT, angle: 270 }),
    others: [writeAddNpc(PET_ID, pet), writeAddMonster(AIBATT_ID, aibatt)],
  });
}

const posOf = async (page: Page, objectId: number): Promise<Vec3> =>
  (await page.evaluate(() => window.__client!.movers())).find((m) => m.objectId === objectId)!.pos;

test('a pick-up pet walks through a Flaris wall; an Aibatt sent the same way stops at it', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(async () => (await page.evaluate(() => window.__client!.movers())).length, ON_FRAMES).toBeGreaterThanOrEqual(3);

  gateway.pushCache(script.later([
    writeDestPos(PET_ID, [INSIDE_X, PET_AT[1], PET_AT[2]], true),
    writeDestPos(AIBATT_ID, [INSIDE_X, AIBATT_AT[1], AIBATT_AT[2]], true),
  ]));

  // the pet runs 6 m/s (0.1 a step): it is past the wall in about a second, once the frames run
  await expect.poll(async () => (await posOf(page, PET_ID))[0], ON_FRAMES).toBeLessThan(WALL_X - 1);
  // 3 s more: the pet arrives inside; the Aibatt (half its table speed) has had time to reach the wall and stays there
  await page.waitForTimeout(3000);
  const petAt = await posOf(page, PET_ID);
  const aibattAt = await posOf(page, AIBATT_ID);
  await page.screenshot({ path: test.info().outputPath('pet-through-wall.png') });

  expect(petAt[0]).toBeCloseTo(INSIDE_X, 0); // it arrived where it was sent
  expect(petAt[2]).toBeCloseTo(PET_AT[2], 1); // straight through, no slide along the wall
  expect(aibattAt[0]).toBeGreaterThan(WALL_X); // stopped outside, in front of the wall
  expect(aibattAt[0]).toBeLessThan(AIBATT_AT[0] - 2); // after it walked up to it
});
