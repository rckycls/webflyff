// @vitest-environment jsdom
// custom (owner 2026-11-19, VIP perks): the bag's two VIP icon buttons beside the penya, sort and Penya -> Perin, and the
// bag's new order after the server's sort. 2026-12-08 (owner, "Always show sort and penya convert to non vip but add
// limits"): for everyone, the tooltips naming the uses a day of the player's VIP level (the World counts them), and only
// theirs (owner 2026-12-08, "Do not include the amounts or limits for other vips. Just specify the limit for the current
// status of user"). 2026-12-09 (owner, "instead of saying "5 uses a day" just saying "Uses left: 5""): the tooltips name
// the uses left today as the World counts them (SNAPSHOTTYPE_VIP_BAG_USES), no count before it said.
import { describe, expect, it, vi } from 'vitest';
import { ServerClock } from '../src/net/serverClock';
import { InventoryWindow } from '../src/world/hud/inventoryWindow';
import { VipBagUsesLeft, vipToolLabel } from '../src/world/hud/vipBagUses';
import type { VipBagButton } from '../src/world/hud/vipBagUses';
import { OwnState } from '../src/world/OwnState';
import { terrainGround } from '../src/world/sim/collision';
import { WorldState } from '../src/world/WorldState';
import { OWN_ID, STARTER_EQUIPMENT, newVagrant, ownAdded, ownGameData } from './helpers/ownState';

const open = (vipLevel: number, gold: number, uses?: VipBagUsesLeft, clock = { now: 0 }) => {
  const own = newVagrant();
  own.gold = gold;
  const sort = vi.fn(), perin = vi.fn();
  const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
    use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    vip: { level: () => vipLevel, sort, perin, usesLeft: uses === undefined ? undefined : (button: VipBagButton) => uses.left(button, vipLevel, clock.now) },
  });
  document.body.append(ui.frame.element);
  ui.toggle(own);
  return { ui, own, sort, perin, el: ui.frame.element };
};

const labels = (el: HTMLElement): Array<string | null> =>
  [...el.querySelectorAll<HTMLButtonElement>('[data-vip-tool]')].map((b) => b.getAttribute('aria-label'));

describe('the VIP bag buttons', () => {
  it('are there for a player who is not VIP too (owner 2026-12-08), with the uses left today, and send', () => {
    const uses = new VipBagUsesLeft();
    uses.set({ type: 'vipBagUses', sort: 5, perin: 3, resetSec: 3_600 }, 0);
    const { ui, el, sort, perin } = open(0, 500_000_000, uses);
    expect(labels(el)).toEqual(['Sort the bag (Uses left: 5)', 'Turn penya into Perins (Uses left: 3)']);
    const tools = [...el.querySelectorAll<HTMLButtonElement>('[data-vip-tool]')];
    expect(tools.map((b) => b.title)).toEqual(['Sort the bag (Uses left: 5)', 'Turn penya into Perins (Uses left: 3)']);
    tools[0]!.click();
    expect(sort).toHaveBeenCalledTimes(1);
    tools[1]!.click();
    el.querySelector<HTMLButtonElement>('[data-vip-answer="yes"]')!.click();
    expect(perin).toHaveBeenCalledTimes(1);
    ui.dispose();
  });

  it('say "Uses left" as the World counts (owner 2026-12-09), no other level\'s limit, and "unlimited" with no limit', () => {
    const uses = new VipBagUsesLeft();
    uses.set({ type: 'vipBagUses', sort: 7, perin: 10, resetSec: 3_600 }, 0);
    const counted = open(1, 0, uses);
    expect(labels(counted.el)).toEqual(['Sort the bag (Uses left: 7)', 'Turn penya into Perins (Uses left: 10)']);
    counted.ui.dispose();
    const none = new VipBagUsesLeft();
    none.set({ type: 'vipBagUses', sort: null, perin: null, resetSec: 3_600 }, 0);
    const vip3 = open(3, 0, none);
    expect(labels(vip3.el)).toEqual(['Sort the bag (Uses left: unlimited)', 'Turn penya into Perins (Uses left: unlimited)']);
    vip3.ui.dispose();
    // before the World said (a World without the patch): no count at all, never "uses a day"
    const unknown = open(2, 0, new VipBagUsesLeft());
    expect(labels(unknown.el)).toEqual(['Sort the bag', 'Turn penya into Perins']);
    unknown.ui.dispose();
    const old = open(2, 0);
    expect(labels(old.el)).toEqual(['Sort the bag', 'Turn penya into Perins']);
    old.ui.dispose();
  });

  it('follow the World\'s new count without a new bag, and its new day', () => {
    const uses = new VipBagUsesLeft();
    const clock = { now: 0 };
    uses.set({ type: 'vipBagUses', sort: 1, perin: 5, resetSec: 60 }, 0);
    const { ui, el, own } = open(0, 0, uses, clock);
    expect(labels(el)).toEqual(['Sort the bag (Uses left: 1)', 'Turn penya into Perins (Uses left: 5)']);
    const sortButton = el.querySelector('[data-vip-tool="sort"]');
    uses.set({ type: 'vipBagUses', sort: 0, perin: 5, resetSec: 30 }, 30_000);
    clock.now = 30_000;
    ui.update(own);
    expect(labels(el)).toEqual(['Sort the bag (Uses left: 0)', 'Turn penya into Perins (Uses left: 5)']);
    expect(el.querySelector('[data-vip-tool="sort"]')).toBe(sortButton);
    // the World's day turned: the level's uses a day again
    clock.now = 60_000;
    ui.update(own);
    expect(labels(el)).toEqual(['Sort the bag (Uses left: 5)', 'Turn penya into Perins (Uses left: 5)']);
    ui.dispose();
  });

  it('reads the labels: a count, unlimited, or the name alone', () => {
    expect(vipToolLabel('Sort the bag', 0)).toBe('Sort the bag (Uses left: 0)');
    expect(vipToolLabel('Sort the bag', null)).toBe('Sort the bag (Uses left: unlimited)');
    expect(vipToolLabel('Sort the bag', undefined)).toBe('Sort the bag');
    // a no-limit account keeps none after the day turns; a counted one gets its level's uses a day
    const uses = new VipBagUsesLeft();
    uses.set({ type: 'vipBagUses', sort: null, perin: 2, resetSec: 1 }, 0);
    expect(uses.left('sort', 0, 5_000)).toBeNull();
    expect(uses.left('perin', 2, 500)).toBe(2);
    expect(uses.left('perin', 2, 1_000)).toBe(20);
    expect(uses.left('perin', 4, 1_000)).toBeNull();
  });

  it('are not drawn by a bag that has no such actions', () => {
    const own = newVagrant();
    const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
      use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    });
    document.body.append(ui.frame.element);
    ui.toggle(own);
    expect(ui.frame.element.querySelector('[data-vip-tool]')).toBeNull();
    ui.dispose();
  });

  it('are two icon buttons beside the penya, and sort sends at once', () => {
    const uses = new VipBagUsesLeft();
    uses.set({ type: 'vipBagUses', sort: 20, perin: 20, resetSec: 3_600 }, 0);
    const { ui, el, sort } = open(2, 0, uses);
    const tools = [...el.querySelectorAll<HTMLButtonElement>('[data-vip-tool]')];
    expect(tools.map((b) => b.getAttribute('aria-label'))).toEqual(['Sort the bag (Uses left: 20)', 'Turn penya into Perins (Uses left: 20)']);
    for (const b of tools) {
      expect(b.textContent).toBe('');
      expect(b.querySelector('img')).not.toBeNull();
    }
    expect(el.querySelector('.inventory-vip-tools')?.parentElement).toBe(el.querySelector('.inventory-money')?.parentElement);
    tools[0]!.click();
    expect(sort).toHaveBeenCalledTimes(1);
    ui.dispose();
  });

  it('Penya -> Perin asks first, with the count and the penya it takes, then sends; Cancel sends nothing', () => {
    const { ui, el, perin } = open(1, 735_000_000);
    el.querySelector<HTMLButtonElement>('[data-vip-tool="perin"]')!.click();
    const ask = el.querySelector('.inventory-vip-ask')!;
    expect(ask.textContent).toContain('Turn 700,000,000 penya into 7 Perins?');
    ask.querySelector<HTMLButtonElement>('[data-vip-answer="no"]')!.click();
    expect(perin).not.toHaveBeenCalled();
    expect(el.querySelector('.inventory-vip-ask')).toBeNull();
    el.querySelector<HTMLButtonElement>('[data-vip-tool="perin"]')!.click();
    el.querySelector<HTMLButtonElement>('[data-vip-answer="yes"]')!.click();
    expect(perin).toHaveBeenCalledTimes(1);
    ui.dispose();
  });

  it('Penya -> Perin says what is missing below 100,000,000 penya, and sends nothing', () => {
    const { ui, el, perin } = open(4, 99_999_999);
    el.querySelector<HTMLButtonElement>('[data-vip-tool="perin"]')!.click();
    expect(el.querySelector('.inventory-vip-ask')?.textContent).toContain('A Perin takes 100,000,000 penya.');
    expect(el.querySelector('[data-vip-answer="yes"]')).toBeNull();
    expect(perin).not.toHaveBeenCalled();
    ui.dispose();
  });
});

describe('the bag after the server sorts it', () => {
  it('takes the new order of the slots it is given, and leaves the worn gear', () => {
    const own = newVagrant();
    const before = [...own.inventorySlots];
    const revision = own.inventoryRevision;
    const order = [5, 3, 0xffffffff];
    own.apply({ type: 'vipInventorySort', slots: [...order, ...before.slice(3)] }, own.objectId);
    expect(own.inventorySlots.slice(0, 3)).toEqual(order);
    expect(own.inventorySlots.slice(42)).toEqual(before.slice(42));
    expect(own.inventoryRevision).toBeGreaterThan(revision);
    // another mover's sort, or a longer list than the bag, changes nothing
    own.apply({ type: 'vipInventorySort', slots: [1] }, own.objectId + 1);
    own.apply({ type: 'vipInventorySort', slots: new Array(200).fill(1) }, own.objectId);
    expect(own.inventorySlots.slice(0, 3)).toEqual(order);
  });

  // 2026-11-20 (owner: "The sort inventory button is not working"): the game hands every bundle message to WorldState,
  // which passes the own bag's messages on to OwnState; the sort's answer was read but never passed on, so the bag
  // stayed as it was until a relog
  it('reaches the bag from the world, as the game hands it the server\'s answer', () => {
    const data = ownGameData();
    const added = ownAdded();
    const own = new OwnState(data, added, STARTER_EQUIPMENT);
    const world = new WorldState(data, new ServerClock(() => 0), terrainGround(() => 0), own);
    world.apply(OWN_ID, { type: 'addMover', mover: added }, true);
    const before = [...own.inventorySlots];
    const revision = own.inventoryRevision;
    const order = [5, 3, 0xffffffff];
    world.apply(OWN_ID, { type: 'vipInventorySort', slots: [...order, ...before.slice(3, 42)] });
    expect(own.inventorySlots.slice(0, 3)).toEqual(order);
    expect(own.inventorySlots.slice(42)).toEqual(before.slice(42));
    expect(own.inventoryRevision).toBeGreaterThan(revision);
  });
});
