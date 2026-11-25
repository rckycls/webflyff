// 2026-11-25 (owner: "Fix also the chatbox in mobile to be just have the width of the taskbar and is position on the most
// left"): on a phone the chat's System window (its SYSTEM check, the game's lines) is docked with the chat: as wide as the
// task bar, at its left, on the chat's top. It opened at the desktop's 272 x 128 over the chat's tabs and line, or in the
// middle of a wide phone's screen (932 x 430, an iPhone Pro Max on its side). The desktop's is as Neuz's, beside the chat.
import { expect, test } from '@playwright/test';
import { ArWriter } from '@flyffweb/protocol';
import { createWorldScript, writeAddSelf } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SQUARE, enterFlaris, playGateway, self } from './worldHarness';

test.setTimeout(120_000);

for (const size of [{ width: 844, height: 390 }, { width: 932, height: 430 }]) {
  test(`the phone's System window (${size.width} x ${size.height}): task-bar wide, at the left, on the chat`, async ({ page, isMobile }, info) => {
    test.skip(!isMobile, 'the desktop keeps Neuz\'s System window beside the chat');
    await page.setViewportSize(size);
    const script = createWorldScript({ playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE, self: writeAddSelf(SELF_ID, self), others: [] });
    const gateway = await playGateway(page, script); await enterFlaris(page);
    // a game line (TID_GAME_NOTEXIST... "%s does not exist."), for the System window to show
    gateway.pushCache(script.later([{ objectId: SELF_ID, type: 0xa9, fields: new ArWriter().i32(3).string('Missing').toBytes() }]));
    const chat = page.locator('.hud-neuz-chat'), log = page.locator('.hud-neuz-chat-log'), bar = page.locator('.hud-taskbar-strip');
    await chat.getByRole('checkbox', { name: /system/i }).tap();
    await expect(log).toBeVisible();
    await expect(log).toContainText('Missing does not exist.');
    await page.screenshot({ path: info.outputPath(`chat-system-${size.width}.png`) });
    const logBox = (await log.boundingBox())!, chatBox = (await chat.boundingBox())!, barBox = (await bar.boundingBox())!;
    // the bar's width, at its left (the chat's too)
    expect(Math.abs(logBox.x - barBox.x)).toBeLessThan(1);
    expect(Math.abs(logBox.width - barBox.width)).toBeLessThan(1);
    expect(Math.abs(chatBox.x - barBox.x)).toBeLessThan(1);
    expect(Math.abs(chatBox.width - barBox.width)).toBeLessThan(1);
    // on the chat's top: its tabs and line uncovered, the line still takes a tap
    expect(Math.abs(logBox.y + logBox.height - chatBox.y)).toBeLessThan(1);
    expect(logBox.y).toBeGreaterThanOrEqual(0);
    const input = chat.getByRole('textbox', { name: 'Chat message' });
    await input.tap();
    await expect(input).toBeFocused();
    // SYSTEM again hides it
    await chat.getByRole('checkbox', { name: /system/i }).tap();
    await expect(log).toBeHidden();
  });
}
