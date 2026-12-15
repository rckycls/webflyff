// custom (owner 2026-12-15): Frozen Kebaras, the frost models, textures and chests (web client only).
//
//   npm run frozen:kebaras -- --client <client folder> --map <Resource/World/WdFrozenKebaras> --out <work folder>
//   npm run convert -- --client <work folder> --out dist/assets --only "<the list the run prints at its end>"
//
// --map is the folder the server repo's map script writes. Into <work folder> go: the map folder as it is
// (World/WdFrozenKebaras); the six monsters' models (frostAssets.ts) as Model/mvr_frz<name>.o3d with their .chr and every
// texture set (-et, -etNN) painted as frz_<file>; the map's frost objects as Model/obj_Frz<name>.o3d; the chest of Marse's
// as ctrl_frzchest01 to 04 (the lid's own animation is in the copied file) with frz_chest01 to 04. Every copy is read back
// and must have the original's shape. The client's three .res packs are copied in so the converter can open <work folder>
// as a client; the client folder is only read. The convert run ends with "ui: 2 failed" (DmgEffect.inc, icon_target.inc),
// as after dark:ivillis. Without these files the world still opens (plain textures, original monsters).

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { modelFileName, readLnd, readO3d } from '@flyffweb/formats';
import { ClientFs } from '../ClientFs';
import { loadWorldIndexes } from '../world/convertWorld';
import { renameO3dTextures } from '../dark/darkAssets';
import { PACKS, findFile, materialTextures, shape, textureVariants } from '../dark/modelCopy';
import {
  CHEST_SOURCE, FROST_CHESTS, FROST_MONSTERS, FROST_OBJECTS, chestPaint, sortPlaced, frostDds, frostModelName, frostObject, frostPixel,
  frostTexture, frostTextureShared, objectTint,
} from './frostAssets';

const bytesOf = (file: string): Uint8Array => new Uint8Array(fs.readFileSync(file));

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { client: { type: 'string' }, map: { type: 'string' }, out: { type: 'string' } } });
  if (values.client === undefined || values.map === undefined || values.out === undefined) {
    throw new Error('usage: --client <client folder> --map <WdFrozenKebaras folder> --out <work folder>');
  }
  const client = path.resolve(values.client), map = path.resolve(values.map), out = path.resolve(values.out);
  const inside = path.relative(client, out);
  if (inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside))) {
    throw new Error(`the work folder ${out} is inside the client folder; the client folder is only read`);
  }
  if (fs.readdirSync(map).filter((name) => /\.lnd$/i.test(name)).length === 0) throw new Error(`${map} holds no .lnd tiles`);
  const modelDir = path.join(client, 'Model'), textureDir = path.join(modelDir, 'TextureMid');
  const outModels = path.join(out, 'Model'), outTextures = path.join(outModels, 'TextureMid');
  const outMap = path.join(out, 'World', 'WdFrozenKebaras');
  for (const dir of [outTextures, outMap]) fs.mkdirSync(dir, { recursive: true });
  for (const pack of PACKS) fs.copyFileSync(findFile(client, pack), path.join(out, pack));
  const textureFiles = fs.readdirSync(textureDir);

  for (const name of fs.readdirSync(map)) fs.copyFileSync(path.join(map, name), path.join(outMap, name));

  /** What each texture file written was painted by, so that two models sharing a file cannot paint it two ways. */
  const painted = new Map<string, string>();
  const paintFile = (src: string, to: string, rule: string, paint: (rgb: [number, number, number]) => readonly [number, number, number]): void => {
    const before = painted.get(to);
    if (before !== undefined && before !== rule) throw new Error(`${to} is painted by two rules (${before}, ${rule})`);
    painted.set(to, rule);
    fs.writeFileSync(path.join(outTextures, to), frostDds(bytesOf(src), paint, src));
  };

  /** `Model/<from>.o3d` as `<to>.o3d`, its textures named by `rename`; gives the texture names it had. */
  const copyModel = (from: string, to: string, rename: (texture: string) => string): string[] => {
    const file = findFile(modelDir, `${from}.o3d`);
    const bytes = bytesOf(file);
    const original = readO3d(bytes, path.basename(file));
    const names = materialTextures(original);
    const copy = renameO3dTextures(bytes, `${to}.o3d`, names, rename, file);
    const check = readO3d(copy, `${to}.o3d`);
    const expected = [...names.keys()].map(rename).sort().join(', ');
    const got = [...materialTextures(check).keys()].sort().join(', ');
    if (!check.nameMatches || got !== expected || shape(check) !== shape(original)) {
      throw new Error(`${to}.o3d does not read back as a copy of ${file} (${got} / ${expected})`);
    }
    fs.writeFileSync(path.join(outModels, `${to}.o3d`), copy);
    return [...names.keys()];
  };

  /** Every variant file of each texture in `names`, painted. */
  const paintTextures = (
    model: string, names: string[], rule: string, paint: (rgb: [number, number, number]) => readonly [number, number, number],
    rename: (file: string) => string = frostTexture,
  ): string[] => {
    const made: string[] = [];
    for (const texture of names) {
      const variants = textureVariants(textureFiles, texture);
      if (variants.length === 0) throw new Error(`${model}: texture ${texture} is not in ${textureDir}`);
      for (const file of variants) {
        paintFile(path.join(textureDir, file), rename(file), rule, paint);
        made.push(rename(file));
      }
    }
    return made;
  };

  let textures = 0;
  const claimed = new Set<string>(); // textures an earlier monster is painted with
  for (const { name, model, paint } of FROST_MONSTERS) {
    const to = frostModelName(name);
    const own = (texture: string): string => (claimed.has(texture.toLowerCase()) ? frostTextureShared(texture) : frostTexture(texture));
    const names = copyModel(model, to, own);
    fs.copyFileSync(findFile(modelDir, `${model}.chr`), path.join(outModels, `${to}.chr`));
    const made = paintTextures(model, names, to, paint, own);
    for (const texture of names) claimed.add(texture.toLowerCase());
    textures += made.length;
    console.log(`${to}.o3d + .chr  (${model})  ${made.join(', ')}`);
  }

  for (const name of FROST_OBJECTS) {
    const tint = objectTint(name);
    if (tint === undefined) throw new Error(`${name}: no tint rule`);
    const to = `obj_${frostObject(name)}`;
    const names = copyModel(`obj_${name}`, to, frostTexture);
    const made = paintTextures(name, names, `obj:${tint.join()}`, (rgb) => frostPixel(rgb, tint));
    textures += made.length;
    console.log(`${to}.o3d  (obj_${name})  ${made.join(', ')}`);
  }

  // every other model the map places, and its terrain textures, unchanged: the work folder is complete by itself, so the
  // narrow convert of it keeps them in the manifest (the converter drops a placed model that is not in the client folder)
  const clientFs = await ClientFs.open(client);
  const indexes = loadWorldIndexes(clientFs);
  const placed = new Set<string>();
  const layers = new Set<number>();
  for (const name of fs.readdirSync(map).filter((n) => /\.lnd$/i.test(n))) {
    const land = readLnd(bytesOf(path.join(map, name)), name);
    for (const rec of land.objects) if (!(rec.scale[0] === 0 && rec.scale[1] === 0 && rec.scale[2] === 0)) placed.add(`${rec.objType}:${rec.index}`);
    for (const layer of land.layers) layers.add(layer.textureId);
  }
  const sorted = sortPlaced(placed, indexes.models);
  if (sorted.unknown.length > 0) throw new Error(`the map places objects the model index does not know: ${sorted.unknown.join(', ')}`);
  const placedFrost = new Set(sorted.frost.map((elem) => elem.name.toLowerCase()));
  const notPlaced = FROST_OBJECTS.filter((name) => !placedFrost.has(name.toLowerCase()));
  if (notPlaced.length > 0) throw new Error(`frost objects the map does not place (take them out of FROST_OBJECTS): ${notPlaced.join(', ')}`);
  const stems = (file: string): string => file.replace(/\.[^.]*$/, '').toLowerCase();
  const only: string[] = ['mvr_frz*', 'frz_*', 'obj_frz*', 'ctrl_frz*', 'wdfrozenkebaras*'];
  const outWorldTextures = path.join(out, 'World', 'TextureMid');
  fs.mkdirSync(outWorldTextures, { recursive: true });
  let plainTextures = 0;
  for (const elem of sorted.plain) {
    const wanted = modelFileName(elem);
    const real = clientFs.find('Model', wanted);
    if (real === null) throw new Error(`the map places ${elem.name} (${wanted}), which is neither in the client nor copied`);
    const bytes = bytesOf(real);
    const names = materialTextures(readO3d(bytes, path.basename(real)));
    fs.writeFileSync(path.join(outModels, path.basename(real)), bytes);
    only.push(stems(path.basename(real)));
    for (const texture of names.keys()) {
      const variants = textureVariants(textureFiles, texture);
      if (variants.length === 0) throw new Error(`${wanted}: texture ${texture} is not in ${textureDir}`);
      for (const file of variants) {
        fs.copyFileSync(path.join(textureDir, file), path.join(outTextures, file));
        only.push(stems(file));
        plainTextures++;
      }
    }
  }
  const terrainDir = clientFs.find('World', 'TextureMid');
  for (const id of layers) {
    const texture = indexes.terrain.get(id);
    if (texture === undefined || terrainDir === null) continue;
    fs.copyFileSync(findFile(terrainDir, texture.file), path.join(outWorldTextures, path.basename(findFile(terrainDir, texture.file))));
    only.push(stems(texture.file));
  }
  console.log(`${sorted.plain.length} other models (${plainTextures} textures) and ${layers.size} terrain layers copied unchanged`);

  for (const { model, texture, kind } of FROST_CHESTS) {
    const names = copyModel(CHEST_SOURCE, model, () => texture);
    if (names.length !== 1) throw new Error(`${CHEST_SOURCE}: one texture expected, it has ${names.join(', ')}`);
    paintFile(findFile(textureDir, names[0]!), texture, `chest:${kind}`, chestPaint(kind));
    textures++;
    console.log(`${model}.o3d  (${CHEST_SOURCE}, ${names[0]})  ${texture}  ${kind}`);
  }
  console.log(`${FROST_MONSTERS.length} monsters, ${FROST_OBJECTS.length} objects, ${FROST_CHESTS.length} chests, ${textures} textures -> ${out}`);
  console.log(`convert with: npm run convert -- --client <work folder> --out <assets folder> --only "${[...new Set(only)].join(',')}"`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
