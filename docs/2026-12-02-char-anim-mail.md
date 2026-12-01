# Character animation options + mail Read All / Delete Read (2026-12-02)

Owner: "character on T dont have animation (make this an option)", "Character Animation on inventory not working (make this
an option as well)", "Button for read all emails that doesnt have item and delete all read items". Client only: no server
patch, no convert, no data change.

## 1. Animated character (Video page -> Animation: Status (T), Inventory; both on by default)

- Cause: the status window's face (T) and the bag's body were drawn once, in the first frame of the stand motion
  (`render/portrait.ts` `renderPortrait`, called by `WorldScreen.makePortrait`). V15's bag plays the motion each frame
  (`CWndInventory::Process` -> `m_pModel->FrameMove()`, WndField.cpp:1626-1630); V15's face is still (`:10742`), so the
  face animation is CUSTOM.
- `render/livePortrait.ts`: keeps the model while its window is open and its option on, steps the motion each world step
  (the pet portrait's `FrameMove` maths, now `nextMotionFrame` in `petPortrait.ts`), draws at most every 32 ms, one GPU
  read at a time. Window closed or option off: the model is released, nothing is stepped or drawn (no extra loop).
- `WorldScreen.syncLivePortraits` (each frame) / `stepLivePortraits` (each step); option off draws the still picture again.
- Options: `gameOptions.ts` `statusAnimation`, `inventoryAnimation`; `optionWindow.ts` Video page row under the Graphics
  slider (phone: under the names' checks). Not part of the Graphics presets.

## 2. Mail: Read All / Delete Read (inbox, CUSTOM V15-style word buttons)

- Read All: READMAIL for every unread mail with no item and no penya. Delete Read: a Yes / No box, then QUERYREMOVEMAIL
  for every read mail with no item and no penya (a mail holding either is never deleted). One packet per 100 ms; each mail
  checked again before its packet; result in an OK box ("Deleted 12 mails.") with the count the server answered for.
- Server limits checked: World's handlers have no rate check (DPSrvr.cpp:5244-5374); the Cache drops past 400 burst /
  200 per s (CACHESERVER/Player.cpp); a box holds 50 mails (`MAX_MAIL`). 10/s is far under.
- Files: `post/postBox.ts` (`BulkMailRun`, `bulkTargets`), `post/postHud.ts`, `hud/post/postWindows.ts`, `style.css`;
  pictures `src/icons/butt{readall,deleteread}.png` drawn by `scripts/drawPostButtons.ts`.

## How to test

- PC and phone: T window face and the bag body idle-animate; Option -> Video -> Animation: untick each, the picture stops.
- Post Box with a few empty unread/read mails plus one with an item and one with penya: Read All, then Delete Read -> Yes.
