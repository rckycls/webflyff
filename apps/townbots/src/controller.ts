// One bot's life in the world: its body, its role (given by its home region's planner, switched when its time is up),
// its refusals, its gear put on as it enters, its renames (a Scroll of Name Change every 5-7 hours) and the safety net.
// The runner logs it in and steps it. The planner and the books know a bot by its account: its name changes.
import type { InventoryItem, Vec3 } from '@flyffweb/protocol';
import { encodeDuelNo, encodePVendorClose, encodePVendorOpen, encodeRefuse, encodeRegisterPVendorItem } from '@flyffweb/protocol';
import { AutoPlay } from '@flyffweb/client/src/world/autoplay/controller';
import { defaultSettings } from '@flyffweb/client/src/world/autoplay/settings';
import { canToggleSit, useMotion } from '@flyffweb/client/src/world/motion/motionRules';
import { MotId } from '@flyffweb/client/src/world/motion/motionTable';
import { ActMsg, ObjSta, ObjStaF } from '@flyffweb/client/src/world/sim/constants';
import { isDie } from '@flyffweb/client/src/world/WorldState';
import type { Mover, WorldChanges } from '@flyffweb/client/src/world/WorldState';
import { isFrozen } from '@flyffweb/client/src/world/gmModes';
import { fightsPlain, typeLine, typingStyle } from './persona';
import type { TypingStyle } from './persona';
import type { BotBody } from './body';
import { RealPlayerClaims } from './claims';
import { AutoPlayFeed, headlessHooks, leaveClaimedFocus } from './hooks';
import type { PartyHooks } from './hooks';
import { PartyMembers, PartySkills, PublicParty, acceptsInvite, pickPartner, supportSkills } from './party';
import { LinePicker, Reactor, ShoutFullWatch, TalkTimer, chatLang, isBigRank, langLines, repliesFor, shoutLine } from './talk';
import type { PartyBook, PartyMate } from './party';
import { ignName } from './names';
import type { BotNames } from './names';
import { Refusals } from './refusals';
import { RenameTimer, mayRename } from './rename';
import { ReviveWatch } from './revive';
import { pickCombatSkills } from './combat';
import type { Gear } from './combat';
import { FIXED_FALLBACK_MS, FIXED_ROLE, HUNT_FALLBACK_MS, HuntRecovery, StandRole, TrapEscape, VendorRelog, autoPlayWorlds, fixedDuration, homeItem, needsArrival, fallbackMs, vendorBreakMs } from './fixedRoles';
import { RolePlanner } from './roles';
import { FarmRole, SpotBook, favouriteSpot } from './roles/farm';
import type { FarmPlan } from './roles/farm';
import { EntryWalk } from './roles/entry';
import { GiantRole } from './roles/giants';
import type { PlaceBook } from './roles/places';
import { ShopRole } from './roles/shop';
import { nextShopSpot, nextTitle, pricesInNines, runPrices, vendorGreed } from './roles/vendorPlay';
import { AfkRole, UpgradeRole, WanderRole } from './roles/town';
import type { TownHabits } from './roles/town';
import { TownTripRole, planTrip } from './roles/trip';
import { areaOf } from './habits/areas';
import { WATCH_M, pickRoute } from './roles/route';
import type { FarmControl, RoleIo, RoleRunner, WalkStyle } from './roles/types';
import { groundDistance } from './roles/types';
import type { Talker } from './conversations';
import { SafetyNet } from './safety';
import { gearToEquip } from './setup';
import type { TownGraph } from './townGraph';
import { supplyCounts } from './stock';
import type { BotSpec, Region, Role, Spot, TownBotsSettings } from './settings';
import { Hunter } from './hunt/hunter';
import { MonsterBook } from './hunt/monsters';
import type { HabitGate } from './habits/gate';
import { moodOf, traitsOf, withMood } from './traits';
import type { Traits } from './traits';

/** A Blinkwing that brought no world change is used again after this long (ms): its cast, the loading. */
const ARRIVE_RETRY_MS = 30_000;
/** A hunter going home waits this long for its Blinkwing's cast before it walks to a town place (ms). */
const HOME_CAST_MS = 15_000;
/** A party's leader invites a mate within this of it (m)... */
const INVITE_RANGE_M = 25;
/** ...at most this often (ms). */
const INVITE_EVERY_MS = 20_000;
/** A support heals a member under this share of its HP (%), and itself under SELF_HEAL_BELOW. */
const PARTNER_HEAL_BELOW = 70;
const SELF_HEAL_BELOW = 50;
/** A shouter checks its Full Shout this often (ms). */
const FULL_SHOUT_CHECK_MS = 10 * 60_000;
/** A Vietnamese speaker talks when a player is within this (m). */
const TALK_NEAR_M = 20;
/** Gear sent by ITEM_SEND_TBL reaches the bag a moment after entering: it is put on this long after (ms). */
const EQUIP_AFTER_MS = 8_000;
/** The friendly motions of the Motion window a wandering bot plays (tilt head, nod, shake head, parade rest, attention). */
const FRIENDLY_MOTIONS: readonly number[] = [5, 6, 7, 9, 10];
/** 2026-12-09 (part 2): a hunter with a wand, staff or bow in hand (`IK3_*`) steps back from a monster in its face. */
const RANGED_KINDS: ReadonlySet<number> = new Set([6, 7, 12]);
/** Auto Play's ready slots (`farmSettings` keeps four). */
const MAX_READY_SKILLS = 4;

/** What the controllers of one region's bots share (`botNames`, `fighting`, `random` and `log`: every bot's). */
export interface BotWorld {
  settings: TownBotsSettings;
  /** The bot's home region: its places and role targets. */
  region: Region;
  planner: RolePlanner;
  spots: SpotBook;
  /** The town places (and shop spots) the region's bots hold. */
  places: PlaceBook;
  /** 2026-11-26: the waiting spots by the tower's NPC, one book for the program's tower bots of every floor. */
  entrySpots?: PlaceBook;
  /** Every bot's live name: bots never talk to bots, and never count as players. */
  botNames: BotNames;
  /** The town's clear walks, for crossing town place to place. */
  town: TownGraph;
  /** 2026-11-24: the roster's parties (this program's bots). */
  parties: PartyBook;
  /** False once any bot's safety net tripped: nobody farms. */
  fighting: { allowed: boolean };
  random: () => number;
  log: (line: string) => void;
  /** 2026-12-09 (bot service): tells the manager (through the worker) of a death, once a death, or a bot stuck. */
  report?: (account: string, kind: 'died' | 'stuck', detail: string) => void;
  /** 2026-12-09 (part 2): the monsters the hunters hold (one book per worker; made on first use when none is given). */
  monsters?: MonsterBook;
  /** 2026-12-09 (part 2): the habit book the bots ask (the manager's, through the worker); none without the behaviour settings. */
  habits?: HabitGate;
}

/** One side of a party invite (ADDPARTYMEMBER takes both back). */
type PartySide = Parameters<NonNullable<BotBody['session']>['sendAddPartyMember']>[0];

export class BotController {
  private runner: RoleRunner | undefined;
  private equipAt: number | null = null;
  private feed: AutoPlayFeed | undefined;
  private readonly refusals: Refusals;
  private readonly safety: SafetyNet;
  private elsewhereSaid = false;
  /** When the region's Blinkwing may be used again. */
  private arriveAt = 0;
  /** The walk into the region's world, for a region with an `entry`. */
  private entryWalk: EntryWalk | undefined;
  private readonly revive = new ReviveWatch();
  /** The role ended with a death: the next one is a switch. */
  private afterDeath = false;
  private readonly rename: RenameTimer;
  /** 2026-11-24: a hunter's failed hunts in a row (two: home first). */
  private readonly hunts = new HuntRecovery();
  /** 2026-11-24: a town walk said the bot is trapped (`RoleIo.trapped`), and when it last took a Blinkwing out. */
  private trappedNow = false;
  private readonly trap = new TrapEscape();
  /** 2026-11-24 (owner): how it types (a capital first letter or not, its own endings), from its key. */
  private readonly typing: TypingStyle;
  /** 2026-11-24: its party in the game, and when its leader last invited each mate (by account). */
  private readonly party = new PartyMembers();
  private readonly invitedAt = new Map<string, number>();
  /** 2026-12-02: a roster party's bot: its party public while it leads it, and Party Finder joiners taken out. */
  private readonly publicParty: PublicParty | undefined;
  /** 2026-12-02 (owner: bot parties high level, using party skills): its party advanced, and its skills while it leads it. */
  private readonly partySkills: PartySkills | undefined;
  /** 2026-12-09: where the vendor opened last (its own spot, or where it moved), its title, and its runs so far. */
  private shopAt: Vec3 | undefined;
  private shopTitle: string | undefined;
  private shopRuns = 0;
  /** 2026-11-24: when a sold-out vendor last relogged for its restock. */
  private readonly relogs = new VendorRelog(Date.now());
  /** When a party's leader next looks for its mates in view (ms). */
  private inviteScanAt = 0;
  /**
   * Set by the program: the bot leaves the game and logs in again a little later (a vendor's restock, an item send, is
   * handed over at a login).
   */
  relog: (() => void) | undefined;
  /** 2026-11-24: a Vietnamese speaker's small talk, and when a shouter next checks its Full Shout. */
  private readonly talkTimer: TalkTimer;
  private readonly talkLines: LinePicker;
  private fullShoutAt = 0;
  /** 2026-11-25: its own language's shouts and small talk, its death and kill lines (one a minute), and the captain/boss kills not yet reacted to. */
  private readonly langShouts: LinePicker;
  private readonly reactor: Reactor;
  private bigKills = 0;
  private deathSaid = false;
  /** 2026-12-09: this death was reported to the manager (`BotWorld.report`). */
  private deathReported = false;
  private readonly shoutFull = new ShoutFullWatch(() => Date.now());
  private noScrollSaid = false;
  /**
   * 2026-12-09 (part 2): its own traits (`traitsOf`) in this session's mood, with the behaviour settings; none without
   * them (Auto Play hunts, as before).
   */
  readonly traits: Traits | undefined;
  /** 2026-12-09 (part 2): its Hunter now (for a break, its level-ups). */
  private hunter: Hunter | undefined;
  /** 2026-12-09 (part 2): how it walks, from its traits (with the behaviour settings): hops, stops, watching a fight. */
  private readonly walkStyle: WalkStyle | undefined;

  constructor(readonly body: BotBody, private readonly w: BotWorld) {
    const account = body.spec.account;
    if (w.botNames.nameOf(account) === undefined) w.botNames.set(account, body.spec.name);
    const behaviour = w.settings.behaviour;
    this.traits = behaviour === undefined ? undefined : withMood(traitsOf(account, behaviour), moodOf(behaviour, w.random));
    this.walkStyle = this.traits === undefined || behaviour === undefined ? undefined
      : { hopsPerMin: this.traits.hopsPerMin, pausesPerMin: this.traits.pausesPerMin, watchSec: behaviour.habits.watchSec, watch: () => this.fightNear(WATCH_M) };
    // 2026-11-27: the party's movers are stepped by the bot's rules, as its own and its target (`botSteps`)
    body.stepsAlso = (m) => {
      const playerId = m.added.player?.playerId;
      return playerId !== undefined && this.party.has(playerId);
    };
    this.rename = new RenameTimer(w.random, () => Date.now(), body.spec.renameSoon);
    this.talkTimer = new TalkTimer(w.random, () => Date.now(), w.settings.talk?.lineWaitSeconds);
    this.talkLines = new LinePicker(w.random);
    this.langShouts = new LinePicker(w.random);
    this.reactor = new Reactor(w.random, () => Date.now(), (line) => this.say('nearby', typeLine(line, this.typing, w.random)));
    this.typing = typingStyle(account, body.spec.lang);
    const session = () => body.session;
    this.refusals = new Refusals({
      partyNo: (leaderId, memberId) => session()?.sendPartyMemberCancel(leaderId, memberId, 0),
      tradeNo: (askerId) => session()?.sendConfirmTradeCancel(askerId),
      duelNo: (asker, party) => session()?.sendVendor(encodeDuelNo(asker, party)),
      friendNo: (askerId) => session()?.sendFriendCancel(askerId),
      coupleNo: () => session()?.sendVendor(encodeRefuse()),
      whisper: (to, text) => { try { session()?.sendChat('whisper', text, to); } catch { /* a name the chat cannot take */ } },
    }, repliesFor(w.settings.replies, w.settings.talk, body.spec.lang), w.random, () => Date.now(), {
      ownName: () => this.name,
      isBot: (other) => w.botNames.has(other),
      ofObject: (id) => body.nameOf(id),
      ofPlayer: (id) => body.nameOfPlayer(id),
    });
    if (body.spec.party !== undefined) {
      // (owner 2026-12-02: a player who joins from the Party Finder is kept, only noted in the log)
      this.publicParty = new PublicParty({
        setPublic: (on) => session()?.sendPartyPublic(on),
        joined: (name) => w.log(`${this.name}: ${name} joined its party from the Party Finder (kept)`),
      }, () => Date.now(), {
        ownPlayerId: () => body.self()?.added.player?.playerId,
        ownName: () => this.name,
        isBot: (other) => w.botNames.has(other),
      });
      this.partySkills = new PartySkills({
        changeTroup: (name) => {
          w.log(`${this.name} makes its party an advanced party: ${name}`);
          session()?.sendChangeTroup(name);
        },
        useSkill: (skill) => session()?.sendPartySkillUse(skill),
      }, w.settings.talk?.partyNames?.[body.spec.party], w.random, () => Date.now(), () => body.self()?.added.player?.playerId,
      (line) => w.log(`${this.name}: ${line}`));
    }
    this.safety = new SafetyNet((why) => {
      w.log(`${this.name}: ${why}`);
      w.fighting.allowed = false;
    });
    body.onMessage = (objectId, message) => {
      if (message.type === 'setPlayerName') this.renamed(message.playerId, message.name);
      this.party.onMessage(message);
      this.publicParty?.onMessage(message);
      this.partySkills?.onMessage(message);
      this.shoutFull.onMessage(message);
      // an invite from its own party's leader is taken; every other one is refused, as before
      if (!(message.type === 'partyRequest' && this.takeInvite(message.leaderName, message.leader, message.member))) this.refusals.onMessage(objectId, message);
      this.feed?.onMessage(objectId, message);
    };
    body.onChanges = (changes) => {
      this.countBigKills(changes);
      this.feed?.onChanges(changes);
      const own = body.own();
      if (own !== undefined) this.safety.onOwn({ level: own.level, exp: Number(own.exp) });
    };
    body.onOwnSkill = (skill) => this.feed?.onOwnSkill(skill);
    body.onEntered = () => this.begin();
    body.onTransition = () => this.end();
  }

  /** The bot's name as the game shows it now. */
  get name(): string { return this.w.botNames.nameOf(this.key) ?? this.body.spec.name; }

  /** What the planner and the books know the bot by: its account (its name changes). */
  private get key(): string { return this.body.spec.account; }

  /** Every rules step: the body's, with the role's where the screen steps Auto Play (before the attack loop). */
  step(): void {
    this.body.step(() => this.roleStep());
  }

  private roleStep(): void {
    const body = this.body;
    if (!body.playing) return;
    const now = Date.now();
    // in its region's world, or on its way back there (a death in a hunting ground of its own world wakes the bot in a
    // town of another: the region's Blinkwing brings it back, as a player comes back); with no Blinkwing it stands still
    const arrival = body.worldId() === this.w.region.world ? 'here' : needsArrival(this.w.region, body.worldId(), new Set([...this.bag().values()].map((it) => it.itemId)));
    if (arrival === 'here') this.dropEntryWalk();
    if (arrival === 'entry') {
      this.entryStep(now);
      return;
    }
    if (arrival !== 'here') {
      if (arrival === 'use' && now >= this.arriveAt) {
        const wing = [...this.bag().values()].find((it) => it.itemId === this.w.region.arriveItem);
        if (wing !== undefined) {
          body.session?.sendUseItem(wing.objectId);
          this.w.log(`${this.name}: a Blinkwing back to its hunting ground`);
        }
        this.arriveAt = now + ARRIVE_RETRY_MS;
      } else if (arrival === 'stuck' && !this.elsewhereSaid) {
        this.w.log(`${this.name} is in world ${body.worldId()}, not its region's ${this.w.region.world}, with no way back: it stands still`);
        this.elsewhereSaid = true;
      }
      return;
    }
    // dead, wherever and whatever its role: the role ends, the bot is revived at the lodestar (again while it stays
    // dead), and takes its next role from there once alive
    const self = body.self();
    const dead = self !== undefined && isDie(self);
    if (this.revive.tick(dead, now)) {
      body.session?.sendRevivalToLodestar();
      this.revived();
    }
    if (!dead) {
      this.deathSaid = false;
      this.deathReported = false;
    }
    if (dead) {
      if (!this.deathSaid) {
        this.deathSaid = true;
        this.reactor.react('death', this.w.settings.talk, body.spec.lang);
      }
      if (this.runner !== undefined) {
        if (this.runner instanceof FarmRole) this.hunts.ended(0, true);
        this.runner.stop();
        this.runner = undefined;
        this.afterDeath = true;
      }
      return;
    }
    if (this.equipAt !== null && now >= this.equipAt) {
      this.equipAt = null;
      this.putOnGear();
    }
    this.renameStep();
    this.inviteMates(now);
    this.publicParty?.step();
    // 2026-12-02: its party's skills while it hunts at its spot (Link Attack only while it fights)
    const hunt = this.runner instanceof FarmRole ? this.runner : undefined;
    this.partySkills?.step(hunt?.hunting() === true, hunt?.busy() === true);
    this.talkStep(now);
    if (!this.w.fighting.allowed && this.runner?.role === 'farming') {
      this.runner.stop();
      this.runner = undefined;
      this.w.planner.drop(this.key, 'farming');
    }
    if (this.runner === undefined) {
      this.nextRole(this.afterDeath);
      this.afterDeath = false;
      return;
    }
    if (this.runner.tick() === 'done') this.nextRole(true);
    if (this.trappedNow) {
      this.trappedNow = false;
      this.escapeTrap();
    }
  }

  /** Revived at the lodestar: in the log each time, to the manager once a death. */
  private revived(): void {
    this.w.log(`${this.name} died: revived at the lodestar`);
    if (this.deathReported) return;
    this.deathReported = true;
    this.w.report?.(this.body.spec.account, 'died', 'revived at the lodestar');
  }

  /** 2026-12-09 (bot service): the role it is at now ('' between roles). */
  role(): string {
    return this.runner?.role ?? '';
  }

  /** 2026-12-09 (bot service): its role is mid-fight (a logout waits for it to end). */
  fighting(): boolean {
    return this.runner?.busy() === true;
  }

  /** The walk in is over (in its world, dead, or out of the world): its waiting spot is free again. */
  private dropEntryWalk(): void {
    this.entryWalk?.dispose();
    this.entryWalk = undefined;
  }

  /** In another world than its region's, which is reached on foot: revived when dead, else the walk in (`EntryWalk`). */
  private entryStep(now: number): void {
    const body = this.body, entry = this.w.region.entry, session = body.session;
    if (entry === undefined || session === undefined) return;
    const self = body.self();
    const dead = self !== undefined && isDie(self);
    if (this.revive.tick(dead, now)) {
      session.sendRevivalToLodestar();
      this.revived();
    }
    if (!dead) this.deathReported = false;
    if (dead) {
      this.dropEntryWalk();
      return;
    }
    const spots = this.w.entrySpots;
    const aside = spots === undefined ? undefined : { take: (candidates: readonly Vec3[]) => spots.take(this.key, candidates, this.w.random), release: () => spots.release(this.key) };
    this.entryWalk ??= new EntryWalk(entry, this.io(), session, () => body.own()?.gold ?? 0, aside);
    this.entryWalk.step();
  }

  /**
   * No walk gets the bot out of where it stands (2026-11-24, the first run of 120: bots left on fenced grass by the
   * bridge since round 2, every walk "stuck" within 20 s of the log-in): it takes its town's Blinkwing (every bot holds 3),
   * at most every 10 minutes, waits for the cast, and starts its role again from where it lands.
   */
  private escapeTrap(): void {
    const itemId = homeItem(this.w.region);
    const wing = itemId === undefined ? undefined : [...this.bag().values()].find((it) => it.itemId === itemId && it.count > 0);
    const answer = this.trap.ask(Date.now(), wing !== undefined);
    if (answer === 'wait') return;
    const pos = this.body.self()?.act.body.pos;
    const at = pos === undefined ? 'its place' : `${Math.round(pos[0])},${Math.round(pos[2])}`;
    if (answer === 'none' || wing === undefined) {
      this.w.log(`${this.name}: trapped at ${at} (no walk gets out) and no Blinkwing: refill`);
      this.w.report?.(this.body.spec.account, 'stuck', `trapped at ${at} (no walk gets out) and no Blinkwing`);
      return;
    }
    this.body.session?.sendUseItem(wing.objectId);
    this.w.log(`${this.name}: trapped at ${at} (no walk gets out): a Blinkwing home`);
    this.w.report?.(this.body.spec.account, 'stuck', `trapped at ${at} (no walk gets out): a Blinkwing home`);
    this.runner?.stop();
    this.w.spots.release(this.key);
    this.w.places.release(this.key);
    this.releaseField();
    this.feed = undefined;
    const castUntil = Date.now() + HOME_CAST_MS;
    this.runner = { role: 'afk', tick: () => (Date.now() < castUntil ? 'running' : 'done'), busy: () => false, stop: () => {} };
  }

  /** What the bot holds of `ids` (not worn), while it is in the world. */
  supplies(ids: readonly number[]): Record<number, number> | undefined {
    const own = this.body.own();
    if (!this.body.playing || own === undefined || own.inventory === null) return undefined;
    const worn = new Set(own.equipmentObjectIds);
    return supplyCounts(new Map([...own.inventory].filter(([id]) => !worn.has(id))), ids);
  }

  /** The bot left the world (or is changing worlds): its role ends and is free. */
  end(sessionOver = false): void {
    // a new session: the server gives the party again (a world change keeps it)
    if (sessionOver) {
      this.party.ids = [];
      this.publicParty?.reset();
      this.partySkills?.reset();
    }
    this.runner?.stop();
    this.runner = undefined;
    this.feed = undefined;
    this.w.spots.release(this.key);
    this.w.places.release(this.key);
    this.dropEntryWalk();
    this.w.planner.release(this.key);
    this.releaseField();
  }

  private begin(): void {
    this.elsewhereSaid = false;
    this.equipAt = Date.now() + EQUIP_AFTER_MS;
    // the name it has in the game (it may have renamed itself before the program last started)
    const self = this.body.self();
    if (self !== undefined && self.name !== '') this.w.botNames.set(this.key, self.name);
    const own = this.body.own();
    if (own !== undefined) this.safety.start({ level: own.level, exp: Number(own.exp) });
  }

  /** Its rename when one is due: a Scroll of Name Change from the bag, with a new name; a refused one is tried again. */
  private renameStep(): void {
    if (!mayRename(this.body.spec)) return;
    const scrollId = this.w.settings.items.renameScroll, words = this.w.settings.names;
    if (scrollId === undefined || words === undefined) return;
    const timer = this.rename;
    if (timer.waiting()) {
      if (timer.overdue()) {
        this.w.log(`${this.name}: the new name was refused (taken?)`);
        timer.failed();
      }
      return;
    }
    if (!timer.due()) return;
    const scroll = [...this.bag().values()].find((it) => it.itemId === scrollId && it.count > 0);
    if (scroll === undefined) {
      if (!this.noScrollSaid) this.w.log(`${this.name}: no Scroll of Name Change to rename with: refill`);
      this.noScrollSaid = true;
      timer.failed();
      return;
    }
    this.noScrollSaid = false;
    const name = ignName(words, this.w.random);
    this.body.session?.sendQuerySetPlayerName(scroll.objectId, name);
    timer.sent();
  }

  /** A player was renamed: when it is this bot, its new name is known to every bot. */
  private renamed(playerId: number, name: string): void {
    if (playerId !== this.body.self()?.added.player?.playerId) return;
    const before = this.name;
    this.w.botNames.set(this.key, name);
    this.rename.answered();
    this.w.log(`${before} renamed itself ${name}`);
  }

  /** The bag by object id, without what is worn. */
  private bag(): ReadonlyMap<number, InventoryItem> {
    const own = this.body.own();
    if (own === undefined || own.inventory === null) return new Map();
    const worn = new Set(own.equipmentObjectIds);
    return new Map([...own.inventory].filter(([id]) => !worn.has(id)));
  }

  private putOnGear(): void {
    const own = this.body.own();
    if (own === undefined || own.inventory === null) return;
    // never what it sells (a vendor's rare weapons and armour are gear too)
    const selling = new Set(this.stockList().map((s) => s.itemId));
    const gear = this.w.settings.items.gear.filter((id) => !selling.has(id));
    for (const objectId of gearToEquip(own.inventory, own.equipmentObjectIds, gear)) {
      this.body.session?.sendEquipItem(objectId, -1);
    }
  }

  /** A role for the bot: its first (`switching` false) or the next one; one it cannot start now falls back to wandering. */
  private nextRole(switching: boolean): void {
    const { planner } = this.w;
    const last = this.runner;
    this.runner?.stop();
    this.w.spots.release(this.key);
    this.w.places.release(this.key);
    this.releaseField();
    this.feed = undefined;
    const own = this.body.spec.role;
    if (own !== undefined) {
      if (own === 'hunter' && last instanceof FarmRole && this.hunts.ended(last.farmedMs(), false) === 'home') this.goHome();
      // 2026-12-09 (part 2): with the behaviour settings a hunter's roles go trip, farming, trip...: a town trip after it
      // enters and after each hunt (a death or a walk home: farming as before)
      else if (own === 'hunter' && this.w.settings.behaviour !== undefined && (last instanceof FarmRole || (last === undefined && !switching))) this.townTrip();
      // 2026-11-25 (final review): a giant hunter whose walks out got stuck twice in a row (`GiantRole.stuck`) goes home too
      else if (own === 'giants' && last instanceof GiantRole && last.stuck()) this.goHome('two walks out to giants got stuck');
      else if (own === 'vendor' && last instanceof ShopRole) this.vendorAfter(last);
      else this.nextFixedRole(own);
      return;
    }
    let role: Role = switching ? planner.switchRole(this.key, this.body.spec.group) : planner.assign(this.key, this.body.spec.group);
    let runner = this.make(role);
    if (runner === undefined) {
      // a spot taken (every field or shop spot in use) is for now only: another role this time; no fighting is for good
      if (role === 'farming' && !this.w.fighting.allowed) planner.drop(this.key, 'farming');
      role = planner.switchRole(this.key, this.body.spec.group);
      runner = this.make(role) ?? new WanderRole(this.w.region.places.town, this.io(), () => planner.remaining(this.key), FRIENDLY_MOTIONS, this.townHabits());
    }
    this.runner = runner;
    this.w.log(`${this.name}: ${runner.role}`);
  }

  /** 2026-12-09 (part 2): a town trip of the behaviour's `tripStops` stops, of what the region has (`planTrip`). */
  private townTrip(): void {
    const b = this.w.settings.behaviour!.habits, places = this.w.region.places, io = this.io(), random = this.w.random;
    const stops = planTrip(places, b.tripStops[0] + Math.floor(random() * (b.tripStops[1] - b.tripStops[0] + 1)), random, b.browseShops);
    const npc = places.upgradeNpc, items = this.w.settings.items.upgrade;
    const upgrade = npc === undefined ? undefined : (): RoleRunner => new UpgradeRole(npc.pos, items, io, () => 60_000 + random() * 120_000);
    this.runner = new TownTripRole(stops, io, b, upgrade);
    this.w.log(`${this.name}: town trip (${stops.map((s) => s.kind).join(', ') || 'no stop'})`);
  }

  /**
   * A bot with a role of its own (2026-11-24) starts it again: for one run (a hunter walks home now and then); when it
   * cannot start (every spot taken, fighting off) it stands about for a while and tries again.
   */
  private nextFixedRole(own: NonNullable<BotSpec['role']>): void {
    const until = Date.now() + fixedDuration(own, this.w.random, this.w.settings.behaviour?.hunt.runMin);
    let runner = this.make(FIXED_ROLE[own], () => Math.max(0, until - Date.now()));
    if (runner === undefined) {
      const wait = Date.now() + fallbackMs(own);
      runner = new AfkRole(this.w.region.places.town, this.io(), () => Math.max(0, wait - Date.now()), this.townHabits());
    }
    this.runner = runner;
    this.w.log(`${this.name}: ${runner.role}`);
  }

  /**
   * A vendor's shop run ended (2026-11-24): its time up, it closes for a short break ("brb") and opens again with what it
   * holds; sold out, it relogs for its restock (at most every 30 minutes; in between it waits at its spot).
   */
  private vendorAfter(last: ShopRole): void {
    if (last.soldOut()) {
      if (this.relog !== undefined && this.relogs.soldOut(Date.now()) === 'relog') {
        this.w.log(`${this.name} sold out: it relogs for its restock`);
        this.runner = undefined;
        this.relog();
        return;
      }
      this.holdShopSpot();
      this.runner = new StandRole(() => Date.now(), FIXED_FALLBACK_MS);
      return;
    }
    // still selling: every 6 hours a break is a relog, for the restock written meanwhile
    if (this.relog !== undefined && this.relogs.atBreak(Date.now())) {
      this.w.log(`${this.name} relogs for its restock`);
      this.runner = undefined;
      this.relog();
      return;
    }
    this.holdShopSpot();
    this.runner = new StandRole(() => Date.now(), vendorBreakMs(this.w.random));
  }

  /** 2026-12-09: a vendor on a break keeps its spot (no vendor moving about takes it meanwhile). */
  private holdShopSpot(): void {
    if (this.shopAt !== undefined) this.w.places.take(this.key, [this.shopAt], () => 0);
  }

  /** What the bot sells: its own stock list (a vendor's `stock`), else the shop list, at their prices. */
  private stockList(): Array<{ itemId: number; price: number }> {
    const own = this.body.spec.stock, items = this.w.settings.items;
    return own === undefined ? items.shop : (items.vendorStock[own] ?? []).map(({ itemId, price }) => ({ itemId, price }));
  }

  /**
   * Two hunts in a row did not work out (2026-11-24; 2026-11-25: or a giant hunter's two walks out in a row got stuck, `why`):
   * the hunter takes its town's Blinkwing when it holds one, waits for the cast, and rests in town for a while before it
   * hunts again (where it stands, with no Blinkwing).
   */
  private goHome(why = 'two hunts did not work out'): void {
    const itemId = homeItem(this.w.region);
    const wing = itemId === undefined ? undefined : [...this.bag().values()].find((it) => it.itemId === itemId && it.count > 0);
    if (wing !== undefined) this.body.session?.sendUseItem(wing.objectId);
    const what = `${why}: ${wing === undefined ? 'no Blinkwing, rests here' : 'a Blinkwing home'}, then rests`;
    this.w.log(`${this.name}: ${what}`);
    this.w.report?.(this.body.spec.account, 'stuck', what);
    const now = Date.now(), castUntil = wing === undefined ? now : now + HOME_CAST_MS, restUntil = now + HUNT_FALLBACK_MS;
    const town = this.w.region.places.town, io = this.io(), habits = this.townHabits();
    let rest: AfkRole | undefined;
    this.runner = {
      role: 'afk',
      tick: () => {
        if (Date.now() < castUntil) return 'running';
        rest ??= new AfkRole(town, io, () => Math.max(0, restUntil - Date.now()), habits);
        return rest.tick();
      },
      busy: () => false,
      stop: () => rest?.stop(),
    };
  }

  private make(role: Role, runFor?: () => number): RoleRunner | undefined {
    const { settings, planner } = this.w;
    const spec = this.body.spec;
    const places = this.w.region.places;
    const io = this.io();
    const duration = runFor ?? ((): number => planner.remaining(this.key));
    switch (role) {
      case 'farming': {
        if (!this.w.fighting.allowed) return undefined;
        const only = spec.role === 'hunter' ? spec.spots : undefined;
        // a party hunts one field, with room for all its members
        const party = spec.party;
        // 2026-12-09 (part 2): with the behaviour settings a hunt goes to the bot's favourite field at the behaviour's odds
        const b = settings.behaviour;
        const favourite = party === undefined && b !== undefined && this.w.random() < b.hunt.favourite ? favouriteSpot(places.spots, this.key, spec.level, only) : undefined;
        const spot = party === undefined ? this.w.spots.take(this.key, spec.level, only, 1, favourite)
          : this.w.parties.spotFor(party, this.key, () => this.w.spots.take(`party:${party}`, spec.level, only, this.w.parties.size(party)));
        if (spot === undefined) return undefined;
        // 2026-12-09 (part 2): with the behaviour settings it hunts with the Hunter, roaming its field; a party's support
        // keeps Auto Play (its Support mode)
        const support = spec.support && party !== undefined;
        const hunts = settings.behaviour !== undefined && !support;
        const plan: FarmPlan = { potions: settings.items.potions, mpPotions: settings.items.mpPotions, fpPotions: settings.items.fpPotions, ...this.combatPlan(hunts),
          ...(support ? { support: this.supportPlan() } : {}) };
        const control = hunts ? () => this.huntControl(spot) : () => this.farmControl();
        // 2026-12-09 (part 2): a Hunter's field habits (breaks, sitting, emotes) through the habit book
        const habits = hunts && this.traits !== undefined && settings.behaviour !== undefined
          ? { habits: { traits: this.traits, b: settings.behaviour.habits, hunter: () => this.hunter } } : {};
        // 2026-12-09 (part 2): out and home along the route or one of its variants
        return new FarmRole(spot, pickRoute(places, spot.route, this.w.random), plan, io, control, duration, { roams: hunts, ...habits });
      }
      case 'giants': {
        if (!this.w.fighting.allowed) return undefined;
        const mine = spec.role === 'giants' && spec.spots !== undefined ? places.spots.filter((s) => spec.spots!.includes(s.id)) : places.spots;
        if (mine.length === 0) return undefined;
        // 2026-12-09 (part 2): with the behaviour settings the Hunter in giants mode (no gathers: no area skills)
        const hunts = settings.behaviour !== undefined;
        const plan: FarmPlan = { potions: settings.items.potions, mpPotions: settings.items.mpPotions, fpPotions: settings.items.fpPotions, ...this.combatPlan(hunts, false) };
        return new GiantRole(mine, this.w.spots, io, hunts ? this.huntControl(undefined, true) : this.farmControl(), duration, { routes: places.routes, pickRoute: (name) => pickRoute(places, name, this.w.random), plan, key: this.key });
      }
      case 'wandering':
        return new WanderRole(places.town, io, duration, FRIENDLY_MOTIONS, this.townHabits());
      case 'afk':
        return new AfkRole(places.town, io, duration, this.townHabits());
      case 'upgrading':
        return places.upgradeNpc === undefined ? undefined : new UpgradeRole(places.upgradeNpc.pos, settings.items.upgrade, io, duration);
      case 'shop': {
        // a vendor's own spot, or (2026-12-09, the vendor play settings) now and then another free one; else a shop spot
        // no other bot of the region holds or stands within 8 m of
        const play = settings.items.vendorPlay;
        const own = spec.role === 'vendor' && spec.shopSpot !== undefined ? places.shopSpots[spec.shopSpot] : undefined;
        let spot: Vec3 | undefined;
        if (own !== undefined) {
          const next = nextShopSpot({
            current: this.shopAt, own, spots: places.shopSpots, first: this.shopRuns === 0, move: play?.move ?? 0, free: play !== undefined,
            random: this.w.random, take: (candidates, random) => this.w.places.take(this.key, candidates, random),
          });
          spot = next.spot;
          if (next.moved) this.w.log(`${this.name}: moves its shop to ${Math.round(spot[0])},${Math.round(spot[2])}`);
          this.shopAt = spot;
        } else spot = io.pickPlace(places.shopSpots);
        this.shopRuns++;
        // its own stock and title (a vendor's); else the shop list and a title from the list, as before; with the vendor
        // play settings its own title first, now and then another of its stock list's, and its prices marked up
        const titles = spec.title === undefined ? (spec.stock !== undefined ? settings.items.vendorTitles?.[spec.stock] : undefined) ?? settings.items.shopTitles : [spec.title];
        let shopTitles = titles;
        if (play !== undefined && spec.role === 'vendor') {
          const choices = [...new Set([...titles, ...(spec.stock !== undefined ? settings.items.vendorTitles?.[spec.stock] ?? [] : [])])];
          this.shopTitle = nextTitle(this.shopTitle, choices, play.retitle, this.w.random);
          shopTitles = this.shopTitle === undefined ? [] : [this.shopTitle];
        }
        const shop = play === undefined ? this.stockList() : runPrices(this.stockList(), vendorGreed(this.key, play.markup), pricesInNines(this.key), this.w.random);
        return spot === undefined ? undefined : new ShopRole(spot, { shop, shopTitles }, io, duration);
      }
    }
  }

  /**
   * What the bot hunts with (2026-11-24): its learned attack skills and its own buffs (`pickCombatSkills`), by the
   * weapon in its hand; a Master or Hero (job 16 and up) may use any of its skills. 2026-12-09 (part 2): for the Hunter
   * (`withHunter`) every hunter has its skills (the Hunter mixes plain hits in itself), an area attack first when
   * `areas` (the behaviour's `areaSkills`).
   */
  private combatPlan(withHunter = false, areas = withHunter): { readySkills: number[]; buffs: number[] } {
    const own = this.body.own();
    const world = this.body.world(), self = world?.self();
    if (own === undefined) return { readySkills: [], buffs: [] };
    const hand = self === undefined || world === undefined ? null : world.handItem(self);
    const handed = hand === null ? undefined : this.body.data.itemProps.get(hand)?.handed;
    const areaSkills = areas ? this.w.settings.behaviour?.hunt.areaSkills : undefined;
    const pick = pickCombatSkills(own.skills, this.body.data.skills, own.level, { handed, ...this.gear(), ignoreLevel: own.job >= 16, ...(areaSkills === undefined ? {} : { areaSkills }) });
    if (withHunter) return { readySkills: [...pick.areas.slice(0, 1), ...pick.attacks].slice(0, MAX_READY_SKILLS), buffs: pick.buffs };
    // 2026-11-24 (owner): about 4 hunters in 10 fight with Auto Play's plain attacks only, the rest with their skills too
    return { readySkills: fightsPlain(this.key) ? [] : pick.attacks, buffs: pick.buffs };
  }

  /** Auto Play for this bot, with its feed of the world's events. */
  private farmControl(): FarmControl {
    // 2026-11-25: a monster a real player fights is left to them (claims, giants only), whatever Auto Play's own others check says
    const claims = new RealPlayerClaims((name) => this.w.botNames.has(name), () => this.body.world()?.nowMs() ?? 0);
    const hooks = headlessHooks(this.body, this.partyHooks(), claims);
    const play = new AutoPlay(hooks, defaultSettings());
    play.onError = (error) => this.w.log(`${this.name}: auto play: ${(error as Error).message}`);
    const feed = new AutoPlayFeed(play, this.body, claims);
    return {
      get farm() { return play.farm; },
      set farm(_value) { /* Auto Play's own */ },
      start: (settings) => {
        // a region reached on foot hunts in its own world: Auto Play blocks some for players (the mine's), not for the bots
        const open = autoPlayWorlds(this.w.region);
        play.settings = open === undefined ? settings : { ...settings, openWorlds: open };
        this.feed = feed;
        return play.start();
      },
      step: () => {
        play.step();
        leaveClaimedFocus(this.body, claims, () => hooks.disengage());
      },
      stop: (reason) => { play.stop(reason); this.feed = undefined; },
      fighting: () => play.farm === 'running' && (play.phase === 'fighting' || this.body.focus()?.targetId != null),
      seeking: () => play.farm === 'running' && play.phase === 'seeking',
      takeBigKills: () => { const n = this.bigKills; this.bigKills = 0; return n; },
    };
  }

  /**
   * 2026-12-09 (part 2): the Hunter for this bot (hunting without Auto Play), with its feed of the world's events: on
   * `spot`'s field (none: round where it starts, a giant hunter's), in giants mode for a giant hunter. Needs the
   * behaviour settings.
   */
  huntControl(spot?: Spot, giants = false): FarmControl {
    const behaviour = this.w.settings.behaviour!;
    const claims = new RealPlayerClaims((name) => this.w.botNames.has(name), () => this.body.world()?.nowMs() ?? 0);
    // 2026-12-10 (final review): its walks (roam, back off, kite, stop) sent as every bot walk (`botWalkTo`: DESTPOS, a
    // sitting bot stood up first); Auto Play's own hook keeps the screen's way, which the World is not told of
    const hooks = { ...headlessHooks(this.body, this.partyHooks(), claims), walkTo: (pos: Vec3) => this.body.walkTo(pos) };
    const monsters = this.w.monsters ??= new MonsterBook();
    const world = this.body.world(), self = world?.self();
    const hand = self === undefined || world === undefined ? null : world.handItem(self);
    const kind3 = hand === null ? undefined : this.body.data.itemProps.get(hand)?.kind3;
    const hunter = new Hunter(hooks, {
      key: this.key,
      level: () => this.body.own()?.level ?? this.body.spec.level,
      traits: this.traits!,
      ...(spot === undefined ? {} : { field: { center: spot.center, radius: spot.radius } }),
      giants,
      monsters,
      levelOf: (m) => this.body.data.movers.get((m as Mover).added.index)?.level ?? 0,
      ranged: kind3 !== undefined && RANGED_KINDS.has(kind3),
      areaSkills: behaviour.hunt.areaSkills,
      gatherFrom: behaviour.hunt.gatherFrom,
      leaderTarget: () => this.leaderTarget(),
      othersAt: () => this.otherBotsAt(),
    }, this.w.random);
    const feed = new AutoPlayFeed(hunter, this.body, claims);
    this.hunter = hunter;
    return {
      get farm() { return hunter.farm; },
      set farm(_value) { /* the Hunter's own */ },
      start: (settings) => {
        // a region reached on foot hunts in its own world (as Auto Play's `openWorlds`)
        const open = autoPlayWorlds(this.w.region);
        this.feed = feed;
        const started = hunter.start(open === undefined ? settings : { ...settings, openWorlds: open });
        if (!started) this.feed = undefined;
        return started;
      },
      step: () => {
        hunter.step();
        leaveClaimedFocus(this.body, claims, () => hooks.disengage());
      },
      stop: (reason) => { hunter.stop(reason); this.feed = undefined; },
      fighting: () => hunter.fighting(),
      seeking: () => hunter.seeking(),
      takeBigKills: () => { const n = this.bigKills; this.bigKills = 0; return n; },
    };
  }

  /** 2026-12-09 (part 2): its party leader's target, when the leader is another bot in view. */
  private leaderTarget(): number | null {
    const party = this.body.spec.party;
    const leader = party === undefined ? undefined : this.w.parties.leader(party);
    if (leader === undefined || leader === this.key) return null;
    const name = this.w.botNames.nameOf(leader), world = this.body.world();
    if (name === undefined || world === undefined) return null;
    for (const m of world.movers.values()) {
      if (m.kind === 'player' && !m.isSelf && m.name === name) return m.dest?.targetId ?? null;
    }
    return null;
  }

  /** 2026-12-09 (part 2): where the other bots in view stand (a hunter roams away from them). */
  private otherBotsAt(): Vec3[] {
    const out: Vec3[] = [];
    for (const m of this.body.world()?.movers.values() ?? []) {
      if (m.kind === 'player' && !m.isSelf && this.w.botNames.has(m.name)) out.push(m.act.body.pos as Vec3);
    }
    return out;
  }

  /**
   * A shout, the program's shout clock having picked this bot (2026-11-24): a Vietnamese speaker shouts its own lines.
   * False when it could not (not in the game, no lines).
   */
  shout(shouts: LinePicker, viShouts: LinePicker): boolean {
    const talk = this.w.settings.talk;
    if (talk === undefined || !this.body.playing) return false;
    const picked = shoutLine(talk, this.body.spec.lang, shouts, viShouts, this.langShouts);
    if (picked === undefined) return false;
    const line = typeLine(picked, this.typing, this.w.random);
    this.say('shout', line);
    this.w.log(`${this.name} shouts ${line}`);
    return true;
  }

  /** A shouter keeps its Full Shout on (every 10 minutes it looks); a Vietnamese speaker talks now and then. */
  private talkStep(now: number): void {
    const talk = this.w.settings.talk, spec = this.body.spec;
    if (talk === undefined) return;
    if (spec.shout && talk.fullShout !== undefined && now >= this.fullShoutAt) {
      this.fullShoutAt = now + FULL_SHOUT_CHECK_MS;
      this.keepFullShout(talk.fullShout);
    }
    const lines = spec.lang === 'vi' ? talk.viLines : langLines(talk, spec.lang, 'lines');
    if (lines.length > 0 && this.talkTimer.ready() && this.talkTimer.due(this.playerNear(TALK_NEAR_M))) {
      const line = this.talkLines.pick(lines);
      if (line !== undefined) this.say('nearby', typeLine(line, this.typing, this.w.random));
    }
  }

  /**
   * Its Full Shout on, from the bag when it is off (a shout then reaches the whole channel); the server refuses one more
   * while it is on, without taking the scroll.
   */
  private keepFullShout(itemId: number): void {
    if (this.shoutFull.on()) return;
    const scroll = [...this.bag().values()].find((it) => it.itemId === itemId && it.count > 0);
    if (scroll === undefined) return;
    this.body.session?.sendUseItem(scroll.objectId);
    this.w.log(`${this.name}: a Full Shout on`);
  }

  /**
   * A captain or boss the bot itself killed: the world's death event (attacker = the bot, victim a monster of those
   * ranks), not a fight that merely ended (a giant a real player claimed is let go without a kill).
   */
  private countBigKills(changes: WorldChanges): void {
    const world = this.body.world(), self = world?.self();
    if (world === undefined || self === undefined) return;
    for (const event of changes.combat) {
      if (event.kind !== 'death' || event.attackerId !== self.objectId) continue;
      const victim = world.movers.get(event.victimId);
      if (victim?.kind === 'monster' && isBigRank(this.body.data.movers.get(victim.added.index)?.rank ?? 0)) this.bigKills++;
    }
  }

  /** 2026-12-09 (part 2): the nearest real player (not a bot) fighting within `range` of the bot: where. */
  private fightNear(range: number): Vec3 | undefined {
    const world = this.body.world(), self = world?.self();
    if (world === undefined || self === undefined) return undefined;
    let best: Vec3 | undefined, bestD = Infinity;
    for (const m of world.movers.values()) {
      if (m.kind !== 'player' || m.isSelf || this.w.botNames.has(m.name) || (m.act.state & ObjSta.ATK_ALL) === 0) continue;
      const pos = m.act.body.pos as Vec3, d = groundDistance(pos, self.act.body.pos as Vec3);
      if (d <= range && d < bestD) {
        best = [pos[0], pos[1], pos[2]];
        bestD = d;
      }
    }
    return best;
  }

  /** Whether a real player (not a bot) is within `range` of the bot. */
  private playerNear(range: number): boolean {
    const world = this.body.world(), self = world?.self();
    if (world === undefined || self === undefined) return false;
    for (const m of world.movers.values()) {
      if (m.kind !== 'player' || m.isSelf || this.w.botNames.has(m.name)) continue;
      if (groundDistance(m.act.body.pos as Vec3, self.act.body.pos as Vec3) <= range) return true;
    }
    return false;
  }

  /**
   * 2026-11-25: the view the program's ConversationBook takes. Busy: not in the game, dead, or mid-fight/upgrade (a vendor
   * at its open shop chats too: final review; a conversation only says lines, it never walks).
   */
  talker(): Talker {
    const self = this;
    return {
      name: this.name,
      // 2026-12-02: a bot with no language of its own talks in one of the settings' `chatLangs`
      lang: chatLang(this.w.settings.talk, this.body.spec.lang, this.key),
      get worldId() { return self.body.worldId(); },
      get pos() { return self.body.self()?.act.body.pos as Vec3 | undefined; },
      get busy() {
        const me = self.body.self();
        return !self.body.playing || me === undefined || isDie(me) || self.runner?.busy() === true;
      },
      realPlayerWithin: (m) => this.playerNear(m),
      say: (line) => this.say('nearby', typeLine(line, this.typing, this.w.random)),
    };
  }

  /** A chat line; one the game cannot take is dropped. */
  private say(channel: 'nearby' | 'shout', text: string): void {
    try { this.body.session?.sendChat(channel, text); } catch (error) { this.w.log(`${this.name}: could not say "${text}": ${(error as Error).message}`); }
  }

  /** The party's field is free of this bot (the last member back frees it in the spot book). */
  private releaseField(): void {
    this.w.parties.release(this.key, (party) => this.w.spots.release(`party:${party}`));
  }

  /** An invite from its own party's leader (by the name the game shows it by now) is taken (ADDPARTYMEMBER). */
  private takeInvite(leaderName: string, leader: PartySide, member: PartySide): boolean {
    const party = this.body.spec.party;
    const leaderAccount = party === undefined ? undefined : this.w.parties.leader(party);
    if (leaderAccount === undefined || leaderAccount === this.key || !acceptsInvite(leaderName, this.w.botNames.nameOf(leaderAccount))) return false;
    this.body.session?.sendAddPartyMember(leader, member);
    this.w.log(`${this.name} joins ${leaderName}'s party`);
    return true;
  }

  /** A party's leader invites each mate in view within 25 m that is not in its party (every 20 s at most). */
  private inviteMates(now: number): void {
    const party = this.body.spec.party;
    if (party === undefined || this.w.parties.leader(party) !== this.key || now < this.inviteScanAt) return;
    this.inviteScanAt = now + 2_000;
    const world = this.body.world(), self = world?.self();
    if (world === undefined || self === undefined) return;
    for (const mate of this.w.parties.mates(this.key)) {
      if (now - (this.invitedAt.get(mate) ?? -Infinity) < INVITE_EVERY_MS) continue;
      const name = this.w.botNames.nameOf(mate);
      if (name === undefined) continue;
      const lower = name.toLowerCase();
      const m = [...world.movers.values()].find((x) => x.kind === 'player' && !x.isSelf && x.name.toLowerCase() === lower);
      const playerId = m?.added.player?.playerId;
      if (m === undefined || playerId === undefined || this.party.has(playerId)) continue;
      if (groundDistance(m.act.body.pos as Vec3, self.act.body.pos as Vec3) > INVITE_RANGE_M) continue;
      this.invitedAt.set(mate, now);
      this.body.session?.sendPartyMemberRequest(playerId);
    }
  }

  /** Its party's members in view (not itself), as Support mode reads its partner. */
  private matesInView(): PartyMate[] {
    const world = this.body.world();
    if (world === undefined) return [];
    const out: PartyMate[] = [];
    for (const playerId of this.party.ids) {
      const m = world.moverByPlayerId(playerId);
      if (m === undefined || m.isSelf) continue;
      out.push({ playerId, objectId: m.objectId, hp: m.hp, maxHp: m.maxHp ?? m.hp, pos: m.act.body.pos as [number, number, number], dead: isDie(m), buffs: m.buffs.list(world.nowMs()) });
    }
    return out;
  }

  /** A support's skills now (its skill list changes with its level). */
  private supportSkillsNow(): ReturnType<typeof supportSkills> {
    return supportSkills(this.body.own()?.skills ?? [], this.body.data.skills, this.gear());
  }

  /** What the bot holds: its weapon's kind and whether a shield is on (for the skills the World lets it use). */
  private gear(): Gear {
    const world = this.body.world(), self = world?.self(), own = this.body.own();
    const hand = self === undefined || world === undefined ? null : world.handItem(self);
    const props = this.body.data.itemProps;
    const worn = own?.inventory === null || own === undefined ? [] : own.equipmentObjectIds.map((id) => own.inventory!.get(id)?.itemId);
    return { weapon: hand === null ? undefined : props.get(hand)?.kind3, shield: worn.some((id) => id !== undefined && props.get(id)?.kind3 === 16) };
  }

  /** Auto Play's party for a bot in one (2026-11-24): its mates in view, the one its support looks after, its Resurrection. */
  private partyHooks(): PartyHooks | undefined {
    if (this.body.spec.party === undefined) return undefined;
    return {
      partyIds: () => new Set(this.matesInView().map((m) => m.objectId)),
      partner: () => {
        const skills = this.supportSkillsNow(), own = this.body.own();
        const buffIds = skills.buffs.map((i) => own?.skills[i]?.skill).filter((id): id is number => id !== undefined);
        return pickPartner(this.matesInView(), PARTNER_HEAL_BELOW, buffIds, this.party.ids[0] ?? 0);
      },
      resurrectSkill: () => this.supportSkillsNow().resurrect,
    };
  }

  /** What a party's support runs: Support mode once a mate is in view (`partnerPlayerId` is only not 0: the hooks pick). */
  private supportPlan(): NonNullable<FarmPlan['support']> {
    return {
      settings: () => {
        const skills = this.supportSkillsNow();
        return { partnerPlayerId: 1, partnerName: '', heals: skills.heals, partnerBelow: PARTNER_HEAL_BELOW, selfBelow: SELF_HEAL_BELOW, buffs: skills.buffs, resurrect: true };
      },
      mateInView: () => this.matesInView().length > 0,
    };
  }

  /** The role's view of the bot. */
  /**
   * 2026-12-09 (part 2): the town habits a town role asks the habit book for: with the behaviour settings only, and
   * never a vendor's (its shop is its role; the shops stand side by side on purpose).
   */
  private townHabits(): TownHabits | undefined {
    const b = this.w.settings.behaviour;
    if (b === undefined || this.traits === undefined || this.body.spec.role === 'vendor') return undefined;
    return { traits: this.traits, b: b.habits };
  }

  private io(): RoleIo {
    const body = this.body;
    const self = () => body.self();
    /** A motion of the Motion window, as its button (Combat Stance toggles: `MotId.BATTLE`). */
    const motion = (id: number): void => {
      const s = self(), session = body.session;
      if (s === undefined || session === undefined) return;
      useMotion(id, {
        act: s.act, vendorOpen: () => false, chatLater: () => {}, runChat: () => {}, pickupAround: () => {},
        sendMotion: (message) => session.sendMotion(message), setAngle: (angle) => { s.act.body.angle = angle; },
        behave: () => { s.act.clearDest(); session.sendBehavior(s.act.report(body.clockTick())); },
        escape: () => {}, focusPlayer: () => null, sendCheering: () => {}, autoAttack: () => false, confirmPropose: () => {}, say: () => {},
      });
    };
    return {
      now: () => Date.now(),
      random: this.w.random,
      position: () => self()?.act.body.pos as Vec3 | undefined,
      worldId: () => body.worldId(),
      dead: () => { const s = self(); return s !== undefined && isDie(s); },
      hpRatio: () => { const own = body.own(); return own === undefined || own.maxHp() <= 0 ? 1 : own.hp / own.maxHp(); },
      walkTo: (pos) => body.walkTo(pos),
      pathTo: (target, skip) => { const at = self()?.act.body.pos as Vec3 | undefined; return at === undefined ? [target] : this.w.town.path(at, target, skip); },
      pickPlace: (candidates) => this.w.places.take(this.key, candidates, this.w.random),
      combatStance: () => { if (((self()?.act.stateFlag ?? 0) & ObjStaF.COMBAT) === 0) motion(MotId.BATTLE); },
      peaceStance: () => { if (((self()?.act.stateFlag ?? 0) & ObjStaF.COMBAT) !== 0) motion(MotId.BATTLE); },
      motion,
      sitting: () => ((self()?.act.stateFlag ?? 0) & ObjStaF.SIT) !== 0,
      sit: (down) => {
        const s = self(), session = body.session;
        if (s === undefined || session === undefined || !canToggleSit(s.act) || ((s.act.stateFlag & ObjStaF.SIT) !== 0) === down) return false;
        session.sendMotion(down ? ActMsg.SITDOWN : ActMsg.STANDUP);
        return true;
      },
      revive: () => body.session?.sendRevivalToLodestar(),
      bag: () => this.bag(),
      sendUpgrade: (item, material) => body.session?.sendUpgrade('enchant', item, material),
      vendorOpen: (title) => body.session?.sendVendor(encodePVendorOpen(title)),
      vendorRegister: (slot, objectId, count, cost) => body.session?.sendVendor(encodeRegisterPVendorItem(slot, objectId, count, cost)),
      vendorClose: () => { const s = self(); if (s !== undefined) body.session?.sendVendor(encodePVendorClose(s.objectId)); },
      playersFightingNear: (center, range) => {
        for (const m of body.world()?.movers.values() ?? []) {
          if (m.kind !== 'player' || m.isSelf || this.w.botNames.has(m.name)) continue;
          if (groundDistance(m.act.body.pos as Vec3, center) <= range && (m.act.state & ObjSta.ATK_ALL) !== 0) return true;
        }
        return false;
      },
      fightNear: (range) => this.fightNear(range),
      walkStyle: this.walkStyle,
      onDrop: (role) => this.w.planner.drop(this.key, role),
      putBacks: () => body.putBacks,
      trapped: () => { this.trappedNow = true; },
      jump: () => body.jump(),
      react: (kind) => this.reactor.react(kind, this.w.settings.talk, this.body.spec.lang),
      moveInfo: () => {
        const s = self();
        if (s === undefined) return 'not in the world';
        const hex = (n: number): string => `0x${(n >>> 0).toString(16)}`;
        // what the game keeps of a character from one log-in to the next too: its buffs and its mode
        const buffs = s.buffs.list(Date.now()).map((b) => b.id).join(' ') || 'none';
        return `run ${s.act.body.speed.toFixed(3)}, state ${hex(s.act.state)}/${hex(s.act.stateFlag)}, motion ${s.act.motion}, ${s.dest === null ? 'no walk target' : 'a walk target'}`
          + `${isDie(s) ? ', dead' : ''}${isFrozen(s) ? ', frozen' : ''}, mode ${hex(s.added.player?.mode ?? 0)}, buffs ${buffs}`;
      },
      log: (line) => this.w.log(`${this.name}: ${line}`),
      // 2026-12-09 (part 2): the habit book (the manager's, through the worker); none: yes at once
      habit: (habit, at, holdMs, answer) => {
        const gate = this.w.habits;
        if (gate === undefined) answer(true);
        else gate.ask(body.spec.account, habit, areaOf(this.w.region, at), holdMs, answer);
      },
      habitDone: () => this.w.habits?.done(body.spec.account),
    };
  }
}
