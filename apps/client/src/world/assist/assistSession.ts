// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md, section 1). The
// support account's second session inside the main's tab: its own `LoginFlow` on the page's channel opener (never the
// lobby's, which Reconnect reuses), the login's rules (`AssistLogin`), the hand-over to an `AssistBody` and the pair asked
// from both sides. Only `LoginFlow`'s password hash is kept, in memory, for a reconnect; it is forgotten at Log out. The
// Assist never signs in to the website.

import type { CharacterSummary, WorldMessage } from '@flyffweb/protocol';
import { LoginFlow } from '../../lobby/LoginFlow';
import type { LobbyEvent, WorldEntry } from '../../lobby/LoginFlow';
import type { OpenChannel } from '../../net/PacketChannel';
import { AssistBody } from './assistBody';
import type { AssistBodyDeps } from './assistBody';
import { AssistLogin } from './assistLogin';
import type { AssistLoginFlow } from './assistLogin';

export type AssistStatus = 'off' | 'connecting' | 'picking' | 'connected' | 'reconnecting';

/** CACHE_ADDR and the clock's answer may come a moment after the character list (BotBody's wait). */
const HANDOVER_WAIT_MS = 10_000;
/** A dropped Assist tries again after this long, this many times (the main stays). */
export const RECONNECT_DELAY_MS = 3_000;
export const RECONNECT_TRIES = 3;
export const LOST_TEXT = 'Your Assist lost its connection.';

/** The flow the session drives: `LoginFlow`'s login part and its hand-over. */
export type AssistFlow = AssistLoginFlow & { handOver(slot: number): WorldEntry | undefined };

/** The part of `AssistBody` the session drives. */
export interface AssistBodyLike {
  onMessage: ((objectId: number, message: WorldMessage) => void) | undefined;
  onEnded: ((message: string) => void) | undefined;
  start(entry: WorldEntry, open: OpenChannel): Promise<void>;
  leave(): void;
  session: { sendAssistBind(otherPlayerId: number, role: 0 | 1): void; sendAssistUnbind(): void } | undefined;
}

export interface AssistSessionDeps {
  open: OpenChannel;
  certifierAddress: string;
  /** The main's channel and player id, read at each login. */
  main(): { serverId: number; channelId: number; playerId: number };
  body: AssistBodyDeps;
  /** Test seams; the page uses `LoginFlow` and `AssistBody`. */
  makeFlow?: (emit: (event: LobbyEvent) => void) => AssistFlow;
  makeBody?: () => AssistBodyLike;
  setTimeout?: (run: () => void, ms: number) => unknown;
  clearTimeout?: (handle: unknown) => void;
}

export interface AssistSessionListener {
  /** The status changed; `message` says why it went off or what failed. */
  status(status: AssistStatus, message?: string): void;
  /** Two or more characters to pick from. */
  pick(characters: CharacterSummary[]): void;
  /** In the world (also after a reconnect): `assistBody()` has it. */
  entered(character: CharacterSummary): void;
  /** Every world message the Assist's session got (the pair state, party invites, ...). */
  message(objectId: number, message: WorldMessage): void;
}

export class AssistSession {
  status: AssistStatus = 'off';
  account: string | undefined;
  character: CharacterSummary | undefined;
  body: AssistBodyLike | undefined;
  /** `LoginFlow`'s hash of the support password, for a reconnect; never stored, never logged. */
  private passwordHash: string | undefined;
  private flow: AssistFlow | undefined;
  private login_: AssistLogin | undefined;
  private tries = 0;
  private retry: unknown;
  /** Bumped by every login, logout and suspend: late answers of an older attempt are dropped. */
  private epoch = 0;

  constructor(private readonly deps: AssistSessionDeps, private readonly listener: AssistSessionListener) {}

  /** The Assist in the world, while it is. */
  assistBody(): AssistBody | undefined {
    return this.body instanceof AssistBody ? this.body : undefined;
  }

  /** Whether a reconnect can log in without the password. */
  get canReconnect(): boolean {
    return this.account !== undefined && this.passwordHash !== undefined && this.character !== undefined;
  }

  /** The window's Log in. */
  login(account: string, password: string): void {
    this.end();
    this.account = account;
    this.passwordHash = undefined;
    this.character = undefined;
    this.tries = 0;
    this.set('connecting');
    this.begin((login) => login.start(account, password));
  }

  /** custom (owner 2026-12-07): Advance Assist 2. The window's "Log in as": a remembered account and hash. */
  loginSaved(account: string, passwordHash: string): void {
    this.end();
    this.account = account;
    this.passwordHash = undefined;
    this.character = undefined;
    this.tries = 0;
    this.set('connecting');
    this.begin((login) => login.startHash(account, passwordHash));
  }

  /**
   * custom (owner 2026-12-07): Advance Assist 2. The account and the hash CERTIFY sent, while the Assist is in the world,
   * for Remember password; never logged.
   */
  rememberable(): { account: string; hash: string } | undefined {
    if (this.status !== 'connected' || this.account === undefined || this.passwordHash === undefined) return undefined;
    return { account: this.account, hash: this.passwordHash };
  }

  /** The window's pick from two or more. */
  pick(playerId: number): void {
    if (this.status === 'picking') this.login_?.pick(playerId);
  }

  /** The window's Log out, or the main leaving the game: the pair ended, the session closed, the hash forgotten. */
  logout(message?: string): void {
    this.body?.session?.sendAssistUnbind();
    this.end();
    this.passwordHash = undefined;
    this.character = undefined;
    this.set('off', message);
  }

  /** The main's connection dropped: the Assist leaves too, but keeps its login for `reconnect` (section 1). */
  suspend(): void {
    this.end();
    this.set(this.canReconnect ? 'reconnecting' : 'off');
  }

  /** Logs in again with the kept hash and enters the same character (the main reconnected, or the Assist dropped). */
  reconnect(): void {
    if (!this.canReconnect) { this.set('off'); return; }
    this.end();
    this.set('reconnecting');
    const { account, passwordHash, character } = this;
    this.begin((login) => login.restart(account!, passwordHash!, character!.playerId));
  }

  private begin(go: (login: AssistLogin) => void): void {
    const epoch = ++this.epoch;
    const main = this.deps.main();
    let login: AssistLogin | undefined;
    const flow = this.deps.makeFlow?.((event) => { if (epoch === this.epoch) login?.handle(event); })
      ?? new LoginFlow(this.deps.open, this.deps.certifierAddress, (event) => { if (epoch === this.epoch) login?.handle(event); });
    login = new AssistLogin(flow, main, {
      pick: (characters) => { if (epoch === this.epoch) { this.set('picking'); this.listener.pick(characters); } },
      enter: (character) => { if (epoch === this.epoch) void this.enter(flow, character, main.playerId, epoch); },
      fail: (message) => { if (epoch === this.epoch) this.failed(message); },
    });
    this.flow = flow;
    this.login_ = login;
    go(login);
  }

  private async enter(flow: AssistFlow, character: CharacterSummary, mainPlayerId: number, epoch: number): Promise<void> {
    const entry = await this.handOver(flow, character.slot, epoch);
    if (epoch !== this.epoch) { entry?.login.close(); return; }
    if (entry === undefined) { flow.dispose(); this.failed('Your Assist could not enter the world.'); return; }
    this.flow = undefined; // the world session owns the login connection now
    this.passwordHash = entry.passwordHash;
    this.character = character;
    const body = this.deps.makeBody?.() ?? new AssistBody(this.deps.body);
    this.body = body;
    body.onMessage = (objectId, message) => { if (epoch === this.epoch) this.listener.message(objectId, message); };
    body.onEnded = (message) => { if (epoch === this.epoch) this.dropped(message); };
    try {
      await body.start(entry, this.deps.open);
    } catch (error) {
      if (epoch === this.epoch) this.failed((error as Error).message);
      return;
    }
    if (epoch !== this.epoch) { body.leave(); return; }
    this.tries = 0;
    this.set('connected');
    body.session?.sendAssistBind(mainPlayerId, 1);
    this.listener.entered(character);
  }

  private async handOver(flow: AssistFlow, slot: number, epoch: number): Promise<WorldEntry | undefined> {
    const deadline = Date.now() + HANDOVER_WAIT_MS;
    for (;;) {
      if (epoch !== this.epoch) return undefined;
      const entry = flow.handOver(slot);
      if (entry !== undefined) return entry;
      if (Date.now() > deadline) return undefined;
      await new Promise<void>((resolve) => setTimeout(resolve, 50));
    }
  }

  /** The Assist's own connection ended while it played: try again a few times (the main is still in). */
  private dropped(message: string): void {
    this.body = undefined;
    if (!this.canReconnect || this.tries >= RECONNECT_TRIES) { this.logout(message || LOST_TEXT); return; }
    this.tries++;
    this.set('reconnecting', message || LOST_TEXT);
    const set = this.deps.setTimeout ?? ((run: () => void, ms: number) => globalThis.setTimeout(run, ms));
    const epoch = this.epoch;
    this.retry = set(() => { if (epoch === this.epoch && this.status === 'reconnecting') this.reconnect(); }, RECONNECT_DELAY_MS);
  }

  private failed(message: string): void {
    const wasReconnect = this.status === 'reconnecting';
    this.end();
    if (wasReconnect && this.canReconnect && this.tries < RECONNECT_TRIES) { this.dropped(message); return; }
    this.passwordHash = undefined;
    this.set('off', message);
  }

  /** Closes whatever is open, without a word to the listener. */
  private end(): void {
    this.epoch++;
    if (this.retry !== undefined) (this.deps.clearTimeout ?? ((h: unknown) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>)))(this.retry);
    this.retry = undefined;
    this.login_?.cancel();
    this.login_ = undefined;
    this.flow?.dispose();
    this.flow = undefined;
    const body = this.body;
    this.body = undefined;
    body?.leave();
  }

  private set(status: AssistStatus, message?: string): void {
    this.status = status;
    this.listener.status(status, message);
  }
}
