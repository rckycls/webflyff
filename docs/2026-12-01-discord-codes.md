# Redeem codes posted to Discord #codes (2026-12-01)

Design: `docs/superpowers/specs/2026-12-01-discord-codes-design.md`. Plan: `docs/superpowers/plans/2026-12-01-discord-codes.md`.
FlyffWeb only: no World or Database server change, no SQL, no convert.

## What was built

- **Make a code** (panel, VIP tab → Codes) has two new ticks, both off by default:
  - **Post to Discord #codes**: once the code is saved, the website posts it to the #codes channel.
  - **Ping @everyone**: the post pings the whole server. It can be ticked only with the post tick.
  - Both are greyed out for **One-use codes** (their codes are private) and while Discord is off (no webhook in the
    `.env`).
- **Each code in the list** has a **Post to Discord** button, for a code that is On and not a one-use batch. It asks
  first, with its own Ping @everyone tick. Use it to post an older code, or to post one again.
- **The post** is one box:
  - the code's name and the code in large text;
  - **What you get**: VIP level and days, and each item by name and count, plus a line when the items are bound;
  - **Who can use it**: Everyone, or "Only the 12 accounts on its list". The account names are never posted.
  - **Uses**: "Unlimited (once per account)", "First 100 accounts" (with "(63 left)" on a later post), or "Once per
    listed account";
  - **Valid until**: the end time in PH time, and "Ends in 2 days", which Discord keeps counting down by itself (it
    later says "Ends 3 hours ago");
  - **How to redeem**: In game: Start → Extras → Redeem Code, type the code, press Check, then Redeem.
- **If the post fails**, the code is still made. The panel says "Made the code X, but the Discord post failed: ..."
  with Discord's reason. Then press the code's **Post to Discord** to try again.
- Posts stay as they are when a code ends or is turned off (owner, 2026-12-01).
- Every post (or failed post) is in the Log tab (`codes.add` / `codes.post`). The webhook link is never shown there,
  in the web log or in the panel.

## 1. Make the webhook in Discord (owner)

1. In Discord, hover over the channel (first a private test channel, see step 3) → the gear (**Edit Channel**) →
   **Integrations** → **Webhooks** → **New Webhook**.
2. Click the new webhook. Name it `OSFlyFF` (and give it the logo if you like). Check that its channel is the right one.
3. **Copy Webhook URL**. Keep it secret: anyone with it can post in that channel. Paste it only into the `.env` file
   below, never in a chat, a screenshot, git or a message to me.

## 2. VPS steps (after the branch is merged)

1. Make the code-only FlyffWeb package and run `run.bat Update-FlyffWeb -From <folder>` as usual (the `.env` file is
   kept).
2. Open `C:\flyff-web\.env` in Notepad as administrator and add one line:
   ```
   DISCORD_CODES_WEBHOOK_URL=<the webhook URL you copied>
   ```
3. Save. The website reads it again within 5 seconds (no restart needed). The web log says
   `discord codes: on (the #codes webhook is set)`. If it says `off: ... not a Discord webhook link`, copy the link again.

## 3. Test it in a private channel first

1. In Discord, make a private channel (for example `#codes-test`, only you and the Admin role can see it), and make
   the webhook there (step 1).
2. Put that webhook's URL in the `.env` (step 2).
3. In the panel, make a small test code (Everyone, a few days, no ping) with **Post to Discord #codes** ticked. Check
   the post in `#codes-test`.
4. Try one more test code with **Ping @everyone**. If the post shows `@everyone` but nobody gets a notification,
   Discord is using the channel's own @everyone permissions for the webhook: in `#codes` → Edit Channel → Permissions
   → @everyone, allow **Mention @everyone, @here and All Roles** (safe there as long as **Send Messages** stays off for
   @everyone, so players still cannot post or ping).
5. When it looks right: delete the test webhook (or move it: in the webhook's settings, change its **Channel** to
   `#codes`; the URL stays the same). Turn off the test code in the panel.
6. To turn posting off at any time: delete the line from the `.env` (or put `#` in front of it).

## Not verified here

No real Discord post was made from this PC (the tests use a fake Discord; the admin demo only writes the post to its
console). The first real post is the owner's test in a private channel (step 3).
