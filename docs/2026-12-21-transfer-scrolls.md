# Scroll of Transfer Piercing and Scroll of Transfer Awakening (Same Kind) - web client (2026-12-21)

Custom feature. The web client half; the server half (Resource entries and the World packet handler) is built apart.

## What players get

- Two scrolls, stack 9999, tradeable, sold nowhere, each with its own icon:
  - Scroll of Transfer Piercing: moves the piercing (the cards in the sockets) from one item to another of the same group:
    any weapon to any weapon, suit to suit, wings to wings.
  - Scroll of Transfer Awakening (Same Kind): moves the awakening from one item to another of the same kind
    (kind3: sword to sword, axe to axe, helmet to helmet, suit to suit, shield to shield, and so on).
- A double-click on the scroll in the bag (a phone: tap, then Use; the task bar slot too) opens its window. Not in the Start menu.
  The window closes with the bag and when the scroll stack is used up; it stays open after a transfer.
- The window has rows Scroll / From / To (the scroll is put in by itself; bag items go in by double-click or tap: the first
  into From, the next into To, further ones replace To; a right click or tap on a slot takes it out), two boxes on the right
  "From holds" and "To holds now", Transfer and Cancel. Transfer asks Yes/No (no "don't ask again"): the To item's own
  piercing/awakening is replaced and the From item is left with none; it uses 1 scroll.
- Awakening lines show in blue (as in the Awaken window), "Not awakened" when none; piercing shows the slot count and each card
  ("(empty slot)" for an empty socket).

## Item ids

The design spec named 21000 and 21001. In the converted catalog (and `Resource/defineItem.h`) those two ids are the Baby Lawolf and
Baby Aibatt pets, so the client uses **20998 and 20999** (the last free ids under 21000). The server half must use the same two
ids: `TRANSFER_PIERCE = 20998`, `TRANSFER_AWAKEN = 20999` in `apps/client/src/world/items/newScrolls.ts`.

## Packet

`TRANSFER_WINDOW` = `0x8fff0270`, client to World: `DWORD scroll, DWORD from, DWORD to` (bag object ids), after the usual
`DPID_UNKNOWN` and type. `encodeTransferWindow` in `packages/protocol/src/world/upgrade.ts`, `WorldSession.sendTransfer`.
The World answers with the usual item updates (the scroll count, the two items' `UI_RANDOMOPTITEMID` / piercing), which the
window redraws from.

## Rules (client side, `transferRules.ts`; the World decides in the end)

- Worn items, expired items (flag 0x01): refused.
- Piercing: same group (wing, suit, weapon); From needs at least one socket (an empty socket still counts); the same item twice is refused.
- Awakening: same kind3 and both awakenable parts; From must hold a real awakening (the protection flag alone does not count).
- A mismatch is refused at the moment the item is put in (a chat line) and again at Transfer.
- After Transfer is answered Yes the button stays locked until From's holdings change, or 2 seconds.
- Opening one transfer window closes the other.

## Files

- `apps/client/src/world/items/transferRules.ts` (pure rules), `transferWindow.ts` (window), `itemWindowLayouts.ts` (layouts),
  `itemWindows.ts` / `itemWindowFlows.ts` (use pipeline kind `transfer`), `bagIntoWindow.ts` (bag routing), `newScrolls.ts` (props),
  `WorldScreen.ts` (wiring), `style.css` (desktop + phone grid), `WorldSession.ts`, protocol `constants.ts` / `upgrade.ts`.
- Icons `apps/client/src/icons/items/itm_syssysscrtransfer{pierce,awake}.png`, drawn by `apps/client/scripts/drawWindowIcons.ts`
  (tinted copies of the Awakening scroll plus a badge). The script now reads the env var `FLYFFWEB_DIST` for another checkout's
  `dist` when the worktree has none.
- Admin item catalog: both ids in `SERVER_ONLY_ITEMS` (`apps/web/src/admin/itemCatalog.ts`).

## Checks run

- `npm run typecheck`: clean.
- vitest: protocol `upgrade.test.ts`, client `transferRules`, `transferWindow`, `newScrolls`, `itemWindowFlows`, `bagIntoWindow`,
  `awakenWindow`, `itemUse`, `itemWindows`, `premiumItems`, `upgradeNpcWindows`, `gameData`, web `adminSends`: all pass except two
  `gameData.test.ts` worldNoFly tests that fail the same way on a clean tree (not from this change).
- Playwright (chromium desktop and the landscape phone project): `e2e/transferScrolls.spec.ts` (both scrolls end to end against the
  pretend World: open, put in, refusals, boxes, Yes/No, packet words, the answer redrawn, window closing when the scroll is used up)
  and the existing `awakenWindow.spec.ts` (unchanged, passing).

## Not seen

- A real game session (real World, real converted data of the new items, the icons in the bag next to real art).
- The server half; the packet words were checked only against the spec.
- iPhone and iPad by hand.
