// custom (owner 2026-12-03, pet-filter-save): SNAPSHOTTYPE_PETFILTER as the world server writes it (`CUser::AddPetFilter`,
// object the own player, WORLDSERVER/User.cpp), in the order of the reader (`@flyffweb/protocol` world/petFilterSaved.ts).

import { ArWriter, PetFilterSavedMessageType } from '@flyffweb/protocol';
import type { ScriptMessage } from './world';

/** PETFILTER: whether the account has one saved, then boxes 0-31 and 32-34. */
export function writePetFilterSaved(objectId: number, saved: boolean, lo: number, hi: number): ScriptMessage {
  const fields = new ArWriter().u8(saved ? 1 : 0).u32(lo >>> 0).u32(hi >>> 0).toBytes();
  return { objectId, type: PetFilterSavedMessageType.PETFILTER, fields };
}
