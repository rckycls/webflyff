// Neuz's applets: the windows and functions an `APP_*` id names, which the task bar's slots, its Start menu and the
// hotkeys run (`CWndMgr::ObjectExecutor`). The table copies `CWndMgr::AddAllApplet` (`_Interface/FuncApplet.cpp:175-302`),
// which registers each applet's icon, its description (the tooltip, `m_pAppletDesc`) and its hotkey.

import { OWN_ICON_FILES } from './ownIcons';

/** A text an applet names: a TID of the texts catalog (`GETTEXT`), or one the C++ writes as it is (`_T( "..." )`). */
export type AppletText = { tid: string } | { text: string };

/**
 * An applet of `CWndMgr::AddAllApplet`: its `APP_*` name, its icon in Client/Icon (none for two; FlyffWeb's own for the
 * client's own windows, ownIcons.ts), description, hotkey.
 */
export interface Applet {
  name: string;
  icon: string | null;
  desc: AppletText;
  hotkey: string | null;
}

const applet = (name: string, icon: string | null, desc: string, hotkey: string | null = null): Applet => ({
  name, icon, desc: desc.startsWith('TID_') ? { tid: desc } : { text: desc }, hotkey,
});

/** The `APP_*` ids the client names (`Resource/ResData.h`). */
export const AppId = {
  NAVIGATOR: 1000,
  MAP: 228,
  STATUS1: 577,
  CHARACTER3: 764,
  SKILL3: 622,
  INVENTORY: 1003,
  QUEST_EX_LIST: 859,
  MESSENGER_EX: 302,
  PARTY: 195,
  LOGOUT: 1100,
  /** The Option window (Piece 6 M2: its sound sliders only). */
  OPTIONEX: 412,
  /**
   * 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): APP_COMM_ITEM
   * (Resource/ResData.h), the Item Time window, J (FuncApplet.cpp:225).
   */
  COMM_ITEM: 398,
  /** 2026-11-15 (owner, Guild Siege C2): the Siege Ranking window, the client's own id (no applet of Neuz's). */
  SIEGE_RANKING: 9001,
  /** custom (owner 2026-11-15): the Auto Play window, the client's own id. */
  AUTO_PLAY: 9002,
  /** custom (owner 2026-11-16): the Pet Filter window, the client's own id (the post's 2022 is APP_MAP_EX here). */
  PETFILTER: 9003,
  /** custom (owner 2026-11-19): the Awaken window, the client's own id. */
  AWAKEN: 9004,
  /** custom (owner 2026-11-19): the Teleport window, the client's own id (9004 is the Awaken window's). */
  TELEPORT: 9005,
  /** custom (owner 2026-11-20): the Redeem Code window, the client's own id. */
  REDEEM_CODE: 9006,
  /** custom (owner 2026-11-20): the Quick Job Change window, the client's own id. */
  QUICK_JOB_CHANGE: 9007,
  /** custom (owner 2026-11-24): the Item Directory window, the client's own id. */
  ITEM_DIRECTORY: 9008,
  /** custom (owner 2026-11-26): the GTOP100 Vote window, the client's own id. */
  VOTE: 9009,
  /** custom (owner 2026-11-28): the Quiz Event window, the client's own id. */
  QUIZ: 9010,
  /** custom (owner 2026-11-30): the Party Finder window, the client's own id. */
  PARTY_FINDER: 9011,
  /** custom (owner 2026-11-30): the Guild Finder window, the client's own id. */
  GUILD_FINDER: 9012,
  /** custom (owner 2026-12-01): the Dungeons window (the daily dungeon), the client's own id (9012 is the Guild Finder's). */
  DUNGEONS: 9013,
  /** custom (owner 2026-12-02): the Advance Assist window, the client's own id. */
  ADVANCE_ASSIST: 9014,
  /**
   * custom (owner 2026-12-07): Advance Assist 2. The Assist's task bar entries, the client's own ids (none in the Start
   * menu): its three skill slots, Rebuff All, Heal Now, Resurrect, Follow/Stay, Summon. The World and the database keep an
   * applet shortcut's id as it is, so they need nothing new.
   */
  ASSIST_SKILL1: 9015,
  ASSIST_SKILL2: 9016,
  ASSIST_SKILL3: 9017,
  ASSIST_REBUFF: 9018,
  ASSIST_HEAL: 9019,
  ASSIST_RESURRECT: 9020,
  ASSIST_FOLLOW: 9021,
  ASSIST_SUMMON: 9022,
  /** custom (owner 2026-12-08): the Quick Sell window (hud/shopWindow.ts `openQuick`), the client's own id. */
  QUICK_SELL: 9023,
  /** custom (owner 2026-12-16, vendor-stall): the My Stall window (world/stall/stallShop.ts), the client's own id. */
  MY_STALL: 9024,
  /** custom (owner 2026-12-19): the Cases window (world/cases/casesWindow.ts), the client's own id. */
  CASES: 9025,
  ARENA_6V6: 9026, // custom (owner 2026-12-17): the Arena 6v6 window
  /** custom (owner 2026-12-23): the GM Panel (world/gm/gmPanelWindow.ts), the client's own id. */
  GM_PANEL: 9027,
  /** custom (owner 2026-12-23): the VIP Drops window (world/vipDrops/vipDropsWindow.ts), the client's own id. */
  VIP_DROPS: 9028,
  /** 2026-12-25: the Invite Friends window (world/invite/inviteWindow.ts), the client's own id. */
  INVITE: 9029,
} as const;

/**
 * The applets the live build registers, by `APP_*` id (`Resource/ResData.h`), with their icon, description and hotkey:
 * `CWndMgr::AddAllApplet` (`FuncApplet.cpp:175-302`) for `__VER` 15 and `__MAINSERVER`, in a language other than French
 * (`APP_LORD_SKILL` 'L', `APP_COUPLE_MAIN` 'F', the quest key 'Q', `NeuzMsgProc.cpp:174-181`). `__IMPROVE_MAP_SYSTEM` and
 * `__GUILDVOTE` are in the dead internal and test sections of `Neuz/VersionCommon.h` (`APP_MAP`, no `APP_GUILD_VOTE`),
 * `__TMP_POCKET`, `__NEW_WEB_BOX` and `__Y_INTERFACE_VER3` are commented out. 2026-11-16 (owner): the `__BB_*` windows'
 * rows (Teleporter, 3v3 Arena, Dungeon Status, Dungeon Entry, :210-214) are gone with the custom features (2026-11-11);
 * Dungeon Entry's Y was Housing's too.
 * `APP_MESSENGER_` is `APP_MESSENGER_EX` (`AppDefine.h:9-10`). Later registrations of an id replace earlier ones
 * (`m_mapAppletFunc.SetAt`); there are none here.
 */
export const APPLETS: ReadonlyMap<number, Applet> = new Map([
  [1000, applet('APP_NAVIGATOR', 'Icon_Navigator.dds', 'TID_TIP_NAVIGATOR', 'N')],
  [AppId.STATUS1, applet('APP_STATUS1', 'Icon_Status.dds', 'TID_TIP_STATUS', 'T')],
  [228, applet('APP_MAP', 'Icon_Applet.dds', 'TID_TIP_MAP', 'M')],
  [728, applet('APP_LORD_SKILL', 'Icon_Infopang.dds', 'TID_TIP_INFOPANG', 'L')],
  [712, applet('APP_INFOPANG', 'Icon_Infopang.dds', 'TID_TIP_INFOPANG')],
  [811, applet('APP_HOUSING', 'Icon_Housing.dds', 'TID_GAME_HOUSING_BOX', 'Y')],
  [853, applet('APP_GH_FURNITURE_STORAGE', 'Icon_Housing.dds', 'TID_GAME_HOUSING_BOX', 'R')],
  [AppId.CHARACTER3, applet('APP_CHARACTER3', 'Icon_Character.dds', 'TID_TIP_CHARACTER', 'H')],
  [1003, applet('APP_INVENTORY', 'Icon_Inventory.dds', 'TID_TIP_INVENTORY', 'I')],
  [400, applet('APP_WEBBOX', 'Icon_CitemMall.dds', 'TID_TIP_ITEMMALL')],
  [AppId.SKILL3, applet('APP_SKILL3', 'Icon_Skill.dds', 'TID_TIP_SKILL', 'K')],
  [172, applet('APP_MOTION', 'Icon_Motion.dds', 'TID_TIP_MOTION', 'O')],
  [1009, applet('APP_TRADE', 'Icon_Trade.dds', 'TID_TIP_TRADE')],
  [591, applet('APP_VENDOR_REVISION', 'Icon_Applet.dds', 'TID_TIP_VENDOR')],
  [859, applet('APP_QUEST_EX_LIST', 'Icon_Quest.dds', 'TID_TIP_QUEST', 'Q')],
  [195, applet('APP_PARTY', 'Icon_Troupe.dds', 'TID_TIP_PARTY', 'P')],
  [323, applet('APP_GUILD', 'Icon_Troupe.dds', 'TID_TIP_COMPANY', 'G')],
  [689, applet('APP_BAG_EX', 'Icon_BagBag.tga', 'TID_APP_BAG_EX', 'B')],
  [398, applet('APP_COMM_ITEM', 'Icon_CItemTime.dds', 'TID_TIP_ITEMTIME', 'J')],
  [394, applet('APP_TEST', 'Icon_Troupe.dds', 'TID_TIP_PARTY')],
  [493, applet('APP_PIERCING', 'Icon_Troupe.dds', 'TID_TIP_PARTY')],
  [1014, applet('APP_COMMUNICATION_CHAT', 'Icon_Chat.dds', 'TID_TIP_COMMUNICATION_CHAT')],
  [302, applet('APP_MESSENGER_EX', 'Icon_Messenger.dds', 'TID_TIP_MESSENGER', 'E')],
  [1061, applet('APP_OPTION_SOUND', 'Icon_OptSound.dds', 'TID_TIP_OPTION_SOUND')],
  [163, applet('APP_OPTION_WINDOW', 'Icon_Applet.dds', 'TID_TIP_OPTION_WINDOW')],
  [1065, applet('APP_OPTION_MYINFO', 'Icon_Applet.dds', 'TID_TIP_OPTION_MYINFO')],
  [412, applet('APP_OPTIONEX', 'Icon_Applet.dds', 'TID_APP_OPTION')],
  [1030, applet('APP_INFO_NOTICE', 'Icon_Applet.dds', 'TID_TIP_INFO_NOTICE')],
  [1040, applet('APP_HELPER_HELP', 'Icon_HelperHelp.dds', 'TID_TIP_HELPER_HELP')],
  [1041, applet('APP_HELPER_TIP', 'Icon_HelperTip.dds', 'TID_TIP_HELPER_TIP')],
  [1042, applet('APP_HELPER_FAQ', 'Icon_HelperFAQ.dds', 'TID_TIP_HELPER_FAQ')],
  [AppId.LOGOUT, applet('APP_LOGOUT', 'Icon_Logout.dds', 'TID_TIP_LOGOUT')],
  [1101, applet('APP_QUIT', 'Icon_Quit.dds', 'TID_TIP_QUIT')],
  [2016, applet('APP_WEBBOX2', 'QOODO.dds', 'TID_TIP_QOODO')],
  [2002, applet('APP_WORLD', 'Icon_Applet.dds', 'TID_TIP_WORLD')],
  [2004, applet('APP_DEBUGINFO', 'Icon_Applet.dds', 'TID_TIP_DEBUGINFO')],
  [501, applet('APP_LOGIN', 'Icon_Login.dds', 'TID_TIP_APPLET')],
  [502, applet('APP_SELECT_SERVER', 'Icon_SelectServer.dds', 'TID_TIP_WORLD')],
  [503, applet('APP_CREATE_CHAR', 'Icon_CreateChar.dds', 'TID_TIP_WORLD')],
  [504, applet('APP_SELECT_CHAR', 'Icon_SelectChar.dds', 'TID_TIP_DIALOG')],
  [593, applet('APP_PARTY_QUICK', null, 'TID_TIP_DIALOG')],
  [597, applet('APP_BUFF_STATUS', null, 'TID_TIP_DIALOG')],
  [813, applet('APP_COUPLE_MAIN', 'Icon_Couple.dds', 'TID_GAME_COUPLE', 'F')],
  [875, applet('APP_2ND_PASSWORD_NUMBERPAD', 'Icon_Applet.dds', 'TID_2ND_PASSWORD_WINDOW_OPEN')],
  // 2026-11-17 (owner, "create icons that matches the other windows"): the client's own windows, with FlyffWeb's own icons
  // in Client/Icon's look (ownIcons.ts) and no hotkey: Siege Ranking (Guild Siege C2) and Auto Play (custom)
  [AppId.SIEGE_RANKING, applet('APP_SIEGE_RANKING', OWN_ICON_FILES.siegeRanking, 'Siege Ranking')],
  [AppId.AUTO_PLAY, applet('APP_AUTO_PLAY', OWN_ICON_FILES.autoPlay, 'Auto Play')],
  // custom (owner 2026-11-16): the Pet Filter, as RaGEZONE's Wakazaki pet filter registers it (`AddAppletFunc(
  // AppMain_WndPetfilter, APP_PETFILTER, ..., "Icon_Applet.dds", "PetFilter", 'U' )`); U is free since the Teleporter went.
  // The post's id, 2022, is APP_MAP_EX in this ResData.h, so it takes the client's own 9003 (after Auto Play's 9002).
  // 2026-11-17 (owner): its own icon (ownIcons.ts) in the place of the post's generic Icon_Applet.dds.
  [AppId.PETFILTER, applet('APP_PETFILTER', OWN_ICON_FILES.petFilter, 'Pet Filter', 'U')],
  // custom (owner 2026-11-19): the Awaken window, from the Start menu, no hotkey; 2026-11-20 (owner, "make one for
  // Teleporter window and Awaken window"): its own window icon (ownIcons.ts), in the place of the Scroll of Awakening's
  [AppId.AWAKEN, applet('APP_AWAKEN', OWN_ICON_FILES.awaken, 'Awaken')],
  // custom (owner 2026-11-19): the Teleport window, in the Start menu's Extras folder, no hotkey; 2026-11-20 (owner): its
  // own window icon (ownIcons.ts), in the place of the Blinkwing's
  [AppId.TELEPORT, applet('APP_TELEPORT', OWN_ICON_FILES.teleport, 'Teleport')],
  // custom (owner 2026-11-20): the Redeem Code window, in the Start menu's Extras folder, no hotkey; 2026-11-28 (owner,
  // "create icons for Redeem Code, Item Directory and Vote"): its own window icon (ownIcons.ts), in the place of the event
  // coupon's
  [AppId.REDEEM_CODE, applet('APP_REDEEM_CODE', OWN_ICON_FILES.redeemCode, 'Redeem Code')],
  // custom (owner 2026-11-20): the Quick Job Change window, last in the Start menu's Extras folder, no hotkey; its own icon
  // (ownIcons.ts: a sword and a staff under a rising gold arrow). It also pops up by itself when a job change is due.
  [AppId.QUICK_JOB_CHANGE, applet('APP_QUICK_JOB_CHANGE', OWN_ICON_FILES.jobChange, 'Job Change')],
  // custom (owner 2026-11-24): the Item Directory window, in the Start menu's Extras folder, no hotkey; 2026-11-28 (owner):
  // its own window icon (ownIcons.ts), in the place of the magic book's
  [AppId.ITEM_DIRECTORY, applet('APP_ITEM_DIRECTORY', OWN_ICON_FILES.itemDirectory, 'Item Directory')],
  // custom (owner 2026-11-26): the GTOP100 Vote window, in the Start menu's Extras folder, no hotkey; 2026-11-28 (owner):
  // its own window icon (ownIcons.ts), in the place of the Upcut Stone's
  [AppId.VOTE, applet('APP_VOTE', OWN_ICON_FILES.vote, 'Vote')],
  // custom (owner 2026-11-28): the Quiz Event window, in the Start menu's Events folder (Extras until 2026-12-08), no
  // hotkey; 2026-12-08 (owner, "make icons for Quiz Event and Dungeons"): its own window icon (ownIcons.ts), in the place
  // of the quest parchment's
  [AppId.QUIZ, applet('APP_QUIZ', OWN_ICON_FILES.quiz, 'Quiz Event')],
  // custom (owner 2026-11-30): the Party Finder, in the Start menu's Community folder after Guild, no hotkey; 2026-12-14
  // (owner): its own icon (ownIcons.ts), in the place of the party's
  [AppId.PARTY_FINDER, applet('APP_PARTY_FINDER', OWN_ICON_FILES.partyFinder, 'Party Finder')],
  // custom (owner 2026-11-30): the Guild Finder, in the Community folder after Party Finder, no hotkey; 2026-12-14 (owner):
  // its own icon (ownIcons.ts), in the place of APP_GUILD's Icon_Troupe.dds
  [AppId.GUILD_FINDER, applet('APP_GUILD_FINDER', OWN_ICON_FILES.guildFinder, 'Guild Finder')],
  // custom (owner 2026-12-01): the Dungeons window, first in the Start menu's Events folder (Extras until 2026-12-08), no
  // hotkey; 2026-12-08 (owner): its own window icon (ownIcons.ts), in the place of the event box's; it is also a top-right
  // shortcut (mobileTools.ts), in the Quest Diary's place
  [AppId.DUNGEONS, applet('APP_DUNGEONS', OWN_ICON_FILES.dungeons, 'Dungeons')],
  // custom (owner 2026-12-19): the Cases window (case opening), in the Start menu's Events folder after Dungeons, no hotkey
  [AppId.CASES, applet('APP_CASES', OWN_ICON_FILES.cases, 'Cases')],
  // custom (owner 2026-12-23): the VIP Drops window, in the Start menu's Events folder after Vote, no hotkey
  [AppId.VIP_DROPS, applet('APP_VIP_DROPS', OWN_ICON_FILES.vipDrops, 'VIP Drops')],
  [AppId.INVITE, applet('APP_INVITE', OWN_ICON_FILES.invite, 'Invite Friends')], // 2026-12-25
  // custom (owner 2026-12-23): the GM Panel, last in the Start menu's Systems folder, for game masters and Event GMs only
  [AppId.GM_PANEL, applet('APP_GM_PANEL', OWN_ICON_FILES.gmPanel, 'GM Panel')],
  // custom (owner 2026-12-02): the Advance Assist window, in the Start menu's Extras folder after Dungeons, no hotkey; the
  // party's own icon (Icon_Troupe.dds), as the Party Finder's; custom (owner 2026-12-08, "New icon for Advance Assist
  // System"): Advance Assist 3: its own (hud/ownIcons.ts)
  [AppId.ADVANCE_ASSIST, applet('APP_ADVANCE_ASSIST', 'Icon_AdvanceAssist.png', 'Advance Assist')],
  // custom (owner 2026-12-07): Advance Assist 2's task bar entries; a skill slot shows its skill's icon once one is set
  [AppId.ASSIST_SKILL1, applet('APP_ASSIST_SKILL1', 'Icon_Skill.dds', 'Assist Skill 1')],
  [AppId.ASSIST_SKILL2, applet('APP_ASSIST_SKILL2', 'Icon_Skill.dds', 'Assist Skill 2')],
  [AppId.ASSIST_SKILL3, applet('APP_ASSIST_SKILL3', 'Icon_Skill.dds', 'Assist Skill 3')],
  // custom (owner 2026-12-08): Advance Assist 3: Rebuff All's own icon; Follow / Stay shows the mode on (advanceAssist.ts
  // quickState's `icon`), Follow's here
  [AppId.ASSIST_REBUFF, applet('APP_ASSIST_REBUFF', 'Icon_AssistRebuff.png', 'Assist: Rebuff All')],
  [AppId.ASSIST_HEAL, applet('APP_ASSIST_HEAL', 'ui/skill_assheahealin.png', 'Assist: Heal Now')],
  [AppId.ASSIST_RESURRECT, applet('APP_ASSIST_RESURRECT', 'ui/skill_asshearesurr.png', 'Assist: Resurrect')],
  [AppId.ASSIST_FOLLOW, applet('APP_ASSIST_FOLLOW', 'Icon_AssistFollow.png', 'Assist: Follow / Stay')],
  // custom (owner 2026-12-08): the Advance Assist icon replaces Icon_Troupe for the Assist everywhere, Summon's entry too
  [AppId.ASSIST_SUMMON, applet('APP_ASSIST_SUMMON', 'Icon_AdvanceAssist.png', 'Assist: Summon')],
  // custom (owner 2026-12-08): the Quick Sell window, last in the Start menu's Extras folder, no hotkey; its own icon
  // (ownIcons.ts: a penya pouch, a gold coin and a lightning bolt)
  [AppId.QUICK_SELL, applet('APP_QUICK_SELL', OWN_ICON_FILES.quickSell, 'Quick Sell')],
  // custom (owner 2026-12-16, vendor-stall): My Stall, after Private Shop in the Systems folder, with its icon
  [AppId.MY_STALL, applet('APP_MY_STALL', 'Icon_Applet.dds', 'My Stall')],
  // custom (owner 2026-12-17): Arena 6v6, in the Start menu's Events folder after Dungeons
  // (off 2026-12-20 to 2026-12-25; on again on the owner's word, the ladder shop still closed)
  [AppId.ARENA_6V6, applet('APP_ARENA_6V6', 'Icon_Applet.dds', 'Arena 6v6')],
]);

/** The text `text` names: the catalog's for a TID (`texts`, '' for one it lacks), the C++'s own otherwise. */
export function appletText(text: AppletText, texts: ReadonlyMap<string, { text: string }>): string {
  return 'tid' in text ? texts.get(text.tid)?.text ?? '' : text.text;
}
