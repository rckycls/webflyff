import { GAME_DATA_KEYS } from '@flyffweb/formats';
import type { WebItemProp, WebJob } from '@flyffweb/formats';
import { BAG_PLACES, DstParam, INVENTORY_SLOTS, NULL_ID, QS_END, isLockedPlace, usableBagSlots } from '@flyffweb/protocol';
import type { AddedMover, InitStat, InventoryItem, OwnQuest, PetData, SkillSlot, TaskBar, WorldMessage } from '@flyffweb/protocol';
import { GameDataMissingError } from './gameData';
import { IK3_EGG, PetLevel, petItemId } from './pets/raisedPet';
import { MAX_VIS } from './pets/buffPet';
import type { VisPet } from './pets/buffPet';
import { containerAdd, tradeConsent } from './trade/itemContainer';
import { BankBook } from './bank/bankBook';
import { PocketBook } from './pocket/pocketBook';
import type { ItemContainer, TradeSlot } from './trade/itemContainer';
import type { GameData } from './gameData';
import { Parts, ownWorn } from './render/looks';
import { equipmentPart } from './items/equipment';
import {
  Dst, FISTS, effectiveStats, equipAdjust, expNeeded, expPercentText, maxFatiguePoint, maxHitPoint, maxManaPoint, setDestParam,
} from './sim/params';
import { wornGearParams } from './sim/combatStats';
import type { Equipped, ParamAdjust, Stats } from './sim/params';

/**
 * What the screen should play for an own message, in the order Neuz does it:
 * - `levelUp`: the level rose from `from` to `to`, whatever the jump (`SetExperience` plays it once): the level-up
 *   effect and motion, the caption, and the chat line `TID_GAME_LEVELUP` when `chatLine` is true. Neuz prints that line
 *   only when `m_nDeathLevel < nLevel` (`MoverParam.cpp:1729`), tested before `OnSetExperience` stores the message's own
 *   death level (`DPClient.cpp:3390-3393`); `chatLine` is that test, so it is not `deathLevel` read after the message.
 * - `patternUp`: the level crossed a combo level (2, 8 or 12), and `level` is the first of them (see `patternUpLevel`).
 * - `refilled`: HP, MP and FP were set to their maxima (a level up, SETSTATE).
 * - `statsChanged`: SETSTATE replaced the stats and the stat points.
 * - `skillPointUp`: SETEXPERIENCE brought more skill points than there were: a second level-up effect and the caption
 *   `TID_GAME_SKILLPOINT_UP` (`OnSetExperience`, `DPClient.cpp:3394-3417`).
 * - `skillPointReset`: INITSKILLPOINT reset the skills (`OnInitSkillPoint`, `DPClient.cpp:14687-14728`): with `effect`,
 *   the points rose, which plays `XI_GEN_LEVEL_UP01` on the own player (and Neuz's level-up music, `BGM_IN_LEVELUP`: this
 *   client plays no sound); with `chatLine`, the chat line `TID_GAME_RECCURENCE`, which a skill with a level and no row in
 *   the catalog stops before, as it stops the levels' reset (`return`, :14701-14702).
 * - `died`: MOVERDEATH, the HP is 0.
 * - `revived`: REVIVAL or REVIVAL_TO_LODESTAR; 2026-12-02 (resurrection-confirm) RESURRECTION too, with `resurrection`.
 * - `resurrectionAsked`: 2026-12-02 (resurrection-confirm): RESURRECTION_MESSAGE, an Assist's Resurrection asks (the
 *   confirm box, `CWndResurrectionConfirm`).
 * - `quest`: the quests changed (Piece 7 M1; see `QuestChange`).
 */
export type OwnEvent =
  /** Piece 7 M5: the own flier's speed as the HUD shows it (`g_nFlySpeed`), once a flying step. */
  | { kind: 'speed'; shown: number }
  | { kind: 'levelUp'; from: number; to: number; chatLine: boolean }
  | { kind: 'patternUp'; level: 2 | 8 | 12 }
  | { kind: 'refilled' }
  | { kind: 'statsChanged' }
  | { kind: 'skillPointUp' }
  | { kind: 'skillPointReset'; effect: boolean; chatLine: boolean }
  | { kind: 'died' }
  | { kind: 'revived'; resurrection?: true }
  | { kind: 'resurrectionAsked' }
  | { kind: 'quest'; change: QuestChange }
  /**
   * Piece 7 M2: SET_JOB_SKILL changed the job (`OnSetChangeJob`, `DPClient.cpp:3600-3654`): the level-up effect and
   * music, and the chat line `TID_EVE_CHGJOB` with the job's name (`title`, `GetJobString`).
   */
  | { kind: 'jobChanged'; job: number; title: string }
  /** 2026-11-09 (pets R1): the own raised pet (`PetChange`). */
  | { kind: 'pet'; change: PetChange }
  /** 2026-11-09 (pets B1): the own buff pet (`VisPetChange`). */
  | { kind: 'visPet'; change: VisPetChange }
  /** 2026-11-10: a game master's /skilllevel set a skill's level (`OnCmdSetSkillLevel`): its chat line. */
  | { kind: 'skillLevelSet'; skill: number; level: number };

/**
 * 2026-11-09 (pets B1): what happened to the own buff pet (V15 `__PETVIS`):
 * - `activated`: VISPET_ACTIVATE named a pet item (`OnActivateVisPet`, `DPClient.cpp:19011-19023`): the buff pet window
 *   opens unless it is open;
 * - `deactivated`: it named none: the window closes (:19024-19028);
 * - `vis`: UPDATE_ITEM `UI_PETVIS_SIZE`, `UI_PETVIS_ITEM` or `UI_PETVIS_ITEMSWAP` changed a pet item's vis
 *   (`CMover::UpdateItem`, `MoverParam.cpp:3981-4012`), each playing `SND_INF_EQUIPACCESSORY` at the own player.
 */
export type VisPetChange =
  | { kind: 'activated' }
  | { kind: 'deactivated' }
  | { kind: 'vis' };

/** `time_null()` on the client: the clock's whole seconds (`time_t`). */
const wallSeconds = (): number => Math.floor(Date.now() / 1000);

/**
 * 2026-11-09 (pets R1): what happened to the own raised pet, for its status window (R2) and its boxes:
 * - `shown`: its mover was made (`CMover::ProcessPet`, `Mover.cpp:10862-10889`): the status window opens unless it is
 *   open; `levelup` is the flag it was made with (`m_pet.GetLevelup()`; `PF_PET_GET_AVAIL` hands the miracle window its
 *   two steps, `CreatePetSfx`, :11163-11173);
 * - `hidden`: its mover was deleted with no pet out (`ProcessPet`, :10900-10913): the status window closes;
 * - `released`: PET_RELEASE (`OnPetRelease`, `DPClient.cpp:16420-16448`): the status, miracle and food windows close;
 * - `changed`: PET, PET_STATE, PET_SET_EXP or PET_FEED changed its numbers, which the window draws;
 * - `hatchable`: PET_SET_EXP brought its EXP to the most, the box `TID_GAME_PETEGG_HATCH` (`OnPetSetExp`, :16514-16538);
 * - `lifeGained`: PET_STATE brought `count` more lives, the box `TID_GAME_PET_LIFE` (`OnPetState`, :16586-16594);
 * - `named`: SET_PET_NAME, the line `TID_GAME_NAME_PET_S00` (`OnSetPetName`, :18462-18466).
 */
export type PetChange =
  | { kind: 'shown'; levelup: number }
  | { kind: 'hidden' }
  | { kind: 'released' }
  | { kind: 'changed' }
  | { kind: 'hatchable' }
  | { kind: 'lifeGained'; count: number }
  | { kind: 'named' };

/** `MAX_PET_EGG_EXP` and `MAX_PET_EXP` (`_Common/pet.h:86-87`): the EXP of a full egg and of a full pet. */
const MAX_PET_EGG_EXP = 50000;
const MAX_PET_EXP = 100000;

/**
 * How a quest message changed the own quests (`CDPClient::OnSetQuest`, `DPClient.cpp:8444-8573`; `CMover::SetQuest`,
 * `MoverParam.cpp:3475-3577`; `OnRemoveQuest`, `:14633-14684`; `OnCheckedQuest`, `:19245-19250`):
 * - `started`: a new current quest (`BGM_EV_START`);
 * - `progress`: a known quest that has not ended, `before` and `after` (the lines compare them);
 * - `ended`: state 14, moved to the completed quests unless it repeats, and out of the checked ones (`BGM_EV_END`);
 * - `removed`: REMOVEQUEST -1 (`cancelled`) or 0;
 * - `listsChanged`: QUEST_CHECKED, or REMOVEQUEST 1 (all) or 2 (the completed list).
 */
export type QuestChange =
  | { kind: 'started'; quest: OwnQuest }
  | { kind: 'progress'; before: OwnQuest; after: OwnQuest }
  | { kind: 'ended'; quest: OwnQuest }
  | { kind: 'removed'; questId: number; cancelled: boolean }
  | { kind: 'listsChanged' };

/** `JTYPE_MASTER` and `JTYPE_HERO` (`Resource/defineJob.h:9-10`): the skills a reset of the skill points leaves. */
const JTYPE_MASTER = 5;
const JTYPE_HERO = 6;

/** `nPatLv` of `CMover::SetExperience` (`MoverParam.cpp:1741`): the levels where a Vagrant learns a new attack pattern. */
const PATTERN_LEVELS = [2, 8, 12] as const;

/** The task bar's action points go no higher (`CMover::ProcessActionPoint`, `Mover.cpp:3466-3467`). */
export const MAX_ACTION_POINT = 100;
/** `CMover::ProcessActionPoint` (`Mover.cpp:3442-3445`): the points rise once more than 3 s have gone, by 2 for each 3 s. */
const ACTION_POINT_MS = 3000;

/**
 * The loop of `SetExperience` (`MoverParam.cpp:1742-1750`): the first pattern level that the old level is below and the new
 * one reaches. It prints the chat line once and `break`s, so a jump over two of them (1 to 9) names only the first, and from
 * level 12 on (`m_nLevel >= nPatLv[2]`) there is none.
 */
function patternUpLevel(from: number, to: number): 2 | 8 | 12 | null {
  for (let i = 0; i < 3; i++) {
    const level = PATTERN_LEVELS[i]!;
    if (from < level && to >= level) return level;
    else if (from >= PATTERN_LEVELS[2]) break;
  }
  return null;
}

/**
 * The `nRate` of `OnRevivalLodestar` (`DPClient.cpp:3492-3499`, `__VER >= 9`): the tenths of the maximum it gives, to
 * any mover it names (the world's, `WorldState`, for the others).
 */
export function lodestarRate(level: number): number {
  if (level === 1) return 8;
  if (level === 2) return 6;
  if (level <= 5) return 5;
  if (level <= 10) return 4;
  return 3; // levels 11 to 15, and the `else` for the rest
}

/**
 * What the own character wears, from the lobby's item IDs, slotted as `looks.ts` slots them for drawing (`ownWorn`,
 * `CDPLoginClient::OnPlayerList`, `DPLoginClient.cpp:478-494`): the item of `PARTS_RWEAPON` is the weapon and the others
 * (a first right-hand weapon moved to the left hand included) are the rest, as `SetEquipDstParam` walks all of them. An ID
 * the item catalog lacks is skipped. 2026-11-30 (attack-speed): only for an own ADD_OBJ whose bag could not be read; else
 * `wornIn`, the World's own parts.
 */
function wornBy(equipment: readonly number[], data: GameData): Equipped {
  let weapon: WebItemProp | null = null;
  const armour: WebItemProp[] = [];
  for (const worn of ownWorn(equipment, data)) {
    const prop = data.itemProps.get(worn.itemId);
    if (prop === undefined) continue;
    if (worn.part === Parts.RWEAPON) weapon = prop;
    else armour.push(prop);
  }
  return { weapon, armour };
}

/**
 * 2026-11-30 (attack-speed): what the own character wears as the World has it: each part's bag object (`m_apIndex[
 * BAG_PLACES + part]`, `equipmentObjectIds`) and that object's item, the slots kept (two rings share a catalog part and
 * both add their parameters). The weapon is PARTS_RWEAPON's, the fists for none, as `GetActiveHandItemProp` reads
 * `m_Inventory.GetEquip( PARTS_RWEAPON )` for the active mover in Neuz and the World alike (`_Common/Mover.cpp:2951-2974`);
 * a Blade's left-hand sword (PARTS_LWEAPON) is with the rest. An object the bag lacks, or an item the catalog lacks, is none.
 */
function wornIn(equipmentObjectIds: readonly number[], inventory: ReadonlyMap<number, InventoryItem>, data: GameData): Equipped {
  const parts = equipmentObjectIds.map((id) => data.itemProps.get(inventory.get(id)?.itemId ?? -1));
  return {
    weapon: parts[Parts.RWEAPON] ?? null,
    armour: parts.filter((prop, at): prop is WebItemProp => prop !== undefined && at !== Parts.RWEAPON),
  };
}

/**
 * The own character's numbers: what `CMover` holds for `g_pPlayer` and the own-character handlers of `CDPClient` change.
 * It starts from the own ADD_OBJ (`CMover::Serialize` with METHOD_NONE, read into `AddedPlayer.own`) and the lobby's
 * equipment, and `apply` takes the messages about the own character one at a time.
 *
 * `stats` are the base stats the server sends (`m_nStr` and the others); the formulas read `effective()`, the stats as
 * `GetStr()` and the others give them with the worn items' parameters. `hp`, `mp` and `fp` are the current points
 * (`m_nHitPoint`, `m_nManaPoint`, `m_nFatiguePoint`); the maxima are computed (`maxHp`...).
 */
export class OwnState {
  /** The own mover's object ID, which a message names its mover by. */
  readonly objectId: number;
  /** `m_nJob`: SET_JOB_SKILL changes it (`changeJob`). */
  job: number;
  /** `GetSex()`: 0 male, 1 female; the item tooltip judges its SEX line by it (2026-11-05). */
  readonly sex: number;
  /** The job's row of `propJob.inc`, which the formulas read, and its name (`title`, `GetJobString`). */
  jobProp: WebJob;
  private levelNow: number;
  /** `m_nStr`, `m_nSta`, `m_nDex`, `m_nInt`: without the worn items and buffs. */
  stats: Stats;
  /** `m_nRemainGP`: the unspent stat points. */
  remainGP: number;
  hp: number;
  mp: number;
  fp: number;
  exp: bigint;
  /** `m_nSkillLevel`: the skill points earned in total; `m_nSkillPoint`: the unspent ones. */
  skillLevel: number;
  skillPoint: number;
  /** `m_nDeathExp` and `m_nDeathLevel`: the EXP and the level the character had when it last died. */
  deathExp: bigint;
  deathLevel: number;
  /** `m_aJobSkill`, 45 slots (a copy: the ADD_OBJ it came from stays as it was). */
  skills: SkillSlot[];
  /** The inventory by object ID (a copy); null when its part of the ADD_OBJ could not be read: `inventoryError` says why. */
  inventory: Map<number, InventoryItem> | null;
  inventorySlots: number[];
  readonly equipmentObjectIds: number[];
  /**
   * 2026-11-24 (vip-bag-slots): the bag's usable places (54 to 102), the server's number from the own ADD_OBJ (else the
   * letter's, bagSlots.ts). The places from it to 101 are locked: their items stay and can be taken out, but the
   * server's Add and UnEquip never use them and it refuses a move into one, so this client's copies of those do the same.
   */
  readonly bagLimit: number;
  /** Bumped when what the bag and the shop draw changes (an item, its count, id, level, name or flags). */
  inventoryRevision = 0;
  /**
   * 2026-11-09 (pets review): bumped when a raised pet's numbers change (PET_STATE, which the server sends about once a
   * second, PET_SET_EXP, PET_FEED, and the rest): what the pet windows and an open tooltip draw, not the bag's cells.
   */
  petRevision = 0;
  /** 2026-12-12 (lag batch 1): bumped when the current or completed quests change (the NPCs' markers are kept). */
  questRevision = 0;
  gold = 0;
  readonly inventoryError: string | null;
  /** The shortcut bars, once the TASKBAR message after the ADD_OBJ has come. */
  taskBar: TaskBar | null = null;
  /** `CMover::m_tmActionPoint` (`Mover.cpp:357`): when the action points last rose with the clock (ms); null before. */
  private actionPointAt: number | null = null;
  /** `m_aQuest` by id, `m_aCompleteQuest` and `m_aCheckedQuest` (copies). */
  readonly quests: Map<number, OwnQuest>;
  completedQuests: number[];
  checkedQuests: number[];
  private worn: Equipped;
  private adjust: ParamAdjust;
  /** Piece 7 M2: the live buffs' parameters (SETDESTPARAM less RESETDESTPARAM), by `DST_*`. */
  private readonly buffAdjust = new Map<number, number>();
  /**
   * 2026-12-03 (the Character window's combat rows): `m_adjParamAry` as Neuz holds it, in two parts. `loginGear` is what
   * `RedoEquip` gives the worn items at the own ADD_OBJ (sim/combatStats.ts `wornGearParams`: awakenings, cards, sets and
   * the set +N with the rest), made anew at each (`applyJoinBuffs`); `paramLedger` is the ADD_OBJ's buffs and every
   * SETDESTPARAM less every RESETDESTPARAM since, whole as the server sends them (the server's equips in the game come as
   * those too, `DoEquip`, MoverEquip.cpp:1772-1803). `buffAdjust` above stays as it was for the older numbers.
   */
  private loginGear: ReadonlyMap<number, number>;
  private readonly paramLedger = new Map<number, number>();
  /** Owner-only server display snapshot, refreshed after any stat change. */
  profileStats: readonly number[] | null = null;
  /**
   * 2026-11-09 (pets R1): the own player's `CMover::m_dwPetId`: the bag object id of the summoned raised pet's item, or
   * null for `NULL_ID`. The own ADD_OBJ brings it (`own.petSlot`; the server keeps it over a relog), PET_CALL sets it and
   * PET_RELEASE clears it (`OnPetCall`, `OnPetRelease`, `DPClient.cpp:16398-16448`).
   */
  petSlot: number | null;
  /** 2026-11-10 (bank-mail): the account's three banks (`m_Bank`, `m_dwGoldBank`, `m_idPlayerBank`, `m_nSlot`). */
  readonly bank: BankBook;
  /** 2026-11-17 (extra bag): the own three pockets (`m_Pocket`). */
  readonly pockets: PocketBook;
  /**
   * 2026-11-09 (pets B1): `m_objIdVisPet` and `m_oiEatPet` as VISPET_ACTIVATE sets them (`SetVisPetItem`, `SetEatPetId`,
   * `DPClient.cpp:19008-19009`): the bag object id of the buff pet item out and the server id of its mover; null for
   * `NULL_ID` (`HasActivatedVisPet`, `Mover.h:810`).
   */
  visPetSlot: number | null = null;
  eatPetId: number | null = null;
  /**
   * 2026-11-09 (pets B1): `m_vtmPetVis` of the bag's items as end times in `time_null()` seconds, by object id: the
   * seconds each had left as it came, added to the clock then (`CPiercing::Serialize`, `piercing.cpp:77-86`), so that a
   * vis's time counts down; UPDATE_ITEM's `UI_PETVIS_*` change them.
   */
  private readonly visEnds = new Map<number, number[]>();
  /**
   * 2026-11-15 (item tooltip gaps): each bag item's own end (`m_dwKeepTime`) in `time_null()` seconds, by object id: the
   * seconds it had left as it came, added to the clock then (`ObjSerialize.cpp:112-119`), or UI_KEEPTIME's minutes from
   * then (`MoverParam.cpp:4027-4032`); the tooltip's time left counts down from it.
   */
  private readonly keepEnds = new Map<number, number>();

  /**
   * 2026-11-05: the server's values of the own numbers before a world change, kept unless the new world sent its own: the
   * server sends HIGH_RATE_STATS only when they change (`CUser::Notify`), and these numbers are made anew from the next
   * world's ADD_OBJ, so without this the awakenings, sets and sockets were gone until a re-equip changed them.
   *
   * 2026-11-29 (owner, "the skill slots sometimes get emptied when I teleport"): the task bar too, as the world left had it
   * (the edits made there with it). The server sends TASKBAR at a log-in (`CUser::Open`, `WORLDSERVER/User.cpp:346`) and
   * after a skill reset, never on a world change (`CWorld::_replace`, `_Common/World.cpp:1612-1650`: REPLACE, then the
   * own ADD_OBJ), as Neuz's `CWndTaskBar` lives on over `OnReplace`; without this every bar, the phone's quick slots and
   * the action slot were drawn empty after a teleport to another world, until a relog.
   */
  keepServerStats(previous: OwnState | undefined): void {
    if (this.profileStats === null && previous?.profileStats != null) this.profileStats = previous.profileStats;
    if (this.taskBar === null && previous?.taskBar != null) this.taskBar = previous.taskBar;
  }

  /**
   * `CMover::ProcessActionPoint` (`Mover.cpp:3439-3475`) on the client, which `CMover::Process` runs for a living player
   * (:3977-3978) at `now` (ms): once more than 3 s have gone since the last rise, the task bar's action points
   * (`m_nActionPoint`) go up by `(int)( seconds / 3 * 2 )`, to 100 at most. The server raises its own the same way and
   * sends them (SETACTIONPOINT) only as the action slot's chain spends them, so without this the action slot's shade never
   * cleared on screen. The clock starts at the first call (Neuz: as the mover is made) and, as in Neuz, does not move
   * while the player is dead: the first call after a revival makes the time up at once.
   */
  processActionPoint(now: number): void {
    const at = this.actionPointAt;
    if (at === null) {
      this.actionPointAt = now;
      return;
    }
    if (now - at <= ACTION_POINT_MS) return;
    const bar = this.taskBar;
    if (bar !== null) {
      bar.actionPoint = Math.min(MAX_ACTION_POINT, bar.actionPoint + Math.trunc(((now - at) / ACTION_POINT_MS) * 2));
    }
    this.actionPointAt = now;
  }

  /**
   * One action point more, to 100: the own swing's first blow that landed (`dwState == OBJSTA_ATK1`, `CMover::OnAttackMelee`,
   * `MoverActEvent.cpp:1679-1685`).
   */
  earnActionPoint(): void {
    const bar = this.taskBar;
    if (bar !== null && bar.actionPoint < MAX_ACTION_POINT) bar.actionPoint++;
  }

  /**
   * `added` is the own ADD_OBJ (its HP is `m_nHitPoint`; its `player.own` the rest, the worn parts among them, which make
   * `equipped`) and `equipment` the lobby's item IDs of the character, which make it only when the ADD_OBJ's bag could
   * not be read (`wornBy`; 2026-11-30, attack-speed). Throws when `added` is not the own character's, and
   * a `GameDataMissingError` when the job table has no row for its job: the game files are older than the server's.
   * `repeats` tells a repeatable quest (the catalog's `repeat`), which an end never adds to the completed quests.
   * `clock` is `time_null()`, whole seconds (2026-11-09, pets B1: the buff pet's vis times).
   */
  constructor(
    private readonly data: GameData, added: AddedMover, equipment: readonly number[],
    private readonly repeats: (questId: number) => boolean = () => false,
    readonly clock: () => number = wallSeconds,
  ) {
    const player = added.player;
    const own = player?.own;
    if (player === undefined || own === null || own === undefined) {
      throw new Error(`mover ${added.objectId} is not the own character: its ADD_OBJ carries no own data`);
    }
    const jobProp = data.jobs[player.job];
    if (jobProp === undefined) throw new GameDataMissingError([`${GAME_DATA_KEYS.jobs} (job ${player.job})`]);
    this.objectId = added.objectId;
    this.job = player.job;
    this.sex = player.sex;
    this.jobProp = jobProp;
    this.levelNow = player.level;
    this.stats = { str: own.str, sta: own.sta, dex: own.dex, int: own.int };
    this.remainGP = own.remainGP;
    this.hp = added.hitPoint;
    this.mp = own.manaPoint;
    this.fp = own.fatiguePoint;
    this.exp = own.exp;
    this.skillLevel = own.skillLevel;
    this.skillPoint = own.skillPoint;
    this.deathExp = own.deathExp;
    this.deathLevel = own.deathLevel;
    this.skills = own.skills.map((slot) => ({ ...slot }));
    this.inventory = own.inventory === null ? null : new Map(own.inventory.map((item) => [item.objectId, { ...item }]));
    this.inventoryError = own.inventoryError;
    this.gold = own.gold ?? 0;
    this.quests = new Map((own.quests ?? []).map((quest) => [quest.id, { ...quest, kills: [...quest.kills] as [number, number] }]));
    this.completedQuests = [...(own.completedQuests ?? [])];
    this.checkedQuests = [...(own.checkedQuests ?? [])];
    // CWndInventory/RedoEquip(FALSE) reads m_Inventory.GetEquip(part), whose source is m_apIndex[BAG_PLACES + part].
    this.equipmentObjectIds = own.inventorySlots ? own.inventorySlots.slice(BAG_PLACES, INVENTORY_SLOTS) : [...player.equipmentObjectIds];
    // (with none read: the bag as the Database server moves an old save into the new size, places 42-101 slots 73-132)
    this.inventorySlots = own.inventorySlots ? [...own.inventorySlots] : Array.from({ length: INVENTORY_SLOTS }, (_, i) =>
      i < 42 ? i : i < BAG_PLACES ? i + 31 : this.equipmentObjectIds[i - BAG_PLACES] ?? 0xffffffff);
    this.bagLimit = usableBagSlots(own.bagLimit, player.authorization);
    // 2026-11-30 (attack-speed, owner's Blade: "Please wait a moment before attacking again." on every swing, the HP of
    // its target never moving): the hand and the rest are the ADD_OBJ's, the World's own (`wornIn`). They were the
    // character list's of the log-in, which the world screen hands to every entry, a world change's too: a weapon put
    // on or taken off since then was gone at the next world, and each MELEE_ATTACK carried the old hand's (or the
    // fists') `fAttackSpeed`, which `CDPSrvr::OnMeleeAttack` refuses (`__HACK_1023`, `WORLDSERVER/DPSrvr.cpp:2040-2047`).
    // The list arms it only when the ADD_OBJ brought no bag to read the parts in.
    this.worn = this.inventory !== null && this.equipmentObjectIds.length > 0
      ? wornIn(this.equipmentObjectIds, this.inventory, data) : wornBy(equipment, data);
    this.adjust = equipAdjust(this.worn);
    this.loginGear = this.wornGear();
    this.petSlot = own.petSlot ?? null;
    this.bank = new BankBook(own.bank);
    this.pockets = new PocketBook(own.pockets, this.clock());
    for (const item of this.inventory?.values() ?? []) this.keepVisEnds(item);
  }

  /**
   * 2026-11-09 (pets B1): `CMover::GetVisPetItem` (`Mover.h:808`): the bag item of `m_objIdVisPet`, undefined with no buff
   * pet out or no such item.
   */
  visPetItem(): InventoryItem | undefined {
    return this.visPetSlot === null ? undefined : this.inventory?.get(this.visPetSlot);
  }

  /** 2026-11-15: the own end (`m_dwKeepTime`, `time_null()` seconds) of the bag item `objectId`, undefined for none. */
  keepEndOf(objectId: number): number | undefined {
    return this.keepEnds.get(objectId);
  }

  /** 2026-11-09 (pets B1): the vis of the bag item `objectId` (its piercing list and end times), undefined for none. */
  visPetOf(objectId: number): VisPet | undefined {
    const item = this.inventory?.get(objectId);
    if (item === undefined) return undefined;
    return { piercing: item.piercing ?? [], ends: this.visEnds.get(objectId) ?? [] };
  }

  /**
   * 2026-11-09 (pets B1): the end times of an item that came (`CPiercing::Serialize`, `piercing.cpp:77-86`): the list
   * `SetVisKeepTimeSize` makes (at most `MAX_VIS`), each `tmTemp + time_null()` within the piercing list (`SetVisKeepTime`
   * sets no other, :163-169).
   */
  private keepVisEnds(item: InventoryItem): void {
    // 2026-11-15: and the item's own end (`m_dwKeepTime = time_null() + t`)
    if (item.keepTime === undefined) this.keepEnds.delete(item.objectId);
    else this.keepEnds.set(item.objectId, this.clock() + item.keepTime);
    const left = item.visKeepTimes;
    if (left === undefined || left.length === 0) {
      this.visEnds.delete(item.objectId);
      return;
    }
    const now = this.clock(), size = item.piercing?.length ?? 0;
    this.visEnds.set(item.objectId, left.slice(0, MAX_VIS).map((seconds, i) => (i < size ? now + seconds : 0)));
  }

  /**
   * 2026-11-10 (trade research §4, §5.5): the penya the client moves itself, `CMover::AddGold( n, FALSE )`: the own penya
   * put in the trade comes off (`OnTradePutGold`, DPClient.cpp:2655-2660), the partner's comes in at the end
   * (`TradeConsent`); kept within 0 and INT_MAX (`Mover.cpp:567-606`).
   */
  addGold(delta: number): void {
    if (delta === 0) return;
    this.gold = Math.max(0, Math.min(0x7fffffff, this.gold + delta));
    this.inventoryRevision++;
  }

  /** An item's `dwPackMax`, 1 for one that does not stack (or that the catalog lacks). */
  readonly packMax = (itemId: number): number => this.data.itemProps.get(itemId)?.packMax ?? 1;

  /**
   * 2026-11-10 (bank-mail): `m_Inventory.Add( pItemElem )` (GETITEMBANK, and a mail's item): onto the bag's stacks first, then
   * the first empty bag position (`containerAdd`). A raised pet or buff pet that came keeps its times.
   */
  bagAdd(item: InventoryItem): void {
    if (this.inventory === null) return;
    const before = new Map(this.inventory);
    containerAdd({ items: this.inventory, slots: this.inventorySlots, positions: this.bagLimit }, item, this.packMax);
    for (const [id, now] of this.inventory) if (before.get(id) !== now) this.keepVisEnds(now);
    this.inventoryRevision++;
  }

  /**
   * 2026-11-10: `CVTInfo::TradeConsent` (`MoverItem.cpp:132-215`) on the bag: the own traded items out, the partner's in
   * (`tradeConsent`, trade/itemContainer.ts), then the partner's penya. A raised pet or buff pet that came keeps its times.
   */
  tradeConsent(
    mine: ReadonlyArray<TradeSlot | null>, theirs: ReadonlyArray<TradeSlot | null>, partner: ItemContainer, gold: number,
  ): void {
    if (this.inventory === null) return;
    const before = new Map(this.inventory);
    const packMax = (itemId: number): number => this.data.itemProps.get(itemId)?.packMax ?? 1;
    tradeConsent({ items: this.inventory, slots: this.inventorySlots, positions: this.bagLimit }, mine, partner, theirs, packMax);
    for (const [id, item] of this.inventory) if (before.get(id)?.itemId !== item.itemId) this.keepVisEnds(item);
    for (const id of before.keys()) if (!this.inventory.has(id)) { this.visEnds.delete(id); this.keepEnds.delete(id); }
    this.inventoryRevision++;
    this.addGold(gold);
  }

  /**
   * 2026-11-09 (pets R1): `CMover::GetPetItem` (`Mover.cpp:10939-10947`): the bag item at `petSlot` when it is an egg or a
   * hatched pet (`IsPet`, `IK3_EGG`); undefined with no pet out, or no such item.
   */
  petItem(): InventoryItem | undefined {
    const item = this.petSlot === null ? undefined : this.inventory?.get(this.petSlot);
    return item !== undefined && this.isPet(item) ? item : undefined;
  }

  /** `CItemElem::IsPet` (`Item.h:214`): an item of `IK3_EGG`. */
  private isPet(item: InventoryItem): boolean {
    return this.data.itemProps.get(item.itemId)?.kind3 === IK3_EGG;
  }

  /**
   * 2026-11-09 (pets R1): what `OnPet` does to the pet's item when the pet's mover is made again
   * (`DPClient.cpp:16558-16563`): `m_dwItemId = m_pPet->GetItemId()`, the egg's item or the kind's (a kind the table
   * lacks leaves it). Its icon (`SetTexture`) is the bag's.
   */
  takePetItemId(): void {
    const item = this.petItem();
    const itemId = item?.pet === undefined ? null : petItemId(item.pet, this.data.pets);
    if (item === undefined || itemId === null || itemId === item.itemId) return;
    this.inventory!.set(item.objectId, { ...item, itemId });
    this.inventoryRevision++;
    this.petRevision++;
  }

  /**
   * The pet `item` carries is now `pet` (a new item: the old one and its pet are not changed in place). 2026-11-09 (pets
   * review): the pet's numbers are `petRevision`'s; the bag and the shop are drawn again (`inventoryRevision`) only when
   * what they show changes: the icon by the level (`SetTexture`) and the "Cage" name by the kind, level and name
   * (`GetName`). PET_STATE comes about once a second (`ProcessPetEnergy`, `Mover.cpp:11028-11112`).
   */
  private setPet(item: InventoryItem, pet: PetData): void {
    const old = item.pet;
    this.inventory!.set(item.objectId, { ...item, pet });
    this.petRevision++;
    if (old === undefined || old.level !== pet.level || old.kind !== pet.kind || old.name !== pet.name) this.inventoryRevision++;
  }

  /** `CPet::SetExp` (`pet.cpp:351-354`): at most `GetMaxExp()`, 50,000 for the egg and 100,000 for a pet. */
  private static petExp(pet: PetData, exp: number): number {
    return Math.min(exp >>> 0, pet.level === PetLevel.EGG ? MAX_PET_EGG_EXP : MAX_PET_EXP);
  }

  /**
   * `CPet::SetEnergy` (`pet.cpp:341-349`): at most `GetMaxEnergy()`, the level's of the table (`CPetProperty::GetMaxEnergy`,
   * :98-103), 1 for the egg; with no table the server's number stands.
   */
  private petEnergy(pet: PetData, energy: number): number {
    const max = pet.level >= PetLevel.D && pet.level <= PetLevel.S ? this.data.pets?.maxEnergy[pet.level - 1] : 1;
    return max === undefined ? energy : Math.min(energy, max);
  }

  /**
   * 2026-11-09 (pets R1): the pet messages about the own player (`DPClient.cpp:16398-16617`, `:18446-18467`); `OnPet`'s
   * item id and mover are `WorldState`'s (`takePetItemId`).
   */
  private onPet(message: Extract<WorldMessage, { type: `pet${string}` | 'setPetName' }>): OwnEvent[] {
    const changed: OwnEvent = { kind: 'pet', change: { kind: 'changed' } };
    switch (message.type) {
      case 'petCall': // OnPetCall (:16398-16418): SetPetId( dwPetId ), the item's object id
        this.petSlot = message.itemObjectId === NULL_ID ? null : message.itemObjectId;
        return [];
      case 'petRelease': // OnPetRelease (:16420-16448): PetRelease's SetPetId( NULL_ID ), and the pet's windows close
        this.petSlot = null;
        return [{ kind: 'pet', change: { kind: 'released' } }];
      case 'pet': { // OnPet (:16540-16567): a copy of the pet in place of the pet item's (`operator=`, no limits)
        const item = this.petItem();
        if (item === undefined) return [];
        this.setPet(item, { ...message.pet, availLevels: [...message.pet.availLevels] });
        return [changed];
      }
      case 'petState': { // OnPetState (:16569-16600): by the item, an egg's life being 0 (`CPet::GetLife`, pet.cpp:356-359)
        const item = this.inventory?.get(message.itemObjectId);
        const pet = item?.pet;
        if (item === undefined || pet === undefined || !this.isPet(item)) return [];
        const oldLife = pet.level === PetLevel.EGG ? 0 : pet.life;
        const life = message.life;
        this.setPet(item, {
          ...pet, life, energy: this.petEnergy(pet, message.energy), exp: OwnState.petExp(pet, message.exp),
        });
        return oldLife < life ? [changed, { kind: 'pet', change: { kind: 'lifeGained', count: life - oldLife } }] : [changed];
      }
      case 'petSetExp': { // OnPetSetExp (:16514-16538): at the most, the box that says it can hatch (or level up)
        const item = this.petItem();
        const pet = item?.pet;
        if (item === undefined || pet === undefined) return [];
        const exp = OwnState.petExp(pet, message.exp);
        this.setPet(item, { ...pet, exp });
        const full = exp === (pet.level === PetLevel.EGG ? MAX_PET_EGG_EXP : MAX_PET_EXP);
        return full ? [changed, { kind: 'pet', change: { kind: 'hatchable' } }] : [changed];
      }
      case 'petFeed': { // OnPetFeed (:16602-16617): GetPet()->SetEnergy
        const item = this.petItem();
        const pet = item?.pet;
        if (item === undefined || pet === undefined) return [];
        this.setPet(item, { ...pet, energy: this.petEnergy(pet, message.energy) });
        return [changed];
      }
      case 'setPetName': { // OnSetPetName (:18462-18466): GetPet()->SetName, and the line
        const item = this.petItem();
        const pet = item?.pet;
        if (item === undefined || pet === undefined) return [];
        this.setPet(item, { ...pet, name: message.name });
        return [{ kind: 'pet', change: { kind: 'named' } }];
      }
      default: // PET_MILL and QUE_PETRESURRECTION_RESULT are their windows' (R3, R4)
        return [];
    }
  }

  /**
   * `CDPClient::OnSetChangeJob` for `g_pPlayer` (`DPClient.cpp:3600-3621`): `m_nJob = nJob`, then all 45 slots of
   * `m_aJobSkill` read from the message (the slots 3-44 it clears first are read over). The job's row comes with it, so
   * the formulas follow; a job the table lacks is game files older than the server's, as at the start.
   */
  private changeJob(job: number, skills: readonly SkillSlot[]): OwnEvent[] {
    const jobProp = this.data.jobs[job];
    if (jobProp === undefined) throw new GameDataMissingError([`${GAME_DATA_KEYS.jobs} (job ${job})`]);
    this.job = job;
    this.jobProp = jobProp;
    this.skills = skills.map((slot) => ({ ...slot }));
    return [{ kind: 'jobChanged', job, title: jobProp.title }];
  }

  /**
   * Piece 7 M2: the item in the arrow slot (`PARTS_BULLET`, `GetEquipItem`), read from the inventory as it is now: null
   * for an empty slot, and once UPDATE_ITEM has spent the stack to 0 (`CMover::ArrowDown`, `Mover.cpp:8504-8549`).
   */
  bullet(): WebItemProp | null {
    const id = this.equipmentObjectIds[Parts.BULLET];
    const item = id === undefined ? undefined : this.inventory?.get(id);
    return item === undefined ? null : this.data.itemProps.get(item.itemId) ?? null;
  }

  /** `m_nLevel`. */
  get level(): number {
    return this.levelNow;
  }

  /** The weapon in the right hand and the other worn items. Assigning it takes their parameters again. */
  get equipped(): Equipped {
    return this.worn;
  }

  set equipped(worn: Equipped) {
    this.worn = worn;
    this.adjust = this.withBuffs(equipAdjust(worn));
  }

  /**
   * Piece 7 M2: the worn items' parameters with the live buffs' over them (`m_adjParamAry`): what SETDESTPARAM added
   * and RESETDESTPARAM took off. `DST_CHRSTATE` is bits (`SetDestParam`'s `|=`, `ResetDestParam`'s `&= ~`).
   */
  private withBuffs(base: ParamAdjust): ParamAdjust {
    if (this.buffAdjust.size === 0) return base;
    const all = new Map(base);
    for (const [dst, value] of this.buffAdjust) {
      all.set(dst, dst === Dst.CHRSTATE ? (all.get(dst) ?? 0) | value : (all.get(dst) ?? 0) + value);
    }
    return all;
  }

  /** Piece 7 M2: SETDESTPARAM, RESETDESTPARAM and RESETDESTPARAM_SYNC (`DPClient.cpp:3271-3305`) on the buff layer. */
  private buffParam(dst: number, change: (value: number, base: number) => number): void {
    const base = equipAdjust(this.worn).get(dst) ?? 0;
    const value = change(this.buffAdjust.get(dst) ?? 0, base);
    if (value === 0) this.buffAdjust.delete(dst);
    else this.buffAdjust.set(dst, value);
    this.adjust = this.withBuffs(equipAdjust(this.worn));
  }

  /**
   * 2026-11-13: the buff layer from the own ADD_OBJ's buffs (`joinBuffParams`), as Neuz applies them at the JOIN with no
   * SETDESTPARAM from the server: from nothing, each as SETDESTPARAM would add it.
   * 2026-12-08 (owner's Blade, "Crit. Damage -84%"): the combat ledger's gear starts again with it, from the parts worn
   * now. A REPLACE to another layer of the same world (`CWorld::_replace`, World.cpp:1640-1653: an Ivillis run's) sends
   * the own ADD_OBJ again with no world change, so this OwnState gets it, and Neuz makes the numbers anew from it; with
   * the first ADD_OBJ's gear kept, a part put on before it and taken off after came off the window twice.
   */
  applyJoinBuffs(params: ReadonlyArray<{ dst: number; adj: number }>): void {
    this.buffAdjust.clear();
    this.adjust = this.withBuffs(equipAdjust(this.worn));
    for (const { dst, adj } of params) this.buffParam(dst, (v) => (dst === Dst.CHRSTATE ? v | adj : v + adj));
    this.loginGear = this.wornGear();
    this.paramLedger.clear();
    for (const { dst, adj } of params) this.ledger(dst, adj);
  }

  /** `RedoEquip`'s params of the parts worn now (`wornGearParams`), or the worn list's when no bag was read. */
  private wornGear(): ReadonlyMap<number, number> {
    return this.inventory !== null && this.equipmentObjectIds.length > 0
      ? wornGearParams(this.equipmentObjectIds.map((id) => this.inventory!.get(id)), this.data)
      : equipAdjust(this.worn);
  }

  /**
   * 2026-12-03: `GetParam( dst, 0 )` as Neuz has it for the own character: the gear of the ADD_OBJ (`loginGear`) and the
   * buffs and changes since (`paramLedger`). Read by the Character window's combat rows (sim/combatStats.ts).
   */
  combatParam(dst: number): number {
    return (this.loginGear.get(dst) ?? 0) + (this.paramLedger.get(dst) ?? 0);
  }

  /** 2026-12-03: one SETDESTPARAM (`value`) or RESETDESTPARAM (`-value`) on the ledger; the state bits are not counted. */
  private ledger(dst: number, value: number): void {
    if (dst === Dst.CHRSTATE) return;
    setDestParam(this.paramLedger, dst, value);
    if (this.paramLedger.get(dst) === 0) this.paramLedger.delete(dst);
  }

  /** `m_adjParamAry` as the worn items fill it (`equipAdjust`): what the formulas' `GetParam` reads. */
  get adj(): ParamAdjust {
    return this.adjust;
  }

  /** `GetStr()`, `GetSta()`, `GetDex()` and `GetInt()`: the stats plus the worn items' parameters, at least 1. */
  effective(): Stats {
    const v = this.profileStats;
    return v ? { str: v[0]!, sta: v[1]!, dex: v[2]!, int: v[3]! } : effectiveStats(this.stats, this.adjust);
  }

  maxHp(): number {
    return this.profileStats?.[4] ?? maxHitPoint(this.jobProp, this.levelNow, this.effective(), this.adjust);
  }

  maxMp(): number {
    return this.profileStats?.[5] ?? maxManaPoint(this.jobProp, this.levelNow, this.effective(), this.adjust);
  }

  maxFp(): number {
    return this.profileStats?.[6] ?? maxFatiguePoint(this.jobProp, this.levelNow, this.effective(), this.adjust);
  }

  /** The EXP text of the status window (`CWndStatus::OnDraw`, `WndField.cpp:10617-10622`): `"12.34%"`. */
  expText(): string {
    return expPercentText(this.exp, expNeeded(this.data.exp, this.levelNow));
  }

  /** The held weapon's `fAttackSpeed` (the fists' for none), which MELEE_ATTACK sends. */
  attackSpeed(): number {
    return (this.worn.weapon ?? FISTS).attackSpeed;
  }

  /**
   * Applies one message, and returns what the screen should play. `objectId` is the object the message is about (the
   * bundle's, which `readBundle` reports beside the message; note `WorldState.apply` takes `( objectId, message )`, this
   * the other way round). It is required, as a message with none cannot be told from the own one: a message about another
   * mover is ignored, as `prj.GetMover( objid )` in the handlers finds that mover and not `g_pPlayer`.
   *
   * SETSTATE, TASKBAR, DOUSESKILLPOINT, INITSKILLPOINT and SETACTIONPOINT name no mover in Neuz (`OnSetState( ar )`,
   * `OnTaskBar( ar )`, `OnDoUseSkillPoint( ar )` and `OnInitSkillPoint( ar )` go to `g_pPlayer` and its task bar,
   * `DPClient.cpp:653-654`; `OnSetActionPoint` reads no object, its message's being `NULL_ID`), so they apply whatever
   * `objectId` is. SETLEVEL is another player's (`CUserMng::AddSetLevel` skips the player, `User.cpp:4694-4706`), so it is
   * ignored. The rest of the messages are not about the own numbers.
   */
  apply(message: WorldMessage, objectId: number): OwnEvent[] {
    switch (message.type) {
      case 'vipInventorySort':
        // custom (owner 2026-11-19, VIP perks): the bag's new order after the VIP sort (`CUser::AddVipInventorySort`):
        // each slot's object id, as the server holds them (`m_apIndex`), the worn part the same as before
        if (objectId === this.objectId && message.slots.length <= this.inventorySlots.length) {
          message.slots.forEach((id, slot) => { this.inventorySlots[slot] = id; });
          this.inventoryRevision++;
        }
        return [];
      case 'profileStats':
        if (objectId === this.objectId && message.values.length === 14) this.profileStats = [...message.values];
        return [];
      case 'setState':
        return this.onSetState(message);
      case 'taskBar':
        // CWndTaskBar::Serialize empties the bars and reads them anew: after a reset of the skills too, whose server
        // empties every skill shortcut and sends the bars again (`CMover::InitSkillExp`, `Mover.cpp:1855-1900`)
        this.taskBar = message.taskBar;
        return [];
      case 'doUseSkillPoint':
        this.onDoUseSkillPoint(message);
        return [];
      case 'cmdSetSkillLevel': {
        // 2026-11-10: OnCmdSetSkillLevel (DPClient.cpp:13531-13560): g_pPlayer->GetSkill( dwSkill )'s level, a skill the
        // player lacks left alone
        const slot = this.skills.find((s) => s.skill === message.skill);
        if (slot === undefined) return [];
        slot.level = message.level;
        return [{ kind: 'skillLevelSet', skill: message.skill, level: message.level }];
      }
      case 'initSkillPoint':
        return this.onInitSkillPoint(message.skillPoint);
      case 'setActionPoint':
        // OnSetActionPoint (DPClient.cpp:15798-15805): m_pWndTaskBar->m_nActionPoint alone, in place, so that the bars stay
        // as they are (the task bar loads them anew only for another TASKBAR); a TASKBAR sets it again as it comes
        if (this.taskBar !== null) this.taskBar.actionPoint = message.actionPoint;
        return [];
      // the quest messages that name no object (OnRemoveQuest, OnCheckedQuest, OnQuestTextTime, OnNPCPos)
      case 'removeQuest':
        return this.onRemoveQuest(message.kind, message.questId);
      case 'questChecked':
        this.checkedQuests = [...message.quests];
        return [{ kind: 'quest', change: { kind: 'listsChanged' } }];
      case 'questTextTime': // party quests; drawn only on internal servers (WndWorld.cpp:1137-1160)
      case 'questHelperNpcPos': // the answer to a request V15 never sends
        return [];
      // 2026-12-02 (resurrection-confirm): OnResurrectionMessage (DPClient.cpp:3346-3353) names no object: the confirm box
      case 'resurrectionMessage':
        return [{ kind: 'resurrectionAsked' }];
      // 2026-11-17 (extra bag): the pockets' snapshots, which name no object (`m_Snapshot.ar << NULL_ID`, User.cpp:3588-3640),
      // as Neuz's handlers change the active mover's (DPClient.cpp:17313-17346)
      case 'pocketAttribute':
        this.pockets.attribute(message.attribute, message.pocket, message.data, this.clock());
        return [];
      case 'pocketAddItem':
        this.pockets.add(message.pocket, message.item, this.packMax);
        return [];
      case 'pocketRemoveItem':
        this.pockets.remove(message.pocket, message.objectId, message.count);
        return [];
      default:
        break;
    }
    if (objectId !== this.objectId) return [];
    switch (message.type) {
      case 'setJobSkill':
        return this.changeJob(message.job, message.skills);
      case 'createItem':
        if (message.itemType === 0 && this.inventory !== null) {
          for (const stack of message.stacks) {
            if (stack.count > 0) {
              const item = { ...message.item, ...stack };
              this.inventory.set(stack.objectId, item);
              this.keepVisEnds(item); // 2026-11-09 (pets B1)
            } else {
              this.inventory.delete(stack.objectId);
              this.visEnds.delete(stack.objectId);
              this.keepEnds.delete(stack.objectId);
            }
          }
          this.inventoryRevision++;
        }
        return [];
      case 'updateItem': {
        const item = this.inventory?.get(message.objectId);
        if (message.itemType === 0 && item && (message.param === 0 || message.param === 8)) {
          if ((message.value | 0) <= 0) {
            this.inventory!.delete(message.objectId);
            this.visEnds.delete(message.objectId);
            this.keepEnds.delete(message.objectId);
          } else {
            this.inventory!.set(message.objectId, { ...item, count: message.value });
          }
          this.inventoryRevision++;
        } else if (message.itemType === 0 && item && objectId === this.objectId && message.param >= UI_PETVIS_SIZE &&
          message.param <= UI_TRANSFORM_VISPET) {
          return this.updateVis(item, message.param, message.value, message.time); // 2026-11-09 (pets B1)
        } else if (message.itemType === 0 && item && objectId === this.objectId) {
          const changed = itemUpdated(item, message.param, message.value);
          // 2026-11-15: UI_KEEPTIME, `SetKeepTime( minutes )`: its end is that many minutes from now
          if (message.param === UI_KEEPTIME) this.keepEnds.set(message.objectId, this.clock() + (message.value >>> 0) * 60);
          if (changed !== item) {
            this.inventory!.set(message.objectId, changed);
            this.inventoryRevision++;
          }
        }
        return [];
      }
      case 'updateItemEx': {
        // CMover::UpdateItemEx (MoverParam.cpp:3832-3858): UI_RANDOMOPTITEMID, the item's new awakening (2026-11-05)
        const item = this.inventory?.get(message.objectId);
        if (item && objectId === this.objectId && message.param === UI_RANDOMOPTITEMID) {
          const { randomOption: _, ...rest } = item;
          this.inventory!.set(message.objectId, message.value === 0n ? rest : { ...rest, randomOption: message.value });
          this.inventoryRevision++;
        }
        return [];
      }
      case 'moveItem':
        if (message.itemType === 0) this.moveInventory(message.source, message.destination);
        return [];
      // 2026-11-10 (bank-mail): the bank's snapshots, as Neuz's handlers change g_pPlayer (DPClient.cpp:2881-3021)
      case 'putItemBank':
        this.bank.put(message.bank, message.item, this.packMax);
        return [];
      case 'getItemBank': // OnGetItemBank: m_Inventory.Add( &itemElem )
        this.bagAdd(message.item);
        return [];
      case 'updateBankItem':
        this.bank.update(message.bank, message.objectId, message.param, message.value);
        return [];
      case 'putGoldBank': // OnPutGoldBank: m_dwGoldBank[nSlot], SetGold( dwGold )
        this.bank.setGold(message.bank, message.bankGold);
        this.gold = message.gold;
        this.inventoryRevision++;
        return [];
      case 'equipItem': {
        const prop = this.data.itemProps.get(message.itemId);
        if (prop) {
          const part = equipmentPart(prop, message.part, message.equip, this.job,
            (slot) => this.data.itemProps.get(this.inventory?.get(this.equipmentObjectIds[slot]!)?.itemId ?? -1),
            this.equipmentObjectIds.indexOf(message.objectId));
          const exclusive = this.data.items.get(prop.id)?.exclusive ?? -1;
          if (message.equip && exclusive >= 0 && this.equipmentObjectIds[exclusive] !== 0xffffffff) {
            this.equipInventory(this.equipmentObjectIds[exclusive]!, exclusive, false);
          }
          const changed = this.equipInventory(message.objectId, part, message.equip);
          if (changed && !message.equip && part === Parts.RWEAPON) this.leftWeaponToRight();
        }
        return [];
      }
      case 'setDestParam': // Piece 7 M2: SetDestParam( dst, adj, chg ); the chg (a value set) is left out
        this.ledger(message.dst, message.adj);
        this.buffParam(message.dst, (v) => (message.dst === Dst.CHRSTATE ? v | message.adj : v + message.adj));
        return [];
      case 'resetDestParam':
        // 2026-12-03: whole on the ledger, as the server takes it off (`Bounded( old - adj )`, MoverParam.cpp:2544-2730)
        this.ledger(message.dst, -message.adj);
        // Only what the layer holds comes off (since 2026-11-13 the own ADD_OBJ's buffs are in it, `applyJoinBuffs`): what
        // the browser did not know must not take the numbers under the server's
        this.buffParam(message.dst, (v) => {
          if (message.dst === Dst.CHRSTATE) return v & ~message.adj;
          if (Math.sign(v) !== Math.sign(message.adj)) return v;
          return Math.abs(message.adj) >= Math.abs(v) ? 0 : v - message.adj;
        });
        return [];
      case 'resetDestParamSync': // m_adjParamAry[DST_SPEED] = nTotal (MoverParam.cpp:2727-2750): the whole, items and all
        this.paramLedger.set(message.dst, message.total - (this.loginGear.get(message.dst) ?? 0));
        this.buffParam(message.dst, (_v, base) => message.total - base);
        return [];
      case 'setPointParam': // OnSetPointParam (DPClient.cpp:3303)
        this.setPointParam(message.param, message.value);
        return [];
      case 'setExperience':
        return this.onSetExperience(message);
      case 'setGrowthLearningPoint': // OnSetGrowthLearningPoint (:3531): m_nRemainGP = nRemainGP (:3540)
        this.remainGP = message.remainGP;
        return [];
      case 'setQuest': // OnSetQuest (:8444): for the active mover
        return this.onSetQuest(message.quest);
      case 'damage':
        this.onDamage(message.hit);
        return [];
      case 'moverDeath':
        this.hp = 0; // OnMoverDeath (:1936): IncHitPoint( -GetHitPoint() ) (:1944-1945)
        return [{ kind: 'died' }];
      case 'revival':
        // OnRevival (:3450) only clears the state: its HP lines are under __VER < 9, so the SETPOINTPARAMs after it set the bars
        return [{ kind: 'revived' }];
      case 'revivalToLodestar':
        this.onRevivalLodestar();
        return [{ kind: 'revived' }];
      case 'resurrection':
        // 2026-12-02 (resurrection-confirm): OnResurrection (DPClient.cpp:3333-3344) sets no number (the SETPOINTPARAMs after
        // it do); the revive window closes (:3339-3342)
        return [{ kind: 'revived', resurrection: true }];
      case 'petCall': // 2026-11-09 (pets R1)
      case 'petRelease':
      case 'pet':
      case 'petState':
      case 'petSetExp':
      case 'petFeed':
      case 'setPetName':
        return this.onPet(message);
      case 'visPetActivate': { // 2026-11-09 (pets B1): OnActivateVisPet (DPClient.cpp:19002-19029)
        this.eatPetId = message.petMoverId === NULL_ID ? null : message.petMoverId;
        this.visPetSlot = message.itemObjectId === NULL_ID ? null : message.itemObjectId;
        return [{ kind: 'visPet', change: { kind: this.visPetSlot !== null ? 'activated' : 'deactivated' } }];
      }
      default:
        return [];
    }
  }

  /**
   * 2026-11-09 (pets B1): UPDATE_ITEM's buff pet changes (`CMover::UpdateItem`, `MoverParam.cpp:3980-4020`; `Mover.h:82-89`):
   * - `UI_PETVIS_SIZE` 15: `SetPiercingSize` (at most `MAX_PIERCING_WEAPON` 10, new slots empty) and `SetVisKeepTimeSize`
   *   (at most `MAX_VIS`, new times 0);
   * - `UI_PETVIS_ITEM` 16: the vis `HIWORD` in slot `LOWORD` (0 empties it), its end `dwTime` minutes from now
   *   (`SetVisKeepTime( wIndex, dwTime * 60 + time_null() )`), each only within its list;
   * - `UI_PETVIS_ITEMSWAP` 17: the vis and times of slots `LOWORD` and `HIWORD` swapped (`SetSwapVisItem`, `Item.cpp:795-808`),
   *   unless one is past the list;
   * - `UI_TRANSFORM_VISPET` 18: `m_bTranformVisPet = dwValue` and `m_bCharged = TRUE` (the Pet Magic scroll).
   * The first three play `SND_INF_EQUIPACCESSORY` (`vis`); the fourth no sound.
   */
  private updateVis(item: InventoryItem, param: number, value: number, minutes: number): OwnEvent[] {
    const piercing = [...(item.piercing ?? [])];
    const ends = [...(this.visEnds.get(item.objectId) ?? [])];
    const low = value & 0xffff, high = value >>> 16;
    const endAt = (n: number): number => (n < piercing.length && n < ends.length ? ends[n]! : 0);
    const setEnd = (n: number, end: number): void => { if (n < piercing.length && n < ends.length) ends[n] = end; };
    let next: InventoryItem;
    switch (param) {
      case UI_PETVIS_SIZE: {
        const size = Math.min(value | 0, MAX_PIERCING_WEAPON);
        piercing.length = Math.max(0, size);
        piercing.fill(0, item.piercing?.length ?? 0);
        const times = Math.max(0, Math.min(value | 0, MAX_VIS));
        const old = ends.length;
        ends.length = times;
        ends.fill(0, old);
        next = withField(item, 'piercing', piercing);
        break;
      }
      case UI_PETVIS_ITEM:
        if (low < piercing.length) piercing[low] = high;
        setEnd(low, (minutes >>> 0) * 60 + this.clock());
        next = withField(item, 'piercing', piercing);
        break;
      case UI_PETVIS_ITEMSWAP: {
        if (low >= piercing.length || high >= piercing.length) return [];
        const id = piercing[low]!, end = endAt(low);
        piercing[low] = piercing[high]!;
        setEnd(low, endAt(high));
        piercing[high] = id;
        setEnd(high, end);
        next = withField(item, 'piercing', piercing);
        break;
      }
      default: { // UI_TRANSFORM_VISPET
        const { transformVisPet: _, ...rest } = item;
        next = { ...(value !== 0 ? { ...rest, transformVisPet: true as const } : rest), charged: 1 };
        break;
      }
    }
    this.inventory!.set(item.objectId, next);
    if (ends.length > 0) this.visEnds.set(item.objectId, ends);
    else this.visEnds.delete(item.objectId);
    this.inventoryRevision++;
    return param === UI_TRANSFORM_VISPET ? [] : [{ kind: 'visPet', change: { kind: 'vis' } }];
  }

  /** 2026-11-24 (vip-bag-slots): bag place `place` is locked (from `bagLimit` to the bag's end). */
  isLockedPlace(place: number): boolean {
    return isLockedPlace(place, this.bagLimit);
  }

  /**
   * 2026-11-24 (vip-bag-slots): the empty usable places, the ones the server's `GetEmptyCount` counts (and `Add` fills):
   * below `bagLimit`, holding a real slot (one of the 133) with no item in it.
   */
  freeUsablePlaces(): number {
    let free = 0;
    for (let i = 0; i < this.bagLimit; i++) if (this.isFreePlace(i)) free++;
    return free;
  }

  /** 2026-11-24 (vip-bag-slots): the first empty usable place (where `Add` puts a new stack), or -1. */
  firstFreeUsablePlace(): number {
    for (let i = 0; i < this.bagLimit; i++) if (this.isFreePlace(i)) return i;
    return -1;
  }

  private isFreePlace(place: number): boolean {
    const id = this.inventorySlots[place];
    return this.inventory !== null && id !== undefined && id < INVENTORY_SLOTS && !this.inventory.has(id);
  }

  /**
   * 2026-11-24 (vip-bag-slots): what the server lets MOVEITEM do (`CDPSrvr::OnMoveItem`): nothing goes into a locked
   * place; an item leaves one for an empty place or onto a stack of its own kind (`Swap` merges those).
   */
  canMoveInBag(source: number, destination: number): boolean {
    if (this.inventory === null || source === destination || source < 0 || destination < 0
      || source >= BAG_PLACES || destination >= BAG_PLACES) return false;
    const src = this.inventory.get(this.inventorySlots[source]!);
    if (src === undefined || this.isLockedPlace(destination)) return false;
    if (!this.isLockedPlace(source)) return true;
    const dst = this.inventory.get(this.inventorySlots[destination]!);
    return dst === undefined || (src.itemId === dst.itemId && (src.flag ?? 0) === (dst.flag ?? 0)
      && (src.charged ?? 0) === (dst.charged ?? 0) && this.packMax(src.itemId) > 1);
  }

  /** Server MOVEITEM executes CItemContainer::Swap, including automatic stack merging. */
  private moveInventory(source: number, destination: number): void {
    if (!this.inventory || source === destination || source >= BAG_PLACES || destination >= BAG_PLACES) return;
    const a = this.inventorySlots[source]!, b = this.inventorySlots[destination]!;
    const src = this.inventory.get(a), dst = this.inventory.get(b);
    if (!src) return;
    const max = this.data.itemProps.get(src.itemId)?.packMax ?? 1;
    if (dst && src.itemId === dst.itemId && (src.flag ?? 0) === (dst.flag ?? 0) &&
        (src.charged ?? 0) === (dst.charged ?? 0) && max > 1) {
      const amount = Math.max(0, Math.min(src.count, max - dst.count));
      this.inventory.set(b, { ...dst, count: dst.count + amount });
      if (src.count === amount) this.inventory.delete(a);
      else this.inventory.set(a, { ...src, count: src.count - amount });
    } else {
      this.inventorySlots[source] = b;
      this.inventorySlots[destination] = a;
    }
    this.inventoryRevision++;
  }

  /**
   * Native DoEquip/UnEquip allocate the first free object/empty bag position, retaining item identity. True when the
   * item was put on or taken off.
   */
  private equipInventory(objectId: number, part: number, equip: boolean): boolean {
    if (!this.inventory?.has(objectId) || part < 0 || part >= 31) return false;
    const at = BAG_PLACES + part;
    const old = this.inventorySlots[at]!;
    if (equip) {
      if (old === objectId) return false;
      if (this.inventory.has(old)) this.equipInventory(old, part, false);
      const source = this.inventorySlots.indexOf(objectId);
      const free = Array.from({ length: INVENTORY_SLOTS }, (_, i) => i).find((id) =>
        !this.inventory!.has(id) && !this.inventorySlots.includes(id));
      if (source < 0 || source >= BAG_PLACES || free === undefined) return false;
      this.inventorySlots[source] = free;
      this.inventorySlots[at] = objectId;
    } else {
      if (old !== objectId) return false;
      // UnEquip: the first empty usable place (vip-bag-slots: never a locked one)
      const bag = this.inventorySlots.findIndex((id, i) => i < this.bagLimit && id < INVENTORY_SLOTS && !this.inventory!.has(id));
      if (bag < 0) return false;
      this.inventorySlots[bag] = objectId;
      this.inventorySlots[at] = 0xffffffff;
    }
    this.equipmentObjectIds[part] = equip ? objectId : 0xffffffff;
    this.equipped = wornIn(this.equipmentObjectIds, this.inventory, this.data);
    this.inventoryRevision++;
    return true;
  }

  /**
   * 2026-12-02 (owner: "blades unequipping the primary weapon not working. It should move the secondary weapon to the
   * primary"): `CMover::DoEquip`'s take-off block (`MoverEquip.cpp:953-981`). When the right-hand weapon comes off, a
   * weapon left in the left hand moves to the right (`pInventory->Swap( nInvenSize + PARTS_LWEAPON, nInvenSize +
   * PARTS_RWEAPON )`). The World does it too; without it here the bag kept the sword in the left hand, the next Unequip
   * named part 9 for an item the World holds in part 10, and `CDPSrvr::OnDoEquip` dropped it without a word.
   */
  private leftWeaponToRight(): void {
    const left = this.equipmentObjectIds[Parts.LWEAPON]!;
    if (this.equipmentObjectIds[Parts.RWEAPON] !== 0xffffffff || !this.inventory?.has(left)) return;
    const l = BAG_PLACES + Parts.LWEAPON, r = BAG_PLACES + Parts.RWEAPON;
    [this.inventorySlots[l], this.inventorySlots[r]] = [this.inventorySlots[r]!, this.inventorySlots[l]!];
    this.equipmentObjectIds[Parts.RWEAPON] = left;
    this.equipmentObjectIds[Parts.LWEAPON] = 0xffffffff;
    this.equipped = wornIn(this.equipmentObjectIds, this.inventory, this.data);
    this.inventoryRevision++;
  }

  /**
   * `CMover::SetPointParam` (`MoverParam.cpp:889-955`, the client's branches): a negative value is 0, and HP, MP and FP stop
   * at their maxima. `DST_GOLD` (penya) is kept nowhere here.
   */
  private setPointParam(param: number, value: number): void {
    const v = Math.max(0, value);
    switch (param) {
      case 10000: // DST_GOLD, defineAttribute.h; server-confirmed penya
        this.gold = v;
        this.inventoryRevision++;
        break;
      case DstParam.HP:
        this.hp = Math.min(v, this.maxHp());
        break;
      case DstParam.MP:
        this.mp = Math.min(v, this.maxMp());
        break;
      case DstParam.FP:
        this.fp = Math.min(v, this.maxFp());
        break;
      default:
        break;
    }
  }

  /**
   * `CDPClient::OnSetExperience` (`DPClient.cpp:3376-3430`) over `CMover::SetExperience` (`MoverParam.cpp:1709-1900`):
   * - the EXP first (:1711);
   * - a higher level (:1714): the level up, with whether its chat line is due (:1729), the pattern up of the first combo
   *   level it crosses (:1740-1750), then the new level and HP, MP and FP at the new maxima (:1766-1772). A jump over
   *   several levels is one level up;
   * - a lower level (:1843) only sets the level;
   * - then the death EXP and level unless the server sent its defaults (`-1`, `0xffff`: :3390-3393), and the skill level
   *   and points, with an event when the points rose (:3394-3417).
   * A Vagrant at level 15 gets the EXP 0 from the server (`AddExperience`, `MoverParam.cpp:1173-1177`) and keeps it.
   */
  private onSetExperience(m: Extract<WorldMessage, { type: 'setExperience' }>): OwnEvent[] {
    const events: OwnEvent[] = [];
    this.exp = m.exp;
    const from = this.levelNow;
    if (m.level > from) {
      // the chat line is tested here, with the death level before this message's (:1729 against :3390-3393)
      events.push({ kind: 'levelUp', from, to: m.level, chatLine: this.deathLevel < m.level });
      const pattern = patternUpLevel(from, m.level);
      if (pattern !== null) events.push({ kind: 'patternUp', level: pattern });
      this.levelNow = m.level;
      this.refill();
      events.push({ kind: 'refilled' });
    } else if (m.level < from) {
      this.levelNow = m.level;
    }
    if (m.deathExp !== -1n) this.deathExp = m.deathExp;
    if (m.deathLevel !== 0xffff) this.deathLevel = m.deathLevel;
    const before = this.skillPoint;
    this.skillLevel = m.skillLevel;
    this.skillPoint = m.skillPoint;
    if (before < m.skillPoint) events.push({ kind: 'skillPointUp' });
    return events;
  }

  /**
   * `CMover::SetQuest` (`MoverParam.cpp:3475-3577`): a quest already completed is refused; a new one is added; a known
   * one is updated; one at state 14 leaves the current and checked quests and joins the completed ones unless it repeats.
   */
  private onSetQuest(quest: OwnQuest): OwnEvent[] {
    if (this.completedQuests.includes(quest.id)) return [];
    this.questRevision++;
    const copy: OwnQuest = { ...quest, kills: [...quest.kills] as [number, number] };
    const before = this.quests.get(quest.id);
    if (quest.state === QS_END) {
      this.quests.delete(quest.id);
      this.checkedQuests = this.checkedQuests.filter((id) => id !== quest.id);
      if (!this.repeats(quest.id)) this.completedQuests.push(quest.id);
      return [{ kind: 'quest', change: { kind: 'ended', quest: copy } }];
    }
    this.quests.set(quest.id, copy);
    return [{ kind: 'quest', change: before === undefined ? { kind: 'started', quest: copy } : { kind: 'progress', before, after: copy } }];
  }

  /** `OnRemoveQuest` (`DPClient.cpp:14633-14684`): -1 cancelled, 0 removed, 1 every list, 2 the completed list. */
  private onRemoveQuest(kind: number, questId: number): OwnEvent[] {
    this.questRevision++;
    if (kind === 1 || kind === 2) {
      this.completedQuests = [];
      if (kind === 1) {
        this.quests.clear();
        this.checkedQuests = [];
      }
      return [{ kind: 'quest', change: { kind: 'listsChanged' } }];
    }
    this.quests.delete(questId);
    this.completedQuests = this.completedQuests.filter((id) => id !== questId);
    this.checkedQuests = this.checkedQuests.filter((id) => id !== questId);
    return [{ kind: 'quest', change: { kind: 'removed', questId, cancelled: kind === -1 } }];
  }

  /**
   * An NPC's stat reset (`CDPClient::OnRunScriptFunc`, FUNCTYPE_INITSTAT to INITINT, `DPClient.cpp:14374-14431`): the
   * stat it names, or all four, back to 15, and the stat points the message's (`m_nRemainGP`).
   */
  initStat(stat: InitStat, remainGP: number): OwnEvent[] {
    this.stats = stat === 'all' ? { str: 15, sta: 15, dex: 15, int: 15 } : { ...this.stats, [stat]: 15 };
    this.remainGP = remainGP;
    return [{ kind: 'statsChanged' }];
  }

  /**
   * `CDPClient::OnSetState` (`DPClient.cpp:13514-13524`): the four stats and the stat points are the message's (the
   * unused `nRemainLP` is dropped by the reader), then HP, MP and FP are set to their new maxima, so the bars show full
   * until the next SETPOINTPARAM.
   */
  private onSetState(m: Extract<WorldMessage, { type: 'setState' }>): OwnEvent[] {
    this.stats = { str: m.str, sta: m.sta, dex: m.dex, int: m.int };
    this.remainGP = m.remainGP;
    this.refill();
    return [{ kind: 'statsChanged' }, { kind: 'refilled' }];
  }

  /**
   * `CDPClient::OnDoUseSkillPoint` (`DPClient.cpp:14730-14748`): for each of the 45 pairs, the level goes to the first slot
   * that holds the pair's skill (`GetSkill( dwSkill )`, `MoverParam.cpp:96-104`, by skill ID, not by slot: an empty pair,
   * `NULL_ID`, finds the first empty slot, whose level is 0 already), and a skill the player lacks is skipped; then the
   * points. The skill window's refresh (`InitItem`) is the window's, from these.
   */
  private onDoUseSkillPoint(m: Extract<WorldMessage, { type: 'doUseSkillPoint' }>): void {
    for (const pair of m.skills) {
      const slot = this.skills.find((s) => s.skill === pair.skill);
      if (slot !== undefined) slot.level = pair.level;
    }
    this.skillPoint = m.skillPoint;
  }

  /**
   * `CDPClient::OnInitSkillPoint` (`DPClient.cpp:14687-14728`, `__LEGEND`): more points than there were play the level-up
   * effect (and music); the points are the message's; then each skill with a level goes to 0 unless it is a master's or a
   * hero's (`JTYPE_MASTER`, `JTYPE_HERO`). A skill with a level and no row in the catalog stops it there (`return`,
   * :14701-14702): the slots after it keep their levels and the chat line `TID_GAME_RECCURENCE` does not come. The server
   * empties the skill shortcuts and sends the bars again (`InitSkillExp`), which TASKBAR applies.
   */
  private onInitSkillPoint(skillPoint: number): OwnEvent[] {
    const effect = this.skillPoint < skillPoint;
    this.skillPoint = skillPoint;
    for (const slot of this.skills) {
      if (slot.level === 0) continue;
      const skill = this.data.skills.get(slot.skill);
      if (skill === undefined) return [{ kind: 'skillPointReset', effect, chatLine: false }];
      if (skill.jobType !== JTYPE_MASTER && skill.jobType !== JTYPE_HERO) slot.level = 0;
    }
    return [{ kind: 'skillPointReset', effect, chatLine: true }];
  }

  /** HP, MP and FP at their maxima: `SetHitPoint( GetMaxHitPoint() )` and the other two (`DPClient.cpp:13520-13522`). */
  private refill(): void {
    this.hp = this.maxHp();
    this.mp = this.maxMp();
    this.fp = this.maxFp();
  }

  /**
   * `CDPClient::OnDamage` (`DPClient.cpp:1758`) for the own mover (:1785-1788): `IncHitPoint( -dwHit )`, which is
   * `SetPointParam( DST_HP, m_nHitPoint + nVal )`, and an HP of 0 becomes 1 (a hit never kills: MOVERDEATH does).
   */
  private onDamage(hit: number): void {
    this.setPointParam(DstParam.HP, this.hp - (hit | 0));
    if (this.hp === 0) this.hp = 1;
  }

  /**
   * `CDPClient::OnRevivalLodestar` (`DPClient.cpp:3484-3513`, `__VER >= 9`): HP is `GetMaxHitPoint() * nRate / 10` in int
   * arithmetic (:3501), and MP and FP rise to the same part of their maxima only when they are lower (:3502-3507). The
   * SETPOINTPARAMs the server sends next (20 %) overwrite them.
   */
  private onRevivalLodestar(): void {
    const rate = lodestarRate(this.levelNow);
    this.hp = Math.trunc(this.maxHp() * rate / 10);
    const mp = Math.trunc(this.maxMp() * rate / 10);
    if (this.mp < mp) this.mp = mp;
    const fp = Math.trunc(this.maxFp() * rate / 10);
    if (this.fp < fp) this.fp = fp;
  }
}

/** `UI_*` (`_Common/Mover.h:62-80`): what an UPDATE_ITEM changes on an item. */
/** 2026-11-11 (the Repair window): the endurance left, the repair number, the times repaired. */
const UI_HP = 1;
const UI_RN = 2;
const UI_REPAIR_NUM = 12;
const UI_AO = 3;
const UI_RAO = 4;
const UI_IR = 5;
const UI_PIERCING_SIZE = 6;
const UI_PIERCING = 7;
const UI_FLAG = 9;
const UI_RANDOMOPTITEMID = 10;
const UI_KEEPTIME = 11;
const UI_ULTIMATE_PIERCING_SIZE = 13;
const UI_ULTIMATE_PIERCING = 14;
/** 2026-11-09 (pets B1): the buff pet's (`__PETVIS`, `Mover.h:82-86`). */
const UI_PETVIS_SIZE = 15;
const UI_PETVIS_ITEM = 16;
const UI_PETVIS_ITEMSWAP = 17;
const UI_TRANSFORM_VISPET = 18;
/** `MAX_PIERCING_WEAPON` (`_Network/CmnHdr.h`): what `SetPiercingSize` cuts a list to (`piercing.cpp:90-96`). */
const MAX_PIERCING_WEAPON = 10;
/** The most an upgrade or an element's upgrade goes to (`__EXT_ENCHANT`, `UpdateItem`'s dwMax). */
const MAX_UPGRADE = 20;

/** A field that is 0 or empty is left off the item, as the reader leaves it off (`readInventoryItem`). */
function withField<K extends keyof InventoryItem>(item: InventoryItem, key: K, value: InventoryItem[K] | 0): InventoryItem {
  const { [key]: _, ...rest } = item;
  const empty = value === 0 || value === undefined || (Array.isArray(value) && value.length === 0);
  return (empty ? rest : { ...rest, [key]: value }) as InventoryItem;
}

/** A socket list made `size` long (`SetPiercingSize`): the cards kept, the new sockets empty. */
function resized(list: readonly number[] | undefined, size: number): number[] {
  return Array.from({ length: Math.max(0, size) }, (_, i) => list?.[i] ?? 0);
}

/** A card or jewel put in socket `LOWORD( value )` (`SetPiercingItem`), which must be within the list. */
function pierced(list: readonly number[] | undefined, value: number): number[] | undefined {
  const at = value & 0xffff;
  if (list === undefined || at >= list.length) return undefined;
  return list.map((card, i) => (i === at ? value >>> 16 : card));
}

/**
 * The item after an UPDATE_ITEM of the fields the tooltip shows (`CMover::UpdateItem`, `MoverParam.cpp:3862-`, 2026-11-05):
 * the upgrade, the element and its upgrade, the sockets. Any other `param` leaves it as it is.
 */
function itemUpdated(item: InventoryItem, param: number, value: number): InventoryItem {
  switch (param) {
    // 2026-11-11: the repair's answer (`CMover::UpdateItem`, MoverParam.cpp:3886-3906): the endurance, the times repaired,
    // and the repair number (kept at 100 once there, the value cut to 100)
    case UI_HP: return withField(item, 'hitPoint', value | 0);
    case UI_REPAIR_NUM: return withField(item, 'repair', value | 0);
    case UI_RN: return (item.repairNumber ?? 0) >= 100 ? item : withField(item, 'repairNumber', Math.min(value, 100));
    case UI_AO: return withField(item, 'abilityOption', Math.min(value, MAX_UPGRADE));
    case UI_RAO: return withField(item, 'resistOption', Math.min(value, MAX_UPGRADE));
    case UI_IR: return withField(item, 'resist', value & 0xff);
    case UI_PIERCING_SIZE: return withField(item, 'piercing', resized(item.piercing, value));
    case UI_ULTIMATE_PIERCING_SIZE: return withField(item, 'ultimate', resized(item.ultimate, value));
    case UI_PIERCING: {
      const list = pierced(item.piercing, value);
      return list === undefined ? item : withField(item, 'piercing', list);
    }
    case UI_RANDOMOPTITEMID: {
      // 2026-11-05: a random scroll's stat, the low byte of the awakening's field (`SetRandomOpt`, Item.h:169)
      const next = ((item.randomOption ?? 0n) & ~0xffn) | BigInt(value & 0xff);
      if (next === 0n) {
        const { randomOption: _, ...rest } = item;
        return rest;
      }
      return { ...item, randomOption: next };
    }
    case UI_ULTIMATE_PIERCING: {
      const list = pierced(item.ultimate, value);
      return list === undefined ? item : withField(item, 'ultimate', list);
    }
    // 2026-11-05: an item expired (UI_FLAG, MAKELONG( index, byFlag ): the flag the high word), and a ticket's first use
    // (UI_KEEPTIME, minutes; MoverParam.cpp:4027-4047)
    case UI_FLAG: return withField(item, 'flag', (value >>> 16) & 0xff);
    case UI_KEEPTIME: return { ...item, keepTime: value * 60 };
    default: return item;
  }
}
