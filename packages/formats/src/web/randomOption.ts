// custom (owner 2026-12-08, the Awaken window's info window): `data/randomOption.json`, the server's `Resource/randomoption.inc`
// as the World loads it (`CRandomOptionProperty::LoadScript`, Source/_Common/randomoption.cpp:22-83), written by the converter's
// `awakening` stage. The weights are kept as the file writes them (the C++ adds them up as it reads). Optional: it is not one
// of GAME_DATA_KEYS, and the client loads it only when the info window first opens.
//
//   Awakening  35 35 30          the weights of 1, 2 and 3 lines (`m_anRandomOptionProb`, rolled `xRandom( sum )`)
//   {
//     DST_STR  7                 a stat and its weight among the block's stats (`RANDOM_OPTION::nProb`)
//     {
//       5  472511552             a value and its weight of 1,000,000,000 (`AdjData`, rolled `xRandom( 1000000000 )`)
//       ...
//     }
//     ...
//   }

export const RANDOM_OPTION_KEY = 'data/randomOption.json';

/** What a value's weights are out of: `DetermineRandomOptionAdj`'s `xRandom( 1000000000 )` (randomoption.cpp:306). */
export const RANDOM_OPTION_ROLL = 1_000_000_000;

/** One stat of a block: its `DST_*`, its weight among the block's stats, and each value with its weight, in file order. */
export interface WebRandomOptionStat {
  dst: number;
  weight: number;
  values: Array<[value: number, weight: number]>;
}

/** One block (`Awakening`, `Blessing`, `SystemPet`, `EatPet`): the weights of 1, 2 and 3 lines, and its stats. */
export interface WebRandomOptionKind {
  lines: [number, number, number];
  stats: WebRandomOptionStat[];
}

/** The file's blocks by name (`eAwakening`, `eBlessing`, `eSystemPet`, `eEatPet`); a block the file lacks is null. */
export interface WebRandomOptions {
  version: 1;
  awakening: WebRandomOptionKind | null;
  blessing: WebRandomOptionKind | null;
  systemPet: WebRandomOptionKind | null;
  eatPet: WebRandomOptionKind | null;
}

/**
 * The stats gauntlets, boots and helmets can get (`CRandomOptionProperty::AwakeningExtension`, randomoption.cpp:415-447):
 * written in the C++, not the file. Each part's table is the Awakening block's lines of these stats, at their own weights
 * (`GetRandomOptionKindIndex`, :330-339). A suit, a weapon or a shield rolls on the whole block. Keys are `PARTS_*`.
 */
export const AWAKENING_PART_STATS: ReadonlyMap<number, readonly number[]> = new Map([
  // PARTS_HAND: DST_CHR_CHANCECRITICAL, DST_ATKPOWER, DST_SPELL_RATE, DST_ATTACKSPEED, DST_MP_MAX, DST_FP_MAX
  [4, [9, 83, 75, 24, 36, 37]],
  // PARTS_FOOT: DST_CRITICAL_BONUS, DST_SPEED, DST_ADJDEF, DST_HP_MAX, DST_MP_MAX, DST_FP_MAX
  [5, [77, 11, 26, 35, 36, 37]],
  // PARTS_CAP: DST_STR, DST_DEX, DST_INT, DST_STA, DST_MP_MAX, DST_FP_MAX
  [6, [1, 2, 3, 4, 36, 37]],
]);
