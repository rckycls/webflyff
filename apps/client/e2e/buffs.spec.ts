// Buff Pang, the buff display and the premium items against the pretend world server (2026-11-05,
// docs/superpowers/specs/2026-11-05-buffs-premium-research.md): the NPC's Get Buffed! and its buffs, the display dragged
// by an icon and half size on a phone, an ES scroll and a premium timer used from the task bar, and a protection
// scroll's box.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ArReader, NULL_ID, PacketType, ShortcutKind } from '@flyffweb/protocol';
import {
  createWorldScript, newVagrantOwn, writeAddNpc, writeAddSelf, writeDoApplySkill, writeSetSkillState, writeSmMode, writeTaskBar,
  writeUpdateItem,
} from '@flyffweb/testkit';
import {
  MADRIGAL, NPC_ID, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, julia, playGateway, self, sentOf, startEntering, tapMover,
} from './worldHarness';

test.setTimeout(150_000);

const isTouch = (): boolean => test.info().project.use.hasTouch === true;
/** Buff Pang's first four (`MaFl_Helper`, character.inc): the Event Quick Step, Haste, Heap Up and Accuracy. */
const EVENT_BUFFS = [317, 318, 319, 320];
const ES20 = 26205;
const FULL_SHOUT = 10212;
const SPROTECT = 10464;
const SM_SHOUT15 = 4;

/** Webby with an ES scroll at 3, a Full Shout at 4 and a Scroll of SProtect at 5, and Buff Pang beside Julia's place. */
function scriptFor() {
  const own = newVagrantOwn();
  own.inventory!.push({ objectId: 3, itemId: ES20, count: 2 }, { objectId: 4, itemId: FULL_SHOUT, count: 1 },
    { objectId: 5, itemId: SPROTECT, count: 1 });
  own.inventory!.sort((a, b) => a.objectId - b.objectId);
  const pang = { ...julia, npc: { ...julia.npc!, characterKey: 'MaFl_Helper' } };
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [writeAddNpc(NPC_ID, pang)],
  });
}

/** The three items on the task bar's first three slots. */
const bar = writeTaskBar(SELF_ID, {
  applets: [], queue: [], actionPoint: 0,
  items: [3, 4, 5].map((id, slot) => ({
    bar: 0, slot, shortcut: { kind: ShortcutKind.ITEM, id, type: 0, index: 0, userId: 0, data: 1, text: '' },
  })),
});

async function useSlot(page: Page, slot: number): Promise<void> {
  if (isTouch()) await page.locator(`.hud-slot[data-row="item"][data-slot="${slot}"]`).click();
  else await page.keyboard.press(`F${slot + 1}`);
}

/** Each DOUSEITEM sent: its inventory object and the focus it names. */
const used = (gateway: Awaited<ReturnType<typeof playGateway>>): Array<[number, number]> =>
  sentOf(gateway, PacketType.DOUSEITEM).map((s) => [s.body.readUInt32LE(8) >>> 16, s.body.readUInt32LE(12)]);
const errorsOf = async (page: Page): Promise<unknown[]> => (await page.evaluate(() => window.__client!.stats())).errors;

test("Buff Pang's Get Buffed! sends its key, and its buffs show", async ({ page }) => {
  const script = scriptFor();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await tapMover(page, NPC_ID);
  const menu = page.locator('.hud-mover-menu');
  await expect(menu).toBeVisible(ON_FRAMES);
  const entry = menu.locator('[data-menu-entry="74"]');
  await expect(entry).toBeEnabled();
  await expect(entry).toHaveText('Get Buffed!');
  await entry.click();
  await expect.poll(() => sentOf(gateway, PacketType.NPC_BUFF).length).toBe(1);
  const r = new ArReader(sentOf(gateway, PacketType.NPC_BUFF)[0]!.body);
  r.u32();
  expect(r.u32()).toBe(PacketType.NPC_BUFF);
  expect(r.string(64)).toBe('MaFl_Helper');
  r.expectEnd();
  // CDPSrvr::OnNPCBuff: each buff, then its DOAPPLYUSESKILL (at the buff's level)
  gateway.pushCache(script.later(EVENT_BUFFS.flatMap((skill) => [
    writeSetSkillState(SELF_ID, SELF_ID, 1, skill, skill < 319 ? 2 : 1, 3_600_000),
    writeDoApplySkill(SELF_ID, SELF_ID, skill, skill < 319 ? 2 : 1),
  ])));
  const icons = page.locator('.hud-buffs .hud-buff');
  await expect(icons).toHaveCount(4, ON_FRAMES);
  expect(await icons.locator('img').evaluateAll((imgs) => imgs.map((img) => (img as HTMLImageElement).alt)))
    .toEqual(['Quick Step (Event)', 'Haste (Event)', 'Heap Up (Event)', 'Accuracy (Event)']);
  // the hour's time as the tooltip counts it down: 01:00:00 only in the frame the buff came, then 59:59 (mm:ss under an hour)
  expect(await icons.first().getAttribute('title')).toMatch(/\n(01:00:00|59:5\d)$/);
  // 2026-11-13 (owner, "the animation and sound aren't there"): each DOAPPLYUSESKILL plays the skill's effect on the player
  // (CreateSkillSfx's dwSfxObj3, XI 291, whose WAV is PcSkillL-quickstep.wav), as Neuz's OnDoApplySkill does
  await expect.poll(async () => (await page.evaluate(() => window.__client!.played())).effects.filter((e) => e.xi === 291).length,
    ON_FRAMES).toBe(4);
  expect(await errorsOf(page)).toEqual([]);
});

test("2026-11-13 (owner): Buff Pang's buffs kept over a log-out show at the log-in (the own ADD_OBJ's buffs)", async ({ page }) => {
  const own = newVagrantOwn();
  own.buffs = [{ buffType: 1, id: 317, level: 2, timeLeft: 3_000_000 }, { buffType: 1, id: 318, level: 2, timeLeft: 2_000_000 }];
  await playGateway(page, createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [],
  }));
  await enterFlaris(page);
  const icons = page.locator('.hud-buffs .hud-buff');
  await expect(icons).toHaveCount(2, ON_FRAMES);
  expect(await icons.locator('img').evaluateAll((imgs) => imgs.map((img) => (img as HTMLImageElement).alt)))
    .toEqual(['Quick Step (Event)', 'Haste (Event)']);
  // the time each had left: 50 minutes for Quick Step
  expect(await icons.first().getAttribute('title')).toMatch(/\n(50:00|49:5\d)$/);
  expect(await errorsOf(page)).toEqual([]);
});

test('the buff display is dragged by an icon, and is half size on a phone', async ({ page }) => {
  const script = scriptFor();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writeSetSkillState(SELF_ID, SELF_ID, 1, 318, 2, 3_600_000)]));
  const icon = page.locator('.hud-buffs .hud-buff').first();
  await expect(icon).toBeVisible(ON_FRAMES);
  const before = (await icon.boundingBox())!;
  expect(Math.round(before.width * 10) / 10).toBe(isTouch() ? 17 : 34);
  // the press on the icon picks the display up; it follows the pointer and stays where it is let go
  await page.mouse.move(before.x + 5, before.y + 5);
  await page.mouse.down();
  await page.mouse.move(before.x + 65, before.y + 45, { steps: 5 });
  await page.mouse.up();
  const after = (await icon.boundingBox())!;
  expect(Math.round(after.x - before.x)).toBe(60);
  expect(Math.round(after.y - before.y)).toBe(40);
  // a later buff does not move it back
  gateway.pushCache(script.later([writeSetSkillState(SELF_ID, SELF_ID, 1, 317, 2, 3_600_000)]));
  await expect(page.locator('.hud-buffs .hud-buff')).toHaveCount(2, ON_FRAMES);
  const first = (await page.locator('.hud-buffs .hud-buff').first().boundingBox())!;
  expect(Math.round(first.x)).toBe(Math.round(after.x));
  expect(await errorsOf(page)).toEqual([]);
});

// custom (owner 2026-12-28): "Make Buff Section collapsible", − and + like one more icon at the buffs' end (hud/buffStatus.ts, style.css `.hud-buff-fold`)
test('the button after the last buff folds the icons away and back, kept through a reload', async ({ page }, info) => {
  const own = newVagrantOwn();
  own.buffs = [20, 46, 49, 50].map((id) => ({ buffType: 1, id, level: 1, timeLeft: 3_000_000 }));
  // a fresh world for each entry (the reload enters again); the latest kept for the buff pushed
  const script = () => createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [],
  });
  let current = script();
  const gateway = await playGateway(page, () => (current = script()));
  await enterFlaris(page);
  const icons = page.locator('.hud-buffs .hud-buff');
  const button = page.locator('.hud-buff-fold');
  const press = (): Promise<void> => (isTouch() ? button.tap() : button.click());
  const boxes = (): Promise<number[][]> => icons.evaluateAll((all) => all.map((icon) => {
    const { x, y, width, height } = icon.getBoundingClientRect();
    return [x, y, width, height].map((n) => Math.round(n * 10) / 10);
  }));
  /** Whether a press at a point is the button's, an icon's, or goes by both to the world. */
  const lands = (x: number, y: number): Promise<string> => page.evaluate(([px, py]) =>
    document.elementFromPoint(px!, py!)?.closest('.hud-buff-fold, .hud-buff')?.classList[0] ?? 'world', [x, y]);

  // out: the icons in one line, 1 px apart, and the button in the fifth slot, as big as they are
  await expect(icons).toHaveCount(4, ON_FRAMES);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const before = await boxes();
  const [first, last] = [before[0]!, before[3]!];
  const size = isTouch() ? 17 : 34;
  expect(before).toEqual([0, 1, 2, 3].map((i) => [first[0]! + i * (size + 1), first[1]!, size, size]));
  // the times (the widest, two figures and the unit) keep clear of one another
  const times = await page.locator('.hud-buff-seconds').evaluateAll((all) => all.map((time) => {
    const range = document.createRange();
    range.selectNodeContents(time);
    const { left, right } = range.getBoundingClientRect();
    return { left, right, text: time.textContent };
  }));
  expect(times.map((time) => time.text)).toEqual(['49m', '49m', '49m', '49m']);
  for (let i = 1; i < 4; i++) expect(times[i]!.left - times[i - 1]!.right).toBeGreaterThan(1);
  const near = (box: { x: number; y: number; width: number; height: number }, x: number, y: number): boolean =>
    [box.x - x, box.y - y, box.width - size, box.height - size].every((off) => Math.abs(off) < 0.2);
  const open = (await button.boundingBox())!;
  expect(near(open, last[0]! + size + 1, last[1]!)).toBe(true);
  for (const [x, y, width, height] of before) expect(await lands(x! + width! / 2, y! + height! / 2)).toBe('hud-buff');
  // a finger has more than the small button: 30 px from its left and top edges, where no icon is
  if (isTouch()) expect(await lands(open.x + 30, open.y + 30)).toBe('hud-buff-fold');
  await page.screenshot({ path: info.outputPath('buffs-out.png') });

  // folded: the button alone in the first icon's slot; a press where the last one was goes to the world
  await press();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(icons.first()).toBeHidden();
  expect(near((await button.boundingBox())!, first[0]!, first[1]!)).toBe(true);
  expect(await lands(last[0]! + last[2]! / 2, last[1]! + last[3]! / 2)).toBe('world');
  await page.screenshot({ path: info.outputPath('buffs-folded.png') });

  // a buff that comes meanwhile stays folded away with them, its time going on
  gateway.pushCache(current.later([writeSetSkillState(SELF_ID, SELF_ID, 1, 52, 1, 3_600_000)]));
  await expect(icons).toHaveCount(5, ON_FRAMES);
  await expect(icons.last()).toBeHidden();
  await expect.poll(() => icons.last().getAttribute('title'), ON_FRAMES).toMatch(/\n59:\d\d$/);

  // back again: the icons where they were, the new one beside them
  await press();
  await expect(icons.last()).toBeVisible();
  expect((await boxes()).slice(0, 4)).toEqual(before);

  // folded, then a reload: still folded; the next press brings them out
  await press();
  await expect(icons.first()).toBeHidden();
  await page.reload();
  await startEntering(page);
  await page.evaluate(() => window.__client!.ready());
  await expect(icons).toHaveCount(4, ON_FRAMES);
  await expect(button).toBeVisible();
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(icons.first()).toBeHidden();
  await press();
  await expect(icons.first()).toBeVisible();
  expect(await boxes()).toEqual(before);
  expect(await errorsOf(page)).toEqual([]);
});

test('an ES scroll and a Full Shout from the task bar; their buff and timer show', async ({ page }) => {
  const script = scriptFor();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([bar]));
  await expect(page.locator('.hud-slot[data-row="item"][data-slot="1"]')).toHaveAttribute('data-kind', 'item', ON_FRAMES);
  await useSlot(page, 0);
  await useSlot(page, 1);
  await expect.poll(() => used(gateway)).toEqual([[3, NULL_ID], [4, NULL_ID]]);
  // the server: the ES scroll's BUFF_ITEM, the Full Shout's SM mode (20 minutes left: shown), the counts
  gateway.pushCache(script.later([
    writeSetSkillState(SELF_ID, SELF_ID, 0, ES20, 0, 3_600_000), writeUpdateItem(SELF_ID, 3, 0, 1),
    writeSmMode(SM_SHOUT15, 1200), writeUpdateItem(SELF_ID, 4, 0, 0),
  ]));
  const icons = page.locator('.hud-buffs .hud-buff');
  await expect(icons).toHaveCount(2, ON_FRAMES);
  expect(await icons.locator('img:first-child').evaluateAll((imgs) => imgs.map((img) => (img as HTMLImageElement).alt)))
    .toEqual(['Scroll of Amplification ES20', 'Full Shout 15']);
  await expect(icons.nth(1).locator('.hud-buff-time')).toHaveText(/^(20|19)m$/);
  expect(await icons.first().getAttribute('title')).toContain('50%');
  expect(await errorsOf(page)).toEqual([]);
});

test("the Scroll of SProtect asks first; OK uses it", async ({ page }) => {
  const script = scriptFor();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([bar]));
  await expect(page.locator('.hud-slot[data-row="item"][data-slot="2"]')).toHaveAttribute('data-kind', 'item', ON_FRAMES);
  await useSlot(page, 2);
  // CWndCommItemDlg, Neuz's "Use Item" window (APP_COMMITEM_DIALOG, since 2026-11-05), not the plain message box
  const box = page.getByRole('group', { name: 'Use Item' });
  await expect(box).toContainText('consumed regardless', ON_FRAMES);
  expect(used(gateway)).toEqual([]);
  await page.getByRole('button', { name: 'OK', exact: true }).click();
  await expect.poll(() => used(gateway)).toEqual([[5, NULL_ID]]);
  expect(await errorsOf(page)).toEqual([]);
});
