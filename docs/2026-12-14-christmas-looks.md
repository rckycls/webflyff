# Christmas Madrigal (looks and music)

Web client only: no server code, data or SQL changes. Branch `christmas-looks`.

## When it shows

The server's season decides. `Resource/EnvironmentEffect.txt` (server) has December, January and February as
`SEASON_WINTER`, so the look is on in those months with no change. To end it earlier or skip January and February,
change those columns of the `LANG_ENG` line to `SEASON_NONE` and restart the World server. Only Madrigal changes.

## What changes

- Trees, grass and plants: snowy copies of their textures (`textures/snow_*`).
- Ground: snow, more on grass than on paths and rock.
- Falling snow. Options, Video, **Weather**: Off, Low, Normal (fewer flakes on phones). The Graphics slider sets it
  too: Fastest Off, the next step Low, the rest Normal.
- A Christmas tree with gifts, snowmen and small snowy trees in Flaris, Saint Morning and Darkon and the fields
  round them. They have no collision.
- Background music: 21 Christmas instrumentals instead of the world's and the towns' music, in a shuffled order,
  each once before any comes again: 14 lively ones by day, 7 mellow ones at night. Night is 18:00 to 6:00 Philippine
  time (the web world itself is always at noon); a song that is playing at the change plays to its end. Jingles (level up, death, NPCs) and battle music still cut in. The title screen
  and other worlds keep their own music.

The instrumentals are our own synthesized arrangements of public-domain carols (`tools/make_christmas_music.ts`).
Your own files (music you have the rights to) join at the next convert, by name: `Client/Music/XmasDay*.ogg` by day,
`XmasNight*.ogg` at night, any other `Xmas*.ogg` at both.

## Before building the package

The Client folder needs the snowy textures, the decoration models and the music once, then a convert:

```powershell
npx tsx tools/make_winter.ts --client <Client> --cflyff <cFlyFF_09112026_Res>
```

```powershell
npx tsx tools/make_christmas_music.ts --client <Client>
```

```powershell
npm run convert -- --client <Client> --out dist/assets
```

A package built without these files still works: the trees stay green, the missing decorations are left out and the
world keeps its usual music.
