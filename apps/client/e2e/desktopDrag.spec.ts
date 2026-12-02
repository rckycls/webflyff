// 2026-12-03 (owner: "Dragging items on desktop is a bit buggy as well", a video of the PC: the Backpack and the bag open,
// items dragged between them; tooltips up while an item is carried, Windows' red no-entry sign on empty cells of both
// windows, items that stay put or need several tries). V15 drags its own way (`m_GlobalShortcut`): the press takes the item,
// its icon follows the cursor (CNeuzApp::Render, Neuz.cpp:819-830), no item tooltip shows while it is carried
// (CWndItemCtrl::OnMouseWndSurface, WndItemCtrl.cpp:735-736), and the window under the cursor takes it as the button is let
// go (CWndBase::WindowProc, WndBase.cpp:994-1037).
//
// The mouse here is a person's: CDP's mouse events, pressed, moved in small steps and let go, without Playwright's drag
// emulation (`page.mouse` answers a page's native drag with drag events of its own, whatever the page's load). The browser's
// own drag (HTML5 drag and drop) is not what the game's drag rests on: on Windows its OS drag loop asks the busy page about
// each place late, shows its no-entry sign meanwhile and drops nothing when let go then.
import { expect, test } from '@playwright/test';
import type { CDPSession, Page } from '@playwright/test';
import { NULL_ID, PocketPacket, decodeWorldPacket } from '@flyffweb/protocol';
import { createWorldScript, newVagrantOwn, writeAddSelf, writePocketAddItem } from '@flyffweb/testkit';
import type { WorldScript } from '@flyffweb/testkit';
import { MADRIGAL, ON_FRAMES, SELF_ID, SELF_PLAYER, SQUARE, enterFlaris, playGateway, self, sentOf } from './worldHarness';
import type { Gateway } from './worldHarness';

test.setTimeout(180_000);

const RUBY = 2032;
const DIAMOND = 2029;
/** II_WEA_SWO_SUHO (propItem.txt:1488), one-handed: a bag one shows the worn one's "[Equipped]" tooltip beside its own. */
const GUARDIAN_SWORD = 22026;
const THIRTY_DAYS = 2_592_000;
/** The bag's move (`SendMoveItem`, PACKETTYPE_MOVEITEM). */
const MOVE_ITEM = 0xff0006;
const PARTS_RWEAPON = 10;
const ids = (n: number): number[] => Array.from({ length: n }, (_, i) => i);

/**
 * A Blade with Rubies (object 5), a Guardian Sword (6) and a Diamond (7) in the bag and another sword worn (42); the Basic
 * pocket holds a Diamond (0), Bag 1 is in use with a sword (0), a Diamond (1) and a sword (2).
 */
function scriptOf(): WorldScript {
  const own = newVagrantOwn();
  own.inventory = [
    { objectId: 5, itemId: RUBY, count: 5 }, { objectId: 6, itemId: GUARDIAN_SWORD, count: 1 }, { objectId: 7, itemId: DIAMOND, count: 1 },
    { objectId: 42, itemId: GUARDIAN_SWORD, count: 1 },
  ];
  own.pockets = [
    { pocket: 0, expired: false, secondsLeft: null, slots: ids(6), items: [{ objectId: 0, itemId: DIAMOND, count: 1 }] },
    { pocket: 1, expired: false, secondsLeft: THIRTY_DAYS, slots: ids(24), items: [
      { objectId: 0, itemId: GUARDIAN_SWORD, count: 1 }, { objectId: 1, itemId: DIAMOND, count: 1 },
      { objectId: 2, itemId: GUARDIAN_SWORD, count: 1 },
    ] },
  ];
  const equipmentObjectIds = SELF_PLAYER.equipmentObjectIds.map((id, part) => (part === PARTS_RWEAPON ? 42 : id));
  return createWorldScript({
    playerObjectId: SELF_ID, worldId: MADRIGAL, pos: SQUARE,
    self: writeAddSelf(SELF_ID, { ...self, player: { ...SELF_PLAYER, job: 7, level: 91, own, equipmentObjectIds } }),
    others: [],
  });
}

const pocketMoves = (gateway: Gateway) =>
  sentOf(gateway, PocketPacket.MOVE_ITEM_POCKET).map(({ body }) => decodeWorldPacket(new Uint8Array(body)));
/** A bag move's source and destination places (`CDPClient::SendMoveItem`: BYTE type, BYTE source, BYTE destination). */
const bagMoves = (gateway: Gateway) => sentOf(gateway, MOVE_ITEM).map(({ body }) => [body.readUInt8(9), body.readUInt8(10)]);

type Point = { x: number; y: number };
/** CUR_NO's cursor (ui/curno.png), or the browser's not-allowed without the picture. */
const NO_ENTRY = /curno|not-allowed/;

async function centreOf(page: Page, selector: string): Promise<Point> {
  const box = (await page.locator(selector).boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** What a step of the drag saw: the item tooltips shown, the carried icon's top left, and the cursor at the pointer. */
interface Seen { at: Point; tooltips: number; carried: Point | null; cursor: string }

async function look(page: Page, at: Point): Promise<Seen> {
  return page.evaluate(({ x, y }) => {
    const shown = [...document.querySelectorAll<HTMLElement>('.hud-item-tooltip')]
      .filter((tip) => tip.isConnected && getComputedStyle(tip).display !== 'none' && getComputedStyle(tip).visibility !== 'hidden' &&
        tip.getClientRects().length > 0);
    const carried = document.querySelector<HTMLElement>('.hud-carried');
    const box = carried?.getBoundingClientRect();
    const under = document.elementFromPoint(x, y);
    return {
      at: { x, y }, tooltips: shown.length,
      carried: box === undefined ? null : { x: Math.round(box.left), y: Math.round(box.top) },
      cursor: under === null ? '' : getComputedStyle(under).cursor,
    };
  }, at);
}

/**
 * A person's drag with the mouse: onto `from`, a rest there (its tooltip up), the left button down, `steps` moves to `to`
 * (each looked at), the button let go. `middle` runs with the button still down, half way.
 */
async function personDrag(page: Page, cdp: CDPSession, from: Point, to: Point, steps = 10, middle?: () => Promise<void>): Promise<Seen[]> {
  const mouse = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', at: Point, down: boolean) =>
    cdp.send('Input.dispatchMouseEvent', {
      type, x: at.x, y: at.y, button: down || type === 'mouseReleased' ? 'left' : 'none', buttons: down ? 1 : 0, clickCount: 1,
    });
  await mouse('mouseMoved', { x: from.x - 3, y: from.y - 3 }, false);
  await mouse('mouseMoved', from, false);
  await page.waitForTimeout(250);
  await mouse('mousePressed', from, true);
  const seen: Seen[] = [];
  for (let i = 1; i <= steps; i++) {
    const at = { x: Math.round(from.x + ((to.x - from.x) * i) / steps), y: Math.round(from.y + ((to.y - from.y) * i) / steps) };
    await mouse('mouseMoved', at, true);
    seen.push(await look(page, at));
    if (i === Math.ceil(steps / 2)) await middle?.();
  }
  await mouse('mouseReleased', to, false);
  return seen;
}

/** While carried: no item tooltip, and the item's icon with its middle on the cursor (16 px up and left of it). */
function expectCarried(seen: readonly Seen[]): void {
  for (const step of seen) {
    expect(step.tooltips, `tooltips at ${step.at.x},${step.at.y}`).toBe(0);
    expect(step.carried, `the carried icon at ${step.at.x},${step.at.y}`).toEqual({ x: step.at.x - 16, y: step.at.y - 16 });
  }
}

async function openBoth(page: Page): Promise<void> {
  await page.keyboard.press('KeyB');
  await expect(page.locator('.hud-bagex')).toBeVisible(ON_FRAMES);
  await page.keyboard.press('KeyI');
  await expect(page.locator('.hud-inventory')).toBeVisible();
}

const pocketCell = (pocket: number, nth: number) => `.hud-bagex-grid[data-pocket="${pocket}"] .hud-bagex-cell:nth-child(${nth + 1})`;
const pocketItem = (pocket: number, objectId: number) => `.hud-bagex-grid[data-pocket="${pocket}"] [data-object-id="${objectId}"]`;
const bagPlace = (place: number) => `.hud-inventory [data-bag-slot="${place}"]`;

test('a person\'s drags between the Backpack and the bag: the icon at the cursor, no tooltip, dropped where let go', async ({ page, isMobile }, info) => {
  test.skip(isMobile, 'the phone has no drag: its taps and cards (extraBag.spec.ts)');
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openBoth(page);
  const cdp = await page.context().newCDPSession(page);
  // the hover's tooltips are V15's: Bag 1's sword shows its own; the bag's, the worn one's "[Equipped]" beside it
  await page.mouse.move(...Object.values(await centreOf(page, pocketItem(1, 0))) as [number, number]);
  await expect(page.locator('.hud-bagex .hud-trade-tooltip')).toBeVisible();
  await page.mouse.move(...Object.values(await centreOf(page, bagPlace(6))) as [number, number]);
  await expect(page.locator('.hud-inventory .inventory-compare')).toBeVisible();

  // Bag 1's sword, across Bag 1's Diamond and other sword, onto the bag's empty place 20: out of the pocket
  const out = await personDrag(page, cdp, await centreOf(page, pocketItem(1, 0)), await centreOf(page, bagPlace(20)));
  expectCarried(out.slice(1));
  // a place that takes it: no no-entry sign (CUR_NO)
  expect(out.at(-1)!.cursor).not.toMatch(NO_ENTRY);
  await expect.poll(() => pocketMoves(gateway)).toEqual([{ type: 'moveItemPocketRequest', from: 1, objectId: 0, count: 1, to: -1 }]);
  await expect(page.locator('.hud-carried')).toHaveCount(0);

  // the bag's sword, across the bag's filled places, onto an empty cell of Bag 1: into it
  const into = await personDrag(page, cdp, await centreOf(page, bagPlace(6)), await centreOf(page, pocketCell(1, 10)));
  expectCarried(into.slice(1));
  expect(into.at(-1)!.cursor).not.toMatch(NO_ENTRY);
  await expect.poll(() => pocketMoves(gateway).length).toBe(2);
  expect(pocketMoves(gateway)[1]).toEqual({ type: 'moveItemPocketRequest', from: -1, objectId: 6, count: 1, to: 1 });

  // the bag's Diamond onto a filled cell of Bag 1 (its Diamond): a pocket takes it anywhere on its grid
  await personDrag(page, cdp, await centreOf(page, bagPlace(7)), await centreOf(page, pocketItem(1, 1)));
  await expect.poll(() => pocketMoves(gateway).length).toBe(3);
  expect(pocketMoves(gateway)[2]).toEqual({ type: 'moveItemPocketRequest', from: -1, objectId: 7, count: 1, to: 1 });

  // Bag 1's Diamond onto the Basic pocket's filled cell; its own grid takes nothing (V15: WndItemCtrl.cpp:1213-1227)
  await personDrag(page, cdp, await centreOf(page, pocketItem(1, 1)), await centreOf(page, pocketItem(0, 0)));
  await expect.poll(() => pocketMoves(gateway).length).toBe(4);
  expect(pocketMoves(gateway)[3]).toEqual({ type: 'moveItemPocketRequest', from: 1, objectId: 1, count: 1, to: 0 });
  const own = await personDrag(page, cdp, await centreOf(page, pocketItem(1, 2)), await centreOf(page, pocketCell(1, 20)));
  expect(own.at(-1)!.cursor).toMatch(NO_ENTRY);

  // within the bag: the Rubies onto the filled place 7, then onto the empty place 30 (SendMoveItem)
  await personDrag(page, cdp, await centreOf(page, bagPlace(5)), await centreOf(page, bagPlace(7)));
  await expect.poll(() => bagMoves(gateway)).toEqual([[5, 7]]);
  await personDrag(page, cdp, await centreOf(page, bagPlace(5)), await centreOf(page, bagPlace(30)));
  await expect.poll(() => bagMoves(gateway)).toEqual([[5, 7], [5, 30]]);
  await page.waitForTimeout(500);
  expect(pocketMoves(gateway)).toHaveLength(4);
  await page.screenshot({ path: info.outputPath('after-drags.png') });
  await cdp.detach();
});

test('a drag lives through its window drawn again, and the no-entry sign shows only where nothing takes the item', async ({ page, isMobile }, info) => {
  test.skip(isMobile, 'the phone has no drag');
  const script = scriptOf();
  const gateway = await playGateway(page, script);
  await enterFlaris(page);
  await openBoth(page);
  const cdp = await page.context().newCDPSession(page);
  const world = { x: 200, y: 400 };

  // Bag 1's sword over the world (which takes no pocket item: the no-entry sign), then onto the bag (none); its grid drawn
  // again half way (a Ruby came into the Basic pocket), its cells new
  const from = await centreOf(page, pocketItem(1, 0)), to = await centreOf(page, bagPlace(20));
  const seen: Seen[] = [];
  const mouse = (type: 'mouseMoved' | 'mousePressed' | 'mouseReleased', at: Point, down: boolean) =>
    cdp.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: down || type === 'mouseReleased' ? 'left' : 'none', buttons: down ? 1 : 0, clickCount: 1 });
  await mouse('mouseMoved', from, false);
  await mouse('mousePressed', from, true);
  for (let i = 1; i <= 6; i++) {
    const at = { x: Math.round(from.x + ((world.x - from.x) * i) / 6), y: Math.round(from.y + ((world.y - from.y) * i) / 6) };
    await mouse('mouseMoved', at, true);
  }
  seen.push(await look(page, world));
  gateway.pushCache(script.later([writePocketAddItem(NULL_ID, 0, { objectId: 1, itemId: RUBY, count: 1 })]));
  await expect(page.locator(pocketItem(0, 1))).toHaveCount(1);
  await page.screenshot({ path: info.outputPath('carried-over-world.png') });
  for (let i = 1; i <= 6; i++) {
    const at = { x: Math.round(world.x + ((to.x - world.x) * i) / 6), y: Math.round(world.y + ((to.y - world.y) * i) / 6) };
    await mouse('mouseMoved', at, true);
  }
  seen.push(await look(page, to));
  await page.screenshot({ path: info.outputPath('carried-over-bag.png') });
  await mouse('mouseReleased', to, false);
  // over the world: CUR_NO (ui/curno.png, or the browser's not-allowed without it); over the bag: not
  expect(seen[0]!.cursor).toMatch(NO_ENTRY);
  expect(seen[1]!.cursor).not.toMatch(NO_ENTRY);
  await expect.poll(() => pocketMoves(gateway)).toEqual([{ type: 'moveItemPocketRequest', from: 1, objectId: 0, count: 1, to: -1 }]);

  // a bag item over the world is taken (it goes on the ground): no sign there; let go on the Backpack's frame (no grid):
  // nothing sent, the icon gone
  const ruby = await centreOf(page, bagPlace(5));
  await mouse('mouseMoved', ruby, false);
  await mouse('mousePressed', ruby, true);
  await mouse('mouseMoved', { x: ruby.x - 20, y: ruby.y }, true);
  await mouse('mouseMoved', world, true);
  const overWorld = await look(page, world);
  expect(overWorld.cursor).not.toMatch(NO_ENTRY);
  const title = (await page.locator('.hud-bagex .hud-window-title').boundingBox())!;
  const frame = { x: title.x + 20, y: title.y + title.height / 2 };
  await mouse('mouseMoved', frame, true);
  expect((await look(page, frame)).cursor).toMatch(NO_ENTRY);
  await mouse('mouseReleased', frame, false);
  await expect(page.locator('.hud-carried')).toHaveCount(0);
  await page.waitForTimeout(300);
  expect(pocketMoves(gateway)).toHaveLength(1);
  expect(sentOf(gateway, MOVE_ITEM)).toHaveLength(0);
  await expect(page.locator('.hud-drop-window:visible')).toHaveCount(0);
  await cdp.detach();
});
