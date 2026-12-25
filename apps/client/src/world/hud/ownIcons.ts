// FlyffWeb's own Start-menu icons (owner 2026-11-17: "create icons that matches the other windows"), for the three windows
// V15 has no icon for: Siege Ranking, Auto Play and the Pet Filter. They are drawn in Client/Icon's look by
// scripts/drawWindowIcons.ts and shipped with the build (src/icons/), as no game file holds them and the converter cannot
// make them. The HUD's art finds them under the keys the converter would give them (WorldScreen.startHud): framed
// `ui/<web name>.png` (`themeKey`) for the Start menu and the task bar, frameless `ui/bare/<web name>.png` (`bareIconKey`)
// for the phone's shortcuts and the desktop's Siege Ranking button.
// 2026-11-17 (owner): also the VIP1-VIP4 stars beside a VIP player's name (render/nameTags.ts `vipKey`) and the weekly
// champion's and MVP's crests over the name (`badgeKey`), which the name tags find the same way (WorldScreen's NameTagLayer).
// 2026-11-20 (owner, "make one for Teleporter window and Awaken window"): the Teleport and Awaken windows' icons too, in
// the place of the Blinkwing's and the Scroll of Awakening's item icons.
// 2026-11-28 (owner, "create icons for Redeem Code, Item Directory and Vote"): those three windows' icons too, in the place
// of the event coupon's, the magic book's and the Upcut Stone's item icons.

// 2026-12-14 (owner, "create new icons for guild finder and party finder"): the two Finders' own, in the place of the
// party's (Icon_Troupe.dds), which both showed beside Party and Guild.

// custom (owner 2026-11-20): the Quick Job Change window's icon (the same draw script) and its 24 job portraits, drawn
// ahead from the game's own models by scripts/renderJobPortraits.ts (src/icons/jobs/job<N>_<m|f>.png).

import autoPlay from '../../icons/icon_autoplay.png';
import mocoPet from '../../icons/itm_petmocomochi.png'; // custom (owner 2026-12-15): the Mocomochi buff pet's item
import giantPet from '../../icons/itm_petgiantlooter.png'; // custom (owner 2026-12-17): the giant looter pets' item
import partyFinder from '../../icons/icon_partyfinder.png';
import partyFinderBare from '../../icons/bare/icon_partyfinder.png';
import guildFinder from '../../icons/icon_guildfinder.png';
import guildFinderBare from '../../icons/bare/icon_guildfinder.png';
import awaken from '../../icons/icon_awaken.png';
import extreme from '../../icons/icon_extreme.png'; // custom (owner 2026-12-20): Extreme Armor's tooltip tag
import jobChange from '../../icons/icon_jobchange.png';
import jobChangeBare from '../../icons/bare/icon_jobchange.png';
import fullscreenBare from '../../icons/bare/icon_fullscreen.png';
import fullscreenExitBare from '../../icons/bare/icon_fullscreenexit.png';
import photoBare from '../../icons/bare/icon_photo.png'; // custom (owner 2026-12-25): Photo Mode's button
import itemDirectory from '../../icons/icon_itemdirectory.png';
import itemDirectoryBare from '../../icons/bare/icon_itemdirectory.png';
import petFilter from '../../icons/icon_petfilter.png';
import quickSell from '../../icons/icon_quicksell.png';
import quickSellBare from '../../icons/bare/icon_quicksell.png';
import redeemCode from '../../icons/icon_redeemcode.png';
import redeemCodeBare from '../../icons/bare/icon_redeemcode.png';
import siegeRanking from '../../icons/icon_siegeranking.png';
import teleport from '../../icons/icon_teleport.png';
import vote from '../../icons/icon_vote.png';
import voteBare from '../../icons/bare/icon_vote.png';
import autoPlayBare from '../../icons/bare/icon_autoplay.png';
import awakenBare from '../../icons/bare/icon_awaken.png';
import petFilterBare from '../../icons/bare/icon_petfilter.png';
import siegeRankingBare from '../../icons/bare/icon_siegeranking.png';
import teleportBare from '../../icons/bare/icon_teleport.png';
import vipStar1 from '../../icons/vipstar1.png';
import vipStar2 from '../../icons/vipstar2.png';
import vipStar3 from '../../icons/vipstar3.png';
import vipStar4 from '../../icons/vipstar4.png';
import weeklyChampion from '../../icons/weeklychampion.png';
import weeklyMvp from '../../icons/weeklymvp.png';
import worldBossSlayer from '../../icons/worldbossslayer.png'; // custom (owner 2026-12-21)
import worldBossHunter from '../../icons/worldbosshunter.png';
// custom (owner 2026-11-30): the Party Finder's Join button, in V15's word-button template (scripts/drawJoinButton.ts)
import buttJoin from '../../icons/buttjoin.png';
// custom (owner 2026-12-01): the Dungeons window's four word buttons (scripts/drawDungeonButtons.ts)
import buttEnter from '../../icons/buttenter.png';
import buttLeave from '../../icons/buttleave.png';
import buttReady from '../../icons/buttready.png';
import buttReturn from '../../icons/buttreturn.png';
// custom (owner 2026-12-02): the post inbox's two word buttons (scripts/drawPostButtons.ts)
import buttDeleteRead from '../../icons/buttdeleteread.png';
import buttReadAll from '../../icons/buttreadall.png';
// custom (owner 2026-12-01): the dungeon chest window's five chests (scripts/drawChestIcons.ts)
import chestBronze from '../../icons/chest_bronze.png';
import chestClosed from '../../icons/chest_closed.png';
import chestGold from '../../icons/chest_gold.png';
import chestPlatinum from '../../icons/chest_platinum.png';
import chestSilver from '../../icons/chest_silver.png';
// custom (owner 2026-12-06): the Dungeons window's picture of each dungeon, by its world (scripts/drawDungeonPictures.ts)
import dungeonIvillis from '../../icons/dungeon_245.png';
import dungeonFrozen from '../../icons/dungeon_247.png'; // custom (owner 2026-12-15): Frozen Kebaras
import dungeonCircus from '../../icons/dungeon_248.png'; // custom (owner 2026-12-15): Saint Morning Circus
import dungeonCoral from '../../icons/dungeon_250.png'; // custom (owner 2026-12-20): Coral Isle
// custom (owner 2026-12-08, "New icon for Advance Assist System", "New dedicated icon for Rebuff All button", "Make icons
// for Stay and Follow button"): Advance Assist 3 (scripts/drawWindowIcons.ts)
import advanceAssist from '../../icons/icon_advanceassist.png';
import advanceAssistBare from '../../icons/bare/icon_advanceassist.png';
import assistRebuff from '../../icons/icon_assistrebuff.png';
import assistRebuffBare from '../../icons/bare/icon_assistrebuff.png';
import assistFollow from '../../icons/icon_assistfollow.png';
import assistFollowBare from '../../icons/bare/icon_assistfollow.png';
import assistStay from '../../icons/icon_assiststay.png';
import assistStayBare from '../../icons/bare/icon_assiststay.png';
// custom (owner 2026-12-08, "make icons for Quiz Event and Dungeons"): the two windows' own icons (scripts/drawWindowIcons.ts),
// in the place of the quest parchment's and the event box's item icons; the Dungeons one also on the top-right shortcuts
import quiz from '../../icons/icon_quiz.png';
import quizBare from '../../icons/bare/icon_quiz.png';
import dungeons from '../../icons/icon_dungeons.png';
import dungeonsBare from '../../icons/bare/icon_dungeons.png';
import cases from '../../icons/icon_cases.png';
import casesBare from '../../icons/bare/icon_cases.png';
import gmPanel from '../../icons/icon_gmpanel.png';
import gmPanelBare from '../../icons/bare/icon_gmpanel.png';
import vipDrops from '../../icons/icon_vipdrops.png';
import vipDropsBare from '../../icons/bare/icon_vipdrops.png';
import invite from '../../icons/icon_invite.png';
import inviteBare from '../../icons/bare/icon_invite.png';

/** The applets' icon names in `APPLETS` (applets.ts) of the own icons. */
export const OWN_ICON_FILES = {
  siegeRanking: 'Icon_SiegeRanking.png',
  autoPlay: 'Icon_AutoPlay.png',
  petFilter: 'Icon_PetFilter.png',
  awaken: 'Icon_Awaken.png',
  teleport: 'Icon_Teleport.png',
  quiz: 'Icon_Quiz.png', // custom (owner 2026-12-08): the Quiz Event window
  dungeons: 'Icon_Dungeons.png', // custom (owner 2026-12-08): the Dungeons window
  cases: 'Icon_Cases.png', // custom (owner 2026-12-19): the Cases window
  gmPanel: 'Icon_GmPanel.png', // custom (owner 2026-12-23): the GM Panel
  vipDrops: 'Icon_VipDrops.png', // custom (owner 2026-12-23): the VIP Drops window
  invite: 'Icon_Invite.png', // 2026-12-25: the Invite Friends window
  jobChange: 'Icon_JobChange.png',
  redeemCode: 'Icon_RedeemCode.png',
  itemDirectory: 'Icon_ItemDirectory.png',
  vote: 'Icon_Vote.png',
  quickSell: 'Icon_QuickSell.png', // custom (owner 2026-12-08): the Quick Sell window
  partyFinder: 'Icon_PartyFinder.png', // custom (owner 2026-12-14): the Party Finder
  guildFinder: 'Icon_GuildFinder.png', // custom (owner 2026-12-14): the Guild Finder
  // custom (owner 2026-12-08): Advance Assist 3
  advanceAssist: 'Icon_AdvanceAssist.png',
  assistRebuff: 'Icon_AssistRebuff.png',
  assistFollow: 'Icon_AssistFollow.png',
  assistStay: 'Icon_AssistStay.png',
} as const;

/**
 * 2026-11-29 (owner, "change the icons for wing cards and also the wing capes add a distinction for inventory icons"): the
 * own item icons' URLs (src/icons/items/: the wing cards', the wing capes' cape-marked ones), as `ui/ownitem/<file>`
 * (items/wingCards.ts names them). custom (owner 2026-12-23): and the 12 Aurora accessories' and their three pieces'
 * (items/craftAccessoryRules.ts). Vitest's module cache does not see a picture added here: `--no-fsModuleCache` once.
 */
const OWN_ITEM_ICONS = Object.entries(import.meta.glob<string>('../../icons/items/*.png', { eager: true, import: 'default' }))
  .map(([file, url]): [string, string] => [`ui/ownitem/${file.slice(file.lastIndexOf('/') + 1)}`, url]);

/** custom (owner 2026-12-20): the phone item card's button icons (cardButtons.ts), by file name (`equip.png`). */
const CARD_ACTION_ICONS = Object.entries(import.meta.glob<string>('../../icons/actions/*.png', { eager: true, import: 'default' }))
  .map(([file, url]): [string, string] => [`ui/act/${file.slice(file.lastIndexOf('/') + 1)}`, url]);

/** custom (owner 2026-12-21): the 10 VIP guild logos (src/icons/logos/logo28.png to logo37.png), as `ui/ownlogo/<file>` (guildRules.ts logoKey). */
const VIP_LOGO_ICONS = Object.entries(import.meta.glob<string>('../../icons/logos/*.png', { eager: true, import: 'default' }))
  .map(([file, url]): [string, string] => [`ui/ownlogo/${file.slice(file.lastIndexOf('/') + 1)}`, url]);

/** The job portraits' URLs (the build's), by file name (`job6_m.png`). */
const JOB_PORTRAITS = Object.entries(import.meta.glob<string>('../../icons/jobs/*.png', { eager: true, import: 'default' }))
  .map(([file, url]): [string, string] => [`ui/jobs/${file.slice(file.lastIndexOf('/') + 1)}`, url]);

/**
 * The UI key of the Quick Job Change window's picture of `job` for `sex` (0 male, 1 female): a Master (16-23) and a Hero
 * (24-31) use their second job's (6-13), with the Master or Hero mark over it (jobs/quickJobChangeWindow.ts).
 */
export function jobPortraitKey(job: number, sex: number): string {
  const drawn = job >= 24 ? job - 18 : job >= 16 ? job - 10 : job;
  return `ui/jobs/job${drawn}_${sex === 1 ? 'f' : 'm'}.png`;
}

/** The own icons' URLs (the build's), by their UI keys. */
export const OWN_ICONS: ReadonlyMap<string, string> = new Map([
  ['ui/item/itm_petmocomochi.png', mocoPet],
  ['ui/item/itm_petgiantlooter.png', giantPet],
  ['ui/icon_siegeranking.png', siegeRanking],
  ['ui/bare/icon_siegeranking.png', siegeRankingBare],
  ['ui/icon_autoplay.png', autoPlay],
  ['ui/bare/icon_autoplay.png', autoPlayBare],
  ['ui/icon_petfilter.png', petFilter],
  ['ui/bare/icon_petfilter.png', petFilterBare],
  ['ui/icon_awaken.png', awaken],
  ['ui/icon_extreme.png', extreme], // custom (owner 2026-12-20): Extreme Armor's tooltip tag
  ['ui/bare/icon_awaken.png', awakenBare],
  ['ui/icon_teleport.png', teleport],
  ['ui/bare/icon_teleport.png', teleportBare],
  ['ui/vipstar1.png', vipStar1],
  ['ui/vipstar2.png', vipStar2],
  ['ui/vipstar3.png', vipStar3],
  ['ui/vipstar4.png', vipStar4],
  ['ui/weeklychampion.png', weeklyChampion],
  ['ui/weeklymvp.png', weeklyMvp],
  ['ui/worldbossslayer.png', worldBossSlayer],
  ['ui/worldbosshunter.png', worldBossHunter],
  ['ui/buttjoin.png', buttJoin], // custom (owner 2026-11-30): the Party Finder's Join
  ['ui/buttready.png', buttReady], // custom (owner 2026-12-01): the Dungeons window's
  ['ui/buttenter.png', buttEnter],
  ['ui/buttreturn.png', buttReturn],
  ['ui/buttleave.png', buttLeave],
  ['ui/buttreadall.png', buttReadAll], // custom (owner 2026-12-02): the post inbox's
  ['ui/buttdeleteread.png', buttDeleteRead],
  ['ui/chest_closed.png', chestClosed], // custom (owner 2026-12-01): the dungeon chest window's
  ['ui/chest_bronze.png', chestBronze],
  ['ui/chest_silver.png', chestSilver],
  ['ui/chest_gold.png', chestGold],
  ['ui/chest_platinum.png', chestPlatinum],
  ['ui/dungeon_245.png', dungeonIvillis], // custom (owner 2026-12-06): Ivillis (world 245), the Dungeons window's
  ['ui/dungeon_247.png', dungeonFrozen], // custom (owner 2026-12-15): Frozen Kebaras (world 247), the Dungeons window's
  ['ui/dungeon_248.png', dungeonCircus], // custom (owner 2026-12-15): Saint Morning Circus (world 248), the Dungeons window's
  ['ui/dungeon_250.png', dungeonCoral], // custom (owner 2026-12-20): Coral Isle (world 250), the Dungeons window's picture
  ['ui/icon_quiz.png', quiz], // custom (owner 2026-12-08): the Quiz Event and Dungeons windows'
  ['ui/bare/icon_quiz.png', quizBare],
  ['ui/icon_dungeons.png', dungeons],
  ['ui/bare/icon_dungeons.png', dungeonsBare],
  ['ui/icon_cases.png', cases], // custom (owner 2026-12-19): the Cases window's
  ['ui/bare/icon_cases.png', casesBare],
  ['ui/icon_gmpanel.png', gmPanel], // custom (owner 2026-12-23): the GM Panel's
  ['ui/bare/icon_gmpanel.png', gmPanelBare],
  ['ui/icon_vipdrops.png', vipDrops], // custom (owner 2026-12-23): the VIP Drops window's, and its gift on the screen
  ['ui/bare/icon_vipdrops.png', vipDropsBare],
  ['ui/icon_invite.png', invite], // 2026-12-25: the Invite Friends window's
  ['ui/bare/icon_invite.png', inviteBare],
  ['ui/icon_jobchange.png', jobChange],
  ['ui/bare/icon_jobchange.png', jobChangeBare],
  ['ui/icon_redeemcode.png', redeemCode],
  ['ui/bare/icon_redeemcode.png', redeemCodeBare],
  ['ui/icon_itemdirectory.png', itemDirectory],
  ['ui/bare/icon_itemdirectory.png', itemDirectoryBare],
  ['ui/icon_vote.png', vote],
  ['ui/bare/icon_vote.png', voteBare],
  ['ui/icon_quicksell.png', quickSell], // custom (owner 2026-12-08): the Quick Sell window's
  ['ui/bare/icon_quicksell.png', quickSellBare],
  ['ui/icon_partyfinder.png', partyFinder], // custom (owner 2026-12-14): the two Finders'
  ['ui/bare/icon_partyfinder.png', partyFinderBare],
  ['ui/icon_guildfinder.png', guildFinder],
  ['ui/bare/icon_guildfinder.png', guildFinderBare],
  // custom (owner 2026-11-27): the full screen button's two icons (hud/fullscreenButton.ts), frameless only
  ['ui/bare/icon_fullscreen.png', fullscreenBare],
  ['ui/bare/icon_fullscreenexit.png', fullscreenExitBare],
  ['ui/bare/icon_photo.png', photoBare], // custom (owner 2026-12-25): Photo Mode's button (photo/photoButton.ts), frameless only
  // custom (owner 2026-12-08): Advance Assist 3: its own icon (Start menu, window, card, task bar 9014), Rebuff All, Follow, Stay
  ['ui/icon_advanceassist.png', advanceAssist],
  ['ui/bare/icon_advanceassist.png', advanceAssistBare],
  ['ui/icon_assistrebuff.png', assistRebuff],
  ['ui/bare/icon_assistrebuff.png', assistRebuffBare],
  ['ui/icon_assistfollow.png', assistFollow],
  ['ui/bare/icon_assistfollow.png', assistFollowBare],
  ['ui/icon_assiststay.png', assistStay],
  ['ui/bare/icon_assiststay.png', assistStayBare],
  ...JOB_PORTRAITS,
  ...OWN_ITEM_ICONS,
  ...VIP_LOGO_ICONS,
  ...CARD_ACTION_ICONS,
]);
