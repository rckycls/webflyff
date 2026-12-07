// custom (owner 2026-12-06): Dark Ivillis, the darker models and textures of the dungeon's monsters (web client only).
//
//   npm run dark:ivillis -- --client <client folder> --out <work folder> [--tint 0.48,0.38,0.56]
//   npm run convert -- --client <work folder> --out dist/assets --only "mvr_dark*,dark_*"
//
// For each model below: Model/<model>.o3d -> <out>/Model/mvr_dark<name>.o3d, its stored name and every texture name
// changed (`dark_<texture>`); Model/<model>.chr -> <out>/Model/mvr_dark<name>.chr (a byte copy: the same skeleton);
// every texture the model names, with its texture-ex variants (`-et`, `-et01`, `-et02`, ...), from Model/TextureMid ->
// <out>/Model/TextureMid/dark_<file>, darker. The client's three .res packs are copied into <out> so the converter
// can open it as a client folder. The client folder is only read. Run it again after changing --tint: it rewrites
// everything it makes. The convert run ends with "ui: 2 failed" (DmgEffect.inc, icon_target.inc: the ui stage reads
// them on every run and the work folder has no ui files); nothing else of the asset index changes.

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readO3d } from '@flyffweb/formats';
import type { O3dModel } from '@flyffweb/formats';
import { DARK_IVILLIS_TINT, darkenDds, renameO3dTextures } from './darkAssets';
import type { Tint } from './darkAssets';

/** The run's monsters' models (mdlDyna.inc), as the client names them. */
const MODELS = [
  'mvr_Risem', // Crasher
  'mvr_Scopicon', // Poisoner
  'mvr_RockMuscle', // Wrecker
  'mvr_cardPuppet', // Puppet
  'Mvr_TombstoneBearer', // Thief
  'mvr_totemia', // Red Otem (texture set 2), Black Otem (set 3)
  'Mvr_gigglebox', // Boxter
  'Mvr_Luia', // Guardian
  'Mvr_kern', // Quaker
  'Mvr_Greemong', // Mushellizer
];
const PACKS = ['data.res', 'dataSub1.res', 'dataSub2.res'];

/** `Mvr_Luia` -> `mvr_darkluia`. */
const darkModelName = (model: string): string => `mvr_dark${model.replace(/^mvr_/i, '').toLowerCase()}`;
const darkTexture = (texture: string): string => `dark_${texture}`;

function findFile(dir: string, name: string): string {
  const hit = fs.readdirSync(dir).find((entry) => entry.toLowerCase() === name.toLowerCase());
  if (hit === undefined) throw new Error(`${path.join(dir, name)} not found`);
  return path.join(dir, hit);
}

function materialTextures(model: O3dModel): Map<string, number> {
  const counts = new Map<string, number>();
  const objects = [...(model.collision ? [model.collision] : []), ...model.lods.flat()];
  for (const object of objects) {
    for (const material of object.materials) {
      if (material.texture !== '') counts.set(material.texture, (counts.get(material.texture) ?? 0) + 1);
    }
  }
  return counts;
}

/** The model as readO3d sees it, texture names, the file and the stored name left out: equal for the copy and its original. */
function shape(model: O3dModel): string {
  return JSON.stringify(model, (key, value: unknown) => {
    if (['texture', 'file', 'internalName', 'nameMatches'].includes(key)) return undefined;
    if (ArrayBuffer.isView(value)) return Array.from(value as unknown as ArrayLike<number>);
    return value;
  });
}

function parseTint(text: string | undefined): Tint {
  if (text === undefined) return DARK_IVILLIS_TINT;
  const parts = text.split(',').map(Number);
  if (parts.length !== 3 || parts.some((n) => !(n >= 0 && n <= 1))) throw new Error(`--tint ${text}: three numbers 0..1`);
  return { r: parts[0]!, g: parts[1]!, b: parts[2]! };
}

function main(): void {
  const { values } = parseArgs({
    options: { client: { type: 'string' }, out: { type: 'string' }, tint: { type: 'string' } },
  });
  if (values.client === undefined || values.out === undefined) {
    throw new Error('usage: --client <client folder> --out <work folder> [--tint r,g,b]');
  }
  const client = path.resolve(values.client);
  const out = path.resolve(values.out);
  const tint = parseTint(values.tint);
  const inside = path.relative(client, out);
  if (inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside))) {
    throw new Error(`the work folder ${out} is inside the client folder; the client folder is only read`);
  }
  const modelDir = path.join(client, 'Model');
  const textureDir = path.join(modelDir, 'TextureMid');
  const outModels = path.join(out, 'Model');
  const outTextures = path.join(outModels, 'TextureMid');
  fs.mkdirSync(outTextures, { recursive: true });

  for (const pack of PACKS) fs.copyFileSync(findFile(client, pack), path.join(out, pack));
  const textureFiles = fs.readdirSync(textureDir);

  let textures = 0;
  for (const model of MODELS) {
    const dark = darkModelName(model);
    const o3dFile = findFile(modelDir, `${model}.o3d`);
    const bytes = new Uint8Array(fs.readFileSync(o3dFile));
    const original = readO3d(bytes, path.basename(o3dFile));
    const names = materialTextures(original);
    const copy = renameO3dTextures(bytes, `${dark}.o3d`, names, darkTexture, o3dFile);
    const check = readO3d(copy, `${dark}.o3d`);
    const expected = [...names.keys()].map(darkTexture).sort().join(', ');
    const got = [...materialTextures(check).keys()].sort().join(', ');
    if (!check.nameMatches || got !== expected || shape(check) !== shape(original)) {
      throw new Error(`${dark}.o3d does not read back as a copy of ${path.basename(o3dFile)} (${got} / ${expected})`);
    }
    fs.writeFileSync(path.join(outModels, `${dark}.o3d`), copy);
    fs.copyFileSync(findFile(modelDir, `${model}.chr`), path.join(outModels, `${dark}.chr`));

    const made: string[] = [];
    for (const texture of names.keys()) {
      const title = texture.slice(0, texture.indexOf('.') < 0 ? undefined : texture.indexOf('.')).toLowerCase();
      const variants = textureFiles.filter((file) => {
        const stem = file.slice(0, file.indexOf('.') < 0 ? undefined : file.indexOf('.')).toLowerCase();
        return stem === title || (stem.startsWith(`${title}-et`) && /^\d*$/.test(stem.slice(title.length + 3)));
      });
      if (variants.length === 0) throw new Error(`${model}: texture ${texture} is not in ${textureDir}`);
      for (const file of variants) {
        const src = path.join(textureDir, file);
        fs.writeFileSync(path.join(outTextures, darkTexture(file)), darkenDds(new Uint8Array(fs.readFileSync(src)), tint, src));
        made.push(darkTexture(file));
      }
    }
    textures += made.length;
    console.log(`${dark}.o3d + .chr  (${model})  ${made.join(', ')}`);
  }
  console.log(`${MODELS.length} models, ${textures} textures, tint ${tint.r},${tint.g},${tint.b} -> ${out}`);
}

main();
