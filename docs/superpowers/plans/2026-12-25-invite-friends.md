# Invite Friends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every account gets an invite link; one click a week on a share button pays a bound 1h APT Capsule, an invited friend gets one too, and the inviter gets a bound 2h capsule when the friend's account reaches level 100.

**Architecture:** A copy of the Vote reward path with its own tables. The web service (`apps/web`) records invite codes, joins and claims in ACCOUNT_DBF through stored procedures, and a mail job writes each claim's capsule as an in-game mail with the admin SQL login. The browser client (`apps/client`) shows one panel in two places (a game window and the Free & VIP page) and sends `ref` with the sign-up form. No game server exe changes.

**Tech Stack:** TypeScript, Node `http`, `mssql`, SQL Server stored procedures, Vitest, the client's own DOM helpers (`ResWindow`), PowerShell 5.1 for the owner's deploy script.

**Spec:** `docs/superpowers/specs/2026-12-25-invite-friends-design.md`

## Global Constraints

- Work on a branch `invite-friends` of this repo (FlyffWeb). The deploy script and owner note of Task 11 go on a branch `invite-friends` of the outer repo (`../`).
- No change under `Source/` or `Resource/`; no new World, Database or Core exe.
- Every capsule is mailed bound: `@byFlag = 2`.
- Values, in one file only (`apps/web/src/invite/inviteRules.ts`): level `100`, friend rewards per week `5`, weekly share = item `20992` x1, welcome = item `20992` x1, friend reward = item `20993` x1.
- The week starts Monday 00:00 on the server's local clock (`weekStart` in `apps/web/src/vip/autoPlayUsage.ts`).
- The feature is off unless the `--env` file has `INVITE_FRIENDS=on`.
- A sign-up must never fail or change its answer because of `ref`.
- The `fw_id` cookie (`Path=/api/sign-up`) is not touched.
- SQL cannot run on this machine: SQL is checked as text (as `apps/web/test/quizSql.test.ts` does) and by the owner in the VM.
- UI text is short plain English. Share choices are icons with a small bold name below. The game window uses V15 art (`ResWindow`, `UiArt`), like `voteWindow.ts`.
- Tests: Vitest, only the test files named in a task. Run from the repo root: `npx vitest run <file>`. Type check: `npx tsc --noEmit -p apps/web` and `npx tsc --noEmit -p apps/client`.
- Every file starts with a short comment block in the style of its Vote counterpart (what it is, dated 2026-12-25).

## Review Focus

1. A sign-up whose `ref` is lower case, has spaces, is 500 characters, is the wrong type, or names no account: the account is made and the answer is the usual `201 {ok:true}`. (Task 4)
2. Two claim presses at once, or the same press sent twice: one reward, the second answers as a repeat. (Task 3)
3. A share claimed Sunday 23:59 and again Monday 00:01 local time pays twice; twice in one week pays once. (Tasks 1, 3)
4. An inviter or a new account with no invite cookie (empty id): two empty ids must never count as "same browser". (Tasks 2, 3)
5. `INVITE_FRIENDS` turned off while links and unpaid rewards exist: status answers `{on:false}`, claims answer `503 {error:'off'}`, sign-up ignores `ref`, and nothing stored is lost. (Tasks 3, 4)

---

### Task 1: Rules and invite codes

**Files:**
- Create: `apps/web/src/invite/inviteRules.ts`
- Test: `apps/web/test/inviteRules.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export const INVITE_LEVEL = 100;
  export const INVITE_FRIENDS_PER_WEEK = 5;
  /** S weekly share, W welcome gift, F friend reached the level. */
  export type InviteKind = 'S' | 'W' | 'F';
  export const INVITE_REWARD: Record<InviteKind, { itemId: number; count: number }>; // S 20992x1, W 20992x1, F 20993x1
  export const CODE_LENGTH = 6;
  export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0 O 1 I L
  export const CODE_PATTERN: RegExp;            // /^[A-HJKMNP-Z2-9]{6}$/
  export function newCode(): string;            // crypto.randomInt over CODE_ALPHABET
  /** A typed or pasted code as the store wants it (trimmed, upper case), or undefined when it is not one. */
  export function readCode(value: unknown): string | undefined;
  /** The local Monday of `now` as 'YYYY-MM-DD' (weekStart of vip/autoPlayUsage.ts). */
  export function weekOf(now: number): string;
  ```

- [ ] **Step 1: Write the failing tests** in `apps/web/test/inviteRules.test.ts`:
  - `newCode` 200 times: every one matches `CODE_PATTERN`.
  - `readCode(' k7m2qx ')` is `'K7M2QX'`; `readCode('K7M2Q0')`, `readCode('K7M2Q')`, `readCode('x'.repeat(500))`, `readCode(7)`, `readCode(undefined)` are `undefined`.
  - `weekOf(new Date(2026, 11, 27, 23, 59).getTime())` is `'2026-12-21'` (a Sunday); `weekOf(new Date(2026, 11, 28, 0, 1).getTime())` is `'2026-12-28'` (the Monday after).
  - `INVITE_REWARD` equals `{ S: {itemId: 20992, count: 1}, W: {itemId: 20992, count: 1}, F: {itemId: 20993, count: 1} }`.
- [ ] **Step 2: Run** `npx vitest run apps/web/test/inviteRules.test.ts`. Expected: FAIL, the module does not exist.
- [ ] **Step 3: Implement** `inviteRules.ts` with the interface above. `weekOf` formats the local date parts of `weekStart(now)`, never `toISOString` (that is UTC).
- [ ] **Step 4: Run** the test file again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): rules and invite codes`.

### Task 2: SQL and the stores

**Files:**
- Create: `apps/web/sql/invite.sql`, `apps/web/src/invite/inviteStore.ts`, `apps/web/src/invite/sqlInviteStore.ts`, `apps/web/test/support/memoryInviteStore.ts`
- Test: `apps/web/test/inviteSql.test.ts`, `apps/web/test/inviteStore.test.ts`

**Interfaces:**
- Consumes: Task 1's `InviteKind`.
- Produces (`inviteStore.ts`):
  ```ts
  export interface InviteState {
    code: string; shareClaimed: boolean;
    /** none: not invited, or same origin; open: may claim; claimed. */
    welcome: 'none' | 'open' | 'claimed';
    invited: number; reached: number; paidThisWeek: number;
    /** Friend rewards that can be claimed now: min(reached and unpaid, perWeek - paidThisWeek). */
    claimable: number;
  }
  export type InviteClaim = { ok: true; claimId: number; repeat: boolean } | { ok: false; refused: 'nothing' | 'limit' };
  export interface InviteSiteStore {
    /** The account's row is made with `newCode` when it has none; 'code_taken' when another account has that code. Keeps address and browser as the inviter's last seen. */
    state(q: { account: string; newCode: string; address: string; browser: string; week: string; perWeek: number }): Promise<InviteState | 'code_taken'>;
    /** Invited accounts not yet stamped as reached, same-origin ones left out, oldest first. */
    waiting(account: string, max: number): Promise<string[]>;
    /** The highest level of the account's living characters on server 01; null when it has none. */
    level(account: string): Promise<number | null>;
    reached(inviter: string, friend: string): Promise<void>;
    /** 1 linked, 2 linked as same origin, 0 ignored (unknown code, own code, or already has an inviter). */
    join(q: { newAccount: string; code: string; address: string; browser: string }): Promise<0 | 1 | 2>;
    claim(q: { account: string; kind: InviteKind; requestId: string; idPlayer: string | null; address: string; week: string; perWeek: number }): Promise<InviteClaim>;
    /** As VoteSiteStore.character (usp_WebCodeCharacter). */
    character(account: string, idPlayer: string): Promise<string | undefined>;
  }
  export interface PendingInvite { id: number; account: string; kind: InviteKind; idPlayer: string | null }
  export interface InviteTopRow { inviter: string; friends: number; sameOrigin: number; reached: number; paid: number }
  export interface InviteAdminStore {
    pending(max: number, afterId: number): Promise<PendingInvite[]>;
    pendingOne(claimId: number): Promise<PendingInvite | undefined>;
    markDelivered(claimId: number, idPlayer: string, characterName: string | null): Promise<boolean>;
    top(max: number): Promise<InviteTopRow[]>;
  }
  export interface InviteMailResult { result: 0 | 1 | 2; idPlayer: string | null; characterName: string | null }
  export interface InviteMailStore { send(claim: PendingInvite, title: string, text: string): Promise<InviteMailResult> }
  ```
- Produces (`sqlInviteStore.ts`): `sqlInviteSiteStore(settings)`, `sqlInviteAdminStore(settings, login)`, `sqlInviteMailStore(settings, login)`, each `& { close(): Promise<void> }`, built exactly as their Vote namesakes in `apps/web/src/vote/sqlVoteStore.ts`.
- Produces (`memoryInviteStore.ts`): `class MemoryInviteStore implements InviteSiteStore, InviteAdminStore, InviteMailStore`, with test helpers `addCharacter(account, idPlayer, name, level)`, `sentMails: Array<{ claimId: number; idPlayer: string; itemId: number; count: number; title: string }>`.

**SQL, decided here (`invite.sql`, modelled on `apps/web/sql/vote.sql`, rerunnable, typed parameters, UTC times):**

ACCOUNT_DBF tables:

| Table | Columns |
|---|---|
| `WEB_INVITE_CODE` | `account varchar(32)` PK, `code char(6)` UNIQUE, `lastIp varchar(45) NULL`, `lastBrowser varchar(64) NULL`, `createdAt datetime2(0)` |
| `WEB_INVITE_JOIN` | `newAccount varchar(32)` PK, `inviter varchar(32)` (indexed), `joinedAt datetime2(0)`, `sameOrigin bit`, `reachedAt datetime2(0) NULL` |
| `WEB_INVITE_CLAIM` | `id int IDENTITY` PK, `account varchar(32)`, `kind char(1)` (S, W, F), `week date NULL` (S and F), `friend varchar(32) NULL` (F), `requestId varchar(64)`, `idPlayer char(7) NULL`, `claimAddress varchar(45)`, `claimedAt datetime2(0)`, `deliveredAt datetime2(0) NULL`, `deliveredName varchar(32) NULL` |

Unique indexes that make a double reward impossible whatever the procedure does: `WEB_INVITE_CLAIM (account, week) WHERE kind = 'S'`; `(account) WHERE kind = 'W'`; `(friend) WHERE kind = 'F'`.

CHARACTER_01_DBF table: `WEB_INVITE_SENT` (`claimId int` PK, `idPlayer char(7)`, `characterName varchar(32) NULL`, `sentAt`), as `WEB_VOTE_SENT`.

Procedures and grants:

| Procedure | Database | Login | Does |
|---|---|---|---|
| `usp_WebInviteState @account, @newCode char(6), @ip, @browser, @week date, @perWeek int` | ACCOUNT | `flyffweb_site` | Under the account's row lock (`UPDLOCK, HOLDLOCK` on `WEB_INVITE_CODE`): makes the row, updates lastIp/lastBrowser, returns one row with `result` (1, or 0 for code taken) and the `InviteState` columns |
| `usp_WebInviteWaiting @account, @max int` | ACCOUNT | site | `newAccount` rows |
| `usp_WebInviteReached @inviter, @friend` | ACCOUNT | site | Stamps `reachedAt` once, only for that inviter's friend |
| `usp_WebInviteJoin @newAccount, @code char(6), @ip, @browser` | ACCOUNT | site | Returns `result` 0, 1 or 2. `sameOrigin = 1` when `@ip = lastIp`, or `@browser <> ''` and `@browser = lastBrowser` |
| `usp_WebInviteClaim @account, @kind char(1), @requestId, @idPlayer char(7) = NULL, @address, @week date, @perWeek int` | ACCOUNT | site | One transaction under the account's row lock. `result` 1 claimed, 3 the same `requestId` claimed within the hour, -1 nothing to claim, -2 weekly limit (F only). F claims the oldest reached, unpaid, not same-origin friend. W needs a join row with `sameOrigin = 0`. `@perWeek` above 5 is treated as 5 |
| `usp_AdminInvitePending`, `usp_AdminInvitePendingOne`, `usp_AdminInviteMarkDelivered` | ACCOUNT | `flyffweb_admin` | As the Vote three, with `kind` in the rows |
| `usp_AdminInviteTop @max int` | ACCOUNT | admin | `InviteTopRow` columns, most friends first |
| `usp_WebInviteLevel @account` | CHARACTER_01 | site | `MAX(m_nLevel) AS maxLevel` over `CHARACTER_TBL` where `account = @account AND serverindex = '01' AND (isblock IS NULL OR isblock <> 'D')` |
| `usp_AdminInviteMailSend @claimId, @account, @idPlayer char(7) = NULL, @title varchar(128), @text varchar(255), @item int, @count int` | CHARACTER_01 | admin | As `usp_AdminVoteMailSend` with one stack: same character choice and fallback, `MAIL_STR 'A1'`, server index `'51'`, `@byFlag = 2`, `WEB_INVITE_SENT` in the same transaction |

- [ ] **Step 1: Write the failing SQL text test** `apps/web/test/inviteSql.test.ts`, with the helpers of `quizSql.test.ts` (`read`, `body`, `grants`, `procedures`, a fake runner):
  - every procedure in the table exists and is granted to exactly the login in its row, and no table has a grant;
  - `body('usp_AdminInviteMailSend')` contains `@byFlag = 2` and `@serverindex = '51'`;
  - `body('usp_WebInviteJoin')` contains `@browser <> ''`;
  - the three filtered unique indexes exist;
  - against the fake runner, every procedure name, parameter name and SQL type `sqlInviteStore.ts` passes is declared in `invite.sql`, and every column it reads is selected there.
- [ ] **Step 2: Write the failing store test** `apps/web/test/inviteStore.test.ts`, on `MemoryInviteStore` (it is the model the route tests trust, so its rules are pinned here):
  - `state` makes a code once and returns the same code after; a second account with the same `newCode` gets `'code_taken'`;
  - `join` with an unknown code, with the account's own code, or for an account that already has an inviter returns 0;
  - `join` from the inviter's last address returns 2; from another address with the same non-empty browser returns 2; from another address with both browsers `''` returns 1;
  - claim `S` twice in one `week` is ok then `nothing`; a different `week` is ok again;
  - claim `W` for an account with no join, or with a same-origin join, is `nothing`; with a clean join it is ok once;
  - with 7 reached friends and `perWeek` 5: five `F` claims ok, the sixth `limit`; in the next `week` two more ok, then `nothing`;
  - the same `requestId` twice: the second is `{ ok: true, repeat: true }` with the first `claimId`.
- [ ] **Step 3: Run** both test files. Expected: FAIL, the files do not exist.
- [ ] **Step 4: Write** `invite.sql`, `inviteStore.ts`, `sqlInviteStore.ts` and `memoryInviteStore.ts`.
- [ ] **Step 5: Run** both test files and `npx tsc --noEmit -p apps/web`. Expected: PASS, no type errors.
- [ ] **Step 6: Commit** `feat(invite): invite.sql and its stores`.

### Task 3: The panel's routes

**Files:**
- Create: `apps/web/src/invite/siteInvite.ts`, `apps/web/src/invite/inviteCookie.ts`
- Modify: `apps/web/src/vip/siteVip.ts` (route `/api/invite/status` and `/api/invite/claim` on the session, beside the `/api/vote/` lines at 368-376; a new optional dep `invite?: InviteRoutes`), `apps/web/src/server.ts` (add `path.startsWith('/api/invite/')` to the list at line 182-184 of the route function)
- Test: `apps/web/test/inviteSite.test.ts`

**Interfaces:**
- Consumes: Tasks 1 and 2.
- Produces (`inviteCookie.ts`):
  ```ts
  export const INVITE_COOKIE = 'fw_inv';
  /** The cookie's id, or '' when the browser sent none (22 base64url characters, as fw_id). */
  export function inviteBrowserOf(cookieHeader: string | undefined): string;
  /** A Set-Cookie value with a new random id: Path=/api, Max-Age 400 days, HttpOnly, SameSite=Strict, Secure on https. */
  export function newInviteCookie(secure: boolean): string;
  ```
- Produces (`siteInvite.ts`):
  ```ts
  export const INVITE_STATUS_PER_HOUR = 400;
  export const INVITE_CLAIMS_PER_HOUR = 30;
  export const FRIENDS_CHECKED_PER_OPEN = 50;
  export const FRIEND_CHECK_EVERY_MS = 60_000;
  export type InviteRoutes = (req: IncomingMessage, res: ServerResponse, path: string, address: string, account: string) => Promise<boolean>;
  export interface InviteRouteDeps {
    store: InviteSiteStore; on(): boolean; secure: boolean;
    statusByAccount: HourlyLimit; claimsByAccount: HourlyLimit;
    deliver(claimId: number): Promise<void>; log: Logger;
    now(): number; newCode?: () => string;
  }
  export function inviteRoutes(deps: InviteRouteDeps): InviteRoutes;
  ```
- Wire format:
  - `POST /api/invite/status` `{}` gives `200 { on: true, code, shareClaimed, welcome, invited, reached, paidThisWeek, claimable, perWeek: 5, level: 100, hasCharacter }`, or `200 { on: false }` when off.
  - `POST /api/invite/claim` `{ kind: 'share' | 'welcome' | 'friend', character?: number, requestId }` gives `200 { ok: true, claimId, repeat }`. Refusals: `400 { error: 'invalid', field }`, `409 { error: 'nothing' | 'limit' | 'character' | 'no_character' }`, `429 { error: 'too_many' }`, `503 { error: 'off' }`.

**Behaviour the tests pin:**
- Status: `state` with `week = weekOf(now())`; on `'code_taken'` try a new code, three times at most, then `500`. Then, at most once per `FRIEND_CHECK_EVERY_MS` per account (kept in memory): `waiting(account, 50)`, and for each friend whose `level` is 100 or more, `reached`; read `state` again when any was stamped. `hasCharacter` is `level(account) !== null`.
- Status sets the `fw_inv` cookie (`res.setHeader('Set-Cookie', ...)` before `send`) when the request has none; the id it just made is the `browser` passed to `state`.
- Claim: `character` given (the game) is checked as `siteVote.ts` does and refused `409 character` when not the account's. `character` absent (the site): `idPlayer` is `null`, and `409 no_character` when `level(account)` is `null`. The answer is sent first, then `deps.deliver(claimId)` for a claim that is not a repeat, as `siteVote.ts` does.
- One log line per claim: `invite <address> <account> <what>`.

- [ ] **Step 1: Write the failing tests** in `apps/web/test/inviteSite.test.ts`, on the real web server with `MemoryVipStore` and `MemoryInviteStore`, set up as `apps/web/test/voteSite.test.ts` sets up its server and session:
  - status for a new account: `on: true`, `code` matches `CODE_PATTERN`, `shareClaimed: false`, `welcome: 'none'`, `hasCharacter: false`, and a `Set-Cookie` that starts `fw_inv=` with `Path=/api`; a second status sending that cookie sets none and returns the same code;
  - a friend with a level 99 character is not counted in `reached`; at level 100 it is, after the clock moves 60 s; a friend with no character never is;
  - claim `share` with `character` of the account: `200`, and `deliver` was called with the claim id; again the same week with a new `requestId`: `409 nothing`; with the clock moved to the next Monday 00:01: `200`;
  - the same `requestId` sent twice, and two different presses sent with `Promise.all`: one new claim in the store;
  - claim with no `character` and no character on the account: `409 no_character`; with a character: `200` and the store's claim has `idPlayer: null`;
  - claim `friend` six times with seven reached friends: five `200`, then `409 limit`;
  - `on()` false: status `200 {on:false}` and the store was not called; claim `503 {error:'off'}`;
  - no session: the status and claim answers are whatever `/api/vote/status` gives without a session (same refusal, asserted equal).
- [ ] **Step 2: Run** `npx vitest run apps/web/test/inviteSite.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** `inviteCookie.ts` and `siteInvite.ts`, and the two route lines.
- [ ] **Step 4: Run** the test file and `npx vitest run apps/web/test/voteSite.test.ts apps/web/test/server.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): the Invite Friends routes`.

### Task 4: `ref` at sign-up

**Files:**
- Modify: `apps/web/src/signUpHandler.ts`, `apps/web/src/server.ts`
- Test: `apps/web/test/signUpHandler.test.ts` (add cases)

**Interfaces:**
- Consumes: `readCode` (Task 1), `inviteBrowserOf`, `newInviteCookie` (Task 3).
- Produces:
  ```ts
  // SignUpRequest gains:
  /** The browser's `fw_inv` cookie, '' when it sent none. */
  inviteBrowser: string;
  // SignUpDeps gains:
  /** Links a new account to its inviter; absent or throwing never changes the sign-up's answer. */
  invite?: (join: { newAccount: string; code: string; address: string; browser: string }) => Promise<void>;
  ```
- `ref` is read as one more optional field of the form. Unlike the other fields, a `ref` that is not a string is treated as absent (the form is still valid).
- `server.ts`: `/api/sign-up/ticket` also sets `fw_inv` when the browser has none (two `Set-Cookie` values: pass an array); `/api/sign-up` passes `inviteBrowser`.

- [ ] **Step 1: Write the failing tests** (new cases in `signUpHandler.test.ts`, with its existing helpers):
  - a made account with `ref: ' k7m2qx '` calls `invite` once with `{ newAccount, code: 'K7M2QX', address, browser: <inviteBrowser> }` and answers `201 {ok:true}`;
  - `ref` of `''`, `'K7M2Q0'`, `'x'.repeat(500)` (body still under 1 KB), `7`, or absent: `invite` is not called, the answer is `201 {ok:true}`;
  - `invite` rejects: still `201 {ok:true}`, one warn line that holds no password, email or ticket;
  - the name is taken (`409`), the trap field is filled (`201` as a bot), or the ticket is bad: `invite` is not called;
  - `deps.invite` absent: `201 {ok:true}`.
- [ ] **Step 2: Run** `npx vitest run apps/web/test/signUpHandler.test.ts`. Expected: the new cases FAIL.
- [ ] **Step 3: Implement.** `invite` is awaited inside a try/catch after `deps.signUps.keep(...)`, before the `201`.
- [ ] **Step 4: Run** `npx vitest run apps/web/test/signUpHandler.test.ts apps/web/test/server.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): the sign-up form takes an invite code`.

### Task 5: Mail delivery, the on switch and wiring

**Files:**
- Create: `apps/web/src/invite/inviteDelivery.ts`, `apps/web/src/invite/inviteSetting.ts`
- Modify: `apps/web/src/vip/startVip.ts` (an `InviteSetup` parameter beside `VoteSetup`; builds the stores, the routes, the job; closes them), `apps/web/src/main.ts` (makes the `InviteSetting`, passes the setup, passes `invite` into the web server's deps)
- Test: `apps/web/test/inviteDelivery.test.ts`

**Interfaces:**
- Consumes: Tasks 1 to 4.
- Produces (`inviteDelivery.ts`), each as its Vote namesake in `apps/web/src/vote/voteDelivery.ts`:
  ```ts
  export const inviteMailTitle = (claimId: number): string => `Invite reward #${claimId}`;
  export const INVITE_MAIL_TEXT: Record<InviteKind, string>; // below
  export interface InviteDeliveryStores { admin: InviteAdminStore; mail: InviteMailStore }
  export function deliverInviteClaims(stores, log): Promise<{ sent: number; waiting: number }>;
  export function deliverInviteClaim(stores, log, claimId: number): Promise<void>;
  export class InviteMailJob { run(); start(firstMs?, everyMs?); stop(); } // first run after 60 s, then every 5 min
  ```
  Mail texts (all under 255 characters):
  - S: `Thank you for sharing OldSkool! Bound to your character. Collect within 15 days.`
  - W: `Welcome to OldSkool! A gift from the friend who invited you. Bound to your character. Collect within 15 days.`
  - F: `A friend you invited reached level 100! Bound to your character. Collect within 15 days.`
- Produces (`inviteSetting.ts`): `export function parseInviteEnv(text: string): boolean` (true only for a line `INVITE_FRIENDS=on`, any letter case of `on`) and `export class InviteSetting { constructor(path: string | undefined, log: Logger, now?: () => number); current(): boolean }`, reading the file at most every 5 s and logging `invite: on` / `invite: off (...)` only when the line changes, as `VoteSetting` does.
- Produces (`startVip.ts`): `export interface InviteSetup { on(): boolean; site?(): Closable<InviteSiteStore>; admin?(login): Closable<InviteAdminStore>; mail?(login): Closable<InviteMailStore> }`, and on `StartedVip`: `inviteJoin?: SignUpDeps['invite']` (calls `store.join` only while `on()`; logs `invite <address> <newAccount> joined|same_origin|ignored`).

- [ ] **Step 1: Write the failing tests** in `apps/web/test/inviteDelivery.test.ts`, on `MemoryInviteStore`:
  - a claimed `S`, `W` and `F` each become one mail: items `20992`, `20992`, `20993`, count 1, title `Invite reward #<id>`, and the claim is marked delivered;
  - a claim with `idPlayer: null` goes to the account's character in the memory store; an account with no character: `waiting: 1`, no mail, and it is sent on a later run once a character exists;
  - running the job twice sends each claim once;
  - a mail store that throws: one warn line, nothing thrown, the claim is still pending;
  - `parseInviteEnv('INVITE_FRIENDS=on')` and `'A=1\nINVITE_FRIENDS=ON\n'` are true; `''`, `'INVITE_FRIENDS=off'`, `'#INVITE_FRIENDS=on'`, `'INVITE_FRIENDS=1'` are false.
- [ ] **Step 2: Run** `npx vitest run apps/web/test/inviteDelivery.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the two files and the wiring. In `startVip.ts` the invite parts are made only with the admin section, as the vote parts are (its login writes the mails).
- [ ] **Step 4: Run** `npx vitest run apps/web/test/inviteDelivery.test.ts apps/web/test/inviteSite.test.ts apps/web/test/voteSite.test.ts apps/web/test/startAdmin.test.ts` and `npx tsc --noEmit -p apps/web`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): reward mails, INVITE_FRIENDS switch, wiring`.

### Task 6: The link in the browser

**Files:**
- Create: `apps/client/src/site/inviteRef.ts`, `apps/client/src/invite/inviteShare.ts`
- Modify: `apps/client/src/site/chrome.ts` (`topBar` calls `rememberRef` once), `apps/client/src/site/signUpApi.ts` (`SignUpRequestBody` gains `ref?: string`), `apps/client/src/site/signUp.ts` (sends `storedRef(...)` when not empty)
- Test: `apps/client/test/inviteRef.test.ts`, `apps/client/test/inviteShare.test.ts`

**Interfaces:**
- Produces (`inviteRef.ts`):
  ```ts
  export const REF_KEY = 'flyffweb.inviteRef';
  export const REF_DAYS = 30;
  /** Keeps `?ref=` of a URL's search text when it looks like a code (6 letters or digits, any case); the newest wins. */
  export function rememberRef(search: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null, now: number): void;
  /** The kept code in upper case, or '' when there is none or it is over 30 days old. */
  export function storedRef(storage: Pick<Storage, 'getItem'> | null, now: number): string;
  ```
  Stored as JSON `{ code, at }`. A storage that throws, or `null`, is the same as none.
- Produces (`inviteShare.ts`):
  ```ts
  export type ShareNetwork = 'facebook' | 'x' | 'threads' | 'tiktok';
  export const SHARE_NETWORKS: ReadonlyArray<{ id: ShareNetwork; name: string }>; // Facebook, X, Threads, TikTok, in this order
  export const SHARE_CAPTION = 'Come play OldSkool Flyff with me, free in your browser!';
  export function inviteLink(origin: string, code: string): string;       // `${origin}/?ref=${code}`
  /** The network's own share page for the link; null for TikTok, which has none. */
  export function shareUrl(network: ShareNetwork, link: string): string | null;
  /** What the TikTok button and the Copy button put on the clipboard. */
  export function copyText(link: string, withCaption: boolean): string;
  ```
  Share pages: Facebook `https://www.facebook.com/sharer/sharer.php?u=<link>`; X `https://x.com/intent/post?text=<caption>&url=<link>`; Threads `https://www.threads.net/intent/post?text=<caption + ' ' + link>`. Every value goes through `encodeURIComponent`.

- [ ] **Step 1: Write the failing tests:**
  - `inviteRef.test.ts`: `rememberRef('?ref=k7m2qx', s, t)` then `storedRef(s, t)` is `'K7M2QX'`; `?x=1&ref=K7M2QX` works; `?ref=bad`, `?ref=K7M2QX7`, `''` keep nothing; a second code replaces the first; 31 days later `storedRef` is `''`, 29 days later it is the code; `null` storage and a storage whose methods throw give `''` and do not throw.
  - `inviteShare.test.ts`: `inviteLink('https://osflyff.online', 'K7M2QX')` is `'https://osflyff.online/?ref=K7M2QX'`; `shareUrl('facebook', link)` is `'https://www.facebook.com/sharer/sharer.php?u=https%3A%2F%2Fosflyff.online%2F%3Fref%3DK7M2QX'`; `shareUrl('x', link)` starts `https://x.com/intent/post?text=` and ends `&url=https%3A%2F%2Fosflyff.online%2F%3Fref%3DK7M2QX`; `shareUrl('threads', link)` starts `https://www.threads.net/intent/post?text=` and holds the encoded link; `shareUrl('tiktok', link)` is `null`; `copyText(link, true)` is `SHARE_CAPTION + ' ' + link`, `copyText(link, false)` is `link`.
  - in `apps/client/test/signUpApi.test.ts`: `send({ ..., ref: 'K7M2QX' })` posts a body whose JSON has `ref: 'K7M2QX'`; without `ref` the body has no `ref` key.
- [ ] **Step 2: Run** `npx vitest run apps/client/test/inviteRef.test.ts apps/client/test/inviteShare.test.ts apps/client/test/signUpApi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** the three files again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): the invite link is kept and sent with the sign-up form`.

### Task 7: The panel's API calls and flow

**Files:**
- Create: `apps/client/src/invite/inviteFlow.ts`
- Modify: `apps/client/src/site/vipApi.ts`
- Test: `apps/client/test/inviteFlow.test.ts`, `apps/client/test/vipApi.test.ts` (add cases)

**Interfaces:**
- Consumes: Task 3's wire format; Task 6's `inviteShare.ts`.
- Produces (`vipApi.ts`):
  ```ts
  export interface InviteStatusView {
    on: boolean; code: string; shareClaimed: boolean; welcome: 'none' | 'open' | 'claimed';
    invited: number; reached: number; paidThisWeek: number; claimable: number;
    perWeek: number; level: number; hasCharacter: boolean;
  }
  export type InviteClaimKind = 'share' | 'welcome' | 'friend';
  export interface InviteClaimView { claimId: number; repeat: boolean }
  // VipError gains 'nothing' | 'limit' | 'no_character'
  // on the API class, sent as the vote calls are (session token header):
  inviteStatus(): Promise<Answer<InviteStatusView>>;
  inviteClaim(kind: InviteClaimKind, character: number | null, requestId: string): Promise<Answer<InviteClaimView>>;
  ```
  `{ on: false }` is returned as a view with `on: false` and the other fields zero or empty.
- Produces (`inviteFlow.ts`), used by both the game window and the site panel:
  ```ts
  export interface InviteApiLike { inviteStatus(): Promise<Answer<InviteStatusView>>; inviteClaim(kind: InviteClaimKind, character: number | null, requestId: string): Promise<Answer<InviteClaimView>> }
  export interface InviteFlowHost {
    api: InviteApiLike;
    /** The playing character's id in the game; null on the site. */
    playerId(): number | null;
    origin(): string;
    newRequestId(): string;
    /** Opens a share page in a new tab; false when the browser blocked it. */
    openPage(url: string): boolean;
    /** Puts text on the clipboard; false when the browser refused. */
    copy(text: string): Promise<boolean>;
    /** The game only: the claim whose mail the game moves into the bag. */
    expectMails?(claimId: number): void;
  }
  export type InviteStep = 'loading' | 'off' | 'unreachable' | 'shown' | 'busy';
  export interface InviteView { step: InviteStep; status: InviteStatusView | null; link: string; /** One line under the buttons; '' for none. */ note: string }
  export const INVITE_TEXTS: { ... }; // every line the panel can show, below
  export class InviteFlow {
    constructor(host: InviteFlowHost, onChange: (view: InviteView) => void);
    view(): InviteView;
    load(): Promise<void>;
    /** Opens or copies, then claims the weekly share reward when it is still open. */
    share(network: ShareNetwork): Promise<void>;
    copyLink(): Promise<void>;
    claim(kind: 'welcome' | 'friend'): Promise<void>;
  }
  ```
- `INVITE_TEXTS` (exact copy):
  - `shareOpen`: `Weekly share reward: APT Capsule (1h)`
  - `shareDone`: `Claimed - resets Monday`
  - `sharePaid`: `Thanks for sharing! Your APT Capsule (1h) is on its way by mail.`
  - `copied`: `Copied. Paste it in your post.`
  - `tiktokCopied`: `Link and caption copied. Paste them in your TikTok post.`
  - `blocked`: `Your browser blocked the new tab. Allow pop-ups and try again.`
  - `noCharacter`: `Make a character first. Your reward will wait.`
  - `limit`: `You reached this week's 5 friend rewards. The rest wait for Monday.`
  - `nothing`: `Nothing to claim right now.`
  - `claimed`: `Your reward is on its way by mail.`
  - `siteWhere`: `It goes to your online or most played character.`
  - `unreachable`: `Can't reach the server. Try again in a moment.`
  - `session`: `Your session ended. Log out of the game and back in, then open this again.`
- No session: the game opens the site session at login, but it can be gone. An answer that `VoteFlow` (`apps/client/src/world/vote/voteFlow.ts`) treats as "needs the password" puts this flow in step `'session'` (add it to `InviteStep`) with the `session` text. This flow never asks for a password. On the site the panel is only made for a logged-in account, and the same step shows the same text without the words "of the game".

- [ ] **Step 1: Write the failing tests** in `apps/client/test/inviteFlow.test.ts`, with a fake `InviteApiLike`:
  - `load` with `on: true`: step `shown`, `link` is `inviteLink(origin, code)`; with `on: false`: step `off`; a failed answer: step `unreachable`;
  - `share('facebook')` with the reward open: `openPage` got `shareUrl('facebook', link)`, then `inviteClaim('share', playerId, requestId)` once, `expectMails` got the claim id, `note` is `sharePaid`, and the status now has `shareClaimed: true`;
  - `share('x')` with the reward already claimed: `openPage` called, `inviteClaim` not called;
  - `share('tiktok')`: `copy` got `copyText(link, true)`, `note` is `tiktokCopied`, and the share reward is claimed as above;
  - `openPage` returning false: `note` is `blocked` and no claim is made;
  - `claim('friend')` refused `limit` / `nothing` / `no_character`: the matching text; on ok, `claimable` and `paidThisWeek` are read again with `inviteStatus`;
  - on the site (`playerId()` null) a paid claim's `note` ends with `siteWhere`;
  - a second `share` while one is `busy` does nothing;
  - `load` answered as a missing session: step `session`, and no claim call is made by `share` or `claim`.
- [ ] **Step 2: Run** `npx vitest run apps/client/test/inviteFlow.test.ts apps/client/test/vipApi.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** both files again. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): the Invite Friends flow`.

### Task 8: The game window

**Files:**
- Create: `apps/client/src/world/invite/inviteWindow.ts`, `apps/client/src/world/invite/inviteIcons.ts` (the four share icons and the window icon, drawn in code as `apps/client/src/world/vipDrops/vipDropsIcon.ts` draws its icon)
- Modify, at every place the VIP Drops window is registered (search `VIP_DROPS` and `vipDrops`): `apps/client/src/world/hud/applets.ts` (`AppId.INVITE`, `applet('APP_INVITE', OWN_ICON_FILES.invite, 'Invite Friends')`), `apps/client/src/world/hud/ownIcons.ts`, `apps/client/src/world/hud/taskBar.ts` (`TaskBarWindow` gains `'invite'`; Events folder gets `{ id: AppId.INVITE, text: 'Invite Friends' }` after VIP Drops), `apps/client/src/world/hud/mobileTools.ts` (`EXTRA_SHORTCUTS` gets `{ label: 'Invite Friends', applet: AppId.INVITE, window: 'invite' }` after VIP Drops), `apps/client/src/world/codes/codeMailTaker.ts`, `apps/client/src/world/WorldScreen.ts`
- Test: `apps/client/test/inviteWindow.test.ts`, `apps/client/test/codeMailTaker.test.ts` (add a case)

**Interfaces:**
- Consumes: `InviteFlow`, `InviteFlowHost`, `INVITE_TEXTS` (Task 7); `SHARE_NETWORKS` (Task 6).
- Produces (`codeMailTaker.ts`):
  ```ts
  export const expectedInviteClaims = new Set<number>();
  export const INVITE_MAILS: MailKind; // title /^Invite reward #(\d+)$/
  // waitingText: 'Your bag is full: your invite reward waits in your mailbox (Post). Make room and it comes in.'
  // arrivedText: 'Your invite reward is in your bag.'
  ```
- Produces (`inviteWindow.ts`): `export class InviteWindow { constructor(host: InviteFlowHost, art: UiArt, doc?: Document); readonly element: HTMLElement; open(); toggle(); close(); dispose() }`, built on `ResWindow` as `VoteWindow` is. `open()` calls `flow.load()`.
- Layout, top to bottom: the link in a read-only edit box with a Copy button; four icon buttons in one row, each with its name small and bold below (`data-share="facebook|x|threads|tiktok"`); the weekly share line; the welcome line with a Claim button, shown only when `welcome === 'open'`; `Friends invited: N` and `Reached level 100: N`; `Rewards this week: N of 5` with a `Claim` button, disabled when `claimable` is 0; the note line.
- `WorldScreen.ts`: an `inviteMailTaker` (`new CodeMailTaker({...}, INVITE_MAILS)`, resumed, and fed the mailbox packets beside `voteMailTaker.handle` at line 1770) and the window with `playerId: () => this.entry.character.playerId`, `origin: () => view.location.origin`, `openPage: (url) => view.open(url, '_blank', 'noopener') !== null`, `copy` through `navigator.clipboard.writeText` (false when it throws), `expectMails` into the taker; the window's element in the list at line 4139.

- [ ] **Step 1: Write the failing tests:**
  - `inviteWindow.test.ts` (jsdom, set up as `apps/client/test/voteWindow.test.ts`): after `open()` with a status of `welcome: 'open'`, `invited: 4`, `reached: 2`, `paidThisWeek: 2`, `claimable: 1`: the link box holds the link; there are four `[data-share]` buttons whose names read Facebook, X, Threads, TikTok; the text has `Friends invited: 4`, `Reached level 100: 2`, `Rewards this week: 2 of 5`; the welcome Claim button exists; with `welcome: 'none'` it does not; with `claimable: 0` the friend Claim button is disabled; clicking `[data-share="facebook"]` calls the host's `openPage`; step `off` shows only `Invite Friends is closed for now.`
  - `codeMailTaker.test.ts`: a taker made with `INVITE_MAILS` takes a mail titled `Invite reward #12` from sender 0 when 12 is expected, and leaves `Vote reward #12` alone.
- [ ] **Step 2: Run** `npx vitest run apps/client/test/inviteWindow.test.ts apps/client/test/codeMailTaker.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the window, the icons, the mail kind and every registration.
- [ ] **Step 4: Run** `npx vitest run apps/client/test/inviteWindow.test.ts apps/client/test/codeMailTaker.test.ts apps/client/test/voteWindow.test.ts` and `npx tsc --noEmit -p apps/client`. Expected: PASS.
- [ ] **Step 5: Look at it.** `npm run dev:client`, open the page at 1280x720 and at 812x375 (landscape phone) in Chromium, open Start > Events > Invite Friends, and check that nothing overlaps or is cut off. Without a server the window shows the `unreachable` line; that is enough for the layout.
- [ ] **Step 6: Commit** `feat(invite): the Invite Friends window in the game`.

### Task 9: The panel on the Free & VIP page

**Files:**
- Create: `apps/client/src/site/invitePanel.ts`
- Modify: `apps/client/src/site/vip.ts` (`renderMe` adds the panel for a logged-in account), `apps/client/src/site/site.css`
- Test: `apps/client/test/invitePanel.test.ts`

**Interfaces:**
- Consumes: `InviteFlow` (Task 7), the icons of `apps/client/src/world/invite/inviteIcons.ts` (Task 8).
- Produces: `export function invitePanel(host: InviteFlowHost): HTMLElement` — a `<section class="invite-panel">` with the same rows and the same `data-share` buttons as the game window, in the site's own look (`el` from `./page`). It loads when it is made. Step `off` renders nothing (an empty, hidden section).
- In `vip.ts` the host is: `playerId: () => null`, `origin: () => location.origin`, `openPage` and `copy` as in Task 8, no `expectMails`.

- [ ] **Step 1: Write the failing tests** in `apps/client/test/invitePanel.test.ts` (jsdom): with a status as in Task 8's test, the section shows the link, four `[data-share]` buttons and the three count lines; a paid welcome claim shows a note that ends with `It goes to your online or most played character.`; a claim refused `no_character` shows `Make a character first. Your reward will wait.`; `on: false` leaves the section hidden and empty.
- [ ] **Step 2: Run** `npx vitest run apps/client/test/invitePanel.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** `npx vitest run apps/client/test/invitePanel.test.ts apps/client/test/vipApi.test.ts` and `npx tsc --noEmit -p apps/client`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): the Invite Friends panel on the Free & VIP page`.

### Task 10: Top inviters in the admin panel

**Files:**
- Modify: `apps/web/src/admin/adminStore.ts`, `apps/web/src/admin/sqlAdminStore.ts`, `apps/web/src/admin/adminServer.ts`, `apps/web/admin/panel.js`, `apps/web/admin/index.html`, `apps/web/test/support/memoryAdminStore.ts`
- Test: `apps/web/test/adminInvites.test.ts`

**Interfaces:**
- Consumes: `InviteTopRow`, `usp_AdminInviteTop` (Task 2).
- Produces: `GET /api/admin/invites` gives `200 { rows: InviteTopRow[] }` (the top 50), behind the panel's session exactly as the Codes list route is (`apps/web/test/adminCodes.test.ts` shows the pattern). The store method is `inviteTop(max: number): Promise<InviteTopRow[]>`.
- The panel gets an `Invites` tab: a read-only table with columns `Inviter`, `Friends`, `Same origin`, `Reached 100`, `Rewards paid`, and one line above it: `Same origin means the friend signed up from the inviter's own connection or browser. Those never pay.`

- [ ] **Step 1: Write the failing test** `apps/web/test/adminInvites.test.ts`: signed in, the route returns the memory store's rows in order; signed out, it answers as the Codes list does when signed out; a `POST` to it is refused.
- [ ] **Step 2: Run** `npx vitest run apps/web/test/adminInvites.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement** the store method, the route and the tab. Keep the change to `panel.js` and `index.html` in one block each, so it can be moved onto the unmerged `admin-ux` branch.
- [ ] **Step 4: Run** `npx vitest run apps/web/test/adminInvites.test.ts apps/web/test/adminCodes.test.ts apps/web/test/inviteSql.test.ts`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(invite): top inviters in the admin panel`.

### Task 11: The owner's deploy step (outer repo)

**Files:**
- Create: `../deploy/BB_InviteFriends.ps1`, `../docs/2026-12-25-invite-friends.md`

**Interfaces:**
- Consumes: `apps/web/sql/invite.sql` (Task 2).
- `BB_InviteFriends.ps1` is a copy of `../deploy/BB_GtopVote.ps1` that runs `invite.sql` instead of `vote.sql`: Windows PowerShell 5.1, the same switches (`-WhatIf` lists what it would run and changes nothing), and no parameter named like a variable of `../deploy/Common.ps1`.
- The owner note says, in short plain steps: (1) run `BB_InviteFriends.ps1 -WhatIf`, then without it, in the VM and later on the VPS; (2) add `INVITE_FRIENDS=on` to the web service's `.env`; no restart is needed, the log shows `invite: on` within 5 seconds; (3) how to turn it off again (remove the line); (4) what to try in the VM: open Start > Events > Invite Friends, press Facebook, see the capsule arrive bound; sign up a second account through the link from another browser profile and claim the welcome gift; raise that account's character to 100 and claim the friend reward. It also says the SQL has never run on a live server.

- [ ] **Step 1: Write** the script and the note.
- [ ] **Step 2: Check the script parses:** `powershell -NoProfile -Command "$null = [scriptblock]::Create((Get-Content -Raw '../deploy/BB_InviteFriends.ps1')); 'ok'"`. Expected: `ok`.
- [ ] **Step 3: Commit** in the outer repo: `feat(invite): deploy script and owner note for Invite Friends`.

### Task 12: Whole-feature check

- [ ] **Step 1: Run** every test file this plan added or changed, in one command, plus `npx tsc --noEmit -p apps/web` and `npx tsc --noEmit -p apps/client`. Expected: all PASS, no type errors.
- [ ] **Step 2: Run** `npm run build:client` and `npm run check:public-build`. Expected: both succeed.
- [ ] **Step 3: Report** to the owner what was not run: `invite.sql`, the mail path and the capsule arriving in a bag need the VM (the owner note of Task 11 lists the steps).
