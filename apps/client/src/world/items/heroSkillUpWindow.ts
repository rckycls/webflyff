// 2026-11-30: the Hero skill's level-up, as Neuz runs it: the Mysterious Robed Girl's "Level-up Hero Skill!" (MaDa_RedRobeGirl,
// `MMI_LEGEND_SKILLUP` 56, `Resource/character.inc`) opens `CWndHeroSkillUp` (APP_HERO_SKILLUP), five slots that each take
// one jewel, Diamond, Emerald, Sapphire, Ruby and Topaz, and OK sends them. A Hero's skill (slot 44 of `m_aJobSkill`) starts
// at level 0 (`CMover::AddChangeJob`), and this is the only way it is raised, to 5 at most.
//
//   CWndWorld::OnCommand MMI_LEGEND_SKILLUP   _Interface/WndWorld.cpp     refused while open (TID_GAME_WND_OVERLAPED)
//   CWndHeroSkillUp                           _Interface/WndField.cpp     the window: OnInitialUpdate, OnDraw, OnDropIcon,
//                                                                         OnLButtonDblClk, OnChildNotify, SetJewel,
//                                                                         SetDescription (Client/HeroSkillUp.inc),
//                                                                         ReceiveResult
//   CWndInventory::OnChildNotify              WndField.cpp                the bag's double-click on a jewel goes to SetJewel
//   CDPClient::SendLegendSkillUp              Neuz/DPClient.cpp           LEGENDSKILLUP_START 0xf000f500, the five ids
//   CDPSrvr::OnLegendSkillStart               WORLDSERVER/DPSrvr.cpp      a Hero's only; -1 at level 5 (nothing taken);
//                                                                         else the five jewels taken and 23.3% raise it
//                                                                         (DOUSESKILLPOINT), LEGENDSKILLUP_RESULT 1 or 0
//   CDPClient::OnLegendSkillUp                DPClient.cpp                ReceiveResult: a box, and the window closes
//
// The World's own checks stay its own: a player who is not a Hero gets no answer (as in Neuz, the window then waits).

import { HERO_SKILLUP_JEWELS } from '@flyffweb/protocol';
import type { ResWindow } from '../hud/resWindow';
import type { ResControl, ResLayout } from '../hud/resWindow';
import { NpcWindow, drawSlotIcon, freeOf, onSlotPress, propOf, setDescription, slotBox, slotTooltip, takeDrops } from './npcWindowKit';
import type { BagPress } from './npcWindowKit';

/** `m_JewelID`: II_GEN_MAT_DIAMOND, _EMERALD, _SAPPHIRE, _RUBY, _TOPAZ (`Resource/defineItem.h:880-884`), slot by slot. */
export const HERO_SKILLUP_JEWEL_IDS: readonly number[] = [2029, 2030, 2031, 2032, 2033];
/** The columns of the five (`resdata.inc` APP_HERO_SKILLUP: 22, 74, 126, 178, 230, each 32 px). */
const COLUMNS = [22, 74, 126, 178, 230] as const;
/** `m_PicJewel`: WIDC_CUSTOM1-5, each slot's jewel drawn above it; `m_SlotID`: WIDC_PIC_SLOT1-5, "WndChgElemItem.bmp". */
const PICTURES = COLUMNS.map((_, i) => `WIDC_CUSTOM${i + 1}`);
const SLOTS = COLUMNS.map((_, i) => `WIDC_PIC_SLOT${i + 1}`);

/**
 * APP_HERO_SKILLUP "WndTile00.tga" 304 x 288 (`Resource/resdata.inc:8855-8935`), titled "Hero Skill Level"
 * (IDS_RESDATA_INC_004626, `resData.txt.txt:4627`): the jewels' pictures (22, 54), the slots (64, 96), the description
 * WIDC_TEXT1 (8, 110, 288, 208) and OK (ButOk2.bmp) and Cancel (ButCancel2.bmp).
 */
export const HERO_SKILL_UP: ResLayout = {
  title: 'Hero Skill Level', width: 304, height: 288,
  controls: [
    ...COLUMNS.map((x, i): ResControl => ({ kind: 'custom', id: PICTURES[i]!, rect: [x, 22, x + 32, 54] })),
    { kind: 'text', id: 'WIDC_TEXT1', rect: [8, 110, 288, 208], tile: 'WndEditTile00.tga', scroll: true },
    { kind: 'button', id: 'WIDC_OK', rect: [64, 220, 136, 240], picture: 'ButOk2.bmp', label: 'OK', quarter: 72 },
    { kind: 'button', id: 'WIDC_CANCEL', rect: [162, 220, 234, 240], picture: 'ButCancel2.bmp', label: 'Cancel', quarter: 72 },
    ...COLUMNS.map((x, i): ResControl => ({ kind: 'static', id: SLOTS[i]!, rect: [x, 64, x + 32, 96], picture: 'WndChgElemItem.bmp' })),
  ],
};

/** `ReceiveResult`'s boxes: -1 at its last level, 0 failed, 1 raised. */
const RESULT_TIDS: Readonly<Record<number, string>> = {
  [-1]: 'TID_GAME_HEROSKILLUP_MAX', 0: 'TID_GAME_HEROSKILLUP_FAIL', 1: 'TID_GAME_HEROSKILLUP_SUCCESS',
};

/** CWndHeroSkillUp: one of each jewel; OK sends them, and the World's answer closes it. */
export class HeroSkillUpWindow extends NpcWindow {
  /** `m_pItemElem`: each slot's bag item. */
  private slots: Array<number | null> = Array<number | null>(HERO_SKILLUP_JEWELS).fill(null);
  /** `m_bSendHeroSkillup`: OK sent, not answered. */
  private sent = false;

  protected layout(): ResLayout { return HERO_SKILL_UP; }
  protected className(): string { return 'hud-hero-skill-up'; }
  /** Closing the bag leaves it open (`CWndInventory::OnDestroy` has no case for it). */
  protected closesWithBag(): boolean { return false; }

  /** The slots' object ids and whether OK was sent, for the tests. */
  get state(): { slots: ReadonlyArray<number | null>; sent: boolean } {
    return { slots: [...this.slots], sent: this.sent };
  }

  /** OnInitialUpdate: OK off, the description (`SetDescription`, Client/HeroSkillUp.inc); `MoveParentCenter`. */
  protected opening(window: ResWindow): void {
    setDescription(window, 'WIDC_TEXT1', this.host.ui.doc, this.host.ultimate()?.descriptions.heroSkillUp);
  }

  /**
   * The bag's double-click while the window is open (`CWndInventory::OnChildNotify`): a jewel of the five with a piece the
   * window does not hold goes to `SetJewel` (its own slot, when empty); any other item is used as it would be.
   */
  take(objectId: number): BagPress {
    const prop = propOf(this.host, objectId);
    if (prop === undefined || !HERO_SKILLUP_JEWEL_IDS.includes(prop.id) || freeOf(this.host, objectId) <= 0) return 'pass';
    this.drop(HERO_SKILLUP_JEWEL_IDS.indexOf(prop.id), objectId);
    return 'taken';
  }

  /** `OnDropIcon` and `SetJewel`: an empty slot takes its own jewel (`m_JewelID[ nSelect ]`); anything else is ignored. */
  drop(slotIndex: number, objectId: number): void {
    const prop = propOf(this.host, objectId);
    if (prop === undefined || this.slots[slotIndex] !== null || prop.id !== HERO_SKILLUP_JEWEL_IDS[slotIndex]) return;
    if (freeOf(this.host, objectId) <= 0) return;
    this.put(slotIndex, objectId);
    this.draw();
  }

  /** OK (`OnChildNotify`, WIDC_OK): with all five in and nothing sent, LEGENDSKILLUP_START. */
  ok(): void {
    if (this.sent || this.slots.some((id) => id === null)) return;
    this.sent = true;
    this.host.send({ type: 'legendSkillUp', itemIds: this.slots as number[] });
  }

  /** `ReceiveResult`: the box of the result, and the window closes (its slots let go, `OnDestroy`). */
  onResult(result: number): void {
    if (!this.isOpen) return;
    const tid = RESULT_TIDS[result];
    if (tid !== undefined) this.host.alert(this.host.text(tid));
    this.close();
  }

  protected wire(window: ResWindow): void {
    SLOTS.forEach((id, i) => {
      const box = slotBox(window, id);
      box.dataset.slot = String(i);
      takeDrops(box, (objectId) => this.drop(i, objectId));
      // OnLButtonDblClk: a double-click on a filled slot lets its jewel go (a tap on a phone)
      onSlotPress(this.host, box, () => {
        if (this.slots[i] === null) return;
        this.put(i, null);
        this.draw();
      });
    });
    window.button('WIDC_OK').onclick = () => this.ok();
    window.button('WIDC_CANCEL').onclick = () => this.close();
  }

  protected reset(): void {
    for (let i = 0; i < HERO_SKILLUP_JEWELS; i++) this.put(i, null);
    this.sent = false;
  }

  /** OnDraw: each slot's jewel above it (`m_PicJewel`), each filled slot's jewel, OK with all five in. */
  protected draw(): void {
    const window = this.window;
    if (window === null) return;
    HERO_SKILLUP_JEWEL_IDS.forEach((jewel, i) => {
      drawSlotIcon(this.host, slotBox(window, PICTURES[i]!), this.host.props.get(jewel));
      const box = slotBox(window, SLOTS[i]!);
      const filled = this.slots[i] ?? null;
      drawSlotIcon(this.host, box, propOf(this.host, filled));
      box.toggleAttribute('data-filled', filled !== null);
      slotTooltip(this.host, box, filled);
    });
    window.button('WIDC_OK').disabled = this.slots.some((id) => id === null);
  }

  private put(i: number, objectId: number | null): void {
    const old = this.slots[i] ?? null;
    if (old !== null) this.host.reserve(old, false);
    this.slots[i] = objectId;
    if (objectId !== null) this.host.reserve(objectId, true);
  }
}
