# Redeem codes posted to Discord #codes (2026-12-01)

Owner, 2026-12-01: "Is it possible to connect the website to discord? Like I want a new #codes channel where codes
will automatically be posted to this channel when i create it in admin panel. Ofcouse there should be an option or
checkbox if i want it posted in the codes channel. I want details of whats inside the code and for how long it's gonna
be valid".

## Intent

Players learn about new redeem codes in Discord's #codes channel without the owner copying them by hand. The owner
decides per code whether it is posted.

## Goals

- A "Post to Discord #codes" tick in the panel's Make form (VIP tab → Codes), off by default, and a "Ping @everyone"
  tick next to it, off by default.
- A "Post to Discord" button on each code in the list: to post an older code, or post one again.
- The post: the code, what it gives (VIP level and days, items by name and count, bound or not), who can use it, how many
  uses, when it ends in PH time with Discord's own live countdown, and how to redeem it in game.

## Non-goals and anti-goals (owner's answers, 2026-12-01)

- Posts are left as they are when a code ends or is turned off (owner: "Leave it"): the end-time line counts down and
  then says "x hours ago" by itself.
- One-use batches are never posted: their codes are private. The tick is greyed out for them; the server refuses too.
- "Only these accounts" codes show only how many accounts are listed, never their names.
- A Discord failure never stops or undoes making a code: the panel says "Made the code X, but the Discord post failed:
  ...".
- The webhook link is a secret: only in `C:\flyff-web\.env`, never in git, the logs, the Log tab or the panel's answers.

## Approaches

1. **Channel webhook (picked).** The owner makes a webhook in the #codes channel's settings; the web service POSTs the
   message to it. No bot, no Discord application, no token handling beyond one URL in `.env`.
2. A Discord bot: needs an application, a token, gateway or REST code and channel permissions. More to set up and keep
   safe, and nothing here needs it (only posting).
3. Copy-paste text in the panel for the owner to post by hand: no setup, but not what the owner asked ("automatically").

## Design

- `.env` (the web service's `--env` file): `DISCORD_CODES_WEBHOOK_URL=https://discord.com/api/webhooks/<id>/<token>`.
  Read again at most every 5 seconds, like the vote's settings. Only `discord.com`/`discordapp.com` (and their `ptb.` and
  `canary.` hosts) webhook links are taken. The log says on or off (or why off), never the link.
- `apps/web/src/codes/discordCodes.ts`: the setting, the message builder (one embed), and the post (5 s timeout,
  `?wait=true`, `allowed_mentions` only `everyone` when Ping is ticked). Failures become a short reason with no link in it.
- `codes.add` takes `discord` and `ping`; after the code is stored, it posts (never throwing) and answers
  `discord: { posted: true }` or `discord: { posted: false, problem }`. The audit row's `after` says posted or the problem.
- `codes.post { id, ping }`: a new audited action for the list's button; refused for one-use codes, codes that are off,
  expired or used up, and while the webhook is not set.
- `codes.list` answers `discord: true|false` so the panel greys the ticks and buttons while the webhook is not set.
- Builder's call: the embed is gold (VIP) or green (items only), the code in a `##` heading, fields Rewards, Who, Uses,
  Valid until (PH time + `<t:unix:R>`), How to redeem; footer "osflyff.online".
