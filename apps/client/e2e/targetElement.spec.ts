// 2026-12-09 (owner, "Element icon on monsters names are distorted"): the clicked monster's element on the top target bar,
// on the desktop (clicks) and as a phone (taps, the bar at .7), as V15 draws it (WndWorld.cpp:2905-2917): one 16 px frame
// of Icon_MonElemantkind (frame eElementType - 1) at 1.5 times, 24 px, at the gauge's left, 25 px over its top; none for a
// monster of no element. The picture is 128 x 16 (five frames, then nothing): sized as five frames only (120 px), each
// frame was squeezed to 15 px and the box showed a narrow icon and part of the next one. Webby stands in Flaris's square
// with a monster of each element. Pictures of the bar go to the test's output folder, and to TARGET_SHOTS when that is set.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import type { Vec3 } from '@flyffweb/protocol';
import { createWorldScript, writeAddMonster, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SQUARE, aibatt, enterFlaris, groundAt, playGateway, self, tapMover } from './worldHarness';

test.setTimeout(150_000);

const SHOTS = process.env.TARGET_SHOTS; // a folder: copies of the pictures, when it is set
const at = (x: number, z: number): Vec3 => [x, groundAt(x, z), z];
const isPhone = (): boolean => test.info().project.use.hasTouch === true;

/** A monster of each element in the game data's movers (`eElementType`: 1 fire, 2 water, 3 electricity, 4 wind, 5 earth). */
const MONSTERS = [
  { element: 1, label: 'fire', index: 28, name: /^Small Pukepuke </ },
  { element: 2, label: 'water', index: 32, name: /^Small Doridoma </ },
  { element: 3, label: 'electricity', index: 24, name: /^Small Burudeng </ },
  { element: 4, label: 'wind', index: 20, name: /^Small Aibatt </ },
  { element: 5, label: 'earth', index: 29, name: /^Pukepuke </ },
  { element: 0, label: 'none', index: 134, name: /^Small Froziest </ },
].map((monster, i) => ({ ...monster, objectId: 9401 + i, pos: at(6961.5 + 2.6 * i, 3321) }));

async function shot(page: Page, name: string): Promise<void> {
  const box = (await page.locator('.hud-target').boundingBox())!;
  const clip = { x: Math.max(0, box.x - 8), y: 0, width: box.width + 16, height: box.y + box.height + 8 };
  const file = test.info().outputPath(`${isPhone() ? 'phone' : 'desktop'}-${name}.png`);
  await page.screenshot({ path: file, clip });
  if (SHOTS !== undefined) {
    fs.mkdirSync(SHOTS, { recursive: true });
    fs.copyFileSync(file, path.join(SHOTS, path.basename(file)));
  }
}

test("the target bar's element icon: one whole frame of the strip at 1.5 times, for each element; none for no element", async ({ page }) => {
  const script = createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self),
    others: MONSTERS.map((m) => writeAddMonster(m.objectId, { ...aibatt, objectId: m.objectId, index: m.index, pos: m.pos })),
  });
  await playGateway(page, script);
  await enterFlaris(page);
  const target = page.locator('.hud-target');
  const icon = target.locator('.hud-target-element');

  for (const monster of MONSTERS) {
    await tapMover(page, monster.objectId);
    await expect(target.locator('.hud-target-name')).toHaveText(monster.name, ON_FRAMES);
    if (monster.element === 0) {
      await expect(icon).toBeHidden();
      await shot(page, monster.label);
      continue;
    }
    await expect(icon).toBeVisible();
    await page.waitForTimeout(200);
    await shot(page, monster.label);
    const drawn = await icon.evaluate(async (el) => {
      const style = getComputedStyle(el), bar = el.parentElement!.getBoundingClientRect(), box = el.getBoundingClientRect();
      // the picture itself: the strip's size must be its own size at 1.5 times, or the frames drift and squeeze
      const url = /url\("?(.*?)"?\)/.exec(style.backgroundImage)![1]!;
      const picture = new Image();
      picture.src = url;
      await picture.decode();
      return {
        size: style.backgroundSize, position: style.backgroundPosition, rendering: style.imageRendering,
        box: [(el as HTMLElement).offsetWidth, (el as HTMLElement).offsetHeight],
        picture: [picture.naturalWidth, picture.naturalHeight],
        // on the screen, in the bar's own pixels (the phone's bar is scaled): its left and top over the bar's
        scale: box.width / (el as HTMLElement).offsetWidth, left: (box.x - bar.x) / (bar.width / 200), top: (box.y - bar.y) / (bar.width / 200),
      };
    });
    expect(drawn.picture).toEqual([128, 16]);
    expect(drawn.size).toBe(`${drawn.picture[0] * 1.5}px ${drawn.picture[1] * 1.5}px`);
    expect(drawn.position).toBe(`${-(monster.element - 1) * 24}px 0px`);
    expect(drawn.box).toEqual([24, 24]);
    // smoothly scaled, as V15's RenderTexture (D3DTEXF_LINEAR)
    expect(drawn.rendering).toBe('auto');
    // at ( x, 30 - 25 ): the gauge's left, 5 px down
    expect(drawn.left).toBeCloseTo(0, 1);
    expect(drawn.top).toBeCloseTo(5, 1);
    expect(drawn.scale).toBeCloseTo(isPhone() ? 0.7 : 1, 2);
  }
});
