# Dark Ivillis VIP perks: web client (2026-12-08)

CUSTOM. The web side of the server repo's `dungeon-vip` branch (its `docs/2026-12-08-dungeon-vip-deploy.md`). The World
sets the VIP numbers: more daily clears and more Scroll of Resurrection uses. The web client shows the counts it is sent,
so those two need no web change. It needs these two:

- **Chest peek** (VIP3 and VIP4). After the picked chest opens, the other three chests show what they held. Each shows
  the item's name (with its +N, "5 <name>" for a stack) in 10 px type in place of the kind's word, two lines at most,
  with the full name on hover. The picked chest keeps its kind's word, and the window stays 8 s instead of 5 s. A chest
  whose item is unknown (id 0) keeps its word.
- **"[VIP]" loot line**. Another member's chest line reads "[VIP] Name got ... from a Gold Chest" in gold (`0xffffd040`)
  when they are a VIP. The own "You got ..." line has no tag and stays green.

## Protocol (ships with the World of the same branch)

| Snapshot | Added at the end | Read as |
|---|---|---|
| `DUNGEON_CHEST` 0x9A07, result | BYTE peek; when 1, 4 x (u32 item, WORD count, BYTE upgrade) | `DungeonChestResult.peek: DungeonChestItem[]` (`[]` none) |
| `DUNGEON_LOOT` 0x9A0E | BYTE VIP level (0 none) | `DungeonLoot.vip` |

An older World with this client, or an older client with the new World, misreads the bundle. Ship both together.

## Files

- `packages/protocol/src/world/dungeon.ts`: the readers and types; `packages/testkit/src/dungeon.ts`: optional `peek` / `vip`.
- `apps/client/src/world/dungeon/chestWindow.ts`: `showPeek`, `REVEAL_PEEK_MS`; `style.css`: `.hud-dungeon-chest-word.is-peek`.
- `apps/client/src/world/dungeon/lootLine.ts`: the tag, `LOOT_VIP_COLOR`, `lootColor`; `dungeonHud.ts` passes them on.

## Tests

- vitest: protocol `dungeon.test.ts`, client `chestWindow`, `lootLine` and `dungeonHud` tests.
- `npm run typecheck`.
- `e2e/dungeon.spec.ts` (Chromium desktop): the Dark Ivillis chest scenario now carries a peek and a VIP member's line.
  All 7 tests pass.
- Not run: the phone project, the full e2e suite, and a live check on the VM with a real VIP account.
