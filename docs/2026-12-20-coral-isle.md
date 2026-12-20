# Coral Isle in the browser (2026-12-20)

The server half (rules, numbers, the map script, deploy steps) is in the server repo (`docs/superpowers/specs/2026-12-20-coral-isle-design.md`
and `docs/2026-12-20-coral-isle-deploy.md`). Here: world 250 `WdCoralIsle`, sixteen sea monsters (1289-1304) and the two final
bosses' skills. It is made as Saint Morning Circus (`docs/2026-12-15-saint-circus.md`).

## The world and the monsters

- `world/dungeon/coralIsleData.ts` (wrapped in `gameData.ts`): world 250 maps to `wdcoralisle` only when its manifest is in the
  converted index. Otherwise it is unmapped and the screen says the world is not available. No flying; Auto Play does not farm it.
- `CORAL_MOVERS`: each is a copy of an original sea monster's row (model, skeleton, motions, texture set) with the name, level,
  rank, HP, EXP and element of the server's `propMover.txt` rows MI_CRL_* (the Frozen Kebaras monsters' numbers), speed 0.06 and
  belligerence 12. A "Small" one has its original's size, a "Boss" twice its Captain's, Boss Creper and Boss Kingster three times
  (the server's `mdlDyna.inc`). If those files change, this table must change.
- Boss Creper and Boss Kingster have a fourth swing (`MTI_ATK4`), which is the first swing's file (`stompMotions`).
- The sea is the water of the map's `.lnd` files, drawn with the converted water.
- Music: `bgmfi1flaris` (music 120) for the whole map; the game has no beach track. Change `CORAL_MUSIC` to use another.
- The Dungeons window's picture is `icons/dungeon_250.png`, cut from a render of the final arena
  (`scripts/drawDungeonPictures.ts`, look `beach`).

## The final bosses' skills

The World decides the skill (the swing's state) and does the damage. `coralBossSkill` says what a swing shows;
`WorldState.onAttackMelee` turns it into a `bossSkill` combat event and, for a shell, a missile that reports nothing.

| Swing | Boss Kingster (the Clockworks' skills) | Boss Creper (Red Meteonyker's skills) |
| --- | --- | --- |
| ATK1 | slash `XI_NPCSP1DIRFIRESP` 6 m ahead, small quake | the ordinary blow |
| ATK2 | `XI_NPCSP1DIRCANNON`, a shell `XI_NPCSP1RANBALL` to the target, `XI_NPCSP1RANBOOM` there | nothing (the pull) |
| ATK3 | `XI_NPCSP1DIRAMP` on him, `XI_NPCSP1RANSPARK` along the line, quake | the fireball: `RANBALL`, `RANBOOM` |
| ATK4 | the stomp (`STOMP`, `isStomper`) | `XI_NPCMETEONYKER` on him |

The effects are placed before the boss (Neuz takes some from bone points of the originals' models). All are in the converted
assets already.

## The map's files

The map uses only models and textures of the original client. The server's map script writes the folder
`Resource/World/WdCoralIsle`; then, from the repo root:

```
npm run coral:isle -- --client <client folder> --map <Resource/World/WdCoralIsle> --out <work folder>
npm run convert -- --client <work folder> --out dist/assets --only "<the list the first run prints at its end>"
```

`coral:isle` is the circus command with `--world WdCoralIsle`. Copy the printed line, do not retype it. The convert ends with two
expected `ui` failures (the work folder has no UI files). The monsters and effects need no conversion.

## Checks

- vitest: `coralIsleData.test.ts`, `circusAssets.test.ts`, `gameData`, `hud`, `combatEffects`, `saintCircusData`,
  `frozenKebarasData` and the other tests that load the game data. `npm run typecheck`.
- The map was converted and drawn by the scene package in Chromium (16 tiles, 77 models, the sixteen monsters on it).
- Not seen: the dungeon in a running game, so the boss skills' look and timing, the music and the Dungeons window.
