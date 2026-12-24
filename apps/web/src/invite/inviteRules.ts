// Invite Friends (2026-12-25, docs/superpowers/specs/2026-12-25-invite-friends-design.md): the rules in one place. Every
// account has an invite link (`/?ref=<code>`); one click a week on a share button pays a bound 1-hour APT Capsule, a
// friend who signs up through the link gets one too, and the inviter gets a bound 2-hour capsule once the friend's
// account has a character of INVITE_LEVEL. The level, the weekly limit and the capsule sizes were the designer's guesses
// (owner approved 2026-12-25): change them here and nowhere else.

import { randomInt } from 'node:crypto';
import { weekStart } from '../vip/autoPlayUsage';

/** A friend counts once any living character of the account has this level. */
export const INVITE_LEVEL = 100;
/** Friend rewards one inviter may claim a week; the rest wait for a later week. */
export const INVITE_FRIENDS_PER_WEEK = 5;

/** S the weekly share, W the invited friend's welcome gift, F a friend reached the level. */
export type InviteKind = 'S' | 'W' | 'F';

/**
 * The rewards, mailed bound: APT Capsule (1h) (II_SYS_SYS_SCR_AUTOPLAY_1H, 20992) and APT Capsule (2h) (20993), the outer
 * repo's Resource and patch 2026-12-21-autoplay-capsules.
 */
export const INVITE_REWARD: Record<InviteKind, { itemId: number; count: number }> = {
  S: { itemId: 20992, count: 1 },
  W: { itemId: 20992, count: 1 },
  F: { itemId: 20993, count: 1 },
};

export const CODE_LENGTH = 6;
/** No 0 and O, no 1, I and L: a code read off a screenshot is typed right. 31^6, about 887 million. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_PATTERN = /^[A-HJKMNP-Z2-9]{6}$/;

export function newCode(): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

/** A typed or pasted code as the store wants it (trimmed, upper case), or undefined when it is not one. */
export function readCode(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 64) return undefined;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : undefined;
}

const two = (n: number): string => String(n).padStart(2, '0');

/** The local Monday of `now` as 'YYYY-MM-DD': the week the Auto Play hours use (vip/autoPlayUsage.ts weekStart). */
export function weekOf(now: number): string {
  const monday = new Date(weekStart(now));
  return `${monday.getFullYear()}-${two(monday.getMonth() + 1)}-${two(monday.getDate())}`;
}
