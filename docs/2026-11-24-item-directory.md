# Item Directory (custom, owner 2026-11-24)

A V15-style window to look up any item: its details, every monster that drops it (level, Giant/Boss, places, chance at
x1 and at the live rate), and its other sources. Start → Extras → **Item Directory** (applet 9008, no hotkey).

## Pieces

| Piece | File |
| --- | --- |
| Readers of the World's scripts | `packages/formats/src/inc/dropScripts.ts` (propMoverEx drops, propDropEvent, expDropLuck, gift boxes, packages, except.txt, Exchange_Script.txt) |
| .rgn spawns, chests, titled regions | `packages/formats/src/world/respawns.ts` |
| Quest drops (`QuestItem`) | `readPropQuest(..., drops)` callback in `packages/formats/src/inc/propQuest.ts` |
| Shop lists (`AddVendorItem*`) | `readCharacterInc(..., vendor)` in `packages/formats/src/inc/character.ts` (npcs.json unchanged) |
| The drop maths | `packages/formats/src/web/dropMath.ts` |
| Catalog type | `packages/formats/src/web/itemDirectory.ts` (`data/itemDirectory.json`) |
| Converter stage | `tools/convert/src/directory/directoryStage.ts` (`--only directory`, `--resource <dir>`) |
| Client data, search, rows | `apps/client/src/world/directory/directoryData.ts` |
| Window | `apps/client/src/world/directory/itemDirectoryWindow.ts`, CSS `.hud-item-dir` in `style.css` |

## Where the data comes from

The stage reads the **server's** files, never the client packs (the drop tables are not in them):

- `Resource/`: `propItem.txt`, `propMover.txt` (+ string tables), `propMoverEx.inc`, `propDropEvent.inc`, `expTable.inc`,
  `except.txt`, the five quest files, `character*.inc`, `Exchange_Script.txt`, `propGiftbox.inc`, `propPackItem.inc`,
  `World.inc`, and per world `World/<name>/<name>.rgn`, `.dyo` (where NPCs stand), `.txt.txt` (region titles),
  `WdMadrigal.wld.cnt` (continents).
- `Source/_Common/HighRateProfile.h`: the live item rate (`MonsterItem`, which `OnBaseGameSetting` forces). If the Source
  folder is absent, `Resource/Constant.inc`'s `itemDropRate` is used and the catalog says so (`itemRate.source`).
- `Program/WorldServer.ini`: the World's language (LANG 1 = English, sub-language 0, `WorldServer.rc`), for except.txt and
  `AddVendorItemLang`.

The client loads `data/itemDirectory.json` (about 1.6 MB, once) only when the window first opens. The item names, icons
and tooltips come from the item table the client already holds.

## The drop maths (what the World does)

All monster rolls are out of **3,000,000,000** (`xRandom( 3000000000 )`), but `xRandom( n )` is `xRand() % n` with
`xRand` a full-period 32-bit LCG (`Source/_Common/xUtil.h:14-23`). So each value under 2^32 − 3e9 = 1,294,967,296 comes
up **twice** per period and the rest once:

    P( xRandom(N) < T ) = ( q·k + min(k, r) ) / 2^32,   k = min(N, ceil T), q = floor(2^32 / N), r = 2^32 − q·N

For N = 3e9 and T under 1,294,967,296 that is **2T / 2^32**, about **1.397× the written number / 3e9**. Every
small drop in the game is 39.7 % likelier than its number "out of 3 billion" suggests.

Numbers are read with the CRT's `atoi`, which clamps at 2,147,483,647: a written `3000000000` ("100 %") is
2,147,483,647, which is 80.15 % at x1.

**One kill** (`CMover::DropItem`, `Mover.cpp:7715-8186`):

1. The roll per kill `xRandom(100) < cut × factor`: 100 for a killer at most 1 level above the monster (or any level
   below), 80 / 60 / 30 / 10 for 2 / 3–4 / 5–7 / 8+ levels above. The directory shows the chance for a killer within 1
   level; the window's foot gives the cut. Clockworks and the `MI_*5` event monsters are never cut.
2. The monster's list, in file order: its own `DropItem`/`DropGold` lines, then every `propDropEvent.inc` line whose level
   range holds the monster (`LoadDropEvent` runs after `LoadPropMoverEx`; except.txt `worldDrop = 0` items are skipped;
   the Buff Breaker's number is halved outside Korea). Each item rolls `DWORD( xRandom(3e9) / f ) < raw`, i.e.
   **xRandom(3e9) < raw × f** with **f = the item rate** (`HighRateProfile::ItemChance( m_fItemDropRate )`, 10 live,
   1 for the x1 column).
3. **Maxitem** (`m_dwMax`): on the ground the loop stops when the counted drops reach it exactly; a flying monster's
   stops at `>=` after each item (so with no Maxitem, its first item ends it). Lines with number −1 count nothing. The
   converter works the cap out exactly (`listChances`, a distribution over "items counted so far").
4. **DropKind**: one random item of the kind whose `dwItemRare` is in [level−5, level−2] (at least 1), picked
   uniformly; then `a = xRandom(11)`, and from +a down to +0 one roll each with threshold
   `DWORD( luck[itemLV−1][k] × (float)dwCorrectionValue / 100 )` against `xRandom(3e9) / f`. A `RANK_SUPER` on the
   ground stops after its first kind drop. An item of level 0 reads outside the luck table, so its chance is **Unknown**.
5. Quest drops (`QuestItem` in the quest files) roll `xRandom(3e9) <= raw` while the killer has the quest in that state.
   The item rate does not touch them, and neither does the level cut.

World-wide drops are not written out per monster: each monster carries `reach = {a, b}` and drop j of its range comes
out at `p_j × ( a × Π_{i<j}(1 − p_i) + b )`. The converter checks this against the full list for every monster and
writes the drops out one by one where it would not hold (none do in today's files).

Assumptions: each roll is an independent uniform draw of the LCG (its short-range patterns are not modelled); float
rounding of the 3e9 roll moves a chance by under 1e-7; no drop buffs, party skills (Gift Box / Fortune Circle), Lord
events, PC-bang or GM rate changes.

## Hand-worked examples (checked by `directory.corpus.test.ts`)

| Monster → item | Data | x1 | x10 (live) |
| --- | --- | --- | --- |
| Small Aibatt → Twinkle Stone | 300,000,000, Maxitem 2 | 2·3e8/2^32 = **13.97 %** | 3e9 ≥ N → **100 %** |
| Aibatt → Twinkle Stone | 200,000,000 | 2·2e8/2^32 = **9.31 %** | (2e9 + 1,294,967,296)/2^32 = **76.72 %** |
| Mushmoot → Plus Shield | 15,000,000, Maxitem 25, after 20 gems at 1.8e9 | 0.697 % | < 0.0001 %: the 20 gems are 100 % at x10, and the cap is full before it rolls |
| Rough Wheelem (Lv 49, correction 13) → Plus Shield | DropKind shields, rare 44–47: only the Plus Shield (item Lv 47, luck row 46: 9,677,419 → threshold 1,258,064, ...) | **0.0733 %** | **0.732 %** |
| Every Lv 1–150 monster → Craft Stone | world-wide drop 61,600 | 2·61,600/2^32 = 0.00287 % (1 in 34,862) | 0.0287 % (**1 in 3,486**, not 1 in 4,870) |

Gift boxes (`CGiftboxMan::Open`): `xRandom(1,000,000)` against running totals (GiftBox ×100, GiftBox2 ×1, 3/4 ×100,
5/6 ×10), the last total made 1,000,000. Exchanges (`CExchange::GetPayItemList`): `nPayNum` items by weight without
putting back (worked out exactly up to 16 entries, else Unknown). Chests (`CCommonCtrl::DropItem`): count
`xRandom(max−min) + min + 1`, then slot by slot `per >= xRandom(3e9)` while some count is left.

## Other sources shown

NPC shops (`GenerateVendorItem`: the kind and rare range, job, `dwShopAble`, the restricted scrolls, 100 a tab; Red Chip
vendors' own lists) with the NPC's place from the world's `.dyo`; quest rewards (sex and job when set); gift boxes;
packages; NPC exchanges (with what they need); chests; items lying on the ground (`.rgn` OT_ITEM rows); Bozman's Craft
Card for the ten top cards (the client's `craftCardRules.ts`, which mirrors the World).

Not shown (not verifiable from data): time-limited events (`spevent.txt`, `Event.lua`), the Item Mall, GM commands,
lottery/collecting systems, custom code paths other than Craft Card.

## Places

A spawn is the centre of its `.rgn` rectangle, labelled with the smallest titled region holding it (the region titles
of `<world>.txt.txt`), else its continent (V15's `TID_GAME_CONT_*`; Estia has no name in V15's texts, so it shows
"Madrigal"), else the world. Hover a place line for the spots and coordinates. Guards (PK off) and material monsters are
left out, as the World skips them.

## GM-only monsters and hidden items (owner 2026-12-02)

"Hide items if it can only be found from GM bosses or GM events." A monster is kept only when the World puts it into the
game by itself:

- a `.rgn` respawn row (as before);
- a party or run dungeon's `SetMonster` (PartyDungeon.lua, RunDungeon.lua; **not** a run dungeon with `SetAdminOnly( true )`,
  so the Ivillis daily dungeon's monsters count as GM-only until it opens to players; re-convert then);
- the Secret Room (SecretRoom.lua, with `SECRETROOM` in WorldServer.ini);
- a random event monster (randomeventmonster.inc, Rangda): shown as "Moves between A / B (one at a time)";
- a chest that lets monsters out (the `.rgn` control block's `m_dwMonResKind` / `m_dwMonResNum`);
- a party quest's `Wormon` (propPartyQuest.inc). QUEST_BOSS_LV1-3 (Big Muscle, Krrr, Mushmoot) are offered only with
  `WORMON` in WorldServer.ini (WorldDialog's `IsWormonServer` check), QUEST_IBLBOSS (Ivillis Leanes) always;
- a guild quest's `Wormon` (propGuildQuest.inc, Clockworks), only with `WORMON`;
- a summon in battle by a monster that is kept (propMoverEx.inc's AI `#battle` `Summon`): "Summoned in battle by X".

The others (GM Lysis, Demian, Redsun, Cromiell of EventMonster.lua, Mocomochi of Event.lua, Clockworks, Big Muscle,
Mushmoot, the event giants, the Criminal and General monsters, ... which only `/createmonster` or an event brings) are
left out with their drops. An item they give that nothing else gives goes in the catalog's `hidden` list and the search
skips it; a box, package or exchange that needs a hidden item stops being a source too, and so on. An item that never had
a known source still shows ("No known source"). If any `.rgn` cannot be read (or none places a monster) the rule is off,
with a warning. Today (WORMON off): 46 monsters left out, 71 items hidden.

2026-12-02 also fixed the propMoverEx.inc reader: an AI `#` section ends at its first `}` (LoadPropMoverEx_AI), so
MI_GRRR4's `#move { loot d 5 { } }` no longer runs MI_KRRR's drops into MI_GRRR4.

## Set effects (owner 2026-12-02)

The details of a set piece list every set effect with the pieces it needs, "Set Effect (2/4): STR +5", in the set effect
colour once the pieces the player wears reach it and grey before; the set's name shows "(worn/total)" and the worn pieces
in blue, as V15's PutSetItemOpt. Only the Item Directory does this (`setTiers` in itemTooltip.ts); every other tooltip
keeps V15's sum of the effects reached.

## Convert after a merge

    npm run convert -- --only directory

(from the FlyffWeb folder inside the outer repo; it reads `../Resource`, `../Source/_Common/HighRateProfile.h` and
`../Program/WorldServer.ini`; elsewhere pass `--resource <dir>` or set `FLYFF_RESOURCE`). No gear sync is needed; it
writes only `data/itemDirectory.json`. Re-run it whenever drop tables, spawns, shops or quests change.
