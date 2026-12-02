// Bot parties (2026-11-24): a few hunters hunt as a party, one of them a support. The roster names each bot's party;
// the first of a party in the roster leads it: it invites its mates when they are in view, and a bot takes an invite
// only from its own party's leader (every other invite is refused, as before). A party hunts one field, and its support
// runs Auto Play's Support mode, looking after the member that needs it most.
import type { WorldMessage } from '@flyffweb/protocol';
import type { BuffShown } from '@flyffweb/client/src/world/buffs';
import { BUFF_SKILL } from '@flyffweb/client/src/world/buffs';
import { BUFF_RECAST_MS } from '@flyffweb/client/src/world/autoplay/buffs';
import { MAX_HEALS, MAX_PARTNER_BUFFS } from '@flyffweb/client/src/world/autoplay/settings';
import type { Spot } from './settings';
import { lasting, weaponFits } from './combat';
import type { CombatSkill, Gear } from './combat';

/** SI_ASS_HEAL_HEALING and SI_ASS_HEAL_RESURRECTION (Resource/defineSkill.h). */
const HEAL = 44;
const RESURRECTION = 45;
/** Buffs cast on another: EXT_OBJCHGPARAMET 2, EXT_ANOTHER 8, EXT_ANOTHERWITH 9 (Resource/define.h). */
const OTHER_BUFF_TARGETS: ReadonlySet<number> = new Set([2, 8, 9]);

/** The roster's parties: who is in each (by account, in roster order: the first leads), and each party's one field. */
export class PartyBook {
  private readonly members = new Map<string, string[]>();
  private readonly partyOf = new Map<string, string>();
  private readonly fields = new Map<string, { spot: Spot; holders: Set<string> }>();

  constructor(bots: ReadonlyArray<{ account: string; party?: string }>) {
    for (const bot of bots) {
      if (bot.party === undefined) continue;
      this.partyOf.set(bot.account, bot.party);
      const list = this.members.get(bot.party) ?? [];
      list.push(bot.account);
      this.members.set(bot.party, list);
    }
  }

  leader(party: string): string | undefined { return this.members.get(party)?.[0]; }

  /** The other members of the bot's party (none when it is in none). */
  mates(account: string): string[] {
    const party = this.partyOf.get(account);
    return party === undefined ? [] : (this.members.get(party) ?? []).filter((a) => a !== account);
  }

  size(party: string): number { return this.members.get(party)?.length ?? 0; }

  /** The field the party hunts now; the first member out picks one (`take`). */
  spotFor(party: string, account: string, take: () => Spot | undefined): Spot | undefined {
    let field = this.fields.get(party);
    if (field === undefined) {
      const spot = take();
      if (spot === undefined) return undefined;
      field = { spot, holders: new Set() };
      this.fields.set(party, field);
    }
    field.holders.add(account);
    return field.spot;
  }

  /** The bot hunts there no more; the last member back frees the field (`free`, with the party's name). */
  release(account: string, free: (party: string) => void): void {
    const party = this.partyOf.get(account);
    const field = party === undefined ? undefined : this.fields.get(party);
    if (party === undefined || field === undefined || !field.holders.delete(account)) return;
    if (field.holders.size === 0) {
      this.fields.delete(party);
      free(party);
    }
  }
}

/** A bot's party in the game, from PARTYMEMBER: the members' player ids, the leader first; none when it is in none. */
export class PartyMembers {
  ids: number[] = [];

  onMessage(message: WorldMessage): void {
    if (message.type !== 'partyMember') return;
    this.ids = message.party === null ? [] : message.party.members.filter((m) => !m.removed).map((m) => m.playerId);
  }

  has(playerId: number): boolean { return this.ids.includes(playerId); }
}

/** A leader whose party is not public yet asks for it again after this long (ms). */
const PUBLIC_RETRY_MS = 60_000;
/** A player who joined from the Party Finder is taken out after this long, plus up to JOINER_SPAN_MS (ms). */
const JOINER_WAIT_MS = 3_000;
const JOINER_SPAN_MS = 3_000;

/** What `PublicParty` sends: PARTY_PUBLIC, REMOVEPARTYMEMBER, and the whisper to the player taken out. */
export interface PublicPartySends {
  setPublic(on: boolean): void;
  remove(playerId: number): void;
  whisper(name: string): void;
}

/**
 * 2026-12-02 (owner: "create more public parties for bots"): the bot that leads a roster party in the game ticks its
 * party's Public box (the Party Finder lists it), and a player who joins it from the Party Finder gets a friendly
 * whisper and is taken out of it a few seconds later: a bots' party is their own (a stranger in it would share its
 * kills' EXP while standing by, and the bots never answer party chat). The Core then keeps that player from joining the
 * same party from the Finder again (its kick note). Only the leader in the game does this; a bot never leaves a party.
 */
export class PublicParty {
  private isPublic: boolean | undefined;
  private publicAt = 0;
  private leaderId = 0;
  private memberIds: number[] = [];
  /** The players who joined from the Finder, by player id: their names and when they are taken out. */
  private readonly joiners = new Map<number, { name: string; at: number }>();

  constructor(
    private readonly sends: PublicPartySends,
    private readonly random: () => number,
    private readonly now: () => number,
    private readonly names: { ownPlayerId(): number | undefined; ownName(): string; isBot(name: string): boolean },
  ) {}

  onMessage(message: WorldMessage): void {
    if (message.type === 'partyPublic') {
      this.isPublic = message.isPublic;
      return;
    }
    if (message.type !== 'partyMember') return;
    if (message.party === null) {
      this.reset();
      return;
    }
    this.memberIds = message.party.members.map((m) => m.playerId);
    this.leaderId = this.memberIds[0] ?? 0;
    for (const id of [...this.joiners.keys()]) if (!this.memberIds.includes(id)) this.joiners.delete(id);
    // the one this PARTYMEMBER is about: a player who joined, when it is no bot and this bot leads
    const own = this.names.ownPlayerId(), joined = message.playerId, name = message.memberName;
    if (own === undefined || this.leaderId !== own || joined === own || !this.memberIds.includes(joined)) return;
    if (name === '' || this.names.isBot(name) || name.toLowerCase() === this.names.ownName().toLowerCase()) return;
    if (!this.joiners.has(joined)) this.joiners.set(joined, { name, at: this.now() + JOINER_WAIT_MS + this.random() * JOINER_SPAN_MS });
  }

  /** Every step: as the party's leader in the game, its party public, and the players who joined it taken out. */
  step(): void {
    const own = this.names.ownPlayerId();
    if (own === undefined || this.memberIds.length === 0 || this.leaderId !== own) return;
    const now = this.now();
    if (this.isPublic !== true && now >= this.publicAt) {
      this.publicAt = now + PUBLIC_RETRY_MS;
      this.sends.setPublic(true);
    }
    for (const [id, joiner] of [...this.joiners]) {
      if (now < joiner.at) continue;
      this.joiners.delete(id);
      this.sends.whisper(joiner.name);
      this.sends.remove(id);
    }
  }

  /** Out of its party, or a new session (the World sends the party again). */
  reset(): void {
    this.isPublic = undefined;
    this.publicAt = 0;
    this.leaderId = 0;
    this.memberIds = [];
    this.joiners.clear();
  }
}

/**
 * The party skills that put a mode on the party (`ST_LINKATTACK` 5 to `ST_GIFTBOX` 8, Resource/defineSkill.h; modes
 * `PARTY_LINKATTACK_MODE` 0 to `PARTY_GIFTBOX_MODE` 3, _Common/party.h), with the party level each needs and its points
 * (Resource/propTroupeSkill.txt dwReqDisLV, dwExp). Link Attack (20 s) only while the leader fights; Fortune Circle and
 * Gift Box (5 minutes) and Stretching (2 minutes) are kept up while the party hunts.
 */
export const MODE_SKILLS: ReadonlyArray<{ skill: number; mode: number; level: number; cost: number; fighting: boolean }> = [
  { skill: 5, mode: 0, level: 20, cost: 1, fighting: true },
  { skill: 6, mode: 1, level: 25, cost: 5, fighting: false },
  { skill: 7, mode: 2, level: 30, cost: 2, fighting: false },
  { skill: 8, mode: 3, level: 40, cost: 8, fighting: false },
];
/** `MAX_PARTYLEVEL` (_Common/ProjectCmn.h): the Core makes a party advanced from this party level (CHANGETROUP). */
const ADVANCE_LEVEL = 10;
/** A leader asks for an advanced party again after this long while the party is not one yet (ms)... */
const ADVANCE_RETRY_MS = 60_000;
/** ...and after this long when its name is another player's (ERROR_DIFFERNTUSERNAME). */
const NAME_TAKEN_WAIT_MS = 30 * 60_000;
/** A skill sent is asked again after this long when the Core did not put its mode on (ms). */
const SKILL_RETRY_MS = 30_000;
/** Between two skills (ms), and before a mode that went off is put on again (as a player would: not at once). */
const SKILL_GAP_MS: readonly [number, number] = [2_000, 6_000];
const RECAST_MS: readonly [number, number] = [5_000, 40_000];
/** After the World refused a skill (no points, too low a level) the leader waits this long (ms). */
const REFUSED_WAIT_MS = 60_000;
/** ERROR_DIFFERNTUSERNAME, ERROR_NOTPARTYPOINT, ERROR_NOTPARTYSKILL (Source/_Network/MsgHdr.h). */
const ERROR_NAME_TAKEN = 204;
const ERROR_NO_POINTS = 205;
const ERROR_NO_SKILL = 206;

/** What `PartySkills` sends: CHANGETROUP with the party's name, PARTYSKILLUSE. */
export interface PartySkillSends {
  changeTroup(name: string): void;
  useSkill(skill: number): void;
}

/**
 * 2026-12-02 (owner: "make bot parties high level and actively using party skills"): the bot that leads a roster party
 * in the game makes it an advanced party, with the party's name from the settings (`talk.partyNames`), once the party
 * level allows it (10), and then keeps the party skills its level and points allow on while the party hunts. The World
 * keeps a town bots' party at a high level with points (patch townbots-hunt, `KeepTownBotParty`); without it the party
 * stays as V15 levels it (no skills below the levels they need). The game's own checks stand: the World and the Core
 * refuse what the party cannot use, and the leader waits a while after a refusal.
 */
export class PartySkills {
  private kind = 0;
  private level = 0;
  private point = 0;
  private leaderId = 0;
  private size = 0;
  private readonly modes = MODE_SKILLS.map(() => false);
  private advanceAt = 0;
  private castAt = 0;
  /** When each skill may be sent again (ms), by skill. */
  private readonly nextAt = new Map<number, number>();

  constructor(
    private readonly sends: PartySkillSends,
    /** The party's advanced-party name (4-16 letters and digits); none: the party is never made advanced. */
    private readonly name: string | undefined,
    private readonly random: () => number,
    private readonly now: () => number,
    private readonly ownPlayerId: () => number | undefined,
    private readonly log: (line: string) => void = () => {},
  ) {}

  onMessage(message: WorldMessage): void {
    switch (message.type) {
      case 'partyMember': {
        if (message.party === null) {
          this.reset();
          return;
        }
        const p = message.party;
        this.kind = p.kind;
        this.level = p.level;
        this.point = p.point;
        this.size = p.members.length;
        this.leaderId = p.members[0]?.playerId ?? 0;
        MODE_SKILLS.forEach((s, i) => { this.modes[i] = (p.modeTime[s.mode] ?? 0) !== 0; });
        return;
      }
      case 'partyExp':
        this.level = message.level;
        this.point = message.point;
        return;
      case 'partyChangeTroup':
        this.kind = 1;
        return;
      case 'setPartyMode': {
        const i = MODE_SKILLS.findIndex((s) => s.mode === message.mode);
        if (i < 0) return;
        this.modes[i] = message.on;
        if (message.point !== null) this.point = message.point;
        // off: put on again a little later, not at once
        if (!message.on) this.nextAt.set(MODE_SKILLS[i]!.skill, this.now() + this.between(RECAST_MS));
        return;
      }
      case 'errorParty':
        if (message.code === ERROR_NAME_TAKEN) {
          this.advanceAt = this.now() + NAME_TAKEN_WAIT_MS;
          this.log(`its party's name ${this.name ?? ''} is another player's: no advanced party for now`);
        } else if (message.code === ERROR_NO_POINTS || message.code === ERROR_NO_SKILL) {
          this.castAt = this.now() + REFUSED_WAIT_MS;
        }
        return;
      default:
    }
  }

  /** Every step: as its party's leader in the game, an advanced party, then its skills while it hunts (`fighting`: now). */
  step(hunting: boolean, fighting: boolean): void {
    const own = this.ownPlayerId();
    if (own === undefined || this.size < 2 || this.leaderId !== own) return;
    const now = this.now();
    if (this.kind === 0) {
      if (this.name === undefined || this.level < ADVANCE_LEVEL || now < this.advanceAt) return;
      this.advanceAt = now + ADVANCE_RETRY_MS;
      this.sends.changeTroup(this.name);
      return;
    }
    if (!hunting || now < this.castAt) return;
    const i = MODE_SKILLS.findIndex((s, n) => !this.modes[n] && s.level <= this.level && s.cost <= this.point
      && (fighting || !s.fighting) && now >= (this.nextAt.get(s.skill) ?? 0));
    if (i < 0) return;
    const skill = MODE_SKILLS[i]!.skill;
    this.nextAt.set(skill, now + SKILL_RETRY_MS);
    this.castAt = now + this.between(SKILL_GAP_MS);
    this.sends.useSkill(skill);
  }

  /** Out of its party, or a new session (the World sends the party again). */
  reset(): void {
    this.kind = 0;
    this.level = 0;
    this.point = 0;
    this.leaderId = 0;
    this.size = 0;
    this.modes.fill(false);
    this.advanceAt = 0;
    this.castAt = 0;
    this.nextAt.clear();
  }

  private between([min, max]: readonly [number, number]): number {
    return min + this.random() * (max - min);
  }
}

/** An invite is taken only from the bot's own party's leader, by the name the game shows the leader by now. */
export function acceptsInvite(leaderName: string, ownLeaderName: string | undefined): boolean {
  return ownLeaderName !== undefined && leaderName.toLowerCase() === ownLeaderName.toLowerCase();
}

/** A party member in view, as Support mode reads its partner. */
export interface PartyMate {
  playerId: number;
  objectId: number;
  hp: number;
  maxHp: number;
  pos: [number, number, number];
  dead: boolean;
  buffs: readonly BuffShown[];
}

/**
 * Whom a support looks after now: a dead member (to raise); else the one under `below` % HP with the least of it; else
 * one missing one of `buffIds` (or with it ending within 10 s); else the leader, else the first in view.
 */
export function pickPartner<T extends PartyMate>(mates: readonly T[], below: number, buffIds: readonly number[], leaderPlayerId: number): T | null {
  const dead = mates.find((m) => m.dead);
  if (dead !== undefined) return dead;
  const share = (m: T): number => (m.maxHp > 0 ? m.hp / m.maxHp : 1);
  const hurt = mates.filter((m) => share(m) * 100 < below).sort((a, b) => share(a) - share(b));
  if (hurt.length > 0) return hurt[0]!;
  const lacking = mates.find((m) => buffIds.some((id) => {
    const on = m.buffs.find((b) => b.buffType === BUFF_SKILL && b.id === id);
    return on === undefined || (on.totalMs > 0 && on.leftMs < BUFF_RECAST_MS);
  }));
  if (lacking !== undefined) return lacking;
  return mates.find((m) => m.playerId === leaderPlayerId) ?? mates[0] ?? null;
}

/**
 * A support's skills, by index in its skill list: Heal for its heals, Resurrection to raise, and the harmless skills it
 * casts on another for the partner's buffs (learned ones only; at most Support mode's limits). 2026-11-24 (review): the
 * partner's buffs last a minute or more, and only skills the weapon in hand allows (`gear`; any when not given).
 */
export function supportSkills(
  slots: ReadonlyArray<{ skill: number; level: number }>, data: ReadonlyMap<number, Pick<CombatSkill, 'exeTarget' | 'evildoing' | 'linkKind' | 'levels'>>,
  gear?: Gear,
): { heals: number[]; resurrect: number | null; buffs: number[] } {
  const learned = slots.map((slot, index) => ({ slot, index, prop: data.get(slot.skill) }))
    .filter((s) => s.slot.level > 0 && s.prop !== undefined && (gear === undefined || weaponFits(s.prop.linkKind, gear)));
  const heals = learned.filter((s) => s.slot.skill === HEAL).map((s) => s.index).slice(0, MAX_HEALS);
  const resurrect = learned.find((s) => s.slot.skill === RESURRECTION)?.index ?? null;
  const buffs = learned.filter((s) => s.slot.skill !== HEAL && s.slot.skill !== RESURRECTION && s.prop!.evildoing >= 0 && OTHER_BUFF_TARGETS.has(s.prop!.exeTarget)
    && (gear === undefined || lasting(s.prop!, s.slot.level)))
    .map((s) => s.index).slice(0, MAX_PARTNER_BUFFS);
  return { heals, resurrect, buffs };
}
