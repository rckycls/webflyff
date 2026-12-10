export { FormatError } from './errors';
export type { ErrorContext, OffsetUnit } from './errors';
export { BinaryReader } from './binary/BinaryReader';
export type { ReaderContext, Vec3 } from './binary/BinaryReader';
export { decryptByte, readResIndex, readResFile } from './res/res';
export type { ResEntry, ResPack } from './res/res';
export { ResPacks } from './res/ResPacks';
export { decodeScript, tokenize, TokenStream } from './script/scanner';
export type { Token } from './script/scanner';
export { loadDefines, parseDefines } from './script/defines';
export { readWld } from './world/wld';
export type { WorldInfo } from './world/wld';
export { OT, objectLocalMatrix, readObjRecord } from './world/obj';
export type { WorldObjectRecord } from './world/obj';
export {
  HGT,
  MAP_SIZE,
  MAX_LAYER,
  NUM_PATCHES_PER_SIDE,
  PATCH_SIZE,
  cleanHeight,
  heightFlag,
  landFileName,
  readLnd,
} from './world/lnd';
export type { LandLayer, LandTile } from './world/lnd';
export { readDyo } from './world/dyo';
export { readTerrainIndex } from './inc/terrainIndex';
export type { TerrainTexture } from './inc/terrainIndex';
export { modelFileName, readModelIndex } from './inc/modelIndex';
export type { ModelElem } from './inc/modelIndex';
export { STRING_FILES, loadStrings, readStringTable } from './inc/strings';
export { readPropMover } from './inc/propMover';
export type { MoverProp } from './inc/propMover';
export { readPropItem } from './inc/propItem';
export { readAccessories, readPropItemEtc } from './inc/propItemEtc';
export { readPetInc } from './inc/petInc';
export type { ItemProp, RideFlight } from './inc/propItem';
export { readPropSkillAdd } from './inc/propSkillAdd';
export type { SkillAddProp } from './inc/propSkillAdd';
export { readCharacterInc } from './inc/character';
export { readPropQuest } from './inc/propQuest';
export type { QuestDrop } from './inc/propQuest';
export type { CharacterDef } from './inc/character';
export { readPkSetting } from './inc/pkSetting';
export type { PkColors } from './inc/pkSetting';
// custom (owner 2026-12-08): randomoption.inc, for the Awaken window's info window
export { readRandomOption } from './inc/randomOption';
export { AWAKENING_PART_STATS, RANDOM_OPTION_KEY, RANDOM_OPTION_ROLL } from './web/randomOption';
export type { WebRandomOptionKind, WebRandomOptionStat, WebRandomOptions } from './web/randomOption';
export { readHonorList, readHonorNeeds, readHonorTitles } from './inc/honorTitles';
export type { HonorEntry } from './inc/honorTitles';
export { readPropJob } from './inc/propJob';
export type { JobProp } from './inc/propJob';
export { readEtcJobs } from './inc/etcJobs';
export type { EtcJob } from './inc/etcJobs';
export { readExpTable, readPartyExpTable } from './inc/expTable';
export type { ExpRow } from './inc/expTable';
export { readTextClient } from './inc/textClient';
export type { TextEntry } from './inc/textClient';
export { readTexturePack } from './inc/texturePack';
export type { PackFrame, TexturePack } from './inc/texturePack';
export { readContinents } from './inc/continent';
export type { ContinentPolygon } from './inc/continent';
export { readMapMonsterPack } from './inc/mapMonsterPack';
export type { MapFrame, MapMonsterPack, MapMonsterRow } from './inc/mapMonsterPack';
export { WORLD_MAP_KEY } from './web/worldMap';
export type { WebWorldMap, WebWorldMapEntry } from './web/worldMap';
export { QUESTS_KEY, QUEST_FILES, QUEST_KIND } from './web/quests';
export { PARTY_KEY } from './web/party';
export type { WebParty, WebPartySkill } from './web/party';
export type { WebQuest, WebQuestGoal, WebQuestItem } from './web/quests';
export { readIdFileScript } from './inc/soundScript';
export { readRegions } from './world/regions';
export type { RegionRow } from './world/regions';
// 2026-11-24 (item directory): the World's item-source scripts and the .rgn spawns
export { readRespawns } from './world/respawns';
export type { CtrlDrops, RespawnRow, TitledRegion } from './world/respawns';
export {
  readDropEvents, readExcept, readExchanges, readExpDropLuck, readGiftboxes, readPackItems, readPropMoverExDrops,
} from './inc/dropScripts';
export type {
  DropEventLine, ExceptRules, ExchangeSet, GiftboxEntry, MoverDropEntry, MoverDrops, ScriptWarn,
} from './inc/dropScripts';
export {
  readDungeonScript, readGuildQuestSpawns, readMoverSummons, readPartyQuestSpawns, readRandomEventMonsters, readSecretRoomMonsters,
} from './inc/spawnScripts';
export type { QuestSpawn, RoamSpot, ScriptDungeon, ScriptMonster } from './inc/spawnScripts';
export { DROP_ROLL, ITEM_DIRECTORY_KEY, SHOP_SOLD_KEY } from './web/itemDirectory';
export {
  ROLL, TWO_32, belowChance, chestChances, dropRoll, exchangePayChances, giftboxChance, itemChanceFactor, kindItemChance,
  kindThreshold, listChances, luckRowOf, pickChance, questDropChance, round6,
} from './web/dropMath';
export type { ChestDrops, ListEntry } from './web/dropMath';
export type {
  ChancePair, WebDirEventDrop, WebDirMonster, WebDirSource, WebDirSpawn, WebItemDirectory,
} from './web/itemDirectory';
export { AUDIO_KEY } from './web/audio';
export type { WebAudio, WebWorldMusic } from './web/audio';
export { readWorldInc } from './inc/worldInc';
export type { WorldDef } from './inc/worldInc';
export { readChr } from './model/chr';
export type { Bone, Skeleton } from './model/chr';
export { motionFps, readAni, readTm } from './model/ani';
export type { BoneTrack, Motion, MotionFrameAttribute, MotionKey } from './model/ani';
export { NO_BONE, readO3d } from './model/o3d';
export type { GmObject, GmObjectKind, MaterialBlock, O3dMaterial, O3dModel, Rgba } from './model/o3d';
export { readSfx } from './sfx/sfx';
export type { SfxFile, SfxKey, SfxParticle, SfxPart, SfxVersion } from './sfx/sfx';
export type { RgbaImage } from './image/types';
export { decodeDxt1, decodeDxt3, decodeDxt5 } from './image/dxt';
export { readDds } from './image/dds';
export type { DdsImage } from './image/dds';
export { readTga } from './image/tga';
export { readBmp } from './image/bmp';
export { decodeImage } from './image/decode';
export { readCur } from './image/cur';
export type { CursorImage } from './image/cur';
export { flipWinding, toWebMatrix, toWebMatrixInto, toWebPosition, toWebQuaternion } from './web/handedness';
export { webName } from './web/webName';
export { collisionKey, decodeCollisionBin, encodeCollisionBin } from './web/collisionBin';
export { argbToRgba, decodeTileBin, encodeTileBin } from './web/tileBin';
export type { WebTile, WebTileLayer, WebTileObject } from './web/tileBin';
export type { AssetIndex, WorldEffect, WorldManifest } from './web/manifest';
export type { MotionEvents } from './web/motionEvents';
export { sfxTextureName } from './web/effect';
export type { WebEffect, WebEffectPart } from './web/effect';
export { UI_SHEETS_KEY, chatEmoticonKey } from './web/ui';
export type { WebUiSheet, WebUiSheets } from './web/ui';
export type { ModelBoxExtras, SkeletonExtras, SkeletonGrips } from './web/modelExtras';
export { CHAT_KEY, CTRLS_KEY, GAME_DATA_KEYS, HONOR_NEEDS_KEY, ITEM_ETC_KEY, PETS_KEY, ULTIMATE_KEY, WORLD_NO_FLY_KEY } from './web/gameData';
export { textureExKey, textureExName } from './web/textureEx';
export {
  CLOUD_TERRAIN_ID,
  MASK_WATERFRAME,
  TERRAIN_WATER_KEY,
  WTYPE_CLOUD,
  WTYPE_NONE,
  WTYPE_WATER,
  waterOfPatch,
} from './web/terrainWater';
export type { WebTerrainWater } from './web/terrainWater';
export type {
  WebChat,
  WebUltimate,
  WebUltimateJewel,
  WebChatFilter,
  WebEffectRef,
  WebEffectsIndex,
  WebExpRow,
  WebHonorNeeds,
  WebCtrl,
  WebHonorTitles,
  WebAccessory,
  WebItemEtc,
  WebItemModel,
  WebItemProp,
  WebPiercingAvail,
  WebSetItem,
  WebJob,
  WebMover,
  WebNameColors,
  WebNpc,
  WebPetFeedEnergy,
  WebPetKind,
  WebPets,
  WebSkill,
  WebSkillLevelTimes,
  WebTexts,
  WebWorlds,
} from './web/gameData';
