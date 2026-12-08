// custom (owner 2026-12-08, the Awaken window's info window): `randomoption.inc`, read as the World reads it
// (`CRandomOptionProperty::LoadScript` and `LoadScriptBlock`, Source/_Common/randomoption.cpp:22-83), token by token (CScript):
//
//   <block> n1 n2 n3             Awakening, Blessing, SystemPet or EatPet; the weights of 1, 2 and 3 lines
//   {
//     <DST> weight               a stat (`DST_*`, a #define) and its weight among the block's stats
//     {
//       value weight ...         its values, each with its weight of 1,000,000,000; a value may be negative
//     }
//     ...
//   }
//
// A word outside the four blocks' names is skipped one token at a time, as the C++ loop does. The weights are kept as written
// (the C++ adds them up as it reads); the values' weights adding up to other than 1,000,000,000 is the caller's to report (the
// C++ logs "Awakening: nDst = ..." and goes on).

import { ScriptReader } from '../script/cscript';
import type { WebRandomOptionKind, WebRandomOptionStat, WebRandomOptions } from '../web/randomOption';

const READER = 'readRandomOption';
const CPP_REF = 'Source/_Common/randomoption.cpp:22 CRandomOptionProperty::LoadScriptBlock';

/** The blocks by the file's names (`LoadScript`, :65-74). */
const BLOCKS = new Map<string, keyof Omit<WebRandomOptions, 'version'>>([
  ['Awakening', 'awakening'], ['Blessing', 'blessing'], ['SystemPet', 'systemPet'], ['EatPet', 'eatPet'],
]);

/**
 * Reads the text of `randomoption.inc` (see `decodeScript`) with `defines` for its `DST_*` names. A block written twice
 * keeps both lists of stats, one after the other, as the C++ `push_back`s them; its lines' weights are the last ones.
 */
export function readRandomOption(text: string, defines: ReadonlyMap<string, number>, file = 'randomoption.inc'): WebRandomOptions {
  const r = new ScriptReader(text, defines, new Map(), { file, reader: READER, cppRef: CPP_REF });
  const table: WebRandomOptions = { version: 1, awakening: null, blessing: null, systemPet: null, eatPet: null };
  const closed = (): boolean => r.lastToken()?.text[0] === '}';

  for (let at = r.tokenOrEnd(); at !== undefined; at = r.tokenOrEnd()) {
    const name = BLOCKS.get(at.text);
    if (name === undefined) continue;
    const lines: [number, number, number] = [r.number(`${at.text}'s 1 line`), r.number(`${at.text}'s 2 lines`), r.number(`${at.text}'s 3 lines`)];
    const opening = r.token(`'{' after ${at.text}`);
    if (opening.text !== '{') r.fail(`expected '{' after ${at.text}'s line weights, found "${opening.text}"`, opening);
    const stats: WebRandomOptionStat[] = table[name]?.stats ?? [];
    // `ro.nDst = s.GetNumber()` reads '}' as 0 and leaves it in the token, which ends the loop
    let dst = r.number(`a DST of ${at.text}`);
    while (!closed()) {
      const weight = r.number(`the weight of DST ${dst}`);
      const values = r.token(`'{' of DST ${dst}`);
      if (values.text !== '{') r.fail(`expected '{' after DST ${dst}'s weight, found "${values.text}"`, values);
      const stat: WebRandomOptionStat = { dst, weight, values: [] };
      let value = r.number(`a value of DST ${dst}`);
      while (!closed()) {
        stat.values.push([value, r.number(`the weight of DST ${dst}'s value ${value}`)]);
        value = r.number(`a value of DST ${dst}`);
      }
      stats.push(stat);
      dst = r.number(`a DST of ${at.text}`);
    }
    table[name] = { lines, stats } satisfies WebRandomOptionKind;
  }
  return table;
}
