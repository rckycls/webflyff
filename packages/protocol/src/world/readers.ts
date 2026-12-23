import { BANK_READERS } from './bank';
import { GUILD_BANK_READERS } from './guildBank';
import { POCKET_READERS } from './pocket'; // 2026-11-17 (extra bag)
import { HOUSING_READERS } from './housing';
import { GUILD_HOUSE_READERS } from './guildHouse';
import { LORD_READERS } from './lord';
import { HONOR_READERS } from './honor';
import { HP_LAYER_READERS } from './hpLayer';
import { RUN_SPEED_READERS } from './runSpeed';
import { PET_FILTER_SAVED_READERS } from './petFilterSaved'; // custom (owner 2026-12-03)
import { CRAFT_CARD_READERS } from './craftCard'; // custom (owner 2026-11-19)
import { CRAFT_ACCESSORY_READERS } from './craftAccessory'; // custom (owner 2026-12-23)
import { PARTY_FINDER_READERS } from './partyFinder'; // custom (owner 2026-11-30)
import { GUILD_FINDER_READERS } from './guildFinder'; // custom (owner 2026-11-30)
import { GUILD_BUFF_READERS } from './guildBuff'; // custom (owner 2026-12-15)
import { STALL_READERS } from './stall'; // custom (owner 2026-12-16)
import { SHOP_BUYBACK_READERS } from './shopBuyback'; // custom (owner 2026-12-01)
import { ASSIST_READERS } from './assist'; // custom (owner 2026-12-02)
import { DUNGEON_READERS } from './dungeon'; // custom (owner 2026-12-01)
import { HIDESEEK_READERS } from './hideSeek'; // custom (owner 2026-12-07)
import { XMAS_READERS } from './xmas'; // custom (owner 2026-12-12/13)
import { CASE_READERS } from './cases'; // custom (owner 2026-12-19)
import { ARENA_READERS } from './arena'; // custom (owner 2026-12-17)
import { TAX_READERS } from './tax';
import { GUILD_COMBAT_READERS } from './guildCombat';
import { POST_READERS } from './post';
import { COUPLE_READERS } from './couple'; // 2026-11-15 (social)
import { DUEL_READERS } from './duel'; // 2026-11-15 (social)
import { QUERY_EQUIP_READERS } from './queryEquip'; // 2026-11-17 (view-equip-options)
import type { MessageReader } from '../bundle';
import { MessageType } from '../constants';
import { readAddObj } from './addObj';
import { readChat, readShout, readReturnSay, readSocial, readGmChat } from './chat';
import { readNpcScript } from './npc';
import { readCreateSfxAllow, readMagicAttack, readRangeAttack } from './combat';
import { readSetJobSkill, readSetNearJobSkill } from './jobs';
import { readShop } from './shop';
import { readCreateItem, readUpdateItem, readUpdateItemEx, readMoveItem, readEquipItem } from './items';
import {
  readRemoveAllSkillInfluence, readRemoveSkillInfluence, readResetDestParam, readResetDestParamSync, readSetDestParam,
  readResistSmMode, readSetSkillState, readSetStun, readSmMode, readSmModeAll,
} from './buffs';
import {
  readCorrReq, readDamage, readDefinedText, readDefinedText1, readMeleeAttack, readMonsterProp, readMoverDeath,
  readQueryGetDestObj, readResurrection, readResurrectionMessage, readRevival, readRevivalLodestar, readSetExperience,
  readSetGrowthLearningPoint, readSetLevel, readSetPointParam, readSetState,
} from './combat';
import { readEnvironmentSetting } from './environment';
import { readVipBagUses, readVipInventorySort, VIP_BAG_USES, VIP_INVENTORY_SORT } from './vipBag'; // 2026-11-19 (VIP perks)
import {
  readDestAngle, readDestPos, readMotion, readMoverAngle, readMoverBehavior, readMoverCorr, readMoverMoved,
  readSetDestObj, readSetSpeedFactor,
} from './movement';
import { readDelObj, readReplace, readSetPos, readSetPosAngle, readWorldReadInfo } from './place';
import {
  readClearUseSkill, readCreateSfxObj, readDoApplySkill, readDoUseSkillPoint, readEndSkillQueue, readInitSkillPoint, readSetActionPoint,
  readUseSkill,
} from './skills';
import {
  readQuestChecked, readQuestHelperNpcPos, readQuestTextTime, readRemoveQuest, readSetQuest,
} from './quest';
import { readPlayMusic, readPlaySound } from './sound';
import { readTaskBar } from './taskBar';
import {
  readErrorParty, readMyPartyName, readPartyChangeLeader, readPartyChangeName, readPartyChangeTroup, readPartyExp,
  readPartyExpMode, readPartyItemMode, readPartyMapInfo, readPartyMember, readPartyRequest, readPartyRequestCancel,
  readPartySkillBlitz, readPartySkillCall, readPartySkillRetreat, readPartySkillSphereCircle, readSetPartyMemberParam,
  readSetPartyMode,
} from './party';
import { readQueryPlayerData } from './playerData';
import {
  FriendMessageType, readFriendAdded, readFriendError, readFriendGameJoin, readFriendRemoved, readFriendRequest,
  readFriendRequestCancel,
} from './friends';
import { readReturnScrollAck, readStateMode } from './travel';
import {
  VendorMessageType, readChatting, readPVendorClose, readPVendorItemNum, readPVendorItems, readPVendorOpen,
  readRegisterPVendorItem, readUnregisterPVendorItem,
} from './vendor';
import { readCmdSetSkillLevel, readDisguise, readModifyMode, readNoDisguise, readServerText } from './gm';
import {
  readMeleeAttack2, readMoverBehavior2, readMoverCorr2, readMoverMoved2, readSendActMsg, readSetFuel,
} from './flight';
import { TRADE_READERS } from './trade';
import { GUILD_READERS } from './guild';
import type { WorldMessage } from './types';
import { readLegendSkillUpResult, readRemoveAttribute, readSmeltSafety, readUltimate } from './upgrade';
import { readAngel, readFlyffEvent, readSetLocalEvent } from './angel'; // 2026-11-10: Summon Angel
import { readSetCheerParam } from './motion'; // 2026-11-14: the Motion window
import { readChangeFace, readSexChange, readSummon } from './itemWindows';
import { readSetHair } from './beauty'; // 2026-11-15: the beauty shop
import {
  readMoverChangeSfx, readPetCall, readPetFeed, readPetLevelup, readPetMill, readPetRelease, readPetResurrectionResult,
  readPetSetExp, readPetState, readPetWhole, readSetPetName, readVisPetActivate,
} from './pets';

/**
 * The readers of the bundle messages the browser understands, by message type, for `readBundle`. Each copies
 * one `CDPClient::On*` handler that `CDPClient::OnSnapshot` (`Neuz/DPClient.cpp:366`) dispatches to.
 */
export const WORLD_READERS: ReadonlyMap<number, MessageReader<WorldMessage>> =
  new Map<number, MessageReader<WorldMessage>>([
    [MessageType.ADD_OBJ, readAddObj],
    // 2026-12-14 (chest-open): OnCommonPlace, under the control's id
    [MessageType.COMMONPLACE, r => ({ type: 'commonPlace', kind: r.u8() })],
    // Server calculated display values: gear, awakenings, sets, sockets and buffs.
    [0x8871, r => ({ type: 'profileStats', values: Array.from({ length: 14 }, () => r.i32()) })],
    // custom (owner 2026-11-19, VIP perks): the bag's new order after the VIP sort
    [VIP_INVENTORY_SORT, readVipInventorySort],
    // custom (owner 2026-12-09, vote-redeem): the bag buttons' uses left today
    [VIP_BAG_USES, readVipBagUses],
    [0x0069, r => readSocial(r, 'party')],
    [0x004f, readGmChat],
    // 2026-11-10: SNAPSHOTTYPE_TEXT with its state byte (it was read as an announcement without it, and lost)
    [MessageType.TEXT, readServerText],
    [0x0001, readChat],
    [0x00d0, readShout],
    [0x00a9, readReturnSay],
    [0x0024, readNpcScript],
    // the quests (MsgHdr.h:953, :1086, :1101, :1284, :1317)
    [0x00b0, readSetQuest],
    [0x003a, readRemoveQuest],
    [0x00ba, readQuestTextTime],
    [0x9400, readQuestHelperNpcPos],
    [0x8820, readQuestChecked],
    [0x0014, readShop],
    [0x0003, readCreateItem],
    [0x0004, readMoveItem],
    [0x0006, readEquipItem],
    [0x0018, readUpdateItem],
    [0x0140, readUpdateItemEx], // SNAPSHOTTYPE_UPDATE_ITEM_EX: the awakening (2026-11-05)
    [MessageType.MOVERMOVED, readMoverMoved],
    [MessageType.MOVERBEHAVIOR, readMoverBehavior],
    [MessageType.MOVERCORR, readMoverCorr],
    [MessageType.MOVERANGLE, readMoverAngle],
    [MessageType.DESTPOS, readDestPos],
    [MessageType.DESTANGLE, readDestAngle],
    [MessageType.MOVERSETDESTOBJ, readSetDestObj],
    [MessageType.SET_SPEED_FACTOR, readSetSpeedFactor], // 2026-12-07 (monster-fixes)
    [MessageType.MOTION, readMotion],
    [MessageType.SETPOS, readSetPos],
    [MessageType.SETPOSANGLE, readSetPosAngle],
    [MessageType.DEL_OBJ, readDelObj],
    [MessageType.WORLD_READINFO, readWorldReadInfo],
    [MessageType.REPLACE, readReplace],
    [MessageType.ENVIRONMENTALL, readEnvironmentSetting],
    [MessageType.MELEE_ATTACK, readMeleeAttack],
    // Piece 7 M2: the ranged attacks and the job change
    [MessageType.MAGIC_ATTACK, readMagicAttack],
    [MessageType.RANGE_ATTACK, readRangeAttack],
    [MessageType.CREATESFXALLOW, readCreateSfxAllow],
    // Piece 7 M3: the item cast and the Scroll of Return's answer
    [MessageType.STATEMODE, readStateMode],
    // 2026-11-10: the game masters' modes
    [MessageType.MODIFYMODE, readModifyMode],
    [MessageType.CMDSETSKILLLEVEL, readCmdSetSkillLevel],
    [MessageType.DISGUISE, readDisguise],
    [MessageType.NODISGUISE, readNoDisguise],
    // Piece 7 M5: flight
    [MessageType.MOVERMOVED2, readMoverMoved2],
    [MessageType.MOVERBEHAVIOR2, readMoverBehavior2],
    [MessageType.MOVERCORR2, readMoverCorr2],
    [MessageType.SETFUEL, readSetFuel],
    [MessageType.MELEE_ATTACK2, readMeleeAttack2],
    [MessageType.SENDACTMSG, readSendActMsg],
    [MessageType.RETURNSCORLL, readReturnScrollAck],
    // Piece 7 M2: the buffs
    [MessageType.SETSKILLSTATE, readSetSkillState],
    [MessageType.REMOVESKILLINFULENCE, readRemoveSkillInfluence],
    [MessageType.REMOVEALLSKILLINFULENCE, readRemoveAllSkillInfluence],
    [MessageType.SETDESTPARAM, readSetDestParam],
    [MessageType.RESETDESTPARAM, readResetDestParam],
    [MessageType.RESETDESTPARAM_SYNC, readResetDestParamSync],
    [MessageType.SETSTUN, readSetStun], // 2026-12-03 (skill-states)
    // Piece 7 M4: the party ([R §1.1]) and the player data's answer ([R §4])
    [MessageType.PARTYMEMBER, readPartyMember],
    [MessageType.PARTYREQEST, readPartyRequest],
    [MessageType.PARTYREQESTCANCEL, readPartyRequestCancel],
    [MessageType.PARTYEXP, readPartyExp],
    [MessageType.ADDPARTYCHANGELEADER, readPartyChangeLeader],
    [MessageType.PARTYCHANGETROUP, readPartyChangeTroup],
    [MessageType.PARTYCHANGENAME, readPartyChangeName],
    [MessageType.ADDPARTYNAME, readMyPartyName],
    [MessageType.PARTYCHANGEITEMMODE, readPartyItemMode],
    [MessageType.PARTYCHANGEEXPMODE, readPartyExpMode],
    [MessageType.SETPARTYMODE, readSetPartyMode],
    [MessageType.SET_PARTY_MEMBER_PARAM, readSetPartyMemberParam],
    [MessageType.PARTYMAPINFO, readPartyMapInfo],
    [MessageType.PARTYSKILL_CALL, readPartySkillCall],
    [MessageType.PARTYSKILL_BLITZ, readPartySkillBlitz],
    [MessageType.PARTYSKILL_RETREAT, readPartySkillRetreat],
    [MessageType.PARTYSKILL_SPHERECIRCLE, readPartySkillSphereCircle],
    [MessageType.ERRORPARTY, readErrorParty],
    [MessageType.QUERY_PLAYER_DATA, readQueryPlayerData],
    // 2026-11-10: the messenger (world/friends.ts)
    [FriendMessageType.ADDFRIENDGAMEJOIN, readFriendGameJoin],
    [FriendMessageType.ADDFRIEND, readFriendAdded],
    [FriendMessageType.ADDFRIENDREQEST, readFriendRequest],
    [FriendMessageType.ADDFRIENDCANCEL, readFriendRequestCancel],
    [FriendMessageType.REMOVEFRIEND, readFriendRemoved],
    [FriendMessageType.ADDFRIENDERROR, readFriendError],
    // 2026-11-10: the personal shop and its chat room (world/vendor.ts)
    [VendorMessageType.PVENDOR_OPEN, readPVendorOpen],
    [VendorMessageType.PVENDOR_CLOSE, readPVendorClose],
    [VendorMessageType.REGISTER_PVENDOR_ITEM, readRegisterPVendorItem],
    [VendorMessageType.UNREGISTER_PVENDOR_ITEM, readUnregisterPVendorItem],
    [VendorMessageType.PVENDOR_ITEM, readPVendorItems],
    [VendorMessageType.PVENDOR_ITEM_NUM, readPVendorItemNum],
    [VendorMessageType.CHATTING, readChatting],
    [MessageType.SET_JOB_SKILL, readSetJobSkill],
    [MessageType.SET_NEAR_JOB_SKILL, readSetNearJobSkill],
    [MessageType.DAMAGE, readDamage],
    [MessageType.MOVERDEATH, readMoverDeath],
    [MessageType.SETPOINTPARAM, readSetPointParam],
    [MessageType.SETEXPERIENCE, readSetExperience],
    [MessageType.SETLEVEL, readSetLevel],
    [MessageType.SET_GROWTH_LEARNING_POINT, readSetGrowthLearningPoint],
    [MessageType.SETSTATE, readSetState],
    [MessageType.CORRREQ, readCorrReq],
    [MessageType.REVIVAL, readRevival],
    [MessageType.REVIVAL_TO_LODESTAR, readRevivalLodestar],
    // 2026-12-02 (resurrection-confirm): an Assist's Resurrection, its question to the dead player and the rising
    [MessageType.RESURRECTION_MESSAGE, readResurrectionMessage],
    [MessageType.RESURRECTION, readResurrection],
    [MessageType.DEFINEDTEXT, readDefinedText],
    [MessageType.DEFINEDTEXT1, readDefinedText1],
    [MessageType.QUERYGETDESTOBJ, readQueryGetDestObj],
    [MessageType.MONSTERPROP, readMonsterProp],
    [MessageType.TASKBAR, readTaskBar],
    [MessageType.USESKILL, readUseSkill],
    [MessageType.DOAPPLYUSESKILL, readDoApplySkill],
    [MessageType.SM_MODE, readSmMode],
    [MessageType.SM_MODE_ALL, readSmModeAll],
    [MessageType.RESISTSMMODE, readResistSmMode],
    [MessageType.ULTIMATE, readUltimate],
    // 2026-11-30: the Hero skill level-up's answer
    [MessageType.LEGENDSKILLUP_RESULT, readLegendSkillUpResult],
    // 2026-11-10: the angel's EXP and the local events (Summon Angel)
    [MessageType.ANGEL, readAngel],
    [MessageType.FLYFF_EVENT, readFlyffEvent],
    [MessageType.SET_LOCAL_EVENT, readSetLocalEvent],
    [MessageType.SETCHEERPARAM, readSetCheerParam], // 2026-11-14: the Motion window's Cheer
    [MessageType.SMELT_SAFETY, readSmeltSafety],
    [MessageType.REMOVE_ATTRIBUTE, readRemoveAttribute], // 2026-11-11
    [MessageType.SUMMON, readSummon],
    [MessageType.SEX_CHANGE, readSexChange],
    [MessageType.CHANGEFACE, readChangeFace],
    [MessageType.SET_HAIR, readSetHair],
    [MessageType.CLEAR_USESKILL, readClearUseSkill],
    [MessageType.DOUSESKILLPOINT, readDoUseSkillPoint],
    [MessageType.INITSKILLPOINT, readInitSkillPoint],
    [MessageType.SETACTIONPOINT, readSetActionPoint],
    [MessageType.ENDSKILLQUEUE, readEndSkillQueue],
    [MessageType.CREATESFXOBJ, readCreateSfxObj],
    [MessageType.PLAYMUSIC, readPlayMusic],
    [MessageType.PLAYSOUND, readPlaySound],
    // 2026-11-09 (pets M0): the pets, kept and not yet used (world/pets.ts)
    [MessageType.PET_CALL, readPetCall],
    [MessageType.PET_RELEASE, readPetRelease],
    [MessageType.PET_LEVELUP, readPetLevelup],
    [MessageType.PET_SET_EXP, readPetSetExp],
    [MessageType.PET, readPetWhole],
    [MessageType.PET_STATE, readPetState],
    [MessageType.PET_FEED, readPetFeed],
    [MessageType.PET_MILL, readPetMill],
    [MessageType.QUE_PETRESURRECTION_RESULT, readPetResurrectionResult],
    [MessageType.SET_PET_NAME, readSetPetName],
    [MessageType.MOVER_CHANGESFX, readMoverChangeSfx],
    [MessageType.VISPET_ACTIVATE, readVisPetActivate],
    // 2026-11-10: the player trade (world/trade.ts)
    ...TRADE_READERS,
    // 2026-11-10: the guild (world/guild.ts)
    ...GUILD_READERS,
    // 2026-11-10: the bank and the post (world/bank.ts, world/post.ts)
    ...BANK_READERS,
    ...POCKET_READERS,
    // 2026-11-15: the guild bank (world/guildBank.ts)
    ...GUILD_BANK_READERS,
    // 2026-11-15: personal housing (world/housing.ts)
    ...HOUSING_READERS,
    // 2026-11-15: the guild house (world/guildHouse.ts)
    ...GUILD_HOUSE_READERS,
    ...POST_READERS,
    // 2026-11-11: the Lord system (world/lord.ts)
    ...LORD_READERS,
    // 2026-11-11: the honour titles (world/honor.ts)
    ...HONOR_READERS,
    // 2026-11-11: layered boss HP, a server addition (world/hpLayer.ts)
    ...HP_LAYER_READERS,
    // custom (owner 2026-12-19): another player's run (world/runSpeed.ts)
    ...RUN_SPEED_READERS,
    // custom (owner 2026-12-03, pet-filter-save): the account's saved Pet Filter (world/petFilterSaved.ts)
    ...PET_FILTER_SAVED_READERS,
    // custom (owner 2026-11-19): Bozman's Craft Card's answer (world/craftCard.ts)
    ...CRAFT_CARD_READERS,
    ...CRAFT_ACCESSORY_READERS, // custom (owner 2026-12-23): Bozman's Craft Accessory's answer (world/craftAccessory.ts)
    // custom (owner 2026-11-30): the own party's Public flag and the Party Finder's list (world/partyFinder.ts)
    ...PARTY_FINDER_READERS,
    // custom (owner 2026-11-30): the Guild Finder's list (world/guildFinder.ts)
    ...GUILD_FINDER_READERS,
    // custom (owner 2026-12-15): the guild buffs' state (world/guildBuff.ts)
    ...GUILD_BUFF_READERS,
    // custom (owner 2026-12-16): the vendor stall (world/stall.ts)
    ...STALL_READERS,
    // custom (owner 2026-12-01): the Shop Buyback list (world/shopBuyback.ts)
    ...SHOP_BUYBACK_READERS,
    // custom (owner 2026-12-02): Advance Assist's pair state (world/assist.ts)
    ...ASSIST_READERS,
    // custom (owner 2026-12-01): the daily dungeon's four snapshots (world/dungeon.ts)
    ...DUNGEON_READERS,
    // custom (owner 2026-12-07): Hide and Seek's state (world/hideSeek.ts)
    ...HIDESEEK_READERS,
    // custom (owner 2026-12-12/13): the Christmas exchange's board (world/xmas.ts)
    ...XMAS_READERS,
    ...CASE_READERS, // custom (owner 2026-12-19): case opening (world/cases.ts)
    // custom (owner 2026-12-17): Arena 6v6's snapshots (world/arena.ts)
    ...ARENA_READERS,
    // 2026-11-15: the tax rates, for the shop prices in item tooltips (world/tax.ts)
    ...TAX_READERS,
    // 2026-11-15 (social): the couple (world/couple.ts)
    ...COUPLE_READERS,
    // 2026-11-15 (social): the duels and ADDREGION (world/duel.ts)
    ...DUEL_READERS,
    // 2026-11-17 (view-equip-options): the View Equipment window's answer (world/queryEquip.ts)
    ...QUERY_EQUIP_READERS,
    // 2026-11-15: the Guild Siege snapshot (world/guildCombat.ts)
    ...GUILD_COMBAT_READERS,
  ]);
