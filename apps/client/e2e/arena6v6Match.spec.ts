// custom (owner 2026-12-23): inside an Arena 6v6 match, on the arena's own map (world 249), on the desktop and the phone:
// the map opens, the scoreboard, its LOCKED badge and the death line stay clear of the shortcuts at the top right, the status
// window and the buffs, and a death says only when the player is back. arena6v6.spec.ts has the queue and the popups (off while
// the Start menu has no entry); a match needs no menu. Each step leaves a picture in the test's output folder.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { MAP_SIZE, decodeTileBin } from '@flyffweb/formats';
import { PacketType, decodeWorldPacket } from '@flyffweb/protocol';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import type { Vec3 } from '@flyffweb/protocol';
import { sampleHeight } from '@flyffweb/scene';
import {
  createWorldScript, newVagrantOwn, writeAddSelf, writeArenaLock, writeArenaPings, writeArenaRoster, writeArenaSkill, writeArenaState, writeArenaTeams, writeMoverDeath, writeSetSkillState,
} from '@flyffweb/testkit';
import { ASSETS, OBJMSG_DAMAGE, ON_FRAMES, SELF_ID, SELF_PLAYER, enterFlaris, hudTexts, playGateway, readAsset, recordHudTexts, self, sentOf } from './worldHarness';

test.setTimeout(150_000);

const ARENA_WORLD = 249;
/** The base pad's seven buffs (Resource/Arena.lua). */
const PAD_BUFFS = [20, 49, 50, 52, 53, 115, 116];

function ground(x: number, z: number): Vec3 {
  const manifest = readAsset<WorldManifest>(readAsset<AssetIndex>('index.json').files['worlds/wdarena6v6/manifest.json']!);
  const side = MAP_SIZE * manifest.mpu;
  const tx = Math.floor(x / side), tz = Math.floor(z / side);
  const file = path.join(ASSETS, manifest.tiles[`${tx}_${tz}`]!);
  return [x, sampleHeight(decodeTileBin(new Uint8Array(readFileSync(file)), file), x - tx * side, z - tz * side, manifest.mpu), z];
}

/** The shortcuts, the full screen button, the status window and the buffs that `selector`'s drawing lies over ([]: clear). */
const covered = (page: Page, selector: string, byText = false): Promise<string[]> => page.evaluate(([part, text]) => {
  const element = document.querySelector(part)!;
  const range = document.createRange();
  range.selectNodeContents(element);
  const p = (text ? range : element).getBoundingClientRect();
  const others = [...document.querySelectorAll('.hud-mobile-tools > button[data-icon], .hud-mobile-tools > .hud-fullscreen, .hud-status, .hud-buff')]
    .map((e) => ({ e, q: e.getBoundingClientRect() })).filter(({ q }) => q.width > 0 && q.height > 0);
  if (p.width === 0 || others.length < 20) return [`not drawn: ${part} ${p.width}, ${others.length} others`];
  return others.filter(({ q }) => Math.min(p.right, q.right) - Math.max(p.x, q.x) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.y, q.y) > 0.5)
    .map(({ e }) => e.getAttribute('aria-label') ?? e.className);
}, [selector, byText] as const);

/** custom (owner 2026-12-23): the own team as the World sends it: hurt, low, dead, away and left. */
const TEAM = (['Webby:here:180:265:4:2', 'Blouflash:here:9400:10000:6:1', 'LongestNameInUse:here:1900:12000:1:12', 'Mocha:dead:0:8000:0:3',
  'Kuya:away:0:0:1:0', 'Santi:left:0:0:0:4']).map((line, i) => {
  const [name, status, hp, hpMax, kills, deaths] = line.split(':') as [string, 'here' | 'dead' | 'away' | 'left', string, string, string, string];
  return { playerId: i === 0 ? SELF_PLAYER.playerId : 9000 + i, name, status, hp: Number(hp), hpMax: Number(hpMax), kills: Number(kills), deaths: Number(deaths) };
});

/** What of the screen the element of `selector` lies over ([]: clear): the windows, the buffs, the shortcuts, the plate, the chat. */
const teamOver = (page: Page): Promise<string[]> => page.evaluate(() => {
  const p = document.querySelector('.hud-arena-team')!.getBoundingClientRect();
  if (p.width === 0 || p.bottom > innerHeight) return ['not drawn whole'];
  return ['.hud-status', '.hud-buff', '.hud-mobile-tools > button[data-icon]', '.hud-arena-plate', '.hud-neuz-chat', '.hud-taskbar-strip', '.hud-arena-result', '.hud-quest-tracker']
    .filter((selector) => [...document.querySelectorAll(selector)].some((e) => {
      const range = document.createRange();
      range.selectNodeContents(e);
      const q = (selector === '.hud-arena-result' ? range : e).getBoundingClientRect();
      return q.width > 0 && q.height > 0 && Math.min(p.right, q.right) - Math.max(p.x, q.x) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.y, q.y) > 0.5;
    }));
});

/** The scoreboard's parts whose words do not fit in them ([]: all do), or that meet each other. */
const boardCut = (page: Page): Promise<string[]> => page.evaluate(() => {
  const cut = ['.hud-arena-side', '.hud-arena-middle', '.hud-arena-sub'].flatMap((selector) => [...document.querySelectorAll<HTMLElement>(selector)])
    .filter((e) => e.offsetWidth > 0 && (e.scrollWidth > e.clientWidth || e.scrollHeight > e.clientHeight)).map((e) => `${e.className}: ${e.textContent}`);
  for (const side of document.querySelectorAll('.hud-arena-side')) {
    const [a, b] = ['.arena-side-name', '.arena-side-kills'].map((e) => side.querySelector(e)!.getBoundingClientRect()).sort((p, q) => p.x - q.x);
    if (b!.x - a!.right < 3) cut.push(`${side.textContent}: ${b!.x - a!.right} px between the name and the kills`);
  }
  return cut;
});

/** Scout's six enemies: two on the map beside the player, the others past its edges. */
const ENEMIES = ([[820, 560], [765, 500], [990, 522], [1080, 640], [600, 536], [800, 390]] as const).map(([x, z], i) => ({ playerId: 9100 + i, x, z }));

/** The controls and windows the Arena skill's button lies over ([]: clear and drawn whole). */
const skillOver = (page: Page): Promise<string[]> => page.evaluate(() => {
  const p = document.querySelector('.arena-skill')!.getBoundingClientRect();
  if (p.width === 0 || p.right > innerWidth || p.bottom > innerHeight || p.y < 0) return ['not drawn whole'];
  return ['.hud-auto-button', '.hud-quick-slot', '.hud-attack', '.hud-jump', '.hud-action-trigger', '.hud-navigator', '.hud-mobile-tools > button[data-icon]', '.hud-neuz-chat',
    '.hud-taskbar-strip', '.hud-arena-team', '.hud-arena-plate', '.hud-bar-fold'].filter((selector) => [...document.querySelectorAll(selector)].some((e) => {
    const q = e.getBoundingClientRect();
    return q.width > 0 && q.height > 0 && Math.min(p.right, q.right) - Math.max(p.x, q.x) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.y, q.y) > 0.5;
  }));
});

const SIZES = [
  { name: 'pixel', phone: true, size: null }, { name: 'iphone-se', phone: true, size: { width: 667, height: 375 } },
  { name: '1280', phone: false, size: { width: 1280, height: 720 } }, { name: '1024', phone: false, size: { width: 1024, height: 768 } },
  { name: '1600', phone: false, size: { width: 1600, height: 900 } },
];

for (const { name, phone, size } of SIZES) {
  test(`a match on the arena map, ${name}: the plate, LOCKED and the death line in the clear`, async ({ page }, info) => {
    test.skip((info.project.use.hasTouch === true) !== phone, 'the other device');
    if (size !== null) await page.setViewportSize(size);
    const at = ground(790, 536);
    const script = createWorldScript({
      playerObjectId: SELF_ID, worldId: ARENA_WORLD, pos: at,
      self: writeAddSelf(SELF_ID, { ...self, pos: at, angle: 90, player: { ...SELF_PLAYER, own: newVagrantOwn() } }), others: [],
    });
    const gateway = await playGateway(page, script);
    await enterFlaris(page);
    await expect(page.locator('.world')).toHaveAttribute('data-world-id', String(ARENA_WORLD));
    const shot = (step: string) => page.screenshot({ path: info.outputPath(`${name}-${step}.png`) });
    const push = (...messages: Parameters<typeof script.later>[0]) => gateway.pushCache(script.later(messages));
    const lock = page.locator('.hud-arena-lock'), line = page.locator('.hud-arena-result'), score = page.locator('.hud-arena-score');
    const plateClear = async () => {
      expect(await covered(page, '.hud-arena-plate')).toEqual([]);
      expect(await boardCut(page)).toEqual([]);
    };

    // PREPARING
    push(
      writeArenaLock(SELF_ID, { locked: true }), writeArenaTeams(SELF_ID, { teams: [{ playerId: SELF_PLAYER.playerId, team: 0 }] }),
      ...PAD_BUFFS.map((id) => writeSetSkillState(SELF_ID, SELF_ID, 1, id, 10, 300_000)),
      writeArenaState(SELF_ID, { phase: 'prep', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 0 }),
    );
    await expect(page.locator('.hud-arena-sub')).toContainText('Preparing · you are Team A', ON_FRAMES);
    await expect(lock).toBeVisible();
    await expect(page.locator('.hud-buff')).toHaveCount(PAD_BUFFS.length, ON_FRAMES);
    await plateClear();
    await shot('1-preparing');

    // no kill yet: the longest line under the scores
    push(writeArenaState(SELF_ID, { phase: 'live', myTeam: 0, score: [0, 0], swapped: false, sincePhaseMs: 0, sinceLiveMs: 94_000 }));
    await expect(page.locator('.hud-arena-sub')).toHaveText('No kills yet: forfeit vote at 2:00', ON_FRAMES);
    await plateClear();

    // live, two-figure scores
    push(writeArenaState(SELF_ID, { phase: 'live', myTeam: 0, score: [12, 10], swapped: false, sincePhaseMs: 0, sinceLiveMs: 372_000 }));
    await expect(score.locator('.arena-side-kills')).toHaveText(['12', '10'], ON_FRAMES);
    await expect(page.locator('.hud-arena-sub')).toBeHidden();
    const plate = (await page.locator('.hud-arena-plate').boundingBox())!; // owner 2026-12-23: "smaller and more discreet"
    expect(plate.height).toBeLessThanOrEqual(phone ? 18 : 22);
    expect(plate.width).toBeLessThanOrEqual(phone ? 168 : 222);
    await plateClear();

    // the own team at the left, under the status window; folded to its title with a press
    const team = page.locator('.hud-arena-team');
    push(writeArenaRoster(SELF_ID, { members: TEAM }));
    await expect(team.locator('.arena-team-row')).toHaveCount(6, ON_FRAMES);
    await expect.poll(() => teamOver(page)).toEqual([]);
    await page.addStyleTag({ content: '#overlay { visibility: hidden !important; }' }); // the developers' numbers, not in players' builds
    await shot('3-team');
    const open = (await team.boundingBox())!.height;
    await team.locator('.arena-team-fold').click();
    await expect(team.locator('.arena-team-list')).toBeHidden();
    expect((await team.boundingBox())!.height).toBeLessThan(open / 3);
    await expect(team.locator('.arena-team-mic')).toBeVisible();
    await shot('4-folded');
    await team.locator('.arena-team-fold').click();
    await expect(team.locator('.arena-team-list')).toBeVisible();

    // Scout: a press (a computer: V) asks the World; the team's cooldown starts, and the enemies ping on the Navigator for 3 s
    const skill = page.locator('.arena-skill'), pings = page.locator('.navigator-ping');
    await expect(skill).toHaveAttribute('data-state', 'ready');
    expect(await skillOver(page)).toEqual([]);
    await shot('6-ready');
    if (phone) await skill.tap(); else await page.keyboard.press('v');
    await expect.poll(() => sentOf(gateway, PacketType.ARENA_SKILL).map((s) => decodeWorldPacket(s.body))).toEqual([{ type: 'arenaSkill', skill: 1 }]);
    push(writeArenaSkill(SELF_ID, { skill: 1, leftMs: 180_000, coolMs: 180_000, by: 'Webby' }), writeArenaPings(SELF_ID, { leftMs: 60_000, enemies: ENEMIES }));
    await expect(pings).toHaveCount(ENEMIES.length, ON_FRAMES);
    await expect(skill).toHaveAttribute('data-state', 'cooling');
    await expect(skill.locator('.arena-skill-left')).toHaveText(/^(3:00|2:\d\d)$/);
    const spots = await page.evaluate(() => {
      const map = document.querySelector('.navigator-map')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.navigator-ping')].map((e) => {
        const { x, y } = e.getBoundingClientRect();
        return { in: x > map.x && x < map.right && y > map.y && y < map.bottom, off: e.hasAttribute('data-off'), east: x > map.x + map.width / 2 };
      });
    });
    expect(spots.map((s) => s.in)).toEqual(ENEMIES.map(() => true));
    expect(spots.map((s) => s.off)).toEqual([false, false, true, true, true, true]);
    expect(spots.map((s) => s.east)).toEqual([true, false, true, true, false, true]);
    await shot('5-scout');
    push(writeArenaPings(SELF_ID, { leftMs: 1, enemies: ENEMIES }));
    await expect(pings).toHaveCount(0, ON_FRAMES);
    push(writeArenaSkill(SELF_ID, { skill: 1, leftMs: 0, coolMs: 180_000, by: '' }));
    await expect(skill).toHaveAttribute('data-state', 'ready');

    // the own death: one line, clear of the shortcuts, the plate and the badge; no word of Lodestar
    await recordHudTexts(page);
    push(writeMoverDeath(SELF_ID, SELF_ID, OBJMSG_DAMAGE));
    await expect(line).toHaveText('You died: back in your base in 5 seconds.', ON_FRAMES);
    expect(await covered(page, '.hud-arena-result', true)).toEqual([]);
    const [top, bottom] = await page.evaluate(() => ['.hud-arena-result', '.hud-arena-plate'].map((e) => document.querySelector(e)!.getBoundingClientRect()))
      .then(([l, b]) => [l!.y, b!.y + b!.height]);
    expect(top).toBeGreaterThanOrEqual(bottom!);
    expect(await teamOver(page)).toEqual([]);
    await shot('2-death');
    await expect(skill).toHaveAttribute('data-state', 'waiting'); // nobody uses it dead
    expect((await hudTexts(page))!.lines).toEqual(['You died: back in your base in 5 seconds.']);
    expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
  });
}
