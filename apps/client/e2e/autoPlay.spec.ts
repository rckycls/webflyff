// custom (owner 2026-11-15): Auto Play against the pretend world server (docs/superpowers/specs/2026-11-15-auto-play-design.md):
// the window from the Start menu, the farm bot engaging the Aibatt by itself, a whisper stopping it, the AUTO button, and
// the battery saver. The servers, Flaris and the helpers are worldHarness.ts's.
// 2026-11-20 (owner, "the autoplay icon on display should open the autoplay window when clicked and not just stop and
// start the autoplay. stop and start should be inside the autoplay window"): the AUTO button opens (and closes) the window;
// Start / Stop is the bar under the window's tabs, on every tab.

import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { ArWriter, PacketType } from '@flyffweb/protocol';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddMonster, writeAddPlayer, writeAddSelf, writeSetSkillState, writeUseSkill,
} from '@flyffweb/testkit';
import {
  BASE, MADRIGAL, MALE_VAGRANT, MI_MALE, MONSTER_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, aibatt, enterFlaris, groundAt,
  playGateway, self, sentOf, targetsOf,
} from './worldHarness';
import type { Gateway } from './worldHarness';

test.describe.configure({ timeout: 120_000 });

/** A whisper from Rocky to Webby (PACKETTYPE_SAY on the cache connection, as talking.spec.ts sends one). */
const whisper = (text: string): Uint8Array =>
  new ArWriter().u32(0xff00d4).string('Rocky').string('Webby').string(text).u32(501).u32(500).i32(0).toBytes();

async function openAutoPlay(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start' }).click();
  await page.getByRole('menuitem', { name: 'Systems', exact: true }).click(); // 2026-12-08: in the Systems folder
  await page.getByRole('menuitem', { name: 'Auto Play' }).click();
  await expect(page.locator('.hud-auto-play')).toBeVisible();
}

/** The window's Start / Stop bar (2026-11-20). */
const runBar = (page: Page) => page.locator('.hud-auto-play .auto-play-run');

test('Auto Play: the Start menu window starts the farm bot, which attacks the Aibatt by itself; a whisper stops it', async ({ page }) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [writeAddMonster(MONSTER_ID, aibatt)],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openAutoPlay(page);
  const bar = runBar(page);
  await expect(bar.locator('.auto-farm-state')).toHaveText('Off');
  await bar.getByRole('button', { name: 'Start', exact: true }).click();
  // nobody clicked the Aibatt: the bot chose it (SETTARGET) and swings at it (MELEE_ATTACK)
  await expect.poll(() => targetsOf(gateway).some(([id]) => id === MONSTER_ID), ON_FRAMES).toBe(true);
  await expect.poll(() => sentOf(gateway, PacketType.MELEE_ATTACK).length, ON_FRAMES).toBeGreaterThan(0);
  // 2026-12-03 (merge): on a phone every window is a phone window now (phone-window-scale), and an open one hides the AUTO
  // button (style.css), so its state is read off the button itself, hidden or not
  const auto = page.locator('.hud-auto-button');
  await expect(auto).toHaveAttribute('data-state', 'running');
  await expect(bar.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect(bar.locator('.auto-farm-state')).toHaveText(/^Running: /);
  gateway.pushCache(whisper('are you there?'));
  await expect(auto).toHaveAttribute('data-state', 'stopped');
  await expect(auto).toHaveAttribute('title', 'Auto Play stopped: message from Rocky');
  await expect(bar.locator('.auto-farm-state')).toHaveText('Stopped: message from Rocky');
  await expect(bar.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

test('Auto Play: the AUTO button opens the window and starts nothing; its Start runs the bot, the button glows; Battery saver; Stop', async ({ page, isMobile }, info) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [writeAddMonster(MONSTER_ID, aibatt)],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  // 2026-12-03 (merge): on a phone every window is a phone window now (phone-window-scale), and an open one hides the AUTO
  // button (style.css), so its state is read off the button itself, hidden or not
  const auto = page.locator('.hud-auto-button');
  const autoWindow = page.locator('.hud-auto-play');
  await expect(auto).toBeVisible();
  // a click (a tap) opens the window, on the Farm tab, and starts nothing
  if (isMobile) await auto.tap();
  else await auto.click();
  await expect(autoWindow).toBeVisible();
  await expect(autoWindow.getByRole('tab', { name: 'Farm' })).toHaveAttribute('aria-selected', 'true');
  await expect(auto).toHaveAttribute('data-state', 'off');
  expect(targetsOf(gateway)).toEqual([]);
  const bar = runBar(page);
  await expect(bar.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await autoWindow.screenshot({ path: info.outputPath(`auto-play-window-off-${isMobile ? 'phone' : 'desktop'}.png`) });
  // Start is on every tab
  await autoWindow.getByRole('tab', { name: 'Potions' }).click();
  await expect(bar.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
  await bar.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(auto).toHaveAttribute('data-state', 'running');
  await expect(bar.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();
  await expect.poll(() => targetsOf(gateway).some(([id]) => id === MONSTER_ID), ON_FRAMES).toBe(true);
  await autoWindow.screenshot({ path: info.outputPath(`auto-play-window-running-${isMobile ? 'phone' : 'desktop'}.png`) });
  await page.screenshot({ path: info.outputPath(`auto-play-running-${isMobile ? 'phone' : 'desktop'}.png`) });
  await bar.getByRole('button', { name: 'Battery saver' }).click();
  const saver = page.locator('.hud-auto-saver');
  await expect(saver).toBeVisible();
  await expect(saver).toContainText('Auto Play running');
  await saver.click();
  await expect(saver).toBeHidden();
  // the saver closed the window; the AUTO button, glowing, opens it again on the tab of the mode last started
  await expect(autoWindow).toBeHidden();
  if (isMobile) await auto.tap();
  else await auto.click();
  await expect(autoWindow).toBeVisible();
  await expect(autoWindow.getByRole('tab', { name: 'Farm' })).toHaveAttribute('aria-selected', 'true');
  await expect(auto).toHaveAttribute('data-state', 'running');
  await bar.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(auto).toHaveAttribute('data-state', 'stopped');
  await expect(bar.locator('.auto-farm-state')).toHaveText('Stopped: you took control');
  // a second click on the AUTO button closes the window (on a phone its open window may hide the button: its X then)
  if (await auto.isVisible()) {
    if (isMobile) await auto.tap();
    else await auto.click();
  } else {
    await autoWindow.locator('.hud-window-close').tap();
  }
  await expect(autoWindow).toBeHidden();
  await expect(auto).toHaveAttribute('data-state', 'stopped');
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

// 2026-12-03 (autoplay-support-16), the owner's full-support Ringmaster: "it always spam buff the first buff on the slot...
// if the canon ball is on the first slot, it always spam cannon ball and the next slot is not working". Support against a
// World that takes each USESKILL at once (a 1 s casting time, 15 of its ticks) and puts the buff on at the cast's hit, 1.5 s
// later, on the mover the browser named. Before: each partner buff cast twice (the next look came 1 s after the answer,
// before the hit), and a Skills tab buff went on the focus, the partner, so it never showed on Webby and went for ever.
test.describe('Auto Play Support: a buffer\'s buffs (autoplay-support-16)', () => {
  /** Rocky, another player 2 m east of Webby, Support's partner. */
  const PARTNER_ID = 9300, PARTNER_PLAYER_ID = 501;
  const PARTNER_AT: Vec3 = [SQUARE[0] + 2, groundAt(SQUARE[0] + 2, SQUARE[2]), SQUARE[2]];
  const rocky: AddedMover = {
    ...BASE, index: MI_MALE, pos: PARTNER_AT, angle: 0, objectId: PARTNER_ID, isPlayer: true, hitPoint: 230,
    player: {
      ...SELF_PLAYER, self: false, name: 'Rocky', playerId: PARTNER_PLAYER_ID, level: 1, equipmentObjectIds: [],
      worn: MALE_VAGRANT.map((itemId, part) => ({ part: [2, 4, 5][part]!, itemId, flag: 0 })),
    },
  };
  /** `JOB_ASSIST`, and the Assist buffs learned (level 1) by skill slot: Cannon Ball, Beef Up, Heap Up, Mental Sign. */
  const JOB_ASSIST = 3;
  const LEARNED = new Map([[3, 50], [4, 53], [5, 49], [6, 52]]);
  const MENTAL_SIGN = 52;
  const isTouch = (): boolean => test.info().project.use.hasTouch === true;
  const press = (target: Locator): Promise<void> => (isTouch() ? target.tap() : target.click());
  /** The USESKILLs Webby sent: [the skill slot, the target]. */
  const casts = (gateway: Gateway): Array<[number, number]> =>
    sentOf(gateway, PacketType.USESKILL).map((s) => [s.body.readUInt16LE(10), s.body.readUInt32LE(12)]);

  test('each partner buff once on Rocky, in slot order; a Skills tab buff on Webby; the buffs listed as Advance Assist lists them', async ({ page }, info) => {
    const own = newVagrantOwn();
    const skills = own.skills.map((slot, i) => (LEARNED.has(i) ? { skill: LEARNED.get(i)!, level: 1 } : slot));
    const webby: AddedMover = {
      ...self, hitPoint: 230,
      player: { ...SELF_PLAYER, level: 1, job: JOB_ASSIST, sta: own.sta, dex: own.dex, own: { ...own, skills } },
    };
    // Support's partner Rocky with Cannon Ball, Beef Up and Heap Up for him; Mental Sign on the Skills tab, for Webby
    await page.addInitScript(([key, partner]) => {
      try {
        localStorage.setItem(key, JSON.stringify({
          version: 1, mode: 'support',
          skills: { actionSlot: false, ready: [], buffs: [{ kind: 'skill', index: 6 }] },
          support: { partnerPlayerId: partner, partnerName: 'Rocky', heals: [], buffs: [3, 4, 5], partnerBelow: 70, selfBelow: 50, resurrect: true },
        }));
      } catch { /* no storage: the test fails on "No partner." */ }
    }, [`flyffweb.autoPlay.${SELF_PLAYER.playerId}`, PARTNER_PLAYER_ID] as const);
    const script = createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby), others: [writeAddPlayer(PARTNER_ID, rocky)],
    });
    let gateway: Gateway | undefined;
    const hits: Array<ReturnType<typeof setTimeout>> = [];
    // CDPSrvr::OnUseSkill: the skill begun on the target the browser named (AddUseSkill), its buff on at the hit (SETSKILLSTATE)
    script.on('useSkill', (p) => {
      if (p.type !== 'useSkill') return [];
      const skill = LEARNED.get(p.index)!;
      hits.push(setTimeout(() => gateway?.pushCache(script.later([writeSetSkillState(p.targetId, p.targetId, 1, skill, 1, 180_000)])), 1500));
      return [writeUseSkill(SELF_ID, skill, 1, p.targetId, p.useType, 15)];
    });
    gateway = await playGateway(page, script, { listed: { level: 1, equipment: MALE_VAGRANT } });
    await enterFlaris(page);

    await page.getByRole('button', { name: 'Start' }).click();
    await page.getByRole('menuitem', { name: 'Systems', exact: true }).click(); // 2026-12-08: in the Systems folder
    await page.getByRole('menuitem', { name: 'Auto Play' }).click();
    const autoWindow = page.locator('.hud-auto-play');
    await expect(autoWindow).toBeVisible();
    await press(autoWindow.getByRole('tab', { name: 'Support' }));
    await expect(autoWindow.locator('.auto-support-partner')).toHaveText('Rocky');
    // custom (owner 2026-12-15, "make the support tab like ... advance assist", then "only the buffs part"): the buff list
    // under the partner and the heals
    const above = autoWindow.locator('.auto-card-partner'), table = autoWindow.locator('.auto-card-buff-list');
    await expect(table.locator('.auto-buff-row[data-skill]')).toHaveCount(4);
    await expect(table.locator('[data-name="on-partner"][aria-checked="true"]')).toHaveCount(3);
    await expect(table.locator('[data-name="on-me"][aria-checked="true"]')).toHaveCount(1);
    const [aboveBox, tableBox, supportBox] = await Promise.all(
      [above, table, autoWindow.locator('.auto-support')].map(async (part) => (await part.boundingBox())!));
    expect(tableBox.y, 'the list under the partner').toBeGreaterThanOrEqual(aboveBox.y + aboveBox.height);
    expect(tableBox.width, 'the list the page wide').toBeGreaterThan(supportBox.width - 2);
    await autoWindow.screenshot({ path: `${process.env.SHOTS}/auto-play-support-16-${info.project.name}.png` });

    // Webby's own Mental Sign on, 20 s long: due again in 15 s, while Rocky is the focus of the casts on him
    gateway.pushCache(script.later([writeSetSkillState(SELF_ID, SELF_ID, 1, MENTAL_SIGN, 1, 20_000)]));
    await press(autoWindow.locator('.auto-play-run').getByRole('button', { name: 'Start', exact: true }));
    // Rocky's three, each once and in order, then Webby's Mental Sign on Webby
    await expect.poll(() => casts(gateway!).length, ON_FRAMES).toBeGreaterThanOrEqual(4);
    expect(casts(gateway)).toEqual([[3, PARTNER_ID], [4, PARTNER_ID], [5, PARTNER_ID], [6, SELF_ID]]);
    // all on: nothing more
    await page.waitForTimeout(5000);
    expect(casts(gateway)).toHaveLength(4);
    await expect(autoWindow.locator('.auto-farm-state')).toHaveText(/^Running: /);
    hits.forEach(clearTimeout);
    expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
  });

  // custom (owner 2026-12-14, "make autoplay window bigger so slots are more seen, make it more responsive to mobile so it
  // does not cramp up"): every tab fits without scrolling, the slots are a finger's size and the window stays on screen
  test('a big window: every tab without scrolling, big slots, on screen', async ({ page }, info) => {
    const own = newVagrantOwn();
    const skills = own.skills.map((slot, i) => (LEARNED.has(i) ? { skill: LEARNED.get(i)!, level: 1 } : slot));
    const webby: AddedMover = {
      ...self, hitPoint: 230,
      player: { ...SELF_PLAYER, level: 1, job: JOB_ASSIST, sta: own.sta, dex: own.dex, own: { ...own, skills } },
    };
    await page.addInitScript(([key, partner]) => {
      try {
        localStorage.setItem(key, JSON.stringify({
          version: 1,
          skills: { actionSlot: false, ready: [3, 4], buffs: [3, 4, 5, 6].map((index) => ({ kind: 'skill', index })) },
          support: { partnerPlayerId: partner, partnerName: 'Rocky', heals: [3], buffs: [3, 4, 5, 6, 3, 4, 5, 6, 3], partnerBelow: 70, selfBelow: 50, resurrect: true },
        }));
      } catch { /* no storage: the slots are empty, the sizes are the same */ }
    }, [`flyffweb.autoPlay.${SELF_PLAYER.playerId}`, PARTNER_PLAYER_ID] as const);
    await playGateway(page, createWorldScript({
      playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, webby), others: [writeAddPlayer(PARTNER_ID, rocky)],
    }), { listed: { level: 1, equipment: MALE_VAGRANT } });
    await enterFlaris(page);
    await openAutoPlay(page);
    const autoWindow = page.locator('.hud-auto-play');
    const viewport = page.viewportSize()!;
    const box = (await autoWindow.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect.soft(box.width).toBeGreaterThanOrEqual(470);
    // the X in the title bar's right corner, whatever width the screen gives the window
    const close = (await autoWindow.locator('.hud-window-close').boundingBox())!;
    expect.soft(box.x + box.width - (close.x + close.width), 'the X from the right edge').toBeLessThanOrEqual(24);
    const scrolling: string[] = [];
    for (const tab of ['Farm', 'Potions', 'Skills', 'Support']) {
      await press(autoWindow.getByRole('tab', { name: tab }));
      await page.screenshot({ path: `${process.env.SHOTS}/auto-play-${tab.toLowerCase()}-${info.project.name}.png` });
      // custom (owner 2026-12-15): the tab's cards fill its page, down to the bottom
      const gap = await autoWindow.locator('.hud-gc-page:visible').evaluate((el) => el.getBoundingClientRect().bottom
        - Math.max(0, ...[...el.querySelectorAll('.auto-card, .auto-pot-row')].map((card) => card.getBoundingClientRect().bottom)));
      expect.soft(gap, `${tab}: empty under the cards`).toBeLessThanOrEqual(30);
      // a card's heading stays at its top, its slots spread under it
      for (const [top, heading] of await autoWindow.locator('.hud-gc-page:visible .auto-slot-row > .auto-farm-caption').evaluateAll(
        (captions) => captions.map((c) => [c.getBoundingClientRect().top - c.closest('.auto-card')!.getBoundingClientRect().top, c.textContent] as const))) {
        expect.soft(top, `${tab}: ${heading} at the top of its card`).toBeLessThanOrEqual(14);
      }
      const over = await autoWindow.locator('.hud-gc-page:visible').evaluate((el) => el.scrollHeight - el.clientHeight);
      if (over > 1) scrolling.push(`${tab} by ${over}`);
    }
    expect.soft(scrolling).toEqual([]);
    for (const tab of ['Potions', 'Skills', 'Support']) {
      await press(autoWindow.getByRole('tab', { name: tab }));
      const slot = (await autoWindow.locator('.auto-slot:visible').first().boundingBox())!;
      expect(slot.width, `${tab} slot`).toBeGreaterThanOrEqual(34);
    }
    // a tapped slot's pick list is in sight
    // custom (owner 2026-12-15): each filled slot names its skill under it, and the pick list opens over the page
    await expect.soft(autoWindow.locator('.auto-heals .auto-slot-name').first()).toHaveText('Cannon Ball');
    // the list's headings on one line each
    const headings = await autoWindow.locator('.auto-buff-head > span').evaluateAll((spans) => spans.map((s) => s.getBoundingClientRect().height));
    expect.soft(Math.max(...headings), 'no heading on two lines').toBeLessThan(2 * Math.min(...headings));
    const first = autoWindow.getByRole('button', { name: 'Choose heal 1', exact: true });
    const was = (await first.boundingBox())!;
    await press(first);
    expect.soft((await first.boundingBox())!.y, 'the slots stay put under the pick list').toBeCloseTo(was.y, 0);
    const list = autoWindow.locator('.auto-pick-list');
    await expect(list).toBeInViewport();
    // custom (owner 2026-12-15): each choice a small tile, its name in small bold letters under its icon
    const tile = list.locator('.auto-pick:not(.auto-pick-clear)').first();
    const [tileBox, iconBox, nameBox] = await Promise.all(
      [tile, tile.locator('.auto-icon'), tile.locator('.auto-pick-name')].map(async (part) => (await part.boundingBox())!));
    expect.soft(nameBox.y, 'the name under the icon').toBeGreaterThanOrEqual(iconBox.y + iconBox.height - 1);
    expect.soft(tileBox.width, 'a narrow tile').toBeLessThanOrEqual(90);
    await expect.soft(tile.locator('.auto-pick-name')).toHaveCSS('font-weight', '700');
    await expect.soft(tile.locator('.auto-pick-name')).toHaveCSS('font-size', '10px');
    await page.screenshot({ path: `${process.env.SHOTS}/auto-play-pick-${info.project.name}.png` });
  });

});

// custom (owner 2026-12-16, "add autoplay instant convert penya to perin (Add threshold) and only works when autplay is
// started"): the Farm tab's switch and threshold, and the bag button's VIP_PERIN_CONVERT sent only once Auto Play runs.
test('Auto Play: auto convert Penya to Perin converts only once Auto Play is started', async ({ page, isMobile }, info) => {
  const VIP_PERIN_CONVERT = 0x8fff0103;
  const own = newVagrantOwn();
  own.gold = 950_000_000;
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [writeAddMonster(MONSTER_ID, aibatt)],
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openAutoPlay(page);
  const autoWindow = page.locator('.hud-auto-play');
  const card = autoWindow.locator('.auto-card-penya');
  const option = card.getByRole('checkbox', { name: 'Auto convert Penya to Perin' });
  if (isMobile) await option.tap();
  else await option.click();
  const lower = card.getByRole('button', { name: 'Threshold lower' });
  if (isMobile) await lower.tap();
  else await lower.click();
  await expect(card.locator('.auto-penya-at')).toHaveText('900M');
  await card.scrollIntoViewIfNeeded();
  await autoWindow.screenshot({ path: info.outputPath(`auto-play-perin-${isMobile ? 'phone' : 'desktop'}.png`) });
  // the switch and the threshold are on and reached, but Auto Play is not started: nothing is sent
  await page.waitForTimeout(1500);
  expect(sentOf(gateway, VIP_PERIN_CONVERT)).toHaveLength(0);
  await runBar(page).getByRole('button', { name: 'Start', exact: true }).click();
  await expect.poll(() => sentOf(gateway, VIP_PERIN_CONVERT).length, ON_FRAMES).toBe(1);
  await autoWindow.screenshot({ path: info.outputPath(`auto-play-perin-running-${isMobile ? 'phone' : 'desktop'}.png`) });
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
