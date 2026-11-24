import { BAG_PLACES, vipShopPrice } from '@flyffweb/protocol';
import { createItemDetails, ownTooltipContext, ownVipLevel, positionItemDetails } from './itemDetails';
import { COUNT_KEYS, CountPad, isPhone, numpad, textButton } from './numpad';
import type { WebItemProp, WebNpc } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { GameData } from '../gameData';
import type { OwnState } from '../OwnState';
import { themeUrl } from './art';
import { II_CHP_RED, chipCost, chipsFreeSlot, chipsHeld, isChipVendor } from './chipShop';
import type { UiArt } from './art';
import { WindowFrame } from './frame';
import { TAB_TILE, chosenTabTiles, tabStripTiles } from './tiles';
import { ShopConfirmWindows, buyMost } from './shopConfirmWindows';
import { setIconDrag } from './dragIcon';

/** 2026-11-20 (mouse-drag-ui): the drag type of a shop's stock item (its object id), which the bag takes (`dropOnBag`). */
export const SHOP_DRAG = 'application/x-flyff-shop';
/** The drag type of a bag item (inventoryWindow.ts), which the shop takes to sell. */
const BAG_DRAG = 'application/x-flyff-inventory';
/** `IK3_QUEST` (Resource/defineItemkind.h:118). */
const IK3_QUEST = 43;

/** The shop's four stock tabs (`CWndShop`, MAX_VENDOR_INVENTORY_TAB). */
const SHOP_TABS = 4;

interface ShopActions {
  open(id: number): void; close(): void;
  buy(tab: number, id: number, count: number, itemId: number): void;
  /** 2026-11-15: a chip vendor's buy (SendBuyChipItem); without it a chip vendor sells nothing. */
  buyChip?(tab: number, id: number, count: number, itemId: number): void;
  sell(id: number, count: number): void;
  /** 2026-11-15: `g_WndMng.OpenMessageBox( text )`, an OK box; the shop's status line without it. */
  alert?(text: string): void;
  /** 2026-11-20 (mouse-drag-ui): a line in the system messages (`PutString( prj.GetText( tid ) )`). */
  say?(tid: string): void;
  /** 2026-11-20 (mouse-drag-ui): a bag item a window holds (`IsUsingItem`): its sell box goes. */
  held?(id: number): boolean;
}
type Selection = { kind: 'buy' | 'sell'; tab: number; id: number; itemId: number };

export class ShopWindow {
  readonly frame: WindowFrame;
  onOpen?: () => void;
  onClosed?: () => void;
  private id: number | null = null;
  private name = '';
  private metadata: WebNpc | undefined;
  private tabs: InventoryItem[][] | null = null;
  private tab = 0;
  private selection: Selection | null = null;
  private revision = -1;
  private gold = -1;
  private pending: number | null = null;
  private readonly quantity: HTMLInputElement;
  private readonly status: HTMLElement;
  private hoverDetails: HTMLElement | undefined;
  /**
   * 2026-11-13 (owner: "buying in the shop is hard without the item tooltip, and the amount is hard to enter"): on a phone,
   * which has no hover, a tap on an item shows the desktop's tooltip by it (the item's, with its price) until the next
   * tap; the amount is − / + and a tap on it opens the game's number pad (Min, Max, Clear) in place of the phone keyboard.
   */
  private pad: CountPad | null = null;
  /** 2026-11-20 (mouse-drag-ui): the drags' V15 boxes (shopConfirmWindows.ts), desktop only. */
  private readonly confirms: ShopConfirmWindows;
  constructor(private readonly art: UiArt, private readonly data: GameData, private readonly own: () => OwnState | undefined,
    private readonly valid: (id: number) => boolean, private readonly actions: ShopActions, private readonly doc: Document = document) {
    this.frame = new WindowFrame('Shop', art, { width: 264, height: 400, mobileScale: 1 }, doc); this.frame.element.classList.add('hud-shop');
    this.frame.element.style.setProperty('--classic-shop-art', themeUrl(art, 'WndInventory3D.tga'));
    this.quantity = doc.createElement('input'); this.quantity.type = 'number'; this.quantity.name = 'quantity';
    this.quantity.setAttribute('aria-label', 'Shop quantity'); this.quantity.min = '1'; this.quantity.max = '32767'; this.quantity.value = '1';
    const editPieces = [0, 2, 6, 8, 1, 7, 3, 5, 4].map(index => themeUrl(art, 'WndEditTile' + String(index).padStart(2, '0') + '.tga'));
    this.quantity.style.backgroundImage = editPieces.join(','); this.quantity.classList.add('classic-shop-edit');
    this.status = doc.createElement('p'); this.status.setAttribute('role', 'status'); this.status.className = 'shop-feedback'; this.status.hidden = true;
    this.frame.onClose = () => { this.hideDetails(); this.confirms.close(); if (this.id !== null) this.actions.close(); this.id = null; this.tabs = null; this.selection = null; this.pending = null; this.pad = null; this.onClosed?.(); };
    this.confirms = new ShopConfirmWindows(art, doc);
    // 2026-11-20 (mouse-drag-ui): a bag item dropped on the shop sells it (CWndShop::OnChildNotify's WIN_ITEMDROP)
    this.frame.element.addEventListener('dragover', (event) => {
      if (event.dataTransfer?.types.includes(BAG_DRAG) === true) event.preventDefault();
    });
    this.frame.element.addEventListener('drop', (event) => {
      const data = event.dataTransfer?.getData(BAG_DRAG);
      if (!data) return;
      event.preventDefault();
      this.dropSell(Number(data));
    });
  }
  open(id: number, name: string, metadata?: WebNpc): void {
    if (!this.valid(id)) return;
    this.frame.close(); this.metadata = metadata; this.id = id; this.name = name; this.tabs = null; this.tab = 0; this.selection = null;
    this.pending = null; this.revision = -1; this.gold = -1; this.setStatus('');
    this.frame.open({ x: 240, y: 70 }); this.update(); this.onOpen?.(); this.actions.open(id);
  }
  receive(id: number, tabs: InventoryItem[][]): void {
    if (id !== this.id || !this.check()) return;
    this.tabs = tabs; this.selection = null; this.pending = null; this.pad = null; this.setStatus('');
    this.draw();
  }
  feedback(text: string): void { if (this.frame.isOpen) { this.pending = null; this.setStatus(text); } }
  /** 2026-11-15: the vendor sells for Red Chips (`m_nVenderType == 1`, Waforu). */
  private get chipShop(): boolean { return isChipVendor(this.metadata); }
  /**
   * The price box's number (`CWndShop::OnDraw`, WndShop.cpp:704-766): a stock item's `GetCost()`, a chip vendor's
   * `GetChipCost()` (:722-736, 2026-11-15); a bag item's sale price, `GetCost() / 4` at least 1, at every vendor.
   * 2026-11-19 (VIP perks): a VIP's stock price is the World server's VIP price (`vipShopPrice`).
   */
  private priceOf(selection: Selection | null): number {
    if (selection === null) return 0;
    const prop = this.data.itemProps.get(selection.itemId);
    if (selection.kind === 'buy' && this.chipShop) return Math.max(0, chipCost(prop));
    const cost = prop?.cost;
    if (cost === undefined) return 0;
    const sellBack = Math.max(1, Math.floor(cost / 4));
    return selection.kind === 'buy' ? vipShopPrice(cost, sellBack, selection.itemId, ownVipLevel()) : sellBack;
  }
  private check(): boolean {
    if (this.id === null || !this.frame.isOpen) return false;
    if (!this.valid(this.id)) { this.frame.close(); return false; }
    return true;
  }
  update(): void {
    this.confirms.check();
    if (!this.check()) return;
    const own = this.own(); if (!own) return;
    const changed = own.inventoryRevision !== this.revision || own.gold !== this.gold;
    if (this.pending !== null && changed) this.feedback('');
    if (this.pending !== null && performance.now() - this.pending > 5000) this.feedback('Request not confirmed. Check your inventory before trying again.');
    if (changed) { this.revision = own.inventoryRevision; this.gold = own.gold; this.draw(); }
  }
  private bag(): InventoryItem[] {
    const own = this.own(); if (!own?.inventory) return [];
    return own.inventorySlots.slice(0, BAG_PLACES).flatMap((id) => {
      const item = own.inventory!.get(id);
      return item && !own.equipmentObjectIds.includes(id) ? [item] : [];
    });
  }
  selectSell(id: number): void {
    const item = this.bag().find(item => item.objectId === id);
    if (!this.check()) return;
    this.selection = null;
    if (!item) { this.feedback('Choose an unequipped bag item to sell.'); return; }
    this.select(item, 'sell');
  }
  private select(item: InventoryItem, kind: 'buy' | 'sell'): void {
    this.selection = { kind, tab: this.tab, id: item.objectId, itemId: item.itemId }; this.quantity.value = '1';
    for (const cell of this.frame.body.querySelectorAll<HTMLElement>('[data-stock-id]')) cell.classList.toggle('is-selected', kind === 'buy' && Number(cell.dataset.stockId) === item.objectId);
    const displayPrice = this.frame.body.querySelector('output');
    if (displayPrice) displayPrice.textContent = String(this.priceOf(this.selection));
    this.setStatus('');
    // 2026-11-13: a new item's amount starts again, so a number pad open for the last one goes
    if (this.pad !== null) { this.pad = null; this.draw(); }
    else this.drawCount();
  }

  /** The phone's count button shows the amount (its pad aside). */
  private drawCount(): void {
    const count = this.frame.body.querySelector<HTMLElement>('[data-shop-amount="count"]');
    if (count !== null) count.textContent = this.quantity.value;
  }

  /** The most of the chosen item one request takes (`transact`'s rule): a buy's stack, a sale's count. */
  private mostCount(): number {
    const selection = this.selection;
    if (selection === null) return 1;
    const item = selection.kind === 'buy'
      ? this.tabs?.[selection.tab]?.find((entry) => entry.objectId === selection.id)
      : this.bag().find((entry) => entry.objectId === selection.id);
    const prop = item && this.data.itemProps.get(item.itemId);
    if (!item || !prop) return 1;
    return Math.max(1, Math.min(32767, item.count, selection.kind === 'buy' ? Math.max(1, prop.packMax) : item.count));
  }

  /** The phone's − and +: one less or more, from 1 to the most. */
  private stepCount(step: number): void {
    const next = Math.min(this.mostCount(), Math.max(1, (Number(this.quantity.value) || 0) + step));
    this.quantity.value = String(next);
    this.pad = null;
    this.draw();
  }
  private setStatus(text: string): void { this.status.textContent = text; this.status.hidden = !text; }
  private hideDetails(): void {
    this.hoverDetails?.remove(); this.hoverDetails = undefined;
    this.doc.removeEventListener('pointerdown', this.onPressAfterTip, true);
  }
  /** 2026-11-13: the phone's tooltip, shown by a tap, goes at the next press anywhere (the next item's tap shows its own). */
  private readonly onPressAfterTip = (): void => { this.hideDetails(); };
  /** The item's tooltip by `anchor`: under the mouse on a desktop; on a phone, from a tap (`tapped`). */
  private showDetails(item: InventoryItem, anchor: HTMLElement, tapped = false): void {
    if (!this.frame.isOpen || (!tapped && this.doc.defaultView?.matchMedia?.('(pointer: coarse)').matches)) return;
    this.hideDetails();
    // the tooltip as APP_SHOP_ asks for it: with the buy price
    // 2026-11-15: a chip vendor's price in Red Chips (PutItemGold, WndManager.cpp:5691-5692, :5724-5728)
    const context = { ...ownTooltipContext(this.own(), item, 'shop'), ...(this.chipShop ? { chipVendor: true } : {}) };
    const details = createItemDetails(this.doc, this.art, this.data, item, this.data.itemProps.get(item.itemId), context);
    details.classList.add('shop-item-details');
    (this.frame.element.parentElement ?? this.doc.body).append(details);
    positionItemDetails(details, anchor, this.doc); this.hoverDetails = details;
    if (tapped) this.doc.addEventListener('pointerdown', this.onPressAfterTip, true);
  }
  private draw(): void {
    this.hideDetails();
    const body = this.frame.body; body.replaceChildren();
    const heading = this.doc.createElement('div'); heading.className = 'shop-heading'; heading.textContent = 'Item List';
    heading.title = this.name;
    const tabs = this.doc.createElement('div'); tabs.className = 'shop-tabs';
    const strip = this.doc.createElement('div'); strip.className = 'shop-tab-strip'; strip.setAttribute('aria-hidden', 'true');
    tabs.append(strip);
    for (let i = 0; i < 4; i++) {
      const button = this.doc.createElement('button'); button.type = 'button'; button.textContent = this.metadata?.vendorTabs?.[i] ?? ''; button.setAttribute('aria-label', button.textContent || 'Stock tab ' + (i + 1));
      button.disabled = !button.textContent.trim() && (this.tabs?.[i]?.length ?? 0) === 0;
      button.ariaPressed = String(this.tab === i); button.addEventListener('click', () => { this.tab = i; this.selection = null; this.pad = null; this.draw(); }); tabs.append(button);
    }
    const list = this.doc.createElement('div'); list.className = 'shop-items shop-stock-grid'; list.setAttribute('aria-label', 'Vendor items');
    for (const item of this.tabs?.[this.tab] ?? []) {
      const prop = this.data.itemProps.get(item.itemId), button = this.doc.createElement('button'); button.type = 'button';
      button.dataset.stockId = String(item.objectId); button.dataset.silent = ''; button.disabled = !prop || item.count <= 0;
      const name = prop?.name ?? 'Unknown item'; button.setAttribute('aria-label', name + ' ×' + item.count); button.title = name + (prop?.cost === undefined ? '' : ' · Base price: ' + prop.cost + ' penya');
      if (prop?.icon) { const icon = this.doc.createElement('img'); icon.src = this.art.url(prop.icon); icon.alt = ''; button.append(icon); }
      else button.textContent = '?';
      button.removeAttribute('title');
      // 2026-11-20 (mouse-drag-ui): dragged into the bag it is bought (desktop; CWndInventory::OnChildNotify, WndField.cpp:1757-1807)
      button.draggable = !isPhone(this.doc) && !button.disabled;
      button.addEventListener('dragstart', (event) => {
        if (isPhone(this.doc) || button.disabled) { event.preventDefault(); return; }
        this.hideDetails();
        event.dataTransfer?.setData(SHOP_DRAG, String(item.objectId));
        if (event.dataTransfer) event.dataTransfer.effectAllowed = 'copy';
        setIconDrag(event, button.querySelector('img'));
      });
      button.addEventListener('mouseenter', () => this.showDetails(item, button));
      button.addEventListener('mouseleave', () => this.hideDetails());
      button.addEventListener('focus', () => this.showDetails(item, button));
      button.addEventListener('blur', () => this.hideDetails());
      // 2026-11-13: a phone's tap also shows the tooltip a desktop's hover does
      button.addEventListener('click', () => {
        this.select(item, 'buy');
        if (isPhone(this.doc)) this.showDetails(item, this.frame.body.querySelector<HTMLElement>(`[data-stock-id="${item.objectId}"]`) ?? button, true);
      });
      list.append(button);
    }
    const price = this.doc.createElement('label'); price.className = 'shop-price'; price.append('Item Price');
    const output = this.doc.createElement('output');
    output.textContent = String(this.priceOf(this.selection)); output.classList.add('classic-shop-edit'); output.style.backgroundImage = this.quantity.style.backgroundImage; output.setAttribute('aria-label', 'Base item price'); price.append(output);
    const controls = this.doc.createElement('div'); controls.className = 'shop-controls';
    const phone = isPhone(this.doc);
    // 2026-11-13: the phone's amount, − count +, the count's tap opening the number pad; the desktop's the edit field
    if (phone) controls.append(...this.phoneCount());
    else controls.append(this.quantity);
    for (const kind of ['buy', 'sell'] as const) {
      const button = this.doc.createElement('button'); button.type = 'button'; button.textContent = kind === 'buy' ? 'Buy' : 'Sell'; button.dataset.shopAction = kind;
      button.addEventListener('click', () => this.transact(kind)); controls.append(button);
    }
    // 2026-11-13: on a phone the number pad, while open, in the item list's place
    const instead = phone && this.pad !== null ? this.phonePad() : null;
    if (instead !== null) { list.hidden = true; heading.hidden = true; }
    body.append(heading, list, ...(instead === null ? [] : [instead]), tabs, price, this.status, controls);
    this.drawTabStrip(strip, tabs.clientWidth);
  }

  /**
   * The tab strip as `CWndTabCtrl` lays it (tiles.ts): one strip of 8 px tiles under the four tabs (`tabStripTiles`), the
   * chosen tab's tiles over it (`chosenTabTiles`: its slope 13 with 14 on the next tab), so the tabs join with smooth
   * edges (the owner's fix of 2026-11-05: each tab drawn alone cut the slope off). The shop is wider than Neuz's, so each
   * tab is as many whole tiles as fit (7 when nothing is measured) and the strip is stretched to the row's width.
   */
  private drawTabStrip(strip: HTMLElement, width: number): void {
    const size = width > 0 ? Math.max(4, Math.floor(width / TAB_TILE / SHOP_TABS)) : 7;
    const columns = size * SHOP_TABS;
    const span = columns * TAB_TILE;
    const percent = (px: number): string => `${Math.round((px / span) * 10000) / 100}%`;
    const tile = (index: number, left: number, tileWidth: number): HTMLElement => {
      const element = this.doc.createElement('div');
      element.dataset.tile = String(index);
      element.style.left = percent(left);
      element.style.width = percent(tileWidth);
      element.style.backgroundImage = themeUrl(this.art, `WndTabTile${String(index).padStart(2, '0')}.bmp`);
      return element;
    };
    strip.replaceChildren(
      ...tabStripTiles(columns, SHOP_TABS).map((index, i) => tile(index, i * TAB_TILE, TAB_TILE)),
      ...chosenTabTiles(columns, SHOP_TABS, this.tab).map(({ index, left, width: w }) => tile(index, left, w)),
    );
  }
  /** The phone's amount: −, the count (a tap opens the number pad), +. */
  private phoneCount(): HTMLElement[] {
    const minus = textButton(this.doc, '−', () => this.stepCount(-1), 'minus', 'shopAmount');
    minus.setAttribute('aria-label', 'One less');
    const count = textButton(this.doc, this.quantity.value, () => {
      if (this.pad !== null) { this.pad = null; this.draw(); return; }
      const pad = new CountPad(this.mostCount());
      // the count as it stands, chosen: the first key replaces it (CountPad)
      pad.value = this.quantity.value;
      this.pad = pad;
      this.draw();
    }, 'count', 'shopAmount');
    count.setAttribute('aria-label', 'Shop quantity');
    count.setAttribute('aria-expanded', String(this.pad !== null));
    const plus = textButton(this.doc, '+', () => this.stepCount(1), 'plus', 'shopAmount');
    plus.setAttribute('aria-label', 'One more');
    return [minus, count, plus];
  }

  /** The number pad over the item list: each key sets the count; OK gives the list (or the tooltip) back. */
  private phonePad(): HTMLElement {
    const sheet = this.doc.createElement('div');
    sheet.className = 'shop-phone-pad';
    const pad = numpad(this.doc, COUNT_KEYS, 4, (key) => {
      if (this.pad === null) return;
      this.pad.press(key);
      this.quantity.value = String(this.pad.count);
      this.drawCount();
    });
    const ok = textButton(this.doc, 'OK', () => { this.pad = null; this.draw(); }, 'ok', 'shopAmount');
    sheet.append(pad, ok);
    return sheet;
  }

  private transact(kind: 'buy' | 'sell'): void {
    if (!this.check()) return;
    const own = this.own(), selection = this.selection, count = Number(this.quantity.value);
    if (!own?.inventory || !selection || selection.kind !== kind) { this.feedback(`Select an item to ${kind}.`); return; }
    this.send(own, selection, count);
  }

  /** The request of `selection` x `count`, after the checks the shop makes itself (the buttons' and the drags' boxes'). */
  private send(own: OwnState, selection: Selection, count: number): void {
    const kind = selection.kind;
    if (!own.inventory) return;
    if (this.pending !== null) { this.setStatus('Waiting for the previous request.'); return; }
    const item = kind === 'buy' ? this.tabs?.[selection.tab]?.find((item) => item.objectId === selection.id) : this.bag().find((item) => item.objectId === selection.id);
    const prop = item && this.data.itemProps.get(item.itemId);
    if (!item || item.itemId !== selection.itemId || !prop) { this.feedback('This item is no longer available. Select it again.'); return; }
    const max = Math.min(32767, item.count, kind === 'buy' ? Math.max(1, prop.packMax) : item.count);
    if (!Number.isInteger(count) || count < 1 || count > max) { this.feedback(`Choose a quantity from 1 to ${max}.`); return; }
    const chips = kind === 'buy' && this.chipShop;
    if (kind === 'buy') {
      // 2026-11-15: a chip vendor's price is in Red Chips (CWndConfirmBuy::OnOK, WndShop.cpp:561-576; OnBuyChipItem's
      // own check, DPSrvr.cpp:12154-12160, says TID_GAME_LACKCHIP)
      const cost = chipCost(prop);
      if (chips && (cost < 1 || this.actions.buyChip === undefined)) { this.feedback('This item is no longer available. Select it again.'); return; }
      if (chips && count * cost > chipsHeld(own.inventory.values())) { this.alert('TID_GAME_CANNTBUY_REDCHIP'); return; }
      if (!chips && own.gold <= 0) { this.feedback('Not enough penya.'); return; }
      const pack = Math.max(1, prop.packMax), bag = this.bag();
      // 2026-11-24 (vip-bag-slots): the usable places only (the server's IsFull), and the stacks there
      const free = own.freeUsablePlaces() * pack;
      const room = bag.filter((entry) => entry.itemId === item.itemId && !own.isLockedPlace(own.inventorySlots.indexOf(entry.objectId)))
        .reduce((total, entry) => total + Math.max(0, pack - entry.count), free);
      // a chip buy also goes on when the chips paid free a slot (OnBuyChipItem, DPSrvr.cpp:12162-12188)
      const chipPack = this.data.itemProps.get(II_CHP_RED)?.packMax ?? 9999;
      if (room < count && !(chips && chipsFreeSlot(own.inventory.values(), count * cost, chipPack))) { this.feedback('Your inventory is full.'); return; }
    }
    try {
      if (chips) this.actions.buyChip!(selection.tab, item.objectId, count, item.itemId);
      else if (kind === 'buy') this.actions.buy(selection.tab, item.objectId, count, item.itemId);
      else this.actions.sell(item.objectId, count);
      this.pending = performance.now(); this.setStatus('');
    } catch (error) { this.feedback(error instanceof Error ? error.message : 'Shop request failed.'); }
  }
  /**
   * 2026-11-20 (mouse-drag-ui): a stock item dropped in the bag (`CWndInventory::OnChildNotify`, WndField.cpp:1757-1807):
   * a chip vendor's needs the chips of one, else TID_GAME_CANNT_BY_REDCHIP; a penya vendor's the penya of one, else
   * TID_DIAG_0048; then CWndConfirmBuy, whose OK makes `CWndConfirmBuy::OnOK`'s checks (WndShop.cpp:556-656) and buys.
   */
  dropOnBag(objectId: number): void {
    if (!this.check() || isPhone(this.doc)) return;
    const own = this.own(), tab = this.tab;
    const item = this.tabs?.[tab]?.find((entry) => entry.objectId === objectId);
    const prop = item && this.data.itemProps.get(item.itemId);
    if (!own?.inventory || !item || !prop) return;
    const selection: Selection = { kind: 'buy', tab, id: item.objectId, itemId: item.itemId };
    const chips = this.chipShop;
    if (chips && chipsHeld(own.inventory.values()) - Math.max(0, chipCost(prop)) < 0) { this.alert('TID_GAME_CANNT_BY_REDCHIP'); return; }
    if (!chips && own.gold - this.priceOf(selection) < 0) { this.alert('TID_DIAG_0048', 'Not enough penya.'); return; }
    const layer = this.frame.element.parentElement;
    if (layer === null) return;
    const stockNow = (): InventoryItem | undefined => this.tabs?.[tab]?.find((entry) => entry.objectId === objectId && entry.itemId === item.itemId);
    this.confirms.openBuy({
      prop,
      unit: () => (stockNow() === undefined ? 0 : this.priceOf(selection)),
      stock: () => stockNow()?.count ?? 0,
      ok: (count) => this.confirmedBuy(selection, prop, count),
    }, layer);
  }

  /** `CWndConfirmBuy::OnOK` (WndShop.cpp:556-656): each refusal its box, else the buy. */
  private confirmedBuy(selection: Selection, prop: WebItemProp, count: number): void {
    const own = this.own();
    if (!this.check() || !own?.inventory) return;
    const stock = this.tabs?.[selection.tab]?.find((entry) => entry.objectId === selection.id && entry.itemId === selection.itemId);
    const unit = stock === undefined ? 0 : this.priceOf(selection);
    if (stock === undefined || stock.count < 1 || unit <= 0) { this.alert('TID_DIAG_0006', 'This item is no longer available.'); return; }
    if (this.chipShop) {
      if (count * unit > chipsHeld(own.inventory.values())) { this.alert('TID_GAME_CANNTBUY_REDCHIP'); return; }
    } else if (count * unit > own.gold) { this.alert('TID_DIAG_0009', 'Not enough Penya.'); return; }
    if (count < 1 || count > buyMost(prop)) { this.alert('TID_DIAG_0086', 'Please indicate the amount of items you want to sell/buy (1 ~ 99).'); return; }
    if (count > stock.count) { this.alert('TID_DIAG_0087', 'Your demand exceeds item supply.'); return; }
    this.send(own, selection, count);
  }

  /**
   * 2026-11-20 (mouse-drag-ui): a bag item dropped on the shop (`CWndShop::OnChildNotify`, WndShop.cpp:851-925): a quest
   * item is refused, a worn one says TID_GAME_EQUIPTRADE; a charged one (`IsCharged`) asks CWndWarning first; then
   * CWndConfirmSell, filled with the whole stack, its OK the sale.
   */
  private dropSell(id: number): void {
    if (!this.check() || isPhone(this.doc)) return;
    const own = this.own(), item = own?.inventory?.get(id);
    const prop = item && this.data.itemProps.get(item.itemId);
    if (!own || !item || prop?.kind3 === IK3_QUEST) return;
    if (own.equipmentObjectIds.includes(id)) { this.actions.say?.('TID_GAME_EQUIPTRADE'); return; }
    const layer = this.frame.element.parentElement;
    if (layer === null) return;
    const selection: Selection = { kind: 'sell', tab: this.tab, id, itemId: item.itemId };
    const now = (): InventoryItem | undefined => {
      const current = this.own()?.inventory?.get(id);
      return current?.itemId === item.itemId && this.own()?.equipmentObjectIds.includes(id) !== true ? current : undefined;
    };
    const charged = item.charged === 1 || (item.resistSMItemId ?? 0) !== 0;
    this.confirms.openSell({
      item: now,
      inUse: () => this.actions.held?.(id) === true,
      unit: () => this.priceOf(selection),
      ok: (count) => {
        const current = now(), fresh = this.own();
        if (current !== undefined && fresh !== undefined && this.check()) this.send(fresh, selection, Math.min(count, current.count));
      },
    }, layer, charged);
  }

  /** 2026-11-15: Neuz's `OpenMessageBox( prj.GetText( tid ) )`. */
  private alert(tid: string, fallback = 'More Red Chips are needed.'): void {
    const text = this.data.texts.get(tid)?.text ?? fallback;
    if (this.actions.alert === undefined) this.feedback(text);
    else { this.setStatus(''); this.actions.alert(text); }
  }
  dispose(): void { this.hideDetails(); this.confirms.dispose(); this.frame.close(); this.frame.element.remove(); }
}
