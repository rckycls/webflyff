// Refresh only the existing web item catalog's gear values from ../Resource.
// Keep names, artwork, models and every unrelated asset-index entry intact.
// 2026-11-17 (wing capes): a gear row only Resource has (an item the server adds, which the client packs lack) is added
// whole, as the converter's data stage writes an item (`webItemPropOf`): named from Resource/propItem.txt.txt, its
// model from Resource/mdlDyna.inc when that model is converted. No worn part model is made for it (items.json).
// FLYFF_RESOURCE names another Resource folder (a worktree's); the backup goes next to it, in Output.
// 2026-11-24 (fashion shops, CUSTOM): the NPC shops' prices and tab names come from Resource too. Isruel and Is sell the
// fashion set boxes (10M / 30M, dwShopAble 1) on Male and Female tabs that only Resource has; the client packs keep the
// boxes at cost 0 and the shops without those tabs. An item an NPC shop may sell (dwShopAble not -1) takes Resource's
// dwCost, and an NPC with AddVendorSlot tabs in Resource takes their names (data/npcs.json).
// 2026-12-01 (pot stacks): every item takes Resource's dwPackMax (the food, Refreshers, Vital Drinks and Pills stack 9999
// there, 99 in the client packs); see convert/src/data/resourcePackMax.ts.
// 2026-12-10 (owner: "display the correct amount the server is reading"): every item takes its whole Resource row
// (names, texts and stats, as the converter writes an item), not only the gear's stats; and the sets, socket cards,
// accessories' refine stats (data/itemEtc.json), the Ultimate jewels (data/ultimate.json), the raised pets
// (data/pets.json) and the client texts (data/texts.json: the card exchanges name the cards) come from Resource too.
// The client packs keep the original values: x1 sets, accessories and jewels (the server's are x5 since 2026-11-04),
// x1 cards (2x since 2026-12-10, their names and texts with them) and the old % pets (stock since 2026-11-11).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  GAME_DATA_KEYS, ITEM_ETC_KEY, PETS_KEY, STRING_FILES, ULTIMATE_KEY, decodeScript, parseDefines, readAccessories,
  readCharacterInc, readModelIndex, readPetInc, readPropItem, readPropItemEtc, readStringTable, readTextClient,
} from '@flyffweb/formats';
import type { ModelElem, WebItemModel, WebItemProp, WebNpc, WebUltimate } from '@flyffweb/formats';
import { makePartsName, webItemPropOf } from './convert/src/data/gameDataStage';
import { readGemAbility } from './convert/src/data/ultimateCatalog';
import { applyResourcePackMax } from './convert/src/data/resourcePackMax';
import { AssetWriter } from './convert/src/output/AssetWriter';
import { modelKeyOf } from './convert/src/output/keys';

const resource = process.env.FLYFF_RESOURCE ? path.resolve(process.env.FLYFF_RESOURCE) : path.resolve('../Resource');
const root = path.dirname(resource);
const out = path.resolve('dist/assets');
const indexFile = path.join(out, 'index.json');
const indexBytes = await fs.readFile(indexFile);
const index = JSON.parse(indexBytes.toString('utf8')) as { version: number; files: Record<string, string> };
const key = 'data/itemProps.json';
const currentPath = index.files[key];
if (!currentPath) throw new Error('Existing item catalog is missing');
const currentBytes = await fs.readFile(path.join(out, currentPath));
const catalog = JSON.parse(currentBytes.toString('utf8')) as WebItemProp[];
const defines = new Map<string, number>();
for (const name of await fs.readdir(resource)) {
  if (/^(define.*|lang|resdata|wndstyle)\.h$/i.test(name)) {
    parseDefines(decodeScript(await fs.readFile(path.join(resource, name))), defines, name);
  }
}
const readText = async (name: string): Promise<string> => decodeScript(await fs.readFile(path.join(resource, name)));
const strings = readStringTable(await readText('propItem.txt.txt'), 'propItem.txt.txt');
const text = await readText('propItem.txt');
const rows = readPropItem(text, defines, strings);
const gearIds = new Set<number>();
for (const line of text.split(/\r?\n/)) {
  const fields = line.trim().split(/\s+/);
  if (fields[18]?.startsWith('PARTS_') && fields[1]?.startsWith('II_') &&
      fields[1] !== 'II_WEA_HAN_HAND' && !fields[1].startsWith('II_WEA_MOB_')) {
    const id = defines.get(fields[1]);
    if (id !== undefined) gearIds.add(id);
  }
}
const byId = new Map(rows.map(row => [row.id, row]));
let changed = 0;
for (const item of catalog) {
  const row = byId.get(item.id);
  if (!row) {
    if (gearIds.has(item.id)) throw new Error(`Resource gear ${item.id} is missing`);
    continue;
  }
  // 2026-12-10: the whole row, keeping the catalog's converted models and icon (and its fields' order)
  const { item: fresh } = webItemPropOf(row, new Map(), () => null);
  const next: WebItemProp = { ...item, ...fresh, model: item.model, dropModel: item.dropModel, icon: item.icon };
  for (const k of Object.keys(next)) if (!(k in fresh)) delete (next as unknown as Record<string, unknown>)[k];
  if (JSON.stringify(item) === JSON.stringify(next)) continue;
  changed++;
  for (const k of Object.keys(item)) delete (item as unknown as Record<string, unknown>)[k];
  Object.assign(item, next);
}
const known = new Set(catalog.map(item => item.id));
const models = new Map<string, ModelElem>();
for (const elem of readModelIndex(await readText('mdlDyna.inc'), defines, 'mdlDyna.inc')) models.set(`${elem.type}:${elem.id}`, elem);
const added: string[] = [];
for (const id of [...gearIds].sort((a, b) => a - b)) {
  const row = byId.get(id);
  if (known.has(id) || !row) continue;
  const { item, unconverted } = webItemPropOf(row, models, modelKey => (index.files[modelKey] === undefined ? null : modelKey));
  if (unconverted !== null) console.warn(`${id} "${row.name}": model ${unconverted} is not converted`);
  catalog.push(item);
  added.push(`${id} ${row.name}`);
}
// 2026-12-16 (owner, "Make 6 more Sacred beads"): the beads (vis, IK3_VIS 138) the server adds, as the gear it adds: a bead only
// Resource has is added whole, with the Sacred Bead picture its row names. The client packs hold the first five Sacred Beads.
const IK3_VIS = 138;
for (const row of [...byId.values()].sort((x, y) => x.id - y.id)) {
  if (row.kind3 !== IK3_VIS || known.has(row.id)) continue;
  const { item } = webItemPropOf(row, models, () => null);
  catalog.push(item);
  added.push(`${row.id} ${row.name}`);
}
// 2026-12-16 (owner, Pet Rebirth): its scrolls (Resource only), added whole as the beads are
const PET_REBIRTH_SCROLLS = [20780, 20781, 20782, 20783, 20784, 20786]; // 2026-12-25 (owner): and the D and C Class Scrolls of Pet Revival; 2026-12-28: and the Scroll of Max Skills
for (const id of PET_REBIRTH_SCROLLS) {
  const row = byId.get(id);
  if (!row || known.has(id)) continue;
  catalog.push(webItemPropOf(row, models, () => null).item);
  added.push(`${id} ${row.name}`);
}
// 2026-12-29 (owner, the job gear): its eight cards (21570-21577) and the jewels' twenty job-option rows (21600-21619), which are not
// gear either: added whole, as the scrolls are. The four wing cards (21592-21595) are the client's own (items/wingCards.ts).
// Later on 2026-12-29: and the weapon cards' B and A grades (21620-21627).
const JOB_GEAR_EXTRAS = [...Array.from({ length: 8 }, (_, i) => 21570 + i), ...Array.from({ length: 28 }, (_, i) => 21600 + i)];
for (const id of JOB_GEAR_EXTRAS) {
  const row = byId.get(id);
  if (!row || known.has(id)) continue;
  catalog.push(webItemPropOf(row, models, () => null).item);
  added.push(`${id} ${row.name}`);
}
// 2026-12-27 (owner, the looks from Sakura 2.0: sakura_items.ts): the set boxes and the mounts among them, which are not
// gear, and the worn models of their set parts and cloaks (data/items.json, as the converter's data stage makes them)
const SAKURA_FIRST = 21200, SAKURA_LAST = 21459; // 21410 on: the five sets of 2026-12-28
const isSakura = (id: number): boolean => id >= SAKURA_FIRST && id <= SAKURA_LAST;
const convertedModel = (modelKey: string): string | null => (index.files[modelKey] === undefined ? null : modelKey);
for (const row of byId.values()) {
  if (!isSakura(row.id) || known.has(row.id) || gearIds.has(row.id)) continue;
  catalog.push(webItemPropOf(row, models, convertedModel).item);
  added.push(`${row.id} ${row.name}`);
}
const wornKey = GAME_DATA_KEYS.items;
const wornPath = index.files[wornKey];
if (!wornPath) throw new Error('Existing worn item catalog is missing');
const wornBytes = await fs.readFile(path.join(out, wornPath));
const wornBefore = JSON.parse(wornBytes.toString('utf8')) as WebItemModel[];
const worn = wornBefore.filter((item) => !isSakura(item.id));
for (const elem of models.values()) {
  const row = byId.get(elem.id);
  if (!isSakura(elem.id) || elem.part === '' || !row) continue;
  const part = (sex: 'male' | 'female'): string => {
    const file = modelKeyOf(makePartsName('part', elem.part, sex));
    if (convertedModel(file) === null) throw new Error(`${row.id} "${row.name}": worn model ${file} is not converted: nothing was written`);
    return file;
  };
  worn.push({ id: row.id, part: row.parts, exclusive: row.exclusive, baseIgnore: row.baseIgnore, male: part('male'), female: part('female') });
}
worn.sort((a, b) => a.id - b.id);
catalog.sort((a, b) => a.id - b.id);

// 2026-12-01 (pot stacks): the World stacks by Resource's dwPackMax, and the Database server makes a bigger stack one piece
const stacks = applyResourcePackMax(catalog, byId);
console.log(`Stack sizes from Resource: ${stacks.length} items changed${stacks.length > 0 ? ` (${stacks.join(', ')})` : ''}`);

// 2026-11-24 (fashion shops): the World charges Resource's dwCost (OnBuyItem, GetCost), so the shop shows it
let prices = 0;
for (const item of catalog) {
  const row = byId.get(item.id);
  if (!row || row.shopAble === -1 || item.cost === row.cost) continue;
  if (row.cost === undefined) delete item.cost;
  else item.cost = row.cost;
  prices++;
}

// 2026-11-24 (fashion shops): the shop tab names (AddVendorSlot), from the three character files as the converter reads them
const npcKey = 'data/npcs.json';
const npcPath = index.files[npcKey];
if (!npcPath) throw new Error('Existing NPC catalog is missing');
const npcBytes = await fs.readFile(path.join(out, npcPath));
const npcs = JSON.parse(npcBytes.toString('utf8')) as WebNpc[];
const npcStrings = new Map<string, string>();
for (const name of ['character.txt.txt', 'character-etc.txt.txt', 'character-school.txt.txt']) {
  for (const [entry, value] of readStringTable(await readText(name), name)) npcStrings.set(entry, value);
}
// 2026-12-01 (fashion shops, set C): a shop NPC (one with AddVendorSlot tabs in Resource) also takes Resource's menus
// (AddMenu), as Ismeralda (Flaris) has her Trade menu (MMI_TRADE) and her Male and Female tabs only in Resource
const resourceShops = new Map<string, { tabs: Record<number, string>; menus: number[] }>();
for (const name of ['character.inc', 'character-etc.inc', 'character-school.inc']) {
  for (const character of readCharacterInc(await readText(name), defines, npcStrings, name)) {
    // CProject::LoadCharacter: the later character of a key wins whole
    if (character.vendorTabs) resourceShops.set(character.key.toLowerCase(), { tabs: character.vendorTabs, menus: character.menus ?? [] });
    else resourceShops.delete(character.key.toLowerCase());
  }
}
const tabsChanged: string[] = [];
for (const npc of npcs) {
  const shop = resourceShops.get(npc.key.toLowerCase());
  if (!shop) continue;
  const tabsDiffer = JSON.stringify(npc.vendorTabs) !== JSON.stringify(shop.tabs);
  const menusDiffer = JSON.stringify(npc.menus ?? []) !== JSON.stringify(shop.menus);
  if (!tabsDiffer && !menusDiffer) continue;
  if (tabsDiffer) npc.vendorTabs = { ...shop.tabs };
  if (menusDiffer) npc.menus = [...shop.menus];
  tabsChanged.push(npc.key);
}

// 2026-12-10: the sets, socket cards and accessories (CProject::LoadPiercingAvail, CAccessoryProperty), the Ultimate
// jewels (CUltimateWeapon::Load_GemAbility; the catalog's window descriptions stay) and the raised pets (CPetProperty),
// read from Resource as the World reads them, as the converter's data and ultimate stages read them from the packs
const readJson = async (dataKey: string): Promise<{ bytes: Buffer; json: unknown }> => {
  const file = index.files[dataKey];
  if (!file) throw new Error(`Existing ${dataKey} is missing`);
  const bytes = await fs.readFile(path.join(out, file));
  return { bytes, json: JSON.parse(bytes.toString('utf8')) };
};
const etcStrings = new Map<string, string>();
for (const name of STRING_FILES) {
  const bytes = await fs.readFile(path.join(resource, name)).catch(() => null);
  if (bytes === null) continue;
  for (const [entry, value] of readStringTable(decodeScript(bytes), name)) if (!etcStrings.has(entry)) etcStrings.set(entry, value);
}
const etcBefore = await readJson(ITEM_ETC_KEY);
const etc = {
  ...readPropItemEtc(await readText('propItemEtc.inc'), defines, etcStrings, 'propItemEtc.inc'),
  accessories: readAccessories(await readText('accessory.inc'), defines, 'accessory.inc'),
};
const ultimateBefore = await readJson(ULTIMATE_KEY);
const ultimate: WebUltimate = {
  ...(ultimateBefore.json as WebUltimate),
  ...readGemAbility(await readText('Ultimate_GemAbility.txt'), defines),
};
const petsBefore = await readJson(PETS_KEY);
const pets = readPetInc(await readText('pet.inc'), defines, 'pet.inc');
// 2026-12-10: the client texts too (textClient.inc), as the data stage's buildTexts writes them: the card exchanges
// (Collins, the Card Master) name the cards by their 2x percents
const textsKey = GAME_DATA_KEYS.texts;
const textsBefore = await readJson(textsKey);
const texts = Object.fromEntries([...readTextClient(await readText('textClient.inc'), etcStrings, 'textClient.inc')].map(
  ([id, { text, color }]) => {
    const textId = defines.get(id);
    return [id, textId === undefined ? { text, color } : { text, color, textId }];
  },
));

const backup = path.join(root, 'Output/before-resource-gear-catalog');
await fs.mkdir(backup, { recursive: true });
for (const [name, bytes] of [
  ['index.json', indexBytes], ['itemProps.json', currentBytes], ['npcs.json', npcBytes],
  ['itemEtc.json', etcBefore.bytes], ['ultimate.json', ultimateBefore.bytes], ['pets.json', petsBefore.bytes],
  ['texts.json', textsBefore.bytes], ['items.json', wornBytes],
] as const) {
  try { await fs.writeFile(path.join(backup, name), bytes, { flag: 'wx' }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
}
const writer = new AssetWriter(out);
index.files[key] = await writer.write(key, new TextEncoder().encode(JSON.stringify(catalog)), 'Resource/propItem.txt');
if (tabsChanged.length > 0) {
  index.files[npcKey] = await writer.write(npcKey, new TextEncoder().encode(JSON.stringify(npcs)), 'Resource/character.inc');
}
const tables: Array<[string, unknown, unknown, string]> = [
  [ITEM_ETC_KEY, etc, etcBefore.json, 'Resource/propItemEtc.inc'],
  [ULTIMATE_KEY, ultimate, ultimateBefore.json, 'Resource/Ultimate_GemAbility.txt'],
  [PETS_KEY, pets, petsBefore.json, 'Resource/pet.inc'],
  [textsKey, texts, textsBefore.json, 'Resource/textClient.inc'],
  [wornKey, worn, wornBefore, 'Resource/mdlDyna.inc'],
];
const tablesChanged: string[] = [];
for (const [dataKey, table, before, source] of tables) {
  if (JSON.stringify(table) === JSON.stringify(before)) continue;
  index.files[dataKey] = await writer.write(dataKey, new TextEncoder().encode(JSON.stringify(table)), source);
  tablesChanged.push(`${dataKey} -> ${index.files[dataKey]}`);
}
await fs.writeFile(indexFile, JSON.stringify(index));
console.log(`Updated ${changed} existing catalog entries from Resource; ${catalog.length} total items; ${index.files[key]}`);
console.log(`Sets ${etc.sets.length}, cards ${etc.piercing.length}, accessories ${etc.accessories.length}, jewel stats ${ultimate.abilities.length}, pets ${pets.kinds.length}, texts ${Object.keys(texts).length} from Resource; changed: ${tablesChanged.length > 0 ? tablesChanged.join(', ') : 'none'}`);
if (added.length > 0) console.log(`Added ${added.length} gear items and beads only Resource has: ${added.join(', ')}`);
console.log(`Updated ${prices} NPC shop prices; shop tabs or menus of ${tabsChanged.length} NPCs${tabsChanged.length > 0 ? ` (${tabsChanged.join(', ')}); ${index.files[npcKey]}` : ''}`);
