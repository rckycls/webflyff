// custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows (docs/2026-12-21-transfer-scrolls.md), built
// as the Awaken window (awakenWindow.ts): "Scroll of Transfer Piercing should open a window to transfer piercing to the same
// item kind, any weapon to any weapon, suit to suit, wings to wings; Scroll of Transfer Awakening (Same Kind) the awakening
// from one item to another of the same kind, sword to sword, axe to axe, helmet to helmet, suit to suit, shield to shield".
//
// It opens when the scroll is double-clicked in the bag (a phone's tap and Use; the Start menu has no line), the scroll
// going into the Scroll row by itself. Rows Scroll, From and To; at the right what the From item holds and what the To item
// holds now; Transfer and Cancel. Items go in by a drop from the bag, or a double-click (a phone's tap) on a bag item while it
// is open: the first into From, the next into To. A right click (a phone's tap) on From or To takes the item out. Transfer asks
// Yes/No first, in words that say To's own piercing / awakening is replaced and From's is emptied (no "Don't ask again"). The
// window stays open after a transfer; a used-up scroll stack closes it. The World server's patch (outer repo, transfer-scrolls,
// `CDPSrvr::OnTransferWindow`) checks it all again, uses the scroll and moves the piercing or the awakening.

import type { WebItemProp } from '@flyffweb/formats';
import type { InventoryItem } from '@flyffweb/protocol';
import type { UiArt } from '../hud/art';
import { textButton } from '../hud/numpad';
import { ResWindow } from '../hud/resWindow';
import type { OwnState } from '../OwnState';
import { TRANSFER_CONFIRM, transferLayout } from './itemWindowLayouts';
import { awakeningLines } from './itemTooltip';
import type { TooltipData } from './itemTooltip';
import { slotTooltip } from './npcWindowKit';
import { drawIcon, takeDrops } from './upgradeNpcWindows';
import { TRANSFER_AWAKEN, TRANSFER_PIERCE } from './newScrolls';
import { pairRefusal, slotRefusal, socketsOf, transferModeOf, transferRefusal } from './transferRules';
import type { TransferMode, TransferPiece, TransferRefusal } from './transferRules';

/** A press waits for its answer (the From item's piercing or awakening changing) this long at most before Transfer works again. */
const LOCK_MS = 2000;
/** The three slots: the scroll, From, To. */
const SLOT_IDS = ['WIDC_STATIC5', 'WIDC_STATIC6', 'WIDC_STATIC7'] as const;
const SCROLL = 0, FROM = 1, TO = 2;

/** Each mode's words: the window's title, its group bar, the scroll's item id, and what is moved. */
const MODES: Record<TransferMode, { title: string; heading: string; scroll: number; noun: string; fromEmpty: string; toEmpty: string }> = {
  pierce: {
    title: 'Transfer Piercing', heading: 'Move Piercing', scroll: TRANSFER_PIERCE, noun: 'piercing',
    fromEmpty: 'No piercing slots', toEmpty: 'No piercing slots',
  },
  awaken: {
    title: 'Transfer Awakening', heading: 'Move Awakening', scroll: TRANSFER_AWAKEN, noun: 'awakening',
    fromEmpty: 'Not awakened', toEmpty: 'Not awakened',
  },
};

export interface TransferHost {
  own(): OwnState | undefined;
  /** A slot's item tooltip (`slotTooltip`, npcWindowKit.ts). */
  tooltip?(item: InventoryItem | null, anchor: HTMLElement | null, within: HTMLElement | null): void;
  props: ReadonlyMap<number, WebItemProp>;
  /** The client texts, for the awakening's words (the tooltip's). */
  texts: TooltipData['texts'];
  /** A V15 line in its TID's colour. */
  say(tid: string): void;
  /** One of the window's own lines (no TID has these words). */
  sayText(text: string): void;
  /** The bag holds a piece of `objectId` (`SetExtra( +1 )`) or lets one go. */
  reserve(objectId: number, on: boolean): void;
  reserved(objectId: number): number;
  openBag(): void;
  sendTransfer(scrollId: number, fromId: number, toId: number): void;
  now(): number;
  /** A phone, where a tap on a slot takes its item out (the desktop's right click). */
  mobile?(): boolean;
  bagOpen?(): boolean;
  closeBag?(): void;
  ui: { art: UiArt; doc: Document; layer(): HTMLElement | null };
}

export class TransferWindow {
  private window: ResWindow | null = null;
  private confirm: ResWindow | null = null;
  /** The scroll, From and To (bag object ids). */
  private readonly slots: Array<number | null> = [null, null, null];
  /** A phone's bag this window opened, closed again with it (as Awaken's). */
  private openedBag = false;
  /** A press sent: Transfer waits until what From holds differs from `before`, or `until`. */
  private lock: { before: string; until: number } | null = null;
  /** What `draw` last drew from. */
  private drawn = '';
  private transferButton: HTMLButtonElement | null = null;
  private fromBox: HTMLElement | null = null;
  private toBox: HTMLElement | null = null;

  constructor(private readonly host: TransferHost, readonly mode: TransferMode) {}

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /** Opens with the bag's scroll `scrollId` in the Scroll row (a second use of a scroll while open swaps the row's). */
  open(scrollId: number): void {
    if (this.isOpen) {
      if (this.slots[SCROLL] !== scrollId && this.host.reserved(scrollId) === 0) this.set(SCROLL, scrollId);
      this.draw();
      return;
    }
    const window = this.make();
    this.openedBag = this.host.mobile?.() === true && this.host.bagOpen?.() === false;
    this.host.openBag();
    this.lock = null;
    this.set(SCROLL, scrollId);
    this.draw();
    window.open();
  }

  close(): void {
    this.window?.close();
  }

  /** The bag closed: the window goes with it (as Awaken). */
  dismiss(): void {
    this.close();
  }

  /** A bag item double-clicked (a phone's tap) while open: From first, then To (a full window replaces To's item). */
  take(objectId: number): void {
    const prop = this.propOf(objectId);
    if (prop === undefined) return;
    if (prop.id === MODES[this.mode].scroll) this.takeAt(SCROLL, objectId);
    else this.takeAt(this.slots[FROM] === null ? FROM : TO, objectId);
  }

  /** The rules of slot `slot`: the scroll its own kind; From and To an item of the mode's kinds, the two of one kind. */
  takeAt(slot: 0 | 1 | 2, objectId: number): void {
    const piece = this.pieceOf(objectId), prop = this.propOf(objectId);
    if (!this.host.own() || piece === null || prop === undefined || this.host.reserved(objectId) > 0) return;
    if (slot === SCROLL) {
      if (prop.id !== MODES[this.mode].scroll) {
        this.host.say('TID_SBEVE_NOTUSEITEM');
        return;
      }
      this.set(SCROLL, objectId);
    } else {
      if (transferModeOf(prop.id) !== null) {
        this.host.say('TID_SBEVE_NOTUSEITEM');
        return;
      }
      const own = slotRefusal(this.mode, piece);
      const other = this.pieceOf(this.slots[slot === FROM ? TO : FROM] ?? null);
      const pair = own === null && other !== null ? (slot === FROM ? pairRefusal(this.mode, piece, other) : pairRefusal(this.mode, other, piece)) : null;
      const refused = own ?? pair;
      if (refused !== null) {
        this.say(refused);
        return;
      }
      this.set(slot, objectId);
    }
    this.draw();
  }

  /**
   * Each frame while open: a slot whose bag item went (or a Scroll row whose stack is used up: the window closes) or no longer
   * fits is emptied, the lock ends when what From holds changed (the answer) or its time ran out, and the window is drawn
   * again when any of that moved.
   */
  update(): void {
    if (!this.isOpen) return;
    const scroll = this.slots[SCROLL] === null ? undefined : this.host.own()?.inventory?.get(this.slots[SCROLL]!);
    if (scroll === undefined || scroll.count <= 0 || scroll.itemId !== MODES[this.mode].scroll) {
      this.close();
      return;
    }
    if (this.lock !== null && (this.holding(this.slots[FROM]) !== this.lock.before || this.host.now() >= this.lock.until)) this.lock = null;
    if (this.key() === this.drawn) return;
    for (const slot of [FROM, TO]) {
      const piece = this.pieceOf(this.slots[slot] ?? null);
      if (piece === null || slotRefusal(this.mode, piece) !== null) this.set(slot, null);
    }
    this.draw();
  }

  /** Transfer pressed (or Yes in its box, `confirmed`): the pieces checked, then the box or the packet. */
  private press(confirmed = false): void {
    if (this.lock !== null) return;
    const from = this.pieceOf(this.slots[FROM] ?? null), to = this.pieceOf(this.slots[TO] ?? null);
    const refused = transferRefusal(this.mode, from, to);
    if (refused !== null || from === null || to === null) {
      if (refused !== null) this.say(refused);
      return;
    }
    if (this.slots[SCROLL] === null || (this.host.own()?.inventory?.get(this.slots[SCROLL]!)?.count ?? 0) <= 0) return;
    if (!confirmed) {
      this.ask(from, to);
      return;
    }
    this.host.sendTransfer(this.slots[SCROLL]!, from.objectId, to.objectId);
    this.lock = { before: this.holding(from.objectId), until: this.host.now() + LOCK_MS };
    this.draw();
  }

  private ask(from: TransferPiece, to: TransferPiece): void {
    const box = this.makeConfirm();
    const scroll = MODES[this.mode];
    const noun = scroll.noun, scrollName = this.propOf(this.slots[SCROLL]!)?.name ?? scroll.title;
    box.setText('WIDC_TEXT1', `Move the ${noun} of ${from.prop.name} to ${to.prop.name}? `
      + `${to.prop.name}'s own ${noun} is replaced and ${from.prop.name} is left with none. It uses 1 ${scrollName}.`);
    box.open();
  }

  private make(): ResWindow {
    if (this.window !== null) {
      this.attach(this.window.element);
      return this.window;
    }
    const doc = this.host.ui.doc;
    const words = MODES[this.mode];
    const window = new ResWindow(transferLayout(words.title, words.heading), this.host.ui.art, doc);
    // `hud-jewel`: a phone shows it as the jewel windows' panel beside the bag (style.css)
    window.frame.element.classList.add('hud-transfer', 'hud-jewel', `hud-transfer-${this.mode}`);
    SLOT_IDS.forEach((id, slot) => {
      const box = window.control(id).parentElement!;
      box.dataset.slot = String(slot);
      takeDrops(box, (objectId) => this.takeAt(slot as 0 | 1 | 2, objectId));
      if (slot === SCROLL) return;
      // a right click empties the slot; a phone's tap the same
      const empty = (): void => {
        this.set(slot, null);
        this.draw();
      };
      box.oncontextmenu = (event) => {
        event.preventDefault();
        empty();
      };
      box.onclick = () => { if (this.host.mobile?.() === true) empty(); };
    });
    const button = textButton(doc, 'Transfer', () => this.press(), 'transfer', 'transfer');
    button.classList.add('auto-word');
    window.control('WIDC_TRANSFER').append(button);
    this.transferButton = button;
    // each box's heading is the group bar's words; a phone hides the bars and shows it as the box's first line (style.css)
    const panel = (id: string, heading: string): HTMLElement => {
      const lines = doc.createElement('div');
      lines.className = 'hud-transfer-lines';
      lines.dataset.heading = heading;
      window.control(id).append(lines);
      return lines;
    };
    this.fromBox = panel('WIDC_FROM', 'From holds');
    this.toBox = panel('WIDC_TO', 'To holds now');
    window.button('WIDC_CANCEL').onclick = () => window.close();
    window.onClose = () => {
      for (let i = 0; i < 3; i++) this.set(i, null);
      this.confirm?.close();
      this.lock = null;
      this.drawn = '';
      if (this.openedBag) {
        this.openedBag = false;
        this.host.closeBag?.();
      }
    };
    this.window = window;
    this.attach(window.element);
    return window;
  }

  /** The Yes/No box: its words, Yes and No (no "Don't ask again": a transfer replaces something each time). */
  private makeConfirm(): ResWindow {
    if (this.confirm !== null) {
      this.attach(this.confirm.element);
      return this.confirm;
    }
    const box = new ResWindow(TRANSFER_CONFIRM, this.host.ui.art, this.host.ui.doc);
    box.frame.element.classList.add('hud-transfer-confirm');
    box.button('WIDC_YES').onclick = () => {
      box.close();
      this.press(true);
    };
    box.button('WIDC_NO').onclick = () => box.close();
    this.confirm = box;
    this.attach(box.element);
    return box;
  }

  private attach(element: HTMLElement): void {
    const layer = this.host.ui.layer();
    if (layer !== null && element.parentElement !== layer) layer.append(element);
  }

  private say(refusal: TransferRefusal): void {
    if ('tid' in refusal) this.host.say(refusal.tid);
    else this.host.sayText(refusal.text);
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

  /** The item in the bag at `objectId` with its row and whether it is worn, or null. */
  private pieceOf(objectId: number | null): TransferPiece | null {
    const own = this.host.own(), item = objectId === null ? undefined : own?.inventory?.get(objectId);
    const prop = item && this.host.props.get(item.itemId);
    if (!own || !item || !prop || objectId === null) return null;
    return { objectId, item, prop, worn: own.equipmentObjectIds.includes(objectId) };
  }

  /** What the item at `objectId` holds, as one string: its sockets and cards, or its awakening (the lock's and the key's). */
  private holding(objectId: number | null): string {
    const item = objectId === null ? undefined : this.host.own()?.inventory?.get(objectId);
    return item === undefined ? '' : this.mode === 'pierce' ? socketsOf(item).join(',') : String(item.randomOption ?? 0n);
  }

  private key(): string {
    return `${this.host.own()?.inventoryRevision ?? -1}:${this.holding(this.slots[FROM] ?? null)}:${this.holding(this.slots[TO] ?? null)}:${this.lock === null}`;
  }

  /** The lines of what an item holds: the piercing's count and cards, or the awakening's lines (the tooltip's blue). */
  private linesOf(piece: TransferPiece | null, none: string): Array<{ text: string; empty: boolean }> {
    if (piece === null) return [];
    if (this.mode === 'pierce') {
      const sockets = socketsOf(piece.item);
      if (sockets.length === 0) return [{ text: none, empty: true }];
      return [
        { text: `Piercing slots: ${sockets.length}`, empty: false },
        ...sockets.map((card) => (card === 0 ? { text: '(empty slot)', empty: true } : { text: this.host.props.get(card)?.name ?? `Card ${card}`, empty: false })),
      ];
    }
    const lines = awakeningLines(piece.item.randomOption, this.host.texts);
    return lines.length > 0 ? lines.map((text) => ({ text, empty: false })) : [{ text: none, empty: true }];
  }

  /** The slots' icons and tooltips, the two boxes of words, Transfer's lock. */
  private draw(): void {
    const window = this.window;
    if (window === null) return;
    SLOT_IDS.forEach((id, slot) => {
      const box = window.control(id).parentElement!;
      drawIcon(this.host, box, this.propOf(this.slots[slot] ?? null));
      slotTooltip(this.host, box, this.slots[slot] ?? null);
      box.toggleAttribute('data-filled', this.slots[slot] !== null);
    });
    const doc = this.host.ui.doc, words = MODES[this.mode];
    const fill = (box: HTMLElement | null, slot: number, none: string): void => box?.replaceChildren(...this.linesOf(this.pieceOf(this.slots[slot] ?? null), none).map(({ text, empty }) => {
      const row = doc.createElement('div');
      row.className = empty ? 'hud-transfer-line is-empty' : 'hud-transfer-line';
      row.textContent = text;
      return row;
    }));
    fill(this.fromBox, FROM, words.fromEmpty);
    fill(this.toBox, TO, words.toEmpty);
    if (this.transferButton !== null) this.transferButton.disabled = this.lock !== null;
    this.drawn = this.key();
  }
}

/**
 * Both transfer windows as the world screen holds them: a scroll's use opens its own (the other closes), and a bag press, the
 * frame's update and the bag closing go to the one open.
 */
export class TransferWindows {
  readonly pierce: TransferWindow;
  readonly awaken: TransferWindow;

  constructor(private readonly host: TransferHost) {
    this.pierce = new TransferWindow(host, 'pierce');
    this.awaken = new TransferWindow(host, 'awaken');
  }

  get isOpen(): boolean {
    return this.pierce.isOpen || this.awaken.isOpen;
  }

  /** The use of the bag item `objectId`: its window when it is a transfer scroll; false for any other item. */
  open(objectId: number): boolean {
    const itemId = this.host.own()?.inventory?.get(objectId)?.itemId;
    const mode = itemId === undefined ? null : transferModeOf(itemId);
    if (mode === null) return false;
    (mode === 'pierce' ? this.awaken : this.pierce).close();
    (mode === 'pierce' ? this.pierce : this.awaken).open(objectId);
    return true;
  }

  take(objectId: number): void {
    (this.pierce.isOpen ? this.pierce : this.awaken).take(objectId);
  }

  update(): void {
    this.pierce.update();
    this.awaken.update();
  }

  dismiss(): void {
    this.pierce.dismiss();
    this.awaken.dismiss();
  }

  close(): void {
    this.pierce.close();
    this.awaken.close();
  }
}
