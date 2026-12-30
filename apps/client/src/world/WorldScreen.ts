import { PostHud } from './post/postHud';
import type { RebornLook } from './render/rebornSkin';
import { MAIL_DRAG, MAIL_PENYA_DRAG } from './hud/post/postWindows';
import { MailNotice } from './hud/mailNotice';
import { parseClearNotice, clearNoticeText, parsePlatinumNotice, platinumNoticeText, parseCaseNotice, caseNoticeText } from './hud/clearNotice'; // custom (owner 2026-12-17)
import { ClearBanner } from './hud/clearBanner';
import { BadgeWindow } from './hud/badgeWindow'; // custom (owner 2026-12-21): the badge drawer
import { BadgeFeed, shownBadge } from './hud/worldBossMarksFeed';
import type { TagBadge } from './hud/worldBossMarksFeed';
import { BOSS_TIER_COLORS, BossStatsFeed, WorldBossStatsWindow, bossGiftText, bossNoticeText, isBossDataLine, parseBossCue, parseBossGift, parseBossNotice } from './hud/worldBossStats'; // custom (owner 2026-12-21): the World Boss
import { BOSS_GO_COMMAND, WorldBossGoWindow, isBossGoLine, parseBossArrived } from './hud/worldBossGo'; // custom (owner 2026-12-25): the World Boss's Teleport button
import type { BossArrival } from './hud/worldBossGo';
import { BankHud } from './bank/bankHud';
import { GuildBankHud } from './guildBank/guildBankHud';
import { HousingHud } from './housing/housingHud'; // 2026-11-15 (housing)
import { HousingBook } from './housing/housingBook';
import { GuildHouseHud } from './guildHouse/guildHouseHud'; // 2026-11-15 (guild house)
import { GuildHouseBook } from './guildHouse/guildHouseBook';
import type { Placed, PlacementOptions } from './furniture/placement';
import { GUILD_BANK_DRAG, GUILD_BANK_PENYA_DRAG } from './hud/guildBank/guildBankWindows';
import { BANK_DRAG, BANK_PENYA_DRAG } from './hud/bank/bankWindows';
import { POCKET_DRAG } from './hud/pocket/bagExWindow'; // 2026-11-17 (extra bag)
import { PocketHud } from './pocket/pocketHud';
import { COMMON_BANK_TIMERS } from './bank/bankBook';
import { SpeechBubbleLayer } from './render/SpeechBubbleLayer';
// The world screen (spec §3.2, §3.5): "Entering the world…" with a Leave button while the session enters, then the world in
// 3D with its movers and their name tags, the joystick and the measurement overlay. It wires the parts together:
// the session's bundles go into `WorldState` as they come; once the world is on screen the frame loop runs the rules'
// 60 steps a second, the keys, the joystick and a tap on the world (spec §3.7) driving the own mover as
// `CWndWorld::ControlGround` does and its moves sent as Neuz sends them, the presses on a mover selecting and
// attacking it (`AttackLoop`, Piece 4 §3.4), and the task bar's skills and action slot used (`SkillUse`, §3.11); and it
// draws the stage around the own mover, from the chase camera behind
// it, with the mark of the point a tap sends it to, the effects and damage numbers of the fight, and the corners around
// the target (Piece 4 §3.7), and over it Neuz's windows: the status window, the target bar, the server messages and the
// caption (`Hud`, Piece 4 §3.9), the task bar with its Start menu, whose Log out asks first (`LogOutBox`) and then leaves
// as the loading screen's Leave does (`TaskBar`), the attack button of a touch screen (`AttackButton`), the revive window
// of the dead player (`ReviveWindow`, Piece 4 §3.5), the Character window, where the stat points are placed
// (`CharacterWindow`, §3.6), and the skill tree window, where the skill points are (`SkillWindow`, §3.11), and Escape in
// Neuz's order (`escapeStep`). Every ending closes everything and hands the lobby its message (Ruling 8): nothing that goes
// wrong here is thrown at the lobby.

import { UI_SHEETS_KEY, toWebPosition } from '@flyffweb/formats';
import type { Vec3, WebEffect, WebUiSheet, WebUiSheets, WebWorldMap } from '@flyffweb/formats';
import type { AddedCtrl, AddedMover, BundleMessage, InventoryItem, NpcAction, Shortcut, WorldMessage } from '@flyffweb/protocol';
import {
  EffectRenderer, Joystick, KeyboardInput, WorldStage, effectTextureProvider, loadGltf, loopMotion, neuzRandom, attachHeld,
  hourLight, rendererCounts, setRenderScale,
} from '@flyffweb/scene';
import type { AssembledCharacter, CollisionObject, EffectTextureProvider, Ground, LoopedMotion, SceneServices } from '@flyffweb/scene';
import type { Camera, Object3D, WebGLRenderer } from 'three';
import { Vector2, Vector3 } from 'three';
import { isUpright } from '../landscape';
import { isTurned } from '../turn/turnedFrame';
import { UNEXPECTED_PROBLEM } from '../lobby/errorText';
import { systemClock } from '../lobby/LoginFlow';
import type { WorldEntry } from '../lobby/LoginFlow';
import { h } from '../lobby/views/dom';
import type { OpenChannel } from '../net/PacketChannel';
import { registerWorld } from '../testHooks';
import type { ClientPlayed } from '../testHooks';
import { askBeforeLeaving } from './askBeforeLeaving';
import { BackCamera } from './backCamera';
import type { ChaseView } from './backCamera';
import { AttackLoop, attackAble, objRadius } from './combat/attackLoop';
import { nearestAllowed } from './combat/attackNearest';
import { sightBlocked } from './combat/lineOfSight';
import { bagIsFull } from './autoplay/bag';
import { autoPlayLimit } from './autoplay/usageLimit';
import { VipApi } from '../site/vipApi'; // custom (owner 2026-11-20): the Redeem Code window's site API
import { CodeMailTaker, QUIZ_MAILS, DROP_MAILS, INVITE_MAILS, VOTE_MAILS } from './codes/codeMailTaker';
import { InviteWindow } from './invite/inviteWindow'; // 2026-12-25: Invite Friends
import { openSharePage } from '../invite/inviteShare';
import { freeBagSlots } from './codes/codeRedeemer';
import { RedeemCodeWindow } from './codes/redeemCodeWindow';
import { openVotePage } from './vote/votePage'; // custom (owner 2026-11-26): the GTOP100 daily vote
import { VoteWindow } from './vote/voteWindow';
import { browserVoteMemory } from './vote/voteFlow'; // custom (owner 2026-12-09)
import { QuizIcon } from './quiz/quizIcon'; // custom (owner 2026-11-28): the Quiz Event
import { HideSeekIcon } from './hideSeek/hideSeekIcon'; // custom (owner 2026-12-07): Hide and Seek's badge
import { hideSeekBadgeText, hideSeekRulesTitle } from './hideSeek/hideSeekBadge';
import { XmasWindow } from './xmas/xmasWindow'; // custom (owner 2026-12-12/13): the Christmas exchange
import { CasesWindow, PERIN_ITEM } from './cases/casesWindow'; // custom (owner 2026-12-19): case opening
import { GmPanelWindow } from './gm/gmPanelWindow'; // custom (owner 2026-12-23): the GM Panel
import { isMonsterAi, seesGmPanel } from './gm/gmPanelRules';
import { VipDropsWindow } from './vipDrops/vipDropsWindow'; // custom (owner 2026-12-23): VIP Drops
import { VipDropsIcon } from './vipDrops/vipDropsIcon';
import { GameSession } from '../site/gameSession';
import { QuizWatch } from './quiz/quizWatch';
import { QuizWindow } from './quiz/quizWindow';

/** custom (owner 2026-11-20): how often the world touches the site session (it ends after 60 idle minutes). */
const SITE_KEEP_ALIVE_MS = 30 * 60_000;
/** A Redeem press's id; a counter and the time where the page has no crypto.randomUUID (plain http). */
let requestCount = 0;
const newRequestId = (): string => globalThis.crypto?.randomUUID?.() ?? `r${Date.now().toString(36)}${(++requestCount).toString(36)}`;
import { AutoPlay } from './autoplay/controller';
import type { AutoPlayHooks } from './autoplay/controller';
import { casterHooks, paysFor } from './autoplay/casterHooks';
import { loadSettings, saveSettings } from './autoplay/settings';
import { countOf, isPotionProp } from './autoplay/potions';
import { farmBlocked } from './autoplay/zones';
import { isBuffItemProp } from './autoplay/buffs';
import { AutoPlayWindow } from './hud/autoPlay/autoPlayWindow';
import type { AutoPlayItemChoice, AutoPlaySkillChoice } from './hud/autoPlay/autoPlayWindow';
import { AutoButton, flashStoppedTitle } from './hud/autoPlay/autoButton';
import { PhoneBarFold, foldObstacles } from './hud/phoneBarFold'; // custom (owner 2026-11-30)
import { ScreenAwake } from './wakeLock';
import { BACKGROUND_DROP_TEXT, BackgroundAwake, HiddenSpell } from './backgroundAwake'; // custom (owner 2026-12-03, two-accounts-sync)
import { SaverScreen } from './hud/autoPlay/saverScreen';
import { Missiles } from './combat/missiles';
import type { MissileWorld } from './combat/missiles';
import { OwnShots } from './combat/ownShots';
import { Focus } from './combat/focus';
import { NO_FLIGHT_STICK, TapToWalk, WalkKey, controlIntent, flightKeys, flightStick, movesOrTurns } from './controls';
import { AutoRunKeys, autoRunStops, goesOnUnfocused } from './autoRun';
import type { FlightStick, WorldPress } from './controls';
import { FlightControl } from './flightControl';
import type { FlightInput } from './flightControl';
import { FlightButtons } from './hud/flightButtons';
import { ALL_SHORTCUTS, DEFAULT_SHORTCUTS, MobileTools } from './hud/mobileTools';
import { shownShortcuts } from './hud/shortcutOrder';
import { FullscreenButton } from './hud/fullscreenButton';
import { watchSecondFingerTaps } from './hud/secondFingerTaps';
import { OWN_ICONS } from './hud/ownIcons';
import { TurboGauge } from './render/TurboGauge';
import { isEventGm, isGameMaster } from './authorization';
import { Mode, bodyAlpha, isFrozen, isInvisible, modeLine, showsBubble } from './gmModes';
import { runClientHalf } from './gmCommands';
import { CHATSTY } from './hud/chatRules';
import { WARM_UP_EFFECTS, playCombatEvent, playOwnEvent } from './fx/combatEffects';
import type { CombatFxOut, CombatFxWorld } from './fx/combatEffects';
import { EffectManager } from './fx/EffectManager';
import { GameDataMissingError } from './gameData';
import type { GameData } from './gameData';
import { AttackButton } from './hud/attackButton';
import { effectModelProvider } from './fx/effectModels';
import type { EffectModels } from './fx/effectModels';
import { ChargeGauge } from './render/ChargeGauge';
import { BuffStatus } from './hud/buffStatus';
import { TargetBuffs } from './hud/targetBuffs';
import { CameraControls } from './cameraControls';
import { blockBrowserGestures } from './browserGestures';
import { CharacterWindow } from './hud/characterWindow';
import { escapeWindow, refitWindows, rememberWindows } from './hud/frame';
import { PHONE_QUERY, setPhoneWindowSize } from './hud/phoneWindows';
import { cursorProperties, worldCursor } from './hud/cursors';
import type { WorldHover } from './hud/cursors';
import { PointerDrag } from './hud/pointerDrag';
import { themeKey, themeUrl } from './hud/art';
import { pinScroll } from './hud/scrollPin';
import type { ScrollPin } from './hud/scrollPin';
import type { UiArt } from './hud/art';
import { Hud } from './hud/hud';
import { escapeStep } from './hud/escape';
import { LogOutBox } from './hud/logOutBox';
import { ReviveWindow } from './hud/reviveWindow';
import { ResurrectionConfirm } from './hud/resurrectionConfirm'; // 2026-12-02 (resurrection-confirm)
import { SkillWindow } from './hud/skillWindow';
import { OptionWindow } from './hud/optionWindow';
import { DropBox } from './hud/dropBox';
import { PictureLostBox } from './hud/pictureLostBox';
import { PICTURE_LOST_MS, PICTURE_LOST_TEXT, PICTURE_RECOVERING_TEXT, PictureWatch } from './pictureWatch';
import type { WorldDraw } from './pictureWatch';
import { PhotoBar } from './photo/photoBar'; // custom (owner 2026-12-25): Photo Mode
import { PhotoButton } from './photo/photoButton';
import { PHOTO_LINE, WATERMARK, composePhoto, photoBlob, photoName, savePhoto } from './photo/photoCapture';
import { PhotoMode } from './photo/photoMode';
import type { PhotoOption } from './photo/photoMode';
import { browserShareEnv } from './dungeon/gradeShare';
import { retryModeFor } from '../lobby/reconnect';
import type { BoxState, KeptLogin, RetryMode } from '../lobby/reconnect';
import { browserSignals } from '../net/pageSignals';
import { TaskBar } from './hud/taskBar';
import { createItemDetails, createTooltip, ownTooltipContext, positionItemDetails, setTooltipWorld } from './hud/itemDetails';
import { PhoneItemCard } from './hud/phoneItemCard';
import type { CardButton } from './hud/phoneItemCard';
import type { TooltipContext } from './items/itemTooltip';
import { TaxBook, tooltipTax } from './items/tax'; // 2026-11-15, item tooltip gaps
import { bagInUse, bagInUseKey, mountSlotInUse } from './items/bagInUse'; // custom (owner 2026-12-19): the active looter pet faded
import { InventoryWindow, LOCKED_ITEM_TEXT, isItemLocked } from './hud/inventoryWindow';
import { VipBagUsesLeft } from './hud/vipBagUses';
import { ChatWindow } from './hud/chatWindow';
import { NeuzChat } from './hud/neuzChat';
import { GUILD_COMBAT_ENTRIES, MENU_RANGE, MMI, MoverMenu, npcMenuEntries, soleEntry } from './hud/moverMenu';
import { opensShop } from './hud/chipShop';
import { DialogWindow } from './hud/dialogue/dialogWindow';
import { parseDialogText } from './hud/dialogue/dialogText';
import { QuestTracker } from './hud/quests/questTracker';
import { QuestWindow } from './hud/quests/questWindow';
import type { QuestWindowState } from './hud/quests/questWindow';
import { loadQuests } from './quests/questCatalog';
import { pageAssets, pageGameData } from '../pageAssets';
import { WorldPrefetch } from '../lobby/worldPrefetch'; // custom (owner 2026-12-17): Arena 6v6's preload
import { ARENA_6V6_MIDDLE, Arena6v6Hud, NO_PINGS, isArena6v6Message } from './arena/arena6v6Hud'; // custom (owner 2026-12-17)
import { openMic } from './arena/micInput'; // custom (owner 2026-12-23)
import { ARENA_6V6_WORLD, arenaPingSpots } from './arena/arenaModel';
import type { ArenaMessage } from '@flyffweb/protocol'; // custom (owner 2026-12-17): Arena 6v6
import { lowPriorityFetch } from '../lobby/worldPrefetch';
import { LoadingScreen } from './loading/loadingScreen';
import { loadingPictures } from './loading/loadingPicture';
import { serverShare } from './loading/loadProgress';
import type { LoadParts } from './loading/loadProgress';
import type { WebItemProp, WebParty } from '@flyffweb/formats';
import type { MemberView, PartyView } from './hud/party/memberList';
import { loadParty } from './party/partyCatalog';
import { PartyHud } from './party/partyHud';
import { navigatorKind, partyMapMarks } from './party/partyMarks';
import { PARTY_SKILL_UP_ITEMS, inviteCheck } from './party/partyRules';
import { PartyState } from './party/partyState';
import type { PartyEvent } from './party/partyState';
import { PlayerDataCenter } from './party/playerData';
import { FriendHud } from './friends/friendHud';
import { TradeHud } from './trade/tradeHud';
import { SocialHud } from './social/socialHud'; // 2026-11-15 (social)
import { CoupleBook } from './couple/coupleBook';
import { Follow } from './social/follow'; // 2026-11-15 (social)
import type { FollowLeader } from './social/follow'; // 2026-11-30 (fly-follow)
import { isRide, rideRefusal } from './items/rideItems'; // 2026-11-30 (fly-follow)
import { DuelBook } from './duel/duelBook'; // 2026-11-15 (social)
import type { DuelFlag } from './duel/duelBook';
import { Messenger, loadFriendOptions, saveFriendOptions } from './friends/messenger';
import type { FriendEvent } from './friends/messenger';
import { MMI_ADD_MESSENGER, MMI_CHEER, MMI_DUEL, MMI_DUEL_PARTY, MMI_INVITE_COMPANY, MMI_TRACE, MMI_INVITE_PARTY, MMI_TRADE, menuInReach, playerMenuEntries } from './party/playerMenu';
// 2026-11-17 (view-equip-options): View Equipment and the Option window's other game options
import { MMI_QUERYEQUIP } from './party/playerMenu';
import { QueryEquipWindow } from './hud/queryEquipWindow';
import type { QueryEquipTarget } from './hud/queryEquipWindow';
import {
  CROWD_LIMITS, FRAME_RATE_CAPS, GLOW_LIMITS, combatMusicOf, fixedResolutionScale, gameOptionCommand, isTouchScreen, loadGameOptions,
  saveGameOptions,
} from './options/gameOptions';
import type { GameOptions } from './options/gameOptions';
import { AutoResolution } from './options/autoResolution';
import { FramePacer } from './options/framePacer';
import { effectShown } from './fx/effectFilter';
import type { EffectParties } from './fx/effectFilter';
import type { PetFilterSavedMessage, QueryEquipPart } from '@flyffweb/protocol';
import { vipLevelOf } from '@flyffweb/protocol';
import { PartyHpBars } from './render/PartyHpBars';
import { partyEffects } from './fx/partyEffects';
import type { PartyEffectContext, PartyMover } from './fx/partyEffects';
import type { PartyHpMember } from './render/PartyHpBars';
import { QuestMarkerCache, QuestMarkerIndex } from './quests/questMarkers';
import type { QuestMarker } from './quests/questMarkers';
import { questLines, timedOut } from './quests/questLines';
import { createQuestLookup, questPet } from './quests/questRules';
import { hasSkillToRaise } from './skills/skillRules';
import type { QuestCatalog, QuestNames, QuestOwner } from './quests/questRules';
import type { QuestChange } from './OwnState';
import { Dst, expNeeded, expPercent } from './sim/params';
import { dialogueStays, ownStands } from './hud/dialogue/dialogueStays';
import { SHOP_DRAG, ShopWindow } from './hud/shopWindow';
import { wordChange } from './hud/chatSend';
import { PersonalShop } from './vendor/personalShop';
import { isStallMessage, StallBook } from './stall/stallBook'; // custom (owner 2026-12-16, vendor-stall)
import { StallShop } from './stall/stallShop';
import { AppId } from './hud/applets';
import { StallLayer } from './stall/stallLayer';
import { VendorSignLayer } from './render/VendorSignLayer';
import {
  encodeBuyPVendorItem, encodeChatting, encodeStall, encodeCloseChattingRoom, encodeEnterChattingRoom, encodeOpenChattingRoom, encodePVendorClose,
  encodePVendorOpen, encodeQueryPVendorItem, encodeRegisterPVendorItem, encodeUnregisterPVendorItem,
  UltimateState,
} from '@flyffweb/protocol';
import { Minimap, minimapMaskKey, navigatorBig } from './hud/minimap';
import type { NavigatorMarker } from './hud/minimap';
import { MAP_PASSED_KEYS, WorldMap } from './hud/worldMap';
import type { MapView } from './hud/worldMap';
import { loadWorldMap } from './worldMapData';
import { loadAudio } from '../audio/audioCatalog';
import type { GameAudio } from '../audio/gameAudio';
import { MusicRules } from './sound/musicRules';
import { listenerAngle } from './sound/soundRules';
import { WorldSounds } from './sound/worldSounds';
import { TeleporterWindow } from './hud/teleporterWindow';
import { HeavenTowerWindow } from './hud/heavenTowerWindow';
import { LORD_ENTRIES, LordHud } from './lord/lordHud';
// 2026-11-14: the Motion window (docs/2026-11-14-motion-window-research.md)
import { MotionWindow } from './hud/motionWindow';
// 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): the Item Time window (J)
import { FEED_POCKET, ItemTimeWindow } from './hud/itemTimeWindow';
import type { ItemTimeState } from './hud/itemTimeWindow';
import { nearestDrop, useEmoticon, useMotion } from './motion/motionRules';
import type { MotionHost } from './motion/motionRules';
import { emoticonOfLine } from './motion/motionTable';
import { emoticonTip, motionTip } from './motion/motionTips';
import type { CheerView } from './motion/motionTips';
import { LordBook } from './lord/lordBook';
import { HonorBook } from './honor/honorBook';
import { isArena } from './combat/arena';
import { formatDefinedText } from './hud/messages';
import { ItemUse } from './items/itemUse';
// custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter
import { PET_FILTER_NONE, loadPetFilter, petFilterBlocks, petFilterFromWords, petFilterWords, savePetFilter } from './items/petFilter';
import type { PetFilter } from './items/petFilter';
import { PetFilterWindow } from './hud/petFilterWindow';
import { TeleportWindow } from './hud/teleportWindow'; // custom (owner 2026-11-19)
import { DungeonHud, NO_RUN } from './dungeon/dungeonHud'; // custom (owner 2026-12-01): the daily dungeon
import { isOpengKey } from './hideSeek/hideSeekData'; // custom (owner 2026-12-07): Hide and Seek
import type { HideSeekState } from '@flyffweb/protocol'; // custom (owner 2026-12-07): Hide and Seek
import type { DungeonRunInfo } from './dungeon/dungeonWindow';
// custom (owner 2026-12-15): the dungeon grade's share pictures
import type { DungeonGrade } from '@flyffweb/protocol';
import { PICTURE_CAVE } from './dungeon/gradePicture';
import { GradePictures } from './dungeon/gradePictures';
import { GRADE_STYLE } from './dungeon/gradeArt';
import { heroPicture } from './render/heroPicture';
// custom (owner 2026-12-02): the daily dungeon's goals, walls and timer
import type { DungeonWall } from '@flyffweb/protocol';
import { NO_GOAL, NO_WALLS, activeGoal, goalStateOf, wallGround } from './dungeon/dungeonGoal';
import { buildDungeonMap } from './dungeon/dungeonMap';
import { RUN_DUNGEON_LIGHT, RUN_DUNGEON_WORLD } from './dungeon/dungeonData'; // custom (owner 2026-12-08): Dark Ivillis darker
import { EX_FLOOR_WORLDS } from './dungeon/exFloorData'; // custom (owner 2026-12-12): EX Floor 1 in its own warm light; 2026-12-21: and EX Floor 2 in its own white-gold light
import type { DungeonGoalState } from './dungeon/dungeonGoal';
import { DungeonBarriers } from './dungeon/dungeonBarriers';
import { WeaponSmoke } from './render/weaponSmoke';
import { ElementGlows } from './render/elementGlow';
import type { ElementWeapon } from './render/elementGlow';
import { AdvanceAssist } from './assist/advanceAssist'; // custom (owner 2026-12-02): Advance Assist
import type { AssistHost } from './assist/advanceAssist';
import { assistUses } from './assist/assistDriver';
import type { AssistMainView } from './assist/assistDriver';
import { AdvanceAssistWindow } from './hud/advanceAssist/advanceAssistWindow';
import type { AdvanceAssistWindowDeps, AssistChoice, AssistSkillChoice } from './hud/advanceAssist/advanceAssistWindow';
import { AssistButton } from './hud/advanceAssist/assistButton'; // custom (owner 2026-12-07): Advance Assist 2
import { AssistCostConfirm } from './hud/advanceAssist/assistCostConfirm'; // custom (owner 2026-12-08): Advance Assist 3
import { assistItemUsable } from './assist/assistSettings';
import { ASSIST_APPLET, assistQuickOf } from './hud/advanceAssist/assistApplets';
import { assistSkillTip, buffSides, isAssistBuff } from './assist/assistSkills';
import { skillReach } from './autoplay/support';
import { clientConfig } from '../config';
import { ItemDirectoryWindow } from './directory/itemDirectoryWindow'; // custom (owner 2026-11-24)
import { loadItemDirectory } from './directory/directoryData'; // custom (owner 2026-11-24)
import { QuickJobChangeWindow } from './jobs/quickJobChangeWindow'; // custom (owner 2026-11-20)
import { dueTier, jobPopupOff, ownExpPercent, quickJobRefusal, shouldPopUp } from './jobs/quickJobChange'; // custom (owner 2026-11-20)
import type { JobTier } from './jobs/quickJobChange'; // custom (owner 2026-11-20)
import { SmTimers, skillPointsSpent } from './items/premiumItems';
import { UpgradeCursor } from './items/upgradeCursor';
import { ConfirmBoxes, boxOf } from './items/confirmBoxes';
import { ticketInUse } from './items/itemWindows';
import { PiercingWindow, SmeltSafetyWindow } from './items/upgradeNpcWindows';
import { AwakenWindow } from './items/awakenWindow';
// custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows, opened by their scrolls
import { TransferWindows } from './items/transferWindow';
// custom (owner 2026-12-29): the Combine window, opened by a Combine Stone
import { CombineWindow } from './items/combineWindow';
// custom (owner 2026-12-08): the Awaken window's Info, what each stat can roll
import { AwakenInfoWindow } from './items/awakenInfoWindow';
import { loadRandomOptions } from './items/awakenInfo';
import { JewelWindows } from './items/jewelWindows';
import { ItemNpcWindows } from './items/itemNpcWindows';
import { itemWindowOpen, takeIntoItemWindow } from './items/bagIntoWindow';
import type { ItemWindowsOpen } from './items/bagIntoWindow';
import { AmountBox } from './hud/amountBox'; // custom (owner 2026-11-19): the Craft Card's "Repeat how many times?"
import type { NpcWindowPacket } from './items/npcWindowKit';
// 2026-11-10: Summon Angel (docs/superpowers/specs/2026-11-10-summon-angel-research.md)
import { SummonAngelWindow } from './angel/summonAngelWindow';
import { AngelFollowers, createAngelParticle } from './angel/angelFollow';
// 2026-11-15: the beauty shop (docs/2026-11-15-beauty-shop-research.md)
import { BeautyShop } from './beauty/beautyWindows';
import type { BeautyKind } from './beauty/beautyWindows';
import { MTI_STAND2 as BEAUTY_POSE } from './beauty/beautyPictures';
import type { LookChange, PosedModel } from './beauty/beautyPictures';
import { PARTS_CAP, PARTS_HAT, setHairColor, setHairMesh } from './beauty/beautyRules';
import { ANGELS, angelPercent, angelTarget, isAngelBuff } from './angel/angelRules';
import { AngelGauges, AngelLayer } from './render/AngelLayer';
import type { AngelModel, AngelShown } from './render/AngelLayer';
import { WeaponGlows, weaponOption } from './render/weaponGlow';
import { SET_PARTS, SetItemGlows, setItemLevel } from './render/setItemGlow';
import type { SetMover } from './render/setItemGlow';
import { NO_WING_GLOW, isWingCapeId, wingGlowFromOption, wingGlowOf } from './items/wingCards';
import { isBearDollId } from './items/cfCapes';
import type { WingGlowLevel } from './items/wingCards';
import { ParticleLayer } from './render/ParticleLayer';
import { PetParticles, createPetParticle } from './pets/petParticles';
import { isClientMade, petMoverId } from './pets/raisedPet';
import { PetWindows } from './pets/petWindows';
import { PetCareWindows } from './pets/petCareWindows';
import type { PetCarePacket } from './pets/petCareWindows';
import { PetTamerWindows } from './pets/petTamerWindows';
import type { PetTamerPacket } from './pets/petTamerWindows';
import { petBuffTooltip } from './pets/petStatus';
import { BuffPetAuras } from './pets/buffPetAura';
import { BuffPetWindows } from './pets/buffPetWindows';
import { visPetInfo } from './items/itemTooltip';
import type { GlowingWeapon, WeaponOption } from './render/weaponGlow';
import type { UpgradeNpcHost } from './items/upgradeNpcWindows';
import { ItemWindowFlows } from './items/itemWindowFlows';
import type { ItemWindowPacket } from './items/itemWindowFlows';

/** 2026-11-05: the worlds' titles a party summon's box names (World.inc's `SetTitle` through world.txt.txt). */
const WORLD_NAMES: ReadonlyMap<number, string> = new Map([[1, 'Madrigal'], [2, 'Azria'], [3, 'Coral Island']]);
import { ItemCast } from './items/itemCast';
import { BUFF_ITEM, BUFF_ITEM2, BUFF_SKILL, MoverBuffs } from './buffs';
import type { BuffShown } from './buffs';
import { ReturnScroll } from './items/returnScroll';
import type { Refusal, UseCheck } from './items/travelItems';
import { castFill } from './items/travelItems';
import { CastGauge } from './render/CastGauge';
import { MessageBox } from './hud/messageBox';
import { SelectVillageWindow } from './hud/selectVillageWindow';
import { formatText } from './hud/format';
import { ItemActions } from './items/itemActions';
import { GroundItems } from './items/groundItems';
import { GroundModels, dropShine, loadDropModel } from './items/groundModels';
import { CtrlModels, depthAlong, walksToCtrl } from './furniture/ctrlModels'; // 2026-11-15 (housing)
import { icedKindOf } from './furniture/icedChest'; // custom (owner 2026-12-16): the chests' burst of items
import { ChestPops } from './items/chestPops';
import { CtrlCollision } from './furniture/ctrlCollision'; // 2026-11-15 (post-merge)
import { FurniturePlacement, RED_TEXTURE, loadCollisionMesh } from './furniture/placement';
import { PlacementControls } from './furniture/placementBar';
import { RoomPapering } from './furniture/roomPapering';
import { isPhone } from './hud/numpad';
import { CHRISTMAS_DECORATIONS, christmasTracks, isChristmas, isManilaNight, isWinter, snowflakes } from './winter/christmas';
import { dayNightTime, minuteOf } from './dayNight/dayNightRules'; // custom (owner 2026-12-30)
import { FireworkSounds, NEW_YEAR_BANG, nextBang } from './dayNight/fireworkSounds'; // custom (owner 2026-12-30)
import { bangGapMs, newYearFireworks, newYearSound } from './dayNight/newYear'; // custom (owner 2026-12-30)
import { CameraQuake } from './fx/cameraQuake'; // custom (owner 2026-12-15): Frozen Kebaras
import type { HousingEvent } from './housing/housingBook';
import { NearbyItems } from './items/nearbyItems';
import {
  ENABLE_GUILD_INVENTORY, EVE_PK, NULL_ID, STATE_BASEMOTION_MODE, ShortcutKind, isBankMessage, isGuildBankMessage, isGuildMessage,
  WI_WORLD_MINIROOM, isHousingMessage, GuildHouseKind, isGuildHouseMessage, isGuildHouseWorld,
  isLordMessage, isPostMessage, isTradeMessage, isCoupleMessage, isDuelMessage, EVE_18,
} from '@flyffweb/protocol';
// 2026-11-10: the guild (guild/guildBook.ts, guild/guildHud.ts)
import { GuildBook } from './guild/guildBook';
import type { GuildContext, GuildEvent } from './guild/guildBook';
import { GuildHud } from './guild/guildHud';
import { canInvite, logoKey } from './guild/guildRules';
import type { TaskBarData, TaskBarWindow } from './hud/taskBar';
import { OwnMover, pickOnStage } from './ownMover';
import { needsFullStep } from './sim/farMovers';
import { pageHardware } from './options/hardware';
import { OwnState } from './OwnState';
import { NoWebGLError, noWebGLText, page3d, sceneAssets } from './page3d';
import type { Page3d } from './page3d';
import { DamageNumbers, screenProjector } from './render/DamageNumbers';
import { MoverViews } from './render/MoverViews';
import { NameTagLayer } from './render/NameTagLayer';
import { WorldIndicatorLayer, stunMarked } from './render/WorldIndicatorLayer';
import { FASHION_MAIN, FASHION_OFF, fashionIn, handElementLook, handGlow } from './items/weaponFashion';
import { beautyLook, drawnHair, lookOf, ownWorn, sexChangeLook } from './render/looks';
import type { MoverLook } from './render/looks';
import { fashionShown, setFashionShown } from './render/fashionView';
import { MoveMark } from './render/moveMark';
import {
  firstMotion, hairLight, loadBoardMountModel, loadHeldItems, loadMountModel, loadMoverModel, loadRideModel, shadeHair,
} from './render/moverModels';
import { isGroundMounted, mountItemOf } from './mount/groundMount';
import { boardMountOf } from './mount/boardMounts';
import { creatureMountOf } from './mount/creatureMounts'; // custom (owner 2026-12-27)
import { guildLine, nameShown, nameTagOf } from './render/nameTags';
import { GuildCombatBook } from './guildCombat/guildCombatBook';
import { GuildCombatHud } from './guildCombat/guildCombatHud';
import { MoverGcState, SIEGE, trophyOf } from './guildCombat/guildCombatRules';
import { SiegeRankingCache, SiegeWeeklyFeed } from './guildCombat/siegeWebApi';
import { siegeDefenderLine, siegeHides, siegeNameColor, siegeSideOf } from './combat/siege';
import { ArenaHud, ArenaState } from './hud/guildCombat/arenaHud';
import { saveTextFile } from './hud/guildCombat/download';
import type { GuildLine, NameTag } from './render/nameTags';
import { pickMoverAt, pickRay } from './render/picking';
import type { TapHit } from './render/picking';
import { BODY_VIEW, FACE_VIEW, latestOnly, renderPortrait, renderPreview } from './render/portrait';
import { LivePortrait } from './render/livePortrait';
import { SpriteLayer } from './render/SpriteLayer';
import { TargetMarks, attackMarks, focusRect } from './render/TargetMarks';
import type { ScreenRect } from './render/TargetMarks';
import { HAttr } from './sim/collision';
import { ActMsg, AniLoop, Belli, Ik3, Mti, ObjSta, ObjStaF, PARTS_RIDE, Si } from './sim/constants';
import { Chs } from './sim/chrState';

/** Piece 7 M5: the ground's field of view (`WorldStage`'s 45 degrees, `fDiv` 4), which a landing gives back. */
const GROUND_FOV = 45;
/** 2026-11-20 (mouse-drag): the camera lock's keys: chUp (W), 'S', chLeft (A), 'D' (`WndWorld.cpp:8012`). */
const CAMERA_LOCK_KEYS = ['KeyW', 'KeyS', 'KeyA', 'KeyD'] as const;
/** custom (owner 2026-12-25, Photo Mode): the camera's own keys, the only ones Photo Mode lets through (cameraControls.ts). */
const PHOTO_PASSED_KEYS: ReadonlySet<string> = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown']);
/** 2026-11-05: the buff wings (`II_CHR_MAG_TRI_ANGELWING`, `II_SYS_SYS_EVE_WINGS`), their effect and its 1.1 s look. */
const BUFF_WINGS: ReadonlySet<number> = new Set([10223, 6319]);
const XI_NAT_WINGANGEL01 = 1095;
/** 2026-11-15 (social): the duel's flag (`Resource/defineObj.h`), and the result window's motions (`Resource/defineNeuz.h:443-445`). */
const XI_GEN_PVP_FLAG01 = 1700;
/** 2026-11-15 (post-merge): `Ground.controlsNear` outside the housing worlds, and the controls the collision follows there. */
const NO_CONTROLS: readonly CollisionObject[] = Object.freeze([]);
const NO_CTRLS: ReadonlyMap<number, AddedCtrl> = new Map();
/** `SM_ACTPOINT` (`_Network/CmnHdr.h:498`): the Activation scroll's timer, under which the action slot needs no points. */
const SM_ACTPOINT = 10;
/** 2026-11-15 (post-merge): `SI_ACR_SUP_DARKILLUSION` (`Resource/defineSkill.h:157`): no duel flag is drawn under it. */
const SI_ACR_SUP_DARKILLUSION = 193;
const MTI_HIPKIDDING = 138;
const MTI_HEAD = 140;
/** `PARTS_LWEAPON`, `PARTS_RWEAPON`: the glow's parts (no glow while invisible, `isInvisible`: /invisible or Dark Illusion). */
const PARTS_LWEAPON = 9;
const PARTS_RWEAPON = 10;
/** `PARTS_CLOAK`: where a wing cape is worn (2026-11-26, its card glow). */
const PARTS_CLOAK = 8;
const WING_CHECK_MS = 1100;
// 2026-11-27 (owner: lag and fps drops in the towns full of town bots): the most movers of a crowd a frame draws, the
// nearest on screen (`MoverViews.cull`), on a desktop and on a touch screen, 60 and 30; 2026-11-27 (display-options) by the
// Video page's Characters: `CROWD_LIMITS` (options/gameOptions.ts).
/** `AII_PET` (`Resource/defineNeuz.h:9`): the `dwAI` of a pick-up pet's (and a buff pet's) mover. */
const AII_PET = 5;
/** 2026-11-27: the weapons' upgrade glow is drawn on another's weapon this near the camera's focus (m). */
const WEAPON_GLOW_RANGE = 25;
/** 2026-11-27: with no frame drawn for this long (ms), the clock's pulse plays the animation itself (`simulate`). */
const FRAMES_STOPPED_MS = 250;
/** 2026-11-27: the most animation time kept owed for the next frame (s). */
const ANIMATION_OWED_MAX = 1;
/** `MTI_STAND2` (`Resource/defineNeuz.h`): the female model's GenStand2, the sex change preview's pose (2026-11-05). */
const MTI_STAND2 = 199;
/** 2026-11-30 (blinkpool): `XI_GEN_MOVEMARK01` (`Resource/defineObj.h:153`): the mark Blinkpool shows at its point. */
const XI_GEN_MOVEMARK01 = 63;
import { blinkAhead } from './skills/blinkpool';
import { SkillUse } from './skills/skillUse';
import { SkillCooldowns } from './skills/skillCooldowns';
import { worldEffectRequests } from './fx/worldEffects';
import { clientPointToVector } from './sim/pick';
import { autoPlayUses } from './autoplay/skillTimers';
import { transformCoord } from './sim/d3dx';
import { isEmptyDest } from './sim/moverRules';
import { STEPS_PER_SECOND, catchUp } from './sim/stepper';
import { LoadClock, SimulationClock } from './simulationClock';
import { watchOpenWindows } from './hud/openWindows';
import { LOST_TEXT, WorldSession } from './WorldSession';
import type { WorldEvent } from './WorldSession';
import { WorldState, isDie, isLive } from './WorldState';
import { worldBossSkinStrength } from './worldBossData';
import type { Mover, WorldChanges } from './WorldState';

const LOADING_TEXT = 'Entering the world…';
/** The joystick's height over the bottom, as Piece 3's: the task bar's 48 px and 8 more. */
/** `PutString( prj.GetText( TID_PK_COMBAT_END ), NULL, 0xffff0000 )` (`WndManager.cpp:2615`): red, not the text's colour. */
const COMBAT_END_COLOR = 0xffff0000;
/** `PutString`'s colour when none is given (`WndManager.h:641`): the quest lines without a TID colour. */
const WHITE = 0xffffffff;
/** 2026-11-10: the personal shop's messages (world/vendor.ts), which `PersonalShop.apply` takes. */
const VENDOR_MESSAGES: ReadonlySet<WorldMessage['type']> = new Set<WorldMessage['type']>([
  'pvendorOpen', 'pvendorClose', 'registerPVendorItem', 'unregisterPVendorItem', 'pvendorItems', 'pvendorItemNum',
  'chattingEnter', 'chattingNew', 'chattingDelete', 'chattingRemove', 'chattingLine', 'chattingState',
]);
/** `TEXT_DIAG` (`MsgHdr.h:1574`): a server text shown in a box (`OnText`, `OpenMessageBoxUpper`). */
const TEXT_DIAG = 2;
const NOT_AVAILABLE_TEXT = "This map isn't available in the browser yet.";
const OUT_OF_DATE_TEXT = 'The game files on the server are out of date.';
const TOO_SLOW_TEXT = 'The game files took too long to load. Check the connection and try again.';
/** How long the map around the player and the models in view may take to load before the entry gives up. */
const LOAD_LIMIT_MS = 60_000;
/** The longest the ring of tiles around the view waits for the models in view before it downloads anyway. */
const PRELOAD_WAIT_MS = 10_000;
/** The tiles shown around the player: 3 x 3, as the viewer's world view by default. */
const RADIUS = 1;
/** 2026-11-28 (graphics-presets): the longest the shader warm-up holds the loading screen (`warmShaders`). */
const WARM_UP_MS = 3000;
/** What the test hooks keep of what was played (`ClientPlayed`): the latest of each kind, so a long session stays small. */
const PLAYED_KEPT = 256;

/** `list` with `entry` added, and the oldest dropped past `PLAYED_KEPT`. */
function keep<T>(list: T[], entry: T): void {
  list.push(entry);
  if (list.length > PLAYED_KEPT) list.shift();
}

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** custom (owner 2026-11-15): the page's localStorage for Auto Play's settings, or null where the browser blocks it. */
const autoPlayStorage = (): Storage | null => { try { return globalThis.localStorage ?? null; } catch { return null; } };
/** custom (owner 2026-11-15): Auto Play's chat lines (V15 has no colour of its own for them): a light orange. */
const AUTO_PLAY_COLOR = 0xffffb44a;
/** custom (owner 2026-11-15): the pickup lines Auto Play reads (Resource/defineText.h:244-274). */
const TID_GAME_LACKSPACE = 626;
const TID_GAME_REAPITEM = 628;
const TID_GAME_PRIORITYITEMPER = 656;
const TID_GAME_SKILLWAITTIME = 964;
/**
 * 2026-11-30 (attack-speed): "Please wait a moment before attacking again." (Resource/defineText.h:2294), the World's
 * refusal of a MELEE_ATTACK whose `fAttackSpeed` is not its right hand's (`CDPSrvr::OnMeleeAttack`, DPSrvr.cpp:2040-2047).
 */
const TID_GAME_MODIFY_ATTACK_SPEED = 3456;

/** The text an entry that failed ends with: its cause, where the player or the owner can do something about it. */
function endingOf(error: unknown): string {
  if (error instanceof NoWebGLError) return noWebGLText(isTouchScreen(globalThis));
  if (error instanceof GameDataMissingError) return OUT_OF_DATE_TEXT;
  return UNEXPECTED_PROBLEM;
}

/** A motion glb, looped as the client loops it (`loopMotion`); 2026-12-02 (asset-cache): loaded once (`firstMotion`). */
async function loadMotion(services: SceneServices, key: string): Promise<LoopedMotion> {
  const clip = await firstMotion(services, key);
  if (clip === null) throw new Error('the file has no animation');
  return loopMotion(clip);
}

/**
 * 2026-11-10 (Summon Angel): an angel's model, `szTextFile`.chr/.o3d/_stand01.ani (`CMover::Process`, Mover.cpp:3588-3594),
 * its stand motion playing on; without the motion it stands still.
 */
async function loadAngelModel(services: SceneServices, name: string): Promise<AngelModel> {
  const character = await loadMoverModel(services)({
    skeleton: `skeletons/${name}.glb`, parts: [`models/${name}.glb`], motion: () => null, hairColor: null, held: { right: null, left: null },
  }, () => {});
  try {
    const motion = await loadMotion(services, `motions/${name}/${name}_stand01.glb`);
    character.mixer.clipAction(motion.clip).play();
  } catch { /* no motion: it stands */ }
  return { object: character.root, mixer: character.mixer, release: () => character.release() };
}

const drawingSize = new Vector2();
/** 2026-12-12 (lag batch 1): the parts of the HUD that need not follow every frame are made this often. */
const SLOW_HUD_MS = 100;
/** MMI_DIALOG is refused this long after an item drop (`GetTickCount() - m_dwDropTime < 3000`, WndWorld.cpp:5164). */
const DROP_GUARD_MS = 3000;

/**
 * A world whose session dropped on its own, frozen behind its box (Piece 6 M3): what the lobby needs to reconnect. The lobby
 * sets `onReconnect` and `onBack` (the box's buttons), shows each attempt's state with `box`, and takes the frozen world
 * away with `close` once it goes on: into a new world, or back to the lobby.
 */
export interface DroppedWorld {
  message: string;
  /** 2026-12-12 (lag batch 1): how the reconnect tries by itself (`retryModeFor`); 'now' without it. */
  retry?: RetryMode;
  /**
   * custom (owner 2026-12-25): the drop is a channel move the game asked for (Arena 6v6's `arenaMove`), not a lost
   * connection: the lobby does not count it among the quick drops that turn the automatic reconnect off.
   */
  channelMove?: boolean;
  /** The kept login, until the lobby takes it (and blanks this): the reconnect alone holds it then, for its 5 minutes. */
  kept: KeptLogin | undefined;
  box(state: BoxState): void;
  onReconnect: () => void;
  onBack: () => void;
  close(): void;
}

export class WorldScreen {
  private readonly session: WorldSession;
  private readonly element: HTMLElement;
  private readonly leaveButton: HTMLButtonElement;
  private readonly unregister: () => void;
  /** Stops the browser's question before the page is closed, reloaded or left (`askBeforeLeaving`): asked from `open` to the ending. */
  private readonly stopAsking: () => void;
  private over = false;
  private page: Page3d | undefined;
  private services: SceneServices | undefined;
  private data: GameData | undefined;
  /** What the session said before the game data was in, in order. */
  private readonly waiting: WorldEvent[] = [];
  private world: WorldState | undefined;
  /** Where WORLD_READINFO put the player: the camera looks there until the own mover is in view. */
  private entered: Vec3 = [0, 0, 0];
  private stage: WorldStage | undefined;
  private stageGeneration = 0;
  /**
   * The world the rules move the movers in (D3D x, z): the stage's (`WorldStage.ground`: the land of its tiles and
   * their objects' collision shapes) once the stage is open; no land and nothing in the way before.
   */
  private readonly ground: Ground = {
    terrainHeight: (x, z) => this.stage?.ground().terrainHeight(x, z) ?? null,
    landAttr: (x, z) => this.stage?.ground().landAttr(x, z) ?? HAttr.NONE,
    objectsNear: (x, z, range) => this.stage?.ground().objectsNear(x, z, range) ?? [],
    // 2026-11-15 (post-merge): the placed furniture of a room or a guild house (furniture/ctrlCollision.ts); elsewhere the
    // controls (chests, doors) are still left out
    controlsNear: () => (this.inHousingWorld ? this.ctrlCollision?.objects : undefined) ?? NO_CONTROLS,
    landTri: (x, z, out) => this.stage?.ground().landTri?.(x, z, out) ?? false,
    // Piece 7 M5: the water (the 85 m floor over cloud) and the world's size (ClipX, ClipZ) of the flight collision
    waterTexture: (x, z) => this.stage?.ground().waterTexture?.(x, z) ?? null,
  };
  /**
   * custom (owner 2026-12-02, the daily dungeon's walls): the ground the own mover walks on (`WorldState.ownGround`):
   * `ground`, with the run's walls as NOMOVE land in the run's world (dungeon/dungeonGoal.ts `wallGround`), for a move
   * from where the own mover stands. A tap's walk and Auto Play's walk go by it as any other step, so they stop there.
   */
  private readonly ownGround: Ground = wallGround(this.ground, () => this.dungeonWalls(),
    () => this.world?.self()?.act.body.pos ?? null);
  /** Piece 7 M5: the own flier's controls, the phone's flight buttons, and the turbo gauge. */
  private flightControl: FlightControl | undefined;
  private flightButtons: FlightButtons | undefined;
  /** The phone's window shortcuts at the top right. */
  private mobileTools: MobileTools | undefined;
  /** custom (owner 2026-11-27): the full screen button, with the shortcuts. */
  private fullscreenButton: FullscreenButton | undefined;
  /**
   * custom (owner 2026-12-25, Photo Mode, docs/superpowers/specs/2026-12-25-photo-mode-design.md): the mode (one for the
   * screen's life: its switches stay), its button with the shortcuts, its toolbar, and the picture the next drawn frame
   * owes (`photoFrame`).
   */
  private readonly photo: PhotoMode = new PhotoMode({
    camera: () => this.backCamera,
    zoomMax: () => (this.gameOptions.zoomLimit ? 7 : 15),
    ownAngle: () => this.world?.self()?.act.body.angle ?? 0,
    refusal: () => this.photoRefusal(),
    refuse: (line) => this.hud?.messages.add(line, this.data?.texts.get('TID_GAME_LACKSPACE')?.color ?? 0xffffffff),
    shown: (on) => this.photoShown(on),
    takePicture: (watermark) => this.takePhoto(watermark),
    busy: (on) => this.photoBar?.setBusy(on),
    flash: () => this.photoBar?.flash(),
    say: (line) => this.photoBar?.say(line),
    optionChanged: (option, on) => this.photoOptionChanged(option, on),
    get history() {
      try { return globalThis.history ?? null; } catch { return null; }
    },
    onBack: (handler) => {
      const view = this.element.ownerDocument.defaultView ?? window;
      view.addEventListener('popstate', handler);
      return () => view.removeEventListener('popstate', handler);
    },
    wait: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
  });
  private photoButton: PhotoButton | undefined;
  private photoBar: PhotoBar | undefined;
  private photoWanted: { watermark: boolean; resolve: (line: string) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout> } | null = null;
  /** The windows open as Photo Mode opened: one more (a window the server opened) ends it. */
  private photoWindows = 0;
  /** 2026-11-20 (owner): stops making clicks of second fingers' taps (secondFingerTaps.ts). */
  private stopSecondFingerTaps: (() => void) | undefined;
  private turboGauge: TurboGauge | undefined;
  /** Piece 7 M5: the right drag's steering since the last step, the phone's buttons, and the stick's flight keys. */
  private flightMouse = { dx: 0, dy: 0 };
  /** 2026-11-28: the phone's Climb and Dive held, and whether the phone asked for the thrust the step before. */
  private flightClimb = false;
  private flightDive = false;
  private flightThrustWas = false;
  private flightTurbo = false;
  private flightAttack = false;
  private flightStickWas: FlightStick = NO_FLIGHT_STICK;
  /** Piece 7 M5: the speed the HUD shows (`g_nFlySpeed`), and whether the own mover flew the step before. */
  private flightSpeed = 0;
  private wasFlying = false;
  /**
   * Piece 7 M5: the own mover the flight controls have seen flying (null on the ground), and whether its flight began
   * with a take-off this session saw (a DOEQUIP): one that entered the world flying sends PLAYERBEHAVIOR2 once.
   */
  private flyingSeen: Mover | null = null;
  private tookOff = false;
  private views: MoverViews | undefined;
  private tags: NameTagLayer | undefined;
  private indicators: WorldIndicatorLayer | undefined;
  private readonly pendingAttackEmotes = new Map<number, number>();
  private keyboard: KeyboardInput | undefined;
  private joystick: Joystick | undefined;
  private tap: TapToWalk | undefined;
  /** X, the walk key (spec §1). */
  private walkKey: WalkKey | undefined;
  /** 2026-11-11: the double W's lock forward (`m_bAutoRun`, autoRun.ts). */
  private autoRun: AutoRunKeys | undefined;
  /** 2026-11-11: an attack or a skill was under way at the last ground step: one that starts stops the auto-run. */
  private attackingWas = false;
  /** The mover the player selected (`CWorld::m_pObjFocus`), which the server is told of. */
  private focus: Focus | undefined;
  /** The own character's auto-attack: the presses on a mover, the attack each rules step, what stops it. */
  private attackLoop: AttackLoop | undefined;
  /** The own character's skill use (milestone 2): the task bar's skills and the action slot, and the server's answers. */
  private skillUse: SkillUse | undefined;
  private mark: MoveMark | undefined;
  /** The effects by `XI_*` id (`CreateSfx`), the renderer that draws them on the stage, and the textures it draws with. */
  private effects: EffectManager | undefined;
  private effectRenderer: EffectRenderer | undefined;
  private effectTextures: EffectTextureProvider | undefined;
  /** Piece 7 M2: the models the effects' mesh parts draw (the wand's flight model among them). */
  private effectModels: EffectModels | undefined;
  /** 2026-11-09 (pets R1): `g_ParticleMng`'s particles (an S pet's sparkle), stepped with the rules, and their drawing. */
  private readonly petParticles = new PetParticles();
  private particleLayer: ParticleLayer | undefined;
  /**
   * Piece 7 M2: the missiles in flight (the wand's, the bow's, the monsters', a thrown yoyo), what they read of the world,
   * the own missiles' ids and reports, and the charge gauge over the own head.
   */
  private missiles: Missiles | undefined;
  private missileWorld: MissileWorld | undefined;
  private chargeGauge: ChargeGauge | undefined;
  /**
   * Piece 7 M3: the own item cast (its cancel), its gauge over the head, and the Scroll of Return's question box, village
   * window and flow; the box also shows the guild war's Blinkwing refusal.
   */
  private itemCast: ItemCast | undefined;
  private castGauge: CastGauge | undefined;
  private messageBox: MessageBox | undefined;
  /** 2026-12-09 (white-screen): Reload when the world has gone undrawn too long, and what counts the time. */
  private pictureLostBox: PictureLostBox | undefined;
  private pictureWatch: PictureWatch | undefined;
  private selectVillage: SelectVillageWindow | undefined;
  private returnScroll: ReturnScroll | undefined;
  /** Piece 7 M2: the own buffs' icons (`CWndBuffStatus`) and the target's under its bar (`RenderMoverBuff`). */
  private buffStatus: BuffStatus | undefined;
  private targetBuffs: TargetBuffs | undefined;
  /** 2026-11-05: where the own buffs' display was dragged to, kept for the next world's (null: the CSS's place). */
  private buffPlace: { x: number; y: number } | null = null;
  /**
   * 2026-11-05: the premium timers (`m_dwSMTime`), from SM_MODE_ALL at join and SM_MODE after; kept across worlds, as the
   * server sends them once (`AddSMModeAll`, DPDatabaseClient.cpp:1093).
   */
  private readonly smTimers = new SmTimers();
  /** 2026-11-05: the element stones' elements (RESISTSMMODE; `m_nAttackResistLeft` ..., 0xff none, `Mover.cpp:388-390`). */
  private resistElements = { left: 0xff, right: 0xff, defense: 0xff };
  /**
   * The damage numbers and the corners around the target, each drawn in a layer of its glyph sheet over the canvas
   * (`spriteLayers`); none of either when the sheets cannot be had.
   */
  private numbers: DamageNumbers | undefined;
  private marks: TargetMarks | undefined;
  private readonly spriteLayers: SpriteLayer[] = [];
  /** The sheets' pictures, decoded as the world is entered and kept while it is on screen (`loadSheets`). */
  private sheetPictures: HTMLImageElement[] = [];
  /**
   * The on-screen windows and texts (spec §3.9), made with the stage so that the texts of the messages applied while the
   * world loads are kept, and put on screen with the world; the UI pictures they are drawn with (`hudArt`).
   */
  private hud: Hud | undefined;
  private hudArt: UiArt | undefined;
  /**
   * 2026-12-03 (owner: "Dragging items on desktop is a bit buggy as well"): the mouse's drags of the windows' items, V15's
   * own (`m_GlobalShortcut`) made of pointer events in place of the browser's drag (hud/pointerDrag.ts), made with the HUD.
   */
  private pointerDrag: PointerDrag | undefined;
  /**
   * The task bar, the attack button and the box that asks before logging out, in the windows' layer once the world is on
   * screen (`showWorld`).
   */
  private taskBar: TaskBar | undefined;
  private attackButton: AttackButton | undefined;
  private cameraControls: CameraControls | undefined;
  private jumpButton: AttackButton | undefined;
  /** custom (owner 2026-12-28): the phone's Walk / Run button, and whether the gait at the entry was seen to (`step`). */
  private gaitButton: AttackButton | undefined;
  private enteredGait = false;
  /** 2026-11-13 (owner): the phone's fixed Action Slot button beside Jump (the action slot's run). */
  private actionSlotButton: AttackButton | undefined;
  private jumpRequested = false;
  private releaseBrowserGestures: () => void = () => {};
  private stopWatchingWindows: () => void = () => {};
  private logOutBox: LogOutBox | undefined;
  /**
   * The revive window (`CWndRevival`, Piece 4 §3.5), which the own death and Escape while dead open, and the Character
   * window with its confirm box (`CWndCharacter`, §3.6), which H, the applet and the Start menu open: in the windows'
   * layer once the world is on screen (`showWorld`).
   */
  private reviveWindow: ReviveWindow | undefined;
  /**
   * 2026-12-02 (resurrection-confirm): the box an Assist's Resurrection opens on the dead own player
   * (`CWndResurrectionConfirm`), whose Yes is what makes the World raise them (RESURRECTION_OK).
   */
  private resurrectionConfirm: ResurrectionConfirm | undefined;
  private characterWindow: CharacterWindow | undefined;
  /** The skill tree window with its box (`CWndSkillTreeEx`, §3.11), which K, the applet and the Start menu open. */
  private skillWindow: SkillWindow | undefined;
  private inventoryWindow: InventoryWindow | undefined;
  /** The phone's chat (chatWindow.ts), or the desktop's, Neuz's chat window (neuzChat.ts, 2026-11-09). */
  private chatWindow: ChatWindow | NeuzChat | undefined;
  /** 2026-11-05: Neuz's item boxes (confirmBoxes.ts). */
  private confirmBoxes: ConfirmBoxes | undefined;
  /** 2026-11-05: the bag's items a window holds (`CItemBase::m_dwExtra`), by object: drawn faded, not dragged nor used. */
  private readonly bagReserved = new Map<number, number>();
  /** 2026-11-05: the safe upgrade's "die flag" on the bag (`SetDieFlag`): a stack held in part is drawn and counted down. */
  private bagDieFlag = false;
  /** 2026-11-05: the Upgrade Specialist's windows. */
  private upgradeNpc: { piercing: PiercingWindow; safety: SmeltSafetyWindow } | undefined;
  /** custom (owner 2026-11-19): the Awaken window, from the Start menu (items/awakenWindow.ts). */
  private awaken: AwakenWindow | undefined;
  private awakenInfo: AwakenInfoWindow | undefined; // custom (owner 2026-12-08)
  /** custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows (items/transferWindow.ts), from their scrolls. */
  private transfers: TransferWindows | undefined;
  /** custom (owner 2026-12-29): the Combine window (items/combineWindow.ts), from a Combine Stone. */
  private combine: CombineWindow | undefined;
  /** 2026-11-10: Peach's Create Jewels and Jewel Setting (items/jewelWindows.ts). */
  private jewels: JewelWindows | undefined;
  /** 2026-11-11: the rest of the jewel and safe upgrade menus, the Repair window and the GM's ResistItem window. */
  private itemNpc: ItemNpcWindows | undefined;
  /** custom (owner 2026-11-19): the Craft Card's bulk number box, made at its first use. */
  private craftTries: AmountBox | undefined;
  /**
   * 2026-11-10: Summon Angel: the Priest of Confession's window, the angels following their players and their models and
   * gauges, the own angel's EXP and level (`m_nAngelExp`, `m_nAngelLevel`), the 100% box's latch (`m_bAngelFinish`) and
   * `g_eLocal`'s states (EVE_PK).
   */
  private summonAngel: SummonAngelWindow | undefined;
  /** 2026-11-15: the Hair Designer's and the Makeup Artist's windows, and the coupons' question (beauty/beautyWindows.ts). */
  private beautyShop: BeautyShop | undefined;
  private readonly angelFollowers = new AngelFollowers();
  private angelLayer: AngelLayer | undefined;
  private angelGauges: AngelGauges | undefined;
  private angelInfo = { exp: 0n, level: 0 };
  private angelFinish = false;
  private localEvents = new Map<number, number>();
  /** 2026-11-09: the held weapons' upgrade and element glow (render/weaponGlow.ts). */
  private readonly weaponGlows = new WeaponGlows((effect) => this.effects?.play(effect), () => this.stepsRun);
  /** 2026-12-15 (armor glow): the worn sets' glow (render/setItemGlow.ts). */
  private readonly setGlows = new SetItemGlows((effect) => this.effects?.play(effect), () => this.stepsRun);
  /** 2026-11-27 (display-options): whether `weaponGlows` was ticked since both Item effect checks went off. */
  private glowsShown = true;
  /** 2026-11-05: the movers whose buff wings show (`m_pSfxWing`), and when they were last looked at. */
  private readonly wingEffects = new Set<number>();
  private lastWingCheck = 0;
  /** 2026-11-09 (pets B1): the buff pets' auras, `m_pSfxBuffPet` of each mover (pets/buffPetAura.ts). */
  private readonly auras = new BuffPetAuras();
  private lastTagCheck = 0;
  /** 2026-11-05: the ticket in use (`CMover::GetTicket`), drawn faded in the bag. */
  private ticketInUse: number | null = null;
  /** Custom (owner 2026-12-22): the worn mount's bag object id, drawn faded like the ticket in use. */
  private mountSlot: number | null = null;
  /**
   * 2026-11-09 (pets R2): the summoned raised pet's bag slot the bag was last drawn with (`GetPetId()`, drawn faded); custom
   * (owner 2026-12-19): with the active looter pet's (`bagInUseKey`).
   */
  private bagPetSlot = '';
  /** 2026-11-09 (pets R2): the raised pet's status window and its portrait (pets/petWindows.ts). */
  private petWindows: PetWindows | undefined;
  /** 2026-11-09 (pets R3): the raised pet's care windows: the food mill, the tamer's miracle, the scrolls' boxes. */
  private petCare: PetCareWindows | undefined;
  /** 2026-11-09 (pets R4): the Pet Tamer's egg exchange, awakening cancel and pet trade (pets/petTamerWindows.ts). */
  private petTamer: PetTamerWindows | undefined;
  /** 2026-11-09 (pets B1): the buff pet's window, its slots and the vis boxes (pets/buffPetWindows.ts). */
  private buffPet: BuffPetWindows | undefined;
  /** The authorization the chat's suggestions were last given (2026-11-05). */
  private chatAuthorization = -1;
  /** custom (owner 2026-11-30): when the shortcuts' red dots were last worked out (`refreshShortcutAlerts`), the frame's ms. */
  private shortcutAlertsAt = Number.NEGATIVE_INFINITY;
  private speechBubbles: SpeechBubbleLayer | undefined;
  private moverMenu: MoverMenu | undefined;
  /**
   * Piece 7 M4: `g_Party` and the player data, this login's: kept through a world change (plan Decisions 3), gone with
   * the screen at a log-out or a reconnect. The party's messages reach them before the world's; their events wait for
   * the windows while a world loads.
   */
  private readonly party = new PartyState({
    ownPlayerId: () => this.entry.character.playerId,
    inView: (playerId) => this.world?.moverByPlayerId(playerId) !== undefined,
    nameInView: (playerId) => this.world?.moverByPlayerId(playerId)?.name ?? null,
    skillName: (skill) => this.partyCatalog?.skills.find((s) => s.id === skill)?.name ?? '',
    defaultName: () => this.data?.texts.get('TID_GAME_PARTY_NAME')?.text ?? 'Advance Party',
  });
  private readonly playerData = new PlayerDataCenter((playerId) => this.session.sendQueryPlayerData(playerId));
  /**
   * 2026-11-15 (housing): `CHousing`, the own furniture list and allow list (housing/housingBook.ts): it comes at login only,
   * so it outlives the HUD a world change builds anew.
   */
  private readonly housingBook = new HousingBook((itemId) => this.data?.itemProps.get(itemId),
    (playerId) => this.playerData.peek(playerId)?.name ?? '');
  private housingHud: HousingHud | undefined;
  /** 2026-11-15 (guild house): `CGuildHouseBase` (guildHouse/guildHouseBook.ts), which outlives the HUD as the housing's does. */
  private readonly guildHouseBook = new GuildHouseBook((itemId) => this.data?.itemProps.get(itemId));
  private guildHouseHud: GuildHouseHud | undefined;
  /** 2026-11-15: the request a placed piece makes (personal housing's SETUPFURNITURE, the guild house's SETUP or RESET). */
  private placementDone: ((placed: Placed) => void) | null = null;
  private partyCatalog: WebParty | null = null;
  /** The party skills' mode icons, the screen's as the party is (final review: a world change kept the mode, not its icon). */
  private readonly partyModeIcons = new MoverBuffs();
  private partyHud: PartyHud | undefined;
  private partyBars: PartyHpBars | undefined;
  private readonly partyEvents: PartyEvent[] = [];
  /**
   * 2026-11-10: the friend list (`m_RTMessenger`), the screen's as the party is; its windows (`FriendHud`) go with the
   * world. Its events wait for the windows while a world loads; GETFRIENDSTATE is sent at once.
   */
  private readonly messenger = new Messenger();
  /** custom (owner 2026-12-16, vendor-stall): what the World said about stalls, and their figures in this world. */
  private readonly stallBook = new StallBook();
  private stallLayer: StallLayer | undefined;
  private stallShop: StallShop | undefined;
  private readonly friendOptions = loadFriendOptions((() => { try { return globalThis.localStorage ?? null; } catch { return null; } })());
  /**
   * 2026-11-17 (view-equip-options): the other `g_Option` settings of the Option window (options/gameOptions.ts): Trading,
   * Party Invites, Automatic Attack, Translucency and Battle Music, kept in the browser's storage.
   */
  // 2026-11-28 (graphics-presets): the defaults and the first visit depend on the device (a phone: Balanced)
  private readonly gameOptions = loadGameOptions(autoPlayStorage(), isTouchScreen(globalThis), pageHardware(globalThis.document));
  /**
   * 2026-12-02 (owner: "Skill cooldown not showing"): the own skills' cool-downs (`m_tmReUseDelay`), by the level's
   * `dwCooldown`, for the task bar's sweep and the skill tooltip; kept over a world change, as the server keeps its own.
   */
  private readonly skillCooldowns = new SkillCooldowns(
    (skillId, level) => this.data?.skills.get(skillId)?.levels[level - 1]?.cooldown ?? 0,
  );
  /** 2026-11-28 (graphics-presets): the Video page's Frame Rate: a frame is drawn on its schedule only (options/framePacer.ts). */
  private readonly pacer = Object.assign(new FramePacer(), { cap: FRAME_RATE_CAPS[this.gameOptions.frameRate] });
  /** 2026-11-28 (graphics-presets): Resolution Auto's controller while Resolution is Auto (options/autoResolution.ts), else null. */
  private autoResolution: AutoResolution | null = null;

  /** 2026-11-28 (graphics-presets): Resolution Auto from High again, its budget the Frame Rate's; none for a fixed Resolution. */
  private resetAutoResolution(): void {
    this.autoResolution = this.gameOptions.resolution === 3
      ? new AutoResolution(() => 1000 / (FRAME_RATE_CAPS[this.gameOptions.frameRate] ?? 60))
      : null;
  }
  /** 2026-11-17 (view-equip-options): the View Equipment window (hud/queryEquipWindow.ts). */
  private queryEquipWindow: QueryEquipWindow | undefined;
  private friendHud: FriendHud | undefined;
  /** 2026-11-10: the player trade's windows (trade/tradeHud.ts), and the tooltip over a trade slot. */
  private tradeHud: TradeHud | undefined;
  private tradeTooltip: HTMLElement | null = null;
  /** 2026-11-15 (social): the couple's windows (social/socialHud.ts), and its snapshots while the world loads. */
  private social: SocialHud | undefined;
  /** fix 2026-12-20: the own couple, the screen's as the party is: a change of world makes `social` anew. */
  private readonly coupleBook = new CoupleBook();
  private socialWaiting: Array<Parameters<SocialHud['onCouple']>[0]> = [];
  /** 2026-11-15 (social): the player followed (`m_objidTracking`, social/follow.ts). */
  private readonly tracking = new Follow();
  /**
   * 2026-11-30 (fly-follow): the follow drove the flier at the last flight step (its thrust is let go once it ends), the
   * ride last worn (the follow's take-off uses it first), and the partner Auto Play's Support follows in the air.
   */
  private followDrove = false;
  private lastRide: number | null = null;
  private autoPlayFollowId: number | null = null;
  /** 2026-11-15 (social): the duels' fields of the movers in view, and the regions the server added (duel/duelBook.ts). */
  private readonly duels = new DuelBook({
    ownObjectId: () => this.world?.self()?.objectId,
    ownPartyId: () => this.party.partyId,
    byPlayerId: (playerId) => {
      const mover = [...(this.world?.movers.values() ?? [])].find((m) => m.added.player?.playerId === playerId);
      return mover === undefined ? undefined : { objectId: mover.objectId, name: mover.name, dead: isDie(mover) };
    },
    mover: (objectId) => { const mover = this.world?.movers.get(objectId); return mover === undefined ? undefined : { name: mover.name }; },
  });
  /** 2026-11-10 (bank-mail): the bank's windows (bank/bankHud.ts), and the tooltip over a bank's item. */
  private bankHud: BankHud | undefined;
  /** 2026-11-15: the guild bank's windows (guildBank/guildBankHud.ts). */
  private guildBankHud: GuildBankHud | undefined;
  /** 2026-11-17: the Backpack (pocket/pocketHud.ts), and the windows whose opening closes it, as they were last frame. */
  private pocketHud: PocketHud | undefined;
  private pocketClosers: boolean[] = [];
  private pocketTooltip: HTMLElement | null = null;
  /** 2026-11-10 (bank-mail): the post's windows (post/postHud.ts) and the new-mail notice (hud/mailNotice.ts). */
  private postHud: PostHud | undefined;
  private mailNotice: MailNotice | undefined;
  private bankTooltip: HTMLElement | null = null;
  /** 2026-12-02 (owner, phone-items): the phone's item card of the private shop, the bank and the Backpack. */
  private phoneCard: PhoneItemCard | undefined;
  private readonly friendEvents: FriendEvent[] = [];
  /**
   * 2026-11-10: the guilds (`g_GuildMng`, guild/guildBook.ts), the screen's as the friend list is; its windows
   * (`GuildHud`) go with the world. Its events wait for the windows while a world loads.
   */
  private readonly guildBook = new GuildBook();
  /** 2026-11-15: the tax rates (`CTax`, TAX_ALLINFO), for the shop prices in item tooltips. */
  private readonly taxBook = new TaxBook();
  /** 2026-11-15: the Guild Siege's state (guildCombat/guildCombatBook.ts), from the JOIN's GCSTATE on, whatever HUD there is. */
  private readonly guildCombatBook = new GuildCombatBook((objectId) => this.world?.movers.get(objectId)?.added.player?.guildCombatState ?? 0);
  private guildCombatHud: GuildCombatHud | undefined;
  /**
   * 2026-11-15 (C1): the website's weekly champion and MVP, for the marks by the names; started with the world, stopped on
   * teardown; the screen's, so a teleport within 5 min of its last call asks nothing (final review, Minor 4).
   */
  private readonly weeklyFeed = new SiegeWeeklyFeed({ onChange: () => this.recolorTags() });
  /** 2026-11-15 (C2): the Siege Ranking window's answers, the screen's so that their 60 s reuse outlives a teleport (final review, Minor 5). */
  private readonly siegeRankingCache = new SiegeRankingCache();
  /** 2026-11-15 (B5): the arena's lines, captions, music and count-down (hud/guildCombat/arenaHud.ts), for the session. */
  private readonly siegeArena = new ArenaState(this.guildCombatBook, {
    worldId: () => this.worldId,
    ownGuildRank: () => this.guildBook.own(this.entry.character.playerId)?.members.get(this.entry.character.playerId)?.rank ?? null,
    text: (tid) => this.data?.texts.get(tid)?.text ?? '',
    line: (text, color) => this.hud?.messages.add(text, color),
    chat: (text, color) => this.chatWindow?.append('system', '', text, undefined, color, CHATSTY.GENERAL),
    caption: (text) => this.hud?.caption.show(text),
    music: (id, loops) => this.music?.play(id, loops),
    guildName: (guildId) => this.guildBook.guild(guildId)?.name,
  });
  /** 2026-11-15 (B5): the arena's boards, the own guild's list and the count-down, with the world's windows. */
  private arenaHud: ArenaHud | undefined;
  /** 2026-11-11: the Lord system's state (lord/lordBook.ts), from the JOIN's LORD snapshot on, whatever HUD there is. */
  private readonly lordBook = new LordBook(() => this.entry.character.playerId, (id) => this.playerData.peek(id)?.name ?? '');
  /** 2026-11-11: the earned honour titles (honor/honorBook.ts, `CTitleManager::m_vecEarned`), made with the game data. */
  private honorBook: HonorBook | undefined;
  private readonly guildEvents: GuildEvent[] = [];
  private guildHud: GuildHud | undefined;
  private dialog: DialogWindow | undefined;
  /** `CWndWorld::m_dwDropTime` (WndWorld.cpp:590): when the player last dropped an item. */
  private lastDropAt = -Infinity;
  private shopWindow: ShopWindow | undefined;
  /** 2026-11-10: the personal shop (vendor/personalShop.ts): the own shop, another's, the balloons and the shop's chat. */
  private personalShop: PersonalShop | undefined;
  private vendorRevision = -1;
  private minimap: Minimap | undefined;
  /**
   * custom (owner 2026-12-02, "show the navigation inside dungeon"): the Navigator the run's map was asked for, the walls
   * and the key (world and walls) it was made for (`syncDungeonMap`); and the goal's monsters still to kill, by its goal.
   */
  private dungeonMapOwner: Minimap | undefined;
  private dungeonMapWalls: unknown = null;
  private dungeonMapKey = '';
  private goalMonstersOf: unknown = null;
  private goalMonsterIds: ReadonlySet<number> = new Set();
  /** The world map (Piece 6 M1), its catalog (null without one) and its monster switch, kept across world changes. */
  private worldMap: WorldMap | undefined;
  private worldMapData: WebWorldMap | null = null;
  /** The quest catalog (Piece 7 M1; null without one: quests listed by id), the quest window and the tracker. */
  private questCatalog: QuestCatalog | null = null;
  private questMarkerIndex: QuestMarkerIndex | null = null;
  /** 2026-12-12 (lag batch 1): when the buff displays and the Navigator's list were last made (`SLOW_HUD_MS`). */
  private slowHudAt = -Infinity;
  private targetBuffsFor: number | null = null;
  private minimapMarkers: NavigatorMarker[] | null = null;
  private minimapMarkersAt = 0;
  /** 2026-12-12 (lag batch 1): the markers, worked out again only when what they come from changed. */
  private readonly questMarkerCache = new QuestMarkerCache();
  private readonly markerOf = (mover: Mover): QuestMarker | null =>
    this.questMarkerCache.get(mover.added.npc?.characterKey ?? '', this.workOutMarker);
  private readonly workOutMarker = (characterKey: string): QuestMarker | null =>
    this.questMarkerIndex?.forNpc(characterKey, this.own?.quests ?? new Map(), this.own?.completedQuests ?? [], this.questOwner()) ?? null;
  private questWindow: QuestWindow | undefined;
  private questTracker: QuestTracker | undefined;
  /**
   * This login's music rules (CWndWorld's, WndWorld.cpp:8013-8689) and the world's sound triggers (Piece 6 M2); null
   * without the page's audio, and the rules also without the audio catalog.
   */
  private music: MusicRules | null = null;
  /** The Option window's sound sliders (Piece 6 M2); none without the page's audio. */
  private optionWindow: OptionWindow | undefined;
  /**
   * Whether a session ending is a drop (Piece 6 M3): from the world's first frame on, or from the start for the world a
   * reconnect enters (`open`'s `reconnected`), so that one ending before it is shown keeps the login too.
   */
  private endingsAreDrops: boolean;
  /** The box of a dropped world, while it shows. */
  private dropBox: DropBox | undefined;
  private sounds: WorldSounds | null = null;
  private worldMapMonsters = false;
  /** The world the player is in (`enter`). */
  private worldId = 0;
  private teleporter: TeleporterWindow | undefined;
  /** 2026-11-10: the Forsaken Tower's window (MMI_HEAVEN_TOWER). */
  private heavenTower: HeavenTowerWindow | undefined;
  /** 2026-11-11: the Lord system's windows and HUD (lord/lordHud.ts). */
  private lordHud: LordHud | undefined;
  /** 2026-11-14: the Motion window, the own cheer points (`m_nCheerPoint`, the ms of `m_dwTickCheer`), m_bLButtonDown. */
  private motionWindow: MotionWindow | undefined;
  /** 2026-12-08 (owner): the Item Time window (APP_COMM_ITEM, J). */
  private itemTimeWindow: ItemTimeWindow | undefined;
  private cheer: { points: number; readyAt: number } = { points: 0, readyAt: 0 };
  private worldButtonDown = false;
  private readonly isWorldButtonDown = (): boolean => this.worldButtonDown;
  private readonly onWorldButtonDown = (event: PointerEvent): void => { if (event.button === 0) this.worldButtonDown = true; };
  private readonly onWorldButtonUp = (): void => { this.worldButtonDown = false; };
  private itemUse: ItemUse | undefined;
  /** custom (owner 2026-11-15): Auto Play (autoplay/controller.ts), built with each world. */
  private autoPlay: AutoPlay | undefined;
  private autoPlayWindow: AutoPlayWindow | undefined;
  private autoButton: AutoButton | undefined;
  /** custom (owner 2026-11-30): the tab that folds a phone's docked chat and task bar away to the left (phoneBarFold.ts). */
  private barFold: PhoneBarFold | undefined;
  /** custom (owner 2026-11-15): the screen kept on while the farm bot runs; the phone's tip, once a page. */
  private screenAwake: ScreenAwake | undefined;
  /**
   * Custom (owner 2026-12-03, two-accounts-sync): the silent tone that keeps this page's priority while it is hidden (a
   * second account's tab or window behind the first one), from the screen's start to its end; null on an iPhone or iPad
   * (2026-12-07: Android phones have it too).
   */
  private backgroundAwake: BackgroundAwake | null | undefined;
  /**
   * 2026-12-07 (mobile-fixes-1207): how long the page was last hidden, so that a connection lost to a long time in the
   * background says so in the drop box (a browser may freeze a hidden tab; `backgroundAwake.ts`).
   */
  private hiddenSpell: HiddenSpell | null | undefined;
  /** custom (owner 2026-11-15): the battery saver screen (world drawing stops while it shows). */
  private saverScreen: SaverScreen | undefined;
  private phoneTipSaid = false;
  /** custom (owner 2026-11-15): what Auto Play last saw of the own EXP, the bag and the drops. */
  private autoPlayExp: { level: number; exp: bigint } | null = null;
  private autoPlayBagRevision = -1;
  private autoPlayDrops = new Set<number>();
  /**
   * custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter (items/petFilter.ts): the kept boxes (the browser's, for
   * every character, as the Wakazaki one kept its mask in Neuz.ini), its window, and the two DWORDs the World server holds
   * for the own pick-up pet: nothing left behind until the page sends others (a new player starts so, `CUser::Init`).
   */
  private petFilter: PetFilter = PET_FILTER_NONE;
  private petFilterWindow: PetFilterWindow | undefined;
  /** custom (owner 2026-11-19): the Teleport window, from the Start menu's Extras folder (hud/teleportWindow.ts). */
  private teleportWindow: TeleportWindow | undefined;
  /**
   * custom (owner 2026-12-01): the daily dungeon's windows (dungeon/dungeonHud.ts), and the player's run as the World last told
   * it: the World sends it before the teleport lands and not again after the arrival, so it is kept across a world change
   * (disposeWorld leaves it) and given to the next world's HUD.
   */
  private dungeonHud: DungeonHud | undefined;
  /** custom (owner 2026-12-17): the box in the middle for a dungeon clear with the grade S, SS or SSS (one for each world's HUD). */
  private clearBanner: ClearBanner | undefined;
  /** custom (owner 2026-12-21): the World Boss's Damage Stats window and the lines it is built from. */
  private bossStats: WorldBossStatsWindow | undefined;
  private bossGo: WorldBossGoWindow | undefined; // custom (owner 2026-12-25)
  /** The boss that is out (the World's line may come before the HUD is built). */
  private bossArrival: BossArrival | null = null;
  private readonly bossStatsFeed = new BossStatsFeed();
  /** custom (owner 2026-12-21): the World Boss badges' website answer, and the Badges window that picks the one shown. */
  private readonly badgeFeed: BadgeFeed = new BadgeFeed({ onChange: () => { this.recolorTags(); this.badgeWindow?.refresh(); } });
  private badgeWindow: BadgeWindow | undefined;
  private dungeonRun: DungeonRunInfo = NO_RUN;
  /**
   * custom (owner 2026-12-07): Hide and Seek's last state (HIDESEEK_STATE, the own player's) and when it came
   * (`performance.now()`), for the badge; null before any. The World sends it on a change and at log-in only, so it is kept
   * across a world change.
   */
  private hideSeekState: { state: HideSeekState; receivedAt: number } | null = null;
  /** custom (owner 2026-12-09, "Uses left: 5"): the bag's Sort and Penya -> Perin uses left today, as the World said. */
  private readonly vipBagUses = new VipBagUsesLeft();
  /**
   * custom (owner 2026-12-02): the run's goal, time and walls (DUNGEON_GOAL), kept across a world change as the run is (the
   * World sends it right after the REPLACE, before the arrival); the dungeons' names the list gave, for the next HUD; and the
   * walls' glowing barriers in the stage's scene.
   */
  private dungeonGoal: DungeonGoalState = NO_GOAL;
  private readonly dungeonNames = new Map<number, string>();
  private dungeonBarriers: DungeonBarriers | undefined;
  /** 2026-12-18 (weapon fashion, custom): the black skins' smoke strands, in this stage's scene. */
  private weaponSmoke: WeaponSmoke | undefined;
  /** custom (owner 2026-12-26, element glow revamp): the held element weapons' sheen and effects (render/elementGlow.ts). */
  private elementGlows: ElementGlows | undefined;
  /** The element weapons `tickGlows` last found within the glow limits, for `elementGlows`' next frame. */
  private elementWeapons: ElementWeapon[] = [];
  /**
   * custom (owner 2026-12-02): Advance Assist (assist/advanceAssist.ts): the page's Assist, which outlives this screen (a
   * drop suspends it, the reconnected main's screen attaches it again), and this world's window for it (Start -> Extras).
   */
  private advanceAssist: AdvanceAssist | undefined;
  private advanceAssistWindow: AdvanceAssistWindow | undefined;
  private assistButton: AssistButton | undefined; // custom (owner 2026-12-07): Advance Assist 2
  /** custom (owner 2026-12-08): Advance Assist 3: the Yes/No box with the Assist's cost before every Log in. */
  private assistCostConfirm: AssistCostConfirm | undefined;
  /** custom (owner 2026-12-02): the page's channel opener, for the Assist's own login (assist/assistSession.ts). */
  private readonly assistOpen: OpenChannel;
  /** custom (owner 2026-11-24): the Item Directory, from Start -> Extras; its catalog loads the first time it opens. */
  private itemDirectoryWindow: ItemDirectoryWindow | undefined;
  /** custom (owner 2026-11-20): the Redeem Code window, from the Start menu's Extras folder (codes/redeemCodeWindow.ts). */
  private redeemCodeWindow: RedeemCodeWindow | undefined;
  /**
   * custom (owner 2026-11-20): the Quick Job Change window; the tier due at the last look, the job seen then, and whether
   * the player closed the window while that tier was due (it does not pop up again for it this session).
   */
  private quickJobWindow: QuickJobChangeWindow | undefined;
  private quickJobTier: JobTier | null = null;
  private quickJobJob: number | null = null;
  private quickJobDismissed = false;
  /** custom (owner 2026-11-20): moves a redeemed code's mails into the bag (codes/codeMailTaker.ts). */
  private codeMailTaker: CodeMailTaker | undefined;
  /** custom (owner 2026-11-26): the GTOP100 Vote window (Start -> Extras), and the taker of its reward mails. */
  private voteWindow: VoteWindow | undefined;
  private voteMailTaker: CodeMailTaker | undefined;
  /** custom (owner 2026-12-23): the VIP Drops window, its gift on the screen, and its mails into the bag. */
  private vipDrops: VipDropsWindow | undefined;
  private vipDropsIcon: VipDropsIcon | undefined;
  private dropMailTaker: CodeMailTaker | undefined;
  // 2026-12-25 (Invite Friends): its window, and the taker of its reward mails
  private inviteWindow: InviteWindow | undefined;
  private inviteMailTaker: CodeMailTaker | undefined;
  /**
   * custom (owner 2026-11-26, "Vote should pop up on login if not voted yet"): the log-in's vote check was made (once per
   * log-in: never again on a change of world, nor in the world a reconnect enters).
   */
  private votePopUpAsked = false;
  /**
   * custom (owner 2026-11-28): the Quiz Event: the poller of its public state (chat announcements, the icon's countdown),
   * its HUD icon with the shortcuts, its window (Start -> Extras, the icon, by itself at the start) and its reward mails.
   */
  private quizWatch: QuizWatch | undefined;
  private quizIcon: QuizIcon | undefined;
  /** custom (owner 2026-12-07): Hide and Seek's badge (hideSeek/hideSeekIcon.ts), from `hideSeekState`. */
  private hideSeekIcon: HideSeekIcon | undefined;
  /**
   * custom (owner 2026-12-17): Arena 6v6 (arena/arena6v6Hud.ts), made once with the screen (`arenaSix`) and kept across
   * world changes: the queue, the lock and the match go on through a teleport; each world's HUD takes its elements.
   */
  private arena6v6: Arena6v6Hud | undefined;
  /** custom (owner 2026-12-17): the arena's map fetched into the cache while the player searches. */
  private arenaPrefetch: WorldPrefetch | undefined;
  /** custom (owner 2026-12-17): the arena's world is drawn (showWorld): its LOADED may go. */
  private arenaWorldShown = false;
  /** custom (owner 2026-12-12/13): Santa's Christmas Exchange (xmas/xmasWindow.ts). */
  private xmas: XmasWindow | undefined;
  /** custom (owner 2026-12-19): the Cases window (cases/casesWindow.ts). */
  private cases: CasesWindow | undefined;
  /** custom (owner 2026-12-23): the GM Panel (gm/gmPanelWindow.ts). */
  private gmPanel: GmPanelWindow | undefined;
  private quizWindow: QuizWindow | undefined;
  private quizMailTaker: CodeMailTaker | undefined;
  /** custom (owner 2026-11-20): the site session kept alive while in the world (60 minutes idle), for the codes. */
  private siteKeepAlive: ReturnType<typeof setInterval> | undefined;
  private petFilterSent = '0,0';
  /** 2026-11-05: the item windows' flows (the name change, the tickets, the summons ...). */
  private itemWindows: ItemWindowFlows | undefined;
  /** 2026-11-05: the upgrade cursor, and whether its effect (XI_INT_INCHANT) is on the own mover. */
  private upgrade: UpgradeCursor | undefined;
  private upgradeEffectOn = false;
  private itemActions: ItemActions | undefined;
  private groundItems: GroundItems | undefined;
  /** The ground items' models, which the ring of tiles waits for (`settled`). */
  private dropModels: GroundModels | undefined;
  /** 2026-11-15 (housing): the controls in view (placed furniture), furniture/ctrlModels.ts. */
  private ctrlModels: CtrlModels | undefined;
  /** custom (owner 2026-12-16): the iced chests that were opened, and the items flying out of them (items/chestPops.ts). */
  private readonly chestPops = new ChestPops();
  /** 2026-11-15 (post-merge): their collision objects, which the movers hit in the housing worlds (furniture/ctrlCollision.ts). */
  private ctrlCollision: CtrlCollision | undefined;

  /** 2026-11-15 (post-merge): a personal room or a guild house (`WI_WORLD_MINIROOM`, `IsWorldGuildHouse`). */
  private get inHousingWorld(): boolean {
    return this.worldId === WI_WORLD_MINIROOM || isGuildHouseWorld(this.worldId);
  }
  /** 2026-11-15 (housing): a piece being placed (furniture/placement.ts), its input, and the room's papers. */
  private placement: FurniturePlacement | undefined;
  private placementControls: PlacementControls | undefined;
  private papering: RoomPapering | undefined;
  /** The papers HOUSING_PAPERINGINFO put on in this world (before its stage, too); none on a world change. */
  private paperingState: { wall: string | null; floor: string | null } = { wall: null, floor: null };
  /** The phone's Housing window, put away while a piece is placed, comes back after. */
  private housingAway = false;
  private nearbyItems: NearbyItems | undefined;
  /** The own character's driving: the controls each rules step, the moves sent, the stop. */
  private ownMover: OwnMover | undefined;
  /** The own character's numbers (`ownState`). */
  private own: OwnState | undefined;
  /**
   * 2026-11-24 (owner, "exiting and entering other worlds like arena, forsaken tower, coral island etc removes the
   * awakening effects"): the own numbers of the world left, from `disposeWorld` (which clears `own` with the rest of the
   * world) to the next world's `enter`, so that the server's numbers (HIGH_RATE_STATS: the awakenings, sets, sockets and
   * the run, which the World sends again only when one changes) are kept over the world change (`keepServerStats`).
   */
  private ownLeft: OwnState | undefined;
  /** The chase camera behind the own mover, which follows it once a rules step. */
  private backCamera = new BackCamera();
  /** custom (owner 2026-12-15): Frozen Kebaras. The camera's shake, a frame a rules step, and how far off it is now. */
  private readonly quake = new CameraQuake();
  private quakeOffset: [number, number, number] | null = null;
  private simulationClock: SimulationClock | undefined;
  /** The buffs' clock while a map loads, from the world's making to the rules' start (2026-12-14). */
  private loadClock: LoadClock | undefined;
  private paused = false;
  /**
   * While paused, the rules steps the next frame runs (the test hooks' `step`), and the calls that wait for that frame to
   * be drawn.
   */
  private askedSteps = 0;
  private stepsDrawn: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
  /**
   * What the screen played of the fight (the test hooks' `played`), the latest `PLAYED_KEPT` of each kind, each with the
   * rules steps run when it was played (`stepsRun`, which every `step` counts).
   */
  private readonly playedSoFar: Omit<ClientPlayed, 'sounds' | 'music'> = { numbers: [], effects: [], swings: [] };
  private stepsRun = 0;
  /** The window was resized (or the device turned) since the last frame: the open windows are kept on the screen. */
  private resized = false;
  private lastTime = 0;
  /** The time the rules steps took since the last frame (`simulate`), in ms, for the frame's `cpu`. */
  private simulatedMs = 0;
  /**
   * 2026-11-27 (owner: lag and fps drops in the towns full of town bots): the animation time the rules steps ran since
   * it was last played (s). A drawn frame plays it once (`drawFrame`); before, every clock pulse posed every model and
   * every frame posed them again with no time, two or three full passes over a town's crowd a frame.
   */
  private animationOwed = 0;
  /** When a frame was last drawn (performance.now() ms): with none for a while, the clock's pulse plays the animation. */
  private lastDrawnAt = -Infinity;
  /** When the world was first drawn (`ClientPerf.onScreenAt`), in ms since 1970; null before. */
  private onScreenAt: number | null = null;
  /** This world's stage has been drawn once; reset with the stage (travel). */
  private stageDrawn = false;
  /** 2026-11-20: the loading screen over this entry (or this change of world) until its fade has run. */
  private loading: LoadingScreen | undefined;
  /** 2026-11-20: the picture it shows (a Theme/Default file), and the page's asset store once it is had. */
  private loadingPicture = '';
  private pageStore: { url(key: string): string | null } | undefined;
  /** custom (owner 2026-11-24): the same store, for the Item Directory's catalog (loaded when the window first opens). */
  private directoryStore: { url(key: string): string | null; json<T>(key: string): Promise<T> } | undefined;
  /** 2026-11-20: this world's glyph sheets are in (the loading bar's last part). */
  private windowsIn = false;
  /** 2026-11-11: where the mouse is over the world (normalized device coordinates), for its cursor; null off it. */
  private hoverAt: { x: number; y: number } | null = null;
  /**
   * 2026-11-30 (blinkpool): where the mouse last was over the page, in the canvas's normalized device coordinates, kept when
   * it goes over a window (`CWndWorld::GetMousePoint`, `m_ptMouse`, which every mouse message sets, `WndBase.cpp:894`);
   * null before the first mouse move (a finger's touches are not the mouse).
   */
  private mouseAt: { x: number; y: number } | null = null;
  private hoverMoved = false;
  private hoverFrames = 0;
  /** This world's stage was told to download the ring of tiles around the visible ones (the frame after its first). */
  private preloadStarted = false;
  private loadTimer: ReturnType<typeof setTimeout> | undefined;
  /** 2026-11-14: `m_timerChat`, a motion's line said 1 s later. */
  private motionChatTimer: ReturnType<typeof setTimeout> | undefined;
  private lastError = '';
  /** 2026-12-07 (render-fixes): takes the stage's part out of the page's context recovery (`Page3d.recovery`). */
  private recoveryOff: (() => void) | undefined;
  /** The errors of applying a bundle said on the overlay, so that one that comes with every bundle is listed once. */
  private readonly reported = new Set<string>();
  /**
   * The stage's camera has been put behind the player by a frame: until the first frame it is the stage's default one at
   * the origin, and a point projected or picked through it is nowhere the player sees.
   */
  private cameraPlaced = false;
  /** Resolved once the first frame has drawn the world (`ready()`), rejected if the screen ends first. */
  private readonly shown: Promise<void>;
  private resolveShown!: () => void;
  private rejectShown!: (error: Error) => void;

  /**
   * Opens the world screen over `root` for `entry` and starts entering. `onEnd` is called once, when the world is over:
   * with the text to show, or undefined after Leave or Log out. Never throws. `onDrop` takes over instead when the session
   * ends on its own after the world was shown, or at any time when `reconnected` (the world a reconnect enters).
   */
  static open(
    root: HTMLElement, entry: WorldEntry, open: OpenChannel, onEnd: (message: string | undefined) => void, audio: GameAudio | null = null,
    onDrop?: (drop: DroppedWorld) => void, reconnected = false,
  ): WorldScreen {
    return new WorldScreen(root, entry, open, onEnd, audio, onDrop, reconnected);
  }

  private constructor(
    root: HTMLElement,
    private readonly entry: WorldEntry,
    open: OpenChannel,
    private readonly onEnd: (message: string | undefined) => void,
    private readonly audio: GameAudio | null,
    private readonly onDrop: ((drop: DroppedWorld) => void) | undefined,
    reconnected: boolean,
  ) {
    this.endingsAreDrops = reconnected;
    this.votePopUpAsked = reconnected; // custom (owner 2026-11-26)
    // the session takes over the login-server connection first, so that an ending below closes it too
    const view = root.ownerDocument.defaultView;
    this.session = new WorldSession(open, entry, (event) => this.onEvent(event), systemClock,
      view === null ? null : browserSignals(view, root.ownerDocument));
    this.assistOpen = open; // custom (owner 2026-12-02)
    this.shown = new Promise<void>((resolve, reject) => {
      this.resolveShown = resolve;
      this.rejectShown = reject;
    });
    this.shown.catch(() => {}); // only `ready()` callers care
    // Leave is there from the start, so that a loading screen that hangs has a way out; in the world, the task bar's Start
    // menu has Log out instead (`showWorld`)
    this.leaveButton = h('button', { type: 'button', class: 'world-leave' }, 'Leave');
    this.leaveButton.addEventListener('click', () => this.leave());
    // 2026-11-20: V15's loading picture and its bar, in place of the words alone
    const loading = this.openLoading(root.ownerDocument, entry.character.worldId);
    this.element = h('div', { class: 'world' }, loading.element, this.leaveButton);
    this.element.dataset.loading = ''; // 2026-11-11: CUR_DELAY until the world is first drawn (cursors.ts)
    root.append(this.element);
    this.releaseBrowserGestures = blockBrowserGestures(this.element, this.element.ownerDocument.defaultView ?? window);
    // 2026-11-27 (owner: fps drops): the open windows the style sheet asks about, as the world's `data-has-*` attributes
    this.stopWatchingWindows = watchOpenWindows(this.element);
    // from here to every ending, closing, reloading or leaving the page asks the player first; the ending lifts it
    this.stopAsking = askBeforeLeaving(this.element.ownerDocument.defaultView ?? window);
    this.unregister = registerWorld({
      ready: () => this.shown,
      movers: () => [...(this.world?.movers.values() ?? [])].map((m) => ({
        objectId: m.objectId, name: m.name, pos: [...m.act.body.pos], hp: m.hp, motion: m.act.motion, state: m.act.state,
        angle: m.act.body.angle, angleX: m.act.angleX, stateFlag: m.act.stateFlag, rideItemId: m.act.rideItemId,
      })),
      own: () => {
        const own = this.own;
        return own === undefined ? null : { hp: own.hp, level: own.level, actionPoint: own.taskBar?.actionPoint ?? null };
      },
      stats: () => ({ ...this.session.stats, errors: this.page?.overlay.snapshot().errors ?? [] }),
      perf: () => {
        if (this.page === undefined) throw new Error('no world page');
        const { overlay, renderer } = this.page;
        return {
          ...overlay.snapshot(), renderer: rendererCounts(renderer), loadedTiles: this.stage?.loadedTiles() ?? [],
          onScreenAt: this.onScreenAt,
          // 2026-11-28 (graphics-presets): which shader programs exist, for the warm-up's test
          shaders: (renderer.info.programs ?? []).map((program) => program.cacheKey),
        };
      },
      camera: () => toWebPosition(this.backCamera.view?.position ?? [0, 0, 0]),
      pause: () => {
        this.paused = true;
        this.views?.freeze();
      },
      step: (steps) => this.askSteps(steps),
      played: () => {
        const { numbers, effects, swings } = this.playedSoFar;
        return {
          numbers: numbers.map((n) => ({ ...n })), effects: effects.map((e) => ({ ...e })), swings: swings.map((s) => ({ ...s })),
          sounds: [...(this.audio?.played.sounds ?? [])], music: [...(this.audio?.played.music ?? [])],
        };
      },
      screenOf: (objectId) => this.screenOf(objectId),
      drawnHeight: (objectId) => this.views?.drawnHeight(objectId) ?? null, // custom (owner 2026-12-15): Frozen Kebaras
      tags: () => [...(this.world?.movers.values() ?? [])].map((m) => ({
        objectId: m.objectId, text: this.tags?.textOf(m.objectId) ?? null,
        alpha: this.photoHides(m) ? 0 : bodyAlpha(m, this.world?.self()?.added.player?.authorization ?? 0), // (Photo Mode's Players switch, 2026-12-25)
        // 2026-11-10 (guild): the guild line ("name|colour|logo key", '' for none)
        guild: this.tags?.guildOf(m.objectId) ?? null,
      })),
      // 2026-11-10 (Summon Angel): the angels and whether their models are drawn
      angels: () => [...this.angelFollowers.all()].map(([ownerId, angel]) => ({
        ownerId, itemId: angel.itemId, pos: [...angel.pos] as Vec3, drawn: this.angelLayer?.drawn().includes(ownerId) === true,
      })),
      // 2026-11-15 (beauty shop): the players' hair and faces
      looks: () => [...(this.world?.movers.values() ?? [])].flatMap((m) => {
        const player = m.added.player;
        return player === undefined ? [] : [{
          objectId: m.objectId, hairMesh: player.hairMesh, hairColor: player.hairColor, headMesh: player.headMesh,
        }];
      }),
      // 2026-11-17 (shout bubble): the balloons over the heads
      bubbles: () => this.speechBubbles?.list() ?? [],
      wingCapes: () => this.views?.wingCapes() ?? [], // 2026-11-17
      dollGlows: () => this.views?.dollGlows() ?? [], // 2026-12-21
      // 2026-11-18 (ground mount): the mounted players, their wolves drawn or not, and their run
      mounts: () => [...(this.world?.movers.values() ?? [])].flatMap((m) => (mountItemOf(m.buffs) !== null ? [{
        objectId: m.objectId, drawn: this.views?.mounted().includes(m.objectId) === true, speed: m.act.body.speed,
      }] : [])),
      water: () => this.stage?.waterMeshes() ?? [], // 2026-11-19 (water)
      // custom (owner 2026-12-25, Photo Mode)
      photo: () => ({ on: this.photo.on, busy: this.photo.busy, options: { ...this.photo.options }, heading: this.backCamera.heading, rotY: this.backCamera.rotY, zoom: this.backCamera.zoom }),
      // 2026-11-27 (display-options)
      display: () => (this.services === undefined ? null : {
        pixelRatio: this.services.renderer.getPixelRatio(), drawnLimit: this.drawnLimit(), culled: this.views?.culledCount() ?? 0,
        zoom: this.backCamera.zoom, glows: this.weaponGlows.glowing + (this.elementGlows?.glowing ?? 0), setGlows: this.setGlows.glowing,
      }),
      // custom (owner 2026-12-02, char-anim-mail): the animated face and body
      livePortraits: () => ({
        face: { shown: this.faceLive?.shown === true, pictures: this.faceLive?.pictures ?? 0 },
        body: { shown: this.bodyLive?.shown === true, pictures: this.bodyLive?.pictures ?? 0 },
      }),
      // 2026-12-02 (asset-cache): for the load-times test
      mapReady: async () => {
        if (this.stage === undefined) throw new Error('no stage');
        return this.stage.ready();
      },
      models: () => this.views?.progress() ?? { done: 0, total: 0 },
      backgroundAwake: () => this.backgroundAwake?.state ?? null, // custom (owner 2026-12-03, two-accounts-sync)
    });
    void this.start();
  }

  /** Leave (spec §3.2.7), and the Start menu's Log out: both connections close, and the lobby comes back with no message. */
  leave(): void {
    this.end(undefined);
  }

  /**
   * The own character's numbers (`OwnState`), made from the own ADD_OBJ and the character list's equipment as the JOIN
   * enters the world (`enter`); undefined before, or with no own mover in the JOIN. The attack loop reads them, and the
   * world (`WorldState`) applies the messages about the own character to this same object, in bundle order.
   */
  get ownState(): OwnState | undefined {
    return this.own;
  }

  private async start(): Promise<void> {
    try {
      this.session.start().catch((error: unknown) => this.fail(error));
      // 2026-12-12 (lag batch 1): a phone's screen stays on while the world is played; one that locks stops the page and
      // drops the connection. A desktop's only while Auto Play runs.
      if (this.pointerKind() === 'touch') this.holdScreenAwake();
      this.backgroundAwake ??= BackgroundAwake.forPage(this.element.ownerDocument); // custom (owner 2026-12-03)
      if (this.hiddenSpell === undefined) { // 2026-12-07 (mobile-fixes-1207)
        const doc = this.element.ownerDocument;
        this.hiddenSpell = new HiddenSpell(() => performance.now(), doc.visibilityState === 'hidden');
        doc.addEventListener('visibilitychange', this.onHiddenChange);
      }
      this.page = page3d(this.element.ownerDocument);
      // the optional catalogs beside the game data (2026-11-04 loading audit: they waited for it), from the page's index
      const store = await pageAssets();
      this.pageStore = store;
      this.directoryStore = store;
      if (this.loading !== undefined) this.dressLoading(this.loading);
      const optional = Promise.all([
        loadWorldMap(store, (error) => this.reportOnce(`world map: ${messageOf(error)}`, error)),
        loadQuests(store, (error) => this.reportOnce(`quests: ${messageOf(error)}`, error)),
        loadParty(store, (error) => this.reportOnce(`party: ${messageOf(error)}`, error)),
      ]);
      const { services, data } = await sceneAssets(this.page);
      if (this.over) return;
      this.services = services;
      this.data = data;
      // 2026-12-07 (render-fixes): after a lost WebGL context the stage's tiles are downloaded again (the textures: the
      // page's part, sceneAssets); the world is not drawn before (`drawFrame`). The connection is not touched.
      this.recoveryOff = this.page.recovery.add(() => this.stage?.restore());
      [this.worldMapData, this.questCatalog, this.partyCatalog] = await optional;
      // 2026-11-15 (item tooltip gaps): what the item tooltips read beyond the own player: the cool-down left, the guild
      // and player names (a guild cloak, a couple ring), and the tax where the player stands
      setTooltipWorld({
        cooldownLeft: (itemId) => this.itemUse?.cooldownLeft(itemId) ?? 0,
        guildName: (guildId) => this.guildBook.guild(guildId)?.name,
        playerName: (playerId) => this.playerData.get(playerId).name,
        tax: () => {
          const view = this.mapView();
          return tooltipTax(this.taxBook, view.worldId, { x: view.pos[0], z: view.pos[2] }, this.worldMapData?.continents);
        },
        // 2026-11-19 (VIP perks): the own VIP level, for the NPC shop's VIP price
        vipLevel: () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0),
      });
      this.questMarkerIndex = this.questCatalog === null ? null : new QuestMarkerIndex(this.questCatalog);
      if (this.over) return;
      const audio = this.audio;
      if (audio !== null) {
        // a file that fails is said once on the overlay while the world is up (Piece 6 design §4)
        audio.setReport((error) => { if (!this.over) this.reportOnce(error.message, error); });
        this.sounds = new WorldSounds(audio, { play: () => {} }, null);
        // the game never waits for sound: the world goes on while the catalog loads, silent until it is in, and a failed
        // load leaves the page's catalog as it was (the M2 final review)
        void loadAudio(services.store, (error) => this.reportOnce(`audio: ${messageOf(error)}`, error)).then((catalog) => {
          if (this.over || catalog === null) return;
          audio.setCatalog(catalog, services.store);
          // custom (owner 2026-12-14): Christmas Madrigal's own playlist
          const carols = christmasTracks(catalog);
          this.music = new MusicRules(audio.music, catalog,
            () => (isChristmas(this.season, this.worldId) ? carols[isManilaNight(Date.now()) ? 'night' : 'day'] : []));
          if (this.world !== undefined) this.music.enterWorld(this.worldId); // a world entered before the catalog came
          this.sounds = new WorldSounds(audio, this.music, catalog);
        });
      }
      for (const event of this.waiting.splice(0)) this.handle(event);
    } catch (error) {
      this.fail(error);
    }
  }

  private onEvent(event: WorldEvent): void {
    if (this.over) return;
    if (event.type === 'ended') {
      this.autoPlay?.onEvent({ kind: 'disconnect' }); // custom (owner 2026-11-15)
      this.photo.exit(true); // custom (owner 2026-12-25, Photo Mode): the box that follows must show
      if (this.endingsAreDrops && this.onDrop !== undefined) this.drop(event.message);
      else this.end(event.message);
    }
    else if (this.data === undefined) this.waiting.push(event);
    else this.handle(event);
  }

  private handle(event: WorldEvent): void {
    // an ending while the waiting events are handled (the map is not available) ends the ones after it too
    if (this.over) return;
    if (event.type === 'transition') {
      this.autoPlay?.onEvent({ kind: 'worldChange' }); // custom (owner 2026-11-15): before the world (and Auto Play) goes
      this.teleportWindow?.moved(); // owner 2026-11-20: a change of world closes a Teleport window waiting for its move
      this.disposeWorld();
      this.element.replaceChildren(this.openLoading(this.element.ownerDocument, event.worldId).element, this.leaveButton);
      const folder = this.data!.worlds.get(event.worldId);
      if (folder === undefined || this.services!.store.url(`worlds/${folder}/manifest.json`) === null) this.end(NOT_AVAILABLE_TEXT);
    } else if (event.type === 'entered') {
      try {
        this.enter(event.worldId, event.pos, event.messages);
      } catch (error) {
        this.fail(error);
      }
    } else if (event.type === 'messages') {
      try {
        (this.loadClock ?? this.simulationClock)?.settle(); // 2026-12-14: the time passed, before what was sent since
        this.apply(event.messages);
      } catch (error) {
        // the error is the browser's, not the server's: the overlay lists it (spec §4) and the world goes on
        this.reportOnce(`world: ${messageOf(error)}`, error);
      }
    }
  }

  /**
   * The JOIN bundle: the world (spec §3.2.5, a converted one or the session ends), the own character's numbers from its
   * ADD_OBJ (the JOIN's first, `CUser::Open`, `WORLDSERVER/User.cpp:326`) and the character list's equipment
   * (`OwnState`, whose throw ends the entry: the game files may be out of date), made before the bundle is applied so
   * that its messages about the own character (the TASKBAR after the ADD_OBJ, `User.cpp:328`) reach them; then the movers
   * in view, and the map. An inventory that could not be read is named on the overlay (Ruling R1; the session counts it).
   */
  private enter(worldId: number, pos: Vec3, messages: BundleMessage<WorldMessage>[]): void {
    const generation = ++this.stageGeneration;
    this.element.dataset.worldId = String(worldId);
    this.worldId = worldId;
    // 2026-11-15 (housing): the room's camera (CM_MYROOM), and out of a room it is no longer the own (DPClient.cpp:2392-2401)
    this.backCamera.setRoom(worldId === WI_WORLD_MINIROOM);
    if (worldId !== WI_WORLD_MINIROOM) this.housingBook.myRoom = false;
    // OpenField and OnReplace: the music stops, and the world's rules start afresh (WndManager.cpp:2153, DPClient.cpp:2422-2427)
    this.audio?.music.stop();
    this.music?.enterWorld(worldId);
    // 2026-11-15 (B5): the siege's movers anew (no stale USERSTATE), and the count-down kept only into 202
    this.siegeArena.enterWorld(worldId);
    // 2026-11-15 (post-merge): the world's regions read afresh, so a /ctd Duel Zone is gone (CWorldMng::Open, worldmng.cpp:261-298)
    this.duels.enterWorld();
    const services = this.services!;
    const folder = this.data!.worlds.get(worldId);
    if (folder === undefined || services.store.url(`worlds/${folder}/manifest.json`) === null) {
      this.end(NOT_AVAILABLE_TEXT);
      return;
    }
    let added: AddedMover | undefined;
    for (const { value } of messages) {
      if (value.type === 'addMover' && value.mover.player?.self === true) added ??= value.mover;
    }
    // a world change has disposed of the world left, `own` with it: its numbers are `ownLeft` (2026-11-24)
    const previousOwn = this.own ?? this.ownLeft;
    this.ownLeft = undefined;
    if (added !== undefined) {
      this.own = new OwnState(this.data!, added, this.entry.character.equipment,
        (questId) => this.questCatalog?.get(questId)?.repeat === true);
      // 2026-11-05: the server's numbers (awakenings, sets, sockets, the run) stay over a world change, as it sends them
      // only anew; 2026-11-24: kept before the bundle, so that the own mover is made with them (its run, `syncOwnRun`),
      // and the new world's HIGH_RATE_STATS in the bundle, if any, replaces them; 2026-11-29: the task bar too, which no
      // world change sends again (a TASKBAR in the bundle would replace it)
      this.own.keepServerStats(previousOwn);
      // 2026-11-10: the angel's EXP and level (ObjSerializeOpt.cpp:582-583)
      this.angelInfo = { exp: added.player?.own?.angelExp ?? 0n, level: added.player?.own?.angelLevel ?? 0 };
      // 2026-11-14: the cheer points and the ms to the next one (ObjSerializeOpt.cpp:569-570)
      this.cheer = { points: added.player?.own?.cheerPoint ?? 0, readyAt: performance.now() + (added.player?.own?.cheerRest ?? 0) };
    }
    const inventoryError = this.own?.inventoryError ?? null;
    if (inventoryError !== null) this.page?.overlay.error(`own inventory: ${inventoryError}`);
    // the rules stand the movers on the stage's land and objects once their tiles are in (`ground`)
    this.world = new WorldState(this.data!, this.entry.clock, this.ground, this.own);
    this.world.ownGround = this.ownGround; // custom (owner 2026-12-02): the daily dungeon's walls
    const loading = this.world;
    this.loadClock = new LoadClock((steps) => loading.skipSteps(steps));
    // 2026-12-12 (lag batch 1): the movers the frame does not draw are stepped the cheap way (sim/farMovers.ts)
    this.world.stepsOthers = this.stepsInFull;
    this.world.settlesOthers = true;
    this.entered = pos;
    this.apply(messages, true);
    // (2026-11-13: the own buffs come with the new world's own ADD_OBJ, read now, as at a log-in: none is carried over)
    this.loadTimer = setTimeout(() => { if (generation === this.stageGeneration) this.end(TOO_SLOW_TEXT); }, LOAD_LIMIT_MS);
    void this.openStage(folder, services, generation).catch((error: unknown) => {
      if (!this.over && generation === this.stageGeneration) {
        console.warn(`Unable to load map ${folder}:`, error);
        this.end(NOT_AVAILABLE_TEXT);
      }
    });
  }

  /**
   * A bundle's messages, in order, to the movers in view and the own numbers (`WorldState`); `joining` for the JOIN's.
   * SETPOS ends with `InitInterpolation` (`CDPClient::OnSetPos`, `DPClient.cpp:2270`): the mover is drawn where it is
   * put. A REPLACE within the world (another world has ended the session) puts the own mover there as SETPOS does; the
   * frame loop then streams the map there and moves the camera. QUERYGETDESTOBJ is the attack loop's, and so are the
   * focus and the attack when a mover in view dies (`AttackLoop.onMoverDeath`, `OnMoverDeath`) or leaves
   * (`AttackLoop.onRemoved`, `CWorld::Process`, `World.cpp:883-893`): told before the world puts the mover in its dead
   * state or drops it, so that the focus released is as live as Neuz finds it (`IsLive`, the SETTARGET with 1 of a
   * live target only, `World.cpp:310`). The skill use takes its answers after the world (`SkillUse.onMessage`; USESKILL
   * reaches it through the world, `WorldState.onUseSkill`), once the world is on screen.
   */
  private apply(messages: BundleMessage<WorldMessage>[], joining = false): void {
    const world = this.world!;
    for (const { objectId, value } of messages) {
      // custom (owner 2026-12-14): the season, first in each JOIN, before that world's stage is made
      if (value.type === 'environmentSetting') { this.season = value.season; continue; }
      const self = world.self();
      if (!joining) this.autoPlayMessage(objectId, value, self); // custom (owner 2026-11-15)
      if (!joining) this.quickJobAnswer(value); // 2026-11-30
      // Piece 7 M4: the player data and the party first (they ignore what is not theirs); their events to the windows
      this.playerData.apply(value);
      const partyEvents = this.party.apply(value);
      this.playPartyEffects(value, partyEvents);
      this.partyEvents.push(...partyEvents);
      if (this.partyHud !== undefined && this.partyEvents.length > 0) this.partyHud.handle(this.partyEvents.splice(0));
      // 2026-11-10: the friend list; GETFRIENDSTATE at once, the rest to the windows
      for (const event of this.messenger.apply(value, this.entry.character.playerId)) {
        if (event.kind === 'askStates') this.session.sendGetFriendState();
        else this.friendEvents.push(event);
      }
      if (this.friendHud !== undefined && this.friendEvents.length > 0) this.friendHud.handle(this.friendEvents.splice(0));
      // custom (owner 2026-11-30): the Guild Finder's list (hud/guild/guildFinderWindow.ts)
      if (value.type === 'guildFinderList') { this.guildHud?.finder.setList(value.guilds); continue; }
      // custom (owner 2026-12-15, guild-buffs): the guild window's Buffs tab (hud/guild/guildBuffPage.ts)
      if (value.type === 'guildBuffState') { this.guildHud?.window.buffs.setState(value); continue; }
      // 2026-12-14 (chest-open): a chest told to open (OnCommonPlace, COMMONPLACE_ACTION): its lid, once
      if (value.type === 'commonPlace') {
        if (value.kind === 0) {
          this.ctrlModels?.open(objectId);
          // custom (owner 2026-12-16): an iced chest's items fly out of it (the World drops them 1.5 to 3.5 m from it)
          const chest = world.ctrls.get(objectId);
          if (chest !== undefined && icedKindOf(chest.index) !== null) this.chestPops.open(objectId, chest.pos, chest.scale, this.stepsRun / 60);
        }
        continue;
      }
      // 2026-11-10: the guild's messages (guild/guildBook.ts); their events to the windows once they exist
      if (isGuildMessage(value)) {
        const guildEvents = this.guildBook.apply(objectId, value, this.guildContext(world));
        this.guildEvents.push(...guildEvents);
        // 2026-11-15 (post-merge): the own player left the guild: its house's furniture list goes (`GuildHouse->Clear()`,
        // OnSetGuild, DPClient.cpp:12672-12674), as GUILDHOUSE_REMOVE clears it
        if (guildEvents.some((event) => event.kind === 'left')) {
          const remove = { type: 'guildHouseRemove' } as const;
          if (this.guildHouseHud !== undefined) this.guildHouseHud.handle(remove);
          else this.guildHouseBook.apply(remove, Math.floor(Date.now() / 1000));
        }
        if (this.guildHud !== undefined && this.guildEvents.length > 0) this.guildHud.handle(this.guildEvents.splice(0));
        else if (this.guildEvents.some((event) => event.kind === 'tags')) this.recolorTags();
        continue;
      }
      // 2026-11-15: the Guild Siege's messages (guildCombat/guildCombatBook.ts): the state, the winner and the best player
      // (trophies by the names), and a mover's combat state (written on the mover: its ADD_OBJ field, `m_nGuildCombatState`)
      if (value.type === 'guildCombat') {
        const events = this.guildCombatBook.apply(value, performance.now());
        for (const event of events) {
          const player = event.kind === 'userState' ? world.movers.get(event.moverId)?.added.player : undefined;
          if (event.kind === 'userState' && player !== undefined) {
            if (event.state === 0) delete player.guildCombatState; else player.guildCombatState = event.state;
          }
        }
        this.guildCombatHud?.handle(events);
        this.siegeArena.apply(value, performance.now()); // B5: the arena's lines, captions, music and count-down
        if (events.some((event) => event.kind === 'tags')) this.recolorTags();
        continue;
      }
      // 2026-11-11: the Lord system's messages (lord/lordBook.ts); a Lord skill's use goes on to the world for its effects
      if (isLordMessage(value)) {
        const notices = this.lordBook.apply(value);
        this.lordHud?.notify(notices);
        if (value.type !== 'lordSkillUse') continue;
      }
      // 2026-11-11: the own honour counts (OnHonorListAck, DPClient.cpp:17242-17278): a word for each title newly earned
      if (value.type === 'honorList') { this.onHonorList(value.counts); continue; }
      // 2026-11-10: a `/say` line (OnSay, DPClient.cpp:11911-12074)
      if (value.type === 'say') { this.friendHud?.onSay(value); continue; }
      // 2026-11-10: the player trade's snapshots (trade/tradeState.ts), and the asked side's refusals (OnBlock gu 3, 4, 5, 8)
      if (isTradeMessage(value)) { this.tradeHud?.handle(objectId, value); continue; }
      // 2026-11-15 (social): the couple's snapshots (CCoupleHelper::On*), kept until its windows exist
      if (isCoupleMessage(value)) { if (this.social !== undefined) this.social.onCouple(value); else this.socialWaiting.push(value); continue; }
      // 2026-11-15 (social): the duels' snapshots and ADDREGION (duel/duelBook.ts); their windows once they exist
      if (isDuelMessage(value)) {
        const duelEvents = this.duels.apply(value);
        // custom (owner 2026-11-15): a duel asked for or counting down stops Auto Play's farm bot
        if (duelEvents.some((e) => e.kind === 'confirm' || e.kind === 'count')) this.autoPlay?.onEvent({ kind: 'duelStart' });
        this.social?.onDuel(duelEvents, performance.now());
        continue;
      }
      // 2026-11-17 (view-equip-options): View Equipment's answer about a player (OnQueryEquip, DPClient.cpp:15706-15736)
      if (value.type === 'queryEquip') { this.openQueryEquip(objectId, value.parts); continue; }
      // 2026-11-10 (bank-mail): the bank's windows hear its snapshots; the own state (WorldState.toOwn) applies the contents
      if (isBankMessage(value) && objectId === self?.objectId) this.bankHud?.handle(value);
      // 2026-11-15: the guild bank's (guildBank/guildBankHud.ts); no own state: the HUD keeps the bank and moves the bag, the
      // guild book the fund. A member's take comes under its own object id, so none is filtered out
      if (isGuildBankMessage(value)) { this.guildBankHud?.handle(value); continue; }
      // 2026-11-15: personal housing's (housing/housingHud.ts); its list is the screen's book, kept while no HUD is up
      if (isHousingMessage(value)) {
        if (this.housingHud !== undefined) this.housingHud.handle(value);
        else for (const event of this.housingBook.apply(value, Math.floor(Date.now() / 1000))) if (event.kind === 'papering') this.roomPapering(event);
        continue;
      }
      // 2026-11-15: the guild house's (guildHouse/guildHouseHud.ts); its book outlives the HUD
      if (isGuildHouseMessage(value)) {
        if (this.guildHouseHud !== undefined) this.guildHouseHud.handle(value);
        else this.guildHouseBook.apply(value, Math.floor(Date.now() / 1000));
        continue;
      }
      // 2026-11-10 (bank-mail): the post's (no own state: its items and penya come as CREATEITEM and the penya's point)
      if (isPostMessage(value)) {
        if (objectId === self?.objectId) {
          this.postHud?.handle(value);
          this.codeMailTaker?.handle(value, performance.now()); // custom (owner 2026-11-20): code mails into the bag
          this.voteMailTaker?.handle(value, performance.now()); // custom (owner 2026-11-26): vote reward mails too
          this.quizMailTaker?.handle(value, performance.now()); // custom (owner 2026-11-28): and quiz reward mails
          this.dropMailTaker?.handle(value, performance.now()); // custom (owner 2026-12-23): and VIP Drops
          this.inviteMailTaker?.handle(value, performance.now()); // 2026-12-25: and Invite Friends
        }
        continue;
      }
      if (value.type === 'block') this.tradeHud?.onBlock(value);
      // 2026-11-10: a blocked friend's whisper, and another's with /whisperrefuse (OnWhisper, DPClient.cpp:11790-11831, :11899-11903)
      if (value.type === 'whisper' && this.friendHud?.dropWhisper(value) === true) continue;
      if (value.type === 'npcScript') {
        if (objectId === self?.objectId) this.npcScript(value.action);
        continue;
      }
      // 2026-11-05: the premium timers (OnSMMode, OnSMModeAll), and an item's cool-down, before its count changes
      // (OnUpdateItem's UI_COOLTIME, DPClient.cpp:3226-3245)
      if (value.type === 'smMode') { this.smTimers.set(value.smType, value.seconds, performance.now()); continue; }
      // 2026-11-15: the tax rates (OnTaxInfo, DPClient.cpp:17757-17762)
      if (value.type === 'taxInfo') { this.taxBook.apply(value); continue; }
      // 2026-11-05: the summons, a name changed, a sex or a face changed (OnSummon, OnSetPlayerName, OnSexChange, OnChangeFace)
      if (value.type === 'summon') { this.itemWindows?.onSummon(value); continue; }
      if (value.type === 'smeltSafety') { this.upgradeNpc?.safety.onResult(value.result); continue; }
      // 2026-11-10: Create Jewels' and Jewel Setting's answers (OnUltimateWeapon, DPClient.cpp:11577-11643)
      if (value.type === 'ultimate') {
        // custom (owner 2026-12-20): Create Extreme Armor's answer is the safe upgrade window's
        if (value.state === UltimateState.EXARMOR) this.upgradeNpc?.safety.onExResult(value.result);
        this.jewels?.onUltimate(value); this.itemNpc?.onUltimate(value); continue;
      }
      // 2026-11-11: Remove Element upgrading's answer (OnRemoveAttributeResult, DPClient.cpp:6415-6423)
      if (value.type === 'removeAttribute') { this.itemNpc?.removeAttribute.onResult(value.success); continue; }
      // 2026-11-30: the Hero skill level-up's answer (OnLegendSkillUp → CWndHeroSkillUp::ReceiveResult)
      if (value.type === 'legendSkillUpResult') { this.itemNpc?.heroSkillUp.onResult(value.result); continue; }
      // custom (owner 2026-11-19): Bozman's Craft Card's answer (SNAPSHOTTYPE_CRAFT_CARD, the World's patch)
      if (value.type === 'craftCard') { if (objectId === self?.objectId) this.itemNpc?.craftCard.onResult(value); continue; }
      if (value.type === 'craftAccessory') { if (objectId === self?.objectId) this.itemNpc?.craftAccessory.onResult(value); continue; } // custom (owner 2026-12-23)
      // custom (owner 2026-12-03, pet-filter-save): the account's saved Pet Filter, once after log-in
      if (value.type === 'petFilterSaved') { if (self === undefined || objectId === self.objectId) this.onPetFilterSaved(value); continue; }
      // custom (owner 2026-12-01): the daily dungeon's list, ready check, chest and run (the own player's only)
      // custom (owner 2026-12-02): Advance Assist: the pair as the World tells the main
      if (value.type === 'assistState') {
        if (self === undefined || objectId === self.objectId) this.assist().mainMessage(value);
        continue;
      }
      // custom (owner 2026-12-07): Hide and Seek's state, the own player's only (the badge)
      if (value.type === 'hideSeekState') {
        if (self === undefined || objectId === self.objectId) this.hideSeekState = { state: value, receivedAt: performance.now() };
        continue;
      }
      // custom (owner 2026-12-17): Arena 6v6's snapshots, the own player's only
      if (isArena6v6Message(value)) {
        if (self === undefined || objectId === self.objectId) this.onArena6v6(value);
        continue;
      }
      // custom (owner 2026-12-12/13): the Christmas exchange's answer, the own player's only
      if (value.type === 'xmasState') { if (objectId === self?.objectId) this.xmas?.onState(value); continue; }
      // custom (owner 2026-12-19): the Cases window's list and answers, the own player's only
      if (value.type === 'caseList' || value.type === 'caseState') { if (objectId === self?.objectId) this.cases?.onMessage(value); continue; }
      // custom (owner 2026-12-09, "Uses left: 5"): the bag buttons' uses left today, the own account's
      if (value.type === 'vipBagUses') {
        if (self === undefined || objectId === self.objectId) this.vipBagUses.set(value, performance.now());
        continue;
      }
      if (value.type === 'dungeonList' || value.type === 'dungeonReady' || value.type === 'dungeonChest' || value.type === 'dungeonRun'
        || value.type === 'dungeonGoal' || value.type === 'dungeonBoss' // 2026-12-02: and the goal; 12-06: and a boss
        || value.type === 'dungeonLoot' || value.type === 'dungeonGrade' // 2026-12-08: and the chests' loot lines; 12-15: the grade
        || value.type === 'dungeonRank') { // 2026-12-16: and the Rankings tab's boards
        if (self === undefined || objectId === self.objectId) this.onDungeon(value);
        continue;
      }
      // 2026-11-10: the angel's EXP, and "Your Angel has reached full Exp." (OnAngelInfo, DPClient.cpp:11337-11354); the local
      // events, EVE_PK's among them (OnFlyffEvent, OnSetLocalEvent, :6183-6199, :6260-6265)
      if (value.type === 'angel') {
        if (value.info !== undefined && objectId === self?.objectId) {
          this.angelInfo = { exp: value.info.exp, level: value.info.level };
          if (value.info.complete) this.say('TID_GAME_COMPLETE_ANGEL');
        }
        continue;
      }
      if (value.type === 'flyffEvent') { this.localEvents = new Map(value.events.map(({ id, state }) => [id, state])); continue; }
      if (value.type === 'setLocalEvent') { this.localEvents.set(value.id, value.state); continue; }
      // 2026-11-14: the own cheer points (OnSetCheerParam, DPClient.cpp:15671-15687): TID_CHEER_MESSAGE5 when one was given
      if (value.type === 'setCheerParam') {
        this.cheer = { points: value.points, readyAt: performance.now() + value.rest };
        if (value.add) this.say('TID_CHEER_MESSAGE5');
        continue;
      }
      // 2026-11-09 (pets R3): the food mill's answer (OnPetFoodMill, DPClient.cpp:16619-16632)
      if (value.type === 'petMill') { this.petCare?.onMill(value.result, value.count); continue; }
      // 2026-11-09 (pets R4): the pet trade's answer (OnQuePetResurrectionResult, DPClient.cpp:17423-17431)
      if (value.type === 'petResurrectionResult') { this.petTamer?.onTradeResult(value.ok); continue; }
      if (value.type === 'setPlayerName') { this.renamePlayer(value.playerId, value.name); continue; }
      if (value.type === 'sexChange') { this.changeLook(world.movers.get(objectId), { index: value.index }); continue; }
      if (value.type === 'changeFace') {
        this.changeLook([...world.movers.values()].find((m) => m.added.player?.playerId === value.playerId), { face: value.face });
        continue;
      }
      // 2026-11-15: a player's new hair (OnSetHair, DPClient.cpp:14085-14116): the style if 0-9, the colour as SetHairColor
      if (value.type === 'setHair') {
        const player = world.movers.get(objectId)?.added.player;
        if (player !== undefined) {
          this.changeLook(world.movers.get(objectId), {
            hairMesh: setHairMesh(player.hairMesh, value.hair), hairColor: setHairColor(value.r, value.g, value.b),
          });
        }
        continue;
      }
      if (value.type === 'resistSmMode') {
        this.resistElements = { left: value.left, right: value.right, defense: value.defense };
        continue;
      }
      if (value.type === 'smModeAll') {
        for (const mode of value.modes) this.smTimers.set(mode.type, mode.seconds, performance.now());
        continue;
      }
      if (value.type === 'updateItem' && value.itemType === 0 && value.param === 8 && objectId === self?.objectId) {
        this.itemUse?.cooled(value.objectId);
      }
      if (value.type === 'delObj') this.speechBubbles?.remove(objectId);
      if (value.type === 'playMusic') { this.sounds?.serverMusic(value.music); continue; }
      if (value.type === 'playSound') { this.sounds?.serverSound(value.sound); continue; }
      this.messageSounds(objectId, value, self);
      if (value.type === 'shopStock') { this.shopWindow?.receive(objectId, value.tabs); continue; }
      // custom (owner 2026-12-01): the World's Shop Buyback list (hud/shopWindow.ts's Buyback tab)
      if (value.type === 'shopBuyback') { this.shopWindow?.receiveBuyback(value.entries); continue; }
      // 2026-11-10: the personal shop's snapshots and its chat room (OnPVendor*, OnChatting)
      if (VENDOR_MESSAGES.has(value.type)) { this.personalShop?.apply(objectId, value); continue; }
      // custom (owner 2026-12-16, vendor-stall): the stalls (world/stall/)
      if (isStallMessage(value)) { this.stallBook.apply(value); this.stallShop?.apply(value); continue; }
      if (value.type === 'gmChat') {
        // OnGMChat: each line an announcement (TID_ADMIN_ANNOUNCE, DPClient.cpp:6707-6719)
        for (const text of value.texts) this.chatWindow?.append('announcement', '', text);
        continue;
      }
      // 2026-11-09: a whisper that found no one (`nSearch`): "That player is not connected." in its place (OnWhisper,
      // DPClient.cpp:11880-11885)
      if (value.type === 'whisper' && value.search !== 0) {
        const entry = this.data?.texts.get('TID_GAME_NOTLOGIN');
        this.chatWindow?.append('system', '', entry?.text ?? 'That player is not connected.', undefined, entry?.color);
        continue;
      }
      if (value.type === 'chat' || value.type === 'shout' || value.type === 'whisper' || value.type === 'party' || value.type === 'guild' || value.type === 'system' || value.type === 'announcement') {
        // 2026-11-15 (B5): a player the siege hides says nothing, nor shouts (OnChat, OnShout: DPClient.cpp:1460-1465, :11681-11686)
        // 2026-11-17: a shout's block has no object (NULL_ID): the shouter is the one it names (`objid`, DPClient.cpp:11661-11670)
        if (value.type === 'chat' && this.siegeHidden(world.movers.get(objectId))) continue;
        if (value.type === 'shout' && this.siegeHidden(world.movers.get(value.objectId))) continue;
        if (value.type === 'chat') {
          const speaker = world.movers.get(objectId);
          // CUserMng::AddDlgEmoticon sends `!<index>` through AddChat; v15 DLGEMOT_ATTACK is index 0.
          if (speaker?.kind === 'monster' && value.text === '!0') {
            if ((speaker.added.npc?.activeAttack ?? 0) !== 0) {
              const now = performance.now();
              if (this.indicators) this.indicators.attack(objectId, now);
              else this.pendingAttackEmotes.set(objectId, now + 5000);
            }
            continue;
          }
          if (speaker?.kind !== 'player') continue;
          // 2026-11-14 (motion window): a line that starts with / or ! goes over the head only, not in the chat (OnChat's
          // AddMessage, DialogMsg.cpp:812-860): an emoticon's command its face for 5 s, !0 the attack mark, another / line
          // a bubble
          if (value.text.startsWith('/') || value.text.startsWith('!')) {
            if (!showsBubble(speaker)) continue;
            const emoticon = emoticonOfLine(value.text);
            if (emoticon !== null) {
              this.speechBubbles?.remove(objectId);
              this.indicators?.emoticon(objectId, emoticon, performance.now(), (key) => this.services?.store.url(key) ?? null);
            } else if (value.text === '!0') this.indicators?.attack(objectId, performance.now());
            else if (value.text.startsWith('/')) {
              this.indicators?.clearEmoticon(objectId);
              this.speechBubbles?.say(objectId, value.text);
            }
            continue;
          }
          this.indicators?.clearEmoticon(objectId); // a line in its place (AddMessage removes the face)
          this.chatWindow?.append('nearby', world.movers.get(objectId)?.name ?? 'Unknown', value.text);
          // 2026-11-10: no bubble for an invisible game master (PutString, WndManager.cpp:4100-4102)
          // 2026-11-10: and none for a seller (PutString, WndManager.cpp:4097-4098)
          if (speaker && showsBubble(speaker) && this.personalShop?.hasShop(objectId) !== true) this.speechBubbles?.say(objectId, value.text);
        }
        else this.chatWindow?.append(value.type, value.sender, value.text, value.type === 'whisper' ? value.recipient : undefined,
          value.type === 'shout' ? value.color : undefined);
        // 2026-11-17: and a shout's over the shouter in view, with the shout's own picture (OnShout's AddMessage( pMover, ...,
        // CHAT_SHOUT ), DPClient.cpp:11696-11700; DialogMsg.cpp:478-516). AddMessage's "/" and "!" lines as a line said nearby.
        if (value.type === 'shout' && value.text !== '' && world.movers.has(value.objectId)) {
          const shouter = value.objectId, emoticon = emoticonOfLine(value.text);
          if (emoticon !== null) {
            this.speechBubbles?.remove(shouter);
            this.indicators?.emoticon(shouter, emoticon, performance.now(), (key) => this.services?.store.url(key) ?? null);
          } else if (value.text === '!0') this.indicators?.attack(shouter, performance.now());
          else if (!value.text.startsWith('!')) {
            this.indicators?.clearEmoticon(shouter);
            this.speechBubbles?.say(shouter, value.text, 'shout');
          }
        }
        // 2026-11-10: and the guild's, over the speaker in view (OnGuildChat, DPClient.cpp:12870-12875; Neuz's guild skin
        // `texDialogBoxGuild` is not drawn: the bubble is the one of every chat)
        if ((value.type === 'party' || value.type === 'guild') && value.speakerId !== undefined && value.text !== '' && world.movers.has(value.speakerId)) {
          this.speechBubbles?.say(value.speakerId, value.text);
        }
        continue;
      }
      if (value.type === 'chatReturn') {
        // 2026-11-09: as OnReturnSay writes it (DPClient.cpp:12442-12470): "[name] text" for 1, TID_GAME_MSGNOTTRANSELF
        // for 2, else TID_GAME_MSGNOTEXIST with the name; a game line in TID_GAME_MSGNOTEXIST's colour
        const texts = this.data?.texts;
        const color = texts?.get('TID_GAME_MSGNOTEXIST')?.color;
        const line = value.flag === 1 ? `[${world.movers.get(objectId)?.name ?? ''}] ${value.text}`
          : value.flag === 2 ? texts?.get('TID_GAME_MSGNOTTRANSELF')?.text ?? 'You cannot send a PM to yourself, silly.'
          : formatText(texts?.get('TID_GAME_MSGNOTEXIST')?.text ?? '%s does not exist.', [value.text]);
        this.chatWindow?.append('system', '', line, undefined, color);
        continue;
      }
      // 2026-11-10: the game masters' answers. OnText (DPClient.cpp:1582-1604): a green game line, or a box (TEXT_DIAG);
      // OnGetPlayerCount (:12106-12116): TID_ADMIN_WORLDCOUNT in the chat; OnGetPlayerAddr (:12092-12104): "[IP] name :
      // addr" in blue; OnSystem (:12144-12158): TID_ADMIN_ANNOUNCE in the chat and as a caption
      if (value.type === 'serverText') {
        // custom (owner 2026-12-21): the World Boss's data lines (stats, gifts and prizes) are the window's and the chat's own design, never a green line
        if (isBossGoLine(value.text)) { // custom (owner 2026-12-25): a boss is out, or dead or gone: the Teleport window
          this.bossArrival = parseBossArrived(value.text);
          this.bossGo?.follow(this.bossArrival);
          continue;
        }
        if (isBossDataLine(value.text)) {
          const cue = parseBossCue(value.text);
          if (cue !== null) { this.views?.cue(cue); continue; }
          const stats = this.bossStatsFeed.push(value.text);
          if (stats !== null) this.bossStats?.update(stats);
          const gift = parseBossGift(value.text);
          if (gift !== null) {
            const item = this.data?.itemProps.get(gift.itemId)?.name ?? `Item #${gift.itemId}`;
            this.chatWindow?.append('system', '', bossGiftText(gift, item), undefined, BOSS_TIER_COLORS[gift.tier]);
          }
          continue;
        }
        if (value.state === TEXT_DIAG) { if (this.messageBox?.isOpen !== true) this.messageBox?.open(value.text, 'ok', () => {}); }
        else this.chatWindow?.append('system', '', value.text, undefined, 0xff00ff00);
        // custom (2026-12-08): the World's Quick Sell refusals (QuickSellRefused) also in the window's status line
        if (value.text.startsWith('Quick Sell ') && this.shopWindow?.isQuick === true) this.shopWindow.feedback(value.text);
        // custom (owner 2026-12-21): an Auto Play Time Capsule was used: the new count (the web service reads the World's line at once)
        if (value.text.startsWith('Auto Play time +')) void autoPlayLimit.refresh();
        continue;
      }
      if (value.type === 'playerCount' || value.type === 'playerAddr' || value.type === 'systemNotice') {
        const texts = this.data?.texts;
        if (value.type === 'playerAddr') this.chatWindow?.append('system', '', `[IP] ${value.name} : ${value.addr}`, undefined, 0xff0000ff);
        else if (value.type === 'playerCount') {
          const entry = texts?.get('TID_ADMIN_WORLDCOUNT');
          this.chatWindow?.append('system', '', formatText(entry?.text ?? '[World CCU] %d', [value.count]), undefined, entry?.color, CHATSTY.GENERAL);
        } else if (parseClearNotice(value.text) !== null) {
          // custom (owner 2026-12-17): a dungeon clear with the grade S, SS or SSS: a gold line in the chat (the sender is the tone) and the box in the middle
          const notice = parseClearNotice(value.text)!;
          this.chatWindow?.append('highlight', notice.grade, clearNoticeText(notice));
          this.clearBanner?.show(notice);
        } else if (parsePlatinumNotice(value.text) !== null) {
          // custom (owner 2026-12-17): a Platinum chest's reward, a highlighted line in the chat only
          const notice = parsePlatinumNotice(value.text)!;
          this.chatWindow?.append('highlight', 'plt', platinumNoticeText(notice, this.data?.itemProps.get(notice.itemId)?.name ?? `Item #${notice.itemId}`));
        } else if (parseBossNotice(value.text) !== null) {
          // custom (owner 2026-12-21): a Mythical or Legendary World Boss gift or prize: a line in its tier's design and the box in the middle
          const notice = parseBossNotice(value.text)!;
          const item = this.data?.itemProps.get(notice.itemId)?.name ?? `Item #${notice.itemId}`;
          this.chatWindow?.append('highlight', notice.tier, bossNoticeText(notice, item));
          this.clearBanner?.showCase({ ...notice, caseName: 'World Boss' }, item);
        } else if (parseCaseNotice(value.text) !== null) {
          // custom (owner 2026-12-19): a Mythical or Legendary case prize: a line in its tier's design and the box in the middle
          const notice = parseCaseNotice(value.text)!;
          const item = this.data?.itemProps.get(notice.itemId)?.name ?? `Item #${notice.itemId}`;
          this.chatWindow?.append('highlight', notice.tier, caseNoticeText(notice, item));
          this.clearBanner?.showCase(notice, item);
        } else {
          const line = formatText(texts?.get('TID_ADMIN_ANNOUNCE')?.text ?? '%s', [value.text]);
          this.chatWindow?.append('announcement', '', line);
          this.hud?.caption.show(line);
        }
        continue;
      }
      if (value.type === 'definedText' && this.data) {
        const { text, color } = formatDefinedText(this.data.texts, value.textId, value.args);
        if (text) this.chatWindow?.append('system', '', text, undefined, color);
        if (text) this.shopWindow?.feedback(text);
        // 2026-11-30 (attack-speed): no more swings into the same refusal (AttackLoop.swingRefused)
        if (value.textId === TID_GAME_MODIFY_ATTACK_SPEED) this.attackLoop?.swingRefused();
      }
      if (value.type === 'replace') {
        if (self === undefined) continue;
        this.music?.enterWorld(this.worldId); // OnReplace reopens the world: its music starts afresh (DPClient.cpp:2422-2427)
        this.duels.enterWorld(); // 2026-11-15 (post-merge): and its regions (g_WorldMng.Open, :2378): no /ctd Duel Zone
        world.apply(self.objectId, { type: 'setPos', pos: value.pos });
        this.views?.snap(self.objectId);
        this.backCamera.relocate();
        continue;
      }
      if (value.type === 'queryGetDestObj') {
        this.attackLoop?.onQueryGetDestObj(value.fromId);
        continue;
      }
      if (value.type === 'returnScrollAck') {
        // Piece 7 M3: OnReturnScrollACK (DPClient.cpp:677, :15784-15787): the scroll used again, with no box
        const id = this.returnScroll?.answered() ?? null;
        if (id !== null) this.itemUse?.use(id, 'again');
        continue;
      }
      if (world.movers.has(objectId)) {
        if (value.type === 'moverDeath') {
          this.attackLoop?.onMoverDeath(objectId, value.attackerId);
          this.angelFollowers.died(objectId); // 2026-11-10: its angel made again (DPClient.cpp:1980-1987)
          this.tracking.died(objectId, world.self()?.objectId); // 2026-11-15 (social): DPClient.cpp:2069-2074
          if (objectId === world.self()?.objectId) this.social?.ownDied(); // and the duel's question (:1939)
        }
        else if (value.type === 'delObj') { this.attackLoop?.onRemoved(objectId); this.tradeHud?.removed(objectId); }
      }
      // 2026-11-10: a seller's title from ADD_OBJ (DPClient.cpp:1356-1359), and its balloon gone with it
      if (value.type === 'addMover') this.personalShop?.added(value.mover);
      else if (value.type === 'delObj') this.personalShop?.removed(objectId);
      // 2026-11-15 (social): a player's duel fields, and the flag it wears to the own player (OnAddObj, DPClient.cpp:1347-1358),
      // once the world has it
      if (value.type === 'addMover' && value.mover.player !== undefined) {
        const flags = this.duels.added(objectId, value.mover.player.duel, value.mover.player.self);
        if (flags.length > 0) queueMicrotask(() => this.social?.onDuel(flags, performance.now()));
      } else if (value.type === 'delObj') this.duels.removed(objectId);
      // 2026-11-11: the own ADD_OBJ's honour counts make the earned list again, without a word (ObjSerializeOpt.cpp:612-634)
      const honorCounts = value.type === 'addMover' && value.mover.player?.self === true ? value.mover.player.own?.honorCounts : undefined;
      if (honorCounts !== undefined) {
        this.honors()?.load(honorCounts);
        this.refreshHonor();
      }
      world.apply(objectId, value, joining);
      // 2026-11-11: a player's title changed (OnHonorChangeAck): its name tag again
      if (value.type === 'honorChange') this.recolorTags();
      this.skillUse?.onMessage(objectId, value, world.self());
      this.skillWindow?.onMessage(objectId, value, this.own);
      if (value.type === 'setPos' || value.type === 'setPosAngle') {
        this.views?.snap(objectId);
        if (objectId === self?.objectId) {
          this.backCamera.relocate();
          this.teleportWindow?.moved(); // owner 2026-11-20: the Teleport window closes once its teleport starts
        }
      }
      if (value.type === 'setPetName') this.recolorTags(); // pets R1: the pet mover's new name (OnSetPetName)
      if (value.type === 'modifyMode') this.onModifyMode(objectId, value.mode);
      // 2026-12-03 (skill-states): Dark Illusion's CHS_INVISIBILITY on or off (SetDarkCover's SETDESTPARAM, its end's
      // RESETDESTPARAM): the name tag goes or comes back, as for /invisible (IsMode( TRANSPARENT_MODE ), Mover.h:1720-1722)
      if ((value.type === 'setDestParam' || value.type === 'resetDestParam') && value.dst === Dst.CHRSTATE &&
        (value.adj & Chs.INVISIBILITY) !== 0) this.recolorTags();
      // 2026-11-10: a disguise's body (SetIndex): the model made again, and the tag
      if (value.type === 'disguise' || value.type === 'noDisguise') {
        const mover = world.movers.get(objectId);
        if (mover !== undefined) this.views?.refresh(mover);
        this.recolorTags();
      }
    }
    this.checkQuickJob(false); // custom (owner 2026-11-20)
  }

  /**
   * custom (owner 2026-11-20): the Quick Job Change window after the own player's state may have changed. A new job (the
   * World's SET_JOB_SKILL, by the window or an NPC) closes it; a tier newly due pops it up once the world is on screen, as
   * does any due tier at the login (shouldPopUp); a tier no longer due closes it.
   */
  private checkQuickJob(login: boolean): void {
    const own = this.own, window = this.quickJobWindow, data = this.data;
    if (own === undefined || window === undefined || data === undefined) return;
    if (this.quickJobJob !== null && own.job !== this.quickJobJob) window.jobChanged();
    this.quickJobJob = own.job;
    const now = dueTier(own.job, own.level, ownExpPercent(own.exp, own.level, data.exp));
    if (now !== this.quickJobTier) this.quickJobDismissed = false;
    if (now === null && window.isOpen) window.jobChanged();
    const shown = login || this.stageDrawn;
    if (shown && !window.isOpen && shouldPopUp(this.quickJobTier, now, login, this.quickJobDismissed, jobPopupOff(autoPlayStorage() ?? undefined))) {
      window.open();
    }
    if (shown) this.quickJobTier = now;
  }


  /**
   * 2026-11-20 (loading screen): a fresh loading screen for an entry into `worldId` (the first, or a change of world),
   * in place of the last one, with V15's picture for that world (`loadingPictures`) and a bar that reads `loadParts`.
   */
  private openLoading(doc: Document, worldId: number): LoadingScreen {
    this.loading?.dispose();
    const loading = new LoadingScreen(doc, LOADING_TEXT);
    this.loading = loading;
    this.loadingPicture = loadingPictures.take(worldId);
    this.windowsIn = false;
    this.dressLoading(loading);
    loading.start(() => this.loadParts());
    return loading;
  }

  /** The loading screen's picture and gauge, once the page's asset store is had (a picture not converted: none). */
  private dressLoading(loading: LoadingScreen): void {
    const store = this.pageStore;
    if (store === undefined) return;
    loading.setArt({ url: (key) => store.url(key) ?? '', sheets: null });
    loading.setPicture(store.url(themeKey(this.loadingPicture)));
  }

  /** What has come of the entry, for the loading bar (`loadFraction`). */
  private loadParts(): LoadParts {
    return {
      server: serverShare(this.session.loadPhase),
      files: this.data !== undefined,
      map: this.stage?.progress() ?? null,
      models: this.views?.progress() ?? null,
      windows: this.windowsIn,
      drawn: this.stageDrawn,
    };
  }

  /** The next change of world's picture into the browser's cache, quietly, once this world is up. */
  private warmNextPicture(): void {
    const url = this.pageStore?.url(themeKey(loadingPictures.peek(0)));
    if (url) void lowPriorityFetch(url, new AbortController().signal).catch(() => {});
  }

  /** Custom (owner 2026-12-14): the server's season (`SEASON_*`). */
  private season = 0;

  private applySnow(): void {
    this.stage?.setSnowfall(snowflakes(this.gameOptions.weather, isTouchScreen(globalThis)));
  }

  /** Custom (owner 2026-12-30): the wall clock's minute the stage's day and night was last set at (`minuteOf`). */
  private dayNightMinute = -1;

  /**
   * Custom (owner 2026-12-30): the stage's light and sky at the Philippine time of now, for the worlds that have a day
   * and night (dayNight/dayNightRules.ts); the light it opened with for every other world and with the Video page's
   * Day and night off. At a world's opening, at the option's change, and from the frame when the clock's minute changes.
   */
  private applyDayNight(): void {
    const now = Date.now();
    this.dayNightMinute = minuteOf(now);
    const time = dayNightTime(this.gameOptions.dayNight, this.worldId, now);
    this.stage?.setDayNight(time);
    // final review: the hair is unlit, so it is dimmed here as Neuz dims it (`shadeHair`); noon's for the worlds without
    this.worldHairLight = time === null ? hairLight() : hairLight(hourLight(time).sunColor);
    if (this.stage !== undefined) shadeHair(this.stage.scene, this.worldHairLight);
    // the New Year's fireworks start and stop on a minute too, and do not ask the option (dayNight/newYear.ts)
    this.fireworksShare = newYearFireworks(this.worldId, now);
    this.stage?.setFireworks(this.fireworksShare);
    this.fireworksHeard = newYearSound(this.worldId, now);
    // their sounds are asked for when they start, three minutes before the first is heard (no context before the first tap)
    const out = this.fireworksShare > 0 ? this.audio?.output ?? null : null;
    if (out !== null) this.fireworkSounds.prepare(out);
  }

  /**
   * Custom (owner 2026-12-30): how many of the New Year's fireworks go up now (0: none), whether they are heard now
   * (from 11:58 PM), the frame time of the next bang, and their sounds (dayNight/fireworkSounds.ts).
   */
  private fireworksShare = 0;
  private fireworksHeard = false;
  private fireworksBangAt = 0;
  private readonly fireworkSounds = new FireworkSounds({ report: (error) => { if (!this.over) this.reportOnce(error.message, error); } });

  /** Custom (owner 2026-12-30): how bright the world's hair is now (`hairLight`): noon's, or the hour's at night. */
  private worldHairLight = hairLight();

  /**
   * Custom (owner 2026-12-30): the loader of the models that stand in the world (the movers, the stall figures): their
   * hair comes at the hour's light, not noon's until the next minute. The windows' portraits keep `loadMoverModel`.
   */
  private loadWorldModel(services: SceneServices): ReturnType<typeof loadMoverModel> {
    const load = loadMoverModel(services);
    return async (look, report) => {
      const model = await load(look, report);
      shadeHair(model.root, this.worldHairLight);
      return model;
    };
  }

  private async openStage(folder: string, services: SceneServices, generation: number): Promise<void> {
    // 2026-11-15 (post-merge): a room or a guild house in its own indoor light (World3D.cpp:1837-1893), once its world is
    // converted with it; the other indoor worlds keep the noon light for now
    // custom (owner 2026-12-08): Dark Ivillis darker than the temple whose map it shows
    // custom (owner 2026-12-12): EX Floor 1 in the warm light of its own .wld
    const stage = await WorldStage.open(folder, services, RADIUS, {
      indoorLight: this.inHousingWorld || EX_FLOOR_WORLDS.has(this.worldId),
      lightScale: this.worldId === RUN_DUNGEON_WORLD ? RUN_DUNGEON_LIGHT : 1,
      winter: isWinter(this.season, this.worldId), // custom (owner 2026-12-15): Frozen Kebaras
    });
    if (this.over || generation !== this.stageGeneration) {
      stage.dispose();
      return;
    }
    this.stage = stage;
    // 2026-11-27 (display-options): the Video page's Object Range and Resolution, as kept
    stage.setObjectRange(this.gameOptions.objectRange);
    if (isChristmas(this.season, this.worldId)) stage.decorate(CHRISTMAS_DECORATIONS); // custom (owner 2026-12-14): Madrigal only
    this.applySnow();
    this.applyDayNight(); // custom (owner 2026-12-30)
    setRenderScale(services.renderer, fixedResolutionScale(this.gameOptions.resolution));
    this.resetAutoResolution(); // 2026-11-28 (graphics-presets): Resolution Auto starts again at High
    // Piece 7 M5: the world's size for the flight collision's edge (ClipX, ClipZ)
    (this.ground as { extent?: readonly [number, number] }).extent = stage.ground().extent;
    const { size, mapSize, mpu } = stage.manifest;
    this.world!.setItemBounds(size[0] * mapSize * mpu, size[1] * mapSize * mpu);
    const { overlay } = this.page!;
    const data = this.data!;
    // the own character is dressed, and armed, from the character list's item ids (`lookOf`); what the hands hold picks
    // each player's weapon set of its motions in combat, from the item catalog
    const equipment = this.entry.character.equipment;
    this.views = new MoverViews(
      stage.scene, this.loadWorldModel(services), overlay, (mover) => lookOf(mover, data,
        this.own?.inventory ? this.own.equipmentObjectIds.map((id) => this.own!.inventory!.get(id)?.itemId ?? 0) : equipment),
      (key) => loadMotion(services, key), loadHeldItems(services, data), data.itemProps, {
        moverProps: data.movers,
        loadRide: loadRideModel(services), // Piece 7 M5
        sounds: { motion: (at, id) => this.sounds?.motion(at, id), footstep: (at) => this.sounds?.footstep(at) },
        // 2026-11-10: an invisible player: the own body faint, another seen faint by a game master only, and never clicked
        // (MoverRender.cpp:517-531, WndWorld.cpp:6372)
        // 2026-11-15 (B5): and in the siege's arena a player its line-ups hide: not drawn, not clicked (Mover.cpp:3321-3368)
        // custom (owner 2026-12-25, Photo Mode): and the other players while its Players switch is off
        alphaOf: (mover) => (this.siegeHidden(mover) || this.photoHides(mover) ? 0
          : bodyAlpha(mover, this.world?.self()?.added.player?.authorization ?? 0)),
        unpickable: (mover) => isInvisible(mover) || this.siegeHidden(mover),
        // 2026-11-18 (ground mount): a mounted player's wolf, with its rider seated on it
        mountedOf: (mover) => (isGroundMounted(mover) ? mountItemOf(mover.buffs) : null),
        loadMount: (item) => {
          const board = boardMountOf(item);
          return board ? loadBoardMountModel(services, board)() : loadMountModel(services, creatureMountOf(item))();
        },
        wingGlowOf: (mover) => this.wingGlowOfMover(mover), // 2026-11-26 (wing cape cards)
        dollGlowOf: (mover) => this.wingGlowOfMover(mover, isBearDollId), // 2026-12-21: the Bear Dolls' charm
        rebornSkinOf: (mover) => this.world?.rebornLookOf(mover) ?? null, // Pet Rebirth
        worldBossSkinOf: (mover) => worldBossSkinStrength(mover.added.index), // custom (owner 2026-12-21)
      },
    );
    this.world!.onEquipmentChange = (mover) => {
      this.views?.refresh(mover);
      if (mover.isSelf && this.inventoryWindow?.frame.isOpen) void this.makePortrait(true);
      // 2026-11-17 (view-equip-options): the player shown in View Equipment dressed again (OnDraw reads m_aEquipInfo)
      if (mover.objectId === this.queryEquipWindow?.objectId) this.refreshQueryEquip(true);
    };
    // 2026-11-09: the Master and Hero marks' pictures from the store; 2026-11-17: the VIP stars, FlyffWeb's own (ownIcons.ts)
    this.tags = new NameTagLayer(stage.scene, this.element.ownerDocument, (key) => OWN_ICONS.get(key) ?? this.services?.store.url(key) ?? '');
    this.indicators = new WorldIndicatorLayer(stage.scene, this.element.ownerDocument);
    const now = performance.now();
    for (const [id, until] of this.pendingAttackEmotes) if (until > now) this.indicators.attack(id, until - 5000);
    this.pendingAttackEmotes.clear();
    // 2026-11-17: the shout's pictures from the store
    this.speechBubbles = new SpeechBubbleLayer(stage.scene, this.element.ownerDocument, () => performance.now(),
      (key) => this.services?.store.url(key) ?? '');
    this.startEffects(stage, services);
    // custom (owner 2026-12-02): the run's walls' barriers, in this stage's scene
    this.dungeonBarriers = new DungeonBarriers(stage.scene);
    this.syncDungeonWalls();
    this.weaponSmoke = new WeaponSmoke(stage.scene); // 2026-12-18 (weapon fashion, custom)
    this.elementGlows = new ElementGlows(stage.scene); // custom (owner 2026-12-26, element glow revamp)
    // 2026-12-02 (owner: "forsaken tower cant see the exit circle"): the world's effect objects, the dungeon gates' and
    // tower exits' swirl (CObj::Render of a CSfxModel, Obj.cpp:316-325)
    for (const request of worldEffectRequests(stage.manifest.effects ?? [],
      () => this.world?.self()?.act.body.pos ?? null, () => this.gameOptions.objectRange)) this.effects?.play(request);
    this.startHud(services, folder);
    this.syncViews();
    // the objects' collision shapes come with the tiles from here on, and `ready` waits for them
    stage.ground();
    stage.focus(this.ownAt());
    const sheets = this.loadSheets(services, generation).then((loaded) => {
      if (generation === this.stageGeneration) this.windowsIn = true; // 2026-11-20: the loading bar's
      return loaded;
    });
    const loaded = await Promise.all([stage.ready(), this.views.settled(), sheets]);
    if (this.over || generation !== this.stageGeneration) return;
    await this.warmShaders(stage, services.renderer); // 2026-11-28 (graphics-presets)
    if (this.over || generation !== this.stageGeneration) return;
    if (loaded[2]) {
      try {
        await this.indicators.loadArtwork(loaded[2], (key) => services.store.url(key));
      } catch (error) {
        this.reportOnce(`world indicators: ${messageOf(error)}`, error);
      }
    }
    if (this.over || generation !== this.stageGeneration) return;
    clearTimeout(this.loadTimer);
    this.showWorld(loaded[2]);
  }

  /**
   * 2026-11-28 (graphics-presets): the shaders of what the world draws, built while the loading screen is up (three.js'
   * `compileAsync`, in the background where the browser can): the stage as it is (ground, objects, characters in view,
   * water) and one mesh of each effect shader (`EffectRenderer.warmUpScene`), so that the first effect or monster does
   * not stop a frame to build one. Given up after `WARM_UP_MS`; a failure only leaves them to be built when first drawn.
   */
  private async warmShaders(stage: WorldStage, renderer: WebGLRenderer): Promise<void> {
    const warm = this.effectRenderer?.warmUpScene();
    const compile = async (): Promise<void> => {
      if (warm !== undefined) await renderer.compileAsync(warm, stage.camera, stage.scene);
      await renderer.compileAsync(stage.scene, stage.camera);
    };
    try {
      await Promise.race([compile(), new Promise<void>((resolve) => setTimeout(resolve, WARM_UP_MS))]);
    } catch (error) {
      this.reportOnce(`shader warm-up: ${messageOf(error)}`, error);
    }
  }

  /**
   * The effects (spec §3.7): the manager plays them by `XI_*` id on the stage, with the page's texture cache, and says on
   * the overlay what it cannot play. The milestone's effects (`WARM_UP_EFFECTS`) start loading now, files and textures,
   * so that the first hit's spark is not lost to its download.
   */
  private startEffects(stage: WorldStage, services: SceneServices): void {
    const overlay = this.page!.overlay;
    const textures = effectTextureProvider(services.textures);
    // a file that fails after the screen has ended is not this entry's to say: the overlay is the page's
    const report = (message: string): void => {
      if (!this.over) overlay.error(message);
    };
    // 2026-12-02 (asset-cache): the effect models are kept from world to world (the page's store and overlay last as long
    // as the screen), so that a spell's model is not loaded again after a teleport; teardown lets them go
    const models = (this.effectModels ??= effectModelProvider(
      async (key) => (await loadGltf(services.store, services.loaders.gltf, key)).scene, report,
    ));
    const renderer = new EffectRenderer(stage.scene, (key) => textures.get(key), (key) => models.get(key));
    this.effectTextures = textures;
    this.effectRenderer = renderer;
    const effects = new EffectManager(this.data!, (key) => services.store.json<WebEffect>(key), renderer, neuzRandom, report);
    this.effects = effects;
    effects.made = (xi, pos) => this.sounds?.effect(xi, { x: pos[0], y: pos[1], z: pos[2] });
    for (const xi of WARM_UP_EFFECTS) effects.preload(xi, (key) => void textures.get(key));
    this.petParticles.clear();
    this.particleLayer = new ParticleLayer(stage.scene, services.textures); // pets R1
    this.angelFollowers.clear();
    this.angelLayer?.dispose();
    this.angelLayer = new AngelLayer(stage.scene, (name) => loadAngelModel(services, name)); // 2026-11-10: the angels
  }

  /**
   * The on-screen windows (`Hud`), drawn with the UI stage's pictures from the asset store: one the asset index lacks
   * (game files converted before the UI stage) is drawn as nothing, and named once on the overlay (spec §4). The glyph
   * sheets come with the world (`showWorld`).
   */
  private startHud(services: SceneServices, folder: string): void {
    const art: UiArt = {
      url: (key) => {
        // 2026-11-17 (owner): FlyffWeb's own icons, which come with the build and not the converter (ownIcons.ts)
        const own = OWN_ICONS.get(key);
        if (own !== undefined) return own;
        const url = services.store.url(key);
        if (url === null) this.reportOnce(`ui: ${key}`, new Error(`${key} is not in the asset index`));
        return url ?? '';
      },
      sheets: null,
    };
    this.hudArt = art;
    // 2026-11-11: the V15 cursors (cursors.ts) as the world's custom properties; style.css shows them on a computer. A
    // missing picture is left to the browser's own cursor, unreported.
    for (const [name, value] of cursorProperties((key) => services.store.url(key) ?? '')) this.element.style.setProperty(name, value);
    this.element.dataset.cursors = '';
    // 2026-11-14 (owner, compact phone panels): the item windows' slot (WndChgElemItem.bmp), for the cells style.css draws
    // on it (the bank's and the Angel window's on a phone)
    this.element.style.setProperty('--v15-slot', themeUrl(art, 'WndChgElemItem.bmp'));
    this.hud = new Hud(this.element.ownerDocument, art, this.data!);
    this.pointerDrag?.dispose();
    this.pointerDrag = new PointerDrag(this.element.ownerDocument, { root: this.element });
    this.hud.inMatch = () => this.arena6v6?.inMatch === true; // custom (owner 2026-12-23): Arena 6v6
    this.hud.inArena = () => isArena(this.worldId); // 2026-11-10: TID_GAME_DEATH_ARENA (DPClient.cpp:2045-2052)
    // 2026-11-15 (B5): WdGuildWar_Mask over world 202's map (WndField.cpp:9214-9246); nothing when it is not converted
    this.minimap = new Minimap(art, this.stage!.manifest, folder, key => services.store.url(key), this.element.ownerDocument, minimapMaskKey(this.worldId));
    this.hud.element.append(this.minimap.frame.element);
    this.worldMap = new WorldMap(art, this.worldMapData, this.data!, (id) => this.say(id), this.element.ownerDocument);
    this.worldMap.monsterInfo = this.worldMapMonsters;
    this.hud.element.append(this.worldMap.element);
  }

  /**
   * The glyph sheets of the damage numbers and the target corners (`data/uiSheets.json`, `WebUiSheets`), or null when
   * they cannot be had (game files converted before the UI stage, or a failed download): the world goes on without the
   * numbers and the corners, and the overlay says why. Their pictures are downloaded and decoded too, as the effects are
   * warmed up (`startEffects`): a number lasts under a second, and its first one must not be drawn blank while its
   * picture comes. A picture that cannot be had is said once; its layer tries again as it draws. One that fails after the
   * screen has ended (the player left while it came, or the page is going) is not this entry's to say, as an effect's
   * file is not (`startEffects`).
   */
  private async loadSheets(services: SceneServices, generation: number): Promise<WebUiSheets | null> {
    let sheets: WebUiSheets;
    try {
      sheets = await services.store.json<WebUiSheets>(UI_SHEETS_KEY);
    } catch (error) {
      if (!this.over) this.reportOnce(`ui sheets: ${messageOf(error)}`, error);
      return null;
    }
    if (this.over || generation !== this.stageGeneration) return null;
    await Promise.all([sheets.targetCorners, sheets.damageDigits].map(async ({ image }) => {
      const url = services.store.url(image);
      if (url === null) return; // `screenLayers` says so
      const picture = new (this.element.ownerDocument.defaultView ?? window).Image();
      picture.src = url;
      this.sheetPictures.push(picture);
      try {
        await picture.decode();
      } catch (error) {
        if (!this.over) this.reportOnce(`ui sheets: ${image} could not be decoded`, error);
      }
    }));
    return sheets;
  }

  /**
   * The layers over the canvas, under the controls, from the glyph sheets: the target corners, then the damage numbers
   * over them, the order `CWndWorld::OnDraw` draws them in (`RenderSelectObj`, `WndWorld.cpp:1058`, then
   * `g_DamageNumMng.Render()`, :1092). A sheet whose picture the asset index lacks leaves its part out, said once.
   */
  private screenLayers(doc: Document, sheets: WebUiSheets | null): HTMLElement[] {
    if (sheets === null) return [];
    const store = this.services!.store;
    const layerOf = (sheet: WebUiSheet, name: string): SpriteLayer | null => {
      const url = store.url(sheet.image);
      if (url === null) {
        this.reportOnce(`ui sheets: ${sheet.image}`, new Error(`${sheet.image} is not in the asset index`));
        return null;
      }
      const layer = new SpriteLayer(doc, url, sheet.frames, name);
      this.spriteLayers.push(layer);
      return layer;
    };
    const corners = layerOf(sheets.targetCorners, 'world-target-marks');
    if (corners !== null) this.marks = new TargetMarks(corners);
    const digits = layerOf(sheets.damageDigits, 'world-damage-numbers');
    if (digits !== null) this.numbers = new DamageNumbers(sheets.damageDigits.frames, digits);
    return this.spriteLayers.map((layer) => layer.element);
  }

  /**
   * The world is ready to be seen: the map, the layers of numbers and corners over it, the windows with the task bar in
   * place of the loading screen's Leave (its Start menu's Log out leaves), the controls, Escape, and the frame loop.
   */
  private showWorld(sheets: WebUiSheets | null): void {
    const { holder, renderer } = this.page!;
    const doc = this.element.ownerDocument;
    const view = doc.defaultView ?? window;
    // 2026-11-20 (mouse-drag-ui): the windows keep their places for the next time (regInfo.dat; frame.ts, desktop only)
    rememberWindows(doc, (() => { try { return view.localStorage; } catch { return null; } })());
    // custom (owner 2026-12-02): a phone's windows at the kept Window Size
    setPhoneWindowSize(this.gameOptions.windowSize);
    this.hudArt!.sheets = sheets;
    this.element.replaceChildren(holder, ...this.screenLayers(doc, sheets), this.hud!.element);
    // custom (owner 2026-12-25, Photo Mode): its toolbar and flash, the world's own (the HUD's layer hides in Photo Mode)
    this.photoBar?.dispose();
    this.photoBar = new PhotoBar(doc, {
      capture: () => { void this.photo.capture(); },
      view: (to) => this.photo.view(to),
      zoom: (direction) => this.photo.zoom(direction),
      reset: () => this.photo.reset(),
      toggle: (option) => this.photo.toggle(option),
      exit: () => this.photo.exit(),
    }, this.photo.options);
    this.element.append(this.photoBar.element, this.photoBar.flashElement);
    // 2026-11-20: the loading screen stays over it all until the world has been drawn, then fades (LoadingScreen)
    if (this.loading !== undefined && !this.loading.isDisposed) {
      this.element.append(this.loading.element);
      this.loading.cover();
    }
    // Piece 7 M2: the charge gauge, over the canvas and under the windows (CMover::RenderGauge draws it with the world)
    this.chargeGauge = new ChargeGauge(this.hudArt!, doc);
    this.element.insertBefore(this.chargeGauge.element, this.hud!.element);
    // Piece 7 M4: the HP bars over the party's members, drawn with the world as the gauge is (CMover::RenderHP)
    this.partyBars = new PartyHpBars(this.hudArt!, doc);
    this.element.insertBefore(this.partyBars.element, this.hud!.element);
    // Piece 7 M3: an item cast's gauge, there too (CMover::RenderCasting)
    this.castGauge = new CastGauge(this.hudArt!, doc);
    this.element.insertBefore(this.castGauge.element, this.hud!.element);
    // 2026-11-10: the angels' EXP gauges (CMover::RenderAngelStatus)
    this.angelGauges = new AngelGauges(this.hudArt!, doc);
    this.element.insertBefore(this.angelGauges.element, this.hud!.element);
    // Piece 7 M5: the turbo gauge over the own flier (CMover::RenderTurboGauge)
    this.turboGauge = new TurboGauge(this.hudArt!, doc);
    this.element.insertBefore(this.turboGauge.element, this.hud!.element);
    // the item buffs too, and the Scroll of Return's icon goes back (Piece 7 M3)
    // 2026-11-05: it moves, and keeps where it was put for the next world's; the item buffs' and premium timers' texts
    this.buffStatus = new BuffStatus(this.hudArt!, doc, {
      items: this.data!.itemProps, onReturnScroll: () => this.returnScroll?.goBack(), now: () => performance.now(),
      texts: (tid) => this.data?.texts.get(tid)?.text, place: this.buffPlace, onPlace: (at) => { this.buffPlace = at; },
      // 2026-12-02: a double-click on an icon flips it across / down, kept over a reload (g_Option.m_BuffStatusMode)
      vertical: this.gameOptions.buffsVertical,
      onLayout: (vertical) => {
        this.gameOptions.buffsVertical = vertical;
        saveGameOptions(autoPlayStorage(), this.gameOptions);
      },
      // custom (owner 2026-12-28): the button after the icons folds them away (− and +), kept over a reload too
      folded: this.gameOptions.buffsFolded,
      onFold: (folded) => {
        this.gameOptions.buffsFolded = folded;
        saveGameOptions(autoPlayStorage(), this.gameOptions);
      },
      onPartySummon: () => this.itemWindows?.partySummonBuff(),
      // 2026-11-10: the angel's icon: its percent, its blink at 100, and a press on a PK server (WndWorld.cpp:6769-6794)
      angelPercent: (itemId) => (isAngelBuff(this.data?.itemProps.get(itemId)) ? this.ownAngelPercent(itemId) : null),
      onAngelPress: () => { if ((this.localEvents.get(EVE_PK) ?? 0) !== 0) this.session.sendAngelBuff(); },
      // 2026-11-09 (pets R3): the feed pocket's buff double-clicked turns it off (WndWorld.cpp:7280-7283)
      onFeedPocket: () => this.session.sendFeedPocketInactive(),
      // 2026-11-09 (pets R2): BUFF_PET's icon by the own pet's level, and its tooltip (PutPetTooltipInfo)
      pet: () => this.own?.petItem()?.pet ?? null,
      petTooltip: () => {
        const item = this.own?.petItem();
        const prop = item === undefined ? undefined : this.data?.itemProps.get(item.itemId);
        return item === undefined || prop === undefined || this.data === undefined ? null : petBuffTooltip(item, prop, this.data);
      },
      // 2026-11-09 (pets B1): BUFF_EQUIP's tooltip, PutVisPetInfo of the buff pet item of that id (WndWorld.cpp:9392-9401)
      visPetTooltip: (itemId) => {
        const own = this.own, item = own?.visPetItem();
        const pet = item === undefined || item.itemId !== itemId ? undefined : own!.visPetOf(item.objectId);
        return pet === undefined || this.data === undefined ? null
          : visPetInfo(pet, this.data, own!.clock()).map((line) => line.text);
      },
    });
    this.targetBuffs = new TargetBuffs(this.hudArt!, doc);
    this.hud!.element.append(this.buffStatus.element, this.targetBuffs.element);
    this.minimap?.open();
    this.element.addEventListener('contextmenu', this.onContextMenu);
    this.page?.overlay.setCompact(view.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true);
    this.keyboard = new KeyboardInput(view, { arrows: false });
    // Piece 7 M5: in the air Tab is the targets', not the page's focus
    this.keyboard.preventDefault = (code) => code === 'Tab' && this.world?.self()?.act.isFlying() === true;
    this.flightControl = new FlightControl(this.session, this.entry.clock); // Piece 7 M5
    this.walkKey = new WalkKey(view);
    this.autoRun = new AutoRunKeys(view); // 2026-11-11
    // above the task bar (48 px, smaller on a narrow screen) and out of the safe area under it
    this.joystick = new Joystick(this.element, {
      floating: true, onClaim: () => this.tap?.reset(),
      // 2026-11-27 (display-options): a pinch keeps both its fingers, the one on the stick's side too (cameraControls.ts)
      // custom (owner 2026-12-25, Photo Mode): nor any finger in Photo Mode (every finger is the camera's)
      mayClaim: () => this.cameraControls?.pinching !== true && !this.photo.on,
      // custom (owner 2026-12-28): the run lock is the auto-run, with its stops (autoRun.ts); on the ground only
      lock: {
        on: () => this.autoRun?.on === true,
        set: (on) => { if (on) this.autoRun?.lock(); else this.autoRun?.stop(); },
        available: () => this.world?.self()?.act.isFlying() !== true,
      },
    });
    this.focus = new Focus(this.session, (objectId) => this.isLive(objectId));
    // Piece 7 M3: the own item cast; a skill or an attack during it sends its cancel and is refused
    this.itemCast = new ItemCast(() => this.world?.self(), this.session);
    const interruptCast = (): boolean => this.itemCast?.interrupt() ?? false;
    // the skill use and the attack loop share the own mover's one command, the reserved skill and the auto-attack
    const skillUse = new SkillUse(this.session, this.focus, () => this.own, () => performance.now(), this.data!, {
      tick: () => this.entry.clock.tick(), ground: () => this.ground, interruptCast,
      telePoint: (own, range) => this.blinkPoint(own, range), // 2026-11-30 (blinkpool)
    });
    // the catalog's texts (2026-11-30, blinkpool: Blinkpool's "not in the browser yet" line is gone, the skill is in)
    skillUse.onText = (id) => this.say(id);
    // 2026-11-30 (blinkpool): Blinkpool's mark at its point (XI_GEN_MOVEMARK01, MoverMove.cpp:123-124); a press the client
    // refused, for Auto Play (which no server answer would tell); the own Blinkpool's hit, which sends TELESKILL
    skillUse.onTeleMark = (pos) => this.effects?.play({ xi: XI_GEN_MOVEMARK01, pos });
    skillUse.onRefused = (skillIndex) => {
      const slot = this.own?.skills[skillIndex];
      const name = (slot === undefined ? undefined : this.data?.skills.get(slot.skill)?.name) ?? 'A skill';
      this.autoPlay?.onEvent({ kind: 'skillFailed', skillIndex, name });
    };
    this.world!.onBlinkpool = (own) => skillUse.blink(own);
    this.skillUse = skillUse;
    const attackLoop = new AttackLoop(
      this.session, this.focus, this.world!, () => this.own, this.entry.clock, this.data!.movers, skillUse,
      (mover, motion) => this.views!.motionReady(mover, motion), interruptCast,
    );
    skillUse.attack = attackLoop;
    // 2026-11-17 (view-equip-options): the Option window's Automatic Attack, and its Battle Music at each own attack
    attackLoop.autoAttackOption = () => this.gameOptions.autoAttack;
    this.session.onOwnAttack = () => this.playCombatMusic();
    // 2026-11-10: the Arena's rule asks the world the own mover is in (IsArenaTarget, combat/arena.ts)
    attackLoop.worldId = () => this.worldId;
    // 2026-11-15 (social): and a duel's (IsPVPTarget, the own state 1, neither flying; duel/duelBook.ts)
    attackLoop.duel = {
      isTarget: (target) => this.duels.isPvpTarget(target.objectId),
      able: (target) => this.duels.canAttack(target.objectId, this.world?.self()?.act.isFlying() === true, target.act.isFlying()),
    };
    // 2026-11-15 (B5): and the Guild Siege's in 202, from the book (IsGuildCombatTarget, combat/siege.ts)
    attackLoop.siege = () => siegeSideOf(this.worldId, this.world?.self(), this.guildCombatBook);
    // custom (owner 2026-12-22): and Arena 6v6's in 249: the other team of the live match
    attackLoop.arenaEnemy = (target) => this.arena6v6?.isEnemy(target.added.player?.playerId ?? -1) === true;
    // 2026-12-22: and the PK channel's, by its World's word (EVE_PK, combat/pk.ts)
    attackLoop.pkOn = () => (this.localEvents.get(EVE_PK) ?? 0) !== 0;
    this.world!.onUseSkill = (casterId, message, started) => {
      skillUse.onUseSkill(casterId, message, started);
      // 2026-12-02: the own skill's cool-down runs from the server's word (USESKILL, sent only for a skill it began)
      if (casterId === this.world?.self()?.objectId) this.skillCooldowns.started(message.skill, message.level, performance.now());
      // custom (owner 2026-11-15): Auto Play's skill timers start when the server confirms the own skill
      if (started && casterId === this.world?.self()?.objectId) {
        const skillIndex = this.own?.skills.findIndex((slot) => slot.skill === message.skill) ?? -1;
        if (skillIndex >= 0) this.autoPlay?.onEvent({ kind: 'skillOk', skillIndex });
      }
    };
    // 2026-12-02: and from its first hit, as Neuz and the World server count it (SetCoolTime)
    this.world!.onOwnSkillHit = (skill, level) => this.skillCooldowns.hit(skill, level, performance.now());
    this.attackLoop = attackLoop;
    // custom (owner 2026-11-15): Auto Play, with the character's own settings
    this.autoPlay = new AutoPlay(this.autoPlayHooks(), loadSettings(autoPlayStorage(), this.entry.character.playerId));
    this.autoPlay.onError = (error) => this.reportOnce(`auto play: ${messageOf(error)}`, error);
    // custom (owner 2026-11-16): the Pet Filter for the pick-up pet. 2026-12-03 (owner: "pet filter settings not saving per
    // account but per browser", pet-filter-save): the World keeps it per account and sends it after log-in
    // (`onPetFilterSaved`): nothing goes now; the browser's copy is shown until then, and sent only if the account has none
    this.petFilter = loadPetFilter(autoPlayStorage());
    // Piece 7 M2: the own missiles' ids and reports, the missiles of everyone, and what the attack loop says and tests
    const ownShots = new OwnShots(this.session);
    const views = this.views!;
    // Strong Wind's push goes into the target's outside force (m_vDeltaE), which fades as a knock-back's does
    this.missiles = new Missiles(ownShots, (targetId, shake) => { if (shake) views.shake(targetId); }, (id, delta) => {
      const pushed = this.world?.movers.get(id);
      if (pushed !== undefined) pushed.act.deltaE = [...delta];
    });
    this.missileWorld = {
      movers: this.world!.movers,
      boxOf: (id) => {
        const box = views.pickCandidate(id)?.box;
        return box === undefined ? undefined : { ...box, scale: this.world!.movers.get(id)?.added.scale ?? 1 };
      },
      handOf: (id, hand) => views.handAt(id, hand),
      rankOf: (id) => {
        const mover = this.world?.movers.get(id);
        return mover === undefined || mover.added.isPlayer ? 0 : this.data?.movers.get(mover.added.index)?.rank ?? 0;
      },
    };
    this.world!.missiles = this.missiles;
    this.world!.shots = ownShots;
    this.world!.handOf = (id, hand) => views.handAt(id, hand);
    attackLoop.shots = ownShots;
    attackLoop.onText = (id) => this.say(id);
    attackLoop.ground = () => this.ground;
    const session = this.session;
    // Piece 7 M3: the Blinkwings and the Scroll of Return go through Neuz's refusals; the Scroll through its two windows
    const messageBox = new MessageBox(this.hudArt!, doc);
    this.messageBox = messageBox;
    const selectVillage = new SelectVillageWindow(this.hudArt!, doc);
    this.selectVillage = selectVillage;
    const returnScroll = new ReturnScroll(messageBox, selectVillage, session, this.data!.texts);
    this.returnScroll = returnScroll;
    // 2026-11-05: Neuz's item boxes, each its own window (confirmBoxes.ts); a new box replaces the one open (SAFE_DELETE)
    const confirmBoxes = new ConfirmBoxes(this.hudArt!, () => this.hud?.element ?? null,
      () => this.inventoryWindow?.frame.isOpen === true, doc);
    this.confirmBoxes = confirmBoxes;
    this.itemUse = new ItemUse(() => this.own, this.data!.itemProps, session, {
      check: () => this.useCheck(),
      say: (refusal) => this.sayRefusal(refusal),
      returnScroll,
      shopOpen: () => this.shopWindow?.frame.isOpen === true,
      // 2026-11-05: Neuz's item boxes (CWndCommItemDlg, CWndRestateConfirm, CWndFunnyCoinConfirm, CWndConfirmVis)
      confirm: (tid, ok, args = []) => {
        // the catalog keeps Neuz's "\n" as two characters: a line break in the box
        const text = formatText(this.data?.texts.get(tid)?.text ?? '', args).replace(/\\n/g, '\n');
        if (text !== '') confirmBoxes.open(boxOf(tid), text, { ok });
      },
      // 2026-11-05: a map item from the bag toggles the world map, as CWndMap does at V15 (WndMap.cpp:41-53)
      openMap: () => this.openWindow('worldmap'),
      boxOpen: () => this.messageBox?.isOpen === true || confirmBoxes.isOpen,
      now: () => performance.now(),
      upgrade: { begin: (id) => this.upgrade?.begin(id) ?? false },
      window: (id, from) => this.itemWindows?.open(id, from) ?? false,
      // 2026-11-09 (pets R3): the raised pet's items (pets/petCareWindows.ts)
      pet: (id, target) => this.petCare?.use(id, target) ?? false,
      // 2026-11-09 (pets B1): CheckConfirm's boxes of a vis, the vis key and Pet Magic (pets/buffPetWindows.ts)
      visConfirm: (id) => this.buffPet?.checkConfirm(id) ?? false,
    });
    // 2026-11-05: the item windows: the name change, the tickets, the sex and element changes, the transmute, the summons
    this.itemWindows = new ItemWindowFlows({
      own: () => this.own, props: this.data!.itemProps, setItems: new Set(this.data!.itemEtc?.setOf.keys() ?? []),
      // 2026-11-10 (guild): the guild rename scroll (guild/guildHud.ts `openRename`)
      openGuildName: (objectId) => this.guildHud?.openRename(objectId),
      // 2026-11-10 (bank-mail): the Scroll of Private Custody (bank/bankHud.ts `useScroll`)
      openBank: (objectId, itemId) => this.bankHud?.useScroll(objectId, itemId),
      useCoupon: (kind) => this.beautyShop?.useCoupon(kind), // 2026-11-15: the hair and face coupons
      // custom (owner 2026-12-21): the transfer scrolls; custom (owner 2026-12-29): the Combine window closes for them, and
      // they for it (one stone window at a time: each holds bag items the other would ask for)
      openTransfer: (objectId) => {
        this.combine?.close();
        this.transfers?.open(objectId);
      },
      openCombine: (objectId) => {
        this.transfers?.close();
        this.combine?.open(objectId);
      },
      worldId: () => this.worldId, worldName: () => WORLD_NAMES.get(this.worldId) ?? '', partyName: () => this.party.name,
      isLeader: () => this.party.isLeader(this.entry.character.playerId), focusId: () => this.focus?.targetId ?? NULL_ID,
      ownName: () => this.world?.self()?.name ?? this.entry.character.name,
      text: (tid, args = []) => formatText(this.data?.texts.get(tid)?.text ?? '', args).replace(/\\n/g, '\n'),
      box: (text, ok) => { if (text !== '') confirmBoxes.open('commItem', text, { ok }); },
      reserve: (id, on) => this.reserveItem(id, on),
      facePreview: (face) => this.sexChangePreview(face),
      friends: () => [], // the messenger's friends (ADDFRIENDGAMEJOIN) are not read yet: the name is typed
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      say: (tid, args = []) => this.sayRefusal(args.length > 0 ? { kind: 'say', tid, args: args[0]! } : { kind: 'say', tid }),
      arm: (on) => this.armMonsterSummon(on),
      send: (...packet) => this.sendItemWindow(packet),
    });
    // custom (owner 2026-12-08): the own VIP level, for the upgrades' speed and Safe Upgrade's tries (items/upgradeItems.ts)
    const vipLevel = (): number => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0);
    // 2026-11-05: the Upgrade Specialist's Piercing and Safe Upgrade windows (upgradeNpcWindows.ts)
    const upgradeNpcHost: UpgradeNpcHost = {
      own: () => this.own, props: this.data!.itemProps,
      // 2026-11-15 (consistency scan): the slots' item tooltips, the bank's (`slotTooltip`)
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      say: (tid) => this.sayRefusal({ kind: 'say', tid }),
      ask: (tid, ok) => {
        const text = (this.data?.texts.get(tid)?.text ?? '').replace(/\\n/g, '\n');
        if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'okCancel', ok);
      },
      reserve: (id, on) => this.reserveItem(id, on),
      reserved: (id) => this.bagReserved.get(id) ?? 0,
      dieFlag: (on) => { this.bagDieFlag = on; if (this.own) this.inventoryWindow?.update(this.own, true); },
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      effect: (on) => this.upgradeEffect(on),
      sendPiercingSize: (item, moon, protect, greater) => this.session.sendPiercingSize(item, moon, protect, greater),
      sendSmeltSafety: (item, material, scroll, smelting, greater) =>
        this.session.sendSmeltSafety(item, material, scroll, smelting, greater),
      now: () => performance.now(),
      vipLevel,
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      bagOpen: () => this.inventoryWindow?.frame.isOpen === true,
      closeBag: () => this.inventoryWindow?.frame.close(),
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
      // custom (owner 2026-12-20): Create Extreme Armor, the safe upgrade window's 'extreme' mode
      sendExArmor: (armor, ori, gem, scroll) => this.session.sendExArmor(armor, ori, gem, scroll),
      inSet: (itemId) => this.data?.itemEtc?.setOf.has(itemId) === true,
      sayText: (text) => this.hud?.messages.add(text, 0xffffffff),
    };
    this.upgradeNpc = { piercing: new PiercingWindow(upgradeNpcHost), safety: new SmeltSafetyWindow(upgradeNpcHost) };
    // custom (owner 2026-12-08): the Awakening Info window, its table loaded the first time it opens (items/awakenInfo.ts)
    this.awakenInfo = new AwakenInfoWindow({
      texts: () => this.data?.texts,
      load: async () => {
        const store = this.directoryStore;
        if (store === undefined) return null;
        return loadRandomOptions(store, (error) => this.reportOnce(`awakening table: ${messageOf(error)}`, error));
      },
      ui: upgradeNpcHost.ui,
    });
    // custom (owner 2026-11-19): the Awaken window, its slots as Piercing's; its own lines in the colour of V15's refusals
    this.awaken = new AwakenWindow({
      own: upgradeNpcHost.own, tooltip: upgradeNpcHost.tooltip, props: this.data!.itemProps, texts: this.data!.texts,
      // custom (owner 2026-12-08): the price by VIP level (the account letter, as the VIP shop discount's)
      vipLevel: () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0),
      say: upgradeNpcHost.say,
      sayText: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      reserve: upgradeNpcHost.reserve, reserved: upgradeNpcHost.reserved, openBag: upgradeNpcHost.openBag,
      sendAwaken: (item, awake, reversion) => this.session.sendAwaken(item, awake, reversion),
      now: upgradeNpcHost.now, mobile: upgradeNpcHost.mobile, bagOpen: upgradeNpcHost.bagOpen, closeBag: upgradeNpcHost.closeBag,
      info: (part, beside) => this.awakenInfo?.toggle(part, beside),
      ui: upgradeNpcHost.ui,
    });
    // custom (owner 2026-12-21): the Transfer Piercing and Transfer Awakening windows, as the Awaken window's host
    this.transfers = new TransferWindows({
      own: upgradeNpcHost.own, tooltip: upgradeNpcHost.tooltip, props: this.data!.itemProps, texts: this.data!.texts,
      say: upgradeNpcHost.say,
      sayText: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      reserve: upgradeNpcHost.reserve, reserved: upgradeNpcHost.reserved, openBag: upgradeNpcHost.openBag,
      sendTransfer: (scroll, from, to) => this.session.sendTransfer(scroll, from, to),
      now: upgradeNpcHost.now, mobile: upgradeNpcHost.mobile, bagOpen: upgradeNpcHost.bagOpen, closeBag: upgradeNpcHost.closeBag,
      ui: upgradeNpcHost.ui,
    });
    // custom (owner 2026-12-29): the Combine window, as the transfer windows' host
    this.combine = new CombineWindow({
      own: upgradeNpcHost.own, tooltip: upgradeNpcHost.tooltip, props: this.data!.itemProps, texts: this.data!.texts,
      say: upgradeNpcHost.say,
      sayText: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      reserve: upgradeNpcHost.reserve, reserved: upgradeNpcHost.reserved, openBag: upgradeNpcHost.openBag,
      sendCombine: (stone, main, second) => this.session.sendCombine(stone, main, second),
      now: upgradeNpcHost.now, mobile: upgradeNpcHost.mobile, bagOpen: upgradeNpcHost.bagOpen, closeBag: upgradeNpcHost.closeBag,
      ui: upgradeNpcHost.ui,
    });
    // 2026-11-10: Peach's Create Jewels and Jewel Setting (items/jewelWindows.ts)
    this.jewels = new JewelWindows({
      own: () => this.own, props: this.data!.itemProps, ultimate: () => this.data?.ultimate,
      // 2026-11-15 (consistency scan): the slots' item tooltips, the bank's (`slotTooltip`)
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      say: (tid) => this.sayRefusal({ kind: 'say', tid }),
      reserve: (id, on) => this.reserveItem(id, on),
      reserved: (id) => this.bagReserved.get(id) ?? 0,
      sound: (file) => this.sounds?.file(file),
      soundId: (id) => this.sounds?.serverSound(id),
      sendMakeGem: (weapon) => this.session.sendUltimateMakeGem(weapon),
      sendSetGem: (weapon, jewel) => this.session.sendUltimateSetGem(weapon, jewel),
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      bagOpen: () => this.inventoryWindow?.frame.isOpen === true,
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      closeBag: () => this.inventoryWindow?.frame.close(),
      // 2026-11-11: Jewel Setting's turning weapon (render/weaponPortrait.ts)
      loadWeapon: (itemId) => this.weaponModel(itemId),
      renderer: () => this.drawingRenderer(),
      vipLevel,
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // 2026-11-11: the item NPC windows (items/itemNpcWindows.ts)
    this.itemNpc = new ItemNpcWindows({
      own: () => this.own, props: this.data!.itemProps, ultimate: () => this.data?.ultimate,
      // 2026-11-15 (consistency scan): the slots' item tooltips, the bank's (`slotTooltip`)
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      text: (tid) => (this.data?.texts.get(tid)?.text ?? '').replace(/\\n/g, '\n'),
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      say: (tid, color) => {
        const text = this.data?.texts.get(tid)?.text ?? '';
        if (text !== '') this.hud?.messages.add(text, this.data!.texts.get(color ?? tid)?.color ?? 0xffffffff);
      },
      reserve: (id, on) => this.reserveItem(id, on),
      reserved: (id) => this.bagReserved.get(id) ?? 0,
      dieFlag: (on) => { this.bagDieFlag = on; if (this.own) this.inventoryWindow?.update(this.own, true); },
      send: (packet) => this.sendItemNpc(packet),
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      bagOpen: () => this.inventoryWindow?.frame.isOpen === true,
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      closeBag: () => this.inventoryWindow?.frame.close(),
      bagRect: () => {
        const frame = this.inventoryWindow?.frame, layer = this.hud?.element;
        if (frame?.isOpen !== true || layer === undefined) return null;
        const bag = frame.element.getBoundingClientRect(), at = layer.getBoundingClientRect();
        return { x: bag.left - at.left, y: bag.top - at.top, width: bag.width };
      },
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    }, {
      cards: () => this.data?.itemEtc?.piercing ?? new Map(),
      // MMI_REPAIR's refusals (WndWorld.cpp:5388-5440): the bank, a trade, a shop, Summon Angel, a vendor
      repairBusy: () => this.bankHud?.isOpen === true ? 'TID_GAME_REPAIR_TAKEBANK'
        : this.tradeHud?.windowOpen === true ? 'TID_GAME_REPAIR_TAKETRADE'
          : this.shopWindow?.frame.isOpen === true ? 'TID_GAME_REPAIR_TAKESHOP'
            // 2026-11-15: the beauty windows (:5415-5430)
            : this.beautyShop?.face.isOpen === true ? 'TID_GAME_FACESHOPUSING'
            : this.beautyShop?.hair.isOpen === true ? 'TID_GAME_REPAIR_TAKEBEAUTY'
            : this.summonAngel?.isOpen === true ? 'TID_GAME_SUMMONANGELUSING'
              : this.personalShop?.blocksWorld === true ? 'TID_GAME_REPAIR_TRADEING' : null,
      // custom (owner 2026-11-19): Bozman's Craft Card: the own letter (its VIP tries), its own chat lines, its Yes/No box
      // and its "Repeat how many times?" box (the bank's number box: typed on a desktop, the pad on a phone)
      craft: {
        authorization: () => this.world?.self()?.added.player?.authorization ?? 0,
        sayText: (text) => this.hud?.messages.add(text, 0xffffffff),
        confirm: (text, yes) => this.messageBox?.open(text, 'okCancel', yes),
        askTries: (max, chosen) => {
          const layer = this.hud?.element;
          if (layer === undefined) return;
          this.craftTries ??= new AmountBox(this.hudArt!, doc);
          const box = this.craftTries;
          if (box.isOpen) return;
          if (box.element.parentElement !== layer) layer.append(box.element);
          box.onOk = (tries) => chosen(tries);
          box.onClose = () => {};
          box.open('Craft Card', 'Repeat how many times?', 'Times:', max, 2, max);
        },
      },
    });
    // custom (owner 2026-12-12/13): Santa's Christmas Exchange (xmas/xmasWindow.ts)
    this.xmas = new XmasWindow({
      own: () => this.own, props: this.data!.itemProps, ...(this.data!.pets !== undefined ? { pets: this.data!.pets } : {}),
      send: (packet) => this.session.sendXmas(packet),
      say: (text) => this.hud?.messages.add(text, 0xffffffff),
      confirm: (text, yes) => this.messageBox?.open(text, 'okCancel', yes),
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      card: (item, anchor) => this.showItemCard(item, anchor, []),
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      now: () => performance.now(),
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // custom (owner 2026-12-23): the GM Panel (gm/gmPanelWindow.ts): its lines go as typed chat, which the World checks
    const gmApi = new VipApi((...args) => globalThis.fetch(...args), newRequestId);
    const gmSession = new GameSession(gmApi, () => this.entry.account);
    this.gmPanel = new GmPanelWindow({
      data: () => this.data,
      authorization: () => this.world?.self()?.added.player?.authorization ?? 0,
      mode: () => this.world?.self()?.added.player?.mode ?? 0,
      bag: () => {
        const own = this.own;
        if (own === undefined || own.inventory === null) return [];
        const worn = new Set(own.equipmentObjectIds);
        const place = new Map(own.inventorySlots.map((id, slot) => [id, slot]));
        return [...own.inventory.values()].filter(({ objectId }) => !worn.has(objectId))
          .sort((a, b) => (place.get(a.objectId) ?? 0) - (place.get(b.objectId) ?? 0));
      },
      target: () => {
        const id = this.focus?.targetId ?? null;
        const mover = id === null ? undefined : this.world?.movers.get(id);
        if (mover === undefined) return null;
        const isPlayer = mover.kind === 'player';
        return { objectId: mover.objectId, name: mover.name, isPlayer, isMonster: !isPlayer && isMonsterAi(this.data?.movers.get(mover.added.index)?.ai) };
      },
      send: (line) => { try { this.session.sendChat('nearby', line, ''); } catch { /* a character the game's code page lacks */ } },
      confirm: (text, ok) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'okCancel', ok); },
      // the VIP Drops tab: the website's own answers, on the game account's session; the GM's own drops are looked at after a send
      drops: {
        newRequestId,
        run: async (op) => {
          const answer = await gmSession.call(() => gmApi.dropsGm(this.entry.character.playerId, op));
          if (answer.ok && op.op === 'send') void this.vipDrops?.flow.check();
          return answer;
        },
      },
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // custom (owner 2026-12-19): the Cases window (cases/casesWindow.ts)
    this.cases = new CasesWindow({
      own: () => this.own, props: this.data!.itemProps,
      send: (packet) => this.session.sendCase(packet),
      say: (text, tone) => {
        // custom (owner 2026-12-19): a Mythical or Legendary prize: the message in its tier's colour, and kept in the chat
        if (tone === undefined) { this.hud?.messages.add(text, 0xffffffff); return; }
        this.hud?.messages.add(text, tone === 'legendary' ? 0xffffc83d : 0xfff08cff, tone);
        this.chatWindow?.append('highlight', tone, text);
      },
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      card: (item, anchor) => this.showItemCard(item, anchor, []),
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      now: () => performance.now(),
      rnd: Math.random,
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // 2026-11-10: the Priest of Confession's Summon Angel (angel/summonAngelWindow.ts)
    this.summonAngel = new SummonAngelWindow({
      own: () => this.own, props: this.data!.itemProps,
      // 2026-11-15 (consistency scan): the slots' item tooltips, the bank's (`slotTooltip`)
      tooltip: (item, anchor, within) => this.showBankTooltip(item, anchor, within),
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      questText: () => this.data?.ultimate?.descriptions.summonAngel,
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      reserve: (id, on) => this.reserveItem(id, on),
      reserved: (id) => this.bagReserved.get(id) ?? 0,
      dieFlag: (on) => { this.bagDieFlag = on; if (this.own) this.inventoryWindow?.update(this.own, true); },
      sendCreateAngel: (text) => this.session.sendCreateAngel(text),
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      closeBag: () => this.inventoryWindow?.frame.close(),
      bagOpen: () => this.inventoryWindow?.frame.isOpen === true,
      bagRect: () => {
        const frame = this.inventoryWindow?.frame, layer = this.hud?.element;
        if (frame?.isOpen !== true || layer === undefined) return null;
        const bag = frame.element.getBoundingClientRect(), at = layer.getBoundingClientRect();
        return { x: bag.left - at.left, y: bag.top - at.top, width: bag.width };
      },
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // 2026-11-15: the beauty shop's hair and face windows (beauty/beautyWindows.ts)
    this.beautyShop = new BeautyShop({
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      player: () => {
        const player = this.world?.self()?.added.player;
        if (player === undefined) return null;
        return {
          playerId: player.playerId, hairMesh: player.hairMesh, headMesh: player.headMesh,
          hairColor: drawnHair(player.sex, player.hairMesh, player.hairColor),
        };
      },
      disguised: () => this.useCheck().disguised === true,
      say: (tid) => this.say(tid),
      sendSetHair: (hair, r, g, b, coupon) => this.session.sendSetHair(hair, r, g, b, coupon),
      sendChangeFace: (playerId, face, cost, coupon) => this.session.sendChangeFace(playerId, face, cost, coupon),
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      bagRect: () => {
        const frame = this.inventoryWindow?.frame, layer = this.hud?.element;
        if (frame?.isOpen !== true || layer === undefined) return null;
        const bag = frame.element.getBoundingClientRect(), at = layer.getBoundingClientRect();
        return { x: bag.left - at.left, y: bag.top - at.top, width: bag.width };
      },
      mobile: () => doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      pictures: {
        look: (change, held) => this.beautyLookOf(change, held),
        male: () => this.world?.self()?.added.player?.sex === 0,
        load: (look, held) => this.beautyModel(look, held),
        renderer: () => this.drawingRenderer(),
        report: (error) => this.reportOnce(`beauty shop: ${messageOf(error)}`, error),
      },
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // 2026-11-05: the upgrade cursor: Sunstone, Moonstone, the cards, the random and awakening scrolls, the Ultimate gem
    this.upgrade = new UpgradeCursor({
      own: () => this.own, props: this.data!.itemProps, now: () => performance.now(),
      hasItemBuff: (itemId) => {
        const self = this.world?.self();
        return self?.buffs.list(this.world!.nowMs()).some((b) => b.buffType === 0 && b.id === itemId) === true;
      },
      // the smelt safety box is not modal: a press on another bag item opens a new one in its place (WndItemCtrl.cpp:851-920)
      boxOpen: () => this.messageBox?.isOpen === true || (confirmBoxes.isOpen && confirmBoxes.openKind !== 'smeltSafety'),
      say: (tid) => this.sayRefusal({ kind: 'say', tid }),
      // CWndSmeltSafetyConfirm and CWndRandomScrollConfirm: any close of the smelt box ends the mode (its OnDestroy)
      confirm: (tid, args, ok, cancel) => {
        const text = formatText(this.data?.texts.get(tid)?.text ?? '', args).replace(/\\n/g, '\n');
        if (text !== '') confirmBoxes.open(boxOf(tid), text, { ok, closed: cancel });
        else cancel();
      },
      sayText: (text) => this.hud?.messages.add(text, 0xffffffff),
      effect: (on) => this.upgradeEffect(on),
      jewelSettingWeapon: () => (this.jewels?.setting.isOpen === true ? this.jewels.setting.state.weapon : null),
      vipLevel,
      send: ({ packet, first, second }) => this.session.sendUpgrade(packet, first, second),
    });
    const itemActions = new ItemActions(() => this.own, () => this.world!.self()!.act.body.pos,
      () => this.world!.groundItems, this.data!.itemProps, session, (pos) => {
        attackLoop.stop('move');
        const own = this.world?.self();
        if (own) this.ownMover?.walkTo(own, pos, false);
      });
    this.itemActions = itemActions;
    const dropModels = new GroundModels(this.stage!.scene, this.data!, loadDropModel(this.services!),
      () => this.ground, message => this.page!.overlay.error(message),
      (pos, mobile) => this.effects?.play(dropShine(pos, mobile))); // XI_GEN_ITEM_SHINE01, CItem::Render (2026-12-01: smaller, fainter)
    this.dropModels = dropModels;
    dropModels.pops = this.chestPops; // custom (owner 2026-12-16)
    this.ctrlModels = new CtrlModels(this.stage!.scene, this.data!, loadDropModel(this.services!),
      (message) => this.page!.overlay.error(message), (x, z) => this.ground.terrainHeight(x, z)); // custom (owner 2026-12-15): Frozen Kebaras
    // 2026-11-15 (post-merge): and their collision meshes, for the movers in the housing worlds (furniture/ctrlCollision.ts)
    this.ctrlCollision ??= new CtrlCollision(this.data!, this.services!.store, (message) => this.page!.overlay.error(message));
    // 2026-11-15 (guild house): the guild furniture's controls loop their animation (DPClient.cpp:1302-1315)
    const guildCtrls = new Set([...this.data!.itemProps.values()]
      .filter((p) => p.kind2 === GuildHouseKind.IK2_GUILDHOUSE_FURNITURE && p.linkKind !== undefined).map((p) => p.linkKind!));
    this.ctrlModels.looping = (index) => guildCtrls.has(index);
    this.groundItems = new GroundItems(this.data!, this.hudArt!, (id) => itemActions.pick(id, performance.now()), doc, dropModels);
    this.nearbyItems = new NearbyItems(this.data!, this.hudArt!, (id) => itemActions.pick(id, performance.now()), doc,
      () => itemActions.pickNearby(performance.now()));
    this.element.append(this.groundItems.element);
    const taskBar = new TaskBar(this.hudArt!, {
      open: (window) => this.openWindow(window),
      logOut: () => this.logOut(),
      // a skill shortcut is the skill use's (`ObjectExecutor`'s SHORTCUT_SKILL); the slots' items are used in Piece 5
      useSlot: (_bar, _slot, shortcut) => this.useShortcut(shortcut, skillUse),
      useAppletSlot: (_slot, shortcut) => this.useShortcut(shortcut, skillUse),
      useActionSlot: () => skillUse.useActionSlot(),
      sendAddItemTaskBar: (bar, slot, shortcut) => session.sendAddItemTaskBar(bar, slot, shortcut),
      sendRemoveItemTaskBar: (bar, slot) => session.sendRemoveItemTaskBar(bar, slot),
      sendAddAppletTaskBar: (slot, shortcut) => session.sendAddAppletTaskBar(slot, shortcut),
      sendRemoveAppletTaskBar: (slot) => session.sendRemoveAppletTaskBar(slot),
      sendSkillTaskBar: (queue) => session.sendSkillTaskBar(queue),
      queueRunning: () => skillUse.execute !== 0,
      say: (text, color) => this.hud?.messages.add(text, color),
      // custom (owner 2026-12-07): Advance Assist 2: an Assist entry on the bar runs its quick button
      runApplet: (id) => { const quick = assistQuickOf(id); if (quick !== null) this.assist().quick(quick); },
    }, doc);
    this.taskBar = taskBar;
    taskBar.menu.setShown(AppId.GM_PANEL, false); // custom (owner 2026-12-23): until the own letter is known
    // custom (owner 2026-11-30): F1-F9 or 1-9 use its slots, as the Option window's Controls page keeps it
    taskBar.setSlotKeys(this.gameOptions.slotKeys);
    // custom (owner 2026-12-01): the Nearby items list shown or hidden, and a phone's on the left or the right, as kept
    this.applyNearbyItems();
    // custom (owner 2026-11-30): a phone's chat and task bar fold away to the left behind one tab, the choice kept on the
    // device; folding lets go of the chat's line and closes the Start menu (both hidden then)
    this.barFold = new PhoneBarFold({
      storage: (() => { try { return view.localStorage; } catch { return null; } })(),
      onChange: (folded) => {
        if (!folded) return;
        if (this.chatWindow instanceof NeuzChat) this.chatWindow.close();
        taskBar.menu.close();
      },
      doc,
    });
    // T, the status window's key, waits while the bar carries a shortcut, as the bar's own hotkeys do
    this.hud!.carrying = () => taskBar.carrying;
    // the Start menu opens where the joystick stands, which is over the windows' layer: it hides while the menu is open
    this.taskBar.onMenuChange = (open) => this.element.classList.toggle('world-menu-open', open);
    // held with a wand or a bow it charges, and its let-go shoots (Piece 7 M2, plan Decisions 4)
    this.attackButton = new AttackButton((time) => {
      // Piece 7 M5: in the air the button is held to attack (ControlFlying's m_bLButtonDown)
      if (this.world?.self()?.act.isFlying() === true) this.flightAttack = true;
      else {
        // custom (owner 2026-11-20): nothing selected, outside town: the nearest monster, tapped as a finger would
        // (the press's other effects too: Auto Play's "you took control", the auto-run's end), then attacked
        const nearest = this.nearestForButton(true);
        if (nearest !== null) {
          this.autoPlay?.onEvent({ kind: 'manualControl' });
          this.autoRun?.stop();
          attackLoop.tap(nearest, time);
        }
        attackLoop.attackButtonDown(time);
      }
    }, doc, {
      onRelease: (time) => {
        if (this.flightAttack) this.flightAttack = false;
        else attackLoop.attackButtonUp(time);
      },
    });
    this.jumpButton = new AttackButton(() => { this.jumpRequested = true; }, doc, { label: 'Jump', className: 'hud-jump' });
    // custom (owner 2026-12-28): the stick no longer walks on a part push; this button is the phone's walk key (X)
    this.gaitButton = new AttackButton(() => this.walkKey?.press(), doc, { label: 'Walk / Run', className: 'hud-gait' });
    // 2026-11-13 (owner): a fixed Action Slot button at Jump's top right: the action slot's run, as the bar's action button
    // and C; with nothing in it, the Action Slot window to set it up. Its picture is the bar's action button's, the S
    this.actionSlotButton = new AttackButton(() => {
      if (taskBar.actionSlotCount > 0) skillUse.useActionSlot();
      else if (!taskBar.actionSlotWindow.isOpen) taskBar.actionSlotWindow.toggle();
    }, doc, { label: 'Action Slot', className: 'hud-action-trigger' });
    this.actionSlotButton.element.style.setProperty('--action-icon', themeUrl(this.hudArt!, 'icon_ActionSkill.dds'));
    // Piece 7 M5: the phone's flight buttons; 2026-11-28: Climb and Dive (held), Turbo and Land, the stick's push flying
    this.flightButtons = new FlightButtons(doc, {
      climb: (held) => { this.flightClimb = held; },
      dive: (held) => { this.flightDive = held; },
      turbo: () => { this.flightTurbo = true; },
      land: () => this.landRide(),
    });
    // 2026-11-10 (owner): the phone's shortcuts show the Start menu's icons of the important windows (MOBILE_SHORTCUTS);
    // Stats, the diagnostics panel, is no Neuz window and keeps its text; 2026-11-12: only while the overlay is shown (a
    // build made for the players hides it unless the address has ?stats, debugOverlay.ts). 2026-11-20 (owner): the desktop
    // shows the same icons, each with the task bar's applet tooltip ("[Hotkey H]": TID_GAME_TOOLTIP_HOTKEY)
    const overlayShown = this.page!.overlay.shown;
    const mobileTools = new MobileTools(this.hudArt!, [
      ...ALL_SHORTCUTS.map(({ label, applet, window, rank }) => ({ id: window, label, applet, rank, run: () => this.openWindow(window) })),
      ...(overlayShown
        ? [{ label: 'Stats', applet: null, run: () => { statsButton!.ariaExpanded = String(this.page!.overlay.togglePanel()); } }]
        : []),
    ], doc, this.data!.texts.get('TID_GAME_TOOLTIP_HOTKEY')?.text);
    this.mobileTools = mobileTools;
    // custom (owner 2026-11-27, "can we do a full screen button?"): the full screen button, in a third row under the
    // shortcuts' first (hud/fullscreenButton.ts); a PC holds Esc in full screen, a phone asks for the landscape lock; an
    // iPhone's press tells, in the message box, how to add the game to the Home Screen
    this.fullscreenButton?.dispose();
    this.fullscreenButton = new FullscreenButton(this.hudArt!, doc, {
      touch: () => this.pointerKind() === 'touch',
      homeScreenHint: (text) => this.messageBox?.open(text, 'ok', () => {}),
    });
    mobileTools.element.append(this.fullscreenButton.element);
    // custom (owner 2026-12-25, Photo Mode): its button, beside the full screen button
    this.photoButton?.dispose();
    this.photoButton = new PhotoButton(this.hudArt!, doc, () => { this.photo.enter(); });
    mobileTools.element.append(this.photoButton.element);
    this.applyShortcuts(); // custom (owner 2026-12-14): the player's own choice of icons and order
    // 2026-11-20 (owner, "allow opening a window while walking on mobile"): a second finger's tap on a button, a tab, a
    // window's close button... while the first walks clicks it (the phone's browser makes no click of it)
    this.stopSecondFingerTaps?.();
    this.stopSecondFingerTaps = watchSecondFingerTaps(doc);
    const statsButton = overlayShown ? mobileTools.buttons.at(-1)! : null;
    if (statsButton !== null) statsButton.ariaExpanded = 'false';
    const logOutBox = new LogOutBox(this.hudArt!, this.data!.texts, () => this.leave(), doc);
    this.logOutBox = logOutBox;
    const characterWindow = new CharacterWindow(
      this.hudArt!, this.data!.texts, (counts) => this.session.sendModifyStatus(counts), doc,
    );
    this.characterWindow = characterWindow;
    // custom (owner 2026-12-21): the Badges button and its window (hud/badgeWindow.ts)
    this.badgeWindow = new BadgeWindow({
      feed: this.badgeFeed, weekly: () => this.weeklyFeed.current(Date.now()),
      playerId: () => this.entry.character.playerId, guildId: () => this.world?.self()?.added.player?.guildId ?? 0, now: () => Date.now(),
      command: (text) => { try { this.session.sendChat('nearby', text, ''); } catch { /* a character the game's code page lacks */ } },
      onOthersChange: () => this.recolorTags(), mobile: () => this.characterWindow?.frame.element.classList.contains('hud-character-landscape') === true,
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    characterWindow.addBadgesButton(() => this.badgeWindow?.toggle());
    // 2026-11-11: the Fame/Master page's OK (CWndHonor::OnChildNotify, WndField.cpp:4159-4165)
    characterWindow.onHonorChange = (honor) => this.session.sendHonorTitleChange(honor);
    const reviveWindow = new ReviveWindow(this.hudArt!, this.data!.texts, () => this.session.sendRevivalToLodestar(), doc);
    this.reviveWindow = reviveWindow;
    reviveWindow.onStand = () => this.itemUse!.revive();
    // 2026-11-15: a fighter of the siege goes to Lodestar at once, with no window (OnMoverDeath, DPClient.cpp:2043-2045)
    reviveWindow.instantRevive = () => this.guildCombatBook.combatStateOf(this.world?.self()?.objectId ?? NULL_ID) === MoverGcState.FIGHTING;
    reviveWindow.matchRespawns = () => this.arena6v6?.inMatch === true; // custom (owner 2026-12-22): Arena 6v6
    // 2026-12-02 (resurrection-confirm): an Assist's Resurrection asks; Yes is RESURRECTION_OK, No RESURRECTION_CANCEL
    const resurrectionConfirm = new ResurrectionConfirm(this.hudArt!, (yes) => {
      if (yes) this.session.sendResurrectionOk();
      else this.session.sendResurrectionCancel();
    }, doc);
    this.resurrectionConfirm = resurrectionConfirm;
    const inventoryWindow = new InventoryWindow(this.hudArt!, this.data!, {
      // 2026-11-05: a double-click (or Use) while the Upgrade Specialist's window is open puts the item in it (WndField.cpp:2262-2272)
      use: (id, shift) => {
        // 2026-11-10: no use while trading (CWndInventory::OnChildNotify, WndField.cpp:2541-2547)
        if (this.tradeLimit()) return;
        if (this.summonAngelUse(id)) return; // 2026-11-10: the Summon Angel window open
        if (this.beautyRefusesItem(id)) return; // 2026-11-15: a hat or cap with a beauty window open
        // 2026-11-09 (pets R4): with a Pet Tamer window open its clicks took the item; the double-click does no more (the
        // egg exchange's bag path returns at once, WndField.cpp:2237-2259)
        if (this.petTamer?.picking === true) return;
        if (this.takeIntoUpgradeWindow(id, shift === true)) return;
        // 2026-11-09 (pets R3): no use while the food mill is open (CWndInventory::OnChildNotify, WndField.cpp:2589-2592)
        if (this.petCare?.millOpen === true) this.sayRefusal({ kind: 'say', tid: 'TID_SBEVE_NOTUSEITEM' });
        else this.itemUse!.use(id, 'bag');
      },
      equip: (id, shift, place) => {
        if (!this.tradeLimit() && !this.summonAngelUse(id) && !this.beautyRefusesItem(id) &&
          !this.takeIntoUpgradeWindow(id, shift === true)) itemActions.equip(id, place);
      },
      land: (id) => { this.itemUse!.land(id); }, // Piece 7 M5: the worn ride's equipment cell
      // 2026-11-05: the upgrade cursor's target, its wait and its cancel
      upgrade: {
        // the upgrade cursor's target, or the element change's or transmute's item (2026-11-05)
        // 2026-11-09 (pets R3): and the food mill's item; (pets R4) and the Pet Tamer's egg exchange's, awakening cancel's
        // and pet trade's
        active: () => (this.upgrade?.active ?? false) || (this.itemWindows?.picking ?? false) || (this.petCare?.picking ?? false)
          || (this.petTamer?.picking ?? false),
        waitingTarget: () => this.upgrade?.waitingTarget ?? null,
        pick: (id) => (this.itemWindows?.picking === true ? this.itemWindows.pick(id)
          : this.petCare?.picking === true ? this.petCare.pick(id)
            : this.petTamer?.picking === true ? this.petTamer.pick(id) : this.upgrade?.pick(id) ?? false),
        cancel: () => { this.upgrade?.cancel(); this.itemWindows?.cancelPick(); },
      },
      // 2026-11-05: the items a window holds (SetExtra) and the ticket in use, faded; the hammer in the upgrade mode only
      // 2026-11-10: and the items in the trade (`SetExtra`, CVTInfo::TradeSetItem)
      held: (id) => this.bagHeld(id) || (this.tradeHud?.extraOf(id) ?? 0) > 0,
      // 2026-11-09 (pets R3): and the food mill (CWndInventory::OnDestroy, WndField.cpp:1092-1096)
      // 2026-11-10: and Create Jewels (CWndInventory::OnDestroy, WndField.cpp:1036-1045)
      // 2026-11-10 (bank-mail): and the bank (CWndInventory::OnDestroy, WndField.cpp:1103-1105); and Summon Angel (:1022-1026)
      closed: () => {
        this.upgradeNpc?.piercing.dismiss(); this.upgradeNpc?.safety.dismiss(); this.petCare?.bagClosed(); this.jewels?.bagClosed();
        this.bankHud?.bagClosed(); this.summonAngel?.bagClosed();
        this.awaken?.dismiss(); // custom (owner 2026-11-19): the Awaken window goes with the bag, as Piercing
        this.transfers?.dismiss(); // custom (owner 2026-12-21): and the transfer windows
        this.combine?.dismiss(); // custom (owner 2026-12-29): and the Combine window
        this.itemNpc?.bagClosed(); // 2026-11-11: and the item NPC windows it closes (:1015-1075)
        taskBar.dropItemPick(); // 2026-11-12: an item the phone's Task bar button picked goes with the bag
      },
      // 2026-11-10: a stack in the trade shows the count less the traded (`m_nItemNum - GetExtra()`, WndItemCtrl.cpp:705-708)
      reservedCount: (id) => (this.bagDieFlag ? this.bagReserved.get(id) ?? 0 : 0) + this.tradeExtraShown(id),
      // 2026-11-09 (pets R2): and the summoned raised pet's item (`g_pPlayer->GetPetId()`, WndItemCtrl.cpp:472-487); custom
      // (owner 2026-12-19): and the active looter pet's (`visPetSlot`)
      inUse: (id) => bagInUse(id, this.own, this.ticketInUse, this.mountSlot),
      hammer: () => this.upgrade?.active === true,
      // 2026-11-09 (pets R2): the own buffs, for the feed pocket's tooltip (PutPetFeedPocket)
      hasBuff: (buffType, id) => this.world?.self()?.buffs.list(this.world.nowMs())
        .some((buff) => buff.buffType === buffType && buff.id === id) === true,
      // custom (owner 2026-11-19, VIP perks): the bag's VIP buttons; no sort while trading. 2026-12-08 (owner, "Always show
      // sort and penya convert to non vip but add limits"): for everyone, the VIP level setting the uses a day the World allows
      vip: {
        level: () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0),
        sort: () => { if (!this.tradeLimit()) this.session.sendVipSortInventory(); },
        perin: () => { if (!this.tradeLimit()) this.session.sendVipPerinConvert(); },
        // custom (owner 2026-12-09, "instead of saying "5 uses a day" just saying "Uses left: 5""): the World's count
        usesLeft: (button) => button === 'perin' ? this.perinUsesLeft()
          : this.vipBagUses.left(button, vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0), performance.now()),
      },
      // custom (owner 2026-12-17): the Fashion check by the fashion slots
      fashion: { shown: (part) => fashionShown(part), set: (part, on) => this.setFashion(part, on) },
      drop: (id, count) => {
        if (this.dialog?.frame.isOpen === true) return; // no drop while the dialogue is open (DPClient.cpp:9378-9382)
        // 2026-11-10 (bank-mail): nor while the bank is open (WndWorld.cpp:7776-7797)
        if (this.bankHud?.isOpen === true) { this.say('TID_GAME_TRADELIMITITEM'); return; }
        // 2026-11-15: nor while the Guild Safebox or Contribute Guild is (WndWorld.cpp:7782-7784)
        if (this.guildBankHud?.busy === true) { this.say('TID_GAME_TRADELIMITITEM'); return; }
        // 2026-11-10: nor while the Summon Angel window is (CWndWorld::OnDropIcon, WndWorld.cpp:7786-7795)
        if (this.summonAngel?.isOpen === true) { this.say('TID_GAME_TRADELIMITITEM'); return; }
        this.sounds?.drop();
        if (itemActions.drop(id, count)) this.lastDropAt = performance.now();
      },
      // 2026-11-20 (mouse-drag-ui): asked before the V15 drop boxes open (CWndWorld::OnDropIcon, WndWorld.cpp:7776-7808)
      dropLimit: () => (this.shopWindow?.frame.isOpen === true || this.bankHud?.isOpen === true || this.guildBankHud?.busy === true
        || this.summonAngel?.isOpen === true || this.tradeHud?.windowOpen === true || this.beautyShop?.face.isOpen === true
        || this.beautyShop?.hair.isOpen === true ? 'TID_GAME_TRADELIMITITEM'
        : this.itemNpc?.repair.isOpen === true ? 'TID_GAME_REPAIR_NOTDROP' : null),
      say: (tid) => this.say(tid),
      // 2026-11-24 (vip-bag-slots): a line of this client's own (the locked bag places have no game text)
      notice: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKSPACE')?.color ?? 0xffffffff),
      // 2026-11-10: no move inside the bag while trading (CWndInventory::OnDropIcon, WndField.cpp:2862-2876)
      move: (source, dest) => { if (!this.tradeLimit()) itemActions.move(source, dest); },
      shortcut: (id, slot) => taskBar.setInventoryShortcut(id, slot),
      // 2026-11-12: the phone's Task bar button: the next item slot tapped takes the item (ADDITEMTASKBAR, as the drag)
      pickShortcut: (id, within) => taskBar.pickItem(id, within),
      // custom (owner 2026-12-18, Lock Item): the bag's Lock / Unlock; a locked item is not sold at a shop (the World refuses too)
      lock: (id, on) => this.session.sendItemLock(id, on),
    }, doc);
    this.inventoryWindow = inventoryWindow;
    // 2026-11-09 (pets R2): the raised pet's status window (CWndPetStatus) and its portrait
    this.petWindows = new PetWindows(this.hudArt!, this.data!, {
      own: () => this.own,
      statusFrame: () => this.hud?.status.frame ?? null,
      sendPetRelease: () => this.session.sendPetRelease(),
      petMover: () => {
        const self = this.world?.self();
        return self === undefined ? undefined : this.world?.movers.get(petMoverId(self.objectId));
      },
      loadPortrait: (mover) => this.petPortraitModel(mover),
      renderer: () => this.drawingRenderer(),
      // 2026-11-09 (pets R3): the pet made again after the tamer's miracle: its window spins to the new steps
      miracle: () => this.petCare?.miracleResult(),
    }, doc, (error) => this.reportOnce(`pet portrait: ${messageOf(error)}`, error));
    // 2026-11-09 (pets R3): the raised pet's care: the food, the food mill, the tamer's scrolls, the life and naming scrolls
    const petWindows = this.petWindows;
    this.petCare = new PetCareWindows({
      own: () => this.own, props: this.data!.itemProps,
      text: (tid, args = []) => formatText(this.data?.texts.get(tid)?.text ?? '', args).replace(/\\n/g, '\n'),
      say: (tid, args = []) => {
        const entry = this.data?.texts.get(tid);
        if (entry !== undefined && entry.text !== '') this.hud?.messages.add(formatText(entry.text, args), entry.color);
      },
      box: (text, ok) => { if (text !== '') confirmBoxes.open('commItem', text, { ok }); },
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      shopOpen: () => this.shopWindow?.frame.isOpen === true,
      use: (id, from, target) => void this.itemUse?.use(id, from, target),
      send: (...packet) => this.sendPetCare(packet),
      reserve: (id, on) => this.reserveItem(id, on),
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      statusOpen: () => petWindows.status.isOpen,
      lock: (on, level, slot) => petWindows.status.lockShowLevel(on, level, slot),
      sound: () => this.sounds?.infOpen(),
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // 2026-11-09 (pets R4): the Pet Tamer's egg exchange, pick-up pet awakening cancel and pet trade
    this.petTamer = new PetTamerWindows({
      own: () => this.own, props: this.data!.itemProps,
      text: (tid) => (this.data?.texts.get(tid)?.text ?? '').replace(/\\n/g, '\n'),
      say: (tid, color) => {
        const entry = this.data?.texts.get(tid);
        if (entry !== undefined && entry.text !== '') this.hud?.messages.add(entry.text, color ?? entry.color);
      },
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      send: (...packet) => this.sendPetTamer(packet),
      reserve: (id, on) => this.reserveItem(id, on),
      held: (id) => (this.bagReserved.get(id) ?? 0) > 0,
      // IsUsing: the summoned raised pet's item and the ticket in use (an egg is neither a feed pocket nor a ticket)
      inUse: (id) => id === this.ticketInUse || id === this.own?.petSlot,
      openBag: () => { if (this.inventoryWindow?.frame.isOpen !== true) this.openWindow('inventory'); },
      tooltipData: this.data!,
      tooltipContext: (item) => ownTooltipContext(this.own, item, 'other'),
      ui: { art: this.hudArt!, doc, layer: () => this.hud?.element ?? null },
    });
    // 2026-11-09 (pets B1): the buff pet's window (CWndBuffPetStatus) and its boxes (CWndConfirmVis)
    this.buffPet = new BuffPetWindows({
      own: () => this.own, props: this.data!.itemProps, texts: this.data!.texts,
      statusFrame: () => this.hud?.status.frame ?? null,
      worldRight: () => this.hud?.element.clientWidth || null,
      mover: (id) => this.world?.movers.get(id),
      moverName: (index) => this.data?.movers.get(index)?.name ?? null,
      modelScale: (index) => this.data?.movers.get(index)?.modelScale ?? 1,
      loadPortrait: (mover) => this.petPortraitModel(mover),
      renderer: () => this.drawingRenderer(),
      // the catalog keeps Neuz's "\n" as two characters: a line break in the box
      confirm: (text, ok, parent) => this.confirmBoxes?.open('confirmVis', text.replace(/\\n/g, '\n'), { ok }, parent ?? undefined),
      // SendEquipPacket's SendDoUseItem( MAKELONG( ITYPE_ITEM, id ), g_pPlayer->GetId() ) (WndPetSys.cpp:2949-2952), and
      // MMI_BUFFPET_RELEASE's (WndWorld.cpp:5915-5922): the player named, not the focus (pets review)
      use: (id) => void this.itemUse?.use(id, 'confirmed', this.own?.objectId),
      sendRemoveVis: (slot) => this.session.sendRemoveVis(slot),
      sendSwapVis: (slot1, slot2) => this.session.sendSwapVis(slot1, slot2),
      tooltipData: this.data!,
      tooltipContext: (item) => ownTooltipContext(this.own, item, 'other'),
      ui: { art: this.hudArt!, doc },
    }, (error) => this.reportOnce(`buff pet portrait: ${messageOf(error)}`, error));
    // Neuz's chat window (2026-11-09, docs/superpowers/specs/2026-11-09-chat-desktop-research.md); 2026-11-12 (owner): the
    // phone's too, docked on its task bar each frame (NeuzChat.dock), in place of the phone's own chat (chatWindow.ts)
    const phone = view.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
    this.chatWindow ??= new NeuzChat({
      send: (text) => this.session.sendChat('nearby', text, ''),
      // 2026-11-11: the chat takes the keys only; a walk to a clicked point, the auto-run and a flight go on (letGoOfKeys)
      onFocus: () => { this.letGoOfKeys(); if (phone) this.joystick?.reset(); },
      ownName: () => this.world?.self()?.name ?? this.entry.character.name, art: this.hudArt!, doc,
      text: (id) => this.data?.texts.get(id),
      carry: (text, event) => this.taskBar?.carryChat(text, event),
      // the mouse on the chat's free parts goes to the world under it too, as Neuz hands it on (neuzChat.ts); not a finger
      // on the phone's docked chat, which would walk the player
      forward: phone ? undefined : (event) => this.page?.renderer.domElement.dispatchEvent(new PointerEvent(event.type, event)),
      // Lock, the filters and the chat's place kept for the next time (regInfo.dat, neuz.ini; chatSettings.ts)
      storage: (() => { try { return view.localStorage; } catch { return null; } })(),
    });
    // 2026-11-09: ParsingChat's rules for both chats (chatSend.ts): the texts of their red lines, the word filter of
    // data/chat.json, and the anti-spam's warnings started again on entering the world (WndManager.cpp:2149-2150)
    if (this.chatWindow instanceof ChatWindow) this.chatWindow.setTexts((id) => this.data?.texts.get(id));
    this.chatWindow.setFilter(this.data?.chat?.filter ?? null);
    if (this.chatWindow instanceof NeuzChat) this.chatWindow.setHelp(this.data?.chat?.help);
    this.chatWindow.restart();
    // the client commands Neuz runs itself (TCM_CLIENT), and the TCM_BOTH ones whose client half decides what is sent
    // (2026-11-10, gmCommands.ts): their lines go to the System window (PutString), their line to the server as chat
    this.chatWindow.onClientCommand = (command, args, line) => {
      // 2026-11-10 (friends-say): /wa /wr /ma /mr /ca /cr (FuncTextCmd.cpp:3776-3823)
      if (this.friendHud?.clientCommand(command) === true) return;
      // 2026-11-17 (view-equip-options): /ta /tr /ga /gr, the Option window's Trading and Party Invites (:3764-3811)
      const option = gameOptionCommand(command);
      if (option !== null) {
        this.gameOptions[option.option] = option.on;
        saveGameOptions(autoPlayStorage(), this.gameOptions);
        this.say(option.tid);
        return;
      }
      const world = this.world, data = this.data;
      if (world === undefined || data === undefined) return;
      const targetId = this.focus?.targetId ?? null;
      const focused = targetId === null ? undefined : world.movers.get(targetId);
      const chosen = this.skillWindow?.chosenSkill ?? null;
      const skill = chosen === null ? undefined : data.skills.get(chosen);
      const result = runClientHalf(command, args, line, {
        focus: focused === undefined ? null : { isPlayer: focused.kind === 'player', name: focused.name },
        chosenSkill: chosen === null ? null : { skill: chosen, name: skill?.name ?? '', expertMax: skill?.maxLevel ?? 0 },
        foodMillOpen: this.petCare?.millOpen === true, jobs: data.jobs, pos: world.self()?.act.body.pos ?? [0, 0, 0],
        resistItemSlot: this.itemNpc?.resistItem.isOpen === true ? this.itemNpc.resistItem.slot : undefined,
        now: new Date(), text: (id) => data.texts.get(id),
      });
      for (const printed of result.lines) this.chatWindow?.append('system', '', printed.text, undefined, printed.color);
      if (result.send !== undefined) this.session.sendChat('nearby', result.send, '');
      if (result.openFoodMill === true) this.petCare?.tamerMill(); // a new CWndPetFoodMill with no feed maker (:390-402)
      if (result.openResistItem === true) this.itemNpc?.resistItem.open(); // 2026-11-11: CWndUpgradeBase (FuncTextCmd.cpp:1614-1620)
      if (result.clearPetName === true) this.session.sendClearPetName();
    };
    this.shopWindow = new ShopWindow(this.hudArt!, this.data!, () => this.own, (id) => this.canTalk(id), {
      open: (id) => session.sendOpenShop(id), close: () => session.sendCloseShop(),
      // the trade sound of a buy confirmed and of a sale (WndShop.cpp:655, :232-235)
      buy: (tab, id, count, itemId) => { this.sounds?.shop(); session.sendBuyItem(tab, id, count, itemId); },
      // 2026-11-15: the Red Chip merchant's buy (SendBuyChipItem, WndShop.cpp:649-655, the same sound)
      buyChip: (tab, id, count, itemId) => { this.sounds?.shop(); session.sendBuyChipItem(tab, id, count, itemId); },
      // custom (2026-11-29, bulk sell): a bulk sale's stacks after the first are quiet (one trade sound for the sale)
      sell: (id, count, quiet) => { if (this.lockedItemRefused(id)) return; if (quiet !== true) this.sounds?.shop(); session.sendSellItem(id, count); },
      // custom (owner 2026-12-01): Shop Buyback: the list asked when a shop opens; a buy-back, with the trade sound
      buybackList: () => session.sendShopBuybackList(),
      buyback: (key) => { this.sounds?.shop(); session.sendShopBuyback(key); },
      // custom (owner 2026-12-08): Quick Sell's sale and buy-back, with the same sounds, no vendor NPC
      quickSell: (id, count, quiet) => { if (this.lockedItemRefused(id)) return; if (quiet !== true) this.sounds?.shop(); session.sendQuickSell(id, count); },
      quickBuyback: (key) => { this.sounds?.shop(); session.sendQuickBuyback(key); },
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      confirm: (text, ok) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'okCancel', ok); },
      // 2026-11-20 (mouse-drag-ui): the drags' boxes: a line, and the bag items a window holds
      say: (tid) => this.say(tid),
      held: (id) => this.bagHeld(id) || (this.tradeHud?.extraOf(id) ?? 0) > 0,
    }, doc);
    this.shopWindow.onOpen = () => {
      this.hud!.element.classList.add('shop-active');
      inventoryWindow.shopSelect = id => this.shopWindow!.selectSell(id);
      // custom (owner 2026-11-29): the bag's Select and its ticks, for the shop's bulk sale
      const shop = this.shopWindow!;
      inventoryWindow.bulkSell = {
        on: () => shop.bulkPicking, busy: () => shop.bulkSelling, switch: () => shop.toggleBulk(),
        ticked: (id) => shop.isTicked(id), tick: (id) => shop.tick(id),
      };
      if (this.own) {
        if (!inventoryWindow.frame.isOpen) inventoryWindow.toggle(this.own);
        inventoryWindow.update(this.own, true); void this.makePortrait(true);
      }
    };
    this.shopWindow.onClosed = () => {
      this.hud?.element.classList.remove('shop-active'); inventoryWindow.shopSelect = undefined; inventoryWindow.bulkSell = undefined;
      if (this.own) inventoryWindow.update(this.own, true);
    };
    this.shopWindow.onPickChange = () => inventoryWindow.drawTicks();
    inventoryWindow.onShopClose = () => this.shopWindow?.frame.close();
    // 2026-11-10: the personal shop (docs/superpowers/specs/2026-11-10-personal-shop-research.md)
    this.personalShop = this.makePersonalShop(inventoryWindow, messageBox, doc);
    this.stallLayer?.dispose();
    this.stallLayer = this.makeStallLayer(doc); // custom (owner 2026-12-16, vendor-stall)
    this.stallShop = this.makeStallShop(messageBox, doc);
    this.teleporter = new TeleporterWindow(this.hudArt!, id => this.canTalk(id), (key, index) => session.sendTeleporter(key, index), doc);
    // 2026-11-10: the Forsaken Tower's window, its entrance box the shared message box (MB_OKCANCEL)
    this.heavenTower = new HeavenTowerWindow({
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      say: (tid) => this.say(tid),
      confirm: (text, ok) => messageBox.open(text, 'okCancel', ok),
      send: (floor) => session.sendHeavenTowerTeleport(floor),
      assistPaired: () => this.advanceAssist?.pair?.state === 2, // custom (owner 2026-12-12): EX Floor 1
    }, this.hudArt!, doc);
    // 2026-11-11: the Lord system (lord/lordHud.ts): the Lord Manager's windows, the Lord Skill window, the event icons
    this.lordHud = new LordHud({
      text: (tid) => this.data?.texts.get(tid),
      ownPlayerId: () => this.entry.character.playerId,
      ownName: () => this.entry.character.name,
      player: (playerId) => { const p = this.playerData.get(playerId); return p.name === '' ? undefined : p; },
      jobName: (job) => this.data?.jobs[job]?.title ?? '',
      focusName: () => {
        const id = this.focus?.targetId ?? null;
        const mover = id === null ? undefined : this.world?.movers.get(id);
        return mover === undefined ? null : mover.added.isPlayer ? mover.name : '';
      },
      say: (text, color) => this.hud?.messages.add(text, color),
      caption: (text) => this.hud?.caption.show(text),
      box: (text, ok) => messageBox.open(text, ok === undefined ? 'ok' : 'okCancel', ok ?? (() => {})),
      send: (bytes) => session.sendLord(bytes),
      ownGold: () => this.own?.gold ?? 0,
      carryLordSkill: (skill, event) => taskBar.carryLordSkill(skill, event),
      placeLordSkill: (skill) => taskBar.placeLordSkill(skill),
      removeLordShortcuts: () => taskBar.removeKind(ShortcutKind.LORDSKILL),
    }, this.hudArt!, doc, this.lordBook);
    // 2026-11-14: the Motion window (O): its motions and emoticons used as ObjectExecutor uses them, carried to the bar
    this.motionWindow = new MotionWindow(this.hudArt!, {
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      useMotion: (id) => this.useMotion(id),
      useEmoticon: (index) => this.useEmoticon(index),
      carry: (carried, event) => taskBar.carryMotion(carried, event),
      pick: (carried, within) => taskBar.pickMotion(carried, within),
      picked: () => taskBar.pickedMotion,
      tip: (carried) => (carried.from === 'motions' ? motionTip(carried.motion, this.cheerView(), (tid) => this.data?.texts.get(tid)?.text ?? '', false)
        : emoticonTip(carried.emoticon)),
    }, doc);
    // 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): the Item Time window
    // (CWndCommItem), J, its applet and the Start menu's Duration line; its rows each frame while it is open (`frame`)
    this.itemTimeWindow = new ItemTimeWindow(this.hudArt!, {
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      items: this.data!.itemProps,
    }, doc);
    // custom (owner 2026-11-15): the Auto Play window (Start menu)
    this.autoPlayWindow = new AutoPlayWindow(this.hudArt!, this.autoPlay!, {
      potionChoices: () => this.potionChoices(),
      item: (itemIndex) => {
        const prop = this.data?.itemProps.get(itemIndex);
        return prop === undefined ? null : { name: prop.name, icon: prop.icon ? this.hudArt!.url(prop.icon) : null };
      },
      count: (itemIndex) => countOf(this.own?.inventory ?? null, itemIndex),
      farmAllowed: () => !farmBlocked(this.worldId, this.duels.own.duel !== 0),
      now: () => this.world?.nowMs() ?? 0,
      // 2026-11-30 (blinkpool): only the skills Auto Play uses (not Blinkpool, autoPlayUses)
      skillChoices: () => (this.own?.skills ?? []).flatMap((slot, skillIndex) => {
        const choice = this.autoPlaySkillChoice(skillIndex);
        return choice === null || !autoPlayUses(this.data?.skills.get(slot.skill)) ? [] : [choice];
      }),
      skill: (skillIndex) => this.autoPlaySkillChoice(skillIndex),
      buffItemChoices: () => this.itemChoices(isBuffItemProp),
      showSaver: () => { this.autoPlayWindow?.frame.close(); this.saverScreen?.show(); },
      monstersNear: () => this.autoPlayMonstersNear(),
      usage: () => autoPlayLimit.state, // custom (owner 2026-11-17): the weekly hours
      refreshUsage: () => void autoPlayLimit.refresh(), // custom (owner 2026-12-21): and a capsule's time
      perinUsesLeft: () => this.perinUsesLeft(), // 2026-12-16 (autoplay-perin)
      monsterName: (index) => this.data?.movers.get(index)?.name ?? String(index),
      // 2026-11-17 (owner): Support mode's partner, the player targeted now (not oneself)
      targetPlayer: () => {
        const id = this.focus?.targetId ?? null, m = id === null ? undefined : this.world?.movers.get(id);
        return m === undefined || m.isSelf || m.added.player === undefined ? null : { playerId: m.added.player.playerId, name: m.name };
      },
    }, doc);
    // custom (owner 2026-11-16): the Pet Filter window (Start menu, U): Apply keeps the filter and tells the World server
    this.petFilterWindow = new PetFilterWindow(this.hudArt!, doc);
    this.petFilterWindow.onApply = (filter) => {
      this.petFilter = filter;
      savePetFilter(autoPlayStorage(), filter);
      this.sendPetFilter(filter);
    };
    // custom (owner 2026-12-01): the daily dungeon's windows; the run the last world knew goes into them
    this.dungeonHud = new DungeonHud(this.hudArt!, {
      session,
      party: () => {
        const id = this.entry.character.playerId;
        return { inParty: this.party.isMember(id), isLeader: this.party.isLeader(id) };
      },
      say: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      announce: (text, color) => this.chatWindow?.append('system', '', text, undefined, color, CHATSTY.GENERAL), // 2026-12-08: the loot lines (main chat tab, like the siege lines)
      ownPlayerId: () => this.entry.character.playerId,
      itemName: (id) => this.data?.itemProps.get(id)?.name ?? `Item #${id}`,
      moverName: (id) => this.data?.movers.get(id)?.name || null, // 2026-12-02: the goal list's monsters
      jobName: (job) => this.data?.jobs[job]?.title ?? '', // 2026-12-16: the Rankings tab's job icons
      names: this.dungeonNames, // 2026-12-02: kept across world changes
      gradePictures: (grade) => this.gradePictures(grade), // 2026-12-15
    }, doc);
    this.dungeonHud.setRun(this.dungeonRun);
    this.dungeonHud.setGoal(this.dungeonGoal); // 2026-12-02
    // custom (owner 2026-12-02): Advance Assist: the page's Assist (attached once; a reconnected main finds it again) and
    // this world's window for it
    this.assist();
    this.assistCostConfirm = new AssistCostConfirm(this.hudArt!, doc); // custom (owner 2026-12-08): Advance Assist 3
    this.advanceAssistWindow = new AdvanceAssistWindow(this.hudArt!, this.advanceAssistDeps(), doc);
    // custom (owner 2026-12-07): Advance Assist 2: its HUD icon beside Auto Play's while the Assist is logged in
    this.assistButton = new AssistButton(this.hudArt!, () => this.advanceAssist, () => this.advanceAssistWindow?.toggle(), doc);
    // custom (owner 2026-11-19): the Teleport window: its own lines in the colour of V15's refusals; the World checks it all
    // again. 2026-12-08 (owner): every place open to everyone, the price by the VIP letter, short penya said with it
    this.teleportWindow = new TeleportWindow({
      authorization: () => this.world?.self()?.added.player?.authorization ?? 0,
      gold: () => this.own?.gold ?? 0,
      say: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      send: (place) => this.session.sendTeleportWindow(place),
    }, this.hudArt!, doc);
    // custom (owner 2026-11-24): the Item Directory: the item table the client holds, and data/itemDirectory.json on first open
    this.itemDirectoryWindow = new ItemDirectoryWindow({
      data: () => this.data,
      viewer: () => (this.own === undefined ? null : { sex: this.own.sex, job: this.own.job, level: this.own.level }),
      worn: (part) => {
        const id = this.own?.equipmentObjectIds[part];
        return id === undefined || id === 0xffffffff ? undefined : this.own?.inventory?.get(id);
      },
      load: async () => {
        const store = this.directoryStore;
        if (store === undefined) return null;
        return loadItemDirectory(store, (error) => this.reportOnce(`item directory: ${messageOf(error)}`, error));
      },
    }, this.hudArt!, doc);
    // custom (owner 2026-11-20): the Quick Job Change window (jobs/quickJobChangeWindow.ts): it pops up by itself when a job
    // change is due (checkQuickJob) and opens from Start -> Extras; the World checks it all again
    this.quickJobWindow = new QuickJobChangeWindow({
      job: () => this.own?.job ?? 0,
      level: () => this.own?.level ?? 0,
      expPercent: () => (this.own === undefined ? 0 : ownExpPercent(this.own.exp, this.own.level, this.data!.exp)),
      sex: () => this.own?.sex ?? 0,
      started: (questId) => this.own !== undefined && (this.own.quests.has(questId) || this.own.completedQuests.includes(questId)),
      // completed, or still a current quest at QS_END (14), as the World's QjcDone
      done: (questId) => this.own !== undefined && (this.own.completedQuests.includes(questId) || this.own.quests.get(questId)?.state === 14),
      say: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      send: (job) => this.session.sendQuickJobChange(job),
    }, this.hudArt!, doc);
    this.quickJobWindow.onClosed = () => { this.quickJobDismissed = true; };
    // custom (owner 2026-11-20): the Redeem Code window, on its own site API (the session cookie the lobby's login made);
    // the session is touched every 30 minutes while in the world, so it does not run out after 60 idle minutes
    const codeApi = new VipApi((...args) => globalThis.fetch(...args), newRequestId);
    this.codeMailTaker = new CodeMailTaker({
      send: (bytes) => this.session.sendBankMail(bytes),
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
    });
    // uses redeemed before a log out and in: their mails may be waiting, or still on the way
    this.codeMailTaker.resume(performance.now());
    this.redeemCodeWindow = new RedeemCodeWindow({
      api: codeApi,
      account: () => this.entry.account,
      playerId: () => this.entry.character.playerId,
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      expectMails: (useId) => this.codeMailTaker?.expect(useId, performance.now()),
      newRequestId,
      now: () => Date.now(),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
      item: (itemId) => {
        const prop = this.data?.itemProps.get(itemId);
        return { name: prop?.name || `Item ${itemId}`, iconUrl: prop?.icon ? this.hudArt!.url(prop.icon) : null };
      },
    }, this.hudArt!, doc);
    // custom (owner 2026-11-26): the GTOP100 Vote window, on the same site session; its reward comes by mail too, with a
    // taker of its own (`Vote reward #<claim id>`)
    this.voteMailTaker = new CodeMailTaker({
      send: (bytes) => this.session.sendBankMail(bytes),
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
    }, VOTE_MAILS);
    this.voteMailTaker.resume(performance.now());
    this.voteWindow = new VoteWindow({
      api: codeApi,
      account: () => this.entry.account,
      playerId: () => this.entry.character.playerId,
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      expectMails: (claimId) => this.voteMailTaker?.expect(claimId, performance.now()),
      newRequestId,
      now: () => performance.now(),
      openPage: (url) => openVotePage(doc.defaultView ?? globalThis.window, url),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
      // custom (owner 2026-12-09, "Do not show the pop up for vote if already claimed reward"): this browser's claims
      claimMemory: browserVoteMemory((() => { try { return view.localStorage; } catch { return null; } })(), () => Date.now()),
      item: (itemId) => {
        const prop = this.data?.itemProps.get(itemId);
        return { name: prop?.name || `Item ${itemId}`, iconUrl: prop?.icon ? this.hudArt!.url(prop.icon) : null };
      },
    }, this.hudArt!, doc);
    // custom (owner 2026-11-28): the Quiz Event, on the same site session: the public state polled (its announcements as
    // chat notice lines, as the system notice's, once per id in this tab), the HUD icon beside the full screen button,
    // the window, and the reward's mails with a taker of their own (`Quiz reward #<reward id>`)
    this.quizMailTaker = new CodeMailTaker({
      send: (bytes) => this.session.sendBankMail(bytes),
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
    }, QUIZ_MAILS);
    this.quizMailTaker.resume(performance.now());
    this.quizWatch?.stop();
    // on the page's steady epoch clock (a change of the PC's clock does not move the countdowns)
    const quizWatch = new QuizWatch(codeApi, () => performance.timeOrigin + performance.now(),
      (() => { try { return view.sessionStorage; } catch { return null; } })());
    quizWatch.onAnnouncement = (text) => {
      this.chatWindow?.append('announcement', '', text);
      this.hud?.caption.show(text);
    };
    this.quizWatch = quizWatch;
    this.quizWindow = new QuizWindow({
      api: codeApi,
      account: () => this.entry.account,
      playerId: () => this.entry.character.playerId,
      expectMails: (rewardId) => this.quizMailTaker?.expect(rewardId, performance.now()),
      now: () => performance.now(),
    }, quizWatch, this.hudArt!, doc);
    this.quizIcon = new QuizIcon(() => quizWatch.iconState(), () => this.openWindow('quiz'), doc);
    // owner 2026-11-29: under the Navigator (placeQuizIcon), on the HUD's own layer as the Navigator is
    this.hud!.element.append(this.quizIcon.element);
    // custom (owner 2026-12-07): Hide and Seek's badge, under the Quiz icon or in its place (placeHideSeekIcon); a press
    // writes the rules in the chat
    this.hideSeekIcon = new HideSeekIcon(() => {
      this.chatWindow?.append('system', '', hideSeekRulesTitle(this.hideSeekState?.state.minPoints ?? 3));
    }, doc);
    this.hud!.element.append(this.hideSeekIcon.element);
    // custom (owner 2026-12-23): VIP Drops, on the same site session: the window, the gift under the Navigator
    // (placeDropsIcon) while something waits, and the claimed items' mails with a taker of their own (`VIP drop #<id>`)
    this.dropMailTaker = new CodeMailTaker({
      send: (bytes) => this.session.sendBankMail(bytes),
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
    }, DROP_MAILS);
    this.dropMailTaker.resume(performance.now());
    const dropsIcon = new VipDropsIcon(this.hudArt!, () => this.openWindow('vipDrops'), doc);
    this.vipDropsIcon = dropsIcon;
    this.hud!.element.append(dropsIcon.element);
    this.vipDrops = new VipDropsWindow({
      api: codeApi,
      account: () => this.entry.account,
      playerId: () => this.entry.character.playerId,
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      expectMails: (dropId) => this.dropMailTaker?.expect(dropId, performance.now()),
      newRequestId,
      now: () => performance.now(),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
      item: (itemId) => {
        const prop = this.data?.itemProps.get(itemId);
        return { name: prop?.name || `Item ${itemId}`, iconUrl: prop?.icon ? this.hudArt!.url(prop.icon) : null };
      },
      seeVip: () => { view.open('/vip/', '_blank', 'noopener'); },
      onWaiting: (count) => dropsIcon.set(count),
    }, this.hudArt!, doc);
    this.vipDrops.flow.start();
    // 2026-12-25 (Invite Friends): its window, on the same site session; a reward comes by mail too, with a taker of its
    // own (`Invite reward #<claim id>`)
    this.inviteMailTaker = new CodeMailTaker({
      send: (bytes) => this.session.sendBankMail(bytes),
      freeSlots: () => (this.own === undefined ? 0 : freeBagSlots(this.own)),
      say: (text) => this.chatWindow?.append('system', '', text, undefined, this.data?.texts.get('TID_MAIL_RECEIVE')?.color),
    }, INVITE_MAILS);
    this.inviteMailTaker.resume(performance.now());
    this.inviteWindow = new InviteWindow({
      api: codeApi,
      account: () => this.entry.account,
      playerId: () => this.entry.character.playerId,
      origin: () => view.location.origin,
      newRequestId,
      openPage: (url) => openSharePage(view, url),
      copy: async (text) => {
        try {
          await view.navigator.clipboard.writeText(text);
          return true;
        } catch {
          return false;
        }
      },
      expectMails: (claimId) => this.inviteMailTaker?.expect(claimId, performance.now()),
    }, this.hudArt!, doc);
    quizWatch.start();
    if (this.siteKeepAlive !== undefined) clearInterval(this.siteKeepAlive);
    this.siteKeepAlive = setInterval(() => { void codeApi.session(); }, SITE_KEEP_ALIVE_MS);
    // 2026-11-20 (owner, "the autoplay icon on display should open the autoplay window when clicked"): it opens the window
    // on the tab of the mode last started (Start and Stop are the window's), or closes it
    this.autoButton = new AutoButton(this.autoPlay!, () => {
      const window = this.autoPlayWindow;
      if (window === undefined) return;
      if (window.isOpen) window.frame.close();
      else window.open(this.autoPlay!.settings.mode === 'support' ? 'support' : 'farm');
    }, doc);
    this.saverScreen = new SaverScreen(this.autoPlay!, {
      isPhone: () => isPhone(doc),
      autoOpen: () => this.gameOptions.autoSaver, // custom (owner 2026-12-19)
      gauges: () => {
        const o = this.own;
        return o ? { hp: o.hp, maxHp: o.maxHp(), mp: o.mp, maxMp: o.maxMp(), fp: o.fp, maxFp: o.maxFp() }
          : { hp: 0, maxHp: 0, mp: 0, maxMp: 0, fp: 0, maxFp: 0 };
      },
      onShow: (shown) => this.onSaverShown(shown),
    }, doc);
    // a touch or a key anywhere on the game holds the saver off
    const touched = (): void => this.saverScreen?.touched(this.world?.nowMs() ?? 0);
    this.element.addEventListener('pointerdown', touched, true);
    this.element.addEventListener('keydown', touched, true);
    this.moverMenu = new MoverMenu(doc);
    const partyHud = new PartyHud(this.hudArt!, this.data!.texts, () => this.partyCatalog, {
      session,
      say: (text, color) => this.hud?.messages.add(text, color),
      music: (id) => this.sounds?.serverMusic(id),
      recolor: () => this.recolorTags(),
      target: (playerId) => this.focus?.select(playerId === null ? null : this.world?.moverByPlayerId(playerId)?.objectId ?? null),
      quickAt: () => {
        const status = this.hud?.status.frame.element.getBoundingClientRect(), layer = this.hud?.element.getBoundingClientRect();
        return { x: 0, y: status === undefined || layer === undefined || status.height === 0 ? 112 : Math.round(status.bottom - layer.top) };
      },
      ownPlayerId: () => this.entry.character.playerId,
      now: () => this.world?.nowMs() ?? 0,
      carryPartySkill: (skill, event) => taskBar.carryPartySkill(skill, event),
      pickPartySkill: (skill, within) => taskBar.pickPartySkill(skill, within),
      partyDuel: () => this.duels.own.duel === 2, // 2026-11-15 (post-merge): WndParty.cpp:309, :365
      partyRefused: () => !this.gameOptions.party, // 2026-11-17: the Option window's Party Invites
      jobName: (job) => this.data?.jobs[job]?.title ?? '', // custom (owner 2026-11-30): the Party Finder's Job column
      // 2026-12-02 (owner: "Party Skill are not Stacking"): the Scroll of Party Skill lets a running party skill go again
      partySkillStack: () => {
        const own = this.world?.self();
        return own !== undefined && PARTY_SKILL_UP_ITEMS.some((id) => own.buffs.has(BUFF_ITEM2, id));
      },
    }, this.party, this.partyModeIcons, doc);
    this.partyHud = partyHud;
    // 2026-11-10: the Messenger and the private messages (friends/friendHud.ts)
    const friendHud = new FriendHud(this.hudArt!, this.data!.texts, {
      session: {
        sendAddFriend: (askerId, askerSex, askerJob) =>
          session.sendAddFriend(askerId, askerSex, askerJob, this.entry.character.sex, this.own?.job ?? this.entry.character.job),
        sendAddFriendRequest: (targetId) => session.sendAddFriendRequest(targetId),
        sendAddFriendNameRequest: (name) => session.sendAddFriendNameRequest(name),
        sendFriendCancel: (askerId) => session.sendFriendCancel(askerId),
        sendGetFriendState: () => session.sendGetFriendState(),
        sendSetFriendState: (state) => session.sendSetFriendState(state),
        sendFriendIntercept: (friendId) => session.sendFriendIntercept(friendId),
        sendRemoveFriend: (friendId) => session.sendRemoveFriend(friendId),
        sendFriendBlock: (gu, other) => session.sendFriendBlock(gu, other),
        sendChatLine: (line) => { try { session.sendChat('nearby', line); } catch { /* a character the game's code page lacks */ } },
      },
      say: (text, color) => this.hud?.messages.add(text, color),
      ownName: () => this.world?.self()?.name ?? this.entry.character.name,
      ownPlayerId: () => this.entry.character.playerId,
      worldId: () => this.worldId,
      gameMaster: () => isGameMaster(this.world?.self()?.added.player?.authorization ?? 0),
      inParty: (playerId) => this.party.isMember(playerId),
      invite: (playerId) => this.inviteToParty(playerId),
      // 2026-11-10: the Guild tab's rows (guild/guildHud.ts)
      guildRows: () => this.guildHud?.messengerRows() ?? [],
      playerData: (playerId) => this.playerData.get(playerId),
      jobName: (job) => this.data?.jobs[job]?.title ?? '',
      serverName: () => this.entry.serverName,
      channelName: () => this.entry.channelName,
      now: () => performance.now(),
      // SND_INF_MESSENGERRING (Resource/defineSound.h:17)
      ring: () => this.sounds?.serverSound(12),
      // 2026-11-15 (housing): House Entry Permissions (housing/housingHud.ts)
      visitAllowed: (playerId) => this.housingBook.isAllowed(playerId),
      setVisitAllow: (playerId, allow) => this.housingHud?.setVisitAllow(playerId, allow),
      saveOptions: (options) => saveFriendOptions((() => { try { return globalThis.localStorage ?? null; } catch { return null; } })(), options),
    }, this.messenger, this.friendOptions, doc);
    this.friendHud = friendHud;
    // 2026-11-10: the guild's windows (guild/guildHud.ts)
    const guildHud = new GuildHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendGuild(bytes),
      ownPlayerId: () => this.entry.character.playerId,
      say: (text, color) => this.hud?.messages.add(text, color),
      playerData: (playerId) => this.playerData.get(playerId),
      playerVersion: (playerId) => this.playerData.version(playerId),
      recolorTags: () => this.recolorTags(),
      setChatGuild: (inGuild) => this.chatWindow?.setGuild(inGuild),
      playMusic: (id) => this.sounds?.serverMusic(id),
      nameCatalog: () => ({ invalidNames: this.partyCatalog?.invalidNames ?? [], letters: this.partyCatalog?.letters ?? '' }),
      openMessage: (name) => { friendHud.openMessage(name); },
      now: () => Math.floor(Date.now() / 1000),
      ownGold: () => this.own?.gold ?? 0, // custom (owner 2026-12-15, guild-buffs)
    }, this.guildBook, (key) => OWN_ICONS.get(key) ?? this.services?.store.url(key) ?? '', doc,
    () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0));
    this.guildHud = guildHud;
    // 2026-11-15: the Guild Siege's glue (guildCombat/guildCombatHud.ts); the book is the screen's
    this.weeklyFeed.start();
    this.badgeFeed.start(); // custom (owner 2026-12-21)
    this.guildCombatHud = new GuildCombatHud({
      send: (bytes) => session.sendGuildCombat(bytes),
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
      textById: (textId) => { for (const text of this.data?.texts.values() ?? []) if (text.textId === textId) return text.text; return ''; },
      box: (text, ok) => messageBox.open(text, ok === undefined ? 'ok' : 'okCancel', ok ?? (() => {})),
      ownIsVagrant: () => (this.own?.job ?? this.entry.character.job) === 0,
      ownGuildName: () => this.guildBook.own(this.entry.character.playerId)?.name ?? '',
      ownIsGuildMaster: () => this.guildBook.own(this.entry.character.playerId)?.masterId === this.entry.character.playerId,
      guildMembers: () => [...(this.guildBook.own(this.entry.character.playerId)?.members.values() ?? [])].map((m) => {
        const data = this.playerData.get(m.playerId);
        return { playerId: m.playerId, name: data.name, jobName: this.data?.jobs[data.job]?.title ?? '', level: data.level, online: data.login > 0, rank: m.rank };
      }),
      nameOf: (playerId) => this.playerData.get(playerId).name,
      ownName: () => this.world?.self()?.name ?? this.entry.character.name,
      rankingCache: this.siegeRankingCache,
      guildName: (guildId) => this.guildBook.guild(guildId)?.name ?? '',
      guildMasterId: (guildId) => this.guildBook.guild(guildId)?.masterId ?? 0,
      ownPlayerId: () => this.entry.character.playerId,
      ownGuildId: () => this.guildBook.ownGuild,
      jobs: () => this.data?.jobs ?? {},
      save: (filename, text) => saveTextFile(doc, filename, text),
      ownGold: () => this.own?.gold ?? 0,
      ownPerins: () => countOf(this.own?.inventory ?? null, PERIN_ITEM), // 2026-12-28 (owner): a siege bid is paid in Perins
      now: () => performance.now(),
    }, this.guildCombatBook, this.hudArt!, doc);
    // 2026-11-15 (B5): the arena's HUD, drawn from the book and the session's arena state (hud/guildCombat/arenaHud.ts)
    this.arenaHud = new ArenaHud({
      worldId: () => this.worldId,
      ownPlayerId: () => this.entry.character.playerId,
      ownName: () => this.world?.self()?.name ?? this.entry.character.name,
      ownGuildName: () => this.guildBook.own(this.entry.character.playerId)?.name ?? '',
      nameOf: (playerId) => this.playerData.get(playerId).name,
      hpOf: (playerId) => {
        const m = this.world?.moverByPlayerId(playerId);
        return m?.maxHp ? m.hp / m.maxHp : null;
      },
      compact: () => isPhone(doc), // the phone's layout, whose Attack and quick slots the full boards would cover
      text: (tid) => this.data?.texts.get(tid)?.text ?? '',
    }, this.guildCombatBook, this.siegeArena, doc);
    // 2026-11-10: the player trade (trade/tradeHud.ts)
    const tradeHud = new TradeHud(this.hudArt!, this.data!.texts, {
      session: {
        sendConfirmTrade: (targetId) => session.sendConfirmTrade(targetId),
        sendConfirmTradeCancel: (askerId) => session.sendConfirmTradeCancel(askerId),
        sendTrade: (askerId) => session.sendTrade(askerId),
        sendTradePut: (slot, itemType, objectId, count) => session.sendTradePut(slot, itemType, objectId, count),
        sendTradeOk: () => session.sendTradeOk(),
        sendTradeCancel: (mode) => session.sendTradeCancel(mode),
        sendTradePutGold: (gold) => session.sendTradePutGold(gold),
        sendTradeConfirm: () => session.sendTradeConfirm(),
        sendTradeBlock: (gu, askerName) => session.sendTradeBlock(gu, askerName),
      },
      ownObjectId: () => this.world?.self()?.objectId ?? NULL_ID,
      ownPlayerId: () => this.entry.character.playerId,
      ownName: () => this.world?.self()?.name ?? this.entry.character.name,
      nameOf: (objectId) => this.world?.movers.get(objectId)?.name ?? '',
      ownItems: () => this.own?.inventory ?? null,
      ownGold: () => this.own?.gold ?? 0,
      prop: (itemId) => this.data?.itemProps.get(itemId),
      say: (text, color) => this.hud?.messages.add(text, color),
      box: (text) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      openInventory: () => { if (this.own && !inventoryWindow.frame.isOpen) inventoryWindow.toggle(this.own); },
      npcShopOpen: () => this.shopWindow?.frame.isOpen === true || this.bankHud?.isOpen === true || this.guildBankHud?.isOpen === true,
      summonAngelOpen: () => this.summonAngel?.isOpen === true, // 2026-11-10
      tradeRefused: () => !this.gameOptions.trade, // 2026-11-17: the Option window's Trading
      addOwnGold: (delta) => this.own?.addGold(delta),
      consent: (mine, theirs, partner, gold) => this.own?.tradeConsent(mine, theirs, partner, gold),
      refreshBag: () => { if (this.own) inventoryWindow.update(this.own, true); },
      showTooltip: (item, anchor) => this.showTradeTooltip(item, anchor),
    }, doc);
    this.tradeHud = tradeHud;
    // 2026-11-15 (social): the couple (social/socialHud.ts)
    const social = new SocialHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendSocial(bytes),
      ownPlayerId: () => this.entry.character.playerId,
      playerData: (playerId) => this.playerData.get(playerId),
      jobName: (job) => this.data?.jobs[job]?.title ?? '',
      itemProp: (itemId) => this.data?.itemProps.get(itemId),
      say: (text, color) => this.hud?.messages.add(text, color),
      beforeDuelYes: () => this.closeForDuel(),
      flag: (objectId, flag) => this.duelFlag(objectId, flag),
      resultMotion: (win) => {
        // CWndDuelResult::OnChildNotify (WndDuelConfirm.cpp:434-452): the motion, then PLAYERBEHAVIOR
        const own = this.world?.self();
        if (own !== undefined && own.act.sendActMsg(ActMsg.MOTION, win ? MTI_HIPKIDDING : MTI_HEAD, win ? AniLoop.ONE_PLAY : AniLoop.CONT)) {
          session.sendBehavior(own.act.report(this.entry.clock.tick()));
        }
      },
    }, doc, this.coupleBook);
    this.social = social;
    for (const message of this.socialWaiting.splice(0)) social.onCouple(message);
    // 2026-11-10 (bank-mail): the bank (bank/bankHud.ts)
    const bankHud = new BankHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendBankMail(bytes),
      say: (text, color) => this.hud?.messages.add(text, color),
      box: (text) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      bank: () => this.own?.bank ?? null,
      bagItems: () => this.own?.inventory ?? null,
      ownGold: () => this.own?.gold ?? 0,
      worn: (objectId) => this.own?.equipmentObjectIds.includes(objectId) === true,
      prop: (itemId) => this.data?.itemProps.get(itemId),
      commonBank: () => COMMON_BANK_TIMERS.some((sm) => this.smTimers.has(sm)),
      tradeOpen: () => tradeHud.windowOpen,
      npcShopOpen: () => this.shopWindow?.frame.isOpen === true,
      openInventory: () => { if (this.own && !inventoryWindow.frame.isOpen) inventoryWindow.toggle(this.own); },
      closeInventory: () => inventoryWindow.frame.close(),
      inventoryFrame: () => inventoryWindow.frame,
      showTooltip: (item, anchor, host) => this.showBankTooltip(item, anchor, host),
      showCard: (item, anchor, buttons) => this.showItemCard(item, anchor, buttons),
    }, doc);
    this.bankHud = bankHud;
    // 2026-11-15: the guild bank (guildBank/guildBankHud.ts); its fund is the guild book's, its windows refreshed like the guild's
    const ownPlayer = (): number => this.entry.character.playerId;
    const guildEvents = (events: GuildEvent[]): void => { if (events.length > 0) guildHud.handle(events); };
    const guildBankHud = new GuildBankHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendBankMail(bytes),
      say: (text, color) => this.hud?.messages.add(text, color),
      box: (text) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      guild: () => this.guildBook.own(ownPlayer()),
      ownPlayerId: ownPlayer,
      setGuildGold: (gold) => guildEvents(this.guildBook.setBankGold(ownPlayer(), gold)),
      takeGuildGold: (gold, playerId, cloak) => guildEvents(this.guildBook.takeBankGold(ownPlayer(), gold, playerId, cloak)),
      removeGuildGold: (guildId, gold) => guildEvents(this.guildBook.removeBankGold(guildId, gold)),
      bagItems: () => this.own?.inventory ?? null,
      bagAdd: (item) => this.own?.bagAdd(item),
      addOwnGold: (delta) => this.own?.addGold(delta),
      worn: (objectId) => this.own?.equipmentObjectIds.includes(objectId) === true,
      prop: (itemId) => this.data?.itemProps.get(itemId),
      packMax: (itemId) => this.data?.itemProps.get(itemId)?.packMax ?? 1,
      tradeOpen: () => tradeHud.windowOpen,
      ownGold: () => this.own?.gold ?? 0,
      npcShopOpen: () => this.shopWindow?.frame.isOpen === true,
      bankBusy: () => bankHud.busy,
      vendorOpen: () => this.personalShop?.isOpen === true,
      summonAngelOpen: () => this.summonAngel?.isOpen === true,
      openInventory: () => { if (this.own && !inventoryWindow.frame.isOpen) inventoryWindow.toggle(this.own); },
      inventoryFrame: () => inventoryWindow.frame,
      showTooltip: (item, anchor, host) => this.showBankTooltip(item, anchor, host),
    }, doc);
    this.guildBankHud = guildBankHud;
    // 2026-11-17: the Backpack (pocket/pocketHud.ts)
    const pocketHud = new PocketHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendPocket(bytes),
      say: (text, color) => this.hud?.messages.add(text, color),
      box: (text) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      pockets: () => this.own?.pockets ?? null,
      bagItems: () => this.own?.inventory ?? null,
      worn: (objectId) => this.own?.equipmentObjectIds.includes(objectId) === true,
      prop: (itemId) => this.data?.itemProps.get(itemId),
      reserved: (objectId) => this.bagReserved.get(objectId) ?? 0,
      now: () => this.own?.clock() ?? Math.floor(Date.now() / 1000),
      // CWndBagEx::OnInitialUpdate (WndBagEx.cpp:148-152): the trade, a mail read, an NPC shop, the guild bank, a private shop
      refused: () => tradeHud.windowOpen || this.postHud?.read.isOpen === true || this.shopWindow?.frame.isOpen === true ||
        guildBankHud.isOpen || this.personalShop?.isOpen === true,
      openInventory: () => { if (this.own && !inventoryWindow.frame.isOpen) inventoryWindow.toggle(this.own); },
      showTooltip: (item, anchor, host) => this.showBankTooltip(item, anchor, host),
      showText: (text, anchor, host) => this.showPocketText(text, anchor, host),
      showCard: (item, anchor, buttons) => this.showItemCard(item, anchor, buttons),
    }, doc);
    this.pocketHud = pocketHud;
    // 2026-11-15: personal housing (housing/housingHud.ts): the Housing window, the House List and the House box
    const housingHud = new HousingHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendHousing(bytes),
      say: (text, color) => this.hud?.messages.add(text, color),
      prop: (itemId) => this.data?.itemProps.get(itemId),
      ownPlayerId: ownPlayer,
      worldId: () => this.worldId,
      nowSeconds: () => Math.floor(Date.now() / 1000),
      playerName: (playerId) => this.playerData.get(playerId).name,
      refreshFriends: () => {}, // the Messenger redraws when its rows change (friendHud.update)
      papering: (event) => this.roomPapering(event),
      startPlacement: (itemId, ctrlIndex) => this.startPlacement(itemId, ctrlIndex, {}, (placed) => housingHud.place(placed.itemId, placed.pos, placed.angle)),
      placing: () => this.placement?.active === true,
      endPlacement: () => this.placement?.cancel(),
    }, this.housingBook, doc);
    this.housingHud = housingHud;
    // 2026-11-15: the guild house (guildHouse/guildHouseHud.ts): its menu, Furniture Storage, the fee, the strip
    const guildHouseHud = new GuildHouseHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendHousing(bytes),
      say: (text, color) => this.hud?.messages.add(text, color),
      prop: (itemId) => this.data?.itemProps.get(itemId),
      ownPlayerId: ownPlayer,
      worldId: () => this.worldId,
      nowSeconds: () => Math.floor(Date.now() / 1000),
      guild: () => this.guildBook.own(ownPlayer()),
      ownPos: () => this.world?.self()?.act.body.pos ?? null,
      togglePermissions: () => {
        if (guildHud.window.isOpen) { guildHud.window.frame.close(); return; }
        guildHud.toggle();
        guildHud.window.showTab(4); // the Permissions tab (SetCurTab( 4 ))
      },
      toggleGuildBank: () => { if (guildBankHud.isOpen) guildBankHud.moved(); else guildBankHud.request(); },
      papers: (wall, floor) => this.roomPapering({ kind: 'papering', wall, floor }),
      rest: (percent) => this.hud?.status.setRest(percent),
      startPlacement: (itemId, ctrlIndex, options, placed) => this.startPlacement(itemId, ctrlIndex, options, (p) => placed(p.pos, p.angle)),
      placing: () => this.placement?.active === true,
      menuAt: () => ({ x: Math.max(0, (this.hud?.element.clientWidth ?? 800) - 288 - 8), y: 180 }),
      stripAt: (width) => ({ x: Math.max(0, Math.round(((this.hud?.element.clientWidth ?? 800) - width) / 2)), y: 0 }),
    }, this.guildHouseBook, doc);
    this.guildHouseHud = guildHouseHud;
    this.hud!.status.setRest(this.guildHouseBook.restPercent);
    // CWorld::InProcessing: in a guild house the menu opens by itself, with the papers (WorldEnvironment.cpp:51-68)
    guildHouseHud.enteredWorld(this.worldId);
    // 2026-11-10 (bank-mail): the post (post/postHud.ts)
    const postHud = new PostHud(this.hudArt!, this.data!.texts, {
      send: (bytes) => session.sendBankMail(bytes),
      say: (text, color) => this.hud?.messages.add(text, color),
      box: (text) => { if (this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      confirm: (text, onOk) => this.messageBox?.open(text, 'okCancel', onOk),
      bagItems: () => this.own?.inventory ?? null,
      ownGold: () => this.own?.gold ?? 0,
      worn: (objectId) => this.own?.equipmentObjectIds.includes(objectId) === true,
      prop: (itemId) => this.data?.itemProps.get(itemId),
      playerName: (playerId) => this.playerData.get(playerId).name,
      friends: () => this.messenger.entries().map(([playerId]) => playerId).sort((a, b) => a - b)
        .map((playerId) => this.playerData.get(playerId).name).filter((name) => name !== ''),
      tradeOpen: () => tradeHud.windowOpen,
      bankOpen: () => bankHud.isOpen,
      bankPinOpen: () => bankHud.confirm.isOpen || bankHud.password.isOpen,
      npcShopOpen: () => this.shopWindow?.frame.isOpen === true,
      openInventory: () => { if (this.own && !inventoryWindow.frame.isOpen) inventoryWindow.toggle(this.own); },
      reserve: (objectId, on) => this.reserveItem(objectId, on),
      showTooltip: (item, anchor, host) => this.showBankTooltip(item, anchor, host),
      now: () => Date.now(),
    }, doc);
    this.postHud = postHud;
    this.mailNotice = new MailNotice(this.hudArt!, this.data!.texts.get('TID_MAIL_RECEIVE')?.text ?? 'New mail has arrived', doc);
    friendHud.window.frame.body.append(this.mailNotice.messengerMark);
    // 2026-11-10 (bank-mail): a bank's item or penya dragged onto the bag (CWndInventory::OnChildNotify, WndField.cpp:1863-1950),
    // and a mail's (:2015-2032)
    inventoryWindow.foreignDrop = {
      types: () => [
        ...(bankHud.isOpen ? [BANK_DRAG, BANK_PENYA_DRAG] : []), ...(postHud.read.isOpen ? [MAIL_DRAG, MAIL_PENYA_DRAG] : []),
        // 2026-11-15: a guild bank item or its penya (WndField.cpp:2001-2060)
        ...(guildBankHud.isOpen ? [GUILD_BANK_DRAG, GUILD_BANK_PENYA_DRAG] : []),
        // 2026-11-17: a Backpack item (WndField.cpp:1918-1977)
        ...(pocketHud.isOpen ? [POCKET_DRAG] : []),
        // 2026-11-20 (mouse-drag-ui): an NPC shop's item, bought (WndField.cpp:1757-1807)
        ...(this.shopWindow?.frame.isOpen === true ? [SHOP_DRAG] : []),
      ],
      drop: (type, data) => {
        if (type === SHOP_DRAG) this.shopWindow?.dropOnBag(Number(data));
        else if (type === GUILD_BANK_DRAG) guildBankHud.dropOnBag(Number(data));
        else if (type === GUILD_BANK_PENYA_DRAG) guildBankHud.dropOnBag(undefined);
        else if (type === MAIL_DRAG) postHud.dropOnBag('item');
        else if (type === POCKET_DRAG) {
          const [pocket, objectId] = data.split(':').map(Number);
          pocketHud.dropOnBag(pocket ?? -1, objectId ?? -1);
        }
        else if (type === MAIL_PENYA_DRAG) postHud.dropOnBag('gold');
        else if (type === BANK_PENYA_DRAG) bankHud.dropOnBag({ bank: Number(data) });
        else if (type === BANK_DRAG) {
          const [bank, objectId] = data.split(':').map(Number);
          bankHud.dropOnBag({ bank: bank ?? -1, objectId: objectId ?? -1 });
        }
      },
    };
    // 2026-11-11 (owner): a phone's bag shows its items alone while a jewel or Upgrade Specialist window is open;
    // 2026-11-14 (owner, compact phone panels): and beside the trade, the bank, the post, the own shop and the Angel
    // window, none of which takes a worn item: the window beside it gets the room; 2026-11-15 (consistency scan): and beside
    // the guild bank, as beside the bank
    inventoryWindow.itemsOnly = () => this.jewels?.isOpen === true || this.itemNpc?.isOpen === true ||
      this.upgradeNpc?.safety.isOpen === true || this.upgradeNpc?.piercing.isOpen === true ||
      this.tradeHud?.windowOpen === true || this.bankHud?.isOpen === true || this.postHud?.isOpen === true ||
      this.personalShop?.isOpen === true || this.summonAngel?.isOpen === true || this.guildBankHud?.isOpen === true ||
      // 2026-11-17: and beside the Backpack, whose taps go to and from the bag
      this.pocketHud?.isOpen === true ||
      this.awaken?.isOpen === true || // custom (owner 2026-11-19): and beside the Awaken window
      this.transfers?.isOpen === true || // custom (owner 2026-12-21): and beside the transfer windows
      this.combine?.isOpen === true || // custom (owner 2026-12-29): and beside the Combine window
      // 2026-11-25 (owner, "I cant buy anything since the whole big inventory is showing"): and beside the NPC shop, which
      // takes no worn item either: on a small phone the whole bag left the shop a strip with its Buy and Sell cut off
      this.shopWindow?.frame.isOpen === true;
    // the phone has no drag: a tap on a bag item or on the penya puts it in the trade
    inventoryWindow.trade = {
      // 2026-11-10: and a tap on a bag item puts it in the open jewel window, where a drop would take it
      // 2026-11-10 (bank-mail): and into the open bank, or onto the mail being written; and in the Summon Angel window, where
      // the double-click would put it
      active: () => tradeHud.windowOpen || this.jewels?.isOpen === true || bankHud.isOpen || guildBankHud.isOpen || postHud.sending ||
        pocketHud.isOpen || // 2026-11-17: into the Backpack's pocket shown
        this.summonAngel?.isOpen === true || this.itemNpc?.isOpen === true ||
        // 2026-11-11: and the Upgrade Specialist's Safe Upgrade (Safe Element among them) and Piercing: a tap as the
        // double-click
        this.upgradeNpc?.safety.isOpen === true || this.upgradeNpc?.piercing.isOpen === true ||
        this.awaken?.isOpen === true || // custom (owner 2026-11-19): and the Awaken window, a tap as the double-click
        this.transfers?.isOpen === true || // custom (owner 2026-12-21): and the transfer windows
        this.combine?.isOpen === true, // custom (owner 2026-12-29): and the Combine window
      tapItem: (id, shift) => {
        if (tradeHud.windowOpen) tradeHud.tapItem(id);
        else if (bankHud.isOpen) bankHud.tapItem(id);
        else if (guildBankHud.isOpen) guildBankHud.dropOnBank(id); // 2026-11-15: into the guild bank
        else if (postHud.sending) postHud.tapItem(id);
        else if (this.summonAngel?.isOpen === true) this.summonAngelUse(id);
        // the open jewel window, item NPC window (2026-11-11), Safe Upgrade, Piercing or Awaken window, where a drop would put
        // it (2026-12-02: Shift held as a drop with it, Shining Oricalkum's whole row); 2026-12-03: never a worn item
        // (items/bagIntoWindow.ts)
        else if (itemWindowOpen(this.bagWindows())) this.takeIntoUpgradeWindow(id, shift === true, true);
        else if (pocketHud.isOpen) pocketHud.tapBagItem(id); // 2026-11-17: into the pocket shown, or an Extra Bag opening it
        else tradeHud.tapItem(id);
      },
      tapPenya: () => { if (bankHud.isOpen && !tradeHud.windowOpen) bankHud.tapPenya(); else tradeHud.tapPenya(); },
      // 2026-11-15 (owner): the trade's tap shows the item's card with Add to Trade; the other windows take the item at once.
      // 2026-12-02 (owner, phone-items: "dragging items to bank, trade window, extra bag is a hassle"): the bank's and the
      // Backpack's too, where the tap went to them (the Backpack's after the windows before it in `tapItem`), with a button
      // for each of the three that is open; the trade's card keeps its one button
      card: () => tradeHud.windowOpen || bankHud.isOpen || (pocketHud.isOpen && !(guildBankHud.isOpen || postHud.sending ||
        this.summonAngel?.isOpen === true || this.jewels?.isOpen === true || this.itemNpc?.isOpen === true ||
        this.upgradeNpc?.safety.isOpen === true || this.upgradeNpc?.piercing.isOpen === true || this.awaken?.isOpen === true ||
        this.transfers?.isOpen === true || this.combine?.isOpen === true)),
      alone: () => tradeHud.windowOpen,
      moves: (id) => [
        ...(tradeHud.windowOpen ? [{ action: 'trade', label: 'To Trade', run: () => tradeHud.tapItem(id) }] : []),
        ...(bankHud.isOpen ? [{ action: 'bank', label: 'To Bank', run: () => bankHud.tapItem(id) }] : []),
        ...(pocketHud.takes(id) ? [{ action: 'pocket', label: 'To Extra Bag', run: () => pocketHud.tapBagItem(id) }] : []),
      ],
    };
    // a type-2 shortcut of the task bar: the party skill's rule (ObjectExecutor, WndManager.cpp:2779-2876)
    skillUse.onPartySkill = (skill) => partyHud.useSkill(skill);
    // RunScript: the NPC and the player as nGlobal3 and nGlobal4 (WndDialog.cpp:234-240)
    // the dialogue's quest rows from the catalog and the own quests (Piece 7 M1: `[min~max] title`, the papers)
    const quests = createQuestLookup(() => this.questCatalog, () => this.own?.quests ?? new Map(), () => this.questOwner());
    this.dialog = new DialogWindow(this.hudArt!, this.data!.texts, quests, (request) => {
      const npcId = this.dialog?.npcId ?? null, self = this.world?.self();
      if (npcId !== null && self !== undefined) session.sendNpcDialog(npcId, request.key, request.param, request.quest, self.objectId);
    }, doc);
    const questNames = this.questNames();
    const destination = (goal: { x: number; z: number }): void => {
      this.worldMap?.showDestination(this.mapView(), goal);
      if (this.worldMap?.isOpen === true) this.releaseForMap();
    };
    const questWindow = new QuestWindow(this.hudArt!, this.data!.texts, questNames, {
      check: (questId, check) => session.sendQuestCheck(questId, check),
      abandon: (questId) => session.sendRemoveQuest(questId),
      destination,
      // PutString with TID_GAME_ERROR_DONT_CHECK's colour (WndQuest.cpp:1545)
      say: (text) => this.hud?.messages.add(text, this.data!.texts.get('TID_GAME_ERROR_DONT_CHECK')?.color ?? WHITE),
    }, doc);
    this.questWindow = questWindow;
    this.questTracker = new QuestTracker(this.data!.texts, questNames, {
      title: (questId) => questWindow.showDetail(questId, this.questState()),
      destination,
    }, doc);
    // Finish sends DOUSESKILLPOINT through the skill use, which also ends a spend the server leaves unanswered
    // 2026-12-02: the tooltip's "Waiting Time for reuse" of a skill still cooling down (PutToolTip_Skill)
    const skillWindowData = { ...this.data!, cooldownLeft: (skillId: number) => this.skillCooldowns.leftMs(skillId, performance.now()) };
    const skillWindow = new SkillWindow(this.hudArt!, skillWindowData, (skills) => void skillUse.spendSkillPoints(skills), taskBar, doc);
    this.skillWindow = skillWindow;
    // 2026-11-17 (view-equip-options): the Option window's whole Game / Audio page; without sound its sliders are greyed
    const storage = autoPlayStorage();
    this.optionWindow = new OptionWindow(this.hudArt!, {
      audio: this.audio,
      game: this.gameOptions,
      friend: this.friendOptions,
      saveGame: () => saveGameOptions(storage, this.gameOptions),
      saveFriend: () => saveFriendOptions(storage, this.friendOptions),
      ownMode: () => this.world?.self()?.added.player?.mode ?? null,
      sendEquipSetting: (allow) => this.session.sendQueryEquipSetting(allow),
      sendDuelRequests: (accept) => this.session.sendDuelRequests(accept),
      translucent: (on) => this.applyWindowAlpha(on),
      display: (option) => this.applyDisplay(option), // 2026-11-27 (display-options): the Video page
      touch: () => this.pointerKind() === 'touch', // 2026-11-28 (graphics-presets): its Graphics steps
      antialiasActive: this.page?.antialias ?? true,
    }, doc);
    this.applyWindowAlpha(this.gameOptions.translucent);
    this.queryEquipWindow = new QueryEquipWindow(this.hudArt!, this.data!, doc);
    for (const modal of [
      logOutBox.modal, reviveWindow.modal, skillWindow.warning.modal, this.dialog.modal, questWindow.modal, messageBox.modal, selectVillage.modal, partyHud.messageBox.modal,
      friendHud.messageBox.modal, tradeHud.gold.modal, ...social.modals, ...guildHud.modals, bankHud.amount.modal, guildBankHud.amount.modal, ...postHud.modals,
      pocketHud.amount.modal, // 2026-11-17 (extra bag)
      resurrectionConfirm.modal, // 2026-12-02 (resurrection-confirm)
      this.assistCostConfirm.modal, // custom (owner 2026-12-08): Advance Assist 3
    ]) {
      modal.onChange = () => this.modalChanged();
    }
    this.hud!.element.append(
      this.arenaHud.element, // 2026-11-15 (B5): first, under the windows, as Neuz draws it in the world's background
      ...this.dungeonHud.goalElements, // custom (owner 2026-12-02): the run's time and goal list, under the windows too
      ...this.arenaSix().boardElements, // custom (owner 2026-12-17): Arena 6v6's scoreboard and result, under the windows
      this.questTracker.element, this.teleporter.frame.element, this.heavenTower.element, ...this.lordHud.elements, this.lordHud.eventIcons, ...this.guildCombatHud.elements,
      this.motionWindow.frame.element, // 2026-11-14
      this.itemTimeWindow.frame.element, // 2026-12-08 (owner): the Item Time window
      this.autoPlayWindow.frame.element, this.autoButton.element, this.saverScreen.element, // custom (owner 2026-11-15)
      this.assistButton!.element, // custom (owner 2026-12-07)
      this.petFilterWindow.element, // custom (owner 2026-11-16)
      this.teleportWindow.element, // custom (owner 2026-11-19)
      ...this.dungeonHud.elements, // custom (owner 2026-12-01)
      (this.clearBanner = new ClearBanner()).element, // custom (owner 2026-12-17)
      (this.bossStats = new WorldBossStatsWindow(this.hudArt!, () => this.entry.character.name)).element, // custom (owner 2026-12-21): the World Boss's stats
      (this.bossGo = new WorldBossGoWindow(this.hudArt!, () => { try { this.session.sendChat('nearby', BOSS_GO_COMMAND, ''); } catch { /* never: plain letters */ } })).element, // custom (owner 2026-12-25)
      ...this.arenaSix().windowElements, // custom (owner 2026-12-17): the Arena 6v6 window and popups
      this.advanceAssistWindow.frame.element, // custom (owner 2026-12-02)
      this.assistCostConfirm.element, // custom (owner 2026-12-08): over the Assist window
      this.redeemCodeWindow.element, // custom (owner 2026-11-20)
      this.quickJobWindow.element, // custom (owner 2026-11-20)
      this.itemDirectoryWindow.element, // custom (owner 2026-11-24)
      this.voteWindow.element, // custom (owner 2026-11-26)
      this.vipDrops.element, // custom (owner 2026-12-23)
      this.inviteWindow.element, // 2026-12-25 (Invite Friends)
      this.quizWindow.element, // custom (owner 2026-11-28)
      // 2026-11-12: the phone's quick slots around Attack (bar 8's first slots; style.css shows them on a phone only)
      taskBar.element, this.barFold!.element, // custom (owner 2026-11-30): the fold tab, stacked with the bar
      taskBar.quickSlots, taskBar.actionSlotWindow.frame.element, this.attackButton.element, this.jumpButton.element,
      this.gaitButton.element, this.actionSlotButton.element, this.flightButtons.element,
      mobileTools.element, logOutBox.element, messageBox.element,
      selectVillage.element, characterWindow.frame.element,
      characterWindow.confirm.frame.element, skillWindow.frame.element, skillWindow.warning.element, reviveWindow.element,
      // 2026-12-02 (resurrection-confirm): after the revive window, so that its backdrop and box stand over the revive window's
      resurrectionConfirm.element,
      inventoryWindow.frame.element, this.nearbyItems.element,
      ...(this.chatWindow instanceof NeuzChat ? this.chatWindow.elements : [this.chatWindow.element]), this.shopWindow.frame.element,
      this.petWindows.element, this.buffPet.element,
      ...questWindow.elements, this.dialog.element, this.moverMenu.element, ...partyHud.elements, ...friendHud.elements,
      ...tradeHud.elements, ...social.elements, ...guildHud.elements, ...bankHud.elements, ...guildBankHud.elements, ...housingHud.elements, ...guildHouseHud.elements, ...postHud.elements, this.mailNotice.element,
      ...pocketHud.elements, // 2026-11-17 (extra bag)
      ...(this.personalShop?.elements.slice(1) ?? []),
      ...(this.stallShop?.elements ?? []), // custom (owner 2026-12-16, vendor-stall)
    );
    // custom (review 2026-12-25): a boss that was out before the player logged in: its line came during loading, before this window
    this.bossGo.follow(this.bossArrival);
    // 2026-12-09 (white-screen): Reload when the world has gone undrawn too long (pictureWatch.ts), over every window
    const pictureLostBox = new PictureLostBox(this.hudArt!, PICTURE_LOST_TEXT, doc);
    // 2026-12-12: the browser's "leave the page?" question is not asked for the box's own Reload, which logs back in
    pictureLostBox.onReload = () => {
      this.stopAsking();
      doc.defaultView?.location.reload();
    };
    pictureLostBox.onLater = () => this.pictureWatch?.dismiss();
    this.hud!.element.append(pictureLostBox.element);
    this.pictureLostBox = pictureLostBox;
    const recovering = doc.createElement('div');
    recovering.className = 'hud-recovering';
    recovering.setAttribute('role', 'status');
    recovering.textContent = PICTURE_RECOVERING_TEXT;
    recovering.hidden = true;
    this.hud!.element.append(recovering);
    this.pictureWatch = new PictureWatch({
      show: () => pictureLostBox.show(this.hud?.element.clientWidth ?? 0),
      hide: () => pictureLostBox.hide(),
    }, PICTURE_LOST_MS, {
      show: () => { recovering.hidden = false; },
      hide: () => { recovering.hidden = true; },
    });
    // what the friend list said while the world loaded
    if (this.friendEvents.length > 0) friendHud.handle(this.friendEvents.splice(0));
    // and the guild (its log-in GUILD's member data, an invite)
    if (this.guildEvents.length > 0) guildHud.handle(this.guildEvents.splice(0));
    // 2026-11-10: a key or a press brings the own state back from auto-absent (SetMessengerAutoState, Neuz.cpp:1362, :1418)
    this.element.addEventListener('pointerdown', this.onFriendInput, true);
    if (this.chatWindow instanceof NeuzChat) {
      // at the bottom left on the task bar; Guild is enabled in a guild (the character's guild, JOIN)
      this.chatWindow.show();
      for (const modal of this.chatWindow.modals) modal.onChange = () => this.modalChanged();
    }
    // 2026-11-10: the own mover's guild (its ADD_OBJ, SET_GUILD), on the desktop chat and the phone's
    this.chatWindow.setGuild((this.world?.self()?.added.player?.guildId ?? this.entry.character.guildId) !== 0);
    // what the party said while the world loaded
    if (this.partyEvents.length > 0) partyHud.handle(this.partyEvents.splice(0));
    if (this.optionWindow !== undefined) this.hud!.element.append(this.optionWindow.frame.element);
    if (this.queryEquipWindow !== undefined) this.hud!.element.append(this.queryEquipWindow.frame.element);
    // before the windows' own Escape (frame.ts), which closes a window only if this one leaves the key to it
    view.addEventListener('keydown', this.onEscape, true);
    // on the canvas: the joystick is an element of its own over it, and its touches never reach it; each press goes to
    // the attack loop as it goes down (OnLButtonDown, OnLButtonDblClk): on a mover, or on the ground, which stops it
    this.tap = new TapToWalk(
      renderer.domElement,
      // custom (owner 2026-12-25, Photo Mode): nothing of the world is pressed: no walk, no target, no menu
      (x, y, groundOnly) => (this.photo.on ? null : this.pick(x, y, groundOnly)), (error) => this.reportOnce(`tap: ${messageOf(error)}`, error),
      (press) => {
        if (this.photo.on) return true;
        // 2026-11-15 (social): any press in the world ends the follow (m_objidTracking = NULL_ID, OnLButtonDown, WndWorld.cpp:6723)
        this.tracking.stop();
        // 2026-11-24 (shop-chat-fixes): and the walk to a seller's shop (a press on a seller starts it again below)
        this.personalShop?.cancelApproach();
        this.stallShop?.cancelApproach(); // custom (owner 2026-12-16, vendor-stall): and to a stall
        // custom (owner 2026-12-16): a chest opens only on a press on the chest itself; any other press ends a walk to one
        const chest = this.chestPressed(press);
        if (chest === null) this.cancelCtrlWalk();
        // 2026-11-15 (housing): a piece being placed takes the press (WndWorld.cpp:6814-6826); a finger's goes to its bar
        if (this.placement?.active === true) {
          if (!press.touch) this.confirmPlacement();
          return true;
        }
        // 2026-11-15 (guild house): a placed piece of the house pressed: selected, and its menu (WndWorld.cpp:7108-7114)
        if (press.mover === null && this.pressGuildPiece()) return true;
        // 2026-11-10: a frozen player (/freeze, DONMOVE_MODE) does nothing with a press (OnLButtonDown, WndWorld.cpp:6729-6730)
        if (isFrozen(this.world?.self())) return true;
        // 2026-11-10: nor a seller with an item up, nor anyone with a shop window open (WndWorld.cpp:6721-6728)
        if (this.personalShop?.blocksWorld === true || this.stallShop?.isOpen === true) return true;
        // 2026-11-10: nor with Jewel Setting open (OnLButtonDown, WndWorld.cpp:6761-6762)
        if (this.jewels?.setting.isOpen === true) return true;
        // 2026-11-05: an armed monster summon takes the press, on the ground it went down on
        if (this.itemWindows?.armed === true) {
          if (press.point !== undefined) this.placeMonster(press.point);
          return true;
        }
        // 2026-12-14 (chest-open): a chest pressed: walked to, and the server opens it on arrival
        if (chest !== null && this.pressCtrl(chest)) return true;
        const pressed = press.mover === null ? undefined : this.world?.movers.get(press.mover);
        this.autoPlay?.onEvent({ kind: 'manualControl' }); // custom (owner 2026-11-15): the player's own press
        // custom (owner 2026-12-16, vendor-stall): a stall's sign, or its figure on open ground: asked for, or walked to
        const stallId = this.stallPressed(press);
        if (stallId !== null) {
          this.autoRun?.stop();
          attackLoop.stop('move');
          if (this.stallShop?.press(stallId) === true) return true;
        }
        // 2026-11-11: a press on a mover (a target, an NPC, a player) ends the auto-run (autoRun.ts)
        if (press.mover !== null) this.autoRun?.stop();
        if (press.mover === null) attackLoop.onGroundPressed(press.double);
        // in the air no NPC menu opens (WndWorld.cpp:7059, !IsFly()): the press goes to the air's selection (Piece 7 M5)
        else if (pressed?.kind === 'npc' && this.world?.self()?.act.isFlying() !== true) this.pressNpc(press.mover);
        // 2026-11-10: a seller's shop asked for (WndWorld.cpp:7019-7048), without Alt; 2026-11-24 (owner): within 20 m of the
        // character at once, farther after a walk to it (personalShop.ts `request`), where Neuz measured from the camera
        else if (pressed?.kind === 'player' && !pressed.isSelf && this.personalShop?.press(press.mover, press.alt) === true) {
          attackLoop.stop('move');
          this.focus?.select(press.mover);
        // 2026-11-15 (social): Z held on a player follows it, not in the air (OnLButtonDown, WndWorld.cpp:7055-7066)
        } else if (pressed?.kind === 'player' && !pressed.isSelf && this.keyboard?.held('KeyZ') === true) {
          if (this.world?.self()?.act.isFlying() !== true) this.startFollow(press.mover);
        } else if (pressed?.kind === 'player' && !pressed.isSelf && (press.alt || (press.touch && this.focus?.targetId === press.mover))) {
          this.pressPlayer(press.mover);
        // 2026-11-30 (fly-follow): CUSTOM, a finger in the air selects a player too (the air's press selects only a killable
        // flier, Decision 5), so that a second tap opens the menu and its Follow; the PC has the right click (OnRButtonUp)
        } else if (pressed?.kind === 'player' && !pressed.isSelf && press.touch && this.world?.self()?.act.isFlying() === true) {
          this.focus?.select(press.mover);
        } else attackLoop.onMoverPressed(press.mover, press.time, press.double, press.ctrl === true);
      },
      (mover) => {
        const pressed = this.world?.movers.get(mover);
        // 2026-11-10: no right click for a seller with an item up (OnRButtonDown, WndWorld.cpp:7157-7158)
        if (this.personalShop?.blocksActions === true) return;
        if (pressed?.kind === 'player' && !pressed.isSelf) this.pressPlayer(mover);
      },
      (time) => attackLoop.onReleased(time), // OnLButtonUp, at the let-go's own time
    );
    // 2026-11-14: m_bLButtonDown, the button held on the world, which ends a held motion (ActionMoverState.cpp:52-60)
    renderer.domElement.addEventListener('pointerdown', this.onWorldButtonDown);
    view.addEventListener('pointerup', this.onWorldButtonUp);
    view.addEventListener('pointercancel', this.onWorldButtonUp);
    this.cameraControls = new CameraControls(renderer.domElement, (dx, dy) => {
      this.photo.manual(); // custom (owner 2026-12-25, Photo Mode): the player's own turn ends a view's swing
      this.backCamera.rotate(dx, dy);
    });
    this.cameraControls.leftTurns = () => this.photo.on;
    // 2026-11-20 (mouse-drag): the mouse's camera in V15's degrees, the wheel's zoom, the right double click's turn behind
    // the character, and the air's Unlock; no zoom while a piece of furniture is placed (OnMouseWheel, WndWorld.cpp:7348)
    this.cameraControls.view = {
      turn: (yaw, up) => { this.photo.manual(); this.backCamera.turn(yaw, up); },
      wheel: (notches) => { this.photo.manual(); this.backCamera.wheel(notches); },
      page: (direction) => { this.photo.manual(); this.backCamera.page(direction); },
      behind: () => {
        const own = this.world?.self();
        if (own !== undefined) this.backCamera.behind(own.act.body.angle);
      },
      unlock: () => this.backCamera.unlock(),
    };
    this.cameraControls.flying = () => this.world?.self()?.act.isFlying() === true;
    this.cameraControls.zoomBlocked = () => this.placement?.active === true;
    // 2026-11-20 (phone-camera-invert): the Option window's "Invert Camera", read at each finger move; 2026-11-21
    // (desktop-camera-invert): and at each mouse camera drag
    this.cameraControls.invert = () => ({ up: this.gameOptions.invertCameraUp, turn: this.gameOptions.invertCameraTurn });
    // 2026-11-15 (housing): the furniture core's placing and its input (a finger's touches are its own while it runs)
    const services = this.services!;
    const placement = new FurniturePlacement({
      scene: this.stage!.scene,
      camera: () => this.stage?.camera,
      ground: () => this.stage?.ground(),
      mpu: () => this.stage?.manifest.mpu ?? 4,
      data: this.data!,
      load: loadDropModel(services),
      collision: (model) => loadCollisionMesh(services.store, model),
      red: () => services.textures.acquire(RED_TEXTURE).catch(() => null),
      releaseRed: () => services.textures.release(RED_TEXTURE),
      others: (except) => this.ctrlModels?.boxes(except) ?? [],
      landAttr: (x, z) => this.ground.landAttr(x, z),
    });
    this.placement = placement;
    this.placementControls = new PlacementControls(placement, renderer.domElement, doc.defaultView ?? window, {
      confirm: () => this.confirmPlacement(),
      cancel: () => this.endPlacement(),
    }, () => isPhone(doc), doc);
    this.hud!.element.append(this.placementControls.bar);
    this.papering = new RoomPapering(this.stage!.scene, services.textures);
    this.papering.set(this.paperingState);
    // 2026-11-11: the mouse over the world, for its cursor (`updateCursor`)
    renderer.domElement.addEventListener('pointermove', this.onWorldHover);
    renderer.domElement.addEventListener('pointerleave', this.onWorldLeave);
    // 2026-11-30 (blinkpool): and over the whole screen, windows too, for Blinkpool's point (`blinkPoint`)
    this.element.addEventListener('pointermove', this.onMousePoint);
    // Piece 7 M5: in the air the right drag steers (ControlFlying's mouse, mode 0)
    this.cameraControls.steer = (dx, dy) => {
      if (this.world?.self()?.act.isFlying() !== true) return false;
      this.flightMouse.dx += dx;
      this.flightMouse.dy += dy;
      return true;
    };
    this.mark = new MoveMark(this.stage!.scene);
    this.ownMover = new OwnMover(this.session, this.entry.clock, this.mark);
    doc.addEventListener('visibilitychange', this.onVisibility);
    view.addEventListener('blur', this.onBlur);
    this.wasTurned = isTurned(doc);
    view.addEventListener('resize', this.onResize);
    // 2026-11-15: the game's screen never scrolls, a focused text box's scroll into view included (hud/scrollPin.ts)
    this.scrollPin?.dispose();
    this.scrollPin = pinScroll(this.element);
    view.addEventListener('keydown', this.onKeyDown);
    view.addEventListener('keyup', this.onKeyUp);
    this.lastTime = performance.now();
    this.loadClock?.settle();
    this.loadClock = undefined;
    this.simulationClock = new SimulationClock((steps, now) => this.simulate(steps, now), () => this.paused || this.over);
    this.simulationClock.onLost = (steps) => this.world?.skipSteps(steps);
    // `ready()` resolves at the end of the first frame (`frame`), once the camera is placed and the world drawn
    renderer.setAnimationLoop((now) => this.frame(now));
    void this.makePortrait();
    // custom (owner 2026-12-17): the arena's world is drawn: tell the World (its ready barrier waits for everyone)
    this.arenaWorldShown = this.worldId === ARENA_6V6_WORLD;
    this.arenaLoaded();
  }

  /**
   * The face of the status window (`renderPortrait`): the own look, loaded for it alone, in the first frame of its standing
   * motion, drawn once with the page's renderer and let go. What cannot be had leaves the face box empty, said once.
   */
  private portraitGeneration = 0;
  /** Custom (owner 2026-12-02): the face's own, so that a newer face (live or still) wins over an older one. */
  private facePortraitGeneration = 0;
  private readonly newestPreview = latestOnly<HTMLCanvasElement>();
  /**
   * Custom (owner 2026-12-02, char-anim-mail): the animated face and body (render/livePortrait.ts), made at their first
   * use; each holds a model only while its window is open with its Video page option on (`syncLivePortraits`).
   */
  private faceLive: LivePortrait | undefined;
  private bodyLive: LivePortrait | undefined;
  /** Custom (2026-12-02): a live model is loading, and the window's opening asked for one already (asked once an opening). */
  private readonly liveLoad = { face: { loading: false, asked: false }, body: { loading: false, asked: false } };
  private async makePortrait(inventory = false): Promise<void> {
    const stageGeneration = this.stageGeneration;
    const generation = inventory ? ++this.portraitGeneration : ++this.facePortraitGeneration;
    const currentGeneration = (): number => (inventory ? this.portraitGeneration : this.facePortraitGeneration);
    const self = this.world?.self();
    const services = this.services!;
    const data = this.data!;
    const equipment = inventory && this.own?.inventory ? this.own.equipmentObjectIds.map((id) => this.own!.inventory!.get(id)?.itemId ?? 0) : this.entry.character.equipment;
    const look = self === undefined ? null : lookOf(self, data, equipment);
    if (look === null) return;
    const report = (message: string): void => this.reportOnce(`portrait: ${message}`, new Error(message));
    // custom (owner 2026-12-02): with the window's Animation option on, the model is kept and played (`LivePortrait`)
    const load = this.liveLoad[inventory ? 'body' : 'face'];
    const liveWanted = (): boolean => this.liveWanted(inventory);
    if (liveWanted()) load.loading = true;
    try {
      const model = await loadMoverModel(services)(look, report);
      const held = inventory ? await loadHeldItems(services, data)(look, report) : [];
      const release = (): void => {
        for (const item of held) { item.item.removeFromParent(); item.release(); }
        model.release();
      };
      let kept = false;
      try {
        for (const item of held) attachHeld(model, item.item, item.slot);
        const key = look.motion(Mti.STAND);
        const motion = key === null ? null : await loadMotion(services, key);
        if (this.over || stageGeneration !== this.stageGeneration) return;
        // the picture comes back after its asynchronous read (Piece 6 M5): the screen may have ended meanwhile, and a newer
        // picture started meanwhile wins over this one
        const gone = (): boolean => this.over || stageGeneration !== this.stageGeneration || generation !== currentGeneration();
        if (gone()) return;
        if (liveWanted()) {
          // custom (owner 2026-12-02): the live portrait takes the model (and lets it go with the window or the option)
          const live = this.livePortrait(inventory);
          live.show(model, motion, release);
          kept = true;
          if (inventory) this.inventoryWindow?.setPreview(live.canvas);
          else this.hud?.status.setPortrait(live.canvas);
        } else if (inventory) {
          const canvas = await this.newestPreview(renderPortrait(this.page!.renderer, model, motion, this.element.ownerDocument, true));
          if (canvas !== null && !gone()) this.inventoryWindow?.setPreview(canvas);
        } else {
          const canvas = await renderPortrait(this.page!.renderer, model, motion, this.element.ownerDocument);
          if (!gone()) this.hud?.status.setPortrait(canvas);
        }
      } finally {
        if (!kept) release();
      }
    } catch (error) {
      if (!this.over) report(messageOf(error));
    } finally {
      if (generation === currentGeneration()) load.loading = false;
    }
  }

  /**
   * Custom (owner 2026-12-02): whether the face (the status window open) or the body (the bag open) is to be animated:
   * its window open and its Video page option on.
   */
  private liveWanted(inventory: boolean): boolean {
    return inventory
      ? this.gameOptions.inventoryAnimation && this.inventoryWindow?.frame.isOpen === true
      : this.gameOptions.statusAnimation && this.hud?.status.frame.isOpen === true;
  }

  /** Custom (owner 2026-12-02): the face's or the body's live portrait, made at its first use. */
  private livePortrait(inventory: boolean): LivePortrait {
    const doc = this.element.ownerDocument;
    const report = (error: unknown): void => this.reportOnce(`portrait: ${messageOf(error)}`, error);
    if (inventory) return (this.bodyLive ??= new LivePortrait(doc, BODY_VIEW, report));
    return (this.faceLive ??= new LivePortrait(doc, FACE_VIEW, report));
  }

  /**
   * Custom (owner 2026-12-02, each frame): a live portrait whose window closed or whose option went off lets its model go
   * (nothing more is stepped or drawn for it); a window open with its option on and no model asks for one, once an
   * opening (any path that opens the bag, not only those that make its picture); a shown one draws its frame.
   */
  private syncLivePortraits(now: number): void {
    const renderer = this.page?.renderer;
    for (const inventory of [false, true]) {
      const live = inventory ? this.bodyLive : this.faceLive;
      const load = this.liveLoad[inventory ? 'body' : 'face'];
      const open = inventory ? this.inventoryWindow?.frame.isOpen === true : this.hud?.status.frame.isOpen === true;
      if (!open) load.asked = false;
      if (!this.liveWanted(inventory)) {
        if (live?.shown === true) live.clear();
        continue;
      }
      if (live?.shown !== true) {
        if (!load.loading && !load.asked) {
          load.asked = true;
          void this.makePortrait(inventory);
        }
        continue;
      }
      // 2026-12-07 (render-fixes): not while the WebGL context is gone or its textures are loading again (`renderStage`)
      if (renderer !== undefined && this.page!.recovery.ready()) live.draw(renderer, now);
    }
  }

  /** Custom (owner 2026-12-02): the live portraits' motions a frame on, each world step (their windows open only). */
  private stepLivePortraits(): void {
    if (this.faceLive?.shown === true) this.faceLive.step();
    if (this.bodyLive?.shown === true) this.bodyLive.step();
  }

  /**
   * 2026-11-05: the sex change's preview (`CWndChangeSex::OnDraw`, WndChangeFace.cpp:131-244): the other sex's head with
   * the face `face`, the player's hair mesh and weapons, the first frame of GenStand2 (a female model) or GenStand (a male
   * one, which has no GenStand2), drawn once; null when it cannot be had.
   */
  private async sexChangePreview(face: number): Promise<HTMLCanvasElement | null> {
    const player = this.world?.self()?.added.player;
    const services = this.services, data = this.data, page = this.page;
    if (player === undefined || services === undefined || data === undefined || page === undefined) return null;
    const own = this.own;
    const equipment = own?.inventory ? own.equipmentObjectIds.map((id) => own.inventory!.get(id)?.itemId ?? 0) : [];
    const look = sexChangeLook(player.sex, player.hairMesh, face, ownWorn(equipment, data), data);
    const male = player.sex === 0; // SEX_MALE: the female model is shown
    const report = (message: string): void => this.reportOnce(`sex change preview: ${message}`, new Error(message));
    try {
      const model = await loadMoverModel(services)(look, report);
      const held = await loadHeldItems(services, data)(look, report);
      try {
        for (const item of held) attachHeld(model, item.item, item.slot);
        const key = look.motion(male ? MTI_STAND2 : Mti.STAND);
        const motion = key === null ? null : await loadMotion(services, key);
        if (this.over) return null;
        return await renderPreview(page.renderer, model, motion, this.element.ownerDocument, {
          width: 150, height: 130, scale: 4.5, turn: 0, drop: male ? -5.6 : -5.8,
        });
      } finally {
        for (const item of held) { item.item.removeFromParent(); item.release(); }
        model.release();
      }
    } catch (error) {
      if (!this.over) report(messageOf(error));
      return null;
    }
  }

  /**
   * 2026-11-05: an item the bag keeps put and draws faded (`IsUsingItem`, WndItemCtrl.cpp:472-487): any piece held by a
   * window, or with the safe upgrade's die flag every piece.
   */
  private bagHeld(objectId: number): boolean {
    const held = this.bagReserved.get(objectId) ?? 0;
    if (held === 0) return false;
    return !this.bagDieFlag || held >= (this.own?.inventory?.get(objectId)?.count ?? 0);
  }

  /**
   * 2026-11-05: the buff wings (`CMover::Process`, Mover.cpp:3738-3754): every 1.1 s, a mover with the item buff of the
   * Wings of an Angel (10223) or the Cupid Wings (6319) gets XI_NAT_WINGANGEL01 on its back, which follows its back
   * point turned as it is (`CSfxRotate`) and goes with the buff.
   */
  private syncBuffWings(now: number): void {
    const world = this.world;
    if (world === undefined || now - this.lastWingCheck < WING_CHECK_MS) return;
    this.lastWingCheck = now;
    const nowMs = world.nowMs();
    for (const [id, mover] of world.movers) {
      const on = mover.buffs.list(nowMs).some((b) => b.buffType === 0 && BUFF_WINGS.has(b.id));
      if (!on) {
        this.wingEffects.delete(id);
        continue;
      }
      if (this.wingEffects.has(id)) continue;
      const at = this.views?.backAt(id) ?? null;
      if (at === null) continue; // its model is still loading: the next look
      this.wingEffects.add(id);
      this.effects?.play({
        xi: XI_NAT_WINGANGEL01, pos: at, whileTrue: () => this.wingEffects.has(id),
        place: () => {
          const pos = this.views?.backAt(id) ?? null;
          const angle = this.world?.movers.get(id)?.act.body.angle;
          return pos === null || angle === undefined ? null : { pos, angle: -angle };
        },
      });
    }
    for (const id of this.wingEffects) if (!world.movers.has(id)) this.wingEffects.delete(id);
  }

  /**
   * 2026-11-10: a bag item double-clicked (or tapped) while the Summon Angel window is open: a stone goes in, any other use
   * says TID_GAME_TRADELIMITUSING (CWndInventory::OnChildNotify, WndField.cpp:2146-2160, :2548-2552). False when it is shut.
   */
  private summonAngelUse(objectId: number): boolean {
    if (this.summonAngel?.isOpen !== true) return false;
    if (!this.summonAngel.take(objectId)) this.say('TID_GAME_TRADELIMITUSING');
    return true;
  }

  /**
   * 2026-11-10: MMI_SUMMON_ANGEL (WndWorld.cpp:4783-4872): refused while the trade or a shop is open (the repair, beauty
   * shop, bank, post and guild bank windows of its checks are not the browser's yet) and while it is open; else the bag
   * and the window.
   */
  private openSummonAngel(): void {
    // 2026-11-15: and the Guild Safebox (WndWorld.cpp:4840-4846)
    // 2026-11-15: and the beauty windows (:4808-4819)
    if (this.tradeHud?.windowOpen === true || this.shopWindow?.frame.isOpen === true || this.guildBankHud?.isOpen === true ||
      this.beautyShop?.isOpen === true) {
      this.say('TID_GAME_TRADENOTSUMMONANGEL');
      return;
    }
    if (this.summonAngel?.isOpen === true) {
      this.say('TID_GAME_SUMMONANGELUSING');
      return;
    }
    this.summonAngel?.open();
  }

  /**
   * 2026-11-10: the own angel's EXP percent (`( m_nAngelExp * 100 ) / maxExp`, WndWorld.cpp:9247-9266), of the angel buff
   * `itemId` (or whichever the player has); null without an angel buff.
   */
  private ownAngelPercent(itemId?: number): number | null {
    const world = this.world, data = this.data, self = world?.self();
    if (world === undefined || data === undefined || self === undefined) return null;
    const buff = self.buffs.list(world.nowMs())
      .find((b) => b.buffType === 0 && isAngelBuff(data.itemProps.get(b.id)) && (itemId === undefined || b.id === itemId));
    if (buff === undefined) return null;
    const target = angelTarget(data.itemProps.get(buff.id)?.adjParams?.[0] ?? 100, this.angelInfo.level, data.exp);
    return angelPercent(this.angelInfo.exp, target);
  }

  /** 2026-11-10: the angel buff's item of a player in view (`HasBuffByIk3( IK3_ANGEL_BUFF )` and `IsPlayer()`), or null. */
  private angelItemOf(mover: Mover, now: number): number | null {
    if (mover.added.player === undefined || this.data === undefined) return null;
    const props = this.data.itemProps;
    const buff = mover.buffs.list(now).find((b) => b.buffType === 0 && isAngelBuff(props.get(b.id)) && ANGELS.has(b.id));
    return buff?.id ?? null;
  }

  /**
   * 2026-11-10: a rules step of the angels (`CMover::Process`'s angel, `AngelMoveProcess`, Mover.cpp:3560-3627,
   * :3972-4021): each player's angel made, moved and sparkling.
   */
  private stepAngels(world: WorldState): void {
    const now = world.nowMs();
    const players = [...world.movers.values()].map((mover) => ({
      id: mover.objectId, pos: mover.act.body.pos, speed: mover.act.body.speed, angelItem: this.angelItemOf(mover, now),
    }));
    this.angelFollowers.step(players, (id, angel, itemId) => {
      const owner = world.movers.get(id), kind = ANGELS.get(itemId)?.particle;
      if (owner === undefined || kind === undefined) return;
      createAngelParticle(this.petParticles, { angle: owner.act.body.angle, angleX: owner.act.angleX, y: owner.act.body.pos[1] }, angel, kind);
    });
  }

  /** 2026-11-10: the angels the layer draws: each one's place, its player's turn and its model; none of an invisible player. */
  private angelsShown(world: WorldState): Map<number, AngelShown> {
    const shown = new Map<number, AngelShown>();
    for (const [id, angel] of this.angelFollowers.all()) {
      const mover = world.movers.get(id), model = ANGELS.get(angel.itemId)?.model;
      if (mover === undefined || model === undefined || isInvisible(mover)) continue;
      shown.set(id, { pos: angel.pos, angle: mover.act.body.angle, model });
    }
    return shown;
  }

  /**
   * 2026-11-10: the angels' gauges (RenderHP's RenderAngelStatus, for the own player and the party's members in view,
   * WndWorld.cpp:1009-1041): the own angel's EXP; a member's, whose EXP Neuz does not know, the background alone.
   */
  private angelGaugesShown(world: WorldState): Map<number, { pos: Vec3; scale: number; fill: number | null }> {
    const shown = new Map<number, { pos: Vec3; scale: number; fill: number | null }>();
    const self = world.self();
    for (const [id, angel] of this.angelFollowers.all()) {
      const mover = world.movers.get(id);
      if (mover === undefined || isInvisible(mover)) continue;
      const isSelf = mover === self;
      const member = !isSelf && mover.added.player !== undefined && this.party.members.some((slot) => slot.playerId === mover.added.player!.playerId);
      if (!isSelf && !member) continue;
      const percent = isSelf ? this.ownAngelPercent(angel.itemId) : null;
      shown.set(id, { pos: angel.pos, scale: mover.added.scale, fill: percent === null ? null : percent / 100 });
    }
    return shown;
  }

  /**
   * 2026-11-05: a bag item double-clicked (or its Use or Equip; `tap` a phone's tap on it) while an Upgrade Specialist
   * window is open goes in it; 2026-11-10 a jewel window takes its kind (WndField.cpp:2288-2350), 2026-11-11 an item NPC
   * window its kinds (:2151-2289), the bag refusing the rest (:2552-2584). 2026-12-03 (owner): never a worn item: the
   * equipment's double-click and the phone's Unequip take it off, as Neuz's (items/bagIntoWindow.ts). False when the bag
   * uses the item as it would.
   */
  private takeIntoUpgradeWindow(objectId: number, shift = false, tap = false): boolean {
    return takeIntoItemWindow(this.bagWindows(), this.own, objectId, { shift, tap },
      (tid) => this.sayRefusal({ kind: 'say', tid }));
  }

  /** The windows a bag press goes into (`takeIntoUpgradeWindow`). */
  private bagWindows(): ItemWindowsOpen {
    return {
      safety: this.upgradeNpc?.safety, piercing: this.upgradeNpc?.piercing, awaken: this.awaken, // custom (owner 2026-11-19)
      transfer: this.transfers, // custom (owner 2026-12-21)
      combine: this.combine, // custom (owner 2026-12-29)
      jewels: this.jewels, itemNpc: this.itemNpc,
    };
  }

  /**
   * 2026-11-26 (wing cape cards, custom): how a player's wing cape glows: the own cape's from its slots in the bag, another
   * player's from the cape's `m_aEquipInfo[PARTS_CLOAK].nOption` (bits 8-15, `wingGlowFromOption`); none while
   * invisible, as the weapons' glow.
   */
  private wingGlowOfMover(mover: Mover, accepts: (itemId: number) => boolean = isWingCapeId): WingGlowLevel {
    const player = mover.added.player;
    if (player === undefined || isInvisible(mover)) return NO_WING_GLOW; // 2026-12-03 (skill-states): Dark Illusion too
    // 2026-11-27 (display-options): the Video page's Item effect checks: none of the wisps is then stepped or drawn
    if (!(mover.isSelf ? this.gameOptions.myItemGlow : this.gameOptions.othersItemGlow)) return NO_WING_GLOW;
    if (mover.isSelf) {
      const item = this.own?.inventory?.get(this.own.equipmentObjectIds[PARTS_CLOAK] ?? NULL_ID);
      return item !== undefined && accepts(item.itemId) ? wingGlowOf(item.piercing ?? []) : NO_WING_GLOW;
    }
    const worn = player.worn.find((w) => w.part === PARTS_CLOAK);
    return worn !== undefined && accepts(worn.itemId) ? wingGlowFromOption(worn.option ?? 0) : NO_WING_GLOW;
  }

  /**
   * 2026-11-09: the glow's frames (`CreateParticle` runs once a drawn frame): one a rules step, for the players in view
   * holding a weapon, with each weapon's option (the own items' from the bag, the others' `m_aEquipInfo[].nOption`).
   */
  private tickGlows(steps: number): void {
    const world = this.world, views = this.views, data = this.data;
    if (world === undefined || views === undefined || data === undefined) return;
    // 2026-11-27 (display-options): the Video page's Item effect checks (V15's slider at 0: no glow, ModelObject.cpp:1252);
    // with both off, one last empty tick ends the glow shown, and then nothing is looked at
    const mine = this.gameOptions.myItemGlow, others = this.gameOptions.othersItemGlow;
    if (!mine && !others) {
      if (this.glowsShown) { this.weaponGlows.tick([]); this.setGlows.tick([]); }
      this.elementWeapons = [];
      this.glowsShown = false;
      return;
    }
    this.glowsShown = true;
    if (steps <= 0) return;
    // 2026-11-27 (weapon glow): the weapons that glow, worked out once for the frame's steps (the movers do not change
    // between them); another player's only for the nearest `GLOW_LIMITS` holding a glowing weapon, the own always
    const found: Array<[id: number, weapons: GlowingWeapon[], rank: number, element: ElementWeapon[]]> = [];
    for (const [id, mover] of world.movers) {
      const player = mover.added.player;
      if (player === undefined || isInvisible(mover)) continue; // 2026-12-03 (skill-states): Dark Illusion too
      if (!(mover.isSelf ? mine : others)) continue;
      const held = views.heldWeapons(id, WEAPON_GLOW_RANGE); // 2026-11-27: drawn, and near
      if (held.length === 0) continue;
      const glowing: GlowingWeapon[] = [];
      const element: ElementWeapon[] = [];
      for (const { hand, object, twin } of held) {
        const part = hand === 'right' ? PARTS_RWEAPON : PARTS_LWEAPON;
        // 2026-12-16 (weapon fashion, custom): a fashion shown over the weapon glows in its place; owner 2026-12-26: with
        // the weapon's own glow, which goes over to the fashion (`handGlow`, `handElementLook`)
        const over = hand === 'right' ? FASHION_MAIN : FASHION_OFF;
        let itemId: number | undefined, fashion: { itemId: number; flag?: number } | undefined, option: WeaponOption;
        if (mover.isSelf) {
          const item = this.own?.inventory?.get(this.own.equipmentObjectIds[part] ?? NULL_ID);
          itemId = item?.itemId;
          fashion = this.own?.inventory?.get(this.own.equipmentObjectIds[over] ?? NULL_ID);
          option = { upgrade: item?.abilityOption ?? 0, element: item?.resist ?? 0, elementLevel: item?.resistOption ?? 0 };
        } else {
          const worn = player.worn.find((w) => w.part === part);
          itemId = worn?.itemId;
          fashion = player.worn.find((w) => w.part === over);
          option = weaponOption(worn?.option ?? 0);
        }
        const prop = itemId === undefined ? undefined : data.itemProps.get(itemId);
        const shownOver = fashionIn(fashion, data.itemProps);
        // custom (owner 2026-12-26, element glow revamp): a weapon with an element shows its sheen and its element's
        // effects (render/elementGlow.ts) in the old glow's place; one without keeps the glow below
        const look = handElementLook(prop, option, shownOver);
        if (look !== null) { element.push({ object, look }); continue; }
        if (twin) continue; // a yoyo's copy: the upgrade glow is on the right yoyo alone, as before
        const glow = handGlow(prop, option, shownOver);
        if (glow !== null) glowing.push({ object, glow });
      }
      if (glowing.length > 0 || element.length > 0) found.push([id, glowing, mover.isSelf ? -1 : views.rankOf(id), element]);
    }
    const limit = GLOW_LIMITS[this.pointerKind()][this.gameOptions.crowd] + (found.some(([, , rank]) => rank < 0) ? 1 : 0);
    if (found.length > limit) found.sort((a, b) => a[2] - b[2]);
    const kept = found.slice(0, limit);
    this.elementWeapons = kept.flatMap(([, , , element]) => element);
    const weapons = kept.filter(([, glowing]) => glowing.length > 0).map(([id, glowing]): [number, GlowingWeapon[]] => [id, glowing]);
    for (let i = 0; i < Math.min(steps, 4); i++) this.weaponGlows.tick(weapons);
    this.tickSetGlows(mine, others);
  }

  /**
   * 2026-12-18 (weapon fashion, custom): the black skins' smoke strands, once a drawn frame, with the weapon glow's Item
   * effect checks and limits: the own always, another's only for the nearest `GLOW_LIMITS` near and drawn holding one.
   * With both checks off, the strands out finish fading and no more come.
   */
  private tickSmoke(world: WorldState, views: MoverViews, dt: number, camera: Camera): void {
    const smoke = this.weaponSmoke;
    if (smoke === undefined) return;
    const mine = this.gameOptions.myItemGlow, others = this.gameOptions.othersItemGlow;
    const found: Array<[weapons: Object3D[], rank: number]> = [];
    if (mine || others) {
      for (const [id, mover] of world.movers) {
        if (mover.added.player === undefined || isInvisible(mover) || !(mover.isSelf ? mine : others)) continue;
        const weapons = views.smokingWeapons(id, WEAPON_GLOW_RANGE);
        if (weapons.length > 0) found.push([weapons, mover.isSelf ? -1 : views.rankOf(id)]);
      }
    }
    const limit = GLOW_LIMITS[this.pointerKind()][this.gameOptions.crowd] + (found.some(([, rank]) => rank < 0) ? 1 : 0);
    if (found.length > limit) found.sort((a, b) => a[1] - b[1]);
    smoke.update(found.slice(0, limit).flatMap(([weapons]) => weapons), dt, camera);
  }

  /**
   * 2026-12-15 (armor glow): the worn sets that glow, with the same Item effect checks and limits as the weapons': the own
   * always, another's only for the nearest `GLOW_LIMITS` of those near. A set's level is its smallest upgrade (the own
   * items' from the bag, the others' `m_aEquipInfo[].nOption & 0xFF`).
   */
  private tickSetGlows(mine: boolean, others: boolean): void {
    const world = this.world, views = this.views;
    if (world === undefined || views === undefined) return;
    const found: Array<[mover: SetMover, rank: number]> = [];
    for (const [id, mover] of world.movers) {
      const player = mover.added.player;
      if (player === undefined || isInvisible(mover)) continue;
      if (!(mover.isSelf ? mine : others)) continue;
      const upgrades = SET_PARTS.map((part) => {
        if (mover.isSelf) return this.own?.inventory?.get(this.own.equipmentObjectIds[part] ?? NULL_ID)?.abilityOption;
        const worn = player.worn.find((w) => w.part === part);
        return worn === undefined ? undefined : (worn.option ?? 0) & 0xff;
      });
      const level = setItemLevel(upgrades);
      if (level === 0) continue;
      const bones = views.setBones(id, WEAPON_GLOW_RANGE);
      if (bones !== null) found.push([{ objectId: id, level, bones }, mover.isSelf ? -1 : views.rankOf(id)]);
    }
    const limit = GLOW_LIMITS[this.pointerKind()][this.gameOptions.crowd] + (found.some(([, rank]) => rank < 0) ? 1 : 0);
    if (found.length > limit) found.sort((a, b) => a[1] - b[1]);
    this.setGlows.tick(found.slice(0, limit).map(([mover]) => mover));
  }

  /** The bag's Penya -> Perin uses left today, as the World counts them (vipBagUses.ts). */
  private perinUsesLeft(): number | null | undefined {
    return this.vipBagUses.left('perin', vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0), performance.now());
  }

  /**
   * 2026-11-10: "You cannot use items while trading." (TID_GAME_TRADELIMITUSING, WndField.cpp:2541-2547, :2862-2876): true,
   * with the line, while the trade window is open.
   */
  private tradeLimit(): boolean {
    if (this.tradeHud?.windowOpen !== true) return false;
    this.say('TID_GAME_TRADELIMITUSING');
    return true;
  }

  /** 2026-11-10: the traded count a bag stack shows less (only a stack shows a count in Neuz, `dwPackMax > 1`). */
  private tradeExtraShown(objectId: number): number {
    const extra = this.tradeHud?.extraOf(objectId) ?? 0;
    if (extra === 0) return 0;
    const item = this.own?.inventory?.get(objectId);
    return (this.data?.itemProps.get(item?.itemId ?? -1)?.packMax ?? 1) > 1 ? extra : 0;
  }

  /** 2026-11-10: a trade slot's tooltip (`PutToolTip_Item`, flag 0, WndTradeCtrl.cpp:67-75), or none. */
  private showTradeTooltip(item: InventoryItem | null, anchor: HTMLElement | null): void {
    this.tradeTooltip?.remove();
    this.tradeTooltip = null;
    const window = this.tradeHud?.window.frame.element;
    if (item === null || anchor === null || window === undefined || this.data === undefined) return;
    const doc = this.element.ownerDocument;
    const ctx = ownTooltipContext(this.own, item, 'other');
    const tooltip = createItemDetails(doc, this.hudArt!, this.data, item, this.data.itemProps.get(item.itemId), ctx);
    tooltip.classList.add('hud-trade-tooltip');
    window.append(tooltip);
    positionItemDetails(tooltip, anchor, doc);
    this.tradeTooltip = tooltip;
  }

  /** 2026-11-10 (bank-mail): a bank's item tooltip (`PutToolTip_Item( ..., APP_INVENTORY )`, WndItemCtrl.cpp:212-245), or none. */
  private showBankTooltip(item: InventoryItem | null, anchor: HTMLElement | null, host: HTMLElement | null): void {
    this.bankTooltip?.remove();
    this.bankTooltip = null;
    if (item === null || anchor === null || host === null || this.data === undefined) return;
    const doc = this.element.ownerDocument;
    const tooltip = createItemDetails(doc, this.hudArt!, this.data, item, this.data.itemProps.get(item.itemId), ownTooltipContext(this.own, item, 'other'));
    tooltip.classList.add('hud-trade-tooltip');
    host.append(tooltip);
    positionItemDetails(tooltip, anchor, doc);
    this.bankTooltip = tooltip;
  }

  /**
   * 2026-12-02 (owner, phone-items): the phone's item card (hud/phoneItemCard.ts): `item`'s tooltip by `anchor` as the
   * window's tooltip is (`extra`: the private shop's price), with `buttons`; null hides it.
   */
  private showItemCard(item: InventoryItem | null, anchor: HTMLElement | null, buttons: readonly CardButton[], extra?: Partial<TooltipContext>): void {
    if (item === null || anchor === null || this.data === undefined || this.hudArt === undefined) { this.phoneCard?.hide(); return; }
    const doc = this.element.ownerDocument;
    this.phoneCard ??= new PhoneItemCard(doc, this.hudArt);
    const context: TooltipContext = { ...ownTooltipContext(this.own, item, 'other'), ...extra };
    this.phoneCard.show(createItemDetails(doc, this.hudArt, this.data, item, this.data.itemProps.get(item.itemId), context), anchor, buttons);
  }

  /** 2026-11-17: a bag icon's tooltip of words over `anchor` (`g_toolTip.PutToolTip`), or none. */
  private showPocketText(text: string | null, anchor: HTMLElement | null, host: HTMLElement | null): void {
    this.pocketTooltip?.remove();
    this.pocketTooltip = null;
    if (text === null || anchor === null || host === null || this.hudArt === undefined) return;
    const doc = this.element.ownerDocument;
    const tooltip = createTooltip(doc, this.hudArt, [[{ text, color: 0x000000 }]]);
    tooltip.classList.add('hud-trade-tooltip', 'hud-bagex-tooltip');
    host.append(tooltip);
    positionItemDetails(tooltip, anchor, doc);
    this.pocketTooltip = tooltip;
  }

  /**
   * 2026-11-17: the Backpack each frame: drawn live, and closed as one of the windows whose `OnInitialUpdate` destroys it opens
   * (the bank, an NPC shop, a private shop, the guild bank, the trade, the post: WndBank.cpp:50, WndShop.cpp:771,
   * WndVendor.cpp:95, WndGuildBank.cpp:92, WndField.cpp:9000, :13822).
   */
  private updatePocket(): void {
    const pocketHud = this.pocketHud;
    if (pocketHud === undefined) return;
    const closers = [
      this.bankHud?.isOpen === true, this.shopWindow?.frame.isOpen === true, this.personalShop?.isOpen === true,
      this.guildBankHud?.isOpen === true, this.tradeHud?.windowOpen === true, this.postHud?.isOpen === true,
    ];
    if (closers.some((open, i) => open && this.pocketClosers[i] !== true)) pocketHud.close();
    this.pocketClosers = closers;
    pocketHud.update();
  }

  /** 2026-11-05: a window holds a bag item, or lets it go (`SetExtra`): the bag draws it faded and keeps it put. */
  private reserveItem(objectId: number, on: boolean): void {
    const count = (this.bagReserved.get(objectId) ?? 0) + (on ? 1 : -1);
    if (count > 0) this.bagReserved.set(objectId, count);
    else this.bagReserved.delete(objectId);
    if (this.own) this.inventoryWindow?.update(this.own, true);
  }

  /** custom (owner 2026-12-18, Lock Item): a bag item the owner locked is not sold: said once, and true. */
  private lockedItemRefused(id: number): boolean {
    if (!isItemLocked(this.own?.inventory?.get(id))) return false;
    this.hud?.messages.add(LOCKED_ITEM_TEXT, this.data?.texts.get('TID_GAME_LACKSPACE')?.color ?? 0xffffffff);
    return true;
  }

  /**
   * custom (owner 2026-12-17): a fashion slot's check in the inventory: the choice kept, and every player in view dressed
   * again (the same swap as a change of worn items, `MoverViews.refresh`), with the inventory's picture of the own character.
   */
  private setFashion(part: number, on: boolean): void {
    if (on === fashionShown(part)) return;
    setFashionShown(part, on);
    for (const mover of this.world?.movers.values() ?? []) if (mover.kind === 'player') this.views?.refresh(mover);
    if (this.inventoryWindow?.frame.isOpen === true) void this.makePortrait(true);
  }

  /**
   * The changes in view since the last call, to the views and the name tags, and what the combat and own messages
   * played to the effects and the damage numbers (`play`). The focus heard of the movers that left as their DEL_OBJ came
   * (`apply`).
   */
  private syncViews(): void {
    const world = this.world!;
    const data = this.data!;
    const changes = world.takeChanges();
    this.countDropped(changes.dropped);
    this.views!.sync(changes, world.movers);
    for (const objectId of changes.removed) this.guildCombatBook.forget(objectId);
    this.tags!.sync(changes, world.movers, this.tagOf);
    this.play(changes);
  }

  /**
   * Drawing events the world dropped untaken (`WorldChanges.dropped`: the page was hidden while the fight went on): counted
   * in the session's stats, and named once on the overlay, as an own inventory that could not be read is (Ruling R1).
   */
  private countDropped(dropped: number): void {
    if (dropped === 0) return;
    this.session.countDroppedEvents(dropped);
    const message = 'world: drawing events were dropped untaken (the page was hidden)';
    if (this.reported.has(message)) return;
    this.reported.add(message);
    this.page?.overlay.error(message);
  }

  /**
   * What the combat and own events show (`playCombatEvent`, `playOwnEvent`): the effects, the damage numbers once their
   * layer is up, and the movers' flashes and shakes. A message's events are played at the start of the frame after it,
   * before any rules step, so the movers are where the handler found them; a step's (a swing's hit frame: `spark`,
   * `attackerHit`) right after that step (`step`), so that its effect starts on its hit's step, as `CreateSfx` in the
   * attacker's `Process` starts it. The test hooks are told what was played (`playedSoFar`): the effects asked for, the
   * numbers added to their layer, and the swings started, with the motion each mover swings with as its event is played,
   * before any step of the frame; each with the rules steps run so far, which puts a hit frame's spark (played in its
   * step) and a DAMAGE's number (played in a frame after the message) in order.
   */
  private play(changes: WorldChanges): void {
    this.hud?.play(changes.combat, changes.own, this.own);
    this.autoPlayChanges(changes); // custom (owner 2026-11-15)
    this.playPets(changes); // pets R1
    for (const event of changes.own) {
      if (event.kind === 'quest') this.playQuest(event.change);
      else if (event.kind === 'speed') this.flightSpeed = event.shown; // Piece 7 M5
      else if (event.kind === 'skillLevelSet') {
        // 2026-11-10: OnCmdSetSkillLevel (DPClient.cpp:13539-13546): TID_GAME_SKILLLEVELUP in TID_GAME_REAPSKILL's colour
        const entry = this.data?.texts.get('TID_GAME_SKILLLEVELUP');
        const name = this.data?.skills.get(event.skill)?.name;
        if (entry !== undefined && name !== undefined) {
          this.chatWindow?.append('system', '', formatText(entry.text, [name, event.level]), undefined, this.data?.texts.get('TID_GAME_REAPSKILL')?.color);
        }
      }
    }
    // Piece 7 M5: the own mover took off (MODE_FLY: the focus goes, ActionMoverMsg.cpp:1084-1089) or entered flying
    // (PLAYERBEHAVIOR2 once), or landed (the phone's flight controls are let go: `endPhoneFlight`)
    const flier = this.world?.self();
    for (const event of changes.combat) {
      if (event.kind !== 'flight') continue;
      if (event.flying) this.sounds?.flightMusic(event.moverId === flier?.objectId);
      if (flier === undefined || event.moverId !== flier.objectId) continue;
      if (event.flying) {
        this.focus?.select(null);
        this.tookOff = true;
      } else {
        this.endPhoneFlight();
        this.flyingSeen = null;
      }
    }
    // the own death opens the revive window after its chat line (`OnMoverDeath`, DPClient.cpp:2040-2072); one before the
    // windows are up (the world still loading) leaves it to Escape
    // custom (owner 2026-12-25, Photo Mode): a hit taken or the own death ends Photo Mode, before the revive window opens
    if (this.photo.on) {
      const selfId = this.world?.self()?.objectId;
      if (changes.own.some((event) => event.kind === 'died')
        || changes.combat.some((event) => event.kind === 'hit' && event.victimId === selfId && event.attackerId !== selfId)) this.photo.exit();
    }
    this.reviveWindow?.play(changes.own);
    if (changes.own.some((event) => event.kind === 'died')) this.arena6v6?.ownDeath(); // custom (owner 2026-12-22)
    // 2026-12-02 (resurrection-confirm): an Assist's Resurrection asks (OnResurrectionMessage, DPClient.cpp:3346-3353); the
    // own revival, of any kind, closes the box (OnRevival*, :3496-3544)
    this.resurrectionConfirm?.play(changes.own);
    // Piece 7 M3: an own cast's start re-arms its cancel, and one begun while not standing is cancelled at once
    // (OnStateMode, DPClient.cpp:12419-12422); a hit on or by the own player cancels it (OnDamage, :1843-1846)
    const selfId = this.world?.self()?.objectId;
    for (const event of changes.combat) {
      if (event.kind === 'itemCast' && event.fresh && event.moverId === selfId) {
        this.itemCast?.started();
        if (!this.useCheck().standing) this.itemCast?.interrupt();
      } else if (event.kind === 'hit' && selfId !== undefined && (event.victimId === selfId || event.attackerId === selfId)) {
        this.itemCast?.interrupt();
      }
    }
    const sounds = this.sounds;
    const soundWorld = this.world;
    if (sounds !== null && soundWorld !== undefined) {
      const mover = (id: number): { pos: { x: number; y: number; z: number }; weapon: number | null } | undefined => {
        const m = soundWorld.movers.get(id);
        if (m === undefined) return undefined;
        const p = m.act.body.pos;
        return { pos: { x: p[0], y: p[1], z: p[2] }, weapon: soundWorld.handItem(m) };
      };
      for (const event of changes.combat) sounds.combatEvent(event, mover);
      // 2026-11-09 (pets B1): the own player's place, where a vis change's SND_INF_EQUIPACCESSORY plays
      const self = soundWorld.self();
      const ownAt = self === undefined ? undefined
        : { x: self.act.body.pos[0], y: self.act.body.pos[1], z: self.act.body.pos[2] };
      for (const event of changes.own) sounds.ownEvent(event, this.worldId, ownAt);
    }
    const effects = this.effects;
    if (effects === undefined) return;
    const world = this.world!;
    const self = world.self();
    const fxWorld: CombatFxWorld = {
      movers: world.movers, selfId: self?.objectId, gameMaster: isGameMaster(self?.added.player?.authorization ?? 0),
      focusId: this.focus?.targetId ?? null, itemProps: this.data!.itemProps, skills: this.data!.skills,
      // 2026-12-07 (penya-strike): a yoyo skill's hand effects (handLink)
      handAt: (id, hand) => this.views?.handAt(id, hand) ?? null,
      inMeleeSkill: (id) => ((world.movers.get(id)?.act.state ?? 0) & ObjSta.ATK_ALL) === ObjSta.ATK_MELEESKILL,
    };
    const views = this.views!;
    const played = this.playedSoFar;
    const step = this.stepsRun;
    // 2026-11-28 (graphics-presets): the Video page's Effects (fx/effectFilter.ts), the own side's always drawn
    const shown = this.effectGate();
    const out: CombatFxOut = {
      effect: (request, parties) => {
        if (shown !== null && !shown(parties, request.pos)) return;
        keep(played.effects, { xi: request.xi, step });
        effects.play(request);
      },
      number: (pos, value, ownHurt) => {
        const numbers = this.numbers;
        if (numbers === undefined) return;
        numbers.add(pos, value, ownHurt);
        keep(played.numbers, { value, ownHurt, step });
      },
      flash: (moverId, direction, color) => views.flash(moverId, direction, color),
      shake: (moverId) => views.shake(moverId),
      quake: (frames, size) => this.quake.start(frames, size), // custom (owner 2026-12-15): Frozen Kebaras
    };
    for (const event of changes.combat) {
      if (event.kind === 'swing') {
        const motion = world.movers.get(event.attackerId)?.act.motion ?? -1;
        keep(played.swings, { attackerId: event.attackerId, motion, step });
      }
      if (event.kind === 'itemCast') {
        // Piece 7 M3: CreateItemReadySfx( dwSfxObj ) at the caster, a CSfxReady that lasts while it casts (Sfx.cpp:3826-3837)
        const xi = this.data!.itemProps.get(event.itemId)?.sfxReady;
        const caster = world.movers.get(event.moverId);
        if (xi !== undefined && caster !== undefined) {
          const id = event.moverId;
          out.effect({
            xi, pos: [caster.act.body.pos[0], caster.act.body.pos[1], caster.act.body.pos[2]], followId: id,
            whileTrue: () => ((world.movers.get(id)?.stateMode ?? 0) & STATE_BASEMOTION_MODE) !== 0,
          }, { by: id, on: null });
        }
        continue;
      }
      playCombatEvent(event, fxWorld, out);
    }
    for (const event of changes.own) playOwnEvent(event, fxWorld, out);
  }

  /**
   * 2026-11-09 (pets R1): what the raised pets' events show. A pet mover gone (released, levelled up, its owner gone or
   * moved) is no longer the focus (`CWorld::Process` for a deleted object, `AttackLoop.onRemoved`). An S pet sparkles at
   * its drawn place along its owner's angles (`CreatePetParticle`, `Mover.cpp:10802-10833`). The own pet's boxes:
   * `TID_GAME_PETEGG_HATCH` (`OnPetSetExp`, `DPClient.cpp:16526-16535`) and `TID_GAME_PET_LIFE` with the lives gained
   * (`OnPetState`, :16590-16593). Its status window (`shown`, `hidden`, `released`): PetWindows (pets R2).
   */
  private playPets(changes: WorldChanges): void {
    const world = this.world, views = this.views;
    for (const id of changes.removed) if (isClientMade(id)) this.attackLoop?.onRemoved(id);
    for (const event of changes.combat) {
      if (event.kind !== 'petSparkle' || world === undefined || views === undefined) continue;
      const owner = world.movers.get(event.ownerId);
      const at = views.drawnAt(event.petId);
      if (owner === undefined || at === null) continue;
      createPetParticle(this.petParticles, { angle: owner.act.body.angle, angleX: owner.act.angleX, y: owner.act.body.pos[1] }, at);
    }
    for (const event of changes.own) {
      if (event.kind === 'visPet') this.buffPet?.onVisPet(event.change); // pets B1: OnActivateVisPet's window
      if (event.kind !== 'pet') continue;
      this.petWindows?.onPet(event.change); // pets R2: the status window opens and closes
      if (event.change.kind === 'released') this.petCare?.released(); // pets R3: and the miracle window
      if (event.change.kind === 'hatchable') this.sayRefusal({ kind: 'box', tid: 'TID_GAME_PETEGG_HATCH' });
      if (event.change.kind !== 'lifeGained') continue;
      const text = this.data?.texts.get('TID_GAME_PET_LIFE')?.text ?? '';
      if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(formatText(text, [event.change.count]), 'ok', () => {});
    }
  }

  /**
   * What a quest message shows (Piece 7 M1, `CDPClient::OnSetQuest` and `OnRemoveQuest`; the jingles are WorldSounds'):
   * its lines among the messages and in the chat, the text codes dropped; a time run out sends REMOVEQUEST
   * (DPClient.cpp:8444-8573); an end clears the destination (`m_vDestinationArrow`, MoverParam.cpp:3586-3590).
   */
  private playQuest(change: QuestChange): void {
    for (const line of questLines(change, this.questCatalog, this.questNames(), this.data!.texts)) {
      const text = parseDialogText(line.text).map((run) => run.text).join('');
      this.hud?.messages.add(text, line.color ?? WHITE);
      this.chatWindow?.append('system', '', text);
    }
    if (change.kind === 'progress' && timedOut(change)) this.session.sendRemoveQuest(change.after.id);
    if (change.kind === 'ended') this.worldMap?.clearDestination();
  }

  /** The names the quest rows give (`QuestNames`): movers and items by id, NPCs by their character key. */
  private questNames(): QuestNames {
    const data = this.data!;
    return {
      mover: (index) => data.movers.get(index)?.name ?? '',
      item: (id) => data.itemProps.get(id)?.name ?? '',
      npc: (key) => data.npcs.get(key.toLowerCase())?.name ?? key,
    };
  }

  /**
   * What `__IsEndQuestCondition` reads off the player (Mover.cpp:9277), from the own state: the EXP as `GetExpPercent`
   * (0.01 %, 0 at the table's top), an item's count summed over the inventory (`GetItemNum`, MoverParam.cpp:3610-3629).
   */
  private questOwner(): QuestOwner | undefined {
    const own = this.own;
    if (own === undefined) return undefined;
    let percent = 0;
    try {
      percent = expPercent(own.exp, expNeeded(this.data!.exp, own.level));
    } catch {
      // the EXP table's last level has no next one to reach
    }
    return {
      level: own.level, job: own.job, sex: this.world?.self()?.added.player?.sex ?? 0, gold: own.gold, expPercent: percent,
      skillLevel: (skill) => own.skills.find((slot) => slot.skill === skill)?.level ?? 0,
      itemCount: (item) => {
        let count = 0;
        for (const held of own.inventory?.values() ?? []) if (held.itemId === item) count += held.count;
        return count;
      },
      completed: own.completedQuests,
      // 2026-11-09 (pets R3): the summoned raised pet's level and whole EXP percent (`GetPet`, the quests' pet terms)
      pet: questPet(own.petItem()?.pet),
    };
  }

  /**
   * 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): what the Item Time window
   * draws: the SM modes' times, the own buffs, the ticket in use's time left (`GetTicket()->m_dwKeepTime - time_null()`,
   * WndCommItem.cpp:643-647) and the first active feed pocket's, by object id (`GetAtId( i )`, a keep time, not expired,
   * :660-682).
   */
  private itemTimeState(buffs: readonly BuffShown[], ticket: number | null): ItemTimeState {
    const own = this.own;
    const clock = own?.clock() ?? Math.floor(Date.now() / 1000);
    const keepLeft = (objectId: number): number => (own?.keepEndOf(objectId) ?? clock) - clock;
    let pocket: number | null = null;
    for (const item of own?.inventory?.values() ?? []) {
      // `CItemElem::expired` 0x01
      if (item.itemId !== FEED_POCKET || (item.keepTime ?? 0) <= 0 || ((item.flag ?? 0) & 0x01) !== 0) continue;
      if (pocket === null || item.objectId < pocket) pocket = item.objectId;
    }
    return {
      sm: this.smTimers.list(), resist: this.resistElements, buffs,
      ticketLeft: ticket === null ? null : keepLeft(ticket),
      pocketLeft: pocket === null ? null : keepLeft(pocket),
    };
  }

  /** custom (owner 2026-12-14): the top shortcuts the player shows (at most 12), in their order. */
  private applyShortcuts(): void {
    this.mobileTools?.arrange(shownShortcuts(ALL_SHORTCUTS.map((s) => s.window), DEFAULT_SHORTCUTS, this.gameOptions.shortcuts));
  }

  /**
   * custom (owner 2026-11-30, "a red dot on shortcuts ... if there are something to be done on that icon"): twice a second,
   * a red dot on Character while stat points are unspent, on Skill while a skill can take a level (`hasSkillToRaise`).
   * Nothing before the own ADD_OBJ. Quest's dot (a quest to hand in) went with its shortcut (owner 2026-12-08: Dungeons in
   * its place); Dungeons has none, as the dungeons' list comes only when its window asks for it.
   */
  private refreshShortcutAlerts(now: number): void {
    // custom (owner 2026-12-16, vendor-stall): a dot on My Stall in the Start menu for an offer or a sale not yet seen
    this.taskBar?.setMenuAlert(AppId.MY_STALL, this.stallBook.news);
    const tools = this.mobileTools;
    if (tools === undefined || now - this.shortcutAlertsAt < 500) return;
    this.shortcutAlertsAt = now;
    const own = this.own;
    const alerts = new Set<string>();
    if (own !== undefined) {
      if (own.remainGP > 0) alerts.add('Character');
      if (hasSkillToRaise(own.skills, own.skillPoint, this.data!.skills, own.level, own.job)) alerts.add('Skill');
    }
    if (this.stallBook.news) alerts.add('My Stall');
    tools.setAlerts(alerts);
  }

  /** The quest window's and the tracker's state, from the own quests (none before the own ADD_OBJ). */
  private questState(): QuestWindowState {
    const own = this.own;
    return {
      catalog: this.questCatalog, current: own?.quests ?? new Map(), completed: own?.completedQuests ?? [],
      checked: own?.checkedQuests ?? [], owner: this.questOwner(), dialogueOpen: this.dialog?.frame.isOpen === true,
    };
  }

  /**
   * The sounds a message plays as Neuz's handler of it does (Piece 6 M2): a ground item's drop sound and a boss's track
   * (`OnAddObj`, DPClient.cpp:1252-1259, :1293-1298), an equip (`DoEquip`, MoverEquip.cpp:1013-1041), the own pick-ups
   * (`OnCreateItem`, :2148-2156) and gold (`DST_GOLD`, MoverParam.cpp:946-947).
   */
  private messageSounds(objectId: number, value: WorldMessage, self: ReturnType<WorldState['self']>): void {
    const sounds = this.sounds;
    if (sounds === null) return;
    const at = (p: Vec3): { x: number; y: number; z: number } => ({ x: p[0], y: p[1], z: p[2] });
    if (value.type === 'addItem') {
      sounds.groundItem(at(value.item.pos), value.item.item.itemId);
    } else if (value.type === 'addMover') {
      if (!value.mover.isPlayer && self !== undefined) {
        sounds.bossAdded(at(value.mover.pos), at(self.act.body.pos), this.data!.movers.get(value.mover.index)?.rank ?? 0);
      }
    } else if (value.type === 'equipItem') {
      const mover = this.world!.movers.get(objectId);
      if (mover !== undefined) sounds.equip(at(mover.act.body.pos), this.data!.itemProps.get(value.itemId), value.equip);
    } else if (self !== undefined && objectId === self.objectId) {
      if (value.type === 'createItem') sounds.itemsCreated(at(self.act.body.pos), value.stacks.length);
      else if (value.type === 'setPointParam' && value.param === 10000) sounds.gold(); // DST_GOLD, defineAttribute.h
    }
  }

  /**
   * The listener and the music, once a rules step: `SetListener( pos, angle )` (WndWorld.cpp:8498) with the own player and
   * the camera's heading, and the music rules of CWndWorld::Process, with the land under the player for an inn region.
   */
  private stepAudio(world: WorldState): void {
    const self = world.self();
    if (self === undefined || this.audio === null) return;
    const p = self.act.body.pos;
    const pos = { x: p[0], y: p[1], z: p[2] };
    const view = this.backCamera.view;
    if (view) {
      const camera = toWebPosition(view.position); // the web mirror is its own inverse: FlyFF again
      this.audio.setListener(pos, listenerAngle({ x: camera[0], y: camera[1], z: camera[2] }, pos));
    }
    this.music?.step(pos, () => this.ground.terrainHeight(p[0], p[2]) ?? p[1]);
  }

  /** Where the own mover is (web coordinates), or where the player entered while it is not in view. */
  private ownAt(): Vec3 {
    return toWebPosition(this.world!.self()?.act.body.pos ?? this.entered);
  }

  private frame(now: number): void {
    // 2026-11-28 (graphics-presets): the Video page's Frame Rate skips the frames off its schedule, once the world is on
    // screen (the first frame is always drawn) and not while the test hooks step it (paused); the rules steps are owed
    // to the next drawn frame, as the clock's pulses go on alone
    if (!this.paused && this.stageDrawn && !this.pacer.shouldDraw(now)) return;
    // 2026-11-27: the rules steps owed by now run first, so the frame draws the world as it is (the clock's pulses alone
    // left a frame now with two steps, the next with none: the town froze a frame, then jumped)
    if (!this.paused) this.simulationClock?.pump();
    // the Stats panel's `cpu`: this frame's own work and the rules steps run since the last one (Piece 6 M5, part B), the
    // page's script time per frame; a frame time well over it is the GPU's
    const started = performance.now();
    try {
      this.drawFrame(now);
    } finally {
      this.page!.overlay.addWork(performance.now() - started + this.simulatedMs);
      this.simulatedMs = 0;
    }
  }

  private drawFrame(now: number): void {
    // the Stats panel reads the frame's whole time (Piece 6 M5: capped, it could never show under 4 fps); the frame's
    // other uses keep the quarter-second cap
    const elapsed = Math.max(0, (now - this.lastTime) / 1000);
    const dt = Math.min(.25, elapsed);
    this.lastTime = now;
    const { overlay, renderer } = this.page!;
    overlay.frame(elapsed);
    // custom (owner 2026-12-30): the day and night moves on with the wall clock's minute (a tab back from sleep: at once)
    if (minuteOf(Date.now()) !== this.dayNightMinute) this.applyDayNight();
    // custom (owner 2026-12-30): the New Year's fireworks are heard from 11:58 PM: the client's own cartoon pops and sparkles
    if (this.fireworksHeard && this.stageDrawn && !this.paused && now >= this.fireworksBangAt) {
      this.fireworksBangAt = now + bangGapMs(this.fireworksShare, Math.random());
      this.audio?.playOwn(NEW_YEAR_BANG, (context, gain) => this.fireworkSounds.play(context, gain, nextBang(Math.random)));
    }
    // 2026-11-28 (graphics-presets): Resolution Auto reads the time between drawn frames, once the world is on screen
    const auto = this.stageDrawn && !this.paused ? this.autoResolution : null;
    const scale = auto?.sample(elapsed * 1000, now) ?? null;
    if (scale !== null) setRenderScale(renderer, scale);
    // paused, the frame runs only the steps the test hooks asked for, and tells them once it is drawn (or has failed)
    const asked = this.paused ? this.askedSteps : null;
    const drawn = this.paused ? this.stepsDrawn.splice(0) : [];
    this.askedSteps = 0;
    try {
      const world = this.world!;
      const stage = this.stage!;
      const views = this.views!;
      this.syncViews();
      this.measureRadii(world, views);
      const steps = asked ?? 0;
      for (let i = 0; i < steps; i++) this.step(world, stage, views, now);
      // the animation this frame plays (below, once the camera is placed): paused, its own steps'; else the time the
      // clock's steps ran since the last frame (`simulate`)
      const animated = asked !== null ? steps / STEPS_PER_SECOND : this.takeAnimationOwed();
      if (asked !== null) this.tickGlows(steps); // 2026-11-09: the held weapons' upgrade and element glow
      this.lastDrawnAt = performance.now();
      // the mark goes once the walk to its point is over: arrived, or ended by a key, a stop or the server
      this.mark!.follow(world.self()?.dest?.pos ?? null);

      // the ring of tiles around the visible ones downloads only once the character is on screen (Piece 6 M5, part B: not
      // part of the first load, tileStreamer.ts), and once the models in view are in: on a slow CPU its downloads, from
      // the frame after the first, doubled the time a model in view took to come. PRELOAD_WAIT_MS at most.
      if (this.stageDrawn && !this.preloadStarted) {
        this.preloadStarted = true;
        const generation = this.stageGeneration;
        const inView = Promise.all([views.settled(), this.dropModels?.settled(), this.ctrlModels?.settled()]);
        void Promise.race([inView, new Promise((resolve) => setTimeout(resolve, PRELOAD_WAIT_MS))]).then(() => {
          if (generation === this.stageGeneration && !this.over) {
            stage.startPreloading();
            this.warmNextPicture(); // 2026-11-20
          }
        });
      }
      // the map around the own mover, and the chase camera of the last rules step (of now, before the first)
      stage.focus(this.ownAt());
      const view = this.backCamera.view ?? this.follow(world, stage);
      const shaken = (at: Vec3): Vec3 => { // custom (owner 2026-12-15): Frozen Kebaras
        const off = this.quakeOffset;
        return off === null ? at : [at[0] + off[0], at[1] + off[1], at[2] + off[2]];
      };
      stage.setCamera(shaken(view.position), shaken(view.target));
      this.cameraPlaced = true;
      // 2026-11-27: the movers this frame draws (on screen, the nearest of a crowd), then their poses, once
      const kept = this.keptDrawn();
      this.keptNow = kept; // and the rules step these in full (`stepsInFull`)
      views.cull(stage.camera, this.ownAt(), this.drawnLimit(), (objectId) => kept.has(objectId), this.gameOptions.detail);
      views.update(world.movers, animated);
      this.tickSmoke(world, views, dt, stage.camera); // 2026-12-18 (weapon fashion, custom): the black skins' smoke
      this.elementGlows?.update(this.elementWeapons, dt, stage.camera); // custom (owner 2026-12-26): the element weapons' glow
      this.angelLayer?.update(this.angelsShown(world), animated); // 2026-11-10
      // custom (owner 2026-12-11): a common drop is drawn near the own character only
      this.groundItems?.update(world.groundItems, stage.camera, this.stepsRun, this.ownAt());
      this.ctrlModels?.update(world.ctrls, now / 1000); // 2026-11-15 (housing)
      // 2026-11-15 (post-merge): their collision objects, fetched only where the movers collide with them
      this.ctrlCollision?.update(this.inHousingWorld ? world.ctrls : NO_CTRLS);
      // the guild house's selected piece in its red box (WndWorld.cpp:3033-3045)
      this.ctrlModels?.select(isGuildHouseWorld(this.worldId) && this.guildHouseBook.selected !== NULL_ID ? this.guildHouseBook.selected : null);
      this.placement?.frame();
      this.placementControls?.update();
      this.papering?.update(now / 1000);
      // 2026-11-15 (B5): a player the siege hides has no name either (render skip, World3D.cpp:655-662)
      // custom (owner 2026-12-07): and where the own player is drawn, for Openg's name (shown within 10 m: `selfRange`)
      const selfId = world.self()?.objectId;
      this.tags!.update(stage.camera, renderer.getSize(drawingSize).y,
        (objectId) => (this.siegeHidden(world.movers.get(objectId)) ? null : views.placeOf(objectId)),
        selfId === undefined ? null : views.placeOf(selfId)?.at ?? null);
      const own = this.own;
      this.questMarkerCache.frame(now, own, this.questMarkerIndex, own?.inventoryRevision, own?.questRevision, own?.petRevision,
        own?.level, own?.job, own?.gold, own?.exp);
      this.indicators!.sync(world.movers, this.markerOf, now,
        // 2026-12-03 (skill-states): the stun mark (CHS_STUN), 2026-12-15: over monsters too
        (mover) => stunMarked(mover) && !this.siegeHidden(mover));
      // custom (owner 2026-12-25, Photo Mode): no mark or balloon over a head in Photo Mode (they are the screen's, as the chat)
      const photoOn = this.photo.on;
      this.indicators!.update(stage.camera, renderer.getSize(drawingSize).y, (objectId) => (photoOn ? null : views.placeOf(objectId)), now);
      this.speechBubbles?.update(stage.camera, drawingSize.y, (objectId) => (photoOn ? null : views.placeOf(objectId)));
      // 2026-11-10: the sellers' balloons (CDialogMsg::Render's vendor part, DialogMsg.cpp:630-716)
      if (this.personalShop !== undefined && this.hud !== undefined) {
        this.personalShop.frame(stage.camera, renderer.domElement.getBoundingClientRect(), this.hud.element.getBoundingClientRect(),
          (objectId) => views.placeOf(objectId));
      }
      // custom (owner 2026-12-16, vendor-stall): the stall figures and their signs
      if (this.stallLayer !== undefined && this.hud !== undefined && (this.stallBook.count > 0 || this.stallLayer.busy)) {
        this.stallLayer.frame(this.stallBook.stalls(), stage.camera, renderer.domElement.getBoundingClientRect(),
          this.hud.element.getBoundingClientRect(), this.ownAt(), animated, this.drawnLimit(), this.gameOptions.detail);
      }
      this.effects?.draw(stage.camera);
      this.particleLayer?.draw(this.petParticles); // pets R1
      const ownView = world.self();
      this.chargeGauge?.update(this.attackLoop?.gauge(now) ?? null, ownView === undefined ? null : views.placeOf(ownView.objectId)?.head ?? null,
        stage.camera, drawingSize.x, drawingSize.y);
      this.partyBars?.update(stage.camera, this.partyBarMembers(world, (objectId) => views.placeOf(objectId)?.head ?? null),
        ownView?.objectId ?? null, drawingSize.x, drawingSize.y);
      // Piece 7 M3: the own cast's gauge, from its STATEMODE ON on the world's clock (RenderCasting: m_nReadyTime set)
      const cast = ownView?.stateMode !== undefined && (ownView.stateMode & STATE_BASEMOTION_MODE) !== 0 ? ownView.cast : null;
      const castMs = cast === null ? undefined : this.data?.itemProps.get(cast.itemId)?.castMs;
      const fill = cast === null || cast.startedAt === null || castMs === undefined || this.world === undefined
        ? null : castFill(this.world.nowMs() - cast.startedAt, castMs);
      this.castGauge?.update(fill, ownView === undefined ? null : views.placeOf(ownView.objectId)?.head ?? null,
        stage.camera, drawingSize.x, drawingSize.y);
      // 2026-11-10: the angels' gauges; at 100 the box "Please click the Angle buff icon." once (m_bAngelFinish,
      // WndWorld.cpp:9267-9277)
      this.angelGauges?.update(this.angelGaugesShown(world), stage.camera, drawingSize.x, drawingSize.y);
      const angel = this.ownAngelPercent();
      if (angel === 100) {
        if (!this.angelFinish) {
          this.angelFinish = true;
          const text = this.data?.texts.get('TID_GAME_ANGELEXP_END')?.text ?? '';
          if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {});
        }
      } else if (angel !== null) {
        this.angelFinish = false;
      }
      // Piece 7 M5: the turbo gauge over the own flier, and the phone's flight buttons
      const flying = ownView?.act.isFlying() === true;
      this.turboGauge?.update(flying ? ownView!.act.accFuel : null, flying && (ownView!.act.stateFlag & ObjStaF.TURBO) !== 0,
        this.flightSpeed, this.stepsRun, flying ? views.placeOf(ownView!.objectId)?.head ?? null : null,
        stage.camera, drawingSize.x, drawingSize.y);
      this.flightButtons?.update(flying, flying && ownView!.act.accFuel > 0);

      // custom (owner 2026-12-02): the run's walls' barriers shimmer, and stand on land that came in since
      this.dungeonBarriers?.update(now / 1000, (x, z) => this.ground.terrainHeight(x, z));
      // (how many are drawn, for the tests and a look in the page's inspector)
      const barriers = String(this.dungeonBarriers?.drawn ?? 0);
      if (this.element.dataset.dungeonBarriers !== barriers) this.element.dataset.dungeonBarriers = barriers;
      const { tiles, models } = stage.counts();
      overlay.setCounts({ tiles, models: models + views.count(), textures: this.services!.textures.size() });
      overlay.setMessageCounts(this.session.stats);
      const draw = this.renderStage(stage);
      this.photoFrame(draw, renderer); // custom (owner 2026-12-25, Photo Mode): the picture a Capture asked for
      // 2026-12-09 (white-screen): once the world was on screen, a world gone undrawn too long brings up Reload
      if (this.stageDrawn && !this.page!.released) this.pictureWatch?.frame(now, draw);
      // the world's own draw: the screen layers and a portrait after it render too, and three.js counts each render anew
      overlay.setRenderCounts({ drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles });
      this.drawScreenLayers(world, stage, views, renderer);
      this.drawHud(world, now);
      this.updateCursor(world, stage, views); // 2026-11-11
      // the world is on screen: `ready()` (a second call does nothing), and an ending from here on is a drop
      this.endingsAreDrops = true;
      this.resolveShown();
      // custom (owner 2026-11-20): the Quick Job Change window pops up at the login while a job change is due
      if (!this.stageDrawn) this.checkQuickJob(true);
      // custom (owner 2026-11-26): and the Vote window once per log-in while no vote was made yet (vote/voteWindow.ts)
      if (!this.votePopUpAsked && this.voteWindow !== undefined) {
        this.votePopUpAsked = true;
        void this.voteWindow.popUpIfDue();
      }
      this.stageDrawn = true;
      delete this.element.dataset.loading;
      this.onScreenAt ??= performance.timeOrigin + performance.now();
    } catch (error) {
      this.reportFrameError(error);
    }
    for (const { resolve } of drawn) resolve();
  }

  /**
   * A frame's error on the overlay and in the console, once while it repeats: a frame that throws every frame must not
   * fill the overlay with the same line sixty times a second; the console has it too, with its stack, beside what came
   * before it there (a lost WebGL context, errorHandlers.ts). A page that let its context go on purpose as it was thrown
   * away (`Page3d.released`) has no fault to say.
   */
  private reportFrameError(error: unknown): void {
    const message = `world: ${messageOf(error)}`;
    if (message !== this.lastError && !this.page!.released) {
      this.page!.overlay.error(message);
      console.warn(message, error);
    }
    this.lastError = message;
  }

  /**
   * 2026-12-07 (render-fixes, owner: the sudden white screen): draws the world, once the page's WebGL context is there and
   * its textures and tiles are back after a loss (`Page3d.recovery`: drawn before, a texture without its data threw and
   * left only the sky's clear colour on screen). A draw that throws is said (`reportFrameError`) and the rest of the frame
   * goes on: the windows, the chat and the bars stay live. 2026-12-09 (white-screen): says how the draw went, for the
   * box with Reload (`PictureWatch`).
   */
  private renderStage(stage: WorldStage): WorldDraw {
    const { recovery } = this.page!;
    if (recovery.isLost()) return 'lost';
    if (!recovery.ready()) return 'loading';
    try {
      stage.render();
      return 'drawn';
    } catch (error) {
      this.reportFrameError(error);
      return 'failed';
    }
  }

  /**
   * 2026-12-07 (render-fixes): the renderer for the windows' 3D pictures (pets, Jewel Setting, beauty shop), or null while
   * the WebGL context is gone or its textures are loading again (`renderStage`).
   */
  private drawingRenderer(): WebGLRenderer | null {
    const page = this.page;
    return page !== undefined && page.recovery.ready() ? page.renderer : null;
  }

  /** Advances rules and animation hit frames without rendering WebGL or waiting for a visible tab. */
  private simulate(steps: number, now: number): void {
    const world = this.world, stage = this.stage, views = this.views;
    if (this.over || !world || !stage || !views) return;
    const started = performance.now();
    try {
      this.syncViews(); this.measureRadii(world, views);
      catchUp(steps, this.audio ? (on) => this.audio!.hold(on) : undefined, () => this.step(world, stage, views, now));
      // 2026-11-27: the drawn frame plays the animation, once (`drawFrame`); with no frame drawn for a while (a hidden
      // page, Auto Play's battery saver) the pulse plays it, as before
      this.animationOwed = Math.min(this.animationOwed + steps / STEPS_PER_SECOND, ANIMATION_OWED_MAX);
      if (now - this.lastDrawnAt > FRAMES_STOPPED_MS) {
        const animated = this.takeAnimationOwed();
        views.update(world.movers, animated);
        this.angelLayer?.update(this.angelsShown(world), animated); // 2026-11-10
        // custom (owner 2026-12-26, "Upgrading is stopping when alt tab or changed window"): the timed runs a drawn frame
        // turns (`drawHud`) go on from the pulse while no frame is drawn (a window covered whole, another tab, a minimised
        // window): the upgrade cursor's wait, Safe Upgrade / Piercing / Create Extreme Armor's rows, Jewel Setting's turn
        this.upgrade?.step();
        this.upgradeNpc?.safety.step();
        this.jewels?.setting.step(performance.now());
      }
      this.tickGlows(steps); // 2026-11-09: the held weapons' upgrade and element glow
      stage.focus(this.ownAt());
    } catch (error) { this.reportOnce(`simulation: ${messageOf(error)}`, error instanceof Error ? error : new Error(String(error))); }
    // the rules steps share the page's thread with the frames: the next frame's `cpu` counts them
    this.simulatedMs += performance.now() - started;
  }

  /**
   * The test hooks' `step`: while paused, the next frame runs `steps` more rules steps; the promise resolves once that
   * frame is drawn, and rejects when the rules are not paused or the screen ends first (`end`), or for a count of steps
   * that is not a whole number from 0.
   */
  private askSteps(steps: number): Promise<void> {
    if (!Number.isInteger(steps) || steps < 0) return Promise.reject(new Error(`${steps} is not a count of steps`));
    if (!this.paused || this.over) return Promise.reject(new Error('the rules are not paused'));
    return new Promise((resolve, reject) => {
      this.askedSteps += steps;
      this.stepsDrawn.push({ resolve, reject });
    });
  }

  /**
   * One rules step at `now` (ms): the press held on a mover, a tap, the keys, the joystick and the walk key, as
   * `CWndWorld::Process` takes them (`WndWorld.cpp:8513-8537`): a move of the keys or the joystick stops the auto-attack
   * ([combat §2.6]; a press on the ground stopped it as it went down); then the attack loop's step runs `Process`'s
   * branch, and where that is `ControlPlayer` the controls drive the own mover (`OwnMover.control`, in `ControlGround`'s
   * order). The walk key is read at every step, as Neuz reads its key table (`WndWorldControlPlayer.cpp:524`): a press
   * made and let go while the attack runs is gone. Then every mover's step (the own one's included), the PLAYERCORR it
   * may have led to, what the step's hits play (`syncViews`: the effects, flashes and shakes a hit frame makes inside
   * the attacker's `Process`), the views', the effects' (`CWorld::Process` steps them with the movers, `CSfx::Process`),
   * the damage numbers' (`CDamageNumMng::Process`, `Neuz.cpp:1084`), and the chase camera's (`CWorld::Process`
   * processes the camera at each `FrameMove`, `World.cpp:924-935`).
   */
  private step(world: WorldState, stage: WorldStage, views: MoverViews, now: number): void {
    this.stepsRun++;
    this.cameraControls?.step();
    this.photo.step(); // custom (owner 2026-12-25, Photo Mode): a view's swing
    if (this.photo.on && this.stepsRun % 15 === 0 && this.openWindowCount() > this.photoWindows) this.photo.exit();
    this.quakeOffset = this.quake.next(Math.random); // custom (owner 2026-12-15): Frozen Kebaras
    const own = world.self();
    // CMover::Process (Mover.cpp:3977-3978): a living own player's action points rise with the clock (ProcessActionPoint)
    if (own !== undefined && (!own.act.isDie() || own.hp > 0)) this.own?.processActionPoint(now);
    // 2026-11-20 (mouse-drag): ZOOMLIMIT, and the camera lock (m_bCameraLock, on in V15): on the ground, with W, S, A or D
    // held and the right button not, the camera turns behind the character (CWndWorld::Process, WndWorld.cpp:8011-8015)
    this.backCamera.zoomLimit = this.gameOptions.zoomLimit;
    if (this.gameOptions.cameraLock && own !== undefined && !own.act.isFlying() && this.cameraControls?.rightHeld !== true
      && CAMERA_LOCK_KEYS.some((code) => this.keyboard?.held(code) === true)) this.backCamera.behind(own.act.body.angle);
    // custom (2026-12-08): Quick Sell is open anywhere, so it stays open while walking
    const shopPosition = this.shopWindow?.frame.isOpen === true && !this.shopWindow.isQuick ? own?.act.body.pos : undefined;
    const loop = this.attackLoop!;
    const held = this.tap!.heldMover();
    // a let-go came with its own time (the tap's onRelease); a press that ended with none (the page lost the focus, a
    // second finger) is let go here, without a shot
    if (held === null) loop.onReleased();
    else loop.onMoverHeld(held.mover, now - held.time);
    const tap = this.tap!.take();
    // 2026-11-20 (mouse-drag): both mouse buttons pressed together jump, on the ground (WndWorldControlPlayer.cpp:499-506)
    const chordJump = this.tap!.takeChordJump();
    // custom (owner 2026-12-28): the server keeps a character's walk mode, and a phone's stick walked on its part pushes: on a
    // touch screen a character saved walking enters running, once
    if (own !== undefined && !this.enteredGait) {
      this.enteredGait = true;
      if (this.gaitButton?.element.hidden === false && (own.act.stateFlag & ObjStaF.WALK) !== 0) this.walkKey!.press();
    }
    const walkKey = this.walkKey!.held();
    this.autoPlay?.step(); // custom (owner 2026-11-15): Auto Play, before the loop and the controls read their commands
    this.advanceAssist?.step(); // custom (owner 2026-12-02): the Assist's own world and its brain, after Auto Play
    this.saverScreen?.step(world.nowMs()); // custom (owner 2026-11-15): the battery saver's own clock
    // Piece 7 M5: the world's fly (CWorld::m_bFly) from the worlds without flight
    world.worldFly = !(this.data?.noFlyWorlds.has(this.worldId) ?? false);
    if (own !== undefined && own.act.isFlying()) {
      this.stepFlight(own, world, stage, loop, now);
      return;
    }
    this.jumpRequested = this.keyboard!.takeJump() || chordJump || this.jumpRequested;
    this.keyboard!.clearPressed(); // Piece 7 M5: X, Z and Tab pressed on the ground do nothing at a take-off
    const airborne = own !== undefined && (own.act.state & ObjSta.JUMP_ALL) !== 0;
    const jump = this.jumpRequested && own !== undefined && !own.act.isDie() &&
      (own.act.state & (ObjSta.JUMP_ALL | ObjSta.ATK_ALL | ObjSta.DMG_ALL)) === 0 && !this.skillUse!.pending;
    if (jump || airborne || own?.act.isDie()) this.jumpRequested = false;
    // 2026-11-10: a frozen player (/freeze) neither moves nor attacks (ControlPlayer, WndWorldControlPlayer.cpp:21-22;
    // UseFocusObj, WndWorld.cpp:6205)
    // 2026-11-10: and a seller with an item up does not move (ControlPlayer, WndWorldControlPlayer.cpp:30)
    // custom (owner 2026-12-25, Photo Mode): nor in Photo Mode
    if (own !== undefined && (isFrozen(own) || this.personalShop?.blocksActions === true || this.photo.on)) this.jumpRequested = false;
    else if (own !== undefined) {
      own.act.lButtonDown = this.isWorldButtonDown; // 2026-11-14: a held motion ends at the own player's click
      // 2026-11-11: the auto-run's stops (autoRun.ts), then its lock: W held (bUp = TRUE, WndWorldControlPlayer.cpp:192-193)
      const attacking = loop.autoAttack || loop.commanding || this.skillUse!.commanding;
      if (autoRunStops({
        dead: own.act.isDie(), sitting: (own.act.stateFlag & ObjStaF.SIT) !== 0, flying: false, tapped: tap !== null,
        attacking: attacking && !this.attackingWas,
      })) this.autoRun?.stop();
      this.attackingWas = attacking;
      const keys = this.keyboard!.intent();
      // the keys' Shift no longer changes the gait: X toggles it (spec §1)
      const cameraAngle = this.backCamera.heading === null ? own.act.body.angle : 180 - this.backCamera.heading * 180 / Math.PI;
      const intent = controlIntent(this.autoRun?.on === true ? { ...keys, forward: 1 } : keys, this.joystick!.intent(), cameraAngle);
      if (movesOrTurns(intent) || jump || tap !== null) this.itemActions?.cancel();
      // Piece 7 M3: a walk forward or back, a jump or a tap on the ground cancels an item cast; a turn does not
      // (WndWorldControlPlayer.cpp:341, :422-433, :487-505)
      if (intent.forward !== 0 || jump || tap !== null) this.itemCast?.interrupt();
      // 2026-11-15 (social): a move or turn key ends the follow too (WndWorldControlPlayer.cpp:385-403)
      // 2026-11-24 (shop-chat-fixes): and the walk to a seller's shop
      if (movesOrTurns(intent)) {
        loop.stop('move'); this.tracking.stop(); this.personalShop?.cancelApproach(); this.autoPlay?.onEvent({ kind: 'manualControl' });
        this.stallShop?.cancelApproach(); // custom (vendor-stall)
        this.cancelCtrlWalk(); // custom (owner 2026-12-16): a key or the joystick ends the walk to a chest
      }
      this.itemActions?.step(now);
      // the task bar's skills, then the reserved skill's branch of Process, which leaves neither the attack nor the controls
      const skillBranch = this.skillUse!.step(own, (objectId) => world.movers.get(objectId));
      if (((jump || airborne) && !skillBranch) || loop.step(skillBranch, now)) {
        this.ownMover!.control(own, intent, tap, walkKey, jump);
        // 2026-11-15 (social): ControlGround's follow (WndWorldControlPlayer.cpp:406-417); a shop window ends it (WndVendor.cpp:63-65)
        if (this.personalShop?.blocksWorld === true) this.tracking.stop();
        // 2026-11-30 (fly-follow): CUSTOM, a player followed who flies: the take-off, or the walk below them
        this.tracking.stepGround(
          {
            pos: own.act.body.pos, walkingTo: own.dest !== null && own.dest.targetId === this.tracking.targetId,
            walking: !isEmptyDest(own), casting: this.itemCast?.casting === true,
          },
          (objectId) => this.followLeader(world, objectId),
          {
            walk: (objectId) => loop.followTo(objectId),
            walkBelow: (at) => {
              const height = this.ground.terrainHeight(at[0], at[2]) ?? own.act.body.pos[1];
              this.ownMover!.walkTo(own, [at[0], height, at[2]], true, false);
            },
            takeOff: () => this.followTakeOff(own),
            say: (text) => this.sayFollow(text),
          },
        );
        // 2026-11-24 (shop-chat-fixes): the walk to a seller, its shop asked for on arrival
        this.personalShop?.stepApproach();
        this.stallShop?.step(); // custom (owner 2026-12-16, vendor-stall)
      }
    }
    world.step();
    if (shopPosition !== undefined && own !== undefined &&
      (own.act.body.pos[0] !== shopPosition[0] || own.act.body.pos[2] !== shopPosition[2])) {
      this.shopWindow?.frame.close();
    }
    this.ownMover!.corrected(own);
    this.syncViews();
    views.step(world.movers);
    this.stepAudio(world);
    this.effects?.step((objectId) => world.movers.get(objectId)?.act.body);
    // Piece 7 M2: the missiles' tick (`CSfx::Process` of each), their hits played, and their flight models' frames
    this.stepMissiles();
    this.numbers?.step();
    this.stepAngels(world); // 2026-11-10: the angels (CMover::Process)
    this.petParticles.step(); // pets R1: g_ParticleMng.Process (Neuz.cpp:1100)
    this.petWindows?.step(); // pets R2: the pet window's portrait, CWndPetStatus::Process
    this.stepLivePortraits(); // custom (owner 2026-12-02): the face's and the bag's models, CWndInventory::Process
    this.petCare?.step(); // pets R3: the tamer's miracle's spins, CWndPetMiracle::Process
    this.buffPet?.step(); // pets B1: the buff pet window's portrait
    this.refreshQueryEquip(); // 2026-11-17: View Equipment's player, CWndQueryEquip::Process
this.follow(world, stage);
  }

  /**
   * 2026-11-28: a landing or a world change lets go of the phone's flight controls, so no Climb or Dive held at the
   * landing climbs on the next take-off (Review Focus 4), and the rules forget the held thrust, so the next take-off's
   * first push flies (`FlightControl.reset`). The buttons' own let-go may come later and is then a no-op.
   */
  private endPhoneFlight(): void {
    this.flightClimb = false;
    this.flightDive = false;
    this.flightThrustWas = false;
    this.flightStickWas = NO_FLIGHT_STICK;
    this.flightControl?.reset();
  }

  /**
   * Piece 7 M5: a rules step of the own flier: `ControlFlying` (`FlightControl.control`) with the keys (W, S, A, D, Space,
   * X, Z, Tab, Insert), the right drag, the phone's stick and buttons; the air attack (the attack loop's); the world's
   * step; `FlushPlayerAngle`, and PLAYERCORR2 for a collision; then the views, the sounds, the effects and the camera
   * as on the ground.
   */
  private stepFlight(own: Mover, world: WorldState, stage: WorldStage, loop: AttackLoop, now: number): void {
    // the first step of a flier that entered the world flying (no take-off seen): PLAYERBEHAVIOR2 once
    if (this.flyingSeen !== own) {
      this.flyingSeen = own;
      if (!this.tookOff) this.flightControl!.entered(own);
    }
    this.tookOff = false;
    this.autoRun?.stop(); // 2026-11-11: a take-off ends the auto-run (MoverEquip.cpp:1820)
    const keys = this.keyboard!;
    const stick = flightStick(this.joystick!.intent(), this.flightStickWas);
    this.flightStickWas = stick;
    const mouse = this.flightMouse.dx !== 0 || this.flightMouse.dy !== 0 ? { ...this.flightMouse } : null;
    this.flightMouse = { dx: 0, dy: 0 };
    // 2026-11-28 (phone flight remake): the stick's push, or Climb or Dive held, holds the thrust; it is sent while asked
    // for and on the step it ends, and left out otherwise so Space's toggle stays (Review Focus 1). The stick turns by its
    // step's share of the ride's rate, A and D at the full one; on a touch screen the nose levels once Climb and Dive
    // are let go
    const pitchKeys = flightKeys((code) => keys.held(code), stick);
    const thrust = stick.thrust || this.flightClimb || this.flightDive;
    const thrustAsked = thrust || this.flightThrustWas;
    this.flightThrustWas = thrust;
    const keyTurn = keys.held('KeyA') || keys.held('KeyD');
    const accelerateToggle = keys.takeJump();
    // 2026-11-30 (fly-follow): CUSTOM, the follow in the air (social/follow.ts). The player's own flying (W, S, A, D, Space,
    // the right drag, the stick, Climb or Dive) ends it, as a move key does on the ground (WndWorldControlPlayer.cpp:385-403),
    // and Auto Play's turn; else the follow turns the nose toward the player followed (`steerTo`, Z's tracking) and works
    // the thrust, with the phone's levelling left out; a follow that ended by itself lets its thrust go once
    const manual = pitchKeys.dive || pitchKeys.climb || pitchKeys.left || pitchKeys.right || this.flightClimb || this.flightDive ||
      accelerateToggle || thrust || mouse !== null;
    if (manual) {
      this.tracking.stop();
      this.autoPlay?.onEvent({ kind: 'manualControl' });
    }
    const wornRide = this.own?.equipmentObjectIds[PARTS_RIDE];
    if (wornRide !== undefined && this.own?.inventory?.has(wornRide) === true) this.lastRide = wornRide;
    const plan = this.tracking.stepAir(
      {
        pos: own.act.body.pos, delta: own.act.delta, angle: own.act.body.angle, angleX: own.act.angleX,
        accelerating: (own.act.stateFlag & ObjStaF.ACC) !== 0,
      },
      (objectId) => this.followLeader(world, objectId),
      { land: () => this.landRide(), say: (text) => this.sayFollow(text) },
    );
    own.act.steerTo = plan?.steer ?? null;
    const followThrust = plan !== null ? { thrust: plan.thrust } : this.followDrove && !manual ? { thrust: false } : {};
    this.followDrove = plan !== null;
    const input: FlightInput = {
      ...pitchKeys,
      dive: pitchKeys.dive || this.flightDive,
      climb: pitchKeys.climb || this.flightClimb,
      ...(stick.turnStep > 0 && !keyTurn ? { turnShare: stick.turnStep / 3 } : {}),
      ...(this.flightButtons?.touch === true && plan === null ? { level: true } : {}),
      accelerateToggle,
      ...(thrustAsked ? { accelerateHeld: thrust } : {}),
      ...followThrust,
      turboToggle: keys.takePressed('KeyX') || this.flightTurbo,
      trackToggle: keys.takePressed('KeyZ'),
      nextTarget: keys.takePressed('Tab'),
      // 2026-11-20 (mouse-drag): the left button held anywhere on the world attacks the target too (ControlFlying's
      // m_bLButtonDown, WndWorldControlPlayer.cpp:798-833), as with the cursor hidden for the steering
      attack: keys.held('Insert') || this.flightAttack || this.worldButtonDown,
      mouse,
    };
    this.flightTurbo = false;
    this.jumpRequested = false;
    if (input.trackToggle) loop.toggleTracking();
    if (input.nextTarget) {
      const view = this.backCamera.view;
      const forward: Vec3 = view === null ? [0, 0, -1] : toWebPosition([
        view.target[0] - view.position[0], view.target[1] - view.position[1], view.target[2] - view.position[2],
      ]);
      loop.nextFlyTarget(forward);
    }
    loop.attackHeld = input.attack;
    loop.step(false, now);
    this.flightControl!.control(own, input, stage.ground());
    world.step();
    const flight = own.act.flight;
    if (flight?.turned) this.flightControl!.postAngle();
    this.flightControl!.flushAngle(own);
    if (own.corrReport) {
      own.corrReport = null;
      if (own.act.isFlying()) this.flightControl!.corr2(own);
    }
    this.syncViews();
    this.views?.step(world.movers);
    this.stepAudio(world);
    this.effects?.step((objectId) => world.movers.get(objectId)?.act.body);
    this.stepMissiles();
    this.numbers?.step();
    this.stepAngels(world); // 2026-11-10: the angels (CMover::Process)
    this.petParticles.step(); // pets R1: g_ParticleMng.Process (Neuz.cpp:1100)
    this.petWindows?.step(); // pets R2: the pet window's portrait, CWndPetStatus::Process
    this.stepLivePortraits(); // custom (owner 2026-12-02): the face's and the bag's models, CWndInventory::Process
    this.petCare?.step(); // pets R3: the tamer's miracle's spins, CWndPetMiracle::Process
    this.buffPet?.step(); // pets B1: the buff pet window's portrait
    this.refreshQueryEquip(); // 2026-11-17: View Equipment's player, CWndQueryEquip::Process
this.follow(world, stage);
  }

  /** Piece 7 M5: the Land button: the worn ride used again (`ItemUse`), which lands. */
  private landRide(): void {
    const own = this.own;
    const objectId = own?.equipmentObjectIds[PARTS_RIDE];
    if (own === undefined || objectId === undefined || own.inventory?.get(objectId) === undefined) return;
    this.itemUse?.use(objectId, 'bar');
  }

  /** 2026-11-30 (fly-follow): the player followed as the follow reads it (social/follow.ts). */
  private followLeader(world: WorldState, objectId: number): FollowLeader | undefined {
    const m = world.movers.get(objectId);
    return m === undefined ? undefined : { pos: m.act.body.pos, flying: m.act.isFlying(), name: m.name };
  }

  /**
   * 2026-11-30 (fly-follow): CUSTOM, the follow's take-off under a player who flies: the ride last worn, else the first
   * of the bag the level allows (`rideRefusal`'s level test), used as from the task bar (`ItemUse.use`, which says every
   * V15 refusal: the world or land without flight, a disguise, a cast...), the player first stood still, as its cast
   * wants (a walk would cancel it, `OnStateMode`, DPClient.cpp:12419-12422).
   */
  private followTakeOff(own: Mover): 'asked' | 'noRide' | 'refused' {
    const state = this.own, props = this.data?.itemProps, bag = state?.inventory;
    if (state === undefined || props === undefined || bag === undefined || bag === null || this.itemUse === undefined) return 'noRide';
    const usable = (objectId: number): boolean => {
      const item = bag.get(objectId), prop = item === undefined ? undefined : props.get(item.itemId);
      return prop !== undefined && isRide(prop) &&
        rideRefusal({ prop, level: state.level, worldFly: true, landAttr: HAttr.NONE, disguised: false, worn: false }) === null;
    };
    let ride = this.lastRide !== null && usable(this.lastRide) ? this.lastRide : null;
    for (const item of bag.values()) {
      if (ride !== null) break;
      if (usable(item.objectId)) ride = item.objectId;
    }
    if (ride === null) return 'noRide';
    this.ownMover?.stop(own);
    return this.itemUse.use(ride, 'bar') ? 'asked' : 'refused';
  }

  /** 2026-11-30 (fly-follow): the follow's own lines (CUSTOM; V15's follow says nothing). */
  private sayFollow(text: string): void {
    this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKSPACE')?.color ?? 0xffffffff);
  }

  /**
   * The damage numbers and the target corners of the frame just drawn, in CSS pixels of the canvas, through the camera as
   * the renderer drew with it. The corners go around the focus (`CWndWorld::RenderSelectObj`, `WndWorld.cpp:3002-3024`),
   * red or white (`attackMarks`), and, while auto-attacking, around the next target queued (:3041-3056).
   */
  private drawScreenLayers(world: WorldState, stage: WorldStage, views: MoverViews, renderer: WebGLRenderer): void {
    const { x: width, y: height } = renderer.getSize(drawingSize);
    this.numbers?.draw(screenProjector(stage.camera, width, height));
    const marks = this.marks;
    if (marks === undefined) return;
    const focus = this.focus!;
    const loop = this.attackLoop!;
    const rectOf = (objectId: number | null): ScreenRect | null => {
      const mover = objectId === null ? undefined : world.movers.get(objectId);
      const candidate = mover === undefined ? null : views.pickCandidate(mover.objectId);
      if (mover === undefined || candidate === null) return null;
      return focusRect(stage.camera, width, height, candidate.box, candidate.world, mover.act.body.pos);
    };
    const target = focus.targetId === null ? undefined : world.movers.get(focus.targetId);
    const attacking = target !== undefined && attackMarks(target, focus.next, loop.selectsTarget, loop.autoAttack);
    marks.show(rectOf(focus.targetId), attacking, loop.autoAttack ? rectOf(focus.next) : null);
  }

  /**
   * The windows of the frame at `now` (`Hud.frame`): the own numbers and name, and the target bar's mover, which is
   * the attack's mark (`m_pRenderTargetObj`) when there is one, else the focus (`CWndWorld::RenderSelectObj`,
   * `WndWorld.cpp:2720-2723`, called with the focus at :1058); the task bar with the own bars (empty without the own
   * numbers), the attack button, enabled while the focus is a mover the attack would take (`canAttackFocus`), and the
   * Character window while it is open, with the own numbers and the lobby's name, server and channel. After a resize or a
   * turn of the device, once the task bar is laid out for the new size, the open windows are kept on the screen
   * (`refitWindows`, spec §3.10: the windows' layer hides what is past its edges).
   */
  /**
   * The Navigator's frame. 2026-12-12 (lag batch 1): its marker list is made only while the window is open, and about ten
   * times a second; it was made from every mover each frame, open or not. The map and the arrow still move each frame.
   */
  private updateMinimap(world: WorldState, self: Mover | undefined, now: number): void {
    const minimap = this.minimap;
    if (self === undefined || minimap === undefined) return;
    minimap.setPings(arenaPingSpots(this.arena6v6?.pings ?? NO_PINGS, world.movers.values())); // custom (owner 2026-12-23): Scout
    if (!minimap.frame.isOpen) {
      this.minimapMarkers = null;
      return;
    }
    if (this.minimapMarkers === null || now - this.minimapMarkersAt >= SLOW_HUD_MS) {
      this.minimapMarkersAt = now;
      const goalMonsters = this.goalMonsters(); // custom (owner 2026-12-02): marked on the run's map
      const markers: NavigatorMarker[] = [];
      for (const mover of world.movers.values()) {
        if (mover.isSelf || mover.hp <= 0 || isInvisible(mover) || isGameMaster(mover.added.player?.authorization ?? 0) ||
          // custom (owner 2026-12-07): Hide and Seek's Openg is found by looking, not on the Navigator
          isOpengKey(mover.added.npc?.characterKey)) continue;
        markers.push({
          id: mover.objectId, kind: navigatorKind(mover, this.party), name: mover.name, pos: mover.act.body.pos,
          goal: goalMonsters !== null && mover.kind === 'monster' && goalMonsters.has(mover.added.index),
          // custom (owner 2026-12-08, "Add giant indicator on navigation"): giants and bosses by their mover prop's rank
          big: mover.kind === 'monster' ? navigatorBig(this.data?.movers.get(mover.added.index)?.rank) : undefined,
        });
      }
      this.minimapMarkers = markers;
    }
    minimap.update(self.act.body.pos, this.backCamera.heading ?? 0, this.minimapMarkers);
  }

  private drawHud(world: WorldState, now: number): void {
    const self = world.self();
    const loop = this.attackLoop!;
    // 2026-11-10: a focus that went invisible is let go, each frame (CWndWorld, WndWorld.cpp:1054)
    const focused = this.focus!.targetId === null ? undefined : world.movers.get(this.focus!.targetId);
    if (focused !== undefined && isInvisible(focused)) this.focus!.select(null);
    const targetId = loop.renderTargetId ?? this.focus!.targetId;
    const target = targetId === null ? null : world.movers.get(targetId) ?? null;
    // Piece 7 M2: the buffs' icons, the own and the target's, on the world's clock
    const buffNow = world.nowMs();
    // 2026-11-05: the premium timers after the item buffs, and the own level the ES scrolls' bonus depends on
    this.smTimers.tick(performance.now());
    this.lordHud?.step(performance.now()); // 2026-11-11: the Lord windows' clock and the event icons
    this.social?.frame(); // 2026-11-15 (social): the couple window's OnDraw
    this.guildCombatHud?.step(performance.now()); // 2026-11-15: the siege status's count-down
    this.arenaHud?.update(performance.now()); // B5: the arena's count-down, boards and own guild's list
    // custom (owner 2026-12-02): the run's elapsed time and goal list, under the windows open at the left (the phone's quest
    // tracker makes way for the list: `data-has-dungeon-goals`, hud/openWindows.ts)
    this.dungeonHud?.frame(this.worldId);
    if (this.dungeonHud?.goal.shown === true) this.dungeonHud.goal.placeUnder(this.leftColumnBottom(this.dungeonHud.goal.panel));
    // custom (owner 2026-12-23): the Arena's team in the same place
    if (this.arena6v6?.team.shown === true) this.arena6v6.team.placeUnder(this.leftColumnBottom(this.arena6v6.team.element));
    // 2026-12-12 (lag batch 1): what reads the buff lists is made about ten times a second (each frame made new lists and
    // looks, garbage a phone then stops to collect); the target's at once when the target changes
    const slow = now - this.slowHudAt >= SLOW_HUD_MS;
    if (slow) {
      this.slowHudAt = now;
      this.buffStatus?.update(self?.buffs.list(buffNow) ?? [], this.data!.skills, buffNow, {
        sm: this.smTimers.list(), level: this.own?.level ?? 1, resist: this.resistElements,
      });
    }
    if (slow || targetId !== this.targetBuffsFor) {
      this.targetBuffsFor = targetId;
      this.targetBuffs?.update(target?.buffs.list(buffNow) ?? [], this.data!.skills, buffNow, this.element.clientWidth);
    }
    const gameMaster = isGameMaster(self?.added.player?.authorization ?? 0);
    this.hud!.frame(now, this.own, self?.name ?? this.entry.character.name, target, gameMaster);
    this.refreshShortcutAlerts(now); // custom (owner 2026-11-30): the shortcuts' red dots
    // 2026-11-05: the chat's command suggestions offer what the own account's authorization reaches
    const authorization = self?.added.player?.authorization;
    if (authorization !== undefined && authorization !== this.chatAuthorization) {
      this.chatAuthorization = authorization;
      this.chatWindow?.setAuthorization(authorization);
    }
    this.taskBar!.update(this.own, this.barData());
    // 2026-11-12 (owner): a phone's chat stands on its task bar, at the bar's left and width
    if (this.chatWindow instanceof NeuzChat) this.chatWindow.dock(this.taskBar!.phoneDock);
    // custom (owner 2026-11-30): and the tab that folds them away, at their right (none on a desktop); the touch controls
    // round Attack it must not cover are read only when the bar or the chat moved
    this.barFold?.place(this.taskBar!.phoneDock, this.chatWindow instanceof NeuzChat ? this.chatWindow.dockedTop : null,
      () => foldObstacles(this.hud?.element ?? null));
    this.nearbyItems?.update(world.groundItems, self?.act.body.pos ?? null);
    // 2026-11-05: the ticket in use (GetTicket), which the bag draws faded: redrawn when it changes
    const ticket = !slow ? this.ticketInUse
      : this.own?.inventory && self !== undefined ? ticketInUse(this.own.inventory.values(), this.data!.itemProps,
        self.buffs.list(buffNow).filter((b) => b.buffType === 0).map((b) => b.id)) : null;
    if (ticket !== this.ticketInUse) {
      this.ticketInUse = ticket;
      if (this.own) this.inventoryWindow?.update(this.own, true);
    }
    // 2026-12-08 (owner): the Item Time window's rows and times, while it is open (CWndCommItemCtrl::OnDraw)
    if (slow && this.itemTimeWindow?.isOpen === true) this.itemTimeWindow.update(this.itemTimeState(self?.buffs.list(buffNow) ?? [], ticket));
    // 2026-11-09 (pets R2): the summoned raised pet's item, drawn faded, likewise; custom (owner 2026-12-19): and the looter pet's
    // custom (owner 2026-12-22): and the worn mount's (the server's buff of the mount item; the cast has not ended yet: not faded)
    if (slow) this.mountSlot = this.own?.inventory && self !== undefined ? mountSlotInUse(this.own.inventory.values(), mountItemOf(self.buffs)) : null;
    const petSlot = bagInUseKey(this.own, this.mountSlot);
    if (petSlot !== this.bagPetSlot) {
      this.bagPetSlot = petSlot;
      if (this.own) this.inventoryWindow?.update(this.own, true);
    }
    if (this.own) this.inventoryWindow?.update(this.own);
    this.petWindows?.frame(); // 2026-11-09 (pets R2): the pet's status window, drawn as OnDraw draws it each frame
    this.xmas?.frame(); // custom (owner 2026-12-12/13): the bag's counts and the times left
    this.cases?.frame(); // custom (owner 2026-12-19): the reel and the Perins held
    this.itemNpc?.craftAccessory.refresh(); // custom (owner 2026-12-23): the pieces and the Craft Stones held
    this.itemNpc?.exProtect.refresh(); // custom (owner 2026-12-23): the four scrolls held
    // custom (owner 2026-12-23): the GM Panel's line for game masters and Event GMs only, and the open panel kept as things are
    if (slow) {
      this.taskBar?.menu.setShown(AppId.GM_PANEL, seesGmPanel(self?.added.player?.authorization ?? 0));
      this.gmPanel?.refresh();
    }
    this.syncLivePortraits(now); // custom (owner 2026-12-02): the face's and the bag's animated models
    this.buffPet?.frame(); // 2026-11-09 (pets B1): the buff pet's window, its Process and OnDraw
    this.inventoryWindow?.drawCooldowns((objectId) => this.itemUse?.cooldownDone(objectId) ?? null); // 2026-11-05
    // 2026-11-05: the upgrade cursor's wait, and its mode ended by a move (CWndWorld::Process, WndWorld.cpp:8050-8097)
    const upgradeSelf = this.world?.self();
    if (upgradeSelf !== undefined && (upgradeSelf.act.state & ObjSta.MOVE_ALL) !== ObjSta.STAND) {
      this.upgrade?.cancel();
      this.itemWindows?.disarm(); // and the monster summon's cursor (WndManager.cpp:3377)
      this.itemWindows?.playerMoved(); // and the element change (WndWorld.cpp:8487-8491)
      this.upgradeNpc?.piercing.dismiss(); // and the Upgrade Specialist's windows (:8360-8362, :8493-8495)
      this.upgradeNpc?.safety.dismiss();
      this.jewels?.dismiss(); // 2026-11-10: and the jewel windows (:8198-8222)
      this.itemNpc?.dismiss(); // 2026-11-11: and the item NPC windows (:8198-8496)
      this.xmas?.close(); // custom (owner 2026-12-12/13)
      this.bankHud?.moved(); // 2026-11-10 (bank-mail): and the bank (:8313-8337)
      this.guildBankHud?.moved(); // 2026-11-15: and the guild bank (:8351-8356)
      this.postHud?.moved(); // and the post (:8383-8394)
      this.summonAngel?.dismiss(); // 2026-11-10: and Summon Angel with the bag (:8154-8165)
    }
    this.upgrade?.step();
    this.syncBuffWings(performance.now());
    // 2026-11-09 (pets B1): a mover's m_dwMoverSfxId makes its aura when it has none (CMover::Process, Mover.cpp:3958-3961)
    if (this.world !== undefined && this.effects !== undefined) {
      const effects = this.effects;
      this.auras.sync(this.world.movers.values(), (request) => effects.play(request));
    }
    // 2026-11-09: the name tags again once a second, for a Master's mark that changes with the level (and a job change)
    if (performance.now() - this.lastTagCheck > 1000) {
      this.lastTagCheck = performance.now();
      this.recolorTags();
    }
    this.upgradeNpc?.safety.step();
    this.jewels?.setting.step(performance.now()); // 2026-11-10: Jewel Setting's turn (Process, WndField.cpp:19993-20050)
    this.beautyShop?.frame(performance.now()); // 2026-11-15: the beauty windows' turning model (OnDraw, WndShop.cpp:1212-1290)
    this.inventoryWindow?.drawUpgrade();
    // the dialogue and the menu go with their NPC or when the player moves (WndWorld.cpp:8052-8081)
    const dialogNpc = this.dialog?.npcId ?? null;
    if (dialogNpc !== null && !dialogueStays(world.movers.get(dialogNpc), self)) this.dialog!.close();
    const menuNpc = this.moverMenu?.npcId ?? null;
    if (this.moverMenu?.isOpen === true &&
      (menuNpc === null ? !ownStands(self) : !dialogueStays(world.movers.get(menuNpc), self))) this.moverMenu.close();
    // 2026-11-15: the siege's NPC windows go when the player moves (WndWorld.cpp:8402-8436)
    if (this.guildCombatHud?.isOpen === true && !ownStands(self)) this.guildCombatHud.closeForMove();
    // 2026-11-24 (owner): another's shop window goes when the player moves, with the bag it opened (WndWorld.cpp:8056-8114)
    if (this.personalShop?.browsing === true && !ownStands(self)) this.personalShop.moved();
    if (this.stallShop?.isOpen === true && !ownStands(self)) this.stallShop.moved(); // custom (vendor-stall)
    this.shopWindow?.update();
    // 2026-11-10: the personal shop's slots follow the bag (the names and counts of the own items)
    if (this.own !== undefined && this.own.inventoryRevision !== this.vendorRevision) {
      this.vendorRevision = this.own.inventoryRevision;
      this.personalShop?.refresh();
    }
    this.teleporter?.update();
    if (this.worldMap?.isOpen === true) this.worldMap.update(this.mapView(), this.partyMarks(world));
    this.chatWindow?.setParty(this.party.size() > 0);
    const partyHud = this.partyHud;
    if (partyHud !== undefined && (partyHud.window.frame.isOpen || partyHud.quick.frame.isOpen)) {
      partyHud.update(this.partyView(world), loop.autoAttack);
    }
    // the mode icons, while mode 4 is on or the leader is in view (RenderBuff, WndWorld.cpp:10637-10745)
    const leader = this.party.members[0];
    partyHud?.updateIcons(this.party.modeOn(4) || (leader !== undefined && world.moverByPlayerId(leader.playerId) !== undefined));
    this.friendHud?.update();
    this.guildHud?.update();
    this.bankHud?.update(); // 2026-11-10 (bank-mail): drawn live from the own banks
    this.guildBankHud?.update(); // 2026-11-15: and the guild bank
    this.updatePocket(); // 2026-11-17: and the Backpack
    this.housingHud?.update(); // 2026-11-15: and the Housing list's times
    this.guildHouseHud?.update(); // 2026-11-15: the guild house's time left, its storage and strip
    this.postHud?.update();
    this.codeMailTaker?.update(performance.now()); // custom (owner 2026-11-20): asks the mailbox after a redeem
    this.voteMailTaker?.update(performance.now()); // custom (owner 2026-11-26): and after a vote reward claim
    this.quizMailTaker?.update(performance.now()); // custom (owner 2026-11-28): and after a quiz win
    this.dropMailTaker?.update(performance.now()); // custom (owner 2026-12-23): and after a VIP Drop's claim
    this.inviteMailTaker?.update(performance.now()); // 2026-12-25: and after an invite reward's claim
    // the new-mail notice follows the own MODE_MAILBOX (ADD_OBJ, MODIFYMODE)
    const mailOn = ((self?.added.player?.mode ?? 0) & Mode.MAILBOX) !== 0;
    if (this.mailNotice !== undefined && this.mailNotice.shown !== mailOn) this.mailNotice.set(mailOn);
    // custom (owner 2026-11-20): the mode turning on (at entry too, where no MODIFYMODE comes) asks for code mails
    this.codeMailTaker?.mailMode(mailOn, performance.now());
    this.voteMailTaker?.mailMode(mailOn, performance.now());
    this.quizMailTaker?.mailMode(mailOn, performance.now());
    this.dropMailTaker?.mailMode(mailOn, performance.now());
    this.inviteMailTaker?.mailMode(mailOn, performance.now());
    if (this.questTracker !== undefined || this.questWindow !== undefined) {
      const questState = this.questState();
      this.questTracker?.update(questState);
      this.questWindow?.update(questState);
    }
    if (self !== undefined) this.syncDungeonMap(self.act.body.pos); // custom (owner 2026-12-02)
    this.updateMinimap(world, self, now);
    // 2026-11-10: in the Arena "Revive here" is always greyed (CWndRevival::OnDraw, WndField.cpp:12161-12172)
    // custom (owner 2026-12-01): and in a dungeon run with no Scroll of Resurrection left (the World refuses it)
    this.reviveWindow?.update((this.itemUse?.canRevive ?? false) && !isArena(this.worldId) && this.dungeonHud?.scrollsExhausted !== true);
    if (this.chatWindow instanceof NeuzChat) this.chatWindow.update();
    if (this.resized) {
      this.resized = false;
      refitWindows(this.element.ownerDocument);
      this.buffStatus?.refit(); // 2026-11-05: a moved buff display stays on the screen too
    }
    // custom (owner 2026-11-20): with nothing selected outside town it is enabled while a monster is there to take
    // (the obstacle check is left to the press); a hidden button (no touch screen) asks nothing
    this.attackButton!.update(loop.canAttackFocus ||
      (!this.attackButton!.element.hidden && this.nearestForButton(false) !== null));
    const ownMover = this.world?.self();
    const gait = ownMover !== undefined && (ownMover.act.stateFlag & ObjStaF.WALK) !== 0 ? 'walk' : 'run';
    if (this.gaitButton!.element.dataset.gait !== gait) {
      this.gaitButton!.element.dataset.gait = gait;
      this.gaitButton!.element.textContent = gait.toUpperCase();
    }
    this.gaitButton!.update(ownMover !== undefined && !ownMover.act.isDie());
    this.jumpButton!.update(ownMover !== undefined && !ownMover.act.isDie() &&
      (ownMover.act.state & (ObjSta.JUMP_ALL | ObjSta.DMG_ALL)) === 0 &&
      ((ownMover.act.state & ObjSta.ATK_ALL) === 0 || loop.autoAttack));
    this.actionSlotButton!.update(ownMover !== undefined && !ownMover.act.isDie());
    if (this.own !== undefined && this.characterWindow?.frame.isOpen === true) this.characterWindow.update(this.own, this.entry, now, this.ownRun());
    if (this.own !== undefined && this.skillWindow?.isOpen === true) this.skillWindow.update(this.own);
    if (this.motionWindow?.isOpen === true) this.motionWindow.refresh(); // 2026-11-14: the phone's pick marks
    if (this.autoPlayWindow?.isOpen === true) this.autoPlayWindow.refresh(); // custom (owner 2026-11-15)
    if (this.advanceAssistWindow?.frame.isOpen === true) this.advanceAssistWindow.refresh(); // custom (owner 2026-12-02)
    this.awaken?.update(); // custom (owner 2026-11-19): its slots and panel follow the bag; nothing while closed
    this.transfers?.update(); // custom (owner 2026-12-21): and the transfer windows
    this.combine?.update(); // custom (owner 2026-12-29): and the Combine window
    if (this.awaken?.isOpen !== true && this.awakenInfo?.isOpen === true) this.awakenInfo.close(); // custom (owner 2026-12-08)
    this.autoButton?.refresh(); // custom (owner 2026-11-15)
    this.assistButton?.refresh(); // custom (owner 2026-12-07)
    // custom (owner 2026-11-28): the Quiz Event's icon and window follow the poller and the server's timers
    this.quizIcon?.refresh();
    this.placeQuizIcon();
    // custom (owner 2026-12-07): Hide and Seek's badge counts down from the World's last state
    const hideSeek = this.hideSeekState;
    const hideSeekText = hideSeekBadgeText(hideSeek?.state, hideSeek?.receivedAt ?? 0, performance.now());
    this.hideSeekIcon?.refresh(hideSeekText, hideSeekText === null ? '' : hideSeekRulesTitle(hideSeek!.state.minPoints));
    this.placeHideSeekIcon();
    this.placeDropsIcon(); // custom (owner 2026-12-23)
    this.quizWindow?.update();
    // custom (owner 2026-12-17): Arena 6v6's clocks, and the walk's cap while in a match
    this.arena6v6?.frame();
    this.world?.setSpeedCapPct(this.arena6v6?.speedCapPct ?? null);
  }

  /**
   * custom (owner 2026-11-29, "Put the QUIZ EVENT LIVE under navigator"): the Quiz Event badge, centred under the
   * Navigator wherever it stands (it can be moved); at the top right while the Navigator is closed. Read from the
   * frame's own numbers (its inline left/top and its size), so no frame forces a layout; written only on a change.
   */
  private placeQuizIcon(): void {
    const icon = this.quizIcon?.element;
    if (icon === undefined || icon.hidden) return;
    const spot = this.navigatorSpot();
    if (icon.dataset.spot === spot) return;
    icon.dataset.spot = spot;
    const [left, top, width] = spot === '' ? [] : spot.split(' ');
    icon.classList.toggle('is-under-navigator', spot !== '');
    icon.style.left = left === undefined ? '' : `${left}px`;
    icon.style.top = top === undefined ? '' : `${top}px`;
    icon.style.width = width === undefined ? '' : `${width}px`;
  }

  /** Under the Navigator, "left top width" in pixels; '' while it is closed (the Quiz and Hide and Seek badges). */
  private navigatorSpot(): string {
    const nav = this.minimap?.frame;
    if (nav === undefined || !nav.isOpen) return '';
    const { x, y } = nav.position;
    const { width, height } = nav.scaledSize;
    return `${Math.round(x)} ${Math.round(y + height + 2)} ${Math.round(width)}`;
  }

  /**
   * custom (owner 2026-12-07): Hide and Seek's badge in the Quiz icon's place (`placeQuizIcon`), and a line lower
   * (`.is-below-quiz`) while the Quiz icon shows. Its one line of words is wider than the Navigator, so it is centred on
   * its own width and kept whole on the screen; it is measured (one layout) only when its place or the shape of its words
   * changes (the digits are all one width), not each second.
   */
  private placeHideSeekIcon(): void {
    const icon = this.hideSeekIcon?.element;
    if (icon === undefined || icon.hidden) return;
    const spot = this.navigatorSpot();
    const belowQuiz = this.quizIcon !== undefined && !this.quizIcon.element.hidden;
    const shape = (icon.textContent ?? '').replace(/[0-9]/g, '0');
    const key = `${spot}|${belowQuiz ? 1 : 0}|${shape}`;
    if (icon.dataset.spot === key) return;
    icon.dataset.spot = key;
    icon.classList.toggle('is-under-navigator', spot !== '');
    icon.classList.toggle('is-below-quiz', belowQuiz);
    if (spot === '') {
      icon.style.left = '';
      icon.style.top = '';
      return;
    }
    const [left, top, width] = spot.split(' ').map(Number) as [number, number, number];
    icon.style.top = `${top}px`;
    const own = icon.offsetWidth;
    const room = this.hud?.element.clientWidth ?? left + width;
    icon.style.left = `${Math.round(Math.max(4, Math.min(left + (width - own) / 2, room - 4 - own)))}px`;
  }

  /**
   * custom (owner 2026-12-23): the VIP Drops' gift, centred under the Navigator (at the top right while it is closed), below
   * the Quiz and Hide and Seek badges while those show (`--drops-lines`, style.css). Written only on a change.
   */
  private placeDropsIcon(): void {
    const icon = this.vipDropsIcon?.element;
    if (icon === undefined || icon.hidden) return;
    const spot = this.navigatorSpot();
    const quiz = this.quizIcon !== undefined && !this.quizIcon.element.hidden, seek = this.hideSeekIcon !== undefined && !this.hideSeekIcon.element.hidden;
    const key = `${spot}|${quiz ? 1 : 0}${seek ? 1 : 0}`;
    if (icon.dataset.spot === key) return;
    icon.dataset.spot = key;
    icon.classList.toggle('is-below-quiz', quiz);
    icon.classList.toggle('is-below-seek', seek);
    icon.classList.toggle('is-under-navigator', spot !== '');
    const [left, top, width] = spot === '' ? [] : spot.split(' ').map(Number) as [number, number, number];
    icon.style.left = left === undefined ? '' : `${left + width! / 2}px`;
    icon.style.top = top === undefined ? '' : `${top}px`;
    icon.style.setProperty('--nav-half', `${(width ?? 0) / 2}px`);
  }

  /**
   * A window of Piece 4 the task bar opens or closes (`ObjectExecutor` on its applet: the Start menu, a slot, its hotkey):
   * the status window, with own numbers to show (as T does); the Character window (`openCharacter`); the skill tree window,
   * with own numbers (`SkillWindow.toggle`, which asks first when points were placed).
   */
  private openWindow(window: TaskBarWindow): void {
    if (window === 'navigator') { this.minimap?.toggle(); return; }
    if (window === 'worldmap') {
      // ObjectExecutor does nothing while the NPC dialog is open (WndManager.cpp:2570-2576)
      if (this.dialog?.frame.isOpen === true) return;
      this.worldMap?.toggle(this.mapView());
      // the map holds the presses and the keys but the moves' from here: what it holds lets go (the plan's Ruling 4;
      // 2026-11-11: the moves' keys stay held, so a walk or a flight goes on under it, releaseForMap)
      if (this.worldMap?.isOpen === true) this.releaseForMap();
      return;
    }
    // custom (owner 2026-11-30): a folded phone chat comes back first (phoneBarFold.ts)
    if (window === 'chat') { this.barFold?.unfold(); this.chatWindow?.open(); return; }
    if (window === 'party') { this.partyHud?.toggle(); return; }
    // 2026-11-10: APP_MESSENGER_EX, E (FuncApplet.cpp:260)
    if (window === 'messenger') { this.friendHud?.toggle(); return; }
    // 2026-11-10: APP_GUILD, G (FuncApplet.cpp:245): the guild window, opened even without a guild (WndGuild.cpp:115-125)
    if (window === 'guild') { this.guildHud?.toggle(); return; }
    // 2026-11-11: APP_LORD_SKILL, L (FuncApplet.cpp:166-171): the Lord Skill window, the Lord's only
    if (window === 'lordSkill') { this.lordHud?.openSkills(); return; }
    // 2026-11-17: APP_BAG_EX, B (FuncApplet.cpp:222): the Backpack
    if (window === 'bagEx') { this.pocketHud?.toggle(); return; }
    // 2026-11-14: APP_MOTION, O (FuncApplet.cpp:198): the Motion window
    if (window === 'motion') { this.motionWindow?.toggle(); return; }
    // 2026-12-08 (owner, "Can you make the J or duration window from the original flyff work"): APP_COMM_ITEM, J
    // (FuncApplet.cpp:225): the Item Time window
    if (window === 'itemTime') { this.itemTimeWindow?.toggle(); return; }
    // 2026-11-15: APP_HOUSING, Y (FuncApplet.cpp:176): the Housing window
    if (window === 'housing') { this.housingHud?.toggle(); return; }
    // 2026-11-15: APP_GH_FURNITURE_STORAGE, R (FuncApplet.cpp:180): the guild's Furniture Storage
    if (window === 'guildFurniture') { this.guildHouseHud?.toggleStorage(); return; }
    if (window === 'teleport') { this.teleportWindow?.toggle(); return; } // custom (owner 2026-11-19): the Teleport window
    if (window === 'redeemCode') { this.redeemCodeWindow?.toggle(); return; } // custom (owner 2026-11-20): the Redeem Code window
    if (window === 'quickJob') { this.quickJobWindow?.toggle(); return; } // custom (owner 2026-11-20): the Quick Job Change window
    if (window === 'itemDirectory') { this.itemDirectoryWindow?.toggle(); return; } // custom (owner 2026-11-24): the Item Directory
    if (window === 'vote') { this.voteWindow?.toggle(); return; } // custom (owner 2026-11-26): the GTOP100 Vote window
    if (window === 'vipDrops') { this.vipDrops?.toggle(); return; } // custom (owner 2026-12-23): the VIP Drops window
    if (window === 'invite') { this.inviteWindow?.toggle(); return; } // 2026-12-25: the Invite Friends window
    if (window === 'dungeons') { this.dungeonHud?.toggle(); return; } // custom (owner 2026-12-01): the Dungeons window
    if (window === 'arena6v6') { this.arenaSix().window.toggle(); return; } // custom (owner 2026-12-17): the Arena 6v6 window
    if (window === 'quickSell') { this.shopWindow?.toggleQuick(); return; } // custom (owner 2026-12-08): the Quick Sell window
    // custom (owner 2026-12-02): Advance Assist; admins only from 2026-12-03, open to everyone again 2026-12-08 ("open this
    // feature for public"). The World still refuses a non-GM main while its WorldServer.ini says AssistAdminOnly 1.
    if (window === 'advanceAssist') { this.advanceAssistWindow?.toggle(); return; }
    if (window === 'quiz') { this.quizWindow?.toggle(); return; } // custom (owner 2026-11-28): the Quiz Event window
    if (window === 'cases') { this.cases?.toggle(); return; } // custom (owner 2026-12-19): the Cases window
    if (window === 'gmPanel') { this.gmPanel?.toggle(); return; } // custom (owner 2026-12-23): the GM Panel; it opens for no player
    if (window === 'partyFinder') { this.partyHud?.finder.toggle(); return; } // custom (owner 2026-11-30): the Party Finder
    if (window === 'guildFinder') { this.guildHud?.finder.toggle(); return; } // custom (owner 2026-11-30): the Guild Finder
    if (window === 'couple') { this.social?.coupleWindow.toggle(); return; } // 2026-11-15 (social)
    // 2026-11-15 (owner, Guild Siege C2): the Siege Ranking window, from the Start menu and the icons
    if (window === 'siegeRanking') { this.guildCombatHud?.siegeRanking.toggle(); return; }
    // custom (owner 2026-11-15): the Auto Play window, from the Start menu
    if (window === 'autoPlay') { this.autoPlayWindow?.toggle(); return; }
    // custom (owner 2026-11-16): the Pet Filter window, from the Start menu and U
    if (window === 'petFilter') { this.petFilterWindow?.toggle(this.petFilter); return; }
    // custom (owner 2026-11-19): the Awaken window, from the Start menu
    if (window === 'awaken') { this.awaken?.toggle(); return; }
    // custom (owner 2026-12-16, vendor-stall): the My Stall window, from the Start menu
    if (window === 'myStall') { this.stallShop?.toggleMine(); return; }
    // 2026-11-10: APP_VENDOR_REVISION, the personal shop, refused while the Summon Angel window is open (WndManager.cpp:2685-2695)
    if (window === 'vendor') {
      if (this.summonAngel?.isOpen === true) this.say('TID_GAME_SUMMONANGELUSING');
      else this.personalShop?.toggle();
      return;
    }
    if (window === 'quests') { this.questWindow?.toggle(this.hud?.element.clientWidth ?? 0, this.questState()); return; }
    if (window === 'option') { this.optionWindow?.toggle(); return; }
    if (window === 'inventory') {
      if (this.own) {
        this.inventoryWindow?.toggle(this.own);
        if (this.inventoryWindow?.frame.isOpen) void this.makePortrait(true);
      }
    } else if (window === 'status') {
      if (this.own !== undefined) this.hud?.status.toggle();
    } else if (window === 'character') {
      this.openCharacter();
    } else if (this.own !== undefined) {
      this.skillWindow?.toggle(this.own);
    }
  }

  /**
   * 2026-11-15 (housing): Install of a piece (`LoadToDeploy`, WndHousing.cpp:500-505): its copy follows the pointer. On a
   * phone the Housing window steps aside meanwhile (it would cover the room) and comes back when the piece ends.
   */
  private startPlacement(itemId: number, ctrlIndex: number, options: PlacementOptions, done: (placed: Placed) => void): boolean {
    const started = this.placement?.start(itemId, ctrlIndex, options) ?? false;
    this.placementDone = started ? done : null;
    const doc = this.element.ownerDocument;
    if (started && isPhone(doc) && this.housingHud?.housing.isOpen === true) {
      this.housingHud.housing.window.close();
      this.housingAway = true;
    }
    return started;
  }

  /** A left press or the phone's OK while placing (WndWorld.cpp:6814-6826): red says so and stays, else the request goes. */
  private confirmPlacement(): void {
    const result = this.placement?.confirm() ?? null;
    if (result === 'collide') { this.say('TID_GAME_HOUSING_INSTALL_FAIL01'); return; }
    if (result === null) return;
    const done = this.placementDone;
    this.placementDone = null;
    done?.(result);
    this.placementEnded();
  }

  /** Escape or the phone's Cancel: `EndDeploy` with no request. */
  private endPlacement(): void {
    this.placement?.cancel();
    this.placementDone = null;
    this.placementEnded();
  }

  private placementEnded(): void {
    if (this.housingAway && this.housingHud?.housing.isOpen === false) this.housingHud.toggle();
    this.housingAway = false;
  }

  /** 2026-11-15 (housing): HOUSING_PAPERINGINFO's papers (`ChangeWallTex`, `ChangeTileTex`), kept for this world's stage. */
  private roomPapering(event: Extract<HousingEvent, { kind: 'papering' }>): void {
    if (event.reset === true) this.paperingState = { wall: null, floor: null };
    if (event.wall !== undefined) this.paperingState.wall = event.wall;
    if (event.floor !== undefined) this.paperingState.floor = event.floor;
    this.papering?.set(event);
  }

  /** A line of the messages window, `PutString( prj.GetText( id ), NULL, prj.GetTextColor( id ) )`: the skill use's texts. */
  private say(id: string): void {
    const entry = this.data?.texts.get(id);
    if (entry !== undefined && entry.text !== '') this.hud?.messages.add(entry.text, entry.color);
  }

  /**
   * 2026-11-17 (view-equip-options): `CDPClient::OnQueryEquip` (DPClient.cpp:15706-15736): for a player in view, the View
   * window made again with its parts' extras, and its model drawn.
   */
  private openQueryEquip(objectId: number, parts: readonly QueryEquipPart[]): void {
    const target = this.queryEquipTarget(objectId);
    if (target === null || this.queryEquipWindow === undefined) return;
    this.queryEquipWindow.open(target, parts);
    void this.makeQueryEquipPreview(objectId);
  }

  /** The player View Equipment shows, as the world has it now; null for one not in view. */
  private queryEquipTarget(objectId: number): QueryEquipTarget | null {
    const mover = this.world?.movers.get(objectId);
    const player = mover?.added.player;
    if (mover === undefined || player === undefined || mover.kind !== 'player') return null;
    return { objectId, name: mover.name, viewer: { sex: player.sex, job: player.job, level: player.level }, worn: player.worn };
  }

  /**
   * The View window's player (`CWndQueryEquip::Process`, WndField.cpp:524-549): the window closed once it is gone, its slots
   * drawn again when its parts changed, and with `dressed` its model too.
   */
  private refreshQueryEquip(dressed = false): void {
    const window = this.queryEquipWindow, id = window?.objectId ?? null;
    if (window === undefined || id === null) return;
    const target = this.queryEquipTarget(id);
    if (target === null) { window.close(); return; }
    window.update(target);
    if (dressed) void this.makeQueryEquipPreview(id);
  }

  private readonly newestQueryPreview = latestOnly<HTMLCanvasElement>();

  /** The View window's model (WIDC_CUSTOM20): the player dressed as it is, drawn once as the bag's (`renderPortrait`). */
  private async makeQueryEquipPreview(objectId: number): Promise<void> {
    const stageGeneration = this.stageGeneration;
    const mover = this.world?.movers.get(objectId);
    const services = this.services, data = this.data, page = this.page;
    if (mover === undefined || services === undefined || data === undefined || page === undefined) return;
    const look = lookOf(mover, data);
    if (look === null) return;
    const report = (message: string): void => this.reportOnce(`view equipment: ${message}`, new Error(message));
    const gone = (): boolean => this.over || stageGeneration !== this.stageGeneration || this.queryEquipWindow?.objectId !== objectId;
    try {
      const model = await loadMoverModel(services)(look, report);
      const held = await loadHeldItems(services, data)(look, report);
      try {
        for (const item of held) attachHeld(model, item.item, item.slot);
        const key = look.motion(Mti.STAND);
        const motion = key === null ? null : await loadMotion(services, key);
        if (gone()) return;
        const canvas = await this.newestQueryPreview(renderPortrait(page.renderer, model, motion, this.element.ownerDocument, true));
        if (canvas !== null && !gone()) this.queryEquipWindow?.setPreview(canvas);
      } finally {
        for (const item of held) { item.item.removeFromParent(); item.release(); }
        model.release();
      }
    } catch (error) {
      if (!this.over) report(messageOf(error));
    }
  }

  /**
   * 2026-11-17 (view-equip-options): `CMover::PlayCombatMusic` (MoverMove.cpp:31-61) as the own player attacks: with the
   * Option window's Battle Music on, the battle track of where the player stands, once.
   */
  private playCombatMusic(): void {
    const own = this.world?.self();
    if (own === undefined) return;
    const [x, , z] = own.act.body.pos;
    const id = combatMusicOf(this.gameOptions.battleMusic, this.worldId, this.stage?.manifest.indoor === true, x, z);
    if (id !== null) this.sounds?.serverMusic(id);
  }

  /** 2026-11-17 (view-equip-options): Translucency, `CWndBase::m_nAlpha` 128 or 255: the windows' pictures (style.css). */
  private applyWindowAlpha(translucent: boolean): void {
    this.hud?.element.toggleAttribute('data-translucent', translucent);
  }

  /**
   * custom (owner 2026-11-15): the messages Auto Play stops on or loots by: any whisper to us, normal chat from a GM in
   * view (never a broadcast: GM chat, /system, shouts reach everyone), a teleport (REPLACE), and the pickup lines.
   */
  private autoPlayMessage(objectId: number, value: WorldMessage, self: Mover | undefined): void {
    const play = this.autoPlay;
    if (play === undefined) return;
    if (value.type === 'whisper' && value.search === 0 && value.fromId !== self?.objectId && value.sender !== self?.name) {
      play.onEvent({ kind: 'whisper', from: value.sender });
    } else if (value.type === 'chat' && objectId !== self?.objectId) {
      const speaker = this.world?.movers.get(objectId);
      if (speaker !== undefined && isGameMaster(speaker.added.player?.authorization ?? 0)) play.onEvent({ kind: 'gmTalk', from: speaker.name });
    } else if (value.type === 'replace') play.onEvent({ kind: 'replace' });
    else if (value.type === 'clearUseSkill' && objectId === self?.objectId) play.onEvent({ kind: 'skillRefused', skillIndex: -1 });
    else if (value.type === 'endSkillQueue') play.onEvent({ kind: 'chainEnded' });
    else if (value.type === 'definedText') {
      if (value.textId === TID_GAME_SKILLWAITTIME) play.onEvent({ kind: 'skillRefused', skillIndex: -1 });
      if (value.textId === TID_GAME_MODIFY_ATTACK_SPEED) play.onEvent({ kind: 'attackRefused' }); // 2026-11-30 (attack-speed)
      const picking = play.lootingId;
      if (value.textId === TID_GAME_LACKSPACE) play.onEvent({ kind: 'bagFull' });
      else if (value.textId === TID_GAME_PRIORITYITEMPER && picking !== null) play.onEvent({ kind: 'pickRefused', id: picking });
      else if (value.textId === TID_GAME_REAPITEM && picking !== null) play.onEvent({ kind: 'picked', id: picking });
    }
  }

  /**
   * 2026-11-30 (owner's video, a Lv60 Assist's Yes did nothing): the World's refusal of the Quick Job Change's Yes shows in
   * its window (`quickJobRefusal`): it went only to the chat, folded on that phone, and to the line under the window.
   */
  private quickJobAnswer(value: WorldMessage): void {
    const window = this.quickJobWindow, data = this.data;
    if (window === undefined || data === undefined || !window.waiting) return;
    if (value.type !== 'serverText' && value.type !== 'definedText') return;
    const reason = quickJobRefusal(value, (textId, args) => formatDefinedText(data.texts, textId, args).text);
    if (reason !== null) window.refused(reason);
  }

  /** custom (owner 2026-11-15): the step's hits, deaths, flight, own death, EXP, bag and new drops, for Auto Play. */
  private autoPlayChanges(changes: WorldChanges): void {
    const play = this.autoPlay, world = this.world;
    if (play === undefined || world === undefined) return;
    const self = world.self();
    const party = this.autoPlayParty();
    for (const event of changes.combat) {
      if (event.kind === 'hit') {
        play.onEvent({ kind: 'hit', attackerId: event.attackerId, victimId: event.victimId });
        if (self !== undefined && event.victimId === self.objectId && event.attackerId !== self.objectId) {
          const attacker = world.movers.get(event.attackerId);
          play.onEvent({ kind: 'hitBy', attackerId: event.attackerId, attackerIsPlayer: attacker?.kind === 'player', name: attacker?.name ?? '' });
        }
      } else if (event.kind === 'death' && self !== undefined && (event.attackerId === self.objectId || party.has(event.attackerId))) {
        const victim = world.movers.get(event.victimId);
        if (victim !== undefined && victim.kind === 'monster') {
          play.onEvent({ kind: 'kill', targetId: event.victimId, pos: [...victim.act.body.pos] as Vec3 });
        }
      } else if (event.kind === 'flight' && event.flying && event.moverId === self?.objectId) play.onEvent({ kind: 'flying' });
      // 2026-11-17: our own swings, an attack for the 5 s rule
      else if (event.kind === 'swing' && event.attackerId === self?.objectId) play.onEvent({ kind: 'swing', attackerId: event.attackerId, targetId: event.targetId });
    }
    for (const event of changes.own) {
      if (event.kind === 'died' || event.kind === 'revived') play.onEvent({ kind: event.kind });
    }
    // the own EXP gained (SETEXP has no event of its own): the rise since the last step, at the same level
    const own = this.own;
    if (own !== undefined) {
      const level = own.level, exp = own.exp;
      if (this.autoPlayExp !== null && this.autoPlayExp.level === level && exp > this.autoPlayExp.exp) {
        play.onEvent({ kind: 'exp', gained: Number(exp - this.autoPlayExp.exp) });
      }
      this.autoPlayExp = { level, exp };
      if (own.inventoryRevision !== this.autoPlayBagRevision) {
        this.autoPlayBagRevision = own.inventoryRevision;
        play.onEvent({ kind: 'bagChanged' });
      }
    }
    // the drops that came since the last step; custom (owner 2026-11-16): not the items the Pet Filter leaves behind
    for (const [id, drop] of world.groundItems) {
      if (this.autoPlayDrops.has(id)) continue;
      if (petFilterBlocks(this.petFilter, this.data?.itemProps.get(drop.item.itemId))) continue;
      play.onEvent({ kind: 'itemAppeared', id, pos: [...drop.pos] as Vec3 });
    }
    this.autoPlayDrops = new Set(world.groundItems.keys());
  }

  private holdScreenAwake(): void {
    const doc = this.element.ownerDocument;
    this.screenAwake ??= new ScreenAwake(doc.defaultView?.navigator ?? {}, doc);
    this.screenAwake.hold();
  }

  /**
   * custom (owner 2026-11-15): the screen kept on while the farm bot runs; on a phone, the first start of the page says
   * that locking the phone stops it (a web page cannot run while the phone is locked).
   */
  private autoPlayKeepAwake(on: boolean): void {
    const doc = this.element.ownerDocument;
    // 2026-12-12 (lag batch 1): a phone's screen stays on for the whole session, not only while Auto Play runs
    if (!on) { if (this.pointerKind() !== 'touch') this.screenAwake?.release(); return; }
    this.holdScreenAwake();
    if (!this.phoneTipSaid && isPhone(doc)) {
      this.phoneTipSaid = true;
      this.hud?.messages.add('Keep the game open and the screen on. Locking the phone stops Auto Play.', AUTO_PLAY_COLOR);
    }
  }

  /** custom (owner 2026-11-15): the battery saver opened (the world is no longer drawn) or closed (drawn again). */
  private onSaverShown(shown: boolean): void {
    const renderer = this.page?.renderer;
    if (renderer === undefined || this.over) return;
    if (shown) renderer.setAnimationLoop(null);
    else {
      this.lastTime = performance.now();
      renderer.setAnimationLoop((now) => this.frame(now));
    }
  }

  /** custom (owner 2026-11-15): a skill slot's level row (its MP, FP and cooldown), or undefined. */
  private autoPlaySkillLevel(skillIndex: number): { reqMp: number; reqFp: number; cooldown: number } | undefined {
    const slot = this.own?.skills[skillIndex];
    if (slot === undefined || slot.level <= 0) return undefined;
    return this.data?.skills.get(slot.skill)?.levels[slot.level - 1];
  }

  /** custom (owner 2026-11-15): whether the own player holds a wand (V15 gives a wand no auto attack). */
  private autoPlayHoldsWand(): boolean {
    const self = this.world?.self();
    const hand = self === undefined ? null : this.world!.handItem(self);
    return hand !== null && this.data?.itemProps.get(hand)?.kind3 === Ik3.WAND;
  }

  /** custom (owner 2026-11-15): Auto Play stopped: a short sound (WorldSounds keeps the sound settings). */
  private autoPlayAlert(): void {
    this.sounds?.infOpen();
  }

  /** custom (owner 2026-11-15): while the tab is hidden, the title says Auto Play stopped, until the tab is seen again. */
  private autoPlayFlashTitle(_reason: string): void {
    flashStoppedTitle(this.element.ownerDocument);
  }

  /**
   * 2026-11-17 (owner, "select specific monster on the said radius"): the attackable monster kinds inside the farm radius,
   * around the start point while the farm bot runs, else around the player; nearest first, with how many of each.
   */
  private autoPlayMonstersNear(): Array<{ index: number; name: string; level: number; count: number }> {
    const world = this.world, self = world?.self(), play = this.autoPlay;
    if (world === undefined || self === undefined || play === undefined || this.data === undefined) return [];
    const center = play.anchorAt ?? self.act.body.pos, radius = play.settings.farm.radius;
    const kinds = new Map<number, { index: number; name: string; level: number; count: number; dist: number }>();
    for (const m of world.movers.values()) {
      if (m.kind !== 'monster' || !attackAble(m, this.data.movers, false)) continue;
      const pos = m.act.body.pos, dist = Math.hypot(pos[0] - center[0], pos[2] - center[2]);
      if (dist > radius) continue;
      const kind = kinds.get(m.added.index);
      if (kind !== undefined) { kind.count++; kind.dist = Math.min(kind.dist, dist); continue; }
      kinds.set(m.added.index, { index: m.added.index, name: m.name || (this.data.movers.get(m.added.index)?.name ?? '?'), level: m.level, count: 1, dist });
    }
    return [...kinds.values()].sort((a, b) => a.dist - b.dist).map(({ index, name, level, count }) => ({ index, name, level, count }));
  }

  /**
   * 2026-11-27: the movers every frame draws, however many are near (`MoverViews.cull`): the target and the party;
   * 2026-11-28 (graphics-presets) and the own pets (the raised pet, a pick-up or buff pet), which with the others are
   * also drawn at full detail whatever the Video page's Detail.
   */
  /** The movers always drawn (`keptDrawn`), as of the last frame. */
  private keptNow: ReadonlySet<number> = new Set();

  private readonly stepsInFull = (mover: Mover): boolean =>
    this.views?.isCulled(mover.objectId) !== true || this.keptNow.has(mover.objectId) ||
    needsFullStep(mover, this.world?.self()?.act.body.pos ?? null);

  private keptDrawn(): ReadonlySet<number> {
    const ids = this.ownSide();
    const target = this.focus?.targetId ?? null;
    if (target !== null && target !== NULL_ID) ids.add(target);
    return ids;
  }

  /**
   * 2026-11-28 (graphics-presets): the own character, its pets (the raised pet, a pick-up or buff pet) and the party's
   * movers: what is always drawn at full detail (`keptDrawn`), and whose effects the Video page's Effects always draws.
   */
  private ownSide(): Set<number> {
    const ids = new Set(this.autoPlayParty());
    const self = this.world?.self();
    if (self !== undefined) {
      ids.add(self.objectId);
      ids.add(petMoverId(self.objectId));
      for (const mover of this.world!.movers.values()) if (mover.petOwner === self.objectId) ids.add(mover.objectId);
    }
    return ids;
  }

  /**
   * 2026-11-28 (graphics-presets, final review): the Video page's Effects as a test of a combat effect from and onto
   * `parties` at `at` (fx/effectFilter.ts), the own side's always drawn; null at High (every one drawn) or with no own
   * character. The combat effects, the missiles' flights and their hits all go through it.
   */
  private effectGate(): ((parties: EffectParties, at: Vec3) => boolean) | null {
    const level = this.gameOptions.effects;
    const self = this.world?.self();
    if (level === 0 || self === undefined) return null;
    const own = { ids: this.ownSide(), at: self.act.body.pos };
    return (parties, at) => effectShown(level, parties, at, own);
  }

  /**
   * Piece 7 M2: the missiles' tick (`CSfx::Process` of each), their hits played, and their flight models' frames;
   * 2026-11-28 (graphics-presets, final review) those the Video page's Effects leaves out neither drawn nor played (they
   * still fly and hit: only the picture is left out).
   */
  private stepMissiles(): void {
    const missiles = this.missiles;
    if (missiles === undefined || this.missileWorld === undefined) return;
    const shown = this.effectGate();
    for (const hit of missiles.step(this.missileWorld)) {
      if (shown !== null && !shown({ by: hit.sourceId, on: hit.targetId }, hit.pos)) continue;
      this.effects?.play({ xi: hit.xi, pos: hit.pos, angle: hit.angle, ...(hit.scale !== undefined ? { scale: hit.scale } : {}) });
    }
    const views = missiles.views();
    this.effects?.stepMissiles(shown === null ? views : views.filter((view) => shown({ by: view.sourceId, on: view.targetId }, view.pos)));
  }

  /**
   * 2026-11-27: the most movers of a crowd a frame draws (`MoverViews.cull`), the nearest: fewer on a phone, whose CPU
   * poses and submits them at a quarter of a laptop's speed or less.
   */
  private drawnLimit(): number {
    // 2026-11-27 (display-options): the Video page's Characters (custom), High being bcd43c0's 60 and 30
    return CROWD_LIMITS[this.pointerKind()][this.gameOptions.crowd];
  }

  /** 2026-11-27: a touch screen (`(pointer: coarse)`) or a desktop, for the crowd's and the glow's limits. */
  private pointerKind(): 'desktop' | 'touch' {
    this.coarsePointer ??= this.element.ownerDocument.defaultView?.matchMedia?.('(pointer: coarse)') ?? null;
    return this.coarsePointer?.matches === true ? 'touch' : 'desktop';
  }

  private coarsePointer: MediaQueryList | null | undefined;

  /** 2026-11-27: the animation time owed since it was last played (`animationOwed`), taken. */
  private takeAnimationOwed(): number {
    const owed = this.animationOwed;
    this.animationOwed = 0;
    return owed;
  }

  /** custom (owner 2026-11-15): the party members' object ids in view. */
  private autoPlayParty(): ReadonlySet<number> {
    const ids = new Set<number>();
    const world = this.world;
    if (world === undefined) return ids;
    for (const member of this.party.members) {
      if (member.removed) continue;
      const mover = world.moverByPlayerId(member.playerId);
      if (mover !== undefined && !mover.isSelf) ids.add(mover.objectId);
    }
    return ids;
  }

  /**
   * custom (owner 2026-11-20): the monster the phone Attack button takes with nothing selected outside town
   * (combat/attackNearest.ts), or null: none in reach, or the button is as before (something selected, dead, flying, in
   * town). `lineCheck` prefers a monster with no object on the way (the press); without it the enabled check is cheaper.
   */
  private nearestForButton(lineCheck: boolean): number | null {
    const world = this.world, self = world?.self(), play = this.autoPlay;
    if (world === undefined || self === undefined || play === undefined) return null;
    const id = this.focus?.targetId ?? null;
    const focused = id === null ? undefined : world.movers.get(id);
    const allowed = nearestAllowed({
      selected: focused !== undefined && !isDie(focused), dead: self.act.isDie(), flying: self.act.isFlying(),
      worldId: this.worldId, pos: self.act.body.pos,
    });
    return allowed ? play.nearestMonster(lineCheck)?.objectId ?? null : null;
  }

  /** custom (owner 2026-12-02): the page's Advance Assist for this main, attached once per screen (assist/advanceAssist.ts). */
  /** custom (owner 2026-12-17): Arena 6v6's HUD, made once; its pictures are the world's own (`hudArt`) as it is then. */
  private arenaSix(): Arena6v6Hud {
    if (this.arena6v6 !== undefined) return this.arena6v6;
    const session = this.session;
    const art: UiArt = { url: (key) => this.hudArt?.url(key) ?? this.services?.store.url(key) ?? '', sheets: null };
    this.arena6v6 = new Arena6v6Hud(art, {
      join: () => session.sendArenaJoin(),
      leave: () => session.sendArenaLeave(),
      accept: (ok) => session.sendArenaAccept(ok),
      vote: (forfeit) => session.sendArenaVote(forfeit),
      // the match chat in the general tab, tagged [All] or [Team] (the World routes it: arena/arenaGuard)
      // custom (owner 2026-12-25): in the HUD's colour, green for a teammate and red for an enemy (it was dropped here)
      chat: (sender, text, color) => this.chatWindow?.append('nearby', sender, text, undefined, color),
      system: (text) => {
        this.chatWindow?.append('system', '', text);
        this.hud?.messages.add(text, 0xffffff00);
      },
      move: (kind, channel, note) => this.arenaMove(kind, channel, note),
      rank: () => session.sendArenaRank(),
      preload: () => {
        this.arenaPrefetch ??= new WorldPrefetch(pageAssets, async (worldId) => (await pageGameData()).worlds.get(worldId));
        void this.arenaPrefetch.start(ARENA_6V6_WORLD, ARENA_6V6_MIDDLE);
      },
      // custom (owner 2026-12-23): the team window and the open mic
      me: () => this.entry.character.playerId,
      voice: (sound) => session.sendArenaVoice(sound),
      skill: (skill) => session.sendArenaSkill(skill), // custom (owner 2026-12-23): the Arena skills
      // custom (owner 2026-12-23): the ladder shop
      buy: (item, price) => session.sendArenaBuy(item, price),
      // custom (owner 2026-12-26): the unranked lobbies and the match history
      lobby: (action) => session.sendArenaLobby(action),
      history: (ask) => session.sendArenaHistory(ask),
      jobName: (job) => this.data?.jobs[job]?.title ?? '',
      item: (id) => {
        const prop = this.data?.itemProps.get(id);
        return prop === undefined ? undefined : { name: prop.name, icon: prop.icon ?? '' };
      },
      showItem: (item, anchor) => {
        const phone = this.element.ownerDocument.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true;
        if (phone) this.showItemCard(item, anchor, []);
        else this.showBankTooltip(item, anchor, this.arena6v6?.window.window.frame.element ?? null);
      },
      carrying: () => this.taskBar?.carrying === true,
      speaker: () => this.audio?.output ?? null,
      openMic,
    }, () => performance.now(), this.element.ownerDocument);
    return this.arena6v6;
  }

  /** custom (owner 2026-12-17): an Arena 6v6 snapshot of the own player; a loading match hears LOADED once the map is drawn. */
  private onArena6v6(message: ArenaMessage): void {
    const arena = this.arenaSix();
    arena.handle(message);
    if (message.type === 'arenaState') this.arenaLoaded();
  }

  /** custom (owner 2026-12-17): LOADED, when the arena's world is drawn while its match loads (the World ignores a repeat). */
  private arenaLoaded(): void {
    if (this.arenaWorldShown && this.arena6v6?.phase === 'loading') this.session.sendArenaLoaded();
  }

  /**
   * custom (owner 2026-12-17): ARENA_MOVING: off to the arena's channel or back to the player's own. The session ends as a
   * drop whose reconnect logs in on `channel` at once (lobby/reconnect.ts; "still in the game" is retried).
   */
  private arenaMove(kind: 'arena' | 'home', channel: number, note: string): void {
    if (this.onDrop === undefined) return;
    this.arenaPrefetch?.stop();
    const line = kind === 'arena' ? 'Going to the Arena…' : 'Going back to your channel…';
    this.drop(note === '' ? line : `${note} ${line}`, channel);
  }

  private assist(): AdvanceAssist {
    this.advanceAssist ??= AdvanceAssist.attach(this.assistHost());
    return this.advanceAssist;
  }

  /** custom (owner 2026-12-02): what this screen lends the Assist; every call reads the screen as it is then. */
  private assistHost(): AssistHost {
    const session = this.session;
    return {
      open: this.assistOpen,
      certifierAddress: clientConfig.certifierAddress,
      data: () => this.data!,
      ground: (worldId) => (worldId === this.worldId ? this.ground : undefined),
      loadMotion: (key) => (this.services === undefined ? Promise.reject(new Error('The world is not drawn yet.')) : loadMotion(this.services, key)),
      entry: () => ({ serverId: this.entry.serverId, channelId: this.entry.channelId, playerId: this.entry.character.playerId }),
      mainView: () => this.assistMainView(),
      mainParty: () => {
        const memberIds = this.party.members.map((m) => m.playerId);
        const leaderId = memberIds[0] ?? 0;
        return { leaderId, leaderName: this.world?.moverByPlayerId(leaderId)?.name ?? '', memberIds };
      },
      mainSession: {
        sendAssistBind: (otherPlayerId, role) => session.sendAssistBind(otherPlayerId, role),
        sendAssistSummon: () => session.sendAssistSummon(),
        sendAssistUnbind: () => session.sendAssistUnbind(),
      },
      invite: (playerId) => this.inviteToParty(playerId),
      say: (text) => this.hud?.messages.add(text, this.data?.texts.get('TID_GAME_LACKMONEY')?.color ?? 0xffffffff),
      // custom (owner 2026-12-08, "Add the designated error messages when using this on their limits"): the penya notes
      // in the game's message box too (as the World's TEXT_DIAG boxes), and the main's VIP level for their price
      alert: (text) => { if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {}); },
      vipLevel: () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0),
      limit: { leftMin: () => autoPlayLimit.leftMin(), tick: (ms) => void autoPlayLimit.tick(ms) },
    };
  }

  /** custom (owner 2026-12-02): the main as the Assist's brain reads it (its HP is the own gauge, its buffs the own list). */
  private assistMainView(): AssistMainView | undefined {
    const world = this.world, self = world?.self(), own = this.own;
    if (world === undefined || self === undefined || own === undefined) return undefined;
    return {
      objectId: self.objectId, playerId: this.entry.character.playerId, worldId: this.worldId, hp: own.hp, maxHp: own.maxHp(),
      pos: self.act.body.pos, dead: self.act.isDie(), flying: self.act.isFlying(), buffs: self.buffs.list(world.nowMs()),
      targetId: this.focus?.targetId ?? null, // custom (owner 2026-12-07): Holy Cross goes on the main's target only
    };
  }

  /**
   * custom (owner 2026-12-02): what the Advance Assist window reads. 2026-12-07 (Advance Assist 2): the Assist's card (its
   * gauges and buffs), its learned skills with their tips and sides, its whole bag, and the quick buttons' carry to the bar.
   */
  private advanceAssistDeps(): AdvanceAssistWindowDeps {
    const body = () => this.advanceAssist?.session.assistBody();
    const own = () => body()?.own();
    const icon = (file: string | undefined | null): string | null => (file ? this.hudArt!.url(file) : null);
    return {
      model: () => this.advanceAssist,
      jobName: (job) => this.data?.jobs[job]?.title ?? '',
      card: () => {
        const b = body(), o = b?.own(), self = b?.self(), world = b?.world(), data = this.data;
        if (o === undefined || self === undefined || world === undefined || data === undefined) return null;
        const buffs = [];
        for (const buff of self.buffs.list(world.nowMs())) {
          const skill = buff.buffType === BUFF_SKILL ? data.skills.get(buff.id) : undefined;
          const prop = buff.buffType === BUFF_ITEM || buff.buffType === BUFF_ITEM2 ? data.itemProps.get(buff.id) : undefined;
          const shown = skill ?? prop;
          if (shown !== undefined) buffs.push({ id: buff.id, name: shown.name, icon: icon(shown.icon), leftMs: buff.leftMs });
        }
        return {
          name: self.name, job: data.jobs[o.job]?.title ?? '', level: o.level, hp: o.hp, maxHp: o.maxHp(), mp: o.mp,
          maxMp: o.maxMp(), fp: o.fp, maxFp: o.maxFp(), buffs,
        };
      },
      skills: () => {
        const skills = this.data?.skills, slots = own()?.skills ?? [];
        const out = new Map<number, AssistSkillChoice>();
        for (const slot of slots) {
          const skill = slot.level > 0 ? skills?.get(slot.skill) : undefined;
          // learned, and one the Assist may cast: no attack (Holy Cross is EXT_ANOTHER), no Blinkpool (assistUses)
          if (skill === undefined || out.has(skill.id) || !assistUses(skill)) continue;
          out.set(skill.id, {
            id: skill.id, name: skill.name, icon: icon(skill.icon), tip: assistSkillTip(skill.name, skill, slot.level),
            buff: isAssistBuff(skill, slot.level), sides: buffSides(skillReach(skill)),
          });
        }
        return [...out.values()];
      },
      skill: (id) => {
        const skill = this.data?.skills.get(id);
        return skill === undefined ? null : { id, name: skill.name, icon: icon(skill.icon) };
      },
      bag: () => {
        const inventory = own()?.inventory ?? null, props = this.data?.itemProps;
        if (!inventory || !props) return [];
        const seen = new Map<number, AssistChoice>();
        for (const item of inventory.values()) {
          const prop = props.get(item.itemId);
          // custom (owner 2026-12-08): only what the Assist can use (potions, refreshers, food: assistItemUsable)
          if (prop === undefined || !assistItemUsable(prop) || item.count <= 0 || seen.has(item.itemId)) continue;
          seen.set(item.itemId, { id: item.itemId, name: prop.name, icon: icon(prop.icon), count: countOf(inventory, item.itemId) });
        }
        return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
      },
      item: (id) => {
        const prop = this.data?.itemProps.get(id);
        return prop === undefined ? null : { id, name: prop.name, icon: icon(prop.icon) };
      },
      count: (id) => { const inventory = own()?.inventory; return inventory ? countOf(inventory, id) : 0; },
      inParty: () => { const id = this.advanceAssist?.session.character?.playerId; return id !== undefined && this.party.isMember(id); },
      carry: (quick, event) => this.taskBar?.carryApplet(ASSIST_APPLET[quick], event),
      pickToBar: (quick, within) => this.taskBar?.pickApplet(ASSIST_APPLET[quick], within),
      // custom (owner 2026-12-08): Advance Assist 3: the cost box before a log in, whose penya pays, and To bar on a phone only
      confirm: (text, yes) => this.assistCostConfirm?.ask(text, yes),
      mainName: () => this.world?.self()?.added.player?.name ?? 'your character',
      // custom (owner 2026-12-08): the main's VIP level sets its price a minute (free for VIP 4)
      mainVipLevel: () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0),
      phone: () => this.element.ownerDocument.defaultView?.matchMedia?.(PHONE_QUERY).matches === true,
    };
  }

  /** custom (owner 2026-11-15): the bag's potions, refreshers, food and pills, one entry per item, for the Potions tab. */
  private potionChoices(): AutoPlayItemChoice[] {
    return this.itemChoices(isPotionProp);
  }

  /** custom (owner 2026-11-15): a learned skill slot as the Skills tab shows it, or null. */
  private autoPlaySkillChoice(skillIndex: number): AutoPlaySkillChoice | null {
    const slot = this.own?.skills[skillIndex];
    const skill = slot === undefined || slot.level <= 0 ? undefined : this.data?.skills.get(slot.skill);
    if (skill === undefined) return null;
    const sides = buffSides(skillReach(skill)); // the Assist's names: `self` the caster, `main` the one helped
    return {
      skillIndex, name: skill.name, icon: skill.icon ? this.hudArt!.url(skill.icon) : null,
      buff: isAssistBuff(skill, slot!.level), sides: { me: sides.self, partner: sides.main },
    };
  }

  /** custom (owner 2026-11-15): the bag's items that `keep` takes, one entry per item, sorted by name. */
  private itemChoices(keep: (prop: WebItemProp) => boolean): AutoPlayItemChoice[] {
    const inventory = this.own?.inventory ?? null, props = this.data?.itemProps;
    if (!inventory || !props) return [];
    const seen = new Map<number, AutoPlayItemChoice>();
    for (const item of inventory.values()) {
      const prop = props.get(item.itemId);
      if (prop === undefined || !keep(prop) || item.count <= 0 || seen.has(item.itemId)) continue;
      seen.set(item.itemId, { itemIndex: item.itemId, name: prop.name, icon: prop.icon ? this.hudArt!.url(prop.icon) : null,
        count: countOf(inventory, item.itemId) });
    }
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** custom (owner 2026-11-15): what Auto Play may read and do, and nothing more (autoplay/controller.ts). */
  private autoPlayHooks(): AutoPlayHooks {
    const own = (): OwnState | undefined => this.own;
    return {
      // 2026-12-15 (autoplay-casters): the fight with a staff or a wand
      ...casterHooks({
        self: () => this.world?.self(), own, loop: () => this.attackLoop, skillUse: () => this.skillUse,
        focusId: () => this.focus?.targetId ?? null, cost: (skillIndex) => this.autoPlaySkillLevel(skillIndex),
        cooldownLeft: (skillId) => this.skillCooldowns.leftMs(skillId, performance.now()), now: () => performance.now(),
      }),
      now: () => this.world?.nowMs() ?? 0, // the rules' own clock: steps, so a paused or hidden page stays consistent
      worldId: () => this.worldId,
      inDuel: () => this.duels.own.duel !== 0,
      eventGm: () => isEventGm(this.world?.self()?.added.player?.authorization ?? 0),
      alive: () => { const self = this.world?.self(); return self !== undefined && !self.act.isDie(); },
      gauges: () => {
        const o = own();
        return o ? { hp: o.hp, maxHp: o.maxHp(), mp: o.mp, maxMp: o.maxMp(), fp: o.fp, maxFp: o.maxFp() }
          : { hp: 0, maxHp: 0, mp: 0, maxMp: 0, fp: 0, maxFp: 0 };
      },
      inventory: () => own()?.inventory ?? null,
      cooldownLeft: (itemId) => this.itemUse?.cooldownLeft(itemId) ?? 0,
      useItem: (objectId) => this.itemUse?.use(objectId, 'bar') ?? false,
      say: (text) => this.hud?.messages.add(text, AUTO_PLAY_COLOR),
      save: (s) => saveSettings(autoPlayStorage(), this.entry.character.playerId, s),
      self: () => this.world?.self(),
      movers: () => this.world?.movers.values() ?? [],
      rankOf: (m) => this.data?.movers.get((m as Mover).added.index)?.rank ?? 0,
      attackable: (m) => {
        const self = this.world?.self();
        return self !== undefined && attackAble(m as Mover, this.data!.movers, self.act.isFlying());
      },
      isPlayer: (objectId) => this.world?.movers.get(objectId)?.kind === 'player',
      partyIds: () => this.autoPlayParty(),
      flying: () => this.world?.self()?.act.isFlying() === true,
      // a double click on the monster, as a player makes it: the first press selects it (SETTARGET) and marks it, the
      // second (OnLButtonDblClk) turns the auto attack on; another target first drops the old one's, as a press on the ground
      engage: (objectId) => {
        const loop = this.attackLoop;
        if (loop === undefined) return;
        const now = performance.now();
        if (this.focus?.targetId !== null && this.focus?.targetId !== objectId) loop.stop('ground');
        loop.onMoverPressed(objectId, now, false);
        loop.onMoverPressed(objectId, now, true);
      },
      focusId: () => this.focus?.targetId ?? null,
      walkTo: (pos) => {
        const self = this.world?.self();
        // 2026-12-14 (lag and reconnect batch 2): the World is told, as for a tap; it had the player where the last tap
        // ended, and put them back or refused their hits
        if (self !== undefined) this.ownMover?.walkTo(self, pos);
      },
      pick: (objectId) => this.itemActions?.pick(objectId, performance.now()) ?? false,
      itemThere: (objectId) => this.world?.groundItems.has(objectId) === true,
      bagFull: () => bagIsFull(this.own?.inventory ?? null, this.own?.inventorySlots ?? [], this.own?.bagLimit ?? 0),
      holdsWand: () => this.autoPlayHoldsWand(),
      wandHold: (on) => { if (on) this.attackLoop?.attackButtonDown(performance.now()); else this.attackLoop?.attackButtonUp(performance.now()); },
      alert: () => this.autoPlayAlert(),
      flashTitle: (reason) => this.autoPlayFlashTitle(reason),
      actionSlotHasSkills: () => (this.own?.taskBar?.queue ?? []).some((shortcut) => shortcut.kind !== 0),
      // a chain running, a skill sent and not answered, or one asked for and not yet sent (reserved, commanding)
      chainBusy: () => this.skillUse !== undefined && (this.skillUse.execute !== 0 || this.skillUse.pending
        || this.skillUse.reserved || this.skillUse.commanding),
      useActionSlot: () => this.skillUse?.useActionSlot(),
      useSkill: (skillIndex) => this.skillUse?.useSlot(skillIndex),
      // 2026-11-30 (blinkpool): learned, and one Auto Play uses (not Blinkpool, autoPlayUses), even if a slot kept it
      skillKnown: (skillIndex) => {
        const slot = this.own?.skills[skillIndex];
        return slot !== undefined && slot.level > 0 && autoPlayUses(this.data?.skills.get(slot.skill));
      },
      skillCostOk: (skillIndex) => {
        const own = this.own, level = this.autoPlaySkillLevel(skillIndex);
        return own !== undefined && level !== undefined && paysFor(own, level);
      },
      skillCooldownMs: (skillIndex) => this.autoPlaySkillLevel(skillIndex)?.cooldown ?? 0,
      buffs: () => this.world?.self()?.buffs.list(this.world.nowMs()) ?? [],
      standing: () => this.useCheck().standing,
      buffSkillId: (skillIndex) => this.own?.skills[skillIndex]?.skill,
      keepAwake: (on) => this.autoPlayKeepAwake(on),
      // 2026-11-17 (owner): the chosen kinds, and an object on the straight line to a monster (an obstacle)
      indexOf: (m) => (m as Mover).added.index,
      // 2026-11-17 (owner): Support mode: the partner as the client sees it, a skill cast on a mover, the follow
      partner: (playerId) => {
        const world = this.world, m = world?.moverByPlayerId(playerId);
        if (world === undefined || m === undefined || m.isSelf) return null;
        return {
          objectId: m.objectId, hp: m.hp, maxHp: m.maxHp ?? m.hp, pos: m.act.body.pos, dead: isDie(m), buffs: m.buffs.list(world.nowMs()),
          flying: m.act.isFlying(), // 2026-11-30 (fly-follow)
        };
      },
      castOn: (skillIndex, objectId) => {
        const self = this.world?.self();
        // the skill takes the focus as its target; none for oneself (a skill on another with no target lands on oneself)
        this.focus?.select(self !== undefined && objectId === self.objectId ? null : objectId);
        this.skillUse?.useSlot(skillIndex);
      },
      follow: (objectId) => this.attackLoop?.followTo(objectId),
      // 2026-11-30 (fly-follow): the partner followed with the menu's Follow (its flight, take-off and landing), or let go
      followInAir: (objectId) => {
        if (objectId === null) {
          if (this.autoPlayFollowId !== null && this.tracking.targetId === this.autoPlayFollowId) this.tracking.stop();
          this.autoPlayFollowId = null;
        } else if (this.tracking.targetId !== objectId) {
          this.startFollow(objectId);
          this.autoPlayFollowId = objectId;
        }
      },
      // custom (owner 2026-11-17): the weekly hours, counted by the web service (autoplay/usageLimit.ts)
      usageLeftMin: () => autoPlayLimit.leftMin(),
      usageTick: (ms) => void autoPlayLimit.tick(ms),
      // 2026-12-16 (autoplay-perin): the bag's Penya -> Perin button, pressed by Auto Play; the World drops it in a trade or a shop
      gold: () => own()?.gold ?? 0,
      perinUsesLeft: () => this.perinUsesLeft(),
      convertPenya: () => {
        if (this.tradeHud?.windowOpen === true || this.personalShop?.isOpen === true) return false;
        this.session.sendVipPerinConvert();
        return true;
      },
      resurrectSkill: () => {
        const index = this.own?.skills.findIndex((slot) => slot.skill === Si.ASS_HEAL_RESURRECTION && slot.level > 0) ?? -1;
        return index >= 0 ? index : null;
      },
      // 2026-12-02 (autoplay-rm): the slot's catalog row, for where its effect lands (a party skill's reach)
      supportSkill: (skillIndex) => {
        const slot = this.own?.skills[skillIndex];
        return slot === undefined ? undefined : this.data?.skills.get(slot.skill);
      },
      lineBlocked: (m) => {
        const self = this.world?.self();
        return self !== undefined && sightBlocked(this.ground, self.act.body.pos, m.act.body.pos);
      },
      disengage: () => {
        this.attackLoop?.stop('ground');
        this.focus?.select(null);
        this.world?.self()?.act.clearDest();
      },
    };
  }

  /**
   * Piece 7 M3: what `SendDoUseItem` checks of the own player for an item with a cast ([R §2]): the world, the cast,
   * standing (`GetMoveState() == OBJSTA_STAND`), flying (none before M5) and the Scroll of Return's buff.
   */
  private useCheck(): Omit<UseCheck, 'prop'> {
    const own = this.world?.self();
    const now = this.world?.nowMs() ?? 0;
    const at = own?.act.body.pos;
    const itemBuffs = own?.buffs.list(now).filter((b) => b.buffType === 0) ?? [];
    return {
      worldId: this.worldId,
      casting: this.itemCast?.casting ?? false,
      standing: own === undefined || (own.act.state & ObjSta.MOVE_ALL) === ObjSta.STAND,
      // Piece 7 M5: flying, and what a ride's use and landing look at
      flying: own !== undefined && (own.act.stateFlag & ObjStaF.FLY) !== 0,
      returnBuff: own?.buffs.list(now).some((b) => b.buffType === 0 && b.id === 10469) === true,
      // 2026-11-18: on the ground mount (its item then gets off at once, with no cast)
      mounted: own !== undefined && own !== null && mountItemOf(own.buffs) !== null,
      level: this.own?.level ?? own?.level ?? 1,
      worldFly: !(this.data?.noFlyWorlds.has(this.worldId) ?? false),
      landAttr: at === undefined ? HAttr.NONE : this.ground.landAttr(at[0], at[2]),
      sitting: own !== undefined && (own.act.stateFlag & ObjStaF.SIT) !== 0,
      // 2026-11-05: a disguise (an item buff of IK3_TEXT_DISGUISE 81) and the wings' buff; the focus DOUSEITEM names;
      // a Blessing on; a skill point spent
      disguised: itemBuffs.some((b) => this.data?.itemProps.get(b.id)?.kind3 === 81),
      wing: itemBuffs.find((b) => b.id === 10223 || b.id === 6319)?.id ?? null,
      focusId: this.focus?.targetId ?? NULL_ID,
      revival: this.smTimers.has(20),
      skillPointsSpent: this.own !== undefined &&
        skillPointsSpent(this.own.skillPoint, this.own.skills, this.own.job, this.data?.skills ?? new Map()),
    };
  }

  /** Piece 7 M3: a travel item's refusal: a line in its TID's colour (`%s` the world's title), or an OK box. */
  /** 2026-11-05: an item window's packet, by the session's sender of its name. */
  private sendItemWindow(packet: ItemWindowPacket): void {
    const s = this.session;
    switch (packet[0]) {
      case 'querySetPlayerName': s.sendQuerySetPlayerName(packet[1], packet[2]); break;
      case 'useItem': s.sendUseItem(packet[1], packet[2], -1, packet[3]); break;
      case 'doUseItemInput': s.sendDoUseItemInput(packet[1], packet[2]); break;
      case 'changeAttribute': s.sendChangeAttribute(packet[1], packet[2], packet[3]); break;
      case 'itemTransy': s.sendItemTransy(packet[1], packet[2], packet[3]); break;
      case 'summonParty': s.sendSummonParty(packet[1]); break;
      case 'summonPartyConfirm': s.sendSummonPartyConfirm(packet[1], packet[2]); break;
      case 'summonFriend': s.sendSummonFriend(packet[1], packet[2]); break;
      case 'summonFriendAnswer': s.sendSummonFriendAnswer(packet[1], packet[2], packet[3]); break;
      case 'createMonster': s.sendCreateMonster(packet[1], packet[2]); break;
    }
  }

  /** 2026-11-09 (pets R3): the care windows' packets, by WorldSession's senders. */
  private sendPetCare(packet: PetCarePacket): void {
    const s = this.session;
    switch (packet[0]) {
      case 'usePetFeed': s.sendUsePetFeed(packet[1]); break;
      case 'makePetFeed': s.sendMakePetFeed(packet[1], packet[3], packet[2]); break;
      case 'petTamerMistake': s.sendPetTamerMistake(packet[1]); break;
      case 'petTamerMiracle': s.sendPetTamerMiracle(packet[1]); break;
      case 'doUseItemInput': s.sendDoUseItemInput(packet[1], packet[2]); break;
    }
  }

  /**
   * custom (owner 2026-11-16, round 2 2026-11-29): the Pet Filter's two DWORDs to the World server when they differ from
   * what the server holds. A patched World keeps them for the own pick-up pet (`CAIPet::SubItemLoot` skips those items);
   * others ignore them.
   */
  /**
   * custom (owner 2026-12-03, pet-filter-save): the Pet Filter the World keeps for the account. Saved there: it is the
   * filter (and this browser's copy, for the window); none saved yet: this browser's copy goes to the World, which saves it.
   */
  private onPetFilterSaved(message: PetFilterSavedMessage): void {
    if (!message.saved) {
      this.petFilterSent = '0,0';
      this.sendPetFilter(this.petFilter);
      return;
    }
    this.petFilter = petFilterFromWords(message.lo, message.hi);
    this.petFilterSent = `${message.lo >>> 0},${message.hi >>> 0}`;
    savePetFilter(autoPlayStorage(), this.petFilter);
  }

  private sendPetFilter(filter: PetFilter): void {
    const [lo, hi] = petFilterWords(filter);
    if (`${lo},${hi}` === this.petFilterSent) return;
    this.petFilterSent = `${lo},${hi}`;
    this.session.sendPetFilter(lo, hi);
  }

  /** 2026-11-09 (pets R4): the Pet Tamer's windows' packets, by WorldSession's senders. */
  private sendPetTamer(packet: PetTamerPacket): void {
    const s = this.session;
    switch (packet[0]) {
      case 'transformItem': s.sendTransformItem(packet[1], packet[2]); break;
      case 'pickupPetAwakeningCancel': s.sendPickupPetAwakeningCancel(packet[1]); break;
      case 'quePetResurrection': s.sendQuePetResurrection(packet[1]); break;
    }
  }

  /**
   * 2026-11-05: the monster summon armed: Neuz's cursor effect (XI_CHR_CURSOR1, a CSfxCursor under the mouse) is a
   * crosshair over the world here, with a line saying where to tap (a phone has no cursor).
   */
  private armMonsterSummon(on: boolean): void {
    this.element.toggleAttribute('data-summon-armed', on);
    if (on) this.hud?.messages.add('Click the ground within 15 m to place the monster.', 0xffffffff);
  }

  /** 2026-11-05: a press on the ground with the monster summon armed: its distance and land, to the flows. */
  private placeMonster(point: Vec3): void {
    const own = this.world?.self();
    if (own === undefined) return;
    const at = own.act.body.pos;
    const distance = Math.hypot(point[0] - at[0], point[1] - at[1], point[2] - at[2]);
    this.itemWindows?.place(point, distance, this.ground.landAttr(point[0], point[2]));
  }

  /**
   * 2026-11-05: a player's new name (`OnSetPlayerName`, DPClient.cpp:15606-15670): its mover and name tag; the player's own
   * says TID_GAME_CHANGENAME; XI_SYS_EXCHAN01 (108) plays on the mover.
   */
  private renamePlayer(playerId: number, name: string): void {
    const world = this.world;
    const mover = world === undefined ? undefined : [...world.movers.values()].find((m) => m.added.player?.playerId === playerId);
    if (mover === undefined || mover.added.player === undefined) return;
    mover.name = name;
    mover.added.player.name = name;
    this.recolorTags();
    if (mover.isSelf) this.sayRefusal({ kind: 'say', tid: 'TID_GAME_CHANGENAME' });
    const pos = mover.act.body.pos;
    this.effects?.play({ xi: 108, pos: [pos[0], pos[1], pos[2]], followId: mover.objectId });
  }

  /**
   * 2026-11-05: a player's sex (its mover's index, MI_MALE 11 or MI_FEMALE 12: `OnSexChange`, DPClient.cpp:14961-14990) or
   * face (`OnChangeFace`, :6722-6750) changed: its model is made again. 2026-11-15: or its hair (`OnSetHair`,
   * :14085-14116); the own one's status face too (`g_pBipedMesh`, both handlers).
   */
  private changeLook(mover: Mover | undefined, change: { index?: number; face?: number; hairMesh?: number; hairColor?: number }): void {
    const player = mover?.added.player;
    if (mover === undefined || player === undefined) return;
    if (change.index !== undefined) {
      mover.added.index = change.index;
      player.sex = change.index === 11 ? 0 : 1;
    }
    if (change.face !== undefined) player.headMesh = change.face;
    if (change.hairMesh !== undefined) player.hairMesh = change.hairMesh;
    if (change.hairColor !== undefined) player.hairColor = change.hairColor;
    this.views?.refresh(mover);
    if (!mover.isSelf) return;
    if (this.inventoryWindow?.frame.isOpen === true) void this.makePortrait(true);
    if (change.face !== undefined || change.hairMesh !== undefined) void this.makePortrait();
  }

  /** 2026-11-15: the beauty shop's look of the own player with `change` (beauty/beautyPictures.ts); null without one. */
  private beautyLookOf(change: LookChange, held: boolean): MoverLook | null {
    const player = this.world?.self()?.added.player, data = this.data, own = this.own;
    if (player === undefined || data === undefined) return null;
    const equipment = own?.inventory ? own.equipmentObjectIds.map((id) => own.inventory!.get(id)?.itemId ?? 0) : this.entry.character.equipment;
    return beautyLook(player.sex, {
      hairMesh: change.hairMesh ?? player.hairMesh, hairColor: change.hairColor ?? player.hairColor,
      headMesh: change.headMesh ?? player.headMesh,
    }, ownWorn(equipment, data), held, data);
  }

  /**
   * 2026-11-15: a beauty shop model: `look` loaded for its picture alone, the hands' items hung when `held`, in MTI_STAND2
   * (its stand where the body lacks it); null when it cannot be had, said once.
   */
  private async beautyModel(look: MoverLook, held: boolean): Promise<PosedModel | null> {
    const services = this.services, data = this.data;
    if (services === undefined || data === undefined) return null;
    const report = (message: string): void => this.reportOnce(`beauty shop: ${message}`, new Error(message));
    try {
      const model = await loadMoverModel(services)(look, report);
      const items = held ? await loadHeldItems(services, data)(look, report) : [];
      for (const item of items) attachHeld(model, item.item, item.slot);
      const release = (): void => {
        for (const item of items) { item.item.removeFromParent(); item.release(); }
        model.release();
      };
      let motion: LoopedMotion | null = null;
      const key = look.motion(BEAUTY_POSE);
      try {
        motion = key === null ? null : await loadMotion(services, key);
      } catch (error) {
        report(messageOf(error)); // the model still stands, in its first pose
      }
      if (this.over) {
        release();
        return null;
      }
      return { model, motion, release };
    } catch (error) {
      if (!this.over) report(messageOf(error));
      return null;
    }
  }

  /**
   * 2026-11-15: MMI_BEAUTYSHOP and MMI_BEAUTYSHOP_SKIN (WndWorld.cpp:4619-4786): refused while the trade, the Repair window
   * or an NPC shop is open, while either beauty window or Summon Angel is, and with anything worn on the head (PARTS_HAT,
   * PARTS_CAP: TID_GAME_NOTREADY_USESHOP); else the bag and the window.
   */
  private openBeautyShop(kind: BeautyKind): void {
    const shop = this.beautyShop;
    if (shop === undefined) return;
    const hair = kind === 'hair';
    const busy = hair ? 'TID_GAME_TRADENOTBEAUTYSHOP' : 'TID_GAME_TRADENOTFACESHOP';
    if (this.tradeHud?.windowOpen === true) { this.say(busy); return; }
    if (this.itemNpc?.repair.isOpen === true) { this.say(hair ? 'TID_GAME_REPAIR_NOACTION' : busy); return; }
    if (this.shopWindow?.frame.isOpen === true) { this.say(busy); return; }
    if (hair) {
      if (shop.face.isOpen) { this.say('TID_GAME_FACESHOPUSING'); return; }
      if (shop.hair.isOpen) { this.say('TID_GAME_BEAUTYSHOPUSING'); return; }
      if (this.summonAngel?.isOpen === true) { this.say('TID_GAME_SUMMONANGELUSING'); return; }
    } else {
      if (shop.hair.isOpen) { this.say('TID_GAME_BEAUTYSHOPUSING'); return; }
      if (shop.face.isOpen || this.summonAngel?.isOpen === true) { this.say('TID_GAME_FACESHOPUSING'); return; }
    }
    const worn = this.own?.equipmentObjectIds;
    if (worn !== undefined && ((worn[PARTS_HAT] ?? NULL_ID) !== NULL_ID || (worn[PARTS_CAP] ?? NULL_ID) !== NULL_ID)) {
      this.say('TID_GAME_NOTREADY_USESHOP');
      return;
    }
    this.dialog?.close();
    shop.open(kind);
  }

  /**
   * 2026-11-15: a hat or cap item used or worn while a beauty window is open: TID_GAME_DONOTUSE_SHOP and nothing more
   * (`SendDoUseItem`, DPClient.cpp:9274-9282, :10241-10250). False for any other item, or with the windows shut.
   */
  private beautyRefusesItem(objectId: number): boolean {
    if (this.beautyShop?.isOpen !== true) return false;
    const item = this.own?.inventory?.get(objectId);
    const part = item === undefined ? undefined : this.data?.itemProps.get(item.itemId)?.part;
    if (part !== PARTS_HAT && part !== PARTS_CAP) return false;
    this.say('TID_GAME_DONOTUSE_SHOP');
    return true;
  }

  /**
   * 2026-11-05: the upgrade cursor's effect on the own mover, `XI_INT_INCHANT` (1716), from the material's double-click to
   * the send or a cancel (`m_pSfxUpgrade`, WndField.cpp:2392-2393, 13578-13582).
   */
  private upgradeEffect(on: boolean): void {
    this.upgradeEffectOn = on;
    const self = this.world?.self();
    if (!on || self === undefined) return;
    const pos = self.act.body.pos;
    this.effects?.play({ xi: 1716, pos: [pos[0], pos[1], pos[2]], followId: self.objectId, whileTrue: () => this.upgradeEffectOn });
  }

  /**
   * custom (owner 2026-12-01): a daily dungeon snapshot of the own player. The run is kept here, whether or not the HUD is
   * built, as the next world's HUD starts from it.
   */
  private onDungeon(
    message: Extract<WorldMessage, {
      type: 'dungeonList' | 'dungeonReady' | 'dungeonChest' | 'dungeonRun' | 'dungeonGoal' | 'dungeonBoss' | 'dungeonLoot'
        | 'dungeonGrade' | 'dungeonRank';
    }>,
  ): void {
    // 2026-12-02: the goal, kept as the run is; its walls go up (or down) at once in this world
    if (message.type === 'dungeonGoal') {
      this.dungeonGoal = goalStateOf(message, Date.now());
      this.dungeonHud?.setGoal(this.dungeonGoal);
      this.syncDungeonWalls();
      return;
    }
    if (message.type === 'dungeonList') for (const dungeon of message.dungeons) this.dungeonNames.set(dungeon.worldId, dungeon.name);
    if (message.type === 'dungeonRun') {
      this.dungeonRun = {
        inside: message.inside, worldId: message.worldId, scrollsLeft: message.scrollsLeft, secondsToLeave: message.secondsToLeave,
        receivedAt: Date.now(), // the next HUD's countdown goes on from here
        difficulty: message.difficulty, difficultyName: message.difficultyName, // 2026-12-06
      };
    }
    this.dungeonHud?.handle(message);
  }

  /**
   * custom (owner 2026-12-15): the share pictures of a run whose grade just came: how each member in view looks is taken now
   * (they may be gone when a picture is asked for); the drawing waits for that press and uses the page's renderer.
   */
  private gradePictures(grade: DungeonGrade): GradePictures {
    const { world, services, data, page } = this;
    const own = this.entry.character.playerId;
    const looks = new Map<number, MoverLook>();
    if (world !== undefined && data !== undefined) {
      for (const { playerId } of grade.members) {
        const mover = playerId === own ? world.self() : world.moverByPlayerId(playerId);
        const equipment = this.own?.inventory
          ? this.own.equipmentObjectIds.map((id) => this.own!.inventory!.get(id)?.itemId ?? 0) : this.entry.character.equipment;
        const look = mover === undefined ? null : lookOf(mover, data, equipment);
        if (look !== null) looks.set(playerId, look);
      }
    }
    const doc = this.element.ownerDocument;
    const report = (message: string): void => this.reportOnce(`grade picture: ${message}`, new Error(message));
    return new GradePictures(grade, own, {
      hero: async (member) => {
        const look = looks.get(member.playerId);
        if (look === undefined || services === undefined || data === undefined || page === undefined) return null;
        return heroPicture(page.renderer, services, data, look, member.job, GRADE_STYLE[grade.grade].rims, doc, report);
      },
      cave: async () => {
        const url = this.hudArt?.url(themeKey(PICTURE_CAVE)) ?? '';
        if (url === '') return null;
        const image = doc.createElement('img');
        image.src = url;
        await image.decode();
        return image;
      },
      jobName: (job) => data?.jobs[job]?.title ?? '',
      report,
    }, doc);
  }

  /** custom (owner 2026-12-02): the run's walls while inside it and in its world; none otherwise. */
  private dungeonWalls(): readonly DungeonWall[] {
    return activeGoal(this.dungeonGoal, this.worldId)?.walls ?? NO_WALLS;
  }

  /**
   * custom (owner 2026-12-02): how far down the HUD layer (px) the windows open over the goal list's column reach: the
   * status window and the party's quick view (it opens under the status window, `quickAt`, 60 + 34 px a member), when
   * they stand in the upper half of the screen; null when neither does (the list then keeps the style's place).
   */
  private leftColumnBottom(panel: HTMLElement): number | null {
    const layer = this.hud?.element.getBoundingClientRect();
    if (layer === undefined) return null;
    const column = panel.getBoundingClientRect();
    let bottom: number | null = null;
    for (const frame of [this.hud?.status.frame, this.partyHud?.quick.frame]) {
      if (frame === undefined || !frame.isOpen) continue;
      const box = frame.element.getBoundingClientRect();
      if (box.height === 0 || box.left >= column.right || box.right <= column.left || box.top - layer.top > layer.height / 2) continue;
      bottom = Math.max(bottom ?? 0, Math.round(box.bottom - layer.top));
    }
    return bottom;
  }

  /** custom (owner 2026-12-02): the barriers drawn for the walls that hold now (`dungeonWalls`). */
  private syncDungeonWalls(): void {
    this.dungeonBarriers?.set(this.dungeonWalls(), (x, z) => this.ground.terrainHeight(x, z));
  }

  private sayRefusal(refusal: Refusal): void {
    const entry = this.data?.texts.get(refusal.tid);
    const text = entry?.text ?? '';
    if (refusal.kind === 'box') {
      if (text !== '' && this.messageBox?.isOpen !== true) this.messageBox?.open(text, 'ok', () => {});
      return;
    }
    if (text === '') return;
    this.hud?.messages.add(refusal.args === undefined ? text : formatText(text, [refusal.args]), entry!.color);
  }

  /**
   * The Start menu's Log out (`ObjectExecutor`'s APP_LOGOUT, `WndManager.cpp:2610-2621`): refused while the player fights
   * (`IsAttackMode`: a swing started in the last 10 s), with `TID_PK_COMBAT_END` in red among the server messages; otherwise
   * the box that asks first (`CWndLogOut`), whose OK leaves.
   */
  private logOut(): void {
    if (this.world?.self()?.act.isAttackMode() === true) {
      const refusal = this.data!.texts.get('TID_PK_COMBAT_END')?.text ?? '';
      if (refusal !== '') this.hud?.messages.add(refusal, COMBAT_END_COLOR);
      return;
    }
    this.logOutBox?.open(this.hud?.element.clientWidth ?? 0);
  }

  /** custom (owner 2026-12-26): the own mover's run and its plain run, for the Character window's Move Speed. */
  private ownRun(): { speed: number; base: number } | undefined {
    const mover = this.world?.self();
    return mover === undefined ? undefined : { speed: mover.act.body.speed, base: mover.baseSpeed };
  }

  /**
   * Opens or closes the Character window (`APP_CHARACTER3`, H: `ObjectExecutor` creates the applet or destroys it,
   * `WndManager.cpp:2650-2700`), with own numbers to show (as T does for the status window); drawn at once, then each
   * frame (`drawHud`).
   */
  private openCharacter(): void {
    const { own, characterWindow } = this;
    if (own === undefined || characterWindow === undefined) return;
    characterWindow.toggle();
    if (characterWindow.frame.isOpen) characterWindow.update(own, this.entry, performance.now(), this.ownRun());
    // 2026-11-11: the Fame/Master page's list, made as the window is (CWndHonor::OnInitialUpdate, WndField.cpp:4088-4095)
    this.refreshHonor();
  }

  /** 2026-11-11: the honour book, made once the game data is there (the titles' needs and texts). */
  private honors(): HonorBook | undefined {
    const data = this.data;
    if (data === undefined) return undefined;
    this.honorBook ??= new HonorBook(data.honorNeeds, data.honorTitles);
    return this.honorBook;
  }

  /**
   * 2026-11-11: HONOR_LIST_ACK (`OnHonorListAck`, DPClient.cpp:17242-17278): each title newly earned says
   * TID_GAME_GET_TITLE in its colour (`PutString`), and the open Character window's list is made again.
   */
  private onHonorList(counts: readonly number[]): void {
    const book = this.honors();
    if (book === undefined) return;
    const entry = this.data?.texts.get('TID_GAME_GET_TITLE');
    for (const title of book.apply(counts)) {
      if (entry !== undefined && entry.text !== '') this.hud?.messages.add(formatText(entry.text, [title.title]), entry.color);
    }
    this.refreshHonor();
  }

  /** 2026-11-11: `m_wndHonor.RefreshList()` while the Character window is open: the earned titles, the own `m_nHonor`. */
  private refreshHonor(): void {
    const window = this.characterWindow;
    const book = this.honorBook;
    if (window === undefined || book === undefined || !window.frame.isOpen) return;
    window.setHonor(book.earned, this.world?.self()?.added.player?.honor ?? -1);
  }

  /** Opens the revive window, unless it is open (`CWndRevival`, Escape when dead, `WndManager.cpp:3311-3318`). */
  private openRevive(): void {
    this.reviveWindow?.open();
  }

  /**
   * A WBS_MODAL window (the revive window, the log-out box) opened or closed. While one is open the joystick, which stands
   * over the windows' layer, hides (`.world-modal`); as one opens, the Start menu closes, as `CWndTaskMenu::OnKillFocus`
   * hides it when the focus goes to another window (`WndTaskBar.cpp:2795-2799`; it stands over the backdrop), and the
   * keys, the joystick and the finger on the world let go, as when the page loses the focus (`stopOwnMover`), for the
   * presses and keys they would have had go to the window's backdrop and its key hold now. No move is sent: the player
   * stands, or is dead.
   */
  private modalChanged(): void {
    const open = this.reviveWindow?.modal.isShown === true || this.logOutBox?.modal.isShown === true ||
      this.skillWindow?.warning.modal.isShown === true || this.dialog?.modal.isShown === true ||
      this.questWindow?.modal.isShown === true || this.messageBox?.modal.isShown === true ||
      this.selectVillage?.modal.isShown === true || this.partyHud?.messageBox.modal.isShown === true ||
      this.resurrectionConfirm?.modal.isShown === true || // 2026-12-02 (resurrection-confirm)
      this.assistCostConfirm?.modal.isShown === true; // custom (owner 2026-12-08): Advance Assist 3
    this.element.classList.toggle('world-modal', open);
    if (!open) return;
    this.photo.exit(); // custom (owner 2026-12-25, Photo Mode): the box must be seen
    this.worldMap?.close();
    this.releaseControls();
  }

  /** The keys, the joystick, the camera drag and the finger on the world let go, and the Start menu closes. */
  private releaseControls(): void {
    this.cameraControls?.reset();
    this.jumpRequested = false;
    this.taskBar?.closeMenu();
    this.keyboard?.reset();
    this.walkKey?.reset();
    this.joystick?.reset();
    this.tap?.reset();
  }

  /**
   * 2026-11-11: the world map opened: as `releaseControls`, but the keys that move (`MAP_PASSED_KEYS`) stay held, since
   * they go on to the game under the map (Neuz's map takes only the left press, `Neuz.cpp:1246-1250`): a walk with W
   * held, the auto-run, a walk to a clicked point and a flight all go on.
   */
  private releaseForMap(): void {
    this.cameraControls?.reset();
    this.taskBar?.closeMenu();
    this.keyboard?.releaseExcept(MAP_PASSED_KEYS);
    this.joystick?.reset();
    this.tap?.reset();
  }

  /**
   * 2026-11-11: the chat took the keyboard: the moves' keys let go, as Neuz clears W, A, S and D (and Q, E) while the chat
   * has the focus (`ControlGround`, `WndWorldControlPlayer.cpp:142-150`), and nothing else: a walk to a clicked point, the
   * auto-run (`m_bAutoRun` is not touched) and a flight go on. (It was `stopOwnMover`, which ended them all.)
   */
  private letGoOfKeys(): void {
    this.keyboard?.reset();
    this.walkKey?.reset();
    this.jumpRequested = false;
  }

  /** 2026-11-11: the mouse moved over the world (a mouse's only: a finger shows no cursor). */
  private readonly onWorldHover = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return;
    this.hoverAt = { x: ((event.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((event.clientY - box.top) / box.height) * 2 };
    this.hoverMoved = true;
  };

  private readonly onWorldLeave = (): void => {
    this.hoverAt = null;
  };

  /** 2026-11-30 (blinkpool): the mouse moved anywhere on the screen (`mouseAt`); a finger or a pen is not the mouse. */
  private readonly onMousePoint = (event: PointerEvent): void => {
    if (event.pointerType !== 'mouse') return;
    const box = this.page?.renderer.domElement.getBoundingClientRect();
    if (box === undefined || !(box.width > 0 && box.height > 0)) return;
    this.mouseAt = { x: ((event.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((event.clientY - box.top) / box.height) * 2 };
  };

  /**
   * 2026-11-30 (blinkpool): the point Blinkpool is used at (`SkillUse`'s `telePoint`), for the own mover `own` and the
   * skill's range `range`. The desktop does as Neuz: the ground or object under the mouse (`ClientPointToVector( NULL, rect,
   * GetMousePoint(), ..., TRUE )`, `MoverMsg.cpp:240`), or none (the sky: `TID_GAME_NOMOVING`). The phone, and a
   * screen the mouse never moved over, has no mouse to point with and a tap on the ground is awkward with the thumbs on the
   * stick and the bar: the skill's whole range ahead of the way the player faces, on the floor there (`blinkAhead`), the
   * stick having turned the player as it walked. Neuz's rules then shorten it and keep it off land that forbids it.
   */
  private blinkPoint(own: Mover, range: number): Vec3 | null {
    const at = this.mouseAt, stage = this.stage;
    if (isPhone(this.element.ownerDocument) || at === null) {
      return blinkAhead(own.act.body.pos, own.act.body.angle, range, this.ground);
    }
    if (stage === undefined) return null;
    const ray = pickRay(stage.camera, at.x, at.y);
    return ray === null ? null : clientPointToVector(ray.orig, ray.dir, stage.ground(), stage.manifest.mpu);
  }

  /**
   * 2026-11-11: the world's cursor (`worldCursor`, `CWndWorld::OnSetCursor`) on the canvas's `data-cursor`, which style.css
   * shows: the mover under the mouse picked as it moves, and every 10th frame while it rests, as Neuz highlights one each
   * frame (`WndWorld.cpp:1084-1087`), so that a monster that walks under a still mouse is seen. A dead player highlights
   * nothing (:1084-1085). The world takes no press with the own shop up or the shop window open, or Jewel Setting open.
   */
  private updateCursor(world: WorldState, stage: WorldStage, views: MoverViews): void {
    const at = this.hoverAt;
    if (at === null || !this.cameraPlaced) return;
    if (!this.hoverMoved && ++this.hoverFrames < 10) return;
    this.hoverMoved = false;
    this.hoverFrames = 0;
    const own = world.self();
    let hover: WorldHover = null;
    if (own !== undefined && !own.act.isDie()) {
      const id = pickMoverAt(stage.camera, at.x, at.y, views.pickCandidates(own.objectId));
      const mover = id === null ? undefined : world.movers.get(id);
      if (mover !== undefined) hover = { peaceful: mover.added.belligerence === Belli.PEACEFUL, player: mover.added.isPlayer };
    }
    // 2026-11-20 (mouse-drag): CUR_CAMERA while the middle button is held (OnSetCursor, WndWorld.cpp:2567-2571)
    const cursor = this.cameraControls?.middleHeld === true ? 'camera'
      : worldCursor(hover, this.personalShop?.blocksWorld === true || this.jewels?.setting.isOpen === true);
    const canvas = this.page?.renderer.domElement;
    if (canvas !== undefined && canvas.dataset.cursor !== cursor) canvas.dataset.cursor = cursor;
  }

  /** What the world map draws the player from: the world, the own mover and the camera in D3D, the own name. */
  private mapView(): MapView {
    const self = this.world?.self();
    return {
      worldId: this.worldId,
      pos: self?.act.body.pos ?? this.entered,
      // the chase view is in web coordinates; the mirror is its own inverse (web z = -z)
      camera: toWebPosition(this.backCamera.view?.position ?? [0, 0, 0]),
      name: self?.name ?? this.entry.character.name,
    };
  }

  /** custom (owner 2026-12-25, Photo Mode): why it cannot open now, or null. */
  private photoRefusal(): string | null {
    const own = this.world?.self();
    if (own === undefined || !this.stageDrawn) return 'Photo Mode is not ready yet.';
    if (isDie(own)) return 'Photo Mode cannot be used while dead.';
    if (own.act.isFlying()) return 'Land first to use Photo Mode.';
    if (this.autoPlay?.farm === 'running') return 'Stop Auto Play first to use Photo Mode.';
    return null;
  }

  /** custom (owner 2026-12-25, Photo Mode): the windows open now (`.hud-window`, the part frame.ts hides), for `photoWindows`. */
  private openWindowCount(): number {
    return this.element.querySelectorAll('.hud-window:not([hidden])').length;
  }

  /**
   * custom (owner 2026-12-25, Photo Mode): Photo Mode went on or off. On: the character stops and lets go of its attack,
   * the keys and fingers held let go, the typing ends, and the screen hides but for the world and the toolbar
   * (`.world-photo`, style.css): nothing is closed, so all of it is there again, as it was, when Photo Mode ends.
   */
  private photoShown(on: boolean): void {
    if (on) {
      this.stopOwnMover();
      this.attackLoop?.stop('move');
      this.tracking.stop();
      this.taskBar?.closeMenu();
      const active = this.element.ownerDocument.activeElement;
      if (active instanceof HTMLElement && active !== this.element.ownerDocument.body) active.blur();
      this.photoWindows = this.openWindowCount();
    } else {
      this.cameraControls?.reset();
      this.endPhotoWanted(new Error('Photo Mode was closed'));
    }
    this.element.classList.toggle('world-photo', on);
    this.photoBar?.show(on);
    this.recolorTags();
  }

  /** custom (owner 2026-12-25, Photo Mode): a switch was turned: its button's look, and the name tags made or dropped. */
  private photoOptionChanged(option: PhotoOption, on: boolean): void {
    this.photoBar?.setOption(option, on);
    if (option !== 'watermark') this.recolorTags();
  }

  /** custom (owner 2026-12-25, Photo Mode): another player, not drawn while its Players switch is off. */
  private photoHides(mover: Pick<Mover, 'kind' | 'isSelf'> | undefined): boolean {
    return this.photo.hidesPlayers && mover?.kind === 'player' && !mover.isSelf;
  }

  /**
   * custom (owner 2026-12-25, Photo Mode): asks the next drawn frame for its picture (`photoFrame`) and resolves with the
   * line to say once it is saved. A frame that never comes (the page hidden) gives up after 3 seconds.
   */
  private takePhoto(watermark: boolean): Promise<string> {
    this.endPhotoWanted(new Error('another picture was asked for'));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => this.endPhotoWanted(new Error('no frame was drawn')), 3000);
      this.photoWanted = { watermark, resolve, reject, timer };
    });
  }

  private endPhotoWanted(error: Error): void {
    const wanted = this.photoWanted;
    if (wanted === null) return;
    this.photoWanted = null;
    clearTimeout(wanted.timer);
    wanted.reject(error);
  }

  /**
   * custom (owner 2026-12-25, Photo Mode): right after the world's draw, in the same task (the canvas still holds the
   * frame): the canvas alone is copied, the watermark drawn on the copy, and the PNG saved (photoCapture.ts). Nothing of
   * the page over the canvas is in it.
   */
  private photoFrame(draw: WorldDraw, renderer: WebGLRenderer): void {
    if (this.photo.on && draw === 'lost') this.photo.exit(); // the box that says so must show
    const wanted = this.photoWanted;
    if (wanted === null || draw !== 'drawn') return;
    this.photoWanted = null;
    clearTimeout(wanted.timer);
    try {
      const doc = this.element.ownerDocument;
      const copy = composePhoto(renderer.domElement, doc, wanted.watermark ? WATERMARK : null);
      void photoBlob(copy)
        .then((picture) => savePhoto(picture, photoName(new Date()), browserShareEnv(doc.defaultView ?? window)))
        .then(wanted.resolve, (error: unknown) => {
          console.warn('Photo Mode:', error);
          wanted.resolve(PHOTO_LINE.failed);
        });
    } catch (error) {
      wanted.reject(error instanceof Error ? error : new Error(String(error)));
    }
  }

  /**
   * Escape in Neuz's order (`escapeStep`, `CWndMgr::Process`, `WndManager.cpp:3295-3427`): dead, the revive window
   * (`openRevive`); the Start menu open, nothing; a target, cleared (`AttackLoop.escape`); a window Escape closes
   * (`escapeWindow`, never the status window), left to the windows' own handler, which runs after this one; else the
   * Start menu. A held key does it once. Before all that, the keys are a modal window's while one is open (the revive
   * window, the log-out box, the skill points' box; WBS_MODAL: `CNeuzApp::MsgProc` takes none, `Neuz/Neuz.cpp:1253-1309`)
   * and the stat points' confirm box's while it is open (`CNeuzApp::KillWindow`, :1262, :1323): their own handlers take
   * Escape. While the task bar carries a shortcut (a drag, a skill a finger picked), the window and menu steps do nothing
   * (`if( CWndBase::m_GlobalShortcut.IsEmpty() )`, `WndManager.cpp:3383`).
   */
  private readonly onEscape = (event: KeyboardEvent): void => {
    // custom (owner 2026-12-25, Photo Mode): every key is Photo Mode's while it is open. Escape leaves; the camera's own
    // keys (the arrows, PageUp, PageDown) pass; no other key reaches the game (no window opens, no skill, no walk)
    if (this.photo.on) {
      if (PHOTO_PASSED_KEYS.has(event.code)) return;
      event.stopImmediatePropagation();
      if (event.key === 'Escape') {
        event.preventDefault();
        if (!event.repeat) this.photo.exit();
      } else if (!event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key)) event.preventDefault();
      return;
    }
    // 2026-11-15 (housing): Escape ends the placing first (Neuz.cpp:1343-1352)
    if (event.key === 'Escape' && this.placement?.active === true) {
      event.preventDefault();
      event.stopPropagation();
      this.endPlacement();
      return;
    }
    // 2026-11-15 (guild house): Escape lets the selected piece go (Neuz.cpp:1353)
    if (event.key === 'Escape') this.guildHouseBook.selected = NULL_ID;
    // 2026-11-09: the desktop chat's line passes Escape on to the game (Neuz.cpp:1222-1231); the phone's keeps it
    if ((this.chatWindow?.typing === true && this.chatWindow instanceof ChatWindow) || this.dropBox !== undefined) return;
    if (this.worldMap?.isOpen === true) return; // the map's own key hold closes it, and Escape does nothing else
    // the NPC's menu and the dialogue take Escape themselves (plan decision 4)
    if (this.moverMenu?.isOpen === true || this.dialog?.frame.isOpen === true) return;
    const { taskBar, attackLoop, focus } = this;
    if (event.key !== 'Escape' || event.repeat || taskBar === undefined || attackLoop === undefined || focus === undefined) {
      return;
    }
    if (
      this.reviveWindow?.isOpen === true || this.logOutBox?.isOpen === true || this.characterWindow?.confirm.isOpen === true ||
      this.skillWindow?.warning.isOpen === true || this.messageBox?.isOpen === true || this.selectVillage?.isOpen === true ||
      // 2026-11-15 (consistency scan): the couple's own question box takes every key as the main message box does
      this.social?.coupleBox.isOpen === true || this.resurrectionConfirm?.isOpen === true || // 2026-12-02 (resurrection-confirm)
      this.assistCostConfirm?.isOpen === true // custom (owner 2026-12-08): Advance Assist 3
    ) {
      return;
    }
    const self = this.world?.self();
    const step = escapeStep({
      dead: self !== undefined && isDie(self),
      menuOpen: taskBar.menuOpen,
      target: focus.next !== null || focus.targetId !== null,
      window: escapeWindow(this.element.ownerDocument) !== undefined,
    });
    if (step === 'window' && !taskBar.carrying) return;
    event.preventDefault();
    if ((step === 'window' || step === 'menu') && taskBar.carrying) return;
    if (step === 'revive') this.openRevive();
    else if (step === 'target') attackLoop.escape();
    else if (step === 'menu') taskBar.openMenu();
  };

  /**
   * `CObj::GetRadius` (`objRadius`) of the own mover and of the movers its attack is about (the focus and the one it
   * follows), from the boxes of their models as drawn (a held weapon's included), for `IsRangeObj`'s arrival; a mover
   * whose model is still loading stays as it was (0 at first). The others' stay unknown (0), as in Piece 3. Once a frame,
   * and only while there is such a mover: the boxes are made anew at each `pickCandidates`.
   */
  private measureRadii(world: WorldState, views: MoverViews): void {
    const own = world.self();
    if (own === undefined) return;
    const target = this.focus?.targetId, toward = own.dest?.targetId;
    if ((target === null || target === undefined) && (toward === null || toward === undefined)) return;
    // the candidates of these alone, not every view's (Piece 6 M5, part B: this runs every frame while focused)
    this.measureRadius(world, views, own.objectId);
    if (target !== null && target !== undefined) this.measureRadius(world, views, target);
    if (toward !== null && toward !== undefined && toward !== target) this.measureRadius(world, views, toward);
  }

  private measureRadius(world: WorldState, views: MoverViews, objectId: number): void {
    const candidate = views.pickCandidate(objectId);
    const mover = world.movers.get(objectId);
    if (candidate !== null && mover !== undefined) mover.radius = objRadius(candidate.box, mover.added.scale);
  }

  /**
   * The chase camera behind the own mover (or where the player entered, while it is not in view), kept out of the
   * stage's land and objects and eased back out after a hit (`BackCamera`).
   */
  private follow(world: WorldState, stage: WorldStage): ChaseView {
    const own = world.self();
    // Piece 7 M5: the flight camera, and its field of view (CBackCamera in flight, CWorld::Projection)
    if (own !== undefined && own.act.isFlying()) {
      const flag = own.act.stateFlag;
      const view = this.backCamera.followFlight(
        this.ownAt(), own.act.body.angle, own.act.angleX, (flag & ObjStaF.ACC) !== 0, (flag & ObjStaF.TURBO) !== 0, stage.ground(),
      );
      if (stage.camera.fov !== view.fov) {
        stage.camera.fov = view.fov;
        stage.camera.updateProjectionMatrix();
      }
      this.wasFlying = true;
      return view;
    }
    if (this.wasFlying) {
      this.wasFlying = false;
      stage.camera.fov = GROUND_FOV;
      stage.camera.updateProjectionMatrix();
    }
    return this.backCamera.follow(this.ownAt(), own?.act.body.angle ?? 0, stage.ground());
  }

  /**
   * What a press at (`ndcX`, `ndcY`) lands on (`pickOnStage`, from the camera as last drawn): a mover, which the press
   * hands to the attack loop to select (`CWndWorld::SelectObj`, `WndWorld.cpp:6353-6386`) and maybe attack, the player
   * walking nowhere; or the D3D point the own mover walks to, which leaves the focus as it is (`:6361-6383`).
   */
  private pick(ndcX: number, ndcY: number, groundOnly = false): TapHit | null {
    const { stage, views } = this;
    if (stage === undefined || views === undefined || !this.cameraPlaced) return null;
    // 2026-11-24 (shop-chat-fixes): a seller's balloon is part of its seller. Off a phone the balloons let the mouse through
    // (style.css), and a click on one walked the player to the ground behind it instead of opening the shop.
    const canvas = this.page?.renderer.domElement;
    if (!groundOnly && this.personalShop !== undefined && canvas !== undefined) {
      const box = canvas.getBoundingClientRect();
      const seller = this.personalShop.signAt(box.left + ((ndcX + 1) / 2) * box.width, box.top + ((1 - ndcY) / 2) * box.height);
      if (seller !== null && this.world?.movers.has(seller) === true) return { mover: seller };
    }
    return pickOnStage(stage, views, this.world?.self(), ndcX, ndcY, groundOnly);
  }

  /**
   * Where the middle of a mover's box is on the drawing, as shares of its width and height from the top left (`testHooks`);
   * null for a mover not drawn, and before the first frame has placed the camera.
   */
  private screenOf(objectId: number): [number, number] | null {
    if (!this.cameraPlaced) return null;
    const candidate = this.views?.pickCandidates(undefined).find((c) => c.objectId === objectId);
    const camera = this.stage?.camera;
    if (camera === undefined) return null;
    // 2026-12-14 (chest-open): a control (a chest), by its box's middle
    const chest = candidate === undefined ? this.ctrlModels?.middle(objectId) ?? null : null;
    if (chest !== null) {
      const at = new Vector3(...toWebPosition(chest)).project(camera);
      return [(at.x + 1) / 2, (1 - at.y) / 2];
    }
    if (candidate === undefined) return null;
    const { min, max } = candidate.box;
    const middle: Vec3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
    const ndc = new Vector3(...toWebPosition(transformCoord(middle, candidate.world))).project(camera);
    return [(ndc.x + 1) / 2, (1 - ndc.y) / 2];
  }

  /**
   * `CMover::IsLive` (`Mover.h:1222`) of the mover `objectId`: not in a dead state, or with HP left (`isLive`). The
   * focus asks it of a mover still in view: the world screen tells the attack loop of a DEL_OBJ before the world drops
   * the mover (`apply`). One not in view counts as live.
   */
  private isLive(objectId: number): boolean {
    const mover = this.world?.movers.get(objectId);
    return mover === undefined || isLive(mover);
  }

  /**
   * A press on an NPC (`CWndWorld::OnLButtonDown`, WndWorld.cpp:7063-7078; `ShowMoverMenu`, :6517-6710): its idle sound;
   * within MENU_RANGE the player stops, and its sole entry runs or its menu opens at the right and top of its bound rect;
   * farther, the player walks up to it and nothing opens on arrival.
   */
  private pressNpc(id: number): void {
    const world = this.world!, npc = world.movers.get(id)!, own = world.self();
    this.attackLoop!.stop('move');
    this.focus!.select(id);
    this.sounds?.moverClicked(npc.added.index);
    if (own === undefined || own.act.isDie() || npc.act.isDie()) return;
    const distance = npc.act.body.pos.reduce((sum, value, axis) => sum + (value - own.act.body.pos[axis]!) ** 2, 0);
    if (distance >= MENU_RANGE * MENU_RANGE) {
      this.attackLoop!.walkTo(id);
      return;
    }
    this.stopOwnMover();
    const data = this.data!.npcs.get(npc.added.npc!.characterKey.toLowerCase());
    // the base job is the Vagrant's (CMover::IsBaseJob)
    // 2026-11-15: Guild Warehouse with a guild and the server's guild bank on (WndWorld.cpp:6669-6674)
    const guildBank = this.guildBook.own(this.entry.character.playerId) !== null && (this.localEvents.get(ENABLE_GUILD_INVENTORY) ?? 0) !== 0;
    const entries = npcMenuEntries(data, this.data!.texts, (this.own?.job ?? 0) === 0, guildBank);
    const sole = soleEntry(data, entries);
    if (sole !== null) {
      this.chooseNpcEntry(id, sole);
      return;
    }
    const at = this.menuPoint(id);
    if (at === null || entries.length === 0) return;
    this.moverMenu!.open(entries, at, (entry) => this.chooseNpcEntry(id, entry), id);
  }

  /**
   * Piece 7 M4: a player's menu (`CWndWorld::ShowMoverMenu`, WndWorld.cpp:6517-6709; `OnRButtonUp`, :7114-7131): the
   * auto-attack off and the player the focus; within 20 m the menu opens (the walk cleared), farther the player walks to it.
   */
  private pressPlayer(id: number): void {
    const world = this.world!, player = world.movers.get(id), own = world.self();
    if (player === undefined || own === undefined || own.act.isDie()) return;
    this.attackLoop!.stop('move');
    this.focus!.select(id);
    if (!menuInReach(own.act.body.pos, player.act.body.pos)) {
      this.attackLoop!.walkTo(id);
      return;
    }
    this.stopOwnMover();
    const at = this.menuPoint(id);
    if (at === null) return;
    // 2026-11-10: a seller's menu is "View equipment" alone (__CSC_VER12_1, WndWorld.cpp:6544-6547)
    // 2026-11-10: "Invite to join guild" in a guild whose rank may invite (WndWorld.cpp:6556-6565)
    const guildInvite = canInvite(this.guildBook.own(this.entry.character.playerId), this.entry.character.playerId);
    // 2026-11-15 (social): the duels with EVE_18, the player alive, both in an RA_FIGHT region; the party's for its leader
    // (WndWorld.cpp:6589-6608)
    const duel = (this.localEvents.get(EVE_18) ?? 0) === 1 && !isDie(player) && this.duels.inFightRegion(this.worldId, own.act.body.pos) &&
      this.duels.inFightRegion(this.worldId, player.act.body.pos);
    const duels = { solo: duel, party: duel && this.party.isLeader(this.entry.character.playerId) };
    this.moverMenu!.open(playerMenuEntries(this.data!.texts, this.personalShop?.hasShop(id) === true, guildInvite, duels), at, (entry) => this.choosePlayerEntry(id, entry));
  }

  /** Invite (`OnCommand` MMI_INVITE_PARTY, :5639-5644, `InviteParty`, :11237-11266): the focus a player, the party's rule. */
  private choosePlayerEntry(id: number, entry: number): void {
    const player = this.world?.movers.get(id)?.added.player;
    // 2026-11-10: "Trade" (MMI_TRADE, WndWorld.cpp:5251-5358): the request, to a player
    if (entry === MMI_TRADE && player !== undefined) {
      // 2026-11-10 (bank-mail): not with the bank open (TID_GAME_BANKTRADESELF, WndWorld.cpp:5253-5259), nor the post (:5260-5265)
      if (this.bankHud?.isOpen === true) { this.say('TID_GAME_BANKTRADESELF'); return; }
      if (this.postHud?.isOpen === true) { this.say('TID_MAIL_OTHERWORK'); return; }
      this.tradeHud?.requestTrade(id);
      return;
    }
    // 2026-11-10: "Add to my list" (MMI_ADD_MESSENGER, WndWorld.cpp:5141-5159)
    if (entry === MMI_ADD_MESSENGER && player !== undefined) {
      this.friendHud?.addFromMenu(player.playerId, this.world?.movers.get(id)?.name ?? '');
      return;
    }
    // 2026-11-10: "Invite to join guild" (MMI_INVITE_COMPANY, InviteCompany, WndWorld.cpp:11268-11282): the player's object
    if (entry === MMI_INVITE_COMPANY && player !== undefined) {
      this.guildHud?.inviteMover(id);
      return;
    }
    // 2026-11-15 (social): the duels (MMI_DUEL, MMI_DUEL_PARTY, WndWorld.cpp:5657-5672): the request, to a live player
    if (entry === MMI_DUEL || entry === MMI_DUEL_PARTY) {
      const mover = this.world?.movers.get(id);
      if (player !== undefined && mover !== undefined && !isDie(mover)) this.social?.requestDuel(player.playerId, entry === MMI_DUEL_PARTY);
      return;
    }
    // 2026-11-15 (social): "Follow" (MMI_TRACE, WndWorld.cpp:5673-5679): the player tracked and walked to, not while flying
    // 2026-11-30 (fly-follow): CUSTOM, while flying too (V15's menu offers it in the air and does nothing): the follow
    // flies after them (social/follow.ts)
    if (entry === MMI_TRACE) {
      if (player !== undefined) this.startFollow(id);
      return;
    }
    // 2026-11-17 (view-equip-options): "View equipment" (MMI_QUERYEQUIP, WndWorld.cpp:5248-5255): SendQueryEquip to a player;
    // the window opens on the world server's answer (openQueryEquip), or its TID_DIAG_0088 says no
    if (entry === MMI_QUERYEQUIP) {
      if (player !== undefined) this.session.sendQueryEquip(id);
      return;
    }
    // 2026-11-15 (social): "Cheer" (MMI_CHEER, WndWorld.cpp:5680-5686): SendCheering to a player, not while flying
    if (entry === MMI_CHEER) {
      if (player !== undefined && this.world?.self()?.act.isFlying() !== true) this.session.sendCheering(id);
      return;
    }
    if (entry !== MMI_INVITE_PARTY || player === undefined || this.focus?.targetId !== id) return;
    this.inviteToParty(player.playerId);
  }

  /**
   * 2026-11-15 (social): what the duel's Yes closes first (WndDuelConfirm.cpp:99-312): the dialogue, a trade (TRADECANCEL), the
   * NPC shop, the face and hair windows with the bag, the bank, the guild bank, the post, the item NPC windows.
   */
  private closeForDuel(): void {
    this.dialog?.close();
    if (this.tradeHud?.windowOpen === true) this.session.sendTradeCancel();
    if (this.shopWindow?.frame.isOpen === true) this.shopWindow.frame.close();
    // 2026-11-15 (post-merge): APP_BEAUTY_SHOP_SKIN, then APP_BEAUTY_SHOP_EX, each destroyed with the bag (:153-175)
    for (const beauty of [this.beautyShop?.face, this.beautyShop?.hair]) {
      if (beauty?.isOpen !== true) continue;
      beauty.close();
      this.inventoryWindow?.frame.close();
    }
    this.bankHud?.moved();
    this.guildBankHud?.moved();
    this.postHud?.moved();
    this.itemNpc?.dismiss();
    this.upgradeNpc?.piercing.dismiss();
    this.xmas?.close(); // custom (owner 2026-12-12/13)
  }

  /**
   * 2026-11-15 (social): `RenderFlag( type )` (MoverRender.cpp:1720-1730): XI_GEN_PVP_FLAG01 at 1.5 on the mover, while its duel
   * lasts. 2026-11-15 (post-merge): not drawn while the mover has Dark Illusion or is a transparent GM (`CSfxDuelParty::Render`,
   * Sfx.cpp:2860-2870); it is kept meanwhile.
   */
  private duelFlag(objectId: number, flag: DuelFlag): void {
    const mover = this.world?.movers.get(objectId);
    if (mover === undefined || this.effects === undefined) return;
    this.effects.play({
      xi: XI_GEN_PVP_FLAG01, pos: [...mover.act.body.pos], followId: objectId, scale: 1.5,
      whileTrue: () => this.world?.movers.has(objectId) === true && this.duels.flagShown(objectId, flag),
      hidden: () => {
        const m = this.world?.movers.get(objectId);
        return m !== undefined && (m.buffs.has(BUFF_SKILL, SI_ACR_SUP_DARKILLUSION) || isInvisible(m));
      },
    });
  }

  /** 2026-11-15 (social): `m_objidTracking = id; g_pPlayer->SetDestObj( id )` (WndWorld.cpp:5673-5679, :7062-7063). */
  private startFollow(id: number): void {
    this.tracking.start(id);
    // 2026-11-30 (fly-follow): under a player who flies the follow's first step takes off instead (social/follow.ts)
    if (this.world?.movers.get(id)?.act.isFlying() !== true) this.attackLoop?.followTo(id);
  }

  /** custom (owner 2026-12-16, vendor-stall): the stall figures and their signs, for this world. */
  private makeStallLayer(doc: Document): StallLayer {
    const services = this.services!;
    const data = this.data!;
    const signs = new VendorSignLayer(doc, this.hudArt!, (stallId) => this.pressStallSign(stallId));
    this.hud?.element.prepend(signs.element);
    return new StallLayer({
      data, scene: this.stage!.scene, signs, overlay: this.page!.overlay,
      phone: doc.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true,
      loadModel: this.loadWorldModel(services), loadMotion: (key) => loadMotion(services, key),
      loadHeld: loadHeldItems(services, data),
    });
  }

  /** custom (owner 2026-12-16, vendor-stall): a phone's tap on a stall's sign, as `pressShopSign` is a seller's. */
  private pressStallSign(stallId: number): void {
    if (this.placement?.active === true || isFrozen(this.world?.self()) || this.personalShop?.blocksWorld === true ||
      this.stallShop?.isOpen === true || this.jewels?.setting.isOpen === true || this.itemWindows?.armed === true) return;
    this.tracking.stop();
    this.personalShop?.cancelApproach();
    this.autoPlay?.onEvent({ kind: 'manualControl' });
    this.autoRun?.stop();
    this.attackLoop?.stop('move');
    this.stallShop?.press(stallId);
  }

  /** custom (vendor-stall): the stall a press is on: its sign first, then its figure where no mover was picked. */
  private stallPressed(press: WorldPress): number | null {
    const canvas = this.page?.renderer.domElement;
    if (this.stallLayer === undefined || canvas === undefined || press.ndc === undefined || press.groundOnly === true) return null;
    const box = canvas.getBoundingClientRect();
    const x = box.left + ((press.ndc[0] + 1) / 2) * box.width, y = box.top + ((1 - press.ndc[1]) / 2) * box.height;
    return press.mover === null ? this.stallLayer.pick(x, y) : this.stallLayer.signAt(x, y);
  }

  private makeStallShop(messageBox: MessageBox, doc: Document): StallShop {
    const session = this.session;
    return new StallShop({
      doc, art: this.hudArt!, data: this.data!, book: this.stallBook,
      send: (op) => { try { session.sendVendor(encodeStall(op)); } catch { /* out of range: nothing sent */ } },
      own: () => this.own,
      self: () => this.world?.self(),
      figure: (stallId) => this.stallBook.stalls().find((stall) => stall.stallId === stallId),
      vipLevel: () => vipLevelOf(this.world?.self()?.added.player?.authorization ?? 0),
      say: (text) => this.hud?.messages.add(text, WHITE),
      box: (text, buttons, onOk, onCancel) => messageBox.open(text, buttons, onOk, onCancel),
      card: (item, cost, anchor, buttons, currency) => this.showItemCard(item, anchor, buttons, { flag: 'vendor', vendorCost: cost, vendorCurrency: currency }),
      walkTo: (pos) => {
        this.autoRun?.stop();
        const own = this.world?.self();
        if (own !== undefined) this.ownMover?.walkTo(own, pos);
      },
      stopWalk: () => {
        this.autoRun?.stop();
        this.ownMover?.stop(this.world?.self());
      },
      busy: () => this.personalShop?.isOpen === true || this.shopWindow?.frame.isOpen === true || this.dialog?.frame.isOpen === true ||
        this.bankHud?.isOpen === true || this.guildBankHud?.isOpen === true || this.duels.own.duel !== 0,
      registered: () => this.personalShop?.registered() ?? null,
      closeShopWindow: () => this.personalShop?.closeAfterStall(),
      invalidNames: () => this.partyCatalog?.invalidNames ?? [],
      wordChange: (text) => wordChange(text, this.data?.chat?.filter ?? null),
      whisper: (name) => { if (this.chatWindow instanceof NeuzChat) this.chatWindow.whisperTo(name); },
    });
  }

  /**
   * 2026-11-10: the personal shop and what it asks of the screen: the packets, the bag (held items, its phone tap-to-pick),
   * the boxes, the windows that keep it shut, the name rules and the APP_VENDOR tooltip.
   */
  private makePersonalShop(inventoryWindow: InventoryWindow, messageBox: MessageBox, doc: Document): PersonalShop {
    const session = this.session;
    const send = (bytes: () => Uint8Array): void => session.sendVendor(bytes());
    let tooltip: HTMLElement | undefined;
    const shop: PersonalShop = new PersonalShop({
      doc, art: this.hudArt!, data: this.data!,
      send: {
        open: (title) => send(() => encodePVendorOpen(title)),
        close: (vendorId) => send(() => encodePVendorClose(vendorId)),
        register: (slot, objectId, count, cost, currency) => send(() => encodeRegisterPVendorItem(slot, objectId, count, cost, currency)),
        unregister: (slot) => send(() => encodeUnregisterPVendorItem(slot)),
        query: (vendorId) => send(() => encodeQueryPVendorItem(vendorId)),
        buy: (vendorId, slot, itemId, count) => { this.sounds?.shop(); send(() => encodeBuyPVendorItem(vendorId, slot, itemId, count)); },
        enterChat: (roomId) => send(() => encodeEnterChattingRoom(roomId)),
        chat: (text) => send(() => encodeChatting(text)),
        openChat: () => send(() => encodeOpenChattingRoom()),
        closeChat: () => send(() => encodeCloseChattingRoom()),
      },
      own: () => this.own,
      self: () => this.world?.self(),
      mover: (objectId) => this.world?.movers.get(objectId),
      say: (text, color) => this.hud?.messages.add(text, color ?? WHITE),
      box: (text, buttons, onOk, onCancel) => messageBox.open(text, buttons, onOk, onCancel),
      inventory: {
        open: () => {
          if (this.own === undefined) return;
          if (!inventoryWindow.frame.isOpen) { inventoryWindow.toggle(this.own); void this.makePortrait(true); }
        },
        close: () => inventoryWindow.frame.close(),
        frame: inventoryWindow.frame,
        reserve: (objectId, on) => this.reserveItem(objectId, on),
        held: (objectId) => this.bagHeld(objectId),
        // the phone has no drag: the bag's tap picks the item, as the NPC shop's sale does
        pick: (choose) => {
          if (choose !== undefined && !shop.window.phone) return;
          inventoryWindow.shopSelect = choose;
          if (this.own) inventoryWindow.update(this.own, true);
        },
      },
      // CWndVendor::Initialize (WndVendor.cpp:204-213) and SetVendor's dialogue (:67-68); 2026-11-15 (post-merge): and a duel
      // of either kind (`m_nDuel`, :209-212)
      busy: () => this.shopWindow?.frame.isOpen === true || this.dialog?.frame.isOpen === true || this.bankHud?.isOpen === true ||
        this.guildBankHud?.isOpen === true || this.duels.own.duel !== 0 || this.stallShop?.isOpen === true,
      invalidNames: () => this.partyCatalog?.invalidNames ?? [],
      wordChange: (text) => wordChange(text, this.data?.chat?.filter ?? null),
      tooltip: (item, cost, anchor, currency) => {
        tooltip?.remove();
        tooltip = undefined;
        if (item === null || anchor === null || doc.defaultView?.matchMedia?.('(pointer: coarse)').matches === true) return;
        const ctx = { ...ownTooltipContext(this.own, item, 'other'), flag: 'vendor' as const, vendorCost: cost, vendorCurrency: currency };
        tooltip = createItemDetails(doc, this.hudArt!, this.data!, item, this.data!.itemProps.get(item.itemId), ctx);
        tooltip.classList.add('shop-item-details');
        (anchor.closest('.hud-window')?.parentElement ?? doc.body).append(tooltip);
        positionItemDetails(tooltip, anchor, doc);
      },
      // 2026-12-02 (owner, phone-items): the phone's card, the same tooltip with Buy
      card: (item, cost, anchor, buttons, currency) => this.showItemCard(item, anchor, buttons, { flag: 'vendor', vendorCost: cost, vendorCurrency: currency }),
      // 2026-11-24 (shop-chat-fixes): the walk to a seller out of reach (SetDestObj with its arrival range, as the NPC's walk),
      // and the stop before a query in reach (`ClearDest`, as ShowMoverMenu's in reach, WndWorld.cpp:6533; stopOwnMover's
      // move part: the keys held stay held, and a player still walking by them closes the shop as it opens)
      walkTo: (objectId, range) => {
        this.autoRun?.stop();
        this.attackLoop?.walkTo(objectId, range);
      },
      stopWalk: () => {
        this.autoRun?.stop();
        this.ownMover?.stop(this.world?.self());
      },
      // custom (owner 2026-12-16, vendor-stall): Set up stall on the registering view
      stall: { canSetUp: () => this.stallShop?.canSetUp() === true, setUp: () => this.stallShop?.setUp() },
    });
    // 2026-11-24 (shop-chat-fixes): a phone's tap on a balloon is a press on its seller: what a press in the world ends, ends
    shop.onSign = (objectId) => this.pressShopSign(objectId);
    // the sellers already in view (their ADD_OBJ came before the windows), and the balloons under every window
    for (const mover of this.world?.movers.values() ?? []) shop.added(mover.added);
    this.hud?.element.prepend(shop.signs.element);
    return shop;
  }

  /**
   * 2026-11-24 (shop-chat-fixes): a phone's tap on a seller's balloon, as the world's press on the seller (`TapToWalk`'s
   * handler): nothing while furniture is placed, frozen, with a shop window or Jewel Setting open, or a summon armed; the
   * follow, the auto-run and Auto Play's turn end; then the shop is asked for, or walked to, and the seller selected.
   */
  private pressShopSign(objectId: number): void {
    const shop = this.personalShop;
    if (shop === undefined) return;
    if (this.placement?.active === true || isFrozen(this.world?.self()) || shop.blocksWorld || this.stallShop?.isOpen === true ||
      this.jewels?.setting.isOpen === true || this.itemWindows?.armed === true) return;
    this.tracking.stop();
    shop.cancelApproach();
    this.autoPlay?.onEvent({ kind: 'manualControl' });
    this.autoRun?.stop();
    if (!shop.request(objectId)) return;
    this.attackLoop?.stop('move');
    this.focus?.select(objectId);
  }

  /**
   * `CWndWorld::InviteParty` (:11231-11266) for a player id: the party's rule, then MEMBERREQUEST, a box or a line; a party
   * duel's line in its own colour (2026-11-15 post-merge, :11233-11237).
   */
  private inviteToParty(playerId: number): void {
    const check = inviteCheck(this.party, this.entry.character.playerId, this.duels.own.duel === 2);
    if ('send' in check) this.session.sendPartyMemberRequest(playerId);
    else if ('box' in check) this.partyHud?.handle([{ kind: 'box', tid: check.box }]);
    else if (check.line === 'TID_GAME_PPVP_ADDPARTY') this.partyHud?.handle([{ kind: 'line', tid: check.line, args: [], color: null }]);
    // in FULLPARTY1's colour (WndWorld.cpp:11255-11258)
    else this.partyHud?.handle([{ kind: 'line', tid: check.line, args: [], color: this.data?.texts.get('TID_GAME_FULLPARTY1')?.color ?? null }]);
  }

  private readonly inParty = (playerId: number): boolean => this.party.isMember(playerId);

  /** Piece 7 M4: the party skills' and the modes' effects (`partyEffects`), told to the test hooks as the fight's are. */
  private playPartyEffects(value: WorldMessage, events: readonly PartyEvent[]): void {
    const effects = this.effects, world = this.world;
    if (effects === undefined || world === undefined) return;
    const inputs: Array<Parameters<typeof partyEffects>[0]> = [];
    if (value.type === 'partySkillCall' || value.type === 'partySkillBlitz' || value.type === 'partySkillRetreat'
      || value.type === 'partySkillSphereCircle') inputs.push(value);
    for (const event of events) if (event.kind === 'modeOn' || event.kind === 'modeOff') inputs.push(event);
    if (inputs.length === 0) return;
    const context = this.partyEffectContext(world);
    for (const input of inputs) {
      for (const request of partyEffects(input, context)) {
        keep(this.playedSoFar.effects, { xi: request.xi, step: this.stepsRun });
        effects.play(request);
      }
    }
  }

  /** What the party's effects read of the world: the movers in view by player id, their models' tops, the catalog. */
  private partyEffectContext(world: WorldState): PartyEffectContext {
    const views = this.views;
    // `IsSit()`: the state's move part is OBJSTA_SIT (ActionMover.h)
    const sitting = (mover: Mover): boolean => (mover.act.state & ObjSta.MOVE_ALL) === ObjSta.SIT;
    const of = (mover: Mover | undefined): PartyMover | null => {
      if (mover === undefined) return null;
      const scale = mover.added.scale;
      const place = views?.placeOf(mover.objectId);
      const height = place === null || place === undefined || scale === 0 ? 0 : (place.head[1] - place.at[1]) / scale;
      const [x, y, z] = mover.act.body.pos;
      return { objectId: mover.objectId, pos: [x, y, z], height, scale, sitting: sitting(mover) };
    };
    const own = world.self();
    const leaderSlot = this.party.members[0];
    const members = this.party.members.map((slot) => of(world.moverByPlayerId(slot.playerId))).filter((m): m is PartyMover => m !== null);
    return {
      own: of(own),
      isLeader: this.party.isLeader(this.entry.character.playerId),
      leader: leaderSlot === undefined ? null : of(world.moverByPlayerId(leaderSlot.playerId)),
      members,
      mover: (objectId) => of(world.movers.get(objectId)),
      skill: (id) => {
        const row = this.partyCatalog?.skills.find((s) => s.id === id);
        return row === undefined ? undefined : { sfx: row.sfx, sfx2: row.sfx2 };
      },
      restingOn: () => this.party.modeOn(2),
      sits: (objectId) => {
        const mover = this.world?.movers.get(objectId);
        return mover !== undefined && sitting(mover);
      },
    };
  }

  /** The task bar's catalogs: the game data's, and the party skills (made once, when both are in). */
  private taskBarData: TaskBarData | undefined;
  private barData(): TaskBarData {
    this.taskBarData ??= {
      ...this.data!, partySkills: new Map((this.partyCatalog?.skills ?? []).map((skill) => [skill.id, skill])),
      // an item shortcut's tooltip, as PutToolTip_Item with flag 0 draws it (2026-11-05)
      itemTooltip: (item) => createItemDetails(this.element.ownerDocument, this.hudArt!, this.data!, item,
        this.data!.itemProps.get(item.itemId), ownTooltipContext(this.own, item, 'other')),
      // 2026-11-05: an item shortcut's cool-down sweep
      cooldown: (objectId) => this.itemUse?.cooldownDone(objectId) ?? null,
      // 2026-11-11: the Lord skills' shortcuts: icon, name and cool down
      lordSkills: LordHud.skillCatalog(),
      // 2026-11-14: a motion's and an emoticon's tooltip on the bar (PutTooTip, WndTaskBar.cpp:584-587, :631-670)
      shortcutTip: (shortcut) => this.shortcutTip(shortcut),
      lordCooldown: (skill) => this.lordHud?.cooldown(skill) ?? null,
      // 2026-12-02: a skill shortcut's cool-down sweep (RenderCollTime, WndTaskBar.cpp:2819-2842)
      skillCooldown: (skillIndex) => {
        const skillId = this.own?.skills[skillIndex]?.skill;
        return skillId === undefined ? null : this.skillCooldowns.progress(skillId, performance.now());
      },
      // `IsSMMode( SM_ACTPOINT )`: an Activation scroll is on, and the action slot shows no action points (WndTaskBar.cpp:1035)
      actionPointsFree: () => this.smTimers.has(SM_ACTPOINT),
      // custom (owner 2026-12-07): Advance Assist 2: an Assist entry greyed (and why), faded while it is not logged in, its
      // cool-down's share gone, and its skill's icon on a skill slot
      appletState: (id) => {
        const quick = assistQuickOf(id), state = quick === null ? undefined : this.advanceAssist?.quickState(quick);
        if (state === undefined) return null;
        // a skill slot shows its skill; custom (owner 2026-12-08) Follow shows the mode it is in (Follow or Stay), lit while on
        const icon = state.skill !== null ? this.data?.skills.get(state.skill)?.icon ?? null : state.icon !== undefined ? themeKey(state.icon) : null;
        const cd = state.cooldown;
        return {
          greyed: state.greyed, faded: state.faded, tip: state.tip, name: state.name, lit: state.lit === true,
          cooldown: cd === null || cd.totalMs <= 0 ? null : Math.min(1, Math.max(0, 1 - cd.leftMs / cd.totalMs)),
          ...(icon === null ? {} : { icon }),
        };
      },
    };
    return this.taskBarData;
  }

  /**
   * 2026-11-10: `CDPClient::OnModifyMode` (`DPClient.cpp:12278-12379`), after the mode is set (`WorldState`): the tags
   * again (an invisible player has none, `World3D.cpp:1282`); to the own game master, the line of its modes on
   * (`modeLine`); to the own player with unread mail, `TID_MAIL_RECEIVE` (:12358-12376; its instant message window left out).
   */
  private onModifyMode(objectId: number, mode: number): void {
    this.recolorTags();
    const self = this.world?.self();
    if (self === undefined || objectId !== self.objectId) return;
    const text = (id: string) => this.data?.texts.get(id);
    const line = modeLine(mode, self.added.player?.authorization ?? 0, text);
    if (line !== null) this.chatWindow?.append('system', '', line.text, undefined, line.color);
    const mail = text('TID_MAIL_RECEIVE');
    if ((mode & Mode.MAILBOX) !== 0 && mail !== undefined) this.chatWindow?.append('system', '', mail.text, undefined, line?.color ?? text('TID_ADMIN_NORMAL')?.color);
    // custom (owner 2026-12-09, "Remove delay on getting items from vote window and redeem code"): the World sends this
    // for each mail that comes (OnPostMail), the mode on already or not: a code's, a vote's or a quiz's mails are asked
    // for at once
    if ((mode & Mode.MAILBOX) !== 0) {
      const now = performance.now();
      this.codeMailTaker?.mailNotice(now);
      this.voteMailTaker?.mailNotice(now);
      this.quizMailTaker?.mailNotice(now);
      this.dropMailTaker?.mailNotice(now);
      this.inviteMailTaker?.mailNotice(now);
    }
  }

  /**
   * The members changed: every name tag's colour again (`COLOR_PARTY`). 2026-11-27 (display-options): and a Video page
   * name check changed: the tags it hides dropped, the ones it shows again made.
   */
  private recolorTags(): void {
    if (this.world === undefined || this.data === undefined) return;
    this.tags?.recolor(this.world.movers, this.tagOf);
  }

  /**
   * A mover's name tag (`nameTagOf`), or none: 2026-11-27 (display-options) none while the Video page's name checks hide
   * it (`nameShown`), so a hidden tag is never made, placed or drawn.
   */
  private readonly tagOf = (mover: Mover): NameTag | null => {
    const world = this.world, data = this.data;
    if (world === undefined || data === undefined || !nameShown(mover, this.isPet(mover), this.gameOptions)) return null;
    // custom (owner 2026-12-25, Photo Mode): none with its Names switch off, nor a hidden player's
    if (this.photo.hidesNames || this.photoHides(mover)) return null;
    return nameTagOf(mover, world.self(), data.nameColors, data.honorTitles, this.inParty, data.jobs, this.guildTagOf, this.trophyTagOf, this.siegeColorOf, this.badgeTagOf);
  };

  /**
   * 2026-11-27 (display-options): a pet, whose tag Show Pet Name hides: a raised pet's mover (the browser's own,
   * `isClientMade`), or a pick-up or buff pet (a server NPC whose `dwAI` is AII_PET, items/premiumItems.ts).
   */
  private isPet(mover: Mover): boolean {
    return isClientMade(mover.objectId) || mover.petOwner !== undefined || (!mover.added.isPlayer && this.data?.movers.get(mover.added.index)?.ai === AII_PET);
  }

  /**
   * Custom (owner 2026-12-01, "Make an option to hide it or change position"): the Controls page's Nearby items options
   * on the world layer, read by style.css: `data-nearby-items` "hidden" hides the list on every device, `data-nearby-side`
   * "right" moves a phone's or tablet's list from over the chat to the right.
   */
  private applyNearbyItems(): void {
    this.element.dataset.nearbyItems = this.gameOptions.nearbyItems ? 'shown' : 'hidden';
    this.element.dataset.nearbySide = this.gameOptions.nearbyItemsSide;
  }

  /**
   * 2026-11-27 (display-options): the Option window's Video page changed `option`: applied at once. The name checks drop
   * or make the tags; the glow checks, the crowd and the camera checks are read where they are used, each frame.
   */
  private applyDisplay(option: keyof GameOptions): void {
    this.applySnow(); // custom (owner 2026-12-14): Weather, its own radios or the Graphics slider's
    if (option === 'dayNight') this.applyDayNight(); // custom (owner 2026-12-30): the Video page's Day and night
    switch (option) {
      case 'showMyName': case 'showOthersName': case 'showMonsterName': case 'showPetName':
        this.recolorTags();
        break;
      case 'objectRange':
        this.stage?.setObjectRange(this.gameOptions.objectRange);
        break;
      case 'resolution':
        if (this.services !== undefined) setRenderScale(this.services.renderer, fixedResolutionScale(this.gameOptions.resolution));
        this.resetAutoResolution();
        break;
      case 'slotKeys': // custom (owner 2026-11-30): the Controls page's Task Bar Keys
        this.taskBar?.setSlotKeys(this.gameOptions.slotKeys);
        break;
      case 'nearbyItems': case 'nearbyItemsSide': // custom (owner 2026-12-01): the Controls page's Nearby items list
        this.applyNearbyItems();
        break;
      case 'shortcuts': // custom (owner 2026-12-14): the Top Icons page
        this.applyShortcuts();
        break;
      case 'statusAnimation': case 'inventoryAnimation': { // custom (owner 2026-12-02): the Video page's Animation checks
        // on: the next frame loads the model of an open window (syncLivePortraits); off: its model let go, and the still
        // picture drawn again (the live one stopped at whatever frame it had reached)
        const inventory = option === 'inventoryAnimation';
        if (this.gameOptions[option]) { this.liveLoad[inventory ? 'body' : 'face'].asked = false; break; }
        (inventory ? this.bodyLive : this.faceLive)?.clear();
        if (!inventory || this.inventoryWindow?.frame.isOpen === true) void this.makePortrait(inventory);
        break;
      }
      case 'windowSize': // custom (owner 2026-12-02): a phone's open windows redrawn at the chosen size at once
        setPhoneWindowSize(this.gameOptions.windowSize);
        refitWindows(this.element.ownerDocument);
        break;
      case 'frameRate': // 2026-11-28 (graphics-presets)
        this.pacer.cap = FRAME_RATE_CAPS[this.gameOptions.frameRate];
        // 2026-11-28 (final review): Auto's steps and waits were judged against the old cap's budget: from High again
        if (this.gameOptions.resolution === 3) {
          if (this.services !== undefined) setRenderScale(this.services.renderer, fixedResolutionScale(3));
          this.resetAutoResolution();
        }
        break;
      default:
        break;
    }
  }

  /** 2026-11-10: a player's guild line (`CMover::GetGuild`, `Mover.cpp:8137-8160`): its guild's name and logo, or none. */
  private readonly guildTagOf = (mover: Mover): GuildLine | undefined => {
    const player = mover.added.player;
    if (player === undefined) return undefined;
    const guild = this.guildBook.shownGuild(player.guildId, player.playerId, this.entry.character.playerId);
    if (guild === undefined) return undefined;
    // 2026-11-15 (B5): the siege's colours (MoverRender.cpp:1580-1596): its own in 202, a defender's pink in any world
    const defender = siegeDefenderLine(this.guildCombatBook.warPlayers.has(player.playerId), this.guildCombatBook.warState);
    // custom (owner 2026-12-15, guild-buffs): the tier's colour by the level, never in the siege's world (also for a watcher without a guild)
    const level = this.worldId === SIEGE.worldId ? 0 : guild.level;
    return guildLine({ name: guild.name, logo: guild.logo, master: guild.masterId === player.playerId, level }, logoKey, { name: this.siegeColorOf(mover), defender });
  };

  /** 2026-11-15 (B5): a player's name colour in the siege's world (`bOtherColor`, MoverRender.cpp:1236-1245), or none. */
  private readonly siegeColorOf = (mover: Mover): number | null =>
    // custom (owner 2026-12-17): in an Arena 6v6 match, the own team green and the other red, before the siege's
    this.arena6v6?.nameColor(mover.added.player?.playerId ?? -1) ??
    siegeNameColor(this.world?.self()?.added.player?.guildId ?? 0, mover.added.player?.guildId ?? 0, this.worldId);

  /** 2026-11-15 (B5): a player its line-ups hide from the own player in 202 (`GCWAR_RENDER_SKIP_MODE`, Mover.cpp:3321-3368). */
  private siegeHidden(mover: Mover | undefined): boolean {
    const player = mover?.added.player;
    return player !== undefined && !mover!.isSelf
      && siegeHides(this.worldId, this.guildCombatBook.warPlayers, this.entry.character.playerId, player.playerId);
  }

  /** 2026-11-15: a player's trophy by the name (`RenderName`, `MoverRender.cpp:1600-1612`): the MVP's or the winning guild's. */
  private readonly trophyTagOf = (mover: Mover): 'winner' | 'best' | null => {
    const player = mover.added.player;
    return player === undefined ? null : trophyOf(this.guildCombatBook, player.playerId, player.guildId ?? 0);
  };

  /** 2026-11-15 (C1): a player's weekly champion or MVP mark, from the website's answer. */
  private readonly badgeTagOf = (mover: Mover): TagBadge | null => {
    const player = mover.added.player;
    if (player === undefined) return null;
    // custom (owner 2026-12-21): the World Boss badges and each player's choice (hud/worldBossMarksFeed.ts); others' badges can be turned off
    if (this.badgeWindow?.showOthers === false && mover !== this.world?.self()) return null;
    return shownBadge(this.badgeFeed, this.weeklyFeed.current(Date.now()), player.playerId, player.guildId ?? 0, Date.now());
  };

  /** 2026-11-10: what the guild book reads of the world (guild/guildBook.ts `GuildContext`). */
  private guildContext(world: WorldState): GuildContext {
    const self = world.self();
    // the own mover's guild and war (its ADD_OBJ, then SET_GUILD / SET_WAR on it)
    if (self?.added.player !== undefined) this.guildBook.setOwn(self.added.player.guildId ?? 0, self.added.player.warId ?? 0);
    const playerOf = (objectId: number) => world.movers.get(objectId)?.added.player;
    return {
      ownObjectId: self?.objectId ?? NULL_ID,
      ownPlayerId: this.entry.character.playerId,
      moverGuild: (objectId) => { const player = playerOf(objectId); return player === undefined ? undefined : player.guildId ?? 0; },
      setMoverGuild: (objectId, guildId) => {
        const player = playerOf(objectId);
        if (player === undefined) return;
        if (guildId === 0) delete player.guildId; else player.guildId = guildId;
      },
      setMoverWar: (objectId, warId) => {
        const player = playerOf(objectId);
        if (player === undefined) return;
        if (warId === 0) delete player.warId; else player.warId = warId;
      },
      playerInView: (playerId) => {
        const mover = world.moverByPlayerId(playerId);
        return mover === undefined ? undefined : { objectId: mover.objectId, name: mover.name };
      },
      playerName: (playerId) => this.playerData.peek(playerId)?.name ?? '',
    };
  }

  /** What the party windows draw: each member from its mover in view, else from the player data (queried once). */
  private partyView(world: WorldState): PartyView {
    const jobs = this.data!.jobs;
    const members = this.party.members.map((slot): MemberView => {
      const mover = world.moverByPlayerId(slot.playerId);
      if (mover !== undefined) {
        const job = mover.added.player?.job ?? 0;
        return {
          playerId: slot.playerId, inView: true, removed: slot.removed, level: mover.level, job, jobName: jobs[job]?.title ?? '',
          name: mover.name, hp: mover.hp, maxHp: mover.maxHp ?? 0,
        };
      }
      const data = this.playerData.get(slot.playerId);
      return {
        playerId: slot.playerId, inView: false, removed: slot.removed, level: data.level, job: data.job, jobName: jobs[data.job]?.title ?? '',
        name: data.name, hp: 0, maxHp: 0,
      };
    });
    return { party: this.party, ownPlayerId: this.entry.character.playerId, members, exp: this.partyCatalog?.exp ?? [], catalog: this.partyCatalog };
  }

  /** The members in view but oneself whose model is drawn, for their HP bars (`CWndWorld::OnEraseBkgnd`, :1009-1031). */
  private partyBarMembers(world: WorldState, headOf: (objectId: number) => Vec3 | null): PartyHpMember[] {
    // 2026-11-27 (display-options): Show Others Name off hides the bars too (`RenderHP`, MoverRender.cpp:1743-1744)
    if (this.party.size() === 0 || !this.gameOptions.showOthersName) return [];
    const bars: PartyHpMember[] = [];
    for (const slot of this.party.members) {
      const mover = world.moverByPlayerId(slot.playerId);
      // 2026-11-10: no bar over an invisible member (RenderHP, MoverRender.cpp:1741-1742)
      const head = mover === undefined || mover.isSelf || isInvisible(mover) ? null : headOf(mover.objectId);
      if (mover !== undefined && head !== null) bars.push({ objectId: mover.objectId, head, hp: mover.hp, maxHp: mover.maxHp ?? 0 });
    }
    return bars;
  }

  /** The world map's party marks (`RenderWorldMap`, WorldMap.cpp:806-821). */
  private partyMarks(world: WorldState): Array<{ pos: Vec3; name: string }> {
    if (this.party.size() === 0) return [];
    return partyMapMarks(this.party, this.entry.character.playerId, (playerId) => world.moverByPlayerId(playerId)?.act.body.pos ?? null, this.playerData);
  }

  /** The right and top of the NPC's bound rect (`GetBoundRect`, WndWorld.cpp:2661-2701), in the HUD layer's pixels. */
  /**
   * 2026-11-15 (guild house): the last press, on a placed piece of the guild house (its box, the nearest): it is selected and
   * its menu opens there (`SetObjFocus`, `ShowCCtrlMenu`); false for none, and outside a guild house.
   */
  private pressGuildPiece(): boolean {
    const hud = this.guildHouseHud, stage = this.stage, press = this.placementControls?.lastPress;
    if (!isGuildHouseWorld(this.worldId) || hud === undefined || stage === undefined || press == null || this.hud === undefined) return false;
    const ray = pickRay(stage.camera, press.ndc[0], press.ndc[1]);
    if (ray === null) return false;
    const id = this.ctrlModels?.pick(ray.orig, ray.dir, (objectId) => this.guildHouseBook.find(objectId) !== null) ?? null;
    if (id === null) return false;
    const entries = hud.pressPiece(id);
    if (entries.length === 0) return false;
    const layer = this.hud.element.getBoundingClientRect();
    this.moverMenu?.open(entries.map((e) => ({ ...e, enabled: true })), { x: press.x - layer.left, y: press.y - layer.top },
      (entry) => hud.choosePiece(entry));
    return true;
  }

  /**
   * custom (owner 2026-12-16): the chest a press went down on, or null. Only a press that hits the chest itself counts: no
   * mover under it, not a left press with the right button held (the camera's), by the press's own point and not the last
   * pointer-down seen (a second finger's tap, or a chord's left press, has none), and the chest's box met before the ground the
   * press landed on (a press on the ground behind a chest, or beside it, is a walk).
   */
  private chestPressed(press: WorldPress): number | null {
    const stage = this.stage;
    if (this.inHousingWorld || stage === undefined || press.mover !== null || press.groundOnly === true || press.ndc === undefined) return null;
    const ray = pickRay(stage.camera, press.ndc[0], press.ndc[1]);
    if (ray === null) return null;
    const before = press.point === undefined ? undefined : depthAlong(ray.orig, ray.dir, press.point);
    return this.ctrlModels?.pick(ray.orig, ray.dir, undefined, before) ?? null;
  }

  /**
   * 2026-12-14 (chest-open): a press on the control `id` (a treasure chest, `chestPressed`): the player walks to it
   * (`CMD_SetUseItem`, MoverMsg.cpp:536) and the server opens it on arrival (`CUser::OnMsgArrival`). False in the air and for
   * the dead; the client sends nothing else, so a chest is never opened by walking past it.
   */
  private pressCtrl(id: number): boolean {
    const own = this.world?.self();
    if (own === undefined || own.act.isFlying() || own.act.isDie()) return false;
    this.autoPlay?.onEvent({ kind: 'manualControl' });
    this.autoRun?.stop();
    this.world!.ctrlRadius = (objectId) => this.ctrlModels?.radius(objectId) ?? 0;
    this.attackLoop!.walkTo(id);
    return true;
  }

  /**
   * custom (owner 2026-12-16): the own mover is walking to a control (a chest): it stops there and then, and the World is
   * told (a key's forward does not end a walk it already goes by, and a press on a player or a far NPC sends nothing that
   * does), so that it does not arrive and open the chest. Nothing for any other walk.
   */
  private cancelCtrlWalk(): void {
    const own = this.world?.self();
    if (own === undefined || !walksToCtrl(own, this.world!.ctrls)) return;
    this.ownMover?.stop(own);
  }

  private menuPoint(id: number): { x: number; y: number } | null {
    const mover = this.world?.movers.get(id), candidate = this.views?.pickCandidate(id), stage = this.stage;
    if (mover === undefined || candidate == null || stage === undefined || this.page === undefined || this.hud === undefined) return null;
    const { x: width, y: height } = this.page.renderer.getSize(drawingSize);
    const rect = focusRect(stage.camera, width, height, candidate.box, candidate.world, mover.act.body.pos);
    if (rect === null) return null;
    const canvas = this.page.renderer.domElement.getBoundingClientRect(), layer = this.hud.element.getBoundingClientRect();
    return { x: canvas.left - layer.left + rect.right, y: canvas.top - layer.top + rect.top };
  }

  /**
   * `CWndWorld::OnCommand` for an NPC's entry: Dialog (:5163-5177), Trade (:5251-5386), Teleport (:5949-5969), and
   * (2026-11-05) Buff Pang's Get Buffed!, which sends the NPC's key and nothing else (:5131-5136); the server gives the
   * buffs (SETSKILLSTATE) or says why not (DEFINEDTEXT `TID_GAME_NPCBUFF_*`).
   */
  private chooseNpcEntry(id: number, entry: number): void {
    const npc = this.world?.movers.get(id);
    if (npc === undefined || npc.kind !== 'npc') return;
    const data = this.data!.npcs.get(npc.added.npc!.characterKey.toLowerCase());
    if (entry === MMI.DIALOG) {
      // custom (2026-12-08): Quick Sell, open anywhere, closes for an NPC's dialogue (an NPC shop still refuses it)
      if (this.shopWindow?.isQuick === true && performance.now() - this.lastDropAt >= DROP_GUARD_MS) this.shopWindow.frame.close();
      // refused within 3 s of a drop, or with a shop open (:5164-5171)
      if (performance.now() - this.lastDropAt < DROP_GUARD_MS || this.shopWindow?.frame.isOpen === true) return;
      this.inventoryWindow?.frame.close(); // OnInitialUpdate destroys the inventory (WndDialog.cpp:280-285)
      this.dialog!.open(id, data, this.hud!.element.clientWidth);
      this.session.sendNpcDialogOpen(id);
      this.sounds?.npcDialog(npc.added.npc!.characterKey);
    } else if (entry === MMI.TRADE && opensShop(data) && this.canTalk(id)) {
      // 2026-11-15: not with a beauty window open (WndWorld.cpp:5290-5304)
      if (this.beautyShop?.face.isOpen === true) { this.say('TID_GAME_FACESHOPUSING'); return; }
      if (this.beautyShop?.hair.isOpen === true) { this.say('TID_GAME_BEAUTYSHOPUSING'); return; }
      // 2026-11-10: not with the Summon Angel window open (WndWorld.cpp:5305-5312)
      if (this.summonAngel?.isOpen === true) { this.say('TID_GAME_SUMMONANGELUSING'); return; }
      // 2026-11-10: not with a personal shop window open (CWndShop::OnInitialUpdate, WndShop.cpp:774)
      if (this.personalShop?.isOpen === true) return;
      // 2026-11-10 (bank-mail): nor with the bank open (WndWorld.cpp:5253-5259)
      if (this.bankHud?.isOpen === true) { this.say('TID_GAME_BANKTRADESELF'); return; }
      // 2026-11-15: nor with the Guild Safebox (:5278-5283)
      if (this.guildBankHud?.isOpen === true) { this.say('TID_GAME_BANKSTILLUSING'); return; }
      this.dialog?.close();
      this.shopWindow!.open(id, npc.name, data);
    } else if (entry === MMI.BANKING) {
      // 2026-11-15: not with the Guild Safebox open (:5496-5501)
      if (this.guildBankHud?.isOpen === true) { this.say('TID_GAME_BANKSTILLUSING'); return; }
      // 2026-11-15: nor a beauty window (:5504-5519)
      if (this.beautyShop?.isOpen === true) { this.say('TID_GAME_BEAUTYSHOPUSING'); return; }
      this.bankHud?.request(); // 2026-11-10 (bank-mail): Deposit (:5451-5536)
    } else if (entry === MMI.GUILDHOUSE_SALE) {
      this.guildHouseHud?.buy(); // 2026-11-15: Purchase Guild House, no box (:6129-6133)
    } else if (entry === MMI.GUILDHOUSE_CHARGE) {
      this.guildHouseHud?.openUpkeep(); // Pay Maintenance Fee (:6091-6115)
    } else if (entry === MMI.GUILDHOUSE_ENTER) {
      this.guildHouseHud?.enter(); // Enter your Guild House (:6117-6121)
    } else if (entry === MMI.GUILDHOUSE_OUT) {
      this.guildHouseHud?.goOut(); // Exit Your Guild House (:6122-6126)
    } else if (entry === MMI.VISIT_MYROOM) {
      this.housingHud?.visitOwnRoom(); // 2026-11-15: Enter House (:5231-5234)
    } else if (entry === MMI.VISIT_FRIEND) {
      this.housingHud?.openRoomList(); // Enter Friend's House (:5221-5225)
    } else if (entry === MMI.RETURNTO_WORLD) {
      this.housingHud?.openQuitRoom(); // Exit House (:5226-5230)
    } else if (entry === MMI.GUILDBANKING) {
      this.guildBankHud?.request(); // 2026-11-15: Guild Warehouse (:5543-5612)
    } else if (entry === MMI.POST) {
      // 2026-11-15: not with the Guild Safebox open (:4556-4561)
      if (this.guildBankHud?.isOpen === true) { this.say('TID_GAME_BANKSTILLUSING'); return; }
      // 2026-11-15: nor a beauty window (:4584-4598)
      if (this.beautyShop?.face.isOpen === true) { this.say('TID_GAME_FACESHOPUSING'); return; }
      if (this.beautyShop?.hair.isOpen === true) { this.say('TID_GAME_BEAUTYSHOPUSING'); return; }
      this.postHud?.open(); // 2026-11-10 (bank-mail): the Post Box's Mailbox (:4525-4612)
    } else if (entry === MMI.TELEPORTER && data !== undefined) {
      this.dialog?.close();
      this.teleporter!.open(id, data);
    } else if (entry === MMI.ARENA_ENTER) {
      this.session.sendArenaEnter(); // 2026-11-10: SendHdr( PACKETTYPE_ARENA_ENTER ) (:5928-5930); the server REPLACEs
    } else if (entry === MMI.ARENA_EXIT) {
      this.session.sendArenaExit(); // SendHdr( PACKETTYPE_ARENA_EXIT ) (:5931-5933)
    } else if (GUILD_COMBAT_ENTRIES.has(entry)) {
      this.guildCombatHud?.openEntry(entry); // 2026-11-15: Frankie's and Donaris's windows (WndWorld.cpp:3941-4159)
    } else if (LORD_ENTRIES.has(entry)) {
      this.lordHud?.openEntry(entry); // 2026-11-11: the Lord Manager's windows (WndWorld.cpp:5182-5212)
    } else if (entry === MMI.HEAVEN_TOWER) {
      this.heavenTower?.open(); // 2026-11-10: the Forsaken Tower's window (:5115-5129)
    } else if (entry === MMI.NPC_BUFF) {
      this.session.sendNpcBuff(npc.added.npc!.characterKey);
    } else if (entry === MMI.PIERCING) {
      // 2026-11-05: the Upgrade Specialist (:5681-5733): Piercing, nothing while a shop is open; 2026-11-15 or a beauty
      // window (:5703-5714)
      if (this.shopWindow?.frame.isOpen !== true && this.beautyShop?.isOpen !== true) this.upgradeNpc?.piercing.open();
    } else if (entry === MMI.SMELT_SAFETY_GENERAL || entry === MMI.SMELT_SAFETY_ACCESSORY || entry === MMI.SMELT_SAFETY_PIERCING ||
      entry === MMI.SMELT_SAFETY_ELEMENT) {
      // :5989-6050: the safe upgrade in its mode, any open one deleted first; 2026-11-11 refused in a trade or one's own shop
      // (TID_GAME_SMELT_SAFETY_ERROR16), and Safe Element (MMI 167, :6035-6050)
      if (this.tradeHud?.windowOpen === true || this.personalShop?.blocksActions === true) {
        this.say('TID_GAME_SMELT_SAFETY_ERROR16');
        return;
      }
      const mode = entry === MMI.SMELT_SAFETY_GENERAL ? 'normal' : entry === MMI.SMELT_SAFETY_ACCESSORY ? 'accessory'
        : entry === MMI.SMELT_SAFETY_PIERCING ? 'piercing' : 'element';
      this.upgradeNpc?.safety.open(mode);
    } else if (entry === MMI.HIDE_SEEK_FOUND) {
      // custom (owner 2026-12-07): Hide and Seek's "Found You!"; the World checks the round, the distance and the account
      this.session.sendHideSeekFound(id);
    } else if (entry === MMI.XMAS_EXCHANGE) {
      this.xmas?.request(id); // custom (owner 2026-12-12/13): the Christmas exchange; the World's answer opens it
    } else if (entry === MMI.CRAFT_CARD) {
      // custom (owner 2026-11-19): Bozman's Craft Card; as Piercing, nothing while a shop or a beauty window is open
      if (this.shopWindow?.frame.isOpen !== true && this.beautyShop?.isOpen !== true) this.itemNpc?.craftCard.openAt(id);
    } else if (entry === MMI.CRAFT_ACCESSORY) {
      // custom (owner 2026-12-23): Bozman's Craft Accessory, as his Craft Card
      if (this.shopWindow?.frame.isOpen !== true && this.beautyShop?.isOpen !== true) this.itemNpc?.craftAccessory.openAt(id);
    } else if (entry === MMI.EXARMOR) {
      this.upgradeNpc?.safety.open('extreme'); // custom (owner 2026-12-20): Create Extreme Armor
    } else if (entry === MMI.EXPROTECT) {
      this.itemNpc?.exProtect.open(); // custom (owner 2026-12-23): Create EX Protection Scroll
    } else if (entry === MMI.SMELT_MIXJEWEL) {
      this.itemNpc?.jewels.mix.open(); // 2026-11-11: Create Shining Oricalkum (:4942-4957)
    } else if (entry === MMI.SMELT_CHANGEGWEAPON || entry === MMI.SMELT_CHANGEUWEAPON) {
      // 2026-11-11: Create Unique / Ultimate Weapon (:4986-5027)
      this.itemNpc?.jewels.change.openAs(entry === MMI.SMELT_CHANGEGWEAPON ? 'unique' : 'ultimate');
    } else if (entry === MMI.SMELT_REMOVE_JEWEL) {
      this.itemNpc?.jewels.removeJewel.open(); // 2026-11-11: Remove Jewel (:5081-5096)
    } else if (entry === MMI.LEGEND_SKILLUP) {
      this.itemNpc?.heroSkillUp.open(); // 2026-11-30: the Hero skill's level-up (MMI_LEGEND_SKILLUP, CWndHeroSkillUp)
    } else if (entry === MMI.ATTRIBUTE) {
      this.itemNpc?.removeAttribute.open(); // 2026-11-11: Remove Element upgrading (:5045-5060)
    } else if (entry === MMI.LVREQDOWN_CANCEL) {
      this.itemNpc?.removeLevelDown.open(); // 2026-12-14: Remove Level Reduction (:4381-4400)
    } else if (entry === MMI.BLESSING_CANCEL) {
      this.itemNpc?.removeBlessing.open(); // 2026-12-14: Remove Premium Item Blessing (:4413-4432)
    } else if (entry === MMI.SMELT_REMOVE_PIERCING) {
      this.itemNpc?.removePiercing.open(); // 2026-11-11: Remove a Pierced Card (:5061-5080)
    } else if (entry === MMI.REPAIR) {
      this.itemNpc?.repair.open(); // 2026-11-11: the Repair window (:5388-5450)
    } else if (entry === MMI.SMELT_JEWEL) {
      this.jewels?.setting.open(); // 2026-11-10: Jewel Setting (:4958-4971)
    } else if (entry === MMI.SMELT_EXTRACTION) {
      this.jewels?.extraction.open(); // 2026-11-10: Create Jewels (:4972-4985)
    } else if (entry === MMI.SUMMON_ANGEL) {
      this.openSummonAngel(); // 2026-11-10: the Priest of Confession's Summon Angel (:4783-4872)
    } else if (entry === MMI.BEAUTYSHOP || entry === MMI.BEAUTYSHOP_SKIN) {
      this.openBeautyShop(entry === MMI.BEAUTYSHOP ? 'hair' : 'face'); // 2026-11-15: the beauty shop (:4619-4786)
    } else if (entry === MMI.PET_STATUS || entry === MMI.PET_RELEASE) {
      this.choosePetEntry(entry);
    } else if (entry === MMI.BUFFPET_STATUS || entry === MMI.BUFFPET_RELEASE) {
      this.buffPet?.choose(entry); // 2026-11-09 (pets review): MaFl_BuffPet's menu (:5899-5925)
    } else if (entry === MMI.PET_FOODMILL) {
      this.petCare?.tamerMill(); // 2026-11-09 (pets R3): the Pet Tamer's food mill (:5863-5876)
    } else if (entry === MMI.RENAME_CANCEL) {
      this.session.sendClearPetName(); // 2026-11-09 (pets R3): the Pet Tamer's rename cancel (:5237-5240)
    } else if (entry === MMI.PET_EGG01) {
      this.petTamer?.openEggs(); // 2026-11-09 (pets R4): the egg exchange (:5098-5113)
    } else if (entry === MMI.PET_AWAK_CANCEL) {
      this.petTamer?.openAwakCancel(); // the pick-up pet's awakening cancel (:5231-5235)
    } else if (entry === MMI.PET_RES) {
      this.petTamer?.openTrade(); // the pet trade for a revival scroll piece (:4423-4438, __JEFF_11)
    }
  }

  /**
   * 2026-11-09 (pets R1, R2): the own raised pet's menu (`MaFl_Pet`; `CWndWorld::OnCommand`, `WndWorld.cpp:5877-5898`):
   * `MMI_PET_STATUS` toggles its status window, `MMI_PET_RELEASE` sends PET_RELEASE and closes the window (PetWindows).
   */
  private choosePetEntry(entry: number): void {
    this.petWindows?.choose(entry);
  }

  /**
   * 2026-11-09 (pets R2): the pet window's portrait model (`CWndPetStatus::Process`, `WndPetSys.cpp:998-1023`): the own pet
   * mover's model with its texture set, loaded for the portrait alone, and its stand motion (the egg's idle, which
   * mdlDyna.inc lists as its MTI_STAND). Null when it cannot be had, said once.
   */
  private async petPortraitModel(
    mover: Mover,
  ): Promise<{ model: AssembledCharacter; motion: LoopedMotion | null; reborn: RebornLook | null } | null> {
    const services = this.services, data = this.data;
    if (services === undefined || data === undefined) return null;
    const look = lookOf(mover, data, []);
    if (look === null) return null;
    const report = (message: string): void => this.reportOnce(`pet portrait: ${message}`, new Error(message));
    try {
      const model = await loadMoverModel(services)(look, report);
      const key = look.motion(Mti.STAND);
      let motion: LoopedMotion | null = null;
      try {
        motion = key === null ? null : await loadMotion(services, key);
      } catch (error) {
        report(messageOf(error)); // the model still stands, in its first pose
      }
      if (this.over) {
        model.release();
        return null;
      }
      return { model, motion, reborn: this.world?.rebornLookOf(mover) ?? null };
    } catch (error) {
      if (!this.over) report(messageOf(error));
      return null;
    }
  }

  /**
   * 2026-11-11: an item's model alone (`LoadModel( OT_ITEM, dwItemId )`), as a hand holds it (`loadHeldItems`), for Jewel
   * Setting's turning weapon. Null when it cannot be had, said once.
   */
  private async weaponModel(itemId: number): Promise<{ item: Object3D; release(): void } | null> {
    const services = this.services, data = this.data;
    if (services === undefined || data === undefined) return null;
    const report = (message: string): void => this.reportOnce(`jewel weapon: ${message}`, new Error(message));
    const look = { held: { right: itemId, left: null } } as unknown as MoverLook;
    const [first, ...rest] = await loadHeldItems(services, data)(look, report);
    for (const extra of rest) extra.release();
    if (first === undefined) return null;
    if (this.over) {
      first.release();
      return null;
    }
    return { item: first.item, release: first.release };
  }

  /** 2026-11-11: an item NPC window's packet (world/upgrade.ts in the protocol; the ResistItem line as chat). */
  private sendItemNpc(packet: NpcWindowPacket): void {
    if (packet.type === 'chat') this.session.sendChat('nearby', packet.text, '');
    else this.session.sendItemNpc(packet);
  }

  /** A RUNSCRIPTFUNC for the player (`CDPClient::OnRunScriptFunc`, DPClient.cpp:14265-14476). */
  private npcScript(action: NpcAction): void {
    switch (action.kind) {
      case 'initStat':
        this.own?.initStat(action.stat, action.remainGP);
        return;
      case 'queryName':
        // 2026-11-10 (guild): FUNCTYPE_QUERYSETGUILDNAME opens the guild's name window with 0x7f (DPClient.cpp:14469-14479)
        if (action.of === 'guild') { this.guildHud?.openRename(0x7f); return; }
        this.reportOnce('npc: the rename window is not in the browser', new Error('QUERYSETPLAYERNAME'));
        return;
      case 'navigator':
      case 'removeNavigator':
        return; // never sent by V15
      default:
        this.dialog?.receive(action);
    }
  }

  /** MAX_LEN_MOVER_MENU is a squared distance of 1024 in the native server's script handler. */
  private canTalk(id: number): boolean {
    const npc = this.world?.movers.get(id), own = this.world?.self();
    if (!npc || npc.kind !== 'npc' || !own || own.act.isDie() || npc.act.isDie()) return false;
    return npc.act.body.pos.reduce((sum, value, axis) => sum + (value - own.act.body.pos[axis]!) ** 2, 0) <= 1024;
  }

  /** Release held controls when hidden; the simulation clock keeps toggled combat running. */
  private readonly onVisibility = (): void => {
    if (this.element.ownerDocument.visibilityState !== 'hidden') return;
    this.unfocused();
  };

  private readonly onBlur = (): void => this.unfocused();

  /** 2026-12-07 (mobile-fixes-1207): the page hidden or seen again, for the drop box's word (`hiddenSpell`). */
  private readonly onHiddenChange = (): void => {
    this.hiddenSpell?.change(this.element.ownerDocument.visibilityState === 'hidden');
  };

  /**
   * 2026-11-18 (the owner's request): the page lost the focus (alt-tab, another window) or is hidden (another tab). The auto-run,
   * a walk to a clicked point and a flight go on (`goesOnUnfocused`, as Neuz keeps `m_bAutoRun` and the destination while it
   * is not the active window, `WndWorldControlPlayer.cpp:142-150`): only what is held lets go, since its let-go may never
   * come, and the rules' next step stops a turn the keys were making. Anything else stops at once (`stopOwnMover`), so the
   * server's copy of a walk with W held does not run on. 2026-12-28: and so does the phone's run lock: a phone freezes a page
   * put away, and the server's copy would run on alone.
   */
  private unfocused(): void {
    // 2026-11-28: a Climb or Dive held as the page loses the focus lets go (its pointer's let-go may never come); the
    // held thrust they asked for stops on the next step, which still sends its let-go (`flightThrustWas` is kept)
    this.flightClimb = false;
    this.flightDive = false;
    const own = this.world?.self();
    const goesOn = own !== undefined && goesOnUnfocused({
      autoRun: this.autoRun?.on === true && this.joystick?.locked !== true, walkingToDest: !isEmptyDest(own), flying: own.act.isFlying(),
    });
    if (!goesOn) {
      this.stopOwnMover();
      return;
    }
    this.keyboard?.reset();
    this.walkKey?.reset();
    this.joystick?.reset();
    this.tap?.reset();
    this.cameraControls?.reset();
    this.jumpRequested = false;
  }

  private readonly onContextMenu = (event: Event): void => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('input,textarea,[contenteditable="true"]')) return;
    event.preventDefault();
  };

  /**
   * The keys as the world gets them, for the skill use's `m_SkillTimerStop`: any key going down
   * (`CWndWorld::OnKeyDown`, `WndWorld.cpp:7756`) and any let go (`OnKeyUp`, :7734).
   */
  /** 2026-11-10: a press, for the Messenger's auto-absent (`SetMessengerAutoState`). */
  private readonly onFriendInput = (): void => { this.friendHud?.input(); };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    this.friendHud?.input();
    if (this.chatWindow?.typing || this.dropBox !== undefined) return;
    if (event.key === 'Enter' && !event.repeat && !(event.target as HTMLElement | null)?.closest?.('input,textarea,select,[contenteditable="true"]')) {
      event.preventDefault();
      // the chat shown if it was closed (2026-11-10, the owner's), its line focused; custom (owner 2026-11-30): a folded
      // phone chat (a tablet's keyboard) comes back first (phoneBarFold.ts)
      this.barFold?.unfold();
      this.chatWindow?.open();
      return;
    }
    this.skillUse?.keyDown();
  };
  private readonly onKeyUp = (): void => this.skillUse?.keyUp();

  /**
   * A shortcut of the task bar used (`ObjectExecutor`, `WndManager.cpp:2520-2716`): an item, a chat line (2026-11-09:
   * `ParsingChat` with `m_bShortcutCommand`, :2702-2716), or a skill's.
   */
  private useShortcut(shortcut: Shortcut, skillUse: SkillUse): void {
    // 2026-11-10: no item or skill of a seller with an item up (ObjectExecutor, WndManager.cpp:2726, :2781)
    if (this.personalShop?.blocksActions === true && (shortcut.kind === ShortcutKind.ITEM || shortcut.kind === ShortcutKind.SKILL)) return;
    // 2026-12-07 (ui-fixes-1207): worn gear on the bar is put on or taken off as the bag's double-click does (ObjectExecutor's
    // DOUSEITEM with nPart, WndManager.cpp:2760-2770); ItemUse refused all gear (usableFromBag), so the slot did nothing
    if (shortcut.kind === ShortcutKind.ITEM && this.itemActions?.isGear(shortcut.id) === true) {
      // a piece a window holds is not used (IsUsableItem, WndManager.cpp:2730; the bag's double-click skips it too)
      if (!this.bagHeld(shortcut.id) && !this.tradeLimit()) this.itemActions.equip(shortcut.id);
    } else if (shortcut.kind === ShortcutKind.ITEM) this.itemUse!.use(shortcut.id);
    else if (shortcut.kind === ShortcutKind.CHAT) this.chatWindow?.runShortcut(shortcut.text);
    else if (shortcut.kind === ShortcutKind.LORDSKILL) this.lordHud?.useShortcut(shortcut.id); // 2026-11-11 (WndManager.cpp:2882-2920)
    // the action slot's button put on a slot (SHORTCUT_SKILLFUN): the action slot, as the button and C (WndManager.cpp:3151-3154)
    else if (shortcut.kind === ShortcutKind.SKILLFUN) skillUse.useActionSlot();
    // 2026-11-14: a motion or an emoticon (WndManager.cpp:2717-2723, :2922-3098)
    else if (shortcut.kind === ShortcutKind.MOTION) this.useMotion(shortcut.id);
    else if (shortcut.kind === ShortcutKind.EMOTICON) this.useEmoticon(shortcut.id);
    else skillUse.useShortcut(shortcut);
  }

  /** 2026-11-14: `ObjectExecutor( SHORTCUT_MOTION, id )` on the own character (motion/motionRules.ts). */
  private useMotion(id: number): void {
    const own = this.world?.self();
    if (own === undefined || own.act.isFlying()) return;
    useMotion(id, this.motionHost(own));
  }

  /** 2026-11-14: `ObjectExecutor( SHORTCUT_EMOTICON, index )`: "/" and its command run as a chat line. */
  private useEmoticon(index: number): void {
    useEmoticon(index, { runChat: (text) => this.chatWindow?.runShortcut(text) });
  }

  /** 2026-11-14: the own cheer points and the ms to the next one now (`m_nCheerPoint`, `m_dwTickCheer - GetTickCount()`). */
  private cheerView(): CheerView {
    return { points: this.cheer.points, restMs: Math.max(0, this.cheer.readyAt - performance.now()) };
  }

  /** 2026-11-14: the task bar's tooltip of a motion or an emoticon shortcut (`PutTooTip`): its lines in the tooltip's frame. */
  private shortcutTip(shortcut: Shortcut): HTMLElement | null {
    const text = (tid: string): string => this.data?.texts.get(tid)?.text ?? '';
    const lines = shortcut.kind === ShortcutKind.MOTION ? motionTip(shortcut.id, this.cheerView(), text, true)
      : shortcut.kind === ShortcutKind.EMOTICON ? emoticonTip(shortcut.id) : [];
    if (lines.length === 0 || this.hudArt === undefined) return null;
    return createTooltip(this.element.ownerDocument, this.hudArt, lines.map((line) => [{ text: line, color: 0x000000 }]));
  }

  /** 2026-11-14: what a motion asks of the screen, for the own mover `own` (`MotionHost`). */
  private motionHost(own: Mover): MotionHost {
    const session = this.session;
    const focusPlayer = (): { objectId: number; name: string } | null => {
      const id = this.focus?.targetId ?? null;
      const mover = id === null ? undefined : this.world?.movers.get(id);
      return mover?.kind === 'player' && !mover.isSelf ? { objectId: mover.objectId, name: mover.name } : null;
    };
    return {
      act: own.act,
      vendorOpen: () => this.personalShop?.blocksMotions === true,
      chatLater: (text) => {
        // m_szTimerChat: one line, 1 s after the last motion that set it (WndManager.cpp:2930-2933, :3445-3449)
        clearTimeout(this.motionChatTimer);
        this.motionChatTimer = setTimeout(() => {
          this.motionChatTimer = undefined;
          try { session.sendChat('nearby', text); } catch { /* a character the game's code page lacks */ }
        }, 1000);
      },
      runChat: (text) => this.chatWindow?.runShortcut(text),
      pickupAround: () => {
        // DoPickupItemAround: not while attacking or dead (MoverSkill.cpp:3496-3497)
        if ((own.act.state & ObjSta.ATK_ALL) !== 0 || own.act.isDie() || this.world === undefined) return;
        const id = nearestDrop(this.world.groundItems, own.act.body.pos);
        if (id !== null) this.itemActions?.pick(id, performance.now());
      },
      sendMotion: (message) => session.sendMotion(message),
      setAngle: (angle) => { own.act.body.angle = angle; },
      behave: () => {
        own.act.clearDest();
        session.sendBehavior(own.act.report(this.entry.clock.tick()));
      },
      escape: () => {
        // WI_WORLD_GUILDWAR 202 (Resource/defineWorld.h:57): TID_GAME_GUILDCOMBAT_NO_OUTWAR in a box (DPClient.cpp:15641-15645)
        if (this.worldId === 202) this.messageBox?.open(this.data?.texts.get('TID_GAME_GUILDCOMBAT_NO_OUTWAR')?.text ?? '', 'ok', () => {});
        else session.sendDoEscape();
      },
      focusPlayer,
      sendCheering: (objectId) => session.sendCheering(objectId),
      autoAttack: () => {
        // IsAttackAble( focus ): a wand casts at it, any other hand attacks it on (WndManager.cpp:3011-3036): the Attack
        // button's press and let-go, which do the same
        const loop = this.attackLoop;
        const id = this.focus?.targetId ?? null;
        const target = id === null ? undefined : this.world?.movers.get(id);
        if (loop === undefined || target === undefined || !loop.isAttackAble(target)) return false;
        const now = performance.now();
        loop.attackButtonDown(now);
        loop.attackButtonUp(now);
        return true;
      },
      confirmPropose: (name) => {
        const format = this.data?.texts.get('TID_GAME_PROPOSETO')?.text || 'Would you like to propose to %s?';
        this.messageBox?.open(formatText(format, [name]), 'okCancel', () => session.sendPropose(name));
      },
      say: (tid) => this.say(tid),
    };
  }

  /**
   * A resize or a turn of the device: the next frame keeps the open windows on the screen (`drawHud`). Turned upright, the
   * landscape cover is up over the world (`isUpright`, landscape.ts) and the game under it is inert: a finger held on the
   * joystick or on the world may never be seen to lift, so both let go now, and the player stops at the next step as at a
   * lifted finger. The keys stay: a PC's cover leaves them to the player, and the fight goes on (Review Focus 5).
   * 2026-11-24: a touch screen is never covered, it turns the game on its side (turn/turnedFrame.ts); as it turns or
   * unturns, a held finger's points turn with it, so the controls let go the same.
   */
  /** 2026-11-15: keeps the page and the world's layers unscrolled (hud/scrollPin.ts). */
  private scrollPin: ScrollPin | undefined;
  /** Whether the game was drawn turned at the last resize (turn/turnedFrame.ts). */
  private wasTurned = false;

  private readonly onResize = (): void => {
    this.resized = true;
    this.page?.overlay.setCompact(this.element.ownerDocument.defaultView?.matchMedia?.('(max-width: 1600px) and (pointer: coarse)').matches === true);
    const turned = isTurned(this.element.ownerDocument);
    const turnedNow = turned !== this.wasTurned;
    this.wasTurned = turned;
    if (turnedNow || isUpright(this.element.ownerDocument.defaultView ?? window)) {
      this.cameraControls?.reset();
      this.joystick?.reset();
      this.tap?.reset();
    }
  };

  /**
   * Release controls and stop the own player at once: key/finger releases may never arrive. This prevents stuck movement,
   * including if the browser later freezes the page. A walk to a tapped point and the auto-run end too; toggled combat
   * stays enabled and continues through the simulation clock. 2026-11-18: a lost focus or a hidden page comes here only for
   * a move of held keys or the stick (`unfocused`); an NPC's or a player's menu and a world change always do.
   */
  private stopOwnMover(): void {
    this.autoRun?.stop(); // 2026-11-11
    this.keyboard?.reset();
    this.walkKey?.reset();
    this.joystick?.reset();
    this.tap?.reset();
    this.cameraControls?.reset();
    this.jumpRequested = false;
    // 2026-11-30 (fly-follow): a flier's walk is only cleared (ShowMoverMenu's ClearDest, WndWorld.cpp:6534, the menu the
    // air follow starts from): the ground's stop sent a thrusting flier's STAND as a ground PLAYERMOVED
    const self = this.world?.self();
    if (self?.act.isFlying() === true) self.act.clearDest();
    else this.ownMover?.stop(self);
  }

  /** Says an error on the overlay, and in the console with its stack, once for each message. */
  /**
   * custom (owner 2026-12-02, "show the navigation inside dungeon"): inside a run the Navigator shows the run's own map
   * (dungeon/dungeonMap.ts), made once a Navigator, world and walls, from where the player stands (the arrival); outside
   * a run, the world's own pictures. Each frame, cheap when nothing changed.
   */
  private syncDungeonMap(pos: Readonly<Vec3>): void {
    const minimap = this.minimap;
    if (minimap === undefined || this.services === undefined || this.stage === undefined) return;
    const goal = activeGoal(this.dungeonGoal, this.worldId);
    const walls = goal?.walls ?? null;
    if (minimap === this.dungeonMapOwner && walls === this.dungeonMapWalls) return;
    const folder = goal === null ? undefined : this.data?.worlds.get(this.worldId);
    // in a change of world the World's id is the new one at once, the stage and the Navigator the old ones a while: the
    // run's map waits for its own world's
    if (folder !== undefined && minimap.folder !== folder) return;
    this.dungeonMapWalls = walls;
    const key = goal === null ? '' : `${this.worldId}:${goal.walls.map((wall) => wall.join(',')).join(';')}`;
    if (minimap === this.dungeonMapOwner && key === this.dungeonMapKey) return;
    this.dungeonMapOwner = minimap;
    this.dungeonMapKey = key;
    minimap.setDungeonMap(null);
    if (goal === null || folder === undefined) return;
    const store = this.services.store;
    void buildDungeonMap(this.stage.manifest, (x, y) => store.tile(folder, x, y), goal.walls, [pos[0], pos[2]],
      this.element.ownerDocument).then((map) => {
      if (map !== null && this.minimap === minimap && this.dungeonMapKey === key) minimap.setDungeonMap(map);
    }).catch((error: unknown) => this.reportOnce(`dungeon map: ${messageOf(error)}`, error));
  }

  /** custom (owner 2026-12-02): the mover ids the run's current goal still asks for; null outside a run. */
  private goalMonsters(): ReadonlySet<number> | null {
    const goal = activeGoal(this.dungeonGoal, this.worldId);
    if (goal === null) return null;
    if (goal !== this.goalMonstersOf) {
      this.goalMonstersOf = goal;
      this.goalMonsterIds = new Set(goal.lines.filter((line) => line.killed < line.total).map((line) => line.monster));
    }
    return this.goalMonsterIds;
  }

  private reportOnce(message: string, error: unknown): void {
    if (this.reported.has(message)) return;
    this.reported.add(message);
    console.error(message, error);
    this.page?.overlay.error(message);
  }

  private fail(error: unknown): void {
    if (this.over) return;
    const ending = endingOf(error);
    // an ending with its own text says all there is; anything else is a bug, logged for whoever looks into it
    if (ending === UNEXPECTED_PROBLEM) console.error('the world screen failed:', error);
    this.end(ending);
  }

  /** Dispose world-owned resources while leaving the cache session and page renderer available. */
  private disposeWorld(): void {
    // custom (owner 2026-12-25, Photo Mode): out at once, and its toolbar goes with the world's layers
    this.photo.exit(true);
    this.endPhotoWanted(new Error('the world is going away'));
    this.photoBar?.dispose();
    this.photoBar = undefined;
    // custom (owner 2026-11-20): the site session's keep-alive and the Redeem Code window end with the world
    if (this.siteKeepAlive !== undefined) clearInterval(this.siteKeepAlive);
    this.siteKeepAlive = undefined;
    this.redeemCodeWindow?.dispose();
    this.voteWindow?.dispose(); // custom (owner 2026-11-26): its checks and countdown stop with the world
    this.vipDrops?.dispose(); // custom (owner 2026-12-23): its asking stops, and the gift goes
    this.vipDrops = undefined;
    this.vipDropsIcon?.element.remove();
    this.vipDropsIcon = undefined;
    this.inviteWindow?.dispose(); // 2026-12-25 (Invite Friends)
    this.inviteWindow = undefined;
    // custom (owner 2026-12-01): the dungeon windows' timers stop with the world; `dungeonRun` stays for the next world
    this.dungeonHud?.dispose();
    this.clearBanner?.dispose(); // custom (owner 2026-12-17)
    this.clearBanner = undefined;
    this.bossStats?.dispose(); // custom (owner 2026-12-21)
    this.bossStats = undefined;
    this.bossGo?.dispose(); // custom (owner 2026-12-25)
    this.bossGo = undefined;
    this.dungeonHud = undefined;
    // custom (owner 2026-12-02): the Advance Assist window goes with the world (the next one makes it again); the Assist stays
    this.advanceAssistWindow?.dispose();
    this.advanceAssistWindow = undefined;
    this.assistCostConfirm?.dispose(); // custom (owner 2026-12-08): unanswered, it logs in nothing
    this.assistCostConfirm = undefined;
    // custom (owner 2026-11-28): the quiz's polls stop, its window goes (the next world makes them again and asks the
    // server where the player is: no timer restarts); its icon goes with the shortcuts
    this.quizWatch?.stop();
    this.quizWatch = undefined;
    this.quizWindow?.dispose();
    this.quizWindow = undefined;
    this.quizIcon?.element.remove();
    this.quizIcon = undefined;
    this.hideSeekIcon?.element.remove(); // custom (owner 2026-12-07); its state is kept (`hideSeekState`)
    this.hideSeekIcon = undefined;
    this.arenaWorldShown = false; // custom (owner 2026-12-17)
    // custom (owner 2026-11-15): Auto Play ends with its world; the screen may sleep again
    this.autoPlay?.dispose();
    if (this.pointerKind() !== 'touch') this.screenAwake?.release(); // a phone's stays on while the next world loads
    this.audio?.stopWorld(); // travel and leaving stop the world's sounds (Piece 6 design §3.3)
    this.fireworkSounds.stop(); // custom (owner 2026-12-30): the New Year's bangs that still ring
    this.optionWindow?.dispose();
    this.optionWindow = undefined;
    this.queryEquipWindow?.dispose(); // 2026-11-17 (view-equip-options)
    this.queryEquipWindow = undefined;
    this.stageGeneration++;
    this.portraitGeneration++;
    // custom (owner 2026-12-02): the animated face and body let their models go with the world
    this.facePortraitGeneration++;
    this.faceLive?.clear();
    this.bodyLive?.clear();
    this.liveLoad.face = { loading: false, asked: false };
    this.liveLoad.body = { loading: false, asked: false };
    // the next world's stage is drawn anew and starts its own ring (`onScreenAt` stays the first world's)
    this.stageDrawn = false;
    this.preloadStarted = false;
    this.windowsIn = false; // 2026-11-20
    this.stopOwnMover();
    this.itemActions?.cancel();
    this.element.classList.remove('world-modal', 'world-menu-open');
    this.element.removeEventListener('contextmenu', this.onContextMenu);
    clearTimeout(this.motionChatTimer); // 2026-11-14
    clearTimeout(this.loadTimer);
    this.page?.renderer.setAnimationLoop(null);
    this.simulationClock?.dispose();
    const doc = this.element.ownerDocument;
    doc.removeEventListener('visibilitychange', this.onVisibility);
    (doc.defaultView ?? window).removeEventListener('blur', this.onBlur);
    (doc.defaultView ?? window).removeEventListener('resize', this.onResize);
    this.scrollPin?.dispose();
    this.scrollPin = undefined;
    (doc.defaultView ?? window).removeEventListener('keydown', this.onEscape, true);
    (doc.defaultView ?? window).removeEventListener('pointerup', this.onWorldButtonUp); // 2026-11-14
    (doc.defaultView ?? window).removeEventListener('pointercancel', this.onWorldButtonUp);
    this.page?.renderer.domElement.removeEventListener('pointerdown', this.onWorldButtonDown);
    (doc.defaultView ?? window).removeEventListener('keydown', this.onKeyDown);
    (doc.defaultView ?? window).removeEventListener('keyup', this.onKeyUp);
    this.taskBar?.dispose();
    this.attackButton?.dispose();
    this.jumpButton?.dispose();
    this.gaitButton?.dispose();
    this.actionSlotButton?.dispose();
    this.cameraControls?.dispose();
    // 2026-11-15 (housing): the placing, its input and the papers go with the world
    this.placementControls?.dispose();
    this.placementControls = undefined;
    this.placement?.dispose();
    this.placement = undefined;
    this.papering?.dispose();
    this.papering = undefined;
    this.paperingState = { wall: null, floor: null };
    this.housingAway = false;
    this.keyboard?.dispose();
    this.walkKey?.dispose();
    this.autoRun?.dispose();
    this.joystick?.dispose();
    this.tap?.dispose();
    this.page?.renderer.domElement.removeEventListener('pointermove', this.onWorldHover);
    this.page?.renderer.domElement.removeEventListener('pointerleave', this.onWorldLeave);
    this.element.removeEventListener('pointermove', this.onMousePoint);
    this.hoverAt = null;
    this.mouseAt = null;
    this.mark?.dispose();
    this.views?.dispose();
    this.weeklyFeed.stop();
    this.badgeFeed.stop(); // custom (owner 2026-12-21)
    this.tags?.dispose();
    this.indicators?.dispose();
    this.pendingAttackEmotes.clear();
    this.speechBubbles?.dispose();
    this.dungeonBarriers?.dispose(); // custom (owner 2026-12-02): `dungeonGoal` stays for the next world
    this.dungeonBarriers = undefined;
    this.weaponSmoke?.dispose();
    this.weaponSmoke = undefined;
    this.elementGlows?.dispose();
    this.elementGlows = undefined;
    this.elementWeapons = [];
    this.effectRenderer?.dispose();
    this.effectTextures?.dispose();
    // 2026-12-02 (asset-cache): the effect models stay for the next world (the renderer never disposes their geometry,
    // EffectRenderer.ts); teardown lets them go
    this.particleLayer?.dispose(); // pets R1
    this.petWindows?.dispose(); // pets R2
    this.petWindows = undefined;
    this.petCare?.dispose(); // pets R3
    this.petCare = undefined;
    this.petTamer?.dispose(); // pets R4
    this.petTamer = undefined;
    this.buffPet?.dispose(); // pets B1
    this.buffPet = undefined;
    this.particleLayer = undefined;
    this.petParticles.clear();
    this.missiles?.dispose(); // the world they flew in is gone: nothing is reported
    this.missiles = undefined;
    this.missileWorld = undefined;
    if (this.world !== undefined) this.world.missiles = null;
    this.chargeGauge?.dispose();
    this.chargeGauge = undefined;
    this.partyBars?.dispose();
    this.partyBars = undefined;
    // Piece 7 M3: the cast's gauge and the Scroll of Return's windows go with the world; its ready effect went with the effects
    this.castGauge?.dispose();
    // Piece 7 M5: the flight's pieces, and what they held
    this.turboGauge?.dispose();
    this.turboGauge = undefined;
    this.flightButtons?.dispose();
    this.flightButtons = undefined;
    this.stopSecondFingerTaps?.();
    this.stopSecondFingerTaps = undefined;
    this.fullscreenButton?.dispose();
    this.fullscreenButton = undefined;
    this.photoButton?.dispose(); // custom (owner 2026-12-25, Photo Mode)
    this.photoButton = undefined;
    this.mobileTools?.dispose();
    this.mobileTools = undefined;
    this.endPhoneFlight();
    this.flightTurbo = false;
    this.flightAttack = false;
    this.flightMouse = { dx: 0, dy: 0 };
    this.flyingSeen = null;
    this.tookOff = false;
    this.wasFlying = false;
    this.upgrade?.reset(); // 2026-11-05: a world change ends the upgrade cursor and its wait
    this.upgrade = undefined;
    this.itemWindows?.dispose();
    this.itemWindows = undefined;
    this.confirmBoxes?.dispose();
    this.confirmBoxes = undefined;
    this.upgradeNpc?.piercing.close();
    this.upgradeNpc?.safety.close();
    this.upgradeNpc = undefined;
    this.awaken?.close();
    this.awaken = undefined;
    this.transfers?.close();
    this.transfers = undefined;
    this.combine?.close();
    this.combine = undefined;
    this.awakenInfo?.dispose();
    this.awakenInfo = undefined;
    this.jewels?.close();
    this.jewels = undefined;
    this.itemNpc?.close();
    this.itemNpc = undefined;
    this.xmas?.close(); // custom (owner 2026-12-12/13)
    this.xmas = undefined;
    this.badgeWindow?.close(); // custom (owner 2026-12-21)
    this.badgeWindow = undefined;
    this.gmPanel?.dispose(); // custom (owner 2026-12-23)
    this.gmPanel = undefined;
    this.cases?.close(); // custom (owner 2026-12-19)
    this.cases = undefined;
    this.craftTries?.close();
    this.craftTries = undefined;
    // 2026-11-10: Summon Angel
    this.summonAngel?.close();
    this.summonAngel = undefined;
    this.beautyShop?.close(); // 2026-11-15
    this.beautyShop = undefined;
    this.angelLayer?.dispose();
    this.angelLayer = undefined;
    this.angelGauges?.dispose();
    this.angelGauges = undefined;
    this.angelFollowers.clear();
    this.wingEffects.clear();
    this.auras.clear(); // 2026-11-09 (pets B1)
    this.bagDieFlag = false;
    this.bagReserved.clear();
    this.upgradeEffectOn = false;
    this.messageBox?.dispose();
    this.pictureLostBox?.dispose(); // 2026-12-09 (white-screen)
    this.pictureLostBox = undefined;
    this.pictureWatch = undefined;
    this.selectVillage?.dispose();
    this.buffStatus?.dispose();
    this.buffStatus = undefined;
    this.targetBuffs?.dispose();
    this.targetBuffs = undefined;
    for (const layer of this.spriteLayers.splice(0)) layer.dispose();
    this.logOutBox?.dispose();
    this.characterWindow?.dispose();
    this.skillWindow?.dispose();
    this.reviveWindow?.dispose();
    this.resurrectionConfirm?.dispose(); // 2026-12-02 (resurrection-confirm): a world change takes the box, unanswered
    this.inventoryWindow?.dispose();
    if (this.over) { this.chatWindow?.dispose(); this.chatWindow = undefined; }
    else this.chatWindow?.close();
    this.moverMenu?.dispose(); this.dialog?.dispose(); this.shopWindow?.dispose();
    // 2026-11-10: the personal shop's windows and balloons go with the world (the server shuts a shop on a world change)
    if (this.personalShop !== undefined) {
      this.personalShop.reset();
      for (const element of this.personalShop.elements) element.remove();
      this.personalShop = undefined;
    }
    // custom (owner 2026-12-16, vendor-stall): this map's figures go; the next map's are sent after it is entered
    this.stallLayer?.dispose();
    this.stallLayer = undefined;
    if (this.stallShop !== undefined) {
      this.stallShop.reset();
      for (const element of this.stallShop.elements) element.remove();
      this.stallShop = undefined;
    }
    this.stallBook.clear();
    this.partyHud?.dispose();
    this.friendHud?.dispose();
    this.friendHud = undefined;
    // 2026-11-10: the guild's windows go with the world; the guild book stays (the screen's)
    this.guildHud?.dispose();
    this.guildHud = undefined;
    this.guildCombatHud?.dispose();
    this.guildCombatHud = undefined;
    this.arenaHud?.dispose();
    this.arenaHud = undefined;
    this.tradeHud?.reset();
    this.tradeHud = undefined;
    this.showTradeTooltip(null, null);
    // 2026-11-10 (bank-mail)
    this.bankHud?.reset();
    this.bankHud = undefined;
    this.guildBankHud?.reset();
    this.housingHud?.reset(); // 2026-11-15 (housing)
    this.housingHud = undefined;
    this.guildHouseHud?.reset(); // 2026-11-15 (guild house)
    this.guildHouseHud = undefined;
    this.guildBankHud = undefined;
    this.pocketHud?.reset(); // 2026-11-17 (extra bag)
    this.pocketHud = undefined;
    this.pocketClosers = [];
    this.showPocketText(null, null, null);
    this.postHud?.reset();
    this.postHud = undefined;
    this.mailNotice?.element.remove();
    this.mailNotice = undefined;
    this.showBankTooltip(null, null, null);
    this.element.removeEventListener('pointerdown', this.onFriendInput, true);
    this.groundItems?.dispose();
    this.dropModels = undefined; // the ground items' own, disposed with them
    this.ctrlModels?.dispose(); // 2026-11-15 (housing)
    this.ctrlModels = undefined;
    this.ctrlCollision?.dispose(); // 2026-11-15 (post-merge)
    this.ctrlCollision = undefined;
    this.nearbyItems?.dispose();
    this.minimap?.dispose();
    if (this.worldMap !== undefined) this.worldMapMonsters = this.worldMap.monsterInfo;
    this.worldMap?.dispose();
    this.questWindow?.dispose();
    this.questTracker?.dispose();
    this.teleporter?.dispose();
    this.heavenTower?.dispose();
    this.heavenTower = undefined;
    this.lordHud?.dispose();
    this.lordHud = undefined;
    this.hud?.dispose();
    this.pointerDrag?.dispose(); // 2026-12-03
    this.pointerDrag = undefined;
    this.sheetPictures = [];
    this.stage?.dispose();
    this.backCamera = new BackCamera();
    this.cameraPlaced = false;
    this.jumpRequested = false;
    this.paused = false;
    this.askedSteps = 0;
    for (const { reject } of this.stepsDrawn.splice(0)) reject(new Error('the world changed'));
    // 2026-11-24: the own numbers wait for the next world's `enter`, which keeps the server's numbers from them
    if (this.own !== undefined) this.ownLeft = this.own;
    for (const key of ['world', 'own', 'stage', 'views', 'tags', 'indicators', 'speechBubbles', 'keyboard', 'walkKey', 'autoRun', 'joystick', 'tap',
      'focus', 'attackLoop', 'skillUse', 'mark', 'effects', 'effectRenderer', 'effectTextures', 'numbers', 'marks',
      'hud', 'hudArt', 'taskBar', 'attackButton', 'cameraControls', 'jumpButton', 'gaitButton', 'actionSlotButton', 'logOutBox', 'reviveWindow',
      'resurrectionConfirm', 'characterWindow', 'skillWindow', 'inventoryWindow', 'moverMenu', 'dialog', 'shopWindow', 'itemUse',
      'itemActions', 'groundItems', 'nearbyItems', 'ownMover', 'simulationClock', 'loadClock', 'minimap', 'teleporter', 'worldMap',
      'questWindow', 'questTracker', 'itemCast', 'castGauge', 'messageBox', 'selectVillage', 'returnScroll', 'partyHud'] as const) this[key] = undefined;
  }

  /** Closes the connections and everything on screen, once, then tells the lobby. */
  private end(message: string | undefined): void {
    if (this.over) return;
    this.over = true;
    // custom (owner 2026-12-02): the main leaves the game: the Assist unpairs and logs out (before the main's session closes)
    this.advanceAssist?.detach();
    this.advanceAssist = undefined;
    this.recoveryOff?.(); // 2026-12-07 (render-fixes)
    this.recoveryOff = undefined;
    this.teardown(message);
    this.onEnd(message);
  }

  /** Everything the screen holds, closed and taken off the page. */
  private teardown(message: string | undefined): void {
    setTooltipWorld({}); // 2026-11-15
    this.phoneCard?.hide(); // 2026-12-02: its press listener off the page
    this.autoPlay?.dispose(); // custom (owner 2026-11-15): log out, a failure: the screen may sleep again
    this.screenAwake?.release();
    this.backgroundAwake?.dispose(); // custom (owner 2026-12-03, two-accounts-sync)
    this.backgroundAwake = null;
    this.element.ownerDocument.removeEventListener('visibilitychange', this.onHiddenChange); // 2026-12-07
    this.hiddenSpell = null;
    this.session.leave();
    this.releaseBrowserGestures();
    this.stopWatchingWindows();
    this.stopAsking();
    this.disposeWorld();
    this.arena6v6?.dispose(); // custom (owner 2026-12-17): made once with the screen
    this.arena6v6 = undefined;
    this.arenaPrefetch?.abort();
    this.effectModels?.dispose(); // 2026-12-02 (asset-cache): kept across worlds, let go of with the screen
    this.effectModels = undefined;
    this.loading?.dispose(); // 2026-11-20
    this.page?.holder.remove();
    this.element.remove();
    this.unregister();
    for (const { reject } of this.stepsDrawn.splice(0)) reject(new Error('the world screen ended'));
    this.rejectShown(new Error(message ?? 'the player left the world'));
  }

  /**
   * The session dropped on its own after the world was shown, or in the world a reconnect enters (Piece 6 M3, the plan's
   * rulings 1-2, and the final review): the rules, the sounds and every late event stop here, the controls let go, the
   * windows close, and the last picture (or the loading text) stays behind the drop box. The lobby gets the kept login (`onDrop`), and the screen drops the hash from its entry, which the session and
   * its JOIN shared. `close` takes the frozen world away for good, without `onEnd`: the lobby goes on from there.
   */
  private drop(message: string, channelId?: number): void {
    if (this.over) return;
    this.over = true;
    const entry = this.entry;
    // custom (owner 2026-12-17): Arena 6v6's channel move (`arenaMove`) logs in again on the given channel
    const kept: KeptLogin = {
      account: entry.account, passwordHash: entry.passwordHash, serverId: entry.serverId, channelId: channelId ?? entry.channelId,
      playerId: entry.character.playerId,
    };
    entry.passwordHash = '';
    // custom (owner 2026-12-02): the Assist leaves too and waits for the main's reconnect (its next screen attaches it)
    this.advanceAssist?.suspend();
    this.advanceAssist = undefined;
    this.session.leave();
    this.releaseControls();
    this.moverMenu?.close();
    for (const window of [this.shopWindow, this.dialog, this.teleporter, this.inventoryWindow, this.characterWindow,
      this.skillWindow, this.optionWindow, this.queryEquipWindow, this.messageBox, this.selectVillage]) window?.frame.close();
    this.heavenTower?.close();
    this.lordHud?.close();
    this.guildCombatHud?.close();
    this.worldMap?.close();
    this.audio?.stopWorld();
    this.fireworkSounds.stop(); // custom (owner 2026-12-30)
    this.arena6v6?.voice.stop(); // custom (owner 2026-12-25): the open mic is let go with the connection, not left on behind the box
    this.arena6v6?.sessionEnded(); // custom (owner 2026-12-26): the lobby, the lobby list and an open invitation go with it
    this.stopAsking(); // nothing is left to lose by closing the page
    this.loading?.stop(); // 2026-11-20: the loading screen stays as it is, under the box
    const doc = this.element.ownerDocument;
    // a drop while a new world loads has no HUD: the box takes its pictures from the store
    const art: UiArt = this.hudArt ?? { url: (key) => this.services?.store.url(key) ?? '', sheets: null };
    // the next world's HUD is built before its tiles and models are in, and stays off the page until then: the box goes
    // on the screen itself then, over the loading text, whose Leave would do nothing now
    const layer = this.hud?.element.parentElement === this.element ? this.hud.element : this.element;
    this.leaveButton.hidden = true;
    const box = new DropBox(art, doc);
    layer.append(box.element);
    this.dropBox = box;
    // 2026-12-07 (mobile-fixes-1207): a plain loss after a long time in the background says where it likely came from
    const shown = message === LOST_TEXT && this.hiddenSpell?.explainsDrop() === true ? `${message} ${BACKGROUND_DROP_TEXT}` : message;
    const dropped: DroppedWorld = {
      message: shown,
      retry: channelId !== undefined ? 'now' : retryModeFor(message, this.session.closeCode),
      channelMove: channelId !== undefined,
      kept,
      box: (state) => {
        box.show(state, layer.clientWidth);
        // the screen may sleep once there is nothing left to reconnect with
        if (!state.canReconnect) this.screenAwake?.release();
      },
      onReconnect: () => {},
      onBack: () => {},
      close: () => {
        box.dispose();
        this.dropBox = undefined;
        this.teardown(message);
      },
    };
    box.onReconnect = () => dropped.onReconnect();
    box.onBack = () => dropped.onBack();
    this.onDrop!(dropped);
  }
}
