# Alerts for every new Support / VIP request (owner 2026-12-21)

Owner's request: an email or SMS on every submitted donation. A "donation" here is a Support / VIP request (`/vip/`: the
player sends a QR receipt and a reference number, it is Processing until an admin approves it). The site had no way to send
mail, so: **a private Discord message + an email**, both from the owner's own accounts. SMS is not a paid service here: put
your carrier's email-to-text address among the mail recipients and the mail arrives as a text.

## What it does

After a request is saved (and its answer already sent), the web service tells the owner:

- **Discord** (private channel's webhook): `New Support / VIP request #12 · <PH time>`, the account, `VIP 2 (Gold)`, the price in
  the currency the player was asked in, the reference. The receipt picture is not sent (it is in the panel's VIP tab).
- **Email**: subject `New VIP request #12: VIP 2 (Gold), P230.00, <account>`, the same facts in the body.

Each channel works alone; without its lines in the env file it is off. A failure only writes one warning in web.log
(`vip alerts: email failed for request 12: ...`, never the link or the password) and never delays or fails the player's request.
At most 60 alerts an hour (a flood of requests cannot flood the owner's phone). Settings are read from the env file again every
5 seconds: a changed line works without a restart (the first time, the web service must be restarted to start reading).

## Turn it on (on the VPS, `C:\flyff-web\.env`)

Values only: nothing after them on the line, a comment there is read as part of the value (the mail then stays off).

```
DISCORD_VIPALERTS_WEBHOOK_URL=https://discord.com/api/webhooks/...

VIP_ALERT_SMTP_HOST=smtp.gmail.com
VIP_ALERT_SMTP_PORT=587
VIP_ALERT_SMTP_USER=you@gmail.com
VIP_ALERT_SMTP_PASS=abcdefghijklmnop
VIP_ALERT_EMAIL_TO=you@gmail.com, 09171234567@sms.your-carrier.example
```

- Discord: a PRIVATE channel, Edit Channel > Integrations > Webhooks.
- Port 465 = TLS from the start; default 587 (STARTTLS).
- Gmail: the password is an app password (Google account > Security > 2-Step Verification > App passwords), without its spaces.
- Optional: VIP_ALERT_EMAIL_FROM=Server <you@gmail.com> (default: the user), VIP_ALERT_SMTP_SECURE=tls, starttls or none.

Then `nssm restart flyffweb-site`. web.log says `vip alerts email: on (smtp.gmail.com:587, 2 recipients)` and
`vip alerts discord: on (the webhook is set)`. Support / VIP must be on (web.config.json's `vip` section), as before.

## Code

`apps/web/src/notify/`: `smtp.ts` (a small SMTP client on node:net/tls, no dependency; AUTH PLAIN; base64 body), `alertSettings.ts`
(the env lines), `vipAlerts.ts` (the two messages, failures, the hourly cap). The hook is `onRequest` in `vip/siteVip.ts`
after the request is saved; `startVip.ts` finds the tier's name and price; `main.ts` builds it from the `--env` file.
Tests: `apps/web/test/vipAlerts.test.ts` (settings, a fake mail server, the alert) and one in `vipSite.test.ts`.

## Not done / not checked

- Never sent through a real mailbox or a real Discord webhook, and no real login was tried (2026-12-24: ports 587 and 465
  reach smtp.gmail.com over TLS and it offers AUTH PLAIN): send yourself a first request and look at web.log.
- Only Support / VIP requests are alerted. The FlyffWebShop credits (Laravel app) are a different system and were not touched.
- Gmail may refuse the app password if 2-step verification is off; some carriers have dropped email-to-text.
