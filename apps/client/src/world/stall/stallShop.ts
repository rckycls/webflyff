// custom (owner 2026-12-16, vendor-stall): the stall's windows and what they send: a tap on a figure (walked to, as a
// seller of a shop is), today's shop window in a buyer's view with Buy and Add Offer, "Set up stall" from the shop's
// registering view, and My Stall. The World decides everything; this only asks and shows.

import { BAG_PLACES, VIP_STALL_HOURS, VIP_STALL_SLOTS } from '@flyffweb/protocol';
import type { InventoryItem, MyStall, StallFigure, StallGood, StallMessage, StallOp } from '@flyffweb/protocol';
import type { Vec3 } from '@flyffweb/formats';
import type { UiArt } from '../hud/art';
import type { CardButton } from '../hud/phoneItemCard';
import { MyStallWindow } from '../hud/stall/myStallWindow';
import { OfferPadWindow } from '../hud/stall/offerPad';
import type { Offer } from '../hud/stall/offerPad';
import { SetUpStallWindow } from '../hud/stall/setUpWindow';
import type { StallChoice } from '../hud/stall/setUpWindow';
import { BuyPadWindow, VendorWindow } from '../hud/vendor/vendorWindows';
import type { GameData } from '../gameData';
import type { OwnState } from '../OwnState';
import { STALL_KEEPERS } from '../items/stallKeepers';
import { itemIconOf, itemName } from '../pets/petStatus';
import { MAX_SHORT_STOPS, currencyCoins, shopSlot } from '../vendor/personalShop';
import {
  PAY_MAX, VENDOR_SLOTS, checkShopName, currencyName, inShopReach, payable, priceText,
} from '../vendor/vendorRules';
import type { Mover } from '../WorldState';
import type { StallBook } from './stallBook';

/** The slots and the hours a day of VIP 0 to 4; 0 hours is no limit (shared with the VIP page). */
const SLOTS: readonly number[] = VIP_STALL_SLOTS;
const HOURS: readonly number[] = VIP_STALL_HOURS;

/** What the stall asks of the world screen. */
export interface StallHost {
  doc: Document;
  art: UiArt;
  data: GameData;
  book: StallBook;
  send(op: StallOp): void;
  own(): OwnState | undefined;
  self(): Mover | undefined;
  /** A stall's figure on this map. */
  figure(stallId: number): StallFigure | undefined;
  vipLevel(): number;
  say(text: string): void;
  box(text: string, buttons: 'ok' | 'okCancel', onOk: () => void, onCancel?: () => void): void;
  /** The item card (hud/phoneItemCard.ts) by `anchor` with `buttons`; null hides it. */
  card(item: InventoryItem | null, cost: number, anchor: HTMLElement | null, buttons: readonly CardButton[], currency?: number): void;
  walkTo(pos: Vec3): void;
  stopWalk(): void;
  /** A window that keeps a shop from opening, today's shop window among them. */
  busy(): boolean;
  /** Today's shop while the own registers: the name typed and the slots filled; null when it is not. */
  registered(): { name: string; count: number } | null;
  /** The shop window goes, its saved list with it: its items are the stall's now. */
  closeShopWindow(): void;
  invalidNames(): readonly string[];
  wordChange(text: string): string;
  /** The chat line set to whisper `name`. */
  whisper(name: string): void;
}

export class StallShop {
  readonly window: VendorWindow;
  readonly buyPad: BuyPadWindow;
  readonly offerPad: OfferPadWindow;
  readonly setUpWindow: SetUpStallWindow;
  readonly mine: MyStallWindow;
  /** The stall whose items were asked for or are shown. */
  private shown: number | null = null;
  private goods: StallGood[] = [];
  private approaching: number | null = null;
  private shortStops = 0;
  private walkedLastStep = false;
  /** "Set up stall" was sent; the shop window closes once the stall stands. */
  private settingUp = false;
  private offerSlot = -1;

  constructor(private readonly host: StallHost) {
    const { doc, art, data } = host;
    const coins = currencyCoins(data);
    this.window = new VendorWindow(art, {
      ok: () => {}, cancel: () => this.window.close(), reset: () => {}, chat: () => {}, drop: () => {}, remove: () => {},
      setUpStall: () => {},
      buy: (slot) => this.startBuy(slot),
      tooltip: () => {},
      details: (slot, anchor) => this.details(slot, anchor),
    }, doc, coins);
    this.window.frame.onClose = () => this.closed();
    this.window.element.classList.add('hud-stall-shop');
    this.buyPad = new BuyPadWindow(art, (count) => this.buy(count), doc, coins);
    this.offerPad = new OfferPadWindow(art, (offer) => this.offer(offer), doc, coins);
    this.setUpWindow = new SetUpStallWindow(art, doc);
    this.mine = new MyStallWindow(art, {
      takeBack: (slot) => host.send({ op: 'takeBack', slot }),
      collect: () => host.send({ op: 'collect' }),
      takeDown: () => host.box('Take your stall down? Unsold items and money come back to you.', 'okCancel',
        () => host.send({ op: 'takeDown' })),
      openAgain: () => {
        this.settingUp = false; // a set up refused before: this is another stall's answer
        host.send({ op: 'open' });
      },
      whisper: (name) => host.whisper(name),
    }, data, doc);
  }

  /** What goes in the hud. */
  get elements(): HTMLElement[] {
    return [this.window.element, this.buyPad.element, this.offerPad.element, this.setUpWindow.element, this.mine.element];
  }

  /** A stall's window is open: no press in the world, as with a shop's. */
  get isOpen(): boolean {
    return this.window.isOpen;
  }

  // --- the figure ---

  /** A press on a stall's figure or sign: asks for its items in reach, else walks there first. True when either began. */
  press(stallId: number): boolean {
    this.approaching = null;
    const own = this.host.self();
    const figure = this.host.figure(stallId);
    if (own === undefined || figure === undefined || this.host.busy()) return false;
    if (this.window.isOpen && this.shown === stallId) return true;
    if (inShopReach(own.act.body.pos, figure.pos)) {
      if (!own.act.isFlying()) this.host.stopWalk();
      this.ask(stallId);
      return true;
    }
    if (own.act.isFlying() || own.act.isDie()) return false;
    this.approaching = stallId;
    this.shortStops = 0;
    this.walkedLastStep = false;
    this.host.walkTo(figure.pos);
    return true;
  }

  cancelApproach(): void {
    this.approaching = null;
  }

  /** Each rules step: the walk to a stall, ended as the walk to a seller's is (`PersonalShop.stepApproach`). */
  step(): void {
    if (this.settingUp && this.host.registered() === null) this.settingUp = false; // the shop window went: nothing to close
    const id = this.approaching;
    if (id === null) return;
    const own = this.host.self();
    const figure = this.host.figure(id);
    if (own === undefined || figure === undefined || own.act.isDie() || own.act.isFlying() || this.host.busy()) {
      this.approaching = null;
      return;
    }
    if (inShopReach(own.act.body.pos, figure.pos)) {
      this.approaching = null;
      this.host.stopWalk();
      this.ask(id);
      return;
    }
    const dest = own.dest;
    if (dest !== null) {
      // a walk somewhere else took over
      const elsewhere = dest.pos != null
        ? Math.abs(dest.pos[0] - figure.pos[0]) > 0.5 || Math.abs(dest.pos[2] - figure.pos[2]) > 0.5
        : dest.targetId != null;
      if (elsewhere) this.approaching = null;
      else this.walkedLastStep = true;
      return;
    }
    if (this.walkedLastStep && ++this.shortStops > MAX_SHORT_STOPS) { this.approaching = null; return; }
    this.walkedLastStep = false;
    this.host.walkTo(figure.pos);
  }

  /** The player moved: the stall's window goes. */
  moved(): void {
    if (this.window.isOpen) this.window.close();
  }

  private ask(stallId: number): void {
    if (this.window.isOpen) this.window.close();
    this.shown = stallId;
    this.host.send({ op: 'view', stallId });
  }

  // --- what the World says ---

  apply(message: StallMessage): void {
    switch (message.type) {
      case 'stallItems': if (message.stallId === this.shown) this.show(message.owner, message.title, message.goods); break;
      case 'stallRemove':
        if (this.approaching === message.stallId) this.approaching = null;
        if (this.shown !== message.stallId) break;
        if (this.window.isOpen) this.window.close();
        else this.shown = null;
        break;
      case 'stallMine': this.mineCame(message.mine); break;
      case 'stallMessage': this.host.say(message.text); break;
      case 'stallNews':
        // a sale has the World's own line
        if (message.news === 'offer') this.host.say('You have a new offer on your stall. See My Stall.');
        if (this.mine.isOpen) {
          this.host.book.seen();
          if (message.news === 'offer') this.host.send({ op: 'mine' });
        }
        break;
      default: break;
    }
  }

  private mineCame(mine: MyStall): void {
    if (this.mine.isOpen) this.mine.set(mine);
    // the stall stands and the registered items left the shop: it took them
    if (this.settingUp && mine.state === 'open' && (this.host.registered()?.count ?? 0) === 0) {
      this.settingUp = false;
      this.host.closeShopWindow();
    }
  }

  private show(owner: string, title: string, goods: readonly StallGood[]): void {
    this.goods = [...goods];
    this.host.card(null, 0, null, []);
    if (!this.window.isOpen) {
      this.window.setMode(false, title, false);
      this.window.setTitle(`${owner}'s stall`);
      this.window.setOpen(false);
      this.window.setHint('Tap an item to see it, then Buy or Add Offer.');
      this.window.cardOnClick = true;
    }
    const views = Array.from({ length: VENDOR_SLOTS }, (_, slot) => {
      const good = this.goods.find((g) => g.slot === slot);
      return good === undefined ? null : shopSlot(this.host.data, good.item, good.count, good.price, good.currency);
    });
    this.window.setSlots(views);
    if (!this.window.isOpen) this.window.open('center');
    this.window.frame.raise();
    if (this.buyPad.isOpen && !this.goodAt(this.buyPad.slot)) this.buyPad.close();
    if (this.offerPad.isOpen && !this.goodAt(this.offerSlot)) this.offerPad.close();
  }

  private closed(): void {
    this.shown = null;
    this.goods = [];
    this.buyPad.close();
    this.offerPad.close();
    this.host.card(null, 0, null, []);
  }

  // --- buying and offering ---

  private goodAt(slot: number): StallGood | undefined {
    return this.goods.find((good) => good.slot === slot);
  }

  private details(slot: number, anchor: HTMLElement): void {
    const good = this.goodAt(slot);
    if (good === undefined) { this.host.card(null, 0, null, []); return; }
    this.host.card(good.item, good.price, anchor, [
      { action: 'buy', label: 'Buy', run: () => this.startBuy(slot) },
      { action: 'offer', label: 'Add Offer', run: () => this.startOffer(slot) },
    ], good.currency);
  }

  private startBuy(slot: number): void {
    const good = this.goodAt(slot);
    if (good === undefined) return;
    this.host.card(null, 0, null, []);
    this.offerPad.close();
    this.buyPad.open(slot, good.count, good.price, good.currency);
  }

  /** The buy keypad's OK: the money checked as a shop's purchase is, then the slot and the item asked for. */
  buy(count: number): void {
    const good = this.goodAt(this.buyPad.slot);
    if (this.shown === null || good === undefined || count < 1) return;
    const pieces = Math.min(count, good.count, 32767);
    const total = good.price * pieces;
    const own = this.host.own();
    const bag = own?.inventory?.values() ?? [];
    let refusal: string | null = null;
    if (good.currency) {
      if (total > PAY_MAX) refusal = `At most ${priceText(PAY_MAX, good.currency)} can be paid in one purchase.`;
      else if (payable(bag, good.currency) < total) refusal = `You do not have enough ${currencyName(good.currency)}.`;
    } else if ((own?.gold ?? 0) < total) {
      refusal = this.host.data.texts.get('TID_GAME_LACKMONEY')?.text ?? 'You do not have enough Penya.';
    }
    if (refusal !== null) { this.host.box(refusal, 'ok', () => {}); return; }
    this.host.send({
      op: 'buy', stallId: this.shown, slot: good.slot, itemId: good.item.itemId, count: pieces, price: good.price,
      currency: good.currency,
    });
    this.buyPad.close();
  }

  private startOffer(slot: number): void {
    const good = this.goodAt(slot);
    if (good === undefined) return;
    this.host.card(null, 0, null, []);
    this.buyPad.close();
    this.offerSlot = slot;
    const prop = this.host.data.itemProps.get(good.item.itemId);
    this.offerPad.open(prop === undefined ? `#${good.item.itemId}` : itemName(good.item, prop, this.host.data), good.price, good.currency);
  }

  private offer(offer: Offer): void {
    const good = this.goodAt(this.offerSlot);
    if (this.shown === null || good === undefined) { this.offerPad.close(); return; }
    this.host.send({ op: 'offer', stallId: this.shown, slot: good.slot, itemId: good.item.itemId, ...offer });
    this.offerPad.close();
  }

  // --- setting up ---

  canSetUp(): boolean {
    const vip = this.host.vipLevel();
    return vip >= 1 && vip <= 4;
  }

  /** "Set up stall" of the shop's registering view. */
  setUp(): void {
    if (!this.canSetUp()) return;
    const vip = this.host.vipLevel();
    const registered = this.host.registered();
    if (registered === null) return;
    const refuse = (text: string): void => this.host.box(text, 'ok', () => {});
    if (registered.count === 0) { refuse('Register the items to sell first.'); return; }
    const slots = SLOTS[vip]!;
    if (registered.count > slots) { refuse(`A VIP ${vip} stall holds up to ${slots} items.`); return; }
    const name = checkShopName(registered.name, this.host.invalidNames(), (text) => this.host.wordChange(text));
    if (!name.ok) {
      const english = name.box === 'TID_DIAG_0020' ? 'Character name is not allowed.' : 'The name must be 6 to 18 characters long.';
      refuse(this.host.data.texts.get(name.box)?.text ?? english);
      return;
    }
    const hours = HOURS[vip]! === 0 ? 'open until you close it' : `${HOURS[vip]} hours a day`;
    const items = `${registered.count} item${registered.count === 1 ? '' : 's'}`;
    this.setUpWindow.open(
      `Your ${items} will move to a stall standing where you are now. VIP ${vip}: up to ${slots} items, ${hours}. Set up the stall?`,
      this.looks(),
      (avatarItem) => {
        this.settingUp = true;
        this.host.send({ op: 'setUp', title: name.name, avatarItem });
      });
  }

  /** The own look, and each stall keeper item of the bag (worn things are no bag items). */
  private looks(): StallChoice[] {
    const choices: StallChoice[] = [{ item: 0, name: 'My own look', icon: null }];
    const own = this.host.own();
    for (const item of own?.inventory?.values() ?? []) {
      if (!STALL_KEEPERS.includes(item.itemId) || choices.some((c) => c.item === item.itemId)) continue;
      const bagSlot = own?.inventorySlots?.indexOf(item.objectId);
      if (bagSlot !== undefined && bagSlot >= BAG_PLACES) continue;
      const prop = this.host.data.itemProps.get(item.itemId);
      choices.push({ item: item.itemId, name: prop?.name ?? `#${item.itemId}`, icon: itemIconOf(item, prop) });
    }
    return choices;
  }

  // --- My Stall ---

  toggleMine(): void {
    if (this.mine.isOpen) { this.mine.close(); return; }
    this.mine.open();
    this.mine.set(this.host.book.mine());
    this.host.book.seen();
    this.host.send({ op: 'mine' });
  }

  /** A new world, or the screen gone: everything shut. */
  reset(): void {
    this.approaching = null;
    this.settingUp = false;
    this.window.close();
    this.closed();
    this.setUpWindow.close();
    this.mine.close();
  }
}
