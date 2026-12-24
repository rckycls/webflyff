# Invite Friends and weekly share reward: design

Date: 2026-12-25. Approved by the owner in conversation on 2026-12-25.

Paths below are relative to this repo (FlyffWeb). `WEB` = `apps/web/`, `CLI` = `apps/client/`.

## Why

The owner wants more players to post the game on social media (Facebook, X, TikTok, Threads) so that new players arrive. The first idea was a daily "share the site URL, get a capsule" checklist. It was dropped because a website cannot check that a post was really made, daily link posts by the same accounts can get the site URL flagged as spam on Facebook, and the same friends see the same link every day.

This design pays mostly for the result (a friend who really plays) and only a little for the act of sharing.

## Goals

- Every account has its own invite link.
- A player gets a small reward for sharing once a week, with one click.
- A player gets a bigger reward when an invited friend's account reaches level 100.
- The invited friend gets a small welcome reward, so there is a reason to use the link.
- All rewards are bound APT Capsules delivered by mail, the same way Vote rewards arrive.
- No server exe changes (World, Database, Core stay as they are).

## Not goals

- Checking that a post was really made on a social network.
- Any use of the social networks' APIs or logins.
- A per-player share picture. Every link shows the same picture.
- Paying VIP4 players something else. They cannot use capsules today and that stays as it is.
- Rewarding screenshots or videos (the weekly "best post" pick). That is a separate idea.

## What would make this a failure

- The feature asks or pushes players to post every day.
- A sign-up fails or is slowed because of a bad or unknown invite code.
- A player can earn unbound (tradable) capsules through it.
- One person with many accounts on one PC can farm rewards with no effort.

## Rules

| Part | Rule | Reward (bound, by mail) |
|---|---|---|
| Weekly share | The player clicks any share button. Once per account per week. No proof asked. | 1 x APT Capsule (1h), item 20992 |
| Friend joins | A new account is made through an invite link. | Friend: 1 x APT Capsule (1h), item 20992 |
| Friend reaches level 100 | Any living character on the friend's account has level 100 or more. Paid once per friend. | Inviter: 1 x APT Capsule (2h), item 20993 |

- **Week:** resets Monday 00:00 server time, the same reset the Auto Play hours use (`WEB/src/vip/autoPlayUsage.ts`).
- **Limit:** at most 5 friend rewards per inviter per week. Friends past the limit stay waiting and can be claimed in a later week. Nothing is lost.
- **Same person:** if the new account's sign-up IP or browser cookie (`fw_id`) matches the inviter's, the link between the two accounts is still stored, but it is marked "same origin" and never pays: no welcome capsule and no friend reward.
- **Own code:** an account cannot invite itself. An unknown, malformed or own code is ignored without any message, and the sign-up goes on as normal.
- **One inviter:** an account has at most one inviter, set at sign-up and never changed. Accounts that already exist cannot be linked later.
- **Bound:** every capsule is sent bound (`@byFlag = 2`).
- **Level, limit and sizes** (100, 5, 1h/2h/1h) are settings in one place, not spread through the code. They were the designer's guesses and the owner may change them.

Known limit, accepted: a second device or a VPN gets around the same-person check. The level 100 bar and the 5-per-week limit are the real brake.

## What the player sees

One panel, in two places:

1. In game: a new **Invite Friends** window under Start > Events, beside Vote, VIP Drops and Redeem Code (`CLI/src/world/hud/taskBar.ts`, `applets.ts`, and the phone tools in `mobileTools.ts`). `CLI/src/world/vote/voteWindow.ts` is the model.
2. On the site: the same panel on the Free & VIP page (`CLI/src/site/vip.ts`), which already has the site login.

```
 Invite Friends
 Your link:  https://<site>/?ref=K7M2QX        [Copy]

  (f)        (X)        (@)        (copy)
 Facebook     X       Threads     TikTok
 Weekly share reward: APT Capsule (1h)      [Claimed - resets Monday]

 Welcome gift from <inviter>: APT Capsule (1h)   [Claim]     (invited accounts only, once)

 Friends invited: 4        Reached level 100: 2
 Rewards this week: 2 of 5                        [Claim 1]
```

- Share choices are icons with a small bold name below, not wide text rows (owner's standing preference). The in-game window uses V15 game art for frame and buttons, like the other custom windows.
- **Facebook, X, Threads** open that network's own share page in a new tab with the invite link (and a short caption where the network accepts one).
- **TikTok** has no link-share page. Its button copies the link plus a short caption and says so.
- Clicking any of the four counts as the weekly share. The 1h capsule is claimed by that same click when the week's reward is still open; after that the buttons keep working but pay nothing.
- The friend list shows counts only, never the friends' account names.
- **Which character gets the mail** (designer's call):
  - In game, the character the player is on, as Vote does (`WEB/src/vote/siteVote.ts`, the required `character` field).
  - On the site there is no character, so the mail procedure chooses: the online character, else the most played one, the fallback `usp_AdminVoteMailSend` already has. This is safe because a capsule's hours go to the whole account, whichever character opens it. The site says the reward goes to the online or most played character.
  - An account with no character yet sees "Make a character first" and the reward keeps waiting.

## How it is built

### Invite code and link

- Each account gets a short code the first time its panel is opened: 6 characters from an alphabet without look-alikes (no 0/O, 1/I/L). Unique.
- The link is the site's home page with `?ref=CODE`.
- Site pages read no URL query today. Add one small piece that runs on every site page: if `?ref=` has the right shape, store it in the browser (local storage, kept 30 days). The newest code wins.
- The sign-up form (`CLI/src/site/signUp.ts`, `signUpApi.ts`) sends the stored code as a new optional field `ref`. `POST /api/sign-up` (`WEB/src/signUpHandler.ts`) reads it. The account is created exactly as today; the link is written after the account exists, and a failure there never fails the sign-up.

### Same-person check

- The existing `fw_id` cookie is sent only to the sign-up route (`Path=/api/sign-up`, `WEB/src/server.ts:122`) and belongs to the pre-registration cap, so it is left alone.
- Designer's call: add a second browser cookie just for invites, sent to the whole site (HttpOnly, a random id, long-lived). The server sets it when missing on invite panel requests and on sign-up.
- The inviter's last seen IP and invite cookie id are stored with their invite code each time they open the panel or claim.
- At sign-up, the new account's IP and invite cookie id are compared with the inviter's stored ones. A match on either marks the link "same origin".

### Storage

A new `WEB/sql/invite.sql`, modelled on `WEB/sql/vote.sql`, in ACCOUNT_DBF. Suggested tables (the builder may adjust names and columns to match vote.sql's habits):

| Table | Holds |
|---|---|
| WEB_INVITE_CODE | account, code, last seen IP and browser id |
| WEB_INVITE_JOIN | new account, inviter, joined time, same-origin mark, reached-100 time, welcome-claimed time, friend-reward-claimed time |
| WEB_INVITE_SHARE | account, the Monday of the last claimed week |
| WEB_INVITE_SENT | one row per reward mail, like WEB_VOTE_SENT |

Follow vote.sql's real split: state tables in ACCOUNT_DBF; the sent table and the mail procedure in CHARACTER_01_DBF under the `flyffweb_admin` login. The site computes the week's Monday from the server's local clock (as `weekStart` in `autoPlayUsage.ts` does) and passes it to SQL, because vote.sql works in UTC.

Claims run under a row lock, as the Vote claim does (`vote.sql:142`), so two fast clicks pay once.

### Level check

- The site's SQL login has EXECUTE rights only. Add a procedure that, for one inviter, looks at each waiting friend's highest character level in `CHARACTER_01_DBF.dbo.CHARACTER_TBL` (`m_nLevel`, by `account`, `serverindex = '01'`, `isblock <> 'D'`) and stamps the reached-100 time. Grant it to the site login the way `admin-login.sql` grants its level-reading procedures.
- It runs when the inviter opens the panel. No background timer is needed: a reward only matters when the inviter looks.

### Delivery

- Same path as Vote: the claim is recorded, then a mail procedure (modelled on `usp_AdminVoteMailSend`, `vote.sql:261`) calls `MAIL_STR 'A1'` with `@byFlag = 2`. Retries follow `WEB/src/vote/voteDelivery.ts`.
- The mails carry their own title. `CLI/src/world/codes/codeMailTaker.ts` takes reward mails into the bag by exact title, so it gets one new title kind for invite rewards.

### Site endpoints

Follow `WEB/src/vote/siteVote.ts`: the `__Host-flyff` session cookie, the `X-Site-Token` header and the Origin check on every POST. Needed: read the panel state, claim the weekly share, claim the welcome gift, claim friend rewards.

### Share picture

Nothing to build. The site's pages already get Open Graph and X card tags with a share picture when the site is built (`CLI/siteSeo.ts`, `headTags`, `share-card.png`), so a posted invite link already shows a picture.

### Off switch and admin list

- The setting is `INVITE_FRIENDS=on` in the web service's `.env` file, read live as the vote's key is. Without it the feature is off, so it stays off until the owner has run `invite.sql`.
- One setting in the site config turns the whole feature off: the panel is hidden, `ref` is ignored at sign-up, claims are refused. Links already stored stay.
- A read-only list of top inviters (inviter, friends, same-origin count, rewards paid) in the admin panel. Build this last. The admin panel has unmerged work on the `admin-ux` branches, so keep this piece small and separate so it can be moved onto that work.

## Approaches considered

1. **Reuse the Vote mail path (chosen).** Bound items, per-account limits, retries and the in-game window pattern all exist and already send item 20992. No server exe changes.
2. **The admin Send path (`usp_AdminItemSend`, ITEM_SEND_TBL).** Dropped: it has no way to mark an item bound.
3. **Ask the player to paste the post's URL as proof.** Dropped: easy to fake, and a GM would have to check each one.
4. **Daily share checklist (the first idea).** Dropped for the reasons under Why.

## Left to the builder

- Exact table, column, procedure and endpoint names.
- The caption text for shares and the wording in the window (plain, short English).
- How the panel code is shared between the game window and the site page.
- Whether the weekly share claim and the share click are one request or two.

## Checks before it goes live

- `invite.sql` is a new SQL step for the owner to run on the live server; it has never been run.
- Capsules must work on the live World (the capsule patch must be in the running exe). Vote already sends a bound 20992, so this should hold; confirm on the VM.
- Tests: related tests only, Chromium only (owner's standing rule).
