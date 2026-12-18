// The game's item list for the Send tab (admin panel spec §5.5), from FlyffWeb's converted data: the folder Caddy serves
// at /assets has index.json, whose `files['data/itemProps.json']` names the fingerprinted item list. Read once at start.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface CatalogItem {
  id: number;
  name: string;
  /** The most of it one slot holds. */
  packMax: number;
  /** A weapon or armour (kind1 1 or 2): it can carry +0 to +10. */
  upgradable: boolean;
}

/** IK1_WEAPON and IK1_ARMOR (Resource/defineItemkind.h). */
const UPGRADABLE_KINDS = new Set([1, 2]);

/** Custom items only the server's Resource has (the converted data never does), so that the panel can pick them: the OSF
 * Premium Gacha Box (2026-11-30, II_SYS_SYS_SCR_QUIZGACHA 20283), the Quiz Event's reward. The game adds it the same way
 * (apps/client/src/world/items/quizGacha.ts). */
export const SERVER_ONLY_ITEMS: readonly CatalogItem[] = [
  { id: 20283, name: 'OSF Premium Gacha Box', packMax: 9999, upgradable: false }, // 9999 since 2026-12-08 (all consumables)
  // custom (owner 2026-12-07): Hide and Seek's prize boxes and the bound Gacha Box (client items/hideSeekBoxes.ts)
  { id: 20284, name: 'Hide and Seek Box (Tier 1)', packMax: 9999, upgradable: false },
  { id: 20285, name: 'Hide and Seek Box (Tier 2)', packMax: 9999, upgradable: false },
  { id: 20286, name: 'Hide and Seek Box (Tier 3)', packMax: 9999, upgradable: false },
  { id: 20287, name: 'OSF Premium Gacha Box (Bound)', packMax: 9999, upgradable: false },
  // custom (owner 2026-12-07): the new scrolls, sold nowhere (client items/newScrolls.ts)
  { id: 20288, name: 'Scroll of Triple Awakening', packMax: 9999, upgradable: false },
  { id: 20289, name: 'Scroll of Greater Smelting', packMax: 9999, upgradable: false },
  { id: 20800, name: 'Scroll of Unlink', packMax: 9999, upgradable: false }, // custom (owner 2026-12-17)
  // custom (owner 2026-12-09): the CBT carry-over boxes (client items/cbtBoxes.ts)
  { id: 20308, name: 'CBT Special Box (M)', packMax: 9999, upgradable: false },
  { id: 20309, name: 'CBT Special Box (F)', packMax: 9999, upgradable: false },
  { id: 20310, name: 'Wing Cape Gacha Box', packMax: 9999, upgradable: false },
  { id: 20311, name: 'Looter Pet Gacha Box', packMax: 9999, upgradable: false },
  { id: 20312, name: 'Mask & Glasses Gacha Box', packMax: 9999, upgradable: false },
  { id: 20313, name: 'Starter Fashion Gacha Box (M)', packMax: 9999, upgradable: false },
  { id: 20314, name: 'Starter Fashion Gacha Box (F)', packMax: 9999, upgradable: false },
  { id: 20315, name: 'CBT Scroll Pack', packMax: 9999, upgradable: false },
  // custom (owner 2026-12-12/13): the Christmas exchange's three kinds (client xmas/xmasData.ts)
  { id: 20316, name: 'Ornaments', packMax: 9999, upgradable: false },
  { id: 20317, name: 'Holly', packMax: 9999, upgradable: false },
  { id: 20318, name: 'Mistletoe', packMax: 9999, upgradable: false },
  // custom (owner 2026-12-15): the Dodgers #17 Ohtani set (client items/dodgersSet.ts)
  { id: 20520, name: 'Dodgers Ohtani Cap(M)', packMax: 1, upgradable: true },
  { id: 20521, name: 'Dodgers Ohtani Jersey(M)', packMax: 1, upgradable: true },
  { id: 20522, name: 'Dodgers Ohtani Gloves(M)', packMax: 1, upgradable: true },
  { id: 20523, name: 'Dodgers Ohtani Shoes(M)', packMax: 1, upgradable: true },
  { id: 20524, name: 'Dodgers Ohtani Set(M)', packMax: 1, upgradable: false },
  { id: 20525, name: 'Dodgers Ohtani Cap(F)', packMax: 1, upgradable: true },
  { id: 20526, name: 'Dodgers Ohtani Jersey(F)', packMax: 1, upgradable: true },
  { id: 20527, name: 'Dodgers Ohtani Gloves(F)', packMax: 1, upgradable: true },
  { id: 20528, name: 'Dodgers Ohtani Shoes(F)', packMax: 1, upgradable: true },
  { id: 20529, name: 'Dodgers Ohtani Set(F)', packMax: 1, upgradable: false },
  // custom (owner 2026-12-15): the soccer sets (Barcelona, Argentina, Inter Miami, Madrid) (client items/soccerSets.ts)
  { id: 20530, name: 'Barcelona Ronaldo Uniform(M)', packMax: 1, upgradable: true },
  { id: 20531, name: 'Barcelona Ronaldo Shoes(M)', packMax: 1, upgradable: true },
  { id: 20532, name: 'Barcelona Ronaldo Set(M)', packMax: 1, upgradable: false },
  { id: 20533, name: 'Barcelona Ronaldo Uniform(F)', packMax: 1, upgradable: true },
  { id: 20534, name: 'Barcelona Ronaldo Shoes(F)', packMax: 1, upgradable: true },
  { id: 20535, name: 'Barcelona Ronaldo Set(F)', packMax: 1, upgradable: false },
  { id: 20536, name: 'Argentina Messi Uniform(M)', packMax: 1, upgradable: true },
  { id: 20537, name: 'Argentina Messi Shoes(M)', packMax: 1, upgradable: true },
  { id: 20538, name: 'Argentina Messi Set(M)', packMax: 1, upgradable: false },
  { id: 20539, name: 'Argentina Messi Uniform(F)', packMax: 1, upgradable: true },
  { id: 20540, name: 'Argentina Messi Shoes(F)', packMax: 1, upgradable: true },
  { id: 20541, name: 'Argentina Messi Set(F)', packMax: 1, upgradable: false },
  { id: 20542, name: 'Inter Miami Messi Uniform(M)', packMax: 1, upgradable: true },
  { id: 20543, name: 'Inter Miami Messi Shoes(M)', packMax: 1, upgradable: true },
  { id: 20544, name: 'Inter Miami Messi Set(M)', packMax: 1, upgradable: false },
  { id: 20545, name: 'Inter Miami Messi Uniform(F)', packMax: 1, upgradable: true },
  { id: 20546, name: 'Inter Miami Messi Shoes(F)', packMax: 1, upgradable: true },
  { id: 20547, name: 'Inter Miami Messi Set(F)', packMax: 1, upgradable: false },
  { id: 20548, name: 'Madrid Ronaldo Uniform(M)', packMax: 1, upgradable: true },
  { id: 20549, name: 'Madrid Ronaldo Shoes(M)', packMax: 1, upgradable: true },
  { id: 20550, name: 'Madrid Ronaldo Set(M)', packMax: 1, upgradable: false },
  { id: 20551, name: 'Madrid Ronaldo Uniform(F)', packMax: 1, upgradable: true },
  { id: 20552, name: 'Madrid Ronaldo Shoes(F)', packMax: 1, upgradable: true },
  { id: 20553, name: 'Madrid Ronaldo Set(F)', packMax: 1, upgradable: false },
  // custom (owner 2026-12-15): the Iced Vampire weapons, 10% stronger than the Ultimate Vampire weapons (art: tools/iced_vampire)
  { id: 20554, name: 'Iced Vampire Blade', packMax: 1, upgradable: true },
  { id: 20555, name: 'Iced Vampire Slayer (Physical)', packMax: 1, upgradable: true },
  { id: 20556, name: 'Iced Vampire Slayer (Magic)', packMax: 1, upgradable: true },
  { id: 20557, name: 'Iced Vampire Axe', packMax: 1, upgradable: true },
  { id: 20558, name: 'Iced Vampire Two-hand Axe (Physical)', packMax: 1, upgradable: true },
  { id: 20559, name: 'Iced Vampire Two-hand Axe (Magic)', packMax: 1, upgradable: true },
  { id: 20560, name: 'Iced Vampire Knuckle (Physical)', packMax: 1, upgradable: true },
  { id: 20561, name: 'Iced Vampire Knuckle (Magic)', packMax: 1, upgradable: true },
  { id: 20562, name: 'Iced Vampire Stick', packMax: 1, upgradable: true },
  { id: 20563, name: 'Iced Vampire Wand', packMax: 1, upgradable: true },
  { id: 20564, name: 'Iced Vampire Staff', packMax: 1, upgradable: true },
  { id: 20565, name: 'Iced Vampire Bow', packMax: 1, upgradable: true },
  { id: 20566, name: 'Iced Vampire Yo-Yo', packMax: 1, upgradable: true },
  // custom (owner 2026-12-15): the Aurora sets, level 129, eight jobs (client items/auroraSets.ts)
  { id: 20650, name: 'Valkaris Helmet', packMax: 1, upgradable: true },
  { id: 20651, name: 'Valkaris Suit', packMax: 1, upgradable: true },
  { id: 20652, name: 'Valkaris Gauntlet', packMax: 1, upgradable: true },
  { id: 20653, name: 'Valkaris Boots', packMax: 1, upgradable: true },
  { id: 20654, name: 'Valkaris Set', packMax: 1, upgradable: false },
  { id: 20655, name: 'Valkenya Helmet', packMax: 1, upgradable: true },
  { id: 20656, name: 'Valkenya Suit', packMax: 1, upgradable: true },
  { id: 20657, name: 'Valkenya Gauntlet', packMax: 1, upgradable: true },
  { id: 20658, name: 'Valkenya Boots', packMax: 1, upgradable: true },
  { id: 20659, name: 'Valkenya Set', packMax: 1, upgradable: false },
  { id: 20660, name: 'Sylvexa Helmet', packMax: 1, upgradable: true },
  { id: 20661, name: 'Sylvexa Suit', packMax: 1, upgradable: true },
  { id: 20662, name: 'Sylvexa Gauntlet', packMax: 1, upgradable: true },
  { id: 20663, name: 'Sylvexa Boots', packMax: 1, upgradable: true },
  { id: 20664, name: 'Sylvexa Set', packMax: 1, upgradable: false },
  { id: 20665, name: 'Sylvaron Helmet', packMax: 1, upgradable: true },
  { id: 20666, name: 'Sylvaron Suit', packMax: 1, upgradable: true },
  { id: 20667, name: 'Sylvaron Gauntlet', packMax: 1, upgradable: true },
  { id: 20668, name: 'Sylvaron Boots', packMax: 1, upgradable: true },
  { id: 20669, name: 'Sylvaron Set', packMax: 1, upgradable: false },
  { id: 20670, name: 'Quilvane Helmet', packMax: 1, upgradable: true },
  { id: 20671, name: 'Quilvane Suit', packMax: 1, upgradable: true },
  { id: 20672, name: 'Quilvane Gauntlet', packMax: 1, upgradable: true },
  { id: 20673, name: 'Quilvane Boots', packMax: 1, upgradable: true },
  { id: 20674, name: 'Quilvane Set', packMax: 1, upgradable: false },
  { id: 20675, name: 'Quilvira Helmet', packMax: 1, upgradable: true },
  { id: 20676, name: 'Quilvira Suit', packMax: 1, upgradable: true },
  { id: 20677, name: 'Quilvira Gauntlet', packMax: 1, upgradable: true },
  { id: 20678, name: 'Quilvira Boots', packMax: 1, upgradable: true },
  { id: 20679, name: 'Quilvira Set', packMax: 1, upgradable: false },
  { id: 20680, name: 'Thalorn Helmet', packMax: 1, upgradable: true },
  { id: 20681, name: 'Thalorn Suit', packMax: 1, upgradable: true },
  { id: 20682, name: 'Thalorn Gauntlet', packMax: 1, upgradable: true },
  { id: 20683, name: 'Thalorn Boots', packMax: 1, upgradable: true },
  { id: 20684, name: 'Thalorn Set', packMax: 1, upgradable: false },
  { id: 20685, name: 'Thalessa Helmet', packMax: 1, upgradable: true },
  { id: 20686, name: 'Thalessa Suit', packMax: 1, upgradable: true },
  { id: 20687, name: 'Thalessa Gauntlet', packMax: 1, upgradable: true },
  { id: 20688, name: 'Thalessa Boots', packMax: 1, upgradable: true },
  { id: 20689, name: 'Thalessa Set', packMax: 1, upgradable: false },
  { id: 20690, name: 'Zephyros Helmet', packMax: 1, upgradable: true },
  { id: 20691, name: 'Zephyros Suit', packMax: 1, upgradable: true },
  { id: 20692, name: 'Zephyros Gauntlet', packMax: 1, upgradable: true },
  { id: 20693, name: 'Zephyros Boots', packMax: 1, upgradable: true },
  { id: 20694, name: 'Zephyros Set', packMax: 1, upgradable: false },
  { id: 20695, name: 'Zephyrine Helmet', packMax: 1, upgradable: true },
  { id: 20696, name: 'Zephyrine Suit', packMax: 1, upgradable: true },
  { id: 20697, name: 'Zephyrine Gauntlet', packMax: 1, upgradable: true },
  { id: 20698, name: 'Zephyrine Boots', packMax: 1, upgradable: true },
  { id: 20699, name: 'Zephyrine Set', packMax: 1, upgradable: false },
  { id: 20700, name: 'Lumivar Helmet', packMax: 1, upgradable: true },
  { id: 20701, name: 'Lumivar Suit', packMax: 1, upgradable: true },
  { id: 20702, name: 'Lumivar Gauntlet', packMax: 1, upgradable: true },
  { id: 20703, name: 'Lumivar Boots', packMax: 1, upgradable: true },
  { id: 20704, name: 'Lumivar Set', packMax: 1, upgradable: false },
  { id: 20705, name: 'Lumirael Helmet', packMax: 1, upgradable: true },
  { id: 20706, name: 'Lumirael Suit', packMax: 1, upgradable: true },
  { id: 20707, name: 'Lumirael Gauntlet', packMax: 1, upgradable: true },
  { id: 20708, name: 'Lumirael Boots', packMax: 1, upgradable: true },
  { id: 20709, name: 'Lumirael Set', packMax: 1, upgradable: false },
  { id: 20710, name: 'Noctavia Helmet', packMax: 1, upgradable: true },
  { id: 20711, name: 'Noctavia Suit', packMax: 1, upgradable: true },
  { id: 20712, name: 'Noctavia Gauntlet', packMax: 1, upgradable: true },
  { id: 20713, name: 'Noctavia Boots', packMax: 1, upgradable: true },
  { id: 20714, name: 'Noctavia Set', packMax: 1, upgradable: false },
  { id: 20715, name: 'Noctivar Helmet', packMax: 1, upgradable: true },
  { id: 20716, name: 'Noctivar Suit', packMax: 1, upgradable: true },
  { id: 20717, name: 'Noctivar Gauntlet', packMax: 1, upgradable: true },
  { id: 20718, name: 'Noctivar Boots', packMax: 1, upgradable: true },
  { id: 20719, name: 'Noctivar Set', packMax: 1, upgradable: false },
  { id: 20720, name: 'Cyrelune Helmet', packMax: 1, upgradable: true },
  { id: 20721, name: 'Cyrelune Suit', packMax: 1, upgradable: true },
  { id: 20722, name: 'Cyrelune Gauntlet', packMax: 1, upgradable: true },
  { id: 20723, name: 'Cyrelune Boots', packMax: 1, upgradable: true },
  { id: 20724, name: 'Cyrelune Set', packMax: 1, upgradable: false },
  { id: 20725, name: 'Cyrelith Helmet', packMax: 1, upgradable: true },
  { id: 20726, name: 'Cyrelith Suit', packMax: 1, upgradable: true },
  { id: 20727, name: 'Cyrelith Gauntlet', packMax: 1, upgradable: true },
  { id: 20728, name: 'Cyrelith Boots', packMax: 1, upgradable: true },
  { id: 20729, name: 'Cyrelith Set', packMax: 1, upgradable: false },
  // custom (owner 2026-12-16): the White Christmas Rudolf set, 14 days (client items/snowyRudolf.ts)
  { id: 20730, name: 'Snowy Rudolf Hat (M)', packMax: 1, upgradable: true },
  { id: 20731, name: 'Snowy Rudolf Suit (M)', packMax: 1, upgradable: true },
  { id: 20732, name: 'Snowy Rudolf Gloves (M)', packMax: 1, upgradable: true },
  { id: 20733, name: 'Snowy Rudolf Shoes (M)', packMax: 1, upgradable: true },
  { id: 20734, name: 'Snowy Rudolf Set (M) - 14 days', packMax: 1, upgradable: false },
  { id: 20735, name: 'Snowy Rudolf Hat (F)', packMax: 1, upgradable: true },
  { id: 20736, name: 'Snowy Rudolf Suit (F)', packMax: 1, upgradable: true },
  { id: 20737, name: 'Snowy Rudolf Gloves (F)', packMax: 1, upgradable: true },
  { id: 20738, name: 'Snowy Rudolf Shoes (F)', packMax: 1, upgradable: true },
  { id: 20739, name: 'Snowy Rudolf Set (F) - 14 days', packMax: 1, upgradable: false },
  // custom (owner 2026-12-19): the jet black Vader set, hair and Neko mask (client items/blackFashion.ts)
  { id: 20885, name: 'Jet Black Vader Hat (M)', packMax: 1, upgradable: true },
  { id: 20886, name: 'Jet Black Vader Suit (M)', packMax: 1, upgradable: true },
  { id: 20887, name: 'Jet Black Vader Gloves (M)', packMax: 1, upgradable: true },
  { id: 20888, name: 'Jet Black Vader Shoes (M)', packMax: 1, upgradable: true },
  { id: 20889, name: 'Jet Black Vader Set (M)', packMax: 1, upgradable: false },
  { id: 20890, name: 'Jet Black Vader Hat (F)', packMax: 1, upgradable: true },
  { id: 20891, name: 'Jet Black Vader Suit (F)', packMax: 1, upgradable: true },
  { id: 20892, name: 'Jet Black Vader Gloves (F)', packMax: 1, upgradable: true },
  { id: 20893, name: 'Jet Black Vader Shoes (F)', packMax: 1, upgradable: true },
  { id: 20894, name: 'Jet Black Vader Set (F)', packMax: 1, upgradable: false },
  { id: 20895, name: 'Jet Black Vader Cloak', packMax: 1, upgradable: true },
  { id: 20896, name: 'Cactus Hair (M) Jet Black', packMax: 1, upgradable: true },
  { id: 20897, name: 'High-class Hair (F) Jet Black', packMax: 1, upgradable: true },
  { id: 20898, name: 'Jet Black Neko Soul Mask', packMax: 1, upgradable: true },
];

/** One file of FlyffWeb's converted data by its key (`data/itemProps.json`), and the fingerprinted name it has. Throws. */
export function readConvertedData(assetsDir: string, key: string): { file: string; data: unknown } {
  const index = JSON.parse(readFileSync(join(assetsDir, 'index.json'), 'utf8')) as { files?: Record<string, unknown> };
  const file = index.files?.[key];
  if (typeof file !== 'string') throw new Error(`index.json names no ${key}`);
  return { file, data: JSON.parse(readFileSync(join(assetsDir, file), 'utf8')) as unknown };
}

/** The items with a name, by id, and the server-only ones it lacks; `[]` and one warning when the data cannot be read (the
 * Send tab then finds nothing). */
export function loadItemCatalog(assetsDir: string, warn: (line: string) => void): CatalogItem[] {
  try {
    const { file, data: props } = readConvertedData(assetsDir, 'data/itemProps.json');
    if (!Array.isArray(props)) throw new Error(`${file} is not a list`);
    const items: CatalogItem[] = props
      .filter((p): p is { id: number; name: string; packMax?: number; kind1?: number } =>
        typeof p === 'object' && p !== null && Number.isInteger(p.id) && typeof p.name === 'string' && p.name.trim() !== '')
      .map((p) => ({
        id: p.id,
        name: p.name.trim(),
        packMax: Number.isInteger(p.packMax) && p.packMax! > 0 ? p.packMax! : 1,
        upgradable: UPGRADABLE_KINDS.has(p.kind1 ?? -1),
      }));
    for (const item of SERVER_ONLY_ITEMS) if (!items.some((i) => i.id === item.id)) items.push({ ...item });
    return items.sort((a, b) => a.id - b.id);
  } catch (error) {
    warn(`admin: no item list from ${assetsDir}: ${String((error as Error)?.message ?? error).replace(/[\r\n]+/g, ' ')}`);
    return [];
  }
}

/** An all-digit query finds that id first; then names holding the query, in any case. */
export function searchItems(items: CatalogItem[], query: string, limit = 30): CatalogItem[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [];
  const byId = /^\d+$/.test(q) ? items.filter((i) => i.id === Number(q)) : [];
  const byName = items.filter((i) => i.name.toLowerCase().includes(q) && !byId.includes(i));
  return [...byId, ...byName].slice(0, limit);
}
