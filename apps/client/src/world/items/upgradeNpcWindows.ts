// The Upgrade Specialist's windows (2026-11-05, docs/superpowers/specs/2026-11-05-ui-fixes-research.md §4): BoBoChan's
// (`MaFl_Bobochan`) and Radyan's Piercing, Safe Upgrade and Safe Piercing (and Safe Accessory Upgrade), as Neuz draws
// and runs them.
//
//   Window             Neuz                                                  sends
//   APP_PIERCING       CWndPiercing (_Interface/WndPiercing.cpp)              PIERCING_SIZE 0xf000d008 after its box
//   APP_SMELT_SAFETY   CWndSmeltSafety (_Interface/WndField.cpp:23619-25234)  SMELT_SAFETY 0x70007000 every 2 s (custom
//                                                                             2026-12-08: 1 s VIP 1-2, 0.67 s VIP 3-4);
//                                                                             the answer SMELT_SAFETY 0x9900 moves its
//                                                                             row on
//
// Items go in by a drop from the bag, or a double-click (a phone's Use) on a bag item while the window is open; the bag
// holds them (`SetExtra`): the piercing's faded and locked, the safe upgrade's counted down (its "die flag").

import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { themeUrl } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import type { ResControl, ResLayout } from '../hud/resWindow';
import type { OwnState } from '../OwnState';
import { PIERCING } from './itemWindowLayouts';
import { slotTooltip } from './npcWindowKit';
import { MAX_PIERCING_WING_CAPE, isWingCapeId } from './wingCards';
import { EX_PROTECT, GREATER_SMELT } from './newScrolls';
import { safeTries, upgradeSpeed } from './upgradeItems';
import { EX_UPGRADE_NEEDS, SHINING_ORICALKUM, exGem, exMaxOption, isExArmor, isExPiece, OBSIDIAN } from './exArmorRules'; // custom (owner 2026-12-20)

const NULL_ID = 0xffffffff;
/** The Moonstones (II_GEN_MAT_MOONSTONE, _1), the Sunstones (ORICHALCUM01, _1), Shining Oricalkum (ORICHALCUM02). */
const MOONSTONES: ReadonlySet<number> = new Set([2036, 2083]);
const SUNSTONES: ReadonlySet<number> = new Set([2035, 2082]);
const ORICHALCUM02 = 2034;
/**
 * 2026-11-11 (Safe Element): the five element cards `IsElementalCard` takes (_Common/Item.cpp:387-398), by element
 * (`SAI79` FIRE 1, WATER 2, ELECTRICITY 3, WIND 4, EARTH 5): Flame, River, Generator, Cyclone, Desert.
 */
const ELEMENT_CARDS: ReadonlyMap<number, number> = new Map([[1, 3206], [2, 3211], [3, 3216], [4, 3226], [5, 3221]]);
const isElementalCard = (id: number): boolean => [...ELEMENT_CARDS.values()].includes(id);
/** `II_SYS_SYS_SCR_SMELTING2`, the Scroll of Smelting (Elements), and `ELEMENTAL_NON_USING_SCROLL2_LEVEL` (WndField.h:2480). */
const SMELTING2 = 10489;
const ELEMENT_SCROLL2_LEVEL = 10;
/** The scrolls: SProtect, GProtect, XProtect, AProtect; Smelting. */
const SPROTECT = 10464;
const GPROTECT = 10465;
const XPROTECT = 10488;
const APROTECT = 26473;
const SMELTING = 10468;
/** `WEAPON_ULTIMATE`: `dwReferStat1` of an Ultimate weapon. */
const WEAPON_ULTIMATE = 2;
/** IK3_SUIT, IK3_SHIELD; IK2_WEAPON_DIRECT, _MAGIC, IK2_ARMOR, _ARMORETC, IK2_JEWELRY. */
const IK3_SUIT = 18;
const IK3_SHIELD = 16;
const IK2_WEAPON_DIRECT = 2;
const IK2_WEAPON_MAGIC = 3;
const IK2_ARMOR = 7;
const IK2_ARMORETC = 8;
const IK2_JEWELRY = 13;
/** `MAX_PIERCING_SUIT`, `MAX_PIERCING_WEAPON` (_Common/Piercing.h:4-7). */
const MAX_PIERCING_SUIT = 4;
const MAX_PIERCING_WEAPON = 10;
/** The piercing's cost (`__EXT_PIERCING`): a flat 100,000 Penya. */
export const PIERCING_COST = 100000;

/**
 * `CItemElem::IsPierceAble( NULL_ID, bSize )` (Item.cpp:694-741): a suit to 4 sockets, a shield or a weapon to 10.
 * 2026-11-26 (wing cape cards, custom): a wing cape to 4 (`items/wingCards.ts`).
 */
export function isPierceAble(prop: WebItemProp, size: number, next: boolean): boolean {
  const after = size + (next ? 1 : 0);
  if (prop.kind3 === IK3_SUIT) return after <= MAX_PIERCING_SUIT;
  if (isWingCapeId(prop.id)) return after <= MAX_PIERCING_WING_CAPE;
  if (prop.kind3 === IK3_SHIELD || prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC) return after <= MAX_PIERCING_WEAPON;
  return false;
}

export interface UpgradeNpcHost {
  own(): OwnState | undefined;
  /** 2026-11-15 (consistency scan): a slot's item tooltip (`slotTooltip`, npcWindowKit.ts). */
  tooltip?(item: InventoryItem | null, anchor: HTMLElement | null, within: HTMLElement | null): void;
  props: ReadonlyMap<number, WebItemProp>;
  text(tid: string): string;
  say(tid: string): void;
  /** CWndMessageBox MB_OKCANCEL with the TID's text; OK runs `ok`. */
  ask(tid: string, ok: () => void): void;
  /** The bag holds a piece of `objectId` (`SetExtra( +1 )`) or lets one go. */
  reserve(objectId: number, on: boolean): void;
  /** The pieces of `objectId` held. */
  reserved(objectId: number): number;
  /** The safe upgrade's "die flag" on the bag (`SetDieFlag`): a stack held in part is still drawn and counted down. */
  dieFlag(on: boolean): void;
  /** The bag opened (`CreateApplet( APP_INVENTORY )`). */
  openBag(): void;
  /** The piercing's effect on the player (XI_INT_INCHANT), on or off. */
  effect(on: boolean): void;
  /** custom (owner 2026-12-07): greaterId, the Scroll of Greater Smelting or NULL_ID. */
  sendPiercingSize(itemId: number, moonstoneId: number, protectId: number, greaterId: number): void;
  sendSmeltSafety(itemId: number, materialId: number, scrollId: number, smeltingId: number, greaterId: number): void;
  /** custom (owner 2026-12-20): one Create Extreme Armor try (the 'extreme' mode), its set test and its chat lines. */
  sendExArmor(armorId: number, oriId: number, gemId: number, scrollId: number): void;
  inSet(itemId: number): boolean;
  sayText(text: string): void;
  now(): number;
  /** Custom (owner 2026-12-08): the own VIP level (0 none): Safe Upgrade's tries and the time between its sends. */
  vipLevel?(): number;
  /** 2026-11-11: a phone, where a tap on a slot takes its item out (the desktop's double-click). */
  mobile?(): boolean;
  /** 2026-11-11: the bag is open; close it (a phone's bag opened by the safe upgrade closes with it, as the jewel windows'). */
  bagOpen?(): boolean;
  closeBag?(): void;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

/** The pieces of a bag stack not held by a window. */
const free = (host: UpgradeNpcHost, objectId: number): number =>
  (host.own()?.inventory?.get(objectId)?.count ?? 0) - host.reserved(objectId);

/** An item's icon drawn in `box` at its top left (32 x 32), or the box emptied of one (2026-11-19: the Awaken window's too). */
export function drawIcon(host: Pick<UpgradeNpcHost, 'ui'>, box: HTMLElement, prop: WebItemProp | null | undefined, alpha = 1): void {
  box.querySelector('.hud-res-slot')?.remove();
  if (!prop?.icon) return;
  const doc = host.ui.doc;
  const holder = doc.createElement('div');
  holder.className = 'hud-res-slot';
  if (alpha < 1) holder.style.opacity = String(alpha);
  const icon = doc.createElement('img');
  icon.src = host.ui.art.url(prop.icon);
  icon.alt = prop.name;
  icon.draggable = false;
  holder.append(icon);
  box.append(holder);
}

/** A slot takes a bag item dropped on it (the bag's drag, `application/x-flyff-inventory`), with Shift held or not. */
export function takeDrops(box: HTMLElement, take: (objectId: number, shift: boolean) => void): void {
  box.ondragover = (event) => {
    if (event.dataTransfer?.types.includes('application/x-flyff-inventory') === true) event.preventDefault();
  };
  box.ondrop = (event) => {
    const id = Number(event.dataTransfer?.getData('application/x-flyff-inventory'));
    if (!Number.isFinite(id)) return;
    event.preventDefault();
    take(id, event.shiftKey);
  };
}

/** The Piercing window's slots' controls: the item, the Moonstone, the GProtect; 2026-12-07 (CUSTOM) the Greater Smelting. */
const PIERCING_SLOTS = ['WIDC_STATIC5', 'WIDC_STATIC6', 'WIDC_STATIC7', 'WIDC_STATIC10'];

/**
 * CWndPiercing: the item, a Moonstone, an optional GProtect and (2026-12-07, CUSTOM) an optional Scroll of Greater
 * Smelting; OK asks, then PIERCING_SIZE, and the window closes.
 */
export class PiercingWindow {
  private window: ResWindow | null = null;
  /** `m_pItemElem[ 0..2 ]`: the item, the Moonstone, the GProtect; [3] the Greater Smelting. */
  private readonly slots: Array<number | null> = [null, null, null, null];

  constructor(private readonly host: UpgradeNpcHost) {}

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /** 2026-11-11: a phone's bag this window opened, closed again with it (as the jewel windows'). */
  private openedBag = false;

  /** MMI_PIERCING: the bag opens, the window beside it, the effect on (OnInitialUpdate, WndPiercing.cpp:125-156). */
  open(): void {
    if (this.isOpen) return;
    const window = this.make();
    this.openedBag = this.host.mobile?.() === true && this.host.bagOpen?.() === false;
    this.host.openBag();
    this.host.effect(true);
    this.draw();
    window.open();
  }

  close(): void {
    this.window?.close();
  }

  /** A bag item double-clicked while open: into the slot its kind goes in (Neuz takes a drop on the slot). */
  take(objectId: number): void {
    const prop = this.propOf(objectId);
    if (prop === undefined) return;
    if (MOONSTONES.has(prop.id)) this.takeAt(1, objectId);
    else if (prop.id === GPROTECT) this.takeAt(2, objectId);
    else if (prop.id === GREATER_SMELT) this.takeAt(3, objectId);
    else this.takeAt(0, objectId);
  }

  /** `OnDropIcon` (WndPiercing.cpp:182-290): the rules of slot `slot`. */
  takeAt(slot: number, objectId: number): void {
    const own = this.host.own(), item = own?.inventory?.get(objectId), prop = this.propOf(objectId);
    if (!own || !item || !prop || this.host.reserved(objectId) > 0) return;
    if (own.equipmentObjectIds.includes(objectId)) {
      this.host.say('TID_GAME_EQUIPPUT');
      return;
    }
    if (slot === 0) {
      if (!isPierceAble(prop, item.piercing?.length ?? 0, true)) {
        this.host.say('TID_PIERCING_POSSIBLE');
        return;
      }
      for (let i = 0; i < this.slots.length; i++) this.set(i, null);
      this.set(0, objectId);
    } else {
      if (this.slots[0] === null) return;
      const fits = slot === 1 ? MOONSTONES.has(prop.id) : slot === 2 ? prop.id === GPROTECT : prop.id === GREATER_SMELT;
      if (!fits) {
        this.host.say('TID_SBEVE_NOTUSEITEM');
        return;
      }
      this.set(slot, objectId);
    }
    this.draw();
  }

  /** The player moved or the bag closed: the window closes (WndWorld.cpp:8360-8362, WndField.cpp:1047-1050). */
  dismiss(): void {
    this.close();
  }

  private make(): ResWindow {
    if (this.window !== null) {
      this.attach(this.window);
      return this.window;
    }
    const window = new ResWindow(PIERCING, this.host.ui.art, this.host.ui.doc);
    // 2026-11-11: `hud-jewel`: a phone shows it as the jewel windows' panel beside the bag (style.css)
    window.frame.element.classList.add('hud-piercing', 'hud-jewel');
    PIERCING_SLOTS.forEach((id, slot) => {
      const box = window.control(id).parentElement!;
      box.dataset.slot = String(slot);
      takeDrops(box, (objectId) => this.takeAt(slot, objectId));
      // a right click empties the slot; on the item's, all of them (OnRButtonUp, :336-366); 2026-11-11 a phone's tap
      const empty = (): void => {
        if (slot === 0) for (let i = 0; i < this.slots.length; i++) this.set(i, null);
        else this.set(slot, null);
        this.draw();
      };
      box.oncontextmenu = (event) => {
        event.preventDefault();
        empty();
      };
      box.onclick = () => { if (this.host.mobile?.() === true) empty(); };
    });
    window.button('WIDC_OK').onclick = () => {
      const [item, moon, protect, greater] = this.slots;
      if (item === null || item === undefined || moon === null || moon === undefined) return;
      this.host.ask('TID_PIERCING_ERROR_NOTICE', () => {
        this.host.sendPiercingSize(item, moon, protect ?? NULL_ID, greater ?? NULL_ID);
        window.close();
      });
    };
    window.button('WIDC_CANCEL').onclick = () => window.close();
    window.onClose = () => {
      for (let i = 0; i < this.slots.length; i++) this.set(i, null);
      this.host.effect(false);
      if (this.openedBag) {
        this.openedBag = false;
        this.host.closeBag?.();
      }
    };
    this.window = window;
    this.attach(window);
    return window;
  }

  private attach(window: ResWindow): void {
    const layer = this.host.ui.layer();
    if (layer !== null && window.element.parentElement !== layer) layer.append(window.element);
  }

  private set(slot: number, objectId: number | null): void {
    const old = this.slots[slot];
    if (old !== null && old !== undefined) this.host.reserve(old, false);
    this.slots[slot] = objectId;
    if (objectId !== null) this.host.reserve(objectId, true);
  }

  private propOf(objectId: number | null): WebItemProp | undefined {
    const item = objectId === null ? undefined : this.host.own()?.inventory?.get(objectId);
    return item && this.host.props.get(item.itemId);
  }

  /** OnDraw (:75-123): each slot's icon, the cost "100,000" with an item in, else "0" (WSS_MONEY). */
  private draw(): void {
    const window = this.window;
    if (window === null) return;
    PIERCING_SLOTS.forEach((id, slot) => {
      const box = window.control(id).parentElement!;
      const prop = this.propOf(this.slots[slot] ?? null);
      drawIcon(this.host, box, prop);
      slotTooltip(this.host, box, this.slots[slot] ?? null);
      // 2026-12-07 (CUSTOM): the empty Greater Smelting slot names its scroll
      if (slot === 3 && this.slots[3] === null) box.title = this.host.props.get(GREATER_SMELT)?.name ?? 'Scroll of Greater Smelting';
    });
    window.setText('WIDC_STATIC9', this.slots[0] === null ? '0' : PIERCING_COST.toLocaleString('en-US'));
    PIERCING_SLOTS.forEach((id, slot) => {
      window.control(id).parentElement!.toggleAttribute('data-filled', this.slots[slot] !== null);
    });
  }
}

/** The safe upgrade's modes (`WND_NORMAL`, `WND_ACCESSARY`, `WND_PIERCING`; 2026-11-11 `WND_ELEMENT`, WndField.h:2471-2475). */
export type SafetyMode = 'normal' | 'accessory' | 'piercing' | 'element' | 'extreme';

/**
 * `SMELT_MAX`: Neuz's ten rows, the rows drawn at once (custom 2026-12-08: a VIP's further tries in pages of ten,
 * `safeTries`); `ENCHANT_TIME`: Neuz's 2 s between the sends (custom 2026-12-08: at the VIP's speed, `enchantTime`); the
 * rows' pitch and the result bar's width.
 */
const SMELT_MAX = 10;
export const ENCHANT_TIME = 2000;
/** Custom (owner 2026-12-08): the time between the sends at a VIP level's speed: 2000, 1000 (VIP 1-2), 667 ms (VIP 3-4). */
export function enchantTime(vipLevel: number): number {
  return Math.round(ENCHANT_TIME / upgradeSpeed(vipLevel));
}
/** Custom (owner 2026-12-08): the page line under START, STOP and RESET, when the tries go past ten. */
const PAGER_HEIGHT = 28;
const ROW_TOP = 60;
const ROW_PITCH = 42;
const BAR_WIDTH = 168;
/** `GENERAL_NON_USING_SCROLL2_LEVEL`: the smelting scroll is taken while the item is under +7. */
const SCROLL2_LEVEL = 7;
/** 2026-12-07 (CUSTOM): the Scroll of Greater Smelting's column, one slot and its gap, before the result in every mode. */
const GREATER_COLUMN = 36;
/** SafetyGauge.bmp: 12 x 32, three slices of 4 px (CTheme::RenderGauge: none under two slices). */
const GAUGE_SLICE = 4;

/** One row of the list: its material, protection and smelting scroll (in use), and its result once answered. */
interface SafetyRow {
  material: number | null;
  scroll1: number | null;
  scroll2: number | null;
  /** 2026-12-07 (CUSTOM): the Scroll of Greater Smelting, +20% at every level, in every mode. */
  scroll3: number | null;
  result: 'success' | 'failure' | null;
}

const ORICALKUM_FIRST = 'Put the Shining Oricalkum in first.';

/** A row's item columns, and their controls' names. */
type SafetyColumn = 'material' | 'scroll1' | 'scroll2' | 'scroll3';
const SAFETY_COLUMNS: ReadonlyArray<readonly [string, SafetyColumn]> = [
  ['MATERIAL', 'material'], ['SCROLL1_', 'scroll1'], ['SCROLL2_', 'scroll2'], ['SCROLL3_', 'scroll3'],
];

/** The mode's texts, rules and fixed icons (§4.3 of the research). */
interface ModeRules {
  title: string;
  nowTitle: string;
  maxTitle: string;
  /** NORMAL widens the window by 32 and moves the header by 16, for its smelting scroll column. */
  wide: boolean;
  /** The pair missing at START. */
  missing: string;
  /** A scroll placed with no free material row. */
  noMaterial: string;
  /** The target's refusal. */
  refusal: string;
}

const MODES: Record<SafetyMode, ModeRules> = {
  normal: {
    title: 'TID_GAME_SMELTSAFETY_NORMAL', nowTitle: 'TID_GAME_SMELT_SAFETY_NOW_GRADE', maxTitle: 'TID_GAME_SMELT_SAFETY_MAX_GRADE',
    wide: true, missing: 'TID_GAME_SMELT_SAFETY_ERROR08', noMaterial: 'TID_GAME_SMELT_SAFETY_ERROR03', refusal: 'TID_GAME_SMELT_SAFETY_ERROR01',
  },
  accessory: {
    title: 'TID_GAME_SMELTSAFETY_ACCESSARY', nowTitle: 'TID_GAME_SMELT_SAFETY_NOW_GRADE', maxTitle: 'TID_GAME_SMELT_SAFETY_MAX_GRADE',
    wide: false, missing: 'TID_GAME_SMELT_SAFETY_ERROR10', noMaterial: 'TID_GAME_SMELT_SAFETY_ERROR05', refusal: 'TID_GAME_SMELT_SAFETY_ERROR01',
  },
  piercing: {
    title: 'TID_GAME_SMELTSAFETY_PIERCING', nowTitle: 'TID_GAME_SMELT_SAFETY_NOW_PIERCING', maxTitle: 'TID_GAME_SMELT_SAFETY_MAX_PIERCING',
    wide: false, missing: 'TID_GAME_SMELT_SAFETY_ERROR11', noMaterial: 'TID_GAME_SMELT_SAFETY_ERROR05', refusal: 'TID_GAME_SMELT_SAFETY_ERROR02',
  },
  // 2026-11-11: Safe Element Upgrade (MMI 167, WndWorld.cpp:6035-6050): NORMAL's look and labels (WndField.cpp:23695-23811)
  // with its own title and errors (:24095-24101, :24549-24556)
  element: {
    title: 'TID_GAME_SMELTSAFETY_ELEMENT', nowTitle: 'TID_GAME_SMELT_SAFETY_NOW_GRADE', maxTitle: 'TID_GAME_SMELT_SAFETY_MAX_GRADE',
    wide: true, missing: 'TID_GAME_SMELT_SAFETY_ERROR20', noMaterial: 'TID_GAME_SMELT_SAFETY_ERROR17', refusal: 'TID_GAME_SMELT_SAFETY_ERROR01',
  },
  // custom (owner 2026-12-20): Create Extreme Armor: a try a row (Shining Oricalkum, the piece's gem, XProtect), the same
  // window; no TID has its words, so its titles and lines are its own
  extreme: { title: '', nowTitle: '', maxTitle: '', wide: true, missing: '', noMaterial: '', refusal: '' },
};

/**
 * APP_SMELT_SAFETY (resdata.inc:1310-1771), its controls moved for a wide mode (OnInitialUpdate, :23784-23852); custom
 * (owner 2026-12-08) `paged`: a VIP's tries past ten, a line of their pages under START (its arrows and "Tries 1-10 of N").
 */
export function smeltSafetyLayout(mode: SafetyMode, paged = false): ResLayout {
  const wide = MODES[mode].wide;
  // 2026-12-07 (CUSTOM): the Greater Smelting column widens every mode; the header moves by half of it, staying centred
  // (2026-12-20: not Create Extreme Armor, which takes no smelting scroll)
  const column = mode === 'extreme' ? 0 : GREATER_COLUMN;
  const x = (wide ? 16 : 0) + column / 2, bar = (wide ? 32 : 0) + column;
  const greater = wide ? 134 : 98;
  const controls: ResControl[] = [
    { kind: 'static', id: 'WIDC_STATIC1', rect: [130 + x, 8, 162 + x, 40], picture: 'WndChgElemItem.bmp' },
    { kind: 'static', id: 'WIDC_TITLE_NOW_GRADE', rect: [18 + x, 16, 118 + x, 32] },
    { kind: 'static', id: 'WIDC_TITLE_MAX_GRADE', rect: [174 + x, 16, 274 + x, 32] },
    { kind: 'static', id: 'WIDC_NOW_GRADE', rect: [59 + x, 34, 79 + x, 52] },
    { kind: 'edit', id: 'WIDC_EDIT_MAX_GRADE', rect: [212 + x, 34, 236 + x, 52], tile: 'WndEditTile00.tga', maxLength: 2 },
    { kind: 'button', id: 'WIDC_BUTTON_PLUS', rect: [196 + x, 36, 210 + x, 52], picture: 'ButItemPlus.bmp', label: 'Goal up', quarter: 14 },
    { kind: 'button', id: 'WIDC_BUTTON_MINUS', rect: [238 + x, 36, 252 + x, 52], picture: 'ButItemMinus.bmp', label: 'Goal down', quarter: 14 },
    { kind: 'button', id: 'WIDC_BUTTON_START', rect: [30 + x, 480, 94 + x, 500], picture: 'ButtStart.bmp', label: 'Start', quarter: 64 },
    { kind: 'button', id: 'WIDC_BUTTON_STOP', rect: [114 + x, 480, 178 + x, 500], picture: 'Buttstop.bmp', label: 'Stop', quarter: 64 },
    { kind: 'button', id: 'WIDC_BUTTON_RESET', rect: [197 + x, 480, 269 + x, 500], picture: 'ButtReset.bmp', label: 'Reset', quarter: 72 },
  ];
  for (let i = 0; i < SMELT_MAX; i++) {
    const top = ROW_TOP + ROW_PITCH * i;
    controls.push(
      { kind: 'static', id: `MATERIAL${i}`, rect: [8, top, 40, top + 32], picture: 'WndChgElemItem.bmp' },
      { kind: 'static', id: `SCROLL1_${i}`, rect: [62, top, 94, top + 32], picture: 'WndChgElemItem.bmp' },
      { kind: 'static', id: `RESULT${i}`, rect: [116 + bar, top, 284 + bar, top + 32], picture: 'Window02.bmp' },
    );
    if (wide) controls.push({ kind: 'static', id: `SCROLL2_${i}`, rect: [98, top, 130, top + 32], picture: 'WndChgElemItem.bmp' });
    if (column > 0) controls.push({ kind: 'static', id: `SCROLL3_${i}`, rect: [greater, top, greater + 32, top + 32], picture: 'WndChgElemItem.bmp' });
  }
  if (paged) {
    controls.push(
      { kind: 'button', id: 'WIDC_PAGE_LEFT', rect: [30 + x, 508, 71 + x, 528], picture: 'ButtLeft2.bmp', label: 'Earlier tries', quarter: 41 },
      { kind: 'static', id: 'WIDC_PAGE', rect: [76 + x, 510, 224 + x, 526] },
      { kind: 'button', id: 'WIDC_PAGE_RIGHT', rect: [228 + x, 508, 269 + x, 528], picture: 'ButtRight2.bmp', label: 'Later tries', quarter: 41 },
    );
  }
  return { title: 'Safe Upgrade', width: (wide ? 336 : 304) + column, height: 544 + (paged ? PAGER_HEIGHT : 0), controls };
}

/**
 * CWndSmeltSafety: the item to upgrade, ten rows of a material, a protection scroll and (Safe Upgrade) a smelting scroll
 * (custom 2026-12-08: a VIP's 15 to 50, ten a page); START sends a row every `ENCHANT_TIME` (custom: `sendTime`) until the
 * goal, the rows or STOP; each answer marks its row and moves on.
 */
export class SmeltSafetyWindow {
  private window: ResWindow | null = null;
  private mode: SafetyMode = 'normal';
  private target: number | null = null;
  /** The bag item `take` asks about. */
  private pending: number | null = null;
  private rows: SafetyRow[] = [];
  private materialCount = 0;
  private scroll1Count = 0;
  private scroll2Count = 0;
  private scroll3Count = 0;
  private currentRow = 0;
  private goal = 0;
  private running = false;
  /** 2026-11-11: a phone's bag this window opened, closed again with it (else it covers the world). */
  private openedBag = false;
  /** `m_bResultSwitch`: the gauge shows (from START or an answer until the send). */
  private resultSwitch = false;
  private timer: { start: number; end: number } | null = null;
  /** 2026-11-11: `m_pSelectedElementalCardItemProp`, Safe Element's card chosen for an item with no element yet. */
  private chosenCard: number | null = null;
  /**
   * Custom (owner 2026-12-08): by the own VIP level when the window opens, the rows it takes (`safeTries`) and the time
   * between its sends (`enchantTime`); the page of ten rows drawn, which follows the row filled or run.
   */
  private tries = SMELT_MAX;
  private sendTime = ENCHANT_TIME;
  private page = 0;

  constructor(private readonly host: UpgradeNpcHost) {
    this.resetRows();
  }

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /** The mode open, or null. */
  get openMode(): SafetyMode | null {
    return this.isOpen ? this.mode : null;
  }

  /** Custom (owner 2026-12-08): the rows this window takes, for the tests. */
  get tryCount(): number {
    return this.tries;
  }

  /** MMI_SMELT_SAFETY_*: the window in `mode`, any open one deleted first; the bag opens with its die flag. */
  open(mode: SafetyMode): void {
    this.close();
    this.window?.dispose();
    this.mode = mode;
    const vip = this.host.vipLevel?.() ?? 0;
    this.tries = safeTries(vip);
    this.sendTime = enchantTime(vip);
    const rules = MODES[mode];
    const window = new ResWindow(smeltSafetyLayout(mode, this.tries > SMELT_MAX), this.host.ui.art, this.host.ui.doc);
    window.frame.element.classList.add('hud-smelt-safety');
    window.frame.element.classList.toggle('hud-smelt-extreme', mode === 'extreme'); // custom (owner 2026-12-20)
    const extreme = mode === 'extreme';
    window.frame.setTitle(extreme ? 'Create Extreme Armor' : this.host.text(rules.title) || 'Safe Upgrade');
    window.setText('WIDC_TITLE_NOW_GRADE', extreme ? '' : this.host.text(rules.nowTitle));
    window.setText('WIDC_TITLE_MAX_GRADE', extreme ? 'Goal' : this.host.text(rules.maxTitle));
    // the goal is fixed: no arrows; the owner (2026-12-20): no chance shown either
    if (extreme) for (const id of ['WIDC_BUTTON_PLUS', 'WIDC_BUTTON_MINUS']) window.button(id).style.visibility = 'hidden';
    for (const id of ['WIDC_TITLE_NOW_GRADE', 'WIDC_TITLE_MAX_GRADE', 'WIDC_NOW_GRADE']) window.control(id).classList.add('is-centred');
    if (this.tries > SMELT_MAX) window.control('WIDC_PAGE').classList.add('is-centred');
    this.window = window;
    this.wire(window);
    // 2026-11-11: each row's place in the phone's grid (style.css: the header takes the first two rows)
    for (let i = 0; i < SMELT_MAX; i++) {
      for (const column of ['MATERIAL', 'SCROLL1_', 'SCROLL2_', 'SCROLL3_', 'RESULT']) {
        if ((column === 'SCROLL2_' && !rules.wide) || (column === 'SCROLL3_' && extreme)) continue;
        window.control(`${column}${i}`).parentElement!.style.setProperty('--safety-row', String(i + 3));
      }
    }
    const layer = this.host.ui.layer();
    if (layer !== null) layer.append(window.element);
    this.target = null;
    this.resetRows();
    this.running = false;
    this.timer = null;
    this.openedBag = this.host.mobile?.() === true && this.host.bagOpen?.() === false;
    this.host.openBag();
    this.host.dieFlag(true);
    this.refresh();
    window.open();
  }

  close(): void {
    this.window?.close();
  }

  /** The player moved or the bag closed (WndWorld.cpp:8493-8495, WndField.cpp:1071-1079). */
  dismiss(): void {
    this.close();
  }

  /**
   * A bag item double-clicked or dropped while open (`SetItem`, :24428-24692): the target, or into its column; with Shift
   * (2026-11-05, the owner's ask, as Neuz does: `AddListItem` in a loop) its column filled while the stack has a piece
   * left: the materials to the tries (10, custom 2026-12-08 more for a VIP), the scrolls to the materials.
   */
  take(objectId: number, shift = false): void {
    if (!this.isOpen) return;
    if (this.running) {
      this.host.say('TID_GAME_SMELT_SAFETY_ERROR12');
      return;
    }
    const own = this.host.own(), item = own?.inventory?.get(objectId);
    const prop = item && this.host.props.get(item.itemId);
    if (!own || !item || !prop || free(this.host, objectId) <= 0) return;
    const rules = MODES[this.mode];
    if (this.target === null) {
      if (this.mode === 'extreme' && isExArmor(item, prop)) {
        this.host.sayText('That armor is already Extreme.');
        return;
      }
      this.pending = objectId;
      if (!this.acceptsTarget(prop)) {
        this.refuse(rules.refusal, 'Only +10 set armor of level 120 or higher.');
        return;
      }
      this.target = objectId;
      this.host.reserve(objectId, true);
      this.goal = this.defaultMax();
      this.refresh();
      return;
    }
    const more = (): boolean => free(this.host, objectId) > 0;
    if (prop.id === GREATER_SMELT && this.mode !== 'extreme') {
      // 2026-12-07 (CUSTOM): the Scroll of Greater Smelting, in its own column only, in every mode and at every level
      if (this.scroll3Count < this.materialCount) {
        this.scroll3Count = Math.max(this.currentRow, this.scroll3Count);
        while (this.scroll3Count < this.materialCount && more()) {
          this.add('scroll3', objectId);
          if (!shift) break;
        }
      } else if (this.scroll3Count < this.tries) {
        this.refuse(this.noMaterial(), ORICALKUM_FIRST, ORICALKUM_FIRST);
      }
    } else if (this.isMaterial(prop)) {
      while (this.materialCount < this.tries && more()) {
        this.add('material', objectId);
        if (!shift) break;
      }
    } else if (this.isScroll1(prop)) {
      if (this.scroll1Count < this.materialCount) {
        while (this.scroll1Count < this.materialCount && more()) {
          this.add('scroll1', objectId);
          if (!shift) break;
        }
      } else if (this.scroll1Count < this.tries) this.refuse(this.noMaterial(), ORICALKUM_FIRST, ORICALKUM_FIRST);
    } else if (this.isScroll2(prop)) {
      if (this.scroll2Count < this.materialCount) {
        this.scroll2Count = Math.max(this.currentRow, this.scroll2Count);
        while (this.scroll2Count < this.materialCount && more()) {
          this.add('scroll2', objectId);
          if (!shift) break;
        }
      } else if (this.scroll2Count < this.tries) {
        this.refuse(this.noMaterial(), ORICALKUM_FIRST);
      }
    } else if (this.mode === 'element' && isElementalCard(prop.id)) {
      // 2026-11-11: a card Safe Element does not take here (WndField.cpp:24625-24638)
      const resist = this.host.own()?.inventory?.get(this.target)?.resist ?? 0;
      this.host.say(resist !== 0 ? 'TID_GAME_SMELT_SAFETY_ERROR18' : 'TID_GAME_SMELT_SAFETY_ERROR19');
    } else if (this.mode === 'extreme') {
      const gem = this.gem();
      this.host.sayText(prop.id === OBSIDIAN || prop.id === 2029
        ? `This armor takes ${gem === OBSIDIAN ? 'an Obsidian Stone' : 'a Diamond'}.` : 'That does not go in here.');
    } else {
      this.refuse('TID_GAME_SMELT_SAFETY_ERROR06', '', EX_UPGRADE_NEEDS);
    }
    this.refresh();
  }

  /** 2026-11-11: Safe Element's card chosen, for the tests. */
  get elementCard(): number | null {
    return this.chosenCard;
  }

  /** SMELT_SAFETY's answer (`OnSmeltSafety`, DPClient.cpp:18748-18783): 1 success, 2 failure; 0 and 3 change nothing. */
  onResult(result: number): void {
    if (this.mode !== 'extreme') this.mark(result);
  }

  /** custom (owner 2026-12-20): ULTIMATE state EXARMOR, Create Extreme Armor's answer: 0 made, 1 failed, else refused. */
  onExResult(result: number): void {
    if (!this.isOpen || this.mode !== 'extreme') return;
    if (result !== 0 && result !== 1) {
      this.host.sayText('The server refused. Stopped.');
      this.stop();
      return;
    }
    if (result === 0) this.host.sayText(`${this.targetProp()?.name ?? 'Your armor'} is now Extreme Armor!`);
    this.mark(result === 0 ? 1 : 2);
  }

  private mark(result: number): void {
    if (!this.isOpen || (result !== 1 && result !== 2) || this.currentRow >= this.tries) return;
    this.rows[this.currentRow]!.result = result === 1 ? 'success' : 'failure';
    this.currentRow++;
    this.follow(this.currentRow);
    if (result === 1) this.disableScroll2();
    this.resultSwitch = true;
    this.refresh();
  }

  /** One frame (`Process`, :23880-23967): the run's stops, then each `ENCHANT_TIME` (custom: `sendTime`) a row's send. */
  step(): void {
    if (!this.isOpen || !this.running || this.target === null || this.timer === null) {
      this.drawGauge(0);
      return;
    }
    const now = this.host.now();
    if (this.validCount() === 0 || this.currentValue() === this.defaultMax()) this.stop();
    if (this.mode === 'piercing' && (this.host.own()?.gold ?? 0) < PIERCING_COST) {
      this.host.say('TID_GAME_LACKMONEY');
      this.stop();
    }
    // 2026-12-08 (VIP speed): a run just stopped sends nothing more. Neuz goes on to the send in the same Process, which
    // a shorter wait makes likelier to meet (a late answer reaching the goal as the next row's time is up).
    if (!this.running) {
      this.drawGauge(0);
      return;
    }
    if (this.timer.end < now) {
      this.resultSwitch = false;
      const row = this.rows[this.currentRow];
      const extreme = this.mode === 'extreme';
      if (row !== undefined && row.material !== null && row.scroll1 !== null && (!extreme || row.scroll2 !== null)) {
        if (extreme) this.host.sendExArmor(this.target, row.material, row.scroll1, row.scroll2!);
        else this.host.sendSmeltSafety(this.target, row.material, row.scroll1, row.scroll2 ?? NULL_ID, row.scroll3 ?? NULL_ID);
        for (const key of ['material', 'scroll1', 'scroll2', 'scroll3'] as const) {
          if (row[key] !== null) this.host.reserve(row[key]!, false);
          row[key] = null;
        }
        this.refresh();
      }
      this.timer = { start: now, end: now + this.sendTime };
    }
    const rate = this.resultSwitch ? (now - this.timer.start) / (this.timer.end - this.timer.start) : 0;
    this.drawGauge(rate);
  }

  private wire(window: ResWindow): void {
    const target = window.control('WIDC_STATIC1').parentElement!;
    takeDrops(target, (id, shift) => this.take(id, shift));
    takeDrops(window.frame.body, (id, shift) => this.take(id, shift));
    // a double-click on the target slot takes it out, the rows reset (OnLButtonDblClk, :24249-24378)
    const takeOut = (): void => {
      if (this.running || this.target === null) return;
      this.host.reserve(this.target, false);
      this.target = null;
      this.resetData();
      this.refresh();
    };
    target.ondblclick = takeOut;
    // 2026-11-11: a phone taps it (and a column's cell) to take out what a double-click would
    target.onclick = () => { if (this.host.mobile?.() === true) takeOut(); };
    for (let i = 0; i < SMELT_MAX; i++) {
      for (const [column, key] of SAFETY_COLUMNS) {
        if (!this.hasColumn(key)) continue;
        const box = window.control(`${column}${i}`).parentElement!;
        box.ondblclick = (event) => this.removeLast(key, event.shiftKey);
        box.onclick = () => { if (this.host.mobile?.() === true) this.removeLast(key); };
      }
    }
    const input = window.input('WIDC_EDIT_MAX_GRADE');
    input.inputMode = 'numeric';
    input.addEventListener('input', () => {
      if (this.running || this.target === null) return;
      const digits = input.value.replace(/\D/g, '');
      this.goal = Math.min(Number(digits || '0'), this.defaultMax());
      input.value = digits === '' ? '' : String(this.goal);
      this.refresh();
    });
    const step = (by: number) => () => {
      if (this.running || this.target === null) return;
      this.goal = Math.max(0, Math.min(this.goal + by, this.defaultMax()));
      this.refresh();
    };
    window.button('WIDC_BUTTON_PLUS').onclick = step(1);
    window.button('WIDC_BUTTON_MINUS').onclick = step(-1);
    window.button('WIDC_BUTTON_START').onclick = () => this.start();
    if (this.tries > SMELT_MAX) {
      // custom (owner 2026-12-08): the pages of a VIP's tries, looked at any time (the run's next answer goes back to its row)
      window.button('WIDC_PAGE_LEFT').onclick = () => this.showPage(this.page - 1);
      window.button('WIDC_PAGE_RIGHT').onclick = () => this.showPage(this.page + 1);
    }
    window.button('WIDC_BUTTON_STOP').onclick = () => { if (this.running) this.stop(); };
    window.button('WIDC_BUTTON_RESET').onclick = () => {
      if (this.running) return;
      this.resetData();
      this.refresh();
    };
    window.onClose = () => {
      this.running = false;
      this.timer = null;
      this.resetData();
      if (this.target !== null) this.host.reserve(this.target, false);
      this.target = null;
      this.host.dieFlag(false);
      if (this.openedBag) {
        this.openedBag = false;
        this.host.closeBag?.();
      }
    };
  }

  /** START (:24052-24218): its refusals in Neuz's order, or the run begins (the first send `sendTime` on). */
  private start(): void {
    if (this.running) return;
    if (this.target === null) {
      this.refuse('TID_GAME_SMELT_SAFETY_ERROR07', 'Put a +10 set armor of level 120 or higher in first.');
      return;
    }
    if (this.validCount() > 0) {
      if (this.mode === 'piercing' && (this.host.own()?.gold ?? 0) < PIERCING_COST) {
        this.host.say('TID_GAME_LACKMONEY');
        return;
      }
      const now = this.host.now();
      this.running = true;
      this.resultSwitch = true;
      this.timer = { start: now, end: now + this.sendTime };
      this.follow(this.currentRow);
      this.refresh();
      return;
    }
    if (this.currentValue() === this.defaultMax()) this.refuse('TID_GAME_SMELT_SAFETY_ERROR13', 'That armor is already Extreme.');
    else if (this.currentRow >= this.tries) this.host.say('TID_GAME_SMELT_SAFETY_ERROR15');
    else if (this.loaded() <= this.currentRow) this.refuse(this.missing(), 'Each try needs a Shining Oricalkum, its gem and a Scroll of XProtect.',
      'Each try needs a Shining Oricalkum and an EX Protection Scroll.');
    else this.host.say('TID_GAME_SMELT_SAFETY_ERROR14');
  }

  /** A refusal: Neuz's line by its TID, or Create Extreme Armor's own; `exText`: an EX piece's in Safe Upgrade. */
  private refuse(tid: string, text: string, exText?: string): void {
    if (this.mode === 'extreme') this.host.sayText(text);
    else if (exText !== undefined && this.isExTarget()) this.host.sayText(exText);
    else this.host.say(tid);
  }

  /** The rows with everything a try needs. */
  private loaded(): number {
    const both = Math.min(this.materialCount, this.scroll1Count);
    return this.mode === 'extreme' ? Math.min(both, this.scroll2Count) : both;
  }

  private hasColumn(key: SafetyColumn): boolean {
    if (key === 'scroll2') return MODES[this.mode].wide;
    return key !== 'scroll3' || this.mode !== 'extreme';
  }

  /** The gem the piece in takes (Create Extreme Armor). */
  private gem(): number {
    const prop = this.targetProp();
    return prop === undefined ? 0 : exGem(prop);
  }

  private stop(): void {
    this.running = false;
    this.resultSwitch = false;
    this.refresh();
  }

  /** `AddListItem`: the next cell of the column, a piece of the stack held. */
  private add(key: SafetyColumn, objectId: number): void {
    const count = key === 'material' ? this.materialCount : key === 'scroll1' ? this.scroll1Count
      : key === 'scroll2' ? this.scroll2Count : this.scroll3Count;
    this.rows[count]![key] = objectId;
    this.host.reserve(objectId, true);
    this.follow(count);
    if (key === 'material') this.materialCount++;
    else if (key === 'scroll1') this.scroll1Count++;
    else if (key === 'scroll2') this.scroll2Count++;
    else this.scroll3Count++;
  }

  /**
   * A double-click on a column: its last unused cell out (with Shift every unused one), the scrolls trimmed to the
   * materials left.
   */
  private removeLast(key: SafetyColumn, shift = false): void {
    if (this.running) return;
    const take = (column: SafetyColumn, index: number): void => {
      const cell = this.rows[index]!;
      if (cell[column] !== null) this.host.reserve(cell[column]!, false);
      cell[column] = null;
    };
    if (key === 'material') {
      if (this.materialCount <= this.currentRow) return;
      do {
        this.materialCount--;
        take('material', this.materialCount);
      } while (shift && this.materialCount > this.currentRow);
      while (this.scroll1Count > this.materialCount) take('scroll1', --this.scroll1Count);
      while (this.scroll2Count > this.materialCount) take('scroll2', --this.scroll2Count);
      while (this.scroll3Count > this.materialCount) take('scroll3', --this.scroll3Count);
      if (this.materialCount === this.currentRow) this.chosenCard = null; // :24293-24295
    } else if (key === 'scroll1') {
      if (this.scroll1Count <= this.currentRow) return;
      do take('scroll1', --this.scroll1Count); while (shift && this.scroll1Count > this.currentRow);
    } else if (key === 'scroll2') {
      if (this.scroll2Count <= this.currentRow) return;
      do take('scroll2', --this.scroll2Count); while (shift && this.scroll2Count > this.currentRow);
    } else {
      if (this.scroll3Count <= this.currentRow) return;
      do take('scroll3', --this.scroll3Count); while (shift && this.scroll3Count > this.currentRow);
    }
    const left = key === 'material' ? this.materialCount : key === 'scroll1' ? this.scroll1Count
      : key === 'scroll2' ? this.scroll2Count : this.scroll3Count;
    this.follow(Math.max(this.currentRow, left - 1));
    this.refresh();
  }

  /** `ResetData` (:24764-24798): every row emptied and let go, the results cleared; the target stays. */
  private resetData(): void {
    for (const row of this.rows) {
      for (const key of ['material', 'scroll1', 'scroll2', 'scroll3'] as const) if (row[key] !== null) this.host.reserve(row[key]!, false);
    }
    this.resetRows();
  }

  private resetRows(): void {
    this.rows = Array.from({ length: this.tries }, () => ({ material: null, scroll1: null, scroll2: null, scroll3: null, result: null }));
    this.materialCount = this.scroll1Count = this.scroll2Count = this.scroll3Count = this.currentRow = this.page = 0;
    this.chosenCard = null; // ResetData (:24754-24756)
  }

  /** Custom (owner 2026-12-08): the pages of ten rows the tries fill. */
  private pages(): number {
    return Math.ceil(this.tries / SMELT_MAX);
  }

  /** Custom (owner 2026-12-08): the page of the row `index` drawn. */
  private follow(index: number): void {
    this.page = Math.max(0, Math.min(Math.floor(index / SMELT_MAX), this.pages() - 1));
  }

  /** Custom (owner 2026-12-08): a page of rows drawn by its arrows. */
  private showPage(page: number): void {
    const next = Math.max(0, Math.min(page, this.pages() - 1));
    if (next === this.page) return;
    this.page = next;
    this.refresh();
  }

  /** `DisableScroll2` (:24740-24762): from +7 (or an Ultimate) the smelting scrolls go back; Safe Element's from 10. */
  private disableScroll2(): void {
    if (this.mode === 'element') {
      if (this.currentValue() < ELEMENT_SCROLL2_LEVEL) return;
    } else if (this.mode !== 'normal' || (this.currentValue() < SCROLL2_LEVEL && !this.isUltimate())) return;
    for (const row of this.rows) {
      if (row.scroll2 !== null) this.host.reserve(row.scroll2, false);
      row.scroll2 = null;
    }
    this.scroll2Count = 0;
  }

  /** `RefreshValidSmeltCounter` (:24716-24729): the rows that may still go, up to the goal. */
  private validCount(): number {
    const valid = this.loaded() - this.currentRow;
    return Math.max(0, Math.min(valid, Math.max(this.goal - this.currentValue(), 0)));
  }

  private targetProp(): WebItemProp | undefined {
    const item = this.target === null ? undefined : this.host.own()?.inventory?.get(this.target);
    return item && this.host.props.get(item.itemId);
  }

  private isUltimate(): boolean {
    return this.targetProp()?.referStat1 === WEAPON_ULTIMATE;
  }

  /**
   * custom (owner 2026-12-23, "EX Protection Scroll"): Safe Upgrade holds an EX armor piece (+10 to +15): a try takes a Shining
   * Oricalkum and an EX Protection Scroll, not a Sunstone and SProtect (the World's `ExArmorUpgradeTakes`).
   */
  private isExTarget(): boolean {
    const item = this.target === null ? undefined : this.host.own()?.inventory?.get(this.target), prop = this.targetProp();
    return this.mode === 'normal' && item !== undefined && prop !== undefined && isExArmor(item, prop);
  }

  /** `GetNowSmeltValue` (:25176-25195): the +N, or the sockets in Safe Piercing. */
  private currentValue(): number {
    const item = this.target === null ? undefined : this.host.own()?.inventory?.get(this.target);
    if (item === undefined) return 0;
    if (this.mode === 'element') return item.resistOption ?? 0; // GetResistAbilityOption (:25148-25150)
    if (this.mode === 'extreme') return item.ultimate?.length ?? 0; // the EX slot
    return this.mode === 'piercing' ? item.piercing?.length ?? 0 : item.abilityOption ?? 0;
  }

  /** `GetDefaultMaxSmeltValue` (:25197-25234): 10, 20 for an accessory, 4 sockets for a suit. */
  private defaultMax(): number {
    if (this.mode === 'accessory' || this.mode === 'element') return 20;
    if (this.mode === 'extreme') return 1;
    if (this.mode === 'piercing') {
      const prop = this.targetProp();
      if (prop !== undefined && isWingCapeId(prop.id)) return MAX_PIERCING_WING_CAPE; // 2026-11-26 (wing cape cards)
      return prop?.kind3 === IK3_SUIT ? MAX_PIERCING_SUIT : MAX_PIERCING_WEAPON;
    }
    // custom (owner 2026-12-21, "EX up to +15"): an Extreme armor goes on to +15, every other piece stops at +10
    const item = this.target === null ? undefined : this.host.own()?.inventory?.get(this.target);
    const target = this.targetProp();
    return item !== undefined && target !== undefined ? exMaxOption(item, target) : 10;
  }

  private acceptsTarget(prop: WebItemProp): boolean {
    if (this.mode === 'normal') return [IK2_ARMOR, IK2_WEAPON_MAGIC, IK2_WEAPON_DIRECT, IK2_ARMORETC].includes(prop.kind2);
    if (this.mode === 'accessory') return prop.kind2 === IK2_JEWELRY;
    if (this.mode === 'extreme') {
      const item = this.host.own()?.inventory?.get(this.pending ?? -1);
      return item?.abilityOption === 10 && isExPiece(prop, this.host.inSet(prop.id));
    }
    // 2026-11-11: `IsEleRefineryAble` (Item.cpp:374-385): a suit or a weapon
    if (this.mode === 'element') return prop.kind3 === IK3_SUIT || prop.kind2 === IK2_WEAPON_DIRECT || prop.kind2 === IK2_WEAPON_MAGIC;
    return isPierceAble(prop, 0, false);
  }

  private isMaterial(prop: WebItemProp): boolean {
    if (this.mode === 'normal') return this.isUltimate() || this.isExTarget() ? prop.id === ORICHALCUM02 : SUNSTONES.has(prop.id);
    if (this.mode === 'element') {
      // `IsAcceptableMaterial` (:24992-25044): the item's element's card; with none, the first card chooses the kind
      const resist = this.target === null ? 0 : this.host.own()?.inventory?.get(this.target)?.resist ?? 0;
      const own = ELEMENT_CARDS.get(resist);
      if (own !== undefined) return prop.id === own;
      if (this.materialCount === this.currentRow) {
        if (!isElementalCard(prop.id)) return false;
        this.chosenCard = prop.id;
        return true;
      }
      return prop.id === this.chosenCard;
    }
    if (this.mode === 'extreme') return prop.id === SHINING_ORICALKUM;
    return MOONSTONES.has(prop.id);
  }

  private isScroll1(prop: WebItemProp): boolean {
    if (this.mode === 'normal') return prop.id === (this.isExTarget() ? EX_PROTECT : this.isUltimate() ? XPROTECT : SPROTECT);
    if (this.mode === 'element') return prop.id === SPROTECT; // :25083-25088
    if (this.mode === 'extreme') return prop.id === this.gem();
    return prop.id === (this.mode === 'accessory' ? APROTECT : GPROTECT);
  }

  private isScroll2(prop: WebItemProp): boolean {
    // 2026-11-11: Safe Element's Smelting (Elements) under 10 (:25110-25117)
    if (this.mode === 'element') return prop.id === SMELTING2 && this.currentValue() < ELEMENT_SCROLL2_LEVEL;
    if (this.mode === 'extreme') return prop.id === XPROTECT;
    return this.mode === 'normal' && prop.id === SMELTING && this.currentValue() < SCROLL2_LEVEL && !this.isUltimate();
  }

  private missing(): string {
    return this.mode === 'normal' && this.isUltimate() ? 'TID_GAME_SMELT_SAFETY_ERROR09' : MODES[this.mode].missing;
  }

  private noMaterial(): string {
    return this.mode === 'normal' && this.isUltimate() ? 'TID_GAME_SMELT_SAFETY_ERROR04' : MODES[this.mode].noMaterial;
  }

  /** The columns' fixed icons (`DrawListItem`, :24815-24961), by the mode and the target. */
  private placeholders(): Record<SafetyColumn, number | null> {
    // 2026-12-07 (CUSTOM): the Greater Smelting's ghost once there is a target, at every level and in every mode
    const scroll3 = this.target !== null ? GREATER_SMELT : null;
    if (this.mode === 'piercing') return { material: 2036, scroll1: GPROTECT, scroll2: null, scroll3 };
    if (this.mode === 'accessory') return { material: 2036, scroll1: APROTECT, scroll2: null, scroll3 };
    if (this.mode === 'extreme') return { material: SHINING_ORICALKUM, scroll1: this.gem() || null, scroll2: XPROTECT, scroll3: null };
    if (this.mode === 'element') {
      // the item's element's card, else the card chosen, else none; SProtect always; Smelting (Elements) under 10
      // (DrawListItem :24805-24852, :24879-24891, :24907-24917)
      const resist = this.target === null ? 0 : this.host.own()?.inventory?.get(this.target)?.resist ?? 0;
      return {
        material: ELEMENT_CARDS.get(resist) ?? this.chosenCard, scroll1: SPROTECT,
        scroll2: this.target !== null && this.currentValue() < ELEMENT_SCROLL2_LEVEL ? SMELTING2 : null, scroll3,
      };
    }
    if (this.target === null) return { material: null, scroll1: null, scroll2: null, scroll3 };
    if (this.isExTarget()) return { material: ORICHALCUM02, scroll1: EX_PROTECT, scroll2: null, scroll3 };
    const ultimate = this.isUltimate();
    return {
      material: ultimate ? ORICHALCUM02 : 2035, scroll1: ultimate ? XPROTECT : SPROTECT,
      scroll2: !ultimate && this.currentValue() < SCROLL2_LEVEL ? SMELTING : null, scroll3,
    };
  }

  /** `RefreshInformation` and `OnDraw` (:23969-24050): the target, NOW and the goal, the rows' icons and results. */
  private refresh(): void {
    const window = this.window;
    if (window === null) return;
    const target = window.control('WIDC_STATIC1').parentElement!;
    drawIcon(this.host, target, this.targetProp());
    slotTooltip(this.host, target, this.target);
    if (this.target === null) target.title = this.host.text('TID_GAME_TOOLTIP_SMELT_SAFETY_ITEM');
    target.toggleAttribute('data-upgrade-wait', this.running && this.timer !== null);
    const extreme = this.mode === 'extreme';
    window.setText('WIDC_NOW_GRADE', extreme ? '' : this.target === null ? '--' : String(this.currentValue()));
    const input = window.input('WIDC_EDIT_MAX_GRADE');
    input.disabled = extreme || this.running || this.target === null;
    const goal = extreme ? 'EX' : this.target === null ? '' : String(this.goal);
    if (input.value !== goal && this.host.ui.doc.activeElement !== input) input.value = goal;
    const icons = this.placeholders();
    const art = this.host.ui.art;
    if (this.tries > SMELT_MAX) {
      // custom (owner 2026-12-08): the page's rows, and the arrows to the others
      const first = this.page * SMELT_MAX + 1, last = Math.min(this.tries, first + SMELT_MAX - 1);
      window.setText('WIDC_PAGE', `Tries ${first}-${last} of ${this.tries}`);
      window.button('WIDC_PAGE_LEFT').disabled = this.page === 0;
      window.button('WIDC_PAGE_RIGHT').disabled = this.page >= this.pages() - 1;
    }
    for (let slot = 0; slot < SMELT_MAX; slot++) {
      // custom (owner 2026-12-08): the slot's row on the page drawn; the slots past the last try are not drawn
      const i = this.page * SMELT_MAX + slot;
      const row = this.rows[i];
      const bar = window.control(`RESULT${slot}`).parentElement!;
      bar.style.visibility = row === undefined ? 'hidden' : '';
      for (const [column, key] of SAFETY_COLUMNS) {
        if (!this.hasColumn(key)) continue;
        const box = window.control(`${column}${slot}`).parentElement!;
        box.style.visibility = row === undefined ? 'hidden' : '';
        box.dataset.try = String(i + 1);
        if (row === undefined) continue;
        const icon = icons[key];
        if (key === 'scroll3') box.title = this.host.props.get(GREATER_SMELT)?.name ?? 'Scroll of Greater Smelting';
        // rows from the current one on: the column's icon, 255 when filled, 75 when empty
        drawIcon(this.host, box, i >= this.currentRow && icon !== null ? this.host.props.get(icon) : null, row[key] === null ? 75 / 255 : 1);
        box.dataset.filled = String(row[key] !== null);
      }
      if (row === undefined) continue;
      bar.dataset.result = row.result ?? '';
      bar.style.backgroundImage = row.result === null ? themeUrl(art, 'Window02.bmp')
        : `${themeUrl(art, row.result === 'success' ? 'SafetySuccess.bmp' : 'SafetyFailure.bmp')}, ${themeUrl(art, 'Window02.bmp')}`;
    }
  }

  /** The progress gauge over the current row's bar: SafetyGauge.bmp to trunc(168 x rate), in 4 px slices, none under 8. */
  private drawGauge(rate: number): void {
    const window = this.window;
    if (window === null) return;
    for (let i = 0; i < SMELT_MAX; i++) {
      const bar = window.control(`RESULT${i}`).parentElement!;
      let gauge = bar.querySelector<HTMLElement>('.hud-safety-gauge');
      const on = this.page * SMELT_MAX + i === this.currentRow && this.running && this.resultSwitch;
      const width = on ? Math.trunc(Math.min(BAR_WIDTH, BAR_WIDTH * Math.max(0, rate)) / GAUGE_SLICE) * GAUGE_SLICE : 0;
      if (width < 2 * GAUGE_SLICE) {
        gauge?.remove();
        continue;
      }
      if (gauge === null) {
        gauge = this.host.ui.doc.createElement('div');
        gauge.className = 'hud-safety-gauge';
        gauge.style.setProperty('--hud-safety-gauge', themeUrl(this.host.ui.art, 'SafetyGauge.bmp'));
        bar.append(gauge);
      }
      gauge.style.width = `${width}px`;
    }
  }
}
