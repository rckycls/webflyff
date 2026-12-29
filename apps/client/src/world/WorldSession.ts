import {
  ArReader, CloseCode, MessageType, NULL_ID, PacketType, ProtocolError, WORLD_READERS, decodeLoginMessage, decodeWorldPacket,
  encodeAddAppletTaskBar, encodeAddItemTaskBar, encodeDestPos, encodeRemoveAppletTaskBar, encodeDoUseSkillPoint, encodeEndSkillQueue, encodeGetDestObj, encodeJoin,
  encodeHonorTitleChange, encodeMeleeAttack, encodeModifyStatus, encodePing, encodePlayerBehavior, encodePlayerCorr, encodePlayerMoved,
  encodePlayerSetDestObj, encodePreJoin, encodeRemoveItemTaskBar, encodeResurrectionCancel, encodeResurrectionOk,
  encodeRevivalToLodestar, encodeSetTarget,
  encodeSkillTaskBar, encodeTeleSkill, encodeUseSkill, encodeWorldKeepAlive, readBundle,
  encodeUseItem, encodeEquipItem, encodeMoveItem, encodeDropItem, encodeRevival, encodeChat,
  encodeNpcDialog, encodeNpcDialogOpen, encodeOpenShop, encodeCloseShop, encodeBuyItem, encodeBuyChipItem, encodeSellItem, encodeShopBuybackList, encodeShopBuyback, encodeQuickSell, encodeQuickBuyback, encodeTeleporter,
  encodeNpcBuff, encodeQuestCheck, encodeEnchant, encodePiercing, encodeRandomScroll, encodeDoUseItemTarget,
  encodeArenaEnter, encodeArenaExit, encodeHeavenTowerTeleport, encodeSetHair, encodeChangeFace,
  encodeAngelBuff, encodeCreateAngel, encodeUltimateEnchantWeapon, encodeUltimateMakeGem, encodeUltimateSetGem, encodePiercingSize, encodeSmeltSafety, encodeQuerySetPlayerName, encodeSummonParty, encodeSummonPartyConfirm, encodeSummonFriend,
  encodeSummonFriendConfirm, encodeSummonFriendCancel, encodeDoUseItemInput, encodeChangeAttribute, encodeItemTransy,
  encodeCreateMonster, encodeRemoveQuest, encodeReturnScroll, encodeStateModeCancel, encodePetRelease,
  encodeUsePetFeed, encodeMakePetFeed, encodePetTamerMistake, encodePetTamerMiracle, encodeFeedPocketInactive, encodeClearPetName,
  encodeRemoveVis, encodeSwapVis, encodeQuePetResurrection, encodeTransformItem, encodePickupPetAwakeningCancel, encodePetFilter,
  encodeVipSortInventory, encodeVipPerinConvert, encodeItemLock,
  encodeAwakenWindow, encodeTransferWindow, encodeCombineBlessing,
} from '@flyffweb/protocol';
import { encodeMagicAttack, encodeRangeAttack, encodeSfxClear, encodeSfxHit, encodeSfxId } from '@flyffweb/protocol';
import { encodeCheering, encodeDoEscape, encodeMotion, encodePropose } from '@flyffweb/protocol'; // 2026-11-14: the Motion window
// 2026-11-17 (view-equip-options): View Equipment and the Option window's mode options
import { PVPCONFIRM_MODE, PVP_ACCEPT, PVP_REFUSE, encodeChangeMode, encodeQueryEquip, encodeQueryEquipSetting } from '@flyffweb/protocol';
import {
  encodeBlessednessCancel, encodeExArmorCreate, encodeLegendSkillUp, encodePiercingRemove, encodeRemoveItemLevelDown, encodeRemoveAttribute, encodeRepairItem, encodeUltimateMakeItem, encodeUltimateRemoveGem,
  encodeUltimateTransWeapon,
} from '@flyffweb/protocol';
import { encodeCraftCard } from '@flyffweb/protocol'; // custom (owner 2026-11-19): Bozman's Craft Card
import { encodeCraftAccessory, encodeExProtectCreate } from '@flyffweb/protocol'; // custom (owner 2026-12-23): Bozman's Craft Accessory
import { encodeTeleportWindow } from '@flyffweb/protocol'; // custom (owner 2026-11-19): the Teleport window
import { encodeQuickJobChange } from '@flyffweb/protocol'; // custom (owner 2026-11-20): the Quick Job Change window
// custom (owner 2026-11-30): public parties and the Party Finder
import { encodePartyFinder, encodePartyFinderJoin, encodePartyPublic } from '@flyffweb/protocol';
import { encodeAssistBind, encodeAssistSummon, encodeAssistUnbind } from '@flyffweb/protocol'; // custom (owner 2026-12-02)
import type { AssistRole } from '@flyffweb/protocol';
import { encodeHideSeekFound } from '@flyffweb/protocol'; // custom (owner 2026-12-07)
import { encodeArenaAccept, encodeArenaBuy, encodeArenaJoin, encodeArenaLeave, encodeArenaLoaded, encodeArenaRank, encodeArenaSkill, encodeArenaVoice, encodeArenaVote } from '@flyffweb/protocol'; // custom (owner 2026-12-17)
import { encodeArenaHistory, encodeArenaLobby } from '@flyffweb/protocol'; // custom (owner 2026-12-26): the unranked lobbies and the match history
import type { ArenaHistoryAsk, ArenaLobbyAction } from '@flyffweb/protocol';
import { encodeXmas } from '@flyffweb/protocol'; // custom (owner 2026-12-12/13)
import type { XmasPacket } from '@flyffweb/protocol';
import { encodeCase } from '@flyffweb/protocol'; // custom (owner 2026-12-19)
import type { CasePacket } from '@flyffweb/protocol';
import {
  encodeDungeonChestPeek, encodeDungeonChestPick, encodeDungeonEnter, encodeDungeonLeave, encodeDungeonList, encodeDungeonReadyAnswer,
  encodeDungeonRank, encodeDungeonReadyCheck, encodeDungeonReturn,
} from '@flyffweb/protocol';
import type { NpcWindowPacket } from './items/npcWindowKit';
import {
  encodeAddPartyMember, encodeBlock, encodeChangeTroup, encodePartyChangeLeader, encodePartyExpMode, encodePartyItemMode,
  encodePartyMemberCancel, encodePartyMemberRequest, encodePartySkillUse, encodeQueryPlayerData, encodeRemovePartyMember,
  encodeMeleeAttack2, encodePlayerAngle, encodePlayerBehavior2, encodePlayerCorr2, encodePlayerMoved2,
} from '@flyffweb/protocol';
import type { PartyRequestSide } from '@flyffweb/protocol';
// 2026-11-10: the messenger's packets (friends-say)
import {
  encodeAddFriend, encodeAddFriendNameRequest, encodeAddFriendRequest, encodeFriendCancel, encodeFriendIntercept, encodeGetFriendState,
  encodeRemoveFriend, encodeSetFriendState, friendPacketTypeOf,
} from '@flyffweb/protocol';
// 2026-11-10: the guild's direct packets
import { guildPacketTypeOf } from '@flyffweb/protocol';
import type { GuildDirectMessage } from '@flyffweb/protocol';
import type { BundleMessage, BundleResult, MoveReport, Shortcut, SkillSlot, Vec3, WorldMessage } from '@flyffweb/protocol';
import type { AngleReport, FlightReport } from '@flyffweb/protocol';
import {
  encodeConfirmTrade, encodeConfirmTradeCancel, encodeTrade, encodeTradeCancel, encodeTradeConfirm, encodeTradeOk, encodeTradePut,
  encodeTradePutGold,
} from '@flyffweb/protocol';
import { UNEXPECTED_PROBLEM, closeText, errorText } from '../lobby/errorText';
import { serverIdOf } from './pets/raisedPet';
import { GATEWAY_UNREACHABLE, PING_INTERVAL_MS, TIMEOUT_TEXT, systemClock } from '../lobby/LoginFlow';
import type { FlowClock, WorldEntry } from '../lobby/LoginFlow';
import { LinkWatch } from '../net/linkWatch';
import type { OpenChannel, PacketChannel } from '../net/PacketChannel';
import type { PageSignals } from '../net/pageSignals';

/**
 * What the world screen is told. After `ended`, both connections are closed and nothing more comes. `messages` of the
 * first event are the JOIN bundle's, the WORLD_READINFO and the own ADD_OBJ among them.
 */
export type WorldEvent =
  | { type: 'entered'; worldId: number; pos: Vec3; playerObjectId: number; messages: BundleMessage<WorldMessage>[] }
  | { type: 'transition'; worldId: number; pos: Vec3 }
  | { type: 'messages'; messages: BundleMessage<WorldMessage>[] }
  | { type: 'ended'; message: string };

/**
 * What the bundles looked like, for the overlay. `indexed` counts the bundles that had a valid table of contents, `skipped`
 * the messages of a type nothing reads (in a bundle without a table, the one that ended it too), `mismatched` the messages
 * whose reader did not end where the table says (and the own ADD_OBJs whose inventory could not be read, which are kept),
 * `unknownPackets` the top-level packets of a type this does not know, and `droppedEvents` the drawing events of the
 * messages that the world dropped untaken (`WorldChanges.dropped`: a hidden tab draws nothing for a long time).
 */
export interface SessionStats {
  bundles: number;
  indexed: number;
  skipped: number;
  mismatched: number;
  unknownPackets: number;
  droppedEvents: number;
}

/** Neuz waits a second between connecting to the cache server and PRE_JOIN (`g_Neuz.m_timerConnect.Set( SEC( 1 ) )`, `_Interface/WndTitle.cpp:2123`). */
const CACHE_PAUSE_MS = 1000;
/** PRE_JOIN gets 15 s (`CWndSelectChar::Connected`, `_Interface/WndTitle.cpp:1980`, `m_dwTimeOutDis`). */
const PRE_JOIN_TIMEOUT_MS = 15000;
/** JOIN gets 25 s from its sending (`CDPLoginClient::OnPreJoin`, `Neuz/DPLoginClient.cpp:222`). */
const JOIN_TIMEOUT_MS = 25000;

/** Exported 2026-12-07 (mobile-fixes-1207): the drop box adds a word to it after a long time in the background. */
export const LOST_TEXT = 'The connection to the game was lost.';
// The world server closes both sessions when it finds the character already in the world (`CDPSrvr::OnAddUser`) and says nothing why.
// Exported for the live world test, which tries again when a session ends with it.
export const JOIN_CLOSED_TEXT =
  'The game closed the connection. If this character was still in the game from an earlier session, wait a moment and try again.';
const MAX_TRANSITION_MESSAGES = 4096;
const BAD_DATA_TEXT = closeText(CloseCode.BAD_SERVER_DATA);
/** custom (owner 2026-12-23): with more than this unsent (a second of voice), the open mic's sound is dropped. */
const VOICE_WAITING_MAX = 8192;

/**
 * The gateway's close codes that name their cause; they keep the lobby's text. The others (the server ending the
 * connection, 4002, and a dropped network, 1000 and 1006) are the step's own message.
 */
const GATEWAY_CAUSES: ReadonlySet<number> = new Set([
  CloseCode.SERVER_UNREACHABLE, CloseCode.NOT_ALLOWED, CloseCode.LIMIT, 1009, CloseCode.BAD_SERVER_DATA, CloseCode.FORBIDDEN_PACKET,
  CloseCode.TOO_MANY_CONNECTIONS, CloseCode.TOO_MANY_NEW_CONNECTIONS, CloseCode.GATEWAY_FULL,
]);

/**
 * Where the session is: `opening` (the cache channel is not open yet), `pausing` (the 1 s pause), `preJoin` and `join` (that
 * packet is sent, its answer awaited), `playing`, and `over` (ended or left: nothing is emitted or sent from here on).
 */
type Phase = 'opening' | 'pausing' | 'preJoin' | 'join' | 'playing' | 'transition' | 'over';

const hex = (n: number, width: number): string => `0x${n.toString(16).padStart(width, '0')}`;

/** The world and position of the first WORLD_READINFO of a bundle. */
function worldReadInfo(messages: BundleMessage<WorldMessage>[]): { worldId: number; pos: Vec3 } | undefined {
  for (const m of messages) if (m.value.type === 'worldReadInfo') return m.value;
  return undefined;
}

/** The position in a top-level REPLACE (type, world, position); `decodeWorldPacket` keeps only its world. */
function replacePosition(body: Uint8Array): Vec3 {
  const r = new ArReader(body);
  r.u32();
  r.u32();
  return r.vec3();
}

/**
 * The player's side of entering the world and playing in it, as a state machine over two channels: the login-server
 * connection the lobby hands over (PRE_JOIN, PING) and the cache-server connection it opens (JOIN, the bundles,
 * KEEP_ALIVE, the player's moves). Built like `LoginFlow`: channels from the injected `OpenChannel`, a clock to inject,
 * no DOM. The world screen listens to `emit` and drives `sendMoved` and the rest.
 *
 * Every ending closes both connections first and then emits one `ended` event with the text to show; `leave` closes them
 * too, without an event. Afterwards nothing is emitted or sent. The session does not throw out of a channel callback: a
 * packet it cannot read ends it with the bad-data text.
 */
export class WorldSession {
  sendTeleporter(key: string, index: number): void { this.playingCache()?.send(encodeTeleporter(key, index)); }
  /** 2026-11-05: the upgrade cursor's packets (world/upgrade.ts in the protocol): each two inventory object ids. */
  sendUpgrade(packet: 'enchant' | 'ultimateEnchantWeapon' | 'piercing' | 'randomScroll' | 'doUseItemTarget', first: number, second: number): void {
    const encode = { enchant: encodeEnchant, ultimateEnchantWeapon: encodeUltimateEnchantWeapon, piercing: encodePiercing,
      randomScroll: encodeRandomScroll, doUseItemTarget: encodeDoUseItemTarget }[packet];
    this.playingCache()?.send(encode(first, second));
  }
  /** 2026-11-05: the Upgrade Specialist's piercing and one safe upgrade (NULL_ID for an empty last field). */
  /** custom (owner 2026-12-07): greaterId, the Scroll of Greater Smelting or NULL_ID. */
  sendPiercingSize(itemId: number, moonstoneId: number, protectId: number, greaterId: number): void {
    this.playingCache()?.send(encodePiercingSize(itemId, moonstoneId, protectId, greaterId));
  }
  sendSmeltSafety(itemId: number, materialId: number, scrollId: number, smeltingId: number, greaterId: number): void {
    this.playingCache()?.send(encodeSmeltSafety(itemId, materialId, scrollId, smeltingId, greaterId));
  }
  /** custom (owner 2026-12-20): one Create Extreme Armor try. */
  sendExArmor(armorId: number, oriId: number, gemId: number, scrollId: number): void {
    this.playingCache()?.send(encodeExArmorCreate(armorId, oriId, gemId, scrollId));
  }
  /** 2026-11-10: Create Jewels' weapon, and Jewel Setting's weapon and jewel (world/upgrade.ts in the protocol). */
  sendUltimateMakeGem(weaponId: number): void { this.playingCache()?.send(encodeUltimateMakeGem(weaponId)); }
  /** 2026-11-10: Summon Angel's START (CREATEANGEL) and the full angel's buff icon (ANGELBUFF). */
  sendCreateAngel(text: string): void { this.playingCache()?.send(encodeCreateAngel(text)); }
  sendAngelBuff(): void { this.playingCache()?.send(encodeAngelBuff()); }
  /** 2026-11-15: the beauty shop's hair and face OK (SET_HAIR, CHANGEFACE). */
  sendSetHair(hair: number, r: number, g: number, b: number, useCoupon: boolean): void {
    this.playingCache()?.send(encodeSetHair(hair, r, g, b, useCoupon));
  }
  sendChangeFace(playerId: number, face: number, cost: number, useCoupon: boolean): void {
    this.playingCache()?.send(encodeChangeFace(playerId, face, cost, useCoupon));
  }
  sendUltimateSetGem(weaponId: number, jewelId: number): void { this.playingCache()?.send(encodeUltimateSetGem(weaponId, jewelId)); }
  /** 2026-11-11: the item NPC windows' packets (world/upgrade.ts in the protocol). */
  sendItemNpc(packet: Exclude<NpcWindowPacket, { type: 'chat' }>): void {
    const cache = this.playingCache();
    if (cache === undefined) return;
    switch (packet.type) {
      case 'makeItem': cache.send(encodeUltimateMakeItem(packet.itemIds)); return;
      case 'transWeapon': cache.send(encodeUltimateTransWeapon(packet.weaponId, packet.gem1Id, packet.gem2Id)); return;
      case 'removeGem': cache.send(encodeUltimateRemoveGem(packet.weaponId, packet.gemId)); return;
      case 'legendSkillUp': cache.send(encodeLegendSkillUp(packet.itemIds)); return; // 2026-11-30: the Hero skill's level-up
      case 'piercingRemove': cache.send(encodePiercingRemove(packet.itemId)); return;
      case 'removeAttribute': cache.send(encodeRemoveAttribute(packet.itemId)); return;
      case 'removeItemLevelDown': cache.send(encodeRemoveItemLevelDown(packet.itemId)); return; // 2026-12-14
      case 'blessednessCancel': cache.send(encodeBlessednessCancel(packet.itemId)); return;
      case 'repair': cache.send(encodeRepairItem(packet.objectIds)); return;
      case 'craftAccessory': cache.send(encodeCraftAccessory(packet.npcId, packet.kind)); return; // custom (owner 2026-12-23): Bozman's Craft Accessory
      case 'exProtect': cache.send(encodeExProtectCreate(packet.count)); return; // custom (owner 2026-12-23): Create EX Protection Scroll
      // custom (owner 2026-11-19): Bozman's Craft Card (CRAFT_CARD 0x8fff0110)
      case 'craftCard': {
        const { npcId, stoneId, cardIds, tries, stopOnSuccess } = packet;
        cache.send(encodeCraftCard({ npcId, stoneId, cardIds, tries, stopOnSuccess }));
        return;
      }
    }
  }
  /** 2026-11-05: the item windows' packets (world/itemWindows.ts in the protocol). */
  sendQuerySetPlayerName(objectId: number, name: string): void { this.playingCache()?.send(encodeQuerySetPlayerName(objectId, name)); }
  sendSummonParty(objectId: number): void { this.playingCache()?.send(encodeSummonParty(objectId)); }
  sendSummonPartyConfirm(leaderId: number, data: number): void { this.playingCache()?.send(encodeSummonPartyConfirm(leaderId, data)); }
  sendSummonFriend(data: number, name: string): void { this.playingCache()?.send(encodeSummonFriend(data, name)); }
  sendSummonFriendAnswer(yes: boolean, summonerId: number, data: number): void {
    this.playingCache()?.send(yes ? encodeSummonFriendConfirm(summonerId, data) : encodeSummonFriendCancel(summonerId, data));
  }
  sendDoUseItemInput(objectId: number, input: string): void { this.playingCache()?.send(encodeDoUseItemInput(objectId, input)); }
  sendChangeAttribute(targetId: number, scrollId: number, element: number): void {
    this.playingCache()?.send(encodeChangeAttribute(targetId, scrollId, element));
  }
  sendItemTransy(targetId: number, scrollId: number, newItemId: number): void {
    this.playingCache()?.send(encodeItemTransy(targetId, scrollId, newItemId));
  }
  sendCreateMonster(objectId: number, pos: Vec3): void { this.playingCache()?.send(encodeCreateMonster(objectId, pos)); }
  /** 2026-11-05: Buff Pang's Get Buffed! (`SendNPCBuff( m_szCharacterKey )`), the key as the NPC's ADD_OBJ gave it. */
  sendNpcBuff(key: string): void { this.playingCache()?.send(encodeNpcBuff(key)); }
  /** 2026-11-10: Enter and Leave Arena (`SendHdr( PACKETTYPE_ARENA_ENTER / _EXIT )`, `WndWorld.cpp:5927-5934`). */
  sendArenaEnter(): void { this.playingCache()?.send(encodeArenaEnter()); }
  sendArenaExit(): void { this.playingCache()?.send(encodeArenaExit()); }
  /** 2026-11-10: the Forsaken Tower's OK (`SendTeleportToHeavenTower( nFloor )`, `DPClient.cpp:17828-17835`), floors 1-5 and 7 (EX Floor 1). */
  sendHeavenTowerTeleport(floor: number): void { this.playingCache()?.send(encodeHeavenTowerTeleport(floor)); }
  /** custom (owner 2026-11-19): the Teleport window's place number (a patched World server; others ignore it). */
  sendTeleportWindow(place: number): void { this.playingCache()?.send(encodeTeleportWindow(place)); }
  /** custom (owner 2026-11-20): the Quick Job Change window's Yes (QUICK_JOB_CHANGE 0x8fff0130), the job picked. */
  sendQuickJobChange(job: number): void { this.playingCache()?.send(encodeQuickJobChange(job)); }
  /**
   * 2026-11-14 (the Motion window, world/motion.ts): sit down or stand up (`SendMotion`, an OBJMSG), cheer a player
   * (`SendCheering`), the town escape (`SendDoEscape`) and a proposal (`SendPropose`).
   */
  sendMotion(message: number): void { this.playingCache()?.send(encodeMotion(message)); }
  sendCheering(objectId: number): void { this.playingCache()?.send(encodeCheering(serverIdOf(objectId))); }
  sendDoEscape(): void { this.playingCache()?.send(encodeDoEscape()); }
  sendPropose(name: string): void { this.playingCache()?.send(encodePropose(name)); }
  /** 2026-11-09 (pets R2): the own raised pet's menu's release (`SendPetRelease`, `DPClient.cpp:16450-16454`). */
  sendPetRelease(): void { this.playingCache()?.send(encodePetRelease()); }
  /**
   * 2026-11-09 (pets R3): the raised pet's care (`DPClient.cpp:16458-16498`, `:18441-18444`): the food used at once
   * (`SendUsePetFeed`), the food mill's OK (`SendMakePetFeed`, the tool `NULL_ID` at the tamer), the tamer's mistake and
   * miracle, the feed pocket's off-switch and the tamer's rename cancel.
   */
  sendUsePetFeed(feedObjectId: number): void { this.playingCache()?.send(encodeUsePetFeed(feedObjectId)); }
  sendMakePetFeed(materialObjectId: number, count: number, toolObjectId: number = NULL_ID): void {
    this.playingCache()?.send(encodeMakePetFeed(materialObjectId, toolObjectId, count));
  }
  sendPetTamerMistake(scrollObjectId: number): void { this.playingCache()?.send(encodePetTamerMistake(scrollObjectId)); }
  sendPetTamerMiracle(scrollObjectId: number): void { this.playingCache()?.send(encodePetTamerMiracle(scrollObjectId)); }
  sendFeedPocketInactive(): void { this.playingCache()?.send(encodeFeedPocketInactive()); }
  sendClearPetName(): void { this.playingCache()?.send(encodeClearPetName()); }
  /**
   * 2026-11-09 (pets B1): the buff pet window's vis out, after its confirm box (`SendRemoveVis`), and a vis dragged to
   * another slot (`SendSwapVis`, `DPClient.cpp:18988-19000`).
   */
  sendRemoveVis(slot: number): void { this.playingCache()?.send(encodeRemoveVis(slot)); }
  sendSwapVis(slot1: number, slot2: number): void { this.playingCache()?.send(encodeSwapVis(slot1, slot2)); }
  /**
   * 2026-11-09 (pets R4): the Pet Tamer's rare windows: the pet trade's OK (`SendQuePetResurrection`,
   * `DPClient.cpp:17416-17421`), the egg exchange's OK (`SendTransformItem`, :17996-18002) and the awakening cancel's
   * (`SendPickupPetAwakeningCancel`, :18004-18009).
   */
  sendQuePetResurrection(itemObjectId: number): void { this.playingCache()?.send(encodeQuePetResurrection(itemObjectId)); }
  sendTransformItem(transform: number, parts: ReadonlyArray<{ objectId: number; count: number }>): void {
    this.playingCache()?.send(encodeTransformItem(transform, parts));
  }
  sendPickupPetAwakeningCancel(itemObjectId: number): void { this.playingCache()?.send(encodePickupPetAwakeningCancel(itemObjectId)); }
  /** custom (owner 2026-11-16): the loot filter's mask for the own pick-up pet (a patched World server; others ignore it). */
  sendPetFilter(lo: number, hi: number): void { this.playingCache()?.send(encodePetFilter(lo, hi)); }
  /** custom (owner 2026-11-19, VIP perks): the bag's VIP buttons (protocol world/vipBag.ts). */
  sendVipSortInventory(): void { this.playingCache()?.send(encodeVipSortInventory()); }
  sendVipPerinConvert(): void { this.playingCache()?.send(encodeVipPerinConvert()); }
  /** custom (owner 2026-12-18): the bag's Lock / Unlock of an item (protocol world/itemLock.ts). */
  sendItemLock(itemId: number, on: boolean): void { this.playingCache()?.send(encodeItemLock(itemId, on)); }
  /** custom (owner 2026-11-19): the Awaken window's press (a patched World server; others ignore it). */
  sendAwaken(itemId: number, awakeId: number, reversionId: number): void {
    this.playingCache()?.send(encodeAwakenWindow(itemId, awakeId, reversionId));
  }
  /** custom (owner 2026-12-21): the Transfer Piercing / Awakening window's press (a patched World server; others ignore it). */
  sendTransfer(scrollId: number, fromId: number, toId: number): void {
    this.playingCache()?.send(encodeTransferWindow(scrollId, fromId, toId));
  }
  /** custom (owner 2026-12-29): the Combine window's press (a patched World server; others ignore it). */
  sendCombine(stoneId: number, mainId: number, secondId: number): void {
    this.playingCache()?.send(encodeCombineBlessing(stoneId, mainId, secondId));
  }
  /**
   * 2026-11-17 (view-equip-options): the player menu's View equipment (`SendQueryEquip`), and the Option window's two
   * server-kept options: Allow Inventory View (`SendQueryEquipSetting`) and Duel Requests (`SendChangePKPVPMode(
   * PVPCONFIRM_MODE, 3 or 2 )`, WndOptionGame.cpp:374-387).
   */
  sendQueryEquip(objectId: number): void { this.playingCache()?.send(encodeQueryEquip(serverIdOf(objectId))); }
  sendQueryEquipSetting(allow: boolean): void { this.playingCache()?.send(encodeQueryEquipSetting(allow)); }
  sendDuelRequests(accept: boolean): void {
    this.playingCache()?.send(encodeChangeMode(PVPCONFIRM_MODE, accept ? PVP_ACCEPT : PVP_REFUSE));
  }
  sendNpcDialogOpen(id: number): void { this.playingCache()?.send(encodeNpcDialogOpen(id)); }
  sendNpcDialog(id: number, key: string, param: number, quest: number, playerId: number): void {
    this.playingCache()?.send(encodeNpcDialog(id, key, param, quest, playerId));
  }
  sendRemoveQuest(questId: number): void { this.playingCache()?.send(encodeRemoveQuest(questId)); }
  sendQuestCheck(questId: number, check: boolean): void { this.playingCache()?.send(encodeQuestCheck(questId, check)); }
  sendOpenShop(id: number): void { this.playingCache()?.send(encodeOpenShop(id)); }
  sendCloseShop(): void { this.playingCache()?.send(encodeCloseShop()); }
  sendBuyItem(tab: number, id: number, count: number, itemId: number): void { this.playingCache()?.send(encodeBuyItem(tab, id, count, itemId)); }
  /** 2026-11-15: a chip vendor's buy (SendBuyChipItem): the server takes the Red Chips. */
  sendBuyChipItem(tab: number, id: number, count: number, itemId: number): void {
    this.playingCache()?.send(encodeBuyChipItem(tab, id, count, itemId));
  }
  sendSellItem(id: number, count: number): void { this.playingCache()?.send(encodeSellItem(id, count)); }
  /** custom (owner 2026-12-01): Shop Buyback (world/shopBuyback.ts): ask for the own list; buy a sale back by its key. */
  sendShopBuybackList(): void { this.playingCache()?.send(encodeShopBuybackList()); }
  sendShopBuyback(key: number): void { this.playingCache()?.send(encodeShopBuyback(key)); }
  /** custom (owner 2026-12-08): Quick Sell (world/quickSell.ts): a sale and a buy-back with no vendor NPC near. */
  sendQuickSell(id: number, count: number): void { this.playingCache()?.send(encodeQuickSell(id, count)); }
  sendQuickBuyback(key: number): void { this.playingCache()?.send(encodeQuickBuyback(key)); }
  sendChat(channel: import('@flyffweb/protocol').ChatChannel, text: string, target = ''): void {
    this.playingCache()?.send(encodeChat(channel, text, target));
  }
  /**
   * DOUSEITEM: `part` and `flightSpeed` are the prop's `dwParts` and `fFlightSpeed` for a ride (Piece 7 M5); `targetId`
   * the focused mover (2026-11-05), NULL_ID with none.
   */
  sendUseItem(objectId: number, part = -1, flightSpeed = -1, targetId: number = NULL_ID): void {
    this.playingCache()?.send(encodeUseItem(objectId, part, flightSpeed, serverIdOf(targetId)));
  }
  /** Piece 7 M3: the item cast's cancel (`SendStateModeCancel`). */
  sendStateModeCancel(): void { this.playingCache()?.send(encodeStateModeCancel()); }
  /** Piece 7 M3: the Scroll of Return's village (0-2) or the way back (-1) (`SendReturnScroll`). */
  sendReturnScroll(select: number): void { this.playingCache()?.send(encodeReturnScroll(select)); }
  sendEquipItem(objectId: number, part = -1, flightSpeed = -1): void {
    this.playingCache()?.send(encodeEquipItem(objectId, part, flightSpeed));
  }
  sendMoveItem(source: number, destination: number): void { this.playingCache()?.send(encodeMoveItem(source, destination)); }
  sendDropItem(objectId: number, count: number, pos: Vec3): void { this.playingCache()?.send(encodeDropItem(objectId, count, pos)); }
  sendRevival(): void { this.playingCache()?.send(encodeRevival()); }
  // Piece 7 M4: the party packets ([R §2]), with the own player id Neuz writes first (`g_pPlayer->m_idPlayer`)
  sendPartyMemberRequest(targetId: number): void { this.playingCache()?.send(encodePartyMemberRequest(this.ownPlayerId(), targetId)); }
  sendPartyMemberCancel(leaderId: number, memberId: number, mode: number): void {
    this.playingCache()?.send(encodePartyMemberCancel(leaderId, memberId, mode));
  }
  sendAddPartyMember(leader: PartyRequestSide, member: PartyRequestSide): void { this.playingCache()?.send(encodeAddPartyMember(leader, member)); }
  sendRemovePartyMember(leaveId: number): void { this.playingCache()?.send(encodeRemovePartyMember(this.ownPlayerId(), leaveId)); }
  sendChangeTroup(name: string): void { this.playingCache()?.send(encodeChangeTroup(this.ownPlayerId(), name)); }
  sendPartyChangeLeader(newLeaderId: number): void { this.playingCache()?.send(encodePartyChangeLeader(this.ownPlayerId(), newLeaderId)); }
  sendPartyItemMode(mode: number): void { this.playingCache()?.send(encodePartyItemMode(this.ownPlayerId(), mode)); }
  sendPartyExpMode(mode: number): void { this.playingCache()?.send(encodePartyExpMode(this.ownPlayerId(), mode)); }
  sendPartySkillUse(skill: number): void { this.playingCache()?.send(encodePartySkillUse(this.ownPlayerId(), skill)); }
  /** custom (owner 2026-11-30): the leader's "Public party" check box (PARTY_PUBLIC). */
  sendPartyPublic(isPublic: boolean): void { this.playingCache()?.send(encodePartyPublic(isPublic)); }
  /** custom (owner 2026-11-30): the Party Finder's list asked (PARTY_FINDER). */
  sendPartyFinder(): void { this.playingCache()?.send(encodePartyFinder()); }
  /** custom (owner 2026-11-30): a Party Finder join (PARTY_FINDER_JOIN); the Core decides. */
  sendPartyFinderJoin(partyId: number, leaderId: number): void { this.playingCache()?.send(encodePartyFinderJoin(partyId, leaderId)); }
  /** custom (owner 2026-12-02): Advance Assist (world/assist.ts): the pair asked from this side (ASSIST_BIND). */
  sendAssistBind(otherPlayerId: number, role: AssistRole): void { this.playingCache()?.send(encodeAssistBind(otherPlayerId, role)); }
  /** custom (owner 2026-12-02): the main's Summon Assist (ASSIST_SUMMON); the World decides. */
  sendAssistSummon(): void { this.playingCache()?.send(encodeAssistSummon()); }
  /** custom (owner 2026-12-02): the pair ended from this side (ASSIST_UNBIND). */
  sendAssistUnbind(): void { this.playingCache()?.send(encodeAssistUnbind()); }
  /** custom (owner 2026-12-01): the daily dungeon's seven packets (world/dungeon.ts). */
  sendDungeonList(): void { this.playingCache()?.send(encodeDungeonList()); }
  /** owner 2026-12-06: and the difficulty (the index in the list row's). */
  sendDungeonReadyCheck(worldId: number, difficulty = 0): void { this.playingCache()?.send(encodeDungeonReadyCheck(worldId, difficulty)); }
  sendDungeonReadyAnswer(ready: boolean): void { this.playingCache()?.send(encodeDungeonReadyAnswer(ready)); }
  sendDungeonEnter(worldId: number, difficulty = 0): void { this.playingCache()?.send(encodeDungeonEnter(worldId, difficulty)); }
  sendDungeonReturn(): void { this.playingCache()?.send(encodeDungeonReturn()); }
  sendDungeonLeave(): void { this.playingCache()?.send(encodeDungeonLeave()); }
  sendDungeonChestPick(slot: number): void { this.playingCache()?.send(encodeDungeonChestPick(slot)); }
  /** custom (owner 2026-12-16): the Rankings tab's board of a dungeon at a difficulty. */
  sendDungeonRank(worldId: number, difficulty: number): void { this.playingCache()?.send(encodeDungeonRank(worldId, difficulty)); }
  sendDungeonChestPeek(slot: number): void { this.playingCache()?.send(encodeDungeonChestPeek(slot)); } // custom (owner 2026-12-16, chest peek)
  /** custom (owner 2026-12-07): Hide and Seek's "Found You!" on Openg (HIDESEEK_FOUND); the World decides the point. */
  sendHideSeekFound(objectId: number): void { this.playingCache()?.send(encodeHideSeekFound(objectId)); }
  /** custom (owner 2026-12-17): Arena 6v6's six packets (world/arena/arena6v6Hud.ts); the World and Core decide. */
  sendArenaJoin(): void { this.playingCache()?.send(encodeArenaJoin()); }
  sendArenaLeave(): void { this.playingCache()?.send(encodeArenaLeave()); }
  sendArenaAccept(ok: boolean): void { this.playingCache()?.send(encodeArenaAccept(ok)); }
  sendArenaVote(forfeit: boolean): void { this.playingCache()?.send(encodeArenaVote(forfeit)); }
  sendArenaLoaded(): void { this.playingCache()?.send(encodeArenaLoaded()); }
  sendArenaRank(): void { this.playingCache()?.send(encodeArenaRank()); }
  sendArenaSkill(skill: number): void { this.playingCache()?.send(encodeArenaSkill(skill)); } // custom (owner 2026-12-23)
  sendArenaBuy(item: number, price: number): void { this.playingCache()?.send(encodeArenaBuy(item, price)); } // custom (owner 2026-12-23)
  /** custom (owner 2026-12-26): an action with the unranked lobbies, and a page (or one match) of the own history. */
  sendArenaLobby(action: ArenaLobbyAction): void { this.playingCache()?.send(encodeArenaLobby(action)); }
  sendArenaHistory(ask: ArenaHistoryAsk): void { this.playingCache()?.send(encodeArenaHistory(ask)); }
  /** custom (owner 2026-12-23): the open mic; on a stalled network a voice is dropped, so that the game's own packets are not held up. */
  sendArenaVoice(sound: Uint8Array): void {
    const cache = this.playingCache();
    if ((cache?.waiting?.() ?? 0) <= VOICE_WAITING_MAX) cache?.send(encodeArenaVoice(sound));
  }
  /** custom (owner 2026-12-12/13): the Christmas exchange's five packets (world/xmas.ts); the World decides. */
  sendXmas(packet: XmasPacket): void { this.playingCache()?.send(encodeXmas(packet)); }
  /** custom (owner 2026-12-19): case opening's three packets (world/cases.ts); the World decides. */
  sendCase(packet: CasePacket): void { this.playingCache()?.send(encodeCase(packet)); }
  /** BLOCK 7 (`DPClient.cpp:4572`): an invite came while the invite box was open. */
  sendBlock(inviterName: string): void { this.playingCache()?.send(encodeBlock(7, this.entry.character.name, inviterName)); }
  sendQueryPlayerData(playerId: number): void { this.playingCache()?.send(encodeQueryPlayerData(playerId)); }
  // 2026-11-10: the messenger's packets (friends-say research §6), with the own player id Neuz writes
  /** `SendAddFriend`: the Confirm's Yes, with the asker's and one's own sex and job. */
  sendAddFriend(askerId: number, askerSex: number, askerJob: number, ownSex: number, ownJob: number): void {
    this.playingCache()?.send(encodeAddFriend(askerId, this.ownPlayerId(), askerSex, ownSex, askerJob, ownJob));
  }
  sendAddFriendRequest(targetId: number): void { this.playingCache()?.send(encodeAddFriendRequest(this.ownPlayerId(), targetId)); }
  sendAddFriendNameRequest(name: string): void { this.playingCache()?.send(encodeAddFriendNameRequest(this.ownPlayerId(), name)); }
  sendFriendCancel(askerId: number): void { this.playingCache()?.send(encodeFriendCancel(askerId, this.ownPlayerId())); }
  sendGetFriendState(): void { this.playingCache()?.send(encodeGetFriendState(this.ownPlayerId())); }
  sendSetFriendState(state: number): void { this.playingCache()?.send(encodeSetFriendState(this.ownPlayerId(), state)); }
  sendFriendIntercept(friendId: number): void { this.playingCache()?.send(encodeFriendIntercept(this.ownPlayerId(), friendId)); }
  sendRemoveFriend(friendId: number): void { this.playingCache()?.send(encodeRemoveFriend(this.ownPlayerId(), friendId)); }
  /** BLOCK `gu` (`SendBlock( gu, g_pPlayer->GetName(), other )`): 1 /wr, 2 /mr, 6 a Confirm already open. */
  sendFriendBlock(gu: number, other: string): void { this.playingCache()?.send(encodeBlock(gu, this.entry.character.name, other)); }
  // 2026-11-10: the player trade's packets (trade research §7, `DPClient.cpp:9411-9469`)
  sendConfirmTrade(targetId: number): void { this.playingCache()?.send(encodeConfirmTrade(targetId)); }
  sendConfirmTradeCancel(askerId: number): void { this.playingCache()?.send(encodeConfirmTradeCancel(askerId)); }
  sendTrade(askerId: number): void { this.playingCache()?.send(encodeTrade(askerId)); }
  sendTradePut(slot: number, itemType: number, itemObjectId: number, count: number): void {
    this.playingCache()?.send(encodeTradePut(slot, itemType, itemObjectId, count));
  }
  sendTradeOk(): void { this.playingCache()?.send(encodeTradeOk()); }
  sendTradeCancel(mode = 0): void { this.playingCache()?.send(encodeTradeCancel(mode)); }
  sendTradePutGold(gold: number): void { this.playingCache()?.send(encodeTradePutGold(gold)); }
  sendTradeConfirm(): void { this.playingCache()?.send(encodeTradeConfirm()); }
  /** BLOCK `gu` (`OnConfirmTrade`, :2555-2593): 3 refuse, 4 repairing, 5 a trade or a request open, 8 a bank open. */
  sendTradeBlock(gu: number, askerName: string): void { this.playingCache()?.send(encodeBlock(gu, this.entry.character.name, askerName)); }
  /** 2026-11-10: a personal shop packet (world/vendor.ts's encoders: PVENDOR_*, the shop's chat room), as it is. */
  sendVendor(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-10: a guild packet the guild windows built (guild/guildHud.ts). */
  sendGuild(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-15 (social): the couple's and the duel's packets (world/couple.ts, world/duel.ts). */
  sendSocial(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-15: a Guild Siege packet (world/guildCombat.ts's `encodeGc*`). */
  sendGuildCombat(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-10 (bank-mail): a bank or post packet the bank's or the post's windows built (bank/bankHud.ts, post/postHud.ts). */
  sendBankMail(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-17: an extra bag packet (world/pocket.ts's encoders, pocket/pocketHud.ts). */
  sendPocket(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-15: a personal housing packet (world/housing.ts's encoders). */
  sendHousing(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-11: a Lord system packet (world/lord.ts's encoders). */
  sendLord(bytes: Uint8Array): void { this.playingCache()?.send(bytes); }
  /** 2026-11-11: HONOR_CHANGE_REQ (`SendReqHonorTitleChange`, DPClient.cpp:17235-17240): the title to show, -1 for none. */
  sendHonorTitleChange(honor: number): void { this.playingCache()?.send(encodeHonorTitleChange(honor)); }
  private ownPlayerId(): number { return this.entry.character.playerId; }
  readonly stats: SessionStats = { bundles: 0, indexed: 0, skipped: 0, mismatched: 0, unknownPackets: 0, droppedEvents: 0 };
  private phase: Phase = 'opening';
  /** 2026-11-20 (loading screen): how far the entry is, for its bar (`serverShare`). */
  get loadPhase(): Phase { return this.phase; }
  private started = false;
  private cache: PacketChannel | undefined;
  /** JOIN, made by `start` with PRE_JOIN so that a name the wire cannot carry fails before anything is opened. */
  private joinPacket: Uint8Array | undefined;
  /** The world the player is in, or the destination being entered. */
  private worldId: number;
  private destination: { pos: Vec3; messages: BundleMessage<WorldMessage>[] } | undefined;
  /** The timer of the step in flight: the pause, or the wait for the PRE_JOIN or JOIN answer. */
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setTimeout> | undefined;
  /** 2026-12-12 (lag batch 1): the WebSocket close code, when a closing connection ended the session. */
  closeCode: number | undefined;
  /** 2026-12-12 (lag batch 1): the dead-link timeout, when the page was given (`linkPage`). */
  private readonly link: LinkWatch | undefined;
  /** What was logged already, so that a type is named once per session. */
  private readonly warned = new Set<string>();

  /**
   * Takes over the login-server connection at once: `onPacket` and `onClose` are set here, since the lobby's flow
   * ignores that channel after the hand-over, and the 10 s PING goes on from the lobby's.
   */
  constructor(
    private readonly open: OpenChannel,
    private readonly entry: WorldEntry,
    private readonly emit: (event: WorldEvent) => void,
    private readonly clock: FlowClock = systemClock,
    /** The page, for the dead-link timeout (`net/linkWatch.ts`); without it there is none. */
    linkPage: PageSignals | null = null,
  ) {
    this.worldId = entry.character.worldId;
    if (linkPage !== null) {
      this.link = new LinkWatch(clock, linkPage, () => this.entry.login.send(encodePing(this.clock.now())),
        () => this.end(LOST_TEXT));
    }
    entry.login.onPacket = (body) => {
      this.link?.heard();
      if (!this.over) this.guarded(() => this.onLoginPacket(body));
    };
    entry.login.onClose = (code) => {
      if (!this.over) this.end(this.closedText(code), code);
    };
    this.startPing();
    this.link?.start();
  }

  /**
   * Steps 2-5 of entering: opens the cache connection, waits a second, sends PRE_JOIN on the login connection, and JOIN
   * on the cache connection once PRE_JOIN is answered. Resolves when the cache connection is open and the pause has begun;
   * the rest arrives as events (`entered`, `ended`). PRE_JOIN gets 15 s and JOIN 25 s, each from its sending. The browser
   * does not send the cache server's address packet: the gateway does. Does nothing after `leave` or an ending, or a second time.
   */
  async start(): Promise<void> {
    if (this.started || this.over) return;
    this.started = true;
    const { account, character, passwordHash, authKey, channelId, messenger } = this.entry;
    let preJoin: Uint8Array;
    try {
      preJoin = encodePreJoin(account, character.playerId, character.name);
      this.joinPacket = encodeJoin({
        worldId: character.worldId, playerId: character.playerId, authKey, partyId: character.partyId, guildId: character.guildId,
        warId: character.warId, channelId, slot: character.slot, name: character.name, account, passwordHash, messenger,
      });
    } catch (error) {
      if (!(error instanceof ProtocolError)) throw error;
      // A character name outside printable ASCII: the same packet would fail again, but the player has nothing else to try.
      this.end(UNEXPECTED_PROBLEM);
      return;
    }
    let cache: PacketChannel;
    try {
      cache = await this.open(this.entry.cacheTarget);
    } catch {
      this.end(closeText(GATEWAY_UNREACHABLE));
      return;
    }
    if (this.over) {
      cache.close();
      return;
    }
    this.cache = cache;
    this.link?.heard(); // it opened
    cache.onPacket = (body) => {
      this.link?.heard();
      if (!this.over) this.guarded(() => this.onCachePacket(body));
    };
    cache.onClose = (code) => {
      // The server closing the connection after JOIN is how the world server turns away a character that is still in the world.
      if (!this.over) this.end(this.closedText(code, this.phase === 'join'), code);
    };
    this.phase = 'pausing';
    this.timer = this.clock.setTimeout(() => {
      this.timer = undefined;
      this.phase = 'preJoin';
      this.entry.login.send(preJoin);
      this.startTimer(PRE_JOIN_TIMEOUT_MS);
    }, CACHE_PAUSE_MS);
  }

  /** PLAYERMOVED (`CDPClient::SendPlayerMoved`). Sent only while playing. */
  sendMoved(m: MoveReport): void {
    this.playingCache()?.send(encodePlayerMoved(m));
  }

  /** PLAYERBEHAVIOR (`CDPClient::SendPlayerBehavior`). Sent only while playing. */
  sendBehavior(m: MoveReport): void {
    this.playingCache()?.send(encodePlayerBehavior(m));
  }

  /**
   * PLAYERCORR (`CDPClient::SendPlayerCorr`): where a walk met something or began to fall, the own character's state then
   * (`SimMover.corrReport`). Sent only while playing.
   */
  sendCorr(m: MoveReport): void {
    this.playingCache()?.send(encodePlayerCorr(m));
  }

  /** Piece 7 M5: PLAYERMOVED2 (`CDPClient::SendPlayerMoved2`), the flier's predicted report and `nFrame`. */
  sendMoved2(r: FlightReport, frames: number): void {
    this.playingCache()?.send(encodePlayerMoved2(r, frames));
  }

  /** Piece 7 M5: PLAYERBEHAVIOR2 (`CDPClient::SendPlayerBehavior2`). */
  sendBehavior2(r: FlightReport): void {
    this.playingCache()?.send(encodePlayerBehavior2(r));
  }

  /** Piece 7 M5: PLAYERCORR2 (`CDPClient::SendPlayerCorr2`), with Neuz's turn angle in the pitch's slot. */
  sendCorr2(r: FlightReport): void {
    this.playingCache()?.send(encodePlayerCorr2(r));
  }

  /** Piece 7 M5: PLAYERANGLE (`CDPClient::FlushPlayerAngle`). */
  sendAngle(r: AngleReport): void {
    this.playingCache()?.send(encodePlayerAngle(r));
  }

  /** Piece 7 M5: MELEE_ATTACK2 (`CDPClient::SendMeleeAttack2`), the air attack. */
  sendMeleeAttack2(message: number, targetId: number): void {
    this.playingCache()?.send(encodeMeleeAttack2(message, serverIdOf(targetId)));
  }

  /** The client's SNAPSHOT with one DESTPOS (`CDPClient::SendSnapshot`): a click-to-move. Sent only while playing. */
  sendDestPos(pos: Vec3, forward: boolean): void {
    this.playingCache()?.send(encodeDestPos(pos, forward));
  }

  /**
   * SETTARGET (`CDPClient::SendSetTarget`, `Neuz/DPClient.cpp:9886`): `clear` 1 releases the target, 2 focuses it
   * (`NULL_ID` with 2 clears the focus). Sent only while playing. A raised pet the browser made goes as its `GetId()`,
   * `NULL_ID` (`serverIdOf`, pets R1), as it does to DOUSEITEM, PLAYERSETDESTOBJ and USESKILL; and (pets review) to
   * GETDESTOBJ, MELEE_ATTACK, MELEE_ATTACK2, MAGIC_ATTACK, RANGE_ATTACK and SFX_ID. The other senders take an item, a
   * player id, the own mover, or an NPC chosen from a menu entry the pets' character keys do not have.
   */
  sendSetTarget(targetId: number, clear: 1 | 2): void {
    this.playingCache()?.send(encodeSetTarget(serverIdOf(targetId), clear));
  }

  /**
   * PLAYERSETDESTOBJ (`CDPClient::SendPlayerDestObj`, `Neuz/DPClient.cpp:10923`): the object to walk to and the range to
   * stop at (0 for a melee attack). Sent only while playing.
   */
  sendDestObj(targetId: number, range: number): void {
    this.playingCache()?.send(encodePlayerSetDestObj(serverIdOf(targetId), range));
  }

  /**
   * MELEE_ATTACK (`CDPClient::SendMeleeAttack`, `Neuz/DPClient.cpp:9819`): the `OBJMSG_ATK*`, the target, and the held
   * item's `fAttackSpeed` as the server compares it. Sent only while playing.
   */
  sendMeleeAttack(message: number, targetId: number, attackSpeed: number): void {
    this.onOwnAttack?.();
    this.playingCache()?.send(encodeMeleeAttack(message, serverIdOf(targetId), attackSpeed));
  }

  /** MAGIC_ATTACK (`CDPClient::SendMagicAttack`, `DPClient.cpp:9841`): the wand's shot. Sent only while playing. */
  sendMagicAttack(targetId: number, power: number, sfxHitId: number): void {
    this.onOwnAttack?.();
    this.playingCache()?.send(encodeMagicAttack(serverIdOf(targetId), power, sfxHitId));
  }

  /** RANGE_ATTACK (`CDPClient::SendRangeAttack`, `DPClient.cpp:9848`): the bow's shot. Sent only while playing. */
  sendRangeAttack(targetId: number, power: number, sfxHitId: number): void {
    this.onOwnAttack?.();
    this.playingCache()?.send(encodeRangeAttack(serverIdOf(targetId), power, sfxHitId));
  }

  /**
   * 2026-11-17 (view-equip-options): the own player's melee, wand or bow attack or skill is being sent, where Neuz calls
   * `PlayCombatMusic` (MoverMove.cpp:94, :210, :226; MoverSkill.cpp:3470): the Option window's Battle Music.
   */
  onOwnAttack?: () => void;

  /** SFX_ID (`CDPClient::SendSfxID`, `DPClient.cpp:9876`): a missile of the own player's. Sent only while playing. */
  sendSfxId(targetId: number, sfxHitId: number, type: number, skill?: number, maxDmgCnt?: number): void {
    this.playingCache()?.send(encodeSfxId(serverIdOf(targetId), sfxHitId, type, skill, maxDmgCnt));
  }

  /** SFX_HIT (`CDPClient::SendSfxHit`, `DPClient.cpp:11230`): a missile landed. Sent only while playing. */
  sendSfxHit(sfxHitId: number, power: number, skill: number, attackerId: number, dmgCnt = 0, dmgAngle = 0, dmgPower = 0): void {
    this.playingCache()?.send(encodeSfxHit(sfxHitId, power, skill, attackerId, dmgCnt, dmgAngle, dmgPower));
  }

  /** SFX_CLEAR (`CDPClient::SendSfxClear`, `DPClient.cpp:11238`): a missile lost. Sent only while playing. */
  sendSfxClear(sfxHitId: number, moverId: number): void {
    this.playingCache()?.send(encodeSfxClear(sfxHitId, moverId));
  }

  /**
   * GETDESTOBJ (`CDPClient::SendGetDestObj`, `Neuz/DPClient.cpp:10941`): the answer to QUERYGETDESTOBJ, with the object
   * ID the query named and the player's own destination. Sent only while playing. 2026-11-09 (pets review): a raised
   * pet the browser made goes as its `GetId()`, `NULL_ID` (`serverIdOf`), as the fight's packets send their target.
   */
  sendGetDestObj(fromId: number, destId: number): void {
    this.playingCache()?.send(encodeGetDestObj(fromId, serverIdOf(destId)));
  }

  /** REVIVAL_TO_LODESTAR (`CDPClient::SendHdr`, `Neuz/DPClient.cpp:11253`): revive at the lodestar. Sent only while playing. */
  sendRevivalToLodestar(): void {
    this.playingCache()?.send(encodeRevivalToLodestar());
  }

  /**
   * 2026-12-02 (resurrection-confirm): RESURRECTION_OK and RESURRECTION_CANCEL (`CDPClient::SendResurrectionOK` / `Cancel`,
   * `Neuz/DPClient.cpp:15403-15413`): the Yes or the No of the resurrection's confirm box. Sent only while playing.
   */
  sendResurrectionOk(): void {
    this.playingCache()?.send(encodeResurrectionOk());
  }

  sendResurrectionCancel(): void {
    this.playingCache()?.send(encodeResurrectionCancel());
  }

  /**
   * MODIFY_STATUS (`CDPClient::SendModifyStatus`, `Neuz/DPClient.cpp:16652`): the stat points to add to STR, STA, DEX and
   * INT. Sent only while playing.
   */
  sendModifyStatus(counts: { str: number; sta: number; dex: number; int: number }): void {
    this.playingCache()?.send(encodeModifyStatus(counts));
  }

  // The skill and task-bar packets (milestone 2). Their encoders throw a ProtocolError for a value the server's own bounds
  // would drop without a reply (an index outside m_aJobSkill, a slot outside the bars, more than 5 queue entries): the
  // callers pass only the player's own skill slots and the bars' fixed grid, and never call these from a packet's
  // handling (`guarded`), where a throw would end the session as the server's fault.

  /**
   * USESKILL (`CDPClient::SendUseSkill`, `Neuz/DPClient.cpp:9855`): the index of the skill in `m_aJobSkill` (0-44), the
   * target, `SUT_NORMAL` 0 (a bar slot) or `SUT_QUEUESTART` 1 (the action slot), and the Ctrl key. Sent only while playing.
   */
  sendUseSkill(index: number, targetId: number, useType: 0 | 1, control = false): void {
    this.onOwnAttack?.();
    this.playingCache()?.send(encodeUseSkill(index, serverIdOf(targetId), useType, control));
  }

  /**
   * 2026-11-30 (blinkpool): TELESKILL (`CDPClient::SendTeleSkill`, `Neuz/DPClient.cpp:9840-9845`): the D3D point Blinkpool
   * blinks the player to, at the hit of the Blinkpool the server began. Sent only while playing.
   */
  sendTeleSkill(pos: Vec3): void {
    this.playingCache()?.send(encodeTeleSkill(pos));
  }

  /**
   * DOUSESKILLPOINT (`CDPClient::SendDoUseSkillPoint`, `Neuz/DPClient.cpp:9710`): the 45 slots, the player's own skill IDs
   * with the levels the skill window set. Sent only while playing.
   */
  sendDoUseSkillPoint(skills: readonly SkillSlot[]): void {
    this.playingCache()?.send(encodeDoUseSkillPoint(skills));
  }

  /**
   * ADDITEMTASKBAR (`CDPClient::SendAddItemTaskBar`, `Neuz/DPClient.cpp:11014`): `shortcut` into slot `slot` (0-8) of item
   * bar `bar` (0-7). Sent only while playing.
   */
  sendAddItemTaskBar(bar: number, slot: number, shortcut: Shortcut): void {
    this.playingCache()?.send(encodeAddItemTaskBar(bar, slot, shortcut));
  }

  /** ADDAPPLETTASKBAR (`CDPClient::SendAddAppletTaskBar`, `Neuz/DPClient.cpp:11002`): `shortcut` into applet slot `slot`. */
  sendAddAppletTaskBar(slot: number, shortcut: Shortcut): void {
    this.playingCache()?.send(encodeAddAppletTaskBar(slot, shortcut));
  }

  /** REMOVEAPPLETTASKBAR (`CDPClient::SendRemoveAppletTaskBar`, `Neuz/DPClient.cpp:10996`): applet slot `slot` emptied. */
  sendRemoveAppletTaskBar(slot: number): void {
    this.playingCache()?.send(encodeRemoveAppletTaskBar(slot));
  }

  /** REMOVEITEMTASKBAR (`CDPClient::SendRemoveItemTaskBar`, `Neuz/DPClient.cpp:11008`): slot `slot` of item bar `bar` emptied. Sent only while playing. */
  sendRemoveItemTaskBar(bar: number, slot: number): void {
    this.playingCache()?.send(encodeRemoveItemTaskBar(bar, slot));
  }

  /**
   * SKILLTASKBAR (`CDPClient::SendSkillTaskBar`, `Neuz/DPClient.cpp:10972`): the action slot's 5 slots, `queue[i]` slot `i`
   * (null, or left out, for an empty one). Sent only while playing.
   */
  sendSkillTaskBar(queue: ReadonlyArray<Shortcut | null>): void {
    this.playingCache()?.send(encodeSkillTaskBar(queue));
  }

  /** ENDSKILLQUEUE (`CDPClient::SendEndSkillQueue`, `Neuz/DPClient.cpp:15819`): stop the action slot's chain. Sent only while playing. */
  sendEndSkillQueue(): void {
    this.playingCache()?.send(encodeEndSkillQueue());
  }

  /**
   * Counts `count` drawing events the world dropped untaken (`WorldChanges.dropped`), named once in the console as the
   * session names what its bundles lose; the world screen names it on the overlay.
   */
  countDroppedEvents(count: number): void {
    if (count <= 0) return;
    this.stats.droppedEvents += count;
    this.warnOnce('dropped', 'drawing events of the messages were dropped untaken (the page was hidden for a long time)');
  }

  /**
   * The player leaves the world: closes the cache and login connections, as Neuz does after logging out (the world
   * server saves the character when the cache server reports the closed connection). No event follows, and nothing
   * that arrives or runs later does anything.
   */
  leave(): void {
    this.close();
  }

  /** Read through a getter, so that a check after an `await` is not narrowed away from what `leave` did meanwhile. */
  private get over(): boolean {
    return this.phase === 'over';
  }

  private playingCache(): PacketChannel | undefined {
    return this.phase === 'playing' ? this.cache : undefined;
  }

  /** The text for a channel that closed: the gateway's own cause, else the step's message. */
  private closedText(code: number, awaitingJoin = false): string {
    if (GATEWAY_CAUSES.has(code)) return closeText(code);
    return awaitingJoin ? JOIN_CLOSED_TEXT : LOST_TEXT;
  }

  private onLoginPacket(body: Uint8Array): void {
    const message = decodeLoginMessage(body);
    switch (message.type) {
      case 'preJoin':
        // CDPLoginClient::OnPreJoin (Neuz/DPLoginClient.cpp:204): the answer is the cue for JOIN.
        if (this.phase !== 'preJoin' || this.cache === undefined || this.joinPacket === undefined) break;
        this.cache.send(this.joinPacket);
        this.phase = 'join';
        this.startTimer(JOIN_TIMEOUT_MS);
        break;
      case 'error':
        this.end(errorText(message.code));
        break;
      case 'unknown':
        this.warnOnce(`login ${message.packetType}`, `unknown login-server packet ${hex(message.packetType, 8)}`);
        break;
      // Known packets that nothing in the world needs.
      case 'playerList':
      case 'cacheAddr':
      case 'queryTickCount':
      case 'ping':
      case 'oneHourNotify':
      case 'loginNumPad':
      case 'loginProtect':
        break;
    }
  }

  private onCachePacket(body: Uint8Array): void {
    let packet: ReturnType<typeof decodeWorldPacket>;
    try { packet = decodeWorldPacket(body); }
    catch (error) {
      if (error instanceof ProtocolError && body.byteLength >= 4 && new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(0, true) === 0xff00d4) {
        this.stats.mismatched++; this.warnOnce('whisper', 'Ignored a malformed whisper packet.'); return;
      }
      throw error;
    }
    switch (packet.type) {
      case 'definedText':
      case 'guild':
      case 'system':
      case 'whisper':
        if (this.phase === 'playing') this.notify({ type: 'messages', messages: [{ objectId: NULL_ID, type: packet.type === 'guild' ? 0xffffff39 : packet.type === 'system' ? 0xff00ed : packet.type === 'definedText' ? 0xff00ec : 0xff00d4, value: packet }] });
        break;
      // 2026-11-10: the core's answers to /count and /ip, and /system's notice
      case 'playerCount':
      case 'playerAddr':
      case 'systemNotice':
        if (this.phase === 'playing') this.notify({ type: 'messages', messages: [{ objectId: NULL_ID, type: packet.type === 'playerCount' ? PacketType.GETPLAYERCOUNT : packet.type === 'playerAddr' ? PacketType.GETPLAYERADDR : PacketType.SYSTEM, value: packet }] });
        break;
      case 'setPlayerName':
        // 2026-11-05: the name change's answer, a packet of its own, handed on as the direct chat packets are
        if (this.phase === 'playing') {
          this.notify({ type: 'messages', messages: [{ objectId: NULL_ID, type: PacketType.QUERYSETPLAYERNAME, value: packet }] });
        }
        break;
      case 'errorParty':
      case 'updatePlayerData':
      case 'playerLogout':
      case 'block': {
        // Piece 7 M4: the core's direct party packets ([R §1.2]), handed on as the direct chat packets are
        const type = packet.type === 'errorParty' ? PacketType.ERRORPARTY : packet.type === 'updatePlayerData'
          ? PacketType.UPDATE_PLAYER_DATA : packet.type === 'playerLogout' ? PacketType.LOGOUT : PacketType.BLOCK;
        if (this.phase === 'playing') this.notify({ type: 'messages', messages: [{ objectId: NULL_ID, type, value: packet }] });
        break;
      }
      case 'friendJoin':
      case 'friendLogout':
      case 'friendStates':
      case 'friendState':
      case 'friendIntercept':
      case 'friendNoIntercept':
      case 'friendNameNotFound':
      case 'friendRemovedState':
      case 'friendNameRequest': // 2026-12-07 (mobile-fixes-1207)
      case 'say':
        // 2026-11-10: the core's messenger packets and SAY, handed on as the direct chat packets are
        if (this.phase === 'playing') {
          this.notify({ type: 'messages', messages: [{ objectId: NULL_ID, type: friendPacketTypeOf(packet), value: packet }] });
        }
        break;
      case 'guildWhole':
      case 'guildMemberAdded':
      case 'guildMemberRemoved':
      case 'guildMemberLevel':
      case 'guildClass':
      case 'guildMasterChanged':
      case 'guildNickname':
      case 'guildMemberLogin':
      case 'guildGameJoin':
      case 'guildError':
      case 'guildSetName':
      case 'guildMsgControl':
        // 2026-11-10: the core's guild packets, handed on as the friends' are (guild research §4). GUILD_GAMEJOIN comes
        // before the world's JOIN (CGuildMng::AddConnection) and is dropped then; V15 makes no use of it.
        if (this.phase === 'playing') {
          this.notify({ type: 'messages', messages: [{ objectId: NULL_ID, type: guildPacketTypeOf(packet as GuildDirectMessage), value: packet as GuildDirectMessage }] });
        }
        break;
      case 'keepAlive':
        // CDPClient::OnKeepAlive (Neuz/DPClient.cpp:961): answered at once, from the callback.
        this.cache?.send(encodeWorldKeepAlive());
        break;
      case 'error':
        this.end(errorText(packet.code));
        break;
      case 'replace':
        if (this.phase === 'playing' || this.phase === 'transition') {
          const value = { type: 'replace', worldId: packet.worldId, pos: replacePosition(body) } as const;
          this.dispatchMessages([{ objectId: NULL_ID, type: MessageType.REPLACE, value }], NULL_ID);
        }
        break;
      case 'join':
        // CDPClient::OnJoin (:897) is OnSnapshot for the first bundle. A later bundle typed JOIN (`CAr::ReelIn` after a JOIN over 16 KB) is an ordinary one.
        if (this.phase === 'join' || this.phase === 'playing' || this.phase === 'transition') this.onBundle(body);
        break;
      case 'snapshot':
        if (this.phase === 'playing' || this.phase === 'transition') this.onBundle(body);
        break;
      case 'unknown':
        this.stats.unknownPackets++;
        this.warnOnce(`packet ${packet.packetType}`, `unknown game-server packet ${hex(packet.packetType, 8)}`);
        break;
    }
  }

  /** A JOIN or SNAPSHOT bundle: the first one, while `join` is awaited, enters the world. */
  private onBundle(body: Uint8Array): void {
    const bundle = readBundle(body, WORLD_READERS);
    this.count(bundle);
    const { messages } = bundle;
    // The first bundle names the world and the position (`info`); without that the session cannot start.
    const entering = this.phase === 'join';
    const info = entering ? worldReadInfo(messages) : undefined;
    if (entering) {
      if (info === undefined) {
        console.warn('the JOIN bundle has no WORLD_READINFO');
        this.end(BAD_DATA_TEXT);
        return;
      }
      this.worldId = info.worldId;
    }
    if (info !== undefined) {
      this.stopTimer();
      this.phase = 'playing';
      const split = messages.findIndex(m => m.value.type === 'replace' && m.value.worldId !== this.worldId);
      this.notify({ type: 'entered', worldId: info.worldId, pos: info.pos, playerObjectId: bundle.playerObjectId,
        messages: split < 0 ? messages : messages.slice(0, split) });
      if (split >= 0) this.dispatchMessages(messages.slice(split), bundle.playerObjectId);
    } else {
      this.dispatchMessages(messages, bundle.playerObjectId);
    }
  }

  /** Native AddReplace is flushed before AddAddObj; the own mover may arrive in a later snapshot. */
  private dispatchMessages(messages: BundleMessage<WorldMessage>[], playerObjectId: number): void {
    let batch: BundleMessage<WorldMessage>[] = [];
    const flush = () => {
      if (batch.length === 0 || this.over) return;
      const destination = this.destination;
      if (destination === undefined) this.notify({ type: 'messages', messages: batch });
      else {
        if (destination.messages.length + batch.length > MAX_TRANSITION_MESSAGES) { this.end(BAD_DATA_TEXT); return; }
        destination.messages.push(...batch);
        if (destination.messages.some(m => m.value.type === 'addMover' && m.value.mover.player?.self === true)) {
          this.destination = undefined;
          this.stopTimer();
          this.phase = 'playing';
          this.notify({ type: 'entered', worldId: this.worldId, pos: destination.pos, playerObjectId, messages: destination.messages });
        }
      }
      batch = [];
    };
    for (const message of messages) {
      if (this.over) return;
      const value = message.value;
      if (value.type === 'replace' && value.worldId !== this.worldId) {
        flush();
        if (this.over) return;
        if (value.worldId === 0 || value.worldId === NULL_ID || !value.pos.every(Number.isFinite)) {
          this.end(BAD_DATA_TEXT); return;
        }
        this.worldId = value.worldId;
        this.destination = { pos: value.pos, messages: [] };
        this.phase = 'transition';
        this.startTimer(JOIN_TIMEOUT_MS);
        this.notify({ type: 'transition', worldId: value.worldId, pos: value.pos });
      } else batch.push(message);
    }
    flush();
  }

  /**
   * Counts a bundle and names, once each, the types the reader could not make sense of. An own ADD_OBJ whose inventory
   * could not be read is kept, its numbers being good, and counted as a mismatch all the same (Ruling R1).
   */
  private count(bundle: BundleResult<WorldMessage>): void {
    this.stats.bundles++;
    if (bundle.indexed) this.stats.indexed++;
    this.stats.skipped += bundle.skipped.length;
    this.stats.mismatched += bundle.mismatched.length;
    for (const type of bundle.mismatched) {
      this.warnOnce(`type ${type}`, `message type ${hex(type, 4)} did not end where the bundle's table of contents says; its messages are dropped`);
    }
    for (const { value } of bundle.messages) {
      const error = value.type === 'addMover' ? value.mover.player?.own?.inventoryError ?? null : null;
      if (error === null) continue;
      this.stats.mismatched++;
      this.warnOnce('inventory', `the own character's inventory could not be read (${error}); the rest of its ADD_OBJ is kept`);
    }
    if (bundle.stoppedAt !== null) {
      this.warnOnce(`type ${bundle.stoppedAt}`, `a bundle without a table of contents stopped at message type ${hex(bundle.stoppedAt, 4)}; the rest of it is dropped`);
    }
  }

  private warnOnce(key: string, text: string): void {
    if (this.warned.has(key)) return;
    this.warned.add(key);
    console.warn(text);
  }

  /**
   * Tells the listener. A listener that throws is its own bug, not the server's: it is logged and the session carries
   * on, so the throw cannot escape the channel callback this runs in, nor be taken for a bad packet.
   */
  private notify(event: WorldEvent): void {
    try {
      this.emit(event);
    } catch (error) {
      console.error(`a world listener threw on a ${event.type} event:`, error);
    }
  }

  /** Runs the handling of one packet; whatever it throws (a body or table the readers reject) ends the session instead of escaping the channel's callback. */
  private guarded(handle: () => void): void {
    try {
      handle();
    } catch (error) {
      // A ProtocolError message holds offsets and lengths, never packet contents.
      console.warn('could not process a server packet:', error instanceof Error ? error.message : String(error));
      this.end(BAD_DATA_TEXT);
    }
  }

  private startTimer(ms: number): void {
    this.stopTimer();
    this.timer = this.clock.setTimeout(() => {
      this.timer = undefined;
      this.end(TIMEOUT_TEXT);
    }, ms);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    this.timer = undefined;
  }

  /** Sets the next PING to the login server, 10 s from now; each one sets the next (`CDPLoginClient`'s `m_timer`, as in `LoginFlow`). */
  private startPing(): void {
    this.pingTimer = this.clock.setTimeout(() => {
      this.pingTimer = undefined;
      this.entry.login.send(encodePing(this.clock.now()));
      this.startPing();
    }, PING_INTERVAL_MS);
  }

  /** Closes both connections and stops the timers, once; whatever the channels report afterwards is ignored. */
  private close(): void {
    if (this.over) return;
    this.phase = 'over';
    this.destination = undefined;
    this.joinPacket = undefined; // it holds the password hash (Piece 6 M3)
    this.stopTimer();
    this.link?.stop();
    if (this.pingTimer !== undefined) this.clock.clearTimeout(this.pingTimer);
    this.pingTimer = undefined;
    this.cache?.close();
    this.entry.login.close();
  }

  /** Ends the session with the text to show. Everything is closed first, so a screen that reacts by starting over finds nothing open. */
  private end(message: string, code?: number): void {
    if (this.over) return;
    this.closeCode = code;
    this.close();
    this.notify({ type: 'ended', message });
  }
}
