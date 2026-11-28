# Quiz Event (2026-11-28)

A scheduled quiz for the players, three times a day at **07:00, 15:00 and 23:00 Manila time**. Each slot is announced
in the game 15 minutes before; at the hour the quiz runs question by question, wrong or missing answers drop a player
out, and the survivors share the reward.

## What was built

- **Schedule:** the three slots (each with its own announcement text and on/off), a 15-minute announcement lead, a
  countdown before the first question, question time, questions per event, "not used in the last N events" picking. All
  of it is set in the panel.
- **In the game:** a HUD icon appears when an event is announced or running; it opens the **Quiz window** (also Start →
  Extras → Quiz Event, desktop and phone): join, the question with its timer, the answer buttons, the end line with the
  winners. Only a player who is out (Game Over or Time's Up) sees the right answer and a short explanation, and only once
  everyone has answered that question (each player has their own clock); until then the window says so and asks again.
  A reload in the middle puts the player back on the same question with the time that is left.
- **Bots:** the quiz has its own bots (not the town bots, no characters) that join and guess, so a small night crowd
  still looks like a quiz. Their number, join timing, the chance that they take part in a round at all and whether they
  win rewards are panel settings.
- **Rewards:** the winners get the reward items by in-game mail `Quiz reward #<id>`, bound, written by the website with
  the game's own MAIL_STR (as the vote and the codes are), once per stack.
- **Panel:** a **Quiz** tab: settings, slots, reward items, categories, questions (add, edit, hide, search, page), and
  the event history with counts.
- **Questions** are not in this repo (it is public). They live in the private server repo: `deploy/quiz/questions.json`,
  loaded by `deploy\BB_QuizEvent.ps1`.

## Where the code is

- Website: `apps/web/src/quiz/` (quizEngine, quizPick, quizBots, quizTime, quizTexts, quizDelivery, quizStore,
  sqlQuizStore, siteQuiz), `apps/web/sql/quiz.sql`, `apps/web/src/admin/actions/quiz.ts`, `apps/web/admin/js/quiz.js`;
  wired in `server.ts`, `main.ts`, `vip/startVip.ts`, `vip/siteVip.ts`, `admin/adminServer.ts`.
- Game: `apps/client/src/world/quiz/` (quizIcon, quizWatch, quizRun, quizWindow, quizTexts), `site/vipApi.ts`,
  `codes/codeMailTaker.ts` (the reward mails), `hud/applets.ts`, `hud/taskBar.ts`, `WorldScreen.ts`, `style.css`.
- Server repo: `deploy/BB_QuizEvent.ps1`, `deploy/quiz/questions.json`, `docs/quiz-event/README.md`.

## What only a real SQL Server run can show (the VM test, owner)

No SQL Server ran quiz.sql here (text and unit tests only). In the VM, after `BB_QuizEvent.ps1 -Apply`:

1. quiz.sql runs through the script's GO-split runner, twice in a row (the second run: no errors, rows kept, grants
   back). If a run stops on an error part way, fix it and run again before testing the site (DROP+CREATE leaves
   procedures without EXECUTE until the grant batch runs).
2. `CONVERT(datetime2(3), '...Z', 127)` accepts the store's text; reading back round-trips (whole seconds,
   1970-01-01).
3. Inserts into WEB_QUIZ_PARTICIPANT (filtered unique indexes) work from the website's session (no error 1934); the
   category seed works from the deploy script's session.
4. A second join from the same account in another case ("Hero" then "hero") is a repeat, not a second row.
5. The emoji slot texts read back intact; a panel save with emoji, `&` and `<` in slot texts survives; a start whose
   questions contain `&` or `<` survives.
6. flyffweb_admin can run usp_AdminQuizSettings (nested EXEC, no direct grant); flyffweb_site runs every
   usp_WebQuiz* with no table rights.
7. Two parallel answers for one position record one; a join sent during the start is refused.
8. A reward writes one mail per stack with byFlag 2; the game delivers it; the items are bound; a second send answers 2
   (already sent).
9. The duplicate-question check under the database collation (case, accents); paging and the @total output in the
   panel.

Then a **live run**: in the panel's Quiz tab set a slot to a few minutes ahead; see the announcement and the HUD icon;
join from two browsers (two accounts); answer right in one and wrong in the other, and leave one question unanswered;
reload one browser in the middle of a question (it must come back on the same question with the time left); see the
end line with the winners and, in the game's mailbox, `Quiz reward #<id>` with the bound items.

## VPS steps

1. Update FlyffWeb (`Update-FlyffWeb`), and copy the server repo's `deploy\` folder (with `quiz\questions.json`) first.
2. `deploy\BB_QuizEvent.ps1 -Apply` (report first without `-Apply` if you like).
3. Restart the web service.

A later FlyffWeb update that changes `apps/web/sql/quiz.sql` needs `deploy\BB_QuizEvent.ps1 -Apply` again
(`Update-FlyffWeb` does not run it). Never run it while a quiz is live (from its announcement to its end): it makes the
procedures again, and a call in between can fail.

## Notes

- Only **one** web service with the admin section should run. Two are safe (the database decides each step once) but
  they double the load.
- A player on **Neuz** (the old client) sees no announcement and no Quiz window: it is a web-client feature.
- To switch it off: untick **enabled** in the panel's Quiz tab (the website reads it again within 10 seconds). Then:
  a round already **running** finishes as usual (answers, timeouts, winners and their mails); an **announced** round
  takes no more joins from players and is cancelled at its start time (with the cancel line in chat if anyone had
  joined); a round not announced yet is cancelled, without a chat line, when its announcement time comes; no new rounds
  are made. Ticking it again brings back the rounds whose announcement time has not come yet (the cancelled ones stay
  cancelled). The same goes for one slot's own on/off.
