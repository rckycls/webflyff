// custom (owner 2026-12-15): Saint Morning Circus, the map's files (web client only).
//
//   npm run saint:circus -- --client <client folder> --map <Resource/World/WdSaintCircus> --out <work folder>
//   npm run convert -- --client <work folder> --out dist/assets --only "<the list the run prints at its end>"
//
// custom (owner 2026-12-20): `--world WdCoralIsle` does the same for another such map (`npm run coral:isle`): Coral Isle's,
// which also has only the original models and textures; its sea is the .lnd files' water, drawn with the converted water.
//
// --map is the folder the server repo's map script writes. The map uses only models and textures of the original client, so
// nothing is painted. Into <work folder> go: the map folder as it is (World/WdSaintCircus); every model the map places
// (Model/<name>.o3d, found by mdlObj.inc and mdlDyna.inc) with every texture variant it uses (Model/TextureMid); the map's
// terrain textures (World/TextureMid); and the client's three .res packs, so that the converter can open <work folder> as a
// client. The client folder is only read. The run ends with the exact convert line; the nine monsters need nothing (their
// models are the originals', already in the converted assets). Without these files the world stays unmapped and the world
// screen says it is not available.

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { modelFileName, readLnd, readO3d } from '@flyffweb/formats';
import { ClientFs } from '../ClientFs';
import { loadWorldIndexes } from '../world/convertWorld';
import { PACKS, findFile, materialTextures, textureVariants } from '../dark/modelCopy';
import { onlyList, placedIds, placedModels, stemOf } from './circusAssets';

const bytesOf = (file: string): Uint8Array => new Uint8Array(fs.readFileSync(file));

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { client: { type: 'string' }, map: { type: 'string' }, out: { type: 'string' }, world: { type: 'string', default: 'WdSaintCircus' } },
  });
  if (values.client === undefined || values.map === undefined || values.out === undefined) {
    throw new Error(`usage: --client <client folder> --map <${values.world} folder> --out <work folder>`);
  }
  const client = path.resolve(values.client), map = path.resolve(values.map), out = path.resolve(values.out);
  const inside = path.relative(client, out);
  if (inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside))) {
    throw new Error(`the work folder ${out} is inside the client folder; the client folder is only read`);
  }
  const tiles = fs.readdirSync(map).filter((name) => /\.lnd$/i.test(name));
  if (tiles.length === 0) throw new Error(`${map} holds no .lnd tiles`);
  const modelDir = path.join(client, 'Model'), textureDir = path.join(modelDir, 'TextureMid');
  const outModels = path.join(out, 'Model'), outTextures = path.join(outModels, 'TextureMid');
  const outWorldTextures = path.join(out, 'World', 'TextureMid');
  const outMap = path.join(out, 'World', values.world);
  for (const dir of [outTextures, outWorldTextures, outMap]) fs.mkdirSync(dir, { recursive: true });
  for (const pack of PACKS) fs.copyFileSync(findFile(client, pack), path.join(out, pack));
  for (const name of fs.readdirSync(map)) fs.copyFileSync(path.join(map, name), path.join(outMap, name));
  const textureFiles = fs.readdirSync(textureDir);

  const clientFs = await ClientFs.open(client);
  const indexes = loadWorldIndexes(clientFs);
  const lands = tiles.map((name) => readLnd(bytesOf(path.join(map, name)), name));
  const placed = placedIds(lands.map((land) => land.objects));
  const layers = new Set<number>();
  for (const land of lands) for (const layer of land.layers) layers.add(layer.textureId);
  const sorted = placedModels(placed, indexes.models);
  if (sorted.unknown.length > 0) throw new Error(`the map places objects the model index does not know: ${sorted.unknown.join(', ')}`);

  const only: string[] = [];
  let textures = 0;
  for (const elem of sorted.models) {
    const real = clientFs.find('Model', modelFileName(elem));
    if (real === null) throw new Error(`the map places ${elem.name}, which is not in the client`);
    const bytes = bytesOf(real);
    fs.writeFileSync(path.join(outModels, path.basename(real)), bytes);
    only.push(stemOf(path.basename(real)));
    for (const texture of materialTextures(readO3d(bytes, path.basename(real))).keys()) {
      const variants = textureVariants(textureFiles, texture);
      if (variants.length === 0) throw new Error(`${elem.name}: texture ${texture} is not in ${textureDir}`);
      for (const file of variants) {
        fs.copyFileSync(path.join(textureDir, file), path.join(outTextures, file));
        only.push(stemOf(file));
        textures++;
      }
    }
  }
  const terrainDir = clientFs.find('World', 'TextureMid');
  for (const id of layers) {
    const texture = indexes.terrain.get(id);
    if (texture === undefined || terrainDir === null) continue;
    const file = findFile(terrainDir, texture.file);
    fs.copyFileSync(file, path.join(outWorldTextures, path.basename(file)));
    only.push(stemOf(texture.file));
  }
  console.log(`${sorted.models.length} models (${textures} textures) and ${layers.size} terrain layers copied unchanged -> ${out}`);
  console.log(`convert with: npm run convert -- --client <work folder> --out <assets folder> --only "${onlyList(only, values.world.toLowerCase())}"`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
