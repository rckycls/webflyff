// 2026-12-02 (resurrection-confirm, owner: "Can you check about assist ressurection? It seems like its not working"): an
// Assist's Resurrection against the pretend world server. The World asks the dead player (RESURRECTION_MESSAGE,
// `CUser::AddResurrectionMessage`) and raises them only on their Yes (RESURRECTION_OK, `CDPSrvr::OnResurrectionOK`): the
// XI_SKILL_ASS_HEAL_RESURRECTION01 effect, RESURRECTION to everyone in view, the skill's HP. The browser had none of it, so
// a web player was never raised, whether by hand or by Auto Play's Support. Here:
// - the dead player's side: the confirm box over the revive window, No (RESURRECTION_CANCEL), Yes (RESURRECTION_OK), and
//   the World's answer getting Webby up and closing the revive window;
// - the caster's side: Auto Play's Support raising a dead partner, one Resurrection, the partner up on the World's answer.
// The servers, Flaris and the helpers are worldHarness.ts's.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { DstParam, MAX_SKILL_JOB, NULL_ID, PacketType } from '@flyffweb/protocol';
import type { AddedMover, OwnCharacter, Vec3 } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddMonster, writeAddPlayer, writeAddSelf, writeCreateSfxObj, writeMoverDeath,
  writeResurrection, writeResurrectionMessage, writeSetPointParam, writeUseSkill,
} from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import type { ClientMover, ClientPlayed } from '../src/testHooks';
import { ObjSta } from '../src/world/sim/constants';
import {
  BASE, MADRIGAL, MALE_VAGRANT, MI_MALE, MONSTER_ID, OBJMSG_DAMAGE, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, aibatt,
  enterFlaris, groundAt, playGateway, self, sentOf,
} from './worldHarness';
import type { Listed } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

/** `XI_SKILL_ASS_HEAL_RESURRECTION01` (`Resource/defineObj.h:280`), the effect `OnResurrectionOK` makes on the raised. */
const XI_RESURRECTION = 283;
/** `SI_ASS_HEAL_RESURRECTION` (`Resource/defineSkill.h`) and `JOB_ASSIST` (`defineJob.h`). */
const RESURRECTION = 45;
const JOB_ASSIST = 3;
/** Resurrection's slot of `m_aJobSkill` here: after the Vagrant's three. */
const RESURRECTION_SLOT = 3;
/** The partner: Rocky, another player 2 m east of Webby. */
const PARTNER_ID = 9300;
const PARTNER_PLAYER_ID = 501;
const PARTNER_AT: Vec3 = [SQUARE[0] + 2, groundAt(SQUARE[0] + 2, SQUARE[2]), SQUARE[2]];
/** The new character in the character list: level 1 in the vagrant's clothes. */
const NEW_CHARACTER: Listed = { level: 1, equipment: MALE_VAGRANT };

/** Webby at level 1 with a new Vagrant's numbers (230 HP), as `job` with `own`'s skills. */
function webby(own: OwnCharacter, job = 0): AddedMover {
  return { ...self, hitPoint: 230, player: { ...SELF_PLAYER, level: 1, job, sta: own.sta, dex: own.dex, own } };
}

const rocky: AddedMover = {
  ...BASE, index: MI_MALE, pos: PARTNER_AT, angle: 0, objectId: PARTNER_ID, isPlayer: true, hitPoint: 230,
  player: {
    ...SELF_PLAYER, self: false, name: 'Rocky', playerId: PARTNER_PLAYER_ID, level: 1, equipmentObjectIds: [],
    worn: MALE_VAGRANT.map((itemId, part) => ({ part: [2, 4, 5][part]!, itemId, flag: 0 })),
  },
};

const played = (page: Page): Promise<ClientPlayed> => page.evaluate(() => window.__client!.played());
const moverOf = async (page: Page, objectId: number): Promise<ClientMover | undefined> =>
  (await page.evaluate(() => window.__client!.movers())).find((m) => m.objectId === objectId);
const errorsOf = async (page: Page): Promise<string[]> => (await page.evaluate(() => window.__client!.stats())).errors;
const isTouch = (): boolean => test.info().project.use.hasTouch === true;
/** A press as the project's player makes it: a finger's tap on the phone, the mouse's click on the desktop. */
const press = (target: Locator): Promise<void> => (isTouch() ? target.tap() : target.click());

/** Whether the point `dy` px below the middle of `selector`'s bottom edge (or its middle, with no `dy`) is that element. */
function hitAt(page: Page, selector: string, dy?: number): Promise<boolean> {
  return page.evaluate(([css, below]) => {
    const element = document.querySelector(css)!;
    const r = element.getBoundingClientRect();
    const y = below === null ? r.top + r.height / 2 : r.bottom + below;
    const hit = document.elementFromPoint(r.left + r.width / 2, y);
    return hit === element || element.contains(hit);
  }, [selector, dy ?? null] as const);
}

test.describe('an Assist\'s Resurrection (resurrection-confirm)', () => {
  test('the dead player: the confirm box over the revive window; No sends RESURRECTION_CANCEL, Yes RESURRECTION_OK, and the World\'s RESURRECTION gets Webby up', async ({ page }, info) => {
    const script: WorldScript = createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby(newVagrantOwn())),
      others: [writeAddMonster(MONSTER_ID, aibatt)],
    });
    // CDPSrvr::OnResurrectionOK (WORLDSERVER/DPSrvr.cpp:4736-4772): the effect, RESURRECTION to all in view, ApplyParam's HP
    script.on('resurrectionOk', () => [
      writeCreateSfxObj(SELF_ID, XI_RESURRECTION), writeResurrection(SELF_ID), writeSetPointParam(SELF_ID, DstParam.HP, 115),
    ]);
    const gateway = await playGateway(page, script, { listed: NEW_CHARACTER });
    await enterFlaris(page);

    // the Aibatt kills Webby: the revive window
    gateway.pushCache(script.later([writeMoverDeath(SELF_ID, MONSTER_ID, OBJMSG_DAMAGE)]));
    const revive = page.locator('.hud-revive');
    await expect(revive).toBeVisible(ON_FRAMES);

    // an Assist's Resurrection asks (CUser::AddResurrectionMessage): the box over the revive window, 70 px down, centred
    gateway.pushCache(script.later([writeResurrectionMessage(SELF_ID)]));
    const confirm = page.locator('.hud-resurrection-confirm');
    await expect(confirm).toBeVisible(ON_FRAMES);
    await expect(confirm.locator('.hud-window-title')).toHaveText('Resurrection Confirm Window');
    await expect(confirm.locator('[data-control="WIDC_STATIC1"]')).toHaveText('Another player is trying to resurrect you.');
    await expect(confirm.locator('[data-control="WIDC_STATIC2"]')).toHaveText('Do you want to be resurrected?');
    const yes = confirm.getByRole('button', { name: 'Yes', exact: true });
    const no = confirm.getByRole('button', { name: 'No', exact: true });
    // on top of the revive window (its backdrop and box after the revive window's), all of it on the screen
    const box = (await confirm.boundingBox())!;
    const view = page.viewportSize()!;
    expect(box.x >= 0 && box.y >= 0 && box.x + box.width <= view.width && box.y + box.height <= view.height).toBe(true);
    expect(await hitAt(page, '.hud-resurrection-confirm [data-control="WIDC_BUTTON1"]')).toBe(true);
    expect(await hitAt(page, '.hud-resurrection-confirm [data-control="WIDC_BUTTON2"]')).toBe(true);
    // a phone's finger has a few px more round each button (style.css)
    if (isTouch()) expect(await hitAt(page, '.hud-resurrection-confirm [data-control="WIDC_BUTTON1"]', 5)).toBe(true);
    await page.screenshot({ path: info.outputPath(`resurrection-confirm-${info.project.name}.png`) });

    // No: RESURRECTION_CANCEL, once; the box goes, the revive window stays, Webby stays dead
    await press(no);
    await expect(confirm).toBeHidden();
    await expect.poll(() => sentOf(gateway, PacketType.RESURRECTION_CANCEL).length).toBe(1);
    await expect(revive).toBeVisible();
    expect(sentOf(gateway, PacketType.RESURRECTION_OK)).toEqual([]);
    expect((await moverOf(page, SELF_ID))!.state & ObjSta.DIE_ALL).toBe(ObjSta.DEAD);

    // asked again: Yes sends RESURRECTION_OK, once, and the World's answer raises Webby: the revive window closes
    gateway.pushCache(script.later([writeResurrectionMessage(SELF_ID)]));
    await expect(confirm).toBeVisible(ON_FRAMES);
    await press(yes);
    await expect(confirm).toBeHidden();
    await expect.poll(() => sentOf(gateway, PacketType.RESURRECTION_OK).length).toBe(1);
    await expect(revive).toBeHidden(ON_FRAMES);
    await expect.poll(async () => (await played(page)).effects.some((e) => e.xi === XI_RESURRECTION), ON_FRAMES).toBe(true);
    await expect(page.locator('.hud-status [data-text="hp"]')).toHaveText('115 / 230', ON_FRAMES);
    // OBJSTA_RESURRECTION while it gets up (MTI_ASS_RESURRECTION), then alive
    await expect.poll(async () => (await moverOf(page, SELF_ID))!.state & ObjSta.DMG_ALL, ON_FRAMES).toBe(0);
    expect(sentOf(gateway, PacketType.RESURRECTION_CANCEL)).toHaveLength(1);
    expect(sentOf(gateway, PacketType.REVIVAL_TO_LODESTAR)).toEqual([]);
    expect(await errorsOf(page)).toEqual([]);
  });

  test('Auto Play Support raises a dead partner: one Resurrection on them, and the World\'s RESURRECTION gets them up', async ({ page }) => {
    // Webby an Assist with Resurrection learned (level 1: 35 MP of its 63), Support's partner Rocky (kept settings)
    const own = newVagrantOwn();
    const skills = own.skills.map((slot, i) => (i === RESURRECTION_SLOT ? { skill: RESURRECTION, level: 1 } : slot));
    expect(skills).toHaveLength(MAX_SKILL_JOB);
    const assist: OwnCharacter = { ...own, skills };
    await page.addInitScript(([key, partner]) => {
      try {
        localStorage.setItem(key, JSON.stringify({
          version: 1, mode: 'support',
          support: { partnerPlayerId: partner, partnerName: 'Rocky', heals: [], buffs: [], partnerBelow: 70, selfBelow: 50, resurrect: true },
        }));
      } catch { /* no storage: the test fails on "No partner." */ }
    }, [`flyffweb.autoPlay.${SELF_PLAYER.playerId}`, PARTNER_PLAYER_ID] as const);
    const script: WorldScript = createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby(assist, JOB_ASSIST)),
      others: [writeAddPlayer(PARTNER_ID, rocky)],
    });
    // CDPSrvr::OnUseSkill: the skill begun (AddUseSkill), on the target the browser named
    script.on('useSkill', (p) => (p.type !== 'useSkill' ? [] : [writeUseSkill(SELF_ID, RESURRECTION, 1, p.targetId, p.useType, 1)]));
    const gateway = await playGateway(page, script, { listed: NEW_CHARACTER });
    await enterFlaris(page);
    // Rocky dies beside Webby
    gateway.pushCache(script.later([writeMoverDeath(PARTNER_ID, NULL_ID, 0)]));
    await expect.poll(async () => ((await moverOf(page, PARTNER_ID))?.state ?? 0) & ObjSta.DIE_ALL, ON_FRAMES).toBe(ObjSta.DEAD);

    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('menuitem', { name: 'Systems', exact: true }).click(); // 2026-12-08: in the Systems folder
    await page.getByRole('menuitem', { name: 'Auto Play' }).click();
    const autoWindow = page.locator('.hud-auto-play');
    await expect(autoWindow).toBeVisible();
    await press(autoWindow.getByRole('tab', { name: 'Support' }));
    await expect(autoWindow.locator('.auto-support-partner')).toHaveText('Rocky');
    await press(autoWindow.locator('.auto-play-run').getByRole('button', { name: 'Start', exact: true }));

    // the bot casts Resurrection (slot 3) on Rocky: one USESKILL
    const useSkills = () => sentOf(gateway, PacketType.USESKILL);
    await expect.poll(() => useSkills().length, ON_FRAMES).toBe(1);
    const sent = useSkills()[0]!.body;
    // DPID_UNKNOWN, the type, wType, the slot (WORD), the target (OBJID)
    expect([sent.readUInt16LE(10), sent.readUInt32LE(12)]).toEqual([RESURRECTION_SLOT, PARTNER_ID]);
    // Rocky says Yes in their own client: OnResurrectionOK's effect, RESURRECTION and the skill's HP, to all in view
    gateway.pushCache(script.later([
      writeCreateSfxObj(PARTNER_ID, XI_RESURRECTION), writeResurrection(PARTNER_ID), writeSetPointParam(PARTNER_ID, DstParam.HP, 115),
    ]));
    await expect.poll(async () => {
      const m = await moverOf(page, PARTNER_ID);
      return m === undefined ? null : [m.state & ObjSta.DMG_ALL, m.hp];
    }, ON_FRAMES).toEqual([0, 115]);
    // up: no second Resurrection, Support still runs
    await page.waitForTimeout(3000);
    expect(useSkills()).toHaveLength(1);
    await expect(autoWindow.locator('.auto-farm-state')).toHaveText(/^Running: /);
    expect(await errorsOf(page)).toEqual([]);
  });
});
