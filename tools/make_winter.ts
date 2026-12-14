// Custom (owner 2026-12-14): Christmas Madrigal's files, made into the V15 client folder for the converter:
//   - a snowy copy `snow_<texture>` of every texture of the trees, grass and plants (`snowDds`);
//   - the decorations from a cFlyFF resource folder (snowmen, gift boxes, a snowy tree). Not in git; data only is read.
//
//   npx tsx tools/make_winter.ts --client <Client> [--cflyff <cFlyFF_09112026_Res>]
//   npm run convert -- --client <Client> --only "<the pattern it prints>"

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { readO3d } from '@flyffweb/formats';
import { snowDds } from './convert/src/dark/darkAssets';

/** The placed models of Madrigal that get snow, by the client's file names. */
const GREEN = /^obj_(macoprtr|madaprtree|hartree|esttree|cislandtree|rustiatree|maflprtr|madaprminetree|masaprhtr|mamaprtree|madaprrevtree|mataprlonggrass|macoprgr|harplant|maflprfe|masaprflowerbed)[^.]*\.o3d$/i;
const XMAS = ['Obj_EveXmasTree', 'Obj_EveXmasTree1', 'Obj_EveXmasTree2'];
const CFLYFF = [
  'obj_cf_snowtree01', 'obj_cf_snowmen01', 'obj_cf_snowmen02', 'obj_cf_snowmen03', 'obj_cf_snowmen04',
  'obj_cf_snowmen05', 'obj_cf_snowmen06', 'obj_cf_item_greenpresentbox', 'obj_cf_item_redpresentbox',
];

const { values } = parseArgs({ options: { client: { type: 'string' }, cflyff: { type: 'string' } } });
if (!values.client) throw new Error('usage: make_winter.ts --client <Client> [--cflyff <cFlyFF folder>]');
const client = values.client;
const models = path.join(client, 'Model');
const textureDir = path.join(models, 'TextureMid');

const texturesOf = async (file: string): Promise<string[]> => {
  const parsed = readO3d(new Uint8Array(await fs.readFile(file)), path.basename(file));
  return parsed.lods.flat().flatMap((object) => object.materials.map((material) => material.texture.toLowerCase()))
    .filter((name) => name !== '');
};
const listing = async (dir: string): Promise<Map<string, string>> =>
  new Map((await fs.readdir(dir)).map((name) => [name.toLowerCase(), name]));

const have = await listing(textureDir);
const green = new Set<string>();
for (const name of await fs.readdir(models)) {
  if (GREEN.test(name)) for (const texture of await texturesOf(path.join(models, name))) green.add(texture);
}
let made = 0;
const missing: string[] = [];
for (const texture of green) {
  const source = have.get(texture);
  if (source === undefined) {
    missing.push(texture);
    continue;
  }
  const bytes = new Uint8Array(await fs.readFile(path.join(textureDir, source)));
  await fs.writeFile(path.join(textureDir, `snow_${texture}`), snowDds(bytes, source));
  made++;
}

const decoration = new Set<string>();
let copied = 0;
const copy = async (source: string, target: string): Promise<void> => {
  const bytes = await fs.readFile(source);
  const there = await fs.readFile(target).catch(() => null);
  if (there === null) {
    await fs.writeFile(target, bytes);
    copied++;
  } else if (!there.equals(bytes) && !/textureMid/i.test(target)) {
    throw new Error(`${target} exists with other contents: not overwritten`);
  }
};
const own = await listing(models);
for (const name of XMAS) {
  const file = own.get(`${name.toLowerCase()}.o3d`);
  if (file === undefined) missing.push(`${name}.o3d`);
  else for (const texture of await texturesOf(path.join(models, file))) decoration.add(texture);
}
if (values.cflyff) {
  const from = path.join(values.cflyff, 'Client', 'Model');
  const theirs = await listing(from);
  const theirTextures = await listing(path.join(from, 'Texture'));
  for (const name of CFLYFF) {
    const file = theirs.get(`${name}.o3d`);
    if (file === undefined) {
      missing.push(`${name}.o3d`);
      continue;
    }
    await copy(path.join(from, file), path.join(models, file));
    for (const texture of await texturesOf(path.join(from, file))) {
      decoration.add(texture);
      const source = theirTextures.get(texture);
      if (source !== undefined) await copy(path.join(from, 'Texture', source), path.join(textureDir, texture));
      else missing.push(texture);
    }
  }
}

console.log(`make_winter: ${made} snowy textures written, ${copied} files copied`);
if (missing.length > 0) console.log(`not found: ${missing.join(' ')}`);
const stems = [...decoration].map((name) => name.replace(/\.[^.]+$/, ''));
console.log(`--only "snow_*,obj_evexmastree*,obj_cf_snow*,obj_cf_item_*presentbox,${stems.join(',')}"`);
