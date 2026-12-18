// The bag's items in use, which it draws faded and still usable (`InventoryActions.inUse`): `CWndItemCtrl::OnDraw`'s
// (`_Interface/WndItemCtrl.cpp:472-487`) ticket in use (`GetTicket`) and summoned raised pet (`GetPetId`); and, custom
// (owner 2026-12-19, "Looter pet inventory active faded icon not working"), the active looter pet's item
// (`m_objIdVisPet`, `visPetSlot`), which Neuz draws bright.

/** The own numbers the rule reads: the raised pet's and the looter pet's bag object ids, null for none. */
export interface BagPets {
  petSlot: number | null;
  visPetSlot: number | null;
}

/** Whether the bag item `id` is in use: the ticket in use, the summoned raised pet's item or the active looter pet's. */
export function bagInUse(id: number, own: BagPets | undefined, ticket: number | null): boolean {
  if (id === ticket) return true;
  return own !== undefined && (id === own.petSlot || id === own.visPetSlot);
}

/** What the bag's faded pets hang on: a new key when either pet comes or goes, so the bag is drawn again. */
export function bagInUseKey(own: BagPets | undefined): string {
  return `${own?.petSlot ?? ''}/${own?.visPetSlot ?? ''}`;
}
