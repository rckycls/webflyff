# Saint Morning Circus in the browser (2026-12-15)

The server half (rules, numbers, the map script, deploy steps) is in the server repo (`docs/superpowers/specs/2026-12-15-saint-circus-design.md`).
Here: world 248 `WdSaintCircus`, nine circus monsters (1196-1204) and the Queen Popcrank's stomp. It is Frozen Kebaras' twin
(`docs/2026-12-15-frozen-kebaras.md`): the same rules, the same four chests, another land and other monsters.

## The world and the monsters

- `world/dungeon/saintCircusData.ts` (wrapped in `gameData.ts`): world 248 maps to `wdsaintcircus` only when its manifest is in the
  converted index. Otherwise it is unmapped and the screen says the world is not available: never a black screen. No flying.
- `CIRCUS_MOVERS`: the real circus bear model of Specialist / Captain Bearnerky (834 / 836; the old Circus Bear rows 117 / 119 use a wrong model in this game's data), Cardpuppet (85), Violet Magician Troupe member (812), Arc
  Master (816), Pawn / Rook / Bishop Popcrank (520 / 522 / 523) and Queen Popcrank (839) models, skeletons and motions: no
  recolour, no model files of their own. Each row carries the name, level, rank, HP, EXP and element of the server's `propMover.txt`
  rows MI_CIR_* (which equal the Frozen monster of the stage), speed 0.06, belligerence 12, and the size of `mdlDyna.inc`
  (1196 1.0, 1197 3.2, 1198 1.0, 1199 1.5, 1200 2.8, 1201-1202 1.0, 1203 2.0, 1204 4.5; 2026-12-16: the mid bosses 1197 and 1200 were 2.0 and 2.5). If the server's `propMover.txt` or `mdlDyna.inc`
  changes, this table must change.
- The chests are the four iced chests (controls 104-107) as they are: `furniture/icedChest.ts` is keyed on the control, not the world.
- No snow: `isWinter` is not told about 248 (a warm dusk). Auto Play zones include 248 (blocked, as 245 and 247).
- Music: `bgmth5playground` (music 12) for the whole map, a playful fun-fair feel; it stays during fights (`combatMusicOf` has no
  battle track for 247 or 248). The converted assets have no circus track. The alternative is `bgmth7maskball` (music 14): change
  `CIRCUS_MUSIC` in `saintCircusData.ts`.
- The Dungeons window's picture is `icons/dungeon_248.png`, drawn by `scripts/drawDungeonPictures.ts circus 248` from shapes (a
  dusk sky, a low sun, a wheel's silhouette, striped tents, string lights): no shot and no copied art.

## The stomp

The Queen Popcrank does Iced Bang's stomp: `isStomper(index)` (1195 or 1204) in `WorldState.onAttackMelee` gives the `stomp` event
for `OBJSTA_ATK4`, the same ring and camera shake (`STOMP`). Her `MTI_ATK4` (26) is her first swing's file, as `mdlDyna.inc` has it
(`stompMotions`, shared with Iced Bang's).

## The map's files

The map uses only models and textures of the original client, so nothing is painted. The server's map script writes the folder
`Resource/World/WdSaintCircus`; then, from the repo root:

```
npm run saint:circus -- --client <client folder> --map <Resource/World/WdSaintCircus> --out <work folder>
npm run convert -- --client <work folder> --out dist/assets --only "<the list the first run prints at its end>"
```

`tools/convert/src/circus/circusCli.ts` reads the tiles, copies the map, every model it places with its textures, the terrain
textures and the client's `.res` packs into the work folder (the client folder is only read), and prints the exact convert line
(`wdsaintcircus*` plus every model and texture stem). Copy that line, do not retype it. The monsters need no conversion. No folder
hook is needed in `exFloorWorld.ts`: the ids are the client's own.

## Checks

- vitest: `saintCircusData.test.ts` (9), the stomp case of `worldState.test.ts`, `gameOptions`, `christmas`, `combatEffects`,
  `dungeonWindow`, `frozenKebarasData` and the converter's `circusAssets.test.ts`, `frostAssets`, `exFloor`. `npm run typecheck`.
- `npm run saint:circus` was run against the server's `WdSaintCircus` map folder (69 models, 124 textures, 10 terrain layers; the narrow convert of it ran, only the 2 expected ui failures). The
  convert line itself was not run.
- Not seen: the world in a running browser or World (the map, the nine monsters' look in it, the stomp, the music, the picture in
  the window).
