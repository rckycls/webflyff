// The item NPC windows as the world screen holds them (2026-11-11, docs/superpowers/specs/2026-11-11-item-npc-windows-research.md):
// the rest of the jewel menu, the Upgrade Specialist's removals, the Repair window and the GM's ResistItem window; the bag's
// presses go to the open one, and the moves, the bag's close and the answers to each.

import type { WebPiercingAvail } from '@flyffweb/formats';
import { UltimateState } from '@flyffweb/protocol';
import { CraftAccessoryWindow } from './craftAccessoryWindow';
import { CraftCardWindow } from './craftCardWindow';
import type { CraftCardHost } from './craftCardWindow';
import { ExProtectWindow } from './exProtectWindow';
import { HeroSkillUpWindow } from './heroSkillUpWindow';
import { JewelMenuWindows } from './jewelMenuWindows';
import type { BagPress, NpcWindow, NpcWindowHost } from './npcWindowKit';
import {
  OneItemRemovalWindow, REMOVE_BLESSING, REMOVE_LEVEL_DOWN, RemoveAttributeWindow, RemovePiercingWindow,
} from './removalWindows';
import { RepairWindow } from './repairWindow';
import type { RepairBusy } from './repairWindow';
import { ResistItemWindow } from './resistItemWindow';

export class ItemNpcWindows {
  readonly jewels: JewelMenuWindows;
  readonly removeAttribute: RemoveAttributeWindow;
  readonly removePiercing: RemovePiercingWindow;
  /** 2026-12-14: Remove Level Reduction and Remove Premium Item Blessing. */
  readonly removeLevelDown: OneItemRemovalWindow;
  readonly removeBlessing: OneItemRemovalWindow;
  readonly repair: RepairWindow;
  readonly resistItem: ResistItemWindow;
  /** custom (owner 2026-11-19): Bozman's Craft Card (craftCardWindow.ts). */
  readonly craftCard: CraftCardWindow;
  /** custom (owner 2026-12-23): Bozman's Craft Accessory (craftAccessoryWindow.ts). */
  readonly craftAccessory: CraftAccessoryWindow;
  /** custom (owner 2026-12-23): Create EX Protection Scroll (exProtectWindow.ts). */
  readonly exProtect: ExProtectWindow;
  /** 2026-11-30: the Mysterious Robed Girl's Hero skill level-up (heroSkillUpWindow.ts). */
  readonly heroSkillUp: HeroSkillUpWindow;

  constructor(host: NpcWindowHost, extra: {
    cards: () => ReadonlyMap<number, WebPiercingAvail['params']>;
    repairBusy: RepairBusy;
    /** custom (owner 2026-11-19): what the Craft Card needs beyond the kit's host. */
    craft: Pick<CraftCardHost, 'authorization' | 'sayText' | 'confirm' | 'askTries'>;
  }) {
    this.jewels = new JewelMenuWindows(host);
    this.removeAttribute = new RemoveAttributeWindow(host);
    this.removePiercing = new RemovePiercingWindow(host, extra.cards);
    this.removeLevelDown = new OneItemRemovalWindow(host, REMOVE_LEVEL_DOWN);
    this.removeBlessing = new OneItemRemovalWindow(host, REMOVE_BLESSING);
    this.repair = new RepairWindow(host, extra.repairBusy);
    this.resistItem = new ResistItemWindow(host);
    this.craftCard = new CraftCardWindow({ ...host, ...extra.craft });
    this.craftAccessory = new CraftAccessoryWindow({ ...host, ...extra.craft });
    this.exProtect = new ExProtectWindow(host);
    this.heroSkillUp = new HeroSkillUpWindow(host);
  }

  get all(): NpcWindow[] {
    return [
      ...this.jewels.all, this.removeAttribute, this.removePiercing,
      this.removeLevelDown, this.removeBlessing, this.repair, this.resistItem, this.craftCard, this.craftAccessory,
      this.exProtect, this.heroSkillUp,
    ];
  }

  get isOpen(): boolean {
    return this.all.some((window) => window.isOpen);
  }

  /** The bag's double-click while one is open: what the open one makes of it ('pass' with none). */
  take(objectId: number, shift = false): BagPress {
    return this.all.find((window) => window.isOpen)?.take(objectId, shift) ?? 'pass';
  }

  /** A phone's tap on a bag item while one is open (2026-12-02: Shift held or not). */
  tapItem(objectId: number, shift = false): BagPress {
    return this.all.find((window) => window.isOpen)?.tapItem(objectId, shift) ?? 'pass';
  }

  /** The player moved: each closes (WndWorld.cpp:8052-8496). */
  dismiss(): void {
    for (const window of this.all) window.dismiss();
  }

  /** The bag closed: the ones it closes (WndField.cpp:1015-1075). */
  bagClosed(): void {
    for (const window of this.all) window.bagClosed();
  }

  close(): void {
    for (const window of this.all) window.close();
  }

  onUltimate(message: { state: number; result: number }): void {
    if (message.state === UltimateState.EXPROTECT) this.exProtect.onResult(message.result);
    else this.jewels.onUltimate(message);
  }
}
