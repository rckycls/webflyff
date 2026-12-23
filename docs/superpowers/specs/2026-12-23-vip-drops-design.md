# VIP Drops: design and plan (2026-12-23)

Owner: "a window for VIP Drops. Its a window where items randomly show up or I send them items through there and they can claim it. I can
add the item in the GM Panel." Then, on who gets a random drop: "Different item per VIP". The rest was approved as proposed.

**Why (my reading):** few donations; a visible reason to buy VIP.

## What it does

- **Window** (Start -> Events -> VIP Drops, desktop and phone): the account's drops as icons with a small bold name, the time left or
  "From GM", and Claim; a "Next drop" line counts down to the next random one. A gift icon on the screen while something waits.
- **Random drops:** each live VIP has their own times and their own item, about 3 a day, open 24 hours. The first comes 5 to 60 minutes
  after VIP starts (or after the list is first filled). Rarity: common 70%, uncommon 25%, rare 5%; a rarity with no items is left out.
  Two VIPs can still roll the same item.
- **Sent by a GM:** to all VIPs, one VIP level or one player with VIP; open 7 days.
- **GM Panel tab "VIP Drops"** (full administrators, not Event GMs): find an item, amount, add it to the random list or send it; take one
  off the list; drops a day (0 = off).
- **Claim:** once per account, live VIP, a free bag slot. Bound to the character. Plain items only (no upgrade, no sockets).
- **Without VIP:** the random list's items locked, and See VIP.

## Approaches

1. **Website + in-game mail, as the daily vote (picked):** no World build; the claim, the mail and "into the bag" are proven parts.
2. World server commands and packets: a World build and a new packet, for nothing the player would see.
3. Only the admin panel's Send: no window, no random drops.

Who gets a random drop: the same item for all, **one's own item each (owner's pick)**, or the first few.

## Rules kept

- The website decides everything; the game shows it. Times are the database's.
- The GM routes ask the database for the account's and the character's letter each time (`gameAuthority` = `P`), never the browser.
- One transaction per claim and per send, each with a request id: a lost answer asked again gives nothing twice.
- A mail is written once per drop (`WEB_VIPDROP_SENT`); what fails is tried again every minute.

## Plan (one session, no commits until the owner says)

| # | Files | Proof |
|---|---|---|
| 1 | `apps/web/sql/vipdrops.sql`; `apps/web/src/vipdrops/` `dropStore.ts` (types, `pickDrop`, `nextDropSec`), `sqlDropStore.ts`, `dropJob.ts` (`DropJob`), `siteDrops.ts` (`dropRoutes`); hooks in `vip/siteVip.ts`, `vip/startVip.ts`, `server.ts`, `main.ts` | `test/vipDrops.test.ts`; the SQL parsed by ScriptDom |
| 2 | `apps/client/src/site/vipApi.ts`; `world/vipDrops/` `vipDropsFlow.ts`, `vipDropsWindow.ts`, `vipDropsIcon.ts`; `codes/codeMailTaker.ts`; menu, icon, `WorldScreen.ts`, `style.css` | `test/vipDrops.test.ts` |
| 3 | `world/gm/gmDrops.ts` and the tab in `gmPanelWindow.ts`, `gmPanelRules.ts` | `test/gmDrops.test.ts`, the panel's own tests |
| 4 | `e2e/vipDrops.spec.ts`, desktop and phone | screenshots |
| 5 | outer repo: `deploy/BB_VipDrops.ps1`, `docs/2026-12-23-vip-drops.md` | parsed |

**Review focus:** VIP ends with a drop open (claim refused, said so); two tabs claim at once (one item); the list emptied and filled again
(no burst); the website restarted mid-claim (mail still comes); a player's own session calling a GM route (403).
