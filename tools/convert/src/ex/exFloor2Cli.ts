// custom (owner 2026-12-21): Forsaken Tower EX Floor 2, the white marble map and the pearl monsters (web client only).
//
//   npm run ex2:floor -- --client <client folder> --map <World\WdHeavenEX02 of the server's Resource> --out <work folder>
//   npm run convert -- --client <work folder> --out dist/assets --only "mvr_ex2*,obj_ex2*,ex2_*,wdheavenex02*"
//
// --map is the folder tools/make-heaven-ex02.mjs of the server repo writes. Into <work folder> go: the map with a pale minimap; the
// map's three models and the floor's six textures as marble copies (exFloorWorld.ts names them); and the two monsters' models (Floor 2's own Gullah and Abraxas) with
// their texture sets recoloured (lightTexture.ts), as models/mvr_ex2<name>.glb. As exFloorCli.ts does for EX Floor 1; both
// can be run into the same work folder. The skeletons and the motions stay the originals'. The client folder is only read.
// dist/assets must already hold the full convert (the way out of the map is one of its effects). The run ends with "ui: 2 failed".

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { decodeImage, readO3d } from '@flyffweb/formats';
import type { RgbaImage } from '@flyffweb/formats';
import { renameO3dTextures } from '../dark/darkAssets';
import { PACKS, findFile, materialTextures, shape } from '../dark/modelCopy';
import { EX_FLOOR_2_MODELS, EX_FLOOR_2_TERRAIN, ex2Model, ex2Texture } from './exFloorWorld';
import { encodeDds32 } from './lavaTexture';
import {
  HALO_GOLD, HALO_SKY, divineAbraxas, luminousGullah, marbleFloor, marbleWall, paleMap,
} from './lightTexture';

type Paint = (image: RgbaImage) => RgbaImage;

/** A monster's model, its texture title, and the picture of each texture set: the file it is painted from and how. */
interface MonsterModel {
  model: string;
  sets: readonly { suffix: string; from: string; paint: Paint }[];
}

const MONSTERS: readonly MonsterModel[] = [
  { model: 'mvr_Polevik', sets: [{ suffix: '', from: 'mvr_Polevik.dds', paint: (i) => luminousGullah(i, HALO_GOLD) }] },
  { model: 'mvr_Abraxas', sets: [{ suffix: '', from: 'mvr_Abraxas.dds', paint: (i) => divineAbraxas(i, HALO_SKY) }] },
];

const bytesOf = (file: string): Uint8Array => new Uint8Array(fs.readFileSync(file));

function main(): void {
  const { values } = parseArgs({ options: { client: { type: 'string' }, map: { type: 'string' }, out: { type: 'string' } } });
  if (values.client === undefined || values.map === undefined || values.out === undefined) {
    throw new Error('usage: --client <client folder> --map <WdHeavenEX02 folder> --out <work folder>');
  }
  const client = path.resolve(values.client), map = path.resolve(values.map), out = path.resolve(values.out);
  const inside = path.relative(client, out);
  if (inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside))) {
    throw new Error(`the work folder ${out} is inside the client folder; the client folder is only read`);
  }
  const modelDir = path.join(client, 'Model'), textureDir = path.join(modelDir, 'TextureMid');
  const outModels = path.join(out, 'Model'), outTextures = path.join(outModels, 'TextureMid');
  const outTerrain = path.join(out, 'World', 'TextureMid'), outMap = path.join(out, 'World', 'WdHeavenEX02');
  for (const dir of [outTextures, outTerrain, outMap]) fs.mkdirSync(dir, { recursive: true });
  for (const pack of PACKS) fs.copyFileSync(findFile(client, pack), path.join(out, pack));

  const painted = (file: string, paint: Paint): Uint8Array => encodeDds32(paint(decodeImage(bytesOf(file), file)));

  /** `Model/<from>.o3d` as `<to>.o3d`, every texture name `ex2_<name>`; gives the textures it names. */
  const copyModel = (from: string, to: string): string[] => {
    const file = findFile(modelDir, `${from}.o3d`);
    const bytes = bytesOf(file);
    const original = readO3d(bytes, path.basename(file));
    const names = materialTextures(original);
    const copy = renameO3dTextures(bytes, `${to}.o3d`, names, ex2Texture, file);
    const check = readO3d(copy, `${to}.o3d`);
    if (!check.nameMatches || shape(check) !== shape(original)) throw new Error(`${to}.o3d does not read back as a copy of ${file}`);
    fs.writeFileSync(path.join(outModels, `${to}.o3d`), copy);
    return [...names.keys()];
  };

  // the map: its files as they are, the minimap as pale stone
  for (const name of fs.readdirSync(map)) {
    const file = path.join(map, name);
    if (/\.dds$/i.test(name)) fs.writeFileSync(path.join(outMap, name), painted(file, paleMap));
    else fs.copyFileSync(file, path.join(outMap, name));
  }
  for (const texture of EX_FLOOR_2_TERRAIN) {
    fs.writeFileSync(path.join(outTerrain, ex2Texture(texture)), painted(findFile(path.join(client, 'World', 'TextureMid'), texture), marbleFloor));
  }
  for (const name of EX_FLOOR_2_MODELS) {
    const textures = copyModel(`obj_${name}`, `obj_${ex2Model(name)}`);
    for (const texture of textures) {
      fs.writeFileSync(path.join(outTextures, ex2Texture(texture)), painted(findFile(textureDir, texture), marbleWall));
    }
    console.log(`obj_${ex2Model(name)}.o3d  ${textures.map(ex2Texture).join(', ')}`);
  }

  for (const { model, sets } of MONSTERS) {
    const to = `mvr_ex2${model.slice(4).toLowerCase()}`;
    const textures = copyModel(model, to);
    if (textures.length !== 1) throw new Error(`${model}: one texture expected, it has ${textures.join(', ')}`);
    const title = textures[0]!.replace(/\.[^.]*$/, '');
    for (const set of sets) {
      fs.writeFileSync(path.join(outTextures, ex2Texture(`${title}${set.suffix}.dds`)), painted(findFile(textureDir, set.from), set.paint));
    }
    fs.copyFileSync(findFile(modelDir, `${model}.chr`), path.join(outModels, `${to}.chr`));
    console.log(`${to}.o3d  ${ex2Texture(title)} in ${sets.length} colour${sets.length === 1 ? '' : 's'}`);
  }
  console.log(`-> ${out}`);
}

main();
