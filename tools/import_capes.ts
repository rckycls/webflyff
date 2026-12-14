// Custom (owner 2026-12-14): the capes made of cFlyFF's parts (apps/client/src/world/items/cfCapes.ts). Their files are
// not in git (third-party, and the repo is public): this copies each part model and its textures from a cFlyFF resource
// folder into the V15 client folder, and draws each cape's icon from its own model (`cape_icon.ts`, owner 2026-12-15), which
// a run writes again. Data only is read.
//
//   npx tsx tools/import_capes.ts --from <cFlyFF_09112026_Res> --client <Client>
//   npm run convert -- --client <Client> --only "<the pattern it prints>"

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readDds, readO3d } from '@flyffweb/formats';
import type { O3dModel, RgbaImage } from '@flyffweb/formats';
import { CF_CAPES } from '../apps/client/src/world/items/cfCapes';
import { capeIcon } from './cape_icon';
import { copy } from './cflyff_copy';
import { encodeDds32 } from './convert/src/ex/lavaTexture';

const { values } = parseArgs({ options: { from: { type: 'string' }, client: { type: 'string' } } });
if (!values.from || !values.client) throw new Error('usage: import_capes.ts --from <cFlyFF folder> --client <Client>');
const from = path.join(values.from, 'Client');
const client = values.client;

const names = new Map((await fs.readdir(path.join(from, 'Model'))).map((name) => [name.toLowerCase(), name]));
const textures = new Set<string>();
const models = new Map<string, O3dModel>();
let copied = 0;
for (const cape of CF_CAPES) {
  for (const part of new Set([cape.male, cape.female])) {
    const model = names.get(`part_${part}.o3d`);
    if (model === undefined) throw new Error(`cFlyFF has no Part_${part}.o3d`);
    const source = path.join(from, 'Model', model);
    const parsed = readO3d(new Uint8Array(await fs.readFile(source)), model);
    models.set(part, parsed);
    for (const object of [...parsed.lods.flat(), ...(parsed.collision ? [parsed.collision] : [])]) {
      for (const { texture } of object.materials) if (texture !== '') textures.add(texture.toLowerCase());
    }
    if (await copy(source, path.join(client, 'Model', model))) copied++;
  }
}
for (const name of textures) {
  if (await copy(path.join(from, 'Model', 'Texture', name), path.join(client, 'Model', 'TextureMid', name))) copied++;
}
// a man's part is what the icon shows; only two capes have another for a woman
const pictures = new Map<string, RgbaImage>();
for (const name of textures) {
  const bytes = new Uint8Array(await fs.readFile(path.join(client, 'Model', 'TextureMid', name)));
  pictures.set(name, readDds(bytes, name).image);
}
for (const cape of CF_CAPES) {
  const icon = capeIcon(models.get(cape.male)!, (name) => pictures.get(name)!);
  await fs.writeFile(path.join(client, 'Item', `${cape.icon}.dds`), encodeDds32(icon));
}
console.log(`import_capes: ${copied} files copied, ${CF_CAPES.length} icons drawn`);
const stems = [...textures].map((name) => name.replace(/\.[^.]+$/, ''));
console.log(`--only "part_cf_*,itm_cfcape*,${stems.join(',')}"`);
