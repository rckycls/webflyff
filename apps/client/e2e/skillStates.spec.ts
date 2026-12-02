// 2026-12-03 (skill-states; the owner: "Sneaker skill is not working. Check skills that stuns, roots or sleeps or anything
// that disables mobs or other players if it works", "Dark Illusion not turning invisible"). The World tells every client
// in view of a mover what a skill did to it, and Neuz keeps it for that mover; the browser kept it for the own one only:
//
//   SETDESTPARAM( DST_SPEED, 0, NULL_ID )      Sneaker, Rooting, Satanology: the mover's GetSpeed is 0 (a root)
//   RESETDESTPARAM_SYNC( DST_SPEED, 0, n )     the root's end
//   SETSTUN( ms ) / RESETDESTPARAM( CHS_STUN )  a stun (Power Stomp, Stone Spike, Sneak Stab ...) and its end
//   SETDESTPARAM( DST_CHRSTATE, CHS_INVISIBILITY ) / RESETDESTPARAM     Dark Illusion, and its end or first attack
//
// The world server is the testkit's script; each message is pushed as the World sends it. Desktop and phone.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ArWriter } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddPlayer, writeAddSelf, writeDestPos } from '@flyffweb/testkit';
import type { ScriptMessage, WorldScript } from '@flyffweb/testkit';
import {
  BASE, MADRIGAL, MALE_VAGRANT, MI_MALE, MONSTER_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, groundAt,
  playGateway, self,
} from './worldHarness';

test.setTimeout(120_000);

const ACROBAT_ID = 9301;
/** `DST_SPEED`, `DST_CHRSTATE` (`Resource/defineAttribute.h`); `CHS_STUN`, `CHS_INVISIBILITY` (:173, :180). */
const DST_SPEED = 11;
const DST_CHRSTATE = 64;
const CHS_STUN = 0x8;
const CHS_INVISIBILITY = 0x400;
/** `OBJSTA_STUN`, `OBJSTA_ACTION_ALL` (`MoverMsg.h:88-89`); `MTI_GROGGY` (`defineNeuz.h:364`). */
const OBJSTA_STUN = 0x40000000;
const OBJSTA_ACTION_ALL = 0xf0000000;
const MTI_GROGGY = 12;
const NULL_CHGPARAM = 0x7fffffff;

// SNAPSHOTTYPE_SETDESTPARAM 0x1c, RESETDESTPARAM 0x1d, RESETDESTPARAM_SYNC 0x9800, SETSTUN 0x59 (MsgHdr.h)
const setDestParam = (objectId: number, dst: number, adj: number, chg: number): ScriptMessage =>
  ({ objectId, type: 0x001c, fields: new ArWriter().i32(dst).i32(adj).i32(chg).toBytes() });
const resetDestParam = (objectId: number, dst: number, adj: number): ScriptMessage =>
  ({ objectId, type: 0x001d, fields: new ArWriter().i32(dst).i32(adj).toBytes() });
const resetDestParamSync = (objectId: number, dst: number, adj: number, total: number): ScriptMessage =>
  ({ objectId, type: 0x9800, fields: new ArWriter().i32(dst).i32(adj).i32(total).toBytes() });
const setStun = (objectId: number, time: number): ScriptMessage =>
  ({ objectId, type: 0x0059, fields: new ArWriter().u32(time).toBytes() });

/** An Acrobat-to-be 2 m west of Webby, facing it. */
const acrobat: AddedMover = {
  ...BASE, index: MI_MALE, pos: [SQUARE[0] - 2, groundAt(SQUARE[0] - 2, SQUARE[2] - 2), SQUARE[2] - 2], angle: 180,
  objectId: ACROBAT_ID, isPlayer: true, player: {
    ...SELF_PLAYER, self: false, name: 'Acrobat', playerId: 301, equipmentObjectIds: [],
    worn: MALE_VAGRANT.map((itemId, part) => ({ part: [2, 4, 5][part]!, itemId, flag: 0 })),
  },
};

function scriptOf(): WorldScript {
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, self),
    others: [writeAddMonster(MONSTER_ID, aibatt), writeAddPlayer(ACROBAT_ID, acrobat)],
  });
}

const moverOf = async (page: Page, objectId: number) =>
  (await page.evaluate(() => window.__client!.movers())).find((m) => m.objectId === objectId);
const tagOf = async (page: Page, objectId: number) =>
  (await page.evaluate(() => window.__client!.tags())).find((t) => t.objectId === objectId);
const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[2] - b[2]);

test("Sneaker's root and a stun hold a monster where it is; their ends let it walk", async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(async () => (await moverOf(page, MONSTER_ID))?.pos, ON_FRAMES).toBeTruthy();
  const start = (await moverOf(page, MONSTER_ID))!.pos;
  const away: Vec3 = [start[0] - 6, groundAt(start[0] - 6, start[2]), start[2]];

  // Sneaker landed: the World's SETDESTPARAM( DST_SPEED, 0, NULL_ID ), then its AI still sends the walk
  gateway.pushCache(script.later([setDestParam(MONSTER_ID, DST_SPEED, 0, -1), writeDestPos(MONSTER_ID, away, true)]));
  await page.waitForTimeout(2000);
  expect(distance((await moverOf(page, MONSTER_ID))!.pos, start)).toBeLessThan(0.01);
  // the root's end (OnEndSkillState's ResetDestParam, __SPEED_SYNC_0108): it walks
  gateway.pushCache(script.later([resetDestParamSync(MONSTER_ID, DST_SPEED, 0, 0)]));
  await expect.poll(async () => distance((await moverOf(page, MONSTER_ID))!.pos, start), ON_FRAMES).toBeGreaterThan(1);

  // a stun: OBJSTA_STUN and the groggy motion, and no step on, until CHS_STUN goes
  gateway.pushCache(script.later([setStun(MONSTER_ID, 5000), writeDestPos(MONSTER_ID, start, true)]));
  await expect.poll(async () => ((await moverOf(page, MONSTER_ID))!.state & OBJSTA_ACTION_ALL) >>> 0, ON_FRAMES).toBe(OBJSTA_STUN);
  // the groggy motion comes with the state's next step (ActionMoverState.cpp:328-330)
  await expect.poll(async () => (await moverOf(page, MONSTER_ID))!.motion, ON_FRAMES).toBe(MTI_GROGGY);
  const stunnedAt = (await moverOf(page, MONSTER_ID))!.pos;
  await page.waitForTimeout(1000);
  expect(distance((await moverOf(page, MONSTER_ID))!.pos, stunnedAt)).toBeLessThan(0.01);
  gateway.pushCache(script.later([resetDestParam(MONSTER_ID, DST_CHRSTATE, CHS_STUN)]));
  await expect.poll(async () => ((await moverOf(page, MONSTER_ID))!.state & OBJSTA_ACTION_ALL) >>> 0, ON_FRAMES).toBe(0);
  await page.screenshot({ path: test.info().outputPath('stun-over.png') });
});

test('Dark Illusion: another player vanishes with its name, the own body goes faint; its end shows them again', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await expect.poll(async () => (await tagOf(page, ACROBAT_ID))?.text, ON_FRAMES).toBe('Acrobat');
  expect((await tagOf(page, ACROBAT_ID))!.alpha).toBe(1);

  // SetDarkCover's SETDESTPARAM( DST_CHRSTATE, CHS_INVISIBILITY ), to everyone in view of the caster
  gateway.pushCache(script.later([
    setDestParam(ACROBAT_ID, DST_CHRSTATE, CHS_INVISIBILITY, NULL_CHGPARAM),
    setDestParam(SELF_ID, DST_CHRSTATE, CHS_INVISIBILITY, NULL_CHGPARAM),
  ]));
  await expect.poll(async () => tagOf(page, ACROBAT_ID), ON_FRAMES).toMatchObject({ text: null, alpha: 0 });
  await expect.poll(async () => (await tagOf(page, SELF_ID))?.alpha, ON_FRAMES).toBeCloseTo(80 / 255);
  expect((await tagOf(page, SELF_ID))!.text).toBe('Webby'); // the own name stays (the owner's 2026-11-10 request)
  await page.screenshot({ path: test.info().outputPath('dark-illusion.png') });

  // its end (the buff's time, or RemoveInvisible at the first attack): RESETDESTPARAM of the bit
  gateway.pushCache(script.later([
    resetDestParam(ACROBAT_ID, DST_CHRSTATE, CHS_INVISIBILITY), resetDestParam(SELF_ID, DST_CHRSTATE, CHS_INVISIBILITY),
  ]));
  await expect.poll(async () => tagOf(page, ACROBAT_ID), ON_FRAMES).toMatchObject({ text: 'Acrobat', alpha: 1 });
  await expect.poll(async () => (await tagOf(page, SELF_ID))?.alpha, ON_FRAMES).toBe(1);
});
