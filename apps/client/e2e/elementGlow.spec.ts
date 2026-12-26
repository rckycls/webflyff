// custom (owner 2026-12-26, element glow revamp, docs/superpowers/specs/2026-12-26-element-glow-revamp-design.md): a held
// weapon with an element glows from element level 1, whatever its upgrade (render/elementGlow.ts), against the pretend
// servers; with Others' Items off (Option > Video) it shows nothing, as the old glow.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddPlayer, writeAddSelf } from '@flyffweb/testkit';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MI_FEMALE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, playGateway, self,
} from './worldHarness';

test.setTimeout(150_000);

const LEAD_ID = 9300;
const LEAD_AT: Vec3 = [6967, groundAt(6967, 3323), 3323];
/** II_WEA_SWO_WOODEN on PARTS_RWEAPON, +0 with fire at level 2: the old glow showed nothing below +6 and element level 4. */
const SWORD = 21;
const FIRE_2 = (1 << 16) | (2 << 24);
const lead: AddedMover = {
  ...BASE, index: MI_FEMALE, pos: LEAD_AT, angle: 180, objectId: LEAD_ID, isPlayer: true,
  player: {
    ...SELF_PLAYER, self: false, name: 'Lead', sex: 1, playerId: 70002, level: 75, job: 16, equipmentObjectIds: [],
    worn: [...FEMALE_VAGRANT, { part: 10, itemId: SWORD, flag: 0, option: FIRE_2 }],
  },
};

const tagOf = async (page: Page, objectId: number): Promise<string | null> =>
  (await page.evaluate(() => window.__client!.tags())).find((t) => t.objectId === objectId)?.text ?? null;
const display = (page: Page) => page.evaluate(() => window.__client!.display!()!);

async function enter(page: Page, options: Record<string, unknown>): Promise<void> {
  await page.addInitScript((kept) => {
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1, ...kept }));
  }, options);
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddPlayer(LEAD_ID, lead)],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(() => tagOf(page, LEAD_ID), ON_FRAMES).toBe('Lead');
}

test('a +0 sword with fire at level 2 glows in another player\'s hand', async ({ page }) => {
  await enter(page, {});
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBeGreaterThan(0);
  await page.waitForTimeout(1500); // the flames of a second and a half, for the picture
  await page.screenshot({ path: test.info().outputPath('element-glow.png') });
});

test('Others\' Items off: the same sword shows no glow', async ({ page }) => {
  await enter(page, { othersItemGlow: false });
  await page.waitForTimeout(2000); // several rules steps after the player is drawn
  expect((await display(page)).glows).toBe(0);
});

test('owner 2026-12-26: a fire sword under a weapon skin with no glow of its own glows on the skin', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1 }));
  });
  /** Weapon Fashion: Black Sword (20766) in the main fashion place (17) over the fire sword. */
  const skinned: AddedMover = {
    ...lead, player: { ...lead.player!, worn: [...lead.player!.worn, { part: 17, itemId: 20766, flag: 0 }] },
  };
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddPlayer(LEAD_ID, skinned)],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBe(1);
});

test('a yoyo with an element glows in both hands', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1 }));
  });
  /** II_WEA_YOY_ANGEL (22056), two-handed, +0 with wind at level 4. */
  const juggler: AddedMover = {
    ...lead, player: { ...lead.player!, worn: [...FEMALE_VAGRANT, { part: 10, itemId: 22056, flag: 0, option: (4 << 16) | (4 << 24) }] },
  };
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: [writeAddPlayer(LEAD_ID, juggler)],
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBe(2);
});

// the owner's picture (2026-12-26): five players in a row, each a +10 sword with one element at level 10, from close.
// Run with GLOW_PICTURE=1; it checks nothing the tests above do not.
test('picture: the five elements side by side', async ({ page }) => {
  test.skip(process.env.GLOW_PICTURE !== '1', 'a picture for the owner, not a check');
  await page.addInitScript(() => {
    localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1 }));
  });
  const ROW_X = [2.1, 1.4, 0.7, -0.7, -1.4]; // Webby stands between the third and the fourth
  const row = [1, 2, 3, 4, 5].map((element, i): AddedMover => ({
    ...lead, objectId: LEAD_ID + element, pos: [6968 + ROW_X[i]!, groundAt(6968 + ROW_X[i]!, 3325.8), 3325.8], angle: 180,
    player: {
      ...lead.player!, name: ['Fire', 'Water', 'Electricity', 'Wind', 'Earth'][i]!, playerId: 70010 + element,
      worn: [
        ...FEMALE_VAGRANT, { part: 10, itemId: Number(process.env.GLOW_ITEM ?? SWORD), flag: 0, option: 10 | (element << 16) | (10 << 24) },
        ...(process.env.GLOW_SKIN === undefined ? [] : [{ part: 17, itemId: Number(process.env.GLOW_SKIN), flag: 0 }]), // a skin over each
      ],
    },
  }));
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn(), equipmentObjectIds: Array(31).fill(NULL_ID) } }),
    others: row.map((mover) => writeAddPlayer(mover.objectId, mover)),
  });
  await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(async () => (await display(page)).glows, ON_FRAMES).toBe(5);
  await page.mouse.move(640, 470);
  for (let i = 0; i < 12 && (await display(page)).zoom > 2.6; i++) { await page.mouse.wheel(0, 100); await page.waitForTimeout(80); } // closer
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: test.info().outputPath('five-elements.png'), clip: { x: 560, y: 420, width: 800, height: 360 } });
});
