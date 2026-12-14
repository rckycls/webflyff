// Reconnect (Piece 6 M3, a browser adaptation: Neuz has none; docs/superpowers/specs/2026-11-02-piece6-design.md
// §3.4). After the world session dropped on its own, each attempt is a fresh login, step by step, through the lobby's
// LoginFlow: CERTIFY with the kept account and password hash, the same channel of the same server if the fresh list
// still has it, the character list, and the same character by its player id; the lobby then enters it as usual. Nothing
// of before is sent again, and the old auth key is never used (the servers would refuse it,
// docs/superpowers/specs/2026-11-02-piece6-m3-reconnect-research.md §3).
//
// 2026-12-12 (lag and reconnect batch 1): the attempts start by themselves (`auto`): at once, then after 3, 5, 10 and
// every 15 s while the login is kept, and at once when the page is shown again or the network returns. ERROR 103 (the
// account still in the game, most often the dropped session the servers have not closed yet) means "try again soon".
// They stop for what trying again cannot change (a ban, a wrong password, maintenance, a full gateway). A session the
// server itself ended (4002: also what a login of the same account elsewhere looks like) waits 10 s first, so that the
// other device gets in; the client never sends CLOSE_EXISTING_CONNECTION, so a retry never kicks anyone.
//
// One attempt at a time. The kept login lives here, in memory, for 5 minutes from the drop, and is forgotten on Back to
// login, when the attempt hands over, and when the 5 minutes run out. An attempt still running then finishes; after it,
// only Back to login is left.

import { CloseCode, MAINTENANCE_TEXT, PREREG_ONLY_TEXT } from '@flyffweb/protocol';
import type { CharacterSummary, ServerEntry } from '@flyffweb/protocol';
import { STILL_PAGE } from '../net/pageSignals';
import type { PageSignals } from '../net/pageSignals';
import { closeText, errorText } from './errorText';
import { TIMEOUT_TEXT } from './LoginFlow';
import type { FlowClock, LobbyEvent, LoginFlow } from './LoginFlow';

/** What a reconnect needs of the dropped session: never the plain password. */
export interface KeptLogin {
  account: string;
  passwordHash: string;
  /** The channel's parent server: a channel id is unique only within it. */
  serverId: number;
  channelId: number;
  playerId: number;
}

/** What the box shows. */
export interface BoxState {
  text: string;
  /** False once the kept login is gone: only Back to login is left. */
  canReconnect: boolean;
  /** An attempt is running: Reconnect is greyed. */
  busy: boolean;
}

/** Where the reconnect leads, besides its box. */
export interface ReconnectOut {
  box(state: BoxState): void;
  /** The character was found: the lobby enters it (the flow holds its login). */
  enter(character: CharacterSummary): void;
  /** Back to the login form, with the server's message when there is one. */
  toLogin(message?: string): void;
  /** The channel is gone: the fresh server list, to pick another. */
  toServers(message: string, servers: ServerEntry[]): void;
  /** The character is gone: the fresh character list. */
  toCharacters(message: string, characters: CharacterSummary[]): void;
}

/** `now`: the first attempt at once. `later`: after `LATER_DELAY_MS`. `never`: only the button. */
export type RetryMode = 'now' | 'later' | 'never';

/** How the attempts start by themselves; without it only the button starts one. */
export interface AutoRetry {
  mode: RetryMode;
  /** Where in `RETRY_DELAYS_MS` to begin: past 0 for a world that dropped again soon after it was entered. */
  step: number;
  page: PageSignals;
}

/** How long the login is kept after a drop. */
export const KEPT_LOGIN_MS = 5 * 60_000;
/** The waits before each automatic attempt; the last one repeats. */
export const RETRY_DELAYS_MS: readonly number[] = [0, 3_000, 5_000, 10_000, 15_000];
export const LATER_DELAY_MS = 10_000;
/** How long one step of an attempt (up to the server list, then up to the characters) may take. */
export const STEP_TIMEOUT_MS = 8_000;
export const RECONNECTING_TEXT = 'Reconnecting…';
export const STILL_IN_GAME_TEXT = 'This account is still in the game. Wait a minute, then tap Reconnect.';
export const STILL_WAITING_TEXT = 'This account is still in the game.';
export const TRYING_AGAIN_TEXT = 'Trying again shortly…';
export const EXPIRED_TEXT = 'The saved login has expired.';
export const NO_CHANNEL_TEXT = 'The channel is not available.';
export const NO_CHARACTER_TEXT = 'The character is no longer on this account.';

/**
 * The refusals that go to the login form with the server's message: a banned or blocked account, a wrong password, the
 * lockouts (errorText.ts, the certifier's ERRORs 119-125, 132, 134, 135).
 */
const TO_LOGIN: ReadonlySet<string> = new Set([119, 120, 121, 122, 123, 124, 125, 132, 134, 135].map(errorText));

/** What trying again by itself cannot change, or would make worse: the box keeps its button, and nothing runs alone. */
const NO_RETRY: ReadonlySet<string> = new Set([
  ...[107, 108, 109, 138].map(errorText),
  MAINTENANCE_TEXT,
  PREREG_ONLY_TEXT,
  ...[CloseCode.NOT_ALLOWED, CloseCode.FORBIDDEN_PACKET, CloseCode.TOO_MANY_CONNECTIONS,
    CloseCode.TOO_MANY_NEW_CONNECTIONS, CloseCode.GATEWAY_FULL].map(closeText),
]);

/** How to try again after a session ended with `message`, its connection closed with `code` when one did. */
export function retryModeFor(message: string, code?: number): RetryMode {
  if (NO_RETRY.has(message) || TO_LOGIN.has(message)) return 'never';
  return code === CloseCode.SERVER_CLOSED ? 'later' : 'now';
}

/** A channel the server list says cannot take the player, as the lobby's channel buttons tell (serverView.ts). */
const unavailable = (channel: ServerEntry): boolean =>
  channel.enabled === 0 || (channel.maxPlayers > 0 && channel.playerCount >= channel.maxPlayers);

export class Reconnect {
  private kept: KeptLogin | null;
  private readonly expiresAt: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private stepTimer: ReturnType<typeof setTimeout> | undefined;
  private unsubscribe: (() => void) | undefined;
  /** The login of the attempt running, kept for it even past the 5 minutes; null between attempts. */
  private attempt: KeptLogin | null = null;
  private over = false;
  /** The attempts still start by themselves. */
  private automatic: boolean;
  private nextStep: number;

  constructor(
    private readonly flow: Pick<LoginFlow, 'relogin' | 'selectChannel' | 'dispose'>,
    kept: KeptLogin,
    private readonly clock: FlowClock,
    private readonly out: ReconnectOut,
    message: string,
    private readonly auto?: AutoRetry,
  ) {
    this.kept = kept;
    this.expiresAt = clock.now() + KEPT_LOGIN_MS;
    this.automatic = auto !== undefined && auto.mode !== 'never';
    this.nextStep = auto?.step ?? 0;
    this.timer = clock.setTimeout(() => {
      this.timer = undefined;
      this.expire();
    }, KEPT_LOGIN_MS);
    this.unsubscribe = (auto?.page ?? STILL_PAGE).onBack(() => this.pageBack());
    const later = auto?.mode === 'later';
    this.show(this.automatic && later ? `${message} ${TRYING_AGAIN_TEXT}` : message);
    this.schedule(later ? LATER_DELAY_MS : undefined);
  }

  /** Where the next automatic attempt stands in `RETRY_DELAYS_MS`. */
  get step(): number {
    return this.nextStep;
  }

  /** The Reconnect button, or an automatic attempt: a fresh login, unless one is running or the login is gone. */
  tap(): void {
    if (this.over || this.attempt !== null || this.kept === null) return;
    this.clearRetry();
    this.attempt = this.kept;
    this.out.box({ text: RECONNECTING_TEXT, canReconnect: true, busy: true });
    this.startStep();
    void this.flow.relogin(this.attempt.account, this.attempt.passwordHash);
  }

  /** A flow event while an attempt runs: true when it was the attempt's, which the lobby then leaves alone. */
  handle(event: LobbyEvent): boolean {
    const attempt = this.attempt;
    if (this.over || attempt === null) return false;
    switch (event.type) {
      case 'serverList': {
        const channel = event.servers.find((s) => s.id === attempt.channelId && s.parent === attempt.serverId);
        if (channel === undefined || unavailable(channel)) {
          this.finish();
          this.out.toServers(NO_CHANNEL_TEXT, event.servers);
        } else {
          this.startStep();
          void this.flow.selectChannel(channel);
        }
        return true;
      }
      case 'characters': {
        const character = event.characters.find((c) => c.playerId === attempt.playerId);
        this.finish();
        if (character === undefined) this.out.toCharacters(NO_CHARACTER_TEXT, event.characters);
        else this.out.enter(character);
        return true;
      }
      case 'alreadyConnected':
        this.flow.dispose(); // its certifier would report its closing later
        this.failed(this.automatic ? STILL_WAITING_TEXT : STILL_IN_GAME_TEXT);
        return true;
      case 'error':
        if (TO_LOGIN.has(event.message)) {
          this.finish();
          this.flow.dispose();
          this.out.toLogin(event.message);
        } else {
          this.flow.dispose();
          this.failed(event.message);
        }
        return true;
      case 'closed':
        this.flow.dispose();
        this.failed(event.message);
        return true;
    }
  }

  /** The Back to login button: the attempt is closed, the login forgotten, and the login form shown. */
  back(): void {
    if (this.over) return;
    this.finish();
    this.flow.dispose();
    this.out.toLogin();
  }

  /** The reconnect is over: its login is forgotten, and later events are the lobby's. */
  private finish(): void {
    this.over = true;
    this.attempt = null;
    this.kept = null;
    this.clearRetry();
    this.clearStep();
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    this.timer = undefined;
    this.unsubscribe?.();
    this.unsubscribe = undefined;
  }

  /** The 5 minutes are over. */
  private expire(): void {
    if (this.timer !== undefined) this.clock.clearTimeout(this.timer);
    this.timer = undefined;
    this.kept = null;
    this.clearRetry();
    if (this.attempt === null && !this.over) this.show(EXPIRED_TEXT);
  }

  /** An attempt failed: the box shows why, and the next one waits, unless it could not help. */
  private failed(text: string): void {
    this.attempt = null;
    this.clearStep();
    if (NO_RETRY.has(text)) this.automatic = false;
    if (this.kept === null) this.show(EXPIRED_TEXT);
    else {
      this.show(this.automatic ? `${text} ${TRYING_AGAIN_TEXT}` : text);
      this.schedule();
    }
  }

  private schedule(delay?: number): void {
    if (!this.automatic || this.over || this.kept === null) return;
    this.clearRetry();
    const wait = delay ?? RETRY_DELAYS_MS[Math.min(this.nextStep, RETRY_DELAYS_MS.length - 1)]!;
    this.nextStep++;
    this.retryTimer = this.clock.setTimeout(() => {
      this.retryTimer = undefined;
      // a hidden page or one with no network waits for `pageBack`
      const page = this.auto!.page;
      if (page.visible() && page.online()) this.tap();
    }, wait);
  }

  /** The page is shown again, or the network returned: try at once, unless the 5 minutes passed meanwhile. */
  private pageBack(): void {
    if (this.over || this.kept === null) return;
    if (this.clock.now() >= this.expiresAt) this.expire();
    else if (this.automatic && this.attempt === null && this.auto!.page.online()) this.tap();
  }

  /** A step of the attempt begins: it has `STEP_TIMEOUT_MS` to be answered. */
  private startStep(): void {
    this.clearStep();
    this.stepTimer = this.clock.setTimeout(() => {
      this.stepTimer = undefined;
      if (this.over || this.attempt === null) return;
      this.flow.dispose();
      this.failed(TIMEOUT_TEXT);
    }, STEP_TIMEOUT_MS);
  }

  private clearStep(): void {
    if (this.stepTimer !== undefined) this.clock.clearTimeout(this.stepTimer);
    this.stepTimer = undefined;
  }

  private clearRetry(): void {
    if (this.retryTimer !== undefined) this.clock.clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
  }

  private show(text: string): void {
    this.out.box({ text, canReconnect: this.kept !== null, busy: false });
  }
}
