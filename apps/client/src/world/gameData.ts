import { CHAT_KEY, CTRLS_KEY, GAME_DATA_KEYS, HONOR_NEEDS_KEY, ITEM_ETC_KEY, PETS_KEY, SHOP_SOLD_KEY, ULTIMATE_KEY, WORLD_NO_FLY_KEY } from '@flyffweb/formats';
import type { WebChat, WebHonorNeeds, WebUltimate } from '@flyffweb/formats';
import type {
  ExpRow,
  TextEntry,
  WebCtrl,
  WebEffectRef,
  WebEffectsIndex,
  WebExpRow,
  WebHonorTitles,
  WebItemEtc,
  WebItemModel,
  WebItemProp,
  WebJob,
  WebMover,
  WebNameColors,
  WebNpc,
  WebPets,
  WebSkill,
  WebTexts,
  WebWorlds,
} from '@flyffweb/formats';
import type { AssetStore } from '@flyffweb/scene';
import { itemEtcOf } from './items/itemTooltip';
import type { ItemEtc } from './items/itemTooltip';
import { withCfCapeParts, withCfCapes } from './items/cfCapes';
import { withAuroraSetParts, withAuroraSets } from './items/auroraSets'; // custom (owner 2026-12-15)
import { withJobCardIcons, withJobGearSetParts } from './items/jobGear'; // custom (owner 2026-12-29)
import { withDodgersSet, withDodgersSetParts } from './items/dodgersSet'; // custom (owner 2026-12-15)
import { withSnowyRudolf, withSnowyRudolfParts } from './items/snowyRudolf'; // custom (owner 2026-12-16)
import { withBlackFashion, withBlackFashionParts } from './items/blackFashion'; // custom (owner 2026-12-19)
import { withJetBlackParts, withJetBlackSets } from './items/jetBlackSets'; // custom (owner 2026-12-19)
import { withSoccerSetParts, withSoccerSets } from './items/soccerSets'; // custom (owner 2026-12-15)
import { withGuildBanners } from './items/guildBanners'; // custom (owner 2026-12-15, guild-buffs)
import { withRebirthIcons } from './pets/rebirthIcons'; // custom (owner 2026-12-17)
import { withRevivalScrolls } from './pets/revivalScrolls'; // custom (owner 2026-12-25): pet revival for D and C
import { withGroundMount } from './mount/groundMount';
import { withCraftStone } from './items/craftCardRules';
import { withAuroraPieces } from './items/craftAccessoryRules'; // custom (owner 2026-12-23): the Aurora Accessory Piece
import { withSCardStats, withSCards } from './items/sCards';
import { withWingCardStats, withWingCards } from './items/wingCards';
import { withVoteScrolls } from './items/voteScrolls';
import { withQuizGacha } from './items/quizGacha';
import { withStarterBlinkwings } from './items/starterBlinkwings';
import { withCustomSkillTimes } from './skills/customSkillTimes';
import { withCustomItemTime } from './items/customItemTimes'; // custom (owner 2026-12-19): the Scroll of Velocity lasts 30 minutes
import { withHideSeekBoxes } from './items/hideSeekBoxes'; // custom (owner 2026-12-07): Hide and Seek's prizes
import { withStallKeepers } from './items/stallKeepers'; // custom (owner 2026-12-16, vendor-stall)
import { withNewScrolls } from './items/newScrolls'; // custom (owner 2026-12-07): Triple Awakening, Greater Smelting
import { withMaxSkillsScroll } from './items/maxSkillsScroll'; // custom (owner 2026-12-28): the Scroll of Max Skills
import { withAutoPlayCapsules } from './items/autoPlayCapsules'; // custom (owner 2026-12-21): the Auto Play Time Capsules
import { withObsidian } from './items/exArmorRules'; // custom (owner 2026-12-20): Extreme Armor's level 129 stone
import { withCbtBoxes } from './items/cbtBoxes'; // custom (owner 2026-12-09): the CBT carry-over boxes
import { withHideSeekNpc } from './hideSeek/hideSeekData'; // custom (owner 2026-12-07): Hide and Seek's Openg
import { withXmasItems, withXmasSanta } from './xmas/xmasData'; // custom (owner 2026-12-12/13): the Christmas exchange
import { withMocoPet } from './pets/mocoPet'; // custom (owner 2026-12-15): the Mocomochi buff pet
import { withGiantPets } from './pets/giantPets'; // custom (owner 2026-12-17): the giant looter pets (the client packs lack them)
import { withRunDungeonMovers, withRunDungeonWorlds } from './dungeon/dungeonData'; // custom (owner 2026-12-01): the daily dungeon's run
import { withExFloor } from './dungeon/exFloorData'; // custom (owner 2026-12-12): Forsaken Tower EX Floor 1
import { withFrozenKebaras } from './dungeon/frozenKebarasData'; // custom (owner 2026-12-15): Frozen Kebaras
import { withWorldBoss } from './worldBossData'; // custom (owner 2026-12-23): the World Boss and its minions
import { withArenaWorld } from './arena/arenaWorldData'; // custom (owner 2026-12-23): Arena 6v6
import { withSaintCircus } from './dungeon/saintCircusData'; // custom (owner 2026-12-15): Saint Morning Circus
import { withCoralIsle } from './dungeon/coralIsleData'; // custom (owner 2026-12-20): Coral Isle

/** NULL_ID, written `=` in `propItem.txt`: the `exclusive` and `baseIgnore` of an item that takes off and hides nothing. */
export const NO_PART = -1;

/**
 * A client text: its `TID_*` name, text and ARGB colour, and the number `defineText.h` gives the name (`textId`), which the
 * server names it by (DEFINEDTEXT); none in game files converted before the converter kept the numbers.
 */
export interface ClientText extends TextEntry {
  textId?: number;
}

/** The client texts by `TID_*` name (`textClient.inc`): the text and its ARGB colour, what GETTEXT and GETTEXTCOLOR give. */
export type Texts = ReadonlyMap<string, ClientText>;

/**
 * The converter's game-data catalogs (`data/*.json`), looked up the way Neuz looks the same things up.
 */
export interface GameData {
  /** `MoverProp` by the `MI_*` id that ADD_OBJ sends (`WebMover.index`). */
  movers: Map<number, WebMover>;
  /** The items that show a part model, by item id (`II_*`). */
  items: Map<number, WebItemModel>;
  /** The characters of `character.inc` by their key, lower-cased: `CProject::GetCharacter` (`Project.h:1376-1384`) lower-cases the key it is given. */
  npcs: Map<string, WebNpc>;
  nameColors: WebNameColors;
  /** The honour titles of `honorList.txt` by honour id (`CTitleManager::GetTitle`). */
  honorTitles: Map<number, string>;
  /**
   * 2026-11-11: the count that earns each honour title (`CTitleManager::GetNeedCount( id, -1 )`), empty without
   * `data/honorNeeds.json` (game files converted before it): the honour window then lists no title.
   */
  honorNeeds: ReadonlyMap<number, number>;
  /**
   * The web folder name of each world of `World.inc`, by world id (`WI_*`, what the world server sends in WORLD_READINFO):
   * `CWorldMng::Open` (`worldmng.cpp:206`) opens a world by that id. It lists every world, converted or not; the world is
   * converted if `worlds/<name>/manifest.json` is in the asset index.
   */
  worlds: Map<number, string>;
  /** Every item of `propItem.txt` by item id (`II_*`), with the columns the fight reads; a repeated id keeps the later row. */
  itemProps: Map<number, WebItemProp>;
  /**
   * The jobs of `propJob.inc`, `jobs[JOB_*]` (CProject::m_aPropJob), each with its name of etc.inc (`m_aJob[ id ].szName`,
   * what `GetJobString` gives the Character window).
   */
  jobs: WebJob[];
  /** The character EXP table of `ExpTable.inc`, `exp[level]` (CProject::m_aExpCharacter), the 64-bit columns as bigint. */
  exp: ExpRow[];
  /** The client texts by `TID_*` name. */
  texts: Texts;
  /** The effect (converted file and scale) of each `XI_*` id of mdlDyna.inc. */
  effects: Map<number, WebEffectRef>;
  /**
   * The job skills of `propSkill.txt` by skill id (`SI_*`, what a player's skill slot calls `dwSkill`; CProject::GetSkillProp),
   * each with its levels of `propSkillAdd.csv`. The common skills (items' and buffs' effects) are not in it.
   */
  skills: Map<number, WebSkill>;
  /**
   * Piece 7 M5: the worlds whose `.wld` says `fly 0` (`CWorld::m_bFly` false), by world id. Empty without the optional
   * `data/worldNoFly.json`: every world then allows flight, the `.wld`'s default.
   */
  noFlyWorlds: ReadonlySet<number>;
  /**
   * 2026-11-15 (housing): the controls (`OT_CTRL`) whose model was converted, by `CI_*` id (an ADD_OBJ's index, a housing
   * item's `linkKind`). Empty without the optional `data/ctrls.json`: no control is drawn.
   */
  ctrls: ReadonlyMap<number, WebCtrl>;
  /** 2026-11-05: the sets, socket cards and accessories the item tooltip shows; absent without `data/itemEtc.json`. */
  itemEtc?: ItemEtc;
  /** 2026-11-09: the chat's word filter and help texts; absent without `data/chat.json` (the converter's `chat` stage). */
  chat?: WebChat;
  /** 2026-11-10: the set jewels' stats and the jewel windows' descriptions; absent without `data/ultimate.json`. */
  ultimate?: WebUltimate;
  /** custom (owner 2026-12-10): the ids of every item an NPC shop sells, for the inventory's rarity light (gearRarity.ts);
   *  absent without `data/shopSold.json`, and then nothing is marked Rare. */
  shopSold?: ReadonlySet<number>;
  /**
   * 2026-11-09 (pets R1): the raised pets' table of `pet.inc` (`CPetProperty`), `pets.kinds[PK_*]`; absent without
   * `data/pets.json`: a summoned egg is still drawn (`MI_PET_EGG`), a hatched pet is not.
   */
  pets?: WebPets;
}

/**
 * An item of an items.json from before the converter kept `exclusive` and `baseIgnore` lacks them. That reads as the `=`
 * cell of the table, NULL_ID: the item takes off and hides nothing.
 */
const withHides = (item: WebItemModel): WebItemModel => ({
  ...item, exclusive: item.exclusive ?? NO_PART, baseIgnore: item.baseIgnore ?? NO_PART,
});

/**
 * A mover of a movers.json from before the converter kept `flying` (`dwFlying`) or `atk1` (`dwAtk1`) lacks them: it does
 * not fly, and attacks with no item (`NULL_ID`, -1).
 */
const withLaterColumns = (mover: WebMover): WebMover => ({
  ...mover, flying: mover.flying ?? false, atk1: mover.atk1 ?? -1,
});

/**
 * An item of an itemProps.json from before the converter kept `packMax` (`dwPackMax`) lacks it: it reads as 1, one to a
 * slot, so the task bar counts nothing and keeps no item id for it.
 */
const withPackMax = (prop: WebItemProp): WebItemProp => withCustomItemTime({ ...prop, packMax: prop.packMax ?? 1 });

/** A job of a jobs.json from before the converter kept the job's name (etc.inc) lacks it: it reads as no name. */
const withTitle = (job: WebJob): WebJob => ({ ...job, title: job.title ?? '' });

/**
 * The asset index lists none of `keys`: the game files on the server were converted by a version older than these
 * catalogs (`npm run convert -- --only data` makes them).
 */
export class GameDataMissingError extends Error {
  constructor(readonly keys: string[]) {
    super(`the asset index has no ${keys.join(', ')}: the game files are older than this version`);
    this.name = 'GameDataMissingError';
  }
}

/**
 * Loads the twelve catalogs. The converter writes the movers, items, item props, skills and characters as arrays of records
 * that carry their own id or key (`gameDataStage.ts`), the honour titles, worlds, texts and effects as objects keyed
 * by the id as text, the jobs and EXP rows as arrays in table order, and the EXP columns as decimal text (they pass
 * 2^53), which become bigint here. A repeated id or key keeps the later record, as `CProject::LoadCharacter`'s
 * `SetAt` does. A catalog that is not in the asset index fails the load with a `GameDataMissingError`, before
 * anything is fetched; one that cannot be fetched fails it with the download's error.
 */
export async function loadGameData(store: Pick<AssetStore, 'json' | 'url'>): Promise<GameData> {
  const missing = Object.values(GAME_DATA_KEYS).filter((key) => store.url(key) === null);
  if (missing.length > 0) throw new GameDataMissingError(missing);
  const [movers, items, npcs, nameColors, honorTitles, worlds, itemProps, jobs, exp, texts, effects, skills] = await Promise.all([
    store.json<WebMover[]>(GAME_DATA_KEYS.movers),
    store.json<WebItemModel[]>(GAME_DATA_KEYS.items),
    store.json<WebNpc[]>(GAME_DATA_KEYS.npcs),
    store.json<WebNameColors>(GAME_DATA_KEYS.nameColors),
    store.json<WebHonorTitles>(GAME_DATA_KEYS.honorTitles),
    store.json<WebWorlds>(GAME_DATA_KEYS.worlds),
    store.json<WebItemProp[]>(GAME_DATA_KEYS.itemProps),
    store.json<WebJob[]>(GAME_DATA_KEYS.jobs),
    store.json<WebExpRow[]>(GAME_DATA_KEYS.exp),
    store.json<WebTexts>(GAME_DATA_KEYS.texts),
    store.json<WebEffectsIndex>(GAME_DATA_KEYS.effectsIndex),
    store.json<WebSkill[]>(GAME_DATA_KEYS.skills),
  ]);
  const noFly = store.url(WORLD_NO_FLY_KEY) === null ? [] : await store.json<number[]>(WORLD_NO_FLY_KEY);
  // 2026-11-26: with the wing cards' stats, which only the server's Resource has (`items/wingCards.ts`)
  const itemEtc = store.url(ITEM_ETC_KEY) === null
    ? undefined : withSCardStats(withWingCardStats(itemEtcOf(await store.json<WebItemEtc>(ITEM_ETC_KEY))));
  const chat = store.url(CHAT_KEY) === null ? undefined : await store.json<WebChat>(CHAT_KEY);
  const ultimate = store.url(ULTIMATE_KEY) === null ? undefined : await store.json<WebUltimate>(ULTIMATE_KEY);
  const shopSold = store.url(SHOP_SOLD_KEY) === null ? undefined : new Set(await store.json<number[]>(SHOP_SOLD_KEY));
  const pets = store.url(PETS_KEY) === null ? undefined : await store.json<WebPets>(PETS_KEY); // pets R1
  const ctrls = store.url(CTRLS_KEY) === null ? [] : await store.json<WebCtrl[]>(CTRLS_KEY); // 2026-11-15 (housing)
  // 2026-11-11: the honour titles' needs (the honour window); none in game files converted before it
  const honorNeeds = store.url(HONOR_NEEDS_KEY) === null ? {} : await store.json<WebHonorNeeds>(HONOR_NEEDS_KEY);
  // custom (owner 2026-12-01): and the daily dungeon's run world and monsters (dungeon/dungeonData.ts)
  // custom (owner 2026-12-12): and EX Floor 1's (dungeon/exFloorData.ts)
  // custom (owner 2026-12-15): and Frozen Kebaras' (dungeon/frozenKebarasData.ts) and Saint Morning Circus' (dungeon/saintCircusData.ts)
  // custom (owner 2026-12-23): and Arena 6v6's world (arena/arenaWorldData.ts)
  const hasAsset = (key: string): boolean => store.url(key) !== null;
  return withWorldBoss(withGiantPets(withMocoPet(withArenaWorld(withCoralIsle(withSaintCircus(withFrozenKebaras(withExFloor(withRunDungeonMovers(withRunDungeonWorlds({
    movers: new Map(movers.map((mover) => [mover.index, withLaterColumns(mover)])),
    // custom (owner 2026-12-14): with the worn parts of cFlyFF's capes (`items/cfCapes.ts`)
    items: withJetBlackParts(withBlackFashionParts(withSnowyRudolfParts(withJobGearSetParts(withAuroraSetParts(withSoccerSetParts(withDodgersSetParts(withCfCapeParts(new Map(items.map((item) => [item.id, withHides(item)])))))))))),
    // custom (owner 2026-12-07): with Hide and Seek's Openg, an NPC only the server's Resource has (`hideSeek/hideSeekData.ts`);
    // custom (owner 2026-12-12/13) and the Christmas exchange's Santa (`xmas/xmasData.ts`)
    npcs: withXmasSanta(withHideSeekNpc(new Map(npcs.map((npc) => [npc.key.toLowerCase(), npc])))),
    nameColors,
    honorTitles: new Map(Object.entries(honorTitles).map(([id, title]) => [Number(id), title])),
    honorNeeds: new Map(Object.entries(honorNeeds).map(([id, need]) => [Number(id), need])),
    worlds: new Map(Object.entries(worlds).map(([id, folder]) => [Number(id), folder])),
    // 2026-11-18: with the ground mount's item, a custom item the client's packs never had (`groundMount.ts`); 2026-11-19
    // with the Craft Stone too (`items/craftCardRules.ts`); 2026-11-26 and the wing cards (`items/wingCards.ts`); 2026-11-27
    // and the vote reward's two 2-hour scrolls (`items/voteScrolls.ts`); 2026-11-30 and the OSF Premium Gacha Box
    // (`items/quizGacha.ts`); custom (owner 2026-12-07) and Hide and Seek's four prize boxes (`items/hideSeekBoxes.ts`),
    // and the Scroll of Triple Awakening and the Scroll of Greater Smelting (`items/newScrolls.ts`); custom (owner
    // 2026-12-09) and the eight CBT carry-over boxes (`items/cbtBoxes.ts`); custom (owner 2026-12-14) and the seven new
    // characters' Blinkwings (`items/starterBlinkwings.ts`) and the cFlyFF capes (`withCfCapes`); custom (owner
    // 2026-12-12/13) and Ornaments, Holly and Mistletoe (`xmas/xmasData.ts`); custom (owner 2026-12-15, guild-buffs) and
    // the guild buffs' three banners (`items/guildBanners.ts`); custom (owner 2026-12-19) and the jet black fashion (`items/blackFashion.ts`), sets and wing capes (`items/jetBlackSets.ts`)
    // custom (owner 2026-12-29): and the job cards' own icons (`items/jobGear.ts`)
    itemProps: withJobCardIcons(withMaxSkillsScroll(withRevivalScrolls(withSCards(withAutoPlayCapsules(withObsidian(withRebirthIcons(withStallKeepers(withJetBlackSets(withBlackFashion(withSnowyRudolf(withAuroraSets(withGuildBanners(withSoccerSets(withDodgersSet(withAuroraPieces(withXmasItems(withCfCapes(withStarterBlinkwings(withCbtBoxes(withNewScrolls(withHideSeekBoxes(withQuizGacha(withVoteScrolls(withWingCards(withCraftStone(
      withGroundMount(new Map(itemProps.map((prop) => [prop.id, withPackMax(prop)]))))))))))))))))))))))))))))),
    jobs: jobs.map(withTitle),
    exp: exp.map((row) => ({
      exp1: BigInt(row.exp1), exp2: BigInt(row.exp2), lpPoint: row.lpPoint, limitExp: BigInt(row.limitExp),
    })),
    texts: new Map(Object.entries(texts).map(([id, { text, color, textId }]): [string, ClientText] => [
      id, textId === undefined ? { id, text, color } : { id, text, color, textId },
    ])),
    effects: new Map(Object.entries(effects).map(([id, effect]) => [Number(id), effect])),
    skills: new Map(withCustomSkillTimes(skills).map((skill) => [skill.id, skill])),
    noFlyWorlds: new Set(noFly),
    ctrls: new Map(ctrls.map((ctrl) => [ctrl.id, ctrl])),
    ...(itemEtc !== undefined ? { itemEtc } : {}),
    ...(chat !== undefined ? { chat } : {}),
    ...(ultimate !== undefined ? { ultimate } : {}),
    ...(shopSold !== undefined ? { shopSold } : {}),
    ...(pets !== undefined ? { pets } : {}),
  }), hasAsset), hasAsset), hasAsset), hasAsset), hasAsset), hasAsset)))); // custom (owner 2026-12-06): Dark Ivillis's dark models, when converted
}
