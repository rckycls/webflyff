// custom (owner 2026-12-08, "make a secondary window for Awaken Window. Its just info on each stat on whats the values available
// you may get for awakening"): the Awaken info window's data side: the table the converter's `awakening` stage writes
// (`data/randomOption.json`, the server's Resource/randomoption.inc, loaded the first time the window opens) turned into what the
// window lists for one kind of item, with the World's own rolls (Source/_Common/randomoption.cpp):
//
//   lines   `DetermineRandomOptionSize`: xRandom( sum of the 3 weights ) -> 1, 2 or 3 lines (the Scroll of Triple Awakening: 3)
//   stat    `DetermineRandomOptionDst`: each line on its own, xRandom( sum of the part's stats' weights ); a suit, a weapon or a
//           shield rolls on the whole Awakening block, gauntlets, boots and a helmet on their six stats
//           (`AwakeningExtension`, AWAKENING_PART_STATS)
//   value   `DetermineRandomOptionAdj`: xRandom( 1,000,000,000 ) against the values' weights added up in file order
//
// The words are the item tooltip's (`PutAwakeningBlessing`, itemTooltip.ts): the stat's TID text, a value as `+5` or, for a stat
// in %, `+5%` (Attack Speed's / 20). Two values the tooltip shows alike (Attack Speed's 500 and 511, both +25%) are one row with
// their chances added. Nothing here touches the DOM, so it is tested on its own (test/awakenInfo.test.ts).
//
// The chances are said the way a player counts them (owner 2026-12-08, "make the percentages more readable ... maybe just use
// fractions"): one number a value, the chance that one line comes out as that stat at that value, as `1 in 190 lines`
// (`chanceText`, rounded by `roundOneIn`), and a stat's own as `any value: 1 in 14 lines`.

import { AWAKENING_PART_STATS, RANDOM_OPTION_KEY, RANDOM_OPTION_ROLL } from '@flyffweb/formats';
import type { WebRandomOptionKind, WebRandomOptions } from '@flyffweb/formats';
import type { AssetStore } from '@flyffweb/scene';
import { dstTid, isDstRate, rateValue } from './itemTooltip';
import type { TooltipData } from './itemTooltip';

/** The window's tabs: an item kind each, its `PARTS_*` (the part that picks its table, `GetRandomOptionKindIndex`). */
export const INFO_TABS: ReadonlyArray<{ label: string; part: number }> = [
  { label: 'Weapon', part: 10 }, { label: 'Shield', part: 11 }, { label: 'Suit', part: 2 },
  { label: 'Gauntlet', part: 4 }, { label: 'Boots', part: 5 }, { label: 'Helmet', part: 6 },
];

/** The lines a Scroll of Triple Awakening always gives (custom 2026-12-07, `AwakeLineCount`'s fixed count). */
export const TRIPLE_LINES = 3;

/** One value a stat can land on: the tooltip's words for it (`+20`, `+5%`) and its chances in 0..1. */
export interface InfoValue {
  text: string;
  /** The chance that the stat, once rolled, lands on this value. */
  chance: number;
  /** The chance that one line is this stat at this value (the stat's chance a line x `chance`). */
  perLine: number;
}

/** One stat the chosen kind of item can roll. */
export interface InfoStat {
  dst: number;
  /** The tooltip's name for it (`TID_TOOLTIP_*`), or `DST <n>` when the texts lack it. */
  name: string;
  /** The chance that one line is this stat, in 0..1. */
  chance: number;
  values: InfoValue[];
  /** The tabs' kinds of item that can roll it, in the tabs' order. */
  items: string[];
}

/** What the window lists for one kind of item. */
export interface AwakenInfo {
  /** The chances of 1, 2 and 3 lines, in 0..1. */
  lines: [number, number, number];
  stats: InfoStat[];
}

/**
 * The table, or null when the asset index lacks it (said through `report`, with what to run) or it cannot be downloaded or
 * read (said the same way). A table of an unknown version, or one without its Awakening block, counts as missing.
 */
export async function loadRandomOptions(
  store: Pick<AssetStore, 'json' | 'url'>, report: (error: Error) => void,
): Promise<WebRandomOptions | null> {
  if (store.url(RANDOM_OPTION_KEY) === null) {
    report(new Error('randomOption.json missing: run npm run convert -- --only awakening'));
    return null;
  }
  try {
    const table = await store.json<WebRandomOptions>(RANDOM_OPTION_KEY);
    if (table === null || typeof table !== 'object' || table.version !== 1 || table.awakening === null || typeof table.awakening !== 'object') {
      report(new Error('randomOption.json is not a table this client reads'));
      return null;
    }
    return table;
  } catch (error) {
    report(error instanceof Error ? error : new Error(String(error)));
    return null;
  }
}

/** The stats of the Awakening block a `part` rolls on: all of them, or the six of a gauntlet's, boots' or helmet's. */
function partStats(kind: WebRandomOptionKind, part: number): WebRandomOptionKind['stats'] {
  const only = AWAKENING_PART_STATS.get(part);
  return only === undefined ? kind.stats : kind.stats.filter((stat) => only.includes(stat.dst));
}

/** A value as the tooltip shows it: `+5`, `-5`, or `+5%` for a stat in % (Attack Speed's value / 20). */
export function valueText(dst: number, value: number): string {
  const sign = value < 0 ? '-' : '+';
  return isDstRate(dst) ? `${sign}${Math.abs(rateValue(dst, value))}%` : `${sign}${Math.abs(value)}`;
}

/**
 * Each value's chance (`DetermineRandomOptionAdj`): its share of xRandom( 1,000,000,000 ), the weights added up in file order
 * (so a total past 1,000,000,000 cuts the last ones, and a total short of it leaves the rest to the World's error and 0).
 * Values the tooltip shows alike are one row, their chances added, in the place of the first.
 */
function valuesOf(dst: number, values: ReadonlyArray<readonly [number, number]>, statChance: number): InfoValue[] {
  const rows: InfoValue[] = [];
  let reached = 0;
  for (const [value, weight] of values) {
    const top = Math.min(RANDOM_OPTION_ROLL, reached + Math.max(0, weight));
    const chance = (top - reached) / RANDOM_OPTION_ROLL;
    reached = top;
    if (chance <= 0) continue;
    const text = valueText(dst, value);
    const same = rows.find((row) => row.text === text);
    if (same !== undefined) {
      same.chance += chance;
      same.perLine += statChance * chance;
    } else {
      rows.push({ text, chance, perLine: statChance * chance });
    }
  }
  return rows;
}

/** What `part`'s kind of item can get: the lines' chances, then each stat in the file's order with its chance and values. */
export function awakenInfo(table: WebRandomOptions, part: number, texts: TooltipData['texts']): AwakenInfo {
  const kind = table.awakening!;
  const linesTotal = kind.lines.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  const lines = kind.lines.map((weight) => (linesTotal > 0 ? Math.max(0, weight) / linesTotal : 0)) as [number, number, number];
  const stats = partStats(kind, part);
  const total = stats.reduce((sum, stat) => sum + Math.max(0, stat.weight), 0);
  const rolled = new Set<number>();
  return {
    lines,
    stats: stats.flatMap((stat): InfoStat[] => {
      // a DST written twice is one stat: its weights added (each copy is a slot of the roll), the first copy's values
      const copies = stats.filter((other) => other.dst === stat.dst);
      if (rolled.has(stat.dst)) return [];
      rolled.add(stat.dst);
      const weight = copies.reduce((sum, copy) => sum + Math.max(0, copy.weight), 0);
      const chance = total > 0 ? weight / total : 0;
      const tid = dstTid(stat.dst);
      const name = (tid === undefined ? '' : texts.get(tid)?.text ?? '').trim();
      return [{
        dst: stat.dst,
        name: name === '' ? `DST ${stat.dst}` : name,
        chance,
        values: valuesOf(stat.dst, stat.values, chance),
        items: INFO_TABS.filter((tab) => partStats(kind, tab.part).some((other) => other.dst === stat.dst)).map((tab) => tab.label),
      }];
    }),
  };
}

/**
 * The N of `1 in N`, rounded the way a person says it: to the nearest whole under 100, the nearest 10 under 1,000, the nearest
 * 100 under 10,000, and 2 significant figures from there (30.2 -> 30, 185.9 -> 190, 2,431 -> 2,400, 71,428 -> 71,000).
 */
export function roundOneIn(n: number): number {
  if (n < 100) return Math.max(1, Math.round(n));
  if (n < 1_000) return Math.round(n / 10) * 10;
  if (n < 10_000) return Math.round(n / 100) * 100;
  const step = 10 ** (Math.floor(Math.log10(n)) - 1);
  return Math.round(n / step) * step;
}

/** A whole number with comma separators (`71,000`), the same on every computer. */
function withCommas(n: number): string {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/**
 * A chance in 0..1 in words: `1 in 190 lines` under a half (N rounded by `roundOneIn`), `7 in 10 lines` from a half,
 * `every line` from 99.5%, `never` at 0. `one` and `many` name what is counted (a line, lines; a time, times).
 */
export function chanceText(chance: number, one = 'line', many = 'lines'): string {
  if (!(chance > 0)) return 'never';
  if (chance >= 0.995) return `every ${one}`;
  if (chance >= 0.5) return `${Math.min(9, Math.round(chance * 10))} in 10 ${many}`;
  return `1 in ${withCommas(roundOneIn(1 / chance))} ${many}`;
}

/**
 * How many lines an awakening gives, in a sentence: `Each awakening gives 1, 2 or 3 lines (about equally likely).` when their
 * chances are within 10 points of each other, else each count with its own chance (`1 line (7 in 10 times), ...`).
 */
export function linesText(lines: readonly number[]): string {
  const can = lines.map((chance, index) => ({ count: index + 1, chance })).filter((line) => line.chance > 0);
  if (can.length === 0) return 'Awakening gives no lines.';
  const noun = (count: number): string => (count === 1 ? 'line' : 'lines');
  const list = (words: string[]): string => (words.length === 1 ? words[0]! : `${words.slice(0, -1).join(', ')} or ${words.at(-1)!}`);
  if (can.length === 1) return `Each awakening gives ${can[0]!.count} ${noun(can[0]!.count)}.`;
  const chances = can.map((line) => line.chance);
  if (Math.max(...chances) - Math.min(...chances) <= 0.1) {
    return `Each awakening gives ${list(can.map((line) => String(line.count)))} lines (about equally likely).`;
  }
  return `Each awakening gives ${list(can.map((line) => `${line.count} ${noun(line.count)} (${chanceText(line.chance, 'time', 'times')})`))}.`;
}
