# Town bots: fewer trade shouts, more talk close by, public parties (2026-12-02)

Owner: "Reduce bot shouts especially shouts for selling/buying. More on just LFG and LFT. Just add more general chat for
them to talk and discuss. Only for the close ones. Create more public parties for bots."

Cause: the shout gap came from the settings (`talk.shoutEverySeconds`, 30-80 s on the server) and every shout list was
mostly buying/selling; scripted talks waited 10-20 min per bot (`conversations.ts`) and only bots with a language of
their own took part; bots never made their parties public, and nothing handled a player joining from the Party Finder.

Code (`apps/townbots`, generic; the lines stay in the server's private settings):
- `talk.ts` `shoutLine`: optional `tradeShouts` lists (shared and per language) taken for `tradeShare` of the shouts
  (10 % when not given). `chatLang`: a bot with no language of its own talks in one of `talk.chatLangs` (fixed per
  account) in the scripted talks with bots near it (still only while a real player is within 30 m).
- `conversations.ts`: the wait after a talk comes from `talk.scriptWaitSeconds` (10-20 min when not given).
- `party.ts` `PublicParty` (wired in `controller.ts`): the bot that leads a roster party in the game ticks Public
  (PARTY_PUBLIC, again every minute until the World says so); a non-bot who joins gets a `partyNo` whisper and is
  removed 3-6 s later (REMOVEPARTYMEMBER; the Core's kick note then stops a rejoin from the Finder). Chosen over
  letting them in: a stranger would share the bots' kills' EXP standing by, and the bots never answer party chat.
- `settings.ts`: checks the new optional fields; a settings file of before reads as before.

Test: `npx vitest run apps/townbots` and `npx tsc --noEmit -p apps/townbots`. Live: stand near two bots in Saint Morning
and watch nearby chat; open Start -> Community -> Party Finder (bot parties listed); join one: a whisper, then removed.

Later the same day (owner: "make it so the bots dont kick people who join their public parties"): a player who joins a
bot party from the Party Finder now stays in it. The leader only logs the join (no whisper, no REMOVEPARTYMEMBER).
While a player is in it the World stops keeping the party level and points up (KeepTownBotParty is for town bots only),
so the party skills last until the points run out. The partyNo lines in talk.json are no longer used.
