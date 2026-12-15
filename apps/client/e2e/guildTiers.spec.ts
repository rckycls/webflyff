// custom (owner 2026-12-15, guild-buffs): the guild tiers (world/guild/guildTier.ts): the guild line over the players' heads
// in its tier's colour, on a bright map and a dark one, and drawn again when the World tells a guild's new level. With
// `GUILD_SHOTS` set to a folder, the pictures are saved there.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WorldManifest } from '@flyffweb/formats';
import { decodeTileBin } from '@flyffweb/formats';
import { sampleHeight } from '@flyffweb/scene';
import type { AddedMover, Vec3 } from '@flyffweb/protocol';
import { createWorldScript, guildMember, guildWhole, writeAddPlayer, writeAddSelf, writeAllGuilds, writeGuildLevel } from '@flyffweb/testkit';
import { EX_FLOOR_FOLDER, EX_FLOOR_WORLD } from '../src/world/dungeon/exFloorData';
import { ASSETS, BASE, MADRIGAL, MALE_VAGRANT, MI_MALE, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt, playGateway, self } from './worldHarness';

test.setTimeout(180_000);
const shots = process.env.GUILD_SHOTS;
if (shots !== undefined) test.use({ deviceScaleFactor: 2 });

/** A guild of each step: its level, its master's name and its name. */
const GUILDS = [[9, 'Pip', 'Starters'], [10, 'Lira', 'Clover'], [20, 'Tomas', 'Bakers'], [30, 'Kestrel', 'Lanterns'], [40, 'Juno', 'Hearthfire'], [50, 'Alder', 'Crownguard']] as const;
const COLORS = ['ffffff99', 'ff1e8c3a|', 'ff1f55d8|', 'ff7d2cc9|', 'ffc81d2b|', 'ffd69a00|'];

const guilds = GUILDS.map(([level, , name], i) => guildWhole(101 + i, 701 + i, name, [guildMember(701 + i, 0)], { level }));
/** The six masters in a row before Webby, `ahead` metres along z. */
const row = (at: Vec3, ahead: number, angle: number, ground: (x: number, z: number) => number): AddedMover[] =>
  GUILDS.map(([, name], i) => {
    const x = at[0] - 4.5 + 1.8 * i, z = at[2] + ahead;
    return {
      ...BASE, index: MI_MALE, pos: [x, ground(x, z), z] as Vec3, angle, objectId: 9301 + i, isPlayer: true,
      player: {
        ...SELF_PLAYER, self: false, name, playerId: 701 + i, guildId: 101 + i, equipmentObjectIds: [],
        worn: MALE_VAGRANT.map((itemId, part) => ({ part: [2, 4, 5][part]!, itemId, flag: 0 })),
      },
    };
  });

const guildLines = async (page: Page): Promise<string[]> =>
  (await page.evaluate(() => window.__client!.tags())).filter((tag) => tag.objectId !== SELF_ID)
    .sort((a, b) => a.objectId - b.objectId).map((tag) => (tag.guild ?? '').split('|').slice(1).join('|'));

async function shoot(page: Page, name: string): Promise<void> {
  if (shots === undefined) return;
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(shots, `${name}.png`) });
}

test('a guild line of each step in its tier\'s colour, and again at a guild\'s new level', async ({ page }) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
    others: row(SQUARE, -3, 0, groundAt).map((other) => writeAddPlayer(other.objectId, other)),
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, guilds)]));
  await expect.poll(async () => (await guildLines(page)).map((line, i) => line.startsWith(COLORS[i]!))).toEqual(Array(6).fill(true));
  expect((await guildLines(page)).map((line) => line.endsWith('|ffffffff'))).toEqual([false, true, true, true, true, false]);
  await shoot(page, `web-tiers-day-${test.info().project.name}`);
  // the first guild reaches level 10: every player is told, and its line turns green at once
  gateway.pushCache(script.later([writeGuildLevel(101, 10)]));
  await expect.poll(async () => (await guildLines(page))[0]).toBe('ff1e8c3a||ffffffff');
});

test('the six steps on a dark map', async ({ page }) => {
  const index: AssetIndex = JSON.parse(readFileSync(path.join(ASSETS, 'index.json'), 'utf8'));
  const file = index.files[`worlds/${EX_FLOOR_FOLDER}/manifest.json`];
  test.skip(shots === undefined || file === undefined, 'a picture only');
  const { mapSize, mpu, tiles } = JSON.parse(readFileSync(path.join(ASSETS, file!), 'utf8')) as WorldManifest;
  const side = mapSize * mpu;
  const ground = (x: number, z: number): number => {
    const tx = Math.floor(x / side), tz = Math.floor(z / side), tile = path.join(ASSETS, tiles[`${tx}_${tz}`]!);
    return sampleHeight(decodeTileBin(new Uint8Array(readFileSync(tile)), tile), x - tx * side, z - tz * side, mpu);
  };
  const at: Vec3 = [253, ground(253, 190), 190];
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: EX_FLOOR_WORLD, pos: at, self: writeAddSelf(SELF_ID, { ...self, pos: at, angle: 180 }),
    others: row(at, 3, 180, ground).map((other) => writeAddPlayer(other.objectId, other)),
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  gateway.pushCache(script.later([writeAllGuilds(SELF_ID, guilds)]));
  await expect.poll(async () => (await guildLines(page)).map((line, i) => line.startsWith(COLORS[i]!))).toEqual(Array(6).fill(true));
  await shoot(page, `web-tiers-night-${test.info().project.name}`);
});
