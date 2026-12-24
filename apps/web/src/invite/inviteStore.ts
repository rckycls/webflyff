// Invite Friends (2026-12-25): what the feature asks of the database (apps/web/sql/invite.sql). The site reads the state,
// links new accounts and claims as `flyffweb_site`; the claims' mails are written as `flyffweb_admin` (sqlInviteStore.ts).
// The tests use test/support/memoryInviteStore.ts. A week is its Monday as 'YYYY-MM-DD' (inviteRules.ts weekOf).

import type { InviteKind } from './inviteRules';

/** The panel's state, as usp_WebInviteState gives it. Same-origin friends are in none of the counts. */
export interface InviteState {
  code: string;
  shareClaimed: boolean;
  /** none: not invited, or invited from the inviter's own address or browser; open: may claim; claimed. */
  welcome: 'none' | 'open' | 'claimed';
  invited: number;
  reached: number;
  paidThisWeek: number;
  /** Friend rewards that can be claimed now: min(reached and unpaid, perWeek - paidThisWeek). */
  claimable: number;
}

export type InviteClaim = { ok: true; claimId: number; repeat: boolean } | { ok: false; refused: 'nothing' | 'limit' };

export interface InviteSiteStore {
  /**
   * The account's row is made with `newCode` when it has none; 'code_taken' when another account has that code. Keeps
   * the address and the browser id as the inviter's last seen (an empty browser id keeps the last one).
   */
  state(q: { account: string; newCode: string; address: string; browser: string; week: string; perWeek: number }): Promise<InviteState | 'code_taken'>;
  /** Invited accounts not yet stamped as reached, same-origin ones left out, oldest first: `max` of them after the first `skip`. */
  waiting(account: string, max: number, skip?: number): Promise<string[]>;
  /** The highest level of the account's living characters on server 01 (a Master or Hero: 120 at least); null when it has none. */
  level(account: string): Promise<number | null>;
  reached(inviter: string, friend: string): Promise<void>;
  /** 1 linked, 2 linked as same origin, 0 ignored (unknown code, own code, or already has an inviter). */
  join(q: { newAccount: string; code: string; address: string; browser: string }): Promise<0 | 1 | 2>;
  claim(q: { account: string; kind: InviteKind; requestId: string; idPlayer: string | null; address: string; week: string; perWeek: number }): Promise<InviteClaim>;
  /** The character's name when `idPlayer` (7 digits) is the account's, on server 01, not deleted (usp_WebCodeCharacter). */
  character(account: string, idPlayer: string): Promise<string | undefined>;
}

/** A claim whose mail is not written yet. `idPlayer` null: made on the site, the mail procedure chooses the character. */
export interface PendingInvite { id: number; account: string; kind: InviteKind; idPlayer: string | null }

/** One line of the panel's Invites list. */
export interface InviteTopRow { inviter: string; friends: number; sameOrigin: number; reached: number; paid: number }

export interface InviteAdminStore {
  pending(max: number, afterId: number): Promise<PendingInvite[]>;
  pendingOne(claimId: number): Promise<PendingInvite | undefined>;
  /** False when it was marked already. */
  markDelivered(claimId: number, idPlayer: string, characterName: string | null): Promise<boolean>;
  top(max: number): Promise<InviteTopRow[]>;
}

/** usp_AdminInviteMailSend: 1 sent, 2 sent before, 0 the account has no character. */
export interface InviteMailResult { result: 0 | 1 | 2; idPlayer: string | null; characterName: string | null }
export interface InviteMailStore { send(claim: PendingInvite, title: string, text: string): Promise<InviteMailResult> }
