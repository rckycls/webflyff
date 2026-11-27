# Vote scrolls (2026-11-27, custom)

The owner: "can you make another item Scroll of Amplification R but only for 2hrs and scroll of acquisition low for 2 hrs
and add it to vote reward?" V15 has no "Scroll of Amplification R"; asked, the owner picked **ES** (x1.5 EXP).

Two new items, the same effect as their originals for 2 hours instead of 1. The originals are unchanged.

| ID | Name | Copy of | Effect | Buff |
|---|---|---|---|---|
| 20281 | Scroll of Amplification ES (2h) | Scroll of Amplification ES (10473) | x1.5 EXP | 2 h |
| 20282 | Scroll of Acquisition Low (2h) | Scroll of Acquisition (Low) (30115) | each kill rolls its drops (items and penya) once more | 2 h |

Neither stacks where its original would not: the 2-hour ES and the ES, EM, ES A-E and S scrolls refuse one another,
and the 2-hour Low, the Low and the High refuse one another.

## The GTOP100 vote reward

One of each joins the vote reward (`docs/2026-11-26-gtop-vote.md`), bound like the four items before. So a claim is
now six bound items:

- Upcut Stone
- Activition
- Refresher Hold
- Vital Drink X
- Scroll of Amplification ES (2h)
- Scroll of Acquisition Low (2h)

- `apps/web/src/vote/voteStore.ts` `VOTE_REWARD`: six stacks (the one list that counts).
- `apps/web/sql/vote.sql` `usp_AdminVoteMailSend`: six item slots (`@item5`/`@count5`, `@item6`/`@count6`, 0 by
  default). Tables and rows are unchanged. The procedure works with the website of before too, so the SQL can run
  before the website update.
- The game (`world/vote/voteFlow.ts`): Claim Reward needs a free bag slot per item, now 6. The window shows what the
  website sends (`VOTE_REWARD_SHOWN` until it answers).
- The Vote window (`world/vote/voteWindow.ts`, `style.css`): 400 x 328, up from 368 x 298. The reward box has three
  rows of two. A long name takes two lines beside its icon, and the full name is on hover. The phone scales it to fit,
  as before.

## The items in the client

The items are only in the server's Resource, so `world/items/voteScrolls.ts` adds them to the game data when the
converted catalog lacks them, as the Craft Stone and the wing cards. No convert or gear sync is needed. Each item is a
copy of its original's catalog row: the scroll pictures, the scroll box model and `skillTime` 7200000.

The buff icon and its time come from the server's buff, as for any scroll.

## The server

The outer repo has branch `vote-scrolls` and `docs/2026-11-27-vote-scrolls-deploy.md` there:

- `II_SYS_SYS_SCR_AMPES_2H` / `II_SYS_SYS_SCR_GET01_2H` in 4 Resource files;
- patch `2026-11-27-vote-scrolls`, in which the World gives each copy its original's effect and use rules;
- a rebuilt World exe.

## Tests

- Unit: `apps/client/test/voteScrolls.test.ts` (new), `voteFlow.test.ts` (6 slots), `gameData.test.ts` (the two items
  in the catalog); `apps/web/test/voteParts.test.ts` (six mails, vote.sql takes a slot per stack), `voteSite.test.ts`.
- e2e: `apps/client/e2e/voteWindow.spec.ts` shows the six names, and checks every name is whole and inside the reward
  box, on desktop and phone.

## Not verified here

- No SQL Server ran the new vote.sql: its tests check the text only.
- No World ran with the new items.
- The scrolls' use and buff were read in the source, not tried in the game. That is the owner's GM check in the deploy
  doc.
