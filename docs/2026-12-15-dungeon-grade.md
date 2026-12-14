# Dungeon grade and the share picture (custom, owner 2026-12-15)

At the clear of a dungeon run the World grades each winner, C to SSS, from the time and the own deaths, and sends
`DUNGEON_GRADE` (0x9A0F) right before the chest offer. The grades change no reward.

- **The screen** (`apps/client/src/world/dungeon/gradeScreen.ts`): the letters over the game, the run's line, the four chests
  and the share icons. It stays until its X or until the player leaves the run. Closed before the pick, the chests go on in
  their own window. On a PC the windows opened after the pick are over it, and the Leave question always is; on a phone Jump and
  the quick slots, under its icons, are hidden until the X. Without a grade (an older World, a difficulty without grade times) the chest window comes as before.
- **The chests** of both places are `chestBoard.ts`.
- **The pictures** (1080 x 1350, `gradePicture.ts`): the party photo (at most four, the own character in front) and Just me.
  Each hero is drawn by the page's own renderer (`render/heroPicture.ts`) in the gear worn at the clear. They are made at
  the first press and kept while the screen is up; one that lacks something that could not be loaded is made again at the next
  press. Nothing is uploaded.
- **Sharing** (`gradeShare.ts`): a phone opens its share menu with the picture. On a PC the picture is copied and Facebook or X
  opens, and the player pastes it: neither site takes a picture from a link. When a browser refuses the copy, the picture is
  saved instead. The own browsers of Facebook, Messenger, Instagram and TikTok save nothing: the share menu where they have
  one, else a line that asks for Chrome or Safari.
- **Fonts**: Gelasio and Open Sans, under the SIL Open Font License (texts beside the files in `world/dungeon/fonts/`).

The World and the web can go out in either order: an older page does not know the message and shows the chest window.

Tests: `apps/client/test/grade*.test.ts`, `test/dungeonHud.test.ts`, `e2e/dungeonGrade.spec.ts` (pictures into `DUNGEON_SHOTS`).
