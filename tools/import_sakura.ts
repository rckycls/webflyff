// Custom (owner 2026-12-27): the art of the items taken from a Sakura 2.0 server folder (sakura_items.ts). It is third-party and not in git (the repo is public): this copies each item's model, skeleton,
// motions and textures into the V15 client folder, where the converter finds them, and writes the icons `itm_sk_*`.
// Data only is read. A file already there with other bytes is not overwritten.
//
// Files our reader refuses are mended on the way, without a change to what is drawn: bytes left over at the end are cut
// off, bad numbers in a model's unused vertex list are set to 0, and a texture in a rare format is written as plain
// 32-bit. A texture whose name our client already uses for another picture is copied as `sk_<name>`.
//
//   npx tsx tools/import_sakura.ts --from <Sakura2.0/Server> --client <Client>
//   npm run convert -- --only "<the pattern it prints>"
//
// It also writes the list the server's data is made from: ../tools/sakura_items.json (outer repo, `sakura_items_data.cjs`).

import { promises as fs } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { PNG } from 'pngjs';
import { decodeScript, readAni, readChr, readDds, readO3d } from '@flyffweb/formats';
import type { O3dModel, RgbaImage } from '@flyffweb/formats';
import { capeIcon } from './cape_icon';
import { renameO3dTextures } from './convert/src/dark/darkAssets';
import { encodeDds32 } from './convert/src/ex/lavaTexture';
import { ClientFolder } from './resviewer/server/files';
import type { FileEntry } from './resviewer/server/files';
import { mendO3d, withoutExtraBytes } from './resviewer/src/lenient';
import { decode } from './resviewer/src/textures';
import { SAKURA_ITEMS } from './sakura_items';
import type { SakuraItem } from './sakura_items';

const { values } = parseArgs({ options: { from: { type: 'string' }, client: { type: 'string' } } });
if (!values.from || !values.client) throw new Error('usage: import_sakura.ts --from <Sakura2.0/Server> --client <Client>');
const theirs = new ClientFolder(values.from);
const client = path.resolve(values.client);

/** Icons drawn from the model: theirs show another item, another colour (the ice cloaks), or are none of ours to tell apart. */
const DRAWN = new Set<string>([
  'II_WEA_SKN_SK_CAPTAIN', 'II_ARM_S_CLO_WING_SK_ANNIV2', 'II_ARM_S_CLO_WING_SK_ICEQUEEN', 'II_ARM_S_CLO_WING_SK_ICEKING',
]);
/** An icon's file where the item's own row cannot say it. */
const ICONS: Readonly<Record<string, string>> = { II_WEA_SKN_SK_MC_SHI: 'SelenAsMinecraftShield.dds' };

const byName = (entries: FileEntry[]): Map<string, FileEntry> => {
  const map = new Map<string, FileEntry>();
  for (const e of entries) if (!map.has(e.name.toLowerCase())) map.set(e.name.toLowerCase(), e);
  return map;
};
const PICTURE = /\.(dds|tga|png|bmp|jpg)$/i;
const [models, textures, icons] = await Promise.all([
  theirs.list('Client/Model', /\.(o3d|chr|ani)$/i).then(byName),
  Promise.all(['Client/Model/Texture', 'Client/Model/Masquerade'].map((dir) => theirs.list(dir, PICTURE))).then((l) => byName(l.flat())),
  theirs.list('Client/Item', PICTURE).then(byName),
]);
const listed = async (dir: string): Promise<Map<string, string>> =>
  new Map((await fs.readdir(path.join(client, dir))).map((name) => [name.toLowerCase(), path.join(client, dir, name)]));
const [ourModels, ourTextures] = await Promise.all([listed('Model'), listed('Model/TextureMid')]);

const bytesOf = async (entry: FileEntry): Promise<Uint8Array> => new Uint8Array(await theirs.read(entry));
const same = (a: Uint8Array, b: Uint8Array): boolean => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;
let written = 0;
/** Writes `target` when it is new; true when one with the same bytes or none was there. */
async function put(target: string, bytes: Uint8Array): Promise<void> {
  const there = await fs.readFile(target).catch(() => null);
  if (there !== null) {
    if (!same(there, bytes)) throw new Error(`${target} exists with other contents: not overwritten`);
    return;
  }
  await fs.writeFile(target, bytes);
  written++;
}

function picture(bytes: Uint8Array, name: string): RgbaImage {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    const { width, height, data } = PNG.sync.read(Buffer.from(bytes));
    return { width, height, data: new Uint8Array(data) };
  }
  return decode(bytes, name).image;
}
/** The bytes as a .dds our converter reads: as they are, or the picture written again. */
function asDds(bytes: Uint8Array, name: string): Uint8Array {
  try {
    readDds(bytes, name);
    return bytes;
  } catch {
    return encodeDds32(picture(bytes, name));
  }
}

/* ---- the textures: one job each, so that two models sharing one do not write it twice ---- */
const textureJobs = new Map<string, Promise<string>>();
const pictures = new Map<string, RgbaImage>();
function texture(stored: string): Promise<string> {
  const name = stored.toLowerCase();
  let job = textureJobs.get(name);
  if (job === undefined) {
    job = (async () => {
      const base = name.replace(/\.[^.]+$/, '');
      const entry = ['', '.dds', '.png', '.tga', '.bmp'].map((ext) => textures.get(ext === '' ? name : base + ext)).find((e) => e);
      const own = ourTextures.get(`${base}.dds`);
      if (entry === undefined) {
        if (own === undefined) throw new Error(`no texture ${stored}`);
        pictures.set(name, picture(new Uint8Array(await fs.readFile(own)), name));
        return stored; // one of the game's own, which we have
      }
      const bytes = asDds(await bytesOf(entry), entry.name);
      pictures.set(name, picture(bytes, name));
      const clash = own !== undefined && !same(bytes, new Uint8Array(await fs.readFile(own)));
      const target = clash ? `sk_${base}.dds` : `${base}.dds`;
      if (clash) console.log(`texture ${name}: another picture of ours has this name, copied as ${target}`);
      if (clash || own === undefined) await put(path.join(client, 'Model/TextureMid', target), bytes);
      return clash ? target : name.endsWith('.dds') ? stored : target;
    })();
    textureJobs.set(name, job);
  }
  return job;
}

/** The middle of Item_WeaBokVLC01.o3d, from the hand that holds it. */
const HELD_BOOK = [-0.465, -0.135, -0.02] as const;

/**
 * A skinned model of one object as a still one, in the pose it was made in: for a model whose own skeleton their folder
 * does not have (the Corpsemaker Rare Book flaps its covers in the file, but there is no `.chr` with the two bones).
 * The layout is the one packages/formats/src/model/o3d.ts describes: the object's kind becomes normal, its place the
 * identity, and each vertex loses its two weights and bone numbers. Its middle is moved to `middle`: the skeleton that put it
 * in its place is the part that is missing.
 */
function still(bytes: Uint8Array, name: string, middle: readonly [number, number, number]): Uint8Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 1 + bytes[0]!;
  const int = (): number => { at += 4; return view.getInt32(at - 4, true); };
  const skip = (count: number): void => { at += count; };
  const zero = (what: string): void => { if (int() !== 0) throw new Error(`${name}: ${what}: not one still object`); };
  const version = int();
  at += 4 + (version >= 22 ? 48 : 24) + 8 + 16 + 24 + 4; // id, forces, scroll, reserved, bounds, perSlerp
  zero('frames');
  skip(12 * int()); // the events
  zero('a collision mesh'); zero('levels of detail'); zero('bones of its own');
  int();
  if (int() !== 1) throw new Error(`${name}: more than one object`);
  const kindAt = at;
  if ((int() & 0xffff) !== 1) throw new Error(`${name}: not skinned`);
  skip(4 * int()); // the bones it uses
  at += 4;
  if (int() !== -1) throw new Error(`${name}: hangs from another object`);
  const placeAt = at;
  at += 64 + 24 + 12 + 28;
  const [positions, vertices] = [int(), int()];
  at += 8 + positions! * 12;
  const from = at, end = from + vertices! * 44;
  const out = new Uint8Array(bytes.length - vertices! * 12);
  out.set(bytes.subarray(0, from));
  const to = new DataView(out.buffer);
  to.setInt32(kindAt, view.getInt32(kindAt, true) & ~0xffff, true);
  for (let i = 0; i < 16; i++) to.setFloat32(placeAt + i * 4, i % 5 === 0 ? 1 : 0, true);
  for (let v = 0; v < vertices!; v++) {
    out.set(bytes.subarray(from + v * 44, from + v * 44 + 12), from + v * 32); // the position; then the normal and uv
    out.set(bytes.subarray(from + v * 44 + 24, from + v * 44 + 44), from + v * 32 + 12);
  }
  out.set(bytes.subarray(end), from + vertices! * 32);
  for (let axis = 0; axis < 3; axis++) {
    const places = Array.from({ length: vertices! }, (_, v) => from + v * 32 + axis * 4);
    const values = places.map((place) => to.getFloat32(place, true));
    const by = middle[axis]! - (Math.min(...values) + Math.max(...values)) / 2;
    places.forEach((place, v) => to.setFloat32(place, values[v]! + by, true));
  }
  readO3d(out, name);
  return out;
}

const parsed = new Map<string, O3dModel>();
const patterns = new Set<string>();
async function model(name: string): Promise<void> {
  const file = `${name}.o3d`;
  const entry = models.get(file.toLowerCase());
  if (entry === undefined) throw new Error(`no model ${file}`);
  let bytes = mendO3d(await bytesOf(entry), entry.name);
  let read = readO3d(bytes, entry.name);
  const alone = read.baseBones === null && !name.startsWith('Part_') && !models.has(`${name}.chr`.toLowerCase());
  if (alone && read.lods.flat().some((o) => o.kind === 'skin')) {
    console.log(`${name}: its skeleton is missing, copied as a still model`);
    // the Corpsemaker Rare Book is held where the Corpsemaker Book is (this middle, measured in its own model)
    bytes = still(bytes, entry.name, HELD_BOOK);
    read = readO3d(bytes, entry.name);
  }
  parsed.set(name, read);
  const stored = new Map<string, number>();
  for (const object of [...read.lods.flat(), ...(read.collision ? [read.collision] : [])]) {
    for (const { texture: t } of object.materials) if (t !== '') stored.set(t, (stored.get(t) ?? 0) + 1);
  }
  const now = new Map<string, string>();
  for (const t of stored.keys()) now.set(t, await texture(t));
  for (const t of now.values()) patterns.add(t.toLowerCase().replace(/\.[^.]+$/, ''));
  if ([...now].some(([from, to]) => from !== to)) bytes = renameO3dTextures(bytes, entry.name, stored, (t) => now.get(t)!, entry.name);
  await put(path.join(client, 'Model', entry.name), bytes);
  patterns.add(name.toLowerCase());
}

/** A wing's or mount's own skeleton and the motions the game plays. */
async function motions(name: string, wanted: readonly string[]): Promise<void> {
  const chr = models.get(`${name}.chr`.toLowerCase());
  if (chr === undefined) throw new Error(`no skeleton ${name}.chr`);
  await put(path.join(client, 'Model', chr.name), withoutExtraBytes(readChr, await bytesOf(chr), chr.name));
  for (const motion of wanted) {
    const ani = models.get(`${name}_${motion}.ani`.toLowerCase());
    if (ani === undefined) { console.log(`${name}: no ${motion}`); continue; }
    await put(path.join(client, 'Model', ani.name), withoutExtraBytes(readAni, await bytesOf(ani), ani.name));
    patterns.add(`${name}_${motion}`.toLowerCase());
  }
}

/* ---- the icons ---- */
const spec = decodeScript(await fs.readFile(path.join(values.from, 'Resource/Spec_Item.txt'))).split(/\r?\n/).map((l) => l.split('\t'));
const iconAt = spec.find((c) => c.includes('szIcon'))!.indexOf('szIcon');
const iconOfRow = new Map(spec.map((c) => [(c[1] ?? '').trim(), (c[iconAt] ?? '').replace(/"/g, '').trim()]));
export const iconName = (item: SakuraItem): string => `Itm_SK_${item.model!.replace(/^(Item|Part)_/, '')}.dds`;
async function icon(item: SakuraItem): Promise<void> {
  const target = path.join(client, 'Item', iconName(item));
  if (DRAWN.has(item.define)) {
    await fs.writeFile(target, encodeDds32(capeIcon(parsed.get(item.model!)!, (name) => pictures.get(name)!)));
    return;
  }
  const from = ICONS[item.define] ?? iconOfRow.get(item.source!) ?? '';
  const entry = icons.get(from.toLowerCase());
  if (entry === undefined) throw new Error(`${item.name}: no icon ${from}`);
  await put(target, asDds(await bytesOf(entry), entry.name));
}

for (const item of SAKURA_ITEMS) {
  if (item.model === null) continue;
  await model(item.model);
  if (item.female) await model(item.female);
  if (item.wing) await motions(item.model, ['stand', 'walk']);
  if (item.kind === 'mount') await motions(item.model, ['stand', 'walk', 'run', 'idle1']);
  await icon(item);
}
await fs.writeFile(path.resolve('../tools/sakura_items.json'),
  `${JSON.stringify(SAKURA_ITEMS.map((i) => ({ ...i, ...(i.model === null ? {} : { icon: iconName(i) }) })), null, 1)}\n`);
console.log(`import_sakura: ${SAKURA_ITEMS.length} items, ${parsed.size} models, ${textureJobs.size} textures; ${written} files written`);
await fs.writeFile(path.resolve('dist/sakura-only.txt'), [...patterns, 'itm_sk_*'].join(','));
console.log('the --only pattern is in dist/sakura-only.txt');
