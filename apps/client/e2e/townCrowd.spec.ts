// 2026-11-27 (owner: "a lot of players are experiencing lags, glitchings and total fps drops"): the frame in a town as the
// town bots fill it. frameRate.spec.ts measures a crowd of nine; Flaris holds up to a hundred characters in view, in
// gear, half of them with a wing cape (a quarter of those with four cards, their wisps), half of them walking, some with
// a shop open. Webby stands on the square among them. Read: the fps and the frame's own work (the Stats panel's), the
// page's own frame times (median, 95th percentile, the longest, and how many took over 50 ms: the stutters a player
// feels), draw calls and triangles; at full speed and with the CPU 4x slower (a phone); then 40 more players arrive at
// once (a crowd walking into view) and the longest frame after it is read.
//
// Measured on the owner's laptop (Ryzen 7 5700U), before and after the day's fixes, a crowd of 100:
//   before: 22.6 fps (31 ms of work a frame) at full speed, 2.6 fps at a phone's speed, and the page froze after;
//           a crowd of 40 with the carded capes: 6.4 fps (143 ms)
//   after:  60 fps (10 ms) at full speed, 11 fps at a phone's speed; the carded 40: 39 fps (14 ms)
// `npm run test:perf:client -- townCrowd` (CROWD=n for another crowd, CARDS=0 for capes without cards; 2026-11-27
// WEAPONS=1 for glowing swords, PROFILE=1 for the costliest functions, DISPLAY_OPTIONS=light for the Video page's light
// options: docs/2026-11-27-display-options.md). 2026-11-28 (graphics-presets, docs/2026-11-28-graphics-presets.md):
// GRAPHICS=0..4 enters at that Graphics step (a phone's values: this page is a Pixel 7's), FAR=1 puts half the crowd
// 20 to 60 m out (Detail's distances), FIGHT=1 has a third of the crowd use a skill on ten monsters, near and far
// (Effects), every WALK_EVERY_MS.

import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import type { AddedMover, Vec3, WornPart } from '@flyffweb/protocol';
import { AttackFlag } from '@flyffweb/protocol';
import {
  createWorldScript, writeAddMonster, writeAddPlayer, writeAddSelf, writeDamage, writeDestPos, writeUseSkill,
} from '@flyffweb/testkit';
import type { ScriptMessage } from '@flyffweb/testkit';
import type { ClientPerf } from '../src/testHooks';
import { wingMixCode } from '../src/world/items/wingCards';
import { presetValues } from '../src/world/options/gameOptions';
import type { GraphicsStep } from '../src/world/options/gameOptions';
import { Sut } from '../src/world/sim/constants';
import {
  BASE, FEMALE_VAGRANT, MADRIGAL, MALE_VAGRANT, MI_FEMALE, MI_MALE, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, groundAt,
  aibatt, playGateway, self,
} from './worldHarness';

const CROWD = Number(process.env.CROWD ?? 100);
const CARDS = process.env.CARDS !== '0';
/**
 * 2026-11-27 (display-options): WEAPONS=1 arms every third townie with a +10 sword (its glow, weaponGlow.ts);
 * DISPLAY_OPTIONS=light enters with the Video page's light options (every name but the own and every glow off,
 * Characters, Resolution and Object Range Low), or DISPLAY_OPTIONS='{"showOthersName":false}' with those options
 * (options/gameOptions.ts).
 */
const WEAPONS = process.env.WEAPONS === '1';
const LIGHT = {
  showOthersName: false, showMonsterName: false, showPetName: false, myItemGlow: false, othersItemGlow: false, crowd: 2,
  resolution: 2, objectRange: 2,
};
/** 2026-11-28 (graphics-presets): GRAPHICS=0..4, the step the page enters at (a phone's values). */
const GRAPHICS = process.env.GRAPHICS === undefined || process.env.GRAPHICS === '' ? null : Number(process.env.GRAPHICS) as GraphicsStep;
const DISPLAY: Record<string, unknown> | null = process.env.DISPLAY_OPTIONS === undefined || process.env.DISPLAY_OPTIONS === ''
  ? (GRAPHICS === null ? null : { graphics: GRAPHICS, ...presetValues(GRAPHICS, true) })
  : process.env.DISPLAY_OPTIONS === 'light' ? LIGHT : JSON.parse(process.env.DISPLAY_OPTIONS) as Record<string, unknown>;
const FAR = process.env.FAR === '1';
const FIGHT = process.env.FIGHT === '1';
/** FIGHT=1: the monsters' ids, and Flurry (a Vagrant's skill, skills.spec.ts) as the skill used. */
const MONSTER_BASE_ID = 30_000;
const MONSTERS = 10;
const FLURRY = 2;
/** II_WEA_SWO_WOODEN, worn on PARTS_RWEAPON. */
const SWORD = 21;
const PARTS_RWEAPON = 10;
const ARRIVALS = 40;
const PHONE_CPU = 4;
const SETTLE_MS = 6_000;
const SAMPLE_MS = 4_000;
const WALK_EVERY_MS = 1_500;
/** At full speed the crowd keeps this many frames a second at least. */
const TARGET_FPS = 30;
const PARTS_CLOAK = 8;
const WING_CAPES = [20250, 20251, 20252, 20253, 20254, 20255, 20256, 20257, 20258, 20259, 20260];

/** groundAt reads the asset index and a tile each call: kept, as the walks ask for the same spots again and again. */
const heights = new Map<string, number>();
function ground(x: number, z: number): Vec3 {
  const key = `${x.toFixed(2)},${z.toFixed(2)}`;
  let y = heights.get(key);
  if (y === undefined) {
    y = groundAt(x, z);
    heights.set(key, y);
  }
  return [x, y, z];
}

const clothes = (female: boolean): WornPart[] =>
  female ? FEMALE_VAGRANT : MALE_VAGRANT.map((itemId, i) => ({ part: [2, 4, 5][i]!, itemId, flag: 0 }));

/** A spot `i` of a spiral round the square, from 3 m to about 25 m out; with FAR=1 every other one 20 to 60 m out. */
function spot(i: number): Vec3 {
  const r = FAR && i % 2 === 0 ? 20 + 40 * Math.sqrt(i / CROWD) : 3 + 22 * Math.sqrt(i / 140);
  const a = i * 2.39996;
  return ground(SQUARE[0] + r * Math.sin(a), SQUARE[2] + r * Math.cos(a));
}

/** FIGHT=1: monster `k`, the first half 8 to 20 m from the square, the others 35 to 60 m. */
function monster(k: number): AddedMover {
  const r = k < MONSTERS / 2 ? 8 + (12 * k) / (MONSTERS / 2) : 35 + (25 * (k - MONSTERS / 2)) / (MONSTERS / 2);
  const a = k * 1.7;
  return { ...aibatt, objectId: MONSTER_BASE_ID + k, pos: ground(SQUARE[0] + r * Math.sin(a), SQUARE[2] + r * Math.cos(a)) };
}

function townie(i: number): AddedMover {
  const objectId = 20_000 + i;
  const female = i % 2 === 1;
  const worn: WornPart[] = clothes(female);
  if (i % 2 === 0) {
    const mix = CARDS && i % 4 === 0 ? [1, 1, 1, 1] : [0, 0, 0, 0];
    worn.push({ part: PARTS_CLOAK, itemId: WING_CAPES[i % WING_CAPES.length]!, flag: 0, option: wingMixCode(mix) << 8 });
  }
  if (WEAPONS && i % 3 === 0) worn.push({ part: PARTS_RWEAPON, itemId: SWORD, flag: 0, option: 10 });
  return {
    ...BASE, index: female ? MI_FEMALE : MI_MALE, pos: spot(i), angle: (i * 37) % 360, objectId, isPlayer: true,
    player: {
      ...SELF_PLAYER, self: false, sex: female ? 1 : 0, name: `Townie${i}`, playerId: objectId, hairMesh: female ? 2 : 0,
      equipmentObjectIds: [], worn, shopTitle: i % 10 === 5 ? `Cheap stuff ${i}` : '',
    },
  };
}

interface Frames { median: number; p95: number; max: number; over50: number; count: number }
interface Reading extends Frames { fps: number; cpuMs: number; drawCalls: number; triangles: number }

const perfOf = (page: Page): Promise<ClientPerf> => page.evaluate(() => window.__client!.perf());

/** The page's own animation frames over `ms`: their times. */
async function frames(page: Page, ms: number): Promise<Frames> {
  const deltas = await page.evaluate((ms) => new Promise<number[]>((resolve) => {
    const out: number[] = [];
    let last = performance.now();
    const end = last + ms;
    const step = (now: number): void => {
      out.push(now - last);
      last = now;
      if (now < end) requestAnimationFrame(step); else resolve(out);
    };
    requestAnimationFrame(step);
  }), ms);
  const sorted = [...deltas].sort((a, b) => a - b);
  const at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
  return { median: at(0.5), p95: at(0.95), max: sorted.at(-1)!, over50: deltas.filter((d) => d > 50).length, count: deltas.length };
}

async function read(page: Page): Promise<Reading> {
  const f = await frames(page, SAMPLE_MS);
  const p = await perfOf(page);
  return { ...f, fps: p.fps, cpuMs: p.cpuMs ?? 0, drawCalls: p.drawCalls ?? 0, triangles: p.triangles ?? 0 };
}

/** 2026-11-27 (weapon glow): PROFILE=1 prints the page's 25 costliest functions (self time) over 3 s at full speed. */
const PROFILE = process.env.PROFILE === '1';

interface ProfileNode { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; hitCount?: number }

async function profile(cdp: CDPSession): Promise<void> {
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
  await cdp.send('Profiler.start');
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  const { profile: p } = await cdp.send('Profiler.stop') as unknown as { profile: { nodes: ProfileNode[] } };
  const self = new Map<string, number>();
  let total = 0;
  for (const node of p.nodes) {
    const hits = node.hitCount ?? 0;
    total += hits;
    const { functionName, url, lineNumber } = node.callFrame;
    const key = `${functionName || '(anonymous)'} ${url.split('/').pop()?.split('?')[0] ?? ''}:${lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + hits);
  }
  const top = [...self].sort((a, b) => b[1] - a[1]).slice(0, 25);
  console.log(top.map(([key, hits]) => `    ${((100 * hits) / total).toFixed(1).padStart(5)}%  ${key}`).join('\n'));
}

const line = (name: string, r: Reading): string => `${name}: ${r.fps.toFixed(1)} fps (cpu ${r.cpuMs.toFixed(1)} ms), frames `
  + `median ${r.median.toFixed(1)} / p95 ${r.p95.toFixed(1)} / max ${r.max.toFixed(0)} ms, ${r.over50} of ${r.count} over 50 ms, `
  + `draws ${r.drawCalls}, triangles ${r.triangles}`;

test(`a town crowd of ${CROWD}: the frame standing among them, and as more arrive`, { tag: '@perf' }, async ({ page }) => {
  test.setTimeout(240_000);
  const crowd = Array.from({ length: CROWD }, (_, i) => townie(i));
  const arrivals = Array.from({ length: ARRIVALS }, (_, i) => townie(CROWD + i));
  const monsters = FIGHT ? Array.from({ length: MONSTERS }, (_, k) => monster(k)) : [];
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
    others: [...crowd.map((p) => writeAddPlayer(p.objectId, p)), ...monsters.map((m) => writeAddMonster(m.objectId, m))],
  });
  // 2026-11-28 (graphics-presets): FIGHT=1, two of three of the standing (even) townies fight: a third of the crowd
  const fighters = FIGHT ? crowd.filter((_, i) => i % 2 === 0 && i % 6 !== 4) : [];
  if (FIGHT) console.log(`  fight: ${fighters.length} players on ${monsters.length} monsters`);
  if (FAR) console.log('  far: half the crowd 20 to 60 m out');
  // half the crowd walks: one of 8 spots round its own every WALK_EVERY_MS, as the bots stroll (the heights first)
  const walkers = crowd.filter((_, i) => i % 2 === 1);
  const rings = walkers.map((p) => Array.from({ length: 8 }, (_, j) =>
    ground(p.pos[0] + 4 * Math.sin((j * Math.PI) / 4), p.pos[2] + 4 * Math.cos((j * Math.PI) / 4))));
  // 2026-11-27 (display-options): the Video page's options as a player who set them would enter with
  if (DISPLAY !== null) {
    await page.addInitScript((options) => localStorage.setItem('flyffweb.gameOptions', JSON.stringify(options)), DISPLAY);
    console.log(`  display options: ${JSON.stringify(DISPLAY)}`);
  }
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await page.waitForTimeout(SETTLE_MS);

  let tick = 0;
  const walk = setInterval(() => {
    tick++;
    const messages: ScriptMessage[] = walkers.map((p, k) => writeDestPos(p.objectId, rings[k]![(tick + k) % 8]!, true));
    // FIGHT=1: each fighter uses Flurry on its monster, which takes a blow (its hit banner and number)
    fighters.forEach((p, k) => {
      const target = monsters[k % monsters.length]!.objectId;
      messages.push(writeUseSkill(p.objectId, FLURRY, 3, target, Sut.NORMAL, 1), writeDamage(target, p.objectId, 5, AttackFlag.MELEESKILL));
    });
    try { gateway.pushCache(script.later(messages)); } catch { /* the page is gone */ }
  }, WALK_EVERY_MS);

  try {
    const cdp = await page.context().newCDPSession(page);
    await page.waitForTimeout(2_000);
    const full = await read(page);
    console.log(line('  full speed', full));
    // 2026-11-27 (weapon glow): the weapons glowing, at most GLOW_LIMITS' (options/gameOptions.ts)
    if (WEAPONS) console.log(`  weapons glowing: ${(await page.evaluate(() => window.__client!.display!()))?.glows ?? '?'}`);
    if (PROFILE) await profile(cdp);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: PHONE_CPU });
    await page.waitForTimeout(2_000);
    const phone = await read(page);
    console.log(line(`  CPU ${PHONE_CPU}x slower`, phone));
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.waitForTimeout(2_000);

    const after = frames(page, SAMPLE_MS);
    gateway.pushCache(script.later(arrivals.map((p) => writeAddPlayer(p.objectId, p))));
    const arrived = await after;
    const p = await perfOf(page);
    const lines = [
      `  ${ARRIVALS} arrive at once: frames median ${arrived.median.toFixed(1)} / p95 ${arrived.p95.toFixed(1)} / max `
        + `${arrived.max.toFixed(0)} ms, ${arrived.over50} of ${arrived.count} over 50 ms`,
      `  renderer: ${JSON.stringify(p.renderer)}, heap ${((p.jsHeapBytes ?? 0) / 1048576).toFixed(0)} MB`,
    ];
    console.log(lines.join('\n'));
    test.info().annotations.push({ type: 'town crowd', description: [line('full speed', full), line('phone', phone), ...lines].join(' | ') });
    expect(p.errors).toEqual([]);
    // 2026-11-28 (graphics-presets): Frame Rate 30 holds the page at 30 at most
    expect(full.fps, 'full speed').toBeGreaterThanOrEqual(DISPLAY?.frameRate === 0 ? TARGET_FPS * 0.9 : TARGET_FPS);
    // the page never stood still: the old frame loop froze a phone for seconds in such a crowd
    expect(phone.max, `CPU ${PHONE_CPU}x slower, the longest frame`).toBeLessThan(1_000);
  } finally {
    clearInterval(walk);
  }
});
