// custom (owner 2026-12-12): Forsaken Tower EX Floor 1, the lava map and the ember monsters (web client only).
//
//   npm run ex:floor -- --client <client folder> --map <World\WdHeavenEX01 of the server's Resource> --out <work folder>
//   npm run convert -- --client <work folder> --out dist/assets --only "mvr_ex*,obj_ex*,ex_*,exf_*,wdheavenex01*"
//
// --map is the folder tools/make-heaven-ex01.mjs of the server repo writes. Into <work folder> go: the map with a dark
// minimap; the map's six models and the floor's four textures as lava copies (exFloorWorld.ts names them); the torches' flame in orange; and the four
// monsters' models with their texture sets recoloured (lavaTexture.ts), as models/mvr_ex<name>.glb. The skeletons and the
// motions stay the originals': the meshes are the same. The client's three .res packs are copied in so the converter can
// open <work folder> as a client; the client folder is only read. dist/assets must already hold the full convert: the
// way out is one of its effects. The run ends with "ui: 2 failed" (DmgEffect.inc, icon_target.inc), as after
// dark:ivillis.

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { decodeImage, readO3d } from '@flyffweb/formats';
import type { RgbaImage } from '@flyffweb/formats';
import { renameO3dTextures } from '../dark/darkAssets';
import { PACKS, findFile, materialTextures, shape } from '../dark/modelCopy';
import { EX_FLOOR_FLAME, EX_FLOOR_MODELS, EX_FLOOR_TERRAIN, exFlame, exModel, exTexture } from './exFloorWorld';
import {
  CRIMSON, GOLD, ORANGE, blazingAbraxas, charredPlant, cinderCatsy, coal, emberHarpy, encodeDds32, lavaFloor, lavaWall,
  magmaGullah, orangeFlame, recolor,
} from './lavaTexture';

type Paint = (image: RgbaImage) => RgbaImage;

/** A monster's model, its texture title, and the picture of each texture set: the file it is painted from and how. */
interface MonsterModel {
  model: string;
  sets: readonly { suffix: string; from: string; paint: Paint }[];
}

const RANKS = [['', ORANGE], ['-et01', CRIMSON], ['-et02', GOLD]] as const;
const MONSTERS: readonly MonsterModel[] = [
  { model: 'mvr_Harpy', sets: RANKS.map(([suffix, embers]) => ({ suffix, from: 'mvr_harpy.dds', paint: (i) => emberHarpy(i, embers) })) },
  { model: 'mvr_CaitSith', sets: RANKS.map(([suffix, embers]) => ({ suffix, from: 'mvr_Caitsith-et01.dds', paint: (i) => cinderCatsy(i, embers) })) },
  { model: 'mvr_Polevik', sets: [{ suffix: '', from: 'mvr_Polevik.dds', paint: (i) => magmaGullah(i, ORANGE) }] },
  { model: 'mvr_Abraxas', sets: [{ suffix: '', from: 'mvr_Abraxas.dds', paint: (i) => blazingAbraxas(i, ORANGE) }] },
];

const bytesOf = (file: string): Uint8Array => new Uint8Array(fs.readFileSync(file));

function main(): void {
  const { values } = parseArgs({ options: { client: { type: 'string' }, map: { type: 'string' }, out: { type: 'string' } } });
  if (values.client === undefined || values.map === undefined || values.out === undefined) {
    throw new Error('usage: --client <client folder> --map <WdHeavenEX01 folder> --out <work folder>');
  }
  const client = path.resolve(values.client), map = path.resolve(values.map), out = path.resolve(values.out);
  const inside = path.relative(client, out);
  if (inside === '' || (!inside.startsWith('..') && !path.isAbsolute(inside))) {
    throw new Error(`the work folder ${out} is inside the client folder; the client folder is only read`);
  }
  const modelDir = path.join(client, 'Model'), textureDir = path.join(modelDir, 'TextureMid');
  const outModels = path.join(out, 'Model'), outTextures = path.join(outModels, 'TextureMid');
  const outTerrain = path.join(out, 'World', 'TextureMid'), outMap = path.join(out, 'World', 'WdHeavenEX01');
  for (const dir of [outTextures, outTerrain, outMap]) fs.mkdirSync(dir, { recursive: true });
  for (const pack of PACKS) fs.copyFileSync(findFile(client, pack), path.join(out, pack));

  const painted = (file: string, paint: Paint): Uint8Array => encodeDds32(paint(decodeImage(bytesOf(file), file)));

  /** `Model/<from>.o3d` as `<to>.o3d`, every texture name `ex_<name>`; gives the textures it names. */
  const copyModel = (from: string, to: string): string[] => {
    const file = findFile(modelDir, `${from}.o3d`);
    const bytes = bytesOf(file);
    const original = readO3d(bytes, path.basename(file));
    const names = materialTextures(original);
    const copy = renameO3dTextures(bytes, `${to}.o3d`, names, exTexture, file);
    const check = readO3d(copy, `${to}.o3d`);
    if (!check.nameMatches || shape(check) !== shape(original)) throw new Error(`${to}.o3d does not read back as a copy of ${file}`);
    fs.writeFileSync(path.join(outModels, `${to}.o3d`), copy);
    return [...names.keys()];
  };

  // the map: its files as they are, the minimap (one brown) as dark rock
  for (const name of fs.readdirSync(map)) {
    const file = path.join(map, name);
    if (/\.dds$/i.test(name)) fs.writeFileSync(path.join(outMap, name), painted(file, (i) => recolor(i, (p) => coal(p.l * 0.5))));
    else fs.copyFileSync(file, path.join(outMap, name));
  }
  for (const texture of EX_FLOOR_TERRAIN) {
    fs.writeFileSync(path.join(outTerrain, exTexture(texture)), painted(findFile(path.join(client, 'World', 'TextureMid'), texture), lavaFloor));
  }
  for (const name of EX_FLOOR_MODELS) {
    const paint = /^MaCoPrGr/i.test(name) ? charredPlant : lavaWall;
    const textures = copyModel(`obj_${name}`, `obj_${exModel(name)}`);
    for (const texture of textures) {
      fs.writeFileSync(path.join(outTextures, exTexture(texture)), painted(findFile(textureDir, texture), paint));
    }
    console.log(`obj_${exModel(name)}.o3d  ${textures.map(exTexture).join(', ')}`);
  }

  // the flame: its script with the same-length names of its recoloured textures
  const sfx = path.join(client, 'SFX'), outSfxTextures = path.join(out, 'SFX', 'Texture');
  fs.mkdirSync(outSfxTextures, { recursive: true });
  const flames: string[] = [];
  const script = fs.readFileSync(findFile(sfx, `${EX_FLOOR_FLAME}.sfx`), 'latin1').replace(/(?:sfx|obj)_[\w-]+\.dds/gi, (name) => {
    flames.push(name);
    return exFlame(name);
  });
  if (flames.length === 0) throw new Error(`${EX_FLOOR_FLAME}.sfx names no texture`);
  fs.writeFileSync(path.join(out, 'SFX', `${exFlame(EX_FLOOR_FLAME)}.sfx`), script, 'latin1');
  for (const name of new Set(flames)) {
    fs.writeFileSync(path.join(outSfxTextures, exFlame(name)), painted(findFile(path.join(sfx, 'Texture'), name), orangeFlame));
  }
  console.log(`${exFlame(EX_FLOOR_FLAME)}.sfx  ${flames.map(exFlame).join(', ')}`);

  for (const { model, sets } of MONSTERS) {
    const to = `mvr_ex${model.slice(4).toLowerCase()}`;
    const textures = copyModel(model, to);
    if (textures.length !== 1) throw new Error(`${model}: one texture expected, it has ${textures.join(', ')}`);
    const title = textures[0]!.replace(/\.[^.]*$/, '');
    for (const set of sets) {
      fs.writeFileSync(path.join(outTextures, exTexture(`${title}${set.suffix}.dds`)), painted(findFile(textureDir, set.from), set.paint));
    }
    fs.copyFileSync(findFile(modelDir, `${model}.chr`), path.join(outModels, `${to}.chr`));
    console.log(`${to}.o3d  ${exTexture(title)} in ${sets.length} colour${sets.length === 1 ? '' : 's'}`);
  }
  console.log(`-> ${out}`);
}

main();
