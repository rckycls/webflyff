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
