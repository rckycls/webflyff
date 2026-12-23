// custom (owner 2026-12-23): Bozman's Craft Accessory window, under his Craft Card. V15 has none. 10 Aurora pieces of one
// kind and 10 Craft Stones roll for one random Aurora accessory of that kind; a fail loses them. The left part has the three pieces to
// choose from (a broken ring, earring, necklace), how many of each and of Craft Stones the bag has, and the player's own chance (their VIP
// level's); the right part the kind's 4 accessories, and after a try what came out.
//
// Nothing is put in by hand: the World takes the materials from the bag (outer repo patches/2026-12-23-craft-accessory.patch,
// `CDPSrvr::OnCraftAccessory`) and decides everything; this window only shows the numbers (craftAccessoryRules.ts, a copy), sends
// CRAFT_ACCESSORY and shows the answer. It closes when the player moves (`NpcWindow.dismiss`).

import { CraftCardCode, vipLevelOf } from '@flyffweb/protocol';
import type { CraftAccessoryMessage } from '@flyffweb/protocol';
import { textButton } from '../hud/numpad';
import type { ResLayout } from '../hud/resWindow';
import type { ResWindow } from '../hud/resWindow';
import {
  AURORA_PIECES, AURORA_SETS, CRAFT_ACCESSORY_KINDS, CRAFT_ACCESSORY_PIECES, CRAFT_ACCESSORY_STONES, accessoriesOf, craftAccessoryChance,
} from './craftAccessoryRules';
import { CRAFT_STONE } from './craftCardRules';
import type { CraftCardHost } from './craftCardWindow';
import { NpcWindow, drawSlotIcon, slotBox } from './npcWindowKit';
import type { BagPress, NpcWindowHost } from './npcWindowKit';

export type CraftAccessoryHost = NpcWindowHost & Pick<CraftCardHost, 'authorization' | 'sayText' | 'confirm'>;

/** A press waits for its answer this long at most before Craft works again (an old World ignores the packet). */
const LOCK_MS = 3000;
const SLOT_PICTURE = 'WndChgElemItem.bmp';

export const CRAFT_ACCESSORY: ResLayout = {
  title: 'Craft Accessory', width: 448, height: 248,
  controls: [
    { kind: 'custom', id: 'WIDC_KINDS', rect: [16, 26, 266, 92] },
    { kind: 'static', id: 'WIDC_SLOT_STONE', rect: [16, 99, 48, 131], picture: SLOT_PICTURE },
    { kind: 'custom', id: 'WIDC_ST_STONE', rect: [56, 99, 266, 131] },
    { kind: 'custom', id: 'WIDC_INFO', rect: [16, 137, 266, 169] },
    { kind: 'custom', id: 'WIDC_ACTIONS', rect: [16, 175, 186, 205] },
    { kind: 'button', id: 'WIDC_CANCEL', rect: [194, 180, 266, 200], picture: 'ButtCancel.tga', label: 'Cancel', quarter: 72 },
    { kind: 'custom', id: 'WIDC_RESULT', rect: [280, 26, 428, 205], tile: 'WndEditTile00.tga' },
  ],
};

const wordOf = (kind: number): string => CRAFT_ACCESSORY_KINDS[kind]!.toLowerCase();

export class CraftAccessoryWindow extends NpcWindow {
  private npcId = 0;
  /** The piece chosen: 0 ring, 1 earring, 2 necklace. */
  private kind = 0;
  /** A press sent, not answered (and not timed out). */
  private sent = false;
  private lockTimer: ReturnType<typeof setTimeout> | null = null;
  /** The last try that ran, shown until the next one. */
  private result: CraftAccessoryMessage | null = null;
  private craftButton: HTMLButtonElement | null = null;
  private resultBox: HTMLElement | null = null;
  private kindButtons: HTMLButtonElement[] = [];
  /** What `draw` last showed of the bag, so `refresh` draws on a change only. */
  private drawn = '';

  constructor(protected override readonly host: CraftAccessoryHost) {
    super(host);
  }

  /** Bozman's "Craft Accessory" entry: the window, for this NPC. */
  openAt(npcId: number): boolean {
    this.npcId = npcId;
    return this.open();
  }

  get state(): { kind: number; sent: boolean; result: CraftAccessoryMessage | null } {
    return { kind: this.kind, sent: this.sent, result: this.result };
  }

  protected layout(): ResLayout { return CRAFT_ACCESSORY; }
  protected className(): string { return 'hud-craft-accessory'; }
  /** Nothing goes in from the bag: it need not be open, on a phone neither. */
  protected override takesItems(): boolean { return false; }
  protected override closesWithBag(): boolean { return false; }
  take(): BagPress { return 'pass'; }

  /** The bag may have changed: the counts and the button again. */
  refresh(): void {
    if (this.isOpen && this.held() !== this.drawn) this.draw();
  }

  /** A piece's icon pressed: its kind, with no answer of the last one's left. */
  choose(kind: number): void {
    if (this.sent || kind === this.kind) return;
    this.kind = kind;
    this.result = null;
    this.draw();
  }

  /** Craft: one try, after the Yes/No box. */
  craft(): void {
    if (this.sent || !this.enough(this.kind)) return;
    const kind = this.kind, word = wordOf(kind);
    this.host.confirm(
      `Craft a random Aurora ${word} with a ${this.chance()}% chance? On a fail the ${CRAFT_ACCESSORY_PIECES} ${word} pieces and the ${CRAFT_ACCESSORY_STONES} Craft Stones are lost.`,
      () => this.send(kind),
    );
  }

  /** SNAPSHOTTYPE_CRAFT_ACCESSORY: ran (the right part shows it) or refused. */
  onResult(message: CraftAccessoryMessage): void {
    this.unlock();
    this.host.tooltip?.(null, null, null); // an item's card must not cover the answer
    if (message.code !== CraftCardCode.RAN) {
      this.host.sayText(message.code === CraftCardCode.TOO_FAR ? 'You are too far from Bozman.'
        : message.code === CraftCardCode.BAG_FULL ? 'Not enough space in the inventory.' : 'Cannot be done.');
    } else {
      this.host.sayText(message.made !== 0 ? `You crafted ${this.nameOf(message.made)}!`
        : 'Crafting failed. The pieces and the Craft Stones are gone.');
      this.result = message;
    }
    this.draw();
  }

  protected wire(window: ResWindow): void {
    const doc = this.host.ui.doc;
    this.kindButtons = CRAFT_ACCESSORY_KINDS.map((name, kind) => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'craft-accessory-kind';
      button.dataset.kind = String(kind);
      button.setAttribute('role', 'radio');
      button.append(this.line('craft-accessory-kind-icon', ''), this.line('craft-accessory-kind-name', name), this.line('craft-accessory-count', ''));
      button.onclick = () => this.choose(kind);
      this.tip(button, AURORA_PIECES[kind]!);
      return button;
    });
    window.setContent('WIDC_KINDS', ...this.kindButtons);
    const kinds = window.control('WIDC_KINDS');
    kinds.setAttribute('role', 'radiogroup');
    kinds.setAttribute('aria-label', 'Piece');
    const craft = textButton(doc, 'Craft', () => this.craft(), 'craft', 'craft');
    craft.classList.add('auto-word', 'craft-card-go');
    window.setContent('WIDC_ACTIONS', craft);
    window.button('WIDC_CANCEL').onclick = () => this.close();
    // over the tiles (the tiles are the box's own children: `setContent` would take them away)
    const result = doc.createElement('div');
    result.className = 'craft-card-result';
    window.control('WIDC_RESULT').append(result);
    this.craftButton = craft;
    this.resultBox = result;
  }

  protected reset(): void {}

  protected override opening(): void {
    this.unlock();
    this.result = null;
    const { pieces } = this.counts();
    this.kind = pieces.indexOf(Math.max(...pieces)); // the kind the bag has most of
  }

  protected override closing(): void {
    this.unlock();
    this.host.tooltip?.(null, null, null);
  }

  protected draw(): void {
    const window = this.window;
    if (window === null) return;
    const { pieces, stones } = this.counts();
    this.drawn = this.held();
    this.kindButtons.forEach((button, kind) => {
      drawSlotIcon(this.host, button.querySelector<HTMLElement>('.craft-accessory-kind-icon')!, this.host.props.get(AURORA_PIECES[kind]!));
      this.showCount(button.querySelector<HTMLElement>('.craft-accessory-count')!, pieces[kind]!, CRAFT_ACCESSORY_PIECES);
      button.setAttribute('aria-checked', String(kind === this.kind));
      button.setAttribute('aria-disabled', String(this.sent)); // not `disabled`: a disabled button never says the mouse left it
    });
    drawSlotIcon(this.host, slotBox(window, 'WIDC_SLOT_STONE'), this.host.props.get(CRAFT_STONE));
    const count = this.line('craft-accessory-count', '');
    this.showCount(count, stones, CRAFT_ACCESSORY_STONES);
    window.setContent('WIDC_ST_STONE', this.line('craft-accessory-name', this.nameOf(CRAFT_STONE)), count);
    window.setContent('WIDC_INFO', this.line('craft-card-chance', `Chance: ${this.chance()}%`),
      this.line('craft-card-makes', `Makes: one random Aurora ${wordOf(this.kind)}`));
    if (this.craftButton) this.craftButton.disabled = this.sent || !this.enough(this.kind);
    this.resultBox?.replaceChildren(...this.resultNodes());
  }

  private showCount(line: HTMLElement, has: number, need: number): void {
    line.textContent = `${has.toLocaleString('en-US')} / ${need}`;
    line.dataset.enough = String(has >= need);
  }

  /** The right part: the kind's 4 accessories, the one just made in a gold frame; under them how the last try went. */
  private resultNodes(): HTMLElement[] {
    const made = this.result?.made ?? 0;
    const grid = this.line('craft-accessory-grid', '');
    accessoriesOf(this.kind).forEach((itemId, set) => {
      const cell = this.line('craft-accessory-cell', '');
      cell.append(this.cell(itemId, made), this.line('craft-accessory-set', AURORA_SETS[set]!));
      grid.append(cell);
    });
    const title = this.line('craft-card-result-title', 'One of these 4');
    if (this.result === null) return [title, grid];
    const head = this.line('craft-card-result-head', made !== 0 ? 'Success!' : 'Failed');
    head.dataset.success = String(made !== 0);
    return made !== 0 ? [title, grid, head, this.line('craft-accessory-made', this.nameOf(made))] : [title, grid, head];
  }

  private cell(itemId: number, made: number): HTMLElement {
    const box = this.line('craft-card-result-icon', '');
    drawSlotIcon(this.host, box, this.host.props.get(itemId));
    box.dataset.item = String(itemId);
    box.toggleAttribute('data-made', itemId === made);
    this.tip(box, itemId);
    return box;
  }

  /** The item's card under the mouse. */
  private tip(box: HTMLElement, itemId: number): void {
    box.addEventListener('pointerenter', (event) => {
      if (event.pointerType === 'mouse') this.host.tooltip?.({ objectId: 0, itemId, count: 1 }, box, box.closest<HTMLElement>('.hud-window'));
    });
    box.addEventListener('pointerleave', () => this.host.tooltip?.(null, null, null));
  }

  private line(className: string, text: string): HTMLElement {
    const row = this.host.ui.doc.createElement('div');
    row.className = className;
    row.textContent = text;
    return row;
  }

  private send(kind: number): void {
    if (this.sent || !this.isOpen || !this.enough(kind)) return; // the bag may have changed under the Yes/No box
    this.sent = true;
    this.lockTimer = setTimeout(() => { this.lockTimer = null; this.sent = false; this.draw(); }, LOCK_MS);
    this.draw();
    this.host.send({ type: 'craftAccessory', npcId: this.npcId, kind });
  }

  private unlock(): void {
    if (this.lockTimer !== null) clearTimeout(this.lockTimer);
    this.lockTimer = null;
    this.sent = false;
  }

  /** The bag's pieces of each kind and its stones, in every stack. */
  private counts(): { pieces: number[]; stones: number } {
    const items = [...(this.host.own()?.inventory?.values() ?? [])];
    const count = (itemId: number): number => items.reduce((sum, item) => sum + (item.itemId === itemId ? item.count : 0), 0);
    return { pieces: AURORA_PIECES.map(count), stones: count(CRAFT_STONE) };
  }

  private held(): string {
    const { pieces, stones } = this.counts();
    return [...pieces, stones].join();
  }

  private enough(kind: number): boolean {
    const { pieces, stones } = this.counts();
    return pieces[kind]! >= CRAFT_ACCESSORY_PIECES && stones >= CRAFT_ACCESSORY_STONES;
  }

  private chance(): number {
    return craftAccessoryChance(vipLevelOf(this.host.authorization()));
  }

  private nameOf(itemId: number): string {
    return this.host.props.get(itemId)?.name ?? `item ${itemId}`;
  }
}
