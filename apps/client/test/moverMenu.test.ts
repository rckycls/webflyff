// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebNpc } from '@flyffweb/formats';
import { MENU_RANGE, MMI, MoverMenu, npcMenuEntries, soleEntry } from '../src/world/hud/moverMenu';

const text = (id: string, textId: number, value: string) => [id, { id, text: value, textId, color: 0xffffffff }] as const;
const TEXTS = new Map([
  text('TID_MMI_DIALOG', 7000, 'Dialog'), text('TID_MMI_TRADE', 7002, 'Trade'), text('TID_MMI_BANKING', 7009, 'Deposit'),
  text('TID_MMI_GUILDBANKING', 7015, 'Guild Warehouse'), text('TID_MMI_ARENA_ENTER', 7080, 'Arena'),
]);
const JULIA: WebNpc = { key: 'MaFl_Juria', name: 'Julia', menus: [0, 9, 15, 16, 17, 18, 2, 137] };

describe('npcMenuEntries (CWndWorld::ShowMoverMenu, WndWorld.cpp:6649-6684)', () => {
  it("Julia's menu is in MMI order, without the guild warehouse", () => {
    expect(npcMenuEntries(JULIA, TEXTS, false).map((entry) => entry.id)).toEqual([0, 2, 9, 16, 17, 18, 137]);
  });

  it("2026-11-15: the Housing Specialist's Enter House and Enter Friend's House, and the door's Exit House, work (:5221-5234)", () => {
    const charlie = { key: 'Mafl_Charlie', name: 'Charlie', menus: [0, 2, 122, 123] } as unknown as Parameters<typeof npcMenuEntries>[0];
    const door = { key: 'NPC_Door', name: '', menus: [124, 123] } as unknown as Parameters<typeof npcMenuEntries>[0];
    expect(npcMenuEntries(charlie, TEXTS, false).filter((e) => e.id >= 122).map((e) => [e.id, e.enabled])).toEqual([[122, true], [123, true]]);
    expect(npcMenuEntries(door, TEXTS, false).map((e) => [e.id, e.enabled])).toEqual([[123, true], [124, true]]);
  });

  it("custom (owner 2026-11-19, 2026-12-23): Bozman's menu is Dialog, Trade, Craft Card and Craft Accessory under it (the last two no MMIs)", () => {
    const bozman: WebNpc = { key: 'MaSa_Bozman', name: 'Bozman', menus: [0, 2], vendorTabs: { 0: 'Mercenary' } };
    expect(npcMenuEntries(bozman, TEXTS, false)).toEqual([
      { id: MMI.DIALOG, label: 'Dialog', enabled: true },
      { id: MMI.TRADE, label: 'Trade', enabled: true },
      { id: MMI.CRAFT_CARD, label: 'Craft Card', enabled: true },
      { id: MMI.CRAFT_ACCESSORY, label: 'Craft Accessory', enabled: true },
    ]);
    expect(soleEntry(bozman, npcMenuEntries(bozman, TEXTS, false))).toBeNull();
    expect(npcMenuEntries(JULIA, TEXTS, false).some((entry) => entry.id === MMI.CRAFT_CARD)).toBe(false);
  });

  it('2026-11-15: Guild Warehouse shows, enabled, with a guild and the guild bank on (:6669-6674)', () => {
    const entry = npcMenuEntries(JULIA, TEXTS, false, true).find((e) => e.id === MMI.GUILDBANKING);
    expect(entry).toEqual({ id: 15, label: 'Guild Warehouse', enabled: true });
  });

  it("Dialog, a shop's Trade and a teleporter's Teleport are enabled; the rest is greyed", () => {
    const enabled = (npc: WebNpc) => npcMenuEntries(npc, TEXTS, false).filter((entry) => entry.enabled).map((entry) => entry.id);
    // 2026-11-10 (bank-mail): and Deposit
    expect(enabled(JULIA)).toEqual([MMI.DIALOG, MMI.TRADE, MMI.BANKING]);
    // 2026-11-15: the Red Chip merchant's (type 1) opens too; no other type is a shop (OnBuyItem / OnBuyChipItem)
    expect(enabled({ ...JULIA, vendorType: 1 })).toEqual([MMI.DIALOG, MMI.TRADE, MMI.BANKING]);
    expect(enabled({ ...JULIA, vendorType: 2 })).toEqual([MMI.DIALOG, MMI.BANKING]);
    expect(enabled({ key: 't', name: 'T', menus: [0, 146] })).toEqual([MMI.DIALOG]);
    expect(enabled({ key: 't', name: 'T', menus: [0, 146], teleports: [{ x: 1, z: 2 }] })).toEqual([MMI.DIALOG, MMI.TELEPORTER]);
  });

  it("2026-12-14: Remove Level Reduction (71) and Remove Premium Item Blessing (79) work (WndWorld.cpp:4381-4432)", () => {
    const card: WebNpc = { key: 'MaFl_PrepaidCard', name: 'Card', menus: [MMI.LVREQDOWN_CANCEL, MMI.BLESSING_CANCEL] };
    expect([MMI.LVREQDOWN_CANCEL, MMI.BLESSING_CANCEL]).toEqual([71, 79]);
    expect(npcMenuEntries(card, TEXTS, false).map((entry) => [entry.id, entry.enabled])).toEqual([[71, true], [79, true]]);
  });

  it("Buff Pang's Get Buffed! (MMI_NPC_BUFF 74) is enabled, with its TID_MMI_DIALOG + 74 text", () => {
    const pang: WebNpc = { key: 'MaFl_Helper', name: 'Buff Pang', menus: [0, 74] };
    const texts = new Map([...TEXTS, text('TID_MMI_NPC_BUFF', 7074, 'Get Buffed!')]);
    expect(npcMenuEntries(pang, texts, true)).toEqual([
      { id: MMI.DIALOG, label: 'Dialog', enabled: true }, { id: MMI.NPC_BUFF, label: 'Get Buffed!', enabled: true },
    ]);
    expect(MMI.NPC_BUFF).toBe(74);
    expect(soleEntry({ key: 'p', name: 'P', menus: [74] }, npcMenuEntries({ key: 'p', name: 'P', menus: [74] }, texts, false))).toBe(74);
  });

  it("the Pet Tamer's entries are enabled but RES01, the exchange script's window (pets R3, R4)", () => {
    // MaFl_PetTamer (Resource/character.inc:6164-6188): DIALOG, FOODMILL 58, EGG01 96, RES 77, RES01 78, AWAK_CANCEL 104, RENAME_CANCEL 120
    const tamer: WebNpc = { key: 'MaFl_PetTamer', name: 'Pet Tamer', menus: [0, 58, 96, 77, 78, 104, 120] };
    const entries = npcMenuEntries(tamer, TEXTS, false);
    expect(entries.map((entry) => entry.id)).toEqual([0, 58, 77, 78, 96, 104, 120]);
    expect(entries.filter((entry) => !entry.enabled).map((entry) => entry.id)).toEqual([MMI.PET_RES01]);
    expect([MMI.PET_FOODMILL, MMI.PET_RES, MMI.PET_RES01, MMI.PET_EGG01, MMI.PET_AWAK_CANCEL, MMI.RENAME_CANCEL])
      .toEqual([58, 77, 78, 96, 104, 120]);
  });

  it('Arena entry is left out for a base job', () => {
    const npc: WebNpc = { key: 'a', name: 'A', menus: [0, 80] };
    expect(npcMenuEntries(npc, TEXTS, true).map((entry) => entry.id)).toEqual([0]);
    expect(npcMenuEntries(npc, TEXTS, false).map((entry) => entry.id)).toEqual([0, 80]);
  });

  it('2026-11-10: Lay\'s Enter Arena, Harold\'s Leave Arena and the Forsaken Tower are enabled; the tower runs at once', () => {
    // MaFl_Ray, MaFl_Harold, MaFl_HEAVENMAN (Resource/character.inc:6598-6611, 6515-6531, 6951-6966)
    const enabled = (npc: WebNpc) => npcMenuEntries(npc, TEXTS, false).filter((entry) => entry.enabled).map((entry) => entry.id);
    expect(enabled({ key: 'MaFl_Ray', name: 'Lay', menus: [0, 80] })).toEqual([MMI.DIALOG, MMI.ARENA_ENTER]);
    expect(enabled({ key: 'MaFl_Harold', name: 'Harold', menus: [0, 81] })).toEqual([MMI.DIALOG, MMI.ARENA_EXIT]);
    const tower: WebNpc = { key: 'MaFl_HEAVENMAN', name: 'Forsaken Tower Manager', menus: [97] };
    expect(soleEntry(tower, npcMenuEntries(tower, TEXTS, false))).toBe(MMI.HEAVEN_TOWER);
    expect([MMI.ARENA_ENTER, MMI.ARENA_EXIT, MMI.HEAVEN_TOWER]).toEqual([80, 81, 97]);
  });

  it('labels are TID_MMI_DIALOG + id', () => {
    expect(npcMenuEntries(JULIA, TEXTS, false).find((entry) => entry.id === 9)!.label).toBe('Deposit');
    const bare = npcMenuEntries({ key: 't', name: 'T', menus: [0, 2, 146] }, new Map(), false);
    expect(bare.map((entry) => entry.label)).toEqual(['Dialog', 'Trade', 'Teleport']);
  });

  it('one entry or none runs at once', () => {
    const sole = (npc: WebNpc | undefined) => soleEntry(npc, npcMenuEntries(npc, TEXTS, false));
    expect(sole({ key: 't', name: 'T', menus: [146], teleports: [{ x: 1, z: 2 }] })).toBe(146);
    expect(sole({ key: 't', name: 'T', menus: [] })).toBe(0);
    expect(sole(undefined)).toBe(0);
    expect(sole({ key: 't', name: 'T', menus: [0, 2] })).toBeNull();
    // 2026-11-10 (bank-mail): Banker Pang's Deposit and the Post Box's Mailbox run at once
    expect(sole({ key: 'MaFl_InstantBank', name: 'Bank', menus: [9] })).toBe(MMI.BANKING);
    expect(sole({ key: 'MaFl_Postbox', name: 'Post Box', menus: [25] })).toBe(MMI.POST);
    expect(MENU_RANGE).toBe(20);
  });

  it('a sole entry the browser cannot open shows the menu with it greyed instead', () => {
    const sole = (npc: WebNpc) => soleEntry(npc, npcMenuEntries(npc, TEXTS, false));
    expect(sole({ key: 't', name: 'T', menus: [146] })).toBeNull(); // a teleporter with no destinations
    expect(sole({ key: 't', name: 'T', menus: [2], vendorType: 2 })).toBeNull();
    expect(sole({ key: 't', name: 'T', menus: [2], vendorType: 1 })).toBe(MMI.TRADE); // 2026-11-15
  });
});

describe('MoverMenu (CWndMenu, WndControl.cpp:3337-3630)', () => {
  const menus: MoverMenu[] = [];
  afterEach(() => { for (const menu of menus.splice(0)) menu.dispose(); });
  const make = () => { const menu = new MoverMenu(document); menus.push(menu); document.body.append(menu.element); return menu; };

  it('opens at the given point with one button per entry, in order, the greyed ones disabled', () => {
    const menu = make();
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: 120, y: 80 }, vi.fn());
    expect(menu.isOpen).toBe(true);
    expect([menu.element.style.left, menu.element.style.top]).toEqual(['120px', '80px']);
    const buttons = [...menu.element.querySelectorAll<HTMLButtonElement>('button[data-menu-entry]')];
    expect(buttons.map((button) => button.dataset.menuEntry)).toEqual(['0', '2', '9', '16', '17', '18', '137']);
    expect(buttons.map((button) => button.disabled)).toEqual([false, false, false, true, true, true, true]);
  });

  it('choosing an enabled entry calls back once and closes; a greyed one does nothing', () => {
    const menu = make();
    const choose = vi.fn();
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: 0, y: 0 }, choose);
    menu.element.querySelector<HTMLButtonElement>('[data-menu-entry="16"]')!.click();
    expect(choose).not.toHaveBeenCalled();
    menu.element.querySelector<HTMLButtonElement>('[data-menu-entry="2"]')!.click();
    expect(choose).toHaveBeenCalledTimes(1);
    expect(choose).toHaveBeenCalledWith(2);
    expect(menu.isOpen).toBe(false);
  });

  it('remembers the NPC it was opened for until it closes', () => {
    const menu = make();
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: 0, y: 0 }, vi.fn(), 9002);
    expect(menu.npcId).toBe(9002);
    menu.close();
    expect(menu.npcId).toBeNull();
  });

  it('stays inside its layer: pushed back from the right and bottom edges, 4 px in', () => {
    const layer = document.createElement('div');
    Object.defineProperties(layer, { clientWidth: { value: 300 }, clientHeight: { value: 200 } });
    document.body.append(layer);
    const menu = new MoverMenu(document);
    menus.push(menu);
    layer.append(menu.element);
    Object.defineProperties(menu.element, { offsetWidth: { value: 100 }, offsetHeight: { value: 150 } });
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: 280, y: 120 }, vi.fn());
    expect([menu.element.style.left, menu.element.style.top]).toEqual(['196px', '46px']);
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: -20, y: -5 }, vi.fn());
    expect([menu.element.style.left, menu.element.style.top]).toEqual(['4px', '4px']);
    layer.remove();
  });

  it('a press outside or Escape closes it; no listener stays after close or dispose', () => {
    const add = vi.spyOn(document, 'addEventListener');
    const remove = vi.spyOn(document, 'removeEventListener');
    const menu = make();
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: 0, y: 0 }, vi.fn());
    menu.element.querySelector('button')!.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(menu.isOpen).toBe(true); // a press inside is the menu's
    document.body.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true }));
    expect(menu.isOpen).toBe(false);
    menu.open(npcMenuEntries(JULIA, TEXTS, false), { x: 0, y: 0 }, vi.fn());
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(escape);
    expect(menu.isOpen).toBe(false);
    expect(escape.defaultPrevented).toBe(true);
    menu.dispose();
    expect(remove.mock.calls.length).toBe(add.mock.calls.length);
    expect(menu.element.isConnected).toBe(false);
    add.mockRestore(); remove.mockRestore();
  });
});

describe('2026-11-15 (Guild Siege, B3): Frankie and Donaris (Resource/character.inc:3763-3810; WndWorld.cpp:3941-4159)', () => {
  const siegeTexts = new Map([...TEXTS, ...[26, 27, 28, 29, 30, 33, 34, 35, 36, 37, 38, 39, 40, 41].map((id) => text(`TID_MMI_${id}`, 7000 + id, `Entry ${id}`))]);
  const FRANKIE: WebNpc = { key: 'MaFl_GuildWar', name: 'Frankie', menus: [0, 26, 27, 29, 33, 37, 38, 39] };
  const DONARIS: WebNpc = { key: 'MaFl_Donaris', name: 'Donaris', menus: [0, 28, 30, 34, 35, 40] };
  const enabled = (npc: WebNpc) => npcMenuEntries(npc, siegeTexts, false).filter((entry) => entry.enabled).map((entry) => entry.id);

  it('Frankie lists Apply, Status, Join, Entry and boards 1-3, all enabled', () => {
    expect(npcMenuEntries(FRANKIE, siegeTexts, false).map((entry) => entry.id)).toEqual([0, 26, 27, 29, 33, 37, 38, 39]);
    expect(enabled(FRANKIE)).toEqual([0, 26, 27, 29, 33, 37, 38, 39]);
  });

  it('Donaris lists Cancel, Ranking, Jackpot, Jackpot2 and Info, all enabled', () => {
    expect(npcMenuEntries(DONARIS, siegeTexts, false).map((entry) => entry.id)).toEqual([0, 28, 30, 34, 35, 40]);
    expect(enabled(DONARIS)).toEqual([0, 28, 30, 34, 35, 40]);
  });

  it('the numbers are the defineNeuz.h ones; BESTPLAYER 36 and PENYA_RETURN 41 stay greyed (no NPC carries them)', () => {
    expect([MMI.GUILDWAR_APP, MMI.GUILDWAR_STATE, MMI.GUILDWAR_CANCEL, MMI.GUILDWAR_JOIN, MMI.GUILDCOMBAT_RANKING]).toEqual([26, 27, 28, 29, 30]);
    expect([MMI.GUILDCOMBAT_SELECTION, MMI.GUILDCOMBAT_JACKPOT, MMI.GUILDCOMBAT_JACKPOT2, MMI.GUILDCOMBAT_BESTPLAYER]).toEqual([33, 34, 35, 36]);
    expect([MMI.GUILDCOMBAT_INFO_BOARD1, MMI.GUILDCOMBAT_INFO_BOARD2, MMI.GUILDCOMBAT_INFO_BOARD3, MMI.GUILDCOMBAT_INFO_TEX, MMI.GUILDCOMBAT_PENYA_RETURN]).toEqual([37, 38, 39, 40, 41]);
    expect(enabled({ key: 'x', name: 'x', menus: [0, 36, 41] })).toEqual([0]);
  });
});

describe('custom (owner 2026-12-23): Create EX Protection Scroll', () => {
  it('is offered by whoever makes Shining Oricalkum, and no one else', () => {
    const peach: WebNpc = { key: 'MaFl_Peach', name: 'Peach', menus: [0, 2, 51, 52, 53, 71, 79] };
    expect(npcMenuEntries(peach, TEXTS, false).at(-1)).toEqual({ id: MMI.EXPROTECT, label: 'Create EX Protection Scroll', enabled: true });
    expect(npcMenuEntries(JULIA, TEXTS, false).some((e) => e.id === MMI.EXPROTECT)).toBe(false);
  });
});

describe('custom (owner 2026-12-20): Create Extreme Armor', () => {
  it("is offered by whoever makes Ultimate weapons, and no one else", () => {
    const bobo: WebNpc = { key: 'MaFl_Bobochan', name: 'BoBoChan', menus: [0, 54, 55] };
    expect(npcMenuEntries(bobo, TEXTS, false).find((e) => e.id === MMI.EXARMOR)).toEqual({ id: MMI.EXARMOR, label: 'Create Extreme Armor', enabled: true });
    expect(npcMenuEntries(JULIA, TEXTS, false).some((e) => e.id === MMI.EXARMOR)).toBe(false);
  });
});
