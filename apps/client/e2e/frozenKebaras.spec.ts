// custom (owner 2026-12-15): Frozen Kebaras (WI_DUNGEON_RUN_FROZEN, 247): the snowy land loads, its six monsters stand
// in their frost models, Iced Bang's fourth swing draws the ring and shakes the camera, a raised pet from a chest lies
// there with its name and can be picked up, and the four iced chests stand and open. Needs the frost files in
// dist/assets; every test here is skipped without them.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page, TestInfo } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import { ArWriter, PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddCtrl, writeAddMonster, writeAddSelf, writeCommonPlace, writeDelObj, writeMeleeAttack } from '@flyffweb/testkit';
import type { ScriptMessage, WorldScript } from '@flyffweb/testkit';
import { FROZEN_FOLDER, FROZEN_MOVERS, FROZEN_WORLD, ICED_BANG, STOMP } from '../src/world/dungeon/frozenKebarasData';
import { ActMsg } from '../src/world/sim/constants';
import { ASSETS, ON_FRAMES, SELF_ID, aibatt, enterFlaris, playGateway, self, sentOf, tapMover } from './worldHarness';

test.setTimeout(180_000);

const indexFile = path.join(ASSETS, 'index.json');
const index = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) as AssetIndex : null;
const file = index?.files[`worlds/${FROZEN_FOLDER}/manifest.json`];
test.skip(file === undefined, 'Frozen Kebaras is not converted');
const manifest = file === undefined ? null : JSON.parse(readFileSync(path.join(ASSETS, file), 'utf8')) as WorldManifest;

function groundOf(x: number, z: number): Vec3 {
  const { mapSize, mpu, tiles } = manifest!;
  const side = mapSize * mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const tile = path.join(ASSETS, tiles[`${tx}_${tz}`]!);
  return [x, sampleHeight(decodeTileBin(new Uint8Array(readFileSync(tile)), tile), x - tx * side, z - tz * side, mpu), z];
}

/** The angles of a body: 0 looks to -z (south), 90 to +x (east), 180 to +z (north). */
const SOUTH = 0, EAST = 90, WEST = 270;
/** Their sizes, by mover index (mdlDyna.inc, which the World sends with each). */
const SCALES: Readonly<Record<number, number>> = { 1190: 1.25, 1191: 2.4, 1192: 1.2, 1193: 2.4, 1194: 1.2, 1195: 3.4 };
const monsterAt = (moverIndex: number, objectId: number, x: number, z: number, angle: number): AddedMover => ({
  ...aibatt, index: moverIndex, objectId, angle, scale: SCALES[moverIndex]!, pos: groundOf(x, z),
  hitPoint: FROZEN_MOVERS.find((m) => m.index === moverIndex)!.hp,
});

/** Webby in the dungeon at x, z, looking `angle`'s way, with `monsters`. */
function dungeon(x: number, z: number, angle: number, monsters: readonly AddedMover[]): WorldScript {
  const at = groundOf(x, z);
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: FROZEN_WORLD, pos: at, self: writeAddSelf(SELF_ID, { ...self, pos: at, angle }),
    others: monsters.map((m) => writeAddMonster(m.objectId, m)),
  });
}

async function enter(page: Page, script: WorldScript) {
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(FROZEN_WORLD));
  return gateway;
}
/** A picture without the dev server's numbers. */
async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  await page.addStyleTag({ content: '#overlay { display: none !important; }' });
  await page.screenshot({ path: info.outputPath(`${name}.png`) });
}
const noErrors = async (page: Page): Promise<void> =>
  expect(await page.evaluate(() => window.__client!.stats().errors)).toEqual([]);
const screenOf = (page: Page, objectId: number) => page.evaluate((id) => window.__client!.screenOf(id), objectId);

test('the entrance: the snowy land, with a Frost Yetti on it', async ({ page }, info) => {
  await enter(page, dungeon(150, 150, EAST, [monsterAt(1190, 9301, 158, 147, WEST)])); // the place the script brings a party to
  await expect.poll(() => screenOf(page, 9301), ON_FRAMES).not.toBeNull();
  await page.waitForTimeout(4000);
  await shot(page, info, 'entrance');
  await noErrors(page);
});

test('the six monsters in their frost models', async ({ page }, info) => {
  // the wide clearing of the Giant Yetti, past its lamp post
  await enter(page, dungeon(460, 186, EAST, [
    monsterAt(1190, 9301, 469, 190, WEST), monsterAt(1191, 9302, 469, 186, WEST), monsterAt(1192, 9303, 469, 182, WEST),
    monsterAt(1193, 9304, 477, 194, WEST), monsterAt(1194, 9305, 477, 178, WEST), monsterAt(ICED_BANG, 9306, 488, 186, WEST),
  ]));
  const heightOf = (objectId: number) => page.evaluate((id) => window.__client!.drawnHeight!(id), objectId);
  for (let i = 0; i < 6; i++) await expect.poll(() => heightOf(9301 + i), ON_FRAMES).not.toBeNull();
  const [yetti, giantYetti, mammoth, giantMammoth, ghostKing, icedBang] =
    await Promise.all([1, 2, 3, 4, 5, 6].map(async (i) => (await heightOf(9300 + i))!)) as [number, number, number, number, number, number];
  expect(giantYetti).toBeGreaterThan(yetti * 1.4);
  expect(giantMammoth).toBeGreaterThan(mammoth * 1.4);
  // 2026-12-16: Iced Bang is 3.4 (was 4.0) and the Giants 2.4, so it only has to stay clearly above the Ghost King (1.2) and
  // not shrink below the Giants; its base model is a different height, so no ratio to them is asserted
  expect(icedBang).toBeGreaterThan(ghostKing * 1.2);
  expect(icedBang).toBeGreaterThan(Math.min(giantYetti, giantMammoth));
  await page.waitForTimeout(3000);
  await shot(page, info, 'monsters');
  await noErrors(page);
});

test("Iced Bang's fourth swing: the ring at its feet, and the camera shakes and stands still again", async ({ page }, info) => {
  const BOSS = 9306;
  const script = dungeon(404, 612, SOUTH, [monsterAt(ICED_BANG, BOSS, 404, 584, 180)]);
  const gateway = await enter(page, script);
  await expect.poll(() => screenOf(page, BOSS), ON_FRAMES).not.toBeNull();
  await page.waitForTimeout(3000);
  await page.evaluate(() => window.__client!.pause());
  const rings = () => page.evaluate((xi) => window.__client!.played().effects.filter((e) => e.xi === xi).length, STOMP.xi);
  /** How far the standing player moves on the drawing over `steps` rules steps: 0 while the camera is still. */
  const shake = (steps: number): Promise<number> => page.evaluate(async ([id, count]) => {
    const seen: number[] = [];
    for (let i = 0; i < count; i++) {
      await window.__client!.step(1);
      seen.push(window.__client!.screenOf(id)![0]);
    }
    return Math.max(...seen) - Math.min(...seen);
  }, [SELF_ID, steps] as const);
  expect(await shake(5)).toBeLessThan(0.0005);

  gateway.pushCache(script.later([writeMeleeAttack(BOSS, ActMsg.ATK4, SELF_ID, 0, 0x00010000)]));
  for (let i = 0; i < 300 && await rings() === 0; i++) await page.evaluate(() => window.__client!.step(1));
  expect(await rings()).toBe(1);
  expect(await shake(14)).toBeGreaterThan(0.005);
  await shot(page, info, 'iced-bang-ring');
  await page.evaluate((steps) => window.__client!.step(steps), STOMP.quakeFrames);
  expect(await shake(5)).toBeLessThan(0.0005);
  expect(await page.evaluate(() => window.__client!.played().numbers)).toEqual([]); // the World sends each player's damage
  await noErrors(page);
});

/** CItem (ADD_OBJ of a ground item): a raised pet, 1-3-5-7-9, as it falls from the Aurora Chest on Hard. */
function petOnGround(objectId: number, itemId: number, pos: Vec3): ScriptMessage {
  const w = new ArWriter().u8(4).u32(itemId).u8(4).u32(itemId).u16(100).vec3(pos).i16(0).u32(objectId);
  w.u32(0).u32(itemId).u32(0).string('').i16(1).u8(0).i32(0).i32(0).u8(0).i32(0).u32(0).u8(0).i32(0).i32(0)
    .u32(0).u32(0).u32(0).i32(0).i64(0n).u32(0);
  w.u8(1).u8(0).u8(5).u32(0).u16(2000).u16(99).bytes(Uint8Array.from([0, 1, 3, 5, 7, 9])).string(''); // CPet: a White Tiger, S
  return { objectId, type: 0xf0, fields: w.i32(0).toBytes() };
}

test('a raised pet on the ground shows its name, and a press picks it up', async ({ page }, info) => {
  const PET = 9501;
  const script = dungeon(150, 150, EAST, []);
  const gateway = await enter(page, script);
  gateway.pushCache(script.later([petOnGround(PET, 21039, groundOf(153, 152))]));
  const pet = page.getByRole('button', { name: 'Pick up White Tiger Cage ×1' }).first();
  await expect(pet).toHaveClass(/has-drop-model/, ON_FRAMES);
  await page.waitForTimeout(2000); // the loading picture fades
  await shot(page, info, 'pet-on-ground');
  await pet.click();
  await expect.poll(() => sentOf(gateway, 0xffffff07).some((s) => s.body.readUInt32LE(8) === PET), ON_FRAMES).toBe(true);
  gateway.pushCache(script.later([writeDelObj(PET)]));
  await expect(pet).toHaveCount(0);
  await noErrors(page);
});

test('the four iced chests stand with their crystals and lights, and a press opens one', async ({ page }, info) => {
  const AURORA = 0x7204;
  // on the summit, their fronts to the player: the Iced Chest, and Iced Bang's Frost, Glacier and Aurora Chest
  const script = dungeon(404, 606, SOUTH, []);
  const gateway = await enter(page, script);
  gateway.pushCache(script.later(([[104, 1.6, 416], [105, 2.3, 410.5], [106, 3, 403], [107, 3.5, 393]] as const).map(([ctrl, scale, x], i) =>
    writeAddCtrl({ index: ctrl, scale, pos: groundOf(x, 588), angle: 180, objectId: 0x7201 + i }))));
  for (let i = 0; i < 4; i++) await expect.poll(() => screenOf(page, 0x7201 + i), ON_FRAMES).not.toBeNull();
  await page.waitForTimeout(3000);
  await shot(page, info, 'chests-closed');

  await tapMover(page, AURORA);
  await expect.poll(() => sentOf(gateway, PacketType.PLAYERSETDESTOBJ).length, ON_FRAMES).toBe(1);
  const request = decodeWorldPacket(new Uint8Array(sentOf(gateway, PacketType.PLAYERSETDESTOBJ)[0]!.body));
  expect(request).toMatchObject({ targetId: AURORA, range: 0 });
  await page.waitForTimeout(3500); // he walks to it
  gateway.pushCache(script.later([writeCommonPlace(AURORA, 0)]));
  await page.waitForTimeout(2500);
  await shot(page, info, 'chest-open');
  await noErrors(page);
});
