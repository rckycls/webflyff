// 2026-11-18 (owner, "Start menu is overflowing"): the Start menu on the owner's screens, two desktops (1366 x 768, 1280 x 720,
// the mouse) and two iPhones on their side (844 x 390, 667 x 375, a finger): every line on the screen, above the task bar and
// on the menu's picture, and V15's Communication folder showing its sub-menu (Chatting, Messenger, Couple) beside it, on the
// screen too; Messenger from it opens the Messenger. A picture of each in the test's output folder. 2026-12-08 (owner,
// "rearrange/regroup icons on start menu"): fifteen lines, the everyday windows and the Social, Events and Systems folders,
// each folder's sub-menu beside its line and on the screen; Messenger from Social opens the Messenger.
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { enterFlaris, playGateway } from './worldHarness';

test.setTimeout(120_000);

const DESKTOPS = [{ width: 1366, height: 768 }, { width: 1280, height: 720 }];
const PHONES = [{ width: 844, height: 390 }, { width: 667, height: 375 }];

interface Box { name: string | null; left: number; top: number; right: number; bottom: number }

/** The shown lines of the menus open (the Start menu's and a sub-menu's), and the menu's, the bar's and the screen's edges. */
async function measure(page: Page): Promise<{ lines: Box[]; menu: Box; barTop: number; width: number; height: number }> {
  return page.evaluate(() => {
    const box = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { name: e.getAttribute('aria-label'), left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    };
    const menu = document.querySelector('.hud-taskbar-menu')!;
    const lines = [...menu.querySelectorAll('[role="menuitem"]')].filter((e) => (e as HTMLElement).offsetParent !== null).map(box);
    const bar = document.querySelector('.hud-taskbar-strip') ?? document.querySelector('.hud-taskbar')!;
    return { lines, menu: box(menu), barTop: bar.getBoundingClientRect().top, width: innerWidth, height: innerHeight };
  });
}

function expectInside(m: Awaited<ReturnType<typeof measure>>, what: string): void {
  for (const line of m.lines) {
    expect(line.left, `${line.name} at ${what}`).toBeGreaterThanOrEqual(-0.5);
    expect(line.right, `${line.name} at ${what}`).toBeLessThanOrEqual(m.width + 0.5);
    expect(line.top, `${line.name} at ${what}`).toBeGreaterThanOrEqual(-0.5);
    expect(line.bottom, `${line.name} at ${what}`).toBeLessThanOrEqual(m.barTop + 0.5);
  }
}

for (const size of [...DESKTOPS, ...PHONES]) {
  test(`the Start menu at ${size.width} x ${size.height}: every line and each folder's sub-menu on the screen`, async ({ page }, info) => {
    const phone = size.width < 1000;
    test.skip(phone !== (info.project.use.hasTouch === true), 'the desktops with the mouse, the phones with a finger');
    await page.setViewportSize(size);
    await playGateway(page);
    await enterFlaris(page);
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    const top = await measure(page);
    // fifteen lines (2026-12-08; eighteen with V15's two folders from 2026-11-18)
    expect(top.lines.map((line) => line.name)).toEqual([
      'Status', 'Character', 'Skills', 'Inventory', 'Backpack', 'Quest Diary', 'Motion', 'World Map', 'Navigator', 'Teleport',
      'Social', 'Events', 'Systems', 'Option', 'Log out',
    ]);
    expectInside(top, `${size.width} x ${size.height}`);
    // the lines on the picture: the last line above its bottom edge (26 px at scale 1, drawn smaller or bigger with the menu)
    const last = top.lines[top.lines.length - 1]!;
    expect(last.bottom).toBeLessThan(top.menu.bottom);
    expect(top.menu.top).toBeGreaterThanOrEqual(-0.5);
    await page.screenshot({ path: info.outputPath(`start-menu-${size.width}x${size.height}.png`) });

    // each folder's lines (Advance Assist is open to everyone again, 2026-12-08; Quick Sell last; 2026-12-08 (owner): the
    // Item Time window's Duration after the Item Directory), on the screen
    const FOLDERS: [folder: string, lines: string[]][] = [
      ['Events', ['Dungeons', 'Arena 6v6', 'Cases', 'Quiz Event', 'Siege Ranking', 'Vote', 'VIP Drops', 'Invite Friends', 'Redeem Code']],
      ['Systems', ['Auto Play', 'Advance Assist', 'Pet Filter', 'Item Directory', 'Duration', 'Awaken', 'Job Change', 'Private Shop', 'My Stall', 'Housing', 'Quick Sell']],
      ['Social', ['Chatting', 'Messenger', 'Couple', 'Party', 'Party Finder', 'Guild', 'Guild Finder']],
    ];
    for (const [name, names] of FOLDERS) {
      await page.getByRole('menuitem', { name, exact: true }).click();
      const submenu = page.getByRole('menu', { name });
      await expect(submenu).toBeVisible();
      await expect(submenu.getByRole('menuitem')).toHaveCount(names.length);
      const open = await measure(page);
      expectInside(open, `${size.width} x ${size.height} with ${name} open`);
      const folder = open.lines.find((line) => line.name === name)!;
      const shown = open.lines.filter((line) => names.includes(line.name ?? ''));
      expect(shown.map((line) => line.name)).toEqual(names);
      // beside its folder's line, to its right; its first line from the folder's top, or the sub-menu raised to stay on
      // the screen
      expect(shown[0]!.left).toBeGreaterThanOrEqual(folder.right - 1);
      expect(shown[0]!.top).toBeLessThan(folder.top + 12);
      await page.screenshot({ path: info.outputPath(`start-menu-${name.toLowerCase()}-${size.width}x${size.height}.png`) });
    }

    await page.getByRole('menu', { name: 'Social' }).getByRole('menuitem', { name: 'Messenger' }).click();
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(page.locator('.hud-messenger')).toBeVisible();
  });
}
