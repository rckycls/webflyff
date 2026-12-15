# Frozen Kebaras in the browser (2026-12-15)

The server half (rules, numbers, chests' contents, deploy steps): `docs/2026-12-15-frozen-kebaras-deploy.md` of the server
repo. Here: world 247 `WdFrozenKebaras`, six frost monsters (1190-1195), four iced chests (controls 104-107) and Iced
Bang's stomp.

## The world and the monsters

- `world/dungeon/frozenKebarasData.ts` (wrapped in `gameData.ts`): world 247 maps to `wdfrozenkebaras` only when its manifest
  is in the converted index. Otherwise it is unmapped and the screen says the world is not available: never a black screen.
  No flying. The movers use the originals' skeletons and motions (the frost copies get no motion files of their own); if a
  frost model is missing the original model is used. `FROZEN_MOVERS` also carries level, rank, HP, EXP, element, speed and
  belligerence, as the client's mover data has no rows for them: if the server's `propMover.txt` changes, this table must change.
- Sizes follow the server's `mdlDyna.inc`: Giant Yetti and Giant Mammoth 2.4 (were 2.1), Ghost King 1.2, Iced Bang 3.4 (was 4.0; 2026-12-16). The client has no size table of its own for them: the World sends each size. `MoverViews.update` sets each
  mover's scale on its own holder every drawn frame. Test hook `__client.drawnHeight` (read only) gives a mover's drawn height in metres.
- Winter: `isWinter` is true on 247 in every season (apart from `isChristmas`, which stays Madrigal only). Falling snow follows
  the player's Weather option. Music: Kebaras' own track; it stays during fights (no battle track in 247). Auto Play zones include 247.
- The Dungeons window's picture is `icons/dungeon_247.png`, made by `scripts/drawDungeonPictures.ts` (optional `frost` look).

## The stomp

The Clockworks' stomp was not drawn in the web client before, so this is new. `WorldState.onAttackMelee` gives a `stomp`
event for motion 26 (ATK4) of mover 1195, without a hit on the single target. `fx/combatEffects.ts` draws ring 1614 at scale
2 at Iced Bang's place and calls `quake(60, 1.5)`. `fx/cameraQuake.ts` is stepped once per rules step (60 a second) and
applied to the camera's position and target in `stage.setCamera` (Neuz moves only the eye).

## The iced chests

`world/furniture/icedChest.ts`, hung into `CtrlModels`: crystals, trims, beams, northern lights and sparkles built in code
for four kinds (`mid`, `slow`, `good`, `fast`), on the plain Aminus chest model. Without the frost chest files the plain
Aminus chest is the fall-back. The light on the ground and the snowflake follow the land; the crystals stand in it. Extra
draw calls on top of the plain chest's 2 (closed / open): mid 3 / 4, slow 4 / 5, good 4 / 5, fast 7 / 8. They are back to
the base count once the chest is gone.

A raised pet on the ground asked for an icon that does not exist; `items/groundItems.ts` and `items/nearbyItems.ts` now use
the icon of its level, as the bag does (the chests drop raised pets).

## The frost files

`npm run frozen:kebaras -- --client <client> --map <work>/Resource/World/WdFrozenKebaras --out <work folder>`
(`tools/convert/src/frost/frostCli.ts`; the client is only read) paints them from the client's own files:
6 monster models, 12 map objects, 4 chests, their textures, and copies every plain model and terrain texture the map places so
a narrow convert finds them. Every copy is read back and must have the original's shape. The run ends with the exact
`npm run convert -- --client <work folder> --out dist/assets --only "..."` line to run; copy it, do not retype it. It ends
with "ui: 2 failed" (DmgEffect.inc, icon_target.inc), expected. It can run into an empty folder or into the full `dist/assets`
(names are content hashes, so converting other files again changes nothing).

- `frost/frostAssets.ts`: the colour rules (sRGB to linear, the sample's formula, clamp 0..1, back), the names, the 12 frost
  objects (`FROST_OBJECTS`, hard-coded: if the map's objects change, it and the CLI must follow; an unlisted object stays plain).
- `ex/exFloorWorld.ts`: for the folder `wdfrozenkebaras` only, the 12 objects' model names point to the `Frz...` copies.
- Colours are clamped to 0..1 in the texture, so the textures are a little paler than the shader's raw numbers would give.
  Iced Bang's masks are computed on the DXT end colours: an approximation.

## Checks

- vitest, the touched files: 7 files (355 tests) and 5 more (124) pass; frost convert tests 30 pass. `npm run typecheck`: clean.
- Playwright Chromium, desktop and landscape phone: `frozenKebaras.spec.ts`, 10 passed. It skips itself when the main
  `dist` has no frost files. It checks each monster's drawn height (Giant Yetti > 1.4 x Frost Yetti, Giant Mammoth > 1.4 x
  Frost Mammoth, Iced Bang taller than the Ghost King and than the smaller Giant), the ring and shake, the four chests and the pet on the ground.
- The converted frost files were checked as pictures and in the browser, not in a running World. Not seen against a running
  World: the stomp and the chests were driven by scripted messages. Which side of the chest is its front is worth a look on
  the summit.
