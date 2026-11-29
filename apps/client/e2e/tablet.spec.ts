// 2026-11-29 (owner: "check why ipads and tablets look like this", then "Phone HUD"): a tablet has the phone's HUD. Before,
// the phone's layout stopped at 1000 px wide (`(max-width: 1000px) and (pointer: coarse)`) while the touch buttons came with
// any touch screen, so an iPad or an Android tablet drew the computer's bar, chat and buffs (at a third of the screen) with
// Attack, Jump and the S button over them, and no quick slots. Now a touch screen up to 1600 px wide is laid out as a
// phone. Tablets are emulated in the desktop project (Chromium with touch): an iPad Air (1180 x 820), a 12.9" iPad Pro
// (1366 x 1024), an Android tablet (1280 x 800), and the iPad Air held upright (turned, src/turn/turnedFrame.ts). Safari
// itself is checked by hand.

import { expect, test } from '@playwright/test';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeDoApplySkill, writeSetSkillState } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(150_000);

const TABLETS = [
  { name: 'iPad Air landscape', viewport: { width: 1180, height: 820 }, turned: false },
  { name: '12.9" iPad Pro landscape', viewport: { width: 1366, height: 1024 }, turned: false },
  { name: 'Android tablet landscape', viewport: { width: 1280, height: 800 }, turned: false },
  { name: 'iPad Air upright', viewport: { width: 820, height: 1180 }, turned: true },
];

/** Buff Pang's first four (character.inc): skill buffs for the buff display. */
const EVENT_BUFFS = [317, 318, 319, 320];

for (const tablet of TABLETS) {
  test.describe(tablet.name, () => {
    test.use({ viewport: tablet.viewport, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    test.beforeEach(() => {
      test.skip(test.info().project.name !== 'chromium', 'the tablets are emulated from the desktop project');
    });

    test('has the phone HUD: the small bar and docked chat, the quick slots round Attack, the buffs beside the status window', async ({ page }, info) => {
      const own = newVagrantOwn();
      const script = createWorldScript({
        playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
        self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own } }), others: [],
      });
      const gateway = await playGateway(page, script);
      await enterFlaris(page);
      gateway.pushCache(script.later(EVENT_BUFFS.flatMap((skill) => [
        writeSetSkillState(SELF_ID, SELF_ID, 1, skill, 1, 3_600_000), writeDoApplySkill(SELF_ID, SELF_ID, skill, 1),
      ])));
      await expect(page.locator('.hud-buff')).toHaveCount(EVENT_BUFFS.length, ON_FRAMES);

      expect(await page.evaluate(() => document.documentElement.hasAttribute('data-turned'))).toBe(tablet.turned);
      // the phone's rule, as the game reads it (in the turned frame when upright)
      expect(await page.evaluate(() => matchMedia('(max-width: 1600px) and (pointer: coarse)').matches)).toBe(true);

      // the bar: the phone's, 56% of 720 px at the bottom left, no applet slots (the Start icons hold them)
      const bar = (await page.locator('.hud-taskbar-strip').boundingBox())!;
      const game = tablet.turned ? { width: tablet.viewport.height, height: tablet.viewport.width } : tablet.viewport;
      const barWidth = Math.round(0.56 * 720);
      if (!tablet.turned) {
        expect(bar.width).toBeCloseTo(barWidth, 0);
        expect(bar.x).toBeCloseTo(0, 0);
        expect(bar.y + bar.height).toBeCloseTo(game.height, 0);
      }
      await expect(page.locator('.hud-slot[data-row="applet"]')).toHaveCount(0);
      // the desktop's chat docked on it, as wide
      const chat = page.locator('.hud-neuz-chat');
      await expect(chat).toBeVisible();
      if (!tablet.turned) expect((await chat.boundingBox())!.width).toBeCloseTo(barWidth, 0);

      // Attack with the quick slots round it, Jump and the S button
      for (const selector of ['.hud-attack', '.hud-quick-slots', '.hud-jump', '.hud-action-trigger']) {
        await expect(page.locator(selector).first()).toBeVisible();
      }

      // the buffs: half size, beside the status window at the top left (147, 8), not at a third of the screen
      const buffs = page.locator('.hud-buffs');
      await expect(buffs).toHaveAttribute('data-phone', '');
      if (!tablet.turned) {
        const box = (await buffs.boundingBox())!;
        expect([Math.round(box.x), Math.round(box.y)]).toEqual([147, 8]);
      }

      await info.attach(`${tablet.name}.png`, { body: await page.screenshot(), contentType: 'image/png' });
    });
  });
}
