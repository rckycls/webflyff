# The bigger bag and its VIP places (2026-11-24)

The owner's numbers: the bag holds **102** places; a character may fill **54** (Regular), **66** (VIP1), **78** (VIP2),
**90** (VIP3) or **102** (VIP4). Staff letters (GM and up) get all 102. The World server is the authority (outer repo
patch `2026-11-24-vip-bag-slots`); this client mirrors it.

**2026-12-01 (owner: "102 for all"):** every character may fill all **102**, VIP or not. `bagSlotsOf` returns 102 for
every letter (the table above stays in `bagSlots.ts` as history); the servers send 102 in the own ADD_OBJ. The lock still
works for a server that sends a lower number. The PC Inventory shows 9 rows of 6 at once (fewer, down to 4, on a short
screen; `inventoryWindow.ts` `layRows`).

## Wire format

- `m_Inventory` is 102 + 31 = **133** slots (73 before). Part p is at place `102 + p`.
- The own ADD_OBJ's short after `m_nRemainGP` was always 0; the World now sends the usable places there
  (`OwnCharacter.bagLimit`, left out when 0). `usableBagSlots` falls back to the letter's number (`bagSlotsOf`).
- The Database server moves every old save into the new size the first time the character enters: places 0-41 keep
  their slots, places 42-101 get the new slots 73-132, the parts keep theirs. So a bag looks like
  `movedBagSlots()` (apps/client/test/helpers/ownState.ts) until items move.
- Unchanged: MOVEITEM carries places (now 0-101), the item packets object ids (now 0-132), TRADE the partner's whole
  inventory (now 133 slots), 0x8870 (the VIP sort) one id per place (now 102).

## Locked places

From `bagLimit` to 101. What is in them stays; it can be used, equipped, sold, traded, dropped, put in a bank, or moved
out. Nothing goes in:

- `OwnState.bagAdd` / `tradeConsent` (the server's `Add`): only the usable places, and no stack in a locked place grows.
- UnEquip: the first empty usable place.
- `OwnState.canMoveInBag` (the server's `OnMoveItem` rule): no move into a locked place; an item leaves one for an
  empty place or onto a stack of its own kind. `ItemActions.move` sends nothing else.
- The bag window draws 102 cells, the locked ones shaded with a lock (`is-locked`, `data-locked`). A drop on one says
  `LOCKED_PLACE_TEXT` and sends nothing. On the phone (no drag in the bag) an item in a locked place has **Move out**,
  to the first free usable place.
- The shop's room, Auto Play's "bag full" and the redeem codes' free slots count the usable places only.

The one server-side exception, which this client needs no mirror of (the server says which slots it filled): when an
action uses up an item in a locked place and makes another (a gender swap, gems from a weapon, an exchange NPC...),
the new item may take that place back if no usable one is free, so nothing is lost.

## Tests

`packages/protocol/test/bagSlots.test.ts` (the table), `addObj.test.ts` (the limit field, the moved 133 slots),
`apps/client/test/bagSlots.test.ts` (limit, Add, UnEquip, moves, trade), `inventoryWindow.test.ts` (locked cells,
refused drops, Move out). e2e `items.spec.ts` expects 102 cells, 48 locked.
