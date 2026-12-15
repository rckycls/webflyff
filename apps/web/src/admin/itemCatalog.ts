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
