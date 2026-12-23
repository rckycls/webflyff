// `npx tsx apps/client/scripts/genAwakening.ts`: writes src/site/awakeningData.json, the Rates page's list of awakening
// options (owner 2026-12-22), from the converted game data (dist/assets: randomOption.json, the server's randomoption.inc,
// and the tooltip's words) with the game's own Awaken Info rules (world/items/awakenInfo.ts). The website holds no game
// code, so the numbers are written out here; run it again after the odds change and a convert.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RANDOM_OPTION_KEY, type WebRandomOptions } from '@flyffweb/formats';
import { INFO_TABS, awakenInfo, roundOneIn } from '../src/world/items/awakenInfo';
import type { TooltipData } from '../src/world/items/itemTooltip';

const clientRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const assets = path.resolve(clientRoot, '../../dist/assets');
const index = JSON.parse(readFileSync(path.join(assets, 'index.json'), 'utf8')) as { files: Record<string, string> };
const read = (key: string): unknown => {
  const file = index.files[key];
  if (file === undefined) throw new Error(`the asset index has no ${key}`);
  return JSON.parse(readFileSync(path.join(assets, file), 'utf8'));
};

const table = read(RANDOM_OPTION_KEY) as WebRandomOptions;
const texts = new Map(Object.entries(read('data/texts.json') as Record<string, { text: string }>)) as unknown as TooltipData['texts'];

const parts = INFO_TABS.map((tab) => {
  const info = awakenInfo(table, tab.part, texts);
  return {
    label: tab.label,
    stats: info.stats.map((stat) => {
      const top = stat.values.at(-1)!;
      return {
        name: stat.name.replace(/\s*[:+]\s*$/, ''),
        low: stat.values[0]!.text,
        high: top.text,
        oneIn: roundOneIn(1 / stat.chance),
        topOneIn: roundOneIn(1 / top.perLine),
      };
    }),
  };
});
const missing = parts.flatMap((part) => part.stats).filter((stat) => stat.name.startsWith('DST '));
if (missing.length > 0) throw new Error(`no words for ${missing.map((s) => s.name).join(', ')}`);
const out = path.join(clientRoot, 'src/site/awakeningData.json');
writeFileSync(out, `${JSON.stringify({ lines: awakenInfo(table, INFO_TABS[0]!.part, texts).lines, parts }, null, 1)}\n`);
console.log(`${out}: ${parts.map((p) => `${p.label} ${p.stats.length}`).join(', ')}`);
