// @vitest-environment jsdom
// custom (owner 2026-11-19, VIP perks): the bag's two VIP icon buttons beside the penya, sort and Penya -> Perin, and the
// bag's new order after the server's sort. 2026-12-08 (owner, "Always show sort and penya convert to non vip but add
// limits"): for everyone, the tooltips naming the uses a day of the player's VIP level (the World counts them), and only
// theirs (owner 2026-12-08, "Do not include the amounts or limits for other vips. Just specify the limit for the current
// status of user").
import { describe, expect, it, vi } from 'vitest';
import { ServerClock } from '../src/net/serverClock';
import { InventoryWindow } from '../src/world/hud/inventoryWindow';
import { OwnState } from '../src/world/OwnState';
import { terrainGround } from '../src/world/sim/collision';
import { WorldState } from '../src/world/WorldState';
import { OWN_ID, STARTER_EQUIPMENT, newVagrant, ownAdded, ownGameData } from './helpers/ownState';

const open = (vipLevel: number, gold: number) => {
  const own = newVagrant();
  own.gold = gold;
  const sort = vi.fn(), perin = vi.fn();
  const ui = new InventoryWindow({ url: () => '', sheets: null }, ownGameData(), {
    use: vi.fn(), equip: vi.fn(), drop: vi.fn(), move: vi.fn(), shortcut: vi.fn(),
    vip: { level: () => vipLevel, sort, perin },
  });
  document.body.append(ui.frame.element);
  ui.toggle(own);
  return { ui, own, sort, perin, el: ui.frame.element };
};

const labels = (el: HTMLElement): Array<string | null> =>
  [...el.querySelectorAll<HTMLButtonElement>('[data-vip-tool]')].map((b) => b.getAttribute('aria-label'));

describe('the VIP bag buttons', () => {
  it('are there for a player who is not VIP too (owner 2026-12-08), 5 uses a day each, and send', () => {
    const { ui, el, sort, perin } = open(0, 500_000_000);
    expect(labels(el)).toEqual(['Sort the bag (5 uses a day)', 'Turn penya into Perins (5 uses a day)']);
    const tools = [...el.querySelectorAll<HTMLButtonElement>('[data-vip-tool]')];
    expect(tools.map((b) => b.title)).toEqual(['Sort the bag (5 uses a day)', 'Turn penya into Perins (5 uses a day)']);
    tools[0]!.click();
    expect(sort).toHaveBeenCalledTimes(1);
    tools[1]!.click();
    el.querySelector<HTMLButtonElement>('[data-vip-answer="yes"]')!.click();
    expect(perin).toHaveBeenCalledTimes(1);
    ui.dispose();
  });

  it('name the uses a day of the player\'s VIP level: 10 for VIP1, 20 for VIP2, no limit for VIP3-4', () => {
    for (const [level, limit] of [[1, '(10 uses a day, VIP 1)'], [2, '(20 uses a day, VIP 2)'], [3, '(no daily limit, VIP 3)'], [4, '(no daily limit, VIP 4)']] as const) {
      const { ui, el } = open(level, 0);
      expect(labels(el), String(level)).toEqual([`Sort the bag ${limit}`, `Turn penya into Perins ${limit}`]);
      ui.dispose();
    }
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
    const { ui, el, sort } = open(2, 0);
    const tools = [...el.querySelectorAll<HTMLButtonElement>('[data-vip-tool]')];
    expect(tools.map((b) => b.getAttribute('aria-label'))).toEqual(['Sort the bag (20 uses a day, VIP 2)', 'Turn penya into Perins (20 uses a day, VIP 2)']);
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
