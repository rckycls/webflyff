// Custom (owner 2026-12-13): the 14 extra ground mounts are drawn with cFlyFF's board models. Their files are not in git
// (third-party, and the repo is public): this copies the few each one needs from a cFlyFF resource folder into the V15
// client folder, where the converter finds them. Data only is read; a file already there with other bytes is not
// overwritten.
//
// It also writes each mount's golden copy (owner 2026-12-14): the same model under the name item_cf_<n>_gold, with its
// textures and icon recoloured gold (`goldDds`). Those are made files, so a run writes them again.
//
//   npx tsx tools/import_mounts.ts --from <cFlyFF_09112026_Res> --client <Client>
//   npm run convert -- --client <Client> --only "cf_*,item_cf_*"

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readO3d } from '@flyffweb/formats';
import { goldDds, renameO3dTextures } from './convert/src/dark/darkAssets';

/** `Client/Model/item_cf_<n>.o3d`, n from 3074 to 3087. */
const MODELS = Array.from({ length: 14 }, (_, i) => 3074 + i);

const { values } = parseArgs({ options: { from: { type: 'string' }, client: { type: 'string' } } });
if (!values.from || !values.client) throw new Error('usage: import_mounts.ts --from <cFlyFF folder> --client <Client>');
const from = path.join(values.from, 'Client');
const client = values.client;

async function copy(source: string, target: string): Promise<boolean> {
  const bytes = await fs.readFile(source);
  const there = await fs.readFile(target).catch(() => null);
  if (there !== null) {
    if (!there.equals(bytes)) throw new Error(`${target} exists with other contents: not overwritten`);
    return false;
  }
  await fs.writeFile(target, bytes);
  return true;
}

const golden = (name: string): string => name.replace(/(\.[^.]+)$/, '_gold$1');

async function writeGold(source: string, target: string): Promise<void> {
  await fs.writeFile(target, goldDds(new Uint8Array(await fs.readFile(source)), source));
}

let copied = 0;
let made = 0;
for (const n of MODELS) {
  const model = `item_cf_${n}.o3d`;
  const bytes = await fs.readFile(path.join(from, 'Model', model));
  const parsed = readO3d(new Uint8Array(bytes), model);
  // each stored texture name, and how many materials name it (`renameO3dTextures` finds every one)
  const stored = new Map<string, number>();
  for (const object of [...parsed.lods.flat(), ...(parsed.collision ? [parsed.collision] : [])]) {
    for (const { texture } of object.materials) if (texture !== '') stored.set(texture, (stored.get(texture) ?? 0) + 1);
  }
  const textures = new Set([...stored.keys()].map((name) => name.toLowerCase()));
  const files: [string, string][] = [
    [path.join(from, 'Model', model), path.join(client, 'Model', model)],
    [path.join(from, 'Item', `cf_item_${n}.dds`), path.join(client, 'Item', `cf_item_${n}.dds`)],
    ...[...textures].map((name): [string, string] => [
      path.join(from, 'Model', 'Texture', name), path.join(client, 'Model', 'TextureMid', name),
    ]),
  ];
  for (const [source, target] of files) if (await copy(source, target)) copied++;
  const goldModel = golden(model);
  await fs.writeFile(path.join(client, 'Model', goldModel),
    renameO3dTextures(new Uint8Array(bytes), goldModel, stored, (name) => golden(name.toLowerCase()), model));
  await writeGold(path.join(from, 'Item', `cf_item_${n}.dds`), path.join(client, 'Item', `cf_item_${n}_gold.dds`));
  for (const name of textures) {
    await writeGold(path.join(from, 'Model', 'Texture', name), path.join(client, 'Model', 'TextureMid', golden(name)));
  }
  made += 2 + textures.size;
}
console.log(`import_mounts: ${copied} files copied, ${made} golden files written`);
