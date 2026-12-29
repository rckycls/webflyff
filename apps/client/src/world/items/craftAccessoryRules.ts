// custom (owner 2026-12-23): Bozman's Craft Accessory: 10 Aurora pieces of a kind and 10 Craft Stones for one random Aurora accessory of
// that kind: "3 accessory pieces broken ring, necklace and earrings so they can create what they need".
// The World decides (outer repo Source/WORLDSERVER/CraftAccessory.h); these numbers are a copy, only to show them. Change both together.

import type { WebItemProp } from '@flyffweb/formats';
import { CRAFT_STONE_PROP } from './craftCardRules';

/** The kinds, numbered as the World's (CRAFTACCESSORY_RING, _EARRING, _NECKLACE). */
export const CRAFT_ACCESSORY_KINDS = ['Ring', 'Earring', 'Necklace'] as const;
/** II_GEN_MAT_AURPIECE_* (Resource/defineItem.h), a kind each. The last boss's chests on Hard give them (Resource/RunDungeon.lua)
 * and, at the Obsidian Stone's rate, EX Floor 2's monsters (Resource/propMoverEx.inc). */
export const AURORA_PIECES: readonly number[] = [20612, 20613, 20614];
/** What one try takes. */
export const CRAFT_ACCESSORY_PIECES = 10;
export const CRAFT_ACCESSORY_STONES = 10;
/** II_GEN_JEW_*_AUR*: ring, earring, necklace of Valor, Aegis, Arcane and Gale (20600-20611), and (custom, owner 2026-12-29) of the
 * job sets Colossus, Falcon, Masquerade and Oracle (21580-21591, II_AURORA_ACCESSORY2_FIRST). */
export const AURORA_ACCESSORIES: readonly number[] = [20600, 21580].flatMap((first) => Array.from({ length: 12 }, (_, i) => first + i));
export const AURORA_SETS = ['Valor', 'Aegis', 'Arcane', 'Gale', 'Colossus', 'Falcon', 'Masquerade', 'Oracle'] as const;
/** The set whose pictures each set wears: its own, and for a job set the one it is made from. */
const ICON_SETS = ['Valor', 'Aegis', 'Arcane', 'Gale', 'Gale', 'Gale', 'Valor', 'Arcane'] as const;
/** `CraftAccessoryResult`: what a kind's pieces can become (8), in the order of `AURORA_SETS`. */
export const accessoriesOf = (kind: number): readonly number[] => AURORA_ACCESSORIES.filter((_, i) => i % CRAFT_ACCESSORY_KINDS.length === kind);

/** `CraftAccessoryChance`: whole percent for no VIP and VIP1 to VIP4 (owner: "VIP1 gets 52% VIP2 gets 55% VIP3 gets 59% VIP4 gets 65%"). */
const CHANCE = [50, 52, 55, 59, 65] as const;
export function craftAccessoryChance(vipLevel: number): number {
  return CHANCE[vipLevel] ?? CHANCE[0];
}

/** The pieces as the server's rows have them (copies of the Craft Stone's): the converted catalog never had them, so the game data adds them. */
export const AURORA_PIECE_PROPS: readonly WebItemProp[] = CRAFT_ACCESSORY_KINDS.map((kind, i) => ({
  ...CRAFT_STONE_PROP,
  id: AURORA_PIECES[i]!,
  name: `Aurora ${kind} Piece`,
  description: `A broken Aurora ${kind.toLowerCase()}. Bozman in Saint Morning turns 10 of these pieces and 10 Craft Stones into one random `
    + `Aurora ${kind.toLowerCase()}, with a 50% chance (more for VIPs).`,
  icon: `ui/ownitem/itm_aur${kind.toLowerCase()}piece.png`,
}));

/** Each accessory's own bag icon (scripts/drawAuroraAccessoryIcons.ts), in place of the older sets' that Resource/propItem.txt names. */
const accessoryIcon = (index: number): string =>
  `ui/ownitem/itm_aur${ICON_SETS[Math.floor(index / CRAFT_ACCESSORY_KINDS.length)]!}${CRAFT_ACCESSORY_KINDS[index % CRAFT_ACCESSORY_KINDS.length]!}.png`.toLowerCase();

/** The catalog with the pieces, each added when the converted catalog lacks it, and the accessories' own icons (one it lacks is not added). */
export function withAuroraPieces(props: Map<number, WebItemProp>): Map<number, WebItemProp> {
  for (const prop of AURORA_PIECE_PROPS) if (!props.has(prop.id)) props.set(prop.id, prop);
  AURORA_ACCESSORIES.forEach((id, i) => {
    const accessory = props.get(id);
    if (accessory !== undefined) props.set(id, { ...accessory, icon: accessoryIcon(i) });
  });
  return props;
}
