// custom (owner 2026-12-02, the daily dungeon's goals, walls and timer): DUNGEON_GOAL (0x9A0B) played against a scripted
// world server, on the desktop and as a phone. Webby enters Ivillis (world 245) by a REPLACE with the goal right behind it,
// as the World sends it; the elapsed time shows at the top centre and the goal list at the left, clear of the other HUD;
// wall 1's barrier stands ahead of him in the corridor and his walk stops at it. Then the kills count, the clear freezes
// the time and the walls go, and "not inside" hides it all. Pictures go to the folder in DUNGEON_SHOTS, when that is set.
// 2026-12-02 (owner, "add leave dungeon button", "show the navigation inside dungeon"): the goal list's Leave asks as the
// Dungeons window's does, and the Navigator draws the run's route with its dots, the goal monsters marked.
// 2026-12-06 (Dark Ivillis): the header names the World's dungeon and difficulty, and DUNGEON_BOSS says the boss in the chat
// and big in the middle of the screen for 3 s.
import fs from 'node:fs';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { NULL_ID, PacketType } from '@flyffweb/protocol';
import type { PartyBlock, Vec3 } from '@flyffweb/protocol';
import {
  createWorldScript, writeAddMonster, writeAddSelf, writeDungeonBoss, writeDungeonGoal, writeDungeonList, writeDungeonRun,
  writePartyMember, writeReplace,
} from '@flyffweb/testkit';
import type { DungeonEntryInput, DungeonGoalInput, WorldScript } from '@flyffweb/testkit';
import {
  ASSETS, MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, aibatt, enterFlaris, movesOf, playGateway, self, sentOf,
} from './worldHarness';

test.setTimeout(180_000);

const IVILLIS = 245;
const SHOTS = process.env.DUNGEON_SHOTS; // a folder: pictures are written only when it is set
const IVILLIS_ENTRY: DungeonEntryInput = {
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

const running: DungeonGoalInput = {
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
  const sentAt = Date.now();
  gateway.pushCache(script.later([
    writeReplace(NULL_ID, IVILLIS, IN_CORRIDOR), writeDungeonGoal(SELF_ID, running),
    writeAddSelf(SELF_ID, { ...self, pos: IN_CORRIDOR, angle: 90 }),
  ]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(IVILLIS));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });

  // the timer: top centre, 110 px down, ticking from the World's 205 seconds (and the seconds since they came: the
  // arrival takes its time on a busy machine)
  await expect(timer).toBeVisible();
  const t0 = (await timer.textContent())!;
  const clock = /^Elapsed time (\d\d):(\d\d):(\d\d)$/.exec(t0);
  expect(clock, t0).not.toBeNull();
  const shownSeconds = Number(clock![1]) * 3600 + Number(clock![2]) * 60 + Number(clock![3]);
  expect(shownSeconds).toBeGreaterThanOrEqual(205);
  expect(shownSeconds).toBeLessThanOrEqual(205 + Math.ceil((Date.now() - sentAt) / 1000));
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
  await expectClear(page, '.hud-dungeon-goals .dungeon-goal-leave'); // (the phone's stands beside the list)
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
  await expectClear(page, '.hud-dungeon-goals .dungeon-goal-leave'); // (the phone's stands beside the list)
  await shot(page, 'goal-party');

  // a kill counts: the list follows
  gateway.pushCache(script.later([writeDungeonGoal(SELF_ID, {
    ...running, elapsed: 330, lines: [{ monster: CRASHER, killed: 6, total: 6 }, ...running.lines.slice(1, 2), { monster: GUARDIAN, killed: 1, total: 1 }],
  })]));
  await expect(rows.nth(0)).toHaveText(/^✓ Kill Ivillis Crasher\s*6\/6$/);
  await expect(rows.nth(2)).toHaveClass(/\bdone\b/);
  await expect(timer).toHaveText(/^Elapsed time 00:05:3\d$/);

  // 2026-12-06: the World's dungeon and difficulty in the header; the boss appears: the chat line and the banner, 3 s
  gateway.pushCache(script.later([
    writeDungeonGoal(SELF_ID, { ...running, elapsed: 340, dungeon: 'Dark Ivillis', difficultyName: 'Hard' }),
    writeDungeonBoss(SELF_ID, GUARDIAN, 'Dark Ivillis Guardian'),
  ]));
  await expect(panel.locator('.dungeon-goal-header')).toHaveText('Dark Ivillis · Hard · Goal 1 of 3');
  const banner = page.locator('.hud-dungeon-boss');
  await expect(banner).toBeVisible();
  await expect(banner).toHaveText('Dark Ivillis Guardian has appeared!');
  await expect(page.locator('.hud-messages')).toContainText('Dark Ivillis Guardian has appeared!');
  const bannerBox = (await banner.boundingBox())!;
  expect(Math.abs(bannerBox.x + bannerBox.width / 2 - page.viewportSize()!.width / 2)).toBeLessThan(4);
  if (SHOTS !== undefined) {
    await page.evaluate(() => { const box = document.getElementById('overlay'); if (box !== null) box.style.visibility = 'hidden'; });
    await page.waitForTimeout(700);
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-boss-banner.png`) });
  }
  await expect(banner).toBeHidden({ timeout: 5_000 });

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
  await expectClear(page, '.hud-dungeon-goals .dungeon-goal-leave'); // (the phone's stands beside the list)
  await page.waitForTimeout(1_500);
  await expect(timer).toHaveText('Elapsed time 00:12:34'); // frozen
  await shot(page, 'goal-cleared');

  // out of the run: all of it goes, and the phone's quest tracker comes back
  gateway.pushCache(script.later([writeDungeonGoal(SELF_ID, null)]));
  await expect(timer).toBeHidden();
  await expect(panel).toBeHidden();
  await expect(page.locator('.world')).not.toHaveAttribute('data-has-dungeon-goals');
});

/** The Navigator's own picture (`navigator-<name>.png` in SHOTS). */
async function navigatorShot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.locator('.hud-navigator').screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-navigator-${name}.png`) });
}

test('the goal list\'s Leave asks as the window\'s does; the Navigator draws the route, its dots and the goal monsters', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await expect(page.locator('.hud-navigator')).toBeVisible();
  await expect(page.locator('.hud-navigator .navigator-dungeon-map')).toHaveCount(0);
  gateway.pushCache(script.later([writeDungeonList(SELF_ID, [IVILLIS_ENTRY], 0)]));

  // the run, as the World sends it (DUNGEON_RUN, the REPLACE, the goal), with a Crasher (3 of 6 killed: a goal), a
  // Poisoner (6 of 6: done) and a Guardian (0 of 1: a goal) in the corridor
  const near = (objectId: number, index: number, x: number, z: number) =>
    writeAddMonster(objectId, { ...aibatt, index, objectId, pos: groundOf('dusatemple', x, z) });
  gateway.pushCache(script.later([
    writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 0 }),
    writeReplace(NULL_ID, IVILLIS, IN_CORRIDOR), writeDungeonGoal(SELF_ID, running),
    writeAddSelf(SELF_ID, { ...self, pos: IN_CORRIDOR, angle: 90 }),
    near(90001, CRASHER, 1030, 610), near(90002, POISONER, 1036, 606), near(90003, GUARDIAN, 1024, 612),
  ]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(IVILLIS));
  await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible({ timeout: 60_000 });

  // the Navigator: the run's own map under the dots (V15 draws an instance dungeon's navigator with no dots at all)
  const navigator = page.locator('.hud-navigator');
  const map = navigator.locator('.navigator-dungeon-map');
  await expect(map).toHaveCount(1, { timeout: 30_000 });
  await expect(navigator).toHaveAttribute('data-dungeon', '');
  // the route is all the land a walker reaches from the corridor: hundreds of metres, 1 px a metre
  const size = await map.evaluate((e) => [(e as HTMLCanvasElement).width, (e as HTMLCanvasElement).height]);
  expect(size[0]).toBeGreaterThan(300);
  expect(size[1]).toBeGreaterThan(300);
  // the player stands on its floor: the picture's middle-of-the-Navigator pixel is the dark stone
  const under = await map.evaluate((e) => {
    const canvas = e as HTMLCanvasElement, box = canvas.parentElement!;
    const x = (box.clientWidth / 2 - parseFloat(canvas.style.left)) / parseFloat(canvas.style.width) * canvas.width;
    const y = (box.clientHeight / 2 - parseFloat(canvas.style.top)) / parseFloat(canvas.style.height) * canvas.height;
    return [...canvas.getContext('2d')!.getImageData(Math.floor(x), Math.floor(y), 1, 1).data];
  });
  expect(under).toEqual([0x2c, 0x25, 0x40, 255]);
  // the dots, the goal monsters marked; the done kind a plain red dot
  await expect(navigator.locator('[data-marker="90001"]')).toHaveAttribute('data-goal', '');
  await expect(navigator.locator('[data-marker="90003"]')).toHaveAttribute('data-goal', '');
  await expect(navigator.locator('[data-marker="90002"]')).toBeVisible();
  await expect(navigator.locator('[data-marker="90002"]')).not.toHaveAttribute('data-goal');
  await shot(page, 'map-route');
  await navigatorShot(page, 'route');

  // the Crashers done: no longer marked
  gateway.pushCache(script.later([writeDungeonGoal(SELF_ID, {
    ...running, elapsed: 300, lines: [{ monster: CRASHER, killed: 6, total: 6 }, ...running.lines.slice(1)],
  })]));
  await expect(navigator.locator('[data-marker="90001"]')).not.toHaveAttribute('data-goal');
  await expect(navigator.locator('[data-marker="90003"]')).toHaveAttribute('data-goal', '');

  // Leave under the goal list: the same question; No keeps the player in, Yes sends DUNGEON_LEAVE once
  const leave = page.locator('.hud-dungeon-goals .dungeon-goal-leave');
  await expect(leave).toBeVisible();
  await expectClear(page, '.hud-dungeon-goals');
  await expectClear(page, '.hud-dungeon-goals .dungeon-goal-leave'); // (the phone's stands beside the list)
  const box = page.locator('.hud-dungeon-leave');
  await leave.click();
  await expect(box).toBeVisible();
  await expect(box).toContainText("Leave the dungeon? You can't come back to this run.");
  await shot(page, 'leave-from-goals');
  await box.locator('[data-control="WIDC_NO"]').click();
  await expect(box).toBeHidden();
  expect(sentOf(gateway, PacketType.DUNGEON_LEAVE)).toHaveLength(0);
  await leave.click();
  await box.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_LEAVE).length).toBe(1);
  await expect(box).toBeHidden();

  // the World's answer: out of the run, to Flaris (SetLeavePos): no map, no goal list
  gateway.pushCache(script.later([
    writeDungeonRun(SELF_ID, { inside: false, worldId: 0, scrollsLeft: null, secondsToLeave: 0 }),
    writeDungeonGoal(SELF_ID, null), writeReplace(NULL_ID, MADRIGAL, SQUARE), writeAddSelf(SELF_ID, self),
  ]));
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(MADRIGAL), { timeout: 60_000 });
  await expect(page.locator('.hud-dungeon-goals')).toBeHidden();
  await expect(page.locator('.hud-navigator .navigator-dungeon-map')).toHaveCount(0);
  expect(sentOf(gateway, PacketType.DUNGEON_LEAVE)).toHaveLength(1);
});
