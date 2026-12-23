// custom (owner 2026-12-23): the stones whose soul-link goes on to the gear they are used on: a soul-linked Diamond or
// Obsidian Stone (the Arena's shop sells them so) and a soul-linked Transfer Stone. The World does it (the outer repo's
// _Common/ArenaPoints.h ArenaBindsGear); the client only says so, on the stone's tooltip and before a purchase.

import { DIAMOND, OBSIDIAN } from './exArmorRules';
import { TRANSFER_AWAKEN, TRANSFER_PIERCE } from './newScrolls';

const SOUL_STONES: ReadonlySet<number> = new Set([DIAMOND, OBSIDIAN, TRANSFER_PIERCE, TRANSFER_AWAKEN]);

/** Soul-linked, this item soul-links the gear it is used on. */
export function bindsGear(itemId: number): boolean {
  return SOUL_STONES.has(itemId);
}
