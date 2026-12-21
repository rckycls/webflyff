// GTOP100 daily vote (2026-11-26, docs/2026-11-26-gtop-vote.md): what the vote asks of the database (apps/web/sql/vote.sql).
// The site reads the state, records GTOP100's pingbacks and claims as `flyffweb_site`; the claims' mails are written as
// `flyffweb_admin` (sqlVoteStore.ts). The tests use test/support/memoryVoteStore.ts. Every time is ISO text in UTC (Z),
// and every wait is counted by the database on the server's clock.

import { randomInt } from 'node:crypto';

/** One reward per verified vote, at most once in this many hours, counted from the last claim (never a calendar day). */
export const VOTE_COOLDOWN_HOURS = 24;
/** A vote GTOP100 has not confirmed this long after Vote Now shows as delayed (the window stops checking by itself). */
export const VOTE_PENDING_SECONDS = 15 * 60;

/**
 * The reward (owner 2026-11-26): one each of Upcut Stone (II_CHR_SYS_SCR_UPCUTSTONE), Activition
 * (II_CHR_SYS_SCR_ACTIVITION), Refresher Hold (II_CHR_REF_REF_HOLD) and Vital Drink X (II_CHR_POT_DRI_VITALX)
 * (Resource/defineItem.h; propItem.txt: IK1_CHARGED, packMax 99, dwCost 0). Mailed bound to the character.
 * 2026-11-27 (owner): and one each of the CUSTOM 2-hour scrolls, Scroll of Amplification ES (2h) (II_SYS_SYS_SCR_AMPES_2H,
 * x1.5 EXP) and Scroll of Acquisition Low (2h) (II_SYS_SYS_SCR_GET01_2H, one more drop roll), the outer repo's Resource
 * and patch 2026-11-27-vote-scrolls. At most seven stacks: usp_AdminVoteMailSend (vote.sql) takes seven.
 * 2026-12-22 (owner): and one Auto Play Time Capsule (1 hour) (II_SYS_SYS_SCR_AUTOPLAY_1H, patch
 * 2026-12-21-autoplay-capsules).
 */
export const VOTE_REWARD: ReadonlyArray<{ itemId: number; count: number }> = [
  { itemId: 10270, count: 1 },
  { itemId: 10218, count: 1 },
  { itemId: 10207, count: 1 },
  { itemId: 10208, count: 1 },
  { itemId: 20281, count: 1 },
  { itemId: 20282, count: 1 },
  { itemId: 20992, count: 1 },
];

/** GTOP100 takes A-Z and 0-9 in pingUsername (gtop100.com/test/pingback); 16 of them, never the account's name. */
export const TOKEN_LENGTH = 16;
const TOKEN_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const TOKEN_PATTERN = /^[A-Z0-9]{16}$/;

/** A new random token (crypto.randomInt): 36^16, about 8e24, so nobody guesses another player's. */
export function newToken(): string {
  let token = '';
  for (let i = 0; i < TOKEN_LENGTH; i++) token += TOKEN_ALPHABET[randomInt(TOKEN_ALPHABET.length)];
  return token;
}

/** The account's vote state, as usp_WebVoteState gives it. */
export interface VoteRow {
  nowAt: string;
  lastClaimAt: string | null;
  /** The next reward's time (the last claim + 24 h), or null when there was no claim. */
  nextAt: string | null;
  /** Seconds until nextAt (0 once it passed). */
  waitSec: number;
  /** The account's unclaimed vote (none while the last reward is under 24 h old). */
  vote: {
    id: number;
    token: string;
    openedAt: string | null;
    openedAgoSec: number | null;
    verifiedAt: string | null;
    failedAt: string | null;
    failReason: string | null;
  } | null;
}

/** 1 verified now, 2 verified before (nothing more), 3 GTOP100's refusal kept, 0 no such token. */
export type PingbackResult = 0 | 1 | 2 | 3;

export type VoteClaim =
  | { ok: true; claimId: number; repeat: boolean; nextAt: string; waitSec: number }
  | { ok: false; refused: 'not_verified' | 'cooldown'; nextAt: string | null; waitSec: number };

export interface VoteSiteStore {
  /** `newToken`: made into the open vote when there is none and the cooldown is over. `opened`: Vote Now was pressed. */
  state(account: string, newToken: string | null, opened: boolean): Promise<VoteRow>;
  pingback(token: string, counted: boolean, reason: string | null, ip: string | null, pingbackId: number | null): Promise<PingbackResult>;
  claim(request: { account: string; requestId: string; idPlayer: string; characterName: string; address: string }): Promise<VoteClaim>;
  /** The character's name when `idPlayer` (7 digits) is the account's, on server 01, not deleted. */
  character(account: string, idPlayer: string): Promise<string | undefined>;
}

/** A claim whose mails are not written yet. */
export interface PendingClaim { id: number; account: string; idPlayer: string }

export interface VoteAdminStore {
  pending(max: number, afterId: number): Promise<PendingClaim[]>;
  pendingOne(claimId: number): Promise<PendingClaim | undefined>;
  /** False when it was marked already. */
  markDelivered(claimId: number, idPlayer: string, characterName: string | null): Promise<boolean>;
}

/** usp_AdminVoteMailSend: 1 sent, 2 sent before, 0 the account has no character. */
export interface VoteMailResult { result: 0 | 1 | 2; idPlayer: string | null; characterName: string | null }
export interface VoteMailStore { send(claim: PendingClaim, title: string, text: string): Promise<VoteMailResult> }
