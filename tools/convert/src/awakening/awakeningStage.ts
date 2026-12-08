// custom (owner 2026-12-08, "a secondary window for Awaken Window ... info on each stat on whats the values available"): the
// `awakening` stage writes `data/randomOption.json` (WebRandomOptions) from the server's own `Resource/randomoption.inc`, the
// table the World rolls awakenings on (this server's high-rate one, not the client packs' copy), its `DST_*` names from the
// Resource folder's define headers. `--only awakening` runs just this stage, in a second. Without a Resource folder or the file
// it says so and writes nothing (the info window then says the table is missing).

import { existsSync } from 'node:fs';
import path from 'node:path';
import { FormatError, RANDOM_OPTION_KEY, RANDOM_OPTION_ROLL, decodeScript, parseDefines, readRandomOption } from '@flyffweb/formats';
import type { WebRandomOptions } from '@flyffweb/formats';
import { resourceFolder } from '../directory/directoryStage';
import type { ResourceReader } from '../directory/directoryStage';
import type { Stage, StageContext } from '../run';
import { matchesOnly } from '../util';

const KIND = 'awakening';
export const RANDOM_OPTION_FILE = 'randomoption.inc';

/**
 * The table, read from the Resource folder's `randomoption.inc` with the defines of its `define*.h`. A stat whose values'
 * weights do not add up to 1,000,000,000 is a warning, as the World's `Error( "Awakening: nDst = ..." )` is.
 */
export function buildRandomOptions(
  res: Pick<ResourceReader, 'file' | 'names'>, warn: (source: string, message: string) => void,
): WebRandomOptions {
  const bytes = res.file(RANDOM_OPTION_FILE);
  if (bytes === null) throw new Error(`Resource/${RANDOM_OPTION_FILE} not found`);
  const defines = new Map<string, number>();
  for (const name of res.names()) if (/^define.*\.h$/i.test(name)) parseDefines(decodeScript(res.file(name)!), defines, name);
  const table = readRandomOption(decodeScript(bytes), defines, RANDOM_OPTION_FILE);
  for (const name of ['awakening', 'blessing', 'systemPet', 'eatPet'] as const) {
    const kind = table[name];
    if (kind === null) continue;
    for (const stat of kind.stats) {
      const total = stat.values.reduce((sum, [, weight]) => sum + weight, 0);
      if (total !== RANDOM_OPTION_ROLL) warn(`Resource/${RANDOM_OPTION_FILE}`, `${name}: DST ${stat.dst}'s values add up to ${total}, not ${RANDOM_OPTION_ROLL}`);
    }
  }
  return table;
}

export const awakeningStage: Stage = {
  name: KIND,
  async run(ctx: StageContext) {
    if (!matchesOnly(KIND, ctx.only)) return;
    const resource = ctx.resource;
    const source = `Resource/${RANDOM_OPTION_FILE}`;
    if (resource === undefined || !existsSync(path.join(resource, RANDOM_OPTION_FILE))) {
      ctx.report.warn(KIND, source, 'no server Resource folder with randomoption.inc (--resource or FLYFF_RESOURCE), so there is no awakening table');
      return;
    }
    try {
      const res = resourceFolder(resource);
      const table = buildRandomOptions(res, (file, message) => ctx.report.warn(KIND, file, message));
      const bytes = new TextEncoder().encode(JSON.stringify(table));
      await ctx.writer.write(RANDOM_OPTION_KEY, bytes, source);
      ctx.report.ok(KIND, source, res.file(RANDOM_OPTION_FILE)?.length ?? 0, bytes.length);
    } catch (error) {
      ctx.report.fail(KIND, error instanceof FormatError ? error.file : source, error);
    }
  },
};
