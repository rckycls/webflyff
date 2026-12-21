// custom (owner 2026-12-02): Advance Assist (docs/superpowers/specs/2026-12-02-advance-assist-design.md). The page's one
// Assist: its session (assistSession.ts), its driver (assistDriver.ts), its settings, the pair as the World last sent it
// (ASSIST_STATE) and the notices the window lists. It lives at page level, so that the main's reconnect (a new world
// screen) finds it again: the screen attaches itself as the host, a drop suspends the Assist (its login kept in memory),
// the same main back reconnects it, and the main leaving the game (or another main) logs it out.
//
// custom (owner 2026-12-07): Advance Assist 2 (docs/2026-12-07-advance-assist-2.md). Remember password (the hash CERTIFY
// sends and the account, only with the tick on; a wrong password forgets it), "Log in as", Forget; the presets; the quick
// buttons and the task bar's eight entries (`quick`, `quickState`); the Items tab's use.
//
// custom (owner 2026-12-08): Advance Assist 3 (docs/2026-12-08-advance-assist-3.md). The World's prices shown (it takes
// them): 100,000 penya a minute, Summon 1,000,000, a 2 minute cooldown; its new notes 9, 16 and 32 (a refusal or a stop
// for penya logs the Assist out); Follow and Stay as the active mode's own icon, lit; only potions, refreshers and food.
//
// custom (owner 2026-12-08, "Advance assist cost: Non vip 100k per minute / Vip 1 80k / Vip 2 60k / Vip 3 40k / Vip 4
// free"; "Add the designated error messages when using this on their limits"): the minute's price is the main's (who
// pays) by its VIP level (@flyffweb/protocol `vipAssistMinuteCost`, the World's VipPerks.h); the cost box, the cost line
// and the penya notes 9, 16 and 32 say the main's own price, and the notes also open a box (`AssistHost.alert`). Only
// that one price (owner 2026-12-08, "Do not include the amounts or limits for other vips. Just specify the limit for the
// current status of user"): no other VIP level's price in any of them.

import type { AssistState, CharacterSummary, WorldMessage } from '@flyffweb/protocol';
import { assistNoteEvent, assistNotePlace, vipAssistMinuteCost } from '@flyffweb/protocol';
import type { LoopedMotion } from '@flyffweb/scene';
import type { OpenChannel } from '../../net/PacketChannel';
import { ServerError, errorText } from '../../lobby/errorText';
import type { GameData } from '../gameData';
import { EX_FLOOR_2_COST, EX_FLOOR_COST } from '../dungeon/exFloorData';
import type { Ground } from '../sim/collision';
import { AssistDriver } from './assistDriver';
import type { AssistDriverDeps, AssistMainView } from './assistDriver';
import { AssistSession } from './assistSession';
import type { AssistStatus } from './assistSession';
import {
  assistItemUsable, defaultAssistSettings, deletePreset, forgetAssistLogin, loadAssistAccount, loadAssistLogin, loadAssistSettings, loadPreset,
  pruneItemRows, saveAssistAccount, saveAssistLogin, saveAssistSettings, savePreset,
} from './assistSettings';
import { AssistSkill } from './assistSkills';
import type { AssistSettings } from './assistSettings';

/** The notices kept for the window (the oldest dropped first). */
export const MAX_NOTICES = 30;
/** The same notice again within this long (both sessions hear the World) is said once (ms). */
const SAME_NOTICE_MS = 3_000;

const PLACES: Readonly<Record<number, string>> = {
  1: 'teleports cannot go there', 2: 'the secret room lobby', 3: 'an event world', 4: 'a party quest dungeon',
  5: 'a guild house', 6: 'an instance dungeon', 7: 'a ticket world', 8: 'a guild quest area', 9: 'another layer',
  10: 'a PvP area', 11: 'a duel',
  // custom (owner 2026-12-12): ASSIST_PLACE_EX_FEE: the main pays the floor's fee for its Assist too
  12: `EX Floor 1 costs you another ${penyaText(EX_FLOOR_COST)} penya for your Assist (EX Floor 2: ${penyaText(EX_FLOOR_2_COST)})`, // custom (owner 2026-12-21): the same note, the fee by floor
};

/**
 * custom (owner 2026-12-03: "Make the Advance Assist for admin only now"): the World's refusal of a main who is no game
 * master or admin (`ASSIST_EV_REFUSED_ADMIN`), said only while its WorldServer.ini has AssistAdminOnly 1. The page itself
 * is open to everyone again (owner 2026-12-08: "open this feature for public").
 */
export const ADMIN_ONLY_TEXT = 'Advance Assist is for admins only for now.';

/**
 * custom (owner 2026-12-08, "Summon Assist cooldown to 2 minutes and cost 1 million penya", "Using Advance Assist should
 * cost 100K penya per minute"): Advance Assist 3. The World's prices (AssistRules.h ASSIST_SUMMON_COST,
 * ASSIST_COOLDOWN_MIN_DEFAULT; the minute's by the main's VIP level since 2026-12-08, `vipAssistMinuteCost`): the page
 * shows them, the World takes them.
 */
export const ASSIST_SUMMON_COST = 1_000_000;
export const ASSIST_COOLDOWN_MIN = 2;

/** A penya amount as the game writes it: 1,000,000. */
export function penyaText(amount: number): string {
  return amount.toLocaleString('en-US');
}

/** custom (owner 2026-12-08): " (VIP 1)" after a VIP's own price, nothing for a regular player's. */
function vipTag(vipLevel: number): string {
  return vipLevel >= 1 && vipLevel <= 4 ? ` (VIP ${vipLevel})` : '';
}

/**
 * custom (owner 2026-12-08): the Yes/No box before every Log in ("add disclaimer before login"), with the main's own
 * price a minute (`vipLevel`, the main's: it pays); VIP4's is free, and then no penya runs out.
 */
export function assistCostText(mainName: string, vipLevel: number): string {
  const minute = vipAssistMinuteCost(vipLevel);
  const summon = `Summon costs ${penyaText(ASSIST_SUMMON_COST)} penya (${ASSIST_COOLDOWN_MIN} minute cooldown)`;
  if (minute === 0) return `Advance Assist is free for VIP ${vipLevel}: no penya a minute while your Assist is with you. ${summon}, taken from ${mainName}. Log in?`;
  return `Advance Assist costs ${penyaText(minute)} penya a minute${vipTag(vipLevel)} while your Assist is with you, taken from ${mainName}. `
    + `${summon}. If you run out of penya, your Assist logs out. Log in?`;
}

/** custom (owner 2026-12-08): the login view's line under its buttons, with the main's own price a minute. */
export function assistCostLine(vipLevel: number): string {
  const minute = vipAssistMinuteCost(vipLevel), summon = `Summon ${penyaText(ASSIST_SUMMON_COST)} penya.`;
  if (minute === 0) return `Free for VIP ${vipLevel}: no penya a minute while your Assist is with you; ${summon}`;
  return `Costs ${penyaText(minute)} penya a minute${vipTag(vipLevel)} while your Assist is with you; ${summon}`;
}

/** custom (owner 2026-12-08): the notes that log the Assist out: no penya for the first minute (9), or the next (32). */
export const PENYA_LOGOUT_EVENTS: ReadonlySet<number> = new Set([9, 32]);
/** custom (owner 2026-12-08): the notes about the main's penya, said in a box too: those two and Summon's (16). */
export const PENYA_EVENTS: ReadonlySet<number> = new Set([9, 16, 32]);

/** custom (owner 2026-12-08): "You need 80,000 penya (VIP 1) for a minute of Advance Assist." */
function minuteNeed(vipLevel: number): string {
  return `You need ${penyaText(vipAssistMinuteCost(vipLevel))} penya${vipTag(vipLevel)} for a minute of Advance Assist.`;
}

/**
 * The line for an ASSIST_STATE note (the low byte the event, the high byte the place), or null for none. custom (owner
 * 2026-12-08, "Add the designated error messages when using this on their limits"): `mainVip`, the VIP level of the main
 * (who pays), puts its own price in the penya notes; null (the main's level not known) says only that the main's penya
 * was short, never a price read off the Assist's own letter.
 */
export function assistNoteText(note: number, mainVip: number | null = null): string | null {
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
    // custom (owner 2026-12-08): Advance Assist 3: ASSIST_EV_REFUSED_PENYA (the main's penya for the first minute)
    case 9:
      if (mainVip === null) return 'Your Assist could not be paired: your main did not have enough penya.';
      return vipAssistMinuteCost(mainVip) === 0 ? 'Your Assist could not be paired: not enough penya.'
        : `Your Assist could not be paired. ${minuteNeed(mainVip)}`;
    case 10: return `Your Assist was summoned (${penyaText(ASSIST_SUMMON_COST)} penya).`; // custom (owner 2026-12-08): its price
    case 11: return 'Summon is not ready yet.';
    case 12: return 'Summon refused: you or your Assist is dead.';
    case 13: return 'Summon refused: your Assist is busy.';
    case 14: return 'Summon refused: you have no Assist.';
    case 15: return `Summon is not allowed here${where}.`;
    // custom (owner 2026-12-08): ASSIST_EV_SUMMON_PENYA (the same price for every VIP level)
    case 16: return `Summon refused: you need ${penyaText(ASSIST_SUMMON_COST)} penya to summon your Assist.`;
    case 20: return 'Your Assist came along.';
    case 21: return `Your Assist was left behind${where}.`;
    case 22: return 'Your Assist died and went back to town. Summon it when ready.';
    case 30: return 'Your Assist is no longer paired: the other side left.';
    case 31: return 'Your Assist is no longer paired.';
    // custom (owner 2026-12-08): Advance Assist 3: ASSIST_EV_UNPAIRED_PENYA (the main could not pay the next minute)
    case 32:
      if (mainVip === null) return 'Your Assist logged out: your main did not have enough penya for the next minute.';
      return vipAssistMinuteCost(mainVip) === 0 ? 'Your Assist logged out: you ran out of penya.'
        : `Your Assist logged out: you ran out of penya. ${minuteNeed(mainVip)}`;
    default: return null;
  }
}

/** custom (owner 2026-12-07): the quick buttons and task bar entries: Assist Skill 1-3, Rebuff All, Heal Now, ... */
export type AssistQuick = 'skill1' | 'skill2' | 'skill3' | 'rebuff' | 'heal' | 'resurrect' | 'follow' | 'summon';
export const ASSIST_QUICKS: readonly AssistQuick[] = ['skill1', 'skill2', 'skill3', 'rebuff', 'heal', 'resurrect', 'follow', 'summon'];

/** custom (owner 2026-12-07): a quick button or task bar entry as drawn: greyed (and why), faded, its cooldown. */
export interface AssistQuickState {
  name: string;
  /** The skill drawn on it (Assist Skill 1-3, Heal Now, Resurrect), or null for the entry's own icon. */
  skill: number | null;
  greyed: boolean;
  /** The Assist is not logged in: greyed and faded. */
  faded: boolean;
  /** The tooltip: what it does, and why it is greyed. */
  tip: string;
  cooldown: { leftMs: number; totalMs: number } | null;
  /** custom (owner 2026-12-08): Advance Assist 3: its own icon now (Follow or Stay, the active mode's), if it changes. */
  icon?: string;
  /** custom (owner 2026-12-08): the mode it shows is on (Follow or Stay, while the Assist is in). */
  lit?: boolean;
}

export const NOT_LOGGED_TEXT = 'Your Assist is not logged in.';
export const WRONG_PASSWORD_FORGOT_TEXT = 'The remembered login was refused, so it is forgotten.';

/**
 * custom (owner 2026-12-07): the reason the Assist went off that forgets the remembered login: a wrong password only.
 * custom (owner 2026-12-08): Advance Assist 3: never "already logged in" (the password was right; the other session must
 * log out by itself).
 */
export function forgetsRememberedLogin(message: string | undefined): boolean {
  return message === errorText(ServerError.FLYFF_PASSWORD);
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
  /** custom (owner 2026-12-08): a line in a box (the game's message box), for the penya notes. */
  alert(text: string): void;
  /** custom (owner 2026-12-08): the main's VIP level (its authorization letter's, 0 for none): it pays the minutes. */
  vipLevel(): number;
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
  /** custom (owner 2026-12-07): the login going on keeps its hash once in the world (Remember password ticked). */
  private remember = false;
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
        // custom (owner 2026-12-07): a wrong password forgets the remembered login
        if (status === 'off' && forgetsRememberedLogin(message) && loadAssistLogin(storage(), this.mainPlayerId) !== null) {
          forgetAssistLogin(storage(), this.mainPlayerId);
          this.notice(WRONG_PASSWORD_FORGOT_TEXT);
        }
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

  /**
   * The window's Log in: the password goes to `LoginFlow` and is never kept. custom (owner 2026-12-07): with
   * `remember` the hash CERTIFY sends is kept once the Assist is in the world; without, any remembered login is forgotten.
   */
  login(account: string, password: string, remember = false): void {
    const name = account.trim();
    if (name === '' || password === '') { this.notice('Enter the support account and its password.'); return; }
    saveAssistAccount(storage(), this.mainPlayerId, name);
    // `hashPassword` sends a 32-character password as it is: such a one is never remembered
    this.remember = remember && password.length !== 32;
    if (remember && !this.remember) this.notice('A password of 32 characters cannot be remembered.');
    if (!remember) forgetAssistLogin(storage(), this.mainPlayerId);
    this.characters = [];
    this.statusText = '';
    this.session.login(name, password);
  }

  pick(playerId: number): void {
    this.session.pick(playerId);
  }

  /** custom (owner 2026-12-07): the remembered login's account, or null. */
  savedLogin(): string | null {
    return loadAssistLogin(storage(), this.mainPlayerId)?.account ?? null;
  }

  /** custom (owner 2026-12-07): "Log in as <account>": the remembered login, in one click. */
  loginSaved(): void {
    const saved = loadAssistLogin(storage(), this.mainPlayerId);
    if (saved === null) return;
    this.remember = true;
    this.characters = [];
    this.statusText = '';
    this.session.loginSaved(saved.account, saved.hash);
  }

  /** custom (owner 2026-12-07): Forget: the remembered login is removed. */
  forget(): void {
    forgetAssistLogin(storage(), this.mainPlayerId);
    this.remember = false;
    this.notice('The remembered login is forgotten.');
  }

  /** custom (owner 2026-12-07): the Setup tab's presets. */
  savePreset(name: string): boolean {
    const ok = savePreset(this.settings, name);
    if (ok) this.saved();
    else this.notice('Name the setup (the list holds 8).');
    return ok;
  }

  loadPreset(name: string): void {
    if (loadPreset(this.settings, name)) { this.pruneItems(); this.saved(); this.notice(`Setup "${name}" loaded.`); }
  }

  deletePreset(name: string): void {
    deletePreset(this.settings, name);
    this.saved();
  }

  /** custom (owner 2026-12-07): the Items tab's use of one of the Assist's items (never a wearable). */
  useItem(itemIndex: number): void {
    if (this.session.status === 'connected') this.driver.useItem(itemIndex);
  }

  /** custom (owner 2026-12-07): a quick button or task bar entry pressed. */
  quick(action: AssistQuick): void {
    if (this.session.status !== 'connected') { this.notice(NOT_LOGGED_TEXT); return; }
    switch (action) {
      case 'skill1': case 'skill2': case 'skill3': {
        const slot = action === 'skill1' ? 0 : action === 'skill2' ? 1 : 2, skill = this.settings.slots[slot];
        if (skill === 0) { this.notice(`Assist Skill ${slot + 1} is empty: choose its skill in the Advance Assist window.`); return; }
        this.driver.press(skill);
        return;
      }
      case 'rebuff': this.driver.rebuffAll(); return;
      case 'heal': this.driver.press(AssistSkill.HEAL, 'main'); return;
      case 'resurrect': this.driver.press(AssistSkill.RESURRECTION, 'main'); return;
      case 'follow':
        this.driver.stay = !this.driver.stay;
        this.notice(this.driver.stay ? 'Your Assist stays here.' : 'Your Assist follows you.');
        return;
      case 'summon': this.summon(); return;
    }
  }

  /** custom (owner 2026-12-07): how a quick button or task bar entry is drawn now. */
  quickState(action: AssistQuick, now = performance.now()): AssistQuickState {
    const names: Record<AssistQuick, string> = {
      skill1: 'Assist Skill 1', skill2: 'Assist Skill 2', skill3: 'Assist Skill 3', rebuff: 'Rebuff All', heal: 'Heal Now',
      resurrect: 'Resurrect', follow: this.driver.stay ? 'Stay' : 'Follow', summon: 'Summon Assist',
    };
    const slot = action === 'skill1' ? 0 : action === 'skill2' ? 1 : action === 'skill3' ? 2 : -1;
    const skill = action === 'heal' ? AssistSkill.HEAL : action === 'resurrect' ? AssistSkill.RESURRECTION
      : slot >= 0 ? this.settings.slots[slot as 0 | 1 | 2] || null : null;
    const skillName = skill === null ? '' : this.host?.data().skills.get(skill)?.name ?? '';
    const name = slot >= 0 && skillName !== '' ? `${names[action]}: ${skillName}` : names[action];
    // custom (owner 2026-12-08): Advance Assist 3: Follow/Stay names the mode on and what a press does; Summon its price
    const about = action === 'follow'
      ? (this.driver.stay ? 'Stay: your Assist stays where it is.\nPress to make it follow you.'
        : 'Follow: your Assist follows you.\nPress to make it stay here.')
      : action === 'summon' ? `Summon Assist: ${penyaText(ASSIST_SUMMON_COST)} penya.` : name;
    const icon = action === 'follow' ? (this.driver.stay ? 'Icon_AssistStay.png' : 'Icon_AssistFollow.png') : undefined;
    const state = (greyed: string, cooldown: AssistQuickState['cooldown'] = null): AssistQuickState =>
      ({ name, skill, greyed: greyed !== '', faded: false, tip: greyed === '' ? about : `${about}\n${greyed}`, cooldown, ...(icon === undefined ? {} : { icon }) });
    if (this.session.status !== 'connected' || this.session.assistBody() === undefined) {
      return { ...state(NOT_LOGGED_TEXT), faded: true };
    }
    if (action === 'summon') {
      const left = this.cooldownLeft(now), total = this.pair?.cooldownTotalSec ?? 0;
      const cooldown = left > 0 && total > 0 ? { leftMs: left * 1000, totalMs: total * 1000 } : null;
      return state(this.pair?.state !== 2 ? 'Your Assist is not paired yet.' : left > 0 ? 'Summon is not ready yet.' : '', cooldown);
    }
    const status = this.driver.status;
    if (status === 'Dead') return state('Your Assist is dead.');
    if (status === 'Left behind') return state('Your Assist is left behind: Summon it.');
    if (action === 'follow') return { ...state(''), lit: true };
    if (action === 'rebuff') return state(this.settings.buffs.some((b) => b.onMain || b.onSelf) ? '' : 'No buff is on in the Buffs tab.');
    if (skill === null) return state('Choose its skill in the Advance Assist window.');
    const facts = this.driver.facts(skill);
    if (facts === undefined) return state(`Your Assist has not learned ${skillName || 'it'}.`);
    const cd = this.driver.cooldown(skill);
    const cooldown = cd.leftMs > 0 && cd.totalMs > 0 ? cd : null;
    const own = this.session.assistBody()?.own();
    if (own !== undefined && own.mp < facts.reqMp) return state(`Not enough MP (${facts.reqMp}).`, cooldown);
    if (own !== undefined && own.fp < facts.reqFp) return state(`Not enough FP (${facts.reqFp}).`, cooldown);
    return state('', cooldown);
  }

  /** The window's Log out. custom (owner 2026-12-08): `message`, why (the World stopped it for penya). */
  logout(message?: string): void {
    if (this.session.status !== 'off') this.host?.mainSession.sendAssistUnbind();
    this.session.logout(message);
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

  /** A line for the window and the main's chat, once (both sessions hear the World's notes); false when said just now. */
  notice(text: string): boolean {
    const now = performance.now();
    if (text === this.lastNotice.text && now - this.lastNotice.at < SAME_NOTICE_MS) return false;
    this.lastNotice = { text, at: now };
    this.notices.push(text);
    if (this.notices.length > MAX_NOTICES) this.notices.splice(0, this.notices.length - MAX_NOTICES);
    this.host?.say(text);
    this.version++;
    return true;
  }

  private entered(character: CharacterSummary): void {
    this.characters = [];
    this.settings = loadAssistSettings(storage(), character.playerId);
    if (this.pruneItems()) saveAssistSettings(storage(), character.playerId, this.settings); // custom (owner 2026-12-08)
    // custom (owner 2026-12-07): Remember password ticked: the account and the hash CERTIFY sent, never the password
    const login = this.remember ? this.session.rememberable() : undefined;
    if (login !== undefined) saveAssistLogin(storage(), this.mainPlayerId, login);
    const body = this.session.assistBody();
    if (body !== undefined) {
      body.onOwnSkill = (skill) => this.driver.skillOk(skill);
      // custom (owner 2026-12-08): a cast is done once sent; the skill use's own refusals are said
      body.onSkillSent = (skillIndex) => this.driver.skillSent(skillIndex);
      body.onSkillText = (id) => this.driver.skillText(id);
      body.onSkillRefused = (skillIndex) => this.driver.skillRefused(skillIndex);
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
    // custom (owner 2026-12-08): the penya notes with the price of the main's VIP level. Both sessions of this page hear
    // them (the World tells both sides), and both are the main's player's: the Assist's copy says the same line (the
    // main's level, never the Assist's own letter), so it is said once
    const text = state.note !== 0 && (before === undefined || before.note !== state.note || before.state !== state.state
      || before.withMain !== state.withMain || state.cooldownLeftSec > before.cooldownLeftSec)
      ? assistNoteText(state.note, this.host?.vipLevel() ?? null) : null;
    const event = assistNoteEvent(state.note);
    // custom (owner 2026-12-08, "Add the designated error messages when using this on their limits"): a penya note in a box
    // too, where a player busy elsewhere (or with the chat folded) sees it
    if (text !== null && this.notice(text) && PENYA_EVENTS.has(event)) this.host?.alert(text);
    // custom (owner 2026-12-08): Advance Assist 3: no penya for the first minute or the next: the Assist logs out, saying why
    // (the window's login view shows it as its status line)
    if (text !== null && PENYA_LOGOUT_EVENTS.has(event) && this.session.status !== 'off') this.logout(text);
    this.version++;
  }

  /** custom (owner 2026-12-08): Advance Assist 3: the Items tab's rows of items the Assist cannot use are dropped. */
  private pruneItems(): boolean {
    const props = this.host?.data().itemProps;
    if (props === undefined) return false;
    return pruneItemRows(this.settings, (itemIndex) => assistItemUsable(props.get(itemIndex)));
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
