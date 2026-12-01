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
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { decodeScript, parseDefines, readCharacterInc, readModelIndex, readPropItem, readStringTable } from '@flyffweb/formats';
import type { ModelElem, WebItemProp, WebNpc } from '@flyffweb/formats';
import { webItemPropOf } from './convert/src/data/gameDataStage';
import { applyResourcePackMax } from './convert/src/data/resourcePackMax';
import { AssetWriter } from './convert/src/output/AssetWriter';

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
  if (!gearIds.has(item.id)) continue;
  const row = byId.get(item.id);
  if (!row) throw new Error(`Resource gear ${item.id} is missing`);
  const next = { ...item, abilityMin: row.abilityMin, abilityMax: row.abilityMax, adjParams: [...row.adjParams] };
  if (JSON.stringify(item) !== JSON.stringify(next)) changed++;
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

const backup = path.join(root, 'Output/before-resource-gear-catalog');
await fs.mkdir(backup, { recursive: true });
for (const [name, bytes] of [['index.json', indexBytes], ['itemProps.json', currentBytes], ['npcs.json', npcBytes]] as const) {
  try { await fs.writeFile(path.join(backup, name), bytes, { flag: 'wx' }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
}
const writer = new AssetWriter(out);
index.files[key] = await writer.write(key, new TextEncoder().encode(JSON.stringify(catalog)), 'Resource/propItem.txt');
if (tabsChanged.length > 0) {
  index.files[npcKey] = await writer.write(npcKey, new TextEncoder().encode(JSON.stringify(npcs)), 'Resource/character.inc');
}
await fs.writeFile(indexFile, JSON.stringify(index));
console.log(`Updated ${changed} existing gear catalog entries; ${catalog.length} total items; ${index.files[key]}`);
if (added.length > 0) console.log(`Added ${added.length} gear items only Resource has: ${added.join(', ')}`);
console.log(`Updated ${prices} NPC shop prices; shop tabs or menus of ${tabsChanged.length} NPCs${tabsChanged.length > 0 ? ` (${tabsChanged.join(', ')}); ${index.files[npcKey]}` : ''}`);
