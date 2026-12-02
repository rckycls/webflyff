// custom (owner 2026-11-24, the Item Directory): the World's item-source scripts, read token by token as its loaders read
// them (CScript, so `II_*`, `MI_*`, `IK3_*` ... are #define values; ScriptReader's atoi clamps a value past 2^31 - 1 to
// 2147483647, as the VS 2022 CRT's atoi the World is built with does):
//
//   propMoverEx.inc     CProject::LoadPropMoverEx      Source/_Common/Project.cpp:2652-2925  Maxitem, DropItem, DropKind,
//                                                                                           DropGold of each mover
//   propDropEvent.inc   CProject::LoadDropEvent        Project.cpp:3646-3693                the world-wide drops
//   expTable.inc        CProject::LoadExpTable         Project.cpp:3446-3460                expDropLuck (122 x 11)
//   propGiftbox.inc     CProject::LoadGiftbox          Project.cpp:3894-4013                the gift boxes
//   propPackItem.inc    CProject::LoadPackItem         Project.cpp:4125-4170                the packages
//   except.txt          CProject::LoadExcept           Project.cpp:4680-4768                per-language item overrides
//   Exchange_Script.txt CExchange::Load_Script         Source/_Common/Exchange.cpp:34-215   the NPC exchanges
//
// Only the statements that matter to where an item comes from are kept; the others are read past the way the loaders
// read past them.

import { FormatError } from '../errors';
import { ScriptReader, atoi } from '../script/cscript';
import type { ScriptToken } from '../script/cscript';

/** Told what a script names that no header defines (the C++ logs "<name> Not Found." and reads 0). */
export type ScriptWarn = (message: string) => void;

/** GetNumber, but a name no header defines reads 0 with a warning instead of failing the whole file. */
function lenientNumber(r: ScriptReader, what: string, warn?: ScriptWarn): number {
  try {
    return r.number(what);
  } catch (error) {
    if (!(error instanceof FormatError) || !/is not a #define/.test(error.message)) throw error;
    warn?.(error.message);
    return 0;
  }
}

/** One `DropItem` or `DropGold` of a mover, in list order (CDropItemGenerator::m_dropItems). */
export type MoverDropEntry =
  | { kind: 'item'; item: number; probability: number; level: number; number: number }
  | { kind: 'gold'; min: number; max: number };

/** A mover's drop lists (MoverProp::m_DropItemGenerator, m_DropKindGenerator). */
export interface MoverDrops {
  /** `Maxitem` (`m_dwMax`), 0 when no block of the mover sets it. */
  maxItems: number;
  entries: MoverDropEntry[];
  /** The `IK3_*` of each `DropKind`, in order (its two numbers are not used: the level range comes from the mover). */
  kinds: number[];
}

const valueOf = (tok: ScriptToken): number => tok.value ?? atoi(tok.text);

/**
 * Past a block the way InterpretRandomItem (Project.cpp:3239) and each AI `#` section read one, the `{` already read: on
 * to its FIRST `}` (a `{` inside is read past, not counted). `onToken` sees each token before it.
 */
export function skipToClose(r: ScriptReader, onToken?: (tok: ScriptToken) => void): void {
  for (let tok = r.token('the end of a block'); !(tok.kind === 'symbol' && tok.text === '}'); tok = r.token('the end of a block')) {
    onToken?.(tok);
  }
}

/**
 * propMoverEx.inc's `AI { #Scan { ... } #battle { ... } #move { ... } }`, its `AI` already read, as
 * CProject::LoadPropMoverEx_AI reads it (Source/_Common/ProjectLux.cpp:416): each `#` section ends at its first `}`, the
 * block at the `}` after its sections. (2026-12-02: MI_GRRR4's `#move { loot d 5 { } }` has one `}` more than its `{`s
 * by count; the World ends the mover there, so counting depth ran MI_KRRR's drops into MI_GRRR4.) `onToken` sees each
 * token of a section with the section's name (`#battle`, as written).
 */
export function walkAiBlock(r: ScriptReader, onToken?: (section: string, tok: ScriptToken) => void): void {
  r.token("'{'");
  for (let tok = r.token("a # section or '}'"); !(tok.kind === 'symbol' && tok.text === '}'); tok = r.token("a # section or '}'")) {
    const section = tok.text;
    r.token("'{'");
    skipToClose(r, onToken === undefined ? undefined : (t) => onToken(section, t));
  }
}

/** Past a `{ ... }` group, the `{` already read: on to its matching `}`. */
function skipGroup(r: ScriptReader): void {
  let depth = 1;
  while (depth > 0) {
    const tok = r.token('the end of a block');
    if (tok.kind === 'symbol' && tok.text === '{') depth++;
    else if (tok.kind === 'symbol' && tok.text === '}') depth--;
  }
}

/**
 * propMoverEx.inc: each `MI_* { ... }` block's drops, by mover id. A mover with two blocks keeps both blocks' drops in
 * order (AddTail), and the last `Maxitem`. The `AI { ... }` block and `randomItem { ... }` are passed over whole.
 */
export function readPropMoverExDrops(
  text: string, defines: ReadonlyMap<string, number>, file = 'propMoverEx.inc', warn?: ScriptWarn,
): Map<number, MoverDrops> {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readPropMoverExDrops', cppRef: 'Source/_Common/Project.cpp:2652 CProject::LoadPropMoverEx',
  });
  const movers = new Map<number, MoverDrops>();
  for (let id = r.done() ? undefined : lenientNumber(r, 'a mover id', warn); id !== undefined;
    id = r.done() ? undefined : lenientNumber(r, 'a mover id', warn)) {
    let drops = movers.get(id);
    if (drops === undefined) movers.set(id, (drops = { maxItems: 0, entries: [], kinds: [] }));
    r.token("'{'");
    let tok = r.token('a statement');
    while (!(tok.kind === 'symbol' && tok.text === '}')) {
      const word = tok.text;
      if (word.toLowerCase() === 'ai') {
        walkAiBlock(r);
      } else if (word === 'randomItem') {
        r.token("'{'");
        skipToClose(r);
      } else if (word === 'Maxitem') {
        r.token("'='");
        drops.maxItems = r.number('Maxitem');
      } else if (word === 'DropItem') {
        r.token("'('");
        const item = lenientNumber(r, 'the item', warn);
        r.token("','");
        const probability = r.number('the probability');
        r.token("','");
        const level = r.number('the level');
        r.token("','");
        const number = r.number('the number');
        r.token("')'");
        drops.entries.push({ kind: 'item', item, probability: probability >>> 0, level, number });
      } else if (word === 'DropKind') {
        r.token("'('");
        const ik3 = lenientNumber(r, 'the kind', warn);
        r.token("','");
        r.number('the first unique');
        r.token("','");
        r.number('the second unique');
        r.token("')'");
        drops.kinds.push(ik3);
      } else if (word === 'DropGold') {
        r.token("'('");
        const min = r.number('gold min');
        r.token("','");
        const max = r.number('gold max');
        r.token("')'");
        drops.entries.push({ kind: 'gold', min, max });
      }
      tok = r.token('a statement');
    }
  }
  return movers;
}

/** One line of propDropEvent.inc. */
export interface DropEventLine {
  item: number;
  probability: number;
  level: number;
  number: number;
  minLevel: number;
  maxLevel: number;
}

/** propDropEvent.inc: every `DropItem( item, probability, level, number, min, max )`, in file order. */
export function readDropEvents(
  text: string, defines: ReadonlyMap<string, number>, file = 'propDropEvent.inc', warn?: ScriptWarn,
): DropEventLine[] {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readDropEvents', cppRef: 'Source/_Common/Project.cpp:3646 CProject::LoadDropEvent',
  });
  const lines: DropEventLine[] = [];
  for (let tok = r.tokenOrEnd(); tok !== undefined; tok = r.tokenOrEnd()) {
    if (tok.text !== 'DropItem') continue;
    r.token("'('");
    const item = lenientNumber(r, 'the item', warn);
    r.token("','");
    const probability = r.number('the probability') >>> 0;
    r.token("','");
    const level = r.number('the level');
    r.token("','");
    const number = r.number('the number');
    r.token("','");
    const minLevel = r.number('the min level');
    r.token("','");
    const maxLevel = r.number('the max level');
    r.token("')'");
    lines.push({ item, probability, level, number, minLevel, maxLevel });
  }
  return lines;
}

/** expTable.inc's `expDropLuck` block (`m_adwExpDropLuck[122][11]`): the numbers row by row, or null without the block. */
export function readExpDropLuck(text: string, file = 'expTable.inc'): number[][] | null {
  const r = new ScriptReader(text, new Map(), new Map(), {
    file, reader: 'readExpDropLuck', cppRef: 'Source/_Common/Project.cpp:3446 CProject::LoadExpTable',
  });
  for (let tok = r.tokenOrEnd(); tok !== undefined; tok = r.tokenOrEnd()) {
    if (tok.text !== 'expDropLuck') continue;
    r.token("'{'");
    const flat: number[] = [];
    for (let next = r.token('a number'); !(next.kind === 'symbol' && next.text === '}'); next = r.token('a number')) {
      // GetNumber: a sign is a token of its own
      if (next.kind === 'symbol' && next.text === '-') flat.push((-atoi(r.token('a number').text)) >>> 0);
      else flat.push(atoi(next.text) >>> 0);
    }
    const rows: number[][] = [];
    for (let i = 0; i < 122; i++) rows.push(Array.from({ length: 11 }, (_, k) => flat[i * 11 + k] ?? 0));
    return rows;
  }
  return null;
}

/** A gift box's entries: the item, its count, and its share of the box's 1,000,000 (after CGiftboxMan::Verify). */
export interface GiftboxEntry {
  item: number;
  count: number;
  /** The entry's running total out of 1,000,000 (`adwProbability`), the last one made exactly 1,000,000. */
  cumulative: number;
}

/** The multiplier each GiftBox statement gives its numbers (LoadGiftbox): GiftBox x100, GiftBox2 x1, ... GiftBox6 x10. */
const GIFTBOX_SCALE: ReadonlyMap<string, { scale: number; extra: number }> = new Map([
  ['GiftBox', { scale: 100, extra: 0 }], ['GiftBox2', { scale: 1, extra: 0 }], ['GiftBox3', { scale: 100, extra: 1 }],
  ['GiftBox4', { scale: 100, extra: 2 }], ['GiftBox5', { scale: 10, extra: 2 }], ['GiftBox6', { scale: 10, extra: 3 }],
]);

/** propGiftbox.inc: each box's entries by box item. A box named twice keeps adding to the same list (AddItem). */
export function readGiftboxes(text: string, defines: ReadonlyMap<string, number>, file = 'propGiftbox.inc'): Map<number, GiftboxEntry[]> {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readGiftboxes', cppRef: 'Source/_Common/Project.cpp:3894 CProject::LoadGiftbox',
  });
  const boxes = new Map<number, { sum: number; entries: GiftboxEntry[] }>();
  for (let tok = r.tokenOrEnd(); tok !== undefined; tok = r.tokenOrEnd()) {
    const how = GIFTBOX_SCALE.get(tok.text);
    if (how === undefined) continue;
    const id = r.number('the gift box');
    let box = boxes.get(id);
    if (box === undefined) boxes.set(id, (box = { sum: 0, entries: [] }));
    r.token("'{'");
    for (let next = r.token('an item'); !(next.kind === 'symbol' && next.text === '}'); next = r.token('an item')) {
      const item = valueOf(next);
      const probability = r.number('the probability');
      const count = r.number('the count');
      for (let i = 0; i < how.extra; i++) r.number('a flag');
      // DWORD arithmetic, as AddItem's nSum
      box.sum = (box.sum + ((probability * how.scale) >>> 0)) >>> 0;
      box.entries.push({ item, count, cumulative: box.sum });
    }
  }
  const out = new Map<number, GiftboxEntry[]>();
  for (const [id, box] of boxes) {
    // Verify: the last running total gets 1,000,000 - nSum added (unsigned), so it is exactly 1,000,000
    const last = box.entries.at(-1);
    if (last !== undefined) last.cumulative = 1_000_000;
    out.set(id, box.entries);
  }
  return out;
}

/** propPackItem.inc: each package's items and counts, by package item. */
export function readPackItems(
  text: string, defines: ReadonlyMap<string, number>, file = 'propPackItem.inc',
): Map<number, Array<{ item: number; count: number }>> {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readPackItems', cppRef: 'Source/_Common/Project.cpp:4125 CProject::LoadPackItem',
  });
  const packs = new Map<number, Array<{ item: number; count: number }>>();
  for (let tok = r.tokenOrEnd(); tok !== undefined; tok = r.tokenOrEnd()) {
    if (tok.text !== 'PackItem') continue;
    const id = r.number('the package');
    r.number('the span');
    r.token("'{'");
    const list = packs.get(id) ?? [];
    for (let next = r.token('an item'); !(next.kind === 'symbol' && next.text === '}'); next = r.token('an item')) {
      const item = valueOf(next);
      r.number('the ability option');
      const count = r.number('the count');
      list.push({ item, count });
    }
    packs.set(id, list);
  }
  return packs;
}

/** except.txt for one language: the items whose world drop is off (`m_setExcept`), and the `dwShopAble` it sets. */
export interface ExceptRules {
  noWorldDrop: Set<number>;
  shopAble: Map<number, number>;
}

/** except.txt, for the World's language and sub-language (WorldServer.ini's LANG, and its sub-language). */
export function readExcept(
  text: string, defines: ReadonlyMap<string, number>, language: number, subLanguage: number, file = 'except.txt',
): ExceptRules {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readExcept', cppRef: 'Source/_Common/Project.cpp:4680 CProject::LoadExcept',
  });
  const rules: ExceptRules = { noWorldDrop: new Set(), shopAble: new Map() };
  const isClose = (tok: ScriptToken): boolean => tok.kind === 'symbol' && tok.text === '}';
  for (let tok = r.tokenOrEnd(); tok !== undefined; tok = r.tokenOrEnd()) {
    const lang = valueOf(tok);
    const sub = r.number('the sub-language');
    r.token("'{'");
    const ours = lang === language && sub === subLanguage;
    for (let block = r.token('ItemProp'); !isClose(block); block = r.token('ItemProp')) {
      if (block.text !== 'ItemProp') continue;
      r.token("'{'");
      for (let idTok = r.token('an item'); !isClose(idTok); idTok = r.token('an item')) {
        const id = valueOf(idTok);
        r.token("'{'");
        for (let attr = r.token('an attribute'); !isClose(attr); attr = r.token('an attribute')) {
          if (!ours) continue;
          if (attr.text === 'dwShopAble' || attr.text === 'worldDrop') {
            r.token("'='");
            const value = r.number(attr.text);
            r.token("';'");
            if (attr.text === 'dwShopAble') rules.shopAble.set(id, value);
            else if (value === 0) rules.noWorldDrop.add(id);
          } else if (attr.text === 'fFlightSpeed') {
            r.token("'='"); r.float(attr.text); r.token("';'");
          } else if (['dwCircleTime', 'dwFlag', 'dwLimitLevel1', 'dwSkillReadyType'].includes(attr.text)) {
            r.token("'='"); r.number(attr.text); r.token("';'");
          }
        }
      }
    }
  }
  return rules;
}

/** One SET of an exchange menu (CExchange::__SET). */
export interface ExchangeSet {
  /** The set's text: its `TID_*` define value (`nSetTextId`, GetDefineNum), -1 for a name that is not defined. */
  titleId: number;
  needs: Array<{ item: number; count: number }>;
  /** Campus points it also needs (CONDITION_POINT); the set lists them but the window cannot check them. */
  needsPoints: boolean;
  /** `nPayNum`: how many of `pay` one exchange gives. */
  payNum: number;
  /** The pay list after Load_Script's corrections: a total over 1,000,000 cut, under it topped up on the last entry. */
  pay: Array<{ item: number; count: number; probability: number }>;
}

/** Exchange_Script.txt: each menu's sets, by `MMI_*` value (m_mapExchange; a menu named twice keeps the first). */
export function readExchanges(
  text: string, defines: ReadonlyMap<string, number>, file = 'Exchange_Script.txt',
): Map<number, ExchangeSet[]> {
  const r = new ScriptReader(text, defines, new Map(), {
    file, reader: 'readExchanges', cppRef: 'Source/_Common/Exchange.cpp:34 CExchange::Load_Script',
  });
  const isClose = (tok: ScriptToken): boolean => tok.kind === 'symbol' && tok.text === '}';
  // CScript::GetDefineNum: a name's #define value (-1 for one that is not defined); the scanner leaves numbers as text
  const defineOf = (tok: ScriptToken): number => (tok.value !== undefined ? tok.value : tok.kind === 'number' ? atoi(tok.text) : -1);
  const menus = new Map<number, ExchangeSet[]>();
  for (let menuTok = r.tokenOrEnd(); menuTok !== undefined; menuTok = r.tokenOrEnd()) {
    const menu = defineOf(menuTok);
    r.token("'{'");
    const sets: ExchangeSet[] = [];
    let count = 0;
    for (let tok = r.token('DESCRIPTION or SET'); !isClose(tok); tok = r.token('DESCRIPTION or SET')) {
      if (tok.text === 'DESCRIPTION') {
        r.token("'{'");
        skipGroup(r);
      } else if (tok.text === 'SET') {
        count++;
        const set: ExchangeSet = { titleId: defineOf(r.token('the set text')), needs: [], needsPoints: false, payNum: 0, pay: [] };
        r.token("'{'");
        for (let part = r.token('a part'); !isClose(part); part = r.token('a part')) {
          if (part.text === 'RESULTMSG') {
            r.token("'{'");
            skipGroup(r);
          } else if (part.text === 'CONDITION' || part.text === 'REMOVE') {
            r.token("'{'");
            for (let it = r.token('an item'); !isClose(it); it = r.token('an item')) {
              const item = it.text === 'PENYA' ? -2 : defineOf(it);
              const n = r.number('a count');
              if (part.text === 'CONDITION') set.needs.push({ item, count: n });
            }
          } else if (part.text === 'CONDITION_POINT' || part.text === 'REMOVE_POINT') {
            r.token("'{'");
            for (let it = r.token('a point'); !isClose(it); it = r.token('a point')) {
              r.number('points');
              if (part.text === 'CONDITION_POINT') set.needsPoints = true;
            }
          } else if (part.text === 'PAY') {
            set.payNum = r.number('the pay count');
            r.token("'{'");
            let sum = 0;
            let open = true;
            for (let it = r.token('an item'); !isClose(it); it = r.token('an item')) {
              const item = defineOf(it);
              const n = r.number('a count');
              let probability = r.number('a probability');
              // an optional flag: a number written after the probability (SetMark / GoMark: CScanner's tokenType NUMBER; the
              // next entry's item name is an identifier there, which ScriptReader has turned into its define's value)
              const peek = r.tokenOrEnd();
              if (peek !== undefined && !(peek.kind === 'number' && peek.value === undefined)) r.unread();
              sum += probability;
              if (sum > 1_000_000) {
                if (open) {
                  probability -= sum - 1_000_000;
                  set.pay.push({ item, count: n, probability });
                  open = false;
                }
              } else {
                set.pay.push({ item, count: n, probability });
                if (sum === 1_000_000) open = false;
              }
            }
            const last = set.pay.at(-1);
            if (sum < 1_000_000 && last !== undefined) last.probability += 1_000_000 - sum;
          }
        }
        if (count <= 15) sets.push(set);
      }
    }
    if (!menus.has(menu)) menus.set(menu, sets);
  }
  return menus;
}
