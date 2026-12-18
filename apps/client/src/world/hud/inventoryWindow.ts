import {
  createComparison, createItemDetails, leaveTop, ownTooltipContext, placePhoneCard, positionItemComparison, positionItemDetails,
} from './itemDetails';
import { comparisonItems } from '../items/itemTooltip';
import { drawCooldown } from './cooldown';
import { upgradeKindOf } from '../items/upgradeItems';
import type { OwnState } from '../OwnState';
import type { GameData } from '../gameData';
import { themeUrl } from './art';
import type { UiArt } from './art';
import { DropWindows, dropStart } from './dropWindows';
import type { CardButton } from './phoneItemCard';
import { setIconDrag } from './dragIcon';
import { WindowFrame, layoutBottomOf, refitWindows } from './frame';
import { PHONE_QUERY } from './phoneWindows';
import { fitsEquipmentSlot } from '../items/equipment';
import { FASHION_BOXES, isWeaponFashion } from '../items/weaponFashion';
import { usableFromBag } from '../items/travelItems';
import { isRide } from '../items/rideItems';
import { gearRarity } from '../items/gearRarity';
import { itemIconOf, itemName } from '../pets/petStatus';
import type { WebItemProp } from '@flyffweb/formats';
import { BAG_PLACES, ITEM_LOCKED } from '@flyffweb/protocol';
import type { InventoryItem } from '@flyffweb/protocol';
import vipPerinIcon from '../../icons/vip_perin.svg';
import vipSortIcon from '../../icons/vip_sort.svg';
import { vipToolLabel } from './vipBagUses';
import type { VipBagButton } from './vipBagUses';

/** What one Perin costs in penya (`PERIN_VALUE`, Resource/define.h:263). */
const PERIN_PENYA = 100_000_000;

/** `CItemElem::expired` (`m_byFlag`, `_Common/Item.h:119`). */
const ITEM_EXPIRED = 0x01;

/** custom (owner 2026-12-17): the fashion slots' names (PARTS_HAT, _CLOTH, _GLOVE, _BOOTS: 26 to 29) for their checks. */
const FASHION_NAMES = ['hat', 'cloth', 'glove', 'boots'] as const;

/** custom (owner 2026-12-18, Lock Item): the item's flag byte has the lock bit (the World's `CItemElem::locked`). */
export const isItemLocked = (item: InventoryItem | undefined): boolean => item !== undefined && ((item.flag ?? 0) & ITEM_LOCKED) !== 0;

/** custom (owner 2026-12-18): what a refused sale, drop or delete says (the World says the same). */
export const LOCKED_ITEM_TEXT = 'That item is locked.';

/** Piece 7 M5: a ride's prop (`PARTS_RIDE` with flight columns). */
const isRideProp = (prop: WebItemProp | undefined): boolean => prop !== undefined && isRide(prop);

export interface InventoryActions {
  /** 2026-11-05: `shift`, Shift held on the double-click (the safe upgrade fills a column with it). */
  use(id: number, shift?: boolean): void;
  /** `place`: the part a weapon fashion was dropped on (2026-12-16). */
  equip(id: number, shift?: boolean, place?: number): void;
  /** Piece 7 M5: the worn ride's equipment cell lands it (`ItemUse.land`). */
  land?(id: number): void;
  drop(id: number, count: number): void;
  move(source: number, destination: number): void;
  shortcut(id: number, slot: number): void;
  /**
   * 2026-11-12: the phone's Task bar button (it has no drag): the item picked for the task bar, whose next item slot
   * tapped takes it as `shortcut` would (`TaskBar.pickItem`); a press elsewhere than in `within` (the bag) lets it go.
   */
  pickShortcut?(id: number, within: Element): void;
  /** custom (owner 2026-12-18, Lock Item): lock or unlock a bag item (the World keeps the lock in the item's flag byte). */
  lock?(id: number, on: boolean): void;
  /**
   * 2026-11-05: the upgrade cursor (items/upgradeCursor.ts): whether it is on, the item its wait is for, a bag item
   * clicked as its target (true when taken), and its cancel (a right click, the bag closing).
   */
  upgrade?: { active(): boolean; waitingTarget(): number | null; pick(id: number): boolean; cancel(): void };
  /** 2026-11-05: an item a window holds (`m_dwExtra`): drawn faded, neither used nor dragged. */
  held?(id: number): boolean;
  /** 2026-11-05: an item in use, drawn faded and still usable (the ticket in use, `CMover::GetTicket`). */
  inUse?(id: number): boolean;
  /** 2026-11-05: the pieces of a stack a window holds under the safe upgrade's die flag: the count shows the rest. */
  reservedCount?(id: number): number;
  /** 2026-11-05: the bag closed (the windows that go with it: the piercing and the safe upgrade). */
  closed?(): void;
  /** 2026-11-05: the hammer over the bag: the upgrade mode's (`m_bIsUpgradeMode`), not a window's pick. */
  hammer?(): boolean;
  /**
   * custom (owner 2026-11-19, VIP perks): the own VIP level, the bag sort and the Penya -> Perin convert (protocol
   * world/vipBag.ts). custom (owner 2026-12-08, "Always show sort and penya convert to non vip but add limits"): the
   * buttons are there for everyone whenever this is given; the level only sets the uses a day their tooltips name (the
   * World counts them, and says in a box when they are used up).
   * custom (owner 2026-12-09, "instead of saying "5 uses a day" just saying "Uses left: 5""): `usesLeft` is the World's
   * count left today (vipBagUses.ts): a number, null for no limit, undefined while not known (no count named).
   */
  vip?: { level(): number; sort(): void; perin(): void; usesLeft?(button: VipBagButton): number | null | undefined };
  /** custom (owner 2026-12-17): the check in the top right corner of each fashion slot: whether that part is drawn, and its choice. */
  fashion?: { shown(part: number): boolean; set(part: number, on: boolean): void };
  /** 2026-11-09 (pets R2): the own player has the buff, for the tooltips that ask (PutPetFeedPocket). */
  hasBuff?(buffType: number, id: number): boolean;
  /** 2026-11-20 (mouse-drag-ui): a line in the system messages (`PutString( prj.GetText( tid ) )`). */
  say?(tid: string): void;
  /** 2026-11-24 (vip-bag-slots): a line of this client's own in the system messages (the locked places have no game text). */
  notice?(text: string): void;
  /**
   * 2026-11-20 (mouse-drag-ui): the TID that refuses a ground drop now, before any box opens (a shop, a bank, the trade...
   * open: TID_GAME_TRADELIMITITEM, WndWorld.cpp:7776-7808), or null.
   */
  dropLimit?(): string | null;
}

/** 2026-11-20: the penya sack's picture, dragged at the cursor (`CWndGold::OnInitialUpdate`, WndField.cpp:504-507). */
const PENYA_ICON = 'ui/item/itm_golgolseed.png';

/**
 * 2026-11-24 (vip-bag-slots): said when an item is dropped on a locked place (the server would refuse the move).
 * 2026-12-01 (owner: "102 for all"): every character has the whole bag, so it shows only with a server that still sends a
 * lower limit; it no longer speaks of VIP slots.
 */
export const LOCKED_PLACE_TEXT = 'That bag slot is locked.';

/** The rule every phone layout of the HUD follows (frame.ts `PHONE`): the bag's own phone layout, 6 rows. */
const PHONE = PHONE_QUERY;
/**
 * 2026-12-02 (owner: "the inventory window for mobile to be smaller"): the phone's bag window, unscaled: the equipment and
 * the bag side by side (each 228 x 252 under a 34 px title: style.css), or the items alone; frame.ts draws it at the
 * phone's one scale against the right edge (phoneWindows.ts). Before, it was a panel as high as the screen, 1.62 times as
 * wide, its insides scaled up to fill it.
 */
export const PHONE_BAG = { width: 468, itemsWidth: 240, height: 294 } as const;
/**
 * 2026-12-01 (owner: "Taller, 6 across"): the PC bag shows up to 9 of its 17 rows of 6 at once (54 of the 102 places),
 * V15's 4 at the least; each row past 4 makes the window 32 px taller. A layer with less room above the task bar than the
 * 9 rows need gets as many as fit (`desktopRows`).
 */
const BAG_ROWS_LEAST = 4;
const BAG_ROWS_MOST = 9;
const BAG_ROW = 32;
/**
 * WndInventory3D.tga, 240 x 464: V15's window with 4 bag rows, from y 272 to 400. A taller window is drawn from its own
 * pieces: the top to the first row's end (0-304), its middle row (304-336, the same pixels as 336-368) once for each row
 * between the first and the last, and the last row with the penya sack and the frame's bottom (368-464).
 */
const ART_WIDTH = 240;
const ART_HEIGHT = 464;
const ART_MIDDLE_ROW = 304;
const ART_LAST_ROW = 368;

export class InventoryWindow {
  readonly frame: WindowFrame;
  shopSelect?: (id: number) => void;
  onShopClose?: () => void;
  /**
   * 2026-11-10 (trade): while the trade window is open the phone, which has no drag, puts a tapped item or the tapped
   * penya in the trade (the desktop drags them onto the own grid, CWndTradeCtrl::OnDropIcon); the same for the windows that
   * take bag items (`active`). 2026-11-15 (owner): where `card()` says so (the trade), a tap shows the item's card with one
   * button, Add to Trade, which puts it in.
   * 2026-12-02 (owner, phone-items: "dragging items to bank, trade window, extra bag is a hassle"): `card()` also while the
   * bank or the Backpack takes the tap; the card has `moves`, one button for each open window that takes the item (To
   * Trade, To Bank, To Extra Bag), each doing what the drag onto that window does; `alone()` (the trade) keeps the card to
   * them, else the item's own buttons follow.
   */
  trade?: {
    active(): boolean; tapItem(id: number, shift?: boolean): void; tapPenya(): void; card?(): boolean;
    moves?(id: number): readonly CardButton[]; alone?(): boolean;
  };
  /**
   * 2026-11-10 (bank-mail): drags that started in another window and land on the bag (`CWndInventory::OnChildNotify`'s
   * WIN_ITEMDROP, WndField.cpp:1863-1950, :2015-2032): a bank's item or penya, a mail's item or penya. `types` are the drag
   * types taken; `drop` hears the first one present and its data.
   */
  foreignDrop?: { types(): readonly string[]; drop(type: string, data: string): void };
  /**
   * 2026-11-11 (owner): a phone shows the bag's items alone, without the worn equipment, while a jewel or Upgrade
   * Specialist window is open (a worn item cannot go in them): the bag is narrower and the window beside it wider.
   */
  itemsOnly?: () => boolean;
  /**
   * custom (owner 2026-11-29, bulk sell): while the NPC shop is open, the bag's Select button (left of the penya) and the
   * ticks it makes: with Select on, a tap ticks or unticks an item (the shop's rules, shopWindow.ts), and the shop's Sell
   * sells every ticked stack. `busy` while that sale is under way.
   */
  bulkSell?: { on(): boolean; busy(): boolean; switch(): void; ticked(id: number): boolean; tick(id: number): void };
  private own: OwnState | undefined;
  /** custom (owner 2026-12-09): the bag's Sort and Penya -> Perin buttons, their "Uses left: N" kept up each frame. */
  private vipButtons: { sort?: HTMLButtonElement; perin?: HTMLButtonElement } = {};
  private selected: number | null = null;
  private revision = -1;
  /** 2026-11-09 (pets review): the pet numbers' revision the open tooltip was drawn at, and the item it was drawn of. */
  private petRevision = -1;
  private detailsItem: InventoryItem | undefined;
  private preview: HTMLCanvasElement | undefined;
  private actionsOpen = false;
  /** 2026-12-03: the place the phone's tooltip was opened from (`bag:<slot>`, `part:<part>`): a second tap there closes it. */
  private tappedAt: string | null = null;
  private dragged: { id: number; itemId: number } | null = null;
  private mobile = false;
  /** 2026-12-02: true while the window has the phone's size (PHONE_BAG), not the PC's. */
  private phoneLaid = false;
  private hoverAnchor: HTMLElement | null = null;
  /** 2026-11-15: the second the open tooltip was last made (its cool-down and time left tick, as Neuz puts it each frame). */
  private detailsSecond = -1;
  /** 2026-11-20 (mouse-drag-ui): the V15 ground-drop boxes (dropWindows.ts), and the penya sack's drag and picture. */
  private readonly dropWindows: DropWindows;
  private penyaDragged = false;
  private readonly penyaIcon: HTMLImageElement;
  /** 2026-12-01 (owner: "Taller, 6 across"): the bag rows the window is laid out for (`layRows`), 0 before the first. */
  private rows = 0;
  constructor(private readonly art: UiArt, private readonly data: GameData,
    private readonly actions: InventoryActions, private readonly doc: Document = document) {
    this.frame = new WindowFrame('Inventory', art, { width: ART_WIDTH, height: ART_HEIGHT, texture: 'WndInventory3D.tga' }, doc);
    this.frame.element.classList.add('hud-inventory');
    // 2026-11-20 (mouse-drag-ui): its place kept for the next time (regInfo.dat, frame.ts `rememberAs`)
    this.frame.rememberAs = 'APP_INVENTORY';
    // 2026-12-02: on a phone against the right edge, the other windows beside it (phoneWindows.ts)
    this.frame.phoneSide = 'right';
    this.frame.element.style.setProperty('--classic-inventory-art', themeUrl(art, 'WndInventory3D.tga'));
    // 2026-11-05: the hammer cursor (ui/anvil.png, the converter's from Client/Cursor/anvil.cur), its hotspot the top left
    const hammer = art.url('ui/anvil.png');
    if (hammer !== '') this.frame.element.style.setProperty('--hud-hammer', `url(${JSON.stringify(hammer)}) 0 0, crosshair`);
    doc.addEventListener('dragover', this.onDragOver);
    doc.addEventListener('drop', this.onDrop);
    this.dropWindows = new DropWindows(art, doc);
    // loaded now, so a drag can use it at once (`setDragImage` takes only a loaded picture)
    this.penyaIcon = doc.createElement('img');
    this.penyaIcon.src = art.url(PENYA_ICON);
    // the drop boxes are Neuz's own windows (g_WndMng's): they stay when the bag closes
    // 2026-12-03 (owner: "Inventory tool tip cannot close"): and its tooltip goes with it, not kept for the next open
    this.frame.onClose = () => {
      if (this.shopSelect) this.onShopClose?.();
      this.dragged = null; this.actionsOpen = false; this.hoverAnchor = null; this.removeDetails(); this.detailsItem = undefined;
      this.actions.upgrade?.cancel(); this.actions.closed?.();
    };
    // 2026-12-03 (owner: "Inventory tool tip cannot close"): a phone's tooltip closes on a tap anywhere but on it and on
    // the bag's items (theirs: another item's tooltip, or this one closed by a second tap): the world, another window, the
    // bag's buttons, its caption as it is moved
    doc.addEventListener('pointerdown', this.onPointerDownOutside, true);
    // 2026-11-05: a right click on the bag ends the upgrade mode (CWndInventory::OnRButtonUp, WndField.cpp:2806)
    this.frame.element.addEventListener('contextmenu', () => this.actions.upgrade?.cancel());
  }

  setPreview(canvas: HTMLCanvasElement): void {
    this.preview = canvas;
    this.frame.element.querySelector('.inventory-preview')?.replaceChildren(canvas);
  }

  toggle(own: OwnState): void {
    if (this.frame.isOpen) this.frame.close();
    else {
      const layer = this.frame.element.parentElement;
      // 2026-12-01: laid out for the rows that fit first, so `open` keeps the whole window on the layer
      this.layRows();
      this.frame.open({ x: Math.max(0, (layer?.clientWidth ?? 440) - 252), y: 80 });
      this.clearAutoButton();
      this.update(own, true);
    }
  }

  /**
   * 2026-12-01: the 9 rows' window reaches down to the task bar on a 720 px screen, where Auto Play's AUTO button stands at
   * the right end, drawn over the windows (style.css `.hud-auto-button`): a PC bag opened under it (at the screen's right,
   * its first place or a kept one) goes left of it, so that the button does not hide the penya.
   */
  private clearAutoButton(): void {
    const layer = this.frame.element.parentElement;
    const button = layer?.querySelector<HTMLElement>(':scope > .hud-auto-button');
    if (!layer || !button || this.rows === 0 || this.frame.element.hasAttribute('data-mobile-window')) return;
    if (this.doc.defaultView?.getComputedStyle(button).visibility === 'hidden') return;
    const auto = button.getBoundingClientRect(), bag = this.frame.element.getBoundingClientRect();
    if (auto.width === 0 || auto.height === 0) return;
    if (bag.left >= auto.right || bag.right <= auto.left || bag.top >= auto.bottom || bag.bottom <= auto.top) return;
    const at = layer.getBoundingClientRect();
    this.frame.open({ x: Math.max(0, auto.left - at.left - bag.width - 4), y: this.frame.position.y });
  }

  /**
   * 2026-12-01 (owner: "Taller, 6 across"): the bag rows a PC shows: 9, or fewer (never under 4) when the room its layer
   * has above the task bar (`setLayoutBottom`) is shorter than the 9 rows' window (624 px), so the window fits whole (a
   * 1280 x 720 screen has 9; 1366 x 650, 8). A layer not laid out yet (0 high) has 9, as `fit` cuts nothing then.
   */
  private desktopRows(): number {
    const layer = this.frame.element.parentElement;
    const room = layer === null ? 0 : layer.clientHeight - layoutBottomOf(layer);
    if (room <= 0) return BAG_ROWS_MOST;
    return Math.max(BAG_ROWS_LEAST, Math.min(BAG_ROWS_MOST, BAG_ROWS_LEAST + Math.floor((room - ART_HEIGHT) / BAG_ROW)));
  }

  /**
   * 2026-12-01: the PC window laid out for the rows it shows now: its height (`setHeight`), the bag's rows for the style
   * sheet (`--inventory-bag-rows`: the bag, the penya, the VIP tools and Select go down 32 px a row past 4), and the art
   * drawn from V15's pieces. True when the rows changed. A phone is left as it is: its own layout (style.css) keeps V15's
   * 464 px window, hides the frame and shows 6 rows.
   */
  private layRows(): boolean {
    if (this.frame.element.hasAttribute('data-mobile-window') || this.doc.defaultView?.matchMedia?.(PHONE).matches === true) return false;
    const rows = this.desktopRows();
    if (rows === this.rows) return false;
    this.rows = rows;
    this.frame.element.style.setProperty('--inventory-bag-rows', String(rows));
    this.frame.element.dataset.bagRows = String(rows);
    this.frame.setHeight(ART_HEIGHT + (rows - BAG_ROWS_LEAST) * BAG_ROW);
    this.drawArt(rows);
    return true;
  }

  /**
   * 2026-12-01: WndInventory3D.tga in strips on the window's frame, extended downward with its own middle grid row as the
   * phone's grid is (`inventory-mobile-grid-art`): the top through the first row, a middle row for each row between, the
   * last row and what is under it. At 4 rows it is the picture as it was drawn whole.
   */
  private drawArt(rows: number): void {
    const frame = [...this.frame.element.children].find((child) => child.classList.contains('hud-window-frame')) as HTMLElement | undefined;
    if (frame === undefined) return;
    const picture = themeUrl(this.art, 'WndInventory3D.tga');
    frame.style.backgroundImage = 'none'; // the strips draw it
    const strip = (top: number, height: number, from: number): HTMLElement => {
      const piece = this.doc.createElement('div'); piece.className = 'inventory-frame-art';
      Object.assign(piece.style, {
        left: '0', top: `${top}px`, width: `${ART_WIDTH}px`, height: `${height}px`,
        backgroundImage: picture, backgroundRepeat: 'no-repeat', backgroundPosition: `0px ${-from}px`,
      });
      return piece;
    };
    const pieces = [strip(0, ART_MIDDLE_ROW, 0)];
    for (let row = 1; row < rows - 1; row++) pieces.push(strip(ART_MIDDLE_ROW + (row - 1) * BAG_ROW, BAG_ROW, ART_MIDDLE_ROW));
    pieces.push(strip(ART_MIDDLE_ROW + (rows - 2) * BAG_ROW, ART_HEIGHT - ART_LAST_ROW, ART_LAST_ROW));
    frame.replaceChildren(...pieces);
  }

  update(own: OwnState, force = false): void {
    this.own = own;
    this.dropWindows.check();
    // 2026-12-01: the rows follow the screen's height (a resize, a turn): kept on the layer at the new size
    if (this.frame.isOpen && this.layRows()) this.frame.refit();
    if (this.frame.isOpen) {
      const mobile = this.frame.element.hasAttribute('data-mobile-window');
      if (mobile !== this.mobile) { this.mobile = mobile; force = true; }
      this.frame.element.classList.toggle('inventory-actions-right', !mobile && this.frame.position.x < 240);
      const layer = this.frame.element.parentElement;
      const itemsOnly = mobile && this.itemsOnly?.() === true;
      this.frame.element.classList.toggle('inventory-items-only', itemsOnly);
      if (mobile && layer) {
        // 2026-12-02: the phone's bag window at its size (PHONE_BAG), the items alone narrower (as wide as the PC's window,
        // so the height is checked too); the windows beside it moved
        const width = itemsOnly ? PHONE_BAG.itemsWidth : PHONE_BAG.width;
        let moved = false;
        if (!this.phoneLaid || this.frame.size.width !== width) {
          this.phoneLaid = true;
          this.frame.setSize(width, PHONE_BAG.height);
          moved = true;
        }
        // the windows sized by its width (style.css: the NPC shop fills the room left of it) placed again when it changes
        const shown = `${Math.round(this.frame.scaledSize.width)}px`;
        if (layer.style.getPropertyValue('--bag-window-width') !== shown) {
          layer.style.setProperty('--bag-window-width', shown);
          moved = true;
        }
        if (moved) refitWindows(this.doc);
      } else if (!mobile && this.phoneLaid) {
        // the PC's window again (a phone's layout left, as a test's screen changes)
        this.phoneLaid = false;
        this.rows = 0;
        this.frame.setSize(ART_WIDTH, ART_HEIGHT);
        this.layRows();
      }
      if (layer) {
        const rect = this.frame.element.getBoundingClientRect(), parent = layer.getBoundingClientRect();
        const left = rect.left - parent.left, top = rect.top - parent.top;
        const shopLeft = left >= 276 ? left - 276 : left + rect.width + 12;
        layer.style.setProperty('--shop-window-left', Math.max(8, shopLeft) + 'px');
        layer.style.setProperty('--bag-window-top', top + 'px');
      }
      const width = this.frame.element.clientWidth, height = this.frame.element.clientHeight;
      const itemsWidth = this.frame.element.classList.contains('inventory-items-only') ? 228 : 456;
      const scale = mobile ? Math.max(.5, Math.min((width - 12) / itemsWidth, (height - 42) / 252)) : 1;
      this.frame.element.style.setProperty('--classic-inventory-scale', String(scale));
    }
    if (!this.frame.isOpen) return;
    this.syncVipLabels();
    if (!force && this.revision === own.inventoryRevision) {
      // 2026-11-09 (pets review): the pet's numbers (PET_STATE about once a second) are not the bag's: the open tooltip
      // alone shows them again, as Neuz's tooltip is put each frame the mouse is on the item
      if (this.petRevision !== own.petRevision) { this.petRevision = own.petRevision; this.refreshDetails(own); }
      return;
    }
    this.revision = own.inventoryRevision;
    this.petRevision = own.petRevision;
    const body = this.frame.body;
    const scrollTop = body.querySelector('.inventory-bag-scroll')?.scrollTop ?? 0;
    this.hoverAnchor = null;
    if (!this.mobile) this.actionsOpen = false;
    body.replaceChildren();
    if (own.inventory === null) { body.textContent = 'Inventory unavailable. Reconnect to reload it.'; return; }
    const sections = this.doc.createElement('div'); sections.className = 'inventory-sections';
    const equipmentBox = this.doc.createElement('div'); equipmentBox.className = 'inventory-equipment-box';
    const bagBox = this.doc.createElement('div'); bagBox.className = 'inventory-bag-box';
    const bag = this.doc.createElement('div'); bag.className = 'inventory-bag';
    const scroll = this.doc.createElement('div'); scroll.className = 'inventory-bag-scroll';
    let lastWheel = -Infinity, wheelDirection = 0;
    scroll.addEventListener('wheel', (event) => {
      if (!event.deltaY) return;
      event.preventDefault();
      const now = performance.now(), direction = Math.sign(event.deltaY);
      if (direction === wheelDirection && now - lastWheel < 200) return;
      lastWheel = now; wheelDirection = direction;
      scroll.scrollTop = Math.max(0, Math.round(scroll.scrollTop / 32) * 32 + direction * 32);
      if (!this.mobile) { this.actionsOpen = false; this.drawDetails(); }
    }, { passive: false });
    let touch: { y: number; top: number; scale: number; dragged: boolean } | null = null;
    const finishTouch = () => {
      if (touch?.dragged) {
        scroll.scrollTop = Math.round(scroll.scrollTop / 32) * 32;
        scroll.style.removeProperty('scroll-snap-type');
      }
      touch = null;
    };
    scroll.addEventListener('touchstart', (event) => {
      finishTouch();
      if (event.touches.length !== 1) return;
      touch = { y: event.touches[0]!.clientY, top: scroll.scrollTop,
        scale: scroll.getBoundingClientRect().height / scroll.clientHeight || 1, dragged: false };
    }, { passive: true });
    scroll.addEventListener('touchmove', (event) => {
      if (!touch || event.touches.length !== 1) { finishTouch(); return; }
      const distance = touch.y - event.touches[0]!.clientY;
      if (!touch.dragged && Math.abs(distance) < 4) return;
      event.preventDefault();
      touch.dragged = true; scroll.style.scrollSnapType = 'none';
      // 2026-11-10 (mobile-ux-fixes): a whole row at a time, as Neuz scrolls the bag (`GetScrollPos() * nWidth`,
      // WndItemCtrl.cpp:446-454): the items never stand across the bag's dividers, which stay put; the last row's offset
      // is the bound (the bag scrolls a few px past its 7 rows)
      const room = scroll.scrollHeight - scroll.clientHeight;
      const last = room > 0 ? Math.round(room / 32) * 32 : Infinity;
      scroll.scrollTop = Math.max(0, Math.min(last, Math.round((touch.top + distance * .5 / touch.scale) / 32) * 32));
    }, { passive: false });
    scroll.addEventListener('touchend', finishTouch);
    scroll.addEventListener('touchcancel', finishTouch);
    const grid = this.doc.createElement('div'); grid.className = 'inventory-grid';
    grid.setAttribute('aria-label', 'Inventory bag');
    // 2026-11-24 (vip-bag-slots): the bag's 102 places; from `own.bagLimit` on they are locked (drawn so, refused as a
    // drop's target, their items still used, moved out, sold, traded or dropped). 2026-12-01 (owner: "102 for all"): the
    // limit is 102 for everyone, so none is locked unless a server still sends a lower one
    for (let slot = 0; slot < BAG_PLACES; slot++) {
      const id = own.inventorySlots[slot]!, item = own.inventory.get(id), prop = item && this.data.itemProps.get(item.itemId);
      const cell = this.doc.createElement('button'); cell.type = 'button'; cell.dataset.bagSlot = String(slot); cell.dataset.silent = '';
      cell.className = 'inventory-cell'; cell.classList.toggle('is-selected', id === this.selected && item !== undefined);
      const locked = own.isLockedPlace(slot);
      if (locked) { cell.classList.add('is-locked'); cell.dataset.locked = ''; cell.title = 'Locked slot'; }
      // 2026-11-05: an item in use drawn at alpha 60 (CWndItemCtrl::OnDraw, WndItemCtrl.cpp:472-487): one a window holds
      // (SetExtra), which is not used nor dragged, and the ticket in use (GetTicket)
      const held = item !== undefined && this.actions.held?.(id) === true;
      if (item !== undefined && (held || this.actions.inUse?.(id) === true)) cell.classList.add('is-in-use');
      // custom (owner 2026-12-10): the rarity light behind the icon (gearRarity.ts); Common and anything not gear get none
      const rarity = prop === undefined ? null : gearRarity(prop, this.data.shopSold);
      if (rarity !== null && rarity !== 'common') cell.classList.add(`rarity-${rarity}`);
      // 2026-11-09 (pets R2): the name of `GetName` (a raised pet's "Cage"), the icon of `SetTexture` (by its pet's level)
      const name = item !== undefined && prop !== undefined ? itemName(item, prop, this.data) : 'Unknown item';
      cell.setAttribute('aria-label', (item ? `${name} ×${item.count}, slot ${slot + 1}` : `Empty slot ${slot + 1}`) + (locked ? ', locked' : ''));
      const iconKey = item === undefined ? null : itemIconOf(item, prop);
      if (iconKey) {
        const icon = this.doc.createElement('img'); icon.src = this.art.url(iconKey); icon.alt = ''; cell.append(icon);
        // 2026-11-09 (pets R2): an expired item (a dead pet) tinted ARGB(alpha, 255, 100, 100) (RanderIcon, WndItemCtrl.cpp:345-361)
        if (((item?.flag ?? 0) & ITEM_EXPIRED) !== 0) cell.append(this.expiredTint(iconKey));
      } else if (item) cell.append('?');
      if (item) { const count = this.doc.createElement('span'); count.textContent = String(item.count - (this.actions.reservedCount?.(id) ?? 0)); cell.append(count); }
      if (locked) { const lock = this.doc.createElement('i'); lock.className = 'inventory-lock'; lock.setAttribute('aria-hidden', 'true'); cell.append(lock); }
      // custom (owner 2026-12-18, Lock Item): a locked item shows a lock at half strength over its icon, enough to see it without hiding the item
      if (isItemLocked(item)) {
        cell.classList.add('is-item-locked');
        const mark = this.doc.createElement('i'); mark.className = 'inventory-itemlock'; mark.setAttribute('aria-hidden', 'true'); cell.append(mark);
        cell.setAttribute('aria-label', `${cell.getAttribute('aria-label') ?? ''}, locked item`);
      }
      cell.addEventListener('click', (event) => {
        // 2026-11-05: in the upgrade mode a click is its target's (CWndItemCtrl::OnLButtonDown); an empty cell does nothing
        if (this.actions.upgrade?.active() === true) { if (item) this.actions.upgrade.pick(id); return; }
        // custom (2026-11-29): with the bag's Select on, a tap ticks the item for the shop's Sell
        if (this.bulkSell?.on() === true) { if (item) { if (isItemLocked(item)) this.actions.notice?.(LOCKED_ITEM_TEXT); else this.bulkSell.tick(id); } return; }
        if (this.shopSelect && isItemLocked(item)) { this.actions.notice?.(LOCKED_ITEM_TEXT); return; }
        if (this.shopSelect) { this.selected = item ? id : null; this.actionsOpen = false; this.drawDetails(); this.shopSelect(item ? id : -1); return; }
        // 2026-12-02: with Shift held (a tablet's keyboard), as a drop with it (Shining Oricalkum: the whole row)
        if (this.mobile && item && this.trade?.active() === true && this.trade.card?.() !== true) { if (!held) this.trade.tapItem(id, event.shiftKey); return; }
        // 2026-12-03 (owner: "Inventory tool tip cannot close"): on a phone a second tap on the item shown closes it
        const again = this.mobile && item !== undefined && this.selected === id && this.actionsOpen && this.tappedAt === `bag:${slot}`;
        this.tappedAt = `bag:${slot}`;
        this.selected = item ? id : null; this.actionsOpen = item !== undefined && !again && (this.mobile || this.hoverAnchor === cell);
        this.drawDetails();
      });
      this.hoverItem(cell, item?.objectId);
      // custom (owner 2026-12-18, Lock Item): on a PC a right click on a bag item locks or unlocks it (not while the upgrade cursor is on)
      cell.addEventListener('contextmenu', (event) => {
        if (this.mobile || !item || this.actions.lock === undefined || this.actions.upgrade?.active() === true) return;
        if (own.equipmentObjectIds.includes(id) || held) return;
        event.preventDefault();
        this.actions.lock(id, !isItemLocked(item));
      });
      cell.addEventListener('dblclick', (event) => {
        event.preventDefault();
        if (!item || this.mobile || this.shopSelect) return;
        if (held) return; // a held item is not used (IsUsingItem)
        // a ride (PARTS_RIDE) is used, not equipped (Piece 7 M5)
        if ((prop?.part ?? -1) >= 0 && !isRideProp(prop)) this.actions.equip(id, event.shiftKey); else this.actions.use(id, event.shiftKey);
      });
      // 2026-11-20 (mouse-drag-ui): and while the NPC shop is open, to sell on its window (CWndShop::OnChildNotify)
      cell.draggable = !!item && !held && !this.mobile;
      cell.addEventListener('dragstart', (event) => {
        if (!item || this.mobile || this.own?.equipmentObjectIds.includes(id)) { event.preventDefault(); return; }
        this.dragged = { id, itemId: item.itemId };
        this.actionsOpen = false; this.drawDetails();
        event.dataTransfer?.setData('application/x-flyff-inventory', String(id));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
        // 2026-11-20 (mouse-drag-ui): the item's own icon at the cursor, its middle on it (Neuz.cpp:819-830: -16, -16)
        setIconDrag(event, cell.querySelector('img'));
      });
      cell.addEventListener('dragend', () => { this.dragged = null; });
      grid.append(cell);
    }
    const equipment = this.doc.createElement('div'); equipment.className = 'inventory-equipment';
    const preview = this.doc.createElement('div'); preview.className = 'inventory-preview';
    preview.setAttribute('aria-label', 'Character equipment preview');
    if (this.preview) preview.append(this.preview);
    equipment.append(preview);
    // CWndInventory::OnInitialUpdate, WndField.cpp:1570-1608: native control rectangles in client coordinates.
    const alternate = (part: number, other: number): number => this.itemAt(other) ? other : part;
    const slots = [
      [10, 6, 4, 44], [alternate(11, 9), 6, 52, 44], [25, 6, 100, 44], [8, 6, 148, 44], [12, 6, 196, 44],
      [alternate(6, 14), 178, 4, 44], [alternate(2, 15), 178, 52, 44], [4, 178, 100, 44],
      [5, 178, 148, 44], [13, 176, 196, 44],
      [20, 52, 4, 24], [22, 76, 4, 24], [19, 102, 4, 24], [23, 128, 4, 24], [21, 152, 4, 24],
      [26, 52, 210, 31], [27, 82, 210, 31], [28, 114, 210, 31], [29, 144, 210, 31],
      ...FASHION_BOXES.map(({ part, x, y, size }) => [part, x, y, size]), // custom (owner 2026-12-16)
    ];
    for (const [part, x, y, size] of slots as Array<[number, number, number, number]>) {
      const item = this.itemAt(part);
      const prop = item && this.data.itemProps.get(item.itemId);
      const cell = this.doc.createElement('button'); cell.type = 'button';
      const fashion = FASHION_BOXES.find((box) => box.part === part);
      cell.className = `inventory-equipped-cell${fashion === undefined ? '' : ' weapon-fashion-slot'}`; cell.dataset.silent = ''; cell.dataset.equipmentPart = String(part);
      Object.assign(cell.style, { left: `${x}px`, top: `${y}px`, width: `${size}px`, height: `${size}px` });
      cell.setAttribute('aria-label', item ? `Equipped ${prop?.name ?? 'Unknown equipment'}`
        : fashion !== undefined ? `Empty ${fashion.name} slot` : `Empty equipment slot ${part}`);
      // custom (owner 2026-12-10): the rarity light under the worn icon, as in the bag
      const rarity = prop === undefined ? null : gearRarity(prop, this.data.shopSold);
      if (rarity !== null && rarity !== 'common') cell.classList.add(`rarity-${rarity}`);
      // a worn item shows the item tooltip (CWndInventory::OnMouseWndSurface, WndField.cpp:1151); an empty slot its name
      if (item) cell.removeAttribute('title'); else cell.title = fashion?.name ?? `Equipment slot ${part}`;
      if (prop?.icon) { const img = this.doc.createElement('img'); img.src = this.art.url(prop.icon); img.alt = ''; cell.append(img); }
      cell.addEventListener('click', () => {
        if (!item) return;
        if (this.bulkSell?.on() === true) { this.bulkSell.tick(item.objectId); return; } // the shop says a worn item is not sold
        if (this.shopSelect) { this.shopSelect(item.objectId); return; }
        // 2026-12-03: a second tap on it closes it (not an item put on from the bag's tooltip and tapped where it is worn)
        const again = this.mobile && this.selected === item.objectId && this.actionsOpen && this.tappedAt === `part:${part}`;
        this.tappedAt = `part:${part}`;
        this.selected = item.objectId; this.actionsOpen = !again && (this.mobile || this.hoverAnchor === cell); this.drawDetails();
      });
      this.hoverItem(cell, item?.objectId);
      cell.addEventListener('dblclick', (event) => {
        event.preventDefault();
        if (!item || this.mobile || this.shopSelect) return;
        if (isRideProp(prop)) this.actions.land?.(item.objectId); else this.actions.equip(item.objectId);
      });
      equipment.append(cell);
    }
    // custom (owner 2026-12-17, "per part at the top right corner of each box"): a check in the top right corner of each
    // fashion slot (hat, cloth, glove, boots); off, that part is not drawn on any player
    const fashion = this.actions.fashion;
    if (fashion) {
      for (const [part, x, y, size] of slots as Array<[number, number, number, number]>) {
        if (part < 26 || part > 29) continue;
        const box = this.doc.createElement('input'); box.type = 'checkbox'; box.className = 'inventory-fashion-check';
        box.checked = fashion.shown(part); box.dataset.fashionPart = String(part);
        const name = FASHION_NAMES[part - 26]!;
        box.title = `Show ${name}`; box.setAttribute('aria-label', `Show fashion ${name}`);
        Object.assign(box.style, { left: `${x + size - 13}px`, top: `${y + 1}px` });
        box.addEventListener('change', () => fashion.set(part, box.checked));
        equipment.append(box);
      }
    }
    scroll.append(grid);
    if (this.mobile) {
      // Extend the original grid with native middle-row artwork, keeping square 32px cells.
      const artwork = this.doc.createElement('div'); artwork.className = 'inventory-mobile-grid-art';
      artwork.setAttribute('aria-hidden', 'true');
      for (let row = 0; row < 6; row++) {
        const strip = this.doc.createElement('div');
        strip.style.backgroundPosition = `-4px -${row === 0 ? 272 : row === 5 ? 368 : 304}px`;
        artwork.append(strip);
      }
      const heading = this.doc.createElement('div'); heading.className = 'inventory-grid-heading'; heading.textContent = 'Item';
      const base = this.doc.createElement('div'); base.className = 'inventory-mobile-bag-footer'; base.setAttribute('aria-hidden', 'true');
      bag.append(artwork, heading, base);
    }
    const footer = this.doc.createElement('div'); footer.className = 'inventory-money';
    footer.setAttribute('aria-label', 'Penya'); footer.textContent = own.gold.toLocaleString('en-US');
    // 2026-11-10 (trade): the penya sack (`CWndGold`, WndField.cpp:490-500), dragged onto the own trade grid; tapped on a phone
    footer.draggable = !this.mobile;
    footer.addEventListener('dragstart', (event) => {
      event.dataTransfer?.setData('application/x-flyff-penya', String(own.gold));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
      // 2026-11-20 (mouse-drag-ui): itm_GolGolSeed at the cursor, as an item's icon; on the world it is refused (`onDrop`)
      setIconDrag(event, this.penyaIcon);
      this.penyaDragged = true;
    });
    footer.addEventListener('dragend', () => { this.penyaDragged = false; });
    // 2026-12-02 (owner: "I cant click the penya bag to trade my penya"): a PC click puts it in too, as a phone tap does
    // (the drag still works; a drag fires no click)
    footer.addEventListener('click', () => { if (this.trade?.active() === true) this.trade.tapPenya(); });
    if (!this.mobile) footer.title = 'Drag or click to put penya in the trade';
    bag.append(scroll, footer);
    // custom (owner 2026-11-29, bulk sell): Select, left of the penya (and of the VIP icons), while the NPC shop is open
    bag.classList.toggle('has-bulk-select', this.bulkSell !== undefined);
    if (this.bulkSell !== undefined) bag.append(this.bulkButton());
    // custom (owner 2026-11-19, VIP perks): sort and Penya -> Perin beside the penya; for everyone since 2026-12-08 (owner,
    // "Always show sort and penya convert to non vip but add limits")
    this.vipButtons = {};
    if (this.actions.vip !== undefined) bag.append(this.vipTools(own));
    bagBox.append(bag); equipmentBox.append(equipment); sections.append(equipmentBox, bagBox);
    body.append(sections);
    scroll.scrollTop = Math.round(scrollTop / 32) * 32;
    this.drawDetails();
    this.drawTicks();
  }

  /** custom (owner 2026-11-29, bulk sell): the Select button, in the shop's word-button look; pressed while on. */
  private bulkButton(): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button'; button.className = 'inventory-bulk-select'; button.dataset.bagTool = 'select';
    button.textContent = 'Select'; button.title = 'Tick items to sell them all at once';
    button.setAttribute('aria-pressed', String(this.bulkSell?.on() === true));
    button.addEventListener('click', (event) => { event.stopPropagation(); this.bulkSell?.switch(); });
    return button;
  }

  /**
   * custom (owner 2026-11-29, bulk sell): the ticks as the shop holds them, on the cells as they are (no rebuild): a ticked
   * cell tinted, with ButtCheck.bmp's ticked frame in its top right; Select pressed while on, off while a sale is under way.
   */
  drawTicks(): void {
    const own = this.own;
    if (!own || !this.frame.isOpen) return;
    const bulk = this.bulkSell, on = bulk?.on() === true;
    this.frame.element.toggleAttribute('data-bulk-picking', on);
    const button = this.frame.body.querySelector<HTMLButtonElement>('.inventory-bulk-select');
    if (button !== null) { button.setAttribute('aria-pressed', String(on)); button.disabled = bulk?.busy() === true; }
    for (const cell of this.frame.element.querySelectorAll<HTMLElement>('[data-bag-slot]')) {
      const id = own.inventorySlots[Number(cell.dataset.bagSlot)];
      const ticked = on && id !== undefined && own.inventory?.has(id) === true && bulk!.ticked(id);
      cell.classList.toggle('is-ticked', ticked);
      if (on) cell.setAttribute('aria-pressed', String(ticked)); else cell.removeAttribute('aria-pressed');
      const mark = cell.querySelector('.inventory-tick');
      if (ticked && mark === null) {
        const tick = this.doc.createElement('i'); tick.className = 'inventory-tick'; tick.setAttribute('aria-hidden', 'true');
        tick.style.backgroundImage = themeUrl(this.art, 'ButtCheck.bmp');
        cell.append(tick);
      } else if (!ticked) mark?.remove();
    }
  }

  /**
   * custom (owner 2026-11-19, VIP perks): the two VIP icon buttons left of the penya sack. Sort sends at once; Penya ->
   * Perin asks first in place, with the Perins the penya buys and the penya they take (100,000,000 each), or says a Perin
   * takes 100,000,000 penya. The server checks the penya and the bag room again.
   * custom (owner 2026-12-08, "Non vip 5 uses of each button per day / Vip 1 - 10 / Vip 2 - 20 / Vip 3 and 4 unlimited"): the
   * tooltips name the uses a day of the player's VIP level (`vipBagDailyUses`), and only theirs (owner 2026-12-08, "Do not
   * include the amounts or limits for other vips. Just specify the limit for the current status of user"), e.g. "(5 uses a
   * day)", "(10 uses a day, VIP 1)", "(no daily limit, VIP 3)"; the World counts each button's uses per account and refuses
   * past them in a box of its own (TEXT_DIAG), so the client counts nothing and adds no line.
   * custom (owner 2026-12-09, "instead of saying "5 uses a day" just saying "Uses left: 5""): the tooltips name the uses left
   * today as the World counts them (vipBagUses.ts), "(Uses left: 3)", "(Uses left: unlimited)", and no count until the
   * World has said; `syncVipLabels` keeps them up after each press.
   */
  private vipTools(own: OwnState): HTMLElement {
    const tools = this.doc.createElement('div'); tools.className = 'inventory-vip-tools';
    const tool = (name: VipBagButton, label: string, icon: string, press: () => void): HTMLButtonElement => {
      const button = this.doc.createElement('button');
      button.type = 'button'; button.className = 'inventory-vip-tool'; button.dataset.vipTool = name;
      button.dataset.vipName = label; this.vipButtons[name] = button;
      label = vipToolLabel(label, this.actions.vip?.usesLeft?.(name));
      button.setAttribute('aria-label', label); button.title = label;
      const image = this.doc.createElement('img'); image.src = icon; image.alt = ''; image.draggable = false;
      button.append(image);
      button.addEventListener('click', (event) => { event.stopPropagation(); press(); });
      return button;
    };
    const ask = (text: string, yes?: () => void): void => {
      tools.querySelector('.inventory-vip-ask')?.remove();
      const box = this.doc.createElement('div'); box.className = 'inventory-vip-ask'; box.setAttribute('role', 'alertdialog');
      const line = this.doc.createElement('span'); line.textContent = text; box.append(line);
      const answer = (name: 'yes' | 'no', label: string, then?: () => void): void => {
        const button = this.doc.createElement('button'); button.type = 'button'; button.dataset.vipAnswer = name; button.textContent = label;
        button.addEventListener('click', (event) => { event.stopPropagation(); box.remove(); then?.(); });
        box.append(button);
      };
      if (yes !== undefined) answer('yes', 'Yes', yes);
      answer('no', yes === undefined ? 'OK' : 'Cancel');
      tools.append(box);
    };
    tools.append(
      tool('sort', 'Sort the bag', vipSortIcon, () => this.actions.vip?.sort()),
      tool('perin', 'Turn penya into Perins', vipPerinIcon, () => {
        const count = Math.floor(own.gold / PERIN_PENYA);
        if (count < 1) { ask(`A Perin takes ${PERIN_PENYA.toLocaleString('en-US')} penya.`); return; }
        const plural = count === 1 ? 'Perin' : 'Perins';
        ask(`Turn ${(count * PERIN_PENYA).toLocaleString('en-US')} penya into ${count} ${plural}?`, () => this.actions.vip?.perin());
      }),
    );
    return tools;
  }

  /** custom (owner 2026-12-09): the VIP buttons' "Uses left: N" as the World last said, without drawing the bag again. */
  private syncVipLabels(): void {
    for (const name of ['sort', 'perin'] as const) {
      const button = this.vipButtons[name];
      if (button === undefined) continue;
      const label = vipToolLabel(button.dataset.vipName ?? '', this.actions.vip?.usesLeft?.(name));
      if (button.title !== label) { button.title = label; button.setAttribute('aria-label', label); }
    }
  }

  /**
   * 2026-11-09 (pets R2): `Render2( ..., D3DCOLOR_ARGB( nalpha, 255, 100, 100 ) )`, the icon times (1, 100/255, 100/255):
   * a red over the icon, multiplied, cut to the icon's shape (its own alpha as the mask), as the gauges are drawn.
   */
  private expiredTint(iconKey: string): HTMLElement {
    const tint = this.doc.createElement('i');
    tint.className = 'inventory-expired';
    const url = `url(${JSON.stringify(this.art.url(iconKey))})`;
    tint.style.setProperty('-webkit-mask-image', url);
    tint.style.setProperty('mask-image', url);
    return tint;
  }

  private hoverItem(cell: HTMLElement, id: number | undefined): void {
    cell.addEventListener('mouseenter', () => {
      if (this.mobile || id === undefined || this.dragged) return;
      this.hoverAnchor = cell; this.selected = id; this.actionsOpen = true; this.drawDetails();
    });
    cell.addEventListener('mouseleave', () => {
      if (this.mobile || this.hoverAnchor !== cell) return;
      this.hoverAnchor = null; this.actionsOpen = false; this.drawDetails();
    });
  }

  /**
   * 2026-11-05: each bag cell's cool-down sweep (`RenderRadar` in the item list, `WndItemCtrl.cpp:540-550`): `done` gives
   * the share gone for an item's object, or null. One call a frame while the bag is open.
   */
  drawCooldowns(done: (objectId: number) => number | null): void {
    const own = this.own;
    if (!own || !this.frame.isOpen) return;
    for (const cell of this.frame.element.querySelectorAll<HTMLElement>('[data-bag-slot]')) {
      const id = own.inventorySlots[Number(cell.dataset.bagSlot)];
      drawCooldown(cell, id === undefined || !own.inventory?.has(id) ? null : done(id));
    }
    // 2026-11-15: once a second, the open tooltip made again when a line of it changed (its cool-down, its time left)
    const second = Math.floor(own.clock());
    if (second !== this.detailsSecond) { this.detailsSecond = second; this.tickDetails(own); }
  }

  /** 2026-11-15: the open tooltip and its comparison tooltips made again when their text is not what it was. */
  private tickDetails(own: OwnState): void {
    const shown = this.detailsItem;
    const item = shown === undefined ? undefined : own.inventory?.get(shown.objectId);
    const text = this.frame.body.querySelector('.inventory-details .hud-item-tooltip-text');
    if (item === undefined || text === null) return;
    const textOf = (boxes: Iterable<Element>): string => [...boxes].map((box) => box.querySelector('.hud-item-tooltip-text')?.textContent ?? '').join('|');
    const now = [text.textContent ?? '', textOf(this.frame.body.querySelectorAll('.inventory-compare'))];
    const fresh = [textOf([this.tooltipOf(own, item)]), textOf(this.comparisonOf(own, item))];
    if (fresh[0] !== now[0] || fresh[1] !== now[1]) this.refreshDetails(own, true);
  }

  /**
   * 2026-11-05: the upgrade mode on the bag (the hammer cursor, CUR_HAMMER) and the waiting target's cell (its
   * `Icon_ImgIncAni` frames, here a CSS pulse). One call a frame while the bag is open.
   */
  drawUpgrade(): void {
    const own = this.own, upgrade = this.actions.upgrade;
    if (!own || !this.frame.isOpen) return;
    this.frame.element.toggleAttribute('data-upgrading', (this.actions.hammer?.() ?? upgrade?.active()) === true);
    const waiting = upgrade?.waitingTarget() ?? null;
    for (const cell of this.frame.element.querySelectorAll<HTMLElement>('[data-bag-slot]')) {
      cell.toggleAttribute('data-upgrade-wait', waiting !== null && own.inventorySlots[Number(cell.dataset.bagSlot)] === waiting);
    }
  }

  private itemAt(part: number) {
    const item = this.own?.inventory?.get(this.own.equipmentObjectIds[part]!);
    return item && fitsEquipmentSlot(this.data.itemProps.get(item.itemId), part) ? item : undefined;
  }

  /** Selecting an item preserves the clicked cell, so the browser can dispatch its subsequent double click. */
  private drawDetails(): void {
    const own = this.own;
    if (!own) return;
    for (const cell of this.frame.element.querySelectorAll<HTMLElement>('[data-bag-slot]')) {
      cell.classList.toggle('is-selected', own.inventorySlots[Number(cell.dataset.bagSlot)] === this.selected);
    }
    this.removeDetails();
    this.detailsItem = undefined;
    const item = this.selected === null ? undefined : own.inventory?.get(this.selected);
    if (!item || !this.actionsOpen || (this.shopSelect && this.mobile)) return;
    const prop = this.data.itemProps.get(item.itemId);
    const details = this.tooltipOf(own, item);
    this.detailsItem = item;
    const close = this.doc.createElement('button'); close.type = 'button'; close.className = 'inventory-details-close';
    close.textContent = '×'; close.setAttribute('aria-label', 'Close item details');
    close.addEventListener('click', () => { this.actionsOpen = false; this.drawDetails(); }); details.append(close);
    // custom (owner 2026-12-18, Lock Item): Lock / Unlock under the item's card, for a bag item (not a worn one, not one a window holds)
    const lockable = this.actions.lock !== undefined && !own.equipmentObjectIds.includes(item.objectId) && this.actions.held?.(item.objectId) !== true;
    const lockButton = (el: HTMLButtonElement): void => {
      const now = isItemLocked(item);
      el.type = 'button'; el.dataset.itemAction = now ? 'unlock-item' : 'lock-item'; el.textContent = now ? 'Unlock' : 'Lock';
      el.addEventListener('click', () => { el.blur(); this.actions.lock?.(item.objectId, !now); });
    };
    if (this.mobile) {
      // 2026-12-03 (owner: "Inventory tool tip cannot close and going over the screen"): the buttons in a row of their own
      // at the card's foot, under its text, which scrolls when the card would be taller than the bag (the CSS)
      const actions = this.doc.createElement('div'); actions.className = 'inventory-details-actions';
      // 2026-11-10 (owner): a tap on Use, Equip, Unequip or Drop closes the tooltip it is on; a tap on the item opens it again
      const button = (action: string, label: string, run: () => void) => {
        const el = this.doc.createElement('button'); el.type = 'button'; el.dataset.itemAction = action; el.textContent = label;
        el.disabled = own.hp <= 0;
        el.addEventListener('click', () => { el.blur(); this.actionsOpen = false; this.drawDetails(); run(); });
        actions.append(el);
      };
      details.append(actions);
      // 2026-11-15 (owner, "the trade window should not add an item on a tap: the item's tooltip still, and only a button
      // that adds it to the trade"): while a trade is open the card has that one button (a held item none).
      // 2026-12-02 (owner, phone-items): and To Bank, To Extra Bag while those are open (one each), before the item's own
      // buttons; a held item has none, as it is not dragged
      const card = this.trade?.active() === true && this.trade.card?.() === true ? this.trade : null;
      if (card !== null && this.actions.held?.(item.objectId) !== true) {
        for (const move of card.moves?.(item.objectId) ?? []) button(move.action, move.label, () => move.run());
      }
      if (card?.alone?.() === true) {
        // the trade's card: its button alone
      } else if (own.equipmentObjectIds.some((id, part) => id === item.objectId && this.itemAt(part))) {
        button('unequip', 'Unequip', () => (isRideProp(prop) ? this.actions.land?.(item.objectId) : this.actions.equip(item.objectId)));
      } else {
        if (prop && prop.part >= 0 && prop.part < 31 && prop.part !== 13) button('equip', 'Equip', () => this.actions.equip(item.objectId));
        // Piece 7 M3: and the travel items; 2026-11-05: and the upgrade materials, which start the upgrade mode
        if (prop && (usableFromBag(prop) || upgradeKindOf(prop) !== null)) button('use', 'Use', () => this.actions.use(item.objectId));
        // 2026-11-12: the desktop's drag onto an item slot, for a finger: picked here, placed by the next slot tapped (of
        // the bar, or a quick slot by Attack, which the bag covers: it closes first, the pick kept)
        const pick = this.actions.pickShortcut?.bind(this.actions);
        if (pick) button('taskbar', 'Task bar', () => { this.frame.close(); pick(item.objectId, this.frame.element); });
        // 2026-11-24 (vip-bag-slots): the phone has no drag in the bag: an item in a locked place moves to the first free
        // usable one (the move the server allows), when there is one
        const place = own.inventorySlots.indexOf(item.objectId), free = own.firstFreeUsablePlace();
        if (own.isLockedPlace(place) && free >= 0) button('unlock', 'Move out', () => this.actions.move(place, free));
        if (lockable) { const el = this.doc.createElement('button'); lockButton(el); el.disabled = own.hp <= 0; actions.append(el); }
        button('drop', 'Drop', () => this.requestDrop(item.objectId));
      }
    } else if (lockable) {
      // a PC's card goes when the pointer leaves the cell, so no button on it: the right click does it, and the card says so
      const hint = this.doc.createElement('p'); hint.className = 'inventory-lock-hint';
      hint.textContent = isItemLocked(item) ? 'Right-click to unlock' : 'Right-click to lock';
      details.append(hint);
    }
    this.showDetails(own, item, details);
  }

  /** 2026-11-15: the open tooltip and its comparison tooltips gone (the phone's row with them). */
  private removeDetails(): void {
    const body = this.frame.body;
    for (const el of body.querySelectorAll('.inventory-compare-row, .inventory-compare, .inventory-details')) el.remove();
  }

  /**
   * The tooltip on the page where Neuz puts it. 2026-11-15: with a bag item's comparison tooltips
   * (`PutToolTipItemAndSubToolTip`, WndManager.cpp:6413-6497): the worn items it would replace, right of it on the
   * desktop, beside it in one row on the phone. A worn item's tooltip has none (`CWndInventory`'s single tooltip).
   */
  private showDetails(own: OwnState, item: InventoryItem, details: HTMLElement): void {
    const subs = this.comparisonOf(own, item);
    if (this.mobile) for (const box of [details, ...subs]) markInText(box);
    if (this.mobile && subs.length > 0) {
      const row = this.doc.createElement('div');
      row.className = 'inventory-compare-row';
      row.append(details, ...subs);
      this.frame.body.append(row);
      placePhoneCard(row, this.frame.element, this.doc);
      return;
    }
    this.frame.body.append(details, ...subs);
    // 2026-12-07: the phone's card whole, over every window (placePhoneCard)
    if (this.mobile) placePhoneCard(details, this.frame.element, this.doc);
    if (!this.mobile && this.hoverAnchor) {
      if (subs.length > 0) positionItemComparison(details, subs, this.hoverAnchor, this.doc);
      else positionItemDetails(details, this.hoverAnchor, this.doc);
    }
  }

  /** The tooltip as APP_INVENTORY asks for it: the selling price while a shop is open, the set +N on a worn piece. */
  private tooltipOf(own: OwnState, item: InventoryItem): HTMLElement {
    return createItemDetails(this.doc, this.art, this.data, item, this.data.itemProps.get(item.itemId), this.contextOf(own, item));
  }

  private contextOf(own: OwnState, item: InventoryItem) {
    return ownTooltipContext(own, item, 'inventory', this.shopSelect !== undefined, this.actions.hasBuff?.bind(this.actions));
  }

  /** 2026-11-15: the comparison tooltips of a bag item; none for a worn one. */
  private comparisonOf(own: OwnState, item: InventoryItem): HTMLElement[] {
    const prop = this.data.itemProps.get(item.itemId);
    const worn = prop === undefined || own.equipmentObjectIds.includes(item.objectId) ? [] : comparisonItems(prop, (part) => this.itemAt(part));
    return createComparison(this.doc, this.art, this.data, worn, (each) => this.contextOf(own, each));
  }

  /**
   * 2026-11-09 (pets review): the open tooltip's text and frame made again when its item was (a pet's numbers), in place:
   * the close and Use/Equip buttons stay on the page, so a press on them is not lost.
   */
  private refreshDetails(own: OwnState, force = false): void {
    const shown = this.detailsItem;
    const details = this.frame.body.querySelector<HTMLElement>('.inventory-details');
    if (shown === undefined || details === null) return;
    const item = own.inventory?.get(shown.objectId);
    if (item === shown && !force) return;
    if (item === undefined || item.itemId !== shown.itemId) { this.drawDetails(); return; }
    const fresh = this.tooltipOf(own, item);
    // 2026-11-15: a phone tooltip that scrolls keeps its place (2026-12-03: its text scrolls, the buttons stay)
    const mainScroll = textOf(details)?.scrollTop ?? 0;
    for (const child of [...details.children]) if (child.tagName !== 'BUTTON' && !child.classList.contains('inventory-details-actions')) child.remove();
    details.prepend(...fresh.children);
    if (this.mobile) markInText(details);
    const text = textOf(details);
    if (text) text.scrollTop = mainScroll;
    this.detailsItem = item;
    // 2026-11-15: the comparison tooltips made again beside it; the main one stays where it is (a press on its buttons)
    const old = [...this.frame.body.querySelectorAll<HTMLElement>('.inventory-compare')];
    const scrolls = old.map((el) => textOf(el)?.scrollTop ?? 0);
    for (const el of old) el.remove();
    const subs = this.comparisonOf(own, item);
    if (this.mobile) for (const sub of subs) markInText(sub);
    const keepScroll = (): void => subs.forEach((el, i) => { const sub = textOf(el); if (sub) sub.scrollTop = scrolls[i] ?? 0; });
    let row = details.parentElement?.classList.contains('inventory-compare-row') === true ? details.parentElement : null;
    if (row === null && this.mobile && subs.length > 0) {
      row = this.doc.createElement('div');
      row.className = 'inventory-compare-row';
      // 2026-12-07: the card leaves the top layer for the row, which takes its place there (a moved popover is hidden)
      leaveTop(details);
      details.replaceWith(row);
      row.append(details);
    }
    if (row !== null) {
      row.append(...subs);
      placePhoneCard(row, this.frame.element, this.doc);
      keepScroll();
      return;
    }
    this.frame.body.append(...subs);
    if (this.mobile) placePhoneCard(details, this.frame.element, this.doc);
    if (!this.mobile && this.hoverAnchor) {
      if (subs.length > 0) positionItemComparison(details, subs, this.hoverAnchor, this.doc);
      else positionItemDetails(details, this.hoverAnchor, this.doc);
    }
  }

  /**
   * 2026-11-20 (mouse-drag-ui): a bag item put on the ground, by a drag onto the world or the phone card's Drop:
   * `CWndWorld::OnDropIcon`'s checks (WndWorld.cpp:7776-7808, :7860-7926), then Neuz's own box (dropWindows.ts): a quest
   * item's warning, one item's Yes/No, or a stack's count box filled with the whole stack. The send is `actions.drop`.
   */
  private requestDrop(id: number): void {
    const own = this.own, item = own?.inventory?.get(id);
    if (!own || !item || own.equipmentObjectIds.includes(id) || own.hp <= 0) return;
    this.actionsOpen = false; this.drawDetails();
    if (isItemLocked(item)) { this.actions.notice?.(LOCKED_ITEM_TEXT); return; } // custom (owner 2026-12-18, Lock Item)
    const limit = this.actions.dropLimit?.() ?? null;
    if (limit !== null) { this.actions.say?.(limit); return; }
    const start = dropStart(item, this.data.itemProps.get(item.itemId), this.actions.held?.(id) === true);
    if (start.kind === 'say') { this.actions.say?.(start.tid); return; }
    const layer = this.frame.element.parentElement;
    if (start.kind === 'none' || layer === null) return;
    const now = (): InventoryItem | undefined => {
      const current = this.own?.inventory?.get(id);
      return current?.itemId === item.itemId && this.own?.equipmentObjectIds.includes(id) !== true ? current : undefined;
    };
    this.dropWindows.start(start.kind, {
      item: now,
      inUse: () => this.actions.held?.(id) === true,
      send: (count) => {
        const current = now();
        if (current !== undefined && (this.own?.hp ?? 0) > 0) this.actions.drop(id, Math.min(count, current.count));
      },
      // the catalog keeps Neuz's "\n" as two letters: a line break
      questText: () => (this.data.texts.get('TID_GAME_QUEITMWARNING')?.text
        || 'The quest will not progress without this item. Continue discarding item?').replace(/\\n/g, '\n'),
    }, layer);
  }

  /** 2026-11-20: whether a drag event is over the 3D world (the ground), not a window. */
  private overWorld(event: DragEvent): boolean {
    return (event.target as Element | null)?.matches?.('.world-view canvas') === true;
  }

  /**
   * 2026-12-03 (desktop-drag-fix): a bag item is taken only where `onDrop` does something with it (a bag place, a worn part
   * it fits, an item slot of the task bar, the ground), the other windows taking it on their own; anywhere else is no place
   * for it, and the cursor says so (CUR_NO, pointerDrag.ts) where it said nothing.
   */
  private readonly onDragOver = (event: DragEvent): void => {
    if (this.dragged ? this.takesBagItem(event, this.dragged.itemId)
      : this.foreignType(event) !== null || (this.penyaDragged && this.overWorld(event))) event.preventDefault();
  };

  private takesBagItem(event: DragEvent, itemId: number): boolean {
    const target = event.target as Element | null;
    const inBag = (selector: string): HTMLElement | null => {
      const element = target?.closest?.<HTMLElement>(selector) ?? null;
      return element !== null && this.frame.element.contains(element) ? element : null;
    };
    if (inBag('[data-bag-slot]') !== null) return true;
    const part = inBag('[data-equipment-part]');
    if (part !== null) return fitsEquipmentSlot(this.data.itemProps.get(itemId), Number(part.dataset.equipmentPart));
    return target?.closest?.('.hud-slot[data-row="item"]') != null || this.overWorld(event);
  }

  /** 2026-11-10 (bank-mail): the foreign drag type over the open bag, or null. */
  private foreignType(event: DragEvent): string | null {
    const types = this.foreignDrop?.types() ?? [];
    const target = event.target as Node | null;
    if (types.length === 0 || !this.frame.isOpen) return null;
    // over the bag, or over a modal's backdrop where the bag lies under it (the post's read window is modal)
    const r = this.frame.element.getBoundingClientRect();
    const over = (target !== null && this.frame.element.contains(target))
      || (event.clientX >= r.left && event.clientX < r.right && event.clientY >= r.top && event.clientY < r.bottom);
    if (!over) return null;
    return types.find((type) => event.dataTransfer?.types.includes(type) === true) ?? null;
  }

  private readonly onDrop = (event: DragEvent): void => {
    const drag = this.dragged; this.dragged = null;
    if (!drag) {
      // 2026-11-20 (mouse-drag-ui): the penya sack on the ground: the windows' refusal first, then TID_GAME_CANNOT_DROPMONEY
      // (WndWorld.cpp:7776-7808, :7837-7843)
      if (this.penyaDragged && this.overWorld(event)) {
        event.preventDefault();
        this.penyaDragged = false;
        this.actions.say?.(this.actions.dropLimit?.() ?? 'TID_GAME_CANNOT_DROPMONEY');
        return;
      }
      const type = this.foreignType(event);
      if (type !== null && event.dataTransfer !== null) {
        event.preventDefault();
        this.foreignDrop!.drop(type, event.dataTransfer.getData(type));
      }
      return;
    }
    event.preventDefault();
    const current = this.own?.inventory?.get(drag.id);
    const source = this.own?.inventorySlots.indexOf(drag.id) ?? -1;
    if (current?.itemId !== drag.itemId || source < 0 || source >= BAG_PLACES || this.own!.equipmentObjectIds.includes(drag.id)) return;
    const target = event.target as Element | null;
    const slot = target?.closest?.<HTMLElement>('[data-bag-slot]');
    if (slot && this.frame.element.contains(slot)) {
      const destination = Number(slot.dataset.bagSlot);
      // 2026-11-24 (vip-bag-slots): the server takes nothing into a locked place; said here, not sent
      if (destination !== source && !this.own!.canMoveInBag(source, destination)) { this.actions.notice?.(LOCKED_PLACE_TEXT); return; }
      this.actions.move(source, destination);
      return;
    }
    const equipment = target?.closest?.<HTMLElement>('[data-equipment-part]');
    if (equipment && this.frame.element.contains(equipment)) {
      const item = this.own?.inventory?.get(drag.id);
      const prop = item && this.data.itemProps.get(item.itemId), part = Number(equipment.dataset.equipmentPart);
      if (fitsEquipmentSlot(prop, part)) {
        if (isWeaponFashion(prop)) this.actions.equip(drag.id, false, part); else this.actions.equip(drag.id);
      }
      return;
    }
    const shortcut = target?.closest?.<HTMLElement>('.hud-slot[data-row="item"]');
    if (shortcut) { this.actions.shortcut(drag.id, Number(shortcut.dataset.slot)); return; }
    if (this.overWorld(event)) this.requestDrop(drag.id);
  };

  private readonly onPointerDownOutside = (event: Event): void => {
    if (!this.mobile || !this.actionsOpen || this.detailsItem === undefined) return;
    const target = event.target as Element | null;
    const inBag = target !== null && this.frame.element.contains(target);
    if (inBag && target.closest('.inventory-details, .inventory-compare-row, .inventory-compare, [data-bag-slot], [data-equipment-part]')) return;
    this.actionsOpen = false;
    this.drawDetails();
  };

  dispose(): void {
    this.doc.removeEventListener('dragover', this.onDragOver); this.doc.removeEventListener('drop', this.onDrop);
    this.doc.removeEventListener('pointerdown', this.onPointerDownOutside, true);
    this.dropWindows.dispose();
    this.frame.close(); this.frame.element.remove();
  }
}

/** 2026-12-03: a tooltip's text, the part of it that scrolls on a phone. */
function textOf(box: Element): HTMLElement | null {
  return box.querySelector<HTMLElement>(':scope > .hud-item-tooltip-text');
}

/** 2026-12-03: on a phone an Ultimate's mark is put in the text, so it scrolls with the name it stands on (the CSS). */
function markInText(box: Element): void {
  const mark = box.querySelector(':scope > .hud-item-tooltip-ultimate'), text = textOf(box);
  if (mark !== null && text !== null) text.prepend(mark);
}
