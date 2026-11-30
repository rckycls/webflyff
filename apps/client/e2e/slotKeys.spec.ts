// Custom (owner 2026-11-30, "Add Controls option to use F1-F9 by default or 1-9 controls"): the Option window's Controls
// page picks the task bar's keys (hud/slotKeys.ts). F1-F9 (the default) use the slots and 1-8 switch the bar; with 1-9
// the two swap. Each test reads which slot a key used from the DOUSEITEM packets the pretend server is sent: bar 1's
// first slot holds the lollipops (object 45), bar 2's the biscuit (object 1), so a key that wrongly used a slot sends
// the other bar's item in between and the order of the packets shows it.

import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { ShortcutKind } from '@flyffweb/protocol';
import type { Shortcut, TaskBar } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writeTaskBar } from '@flyffweb/testkit';
import { MADRIGAL, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(120_000);

/** DOUSEITEM (`PACKETTYPE_DOUSEITEM`): its body's u32 at 8 is the item's object id << 16 (items.spec.ts). */
const DOUSEITEM = 0xff0021;
const LOLLIPOPS = 45;
const BISCUIT = 1;

const shortcut = (id: number, index: number): Shortcut => ({ kind: ShortcutKind.ITEM, id, type: 0, index, userId: 0, data: 1, text: '' });
const BARS: TaskBar = {
  applets: [],
  items: [{ bar: 0, slot: 0, shortcut: shortcut(LOLLIPOPS, 0) }, { bar: 1, slot: 0, shortcut: shortcut(BISCUIT, 0) }],
  queue: [],
  actionPoint: 0,
};
/** Flaris with a new Vagrant's bag (the lollipops, the biscuit ...) and the two bars above. */
const script = createWorldScript({
  playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
  self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, own: newVagrantOwn() } }),
  others: [writeTaskBar(SELF_ID, BARS)],
});

/** The objects the items used were, in the order they were sent. */
const used = (gateway: Gateway): number[] => sentOf(gateway, DOUSEITEM).map((p) => p.body.readUInt32LE(8) >>> 16);

/** The nine item slots' keys (aria-keyshortcuts) and their 1-9 labels, the labels' texts read only where they are shown. */
async function labels(page: Page): Promise<{ keys: string[]; shown: string[] }> {
  return page.locator('.hud-slot[data-row="item"]').evaluateAll((slots) => ({
    keys: slots.map((s) => s.getAttribute('aria-keyshortcuts') ?? ''),
    shown: slots.flatMap((s) => {
      const label = s.querySelector<HTMLElement>('.hud-slot-key');
      return label !== null && getComputedStyle(label).display !== 'none' ? [label.textContent ?? ''] : [];
    }),
  }));
}

const F_KEYS = ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9'];
const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

test('the Controls page: F1-F9 by default; 1-9 chosen, the digits use the slots and the F-keys switch the bar, kept', async ({ page }, info) => {
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const number = page.locator('.hud-taskbar-number');
  const strip = page.locator('.hud-taskbar-strip');
  await expect(number).toHaveText('1');

  // F1-F9, the default: the picture's own labels (none drawn over them)
  await expect(strip).toHaveAttribute('data-slot-keys', 'f');
  expect(await labels(page)).toEqual({ keys: F_KEYS, shown: [] });
  await strip.screenshot({ path: info.outputPath('taskbar-f1-f9.png') });
  // 2 shows bar 2, F1 uses its first slot (the biscuit); 1 shows bar 1 again, F1 uses the lollipops
  await page.keyboard.press('Digit2');
  await expect(number).toHaveText('2');
  await page.keyboard.press('F1');
  await expect.poll(() => used(gateway)).toEqual([BISCUIT]);
  await page.keyboard.press('Digit1');
  await expect(number).toHaveText('1');
  await page.keyboard.press('F1');
  await expect.poll(() => used(gateway)).toEqual([BISCUIT, LOLLIPOPS]);

  // the Option window's Controls page: 1-9
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  const option = page.locator('.hud-option');
  await expect(option).toBeVisible();
  await option.getByRole('tab', { name: 'Controls' }).click();
  await expect(option.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
  await expect(option.getByRole('radio', { name: 'Task Bar Keys: F1-F9' })).toHaveAttribute('aria-checked', 'true');
  await option.getByRole('radio', { name: 'Task Bar Keys: 1-9' }).click();
  await expect(option.getByRole('radio', { name: 'Task Bar Keys: 1-9' })).toHaveAttribute('aria-checked', 'true');
  await expect(option.locator('[data-static="slotKeysNote"]')).toHaveText('1-9 use the slots of the bar shown; F1-F8 switch the bar.');
  // applied at once: the labels 1-9 over the picture's, and kept in the browser
  await expect(strip).toHaveAttribute('data-slot-keys', 'digits');
  expect(await labels(page)).toEqual({ keys: DIGITS, shown: DIGITS });
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('flyffweb.gameOptions'))) ?? '{}')).toMatchObject({ slotKeys: 'digits' });
  await option.locator('.hud-window-close').click();
  await expect(option).toBeHidden();
  await strip.screenshot({ path: info.outputPath('taskbar-1-9.png') });

  // F2 shows bar 2, 1 uses its first slot (the biscuit); F1 shows bar 1 again, 1 uses the lollipops
  await page.keyboard.press('F2');
  await expect(number).toHaveText('2');
  await page.keyboard.press('Digit1');
  await expect.poll(() => used(gateway)).toEqual([BISCUIT, LOLLIPOPS, BISCUIT]);
  await page.keyboard.press('F1');
  await expect(number).toHaveText('1');
  await page.keyboard.press('Digit1');
  await expect.poll(() => used(gateway)).toEqual([BISCUIT, LOLLIPOPS, BISCUIT, LOLLIPOPS]);

  // F1-F9 again: as at first
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Option', exact: true }).click();
  await expect(option.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
  await option.getByRole('radio', { name: 'Task Bar Keys: F1-F9' }).click();
  await expect(strip).toHaveAttribute('data-slot-keys', 'f');
  expect(await labels(page)).toEqual({ keys: F_KEYS, shown: [] });
  await option.locator('.hud-window-close').click();
  await page.keyboard.press('Digit2');
  await expect(number).toHaveText('2');
  await page.keyboard.press('F1');
  await expect.poll(() => used(gateway)).toEqual([BISCUIT, LOLLIPOPS, BISCUIT, LOLLIPOPS, BISCUIT]);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});

test('1-9 kept from before applies at entry; a digit typed in the chat\'s line is the line\'s, never a slot\'s', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('flyffweb.gameOptions', JSON.stringify({ slotKeys: 'digits' })));
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  const number = page.locator('.hud-taskbar-number');
  await expect(page.locator('.hud-taskbar-strip')).toHaveAttribute('data-slot-keys', 'digits');
  expect(await labels(page)).toEqual({ keys: DIGITS, shown: DIGITS });

  // F2: bar 2, its first slot the biscuit; a 1 typed in the chat's line goes into the line, no item used
  await page.keyboard.press('F2');
  await expect(number).toHaveText('2');
  const input = page.locator('.hud-neuz-chat').getByRole('textbox', { name: 'Chat message' });
  await input.focus();
  await expect(input).toBeFocused();
  await page.keyboard.press('Digit1');
  await expect(input).toHaveValue('1');
  // the line passes the F-keys on (Neuz.cpp:1222-1223): F1, now the bar's, shows bar 1 from it
  await page.keyboard.press('F1');
  await expect(number).toHaveText('1');
  await input.evaluate((el) => (el as HTMLInputElement).blur());
  // out of the line, 1 uses bar 1's first slot: the lollipops are the first item used (the biscuit never was)
  await page.keyboard.press('Digit1');
  await expect.poll(() => used(gateway)).toEqual([LOLLIPOPS]);
  expect((await page.evaluate(() => window.__client!.stats())).errors).toEqual([]);
});
