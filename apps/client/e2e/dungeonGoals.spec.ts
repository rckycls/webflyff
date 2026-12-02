// custom (owner 2026-12-02, the daily dungeon's goals, walls and timer): DUNGEON_GOAL (0x9A0B) played against a scripted
// world server, on the desktop and as a phone. Webby enters Ivillis (world 245) by a REPLACE with the goal right behind it,
// as the World sends it; the elapsed time shows at the top centre and the goal list at the left, clear of the other HUD;
// wall 1's barrier stands ahead of him in the corridor and his walk stops at it. Then the kills count, the clear freezes
// the time and the walls go, and "not inside" hides it all. Pictures go to the folder in DUNGEON_SHOTS, when that is set.
import fs from 'node:fs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { NULL_ID } from '@flyffweb/protocol';
import type { DungeonEntry, DungeonGoal, PartyBlock, Vec3 } from '@flyffweb/protocol';
import {
  createWorldScript, writeAddSelf, writeDungeonGoal, writeDungeonList, writePartyMember, writeReplace,
} from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { ASSETS, MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, enterFlaris, movesOf, playGateway, self } from './worldHarness';

test.setTimeout(180_000);

const IVILLIS = 245;
const SHOTS = process.env.DUNGEON_SHOTS; // a folder: pictures are written only when it is set
const IVILLIS_ENTRY: DungeonEntry = {
  worldId: IVILLIS, name: 'Ivillis', kind: 'daily', minLevel: 15, maxLevel: 120, minPlayers: 1, maxPlayers: 4, clearsPerReset: 1,
  myClears: 0, secondsToReset: 3600,
};
/** MI_IBLCRASHER, MI_IBLPOISONER and MI_IBLGUARDIAN (the game data's movers 855, 856, 861). */
const CRASHER = 855;
const POISONER = 856;
const GUARDIAN = 861;
/** Wall 1: across the entrance corridor (z 604-616), east of the stem. */
const WALL_1: [number, number, number, number] = [1052, 592, 1052, 624];
const WALL_X = 1052;

const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
/** The land's height at (x, z) in the converted world `folder` (as arenaTower.spec.ts reads it). */
function groundOf(folder: string, x: number, z: number): Vec3 {
  const manifest: WorldManifest = JSON.parse(readFileSync(path.join(ASSETS, index.files[`worlds/${folder}/manifest.json`]!), 'utf8'));
  const side = manifest.mapSize * manifest.mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  const tile = decodeTileBin(new Uint8Array(readFileSync(file)), file);
  return [x, sampleHeight(tile, x - tx * side, z - tz * side, manifest.mpu), z];
}

/** In the corridor, 10 m west of wall 1, facing east (angle 90: D3D +x) toward it. */
const IN_CORRIDOR = groundOf('dusatemple', 1042, 610);

const running: DungeonGoal = {
  worldId: IVILLIS, elapsed: 205, running: true, goal: 1, goals: 3, title: 'Clear the entrance hall',
  lines: [{ monster: CRASHER, killed: 3, total: 6 }, { monster: POISONER, killed: 6, total: 6 }, { monster: GUARDIAN, killed: 0, total: 1 }],
  walls: [WALL_1, [992, 697, 1013, 697]],
};

const scriptOf = (): WorldScript => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [],
});
const isPhone = (): boolean => test.info().project.use.hasTouch === true;
/** Webby (player 500) and three more: the quick view 60 + 34 x 4 px tall under the status window. */
const party: PartyBlock = {
  partyId: 1, kind: 0, level: 1, exp: 0, point: 0, expMode: 0, itemMode: 0, duelPartyId: 0, modeTime: [0, 0, 0, 0, 0], name: '',
  members: [500, 70002, 70003, 70004].map((playerId) => ({ playerId, removed: false })),
};

/** The page as a player sees it (the test build's measurements box hidden, as a players' build has it), into SHOTS. */
async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  await page.evaluate(() => { const box = document.getElementById('overlay'); if (box !== null) box.style.visibility = 'hidden'; });
  await page.waitForTimeout(800);
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-${name}.png`) });
}

type Box = { x: number; y: number; width: number; height: number };
const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

/**
 * The HUD's other shown parts the goal list (or the timer) would cover: every visible child of the HUD layer with a box,
 * but for the goal HUD itself and what spans the whole screen (layers, the drop overlay).
 */
async function hudBoxes(page: Page): Promise<Array<Box & { name: string }>> {
  return page.evaluate(() => {
    const hud = document.querySelector('.hud-dungeon-goals')!.parentElement!;
    const out: Array<{ name: string; x: number; y: number; width: number; height: number }> = [];
    for (const child of hud.children) {
      const e = child as HTMLElement;
      if (e.classList.contains('hud-dungeon-goals') || e.classList.contains('hud-dungeon-timer')) continue;
      const style = getComputedStyle(e);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) continue;
      if (r.width >= innerWidth - 1 && r.height >= innerHeight - 1) continue;
      // what holds nothing drawn (an empty container) is not in the way
      if (e.childElementCount === 0 && (e.textContent ?? '').trim() === '' && style.backgroundImage === 'none'
        && (style.backgroundColor === 'rgba(0, 0, 0, 0)' || style.backgroundColor === 'transparent')) continue;
      out.push({ name: e.className || e.tagName, x: r.x, y: r.y, width: r.width, height: r.height });
    }
    return out;
  });
}

/** The part `selector` draws whole on the screen and clear of the HUD's other parts; `text`: its text's box (the timer spans the width). */
async function expectClear(page: Page, selector: string, text = false): Promise<void> {
  const box: Box = text
    ? await page.locator(selector).evaluate((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const r = range.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })
    : (await page.locator(selector).boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(-0.5);
  expect(box.y).toBeGreaterThanOrEqual(-0.5);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
  const hits = (await hudBoxes(page)).filter((other) => overlaps(box, other)).map((other) => other.name);
  expect(hits, `${selector} covers`).toEqual([]);
}

test('the run: the timer, the goal list and a barrier over the REPLACE; the walls stop the walk; the clear; the end', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const timer = page.locator('.hud-dungeon-timer');
  const panel = page.locator('.hud-dungeon-goals');
  await expect(timer).toBeHidden();
  await expect(panel).toBeHidden();
  // the dungeon list's names (the World answers DUNGEON_LIST with it), kept for the next world's HUD
  gateway.pushCache(script.later([writeDungeonList(SELF_ID, [IVILLIS_ENTRY], 0)]));

  // the World's REPLACE into the run, the goal right after it, before the arrival
  gateway.pushCache(script.later([
    writeReplace(NULL_ID, IVILLIS, IN_CORRIDOR), writeDungeonGoal(SELF_ID, running),
    writeAddSelf(SELF_ID, { ...self, pos: IN_CORRIDOR, angle: 90 }),
  ]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(IVILLIS));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });

  // the timer: top centre, 110 px down, ticking from the World's 205 seconds
  await expect(timer).toBeVisible();
  await expect(timer).toHaveText(/^Elapsed time 00:03:2[5-9]$/);
  const t0 = (await timer.textContent())!;
  await expect.poll(() => timer.textContent(), { timeout: 5_000 }).not.toBe(t0);
  const timerBox = (await timer.boundingBox())!;
  expect(timerBox.y).toBeGreaterThanOrEqual(105);
  // (its text in the middle of the screen)
  const textMiddle = await timer.evaluate((e) => {
    const range = document.createRange();
    range.selectNodeContents(e);
    const r = range.getBoundingClientRect();
    return r.x + r.width / 2;
  });
  expect(Math.abs(textMiddle - page.viewportSize()!.width / 2)).toBeLessThan(3);

  // the goal list at the left
  await expect(panel).toBeVisible();
  await expect(panel.locator('.dungeon-goal-header')).toHaveText('Ivillis · Goal 1 of 3');
  await expect(panel.locator('.dungeon-goal-title')).toHaveText('Clear the entrance hall');
  const rows = panel.locator('.dungeon-goal-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveText(/^Kill Ivillis Crasher\s*3\/6$/);
  await expect(rows.nth(1)).toHaveText(/^✓ Kill Ivillis Poisoner\s*6\/6$/);
  await expect(rows.nth(1)).toHaveClass(/\bdone\b/);
  await expect(rows.nth(2)).toHaveText(/^Kill Ivillis Guardian\s*0\/1$/);
  await expect(rows.nth(0)).not.toHaveClass(/\bdone\b/);
  expect(await rows.nth(1).evaluate((e) => getComputedStyle(e).color)).toBe('rgb(96, 255, 96)');
  const panelBox = (await panel.boundingBox())!;
  expect(panelBox.x).toBeLessThan(page.viewportSize()!.width / 4);
  await expectClear(page, '.hud-dungeon-goals');
  await expectClear(page, '.hud-dungeon-timer', true);
  if (isPhone()) await expect(page.locator('.hud-quest-tracker')).toBeHidden();

  // the walls' barriers: both drawn once their land is in
  await expect(page.locator('.world')).toHaveAttribute('data-dungeon-barriers', '2', ON_FRAMES);
  await shot(page, 'goal-running');

  // the walk east stops at wall 1's band (1.5 short of it), as at land Neuz may not walk
  if (!isPhone()) {
    await page.keyboard.down('KeyW');
    await expect.poll(() => movesOf(gateway).length, ON_FRAMES).toBeGreaterThan(0);
    await page.waitForTimeout(4_000);
    await page.keyboard.up('KeyW');
    const before = movesOf(gateway).length;
    await expect.poll(() => movesOf(gateway).length).toBeGreaterThan(before);
    const last = movesOf(gateway).at(-1)!.body;
    const x = last.readFloatLE(8);
    expect(x).toBeGreaterThan(IN_CORRIDOR[0] + 5); // it walked
    expect(x).toBeLessThan(WALL_X - 1.5);
    await shot(page, 'goal-at-wall');
  }

  // a party of four: its quick view opens under the status window, and the list moves down under it
  gateway.pushCache(script.later([writePartyMember(SELF_ID, 70002, 'Webby', 'Lead', party)]));
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Community', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Party', exact: true }).click();
  const quick = page.locator('.hud-party-quick-window');
  await expect(quick).toBeVisible();
  await expect(page.locator('.hud-party-quick-row:not([hidden])')).toHaveCount(4);
  await page.locator('.hud-party .hud-window-close').click();
  await expect(page.locator('.hud-party')).toBeHidden();
  await expect.poll(async () => (await panel.boundingBox())!.y).toBeGreaterThanOrEqual((await quick.boundingBox())!.y + (await quick.boundingBox())!.height);
  await expectClear(page, '.hud-dungeon-goals');
  await shot(page, 'goal-party');

  // a kill counts: the list follows
  gateway.pushCache(script.later([writeDungeonGoal(SELF_ID, {
    ...running, elapsed: 330, lines: [{ monster: CRASHER, killed: 6, total: 6 }, ...running.lines.slice(1, 2), { monster: GUARDIAN, killed: 1, total: 1 }],
  })]));
  await expect(rows.nth(0)).toHaveText(/^✓ Kill Ivillis Crasher\s*6\/6$/);
  await expect(rows.nth(2)).toHaveClass(/\bdone\b/);
  await expect(timer).toHaveText(/^Elapsed time 00:05:3\d$/);

  // the clear: the title and the frozen time, no rows; no wall any more
  gateway.pushCache(script.later([writeDungeonGoal(SELF_ID, {
    ...running, elapsed: 754, running: false, goal: 0, title: 'Dungeon cleared', lines: [], walls: [],
  })]));
  await expect(panel.locator('.dungeon-goal-cleared')).toHaveText('Clear time 00:12:34');
  await expect(panel.locator('.dungeon-goal-header')).toHaveText('Ivillis');
  await expect(panel.locator('.dungeon-goal-title')).toHaveText('Dungeon cleared');
  await expect(rows).toHaveCount(0);
  await expect(timer).toHaveText('Elapsed time 00:12:34');
  await expect(page.locator('.world')).toHaveAttribute('data-dungeon-barriers', '0');
  await expectClear(page, '.hud-dungeon-goals');
  await page.waitForTimeout(1_500);
  await expect(timer).toHaveText('Elapsed time 00:12:34'); // frozen
  await shot(page, 'goal-cleared');

  // out of the run: all of it goes, and the phone's quest tracker comes back
  gateway.pushCache(script.later([writeDungeonGoal(SELF_ID, null)]));
  await expect(timer).toBeHidden();
  await expect(panel).toBeHidden();
  await expect(page.locator('.world')).not.toHaveAttribute('data-has-dungeon-goals');
});
