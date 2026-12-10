# Gear rarity glow in the inventory (custom, owner 2026-12-10)

## Why

The owner wants players to see at a glance which gear in the bag is special. Each weapon and armour piece gets a very
subtle light whose colour shows its tier. V15 has no rarity tiers of its own, so this defines four. Nothing about
the items, their icons or the server changes: the client reads the item when it draws the slot and picks the colour by
one rule.

## The rule (owner approved)

| Tier     | Which items                                                                 | Glow        |
|----------|-----------------------------------------------------------------------------|-------------|
| Common   | Sold in any NPC shop (an Item Directory `shop` source)                       | none        |
| Rare     | Not sold in any shop: only drops, boxes, packs, quests, exchanges, chests    | soft blue   |
| Unique   | `dwReferStat1 == WEAPON_UNIQUE` (1): Guardian, Historic, Angel, Legendary Golden, Bloody | green |
| Ultimate | `dwReferStat1 == WEAPON_ULTIMATE` (2)                                        | purple      |

Unique and Ultimate win over Common/Rare. `ARMOR_SET` (3) means nothing here: it marks every set piece, shop sets too.

Counts with today's data (itemProps ec2b36b3e0, itemDirectory ba8e502cb2): Common 539, Rare 1,066, Unique 50, Ultimate 90.
Before the final review, Common was 603 and Rare 1,002 (837 of them obtainable in game; the rest are unused or GM-only
items no player holds). The review found 64 level-60 helmets and suits (Koon, Hodr, Prato, Silven, Hagal, ...) listed only
by KePe_Rocbin and KePe_Ciel. Those two vendors are in character.inc but in no world's .dyo, so no player can buy from
them, and the 64 pieces are now Rare.

## Which items glow

- Weapons (`IK2_WEAPON_DIRECT` 2, `IK2_WEAPON_MAGIC` 3), armour (`IK2_ARMOR` 7: suits, shields; `IK2_ARMORETC` 8:
  helmets, gauntlets, boots) and jewellery (`IK2_JEWELRY` 13).
- Not: cloaks (owner 2026-12-10: "Leave cloaks plain"; `IK3_CLOAK` sits under `IK2_CLOTH` and none is sold in a shop, so
  all 119 would have been Rare), fashion (`IK2_CLOTH` 9, `IK2_CLOTHETC` 10, `IK2_CLOTHWIG` 32), rides, tools, charms,
  bullets, the bare hand (`IK2_WEAPON_HAND` 1), and anything that is not worn gear.
- Fashion is out (owner agreed) because the fashion shops sell boxes, so ~900 costume pieces would count as Rare.

## Where it shows

The inventory window: the bag's slots and the worn-gear slots beside the character preview. The bank, trade, shop,
guild bank and other item windows stay as they are for now (owner: "on inventory").

## How it is built (chosen: worked out at convert time)

- The `directory` convert stage (tools/convert/src/directory/directoryStage.ts) already knows every item's sources. It
  also writes a small new data file, `data/shopSold.json`: the ids of every item with a `shop` source whose vendor some world places (854 ids, 4.2 KB
  today; the stage has no item kinds at hand, so the client applies the gear filter). Common = in the list; Rare = in
  scope and not in the list.
- The game loads that file at login the way `data/ultimate.json` is loaded (optional: `store.url(KEY) === null` means
  absent). Without it (an older bundle) Unique and Ultimate still glow and nothing is marked Rare; no guessing.
- One pure function, item prop + the list → tier, used by the inventory window to set a class on the slot
  (`rarity-rare`, `rarity-unique`, `rarity-ultimate`). The `.superpowers/` mockup folder is git-ignored; copy anything
  needed from it into the client.

Not chosen: loading the full `itemDirectory.json` (1.7 MB) at login to work it out in the game; it stays loaded only
when the Item Directory opens. A hand-made item list: the owner said no.

## The look (owner picked "C. Light from below", 2026-12-10)

The owner turned down anything that reads as a box (inner glow, glow + frame, frame only). Of four box-free mockups
(outline glow, halo behind, light from below, corner gem) on the real inventory window, the owner chose **light from
below**: a soft colour rising from the bottom of the slot, like the item stands on a lit stand, with no edge or border.

- Exactly the mockup (`.superpowers/brainstorm/512-1796840270/content/rarity-marks-v2.html`, style C): a `::before`
  behind the icon (`z-index` under the `img`, `pointer-events: none`) filled with
  `radial-gradient(ellipse 70% 55% at 50% 100%, rgba(c, .6), rgba(c, 0) 100%)`.
- Colours as in the mockup: Rare `rgb(40, 130, 235)`, Unique `rgb(30, 170, 70)`, Ultimate `rgb(150, 70, 255)`.
- The count, lock and tick marks stay on top and readable. Must stay clearly different from the bulk-sell tick
  (`.is-ticked`: blue fill + 1 px `#2376ad` edge + tick mark) and the selection (`.is-selected`: gold outline + fill).
- Worn-gear slots are 44 px with the 32 px icon centred: the light sits under the icon (its 32 px box), not at the
  slot's bottom edge.
- An item in use (icon at 0.235) dims its light with it. Phone and desktop share the CSS.

## Left to the builder

- The data key name and its type in packages/formats.
- Tests: the tier function (vitest) and the directory stage writing the list. A quick look in Chromium is enough.

## Shipping

Client and convert only: no server, Resource or SQL change. It reaches players through `npm run convert -- --only
directory`, a client build and the usual bundle.
