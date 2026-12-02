// custom (owner 2026-11-30): public parties and the Party Finder, played against a scripted world server
// (docs/superpowers/specs/2026-11-30-party-finder-design.md): the Finder from Start → Community, its list, a join, a refused
// join, and the leader's Public party check box. Webby is player 500; Lead, player 70002, stands in view.
import { expect, test } from '@playwright/test';
import { PHONE_WINDOW_SCALE } from '../src/world/hud/phoneWindows';
import type { Page } from '@playwright/test';
import { PacketType } from '@flyffweb/protocol';
import type { AddedMover, PartyBlock, PartyFinderEntry, Vec3 } from '@flyffweb/protocol';
import {
  createWorldScript, directErrorParty, writeAddPlayer, writeAddSelf, writePartyChangeLeader, writePartyFinderList, writePartyMember,
  writePartyPublic,
} from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import {
  BASE, MADRIGAL, MI_MALE, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, hudTexts, playGateway, recordHudTexts, self,
  sentOf,
} from './worldHarness';

test.setTimeout(120_000);

const WEBBY = 500;
const LEAD = 70002;
const LEAD_ID = 9300;
const LEAD_AT: Vec3 = [6967, groundAt(6967, 3323), 3323];
const lead: AddedMover = {
  ...BASE, hitPoint: 80, index: MI_MALE, pos: LEAD_AT, angle: 180, objectId: LEAD_ID, isPlayer: true,
  player: { ...SELF_PLAYER, self: false, name: 'Lead', playerId: LEAD, level: 1, job: 0, equipmentObjectIds: [] },
};
const PARTY_ID = 1;
const OPEN_PARTY: PartyFinderEntry = {
  partyId: PARTY_ID, leaderId: LEAD, leaderName: 'Lead', leaderLevel: 1, leaderJob: 0, leaderSex: 0, members: 2, partyLevel: 1,
  kind: 0, name: '',
};

const scriptOf = (): WorldScript => createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [writeAddPlayer(LEAD_ID, lead)],
});
const partyOf = (members: number[]): PartyBlock => ({
  partyId: PARTY_ID, kind: 0, level: 1, exp: 0, point: 0, expMode: 0, itemMode: 0, duelPartyId: 0, modeTime: [0, 0, 0, 0, 0], name: '',
  members: members.map((playerId) => ({ playerId, removed: false })),
});
/** The u32 fields of a packet the page sent, after DPID_UNKNOWN and the type. */
const fieldsOf = (body: Buffer, count: number): number[] => Array.from({ length: count }, (_, i) => body.readUInt32LE(8 + 4 * i));

async function openFinder(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Community', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Party Finder', exact: true }).click();
  await expect(page.locator('.hud-party-finder')).toBeVisible();
}

async function openParty(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Community', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Party', exact: true }).click();
  await expect(page.locator('.hud-party')).toBeVisible();
}

const finderRows = (page: Page) => page.locator('.hud-party-finder [data-party]');

test('the Finder lists the public parties; Join sends PARTY_FINDER_JOIN, and the party made closes it', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openFinder(page);
  await expect.poll(() => sentOf(gateway, PacketType.PARTY_FINDER).length).toBe(1);
  await expect(page.locator('.hud-party-finder')).toContainText('No public parties right now.');
  gateway.pushCache(script.later([writePartyFinderList(SELF_ID, [OPEN_PARTY])]));
  await expect(finderRows(page)).toHaveCount(1);
  await expect(finderRows(page).first().locator('[data-cell]')).toHaveText(['Party', 'Lead', '1', 'Vagrant', '2/8', '1']);
  await finderRows(page).first().click();
  await page.locator('.hud-party-finder [data-control="WIDC_JOIN"]').click();
  await expect.poll(() => sentOf(gateway, PacketType.PARTY_FINDER_JOIN).length).toBe(1);
  expect(fieldsOf(sentOf(gateway, PacketType.PARTY_FINDER_JOIN)[0]!.body, 2)).toEqual([PARTY_ID, LEAD]);
  // the Core's answer: the party with Webby in it, as after an invite
  gateway.pushCache(script.later([writePartyMember(SELF_ID, WEBBY, 'Lead', 'Webby', partyOf([LEAD, WEBBY]))]));
  await expect(page.locator('.hud-party-finder')).toBeHidden();
  await openParty(page);
  await expect(page.locator('.hud-party .hud-party-row')).toHaveCount(2);
});

test('a refused join: the line, and the list asked again', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openFinder(page);
  gateway.pushCache(script.later([writePartyFinderList(SELF_ID, [OPEN_PARTY])]));
  await expect(finderRows(page)).toHaveCount(1);
  await recordHudTexts(page);
  await finderRows(page).first().dblclick();
  await expect.poll(() => sentOf(gateway, PacketType.PARTY_FINDER_JOIN).length).toBe(1);
  gateway.pushCache(directErrorParty(210));
  await expect.poll(async () => (await hudTexts(page))?.lines ?? []).toContain('That party is no longer open.');
  await expect.poll(() => sentOf(gateway, PacketType.PARTY_FINDER).length).toBe(2);
  await expect(page.locator('.hud-party-finder')).toBeVisible();
});

test("the leader's Public party check box sends PARTY_PUBLIC once; the echo checks it; a member gets the box", async ({ page }) => {
  const script = scriptOf();
  script.on('partyPublicSet', (p) => (p.type === 'partyPublicSet' ? [writePartyPublic(SELF_ID, p.isPublic)] : []));
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writePartyMember(SELF_ID, LEAD, 'Webby', 'Lead', partyOf([WEBBY, LEAD]))]));
  await openParty(page);
  const check = page.locator('.hud-party [data-check="public"]');
  await expect(check).toHaveAttribute('aria-checked', 'false');
  await check.click();
  await expect(check).toHaveAttribute('aria-checked', 'true');
  const sent = sentOf(gateway, PacketType.PARTY_PUBLIC);
  expect(sent).toHaveLength(1);
  expect(sent[0]!.body[8]).toBe(1);
  // Lead leads now: a member's press is V15's TID_DIAG_0008 box, and nothing is sent
  gateway.pushCache(script.later([writePartyChangeLeader(SELF_ID, LEAD)]));
  await expect(page.locator('.hud-party .hud-party-row').first().locator('[data-column="name"]')).toHaveText('Lead');
  await check.click();
  const box = page.getByRole('group', { name: 'Message Box' });
  await expect(box).toBeVisible();
  await box.getByRole('button', { name: 'OK' }).click();
  expect(sentOf(gateway, PacketType.PARTY_PUBLIC)).toHaveLength(1);
});

test('the Finder stays whole on the screen, above the task bar', async ({ page }) => {
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openFinder(page);
  gateway.pushCache(script.later([writePartyFinderList(SELF_ID, [OPEN_PARTY])]));
  await expect(finderRows(page)).toHaveCount(1);
  const finder = (await page.locator('.hud-party-finder').boundingBox())!;
  const view = page.viewportSize()!;
  expect(finder.x).toBeGreaterThanOrEqual(0);
  expect(finder.y).toBeGreaterThanOrEqual(0);
  expect(finder.x + finder.width).toBeLessThanOrEqual(view.width + 0.5);
  const bar = await page.locator('.hud-taskbar').first().boundingBox();
  const bottom = bar === null ? view.height : Math.min(view.height, bar.y);
  if (test.info().project.use.hasTouch === true) expect(finder.y + finder.height).toBeLessThanOrEqual(bottom + 0.5);
  else expect(finder.y + finder.height).toBeLessThanOrEqual(view.height + 0.5);
  // the column titles and a short row are not cut (the window's own 12 px text, on a phone too)
  const cut = await page.locator('.hud-party-finder-head [data-cell], .hud-party-finder [data-party] [data-cell]').evaluateAll((cells) =>
    cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent));
  expect(cut).toEqual([]);
  // a phone: the action buttons stand aside while the Finder is open, as for the party window
  if (test.info().project.use.hasTouch === true) {
    // a row a finger can hit: at least 30 px on the screen (final review, 2026-11-30: 24 px rows fitted to ~21 px)
    // 2026-12-02 (phone-window-scale): at the phone's Window Size (phoneWindows.ts, Medium 0.8)
    expect((await finderRows(page).first().boundingBox())!.height).toBeGreaterThanOrEqual(36 * PHONE_WINDOW_SCALE - 0.5);
    await expect(page.locator('.hud-attack').first()).toBeHidden();
    await page.locator('.hud-party-finder .hud-window-close').click();
    await expect(page.locator('.hud-attack').first()).toBeVisible();
  }
});
