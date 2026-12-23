// custom (owner 2026-12-15, the dungeon grade): the end of a graded run against a scripted world server, on the desktop and as
// a phone: the letters over the game with the chests and the share icons, the pick, the two pictures (a party of four in its
// gear), Download, the copy for Facebook and X on a PC, and a phone's share menu. Webby is player 500. Pictures are written to
// the folder in DUNGEON_SHOTS, when that is set.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { NULL_ID, PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { AddedMover, DungeonGrade, DungeonGradeLetter } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddPlayer, writeAddSelf, writeDungeonChestOffer, writeDungeonChestPeek, writeDungeonChestResult, writeDungeonGrade, writeDungeonRun,
} from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { BASE, MADRIGAL, MAX_HUMAN_PARTS, MI_FEMALE, MI_MALE, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const IVILLIS = 245;
const SHOTS = process.env.DUNGEON_SHOTS;
const isPhone = (): boolean => test.info().project.use.hasTouch === true;

/** The party in made-up names: the body, the hair, the job, a suit (upper, hand, foot) and what the right hand holds. */
const PARTY = [
  { name: 'Kaizen', male: true, hairMesh: 2, headMesh: 2, hairColor: 0xff8a5a3c, job: 7, level: 120, suit: 22299, weapon: 22354 },
  { name: 'Lumi', male: false, hairMesh: 3, headMesh: 0, hairColor: 0xffe6b85c, job: 10, level: 118, suit: 22215, weapon: 22049 },
  { name: 'Ravyn', male: true, hairMesh: 4, headMesh: 1, hairColor: 0xffd8d4f0, job: 13, level: 120, suit: 22347, weapon: 323 },
  { name: 'Zeke', male: false, hairMesh: 3, headMesh: 0, hairColor: 0xffc0473c, job: 6, level: 117, suit: 22295, weapon: 22355 },
] as const;
const [KAIZEN] = PARTY;
/** The own character's gear by body part: a Blade holds a weapon in either hand. */
const OWN_GEAR: ReadonlyArray<[part: number, itemId: number]> = [
  [2, KAIZEN.suit], [4, KAIZEN.suit + 1], [5, KAIZEN.suit + 2], [9, KAIZEN.weapon], [10, KAIZEN.weapon],
];

function scriptOf(): WorldScript {
  const others = PARTY.slice(1).map((member, i) => {
    const x = SQUARE[0] - 3 + 3 * i, z = SQUARE[2] - 4;
    const mover: AddedMover = {
      ...BASE, index: member.male ? MI_MALE : MI_FEMALE, pos: [x, groundAt(x, z), z], angle: 180, objectId: 9300 + i, isPlayer: true,
      player: {
        ...SELF_PLAYER, self: false, name: member.name, playerId: 701 + i, sex: member.male ? 0 : 1, hairMesh: member.hairMesh,
        headMesh: member.headMesh, hairColor: member.hairColor, job: member.job, level: member.level, equipmentObjectIds: [],
        worn: [
          { part: 2, itemId: member.suit, flag: 0 }, { part: 4, itemId: member.suit + 1, flag: 0 },
          { part: 5, itemId: member.suit + 2, flag: 0 }, { part: 10, itemId: member.weapon, flag: 0 },
        ],
      },
    };
    return writeAddPlayer(mover.objectId, mover);
  });
  // it is dressed from its bag: object ids 101 and up, worn
  const bag = newVagrantOwn();
  bag.inventory = OWN_GEAR.map(([, itemId], i) => ({ objectId: 101 + i, itemId, count: 1 }));
  const equipmentObjectIds = Array.from({ length: MAX_HUMAN_PARTS }, (_, part) => {
    const i = OWN_GEAR.findIndex(([of]) => of === part);
    return i < 0 ? NULL_ID : 101 + i;
  });
  const { name, hairMesh, headMesh, hairColor, job, level } = KAIZEN;
  const own = { ...self, player: { ...SELF_PLAYER, name, hairMesh, headMesh, hairColor, job, level, own: bag, equipmentObjectIds } };
  return createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, own), others });
}

const gradeOf = (grade: DungeonGradeLetter, party: number, over: Partial<DungeonGrade> = {}): DungeonGrade => ({
  grade, seconds: 754, deaths: 0, worldId: IVILLIS, dungeon: 'Dark Ivillis', difficulty: 2, difficultyName: 'Hard',
  members: PARTY.slice(0, party).map(({ name, job, level }, i) => ({ playerId: i === 0 ? WEBBY : 700 + i, name, job, level })), ...over,
});

async function shot(page: Page, name: string): Promise<void> {
  if (SHOTS === undefined) return;
  await page.waitForTimeout(1200); // the letters have come in
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-${name}.png`) });
}

async function enter(page: Page): Promise<{ script: WorldScript; gateway: Gateway }> {
  const script = scriptOf();
  const gateway = await playGateway(page, script, { listed: { level: 120, equipment: OWN_GEAR.map(([, itemId]) => itemId) } });
  await enterFlaris(page);
  return { script, gateway };
}
const screen = (page: Page) => page.locator('.hud-dungeon-grade');
const icon = (page: Page, of: string) => page.locator(`.hud-dungeon-grade [data-share="${of}"]`);
const status = (page: Page) => page.locator('.hud-dungeon-grade-status');
/** Every part that takes a press, and the texts, whole on the screen. */
async function expectWhole(page: Page): Promise<void> {
  const view = page.viewportSize()!;
  const parts = await page.locator('.hud-dungeon-grade :is(button, .hud-dungeon-grade-title, .hud-dungeon-grade-info, .hud-dungeon-grade-reward, .hud-dungeon-grade-status)').all();
  for (const part of parts) {
    const box = await part.boundingBox();
    if (box === null) continue;
    expect(box.x).toBeGreaterThanOrEqual(-0.5);
    expect(box.y).toBeGreaterThanOrEqual(-0.5);
    expect(box.x + box.width).toBeLessThanOrEqual(view.width + 0.5);
    expect(box.y + box.height).toBeLessThanOrEqual(view.height + 0.5);
  }
}

test('the grade comes up with the chests; the pick, the reward, and it stays until the X', async ({ page }) => {
  const { script, gateway } = await enter(page);
  gateway.pushCache(script.later([
    writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 90 }),
    writeDungeonGrade(SELF_ID, gradeOf('SSS', 4)), writeDungeonChestOffer(SELF_ID, 15),
  ]));
  await expect(screen(page)).toBeVisible();
  await expect(page.locator('.hud-dungeon-chest')).toBeHidden(); // the window of before
  await expect(page.locator('.hud-dungeon-grade-info span')).toHaveText(['Dark Ivillis, Hard', 'Time 12:34', 'Deaths 0']);
  await expect(page.locator('.hud-dungeon-grade-letter')).toHaveCount(3);
  await expect(page.locator('.hud-dungeon-grade-seconds')).toContainText('Choose a chest:');
  const chests = page.locator('.hud-dungeon-grade [data-chest]');
  await expect(chests).toHaveCount(4);
  await expectWhole(page);
  await shot(page, 'grade-sss');
  if (isPhone()) await expect(page.locator('.hud-jump')).toHaveCSS('visibility', 'hidden'); // under the icons
  await chests.nth(2).click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).length).toBe(1);
  expect(sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).map(({ body }) => decodeWorldPacket(new Uint8Array(body)))[0])
    .toMatchObject({ type: 'dungeonChestPick', slot: 2 });
  gateway.pushCache(script.later([writeDungeonChestResult(SELF_ID, {
    picked: 2, kinds: ['bronze', 'silver', 'gold', 'platinum'], itemId: 20283, count: 1, mailed: false,
    peek: [{ itemId: 22354, count: 1, upgrade: 5 }, { itemId: 20283, count: 3, upgrade: 0 }, { itemId: 20283, count: 1, upgrade: 0 }, { itemId: 22049, count: 1, upgrade: 7 }],
  })]));
  await expect(page.locator('.hud-dungeon-grade-reward')).toContainText('You got');
  await expectWhole(page);
  await shot(page, 'grade-opened');
  await page.waitForTimeout(8500); // the chest window closed itself by now
  await expect(screen(page)).toBeVisible();
  await page.locator('.hud-dungeon-grade-close').click();
  await expect(screen(page)).toBeHidden();
  await expect(page.locator('.hud-dungeon-chest')).toBeHidden();
  if (isPhone()) await expect(page.locator('.hud-jump')).toHaveCSS('visibility', 'visible');
});

test('closed before the pick, the chests go on in their window', async ({ page }) => {
  const { script, gateway } = await enter(page);
  gateway.pushCache(script.later([writeDungeonGrade(SELF_ID, gradeOf('A', 1, { deaths: 1 })), writeDungeonChestOffer(SELF_ID, 15)]));
  await expect(screen(page)).toBeVisible();
  await expect(page.locator('.hud-dungeon-grade [data-picture]').first()).toBeHidden(); // alone: one picture only
  await shot(page, 'grade-a');
  await page.locator('.hud-dungeon-grade-close').click();
  await expect(screen(page)).toBeHidden();
  await expect(page.locator('.hud-dungeon-chest')).toBeVisible();
  await page.locator('.hud-dungeon-chest [data-chest="1"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).length).toBe(1);
});

test('the Leave question is over the chests, before the pick and after it', async ({ page }) => {
  const { script, gateway } = await enter(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Events', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Dungeons', exact: true }).click();
  gateway.pushCache(script.later([writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 90 })]));
  const leave = page.locator('.hud-dungeons [data-control="WIDC_LEAVE"]');
  await expect(leave).toBeVisible();
  await leave.click();
  const box = page.locator('.hud-dungeon-leave');
  await expect(box).toBeVisible();
  gateway.pushCache(script.later([writeDungeonGrade(SELF_ID, gradeOf('SS', 4)), writeDungeonChestOffer(SELF_ID, 15)]));
  await expect(screen(page)).toBeVisible();
  await shot(page, 'grade-leave');
  await box.locator('[data-control="WIDC_NO"]').click(); // a chest over it would take the press
  await expect(box).toBeHidden();
  expect(sentOf(gateway, PacketType.DUNGEON_CHEST_PICK)).toHaveLength(0);
  await page.locator('.hud-dungeon-grade [data-chest="0"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).length).toBe(1);
  gateway.pushCache(script.later([writeDungeonChestResult(SELF_ID, {
    picked: 0, kinds: ['gold', 'silver', 'bronze', 'platinum'], itemId: 20283, count: 1, mailed: false,
    peek: [{ itemId: 20283, count: 1, upgrade: 0 }, { itemId: 20283, count: 3, upgrade: 0 }, { itemId: 20283, count: 1, upgrade: 0 }, { itemId: 22049, count: 1, upgrade: 7 }],
  })]));
  await expect(page.locator('.hud-dungeon-grade-reward')).toContainText('You got');
  if (isPhone()) return; // the Dungeons window is under the screen there: the X first
  await leave.click();
  await expect(box).toBeVisible();
  await shot(page, 'grade-leave-after');
  await box.locator('[data-control="WIDC_YES"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_LEAVE).length).toBe(1);
});

test('Download saves the party photo, then Just me', async ({ page }) => {
  const { script, gateway } = await enter(page);
  const save = async (name: string): Promise<void> => {
    const waiting = page.waitForEvent('download');
    await icon(page, 'download').click();
    const download = await waiting;
    expect(download.suggestedFilename()).toBe('oldskool-dark-ivillis-sss.png');
    const file = await download.path();
    const png = fs.readFileSync(file);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1080, 1350]);
    expect(png.length).toBeGreaterThan(400_000);
    if (SHOTS !== undefined) { fs.mkdirSync(SHOTS, { recursive: true }); fs.copyFileSync(file, path.join(SHOTS, `${isPhone() ? 'phone' : 'desktop'}-${name}.png`)); }
    await expect(status(page)).toHaveText('Picture saved.');
  };
  gateway.pushCache(script.later([writeDungeonGrade(SELF_ID, gradeOf('SSS', 4))]));
  await expect(screen(page)).toBeVisible();
  await save('picture-party');
  await page.locator('.hud-dungeon-grade [data-picture="solo"]').click();
  await save('picture-solo');
});

test('Facebook: copied and opened on a PC; the share menu on a phone', async ({ page, context }) => {
  // a phone with a share menu: the files it is given are kept
  if (isPhone()) {
    await page.addInitScript(() => {
      const shared: Array<{ name: string; size: number; text: string | null }> = [];
      Object.assign(window, { shared });
      navigator.canShare = () => true;
      navigator.share = async (data) => { shared.push({ name: data!.files![0]!.name, size: data!.files![0]!.size, text: data!.text ?? null }); };
    });
  } else {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await context.route(/facebook\.com|x\.com/, (route) => route.fulfill({ body: 'the site', contentType: 'text/html' }));
  }
  const { script, gateway } = await enter(page);
  gateway.pushCache(script.later([writeDungeonGrade(SELF_ID, gradeOf('S', 1))]));
  await expect(screen(page)).toBeVisible();
  if (isPhone()) {
    for (const of of ['facebook', 'x']) await icon(page, of).click().then(() => expect(status(page)).toHaveText(''));
    const shared = await page.evaluate(() => (window as unknown as { shared: Array<{ name: string; size: number; text: string | null }> }).shared);
    expect(shared.map(({ name, text }) => [name, text])).toEqual([
      ['oldskool-dark-ivillis-s.png', null], ['oldskool-dark-ivillis-s.png', 'S on Dark Ivillis (Hard) in 12:34. osflyff.online'],
    ]);
    return;
  }
  for (const [of, url] of [['facebook', 'https://www.facebook.com/'], ['x', 'https://x.com/intent/post?text=S%20on%20Dark%20Ivillis%20(Hard)%20in%2012%3A34.%20osflyff.online']] as const) {
    const tab = context.waitForEvent('page');
    await icon(page, of).click();
    const opened = await tab;
    expect(opened.url()).toBe(url);
    await opened.close();
    await expect(status(page)).toHaveText(/^Picture copied\. Press (Ctrl|Cmd)\+V in your post\.$/);
  }
  const types = await page.evaluate(async () => (await navigator.clipboard.read()).flatMap((item) => item.types));
  expect(types).toEqual(['image/png']);
});

test("a VIP looks into a chest before the pick; the window keeps it when the screen is closed", async ({ page }) => {
  const { script, gateway } = await enter(page);
  gateway.pushCache(script.later([
    writeDungeonRun(SELF_ID, { inside: true, worldId: IVILLIS, scrollsLeft: 3, secondsToLeave: 90 }),
    writeDungeonGrade(SELF_ID, gradeOf("SSS", 4)), writeDungeonChestOffer(SELF_ID, 15), writeDungeonChestPeek(SELF_ID, { left: 2, chests: [] }),
  ]));
  const eyes = page.locator(".hud-dungeon-grade [data-peek]");
  await expect(eyes).toHaveCount(4);
  await expectWhole(page);
  await shot(page, "grade-peek");
  await eyes.nth(1).click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PEEK).length).toBe(1);
  expect(sentOf(gateway, PacketType.DUNGEON_CHEST_PICK)).toHaveLength(0);
  gateway.pushCache(script.later([writeDungeonChestPeek(SELF_ID, { left: 1, chests: [{ slot: 1, kind: "gold" }] })]));
  await expect(page.locator(".hud-dungeon-grade [data-chest=\"1\"]")).toHaveAttribute("data-kind", "gold");
  await expect(eyes).toHaveCount(3);
  await expect(page.locator(".hud-dungeon-grade [data-chest-word=\"1\"]")).toHaveText("Gold");
  await expectWhole(page);
  await shot(page, "grade-peeked");
  await page.locator(".hud-dungeon-grade-close").click();
  const window = page.locator(".hud-dungeon-chest");
  await expect(window).toBeVisible();
  await expect(window.locator("[data-peek]")).toHaveCount(3);
  await expect(window.locator("[data-chest=\"1\"]")).toHaveAttribute("data-kind", "gold");
  await shot(page, "window-peeked");
  await window.locator("[data-chest=\"1\"]").click();
  await expect.poll(() => sentOf(gateway, PacketType.DUNGEON_CHEST_PICK).length).toBe(1);
  await expect(window.locator("[data-peek]")).toHaveCount(0);
});
