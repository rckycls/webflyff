// custom (owner 2026-12-03, pet-filter-save: "pet filter settings not saving per account but per browser"): the Pet
// Filter the World server keeps per account (the outer repo's `patches/2026-12-03-pet-filter-save.patch`, table
// PET_FILTER_TBL made by `BB_PetFilter.sql`), sent once after log-in.
//
//   snapshot  SNAPSHOTTYPE_PETFILTER 0x9A10 (Source/_Network/MsgHdr.h), object the own player:
//             BYTE saved (0: none saved yet), DWORD boxes 0-31, DWORD boxes 32-34
//             (CUser::AddPetFilter, from CDPDatabaseClient::OnPetFilterLoaded)
//
// With `saved` the client shows that filter; with none, it sends the one its browser kept (PETFILTER2), which the
// World then saves for the account.

import type { ArReader } from '../ar/ArReader';

/** The snapshot's type (`MsgHdr.h`). */
export const PetFilterSavedMessageType = { PETFILTER: 0x9a10 } as const;

export type PetFilterSavedMessage = {
  type: 'petFilterSaved';
  /** The account has a filter saved on the server (or set this session). */
  saved: boolean;
  /** Boxes 0-31, a bit each. */
  lo: number;
  /** Boxes 32-34. */
  hi: number;
};

export function readPetFilterSaved(r: ArReader): PetFilterSavedMessage {
  const saved = r.u8() !== 0;
  const lo = r.u32();
  const hi = r.u32();
  return { type: 'petFilterSaved', saved, lo, hi };
}

export const PET_FILTER_SAVED_READERS: ReadonlyArray<[number, (r: ArReader) => PetFilterSavedMessage]> = [
  [PetFilterSavedMessageType.PETFILTER, readPetFilterSaved],
];
