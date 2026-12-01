# Redeem codes posted to Discord #codes: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The panel's Codes view posts a code to Discord #codes through a channel webhook, when the owner ticks it.

**Architecture:** One new module `apps/web/src/codes/discordCodes.ts` (setting, message builder, poster); `codes.ts`
calls it after a code is stored and in a new `codes.post` action; `main.ts` hands the poster to the admin deps; the
panel's `codes.js` gets two ticks and a button.

**Tech Stack:** TypeScript (Node fetch), vitest, Playwright (admin demo), plain JS panel.

**Spec:** `docs/superpowers/specs/2026-12-01-discord-codes-design.md`

## Global Constraints

- `.env` key: `DISCORD_CODES_WEBHOOK_URL`; webhook hosts `discord.com`, `discordapp.com`, `ptb.`/`canary.` of either.
- The webhook link never appears in a log line, an audit row, an HTTP answer, or a thrown message.
- Discord timeout 5000 ms; `.env` re-read at most every 5000 ms.
- One-use (K) codes are never posted.
- A Discord failure never changes `codes.add`'s 200 answer or the stored code.

## Review Focus

- Discord answers 429/404/401 or HTML: the panel shows a short reason (status + Discord's `message`), no link. Test in Task 1.
- Fetch throws with the URL in its message: the reason has no token. Test in Task 1.
- Label with Markdown or `@everyone`: escaped, and no ping unless Ping is ticked. Test in Task 1.
- `.env` with quotes, BOM, `export `, a non-Discord link: parsed or refused with a reason. Test in Task 1.
- `codes.add` with Discord ticked while the poster throws: still 200, code stored. Test in Task 2.

---

### Task 1: `discordCodes.ts`

**Files:** Create `apps/web/src/codes/discordCodes.ts`; Test `apps/web/test/discordCodes.test.ts`.

**Interfaces (Produces):**
- `parseCodesWebhookEnv(text: string): { url: string | null; problem?: string }`
- `class CodesWebhookSetting { constructor(path: string | undefined, log: Logger, now?: () => number); current(): string | null }`
- `interface PostedCode { label; kind: CodeKind; key: string; vipLevel; vipDays; items: { itemId; count; name: string | null }[]; bound; maxUses: number | null; uses: number; accounts: number; expiresAt: string }`
- `codeMessage(code: PostedCode, ping: boolean, now: number): DiscordMessage` (webhook JSON body)
- `phTime(iso: string): string`: "December 3, 2026, 11:59 PM PH time"
- `interface CodePoster { on(): boolean; post(message: DiscordMessage): Promise<PostResult> }`, `PostResult = { posted: true } | { posted: false; problem: string }`
- `webhookPoster(url: () => string | null, fetchFn: typeof fetch, timeoutMs = 5000): CodePoster`; never throws.

- [ ] Tests: env parsing (quotes/BOM/export/last wins/non-Discord refused); `phTime('2026-12-03T15:59:00.000Z')` is `December 3, 2026, 11:59 PM PH time`; message fields for E (cap and no cap), L (count only, no names), VIP+items, bound note, escaped label, `allowed_mentions.parse` `[]` vs `['everyone']` with content `@everyone`; poster posts to `<url>?wait=true` as JSON; 4xx/429/throw/timeout give reasons without the token; `on()` false without a url.
- [ ] Implement; `npx vitest run apps/web/test/discordCodes.test.ts` passes.

### Task 2: actions + wiring

**Files:** Modify `apps/web/src/admin/actions/codes.ts`, `apps/web/src/admin/adminServer.ts` (AdminDeps `discordCodes?: CodePoster`), `apps/web/src/admin/startAdmin.ts` (new last param), `apps/web/src/main.ts`, `apps/web/scripts/adminDemo.ts` (a fake poster that keeps posts in memory), `apps/gateway/.env.example`; Test `apps/web/test/adminCodes.test.ts`.

- [ ] Tests: `codes.add` with `discord: true` posts once and answers `discord: { posted: true }`; Discord failing still 200 with `discord.problem`; throwing poster still 200; K with `discord: true` makes the code and answers a problem, no post; `codes.list` answers `discord`; `codes.post` posts an E code (with `uses`), refuses K, off, expired, unknown id and Discord off; audit rows never hold the URL or K keys.
- [ ] Implement; `npx vitest run apps/web/test/adminCodes.test.ts apps/web/test/discordCodes.test.ts` passes; `npm run typecheck` clean.

### Task 3: panel + e2e + docs

**Files:** Modify `apps/web/admin/js/codes.js`, `apps/web/e2e/vip.spec.ts`; Create `docs/2026-12-01-discord-codes.md` (owner steps).

- [ ] Make form: "Post to Discord #codes" and "Ping @everyone" ticks (disabled for K and while `discord` is false, with a short note); made message says posted or "Made the code X, but the Discord post failed: …".
- [ ] Card: "Post to Discord" button for E/L codes that are on; asks `confirmBox` (with ping choice) then `codes.post`.
- [ ] e2e: make an everyone code with the tick: "Posted to Discord #codes."; press the card's button: posted again.
- [ ] `npm run test:e2e:admin -- vip.spec.ts` passes (chromium + phone).
- [ ] Commit with `git commit -F`.
