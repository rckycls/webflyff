// The menu beside an NPC that a press on it opens, as Neuz builds and draws it:
//
//   CWndWorld::ShowMoverMenu   _Interface/WndWorld.cpp:6517-6710   within 20 units: one entry (or none: Dialog) runs at
//                                                                  once; more give the menu at the right and top of the
//                                                                  NPC's bound rect, every set entry in ascending MMI
//                                                                  number, the guild warehouse only with a guild, the
//                                                                  arena only past the base job
//   CWndMenu                   _Interface/WndControl.cpp:3337-3630 a frame of ARGB(255,226,198,181), white inside;
//                                                                  items 20 px on a 22 px pitch from (2, 2), as wide as
//                                                                  the widest text + 60, the text at (24, 4) in black;
//                                                                  it hides when it loses the focus (a press elsewhere)
//   CWndMenu::AppendMenu       WndControl.cpp:3408-3426            each item's text TID_MMI_DIALOG + id (7000 + id)
//
// Entries the browser cannot open (Deposit, Repair, the rankings ...) are shown greyed, where Neuz opens their windows
// (plan decision 3). Escape closes it at once (decision 4). The sizes are the CSS's (`.hud-mover-menu`, style.css).

import type { WebNpc } from '@flyffweb/formats';
import type { Texts } from '../gameData';
import { opensShop } from './chipShop';
import { isOpengKey } from '../hideSeek/hideSeekData'; // custom (owner 2026-12-07): Hide and Seek
import { isXmasSantaKey } from '../xmas/xmasData'; // custom (owner 2026-12-12/13): the Christmas exchange

export interface MenuEntry { id: number; label: string; enabled: boolean }
/** The MMI ids the browser acts on (Resource/defineNeuz.h:92-305). */
export const MMI = {
  DIALOG: 0, TRADE: 2, GUILDBANKING: 15, PIERCING: 23, PET_STATUS: 49, PET_RELEASE: 50, PET_FOODMILL: 58, NPC_BUFF: 74,
  PET_RES: 77, PET_RES01: 78, ARENA_ENTER: 80, PET_EGG01: 96, PET_AWAK_CANCEL: 104, RENAME_CANCEL: 120,
  SMELT_SAFETY_GENERAL: 134, SMELT_SAFETY_ACCESSORY: 135, SMELT_SAFETY_PIERCING: 136, BUFFPET_STATUS: 141,
  BUFFPET_RELEASE: 142, TELEPORTER: 146,
  /** 2026-11-10: Jewel Setting and Create Jewels (jewels/jewelWindows.ts). */
  SMELT_JEWEL: 52, SMELT_EXTRACTION: 53,
  /** 2026-11-10: Leave Arena (Harold) and the Forsaken Tower (hud/heavenTowerWindow.ts). */
  ARENA_EXIT: 81, HEAVEN_TOWER: 97,
  /** 2026-11-10 (bank-mail): Deposit (the bank, bank/bankHud.ts) and Mailbox (the post, post/postHud.ts). */
  BANKING: 9, POST: 25,
  /** 2026-11-10: the Priest of Confession's Summon Angel (angel/summonAngelWindow.ts; defineNeuz.h:136). */
  SUMMON_ANGEL: 43,
  /**
   * 2026-11-11: the rest of the jewel and safe upgrade menus, and the Repair window (items/itemNpcWindows.ts;
   * defineNeuz.h:106-299).
   */
  REPAIR: 14, SMELT_MIXJEWEL: 51, SMELT_CHANGEGWEAPON: 54, SMELT_CHANGEUWEAPON: 55, ATTRIBUTE: 59, SMELT_REMOVE_PIERCING: 72,
  SMELT_REMOVE_JEWEL: 95, SMELT_SAFETY_ELEMENT: 167,
  LVREQDOWN_CANCEL: 71, BLESSING_CANCEL: 79,
  /** 2026-11-30: the Mysterious Robed Girl's "Level-up Hero Skill!" (items/heroSkillUpWindow.ts; defineNeuz.h:152). */
  LEGEND_SKILLUP: 56,
  /** 2026-11-15: Enter House, Enter Friend's House (Charlie, the room's door) and Exit House (housing/housingHud.ts). */
  VISIT_MYROOM: 122, VISIT_FRIEND: 123, RETURNTO_WORLD: 124,
  /** 2026-11-15: Bertha's Purchase Guild House, Pay Maintenance Fee, Enter your Guild House; the door's Exit (guildHouse/guildHouseHud.ts). */
  GUILDHOUSE_SALE: 147, GUILDHOUSE_CHARGE: 148, GUILDHOUSE_ENTER: 149, GUILDHOUSE_OUT: 150,
  /** 2026-11-15: the Hair Designer's Beauty Shop and the Makeup Artist's Cosmetic Upgrades (beauty/beautyWindows.ts). */
  BEAUTYSHOP: 13, BEAUTYSHOP_SKIN: 42,
  /**
   * 2026-11-15 (Guild Siege, B3): Frankie's and Donaris's entries (defineNeuz.h:118-134; WndWorld.cpp:3941-4159). Frankie:
   * Apply, Status, Join, Entry, the boards 1-3; Donaris: Cancel, Ranking, Jackpot, Jackpot2, Info.
   */
  GUILDWAR_APP: 26, GUILDWAR_STATE: 27, GUILDWAR_CANCEL: 28, GUILDWAR_JOIN: 29, GUILDCOMBAT_RANKING: 30,
  GUILDCOMBAT_SELECTION: 33, GUILDCOMBAT_JACKPOT: 34, GUILDCOMBAT_JACKPOT2: 35, GUILDCOMBAT_BESTPLAYER: 36,
  GUILDCOMBAT_INFO_BOARD1: 37, GUILDCOMBAT_INFO_BOARD2: 38, GUILDCOMBAT_INFO_BOARD3: 39, GUILDCOMBAT_INFO_TEX: 40,
  GUILDCOMBAT_PENYA_RETURN: 41,
  /**
   * custom (owner 2026-11-19): Bozman's "Craft Card" (items/craftCardWindow.ts). Not an MMI: the web client adds the line
   * itself for `MaSa_Bozman` (`CRAFT_CARD_NPC`), so neither character.inc nor a convert changes; the World checks Bozman by
   * his key. A number no MMI uses.
   */
  CRAFT_CARD: 9201,
  /** custom (owner 2026-12-23): Bozman's "Craft Accessory", under his Craft Card (items/craftAccessoryWindow.ts), added the same way. */
  CRAFT_ACCESSORY: 9205,
  /** custom (owner 2026-12-20): Create Extreme Armor, under the Upgrade Specialist's weapon entries. */
  EXARMOR: 9204,
  /** custom (owner 2026-12-23): Create EX Protection Scroll, at whoever makes Shining Oricalkum (items/exProtectWindow.ts). */
  EXPROTECT: 9206,
  /**
   * custom (owner 2026-12-07): Hide and Seek's "Found You!" on Openg (hideSeek/hideSeekData.ts). Not an MMI: the web client
   * adds the line itself for `MaFl_Openg`, who has no menu in character.inc; the World checks the round, the distance and
   * the account (CDPSrvr::OnHideSeekFound). A number no MMI uses.
   */
  HIDE_SEEK_FOUND: 9202,
  /**
   * custom (owner 2026-12-12/13): the Christmas exchange on Santa (xmas/xmasWindow.ts), added by the web client itself for
   * `MaFl_XmasSanta`; the World checks him (XmasMng.cpp). A number no MMI uses.
   */
  XMAS_EXCHANGE: 9203,
} as const;
/** custom (owner 2026-11-19): the NPC whose menu gets "Craft Card" (Saint Morning's armour shop). */
export const CRAFT_CARD_NPC = 'masa_bozman';
/** 2026-11-15: personal housing's entries (`WndWorld.cpp:5221-5234`). */
const HOUSING_ENTRIES: ReadonlySet<number> = new Set([
  MMI.VISIT_MYROOM, MMI.VISIT_FRIEND, MMI.RETURNTO_WORLD,
  // 2026-11-15: the guild house's (`WndWorld.cpp:6091-6133`)
  MMI.GUILDHOUSE_SALE, MMI.GUILDHOUSE_CHARGE, MMI.GUILDHOUSE_ENTER, MMI.GUILDHOUSE_OUT,
]);
/**
 * 2026-11-15 (Guild Siege, B3): the siege NPCs' entries the browser opens. BESTPLAYER (36) and PENYA_RETURN (41) are on no
 * NPC (character.inc), so they stay out and greyed.
 */
export const GUILD_COMBAT_ENTRIES: ReadonlySet<number> = new Set([
  MMI.GUILDWAR_APP, MMI.GUILDWAR_STATE, MMI.GUILDWAR_CANCEL, MMI.GUILDWAR_JOIN, MMI.GUILDCOMBAT_RANKING, MMI.GUILDCOMBAT_SELECTION,
  MMI.GUILDCOMBAT_JACKPOT, MMI.GUILDCOMBAT_JACKPOT2, MMI.GUILDCOMBAT_INFO_BOARD1, MMI.GUILDCOMBAT_INFO_BOARD2,
  MMI.GUILDCOMBAT_INFO_BOARD3, MMI.GUILDCOMBAT_INFO_TEX,
]);
/**
 * 2026-11-10: the Arena's and the Forsaken Tower's entries: Enter and Leave Arena send their header
 * (`WndWorld.cpp:5927-5934`), the tower opens its window (`:5115-5129`).
 */
const ARENA_TOWER_ENTRIES: ReadonlySet<number> = new Set([MMI.ARENA_ENTER, MMI.ARENA_EXIT, MMI.HEAVEN_TOWER]);
/**
 * 2026-11-09 (pets R1): the own raised pet's entries (`MaFl_Pet`, `Resource/character.inc:5880-5891`): its status window
 * and its release (`WndWorld.cpp:5877-5898`), which R2 wires (`WorldScreen.choosePetEntry`). (pets review) The own buff
 * pet's (`MaFl_BuffPet`, :7783-7790, the key its window gives its mover): its window and its release (:5899-5925,
 * `BuffPetWindows.choose`).
 */
const PET_ENTRIES: ReadonlySet<number> = new Set([MMI.PET_STATUS, MMI.PET_RELEASE, MMI.BUFFPET_STATUS, MMI.BUFFPET_RELEASE]);
/**
 * 2026-11-09 (pets R3): the Pet Tamer's entries the browser opens (`MaFl_PetTamer`, `Resource/character.inc:6164-6188`): the
 * food mill (`WndWorld.cpp:5863-5876`) and the rename cancel (`:5237-5240`); (pets R4) the egg exchange (`:5098-5113`), the
 * pet trade for a revival scroll piece (`MMI_PET_RES`, `:4423-4438`) and the pick-up pet's awakening cancel (`:5231-5235`).
 * `MMI_PET_RES01` (the pieces for a revival scroll) has no case of its own: `OnCommand`'s `default` opens the exchange
 * script's window (`CWndDialogEvent` with its MMI, `__TRADESYS`, `:5971-5985`; `Resource/Exchange_Script.txt`), which the
 * browser lacks, so it stays greyed.
 */
const TAMER_ENTRIES: ReadonlySet<number> = new Set([
  MMI.PET_FOODMILL, MMI.RENAME_CANCEL, MMI.PET_EGG01, MMI.PET_RES, MMI.PET_AWAK_CANCEL,
]);
/** 2026-11-05: the Upgrade Specialist's entries the browser opens (upgradeNpcWindows.ts). */
const UPGRADE_ENTRIES: ReadonlySet<number> = new Set([
  MMI.PIERCING, MMI.SMELT_SAFETY_GENERAL, MMI.SMELT_SAFETY_ACCESSORY, MMI.SMELT_SAFETY_PIERCING,
  // 2026-11-10: Peach's Jewel Setting and Create Jewels (items/jewelWindows.ts)
  MMI.SMELT_JEWEL, MMI.SMELT_EXTRACTION,
  // 2026-11-10: the Priest of Confession's Summon Angel (angel/summonAngelWindow.ts)
  MMI.SUMMON_ANGEL,
  // 2026-11-11: the rest of the jewel and safe upgrade menus, and the Repair window (items/itemNpcWindows.ts)
  MMI.REPAIR, MMI.SMELT_MIXJEWEL, MMI.SMELT_CHANGEGWEAPON, MMI.SMELT_CHANGEUWEAPON, MMI.ATTRIBUTE, MMI.SMELT_REMOVE_PIERCING,
  MMI.SMELT_REMOVE_JEWEL, MMI.SMELT_SAFETY_ELEMENT,
  // 2026-11-30: the Mysterious Robed Girl's Hero skill level-up (items/heroSkillUpWindow.ts)
  MMI.LEGEND_SKILLUP,
  // 2026-12-14: Remove Level Reduction and Remove Premium Item Blessing (items/removalWindows.ts)
  MMI.LVREQDOWN_CANCEL, MMI.BLESSING_CANCEL,
]);
/** 2026-11-11: MMI_LORD_STATE 91, TENDER 92, VOTE 93, EVENT 94, INFO 101 (`Resource/defineNeuz.h:195-210`). */
const LORD_MENU: ReadonlySet<number> = new Set([91, 92, 93, 94, 101]);
/** ShowMoverMenu's range (`distSq < 20 * 20`, WndWorld.cpp:6520-6523). */
export const MENU_RANGE = 20;
/** TID_MMI_DIALOG: an entry's text is this + its id. */
const TID_MMI_BASE = 7000;
const FALLBACK: Readonly<Record<number, string>> = {
  [MMI.DIALOG]: 'Dialog', [MMI.TRADE]: 'Trade', [MMI.NPC_BUFF]: 'Get Buffed!', [MMI.TELEPORTER]: 'Teleport',
};

/** Piece 7 M4: an entry's text, `TID_MMI_DIALOG + id` (`CWndMenu::AppendMenu`), or `fallback`. */
export function menuLabel(id: number, texts: Texts, fallback: string): string {
  for (const text of texts.values()) if (text.textId === TID_MMI_BASE + id) return text.text;
  return fallback;
}

/**
 * The menu ShowMoverMenu shows (WndWorld.cpp:6649-6684), in ascending MMI number. 2026-11-15: `guildBank` whether the own
 * player has a guild and the server's ENABLE_GUILD_INVENTORY is on: Guild Warehouse shows only then (:6669-6674).
 */
export function npcMenuEntries(npc: WebNpc | undefined, texts: Texts, ownIsBaseJob: boolean, guildBank = false): MenuEntry[] {
  const entries = v15MenuEntries(npc, texts, ownIsBaseJob, guildBank);
  // custom (owner 2026-11-19): Bozman's Craft Card, last; custom (owner 2026-12-23): and Craft Accessory under it
  if (npc?.key.toLowerCase() === CRAFT_CARD_NPC) {
    entries.push({ id: MMI.CRAFT_CARD, label: 'Craft Card', enabled: true }, { id: MMI.CRAFT_ACCESSORY, label: 'Craft Accessory', enabled: true });
  }
  // custom (owner 2026-12-20): Create Extreme Armor, at whoever makes Ultimate weapons
  if (npc?.menus?.includes(MMI.SMELT_CHANGEUWEAPON)) entries.push({ id: MMI.EXARMOR, label: 'Create Extreme Armor', enabled: true });
  // custom (owner 2026-12-23): Create EX Protection Scroll, at whoever makes Shining Oricalkum
  if (npc?.menus?.includes(MMI.SMELT_MIXJEWEL)) entries.push({ id: MMI.EXPROTECT, label: 'Create EX Protection Scroll', enabled: true });
  // custom (owner 2026-12-07): Hide and Seek's Openg, whose only entry it is
  if (isOpengKey(npc?.key)) entries.push({ id: MMI.HIDE_SEEK_FOUND, label: 'Found You!', enabled: true });
  // custom (owner 2026-12-12/13): the Christmas exchange's Santa, whose only entry it is
  if (isXmasSantaKey(npc?.key)) entries.push({ id: MMI.XMAS_EXCHANGE, label: 'Christmas Exchange', enabled: true });
  return entries;
}

function v15MenuEntries(npc: WebNpc | undefined, texts: Texts, ownIsBaseJob: boolean, guildBank: boolean): MenuEntry[] {
  const ids = [...new Set(npc?.menus ?? [])].sort((a, b) => a - b);
  const labels = new Map([...texts.values()].map((text) => [text.textId, text.text]));
  return ids
    // Guild Warehouse with a guild and the guild bank on (:6669-6674); the arena is past the base job (:6671-6676)
    .filter((id) => !(id === MMI.GUILDBANKING && !guildBank) && !(id === MMI.ARENA_ENTER && ownIsBaseJob))
    .map((id) => ({
      id,
      label: labels.get(TID_MMI_BASE + id) ?? FALLBACK[id] ?? 'Unavailable',
      // 2026-11-05: Buff Pang's entry only sends its key (MMI_NPC_BUFF, WndWorld.cpp:5131-5136)
      // 2026-11-15: Trade opens a penya shop and the Red Chip merchant's (chipShop.ts)
      enabled: id === MMI.DIALOG || (id === MMI.TRADE && opensShop(npc)) || id === MMI.NPC_BUFF || UPGRADE_ENTRIES.has(id) ||
        (id === MMI.TELEPORTER && (npc?.teleports?.length ?? 0) > 0) || PET_ENTRIES.has(id) || TAMER_ENTRIES.has(id) ||
        ARENA_TOWER_ENTRIES.has(id) ||
        id === MMI.BANKING || id === MMI.POST || id === MMI.GUILDBANKING ||
        // 2026-11-15: the hair and face windows (WndWorld.cpp:4619-4786)
        id === MMI.BEAUTYSHOP || id === MMI.BEAUTYSHOP_SKIN ||
        // 2026-11-11: the Lord Manager's (MaFl_KINGAIDE, Resource/character.inc:6903-6926; lord/lordHud.ts)
        LORD_MENU.has(id) ||
        // 2026-11-15: Charlie's and the room door's (housing/housingHud.ts)
        HOUSING_ENTRIES.has(id) ||
        // 2026-11-15: Frankie's and Donaris's (guildCombat/guildCombatHud.ts)
        GUILD_COMBAT_ENTRIES.has(id),
    }));
}

/**
 * OnCommand( nMenu ) at once when the NPC has one entry or none (WndWorld.cpp:6630-6645, :6688); null otherwise, and
 * null too when that one entry is one the browser cannot open (`entries`, `npcMenuEntries`'s), so that its menu shows
 * it greyed rather than a press doing nothing.
 */
export function soleEntry(npc: WebNpc | undefined, entries: readonly MenuEntry[]): number | null {
  // custom (owner 2026-12-07): Openg has no menu of his own, but the menu shows "Found You!" rather than a Dialog at once
  if (isOpengKey(npc?.key)) return null;
  // custom (owner 2026-12-12/13): Santa's one entry opens at once
  if (isXmasSantaKey(npc?.key)) return MMI.XMAS_EXCHANGE;
  const ids = [...new Set(npc?.menus ?? [])];
  if (ids.length > 1) return null;
  if (ids.length === 0) return MMI.DIALOG;
  return entries.find((entry) => entry.id === ids[0])?.enabled === true ? ids[0]! : null;
}

/** How far the menu stays from its layer's edges. */
const EDGE = 4;
/** 2026-11-14: from this many entries a phone shows the menu in two columns. */
export const TWO_COLUMNS = 7;

export class MoverMenu {
  readonly element: HTMLElement;
  private choose: ((id: number) => void) | null = null;
  private npc: number | null = null;

  constructor(private readonly doc: Document = document) {
    this.element = doc.createElement('div');
    this.element.className = 'hud-mover-menu';
    this.element.setAttribute('role', 'menu');
    this.element.hidden = true;
  }

  get isOpen(): boolean {
    return !this.element.hidden;
  }

  /** The NPC the open menu is for, or null. */
  get npcId(): number | null {
    return this.npc;
  }

  /** Opens it at `at` (kept inside its layer) for the NPC `npcId`; `choose` hears an enabled entry's id. */
  open(entries: readonly MenuEntry[], at: { x: number; y: number }, choose: (id: number) => void, npcId: number | null = null): void {
    this.close();
    this.element.replaceChildren(...entries.map((entry) => {
      const button = this.doc.createElement('button');
      button.type = 'button';
      button.className = 'hud-mover-menu-item';
      button.setAttribute('role', 'menuitem');
      button.dataset.menuEntry = String(entry.id);
      button.textContent = entry.label;
      button.disabled = !entry.enabled;
      button.addEventListener('click', () => {
        if (button.disabled || this.choose === null) return;
        const chosen = this.choose;
        this.close();
        chosen(entry.id);
      });
      return button;
    }));
    this.choose = choose;
    this.npc = npcId;
    // 2026-11-14 (owner, "the dialog is too big for mobile with too many options"): a long menu in two columns on a phone,
    // top to bottom then the next column (style.css); the desktop keeps Neuz's one column
    const columns = entries.length >= TWO_COLUMNS ? 2 : 1;
    this.element.dataset.columns = String(columns);
    this.element.style.setProperty('--menu-rows', String(Math.ceil(entries.length / columns)));
    this.element.hidden = false;
    // on a small screen a long menu would run off it: pushed back inside the layer, once it has a size
    const layer = this.element.parentElement;
    const inside = (value: number, room: number, size: number): number =>
      room > 0 ? Math.max(EDGE, Math.min(value, room - size - EDGE)) : value;
    this.element.style.left = `${inside(at.x, layer?.clientWidth ?? 0, this.element.offsetWidth)}px`;
    this.element.style.top = `${inside(at.y, layer?.clientHeight ?? 0, this.element.offsetHeight)}px`;
    this.doc.addEventListener('pointerdown', this.outside, true);
    this.doc.addEventListener('keydown', this.escape, true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.element.hidden = true;
    this.element.replaceChildren();
    this.choose = null;
    this.npc = null;
    this.doc.removeEventListener('pointerdown', this.outside, true);
    this.doc.removeEventListener('keydown', this.escape, true);
  }

  dispose(): void {
    this.close();
    this.element.remove();
  }

  /** CWndMenu::OnKillFocus (:3536-3543): a press anywhere else hides it. */
  private readonly outside = (event: Event): void => {
    if (!this.element.contains(event.target as Node)) this.close();
  };

  private readonly escape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.close();
  };
}
