// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 1). The
// support account's way through the lobby, inside the main's tab and without a screen: log in (or log in again with the
// kept hash), the main's own channel, then the Assist and Ringmaster characters only. Pure: the flow and what follows are
// passed in, as `lobby/reconnect.ts` takes them. The World checks the class again when it pairs the two.

import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import type { LobbyEvent } from '../../lobby/LoginFlow';
import { isOpenChannel } from '../../headless/lobby';
import { ServerError, errorText } from '../../lobby/errorText';

/** JOB_ASSIST 3, JOB_RINGMASTER 10, JOB_RINGMASTER_MASTER 20, JOB_RINGMASTER_HERO 28 (`defineJob.h`). */
export const ASSIST_JOBS: ReadonlySet<number> = new Set([3, 10, 20, 28]);

export const NO_ASSIST_TEXT = 'This account has no Assist or Ringmaster character.';
export const CHANNEL_FULL_TEXT = 'Your Assist must join your channel; it is full.';
/**
 * custom (owner 2026-12-08, "add safety net for logging in account that is already logged in and do not add an option to
 * log it out. It should be manually logout by the current user"): Advance Assist 3. The Assist never closes the other
 * session (`LoginFlow.closeExistingConnection` is never called, on any path: first login, remembered login, reconnect).
 */
export const ALREADY_LOGGED_TEXT = 'This account is already logged in. Whoever is playing on it must log out first, then try again.';
export const GONE_TEXT = 'Your Assist\'s character is no longer on that account.';

/** The characters that may be an Assist, in the list's order. */
export function eligibleAssists(characters: readonly CharacterSummary[]): CharacterSummary[] {
  return characters.filter((c) => ASSIST_JOBS.has(c.job));
}

/** What the login drives: the support account's own `LoginFlow`. */
export interface AssistLoginFlow {
  login(account: string, password: string): Promise<void>;
  relogin(account: string, passwordHash: string): Promise<void>;
  selectChannel(channel: ServerEntry): Promise<void>;
  dispose(): void;
}

/** Where it goes next. `fail` comes after the flow was disposed. */
export interface AssistLoginOut {
  pick(characters: CharacterSummary[]): void;
  enter(character: CharacterSummary): void;
  fail(message: string): void;
}

export class AssistLogin {
  private offered: CharacterSummary[] = [];
  /** The character a reconnect enters again; undefined for a first login. */
  private keptPlayerId: number | undefined;
  private ended = false;

  constructor(
    private readonly flow: AssistLoginFlow,
    private readonly mainChannel: { serverId: number; channelId: number },
    private readonly out: AssistLoginOut,
  ) {}

  /** A first login, from the window's form. The password goes to the flow (which hashes it) and nowhere else. */
  start(account: string, password: string): void {
    this.flow.login(account, password).catch((error: unknown) => this.fail((error as Error).message));
  }

  /**
   * custom (owner 2026-12-07): Advance Assist 2. A login remembered (Remember password): the account and the hash CERTIFY
   * sends, as a first login (the characters offered as `start`'s).
   */
  startHash(account: string, passwordHash: string): void {
    this.flow.relogin(account, passwordHash).catch((error: unknown) => this.fail((error as Error).message));
  }

  /** A reconnect: the kept hash, the same character. */
  restart(account: string, passwordHash: string, playerId: number): void {
    this.keptPlayerId = playerId;
    this.flow.relogin(account, passwordHash).catch((error: unknown) => this.fail((error as Error).message));
  }

  /** The window's pick, from the characters offered. */
  pick(playerId: number): void {
    if (this.ended) return;
    const c = this.offered.find((o) => o.playerId === playerId);
    if (c !== undefined) this.enter(c);
  }

  /** Ends it without a word (the window's Log out or the main leaving). */
  cancel(): void {
    if (this.ended) return;
    this.ended = true;
    this.flow.dispose();
  }

  handle(event: LobbyEvent): void {
    if (this.ended) return;
    switch (event.type) {
      case 'serverList': {
        const channel = event.servers.find((s) => s.parent === this.mainChannel.serverId && s.id === this.mainChannel.channelId);
        if (channel === undefined || !isOpenChannel(channel)) { this.fail(CHANNEL_FULL_TEXT); return; }
        this.flow.selectChannel(channel).catch((error: unknown) => this.fail((error as Error).message));
        return;
      }
      case 'characters': {
        const eligible = eligibleAssists(event.characters);
        if (this.keptPlayerId !== undefined) {
          const kept = eligible.find((c) => c.playerId === this.keptPlayerId);
          if (kept === undefined) this.fail(GONE_TEXT);
          else this.enter(kept);
          return;
        }
        if (eligible.length === 0) { this.fail(NO_ASSIST_TEXT); return; }
        if (eligible.length === 1) { this.enter(eligible[0]!); return; }
        this.offered = eligible;
        this.out.pick(eligible);
        return;
      }
      case 'alreadyConnected':
        // custom (owner 2026-12-08): Advance Assist 3: a hard refusal; the other session is never closed from here
        this.fail(ALREADY_LOGGED_TEXT);
        return;
      case 'error':
      case 'closed':
        // custom (owner 2026-12-08): Advance Assist 3: the same code from another server reads as the refusal too, never
        // as V15's "Do you want to disconnect it?"
        this.fail(event.message === errorText(ServerError.DUPLICATE_ACCOUNT) ? ALREADY_LOGGED_TEXT : event.message);
        return;
    }
  }

  private enter(c: CharacterSummary): void {
    this.ended = true; // the flow is the session's now (`handOver`)
    this.out.enter(c);
  }

  private fail(message: string): void {
    if (this.ended) return;
    this.ended = true;
    this.flow.dispose();
    this.out.fail(message);
  }
}
