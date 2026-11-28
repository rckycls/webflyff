# Quiz Event (CUSTOM, owner 2026-11-28)

The owner's full request is the source of truth. This file fixes the calls made to build it on FlyffWeb, so the server,
game and panel builders work from one contract.

## Why

A daily, automatic FlyFF knowledge quiz to bring players online three times a day. Ten questions in a row, 10 s each, one
wrong or late answer and you are out; everyone who answers all ten gets the reward. Bots join so a round never looks
empty, but they only guess and never count as winners.

## Calls (mine unless marked owner)

- **Where it runs:** in the game at `/play` (HUD icon, quiz window, chat announcements). The reward goes to a character,
  and the game already has the site session (it signs in at game login, `main.ts` → `autoPlayLimit.signIn`). No home
  page part.
- **Server:** a new `apps/web/src/quiz/` in the web service. It is the only clock: schedule, timers, answer checks, bots
  and rewards. Every state lives in SQL (`apps/web/sql/quiz.sql`, `ACCOUNT_DBF`, like `vote.sql`), so a restart picks up
  where it was. No new npm package.
- **Time zone:** Asia/Manila = UTC+8 all year (no daylight saving), computed as UTC + 8 h, not from the machine's zone.
- **Announcements:** the server writes each announcement once (one row per event and kind); every game polls the public
  state and prints new ones as a chat notice line. The World server has no hook the website can use for a real notice
  (that would be a C++ patch); a player on Neuz sees nothing.
- **Questions are private:** FlyffWeb is a PUBLIC GitHub repo. The 100 questions and their answers never go in it. They
  live in the private server repo (`deploy/quiz/questions.json`) and a deploy script loads them into SQL. FlyffWeb's tests
  use made-up questions.
- **Bots:** quiz-only bot entries kept by the web service (`WEB_QUIZ_BOT`), not the town-bot characters. The bot code only
  ever gets the public view of a question (text + 4 choices); it answers through the same function a player's answer
  goes through. They have no character, so a "bot reward" can never be an item: with `botRewards` on, a bot winner gets a
  reward row marked `bot` (counted in the panel), and no mail is written.
- **Rewards:** in-game mail, one per stack, titled `Quiz reward #<reward id>`, bound (byFlag 2), written by the panel's
  SQL login like the vote's mails; the game's mail taker moves them into the bag. Default reward: the vote's 4 items, one
  each (Upcut Stone 10270, Activition 10218, Refresher Hold 10207, Vital Drink X 10208); the panel changes it.
- **One join per account per event** (that covers its characters). The reward goes to the character that joined.
- **Restart during a quiz:** deadlines stand (no timer is ever extended). A player whose deadline passed while the service
  was down is out as `timeout`. Restarts take seconds, so few are hit.
- **Late start:** if the service was down at the start time and comes back within 2 minutes, the event starts then;
  later than that it is marked `missed` with a chat line "The Quiz Event could not start this round."
- **Overlap:** an event lasts at most 15 s + 10 × (10 s + 1.5 s) ≈ 2.2 min, and the next one is hours away. If one were
  still running when the next announcement is due, the old one is finished first (its active players out as `timeout`).
- **Too few questions:** fewer enabled questions than `questionsPerEvent` at announcement or start → the event is
  `cancelled` (reason `questions`), one warning log line, shown in the panel's history; no broken event starts.
- **Network grace:** an answer counts if the server receives it by deadline + 500 ms (constant, server-side).
- **Between questions:** after a correct answer the next question opens 1.5 s later (the feedback), and its 10 s start
  then. The next question's text is only sent once it is open.

## Settings (panel, one row; defaults)

| Setting | Default |
|---|---|
| enabled | on |
| slots | 07:00 morning, 15:00 afternoon, 23:00 evening (each with its own announcement text, on/off) |
| announceLeadMin | 15 |
| preCountdownSec | 15 |
| questionSec | 10 |
| questionsPerEvent | 10 |
| recentEvents (anti-repetition) | 5 (questions used in the last 5 events are picked last) |
| reward items + bound | the 4 vote items ×1, bound |
| botsEnabled, botsMin, botsMax | on, 3, 8 |
| botChance (an event gets bots at all) | 100 % |
| botJoin | `spread` (each bot joins at a random time in the registration window) or `start` (all in the first minute) |
| botDelayMinMs, botDelayMaxMs | 1500, 7000 (always < questionSec) |
| botGuess | `random` (one of the 4 choices, uniformly; the only mode) |
| botRewards | off |

Announcement texts are the owner's (request §1); the end texts are the owner's three (5 / 1 / 0 winners), with the count
filled in. The public text counts human winners only.

## Event states

`scheduled` → `open` (at start − lead: announcement written, joins taken) → `running` (at start: joins stop, list locked,
questions picked, quiz starts at start + preCountdown) → `done`. Also `cancelled` (questions, disabled) and `missed`.
An event row is unique per (Manila date, slot time). Every change is a conditional update (`WHERE status = <from>`), so
a tick run twice does nothing twice.

The scheduler ticks every second. A tick: makes today's and tomorrow's rows; opens what is due; starts what is due;
times out players past their deadline; runs the bots' due answers; finishes an event with nobody active. No participant
at the start: the event is done at once with 0 winners and the 0-winner text.

## Question picking (at start)

Enabled, not deleted questions. Those not used in the last `recentEvents` events first, in random order; if there are
not enough, the rest is filled at random from the recently used ones. Never one twice in an event. Each picked question
gets a random order of its 4 choices. The event keeps a copy of each question as picked (text, choices in shown order,
the shown index of the right one, explanation), so a panel edit never changes a running event. That table is also the
usage history.

## A participant's run (each on their own clock)

1. Join (open state only): a row with `active`, position 1, opensAt = quizStartsAt, deadline = opensAt + questionSec.
2. An answer `{position, choice}` counts only if: the event is `running`, the participant is `active`, `position` is
   their current one, now ≥ opensAt, now ≤ deadline + 500 ms, and no answer was stored for that position (primary key).
3. Right: position + 1, opensAt = now + 1.5 s, deadline = opensAt + questionSec. Right on the last one: `winner`, and
   the reward row is written in the same step (unique per participant).
4. Wrong: `out` (`wrong`); the answer shows the right choice and the explanation. Late or none: `out` (`timeout`), the
   same shown on the player's next state call.
5. After every out or win, if nobody in the event is `active`, the event is `done` (one conditional update), the counts
   are stored and the end announcement written.

## API

Public, no session, answered from a 1 s cache: `GET /api/quiz/public` →
`{serverNow, enabled, schedule:[{time,label}], event: null | {id, status, label, announceAt, startAt, quizStartsAt,
registered, humanWinners, endedAt}, announcements:[{id, kind, text, at}]}`. `event` is the open or running one, or the
last done/cancelled/missed one for 10 minutes after it ended. `announcements` are those of the last 30 minutes. `registered`
counts humans and bots (the window shows "N joined").

On the site session (through Support / VIP's routes, like `/api/vote/*`: Origin, JSON, session, CSRF):

- `POST /api/quiz/me {eventId}` → `{joined, status: 'none'|'active'|'out'|'winner', position, total, opensInMs,
  deadlineInMs, question: null | {position, text, choices[4]}, out: null | {reason:'wrong'|'timeout', position,
  rightChoice, explanation}, character}`.
- `POST /api/quiz/join {eventId, character}` → `200 {joined:true, repeat, registered}`; `409 {error}` with `closed`
  (not open yet / ended), `started`, `character` (not the account's), `off`.
- `POST /api/quiz/answer {eventId, position, choice}` → `200 {result:'right', nextInMs, position}` |
  `{result:'winner'}` | `{result:'wrong'|'timeout', rightChoice, explanation}`; `409 {error:'answered'|'position'|
  'not_active'|'not_running'}` (a second tab, a replay, a skip).
- Limits: 600 `me` calls an hour per account, 60 joins, 200 answers.

`rightChoice` and `explanation` are only ever sent to a player who is out on that question. No answer key is ever sent
before.

## Game

- A poller reads `/api/quiz/public` every 60 s, every 5 s from 20 minutes before a start until the event ends; it keeps the
  server-clock offset from `serverNow`.
- New announcements → one chat notice line each (remembered by id in `sessionStorage`, so a reload in the same tab does not
  print them again).
- From the announcement until the event ends: a HUD badge (desktop and phone), owner 2026-11-29: transparent, under the
  Navigator (it follows the Navigator; top right while the Navigator is closed), "QUIZ EVENT" over the countdown `mm:ss`
  ("LIVE" in red while running), white words with a dark outline. Pressing it opens the Quiz window.
- Quiz window (custom applet 9010): title, schedule, countdown, short description, "N joined", JOIN / CLOSE. CLOSE only
  hides the window. At the start the window opens by itself for a player who joined, shows the 15 s countdown with the
  owner's two lines, then the questions: "3/10", progress bar, big timer (10–6 normal, 5–3 warning, 2–1 critical with a
  shake), the question and four big A–D buttons. Then right / Game Over (right answer + explanation) / Time's Up /
  Victory (the owner's lines) / the end text.
- A reload or a second tab asks `/api/quiz/me` and continues where the server is: no timer restarts.
- Look (owner 2026-11-29): the game's own V15 window frame, buttons and colours only (black words, the V15 blue heads,
  green and red), one plain window with no box inside, silver A–D buttons, even margins, CLOSE right under the content.
  Phones: fits the screen, no sideways scroll, big buttons, both orientations.
- The game's mail taker gets a third kind, `Quiz reward #<id>`.

Where it hooks in (all in `apps/client/src`):
- Chat line: `this.chatWindow?.append('announcement', '', text)` plus `this.hud?.caption.show(text)` (as the system
  notice at `world/WorldScreen.ts` ~:1580); the phone's `ChatWindow.append` takes the same call.
- HUD icon: its own button class with a text span (like `hud/autoPlay/autoButton.ts`), appended into
  `mobileTools.element` (as the full-screen button is, WorldScreen ~:2433), a grid cell in `style.css` (next to
  `.hud-mobile-tools > .hud-fullscreen`), `refresh()` from the per-frame update (~:4739). Hidden when no event is on.
- Window: `AppId.QUIZ = 9010` in `hud/applets.ts`, `'quiz'` in `hud/taskBar.ts` (`TaskBarWindow`, `WINDOWS`, and a
  Start → Extras line "Quiz Event"), a `ResWindow` like `world/vote/voteWindow.ts`, made in WorldScreen next to the Vote
  window with the same `VipApi` (`codeApi`), opened from `openWindow('quiz')`.
- Calls: new methods on `site/vipApi.ts` (`quizPublic`, `quizMe`, `quizJoin`, `quizAnswer`); a lapsed site session
  asks for the password the way `world/vote/voteFlow.ts` does.

Server hooks: routes beside `/api/vote/*` in `apps/web/src/vip/siteVip.ts` and `startVip.ts`; the public GET in
`apps/web/src/server.ts`; the scheduler and the reward mail job started from `startVip.ts` (they need the admin SQL login
for the mails, as the vote's job does). Panel: `apps/web/admin/js/quiz.js` + a `['Quiz', …, quizTab]` entry in
`apps/web/admin/panel.js` `GROUPS`; its actions in `apps/web/src/admin/actions/quiz.ts`, read-only names in
`READ_ACTIONS`.

## Panel (admin.osflyff.online)

A Quiz tab: Settings (the table above), Questions (list with paging, category filter, add / edit / delete (hidden if it
was ever used) / on-off, uses and last used), Categories (add / rename / on-off), History (each event: slot, start,
end, status, humans, bots, out, human winners, bot winners, rewards sent / waiting / failed; a Retry for failed mails).

## Deploy (server repo)

`deploy/quiz/questions.json` (the 100) and `deploy/BB_QuizEvent.ps1`: runs `quiz.sql`, then loads the questions (only
those whose text is not there yet). `Update-FlyffWeb` runs `quiz.sql` as it runs `vote.sql`.

## Not done here

No World server change. No home page part. Live checks (VM, VPS, phones) are the owner's.
