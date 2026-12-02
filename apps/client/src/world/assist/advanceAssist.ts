// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md). The page's one
// Assist: its session (assistSession.ts), its driver (assistDriver.ts), its settings, the pair as the World last sent it
// (ASSIST_STATE) and the notices the window lists. It lives at page level, so that the main's reconnect (a new world
// screen) finds it again: the screen attaches itself as the host, a drop suspends the Assist (its login kept in memory),
// the same main back reconnects it, and the main leaving the game (or another main) logs it out.

import type { AssistState, CharacterSummary, WorldMessage } from '@flyffweb/protocol';
import { assistNoteEvent, assistNotePlace } from '@flyffweb/protocol';
import type { LoopedMotion } from '@flyffweb/scene';
import type { OpenChannel } from '../../net/PacketChannel';
import type { GameData } from '../gameData';
import type { Ground } from '../sim/collision';
import { AssistDriver } from './assistDriver';
import type { AssistDriverDeps, AssistMainView } from './assistDriver';
import { AssistSession } from './assistSession';
import type { AssistStatus } from './assistSession';
import { defaultAssistSettings, loadAssistAccount, loadAssistSettings, saveAssistAccount, saveAssistSettings } from './assistSettings';
import type { AssistSettings } from './assistSettings';

/** The notices kept for the window (the oldest dropped first). */
export const MAX_NOTICES = 30;
/** The same notice again within this long (both sessions hear the World) is said once (ms). */
const SAME_NOTICE_MS = 3_000;

const PLACES: Readonly<Record<number, string>> = {
  1: 'teleports cannot go there', 2: 'the secret room lobby', 3: 'an event world', 4: 'a party quest dungeon',
  5: 'a guild house', 6: 'an instance dungeon', 7: 'a ticket world', 8: 'a guild quest area', 9: 'another layer',
  10: 'a PvP area', 11: 'a duel',
};

/**
 * custom (owner 2026-12-03: "Make the Advance Assist for admin only now"): the line for a player who is no game master or
 * admin, the World's refusal (`ASSIST_EV_REFUSED_ADMIN`, its WorldServer.ini AssistAdminOnly) and the screen's own.
 */
export const ADMIN_ONLY_TEXT = 'Advance Assist is for admins only for now.';

/** The line for an ASSIST_STATE note (the low byte the event, the high byte the place), or null for none. */
export function assistNoteText(note: number): string | null {
  const place = PLACES[assistNotePlace(note)];
  const where = place === undefined ? '' : ` (${place})`;
  switch (assistNoteEvent(note)) {
    case 1: return 'Your Assist is ready.';
    case 2: return 'Only an Assist or a Ringmaster can be your Assist.';
    case 3: return 'You or that character already has an Assist.';
    case 4: return 'That character cannot be an Assist.';
    case 5: return 'Your Assist must be on another account.';
    case 6: return 'Your Assist could not be paired in time. Log in again.';
    case 7: return 'Your Assist could not be paired.';
    case 8: return ADMIN_ONLY_TEXT; // custom (owner 2026-12-03): ASSIST_EV_REFUSED_ADMIN
    case 10: return 'Your Assist was summoned.';
    case 11: return 'Summon is not ready yet.';
    case 12: return 'Summon refused: you or your Assist is dead.';
    case 13: return 'Summon refused: your Assist is busy.';
    case 14: return 'Summon refused: you have no Assist.';
    case 15: return `Summon is not allowed here${where}.`;
    case 20: return 'Your Assist came along.';
    case 21: return `Your Assist was left behind${where}.`;
    case 22: return 'Your Assist died and went back to town. Summon it when ready.';
    case 30: return 'Your Assist is no longer paired: the other side left.';
    case 31: return 'Your Assist is no longer paired.';
    default: return null;
  }
}

/** What the main's screen lends the Assist while it is on the page. */
export interface AssistHost {
  open: OpenChannel;
  certifierAddress: string;
  data(): GameData;
  /** The main's land for `worldId` when it is the main's world, else undefined. */
  ground(worldId: number): Ground | undefined;
  loadMotion(key: string): Promise<LoopedMotion>;
  /** The main's login: its server, channel and player id. */
  entry(): { serverId: number; channelId: number; playerId: number };
  /** The main as its own screen sees it (undefined while its world loads). */
  mainView(): AssistMainView | undefined;
  /** The main's party: its leader's player id (0 for none) and its members' player ids. */
  mainParty(): { leaderId: number; leaderName: string; memberIds: readonly number[] };
  /** The main's own session's Advance Assist packets. */
  mainSession: { sendAssistBind(otherPlayerId: number, role: 0 | 1): void; sendAssistSummon(): void; sendAssistUnbind(): void };
  /** The main's party invite (`CWndWorld::InviteParty`). */
  invite(playerId: number): void;
  /** A line in the main's chat. */
  say(text: string): void;
  limit: AssistDriverDeps['limit'];
}

export interface AssistPair extends AssistState {
  /** When it came (performance.now()), for the cooldown's countdown. */
  receivedAt: number;
}

export class AdvanceAssist {
  private static current: AdvanceAssist | undefined;

  /**
   * The page's Assist for this main: the one kept (the main reconnected) or a new one; another main's is logged out.
   * The screen calls it once its world is shown, and `detach` when it ends.
   */
  static attach(host: AssistHost): AdvanceAssist {
    const mainPlayerId = host.entry().playerId;
    let assist = AdvanceAssist.current;
    if (assist !== undefined && assist.mainPlayerId !== mainPlayerId) { assist.logout(); assist = undefined; }
    assist ??= new AdvanceAssist(mainPlayerId);
    AdvanceAssist.current = assist;
    assist.host = host;
    if (assist.session.status === 'reconnecting' && assist.session.body === undefined) assist.session.reconnect();
    return assist;
  }

  status: AssistStatus = 'off';
  /** Why it went off, or what failed. */
  statusText = '';
  /** Two or more characters to pick from. */
  characters: CharacterSummary[] = [];
  pair: AssistPair | undefined;
  readonly notices: string[] = [];
  readonly session: AssistSession;
  readonly driver: AssistDriver;
  settings: AssistSettings = defaultAssistSettings();
  /** A change for the window (it redraws only then). */
  version = 0;
  private host: AssistHost | undefined;
  private lastNotice = { text: '', at: -Infinity };
  /** The main's party leader the Assist may accept an invite from (Join My Party). */
  private inviteFrom = 0;
  /** The Assist and the main were in one party at the last step. */
  private together = false;

  private constructor(readonly mainPlayerId: number) {
    const self = this;
    const host = (): AssistHost => {
      if (self.host === undefined) throw new Error('Advance Assist has no world screen.');
      return self.host;
    };
    this.session = new AssistSession({
      get open() { return host().open; },
      get certifierAddress() { return host().certifierAddress; },
      main: () => host().entry(),
      body: {
        get data() { return host().data(); },
        ground: (worldId) => self.host?.ground(worldId),
        loadMotion: (key) => host().loadMotion(key),
        log: () => {}, // nothing of the Assist's login is logged
      },
    }, {
      status: (status, message) => {
        this.status = status;
        if (message !== undefined) { this.statusText = message; this.notice(message); }
        if (status === 'off') { this.pair = undefined; this.driver.loggedOut(); }
        this.version++;
      },
      pick: (characters) => { this.characters = characters; this.version++; },
      entered: (character) => this.entered(character),
      message: (objectId, message) => this.message(objectId, message),
    });
    this.driver = new AssistDriver({
      body: () => this.session.assistBody(),
      supportPlayerId: () => this.session.character?.playerId ?? 0,
      settings: () => this.settings,
      main: () => this.host?.mainView(),
      limit: { leftMin: () => this.host?.limit.leftMin() ?? null, tick: (ms) => this.host?.limit.tick(ms) },
      notice: (text) => this.notice(text),
    });
  }

  /** The support account's name last used with this main. */
  rememberedAccount(): string {
    return loadAssistAccount(storage(), this.mainPlayerId);
  }

  /** The window's Log in: the password goes to `LoginFlow` and is never kept. */
  login(account: string, password: string): void {
    const name = account.trim();
    if (name === '' || password === '') { this.notice('Enter the support account and its password.'); return; }
    saveAssistAccount(storage(), this.mainPlayerId, name);
    this.characters = [];
    this.statusText = '';
    this.session.login(name, password);
  }

  pick(playerId: number): void {
    this.session.pick(playerId);
  }

  /** The window's Log out. */
  logout(): void {
    if (this.session.status !== 'off') this.host?.mainSession.sendAssistUnbind();
    this.session.logout();
  }

  /** The main's screen dropped: the Assist leaves and waits for the main to reconnect. */
  suspend(): void {
    this.session.suspend();
    this.driver.reset();
    this.host = undefined;
    this.version++;
  }

  /** The main's screen ended (Log out, Leave, character select): the Assist logs out. */
  detach(): void {
    this.logout();
    this.host = undefined;
    if (AdvanceAssist.current === this) AdvanceAssist.current = undefined;
  }

  /** Summon: the World checks the place, the cooldown and both sides (its note says why it refused). */
  summon(): void {
    if (this.pair?.state !== 2) { this.notice('Summon refused: you have no Assist.'); return; }
    this.host?.mainSession.sendAssistSummon();
  }

  /** Join My Party: the main invites (no party, or its leader), or the player is told whom to ask. */
  joinParty(): void {
    const host = this.host, assist = this.session.character;
    if (host === undefined || assist === undefined || this.session.status !== 'connected') return;
    const party = host.mainParty();
    if (party.memberIds.includes(assist.playerId)) { this.notice(`${assist.name} is already in your party.`); return; }
    if (party.leaderId === 0 || party.leaderId === this.mainPlayerId) {
      this.inviteFrom = this.mainPlayerId;
      host.invite(assist.playerId);
      return;
    }
    this.inviteFrom = party.leaderId;
    this.notice(`Ask your party leader to invite ${assist.name}.`);
  }

  clearNotices(): void {
    this.notices.length = 0;
    this.version++;
  }

  /** The cooldown's seconds left now. */
  cooldownLeft(now = performance.now()): number {
    const pair = this.pair;
    if (pair === undefined) return 0;
    return Math.max(0, Math.ceil(pair.cooldownLeftSec - (now - pair.receivedAt) / 1000));
  }

  saved(): void {
    const id = this.session.character?.playerId;
    if (id !== undefined) saveAssistSettings(storage(), id, this.settings);
    this.version++;
  }

  /** The main's message: its own ASSIST_STATE. */
  mainMessage(message: WorldMessage): void {
    if (message.type === 'assistState') this.state(message);
  }

  /** One rules step of the main's screen, after Auto Play: the Assist's world, its driver at Auto Play's place. */
  step(): void {
    const body = this.session.assistBody();
    if (body === undefined || this.host === undefined) return;
    body.step(() => this.driver.step());
    this.followParty();
  }

  /** A line for the window and the main's chat, once (both sessions hear the World's notes). */
  notice(text: string): void {
    const now = performance.now();
    if (text === this.lastNotice.text && now - this.lastNotice.at < SAME_NOTICE_MS) return;
    this.lastNotice = { text, at: now };
    this.notices.push(text);
    if (this.notices.length > MAX_NOTICES) this.notices.splice(0, this.notices.length - MAX_NOTICES);
    this.host?.say(text);
    this.version++;
  }

  private entered(character: CharacterSummary): void {
    this.characters = [];
    this.settings = loadAssistSettings(storage(), character.playerId);
    const body = this.session.assistBody();
    if (body !== undefined) {
      body.onOwnSkill = (skill) => this.driver.skillOk(skill);
      body.onTransition = () => this.driver.reset();
    }
    this.driver.reset();
    this.together = false;
    // the main's half of the pair (the Assist's half went with its entry)
    this.host?.mainSession.sendAssistBind(character.playerId, 0);
    this.version++;
  }

  private message(objectId: number, message: WorldMessage): void {
    this.driver.message(objectId, message);
    if (message.type === 'assistState') { this.state(message); return; }
    // Join My Party: the Assist takes an invite from the main, or from the leader the player was told to ask
    if (message.type === 'partyRequest' && message.leader.id !== 0 && message.leader.id === this.inviteFrom) {
      this.session.assistBody()?.session?.sendAddPartyMember(message.leader, message.member);
      this.inviteFrom = 0;
    }
    this.version++;
  }

  private state(message: AssistState & { type: 'assistState' }): void {
    const { type: _type, ...state } = message;
    const before = this.pair;
    this.pair = { ...state, receivedAt: performance.now() };
    const text = state.note !== 0 && (before === undefined || before.note !== state.note || before.state !== state.state
      || before.withMain !== state.withMain || state.cooldownLeftSec > before.cooldownLeftSec) ? assistNoteText(state.note) : null;
    if (text !== null) this.notice(text);
    this.version++;
  }

  /** The main left the party they shared: the Assist leaves it too (the design's "my call"). */
  private followParty(): void {
    const assist = this.session.character, body = this.session.assistBody();
    if (assist === undefined || body === undefined) return;
    const party = this.driver.party;
    const together = party.size() > 0 && party.isMember(this.mainPlayerId);
    if (this.together && !together && party.size() > 0) body.session?.sendRemovePartyMember(assist.playerId);
    this.together = together;
  }
}

function storage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
