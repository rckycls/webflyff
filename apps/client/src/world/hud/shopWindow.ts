import { BAG_PLACES, vipShopPrice } from '@flyffweb/protocol';
import { createItemDetails, ownTax, ownTooltipContext, ownVipLevel, positionItemDetails } from './itemDetails';
import { shopSellPrice } from '../items/itemTooltip';
import { BULK_SELL_GAP_MS, REFUSAL_TEXT, bulkSellPlan, bulkSellQuestion, saleOfStack, sellRefusal } from '../items/bulkSell';
import type { BulkSale } from '../items/bulkSell';
import { COUNT_KEYS, CountPad, isPhone, numpad, textButton } from './numpad';
import type { WebItemProp, WebNpc } from '@flyffweb/formats';
import type { InventoryItem, ShopBuybackEntry } from '@flyffweb/protocol';
import type { GameData } from '../gameData';
import type { OwnState } from '../OwnState';
import { themeUrl } from './art';
import { II_CHP_RED, chipCost, chipsFreeSlot, chipsHeld, isChipVendor } from './chipShop';
import type { UiArt } from './art';
import { WindowFrame } from './frame';
import { fittedTabPieces, tabCanvas } from './tiles';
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
/**
 * custom (owner 2026-12-01, "when you sell an item you can buy it back with a price more than you sold it for"): the
 * Buyback tab after the four stock tabs. The World keeps each character's last 20 sales for 30 minutes and sells them
 * back for 1.25x what they paid (outer repo patches/2026-12-01-shop-buyback.patch); the tab shows once it has answered.
 */
const BUYBACK_TAB = SHOP_TABS;
/** The Buyback tab's empty line. */
export const BUYBACK_EMPTY = 'Items you sell stay here for 30 minutes.';
/**
 * custom (owner 2026-12-08, "a dedicated quick sell/buy window where you can open anywhere"): the window as Quick Sell, its
 * Sell tab's lines with nothing ticked (Select on) and with Select off.
 */
export const QUICK_SELL_TITLE = 'Quick Sell';
export const QUICK_SELL_EMPTY = 'Tap the items in your bag to tick them, then press Sell.';
export const QUICK_SELL_ONE = 'Tap an item in your bag to sell it, or press Select to tick many.';

interface ShopActions {
  open(id: number): void; close(): void;
  buy(tab: number, id: number, count: number, itemId: number): void;
  /** 2026-11-15: a chip vendor's buy (SendBuyChipItem); without it a chip vendor sells nothing. */
  buyChip?(tab: number, id: number, count: number, itemId: number): void;
  /** A sale; custom (2026-11-29, bulk sell): `quiet` for a bulk sale's stacks after the first (one trade sound for all). */
  sell(id: number, count: number, quiet?: boolean): void;
  /** 2026-11-15: `g_WndMng.OpenMessageBox( text )`, an OK box; the shop's status line without it. */
  alert?(text: string): void;
  /** custom (2026-11-29, bulk sell): an OK / Cancel box (CWndMessageBox, MB_OKCANCEL); without it the sale goes at once. */
  confirm?(text: string, ok: () => void): void;
  /** 2026-11-20 (mouse-drag-ui): a line in the system messages (`PutString( prj.GetText( tid ) )`). */
  say?(tid: string): void;
  /** 2026-11-20 (mouse-drag-ui): a bag item a window holds (`IsUsingItem`): its sell box goes. */
  held?(id: number): boolean;
  /** custom (owner 2026-12-01, Shop Buyback): ask the World for the own buy-back list (when the shop opens). */
  buybackList?(): void;
  /** custom (owner 2026-12-01, Shop Buyback): buy the sale `key` back, whole (the World checks the penya and room). */
  buyback?(key: number): void;
  /**
   * custom (owner 2026-12-08): Quick Sell's sale and buy-back (QUICK_SELL / QUICK_BUYBACK), with no vendor NPC; `quiet` as
   * `sell`'s. Without them the Quick Sell window sells nothing.
   */
  quickSell?(id: number, count: number, quiet?: boolean): void;
  quickBuyback?(key: number): void;
}
/** custom (owner 2026-12-01): a `buyback` selection's id is the sale's key. */
type Selection = { kind: 'buy' | 'sell' | 'buyback'; tab: number; id: number; itemId: number };
/** custom (2026-11-29, bulk sell): a bulk sale under way: the stacks still to send, those sent, and when the last went. */
interface BulkRun { queue: BulkSale[]; sent: Array<{ objectId: number; itemId: number }>; total: number; timer: ReturnType<typeof setTimeout> | null; lastAt: number | null }
/** How long the shop waits for the last sales' answers before it says how many stayed. */
const BULK_SETTLE_MS = 5000;

/** custom (owner 2026-12-01): the Buyback box's question. */
export function buybackQuestion(name: string, count: number, price: number): string {
  return `Buy back ${name}${count > 1 ? ` ×${count}` : ''} for ${price.toLocaleString('en-US')} penya?`;
}

export class ShopWindow {
  readonly frame: WindowFrame;
  onOpen?: () => void;
  onClosed?: () => void;
  /** custom (2026-11-29, bulk sell): the ticks changed (the bag draws them again). */
  onPickChange?: () => void;
  /** custom (2026-11-29, bulk sell): the bag's Select is on, the bag items ticked, and the sale under way. */
  private picking = false;
  private readonly ticked = new Set<number>();
  private run: BulkRun | null = null;
  /** custom (owner 2026-12-08): the window is open as Quick Sell (`openQuick`): no vendor, a Sell tab and the Buyback tab. */
  private quick = false;
  private id: number | null = null;
  private name = '';
  private metadata: WebNpc | undefined;
  private tabs: InventoryItem[][] | null = null;
  private tab = 0;
  private selection: Selection | null = null;
  private revision = -1;
  private gold = -1;
  private pending: number | null = null;
  /** custom (owner 2026-12-01): the World's buy-back list (null until it answers: no tab), when it came, the last redraw. */
  private buybacks: { entries: ShopBuybackEntry[]; at: number } | null = null;
  private buybackStamp = -1;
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
    this.frame.onClose = () => {
      this.hideDetails(); this.confirms.close(); if (this.id !== null) this.actions.close(); this.id = null; this.tabs = null; this.selection = null; this.pending = null; this.pad = null;
      this.stopBulk(); this.quick = false; this.onClosed?.();
    };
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
    this.pending = null; this.revision = -1; this.gold = -1; this.setStatus(''); this.stopBulk(); this.buybacks = null;
    this.frame.setTitle('Shop');
    this.frame.open({ x: 240, y: 70 }); this.update(); this.onOpen?.(); this.actions.open(id);
    this.actions.buybackList?.();
  }
  /**
   * custom (owner 2026-12-08, "a dedicated quick sell/buy window where you can open anywhere you can select items in your
   * inventory like you open a shop and then click sell in the window and you can buyback items as well"): this window as
   * Quick Sell, opened from the Start menu or the task bar with no NPC near. It has a Sell tab (the bag's ticked items)
   * and the Buyback tab. The bag opens beside it with Select on; Sell sells the ticked items (QUICK_SELL), Buy buys a
   * sale back (QUICK_BUYBACK). The World makes a shop's checks itself, and those of opening a shop (no trade, personal
   * shop or bank). It needs no CloseShop and stays open while walking.
   */
  openQuick(): void {
    this.frame.close(); this.metadata = undefined; this.id = null; this.name = QUICK_SELL_TITLE; this.tabs = null; this.tab = 0;
    this.selection = null; this.pending = null; this.revision = -1; this.gold = -1; this.setStatus(''); this.stopBulk(); this.buybacks = null;
    this.quick = true; this.picking = true;
    this.frame.setTitle(QUICK_SELL_TITLE);
    this.frame.open({ x: 240, y: 70 }); this.update(); this.onOpen?.();
    this.actions.buybackList?.();
  }
  /** custom (owner 2026-12-08): the Start menu's and the task bar's Quick Sell: opens it, or closes it when open. */
  toggleQuick(): void {
    if (this.isQuick) this.frame.close();
    else this.openQuick();
  }
  /** custom (owner 2026-12-08): the window is open as Quick Sell. */
  get isQuick(): boolean { return this.quick && this.frame.isOpen; }
  receive(id: number, tabs: InventoryItem[][]): void {
    if (id !== this.id || !this.check()) return;
    this.tabs = tabs; this.selection = null; this.pending = null; this.pad = null; this.setStatus('');
    this.draw();
  }
  /** custom (owner 2026-12-01): the World's buy-back list, newest first (at a sale, a buy-back, or asked). */
  receiveBuyback(entries: ShopBuybackEntry[]): void {
    if (!this.check()) return;
    this.buybacks = { entries, at: performance.now() }; this.buybackStamp = -1;
    if (this.selection?.kind === 'buyback' && !this.liveBuybacks().some((entry) => entry.key === this.selection!.id)) this.selection = null;
    this.draw();
  }
  /** The sales still kept: their seconds counted down since the list came (the World decides at the buy-back). */
  private liveBuybacks(): ShopBuybackEntry[] {
    const list = this.buybacks;
    if (list === null) return [];
    const gone = (performance.now() - list.at) / 1000;
    return list.entries.filter((entry) => entry.secondsLeft - gone > 0);
  }
  /** A sale's minutes left, rounded up ("29m"). */
  private minutesLeft(entry: ShopBuybackEntry): number {
    const gone = this.buybacks === null ? 0 : (performance.now() - this.buybacks.at) / 1000;
    return Math.max(1, Math.ceil((entry.secondsLeft - gone) / 60));
  }
  /** Every 15 s on the Buyback tab: the minutes again, the list again once a sale ran out. */
  private tickBuybacks(): void {
    if (this.buybacks === null || this.tab !== BUYBACK_TAB) return;
    const stamp = Math.floor((performance.now() - this.buybacks.at) / 15000);
    if (stamp === this.buybackStamp) return;
    this.buybackStamp = stamp;
    const live = this.liveBuybacks();
    const cells = this.frame.body.querySelectorAll<HTMLElement>('[data-buyback-key]');
    if (cells.length !== live.length) {
      if (this.selection?.kind === 'buyback' && !live.some((entry) => entry.key === this.selection!.id)) this.selection = null;
      this.draw();
      return;
    }
    for (const cell of cells) {
      const entry = live.find((e) => e.key === Number(cell.dataset.buybackKey));
      const left = cell.querySelector<HTMLElement>('.shop-buyback-left');
      if (entry !== undefined && left !== null) left.textContent = `${this.minutesLeft(entry)}m`;
    }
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
    if (selection.kind === 'buyback') return this.liveBuybacks().find((entry) => entry.key === selection.id)?.price ?? 0;
    const prop = this.data.itemProps.get(selection.itemId);
    if (selection.kind === 'buy' && this.chipShop) return Math.max(0, chipCost(prop));
    const cost = prop?.cost;
    if (cost === undefined) return 0;
    const sellBack = Math.max(1, Math.floor(cost / 4));
    return selection.kind === 'buy' ? vipShopPrice(cost, sellBack, selection.itemId, ownVipLevel()) : sellBack;
  }
  private check(): boolean {
    if (this.quick) return this.frame.isOpen; // custom (2026-12-08): Quick Sell has no vendor to check
    if (this.id === null || !this.frame.isOpen) return false;
    if (!this.valid(this.id)) { this.frame.close(); return false; }
    return true;
  }
  update(): void {
    this.confirms.check();
    if (!this.check()) return;
    const own = this.own(); if (!own) return;
    const changed = own.inventoryRevision !== this.revision || own.gold !== this.gold;
    this.settleBulk(own);
    this.tickBuybacks();
    if (this.pending !== null && changed) this.feedback('');
    if (this.pending !== null && performance.now() - this.pending > 5000) this.feedback('Request not confirmed. Check your inventory before trying again.');
    if (changed) {
      this.revision = own.inventoryRevision; this.gold = own.gold;
      // custom (2026-11-29, bulk sell): ticks of items gone from the bag go too
      if (this.picking && this.run === null) for (const id of this.ticked) if (this.tickable(own, id) === undefined) this.ticked.delete(id);
      this.draw();
    }
  }

  // ---- custom (owner 2026-11-29): the bulk sale (items/bulkSell.ts) ------------------------------------------------------

  /** The bag's Select is on (its taps tick items). */
  get bulkPicking(): boolean { return this.picking; }
  /** A bulk sale is under way (the ticks stay as they are). */
  get bulkSelling(): boolean { return this.run !== null; }
  isTicked(id: number): boolean { return this.picking && this.ticked.has(id); }

  /** The bag's Select: on (nothing ticked yet) or off (the ticks dropped). Not while a sale is under way. */
  toggleBulk(): void {
    if (!this.check() || this.run !== null) return;
    this.picking = !this.picking; this.ticked.clear();
    if (this.selection?.kind === 'sell') this.selection = null;
    this.draw();
    this.setStatus(this.picking ? 'Tap the items to sell, then press Sell.' : '', 'info');
    this.onPickChange?.();
  }

  /** A bag item tapped while Select is on: ticked, or unticked; one the shop never takes says why. */
  tick(id: number): void {
    if (!this.check() || !this.picking || this.run !== null) return;
    const own = this.own(), item = own?.inventory?.get(id);
    if (!own || !item) return;
    if (this.selection?.kind === 'buy' || this.selection?.kind === 'buyback') {
      this.selection = null;
      for (const cell of this.frame.body.querySelectorAll('[data-stock-id].is-selected, [data-buyback-key].is-selected')) cell.classList.remove('is-selected');
    }
    // custom (2026-12-08): Quick Sell's Sell tab lists the ticks, so a tick shows it
    if (this.quick && this.tab === BUYBACK_TAB) { this.tab = 0; this.buybackStamp = -1; }
    if (this.ticked.delete(id)) { this.pickChanged(); return; }
    const refusal = sellRefusal(item, this.data.itemProps.get(item.itemId), own.equipmentObjectIds.includes(id), this.actions.held?.(id) === true);
    if (refusal === 'equipped') { this.setStatus(this.data.texts.get('TID_GAME_EQUIPTRADE')?.text ?? 'Equipped items cannot be sold.'); return; }
    if (refusal !== null) { this.setStatus(REFUSAL_TEXT[refusal]); return; }
    this.ticked.add(id);
    this.pickChanged();
  }

  private pickChanged(): void {
    const count = this.ticked.size;
    this.setStatus(count === 0 ? '' : `${count} ${count === 1 ? 'item' : 'items'} ticked.`, 'info');
    // custom (2026-12-08): Quick Sell's Sell tab lists the ticked items
    if (this.quick && this.tab !== BUYBACK_TAB) this.draw();
    else this.drawPrice();
    this.onPickChange?.();
  }

  /** The bag item `id` as a tick takes it now: in the bag, not worn, not refused; else undefined. */
  private tickable(own: OwnState, id: number): InventoryItem | undefined {
    const item = own.inventory?.get(id);
    if (item === undefined || !own.inventorySlots.slice(0, BAG_PLACES).includes(id)) return undefined;
    const refusal = sellRefusal(item, this.data.itemProps.get(item.itemId), own.equipmentObjectIds.includes(id), this.actions.held?.(id) === true);
    return refusal === null ? item : undefined;
  }

  /** One piece's sale price as the bag's tooltip says it (with the upgrade and the tax). */
  private unitOf(item: InventoryItem): number {
    const prop = this.data.itemProps.get(item.itemId);
    return prop === undefined ? 0 : shopSellPrice(prop, item.abilityOption ?? 0, ownTax());
  }

  /** The ticked stacks as they stand, in the bag's order. */
  private tickedSales(own: OwnState): { sales: BulkSale[]; premium: number } {
    const sales: BulkSale[] = [];
    let premium = 0;
    for (const id of own.inventorySlots.slice(0, BAG_PLACES)) {
      if (!this.ticked.has(id)) continue;
      const item = this.tickable(own, id);
      if (item === undefined) continue;
      sales.push(saleOfStack(item, this.unitOf(item)));
      if (item.charged === 1 || (item.resistSMItemId ?? 0) !== 0) premium++;
    }
    return { sales, premium };
  }

  /** Sell with items ticked: one box for them all (how many, the penya), then each stack in turn. */
  private bulkSell(): void {
    const own = this.own();
    if (!own?.inventory) return;
    if (this.run !== null || this.pending !== null) { this.setStatus('Waiting for the previous request.'); return; }
    const { sales, premium } = this.tickedSales(own);
    if (sales.length === 0) { this.feedback('Tap the items to sell first.'); return; }
    const plan = bulkSellPlan(sales, own.gold);
    if (plan.go.length === 0) { this.alert('', `Your penya would pass 2,100,000,000. Nothing was sold.`); return; }
    const go = (): void => { if (this.check() && this.picking && this.run === null) this.startBulk(plan.go); };
    if (this.actions.confirm === undefined) go();
    else this.actions.confirm(bulkSellQuestion(plan, premium), go);
  }

  private startBulk(sales: BulkSale[]): void {
    this.run = { queue: [...sales], sent: [], total: sales.length, timer: null, lastAt: null };
    this.stepBulk();
  }

  /** The next stack still sellable goes; the next one a little later (BULK_SELL_GAP_MS). */
  private stepBulk(): void {
    const run = this.run, own = this.own();
    if (run === null) return;
    run.timer = null;
    if (!this.check() || !own?.inventory) { this.stopBulk(); return; }
    while (run.queue.length > 0) {
      const sale = run.queue.shift()!, item = this.tickable(own, sale.objectId);
      if (item === undefined) continue;
      try { this.sellNow(sale.objectId, Math.min(sale.count, item.count), run.sent.length > 0); }
      catch (error) { this.stopBulk(); this.feedback(error instanceof Error ? error.message : 'Shop request failed.'); return; }
      run.sent.push({ objectId: sale.objectId, itemId: item.itemId });
      break;
    }
    this.setStatus(`Selling ${run.sent.length} of ${run.total}...`, 'info');
    if (run.queue.length > 0) run.timer = setTimeout(() => this.stepBulk(), BULK_SELL_GAP_MS);
    else run.lastAt = performance.now();
  }

  /** Each frame after the last sale went: once every stack sent left the bag (or 5 s on), the sale ends and says so. */
  private settleBulk(own: OwnState): void {
    const run = this.run;
    if (run === null || run.lastAt === null) return;
    const stayed = run.sent.filter(({ objectId, itemId }) => own.inventory?.get(objectId)?.itemId === itemId).length;
    if (stayed > 0 && performance.now() - run.lastAt < BULK_SETTLE_MS) return;
    const sold = run.sent.length - stayed;
    this.stopBulk();
    this.draw();
    this.setStatus(stayed === 0 ? `Sold ${sold} ${sold === 1 ? 'item' : 'items'}.` : `Sold ${sold}. ${stayed} not sold: check your inventory.`, stayed === 0 ? 'info' : undefined);
    this.onPickChange?.();
  }

  /** Select off, the ticks and any sale under way dropped (the shop shut, opened again or the sale over). */
  private stopBulk(): void {
    if (this.run?.timer != null) clearTimeout(this.run.timer);
    // custom (2026-12-08): Quick Sell's Select stays on after a sale (its ticks go)
    this.run = null; this.picking = this.quick && this.frame.isOpen; this.ticked.clear();
  }
  /** A sale: the shop's SELLITEM; custom (2026-12-08): Quick Sell's QUICK_SELL. */
  private sellNow(id: number, count: number, quiet?: boolean): void {
    // a single sale names no `quiet` (as before the bulk sale)
    if (!this.quick) {
      if (quiet === undefined) this.actions.sell(id, count); else this.actions.sell(id, count, quiet);
      return;
    }
    if (this.actions.quickSell === undefined) throw new Error('Quick Sell is not available.');
    if (quiet === undefined) this.actions.quickSell(id, count); else this.actions.quickSell(id, count, quiet);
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
    // custom (2026-12-08): Quick Sell's Sell tab shows the chosen item
    if (this.quick && this.tab === BUYBACK_TAB) { this.tab = 0; this.buybackStamp = -1; }
    this.select(item, 'sell');
    if (this.quick) this.draw();
  }
  private select(item: InventoryItem, kind: 'buy' | 'sell'): void {
    this.selection = { kind, tab: this.tab, id: item.objectId, itemId: item.itemId }; this.quantity.value = '1';
    for (const cell of this.frame.body.querySelectorAll<HTMLElement>('[data-stock-id]')) cell.classList.toggle('is-selected', kind === 'buy' && Number(cell.dataset.stockId) === item.objectId);
    this.drawPrice();
    this.setStatus('');
    // 2026-11-13: a new item's amount starts again, so a number pad open for the last one goes
    if (this.pad !== null) { this.pad = null; this.draw(); }
    else this.drawCount();
  }

  /** The phone's count button shows the amount (its pad aside). */
  private drawCount(): void {
    // custom (2026-12-01): the amount is fixed while a buy-back sale is chosen (the whole stack)
    const fixed = this.selection?.kind === 'buyback';
    this.quantity.disabled = fixed;
    for (const button of this.frame.body.querySelectorAll<HTMLButtonElement>('.shop-controls [data-shop-amount]')) button.disabled = fixed;
    const count = this.frame.body.querySelector<HTMLElement>('[data-shop-amount="count"]');
    if (count !== null) count.textContent = this.quantity.value;
  }

  /** The most of the chosen item one request takes (`transact`'s rule): a buy's stack, a sale's count. */
  private mostCount(): number {
    const selection = this.selection;
    if (selection === null) return 1;
    if (selection.kind === 'buyback') return this.liveBuybacks().find((entry) => entry.key === selection.id)?.item.count ?? 1;
    const item = selection.kind === 'buy'
      ? this.tabs?.[selection.tab]?.find((entry) => entry.objectId === selection.id)
      : this.bag().find((entry) => entry.objectId === selection.id);
    const prop = item && this.data.itemProps.get(item.itemId);
    if (!item || !prop) return 1;
    return Math.max(1, Math.min(32767, item.count, selection.kind === 'buy' ? Math.max(1, prop.packMax) : item.count));
  }

  /** The phone's − and +: one less or more, from 1 to the most. */
  private stepCount(step: number): void {
    if (this.selection?.kind === 'buyback') return; // custom (2026-12-01): the whole stack
    const next = Math.min(this.mostCount(), Math.max(1, (Number(this.quantity.value) || 0) + step));
    this.quantity.value = String(next);
    this.pad = null;
    this.draw();
  }
  /** The status line; custom (2026-11-29, bulk sell): `info` for a line that is no refusal (drawn dark, not red). */
  private setStatus(text: string, tone?: 'info'): void {
    this.status.textContent = text; this.status.hidden = !text;
    if (tone === undefined) delete this.status.dataset.tone; else this.status.dataset.tone = tone;
  }
  private hideDetails(): void {
    this.hoverDetails?.remove(); this.hoverDetails = undefined;
    this.doc.removeEventListener('pointerdown', this.onPressAfterTip, true);
  }
  /** 2026-11-13: the phone's tooltip, shown by a tap, goes at the next press anywhere (the next item's tap shows its own). */
  private readonly onPressAfterTip = (): void => { this.hideDetails(); };
  /** The item's tooltip by `anchor`: under the mouse on a desktop; on a phone, from a tap (`tapped`). */
  private showDetails(item: InventoryItem, anchor: HTMLElement, tapped = false, buybackPrice?: number): void {
    if (!this.frame.isOpen || (!tapped && this.doc.defaultView?.matchMedia?.('(pointer: coarse)').matches)) return;
    this.hideDetails();
    // the tooltip as APP_SHOP_ asks for it: with the buy price
    // 2026-11-15: a chip vendor's price in Red Chips (PutItemGold, WndManager.cpp:5691-5692, :5724-5728)
    // custom (owner 2026-12-01): a Buyback tab's sale: its price, not the shop's (and never a bag item's keep time)
    const context = buybackPrice !== undefined
      ? { ...ownTooltipContext(this.own(), item, 'shop'), flag: 'other' as const, buybackPrice }
      : { ...ownTooltipContext(this.own(), item, 'shop'), ...(this.chipShop ? { chipVendor: true } : {}) };
    const details = createItemDetails(this.doc, this.art, this.data, item, this.data.itemProps.get(item.itemId), context);
    details.classList.add('shop-item-details');
    (this.frame.element.parentElement ?? this.doc.body).append(details);
    positionItemDetails(details, anchor, this.doc); this.hoverDetails = details;
    if (tapped) this.doc.addEventListener('pointerdown', this.onPressAfterTip, true);
  }
  private draw(): void {
    this.hideDetails();
    const body = this.frame.body; body.replaceChildren();
    const heading = this.doc.createElement('div'); heading.className = 'shop-heading';
    heading.textContent = this.quick && this.tab !== BUYBACK_TAB ? 'Items to Sell' : 'Item List';
    heading.title = this.name;
    const tabs = this.doc.createElement('div'); tabs.className = 'shop-tabs';
    const strip = this.doc.createElement('div'); strip.className = 'shop-tab-strip'; strip.setAttribute('aria-hidden', 'true');
    tabs.append(strip);
    if (this.buybacks === null && this.tab === BUYBACK_TAB) this.tab = 0;
    for (const i of this.shownTabs()) {
      const button = this.doc.createElement('button'); button.type = 'button';
      button.textContent = i === BUYBACK_TAB ? 'Buyback' : this.quick ? 'Sell' : this.metadata?.vendorTabs?.[i] ?? ''; button.setAttribute('aria-label', button.textContent || 'Stock tab ' + (i + 1));
      if (i === BUYBACK_TAB) button.dataset.shopTab = 'buyback';
      else if (this.quick) button.dataset.shopTab = 'sell';
      else button.disabled = !button.textContent.trim() && (this.tabs?.[i]?.length ?? 0) === 0;
      button.ariaPressed = String(this.tab === i); button.addEventListener('click', () => { this.tab = i; this.selection = null; this.pad = null; this.buybackStamp = -1; this.draw(); }); tabs.append(button);
    }
    const list = this.doc.createElement('div'); list.className = 'shop-items shop-stock-grid';
    list.setAttribute('aria-label', this.tab === BUYBACK_TAB ? 'Buyback items' : this.quick ? 'Items to sell' : 'Vendor items');
    if (this.tab === BUYBACK_TAB) this.drawBuybacks(list);
    else if (this.quick) this.drawQuickSells(list);
    for (const item of this.tab === BUYBACK_TAB ? [] : this.tabs?.[this.tab] ?? []) {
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
    const price = this.doc.createElement('label'); price.className = 'shop-price';
    const caption = this.doc.createElement('span'); caption.dataset.shopPrice = 'caption'; price.append(caption);
    const output = this.doc.createElement('output');
    output.classList.add('classic-shop-edit'); output.style.backgroundImage = this.quantity.style.backgroundImage; price.append(output);
    const controls = this.doc.createElement('div'); controls.className = 'shop-controls';
    const phone = isPhone(this.doc);
    // 2026-11-13: the phone's amount, − count +, the count's tap opening the number pad; the desktop's the edit field
    if (phone) controls.append(...this.phoneCount());
    else controls.append(this.quantity);
    // custom (2026-12-01): a buy-back is the whole stack, its amount shown, not changed
    const fixed = this.selection?.kind === 'buyback';
    this.quantity.disabled = fixed;
    if (fixed) for (const button of controls.querySelectorAll<HTMLButtonElement>('[data-shop-amount]')) button.disabled = true;
    for (const kind of ['buy', 'sell'] as const) {
      const button = this.doc.createElement('button'); button.type = 'button'; button.textContent = kind === 'buy' ? 'Buy' : 'Sell'; button.dataset.shopAction = kind;
      // custom (2026-12-08): Quick Sell buys only on its Buyback tab
      if (kind === 'buy' && this.quick && this.tab !== BUYBACK_TAB) button.disabled = true;
      button.addEventListener('click', () => this.transact(kind)); controls.append(button);
    }
    // 2026-11-13: on a phone the number pad, while open, in the item list's place
    const instead = phone && this.pad !== null ? this.phonePad() : null;
    if (instead !== null) { list.hidden = true; heading.hidden = true; }
    body.append(heading, list, ...(instead === null ? [] : [instead]), tabs, price, this.status, controls);
    this.drawPrice();
    this.drawTabStrip(strip, tabs.clientWidth);
  }

  /**
   * The tab strip as `CWndTabCtrl` lays it, fitted to the row (tiles.ts `fittedTabPieces`): the strip's tiles under the
   * tabs, the chosen tab's over it (its slope 13 with 14 on the next tab), so the tabs join with smooth edges (the owner's
   * fix of 2026-11-05: each tab drawn alone cut the slope off). 2026-12-02 (owner, "There are lines in the tabs of
   * shops"): painted on one canvas (`tabCanvas`), at the row's width in whole px (56 a tab when nothing is measured),
   * shown across the row; the tiles were elements at percent places and sizes before, and each seam drew a light line.
   */
  private drawTabStrip(strip: HTMLElement, width: number): void {
    const count = this.tabCount(), chosen = Math.max(0, this.shownTabs().indexOf(this.tab));
    const drawn = width > 0 ? Math.round(width) : count * 7 * 8;
    strip.replaceChildren(tabCanvas(this.doc, this.art, drawn, fittedTabPieces(drawn, count, chosen)));
  }

  /**
   * The price box: the chosen item's price; custom (2026-11-29, bulk sell): while the bag's Select is on, the total of the
   * ticked stacks ("Total (3)").
   */
  private drawPrice(): void {
    const caption = this.frame.body.querySelector<HTMLElement>('[data-shop-price="caption"]');
    const output = this.frame.body.querySelector<HTMLOutputElement>('.shop-price output');
    if (caption === null || output === null) return;
    const own = this.own();
    // a stock item chosen to buy shows its price; the next tick shows the total again
    if (this.picking && own !== undefined && this.selection?.kind !== 'buy' && this.selection?.kind !== 'buyback') {
      const { sales } = this.tickedSales(own);
      caption.textContent = `Total (${sales.length})`;
      output.textContent = sales.reduce((sum, sale) => sum + sale.total, 0).toLocaleString('en-US');
      output.setAttribute('aria-label', 'Total of the ticked items');
    } else {
      caption.textContent = this.selection?.kind === 'buyback' ? 'Buyback Price' : 'Item Price';
      output.textContent = String(this.priceOf(this.selection));
      output.setAttribute('aria-label', 'Base item price');
    }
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
    // custom (2026-11-29): with the bag's Select on, Sell sells the ticked items
    if (kind === 'sell' && this.picking) { this.bulkSell(); return; }
    const own = this.own(), selection = this.selection, count = Number(this.quantity.value);
    // custom (2026-12-01): Buy on the Buyback tab buys the chosen sale back
    if (kind === 'buy' && selection?.kind === 'buyback' && own?.inventory) { this.buyBack(own, selection); return; }
    if (kind === 'buy' && this.tab === BUYBACK_TAB) { this.feedback('Select an item to buy back.'); return; }
    if (!own?.inventory || !selection || selection.kind !== kind) { this.feedback(`Select an item to ${kind}.`); return; }
    this.send(own, selection, count);
  }

  /** The request of `selection` x `count`, after the checks the shop makes itself (the buttons' and the drags' boxes'). */
  private send(own: OwnState, selection: Selection, count: number): void {
    const kind = selection.kind;
    if (!own.inventory) return;
    if (this.pending !== null || this.run !== null) { this.setStatus('Waiting for the previous request.'); return; }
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
      const room = this.roomFor(own, item.itemId, prop.packMax);
      // a chip buy also goes on when the chips paid free a slot (OnBuyChipItem, DPSrvr.cpp:12162-12188)
      const chipPack = this.data.itemProps.get(II_CHP_RED)?.packMax ?? 9999;
      if (room < count && !(chips && chipsFreeSlot(own.inventory.values(), count * cost, chipPack))) { this.feedback('Your inventory is full.'); return; }
    }
    try {
      if (chips) this.actions.buyChip!(selection.tab, item.objectId, count, item.itemId);
      else if (kind === 'buy') this.actions.buy(selection.tab, item.objectId, count, item.itemId);
      else this.sellNow(item.objectId, count);
      this.pending = performance.now(); this.setStatus('');
    } catch (error) { this.feedback(error instanceof Error ? error.message : 'Shop request failed.'); }
  }
  /** The pieces of `itemId` the bag takes now. 2026-11-24 (vip-bag-slots): the usable places only (the server's IsFull), and the stacks there. */
  private roomFor(own: OwnState, itemId: number, packMax: number): number {
    const pack = Math.max(1, packMax);
    const free = own.freeUsablePlaces() * pack;
    return this.bag().filter((entry) => entry.itemId === itemId && !own.isLockedPlace(own.inventorySlots.indexOf(entry.objectId)))
      .reduce((total, entry) => total + Math.max(0, pack - entry.count), free);
  }

  // ---- custom (owner 2026-12-01): Shop Buyback ---------------------------------------------------------------------------

  /**
   * The tabs shown, in order: the four stock tabs; once the World sent its list, the Buyback tab after them, and a stock
   * tab with neither a name nor items left out (the chosen one stays), so five tabs never squeeze the row.
   */
  private shownTabs(): number[] {
    // custom (2026-12-08): Quick Sell's Sell tab, then the Buyback tab once the World sent its list
    if (this.quick) return this.buybacks === null ? [0] : [0, BUYBACK_TAB];
    const stock = Array.from({ length: SHOP_TABS }, (_, i) => i);
    if (this.buybacks === null) return stock;
    const used = (i: number): boolean => i === this.tab || (this.metadata?.vendorTabs?.[i] ?? '').trim() !== '' || (this.tabs?.[i]?.length ?? 0) > 0;
    return [...stock.filter(used), BUYBACK_TAB];
  }
  private tabCount(): number { return this.shownTabs().length; }

  /**
   * custom (owner 2026-12-08): Quick Sell's Sell tab, in the bag's order: with Select on, the ticked items (a tap unticks
   * one); with it off, the item chosen to sell. Else a line says what to do.
   */
  private drawQuickSells(list: HTMLElement): void {
    const own = this.own();
    const chosen = this.selection?.kind === 'sell' ? this.selection.id : null;
    const items = own === undefined ? [] : own.inventorySlots.slice(0, BAG_PLACES).flatMap((id) => {
      if (this.picking ? !this.ticked.has(id) : id !== chosen) return [];
      const item = this.picking ? this.tickable(own, id) : this.bag().find((entry) => entry.objectId === id);
      return item === undefined ? [] : [item];
    });
    if (items.length === 0) {
      const empty = this.doc.createElement('p'); empty.className = 'shop-buyback-empty';
      empty.textContent = this.picking ? QUICK_SELL_EMPTY : QUICK_SELL_ONE;
      list.append(empty);
      return;
    }
    for (const item of items) {
      const prop = this.data.itemProps.get(item.itemId), name = prop?.name ?? 'Unknown item';
      const button = this.doc.createElement('button'); button.type = 'button';
      button.dataset.quickSellId = String(item.objectId); button.dataset.silent = '';
      if (!this.picking) button.classList.add('is-selected');
      button.setAttribute('aria-label', `${name} ×${item.count}`);
      if (prop?.icon) { const icon = this.doc.createElement('img'); icon.src = this.art.url(prop.icon); icon.alt = ''; button.append(icon); }
      else button.append('?');
      if (item.count > 1) { const count = this.doc.createElement('span'); count.className = 'shop-buyback-count'; count.textContent = String(item.count); button.append(count); }
      button.addEventListener('mouseenter', () => this.showDetails(item, button));
      button.addEventListener('mouseleave', () => this.hideDetails());
      button.addEventListener('focus', () => this.showDetails(item, button));
      button.addEventListener('blur', () => this.hideDetails());
      // a tap takes a tick off (with Select on); the chosen item shows its tooltip on a phone
      button.addEventListener('click', () => {
        if (this.picking) this.tick(item.objectId);
        else if (isPhone(this.doc)) this.showDetails(item, button, true);
      });
      list.append(button);
    }
  }

  /** The Buyback tab's cells, newest sale first: the icon, the count, the minutes left; or its empty line. */
  private drawBuybacks(list: HTMLElement): void {
    const live = this.liveBuybacks();
    if (live.length === 0) {
      const empty = this.doc.createElement('p'); empty.className = 'shop-buyback-empty'; empty.textContent = BUYBACK_EMPTY;
      list.append(empty);
      return;
    }
    for (const entry of live) {
      const item = entry.item, prop = this.data.itemProps.get(item.itemId);
      const button = this.doc.createElement('button'); button.type = 'button';
      button.dataset.buybackKey = String(entry.key); button.dataset.silent = '';
      if (this.selection?.kind === 'buyback' && this.selection.id === entry.key) button.classList.add('is-selected');
      const name = prop?.name ?? 'Unknown item', minutes = this.minutesLeft(entry);
      button.setAttribute('aria-label', `${name} ×${item.count}, ${entry.price.toLocaleString('en-US')} penya, ${minutes} min left`);
      if (prop?.icon) { const icon = this.doc.createElement('img'); icon.src = this.art.url(prop.icon); icon.alt = ''; button.append(icon); }
      else button.append('?');
      if (item.count > 1) { const count = this.doc.createElement('span'); count.className = 'shop-buyback-count'; count.textContent = String(item.count); button.append(count); }
      const left = this.doc.createElement('span'); left.className = 'shop-buyback-left'; left.textContent = `${minutes}m`; button.append(left);
      button.addEventListener('mouseenter', () => this.showDetails(item, button, false, entry.price));
      button.addEventListener('mouseleave', () => this.hideDetails());
      button.addEventListener('focus', () => this.showDetails(item, button, false, entry.price));
      button.addEventListener('blur', () => this.hideDetails());
      button.addEventListener('click', () => {
        this.selectBuyback(entry);
        if (isPhone(this.doc)) this.showDetails(item, this.frame.body.querySelector<HTMLElement>(`[data-buyback-key="${entry.key}"]`) ?? button, true, entry.price);
      });
      list.append(button);
    }
  }

  private selectBuyback(entry: ShopBuybackEntry): void {
    this.selection = { kind: 'buyback', tab: BUYBACK_TAB, id: entry.key, itemId: entry.item.itemId };
    this.quantity.value = String(entry.item.count);
    for (const cell of this.frame.body.querySelectorAll<HTMLElement>('[data-buyback-key]')) cell.classList.toggle('is-selected', Number(cell.dataset.buybackKey) === entry.key);
    this.drawPrice(); this.setStatus('');
    if (this.pad !== null) { this.pad = null; this.draw(); } else this.drawCount();
  }

  /** Buy on a chosen sale: the client's own checks (penya, room), one box, then the packet; the World decides. */
  private buyBack(own: OwnState, selection: Selection): void {
    if (this.pending !== null || this.run !== null) { this.setStatus('Waiting for the previous request.'); return; }
    const entry = this.liveBuybacks().find((e) => e.key === selection.id);
    const prop = entry && this.data.itemProps.get(entry.item.itemId);
    if (entry === undefined || prop === undefined) { this.selection = null; this.feedback('This item is no longer available.'); this.draw(); return; }
    if (own.gold < entry.price) { this.alert('TID_DIAG_0009', 'Not enough Penya.'); return; }
    if (this.roomFor(own, entry.item.itemId, prop.packMax) < entry.item.count) { this.feedback('Your inventory is full.'); return; }
    const go = (): void => {
      const fresh = this.own();
      if (!this.check() || fresh === undefined || this.pending !== null) return;
      if (!this.liveBuybacks().some((e) => e.key === entry.key)) { this.feedback('This item is no longer available.'); return; }
      if (fresh.gold < entry.price) { this.alert('TID_DIAG_0009', 'Not enough Penya.'); return; }
      try {
        // custom (2026-12-08): Quick Sell's buy-back, with no vendor
        if (this.quick) this.actions.quickBuyback?.(entry.key); else this.actions.buyback?.(entry.key);
        this.pending = performance.now(); this.setStatus('');
      }
      catch (error) { this.feedback(error instanceof Error ? error.message : 'Shop request failed.'); }
    };
    if (this.actions.confirm === undefined) go();
    else this.actions.confirm(buybackQuestion(prop.name, entry.item.count, entry.price), go);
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
