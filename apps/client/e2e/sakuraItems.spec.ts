// custom (owner 2026-12-27): the looks from Sakura 2.0 (tools/sakura_items.ts), worn by players in a row in front of
// Webby: the 19 fashion sets on both bodies, the 29 weapon and shield skins over a plain weapon of their kind, the 15 wing
// capes seen from behind, and the six mounts, standing and running. Every model has to be asked for and none may fail;
// each test leaves pictures to look at. The items are Resource-only: without the gear sync the tests are skipped.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { AssetIndex, WebItemModel, WebItemProp } from '@flyffweb/formats';
import type { AddedMover, Vec3, WornPart } from '@flyffweb/protocol';
import { createWorldScript, writeAddPlayer, writeAddSelf, writeMoverMoved, writeSetSkillState } from '@flyffweb/testkit';
import {
  ANILOOP_LOOP, BASE, FEMALE_VAGRANT, MADRIGAL, MALE_VAGRANT, MI_FEMALE, MI_MALE, MTI_RUN, OBJSTA_FMOVE, ON_FRAMES, SELF_ID,
  SQUARE, SELF_PLAYER, enterFlaris, groundAt, playGateway, readAsset, self,
} from './worldHarness';

test.setTimeout(150_000);
test.use({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 });

const catalogue = <T>(key: string): T => readAsset<T>(readAsset<AssetIndex>('index.json').files[key]!);
const props = catalogue<WebItemProp[]>('data/itemProps.json').filter((p) => p.id >= 21200 && p.id <= 21459);
const worn = new Map(catalogue<WebItemModel[]>('data/items.json').map((item) => [item.id, item]));
const [CLOAK, LEFT, RIGHT, SHIELD, MAIN_SKIN, OFF_SKIN] = [8, 9, 10, 11, 17, 18];
/** A plain weapon of each kind a skin goes over (`referTarget1`). */
const PLAIN: Readonly<Record<number, number>> = {
  2: 21, 3: 81, 5: 331, 6: 231, 16: 2001, 1002: 128, 1003: 137, 1004: 181, 1007: 281, 1011: 381, 1012: 431,
};

const clothes = (female: boolean): WornPart[] =>
  (female ? FEMALE_VAGRANT : MALE_VAGRANT.map((itemId, i) => ({ part: [2, 4, 5][i]!, itemId, flag: 0 })));
const part = (at: number, itemId: number): WornPart => ({ part: at, itemId, flag: 0 });

interface Worn { name: string; female: boolean; worn: WornPart[] }

/** Players side by side in front of Webby, who stands in the gap in their middle, turned to `angle` (180 faces the camera, 0 shows the back). */
function row(people: readonly Worn[], angle: number, spacing = 1.1, ahead = 1): AddedMover[] {
  return people.map((p, i): AddedMover => {
    const side = i < people.length / 2 ? i - Math.ceil(people.length / 2) : i - Math.ceil(people.length / 2) + 1;
    const x = SQUARE[0] - side * spacing, z = SQUARE[2] - ahead;
    const pos: Vec3 = [x, groundAt(x, z), z];
    return {
      ...BASE, index: p.female ? MI_FEMALE : MI_MALE, pos, angle, objectId: 9200 + i, isPlayer: true,
      player: {
        ...SELF_PLAYER, self: false, sex: p.female ? 1 : 0, name: p.name.slice(0, 20), playerId: 9200 + i, hairMesh: p.female ? 2 : 0,
        equipmentObjectIds: [], worn: p.worn,
      },
    };
  });
}

/** Enters the world with `players`, and gives the models asked for and how to take a picture. */
async function stage(page: Page, players: readonly AddedMover[]) {
  const asked = new Set<string>();
  page.on('request', (request) => { const m = /\/models\/([a-z0-9_]+)\.[^/]*glb/i.exec(request.url()); if (m) asked.add(`models/${m[1]}.glb`); });
  await page.addInitScript(() => localStorage.setItem('flyffweb.gameOptions',
    JSON.stringify({ graphics: 'custom', resolution: 0, crowd: 0, objectRange: 1 })));
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
    others: players.map((p) => writeAddPlayer(p.objectId, p)),
  });
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await page.addStyleTag({ content: '#overlay, .hud, [class^="hud-"] { visibility: hidden !important; }' });
  await page.mouse.move(800, 300);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, -240); // closer
  await page.waitForTimeout(300);
  const shot = async (name: string): Promise<void> => {
    const at = await page.evaluate((ids) => ids.map((id) => window.__client!.screenOf(id)), players.map((p) => p.objectId));
    const seen = at.filter((p): p is [number, number] => p !== null);
    const view = page.viewportSize()!;
    const [left, right] = [Math.min(...seen.map((p) => p[0])) * view.width - 110, Math.max(...seen.map((p) => p[0])) * view.width + 110];
    const middle = (seen.reduce((sum, p) => sum + p[1], 0) / seen.length) * view.height;
    const x = Math.max(0, left), y = Math.max(0, middle - 240);
    await page.screenshot({ path: test.info().outputPath(`${name}.png`),
      clip: { x, y, width: Math.min(view.width, right) - x, height: Math.min(view.height - y, 560) } });
  };
  const errors = async () => (await page.evaluate(() => window.__client!.stats())).errors;
  return { asked, script, gateway, shot, errors };
}

const chunks = <T>(list: readonly T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

test.beforeEach(() => {
  test.skip(props.length === 0, 'the catalog lacks the items: run tools/sync_resource_gear_catalog.ts');
  test.skip(test.info().project.use.hasTouch === true, 'the same drawing as on the desktop');
});

/* ---- the fashion sets ---- */
const boxes = props.filter((p) => p.kind3 === 50 && (p.id < 21380 || p.id >= 21410)); // the mounts are of that kind too
const outfits = boxes.map((box, i): Worn => ({
  name: box.name, female: box.name.endsWith('(F)'),
  worn: [
    // a set without shoes (the Mizu Yukata) is worn over the Vagrant's
    ...clothes(box.name.endsWith('(F)')),
    ...props.filter((p) => p.id < box.id && p.id >= box.id - 4 && p.id > (boxes[i - 1]?.id ?? 21239)).map((p) => part(p.part, p.id)),
  ],
}));
for (const [n, people] of chunks(outfits, 7).entries()) {
  test(`fashion sets ${n + 1}: ${people[0]!.name} to ${people.at(-1)!.name}`, async ({ page }) => {
    const { asked, shot, errors } = await stage(page, row(people, 180));
    const wanted = people.flatMap((p) => p.worn.slice(3).map((w) => worn.get(w.itemId)![p.female ? 'female' : 'male']!));
    await expect.poll(() => wanted.filter((key) => !asked.has(key)), ON_FRAMES).toEqual([]);
    await page.waitForTimeout(1500);
    await shot('worn');
    expect(await errors()).toEqual([]);
  });
}

/* ---- the skins ---- */
const armed = props.filter((p) => p.kind3 === 150).map((p, i): Worn => {
  const kind = p.referTarget1!, shield = kind === 16;
  return {
    name: p.name, female: i % 2 === 1,
    worn: [...clothes(i % 2 === 1), part(shield ? SHIELD : RIGHT, PLAIN[kind]!), part(shield ? OFF_SKIN : MAIN_SKIN, p.id)],
  };
});
for (const [n, people] of chunks(armed, 10).entries()) {
  test(`weapon and shield skins ${n + 1}: ${people[0]!.name} to ${people.at(-1)!.name}`, async ({ page }) => {
    const { asked, shot, errors } = await stage(page, row(people, 215));
    const wanted = people.map((p) => props.find((i) => i.id === p.worn.at(-1)!.itemId)!.model!);
    await expect.poll(() => wanted.filter((key) => !asked.has(key)), ON_FRAMES).toEqual([]);
    await page.waitForTimeout(1500);
    await shot('held');
    expect(await errors()).toEqual([]);
  });
}

/* ---- the capes ---- */
const caped = props.filter((p) => p.kind3 === 24).flatMap((p): Worn[] => (['male', 'female'] as const)
  .filter((_, sex) => p.sex === undefined || p.sex === sex)
  .map((body) => ({ name: p.name, female: body === 'female', worn: [...clothes(body === 'female'), part(CLOAK, p.id)] })));
for (const [n, people] of chunks(caped, 6).entries()) {
  test(`wing capes ${n + 1}: ${people[0]!.name} to ${people.at(-1)!.name}`, async ({ page }) => {
    const { asked, shot, errors } = await stage(page, row(people, 0, 1.9, 0.5));
    const wanted = people.map((p) => {
      const id = p.worn.at(-1)!.itemId;
      return props.find((i) => i.id === id)!.model ?? worn.get(id)![p.female ? 'female' : 'male']!;
    });
    await expect.poll(() => wanted.filter((key) => !asked.has(key)), ON_FRAMES).toEqual([]);
    await page.waitForTimeout(1500);
    await shot('back');
    expect(await errors()).toEqual([]);
  });
}

/* ---- the mounts ---- */
const BUFF_ITEM = 0;
/** The Grey Wolf Mount rides along in each picture: the rider's seat was made for it. */
const WOLF = { id: 20270, name: 'Grey Wolf Mount' };
const mounts = props.filter((p) => p.id >= 21400 && p.id <= 21405);
for (const [n, two] of chunks(mounts, 2).entries()) {
  const list = [WOLF, ...two];
  test(`mounts ${n + 1}: ${two.map((p) => p.name).join(', ')}`, async ({ page }) => {
    const riders = row(list.flatMap((p) => [false, true].map((female) => ({ name: p.name, female, worn: clothes(female) }))), 90, 2.3, 0.5);
    const { script, gateway, shot, errors } = await stage(page, riders);
    gateway.pushCache(script.later(riders.map((r, i) =>
      writeSetSkillState(r.objectId, r.objectId, BUFF_ITEM, list[i >> 1]!.id, 1, 999_999_999))));
    const drawn = async () => (await page.evaluate(() => window.__client!.mounts!())).filter((m) => m.drawn).length;
    await expect.poll(drawn, ON_FRAMES).toBe(riders.length);
    await page.waitForTimeout(1500);
    await shot('standing');
    gateway.pushCache(script.later(riders.map((r) => writeMoverMoved(r.objectId, {
      pos: r.pos, delta: [0, 0, 0], angle: 90, state: OBJSTA_FMOVE, stateFlag: 0, motion: MTI_RUN,
      motionEx: 0, loop: ANILOOP_LOOP, motionOption: 0, tick: 123456789n,
    }))));
    await page.waitForTimeout(350);
    await shot('running');
    expect(await errors()).toEqual([]);
  });
}
