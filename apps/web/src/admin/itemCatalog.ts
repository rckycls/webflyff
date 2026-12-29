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
  // custom (owner 2026-12-25): pet revival for D and C Class pets (client pets/revivalScrolls.ts)
  { id: 20783, name: 'Scroll of Pet Revival (D Class)', packMax: 9999, upgradable: false },
  { id: 20784, name: 'Scroll of Pet Revival (C Class)', packMax: 9999, upgradable: false },
  { id: 20786, name: 'Scroll of Max Skills', packMax: 9999, upgradable: false }, // custom (owner 2026-12-28): client items/maxSkillsScroll.ts
  { id: 20787, name: 'Combine Stone', packMax: 9999, upgradable: false }, // custom (owner 2026-12-29): client items/newScrolls.ts
  // custom (owner 2026-12-21): the transfer scrolls (client items/newScrolls.ts)
  { id: 20998, name: 'Transfer Stone (Piercing)', packMax: 9999, upgradable: false },
  { id: 20999, name: 'Transfer Stone (Awakening, Same Kind)', packMax: 9999, upgradable: false },
  { id: 26970, name: 'Obsidian Stone', packMax: 9999, upgradable: false }, // custom (owner 2026-12-20): Extreme Armor
  { id: 26971, name: 'EX Protection Scroll', packMax: 9999, upgradable: false }, // custom (owner 2026-12-23): EX armor +11 to +15
  // custom (owner 2026-12-23): Craft Accessory's three pieces
  { id: 20612, name: 'Aurora Ring Piece', packMax: 9999, upgradable: false },
  { id: 20613, name: 'Aurora Earring Piece', packMax: 9999, upgradable: false },
  { id: 20614, name: 'Aurora Necklace Piece', packMax: 9999, upgradable: false },
  // custom (owner 2026-12-21): the Auto Play Time Capsules (client items/autoPlayCapsules.ts)
  { id: 20992, name: 'APT Capsule (1h)', packMax: 9999, upgradable: false },
  { id: 20993, name: 'APT Capsule (2h)', packMax: 9999, upgradable: false },
  { id: 20994, name: 'APT Capsule (5h)', packMax: 9999, upgradable: false },
  { id: 20995, name: 'APT Capsule (10h)', packMax: 9999, upgradable: false },
  // custom (owner 2026-12-22): the S weapon cards and the wing cape cards (client items/sCards.ts, items/wingCards.ts)
  { id: 20261, name: 'Fire Card (S)', packMax: 9999, upgradable: false },
  { id: 20262, name: 'Water Card (S)', packMax: 9999, upgradable: false },
  { id: 20263, name: 'Wind Card (S)', packMax: 9999, upgradable: false },
  { id: 20264, name: 'Electric Card (S)', packMax: 9999, upgradable: false },
  { id: 20265, name: 'Land Card (S)', packMax: 9999, upgradable: false },
  { id: 20290, name: 'Wing Card of Strength', packMax: 9999, upgradable: false },
  { id: 20291, name: 'Wing Card of Dexterity', packMax: 9999, upgradable: false },
  { id: 20292, name: 'Wing Card of Intelligence', packMax: 9999, upgradable: false },
  { id: 20293, name: 'Wing Card of Stamina', packMax: 9999, upgradable: false },
  { id: 20294, name: 'Wing Card of Speed', packMax: 9999, upgradable: false },
  { id: 20295, name: 'Wing Card of Attack', packMax: 9999, upgradable: false },
  { id: 20296, name: 'Wing Card of Vitality', packMax: 9999, upgradable: false },
  { id: 20297, name: 'Wing Card of Spirit', packMax: 9999, upgradable: false },
  { id: 20320, name: 'Wing Card of Fortune', packMax: 9999, upgradable: false },
  { id: 20321, name: 'Wing Card of Ruin', packMax: 9999, upgradable: false },
  { id: 20322, name: 'Wing Card of Haste', packMax: 9999, upgradable: false },
  { id: 20323, name: 'Wing Card of Guarding', packMax: 9999, upgradable: false },
  { id: 20324, name: 'Wing Card of Focus', packMax: 9999, upgradable: false },
  { id: 20325, name: 'Wing Card of the Hunter', packMax: 9999, upgradable: false },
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
  // custom (owner 2026-12-23): the four Aurora accessory sets, level 129 (Resource only, through the gear sync)
  { id: 20600, name: 'Aurora Valor Ring', packMax: 1, upgradable: false },
  { id: 20601, name: 'Aurora Valor Earring', packMax: 1, upgradable: false },
  { id: 20602, name: 'Aurora Valor Necklace', packMax: 1, upgradable: false },
  { id: 20603, name: 'Aurora Aegis Ring', packMax: 1, upgradable: false },
  { id: 20604, name: 'Aurora Aegis Earring', packMax: 1, upgradable: false },
  { id: 20605, name: 'Aurora Aegis Necklace', packMax: 1, upgradable: false },
  { id: 20606, name: 'Aurora Arcane Ring', packMax: 1, upgradable: false },
  { id: 20607, name: 'Aurora Arcane Earring', packMax: 1, upgradable: false },
  { id: 20608, name: 'Aurora Arcane Necklace', packMax: 1, upgradable: false },
  { id: 20609, name: 'Aurora Gale Ring', packMax: 1, upgradable: false },
  { id: 20610, name: 'Aurora Gale Earring', packMax: 1, upgradable: false },
  { id: 20611, name: 'Aurora Gale Necklace', packMax: 1, upgradable: false },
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
  // custom (owner 2026-12-19): the jet black sets, their boxes and the wing capes (client items/jetBlackSets.ts)
  { id: 20899, name: 'Jet Black Kai Hat (M)', packMax: 1, upgradable: true },
  { id: 20900, name: 'Jet Black Kai Suit (M)', packMax: 1, upgradable: true },
  { id: 20901, name: 'Jet Black Kai Gloves (M)', packMax: 1, upgradable: true },
  { id: 20902, name: 'Jet Black Kai Shoes (M)', packMax: 1, upgradable: true },
  { id: 20903, name: 'Jet Black Kai Set (M)', packMax: 1, upgradable: false },
  { id: 20904, name: 'Jet Black Kai Hat (F)', packMax: 1, upgradable: true },
  { id: 20905, name: 'Jet Black Kai Suit (F)', packMax: 1, upgradable: true },
  { id: 20906, name: 'Jet Black Kai Gloves (F)', packMax: 1, upgradable: true },
  { id: 20907, name: 'Jet Black Kai Shoes (F)', packMax: 1, upgradable: true },
  { id: 20908, name: 'Jet Black Kai Set (F)', packMax: 1, upgradable: false },
  { id: 20909, name: 'Jet Black Snowboarder Hat (M)', packMax: 1, upgradable: true },
  { id: 20910, name: 'Jet Black Snowboarder Suit (M)', packMax: 1, upgradable: true },
  { id: 20911, name: 'Jet Black Snowboarder Gloves (M)', packMax: 1, upgradable: true },
  { id: 20912, name: 'Jet Black Snowboarder Shoes (M)', packMax: 1, upgradable: true },
  { id: 20913, name: 'Jet Black Snowboarder Set (M)', packMax: 1, upgradable: false },
  { id: 20914, name: 'Jet Black Snowboarder Hat (F)', packMax: 1, upgradable: true },
  { id: 20915, name: 'Jet Black Snowboarder Suit (F)', packMax: 1, upgradable: true },
  { id: 20916, name: 'Jet Black Snowboarder Gloves (F)', packMax: 1, upgradable: true },
  { id: 20917, name: 'Jet Black Snowboarder Shoes (F)', packMax: 1, upgradable: true },
  { id: 20918, name: 'Jet Black Snowboarder Set (F)', packMax: 1, upgradable: false },
  { id: 20919, name: 'Jet Black Traditional German Hat (M)', packMax: 1, upgradable: true },
  { id: 20920, name: 'Jet Black Traditional German Suit (M)', packMax: 1, upgradable: true },
  { id: 20921, name: 'Jet Black Traditional German Gloves (M)', packMax: 1, upgradable: true },
  { id: 20922, name: 'Jet Black Traditional German Shoes (M)', packMax: 1, upgradable: true },
  { id: 20923, name: 'Jet Black Traditional German Set (M)', packMax: 1, upgradable: false },
  { id: 20924, name: 'Jet Black Traditional German Hat (F)', packMax: 1, upgradable: true },
  { id: 20925, name: 'Jet Black Traditional German Suit (F)', packMax: 1, upgradable: true },
  { id: 20926, name: 'Jet Black Traditional German Gloves (F)', packMax: 1, upgradable: true },
  { id: 20927, name: 'Jet Black Traditional German Shoes (F)', packMax: 1, upgradable: true },
  { id: 20928, name: 'Jet Black Traditional German Set (F)', packMax: 1, upgradable: false },
  { id: 20929, name: 'Jet Black Cowboy Hat (M)', packMax: 1, upgradable: true },
  { id: 20930, name: 'Jet Black Cowboy Suit (M)', packMax: 1, upgradable: true },
  { id: 20931, name: 'Jet Black Cowboy Gloves (M)', packMax: 1, upgradable: true },
  { id: 20932, name: 'Jet Black Cowboy Shoes (M)', packMax: 1, upgradable: true },
  { id: 20933, name: 'Jet Black Cowboy Set (M)', packMax: 1, upgradable: false },
  { id: 20934, name: 'Jet Black Cowboy Hat (F)', packMax: 1, upgradable: true },
  { id: 20935, name: 'Jet Black Cowboy Suit (F)', packMax: 1, upgradable: true },
  { id: 20936, name: 'Jet Black Cowboy Gloves (F)', packMax: 1, upgradable: true },
  { id: 20937, name: 'Jet Black Cowboy Shoes (F)', packMax: 1, upgradable: true },
  { id: 20938, name: 'Jet Black Cowboy Set (F)', packMax: 1, upgradable: false },
  { id: 20939, name: 'Jet Black Traditional Thailand Hat (M)', packMax: 1, upgradable: true },
  { id: 20940, name: 'Jet Black Traditional Thailand Suit (M)', packMax: 1, upgradable: true },
  { id: 20941, name: 'Jet Black Traditional Thailand Gloves (M)', packMax: 1, upgradable: true },
  { id: 20942, name: 'Jet Black Traditional Thailand Shoes (M)', packMax: 1, upgradable: true },
  { id: 20943, name: 'Jet Black Traditional Thailand Set (M)', packMax: 1, upgradable: false },
  { id: 20944, name: 'Jet Black Traditional Thailand Hat (F)', packMax: 1, upgradable: true },
  { id: 20945, name: 'Jet Black Traditional Thailand Suit (F)', packMax: 1, upgradable: true },
  { id: 20946, name: 'Jet Black Traditional Thailand Gloves (F)', packMax: 1, upgradable: true },
  { id: 20947, name: 'Jet Black Traditional Thailand Shoes (F)', packMax: 1, upgradable: true },
  { id: 20948, name: 'Jet Black Traditional Thailand Set (F)', packMax: 1, upgradable: false },
  { id: 20949, name: 'Jet Black Traditional Philippines Hat (M)', packMax: 1, upgradable: true },
  { id: 20950, name: 'Jet Black Traditional Philippines Suit (M)', packMax: 1, upgradable: true },
  { id: 20951, name: 'Jet Black Traditional Philippines Gloves (M)', packMax: 1, upgradable: true },
  { id: 20952, name: 'Jet Black Traditional Philippines Shoes (M)', packMax: 1, upgradable: true },
  { id: 20953, name: 'Jet Black Traditional Philippines Set (M)', packMax: 1, upgradable: false },
  { id: 20954, name: 'Jet Black Traditional Philippines Hat (F)', packMax: 1, upgradable: true },
  { id: 20955, name: 'Jet Black Traditional Philippines Suit (F)', packMax: 1, upgradable: true },
  { id: 20956, name: 'Jet Black Traditional Philippines Gloves (F)', packMax: 1, upgradable: true },
  { id: 20957, name: 'Jet Black Traditional Philippines Shoes (F)', packMax: 1, upgradable: true },
  { id: 20958, name: 'Jet Black Traditional Philippines Set (F)', packMax: 1, upgradable: false },
  { id: 20959, name: 'Jet Black Traditional Chile Hat (M)', packMax: 1, upgradable: true },
  { id: 20960, name: 'Jet Black Traditional Chile Suit (M)', packMax: 1, upgradable: true },
  { id: 20961, name: 'Jet Black Traditional Chile Gloves (M)', packMax: 1, upgradable: true },
  { id: 20962, name: 'Jet Black Traditional Chile Shoes (M)', packMax: 1, upgradable: true },
  { id: 20963, name: 'Jet Black Traditional Chile Set (M)', packMax: 1, upgradable: false },
  { id: 20964, name: 'Jet Black Traditional Chile Hat (F)', packMax: 1, upgradable: true },
  { id: 20965, name: 'Jet Black Traditional Chile Suit (F)', packMax: 1, upgradable: true },
  { id: 20966, name: 'Jet Black Traditional Chile Gloves (F)', packMax: 1, upgradable: true },
  { id: 20967, name: 'Jet Black Traditional Chile Shoes (F)', packMax: 1, upgradable: true },
  { id: 20968, name: 'Jet Black Traditional Chile Set (F)', packMax: 1, upgradable: false },
  { id: 20969, name: 'Jet Black Traditional Native American Hat (M)', packMax: 1, upgradable: true },
  { id: 20970, name: 'Jet Black Traditional Native American Suit (M)', packMax: 1, upgradable: true },
  { id: 20971, name: 'Jet Black Traditional Native American Gloves (M)', packMax: 1, upgradable: true },
  { id: 20972, name: 'Jet Black Traditional Native American Shoes (M)', packMax: 1, upgradable: true },
  { id: 20973, name: 'Jet Black Traditional Native American Set (M)', packMax: 1, upgradable: false },
  { id: 20974, name: 'Jet Black Traditional Native American Hat (F)', packMax: 1, upgradable: true },
  { id: 20975, name: 'Jet Black Traditional Native American Suit (F)', packMax: 1, upgradable: true },
  { id: 20976, name: 'Jet Black Traditional Native American Gloves (F)', packMax: 1, upgradable: true },
  { id: 20977, name: 'Jet Black Traditional Native American Shoes (F)', packMax: 1, upgradable: true },
  { id: 20978, name: 'Jet Black Traditional Native American Set (F)', packMax: 1, upgradable: false },
  { id: 20979, name: 'Jet Black Warlord Hat (M)', packMax: 1, upgradable: true },
  { id: 20980, name: 'Jet Black Warlord Suit (M)', packMax: 1, upgradable: true },
  { id: 20981, name: 'Jet Black Warlord Gloves (M)', packMax: 1, upgradable: true },
  { id: 20982, name: 'Jet Black Warlord Shoes (M)', packMax: 1, upgradable: true },
  { id: 20983, name: 'Jet Black Warlord Set (M)', packMax: 1, upgradable: false },
  { id: 20984, name: 'Jet Black Warlord Hat (F)', packMax: 1, upgradable: true },
  { id: 20985, name: 'Jet Black Warlord Suit (F)', packMax: 1, upgradable: true },
  { id: 20986, name: 'Jet Black Warlord Gloves (F)', packMax: 1, upgradable: true },
  { id: 20987, name: 'Jet Black Warlord Shoes (F)', packMax: 1, upgradable: true },
  { id: 20988, name: 'Jet Black Warlord Set (F)', packMax: 1, upgradable: false },
  { id: 20989, name: 'Jet Black Elegant Wings Cape', packMax: 1, upgradable: true },
  { id: 20990, name: 'Jet Black Angelic Wings Cape', packMax: 1, upgradable: true },
  { id: 20991, name: 'Jet Black Divine Prophet Wings Cape', packMax: 1, upgradable: true },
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
