// @vitest-environment jsdom
// The item NPC windows (2026-11-11, items/itemNpcWindows.ts; docs/superpowers/specs/2026-11-11-item-npc-windows-research.md):
// their slots, refusals, packets and answers, as Neuz runs them.

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebItemProp, WebUltimate } from '@flyffweb/formats';
import { ItemNpcWindows } from '../src/world/items/itemNpcWindows';
import type { NpcWindowHost, NpcWindowPacket } from '../src/world/items/npcWindowKit';
import { repairCost } from '../src/world/items/repairWindow';
import { itemProp, newVagrant } from './helpers/ownState';

const PROPS = new Map<number, WebItemProp>([
  [57, itemProp({ id: 57, kind1: 1, kind2: 2, kind3: 2, name: 'Blue Jade Sword', icon: 'items/jade.png', referStat1: 0, limitLevel: 75, endurance: 1000, cost: 5000 })],
  [58, itemProp({ id: 58, kind1: 1, kind2: 2, kind3: 2, name: 'Unique Sword', icon: 'items/uniq.png', referStat1: 1, limitLevel: 75 })],
  [20148, itemProp({ id: 20148, kind1: 1, kind2: 2, kind3: 2, name: "Lusaka's Sword", icon: 'items/lus.png', referStat1: 2, limitLevel: 75 })],
  [600, itemProp({ id: 600, kind1: 2, kind2: 7, kind3: 18, name: 'Suit', icon: 'items/suit.png', endurance: 500, cost: 999 })],
  [2034, itemProp({ id: 2034, kind2: 17, kind3: 119, name: 'Shining Oricalkum', icon: 'items/ori2.png' })],
  [2035, itemProp({ id: 2035, kind2: 17, kind3: 119, name: 'Sunstone', icon: 'items/sun.png' })],
  [2036, itemProp({ id: 2036, kind2: 17, kind3: 61, name: 'Moonstone', icon: 'items/moon.png' })],
  // 2026-11-30: the Diamond, the Emerald and the Sapphire, for the Hero skill level-up
  [2029, itemProp({ id: 2029, kind2: 17, kind3: 102, name: 'Diamond', icon: 'items/diamond.png' })],
  [2030, itemProp({ id: 2030, kind2: 17, kind3: 102, name: 'Emerald', icon: 'items/emerald.png' })],
  [2031, itemProp({ id: 2031, kind2: 17, kind3: 102, name: 'Sapphire', icon: 'items/sapphire.png' })],
  [2032, itemProp({ id: 2032, kind2: 17, kind3: 102, name: 'Ruby', icon: 'items/ruby.png' })],
  [2033, itemProp({ id: 2033, kind2: 17, kind3: 102, name: 'Topaz', icon: 'items/topaz.png' })],
  [2040, itemProp({ id: 2040, kind2: 17, kind3: 102, name: 'Ruby (HP)', icon: 'items/ruby01.png' })],
  [2045, itemProp({ id: 2045, kind2: 17, kind3: 102, name: 'Ruby (ATK)', icon: 'items/ruby02.png' })],
  [2800, itemProp({ id: 2800, kind1: 4, kind2: 14, kind3: 0, part: -1, name: 'Potion', icon: 'items/potion.png' })],
  // custom (owner 2026-11-19): the Craft Stone and a 4% suit card
  [20280, itemProp({ id: 20280, kind2: 17, kind3: 39, name: 'Craft Stone', icon: 'items/stone.png' })],
  [3207, itemProp({ id: 3207, kind2: 17, kind3: 62, name: 'Volcano Card(4%)', icon: 'items/magma.png' })],
]);
const ULTIMATE: WebUltimate = {
  abilities: [{ dst: 35, jewels: [{ jewel: 2032, ability: 2040, values: [1] }] }, { dst: 83, jewels: [{ jewel: 2032, ability: 2045, values: [1] }] }],
  levelGems: [{ jewel: 2033, min: 60, max: 70 }, { jewel: 2032, min: 71, max: 85 }],
  descriptions: {
    mixJewel: 'Shining Oricalkum Creation', removeJewel: 'Ultimate Weapon Jewel Removal', changeUnique: 'Unique Weapon Conversion',
    // 2026-11-30: Client/HeroSkillUp.inc's
    heroSkillUp: '#b#cff0000ff - Hero Skill Level Up -#nb#nc\r\n※ You can level up your Hero Skill by using 1 of each kind of Jewel',
  },
};
const TEXTS: Record<string, string> = {
  TID_TOOLTIP_DST_HP_MAX: '#NAME?', TID_TOOLTIP_DST_ATKPOWER: '#NAME?', TID_TOOLTIP_DST_ADJDEF: '#NAME?',
  TID_TOOLTIP_DST_HP_MAX_ALT: '', TID_TOOLTIP_DEFENCE: 'Defense', TID_TOOLTIP_ATKPOWER: 'Attack',
  TID_GAME_CHANGEWEAPON_UNIQUE: 'Upgrade to a Unique Weapon', TID_GAME_CHANGEWEAPON_ULTIMATE: 'Upgrade to an Ultimate Weapon',
};

afterEach(() => document.body.replaceChildren());

function rig(mobile = false) {
  const own = newVagrant();
  own.gold = 10_000;
  const items: Array<[number, number, number, Record<string, unknown>?]> = [
    [3, 57, 1, { hitPoint: 400 }], [4, 58, 1, { abilityOption: 10 }], [5, 20148, 1, { ultimate: [2040, 2045, 0] }], [6, 600, 1, { resist: 1, resistOption: 3, piercing: [9001, 0] }],
    [7, 2034, 2], [8, 2035, 6], [9, 2036, 6], [10, 2032, 2], [11, 2033, 1], [12, 2800, 3], [13, 20148, 1],
  ];
  for (const [objectId, itemId, count, extra] of items) own.inventory!.set(objectId, { objectId, itemId, count, ...extra });
  const reserved = new Map<number, number>();
  const said: string[] = [], alerts: string[] = [], sent: NpcWindowPacket[] = [];
  let bagOpened = false, die = false;
  const layer = document.createElement('div');
  document.body.append(layer);
  const host: NpcWindowHost = {
    own: () => own, props: PROPS, ultimate: () => ULTIMATE, text: (tid) => TEXTS[tid] ?? tid,
    alert: (text) => void alerts.push(text), say: (tid) => void said.push(tid),
    reserve: (id, on) => {
      const n = (reserved.get(id) ?? 0) + (on ? 1 : -1);
      if (n > 0) reserved.set(id, n); else reserved.delete(id);
    },
    reserved: (id) => reserved.get(id) ?? 0,
    dieFlag: (on) => { die = on; },
    send: (packet) => void sent.push(packet),
    mobile: () => mobile, bagOpen: () => bagOpened, openBag: () => { bagOpened = true; }, closeBag: () => { bagOpened = false; },
    bagRect: () => null,
    ui: { art: { url: (key) => `/assets/${key}`, sheets: null }, doc: document, layer: () => layer },
  };
  let busy: string | null = null;
  const windows = new ItemNpcWindows(host, {
    cards: () => new Map([[9001, [{ dst: 1, adj: 3 }]]]), repairBusy: () => busy,
    // custom (owner 2026-11-19): Bozman's Craft Card's own host parts
    craft: { authorization: () => 0x46, sayText: () => {}, confirm: (_text, yes) => yes(), askTries: () => {} },
  });
  return { own, host, reserved, said, alerts, sent, layer, windows, bagOpened: () => bagOpened, die: () => die, setBusy: (tid: string | null) => { busy = tid; } };
}

const button = (root: ParentNode, cls: string, id: string) => root.querySelector<HTMLButtonElement>(`.${cls} [data-control="${id}"]`)!;

describe('Create Shining Oricalkum (CWndMixJewel)', () => {
  it('opens with the bag and its die flag; stones go to their rows; START sends the ten; success opens the confirm', () => {
    const r = rig();
    const mix = r.windows.jewels.mix;
    expect(mix.open()).toBe(true);
    expect(r.bagOpened()).toBe(true); // CreateApplet( APP_INVENTORY ) (WndWorld.cpp:4951)
    expect(r.die()).toBe(true);
    expect(r.layer.querySelector('.hud-mix-jewel .hud-window-title')!.textContent).toBe('Sunstone & Moonstone Use.');
    expect(r.windows.take(12)).toBe('refused'); // a potion: TID_SBEVE_NOTUSEITEM
    expect(r.windows.take(8)).toBe('taken');
    expect(mix.state.slots.slice(0, 5)).toEqual([8, null, null, null, null]);
    mix.drop(5, 9, true); // a Moonstone with Shift fills its row
    expect(mix.state.slots.slice(5)).toEqual([9, 9, 9, 9, 9]);
    mix.drop(6, 8, false); // a Sunstone on the Moonstones' row: ignored
    for (let i = 1; i < 5; i++) mix.drop(i, 8, false);
    expect(r.reserved.get(8)).toBe(5);
    expect(button(r.layer, 'hud-mix-jewel', 'WIDC_START').disabled).toBe(false);
    button(r.layer, 'hud-mix-jewel', 'WIDC_START').click();
    expect(r.sent).toEqual([{ type: 'makeItem', itemIds: [8, 8, 8, 8, 8, 9, 9, 9, 9, 9] }]);
    expect(button(r.layer, 'hud-mix-jewel', 'WIDC_START').disabled).toBe(true);
    r.windows.onUltimate({ state: 1, result: 0 });
    expect(r.reserved.size).toBe(0);
    expect(r.layer.querySelector<HTMLElement>('.hud-mix-jewel-confirm')!.hidden).toBe(false);
    expect(r.layer.querySelector('.hud-mix-jewel-confirm')!.textContent).toContain('TID_GAME_MIXJEWEL_SUCCESS');
  });

  it('a stack held whole says "Too many Gems."; a full bag says so; a failure closes it', () => {
    const r = rig();
    const mix = r.windows.jewels.mix;
    mix.open();
    r.own.inventory!.set(11, { objectId: 11, itemId: 2035, count: 1 });
    mix.drop(0, 11, false);
    mix.drop(1, 11, false);
    expect(r.alerts).toEqual(['TID_GAME_SUMMONANGEL_ERROR1']);
    r.windows.onUltimate({ state: 1, result: 4 });
    expect(r.alerts.at(-1)).toBe('TID_GAME_EXTRACTION_ERROR');
    expect(mix.isOpen).toBe(true);
    r.windows.onUltimate({ state: 1, result: 1 });
    expect(mix.isOpen).toBe(false);
    expect(r.die()).toBe(false);
  });
});

// custom (owner 2026-12-02): the count box and Max over START; START makes the count box's number (one request after each
// answer, the slots filled from the bag), Stop in its place while a run goes; no Make button; Shift fills a whole row
describe('Create Shining Oricalkum in bulk', () => {
  const bulkOf = (layer: ParentNode, key: string) => layer.querySelector<HTMLElement>(`.hud-mix-jewel [data-bulk="${key}"]`)!;
  const start = (layer: ParentNode) => button(layer, 'hud-mix-jewel', 'WIDC_START');
  /** The World's MakeItem: each id one piece off its stack (a stack at 0 gone), a Shining Oricalkum into the bag. */
  function serve(r: ReturnType<typeof rig>, ids: readonly number[]): void {
    const bag = r.own.inventory!;
    for (const id of ids) {
      const item = bag.get(id)!;
      if (item.count <= 1) bag.delete(id); else bag.set(id, { ...item, count: item.count - 1 });
    }
    bag.set(7, { ...bag.get(7)!, count: bag.get(7)!.count + 1 });
  }
  const typeCount = (layer: ParentNode, value: string) => {
    const count = bulkOf(layer, 'count') as HTMLInputElement;
    count.value = value;
    count.dispatchEvent(new Event('input'));
  };

  it('Max is what the stones allow; START sends the whole run at once, and ends "Made N Shining Oricalkum."', () => {
    const r = rig();
    r.own.inventory!.set(8, { objectId: 8, itemId: 2035, count: 12 });
    r.own.inventory!.set(9, { objectId: 9, itemId: 2036, count: 3 });
    r.own.inventory!.set(14, { objectId: 14, itemId: 2036, count: 13 }); // 16 Moonstones in two stacks
    const mix = r.windows.jewels.mix;
    mix.open();
    expect(r.layer.querySelector('.hud-mix-jewel [data-bulk="make"]')).toBeNull(); // no Make button: START makes
    expect(bulkOf(r.layer, 'max').classList.contains('hud-picture-button')).toBe(true); // START's picture, its own word
    expect(bulkOf(r.layer, 'max').textContent).toBe('Max');
    expect(bulkOf(r.layer, 'line').textContent).toBe('Max: 2');
    expect((bulkOf(r.layer, 'count') as HTMLInputElement).value).toBe('1');
    bulkOf(r.layer, 'max').click();
    expect((bulkOf(r.layer, 'count') as HTMLInputElement).value).toBe('2');
    start(r.layer).click();
    // both at once, the second's ids worked out ahead: what the World leaves after the first
    expect(r.sent).toEqual([
      { type: 'makeItem', itemIds: [8, 8, 8, 8, 8, 9, 9, 9, 14, 14] },
      { type: 'makeItem', itemIds: [8, 8, 8, 8, 8, 14, 14, 14, 14, 14] },
    ]);
    expect(mix.state.slots).toEqual([8, 8, 8, 8, 8, 9, 9, 9, 14, 14]); // the slots show the stones going
    expect(mix.state.bulk).toEqual({ target: 2, made: 0 });
    expect(bulkOf(r.layer, 'line').textContent).toBe('Making 1 of 2...');
    expect(start(r.layer).getAttribute('aria-label')).toBe('Stop');
    expect(start(r.layer).style.backgroundImage).toContain('buttstop');
    expect((bulkOf(r.layer, 'max') as HTMLButtonElement).disabled).toBe(true);
    serve(r, (r.sent[0] as { itemIds: number[] }).itemIds);
    r.windows.onUltimate({ state: 1, result: 0 });
    expect(bulkOf(r.layer, 'line').textContent).toBe('Making 2 of 2...');
    expect(r.layer.querySelector<HTMLElement>('.hud-mix-jewel-confirm')).toBeNull(); // no confirm between makes
    serve(r, (r.sent[1] as { itemIds: number[] }).itemIds);
    r.windows.onUltimate({ state: 1, result: 0 });
    expect(r.sent).toHaveLength(2);
    expect(mix.state.bulk).toBeNull();
    expect(mix.state.slots.every((id) => id === null)).toBe(true);
    expect(r.reserved.size).toBe(0);
    expect(bulkOf(r.layer, 'line').textContent).toBe('Made 2 Shining Oricalkum.');
    expect(start(r.layer).getAttribute('aria-label')).toBe('Start');
    expect(start(r.layer).style.backgroundImage).toContain('buttstart');
    expect(r.layer.querySelector('.hud-mix-jewel-confirm')!.textContent).toContain('Made 2 Shining Oricalkum.');
    expect(r.own.inventory!.get(7)!.count).toBe(4);
    expect(mix.isOpen).toBe(true);
  });

  it('START with the count box\'s 1 and empty slots fills them from the bag and makes one as V15 does', () => {
    const r = rig(); // 6 Sunstones (8), 6 Moonstones (9)
    r.own.inventory!.set(14, { objectId: 14, itemId: 2035, count: 2 });
    const mix = r.windows.jewels.mix;
    mix.open();
    mix.drop(0, 8, false); // the player's own stone stays
    start(r.layer).click();
    expect(r.sent).toEqual([{ type: 'makeItem', itemIds: [8, 14, 14, 8, 8, 9, 9, 9, 9, 9] }]);
    expect(mix.state.sent).toBe(true);
    expect(mix.state.bulk).toBeNull();
    expect(start(r.layer).disabled).toBe(true);
    expect(start(r.layer).getAttribute('aria-label')).toBe('Start');
    r.windows.onUltimate({ state: 1, result: 0 });
    expect(r.reserved.size).toBe(0);
    expect(r.layer.querySelector('.hud-mix-jewel-confirm')!.textContent).toContain('TID_GAME_MIXJEWEL_SUCCESS');
    expect(start(r.layer).disabled).toBe(false);
  });

  it('Shift fills a stone\'s whole row: a double-click, a drop (on a filled slot too), a tap; from the other stacks once it runs out', () => {
    const r = rig(); // 6 Sunstones (8), 6 Moonstones (9)
    r.own.inventory!.set(14, { objectId: 14, itemId: 2035, count: 1 });
    r.own.inventory!.set(15, { objectId: 15, itemId: 2035, count: 3 });
    r.own.inventory!.set(16, { objectId: 16, itemId: 2036, count: 2 });
    const mix = r.windows.jewels.mix;
    mix.open();
    expect(r.windows.take(15, true)).toBe('taken'); // its 3 first, then the smallest stack (14), then 8
    expect(mix.state.slots.slice(0, 5)).toEqual([15, 15, 15, 14, 8]);
    mix.drop(5, 16, false);
    mix.drop(5, 9, true); // Shift on a filled slot fills the rest of the row
    expect(mix.state.slots.slice(5)).toEqual([16, 9, 9, 9, 9]);
    expect(r.reserved.get(9)).toBe(4);
    for (let i = 5; i < 10; i++) mix.drop(i, 9, false); // without Shift a filled slot keeps its stone
    expect(mix.state.slots.slice(5)).toEqual([16, 9, 9, 9, 9]);
    mix.close();
    mix.open();
    expect(r.windows.tapItem(9, true)).toBe('taken'); // a phone's tap with Shift held
    expect(mix.state.slots.slice(5)).toEqual([9, 9, 9, 9, 9]);
    expect(r.windows.tapItem(8)).toBe('taken'); // without, one slot as V15
    expect(mix.state.slots.slice(0, 5)).toEqual([8, null, null, null, null]);
  });

  it('a full bag or a refusal is said once every answer is in; the window stays open', () => {
    const r = rig();
    r.own.inventory!.set(8, { objectId: 8, itemId: 2035, count: 15 });
    r.own.inventory!.set(9, { objectId: 9, itemId: 2036, count: 15 });
    const mix = r.windows.jewels.mix;
    mix.open();
    typeCount(r.layer, '3');
    start(r.layer).click();
    expect(r.sent).toHaveLength(3);
    serve(r, (r.sent[0] as { itemIds: number[] }).itemIds);
    r.windows.onUltimate({ state: 1, result: 0 });
    r.windows.onUltimate({ state: 1, result: 4 }); // ULTIMATE_INVENTORY
    expect(mix.state.bulk).toEqual({ target: 3, made: 1 });
    r.windows.onUltimate({ state: 1, result: 4 });
    expect(bulkOf(r.layer, 'line').textContent).toBe('Made 1 Shining Oricalkum. Your bag is full.');
    expect(r.alerts).toEqual([]); // the line says it, not V15's box
    expect(r.reserved.size).toBe(0);
    expect(mix.isOpen).toBe(true);
    start(r.layer).click(); // 3 is more than the stones left allow now
    expect(r.sent).toHaveLength(3);
    expect(bulkOf(r.layer, 'line').textContent).toBe('Type a number from 1 to 2.');
    typeCount(r.layer, '2');
    start(r.layer).click();
    expect(r.sent).toHaveLength(5);
    r.windows.onUltimate({ state: 1, result: 2 }); // ULTIMATE_CANCEL
    r.windows.onUltimate({ state: 1, result: 2 });
    expect(bulkOf(r.layer, 'line').textContent).toBe('Made 0 Shining Oricalkum. The stones were refused.');
    expect(mix.isOpen).toBe(true);
  });

  /** Stones for 300 makes. */
  const big = () => {
    const r = rig();
    r.own.inventory!.set(8, { objectId: 8, itemId: 2035, count: 1500 });
    r.own.inventory!.set(9, { objectId: 9, itemId: 2036, count: 1500 });
    const mix = r.windows.jewels.mix;
    mix.open();
    typeCount(r.layer, '250');
    return { r, mix };
  };

  it('a run past what the gateway takes at once: 200 go, the rest follow at 50 a second', () => {
    vi.useFakeTimers();
    try {
      const { r, mix } = big();
      start(r.layer).click();
      expect(r.sent).toHaveLength(200);
      vi.advanceTimersByTime(500);
      expect(r.sent).toHaveLength(225);
      vi.advanceTimersByTime(5000);
      expect(r.sent).toHaveLength(250);
      for (let i = 0; i < 250; i++) r.windows.onUltimate({ state: 1, result: 0 });
      expect(mix.state.bulk).toBeNull();
      expect(bulkOf(r.layer, 'line').textContent).toBe('Made 250 Shining Oricalkum.');
    } finally {
      vi.useRealTimers();
    }
  });

  it('START is Stop while a run goes: it sends no more, and counts the ones already sent', () => {
    vi.useFakeTimers();
    try {
      const { r } = big();
      start(r.layer).click();
      start(r.layer).click(); // Stop
      expect(bulkOf(r.layer, 'line').textContent).toBe('Stopping after 200 of 250...');
      expect(start(r.layer).disabled).toBe(true);
      vi.advanceTimersByTime(5000);
      expect(r.sent).toHaveLength(200);
      for (let i = 0; i < 200; i++) r.windows.onUltimate({ state: 1, result: 0 });
      expect(bulkOf(r.layer, 'line').textContent).toBe('Made 200 Shining Oricalkum. You stopped it.');
      expect(start(r.layer).disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the slots\' stones count in Max; the slots wait while a run goes; a bad count or no stones say so', () => {
    const r = rig(); // 6 Sunstones (8), 6 Moonstones (9)
    r.own.inventory!.set(14, { objectId: 14, itemId: 2035, count: 5 });
    r.own.inventory!.set(15, { objectId: 15, itemId: 2036, count: 5 });
    const mix = r.windows.jewels.mix;
    mix.open();
    mix.drop(0, 8, true);
    mix.drop(5, 9, true);
    expect(r.reserved.get(8)).toBe(5);
    expect(mix.bulkMax()).toBe(2); // the window's own five counted back in
    typeCount(r.layer, '3');
    start(r.layer).click();
    expect(r.sent).toEqual([]);
    expect(bulkOf(r.layer, 'line').textContent).toBe('Type a number from 1 to 2.');
    typeCount(r.layer, '2');
    start(r.layer).click();
    // the player's slots first; then the last pieces of a stack first (they free their bag slots)
    expect(r.sent).toEqual([
      { type: 'makeItem', itemIds: [8, 8, 8, 8, 8, 9, 9, 9, 9, 9] },
      { type: 'makeItem', itemIds: [8, 14, 14, 14, 14, 9, 15, 15, 15, 15] },
    ]);
    expect(r.windows.take(14)).toBe('refused');
    serve(r, (r.sent[0] as { itemIds: number[] }).itemIds);
    r.windows.onUltimate({ state: 1, result: 0 });
    serve(r, (r.sent[1] as { itemIds: number[] }).itemIds);
    r.windows.onUltimate({ state: 1, result: 0 });
    start(r.layer).click(); // one Sunstone and one Moonstone left
    expect(r.sent).toHaveLength(2);
    expect(bulkOf(r.layer, 'line').textContent).toBe('One needs 5 Sunstone and 5 Moonstone.');
  });

  it('a window closed mid-run drops the answers still on their way, also once it is open again', () => {
    const r = rig();
    r.own.inventory!.set(8, { objectId: 8, itemId: 2035, count: 15 });
    r.own.inventory!.set(9, { objectId: 9, itemId: 2036, count: 15 });
    const mix = r.windows.jewels.mix;
    mix.open();
    typeCount(r.layer, '2');
    start(r.layer).click();
    expect(r.sent).toHaveLength(2);
    mix.close();
    expect(r.reserved.size).toBe(0);
    mix.open();
    r.windows.onUltimate({ state: 1, result: 0 });
    r.windows.onUltimate({ state: 1, result: 0 });
    expect(mix.state.bulk).toBeNull();
    expect(r.layer.querySelector('.hud-mix-jewel-confirm')).toBeNull();
    typeCount(r.layer, '1');
    start(r.layer).click();
    r.windows.onUltimate({ state: 1, result: 0 }); // this make's own answer
    expect(r.layer.querySelector('.hud-mix-jewel-confirm')).not.toBeNull();
  });
});

describe('Create Unique / Ultimate Weapon (CWndChangeWeapon)', () => {
  it('Unique: a general weapon of 60+, Shining Oricalkum, its level’s jewel; START sends weapon, jewel, Oricalkum', () => {
    const r = rig();
    const change = r.windows.jewels.change;
    expect(change.openAs('unique')).toBe(true);
    expect(r.layer.querySelector('.hud-change-weapon .hud-window-title')!.textContent).toBe('Upgrade to a Unique Weapon');
    expect(change.openAs('ultimate')).toBe(false); // either type open: TID_GAME_CHANGE_NOWUSING
    expect(r.said).toEqual(['TID_GAME_CHANGE_NOWUSING']);
    expect(r.windows.take(12)).toBe('pass'); // a potion is used as it would be
    r.windows.take(10); // a jewel before the weapon: ignored
    r.windows.take(4); // a unique sword in the Unique window: ignored
    expect(change.state.slots).toEqual([null, null, null]);
    r.windows.take(3);
    r.windows.take(11); // Topaz is 60-70; a level 75 sword takes a Ruby
    r.windows.take(10);
    r.windows.take(7);
    expect(change.state.slots).toEqual([3, 7, 10]);
    button(r.layer, 'hud-change-weapon', 'WIDC_START').click();
    expect(r.sent).toEqual([{ type: 'transWeapon', weaponId: 3, gem1Id: 10, gem2Id: 7 }]);
    r.windows.onUltimate({ state: 2, result: 1 });
    expect(r.alerts).toEqual(['TID_GAME_CGWEAPON_FAILED']);
    expect(change.state.slots).toEqual([null, null, null]);
    expect(r.reserved.size).toBe(0);
    r.windows.onUltimate({ state: 2, result: 2 }); // cancel closes it
    expect(change.isOpen).toBe(false);
  });

  it('Ultimate: a unique weapon at +10 or more; the bag closing leaves it open', () => {
    const r = rig();
    const change = r.windows.jewels.change;
    change.openAs('ultimate');
    r.windows.take(3); // a general sword: ignored
    r.windows.take(4);
    expect(change.state.slots[0]).toBe(4);
    r.windows.bagClosed();
    expect(change.isOpen).toBe(true);
    r.windows.dismiss();
    expect(change.isOpen).toBe(false);
  });
});

describe('Remove Jewel (CWndRemoveJewel)', () => {
  it('an Ultimate weapon with sockets and a Moonstone; the jewels and their stats; START sends and closes', () => {
    const r = rig();
    const remove = r.windows.jewels.removeJewel;
    remove.open();
    r.windows.take(10); // a Ruby is a material but not a Moonstone
    expect(r.said).toEqual(['TID_GAME_REMOVE_JEWEL_ERROR1']);
    r.windows.take(9);
    r.own.inventory!.set(13, { objectId: 13, itemId: 20148, count: 1 }); // no socket open
    r.windows.take(13);
    expect(r.said.at(-1)).toBe('TID_GAME_REMOVE_JEWEL_ERROR2');
    r.windows.take(5);
    expect(remove.state).toEqual({ weapon: 5, moonstone: 9 });
    const window = r.layer.querySelector<HTMLElement>('.hud-remove-jewel')!;
    // the families' names; "#NAME?" in the English texts is the DST's name instead
    const stats = [...window.querySelectorAll('.hud-remove-jewel-stat')].map((s) => s.textContent);
    expect(stats[0]).not.toBe('#NAME?');
    expect(stats[0]!.length).toBeGreaterThan(0);
    expect(stats[2]).toBe('');
    button(r.layer, 'hud-remove-jewel', 'WIDC_START').click();
    expect(r.sent).toEqual([{ type: 'removeGem', weaponId: 5, gemId: 9 }]);
    expect(remove.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });
});

describe('Remove Jewel: the job options (custom, owner 2026-12-29)', () => {
  it("labels a jewel past the nine families by its ability's stat", () => {
    ULTIMATE.abilities.push({ dst: 86, jewels: [{ jewel: 2032, ability: 21600, values: [1] }] });
    TEXTS.TID_TOOLTIP_DST_TWOHANDMASTER_DMG = 'Two-hand Damage';
    try {
      const r = rig();
      r.own.inventory!.get(5)!.ultimate = [21600, 2040, 0];
      r.windows.jewels.removeJewel.open();
      r.windows.take(9);
      r.windows.take(5);
      const stats = [...r.layer.querySelectorAll<HTMLElement>('.hud-remove-jewel .hud-remove-jewel-stat')];
      expect(stats.map((s) => s.textContent).slice(0, 3)).toEqual(['Two-hand Damage', 'TID_TOOLTIP_MAXHP', '']);
      expect(stats[0]!.style.color).not.toBe('');
    } finally {
      ULTIMATE.abilities.pop();
      delete TEXTS.TID_TOOLTIP_DST_TWOHANDMASTER_DMG;
    }
  });
});

describe('Remove Element upgrading (CWndRemoveAttribute)', () => {
  it('an item with an element upgrade; START asks; YES sends; TRUE says so and closes both', () => {
    const r = rig();
    const remove = r.windows.removeAttribute;
    remove.open();
    r.windows.take(3); // a sword with no element upgrade: a box
    expect(r.alerts).toEqual(['TID_GAME_REMOVE_ERROR']);
    expect(r.windows.take(12)).toBe('pass');
    r.windows.take(6);
    expect(remove.state.item).toBe(6);
    button(r.layer, 'hud-remove-attribute', 'WIDC_START').click();
    expect(remove.state.confirmOpen).toBe(true);
    expect(r.layer.querySelector('.hud-remove-attribute-confirm')!.textContent).toContain('TID_GAME_REMOVE_ATTRIBUTE');
    button(r.layer, 'hud-remove-attribute-confirm', 'WIDC_YES').click();
    expect(r.sent).toEqual([{ type: 'removeAttribute', itemId: 6 }]);
    expect(remove.state.confirmOpen).toBe(true); // the box stays
    remove.onResult(true);
    expect(r.alerts.at(-1)).toBe('TID_GAME_REMOVE_ATTRIBUTE_CONFIRM');
    expect(remove.isOpen).toBe(false);
    expect(remove.state.confirmOpen).toBe(false);
  });
});

describe('Remove a Pierced Card (CWndRemovePiercing)', () => {
  it('a pierced item with a card; its cards’ stats; START sends and closes', () => {
    const r = rig();
    const remove = r.windows.removePiercing;
    remove.open();
    r.windows.take(3); // a sword with no card
    expect(r.said).toEqual(['TID_GAME_REMOVE_PIERCING_ERROR_EX']);
    r.windows.take(6);
    const window = r.layer.querySelector<HTMLElement>('.hud-remove-piercing')!;
    expect(window.querySelector('[data-control="WIDC_STATIC_PIERCING1"]')!.textContent).toContain('+3');
    // a suit has four sockets: rows 5-10 red
    expect(window.querySelectorAll('[data-unused]')).toHaveLength(6);
    button(r.layer, 'hud-remove-piercing', 'WIDC_START').click();
    expect(r.sent).toEqual([{ type: 'piercingRemove', itemId: 6 }]);
    expect(remove.isOpen).toBe(false);
  });
});

/** A sword with a reduced level requirement, two blessed costumes, a costume without a blessing and an awakened suit. */
const blessing = (dst: number, adj: number): bigint => BigInt((dst << 10) | adj) << 8n;
const LEVEL_DOWN_5 = 1n << 62n;
function removalRig() {
  const r = rig();
  const extra: Array<[number, number, bigint | undefined]> = [
    [14, 57, LEVEL_DOWN_5], [15, 9500, blessing(1, 5)], [16, 9500, undefined], [17, 9501, blessing(3, 7)], [18, 600, blessing(1, 4)],
  ];
  (r.host.props as Map<number, WebItemProp>).set(9500, itemProp({ id: 9500, kind2: 7, kind3: 18, part: 27, name: 'Costume', icon: 'items/c.png' }));
  (r.host.props as Map<number, WebItemProp>).set(9501, itemProp({ id: 9501, kind2: 7, kind3: 0, part: 8, name: 'Cloak', icon: 'items/k.png' }));
  for (const [objectId, itemId, randomOption] of extra) r.own.inventory!.set(objectId, { objectId, itemId, count: 1, randomOption });
  return r;
}

describe('Remove Level Reduction (CWndLvReqDown)', () => {
  it('takes only a level-reduced item; START sends it and closes', () => {
    const r = removalRig();
    const remove = r.windows.removeLevelDown;
    remove.open();
    expect(r.layer.querySelector('.hud-remove-level-down')!.textContent).toContain('Level Reduction cannot be returned once removed.');
    const start = button(r.layer, 'hud-remove-level-down', 'WIDC_START');
    expect(start.disabled).toBe(true);
    expect(r.windows.take(12)).toBe('pass'); // a potion is still used
    expect(r.windows.take(3)).toBe('taken'); // no reduction
    expect(r.said).toEqual(['TID_GAME_INVALID_TARGET_ITEM']);
    expect(remove.state.item).toBeNull();
    r.windows.take(14);
    expect(remove.state.item).toBe(14);
    expect(r.reserved.get(14)).toBe(1);
    start.click();
    expect(r.sent).toEqual([{ type: 'removeItemLevelDown', itemId: 14 }]);
    expect(remove.isOpen).toBe(false);
    expect(r.reserved.has(14)).toBe(false);
  });
});

describe('Remove Premium Item Blessing (CWndBlessingCancel)', () => {
  it('takes only a blessed costume or cloak, the last one put in; START sends it and closes', () => {
    const r = removalRig();
    const remove = r.windows.removeBlessing;
    remove.open();
    expect(r.layer.querySelector('.hud-remove-blessing')!.textContent).toContain('Cancel the Blessing of an item here.');
    r.windows.take(16); // no blessing
    r.windows.take(18); // a suit's awakening is no blessing
    expect(r.said).toEqual(['TID_GAME_BLESSEDNESS_CANCEL', 'TID_GAME_BLESSEDNESS_CANCEL']);
    expect(remove.state.item).toBeNull();
    r.windows.take(15);
    r.windows.take(17);
    expect(remove.state.item).toBe(17);
    expect([...r.reserved]).toEqual([[17, 1]]);
    button(r.layer, 'hud-remove-blessing', 'WIDC_START').click();
    expect(r.sent).toEqual([{ type: 'blessednessCancel', itemId: 17 }]);
    expect(remove.isOpen).toBe(false);
  });

  it('a press on the slot lets the item go; closing the bag closes the window', () => {
    const r = removalRig();
    const remove = r.windows.removeBlessing;
    remove.open();
    r.windows.take(15);
    r.layer.querySelector('.hud-remove-blessing [data-slot]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(remove.state.item).toBeNull();
    expect(r.reserved.size).toBe(0);
    expect(button(r.layer, 'hud-remove-blessing', 'WIDC_START').disabled).toBe(true);
    r.windows.bagClosed();
    expect(remove.isOpen).toBe(false);
  });
});

describe('the Repair window (CWndRepairItem)', () => {
  it('the cost formula: the endurance lost in percent times dwCost / 1000 + 1 (WndRepairItem.cpp:139-140)', () => {
    expect(repairCost(400, 1000, 5000)).toBe(60 * 6);
    expect(repairCost(-1, 1000, 999)).toBe(100);
  });

  it('refused while busy; a worn item adds its cost; refusals; OK sends the worn ones; moving closes it and the bag', () => {
    const r = rig();
    const repair = r.windows.repair;
    r.setBusy('TID_GAME_REPAIR_TAKEBANK');
    expect(repair.open()).toBe(false);
    expect(r.said).toEqual(['TID_GAME_REPAIR_TAKEBANK']);
    r.setBusy(null);
    expect(repair.open()).toBe(true);
    expect(r.bagOpened()).toBe(true);
    expect(repair.open()).toBe(false);
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_STILL');
    expect(r.windows.take(3)).toBe('taken'); // the double-click: TID_GAME_REPAIR_NOTUSE
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_NOTUSE');
    repair.drop(0, 12); // a potion
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_DONOT');
    repair.drop(0, 6); // the suit has no hit point lost... it has none at all: 0 of 500
    expect(repair.state.cells[0]).toBe(6);
    expect(repair.state.cost).toBe(100 * 1);
    repair.drop(1, 3);
    expect(repair.state.cost).toBe(100 + 60 * 6);
    expect(r.layer.querySelector('.hud-repair [data-control="WIDC_STATIC3"]')!.textContent).toBe('460');
    r.own.equipmentObjectIds[0] = 13;
    repair.drop(2, 13);
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_EQUIP');
    button(r.layer, 'hud-repair', 'WIDC_OK').click();
    expect(r.sent).toEqual([{ type: 'repair', objectIds: [6, 3] }]);
    expect(repair.isOpen).toBe(true); // OK leaves it open
    r.windows.dismiss();
    expect(repair.isOpen).toBe(false);
    expect(r.bagOpened()).toBe(false);
    expect(r.reserved.size).toBe(0);
  });

  it('not enough Penya, full endurance, and nothing left to repair', () => {
    const r = rig();
    const repair = r.windows.repair;
    repair.open();
    r.own.gold = 100;
    repair.drop(0, 3);
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_NOTENOUGHPENYA');
    r.own.inventory!.set(3, { ...r.own.inventory!.get(3)!, hitPoint: 1000 });
    repair.drop(0, 3);
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_FULLENDURANCE');
    r.own.gold = 10_000;
    repair.drop(0, 6);
    r.own.inventory!.set(6, { ...r.own.inventory!.get(6)!, hitPoint: 500 }); // repaired meanwhile
    button(r.layer, 'hud-repair', 'WIDC_OK').click();
    expect(r.said.at(-1)).toBe('TID_GAME_REPAIR_NO');
    expect(r.sent).toEqual([]);
  });

  it('a phone taps an item into the first empty cell', () => {
    const r = rig(true);
    r.windows.repair.open();
    expect(r.windows.tapItem(6)).toBe('taken');
    expect(r.windows.repair.state.cells[0]).toBe(6);
  });
});

describe('the GM ResistItem window (CWndUpgradeBase, APP_TEST)', () => {
  it('opens with the bag; its first slot takes armour or a weapon by a drop, not a worn one; a premium element is refused', () => {
    const r = rig();
    const resist = r.windows.resistItem;
    expect(resist.slot).toBeNull();
    resist.open();
    expect(r.layer.querySelector('.hud-resist-item .hud-window-title')!.textContent).toBe('Upgrade');
    expect(r.windows.take(3)).toBe('pass'); // the double-click goes nowhere near it
    resist.drop(12); // a potion: ignored
    expect(resist.slot).toBeNull();
    r.own.inventory!.set(13, { objectId: 13, itemId: 20148, count: 1, resistSMItemId: 26453 });
    resist.drop(13);
    expect(r.alerts).toEqual(['TID_GAME_NOTUPGRADE']);
    r.own.equipmentObjectIds[0] = 4;
    resist.drop(4);
    expect(r.said).toEqual(['TID_GAME_EQUIPPUT']);
    resist.drop(3);
    expect(resist.slot).toBe(3);
    expect(r.reserved.get(3)).toBe(1);
    r.windows.bagClosed();
    expect(resist.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });
});

describe('custom (owner 2026-11-19): the Craft Card among the item NPC windows', () => {
  it('opens for Bozman, gets the bag presses, sends through the host, and closes with the others', () => {
    const r = rig();
    r.own.inventory!.set(20, { objectId: 20, itemId: 20280, count: 3 });
    r.own.inventory!.set(21, { objectId: 21, itemId: 3207, count: 2 });
    const craft = r.windows.craftCard;
    expect(craft.openAt(0x3001)).toBe(true);
    expect(r.windows.isOpen).toBe(true);
    expect(r.windows.take(12)).toBe('refused'); // a potion
    expect(r.windows.take(20)).toBe('taken');
    expect(r.windows.tapItem(21)).toBe('taken');
    expect(craft.state.stone).toBe(20);
    expect(craft.state.cards[0]).toBe(21);
    r.layer.querySelector<HTMLButtonElement>('.hud-craft-card [data-craft="craft"]')!.click();
    expect(r.sent).toEqual([{ type: 'craftCard', npcId: 0x3001, stoneId: 20, cardIds: [21], tries: 1, stopOnSuccess: false }]);
    r.windows.dismiss(); // the player moved
    expect(craft.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });
});

describe('custom (owner 2026-12-23): Craft Accessory among the item NPC windows', () => {
  it('opens for Bozman without the bag, leaves the bag presses alone, sends through the host, and closes with the others', () => {
    const r = rig(true); // a phone
    r.own.inventory!.set(20, { objectId: 20, itemId: 20280, count: 10 });
    r.own.inventory!.set(21, { objectId: 21, itemId: 20612, count: 10 });
    expect(r.windows.craftAccessory.openAt(0x3001)).toBe(true);
    expect(r.bagOpened()).toBe(false);
    expect(r.windows.take(12)).toBe('pass'); // a potion is used as ever
    r.layer.querySelector<HTMLButtonElement>('.hud-craft-accessory [data-craft="craft"]')!.click();
    expect(r.sent).toEqual([{ type: 'craftAccessory', npcId: 0x3001, kind: 0 }]);
    r.windows.dismiss(); // the player moved
    expect(r.windows.isOpen).toBe(false);
  });
});

describe('custom (owner 2026-12-23): Create EX Protection Scroll', () => {
  const EXPROTECT = 8;
  const setUp = (counts: readonly number[] = [12, 7, 3, 5], mobile = false) => {
    const r = rig(mobile);
    [10464, 10488, 10465, 26473].forEach((itemId, k) => {
      if (counts[k]! > 0) r.own.inventory!.set(50 + k, { objectId: 50 + k, itemId, count: counts[k]! });
    });
    r.windows.exProtect.open();
    const root = r.layer.querySelector<HTMLElement>('.hud-ex-protect')!;
    const line = () => root.querySelector('[data-bulk="line"]')!.textContent;
    const type = (text: string): void => {
      const box = root.querySelector<HTMLInputElement>('[data-bulk="count"]')!;
      box.value = text;
      box.dispatchEvent(new Event('input'));
    };
    return { ...r, root, line, type, start: () => button(r.layer, 'hud-ex-protect', 'WIDC_START'),
      counts: () => [...root.querySelectorAll<HTMLElement>('.ex-protect-count')].map((c) => `${c.textContent} ${c.dataset.enough}`) };
  };

  it('shows the four scrolls the bag has and what one takes, without opening the bag, and leaves the bag presses alone', () => {
    const r = setUp([12, 7, 3, 0], true);
    expect([...r.root.querySelectorAll('.ex-protect-part .ex-protect-name')].map((n) => n.textContent)).toEqual(['SProtect', 'XProtect', 'GProtect', 'AProtect']);
    expect(r.counts()).toEqual(['12 / 1 true', '7 / 1 true', '3 / 1 true', '0 / 1 false']);
    expect([r.bagOpened(), r.windows.take(12)]).toEqual([false, 'pass']);
    r.start().click();
    expect(r.line()).toBe('One needs a Scroll of SProtect, XProtect, GProtect and AProtect.');
    expect(r.sent).toEqual([]);
  });

  it('START makes the count: one request, held until the answer, then the box with the scroll', () => {
    const r = setUp();
    r.root.querySelector<HTMLButtonElement>('[data-bulk="max"]')!.click();
    expect(r.counts()).toEqual(['12 / 3 true', '7 / 3 true', '3 / 3 true', '5 / 3 true']);
    r.start().click();
    r.start().click();
    expect(r.sent).toEqual([{ type: 'exProtect', count: 3 }]);
    expect(r.start().disabled).toBe(true);
    r.windows.onUltimate({ state: EXPROTECT, result: 0 });
    expect(r.line()).toBe('Made 3 EX Protection Scrolls.');
    expect(r.layer.querySelector('.hud-mix-jewel-confirm')!.textContent).toContain('Made 3 EX Protection Scrolls.');
    expect(r.start().disabled).toBe(false);
  });

  it('a count over the bag is not sent; the bag counts follow; a full bag and a refusal say so', () => {
    const r = setUp();
    r.type('4');
    expect(r.counts()[2]).toBe('3 / 4 false');
    r.start().click();
    expect([r.line(), r.sent.length]).toEqual(['Type a number from 1 to 3.', 0]);
    r.own.inventory!.get(52)!.count = 9;
    r.windows.exProtect.refresh();
    expect(r.counts()[2]).toBe('9 / 4 true');
    r.start().click();
    r.windows.onUltimate({ state: EXPROTECT, result: 4 });
    expect(r.line()).toBe('Not enough space in the inventory.');
    r.start().click();
    r.windows.onUltimate({ state: EXPROTECT, result: 2 });
    expect(r.line()).toBe('Cannot be done.');
    r.windows.dismiss(); // the player moved
    expect(r.windows.isOpen).toBe(false);
  });
});

describe('the Hero skill level-up (CWndHeroSkillUp, 2026-11-30)', () => {
  /** The rig's Ruby (10, two) and Topaz (11), and a Diamond (14), an Emerald (15) and a Sapphire (16). */
  function heroRig(mobile = false) {
    const r = rig(mobile);
    for (const [objectId, itemId] of [[14, 2029], [15, 2030], [16, 2031]] as const) r.own.inventory!.set(objectId, { objectId, itemId, count: 1 });
    return r;
  }
  const slotOf = (layer: HTMLElement, i: number) => layer.querySelector<HTMLElement>(`.hud-hero-skill-up [data-slot="${i}"]`)!;
  const iconOf = (box: HTMLElement) => box.querySelector('img')?.getAttribute('src') ?? null;

  it('each jewel to its own slot; OK with all five sends them Diamond to Topaz; the answer says so and closes; refused while open', () => {
    const r = heroRig();
    const hero = r.windows.heroSkillUp;
    expect(hero.open()).toBe(true);
    const win = r.layer.querySelector<HTMLElement>('.hud-hero-skill-up')!;
    expect(win.querySelector('.hud-window-title')!.textContent).toBe('Hero Skill Level');
    expect(win.querySelector('[data-control="WIDC_TEXT1"]')!.textContent).toContain('- Hero Skill Level Up -');
    // the jewel each slot wants, drawn above it (m_PicJewel), and the slots empty
    const pictures = [1, 2, 3, 4, 5].map((i) => iconOf(win.querySelector<HTMLElement>(`[data-control="WIDC_CUSTOM${i}"]`)!));
    expect(pictures).toEqual(['diamond', 'emerald', 'sapphire', 'ruby', 'topaz'].map((name) => `/assets/items/${name}.png`));
    expect([0, 1, 2, 3, 4].map((i) => iconOf(slotOf(r.layer, i)))).toEqual([null, null, null, null, null]);
    expect(hero.open()).toBe(false); // MMI_LEGEND_SKILLUP again: TID_GAME_WND_OVERLAPED
    expect(r.said).toEqual(['TID_GAME_WND_OVERLAPED']);
    expect(r.windows.take(12)).toBe('pass'); // a potion is used as it would be
    expect(r.windows.take(8)).toBe('pass'); // so is a Sunstone
    // the bag's double-clicks, in any order: each jewel to its slot (SetJewel)
    for (const id of [11, 14, 10, 16]) expect(r.windows.take(id)).toBe('taken');
    expect(button(r.layer, 'hud-hero-skill-up', 'WIDC_OK').disabled).toBe(true);
    expect(r.windows.take(15)).toBe('taken');
    expect(hero.state.slots).toEqual([14, 15, 16, 10, 11]);
    expect(iconOf(slotOf(r.layer, 3))).toBe('/assets/items/ruby.png');
    // the second Ruby of the stack: its slot is full, nothing changes; the Topaz has no piece left
    expect(r.windows.take(10)).toBe('taken');
    expect(r.windows.take(11)).toBe('pass');
    expect(r.reserved.get(10)).toBe(1);
    button(r.layer, 'hud-hero-skill-up', 'WIDC_OK').click();
    button(r.layer, 'hud-hero-skill-up', 'WIDC_OK').click(); // m_bSendHeroSkillup: once
    expect(r.sent).toEqual([{ type: 'legendSkillUp', itemIds: [14, 15, 16, 10, 11] }]);
    expect(hero.state.sent).toBe(true);
    hero.onResult(1);
    expect(r.alerts).toEqual(['TID_GAME_HEROSKILLUP_SUCCESS']);
    expect(hero.isOpen).toBe(false);
    expect(r.reserved.size).toBe(0);
  });

  it('a drop takes only its slot\'s jewel; a tap lets one go on a phone; the bag closing leaves it open; -1 and 0 say so', () => {
    const r = heroRig(true);
    const hero = r.windows.heroSkillUp;
    hero.open();
    expect(r.bagOpened()).toBe(true); // a phone's panel comes with the bag
    hero.drop(0, 10); // a Ruby on the Diamond's slot: ignored (OnDropIcon's m_JewelID)
    expect(hero.state.slots).toEqual([null, null, null, null, null]);
    hero.drop(3, 10);
    expect(r.windows.tapItem(14)).toBe('taken'); // a phone's tap on a bag jewel
    expect(hero.state.slots).toEqual([14, null, null, 10, null]);
    slotOf(r.layer, 3).click(); // a tap on a filled slot lets it go (OnLButtonDblClk)
    expect(hero.state.slots).toEqual([14, null, null, null, null]);
    expect(r.reserved.get(10)).toBeUndefined();
    r.windows.bagClosed();
    expect(hero.isOpen).toBe(true);
    hero.onResult(-1);
    expect(r.alerts).toEqual(['TID_GAME_HEROSKILLUP_MAX']);
    expect(hero.isOpen).toBe(false);
    hero.open();
    hero.onResult(0);
    expect(r.alerts).toEqual(['TID_GAME_HEROSKILLUP_MAX', 'TID_GAME_HEROSKILLUP_FAIL']);
    hero.open();
    r.windows.dismiss(); // the player moved
    expect(hero.isOpen).toBe(false);
  });
});

describe('custom (owner 2026-12-20): Remove Jewel takes Extreme Armor', () => {
  it('an EX piece and a Moonstone send REMOVEGEM', () => {
    const r = rig();
    PROPS.set(700, itemProp({ id: 700, kind1: 2, kind2: 10, kind3: 18, name: 'Nox Suit', limitLevel: 120 }));
    r.own.inventory!.set(20, { objectId: 20, itemId: 700, count: 1, abilityOption: 10, ultimate: [2040] });
    r.windows.jewels.removeJewel.open();
    r.windows.take(9);
    r.windows.take(20);
    expect(r.windows.jewels.removeJewel.state).toEqual({ weapon: 20, moonstone: 9 });
  });
});
