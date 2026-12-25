// The task bar (spec §3.9, §3.11): Neuz's `CWndTaskBar` along the bottom of the screen, with its Start button and menu
// (`TaskMenu`), the applet row, the F1-F9 slots of the bar shown, the bar's arrows and number, and the action slot with its
// button; the keys Neuz reads for it; and, from milestone 2, the bar's edits: a skill of the skill window placed on a slot of
// the bar or of the action slot, a shortcut moved or taken off. It draws what the TASKBAR message put on the bars
// (`OwnState.taskBar`) with the own inventory and the catalogs, and asks its owner (`TaskBarActions`) to do what a press means
// and to send what an edit changed.
//
//   CWndTaskBar::Initialize        _Interface/WndTaskBar.cpp:1232-1312  the window by the screen's width: 5, 10 or 18 applets
//   APP_TASKBAR800 ... 1680W        Resource/resdata.inc:9077-11666      its picture and its controls' rectangles
//   CWndTaskBar::OnInitialUpdate   WndTaskBar.cpp:1148-1199             the rows from WIDC_CUSTOM1-3; the windows' layout
//                                                                       ends above the bar (:1176-1178); icon_ActionSkill.dds
//   CWndTaskBar::Serialize (load)  WndTaskBar.cpp:315-400               the bars read anew; a stackable item's m_dwItemId;
//                                                                       an applet-row skill not CT_STEP or CT_GENERAL emptied
//   CWndTaskBar::SetTaskBarTexture WndTaskBar.cpp:403-476               the picture of each kind of shortcut
//   CWndTaskBar::PutTooTip         WndTaskBar.cpp:547-684               what a slot is called (its applet's description ...)
//   CWndTaskBar::OnDraw            WndTaskBar.cpp:746-1090              the rows a carried shortcut may go to (:769-819), the
//                                                                       slots, a stackable item's count, the applets'
//                                                                       hotkeys, the action slot's button and points, the bar
//                                                                       number
//   CWndTaskBar::UpdateItem        WndTaskBar.cpp:1092-1143             an item shortcut whose object is gone
//   CWndTaskBar::OnChildNotify     WndTaskBar.cpp:1344-1419             the arrows, the Start button, a slot pressed
//   CWndTaskBar::Process           WndTaskBar.cpp:2325-2427             the applets' hotkeys, F1-F9, none while carrying
//   CWndMgr::ObjectExecutor        _Interface/WndManager.cpp:2566-2700  an applet pressed opens its window, Log out
//   CWndMgr::Process               WndManager.cpp:3541-3582             the keys 1-8
//   CWndWorld::OnKeyUp             _Interface/WndWorld.cpp:7712-7729    C, the action slot
//
// Piece 4 uses no item (Piece 5): an item shortcut shows its icon, and a stackable item its count, greyed. Skills come from
// the skills catalog of milestone 2 (`TaskBarData.skills`), and without it a skill is a plain greyed slot, as every other
// kind is (motions, chat lines ...). The applet row takes a shortcut let go on it (ADDAPPLETTASKBAR) and loses one to a
// right click (REMOVEAPPLETTASKBAR), 2026-11-05 (see `TaskBarEdits.dropOn`). The edits are `taskBarEdits.ts`', the drag and the long press
// `slotGestures.ts`'.
//
// The edits, for a mouse and for a finger (spec §3.11): with the mouse a shortcut is dragged (from the skill window, or from
// a slot of the item row or the action slot) and let go on a slot, or off the bar to take it off, as Neuz does, and a right
// click takes one off; with a finger a skill of the skill window is tapped, then a slot (`carrySkill` with no event), and a
// long press on a slot offers to take it off (`SlotGestures`). Neither of the finger's ways is Neuz's, which has no touch.

import { MAX_SLOT_APPLET, MAX_SLOT_ITEM, MAX_SLOT_ITEM_COUNT, MAX_SLOT_QUEUE, ShortcutKind } from '@flyffweb/protocol';
import type { InventoryItem, Shortcut, TaskBar as TaskBarMessage } from '@flyffweb/protocol';
import { positionItemDetails } from './itemDetails';
import { drawCooldown } from './cooldown';
import type { WebItemProp, WebPartySkill, WebSkill } from '@flyffweb/formats';
import { chatEmoticonKey } from '@flyffweb/formats';
import { EMOTICON_COUNT, emoticonLine, motionProp } from '../motion/motionTable';
import { watchTouch } from '@flyffweb/scene';
import type { TouchWatch } from '@flyffweb/scene';
import type { OwnState } from '../OwnState';
import { isBarStyle } from '../skills/skillRules';
import { APPLETS, AppId, appletText } from './applets';
import { themeKey, themeUrl } from './art';
import type { UiArt } from './art';
import { setLayoutBottom } from './frame';
import { SlotGestures, byFinger } from './slotGestures';
import { ActionSlotWindow } from './actionSlotWindow';
import type { ActionSlotEntry } from './actionSlotWindow';
import { EMPTY, TaskBarEdits, remember, stacks } from './taskBarEdits';
import type { Carried, DropTarget, LoadedBars, TaskBarEditActions } from './taskBarEdits';
import { TaskMenu, taskMenuHeight } from './taskMenu';
import { itemIconOf } from '../pets/petStatus';
import { DEFAULT_SLOT_KEYS, isBarFKey, slotKeyName, slotKeyUse } from './slotKeys';
import type { SlotKeys } from './slotKeys';

/** The windows of Piece 4 a press on the task bar opens. */
export type TaskBarWindow = 'character' | 'status' | 'skills' | 'inventory' | 'chat' | 'navigator' | 'worldmap' | 'option'
  | 'quests' | 'party' | 'messenger' | 'vendor' | 'guild' | 'lordSkill' | 'motion' | 'housing' | 'guildFurniture' | 'couple'
  | 'siegeRanking' | 'autoPlay' | 'bagEx' | 'petFilter' | 'awaken' | 'teleport' | 'redeemCode' | 'quickJob' | 'itemDirectory' | 'vote'
  | 'quiz' | 'partyFinder' | 'guildFinder' | 'dungeons' | 'advanceAssist' | 'quickSell' | 'itemTime' | 'myStall' | 'cases'
  | 'arena6v6' | 'gmPanel' | 'vipDrops' | 'invite';
/**
 * 2026-11-15 (owner, Guild Siege C2): the Siege Ranking window's own id: it is no applet of Neuz's (no hotkey); its Start menu
 * line and the icons open it. 2026-11-17 (owner): it, Auto Play and the Pet Filter have FlyffWeb's own icons (`APPLETS`).
 */
const APP_SIEGE_RANKING = AppId.SIEGE_RANKING;
/** custom (owner 2026-11-15): the Auto Play window's own id, no applet of Neuz's either (no hotkey). */
const APP_AUTO_PLAY = AppId.AUTO_PLAY;
/** custom (owner 2026-11-16): the Pet Filter window's own id (the post's 2022 is APP_MAP_EX here), U (applets.ts). */
const APP_PETFILTER = AppId.PETFILTER;
/** 2026-11-10: `APP_GUILD` (Resource/ResData.h:228), the guild window (guild research §3), G (FuncApplet.cpp:245). */
const APP_GUILD = 323;
/** `APP_QUEST_EX_LIST` (Resource/ResData.h), the quest window (Piece 7 M1), Q (FuncApplet.cpp:229). */
const APP_QUEST_EX_LIST = 859;
/** `APP_PARTY` (Resource/ResData.h:100), the party window and its quick view (Piece 7 M4), P (FuncApplet.cpp:233). */
const APP_PARTY = 195;
/** 2026-11-10: `APP_MESSENGER_EX` (Resource/ResData.h:207), the Messenger (friends-say), E (FuncApplet.cpp:260). */
const APP_MESSENGER_EX = 302;
/**
 * 2026-11-10: `APP_VENDOR_REVISION` (Resource/ResData.h), the personal shop (docs/superpowers/specs/2026-11-10-personal-shop-
 * research.md §2.1), with no hot key (FuncApplet.cpp:223).
 */
const APP_VENDOR_REVISION = 591;
/** 2026-11-15 (social): `APP_COUPLE_MAIN`, the couple window (docs/2026-11-15-social-research.md §2). */
const APP_COUPLE_MAIN = 813;

/**
 * The applets whose window Piece 4 has, which `ObjectExecutor` opens (or closes) when they are pressed: from the Start
 * menu, a slot or their hotkey. The skill window (`APP_SKILL3`, K) is milestone 2's.
 */
const WINDOWS: ReadonlyMap<number, TaskBarWindow> = new Map([
  [AppId.NAVIGATOR, 'navigator'],
  [AppId.MAP, 'worldmap'],
  [1014, 'chat'],
  [1003, 'inventory'],
  // 2026-11-17: APP_BAG_EX (Resource/ResData.h), the Backpack, B (FuncApplet.cpp:222)
  [689, 'bagEx'],
  [AppId.STATUS1, 'status'],
  [AppId.CHARACTER3, 'character'],
  [AppId.SKILL3, 'skills'],
  [AppId.OPTIONEX, 'option'],
  [APP_QUEST_EX_LIST, 'quests'],
  [APP_PARTY, 'party'],
  [APP_MESSENGER_EX, 'messenger'],
  [APP_VENDOR_REVISION, 'vendor'],
  [AppId.MY_STALL, 'myStall'], // custom (owner 2026-12-16, vendor-stall)
  [AppId.ARENA_6V6, 'arena6v6'], // custom (owner 2026-12-17)
  [APP_GUILD, 'guild'],
  // 2026-11-11: APP_LORD_SKILL (Resource/ResData.h:633), the Lord Skill window, L (FuncApplet.cpp:166-171)
  [728, 'lordSkill'],
  // 2026-11-14: APP_MOTION (Resource/ResData.h), the Motion window, O (FuncApplet.cpp:198)
  [172, 'motion'],
  // 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): APP_COMM_ITEM, the Item
  // Time window, J (FuncApplet.cpp:225)
  [AppId.COMM_ITEM, 'itemTime'],
  // 2026-11-15: APP_HOUSING (Resource/ResData.h:716), the Housing window, Y (FuncApplet.cpp:176)
  [811, 'housing'],
  // 2026-11-15: APP_GH_FURNITURE_STORAGE (Resource/ResData.h:758), the guild's Furniture Storage, R (FuncApplet.cpp:180)
  [853, 'guildFurniture'],
  // 2026-11-15 (social): APP_COUPLE_MAIN (Resource/ResData.h), the couple window, F (FuncApplet.cpp:259-264)
  [APP_COUPLE_MAIN, 'couple'],
  [APP_SIEGE_RANKING, 'siegeRanking'],
  [APP_AUTO_PLAY, 'autoPlay'],
  [APP_PETFILTER, 'petFilter'],
  [AppId.AWAKEN, 'awaken'], // custom (owner 2026-11-19)
  [AppId.TELEPORT, 'teleport'], // custom (owner 2026-11-19)
  [AppId.REDEEM_CODE, 'redeemCode'], // custom (owner 2026-11-20)
  [AppId.QUICK_JOB_CHANGE, 'quickJob'], // custom (owner 2026-11-20)
  [AppId.ITEM_DIRECTORY, 'itemDirectory'], // custom (owner 2026-11-24)
  [AppId.VOTE, 'vote'], // custom (owner 2026-11-26)
  [AppId.QUIZ, 'quiz'], // custom (owner 2026-11-28)
  [AppId.PARTY_FINDER, 'partyFinder'], // custom (owner 2026-11-30)
  [AppId.GUILD_FINDER, 'guildFinder'], // custom (owner 2026-11-30)
  [AppId.DUNGEONS, 'dungeons'], // custom (owner 2026-12-01)
  [AppId.CASES, 'cases'], // custom (owner 2026-12-19)
  [AppId.ADVANCE_ASSIST, 'advanceAssist'], // custom (owner 2026-12-02)
  [AppId.QUICK_SELL, 'quickSell'], // custom (owner 2026-12-08)
  [AppId.GM_PANEL, 'gmPanel'], // custom (owner 2026-12-23)
  [AppId.VIP_DROPS, 'vipDrops'], // custom (owner 2026-12-23)
  [AppId.INVITE, 'invite'], // 2026-12-25 (Invite Friends)
]);

/**
 * The hotkeys the task bar reads (`CWndTaskBar::Process`, `WndTaskBar.cpp:2359-2388`): those of the applets of `WINDOWS`,
 * by the letter of their key (`KeyH`, `KeyK`). APP_STATUS1's T is the status window's own (`Hud`), so it is not read twice.
 */
const HOTKEYS: ReadonlyMap<string, number> = new Map(
  [...WINDOWS.keys()]
    .filter((id) => id !== AppId.STATUS1 && APPLETS.get(id)?.hotkey !== undefined)
    .map((id) => [APPLETS.get(id)!.hotkey!, id] as const),
);

/**
 * The lines of `CWndTaskMenu` (`WndTaskBar.cpp:2595-2641`) that Piece 4 has, with the plan's texts (Neuz's are
 * `TID_APP_STATUS`, `TID_APP_CHARACTER`, `TID_APP_SKILL` and `TID_APP_LOGOUT`). A line whose window Piece 4 lacks is greyed.
 * custom (owner 2026-12-08, "Rearrange/Regroup icons on start menu", the owner's pick A): the everyday windows stay one
 * click away at the top (V15's lines in V15's order, then the Teleport), every other window goes in one of three folders
 * of V15's look (Social, Events, Systems), then Option and Log out: fifteen lines.
 */
export const MENU: ReadonlyArray<{ id: number; text: string } | { folder: string; items: ReadonlyArray<{ id: number; text: string }> }> = [
  { id: AppId.STATUS1, text: 'Status' },
  { id: AppId.CHARACTER3, text: 'Character' },
  { id: AppId.SKILL3, text: 'Skills' },
  { id: 1003, text: 'Inventory' },
  // 2026-11-17: CWndTaskMenu's APP_BAG_EX line, 'Backpack' (TID_APP_BAG_EX), after Inventory (WndTaskBar.cpp:2599-2602)
  { id: 689, text: 'Backpack' },
  // CWndTaskMenu's APP_QUEST_EX_LIST line, 'Quest Diary' (TID_APP_QUEST, WndTaskBar.cpp:2623)
  { id: APP_QUEST_EX_LIST, text: 'Quest Diary' },
  // 2026-11-14: CWndTaskMenu's APP_MOTION line, 'Motion' (TID_APP_MOTION), after Quest Diary (WndTaskBar.cpp:2622)
  { id: 172, text: 'Motion' },
  // CWndTaskMenu's APP_MAP line, 'World Map' (TID_APP_MAP), just before Navigator (WndTaskBar.cpp:2734-2738)
  { id: AppId.MAP, text: 'World Map' },
  { id: AppId.NAVIGATOR, text: 'Navigator' },
  // custom (owner 2026-11-19): the Teleport window (hud/teleportWindow.ts); 2026-12-08 (owner): out of the Extras folder,
  // after the Navigator
  { id: AppId.TELEPORT, text: 'Teleport' },
  // 2026-11-18 (owner, "Start menu is overflowing"): V15's folders, each line a sub-menu beside it (WndTaskBar.cpp:2632-2638,
  // the folder's icon icon_Folder.dds). 2026-12-08 (owner): V15's Communication folder (TID_APP_COMMUNICATION: 'Chatting'
  // (TID_APP_COMMUNICATION_CHAT; it opens the chat again once it was closed), 'Messenger' (TID_APP_MESSENGER), 'Couple'
  // (TID_GAME_COUPLE), :2659-2667) and Community folder (TID_APP_COMMUNITY: 'Party' (TID_APP_PARTY), 'Guild'
  // (TID_APP_COMPANY), :2669-2677) are one Social folder, with the Party Finder after Party and the Guild Finder after Guild
  // (custom, owner 2026-11-30). V15's Item Shop, Information and Helper folders hold no window the browser has.
  { folder: 'Social', items: [
    { id: 1014, text: 'Chatting' }, { id: APP_MESSENGER_EX, text: 'Messenger' }, { id: APP_COUPLE_MAIN, text: 'Couple' },
    { id: APP_PARTY, text: 'Party' }, { id: AppId.PARTY_FINDER, text: 'Party Finder' },
    { id: APP_GUILD, text: 'Guild' }, { id: AppId.GUILD_FINDER, text: 'Guild Finder' },
  ] },
  // custom (owner 2026-12-08): the timed and ranked things in one Events folder: the Dungeons window
  // (world/dungeon/dungeonWindow.ts, custom 2026-12-01), the Quiz Event window (world/quiz/quizWindow.ts, custom 2026-11-28;
  // it also opens from its HUD icon), the Siege Ranking (Guild Siege C2, 2026-11-15), the GTOP100 Vote window
  // (world/vote/voteWindow.ts, custom 2026-11-26) and the Redeem Code window (world/codes/redeemCodeWindow.ts, custom 2026-11-20)
  { folder: 'Events', items: [
    // Arena 6v6: custom (owner 2026-12-17; off 2026-12-20 to 2026-12-25)
    { id: AppId.DUNGEONS, text: 'Dungeons' }, { id: AppId.ARENA_6V6, text: 'Arena 6v6' }, { id: AppId.CASES, text: 'Cases' }, { id: AppId.QUIZ, text: 'Quiz Event' },
    { id: APP_SIEGE_RANKING, text: 'Siege Ranking' }, { id: AppId.VOTE, text: 'Vote' },
    { id: AppId.VIP_DROPS, text: 'VIP Drops' }, // custom (owner 2026-12-23)
    { id: AppId.INVITE, text: 'Invite Friends' }, // 2026-12-25
    { id: AppId.REDEEM_CODE, text: 'Redeem Code' },
  ] },
  // custom (owner 2026-12-08): the tools in one Systems folder (the Extras folder of 2026-11-19 without the Teleport and the
  // events): Auto Play (the farm bot, custom 2026-11-15), the Advance Assist window (hud/advanceAssist/advanceAssistWindow.ts,
  // custom 2026-12-02; open to everyone again 2026-12-08), the Pet Filter (custom 2026-11-16, the Wakazaki pet
  // filter's line; U still opens it), the Item Directory (world/directory/itemDirectoryWindow.ts, custom 2026-11-24), the
  // Awaken window (custom 2026-11-19), the Quick Job Change window (world/jobs/quickJobChangeWindow.ts, custom 2026-11-20,
  // which also pops up by itself), and V15's own top-level 'Private Shop' (APP_VENDOR_REVISION, TID_APP_VENDOR, 2026-11-10,
  // WndTaskBar.cpp:2612-2613) and 'Housing' (APP_HOUSING, TID_GAME_HOUSING_BOX, 2026-11-15, :2603-2605) lines, then the
  // Quick Sell window (hud/shopWindow.ts `openQuick`, custom 2026-12-08). 2026-12-08 (owner, "Can you make the J or
  // duration window from the original flyff work"): V15's Item Time window (APP_COMM_ITEM, hud/itemTimeWindow.ts) after the
  // Item Directory, as 'Duration' (TID_APP_ITEMTIME)
  { folder: 'Systems', items: [
    { id: APP_AUTO_PLAY, text: 'Auto Play' }, { id: AppId.ADVANCE_ASSIST, text: 'Advance Assist' },
    { id: APP_PETFILTER, text: 'Pet Filter' }, { id: AppId.ITEM_DIRECTORY, text: 'Item Directory' },
    { id: AppId.COMM_ITEM, text: 'Duration' }, { id: AppId.AWAKEN, text: 'Awaken' }, { id: AppId.QUICK_JOB_CHANGE, text: 'Job Change' },
    { id: APP_VENDOR_REVISION, text: 'Private Shop' }, { id: AppId.MY_STALL, text: 'My Stall' }, { id: 811, text: 'Housing' },
    { id: AppId.QUICK_SELL, text: 'Quick Sell' },
    // custom (owner 2026-12-23): game masters and Event GMs only (`TaskMenu.setShown`, WorldScreen)
    { id: AppId.GM_PANEL, text: 'GM Panel' },
  ] },
  // CWndTaskMenu's APP_OPTIONEX line, 'Option' (TID_APP_OPTION), just before Log out (WndTaskBar.cpp:2638)
  { id: AppId.OPTIONEX, text: 'Option' },
  { id: AppId.LOGOUT, text: 'Log out' },
];

/**
 * The Start button's name for a screen reader: its picture says "Start" (ButtStart.bmp), and no text of the catalogs does
 * (resdata.inc names the button "Button"), so it is one of the plan's own texts.
 */
const START_LABEL = 'Start';

/** What a press on the task bar asks its owner for, and where its edits go. */
export interface TaskBarActions extends TaskBarEditActions {
  /** Opens a window of Piece 4, or closes it if it is open (`ObjectExecutor` on an applet). */
  open(window: TaskBarWindow): void;
  /** Logs out (the Start menu's Log out, an APP_LOGOUT applet): its owner asks first, as `CWndLogOut` does. */
  logOut(): void;
  /**
   * Uses slot `slot` (0-8) of bar `bar` (0-7), which holds `shortcut`, an item or a skill (not an applet, which the bar runs
   * itself): F1-F9 or a press on it (`ObjectExecutor( lpShortcut )`).
   */
  useSlot(bar: number, slot: number, shortcut: Shortcut): void;
  /** Uses slot `slot` of the applet row, which holds `shortcut`, a skill or an item (not an applet): a press on it. */
  useAppletSlot(slot: number, shortcut: Shortcut): void;
  /** Uses the action slot: its button, or C (`CWndWorld::UseSkill`). */
  useActionSlot(): void;
  /**
   * custom (owner 2026-12-07): Advance Assist 2. An applet of the client's own that opens no window (an Assist entry,
   * `AppId.ASSIST_*`): its owner runs it.
   */
  runApplet?(id: number): void;
}

/**
 * custom (owner 2026-12-07): Advance Assist 2. How an applet of the client's own is drawn this moment (an Assist entry):
 * greyed and why (the tooltip), faded (the Assist is not logged in), its cool-down's share gone (null when ready), and
 * the icon and name in place of the applet's (a skill slot shows its skill). Round 3 (owner 2026-12-08): lit, a mode that is
 * on (Follow), its slot drawn with a glow.
 */
export interface AppletState {
  greyed: boolean;
  faded: boolean;
  tip: string;
  cooldown: number | null;
  icon?: string | null;
  name?: string;
  lit?: boolean;
}

/** The catalogs the bar draws and edits with. */
export interface TaskBarData {
  /** The item catalog: an item shortcut's icon, name and `dwPackMax` (`WebItemProp`). */
  itemProps: ReadonlyMap<number, Pick<WebItemProp, 'icon' | 'name' | 'packMax' | 'kind3'>>;
  /**
   * The skills catalog of milestone 2 (`GameData.skills`, by skill id): a skill's icon, name, combo style and the rules'
   * columns. Without it a skill is a plain slot, and no skill goes on the bar.
   */
  skills?: ReadonlyMap<number, WebSkill>;
  /** The texts catalog: the applets' descriptions, the action slot's button name, the bar's texts and their colours. */
  texts?: ReadonlyMap<string, { text: string; color?: number }>;
  /** Piece 7 M4: the party skills (`data/party.json`, by id): a type-2 skill shortcut's icon and name. */
  partySkills?: ReadonlyMap<number, Pick<WebPartySkill, 'name' | 'icon'>>;
  /**
   * 2026-11-05: the tooltip of an item shortcut's item, shown while the mouse is over its slot (`PutToolTip_Item` with flag 0,
   * WndTaskBar.cpp:594); none without it.
   */
  itemTooltip?: (item: InventoryItem) => HTMLElement | null;
  /** 2026-11-05: the share of an item's cool-down gone (its slot's sweep, `RenderRadar`), or null. */
  cooldown?: (objectId: number) => number | null;
  /** 2026-11-11: the Lord skills (lord/lordData.ts, by skill id): a `SHORTCUT_LORDSKILL`'s icon (a theme key) and name. */
  lordSkills?: ReadonlyMap<number, { name: string; icon: string }>;
  /**
   * 2026-11-11: the share of a Lord skill's cool down gone, or null when it is ready (`RenderLordCollTime`,
   * `WndTaskBar.cpp:2845-2853`: `RenderRadar( cooltime - tick, cooltime )` while the tick is above 0).
   */
  lordCooldown?: (skill: number) => number | null;
  /**
   * 2026-12-02 (owner: "Skill cooldown not showing"): the share of the cool-down gone of the own skill in slot
   * `skillIndex` of `m_aJobSkill`, or null when it is ready (`RenderCollTime`, WndTaskBar.cpp:2819-2842:
   * `RenderRadar( dwCooldown - GetReuseDelay(), dwCooldown )` while the delay is above 0).
   */
  skillCooldown?: (skillIndex: number) => number | null;
  /**
   * 2026-11-14: the tooltip of a motion or an emoticon shortcut (`PutTooTip`, WndTaskBar.cpp:584-587, :631-670): a motion's
   * description (the Cheer's points with it), an emoticon's "/" and command; none without it.
   */
  shortcutTip?: (shortcut: Shortcut) => HTMLElement | null;
  /** custom (owner 2026-12-07): Advance Assist 2. An Assist entry's state (`AppletState`), or null for any other applet. */
  appletState?: (id: number) => AppletState | null;
  /**
   * `IsSMMode( SM_ACTPOINT )` (an Activation scroll): the action slot's chain costs no points, and neither their shade nor
   * the lamp is drawn (`OnDraw`, `WndTaskBar.cpp:1035`). Without it, false.
   */
  actionPointsFree?: () => boolean;
}

/** `ICON_SIZE` and `SKILL_SIZE` (`WndTaskBar.cpp:183-184`): the slots of the applet row and the bars, and the action slot's. */
const ICON_SIZE = 32;
const SKILL_SIZE = 28;
/** `TASKBAR_HEIGHT` (`WndTaskBar.cpp:24`) and every task bar window's height (resdata.inc). */
const TASKBAR_HEIGHT = 48;
/** The top of WIDC_CUSTOM1 to WIDC_CUSTOM3 in every task bar window: `POINT_APPLET_Y`, `POINT_ITEM_Y`, `POINT_QUEUE_Y`. */
const SLOT_TOP = 10;
/** `RenderOutLineLamp`'s `thick` (`WndTaskBar.cpp:2859`): how far the action slot's lamp glows out of its slots. */
const LAMP_THICK = 10;
/** WIDC_BUTTON1, the Start button (`ButtStart.bmp`, 26 14 90 34 in every task bar window); its picture's four states are 64 px. */
const START = { left: 26, top: 14, width: 64, height: 20 } as const;
/**
 * The most a touch screen draws the Start menu at (ruling R27): its 20 px lines at 40 px, a finger's, where the room above
 * the bar allows (a landscape phone's 300 to 340 px holds the 164 px menu about twice).
 */
const TOUCH_MENU_SCALE = 2;
/**
 * 2026-11-12 (owner): a landscape phone's bar is drawn smaller, across and up (20% smaller, then 30% smaller again:
 * 0.8 x 0.7): this share of the width between the side gutters (at most 720 px), the height following from its scale. The
 * chat docked on it takes its width (`phoneDock`, `NeuzChat.dock`).
 */
const PHONE_BAR_SHARE = 0.56;
/**
 * 2026-11-12 (owner, "like a phone MOBA"): the phone's quick slots, circles around the Attack button, are the first
 * `QUICK_SLOTS` slots of item bar 8 (`QUICK_BAR`, 0-based 7): a shortcut put on one is ADDITEMTASKBAR for that bar, as
 * any slot of the bar, so the server keeps them with the character and Neuz shows them on its bar 8. Neuz has no such
 * slots (no touch).
 */
export const QUICK_BAR = 7;
/** 2026-11-13 (owner): four on the arc, and three more in a row left of the lowest (style.css). */
export const QUICK_SLOTS = 7;
/**
 * 2026-11-13 (owner, "make the menus smaller"): the most a phone draws the Start menu at (its two columns of seven a
 * little under their size; a touch screen wider than a phone keeps `TOUCH_MENU_SCALE`).
 */
const PHONE_MENU_SCALE = 0.85;
/**
 * 2026-11-13: a finger's tap on a button of the bar runs at its lift when it moved no more than this (px); the click a
 * browser may make of it afterwards, within `FINGER_CLICK_MS`, is the same tap.
 */
const FINGER_TAP_SLOP = 12;
const FINGER_CLICK_MS = 800;
/** A finger held on a quick slot this long (ms), and moved no more than `QUICK_SLOP` px, offers to take it off. */
const QUICK_HOLD_MS = 500;
const QUICK_SLOP = 10;
/** `LV2MAXAP` ... `LV5MAXAP` (`WndTaskBar.cpp:1037-1040`): the action points that light the 2nd to 5th action slot. */
const AP_STEPS = [10, 25, 50, 100] as const;
/**
 * The rows a carried shortcut may go to, lit under them (`OnDraw`, :769-819): WIDC_CUSTOM2 (290 px wide in every task bar
 * window) and WIDC_CUSTOM3 (140), from y 42 to 47, 6 px wider each side for the item row, 3 and 4 for the action slot.
 */
const ITEM_ROW_WIDTH = 290;
const QUEUE_ROW_WIDTH = 140;
const LIT = { top: 42, height: 5 } as const;
/**
 * Custom (owner 2026-11-30, slotKeys.ts): with 1-9 the item slots' labels. Every task bar picture draws "F1" to "F9" over
 * the item row, in the strip's rows 1 to 10, each within 9 to 28 px of its slot's left; between "F1" and "F2" the strip is
 * bare from 24 to 40 px of the row's left. Each label covers 2 to 30 px of its slot with two 14 px copies of that bare
 * stretch (from `SLOT_KEY_GAP` px of the row's left in the picture, style.css `.hud-slot-key`) and writes its digit over
 * them. The phone's strip draws the 800 picture from its 280 px at its own 100 px (style.css `.is-mobile-layout::after`):
 * the picture's x is the strip's plus `PHONE_ART_SHIFT`.
 */
const SLOT_KEY_GAP = 26;
const PHONE_ART_SHIFT = 180;
/**
 * The text of the long press's line, a text of the catalog: "Remove", a line of Neuz's own pop-up menu over a mover
 * (`m_wndMenuMover.AppendMenu( ..., MMI_GHOUSE_RECALL, GETTEXT( TID_MMI_GHOUSE_RECALL ) )`, `WndWorld.cpp:11478`).
 */
const REMOVE_TEXT = 'TID_MMI_GHOUSE_RECALL';

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The task bar window of a screen width (`TaskBarLayout`), as `CWndTaskBar::Initialize` picks it. */
export interface TaskBarLayout {
  /** The window's width, and its picture (resdata.inc's file name). */
  width: number;
  picture: string;
  /** `m_nMaxSlotApplet`: the applet slots drawn. */
  applets: number;
  /** The left of WIDC_CUSTOM1, WIDC_CUSTOM2 and WIDC_CUSTOM3: the applet row, the bar and the action slot. */
  appletX: number;
  itemX: number;
  queueX: number;
  /** WIDC_UP and WIDC_DOWN, the bar's arrows. */
  up: Rect;
  down: Rect;
  /** Under 1 where the screen is narrower than the window, which is drawn that much smaller. */
  scale: number;
}

const rect = (left: number, top: number, right: number, bottom: number): Rect => ({ left, top, right, bottom });

/** The controls of the windows (resdata.inc: APP_TASKBAR800 :9995, APP_TASKBAR1024 :9929, APP_TASKBAR1280 :9863). */
const CONTROLS_800 = { appletX: 106, itemX: 286, queueX: 638, up: rect(584, 8, 598, 20), down: rect(584, 32, 598, 44) };
const CONTROLS_1024 = { appletX: 106, itemX: 446, queueX: 798, up: rect(744, 8, 758, 20), down: rect(744, 32, 758, 44) };
/** The wide windows (APP_TASKBAR1360W :9077, 1400 :11600, 1440W :11666, 1600 :9143, 1680W :10592) have the 1280 one's. */
const CONTROLS_1280 = { appletX: 106, itemX: 702, queueX: 1054, up: rect(1000, 8, 1014, 20), down: rect(1000, 32, 1014, 44) };

/** `CWndTaskBar::Initialize`'s windows (`WndTaskBar.cpp:1264-1306`), by `g_Option.m_nResWidth`. */
const WINDOWS_BY_WIDTH = [
  { width: 800, picture: 'wndTaskBar800.bmp', applets: 5, ...CONTROLS_800 },
  { width: 1024, picture: 'wndTaskBar1024.bmp', applets: 10, ...CONTROLS_1024 },
  { width: 1280, picture: 'wndTaskBar1280.bmp', applets: MAX_SLOT_APPLET, ...CONTROLS_1280 },
  { width: 1360, picture: 'WndTaskBar1360Wide.bmp', applets: MAX_SLOT_APPLET, ...CONTROLS_1280 },
  { width: 1400, picture: 'WndTaskBar1400.bmp', applets: MAX_SLOT_APPLET, ...CONTROLS_1280 },
  { width: 1440, picture: 'WndTaskBar1440Wide.bmp', applets: MAX_SLOT_APPLET, ...CONTROLS_1280 },
  { width: 1600, picture: 'WndTaskBar1600.bmp', applets: MAX_SLOT_APPLET, ...CONTROLS_1280 },
  { width: 1680, picture: 'WndTaskBar1680Wide.bmp', applets: MAX_SLOT_APPLET, ...CONTROLS_1280 },
] as const;

/**
 * The task bar window for a screen `width` CSS px wide: Neuz has one per resolution it offers (`CWndTaskBar::Initialize`,
 * `WndTaskBar.cpp:1264-1306`), with 5, 10 or 18 applet slots; the browser takes the widest one that fits, and the 800 one
 * drawn smaller on a narrower screen. A width of 0 (not laid out yet) is the 800 one as it is.
 */
export function taskBarLayout(width: number, fill = false): TaskBarLayout {
  let chosen: (typeof WINDOWS_BY_WIDTH)[number] = WINDOWS_BY_WIDTH[0];
  for (const window of WINDOWS_BY_WIDTH) if (window.width <= width) chosen = window;
  const scale = width > 0 && (fill || width < chosen.width) ? width / chosen.width : 1;
  return { ...chosen, scale };
}

/**
 * How much of the action slot the action points light, after its first slot (`CWndTaskBar::OnDraw`,
 * `WndTaskBar.cpp:1042-1060`, `nAP2Size`, in int arithmetic): `SKILL_SIZE` (28 px) for each of `LV2MAXAP` 10, `LV3MAXAP` 25,
 * `LV4MAXAP` 50 and `LV5MAXAP` 100, and the part of the next step between. The rest of the four slots after the first is
 * shaded; the server keeps the points at 100 or under (`CMover::ProcessActionPoint`).
 */
export function actionPointLit(actionPoint: number): number {
  const [lv2, lv3, lv4, lv5] = AP_STEPS;
  if (actionPoint >= lv4) return SKILL_SIZE * 3 + Math.trunc(((actionPoint - lv4) * SKILL_SIZE) / (lv5 - lv4));
  if (actionPoint >= lv3) return SKILL_SIZE * 2 + Math.trunc(((actionPoint - lv3) * SKILL_SIZE) / (lv4 - lv3));
  if (actionPoint >= lv2) return SKILL_SIZE + Math.trunc(((actionPoint - lv2) * SKILL_SIZE) / (lv3 - lv2));
  return Math.trunc((actionPoint * SKILL_SIZE) / lv2);
}

/**
 * How many of the action slot's skills the pulsing lamp goes round (`OnDraw`, `WndTaskBar.cpp:1061-1076`, `show`, and
 * `RenderOutLineLamp`, :2856-2903): the first, and one more for each of `LV2MAXAP` 10, `LV3MAXAP` 25, `LV4MAXAP` 50 and
 * `LV5MAXAP` 100 the points have reached, but no more than the skills it holds (`m_nCurQueueNum`); none when it is empty.
 * (The server's chain pays 6, 8, 11 and 30 points for the second to fifth skill and stops at the first it cannot pay for,
 * `CUserTaskBar::SetNextSkill`, `UserTaskBar.cpp:198-237`.)
 */
export function actionPointLamp(actionPoint: number, queueCount: number): number {
  if (queueCount <= 0) return 0;
  const show = 1 + AP_STEPS.filter((step) => actionPoint >= step).length;
  return Math.min(show, queueCount);
}

/**
 * What a slot shows: its kind ('' for an empty one), greyed or not, its icon (an asset key), its count and hotkey, and its
 * name (for a screen reader: what `PutTooTip` would say first; '' for none).
 */
interface SlotView {
  kind: '' | 'item' | 'skill' | 'applet' | 'plain' | 'chat';
  greyed: boolean;
  icon: string | null;
  count: string;
  hotkey: string;
  name: string;
  /** custom (owner 2026-12-07): an Assist entry while the Assist is not logged in, and its tooltip (why it is greyed). */
  faded?: boolean;
  tip?: string;
  /** custom (owner 2026-12-08): Advance Assist 3, an Assist mode that is on (Follow), drawn with a glow. */
  lit?: boolean;
}

const EMPTY_VIEW: SlotView = { kind: '', greyed: false, icon: null, count: '', hotkey: '', name: '' };
/** 2026-11-09: a chat shortcut's picture, Client/Icon's icon_MacroChat.dds (`SetTaskBarTexture`, WndTaskBar.cpp:457-460). */
const CHAT_ICON = themeKey('icon_MacroChat.dds');
/**
 * The action slot's button on a slot (`SHORTCUT_SKILLFUN`): the button's own picture, icon_ActionSkill.dds
 * (`SetTaskBarTexture`, WndTaskBar.cpp:469-472, :1193).
 */
const ACTION_ICON = themeKey('icon_ActionSkill.dds');
/** A shortcut Piece 4 has nothing to draw with: a plain greyed slot. */
const PLAIN_VIEW: SlotView = { kind: 'plain', greyed: true, icon: null, count: '', hotkey: '', name: '' };

/** 2026-11-14: what the Motion window carries to the bar, a motion (`MOT_BASE_*`) or an emoticon (its index). */
export type MotionCarried = Extract<Carried, { from: 'motions' | 'emoticons' }>;
/**
 * What a finger may pick for the next slot tapped: a skill, a bag item (2026-11-12), a motion or an emoticon (2026-11-14),
 * the chat's line (2026-12-07, ui-fixes-1207), an applet (2026-12-07, Advance Assist 2).
 */
type Picked = Extract<Carried, { from: 'skills' | 'inventory' | 'motions' | 'emoticons' | 'chat' | 'applet' | 'partySkills' }>;

/** A slot on screen, and the view it shows (as a string, to redraw it only when it changes). */
interface SlotElement {
  element: HTMLButtonElement;
  icon: HTMLElement;
  count: HTMLElement;
  hotkey: HTMLElement;
  shown: string | null;
}

/** Whether the key comes from a field being typed in, which the game's keys leave alone. */
function typing(target: EventTarget | null): boolean {
  const tag = (target as { tagName?: string } | null)?.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA';
}

/**
 * The task bar. Its `element` goes in the windows' layer, at whose bottom it lays the bar out for the layer's width
 * (`taskBarLayout`, again when the window is resized); it sets the layer's `--hud-taskbar-height` to the bar's height on
 * screen and keeps the windows above it (`setLayoutBottom`); the Start menu opens above the bar's left end, over the
 * windows. `update` draws the own character's bars each frame (redrawing only what changed). It reads the keys of the
 * window it is in until `dispose`: F1-F9 (with F5's reload, and the browser's other uses of them, prevented), 1-8, the
 * hotkeys of the applets of Piece 4's windows (H, K) and C; custom (owner 2026-11-30), with 1-9 chosen (`setSlotKeys`),
 * 1-9 use the slots and F1-F8 show the bars. Escape is its owner's (`escapeStep`). Its buttons take no
 * focus: Space and Enter never press one again.
 *
 * The bars it edits are the own character's: each edit puts them back in `OwnState.taskBar` (which the skill use and the
 * owner read), as Neuz's `CWndTaskBar` keeps its own and the server sends none back, and sends what changed.
 */
export class TaskBar {
  /** Holds the bar (`.hud-taskbar-strip`), the Start menu and the long press's line; takes no press itself. */
  readonly element: HTMLElement;
  /** The Start menu (`CWndTaskMenu`). */
  readonly menu: TaskMenu;
  /** Called as the Start menu opens (true) or closes (false). */
  onMenuChange?: (open: boolean) => void;
  private readonly strip: HTMLElement;
  private readonly doc: Document;
  private readonly view: Window;
  private readonly start: HTMLButtonElement;
  private readonly up: HTMLButtonElement;
  private readonly down: HTMLButtonElement;
  private readonly number: HTMLElement;
  private readonly action: HTMLButtonElement;
  /** The action points not reached yet, shaded over the action slot (`OnDraw`, :1035-1060), and the lamp (:1061-1076). */
  private readonly shade: HTMLElement;
  private readonly lamp: HTMLElement;
  /** The rows a carried shortcut may go to, lit (`OnDraw`, :769-819). */
  private readonly litItem: HTMLElement;
  private readonly litQueue: HTMLElement;
  private appletSlots: SlotElement[] = [];
  private itemSlots: SlotElement[] = [];
  private queueSlots: SlotElement[] = [];
  /**
   * 2026-11-12: the phone's quick slots (`QUICK_BAR`): their holder, for the HUD to put beside Attack (style.css shows it on
   * a phone only), the slots, the long press on one, and its Remove line.
   */
  readonly quickSlots: HTMLElement;
  private readonly quick: SlotElement[];
  private quickHold: { slot: number; pointerId: number; x: number; y: number; timer: ReturnType<typeof setTimeout> } | null = null;
  private readonly quickRemove: HTMLButtonElement;
  private quickRemoveSlot = -1;
  /** The slot whose click, the long press's lift, is no use of it. */
  private quickSwallow = -1;
  /**
   * 2026-11-12: where a phone's bar stands in its layer (CSS px: its left, its top, its width), for the chat docked on it
   * (`NeuzChat.dock`); null with the desktop's bar. custom (owner 2026-11-30): and its height, for the tab that folds the
   * chat and the bar away (phoneBarFold.ts).
   */
  phoneDock: { left: number; top: number; width: number; height: number } | null = null;
  /** `m_nSlotIndex`: the bar shown, 0 to 7; 0 on every entry (`CWndTaskBar::CWndTaskBar`, :506). */
  private slotIndex = 0;
  /** Custom (owner 2026-11-30): the keys that use the slots, F1-F9 or 1-9 (slotKeys.ts, the Option window's Controls page). */
  private slotKeys: SlotKeys = DEFAULT_SLOT_KEYS;
  /** The TASKBAR message the bars were loaded from (or the bars as the last edit put them back), and the bars. */
  private loadedFrom: TaskBarMessage | null = null;
  private loaded: LoadedBars = TaskBar.load(null, null, { itemProps: new Map() });
  /** The own numbers and the catalogs of the last `update`, which the edits read. */
  private own: OwnState | undefined;
  /** The item tooltip shown over an item shortcut (2026-11-05). */
  private itemTip: HTMLElement | undefined;
  private data: TaskBarData = { itemProps: new Map() };
  private layout: TaskBarLayout = taskBarLayout(0);
  /** The window was resized (or the bar not yet laid out in a layer with a width): `update` lays it out again. */
  private dirty = true;
  /**
   * 2026-11-13 (owner, "chat and taskbar overlapping sometimes"): the layer's size watched, not only the window's: an
   * iPhone's toolbar showing or hiding changes it with no resize seen in time, and the chat docked on the bar stayed where
   * the bar had been.
   */
  private layerObserver: ResizeObserver | null = null;
  private observedLayer: Element | null = null;
  /** The bar is laid out for a phone (`relayout`'s `mobile`). */
  private phoneLayout = false;
  /**
   * 2026-11-13 (owner): the phone's window that adds and takes out the action slot's skills (actionSlotWindow.ts), opened by
   * a tap on the action slot; the HUD puts it in the windows' layer.
   */
  readonly actionSlotWindow: ActionSlotWindow;
  /** The touch rule (`watchTouch`): the Start menu is drawn for a finger on a touch screen, from a first touch on. */
  private readonly touch: TouchWatch;
  /**
   * What a finger picked, which the next slot tapped takes: a skill of the skill window, or (2026-11-12) an item of the
   * bag by its Task bar button; and the window it was picked in, where presses keep it.
   */
  private picked: Picked | null = null;
  /** custom (owner 2026-12-07): the Assist entries' states of this frame. */
  private readonly appletStates = new Map<number, AppletState | null>();
  private pickedWithin: Element | null = null;
  /** The click that ends a slot's drag back onto itself, or its long press, is not a press on the slot. */
  private swallowClick = false;
  /** The edits (`TaskBarEdits`) and the gestures that make them (`SlotGestures`). */
  private readonly edits: TaskBarEdits;
  private readonly gestures: SlotGestures;
  /** The rows lit, as a string, to touch the DOM only when it changes. */
  private litShown = '';
  private itemShortcutsChanged = false;

  constructor(
    private readonly art: UiArt,
    private readonly actions: TaskBarActions,
    doc: Document = document,
  ) {
    this.doc = doc;
    this.view = doc.defaultView ?? window;
    const element = doc.createElement('div');
    element.className = 'hud-taskbar';
    this.element = element;
    const strip = doc.createElement('div');
    strip.className = 'hud-taskbar-strip';
    strip.style.height = `${TASKBAR_HEIGHT}px`;
    strip.dataset.slotKeys = this.slotKeys;
    this.strip = strip;

    this.start = this.button('hud-taskbar-start', () => this.menu.toggle());
    this.start.setAttribute('aria-label', START_LABEL);
    this.start.setAttribute('aria-haspopup', 'menu');
    this.start.setAttribute('aria-expanded', 'false');
    this.place(this.start, START.left, START.top, START.width, START.height);
    this.start.style.backgroundImage = themeUrl(art, 'ButtStart.bmp');

    this.up = this.button('hud-taskbar-up', () => this.setBar((this.slotIndex + MAX_SLOT_ITEM_COUNT - 1) % MAX_SLOT_ITEM_COUNT));
    this.up.style.backgroundImage = themeUrl(art, 'ButtQuickListUp.tga');
    this.down = this.button('hud-taskbar-down', () => this.setBar((this.slotIndex + 1) % MAX_SLOT_ITEM_COUNT));
    this.down.style.backgroundImage = themeUrl(art, 'ButtQuickListDn.tga');
    this.number = doc.createElement('span');
    this.number.className = 'hud-taskbar-number';

    // the action slot's button (SHORTCUT_SKILLFUN, `m_pTexture`, :1196): ObjectExecutor calls CWndWorld::UseSkill; with the
    // mouse it is dragged onto a slot of the item row or the applet row as any shortcut (`Select`, :2125-2133), and a press
    // that became a drag is no use of it
    this.action = this.button('hud-taskbar-action', () => {
      if (this.swallowClick) {
        this.swallowClick = false;
        return;
      }
      this.actions.useActionSlot();
    });
    this.action.style.backgroundImage = themeUrl(art, 'icon_ActionSkill.dds');
    this.action.addEventListener('pointerdown', (event) => {
      this.swallowClick = false;
      if (!byFinger(event)) this.gestures.press({ from: 'actionButton' }, event);
    });
    // the action points not reached yet, ARGB( 0x7f, 0, 0, 0 ) from the second slot to the fifth's end, and the lamp round
    // the slots they reach (drawActionPoints)
    this.shade = doc.createElement('div');
    this.shade.className = 'hud-taskbar-ap';
    this.shade.hidden = true;
    this.lamp = doc.createElement('div');
    this.lamp.className = 'hud-taskbar-lamp';
    this.lamp.hidden = true;
    this.litItem = doc.createElement('div');
    this.litQueue = doc.createElement('div');
    for (const [lit, row] of [[this.litItem, 'item'], [this.litQueue, 'queue']] as const) {
      lit.className = 'hud-taskbar-lit';
      lit.dataset.row = row;
      lit.hidden = true;
    }

    const line = ({ id, text }: { id: number; text: string }) => ({ id, text, enabled: id === AppId.LOGOUT || WINDOWS.has(id) });
    const lines = MENU.map((entry) => ('folder' in entry ? { folder: entry.folder, items: entry.items.map(line) } : line(entry)));
    this.menu = new TaskMenu(art, lines, (id) => this.execute(id), () => this.start, doc);
    this.menu.onChange = (open) => {
      this.start.setAttribute('aria-expanded', String(open));
      this.onMenuChange?.(open);
    };

    strip.append(this.start, this.up, this.down, this.number, this.action);
    // the edits on the bars as loaded, and the gestures that make them
    const loaded = (): LoadedBars => this.loaded;
    const own = (): OwnState | undefined => this.own;
    const data = (): TaskBarData => this.data;
    const shown = (): number => this.slotIndex;
    this.edits = new TaskBarEdits({
      get bars() {
        return loaded();
      },
      get own() {
        return own();
      },
      get data() {
        return data();
      },
      get bar() {
        return shown();
      },
      commit: () => this.commit(),
    }, actions);
    this.gestures = new SlotGestures(art, {
      strip,
      holder: element,
      pictureOf: (carried) => {
        const shortcut = this.edits.carriedShortcut(carried);
        return shortcut === null ? undefined : this.iconOf(shortcut);
      },
      drop: (carried, target) => this.edits.dropOn(carried, target),
      swallowClick: () => {
        this.swallowClick = true;
      },
      remove: (row, slot) => this.edits.rightClick(row, slot),
      menuAt: (row, slot) => ({
        left: (row === 'item' ? this.layout.itemX + slot * ICON_SIZE : this.layout.queueX + slot * SKILL_SIZE) * this.layout.scale,
        bottom: TASKBAR_HEIGHT * this.layout.scale,
      }),
      changed: () => this.drawLit(),
    }, doc);
    // the menus beside the bar, not in it: a bar drawn smaller is a layer of its own, which would keep them under the
    // windows
    element.append(strip, this.menu.element, this.gestures.menu);

    // 2026-11-12: the phone's quick slots around Attack (QUICK_BAR's first slots), and their long press's Remove line
    this.quickSlots = doc.createElement('div');
    this.quickSlots.className = 'hud-quick-slots';
    this.quickSlots.setAttribute('role', 'toolbar');
    this.quickSlots.setAttribute('aria-label', 'Quick slots');
    this.quick = Array.from({ length: QUICK_SLOTS }, (_, i) => {
      const button = this.button('hud-slot hud-quick-slot', () => this.pressQuickSlot(i));
      button.dataset.row = 'quick';
      button.dataset.slot = String(i);
      const icon = doc.createElement('span');
      icon.className = 'hud-slot-icon';
      const count = doc.createElement('span');
      count.className = 'hud-slot-count';
      const hotkey = doc.createElement('span');
      hotkey.className = 'hud-slot-hotkey';
      hotkey.setAttribute('aria-hidden', 'true');
      button.append(icon, count, hotkey);
      button.addEventListener('pointerdown', (event) => this.holdQuickSlot(i, event));
      button.addEventListener('contextmenu', (event) => event.preventDefault());
      return { element: button, icon, count, hotkey, shown: null };
    });
    this.quickRemove = doc.createElement('button');
    this.quickRemove.type = 'button';
    this.quickRemove.className = 'hud-quick-remove';
    this.quickRemove.tabIndex = -1;
    this.quickRemove.hidden = true;
    this.quickRemove.addEventListener('click', () => {
      const slot = this.quickRemoveSlot;
      this.hideQuickRemove();
      if (slot >= 0 && this.own !== undefined) this.edits.takeOff(QUICK_BAR, slot);
    });
    this.quickSlots.append(...this.quick.map((slot) => slot.element), this.quickRemove);

    // 2026-11-13: the phone's Action Slot window, on the bar's own edits
    const skillEntry = (skillIndex: number): ActionSlotEntry | null => {
      const skill = this.edits.skillOf(skillIndex);
      return skill === undefined ? null
        : { skillIndex, name: skill.name, icon: skill.icon === null ? null : this.art.url(skill.icon) };
    };
    this.actionSlotWindow = new ActionSlotWindow(art, {
      queue: () => {
        const { queue, queueCount } = this.loaded;
        return queue.map((shortcut, i) => (i < queueCount && shortcut.kind === ShortcutKind.SKILL ? skillEntry(shortcut.id) : null));
      },
      skills: () => (this.own?.skills ?? []).flatMap((slot, skillIndex) => {
        const entry = slot.level > 0 ? skillEntry(skillIndex) : null;
        return entry === null ? [] : [entry];
      }),
      canAdd: (skillIndex) => this.own !== undefined && this.edits.canQueue(skillIndex),
      add: (skillIndex) => { if (this.own !== undefined) this.edits.queueSkill(skillIndex); },
      remove: (slot) => { if (this.own !== undefined) this.edits.rightClick('queue', slot); },
      running: () => this.actions.queueRunning(),
    }, doc);

    this.view.addEventListener('keydown', this.onKeyDown);
    this.view.addEventListener('keyup', this.onKeyUp);
    this.view.addEventListener('resize', this.onResize);
    this.touch = watchTouch(this.view, () => {
      this.dirty = true;
    });
  }

  /** `m_nSlotIndex`: the bar shown (0 to 7), whose slots F1-F9 use; keys 1-8 and the arrows switch it (with 1-9 chosen, F1-F8). */
  get bar(): number {
    return this.slotIndex;
  }

  /**
   * Custom (owner 2026-11-30, the Option window's Controls page): F1-F9 ('f') or 1-9 ('digits') use the slots from now on,
   * the other keys showing the bars; the item slots' labels drawn for them (1-9 over the picture's "F1"-"F9").
   */
  setSlotKeys(keys: SlotKeys): void {
    this.slotKeys = keys;
    this.strip.dataset.slotKeys = keys;
    this.itemSlots.forEach((slot, i) => slot.element.setAttribute('aria-keyshortcuts', slotKeyName(i, keys)));
  }

  /** `SetItemSlot` (`WndTaskBar.cpp:1339-1343`): shows bar `bar` (0 to 7); any other number is ignored. */
  setBar(bar: number): void {
    if (!Number.isInteger(bar) || bar < 0 || bar >= MAX_SLOT_ITEM_COUNT || bar === this.slotIndex) return;
    this.slotIndex = bar;
    for (const slot of this.itemSlots) slot.shown = null;
  }

  /** Whether the Start menu is open. */
  get menuOpen(): boolean {
    return this.menu.isOpen;
  }

  /** Opens the Start menu (`OpenMenu`: Escape with nothing else to do, `WndManager.cpp:3421-3427`). */
  openMenu(): void {
    this.menu.open();
  }

  /** custom (owner 2026-12-16, vendor-stall): a red dot on an applet's line of the Start menu, and on the Start button. */
  setMenuAlert(applet: number, on: boolean): void {
    this.menu.setAlert(applet, on);
    if (this.start.hasAttribute('data-alert') !== on) this.start.toggleAttribute('data-alert', on);
  }

  /** Closes the Start menu. */
  closeMenu(): void {
    this.menu.close();
  }

  /**
   * `!m_GlobalShortcut.IsEmpty()`: a shortcut is being dragged, or a finger has picked a skill. Meanwhile the bar reads
   * none of its hotkeys but the digits (`Process`, :2331-2338), and Escape closes no window (`CWndMgr::Process`, :3383).
   */
  get carrying(): boolean {
    return this.picked !== null || this.gestures.dragged !== null;
  }

  /** The skill (its slot of `m_aJobSkill`) a finger picked in the skill window, or null. */
  get pickedSkill(): number | null {
    return this.picked?.from === 'skills' ? this.picked.skillIndex : null;
  }

  /** 2026-11-12: the bag item (its object ID) a finger picked with the bag's Task bar button, or null. */
  get pickedItem(): number | null {
    return this.picked?.from === 'inventory' ? this.picked.objectId : null;
  }

  /** 2026-11-13: how many skills the action slot holds (`m_nCurQueueNum`), for the phone's Action Slot button. */
  get actionSlotCount(): number {
    return this.loaded.queueCount;
  }

  /**
   * A skill of the skill window carried to the bar with the mouse (`event`, the press on the skill): a drag that begins
   * once the mouse moves (`CWndSkillTreeEx::OnMouseMove`) and ends where the button is let go.
   */
  carrySkill(skillIndex: number, event: PointerEvent): void {
    this.gestures.press({ from: 'skills', skillIndex }, event);
  }

  /** 2026-11-09: the chat's line carried to the bar by its macro mark (`CWndMacroChat`), as `carrySkill`. */
  carryChat(text: string, event: PointerEvent): void {
    // 2026-12-07 (ui-fixes-1207): a finger has no drag here (its lift is heard where it went down, the macro mark, which
    // is no slot): it picks the line, and the next item or applet slot tapped takes it, as a skill or a bag item is picked
    if (byFinger(event)) {
      const target = event.target instanceof Element ? event.target : null;
      this.pick({ from: 'chat', text }, target ?? this.element);
      return;
    }
    this.gestures.press({ from: 'chat', text }, event);
  }

  /** Piece 7 M4: a party skill of the party window's Skill tab carried to the bar with the mouse, as `carrySkill`. */
  carryPartySkill(skill: number, event: PointerEvent): void {
    this.gestures.press({ from: 'partySkills', skill }, event);
  }

  /**
   * 2026-12-16 (owner, "Add party skills to taskbar"; the phone, which has no drag): a party skill chosen in the party window's
   * Skill tab and picked by its Task bar button: the next slot of the item row, a quick slot or the applet row tapped takes it,
   * as the desktop's drag does. A press anywhere else but in `within` (the party window) lets it go.
   */
  pickPartySkill(skill: number, within: Element): void {
    if (this.data.partySkills?.has(skill) === true) this.pick({ from: 'partySkills', skill }, within);
  }

  /** 2026-11-11: a Lord skill of the Lord Skill window carried to the bar with the mouse, as `carrySkill`. */
  carryLordSkill(skill: number, event: PointerEvent): void {
    this.gestures.press({ from: 'lordSkills', skill }, event);
  }

  /**
   * 2026-11-11 (the phone, a tap in place of the drag): a Lord skill onto the first empty slot of the bar shown, as a drop
   * there; false when the bar is full.
   */
  placeLordSkill(skill: number): boolean {
    const slot = this.loaded.items[this.slotIndex]!.findIndex((shortcut) => shortcut.kind === ShortcutKind.NONE);
    if (slot < 0 || this.own === undefined) return false;
    this.edits.dropOn({ from: 'lordSkills', skill }, { row: 'item', slot });
    return true;
  }

  /** 2026-11-11: every shortcut of `kind` off the bars and the applet row (`TaskBarEdits.removeKind`). */
  removeKind(kind: number): void {
    if (this.own !== undefined) this.edits.removeKind(kind);
  }

  setInventoryShortcut(objectId: number, slot: number): void {
    if (!Number.isInteger(slot) || slot < 0 || slot >= 9 || !this.own?.inventory?.has(objectId)) return;
    this.edits.dropOn({ from: 'inventory', objectId }, { row: 'item', slot });
  }

  /**
   * A skill of the skill window picked by a finger: the next slot of the item row or the action slot tapped takes it
   * (picked again, it is let go). A press anywhere else but in `within` (the skill window) lets it go, so that a slot is
   * never replaced by a pick the player has forgotten.
   */
  pickSkill(skillIndex: number, within: Element): void {
    if (this.pickedSkill === skillIndex) {
      this.dropPick();
      return;
    }
    this.pick({ from: 'skills', skillIndex }, within);
  }

  /**
   * 2026-11-12 (the phone, which has no drag): a bag item picked by the bag's Task bar button, as a skill is picked: the
   * next slot of the item row tapped takes it, as the desktop's drag from the bag does (`setInventoryShortcut`,
   * ADDITEMTASKBAR). A press anywhere else but in `within` (the bag) lets it go. Picked again, it stays picked.
   */
  pickItem(objectId: number, within: Element): void {
    if (this.own?.inventory?.has(objectId) !== true) return;
    this.pick({ from: 'inventory', objectId }, within);
  }

  /** 2026-11-12: lets go of a bag item a finger picked (the bag closed), and of nothing else. */
  dropItemPick(): void {
    if (this.picked?.from === 'inventory') this.dropPick();
  }

  /**
   * 2026-11-14: a motion or an emoticon of the Motion window carried to the bar with the mouse, as `carrySkill`
   * (`CWndMotion1::OnMouseMove`, `CWndEmoticon::OnMouseMove`).
   */
  carryMotion(carried: MotionCarried, event: PointerEvent): void {
    this.gestures.press(carried, event);
  }

  /**
   * 2026-11-14 (the phone, which has no drag): a motion or an emoticon picked by the Motion window's Task bar button, as
   * the bag's: the next slot of the item row (or a quick slot) tapped takes it. A press anywhere else but in `within` lets
   * it go.
   */
  pickMotion(carried: MotionCarried, within: Element): void {
    this.pick(carried, within);
  }

  /**
   * custom (owner 2026-12-07): Advance Assist 2. An entry of the Assist's window carried to the bar with the mouse, as
   * `carrySkill`; it goes on the item row or the applet row as an applet shortcut.
   */
  carryApplet(id: number, event: PointerEvent): void {
    this.gestures.press({ from: 'applet', id }, event);
  }

  /** custom (owner 2026-12-07): the phone's pick of an Assist entry, as `pickMotion`. */
  pickApplet(id: number, within: Element): void {
    this.pick({ from: 'applet', id }, within);
  }

  /** 2026-11-14: the motion or emoticon a finger picked, or null. */
  get pickedMotion(): MotionCarried | null {
    return this.picked?.from === 'motions' || this.picked?.from === 'emoticons' ? this.picked : null;
  }

  private pick(carried: Picked, within: Element): void {
    if (this.picked === null) this.doc.addEventListener('pointerdown', this.onPressWhilePicked, true);
    this.picked = carried;
    this.pickedWithin = within;
    this.drawLit();
  }

  /** Lets go of what a finger picked (the skill window's buttons, a press elsewhere, the window closed, a placing). */
  dropPick(): void {
    if (this.picked === null) return;
    this.picked = null;
    this.pickedWithin = null;
    this.doc.removeEventListener('pointerdown', this.onPressWhilePicked, true);
    this.drawLit();
  }

  /**
   * The skill window's double click on skill slot `skillIndex` (`CWndSkillTreeEx::OnLButtonDblClk`, `WndField.cpp:8318-8393`):
   * `SetSkillQueue( m_nCurQueueNum, 0, i )`, the skill after the last one of the action slot, unless the chain runs.
   */
  queueSkill(skillIndex: number): void {
    this.edits.queueSkill(skillIndex);
  }

  /**
   * Draws the own character's bars: the TASKBAR it last had (`OwnState.taskBar`; the bars are loaded anew when a new one
   * comes), with its inventory and skills and `data`'s catalogs. Before any TASKBAR, or with no own numbers (`own`
   * undefined), the bars are empty (`InitTaskBar`), and the rest of the bar is drawn all the same.
   */
  update(own: OwnState | undefined, data: TaskBarData): void {
    this.own = own;
    this.data = data;
    this.appletStates.clear();
    if (this.dirty) this.relayout();
    const message = own?.taskBar ?? null;
    if (message !== this.loadedFrom) {
      this.loadedFrom = message;
      this.loaded = TaskBar.load(own ?? null, message, data);
    }
    const { applets, items, queue, queueCount } = this.loaded;
    // A consumed stack may be referenced on a hidden bar too. Reconcile all rows before drawing the selected one.
    if (own) for (const row of items) row.forEach((shortcut, i) => {
      if (shortcut.kind === ShortcutKind.ITEM) this.itemView(row, i, own, data);
    });
    const view = (row: Shortcut[], i: number): SlotView => (own === undefined ? EMPTY_VIEW : this.slotView(row, i, own, data));
    // 2026-11-05: an item shortcut's cool-down sweep (RenderRadar, WndTaskBar.cpp:848-857, 960-970); 2026-12-02 a skill's
    // too, not a party skill's (`m_dwType != 2`, :895, :968), on the applet row, the item row and a phone's quick slots
    const cooling = (shortcut: Shortcut | undefined): number | null =>
      own === undefined ? null
        : shortcut?.kind === ShortcutKind.ITEM ? data.cooldown?.(shortcut.id) ?? null
          : shortcut?.kind === ShortcutKind.LORDSKILL ? data.lordCooldown?.(shortcut.id) ?? null
            : shortcut?.kind === ShortcutKind.SKILL && shortcut.type !== 2 ? data.skillCooldown?.(shortcut.id) ?? null
              // custom (owner 2026-12-07): an Assist entry's cool-down (its skill's, or the Summon's)
              : shortcut?.kind === ShortcutKind.APPLET ? this.appletStateOf(shortcut.id, data)?.cooldown ?? null : null;
    this.appletSlots.forEach((slot, i) => { this.draw(slot, view(applets, i)); drawCooldown(slot.element, cooling(applets[i])); });
    const bar = items[this.slotIndex]!;
    this.itemSlots.forEach((slot, i) => { this.draw(slot, view(bar, i)); drawCooldown(slot.element, cooling(bar[i])); });
    // m_nCurQueueNum slots of the action slot (:1017-1032). 2026-12-08 (owner: "make action slot cooldown proper"): a skill's
    // cool-down sweeps over its square as on the bars (custom: Neuz left the action slot's RenderCollTime commented out,
    // :1022-1024; a skill with a cool-down does not go in it, `SetSkillQueue`, so it shows only for one a TASKBAR loaded)
    this.queueSlots.forEach((slot, i) => {
      const held = i < queueCount;
      this.draw(slot, held ? view(queue, i) : EMPTY_VIEW);
      drawCooldown(slot.element, held ? cooling(queue[i]) : null);
    });
    // then the action points over it (:1035-1079), none under an Activation scroll
    const free = own === undefined || data.actionPointsFree?.() === true;
    this.drawActionPoints(free ? null : message?.actionPoint ?? 0, queueCount);
    // 2026-11-12: the phone's quick slots, bar 8's first slots whatever bar is shown
    const quickBar = items[QUICK_BAR]!;
    this.quick.forEach((slot, i) => { this.draw(slot, view(quickBar, i)); drawCooldown(slot.element, cooling(quickBar[i])); });
    this.quickRemove.textContent = data.texts?.get(REMOVE_TEXT)?.text || 'Remove';
    const number = String(this.slotIndex + 1);
    if (this.number.textContent !== number) this.number.textContent = number;
    // the action slot's button is called what its tooltip says (`PutTooTip`'s SHORTCUT_SKILLFUN, :678-682)
    const actionName = data.texts?.get('TID_GAME_SKILLSHORTCUT')?.text ?? '';
    if (actionName !== '' && this.action.getAttribute('aria-label') !== actionName) {
      this.action.setAttribute('aria-label', actionName);
    }
    this.gestures.setRemoveText(data.texts?.get(REMOVE_TEXT)?.text ?? '');
    this.drawLit();
    if (this.itemShortcutsChanged) { this.itemShortcutsChanged = false; this.commit(); }
    this.actionSlotWindow.update();
  }

  /** Takes the bar off and lets go of the keys. */
  dispose(): void {
    this.hideItemTip();
    this.menu.dispose();
    this.dropPick();
    this.cancelQuickHold();
    this.hideQuickRemove();
    this.quickSlots.remove();
    this.actionSlotWindow.dispose();
    this.layerObserver?.disconnect();
    this.gestures.dispose();
    this.view.removeEventListener('keydown', this.onKeyDown);
    this.view.removeEventListener('keyup', this.onKeyUp);
    this.view.removeEventListener('resize', this.onResize);
    this.touch.dispose();
    this.element.remove();
  }

  /**
   * `CWndTaskBar::Serialize`'s loading (`WndTaskBar.cpp:315-400`) of `message` (none: `InitTaskBar`'s empty bars):
   * - an applet-row skill that is not `CT_STEP` or `CT_GENERAL` (`isBarStyle`), or whose skill the catalog lacks, is
   *   emptied (:330-343); this needs the skills catalog, and without it (milestone 1) the skill stays, drawn plain; a party
   *   skill (`m_dwType` 2) has no row there and stays;
   * - an item shortcut whose object is a stackable item (`dwPackMax > 1`) keeps that item's ID, `m_dwItemId` (:345-357,
   *   :368-380), which finds another stack of it when the object goes (`itemView`);
   * - the action slot holds the queue's entries, `m_nCurQueueNum` of them (:399).
   * The entries are applied in order, a later one for the same slot replacing the first.
   */
  private static load(own: OwnState | null, message: TaskBarMessage | null, data: Omit<TaskBarData, 'texts'>): LoadedBars {
    const applets = Array.from({ length: MAX_SLOT_APPLET }, () => EMPTY);
    const items = Array.from({ length: MAX_SLOT_ITEM_COUNT }, () => Array.from({ length: MAX_SLOT_ITEM }, () => EMPTY));
    const itemIds = new Map<Shortcut[], Array<number | null>>();
    const bars: LoadedBars = { applets, items, queue: [], queueCount: 0, itemIds };
    for (const { slot, shortcut } of message?.applets ?? []) {
      applets[slot] = TaskBar.appletRowSkillKept(own, shortcut, data) ? shortcut : EMPTY;
      remember(bars, own, data, applets, slot, shortcut);
    }
    for (const { bar, slot, shortcut } of message?.items ?? []) {
      items[bar]![slot] = shortcut;
      remember(bars, own, data, items[bar]!, slot, shortcut);
    }
    const queue = (message?.queue ?? []).slice(0, MAX_SLOT_QUEUE);
    bars.queueCount = queue.length;
    bars.queue = [...queue, ...Array.from({ length: MAX_SLOT_QUEUE - queue.length }, () => EMPTY)];
    return bars;
  }

  /** `:330-343`: a skill of the applet row stays only as a `CT_STEP` or `CT_GENERAL` one (see `load`). */
  private static appletRowSkillKept(own: OwnState | null, shortcut: Shortcut, data: Pick<TaskBarData, 'skills'>): boolean {
    if (shortcut.kind !== ShortcutKind.SKILL || shortcut.type === 2 || data.skills === undefined) return true;
    const skillId = own?.skills[shortcut.id]?.skill;
    const prop = skillId === undefined ? undefined : data.skills.get(skillId);
    return prop !== undefined && isBarStyle(prop);
  }

  /**
   * What slot `i` of `row` shows (`SetTaskBarTexture`, `WndTaskBar.cpp:403-476`, and `OnDraw`, :821-1009), and what it is
   * called (`PutTooTip`, :547-684):
   * - an applet: its icon (none for an id the live build does not register, as `GetAppletFunc` finds nothing), and its
   *   hotkey over it (:889-896); called its description (`m_pAppletDesc`);
   * - an item: see `itemView`;
   * - a skill: its icon and name from the skills catalog (milestone 2), a plain greyed slot without it;
   * - a chat line (2026-11-09): icon_MacroChat.dds (`SetTaskBarTexture`, :457-460), called its line (`PutTooTip`,
   *   :582-585);
   * - the action slot's button (`SHORTCUT_SKILLFUN`): its icon_ActionSkill.dds, called TID_GAME_SKILLSHORTCUT;
   * - anything else (motions ...): a plain greyed slot.
   */
  private slotView(row: Shortcut[], i: number, own: OwnState, data: TaskBarData): SlotView {
    const shortcut = row[i]!;
    switch (shortcut.kind) {
      case ShortcutKind.NONE:
        return EMPTY_VIEW;
      case ShortcutKind.APPLET: {
        const found = APPLETS.get(shortcut.id);
        // custom (owner 2026-12-07): an Assist entry, drawn as its owner says (greyed, faded, its skill)
        const state = this.appletStateOf(shortcut.id, data);
        if (state !== null) {
          const icon = state.icon !== undefined ? state.icon : found?.icon ? themeKey(found.icon) : null;
          const name = state.name ?? (found === undefined ? '' : appletText(found.desc, data.texts ?? new Map()));
          return {
            kind: 'applet', greyed: state.greyed, icon, count: '', hotkey: '', name, faded: state.faded, tip: state.tip, lit: state.lit === true,
          };
        }
        const available = WINDOWS.has(shortcut.id) || shortcut.id === AppId.LOGOUT;
        return {
          kind: 'applet', greyed: !available, icon: found?.icon ? themeKey(found.icon) : null, count: '', hotkey: available ? found?.hotkey ?? '' : '',
          name: found === undefined ? '' : appletText(found.desc, data.texts ?? new Map()),
        };
      }
      case ShortcutKind.ITEM:
        return this.itemView(row, i, own, data);
      case ShortcutKind.CHAT:
        return { kind: 'chat', greyed: false, icon: CHAT_ICON, count: '', hotkey: '', name: shortcut.text };
      case ShortcutKind.SKILLFUN:
        // the action slot's button, called TID_GAME_SKILLSHORTCUT (`PutTooTip`, :675-679)
        return { kind: 'skill', greyed: false, icon: ACTION_ICON, count: '', hotkey: '', name: data.texts?.get('TID_GAME_SKILLSHORTCUT')?.text ?? '' };
      case ShortcutKind.LORDSKILL: {
        // 2026-11-11: a Lord skill (`SetTaskBarTexture`, WndTaskBar.cpp:437-443: the component's icon)
        const lord = data.lordSkills?.get(shortcut.id);
        return lord === undefined ? PLAIN_VIEW : { kind: 'skill', greyed: false, icon: lord.icon, count: '', hotkey: '', name: lord.name };
      }
      case ShortcutKind.MOTION:
      case ShortcutKind.EMOTICON: {
        // 2026-11-14: a motion's icon (Client/Icon) or an emoticon's picture (`SetTaskBarTexture`, WndTaskBar.cpp:445-467)
        const icon = this.iconOf(shortcut);
        const name = shortcut.kind === ShortcutKind.MOTION ? motionProp(shortcut.id)?.desc ?? '' : emoticonLine(shortcut.id);
        return icon === null ? PLAIN_VIEW : { kind: 'skill', greyed: false, icon, count: '', hotkey: '', name };
      }
      case ShortcutKind.SKILL: {
        if (shortcut.type === 2) {
          // Piece 7 M4: a party skill, the party catalog's (`WndTaskBar.cpp:403-476` reads `prj.GetPartySkill`)
          const party = data.partySkills?.get(shortcut.id);
          if (party === undefined || party.icon === null) return PLAIN_VIEW;
          return { kind: 'skill', greyed: false, icon: party.icon, count: '', hotkey: '', name: party.name };
        }
        const skillId = own.skills[shortcut.id]?.skill;
        const skill = skillId === undefined ? undefined : data.skills?.get(skillId);
        if (skill === undefined || skill.icon === null) return PLAIN_VIEW;
        return { kind: 'skill', greyed: false, icon: skill.icon, count: '', hotkey: '', name: skill.name };
      }
      default:
        return PLAIN_VIEW;
    }
  }

  /**
   * An item shortcut's view: its icon, greyed until items are used (Piece 5), called the item's name (`PutToolTip_Item`),
   * and for a stackable item (`dwPackMax > 1`) `m_Inventory.GetItemCount( m_dwItemId )`, every stack of it (:836-847,
   * :946-957, `Item.h:378-389`). An object that is gone takes the first other stack of the stackable item it was loaded
   * with (`m_Inventory.Find`, :859-881 and `UpdateItem`, :1114-1138); a slot with no such stack, or that held a
   * non-stackable item, empties. Rebinding/clearing item rows is sent to the server. With no inventory (it
   * could not be read) an item is a plain greyed slot.
   */
  private itemView(row: Shortcut[], i: number, own: OwnState, data: TaskBarData): SlotView {
    const inventory = own.inventory;
    if (inventory === null) return PLAIN_VIEW;
    let item: InventoryItem | undefined = inventory.get(row[i]!.id);
    const remembered = this.loaded.itemIds.get(row)?.[i] ?? null;
    if (item === undefined || (remembered !== null && item.itemId !== remembered)) {
      const itemId = remembered;
      item = itemId === null ? undefined : [...inventory.values()].find((other) => other.itemId === itemId);
      row[i] = item === undefined ? EMPTY : { ...row[i]!, id: item.objectId };
      const bar = this.loaded.items.indexOf(row);
      if (bar >= 0) {
        if (item) this.actions.sendAddItemTaskBar(bar, i, row[i]!);
        else this.actions.sendRemoveItemTaskBar(bar, i);
        this.itemShortcutsChanged = true;
      }
      if (item === undefined) return EMPTY_VIEW;
    }
    const itemId = item.itemId;
    const prop = data.itemProps.get(itemId);
    let count = '';
    if (stacks(itemId, data)) {
      let total = 0;
      for (const other of inventory.values()) if (other.itemId === itemId) total += other.count;
      count = String(total);
    }
    // 2026-11-09 (pets R2): a raised pet's icon by its level (`SetTexture`, Item.cpp:81-117)
    return { kind: 'item', greyed: false, icon: itemIconOf(item, prop), count, hotkey: '', name: prop?.name ?? '' };
  }

  /** custom (owner 2026-12-07): an Assist entry's state, asked once a frame (`update` clears them). */
  private appletStateOf(id: number, data: TaskBarData): AppletState | null {
    if (data.appletState === undefined) return null;
    let state = this.appletStates.get(id);
    if (state === undefined) { state = data.appletState(id); this.appletStates.set(id, state); }
    return state;
  }

  /** Puts `view` in `slot`, if it is not what it shows. */
  private draw(slot: SlotElement, view: SlotView): void {
    const shown = `${view.kind}|${view.greyed}|${view.icon ?? ''}|${view.count}|${view.hotkey}|${view.name}|${view.faded === true}|${view.tip ?? ''}|${view.lit === true}`;
    if (slot.shown === shown) return;
    slot.shown = shown;
    // custom (owner 2026-12-07): an Assist entry faded while it is not logged in, and why it is greyed as its tooltip
    slot.element.toggleAttribute('data-faded', view.faded === true);
    slot.element.toggleAttribute('data-lit', view.lit === true);
    if (view.tip === undefined || view.tip === '') slot.element.removeAttribute('title');
    else slot.element.title = view.tip;
    if (view.kind === '') delete slot.element.dataset.kind;
    else slot.element.dataset.kind = view.kind;
    slot.element.toggleAttribute('data-greyed', view.greyed);
    if (view.name === '') slot.element.removeAttribute('aria-label');
    else slot.element.setAttribute('aria-label', view.name);
    slot.icon.style.backgroundImage = view.icon === null ? '' : `url(${JSON.stringify(this.art.url(view.icon))})`;
    slot.count.textContent = view.count;
    slot.hotkey.textContent = view.hotkey;
  }

  /**
   * The action points over the action slot (`OnDraw`, `WndTaskBar.cpp:1035-1079`), `actionPoint` being `m_nActionPoint`, or
   * null for none drawn (an Activation scroll, `IsSMMode( SM_ACTPOINT )`, or no own character):
   * - the shade: from the second slot on, what `actionPointLit` leaves unlit, one flat `ARGB( 0x7f, 0, 0, 0 )` box
   *   `SKILL_SIZE + 2` px high to the fifth slot's end, whatever the slots hold (style.css `.hud-taskbar-ap`);
   * - the lamp (`RenderOutLineLamp`, :2856-2903): a pulsing violet glow, 10 px wide, round the first `actionPointLamp`
   *   slots, one px below the slots' top (style.css `.hud-taskbar-lamp`); none for an empty action slot.
   */
  private drawActionPoints(actionPoint: number | null, queueCount: number): void {
    const queueX = this.layout.queueX;
    const lit = actionPoint === null ? 0 : actionPointLit(actionPoint);
    const width = SKILL_SIZE * 4 - lit;
    const shade = actionPoint === null || width <= 0 ? null : { left: queueX + SKILL_SIZE + lit, width };
    if (this.shade.hidden !== (shade === null)) this.shade.hidden = shade === null;
    if (shade !== null) {
      this.setBox(this.shade, shade.left, SLOT_TOP, shade.width, SKILL_SIZE + 2);
    }
    const show = actionPoint === null ? 0 : actionPointLamp(actionPoint, queueCount);
    if (this.lamp.hidden !== (show === 0)) this.lamp.hidden = show === 0;
    if (show > 0) {
      if (this.lamp.dataset.show !== String(show)) this.lamp.dataset.show = String(show);
      this.setBox(this.lamp, queueX - LAMP_THICK, SLOT_TOP + 1 - LAMP_THICK, SKILL_SIZE * show + 2 * LAMP_THICK, SKILL_SIZE + 2 * LAMP_THICK);
    }
  }

  /** `place`, touching the element's style only where it changes (it is drawn each frame). */
  private setBox(element: HTMLElement, left: number, top: number, width: number, height: number): void {
    const box = [`${left}px`, `${top}px`, `${width}px`, `${height}px`] as const;
    const style = element.style;
    if (style.left !== box[0]) style.left = box[0];
    if (style.top !== box[1]) style.top = box[1];
    if (style.width !== box[2]) style.width = box[2];
    if (style.height !== box[3]) style.height = box[3];
  }

  /**
   * The rows the shortcut carried may go to, lit (`OnDraw`, :769-819, `D3DCOLOR_ARGB( m_dwHighAlpha..., 0, 0, 255 )`, the
   * style sheet's pulse): for a job skill (type 0) the action slot, and the item row when it is a `CT_STEP` or `CT_GENERAL`
   * one; for a party skill the item row; for an applet, item or motion the item row (and the applet row, which the browser
   * does not edit). Nothing else lights a row.
   */
  private drawLit(): void {
    const carried = this.gestures.dragged ?? this.picked;
    const shortcut = carried === null ? null : this.edits.carriedShortcut(carried);
    let item = false;
    let queue = false;
    if (shortcut !== null) {
      if (shortcut.kind === ShortcutKind.SKILL && shortcut.type === 0) {
        const skill = this.edits.skillOf(shortcut.id);
        item = skill !== undefined && isBarStyle(skill);
        queue = true;
      } else {
        item = shortcut.kind === ShortcutKind.SKILL || shortcut.kind === ShortcutKind.APPLET || shortcut.kind === ShortcutKind.ITEM ||
          shortcut.kind === ShortcutKind.MOTION || shortcut.kind === ShortcutKind.CHAT || shortcut.kind === ShortcutKind.LORDSKILL;
      }
    }
    const shown = `${item}|${queue}`;
    if (shown === this.litShown) return;
    this.litShown = shown;
    this.litItem.hidden = !item;
    this.litQueue.hidden = !queue;
    // 2026-11-12: the quick slots take what the item row takes, and light with it
    this.quickSlots.toggleAttribute('data-lit', item);
  }

  /**
   * Lays the bar out for its layer's width (`taskBarLayout`): its picture, its controls, its slots; the layout of the
   * windows ends above it (`setLayoutBottom`, `WndTaskBar.cpp:1176-1178`); and the Start menu stands above its left end,
   * at its own scale, not the bar's (it is 192 px wide: a narrow screen, which draws the bar smaller, leaves it room). With
   * a mouse that is 1, and on a touch screen up to `TOUCH_MENU_SCALE` (its lines a finger's); either is smaller where
   * the room above the bar is too short for the menu (`TaskMenu.height`).
   */
  private relayout(): void {
    const parent = this.element.parentElement;
    if (parent !== this.observedLayer && typeof ResizeObserver === 'function') {
      this.layerObserver?.disconnect();
      this.layerObserver = null;
      this.observedLayer = parent;
      if (parent !== null) {
        this.layerObserver = new ResizeObserver(() => { this.dirty = true; });
        this.layerObserver.observe(parent);
      }
    }
    const style = parent === null ? null : this.view.getComputedStyle(parent);
    const safeLeft = parseFloat(style?.getPropertyValue('--game-safe-left') ?? '') || 0;
    const safeRight = parseFloat(style?.getPropertyValue('--game-safe-right') ?? '') || 0;
    const safeBottom = parseFloat(style?.getPropertyValue('--game-safe-bottom') ?? '') || 0;
    const available = Math.max(0, (parent?.clientWidth ?? 0) - safeLeft - safeRight);
    // Typing and compatibility mouse events must not swap a phone's layout to the desktop bar.
    // 2026-11-29 (tablets): a touch screen up to 1600 px wide has the phone's bar, as the style sheet's phone rule
    // (`(max-width: 1600px) and (pointer: coarse)`); a computer touched (`touch()`, its mouse the main pointer) keeps the
    // old 1000 px, so that a touch laptop's bar does not go to the phone's while its style sheet stays the desktop's.
    const layerWidth = parent?.clientWidth ?? 0;
    const mobile = (this.view.matchMedia?.('(pointer: coarse)').matches === true && layerWidth <= 1600) ||
      (this.touch() && layerWidth <= 1000);
    // The width from equal gutters (as when it stood centred), even with an asymmetric notch; it stands at the left (below).
    const width = mobile
      ? Math.round(PHONE_BAR_SHARE * Math.min(720, Math.max(0, (parent?.clientWidth ?? 0) - 2 * Math.max(safeLeft, safeRight) - 32)))
      : available;
    // a layer not laid out yet is tried again at the next update
    this.dirty = width === 0;
    const layout: TaskBarLayout = mobile ? {
      ...taskBarLayout(width), width: 620, picture: 'wndTaskBar800.bmp', applets: 0,
      itemX: 106, queueX: 458, up: rect(404, 8, 418, 20), down: rect(404, 32, 418, 44),
      scale: width > 0 ? width / 620 : 1,
    } : taskBarLayout(width);
    this.layout = layout;
    const strip = this.strip;
    strip.classList.toggle('is-mobile-layout', mobile);
    strip.style.setProperty('--taskbar-art', themeUrl(this.art, layout.picture));
    // custom (owner 2026-11-30): where the bare stretch the 1-9 labels copy lies in the picture (`SLOT_KEY_GAP`)
    strip.style.setProperty('--slot-key-gap', `${(mobile ? layout.itemX + PHONE_ART_SHIFT : layout.itemX) + SLOT_KEY_GAP}px`);
    const height = TASKBAR_HEIGHT * layout.scale;
    this.element.classList.toggle('is-floating', mobile);
    this.phoneLayout = mobile;
    // 2026-11-12 (owner): a phone's bar stands at the bottom left, not centred; the right is Attack's and the quick slots'.
    // 2026-11-13 (owner): at the left edge itself, not in by a notch's inset (the notch is mid-height, the bar at the bottom)
    const phoneLeft = 0;
    this.element.style.left = mobile ? `${phoneLeft}px` : '';
    this.element.style.width = mobile ? `${width}px` : '';
    this.element.style.height = mobile ? `${height}px` : '';
    strip.style.width = `${layout.width}px`;
    strip.style.backgroundImage = themeUrl(this.art, layout.picture);
    strip.style.transform = layout.scale === 1 ? '' : `scale(${layout.scale})`;
    strip.dataset.layout = String(layout.width);
    const room = (parent?.clientHeight ?? 0) - height;
    const touch = this.touch();
    const most = mobile ? PHONE_MENU_SCALE : touch ? TOUCH_MENU_SCALE : 1;
    // 2026-11-12: a touch screen whose room would draw one column's lines under their 22 px (a landscape phone's fourteen
    // lines) lays them out in two columns
    this.menu.setColumns(touch && room > 0 && room < taskMenuHeight(MENU.length, 1) ? 2 : 1);
    this.menu.place(room > 0 ? Math.min(most, room / this.menu.height) : layout.scale, height);
    if (parent !== null) {
      parent.style.setProperty('--hud-taskbar-height', `${height}px`);
      parent.style.setProperty('--hud-taskbar-left', mobile ? `${phoneLeft}px` : '0px');
      parent.style.setProperty('--hud-taskbar-width', `${layout.width * layout.scale}px`);
      parent.style.setProperty('--hud-taskbar-bottom', mobile ? '0px' : 'var(--game-safe-bottom, 0px)');
      // 2026-11-12: a floating bar reaches past the layer's bottom by the home indicator's inset (style.css,
      // `.hud-taskbar.is-floating`): the windows' room ends at its top, where the docked chat stands
      setLayoutBottom(parent, mobile ? Math.max(0, height - safeBottom) : height);
    }
    // the bar's top where it is drawn: a floating bar reaches past the layer's bottom by the home indicator's inset
    // (style.css, `.hud-taskbar.is-floating`)
    this.phoneDock = mobile && parent !== null
      ? { left: phoneLeft, top: this.element.offsetTop || parent.clientHeight - height, width: layout.width * layout.scale, height } : null;
    this.gestures.closeMenu();

    this.placeRect(this.up, layout.up);
    this.placeRect(this.down, layout.down);
    // the bar's number at the up arrow's left, 2 px over its bottom (:1085-1088)
    this.number.style.left = `${layout.up.left}px`;
    this.number.style.top = `${layout.up.bottom - 2}px`;
    // the action slot's button left of it, 5 px apart (:1011-1012)
    this.place(this.action, layout.queueX - ICON_SIZE - 5, SLOT_TOP, ICON_SIZE, ICON_SIZE);
    this.place(this.litItem, layout.itemX - 6, LIT.top, ITEM_ROW_WIDTH + 12, LIT.height);
    this.place(this.litQueue, layout.queueX - 3, LIT.top, QUEUE_ROW_WIDTH + 7, LIT.height);

    for (const slot of [...this.appletSlots, ...this.itemSlots, ...this.queueSlots]) slot.element.remove();
    this.appletSlots = this.makeSlots('applet', layout.applets, layout.appletX, ICON_SIZE, (i) => this.pressApplet(i));
    // a right click takes an applet slot's shortcut off (OnRButtonUp's RECT_APPLET, 2026-11-05)
    this.appletSlots.forEach((slot, i) => slot.element.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (byFinger(event) || this.gestures.holding) return;
      this.edits.rightClickApplet(i);
    }));
    this.itemSlots = this.makeSlots('item', MAX_SLOT_ITEM, layout.itemX, ICON_SIZE, (i) => this.pressItemSlot(i));
    // custom (owner 2026-11-30): each item slot's key, and its 1-9 label (shown with 1-9 chosen, style.css), first in the
    // slot so that its icon is drawn over the label's last row
    this.itemSlots.forEach((slot, i) => {
      slot.element.setAttribute('aria-keyshortcuts', slotKeyName(i, this.slotKeys));
      const label = this.doc.createElement('span');
      label.className = 'hud-slot-key';
      label.setAttribute('aria-hidden', 'true');
      label.textContent = slotKeyName(i, 'digits');
      slot.element.prepend(label);
    });
    // the item tooltip while the mouse is over an item shortcut (2026-11-05); a press, which may start a drag, takes it away
    this.itemSlots.forEach((slot, i) => {
      slot.element.addEventListener('mouseenter', () => this.showItemTip(i, slot.element));
      slot.element.addEventListener('mouseleave', () => this.hideItemTip());
      slot.element.addEventListener('pointerdown', () => this.hideItemTip());
    });
    this.queueSlots = this.makeSlots('queue', MAX_SLOT_QUEUE, layout.queueX, SKILL_SIZE, (i) => this.pressQueueSlot(i));
    for (const [row, slots] of [['item', this.itemSlots], ['queue', this.queueSlots]] as const) {
      slots.forEach((slot, i) => this.editable(slot.element, row, i));
    }
    // the lit rows, then the action points' shade and lamp over the action slot (drawn after the slots, :1035-1079)
    strip.append(...[...this.appletSlots, ...this.itemSlots, ...this.queueSlots].map((slot) => slot.element), this.litItem,
      this.litQueue, this.shade, this.lamp);
  }

  /** `count` slots of `size` px from `left`, `size` apart, at the rows' top. */
  private makeSlots(row: string, count: number, left: number, size: number, press: (i: number) => void): SlotElement[] {
    return Array.from({ length: count }, (_, i) => {
      const element = this.button('hud-slot', () => {
        if (this.swallowClick) {
          this.swallowClick = false;
          return;
        }
        press(i);
      });
      // a new press on a slot: a click left over from a drag or a long press that made none is no longer awaited (on the
      // slots, not the strip: a listener makes an element one Chromium moves nearby taps onto)
      element.addEventListener('pointerdown', () => {
        this.swallowClick = false;
      });
      element.dataset.row = row;
      element.dataset.slot = String(i);
      this.place(element, left + i * size, SLOT_TOP, size, size);
      const icon = this.doc.createElement('span');
      icon.className = 'hud-slot-icon';
      const count = this.doc.createElement('span');
      count.className = 'hud-slot-count';
      const hotkey = this.doc.createElement('span');
      hotkey.className = 'hud-slot-hotkey';
      hotkey.setAttribute('aria-hidden', 'true');
      element.append(icon, count, hotkey);
      return { element, icon, count, hotkey, shown: null };
    });
  }

  /**
   * The edits' presses on slot `i` of the item row or the action slot: the mouse's button down, which a move makes a drag
   * of its shortcut (`OnLButtonDown`, `OnMouseMove`, :2143-2176); a finger held on it, which offers to take the shortcut
   * off; a right click, which takes it off (`OnRButtonUp`, :1473-1512; a finger's long press makes a `contextmenu` too,
   * which is the long press's).
   */
  private editable(element: HTMLElement, row: 'item' | 'queue', i: number): void {
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.shortcutAt(row, i) === null) return;
      if (byFinger(event)) this.gestures.startHold(event, row, i);
      else this.gestures.press(row === 'item' ? { from: 'item', bar: this.slotIndex, slot: i } : { from: 'queue', slot: i }, event);
    });
    element.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      if (byFinger(event) || this.gestures.holding) return;
      this.edits.rightClick(row, i);
    });
  }

  /** The shortcut in slot `i` of `row` of the bar shown, or null for an empty one. */
  private shortcutAt(row: 'item' | 'queue', i: number): Shortcut | null {
    const { items, queue, queueCount } = this.loaded;
    const shortcut = row === 'item' ? items[this.slotIndex]![i]! : i < queueCount ? queue[i]! : EMPTY;
    return shortcut.kind === ShortcutKind.NONE ? null : shortcut;
  }

  /**
   * `ObjectExecutor( SHORTCUT_APPLET, id )` (`WndManager.cpp:2566-2700`) for Piece 4: an applet of its windows opens (or
   * closes) it, `APP_LOGOUT` asks the owner to log out (`CWndLogOut`, :2610-2621), and the others do nothing.
   */
  private execute(id: number): void {
    const window = WINDOWS.get(id);
    if (window !== undefined) this.actions.open(window);
    else if (id === AppId.LOGOUT) this.actions.logOut();
    else this.actions.runApplet?.(id); // custom (owner 2026-12-07): an Assist entry
  }

  /**
   * A press on applet slot `i` (`OnLButtonUp`'s `ObjectExecutor`, :2178-2188): an applet runs, an empty slot is nothing, and
   * any other shortcut is the owner's (a skill of the applet row is used as a bar's is).
   */
  private pressApplet(i: number): void {
    if (this.placePicked({ row: 'applet', slot: i })) return;
    const shortcut = this.loaded.applets[i]!;
    if (shortcut.kind === ShortcutKind.APPLET) this.execute(shortcut.id);
    else if (shortcut.kind !== ShortcutKind.NONE) this.actions.useAppletSlot(i, shortcut);
  }

  /** The tooltip of the item on slot `i` of the bar shown, above `anchor` (not for a finger, nor while a shortcut is carried). */
  private showItemTip(i: number, anchor: HTMLElement): void {
    this.hideItemTip();
    if (this.carrying || this.view.matchMedia?.('(pointer: coarse)').matches === true) return;
    const shortcut = this.loaded.items[this.slotIndex]?.[i];
    // 2026-11-14: a motion's and an emoticon's tooltip too (PutTooTip, WndTaskBar.cpp:584-587, :631-670)
    const motion = shortcut !== undefined && (shortcut.kind === ShortcutKind.MOTION || shortcut.kind === ShortcutKind.EMOTICON);
    if (shortcut === undefined || (!motion && shortcut.kind !== ShortcutKind.ITEM)) return;
    const item = motion ? undefined : this.own?.inventory?.get(shortcut.id);
    const tip = motion ? this.data.shortcutTip?.(shortcut) ?? null : item === undefined ? null : this.data.itemTooltip?.(item) ?? null;
    if (tip === null) return;
    tip.classList.add('hud-taskbar-tooltip');
    this.doc.body.append(tip);
    positionItemDetails(tip, anchor, this.doc);
    this.itemTip = tip;
  }

  private hideItemTip(): void {
    this.itemTip?.remove();
    this.itemTip = undefined;
  }

  /** A press on slot `i` of the bar shown: with a skill picked by a finger, the skill goes there; else it is used. */
  private pressItemSlot(i: number): void {
    if (this.placePicked({ row: 'item', slot: i })) return;
    this.useItemSlot(i);
  }

  /**
   * A press on slot `i` of the action slot: only a picked skill goes there; a slot of it is not used (`m_dwData != 2`, :2183).
   * 2026-11-13 (owner): with nothing picked, a phone's tap opens (or closes) the Action Slot window, which adds and takes out
   * its skills.
   */
  private pressQueueSlot(i: number): void {
    if (this.placePicked({ row: 'queue', slot: i })) return;
    if (this.phoneLayout) this.actionSlotWindow.toggle();
  }

  /**
   * 2026-11-12: a tap on quick slot `i` (bar 8's slot `i`): what a finger picked goes there (ADDITEMTASKBAR for bar 8);
   * else its shortcut is used as the bar's slot would be; an empty slot is nothing.
   */
  private pressQuickSlot(i: number): void {
    if (this.quickSwallow === i) {
      this.quickSwallow = -1;
      return;
    }
    if (this.placePicked({ row: 'item', slot: i, bar: QUICK_BAR })) return;
    const shortcut = this.loaded.items[QUICK_BAR]![i]!;
    if (shortcut.kind === ShortcutKind.NONE) return;
    if (shortcut.kind === ShortcutKind.APPLET) this.execute(shortcut.id);
    else this.actions.useSlot(QUICK_BAR, i, shortcut);
  }

  /** A finger held on a filled quick slot: after `QUICK_HOLD_MS`, without moving, its Remove line (the bar's long press). */
  private holdQuickSlot(i: number, event: PointerEvent): void {
    this.quickSwallow = -1;
    this.cancelQuickHold();
    if (event.button !== 0 || this.picked !== null || this.loaded.items[QUICK_BAR]![i]!.kind === ShortcutKind.NONE) return;
    const timer = setTimeout(() => {
      this.quickHold = null;
      this.removeQuickListeners();
      this.quickSwallow = i;
      this.showQuickRemove(i);
    }, QUICK_HOLD_MS);
    this.quickHold = { slot: i, pointerId: event.pointerId, x: event.clientX, y: event.clientY, timer };
    this.view.addEventListener('pointermove', this.onQuickMove);
    this.view.addEventListener('pointerup', this.onQuickUp);
    this.view.addEventListener('pointercancel', this.onQuickUp);
  }

  private readonly onQuickMove = (event: PointerEvent): void => {
    const hold = this.quickHold;
    if (hold === null || event.pointerId !== hold.pointerId) return;
    if (Math.hypot(event.clientX - hold.x, event.clientY - hold.y) > QUICK_SLOP) this.cancelQuickHold();
  };

  private readonly onQuickUp = (event: PointerEvent): void => {
    if (this.quickHold !== null && event.pointerId === this.quickHold.pointerId) this.cancelQuickHold();
  };

  private cancelQuickHold(): void {
    if (this.quickHold !== null) clearTimeout(this.quickHold.timer);
    this.quickHold = null;
    this.removeQuickListeners();
  }

  private removeQuickListeners(): void {
    this.view.removeEventListener('pointermove', this.onQuickMove);
    this.view.removeEventListener('pointerup', this.onQuickUp);
    this.view.removeEventListener('pointercancel', this.onQuickUp);
  }

  /** The Remove line over quick slot `i`; a press anywhere else puts it away. */
  private showQuickRemove(i: number): void {
    const slot = this.quick[i]!.element;
    this.quickRemoveSlot = i;
    this.quickRemove.hidden = false;
    // centred over the slot, 4 px above it (style.css: translate(-50%, -100%))
    this.quickRemove.style.left = `${slot.offsetLeft + slot.offsetWidth / 2}px`;
    this.quickRemove.style.top = `${slot.offsetTop - 4}px`;
    this.doc.addEventListener('pointerdown', this.onPressWhileRemove, true);
  }

  private hideQuickRemove(): void {
    this.quickRemoveSlot = -1;
    this.quickRemove.hidden = true;
    this.doc.removeEventListener('pointerdown', this.onPressWhileRemove, true);
  }

  private readonly onPressWhileRemove = (event: Event): void => {
    if (event.target !== this.quickRemove) this.hideQuickRemove();
  };

  /** What a finger picked goes to `target`, as a drop there would take it, and is let go whatever came of it. */
  private placePicked(target: DropTarget): boolean {
    const picked = this.picked;
    if (picked === null) return false;
    this.dropPick();
    // 2026-11-13 (owner, "some skills cannot be put in the taskbar"): Neuz's item rows take a job skill of CT_STEP or
    // CT_GENERAL only (OnDropIcon, WndTaskBar.cpp:2026-2041), silently; a finger that tapped a circle or finish skill on
    // them is told where it goes
    if (picked.from === 'skills' && target !== null && target !== 'bar' && (target.row === 'item' || target.row === 'applet')) {
      const skill = this.edits.skillOf(picked.skillIndex);
      if (skill !== undefined && !isBarStyle(skill)) {
        this.actions.say(`${skill.name}: a combo skill goes in the Action Slot only (tap the Action Slot to set it).`, 0xffff8040);
        return true;
      }
    }
    this.edits.dropOn(picked, target);
    return true;
  }

  /**
   * A press while a finger's pick waits: in the skill window, or on a slot of the item row, the action slot or the applet
   * row (whose tap then places it), it keeps; anywhere else (the world, the bar's buttons, another window) it lets it go.
   */
  private readonly onPressWhilePicked = (event: Event): void => {
    const target = event.target as Element | null;
    if (target !== null && this.pickedWithin?.contains(target) === true) return;
    const slot = typeof target?.closest === 'function' ? target.closest<HTMLElement>('.hud-slot[data-row]') : null;
    // 2026-11-12: a quick slot takes what the item row takes
    if (slot !== null && slot.dataset.row === 'quick' && this.quickSlots.contains(slot)) return;
    // 2026-11-12: a bag item goes on the item row only, as the desktop's drag from the bag does (InventoryWindow.onDrop)
    // 2026-11-14: a motion or an emoticon on the item and applet rows, not the action slot (OnDropIcon)
    // 2026-12-07: and the chat's line, as a motion (OnDropIcon puts SHORTCUT_CHAT on those two, WndTaskBar.cpp:1985-1992);
    // an applet (Advance Assist 2) the same
    const rows = this.picked?.from === 'inventory' ? ['item']
      : this.pickedMotion !== null || this.picked?.from === 'chat' || this.picked?.from === 'applet' || this.picked?.from === 'partySkills'
        ? ['item', 'applet'] : ['item', 'queue', 'applet'];
    if (slot !== null && this.strip.contains(slot) && rows.includes(slot.dataset.row ?? '')) return;
    this.dropPick();
  };

  /**
   * Slot `i` of the bar shown, pressed or by its F-key (`ObjectExecutor( lpShortcut )`, :2409-2427): an applet runs, an empty
   * slot is nothing, and the rest is the owner's (`useSlot`), with the shortcut the slot holds.
   */
  private useItemSlot(i: number): void {
    const shortcut = this.loaded.items[this.slotIndex]![i]!;
    if (shortcut.kind === ShortcutKind.NONE) return;
    if (shortcut.kind === ShortcutKind.APPLET) this.execute(shortcut.id);
    else this.actions.useSlot(this.slotIndex, i, shortcut);
  }

  /** The bars as edited, put back in `OwnState.taskBar` (Neuz's bars are the window's own: `m_aSlotItem`, `m_aSlotQueue`). */
  private commit(): void {
    const own = this.own;
    if (own === undefined) return;
    const { applets, items, queue, queueCount } = this.loaded;
    const message: TaskBarMessage = {
      applets: applets.flatMap((shortcut, slot) => (shortcut.kind === ShortcutKind.NONE ? [] : [{ slot, shortcut }])),
      items: items.flatMap((row, bar) =>
        row.flatMap((shortcut, slot) => (shortcut.kind === ShortcutKind.NONE ? [] : [{ bar, slot, shortcut }]))),
      queue: queue.slice(0, queueCount),
      actionPoint: own.taskBar?.actionPoint ?? 0,
    };
    own.taskBar = message;
    this.loadedFrom = message;
    // drawn at once, not at the next frame's update
    this.update(own, this.data);
  }

  /** A shortcut's picture: a skill's or an item's icon of the catalogs, an applet's, or none. */
  private iconOf(shortcut: Shortcut): string | null {
    if (shortcut.kind === ShortcutKind.SKILL) {
      return shortcut.type === 2 ? this.data.partySkills?.get(shortcut.id)?.icon ?? null : this.edits.skillOf(shortcut.id)?.icon ?? null;
    }
    if (shortcut.kind === ShortcutKind.APPLET) {
      const own = this.appletStateOf(shortcut.id, this.data)?.icon; // custom (owner 2026-12-07): an Assist skill slot
      if (own) return own;
      const icon = APPLETS.get(shortcut.id)?.icon;
      return icon ? themeKey(icon) : null;
    }
    if (shortcut.kind === ShortcutKind.LORDSKILL) return this.data.lordSkills?.get(shortcut.id)?.icon ?? null; // 2026-11-11
    // 2026-11-14: a motion's icon and an emoticon's picture (the Motion window's)
    if (shortcut.kind === ShortcutKind.MOTION) {
      const prop = motionProp(shortcut.id);
      return prop === undefined ? null : themeKey(prop.icon);
    }
    if (shortcut.kind === ShortcutKind.EMOTICON) return shortcut.id < EMOTICON_COUNT ? chatEmoticonKey(shortcut.id) : null;
    // 2026-12-08 (owner, "no drag icon for chat message"): a chat line carried from the macro mark or a slot shows
    // icon_MacroChat.dds, as its slot does (CWndMacroChat's m_GlobalShortcut.m_pTexture, WndCommunication.cpp:110)
    if (shortcut.kind === ShortcutKind.CHAT) return CHAT_ICON;
    if (shortcut.kind === ShortcutKind.SKILLFUN) return ACTION_ICON; // the action slot's button (:469-472)
    if (shortcut.kind === ShortcutKind.ITEM) {
      const item = this.own?.inventory?.get(shortcut.id);
      return item === undefined ? null : itemIconOf(item, this.data.itemProps.get(item.itemId)); // pets R2
    }
    return null;
  }

  /** A button of the bar: out of the tab order, and given no focus by a press, so that Space and Enter never press it. */
  private button(className: string, press: () => void): HTMLButtonElement {
    const button = this.doc.createElement('button');
    button.type = 'button';
    button.className = className;
    // the bar's slots are drawn by CWndTaskBar itself, which plays no sound (WndTaskBar.cpp has no PLAYSND): only the Start
    // button is a CWndButton's click (Piece 6 M2)
    if (className !== 'hud-taskbar-start') button.dataset.silent = '';
    button.tabIndex = -1;
    button.addEventListener('mousedown', (event) => event.preventDefault());
    // 2026-11-13 (owner, "can't press the task bar or the quick slots while walking"): a browser makes no click of a finger's
    // tap while another finger is down (the joystick's), so a finger's press runs at its lift on the button, and the click
    // that may follow it is not run again (as Attack and Jump act on the touch, attackButton.ts)
    let finger: { id: number; x: number; y: number } | null = null;
    let fingerRanAt = -Infinity;
    button.addEventListener('pointerdown', (event) => {
      finger = byFinger(event) ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
    });
    button.addEventListener('pointercancel', () => { finger = null; });
    button.addEventListener('pointerup', (event) => {
      const down = finger;
      finger = null;
      if (down === null || event.pointerId !== down.id) return;
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > FINGER_TAP_SLOP) return;
      fingerRanAt = event.timeStamp;
      press();
    });
    button.addEventListener('click', (event) => {
      const after = event.timeStamp - fingerRanAt;
      fingerRanAt = -Infinity;
      if (after >= 0 && after < FINGER_CLICK_MS) return;
      press();
    });
    return button;
  }

  private place(element: HTMLElement, left: number, top: number, width: number, height: number): void {
    element.style.left = `${left}px`;
    element.style.top = `${top}px`;
    element.style.width = `${width}px`;
    element.style.height = `${height}px`;
  }

  private placeRect(element: HTMLElement, { left, top, right, bottom }: Rect): void {
    this.place(element, left, top, right - left, bottom - top);
  }

  /**
   * The keys the task bar reads: F1-F9 the slots of the bar shown (`CWndTaskBar::Process`, :2395-2427; F10, which reads past
   * the bar into the next one's first slot, is not copied), 1-8 the bar (`CWndMgr::Process`, `WndManager.cpp:3541-3582`), and
   * the hotkeys of Piece 4's windows, H and K (:2359-2388). A held F-key repeats, as Neuz's key table does (every WM_KEYDOWN,
   * the repeats too, sets `g_bKeyTable`, `Neuz.cpp:1361`, with `__XKEYEDGE` off). The digits and the hotkeys work once a
   * press: a choice — Neuz repeats them too while the key is held, which for H opens and closes the window by turns. While a
   * shortcut is carried (`carrying`) the F-keys and the hotkeys do nothing (`Process` reads them only with
   * `m_GlobalShortcut` empty, :2331-2338), the digits still switch the bar. Not with Ctrl, Alt or Meta, nor while typing in
   * a field. Custom (owner 2026-11-30, slotKeys.ts): with 1-9 chosen the two swap: 1-9 use the slots (held, they repeat;
   * not while carrying) and F1-F8 switch the bar; F1-F9 stay kept from the browser, and a digit typed in a field is the
   * field's (the chat's line passes on the F-keys only).
   */
  private readonly onKeyDown = (event: KeyboardEvent): void => {
    const fKey = isBarFKey(event.code);
    // 2026-11-09: the desktop chat's line passes F1 to F9 on (data-fkeys; Neuz.cpp:1222-1223)
    const passed = fKey && (event.target as HTMLElement | null)?.dataset?.fkeys !== undefined;
    if (event.ctrlKey || event.altKey || event.metaKey || (typing(event.target) && !passed)) return;
    // F5 would reload the page, F1 open the browser's help...
    if (fKey) event.preventDefault();
    const key = slotKeyUse(event.code, this.slotKeys);
    if (key?.use === 'slot') {
      if (!this.carrying) this.useItemSlot(key.index);
      return;
    }
    if (key?.use === 'bar') {
      if (!event.repeat) this.setBar(key.index);
      return;
    }
    // F9 with 1-9 chosen: no use, kept from the browser above
    if (key !== null || event.repeat) return;
    const letter = /^Key([A-Z])$/.exec(event.code)?.[1];
    const id = letter === undefined ? undefined : HOTKEYS.get(letter);
    if (id !== undefined && !this.carrying) this.execute(id);
  };

  /** C as it is let go: the action slot (`CWndWorld::OnKeyUp`, `WndWorld.cpp:7712-7729`, the default interface). */
  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.altKey || event.metaKey || typing(event.target)) return;
    if (event.code === 'KeyC') this.actions.useActionSlot();
  };

  private readonly onResize = (): void => {
    this.dirty = true;
  };
}
