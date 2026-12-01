# 2026-12-02 phone-items: item cards in the private shop, the bank and the Backpack

Phones and tablets only (the coarse-pointer HUD); the PC is unchanged.

## Owner's words
1. "Vend item no details on mobile on click"
2. "Mobile dragging items to bank, trade window, extra bag is a hassle" (chosen: a tap shows the item's card with a move
   button for each open window; inside the bank or Backpack the card has "To Inventory").

## Cause
1. `hud/vendor/vendorWindows.ts` `drawPhone`: a buyer's tap on a filled slot called `buy` (the buy pad) at once, and the
   APP_VENDOR tooltip (`WorldScreen.makePersonalShop` `tooltip`) returns early on a coarse pointer, so a phone never saw it.
2. The bag's tap put the item straight into the bank or the Backpack (`WorldScreen` `inventoryWindow.trade.tapItem`), and a
   tap in the bank or Backpack took it straight out (`bankWindows.ts` / `bagExWindow.ts` `onTapItem`), with no card.

## What changed
- New `hud/phoneItemCard.ts`: the bag card's look (tooltip, close box, buttons) by the tapped slot, closed by a button,
  the close box or a press elsewhere.
- Private shop (buyer, phone): a tap shows the card (the PC tooltip with the price) and the name/price line; **Buy** opens
  the same buy pad as before.
- Bag card on the phone: **To Trade** (was "Add to Trade", still alone on the card), **To Bank**, **To Extra Bag**, one per
  open window, before the item's own buttons. Each runs the old tap/drag path (`tradeHud.tapItem`, `bankHud.tapItem`,
  `pocketHud.tapBagItem`): the count box for stacks, the same refusals. A held item gets none. To Extra Bag shows only when
  the shown pocket would take the item (or it is an Extra Bag for a closed pocket). The penya sack's tap is unchanged.
- Bank / Backpack item tap: the card with **To Inventory** (the drop on the bag); a covered bank/pocket's item: card only.

## How to test
- Unit: `npx vitest run apps/client/test/phonePanels.test.ts apps/client/test/bankHud.test.ts apps/client/test/pocket.test.ts apps/client/test/shopApproach.test.ts`
- e2e: `npx playwright test -c apps/client/playwright.config.ts --project=chromium --project=phone bank.spec.ts extraBag.spec.ts personalShop.spec.ts trade.spec.ts`
- By hand on a phone: browse a private shop and tap an item; open the bank (and the Backpack from Start) and tap bag items.
