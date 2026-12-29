// custom (owner 2026-12-29): the Combine window (docs/2026-12-29-combine-stone.md), built as the transfer windows
// (transferWindow.ts): "two blessed fashion pieces into one piece with both blessing lines, with a third slot for a new item,
// the Combine Stone".
//
// It opens when a Combine Stone is double-clicked in the bag (a phone's tap and Use), the stone going into its slot by itself.
// Three slots in a row, each with its name under it: Main (the piece that is kept), Second (the piece that is used up) and
// Stone. Under them what the Main piece holds, what the Second holds, and what Main holds after; Combine and Cancel. Pieces go
// in by a drop from the bag, or a double-click (a phone's tap) on a bag item while it is open: the first into Main, the next
// into Second. A right click (a phone's tap) on Main or Second takes the piece out. Combine asks Yes/No first (no "Don't ask
// again": a piece is used up each time). The window stays open after a combine, with both piece slots empty; a used-up stone
// stack closes it. The World server's patch (outer repo, combine-stone, `CDPSrvr::OnCombineBlessing`) checks it all again,
// uses the stone, removes the second piece and gives the main piece both lines. A World server without the patch ignores the
// press: Combine works again after two seconds and nothing changed.
//
// custom (owner 2026-12-29, "add instructions on how it works like a button for info beside x button"): the title bar has the
// "?" of Neuz's windows (ButtWndHelp.tga, WTBID_HELP) left of its X, 16 px apart as CWndTitleBar::Replace puts them. A press
// shows the How it works box (`HELP`: the steps, the rules, where the stone drops), a second press or its Close hides it, and
// it goes with the Combine window. It only reads: nothing in the slots changes. A PC shows the box beside the window (right
// of it, else left, else in the middle), so the button stays in reach; a phone where its windows go, over the panel and the bag.

import type { WebItemProp } from '@flyffweb/formats';
import { textButton } from '../hud/numpad';
import { themeUrl } from '../hud/art';
import { ResWindow } from '../hud/resWindow';
import { COMBINE_CONFIRM, COMBINE_HELP, combineLayout } from './itemWindowLayouts';
import { awakeningLines } from './itemTooltip';
import { slotTooltip } from './npcWindowKit';
import { drawIcon, takeDrops } from './upgradeNpcWindows';
import { combinePairRefusal, combineRefusal, combineSecondRefusal, combineSlotRefusal, isCombineStone } from './combineRules';
import type { CombinePiece, CombineRefusal } from './combineRules';
import type { TransferHost } from './transferWindow';

export interface CombineHost extends Omit<TransferHost, 'sendTransfer'> {
  sendCombine(stoneId: number, mainId: number, secondId: number): void;
}

/** A press waits for its answer (the Main piece's blessing changing) this long at most before Combine works again. */
const LOCK_MS = 2000;
/** The three slots, in the row's order: Main, Second, the stone. */
const SLOT_IDS = ['WIDC_STATIC5', 'WIDC_STATIC6', 'WIDC_STATIC7'] as const;
const MAIN = 0, SECOND = 1, STONE = 2;
const NONE = 'No blessing';
/** The gap between the Combine window and its How it works box (the Awakening Info window's). */
const HELP_GAP = 4;
/** The title bar's buttons: 16 px apart (`CWndTitleBar::Replace`), ButtWndHelp.tga's states 15 x 14 as the X's. */
const TITLE_BUTTON_STEP = 16;
/** What the info button shows: how to use the stone, its rules (the World's, combineRules.ts) and where it drops. */
export const HELP = [
  'Joins the blessings of two fashion pieces into one.',
  '',
  'How to use it',
  '1. Put the piece to keep in Main.',
  '2. Put the piece to use up in Second.',
  '3. Press Combine, then Yes.',
  '',
  'Main keeps its look and its own stats, and gets both blessings. Put the better piece in Main.',
  'Second and 1 Combine Stone are used up. It always works.',
  '',
  'Rules',
  '- Same kind only: suit with suit, hat with hat.',
  '- Each piece must hold exactly one blessing.',
  '- A combined piece cannot be combined again.',
  '- Pieces must be in your bag: not worn, not expired.',
  '- A locked piece cannot go in Second.',
  '- Everything on Second is lost with it, its cards too.',
  '- A combined piece takes no Scroll of Blessing. Remove its blessings at the NPC first (Remove Premium Item Blessing).',
  '',
  'Drops: World Boss, Coral Isle (Hard). No shop sells it.',
].join('\n');

export class CombineWindow {
  private window: ResWindow | null = null;
  private confirm: ResWindow | null = null;
  /** The How it works box of the info button. */
  private help: ResWindow | null = null;
  /** Main, Second and the stone (bag object ids). */
  private readonly slots: Array<number | null> = [null, null, null];
  /** A phone's bag this window opened, closed again with it (as the transfer windows'). */
  private openedBag = false;
  /** A press sent: Combine waits until what Main holds differs from `before`, or `until`. */
  private lock: { before: string; until: number } | null = null;
  /** What `draw` last drew from. */
  private drawn = '';
  private combineButton: HTMLButtonElement | null = null;
  private mainBox: HTMLElement | null = null;
  private secondBox: HTMLElement | null = null;
  private afterBox: HTMLElement | null = null;

  constructor(private readonly host: CombineHost) {}

  get isOpen(): boolean {
    return this.window?.isOpen === true;
  }

  /**
   * The use of the bag item `objectId`: the window with the stone in its slot when it is a Combine Stone (a second use while
   * open swaps the slot's stone); false for any other item.
   */
  open(objectId: number): boolean {
    const item = this.host.own()?.inventory?.get(objectId);
    if (item === undefined || !isCombineStone(item.itemId)) return false;
    if (this.isOpen) {
      if (this.slots[STONE] !== objectId && this.host.reserved(objectId) === 0) this.set(STONE, objectId);
      this.draw();
      return true;
    }
    const window = this.make();
    this.openedBag = this.host.mobile?.() === true && this.host.bagOpen?.() === false;
    this.host.openBag();
    this.lock = null;
    this.set(STONE, objectId);
    this.draw();
    window.open();
    return true;
  }

  close(): void {
    this.window?.close();
  }

  /** The bag closed: the window goes with it (as the transfer windows). */
  dismiss(): void {
    this.close();
  }

  /** A bag item double-clicked (a phone's tap) while open: Main first, then Second (a full window replaces Second's piece). */
  take(objectId: number): void {
    const prop = this.propOf(objectId);
    if (prop === undefined) return;
    if (isCombineStone(prop.id)) this.takeAt(STONE, objectId);
    else this.takeAt(this.slots[MAIN] === null ? MAIN : SECOND, objectId);
  }

  /** The rules of slot `slot`: the stone its own kind; Main and Second a blessed fashion piece, the two of one kind. */
  takeAt(slot: 0 | 1 | 2, objectId: number): void {
    const piece = this.pieceOf(objectId);
    if (!this.host.own() || piece === null || this.host.reserved(objectId) > 0) return;
    if ((slot === STONE) !== isCombineStone(piece.prop.id)) {
      this.host.say('TID_SBEVE_NOTUSEITEM');
      return;
    }
    if (slot !== STONE) {
      const other = this.pieceOf(this.slots[slot === MAIN ? SECOND : MAIN] ?? null);
      const refused = combineSlotRefusal(piece)
        ?? (slot === SECOND ? combineSecondRefusal(piece) : null)
        ?? (other === null ? null : slot === MAIN ? combinePairRefusal(piece, other) : combinePairRefusal(other, piece));
      if (refused !== null) {
        this.say(refused);
        return;
      }
    }
    this.set(slot, objectId);
    this.draw();
  }

  /**
   * Each frame while open: a used-up stone stack closes the window; the lock ends when what Main holds changed (the answer:
   * both pieces leave their slots, the second one is gone) or its time ran out (a World server without the patch: nothing
   * changed, the pieces stay); a slot whose bag item went or no longer fits is emptied; drawn again when any of that moved.
   */
  update(): void {
    if (!this.isOpen) return;
    const stone = this.slots[STONE] === null ? undefined : this.host.own()?.inventory?.get(this.slots[STONE]!);
    if (stone === undefined || stone.count <= 0 || !isCombineStone(stone.itemId)) {
      this.close();
      return;
    }
    if (this.lock !== null) {
      if (this.holding(this.slots[MAIN] ?? null) !== this.lock.before) {
        this.lock = null;
        this.set(MAIN, null);
        this.set(SECOND, null);
      } else if (this.host.now() >= this.lock.until) this.lock = null;
    }
    if (this.key() === this.drawn) return;
    for (const slot of [MAIN, SECOND]) {
      const piece = this.pieceOf(this.slots[slot] ?? null);
      if (piece === null || combineSlotRefusal(piece) !== null) this.set(slot, null);
    }
    this.draw();
  }

  /** Combine pressed (or Yes in its box, `confirmed`): the pieces checked, then the box or the packet. */
  private press(confirmed = false): void {
    if (this.lock !== null) return;
    const main = this.pieceOf(this.slots[MAIN] ?? null), second = this.pieceOf(this.slots[SECOND] ?? null);
    const refused = combineRefusal(main, second);
    if (refused !== null || main === null || second === null) {
      if (refused !== null) this.say(refused);
      return;
    }
    const stone = this.slots[STONE] ?? null;
    if (stone === null || (this.host.own()?.inventory?.get(stone)?.count ?? 0) <= 0) return;
    if (!confirmed) {
      this.makeConfirm().open();
      return;
    }
    this.host.sendCombine(stone, main.objectId, second.objectId);
    this.lock = { before: this.holding(main.objectId), until: this.host.now() + LOCK_MS };
    this.draw();
  }

  private make(): ResWindow {
    if (this.window !== null) {
      this.attach(this.window.element);
      return this.window;
    }
    const doc = this.host.ui.doc;
    const window = new ResWindow(combineLayout, this.host.ui.art, doc);
    // `hud-jewel`: a phone shows it as the jewel windows' panel beside the bag (style.css)
    window.frame.element.classList.add('hud-combine', 'hud-jewel');
    SLOT_IDS.forEach((id, slot) => {
      const box = window.control(id).parentElement!;
      box.dataset.slot = String(slot);
      takeDrops(box, (objectId) => this.takeAt(slot as 0 | 1 | 2, objectId));
      if (slot === STONE) return;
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
    const button = textButton(doc, 'Combine', () => this.press(), 'combine', 'combine');
    button.classList.add('auto-word');
    window.control('WIDC_COMBINE').append(button);
    this.combineButton = button;
    // each box's heading is the group bar's words; a phone hides the bars and shows it as the box's first line (style.css)
    const panel = (id: string, heading: string): HTMLElement => {
      const lines = doc.createElement('div');
      lines.className = 'hud-combine-lines';
      lines.dataset.heading = heading;
      window.control(id).append(lines);
      return lines;
    };
    this.mainBox = panel('WIDC_MAIN', 'Main holds');
    this.secondBox = panel('WIDC_SECOND', 'Second holds');
    this.afterBox = panel('WIDC_AFTER', 'After');
    window.button('WIDC_CANCEL').onclick = () => window.close();
    // the info button: left of the X, on its line
    const close = window.frame.element.querySelector<HTMLElement>(':scope > .hud-window-close');
    if (close !== null) {
      const info = doc.createElement('button');
      info.type = 'button';
      info.className = 'hud-window-help';
      info.setAttribute('aria-label', 'How it works');
      info.title = 'How it works';
      info.style.left = `${parseInt(close.style.left, 10) - TITLE_BUTTON_STEP}px`;
      info.style.top = close.style.top;
      info.style.width = close.style.width;
      info.style.height = close.style.height;
      info.style.backgroundImage = themeUrl(this.host.ui.art, 'ButtWndHelp.tga');
      info.addEventListener('click', () => this.toggleHelp());
      // as the X: no part of the title bar's moving space
      info.addEventListener('pointerdown', (event) => event.stopPropagation());
      close.before(info);
    }
    window.onClose = () => {
      for (let i = 0; i < 3; i++) this.set(i, null);
      this.confirm?.close();
      this.help?.close();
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

  /** The Yes/No box: its words, Yes and No (no "Don't ask again": a combine uses a piece up each time). */
  private makeConfirm(): ResWindow {
    if (this.confirm !== null) {
      this.attach(this.confirm.element);
      return this.confirm;
    }
    const box = new ResWindow(COMBINE_CONFIRM, this.host.ui.art, this.host.ui.doc);
    box.frame.element.classList.add('hud-combine-confirm');
    box.setText('WIDC_TEXT1', 'The second piece and 1 Combine Stone are used up. The main piece gets both blessings. Combine?');
    box.button('WIDC_YES').onclick = () => {
      box.close();
      this.press(true);
    };
    box.button('WIDC_NO').onclick = () => box.close();
    this.confirm = box;
    this.attach(box.element);
    return box;
  }

  /** The info button pressed: the How it works box shown, or hidden when it is open. */
  private toggleHelp(): void {
    if (this.help?.isOpen === true) {
      this.help.close();
      return;
    }
    if (this.help === null) {
      const box = new ResWindow(COMBINE_HELP, this.host.ui.art, this.host.ui.doc);
      box.frame.element.classList.add('hud-combine-help');
      box.frame.overBag = true; // a phone: above the Combine panel and the open bag
      box.setText('WIDC_TEXT1', HELP);
      box.button('WIDC_CLOSE').onclick = () => box.close();
      this.help = box;
    }
    this.attach(this.help.element);
    this.help.open(this.besideWindow(this.help));
  }

  /** Right of the Combine window, else left of it, else centred (a phone puts the box in its own spot whatever this says). */
  private besideWindow(box: ResWindow): { x: number; y: number } | 'center' {
    const frame = this.window?.frame;
    if (frame === undefined) return 'center';
    const room = box.element.parentElement?.clientWidth ?? 0;
    const { x, y } = frame.position;
    const right = x + frame.scaledSize.width + HELP_GAP;
    if (room <= 0 || right + COMBINE_HELP.width <= room) return { x: right, y };
    if (x - HELP_GAP - COMBINE_HELP.width >= 0) return { x: x - HELP_GAP - COMBINE_HELP.width, y };
    return 'center';
  }

  private attach(element: HTMLElement): void {
    const layer = this.host.ui.layer();
    if (layer !== null && element.parentElement !== layer) layer.append(element);
  }

  private say(refusal: CombineRefusal): void {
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
  private pieceOf(objectId: number | null): CombinePiece | null {
    const own = this.host.own(), item = objectId === null ? undefined : own?.inventory?.get(objectId);
    const prop = item && this.host.props.get(item.itemId);
    if (!own || !item || !prop || objectId === null) return null;
    return { objectId, item, prop, worn: own.equipmentObjectIds.includes(objectId) };
  }

  /** What the piece at `objectId` holds, as one string (the lock's and the key's). */
  private holding(objectId: number | null): string {
    const item = objectId === null ? undefined : this.host.own()?.inventory?.get(objectId);
    return item === undefined ? '' : String(item.randomOption ?? 0n);
  }

  private key(): string {
    return `${this.host.own()?.inventoryRevision ?? -1}:${this.holding(this.slots[MAIN] ?? null)}:${this.holding(this.slots[SECOND] ?? null)}:${this.lock === null}`;
  }

  /** The blessing lines of the piece in `slot` (the tooltip's words); none for an empty slot. */
  private linesOf(slot: number): string[] {
    const piece = this.pieceOf(this.slots[slot] ?? null);
    return piece === null ? [] : awakeningLines(piece.item.randomOption, this.host.texts);
  }

  /** The slots' icons and tooltips, the three boxes of words, Combine's lock. */
  private draw(): void {
    const window = this.window;
    if (window === null) return;
    SLOT_IDS.forEach((id, slot) => {
      const box = window.control(id).parentElement!;
      drawIcon(this.host, box, this.propOf(this.slots[slot] ?? null));
      slotTooltip(this.host, box, this.slots[slot] ?? null);
      box.toggleAttribute('data-filled', this.slots[slot] !== null);
    });
    const doc = this.host.ui.doc;
    const fill = (box: HTMLElement | null, lines: string[]): void => box?.replaceChildren(...(lines.length > 0 ? lines : [NONE]).map((text) => {
      const row = doc.createElement('div');
      row.className = lines.length > 0 ? 'hud-combine-line' : 'hud-combine-line is-empty';
      row.textContent = text;
      return row;
    }));
    const main = this.linesOf(MAIN), second = this.linesOf(SECOND);
    fill(this.mainBox, main);
    fill(this.secondBox, second);
    fill(this.afterBox, [...main, ...second]); // After: the main piece's line, then the second's
    if (this.combineButton !== null) this.combineButton.disabled = this.lock !== null;
    this.drawn = this.key();
  }
}
