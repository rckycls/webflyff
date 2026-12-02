import { describe, expect, it } from 'vitest';
import type { Vec3 } from '@flyffweb/protocol';
import { buffDue } from '../src/world/autoplay/buffs';
import {
  FOLLOW_FAR, PARTY_MARGIN, healWaiting, partyOnlySlots, pickSupportAction, skillReach, supportBlocked,
} from '../src/world/autoplay/support';
import type { SkillReach, SupportInput } from '../src/world/autoplay/support';
import { defaultSettings } from '../src/world/autoplay/settings';

const HEAL = 3, CIRCLE = 4, BLESS = 6, HASTE = 7, RES = 9;
const ME = 1, PAL = 2;

function input(more: Partial<SupportInput> = {}): SupportInput {
  const s = defaultSettings().support;
  s.heals = [HEAL, CIRCLE];
  s.buffs = [BLESS, HASTE];
  return {
    self: { objectId: ME, hp: 1000, maxHp: 1000, pos: [0, 0, 0] as Vec3, buffs: [] },
    partner: { objectId: PAL, hp: 1000, maxHp: 1000, pos: [2, 0, 0] as Vec3, dead: false, buffs: [
      { buffType: 1, id: 106, level: 1, leftMs: 60_000, totalMs: 60_000 }, { buffType: 1, id: 107, level: 1, leftMs: 60_000, totalMs: 60_000 },
    ] },
    settings: s,
    ready: () => true,
    resurrectSkill: RES,
    buffSkillId: (i) => 100 + i,
    ...more,
  };
}

describe('Support mode (custom, owner 2026-11-17): what to do next', () => {
  it('all well and close → nothing', () => {
    expect(pickSupportAction(input())).toEqual({ kind: 'none' });
  });

  it('the partner under 70 % → the first ready heal on the partner', () => {
    const i = input();
    i.partner!.hp = 690;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: HEAL, targetId: PAL, why: 'heal' });
    expect(pickSupportAction({ ...i, ready: (s) => s !== HEAL })).toEqual({ kind: 'cast', skillIndex: CIRCLE, targetId: PAL, why: 'heal' });
  });

  it('myself under 50 % → a heal on myself, after the partner\'s', () => {
    const i = input();
    i.self.hp = 400;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: HEAL, targetId: ME, why: 'heal' });
    i.partner!.hp = 100;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: HEAL, targetId: PAL, why: 'heal' });
  });

  it('the partner dead with Resurrect on → resurrection first; off or not learned → nothing for them', () => {
    const i = input();
    i.partner!.dead = true;
    i.partner!.hp = 0;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: RES, targetId: PAL, why: 'resurrect' });
    i.settings.resurrect = false;
    expect(pickSupportAction(i).kind).not.toBe('cast');
    i.settings.resurrect = true;
    expect(pickSupportAction({ ...i, resurrectSkill: null }).kind).not.toBe('cast');
  });

  it('a partner buff missing or under 10 s → recast on the partner', () => {
    const i = input();
    i.partner!.buffs = [{ buffType: 1, id: 106, level: 1, leftMs: 9_000, totalMs: 60_000 }, { buffType: 1, id: 107, level: 1, leftMs: 60_000, totalMs: 60_000 }];
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: BLESS, targetId: PAL, why: 'buff' });
    i.partner!.buffs = [i.partner!.buffs[0]!];
    i.partner!.buffs[0]!.leftMs = 60_000;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: HASTE, targetId: PAL, why: 'buff' });
  });

  it('a skill not ready (cooldown, MP) is passed over', () => {
    const i = input();
    i.partner!.buffs = [];
    expect(pickSupportAction({ ...i, ready: (s) => s === HASTE })).toEqual({ kind: 'cast', skillIndex: HASTE, targetId: PAL, why: 'buff' });
  });

  it('the partner farther than 4 m → follow (when nothing else is due)', () => {
    const i = input();
    i.partner!.pos = [FOLLOW_FAR + 1, 0, 0];
    expect(pickSupportAction(i)).toEqual({ kind: 'follow', targetId: PAL });
  });

  it('no partner in view → wait', () => {
    expect(pickSupportAction(input({ partner: null }))).toEqual({ kind: 'none' });
  });
});

// 2026-12-02 (autoplay-rm), the owner's Ringmaster: "on auto support my rm keep buffing my dps even without the range it is
// geburah" and "RM not autohealing as support". Geburah Tiphreth and Heal Rain are party skills (EXT_TROUPE, WUI_NOW): used
// on the caster with no walk, the World gives them to its party members within 10 m and 8 m of it, no one else.
describe('Support mode (2026-12-02, autoplay-rm): party skills, and heals before buffs', () => {
  const H = 3, RAIN = 5, PROTECT = 7, GEB = 8, PREVENT = 10;
  const ROWS = new Map([
    [H, { id: 44, exeTarget: 9, useChance: 4 }], [RAIN, { id: 144, exeTarget: 13, useChance: 1 }],
    [PROTECT, { id: 146, exeTarget: 9, useChance: 4 }], [GEB, { id: 150, exeTarget: 13, useChance: 1 }],
    [PREVENT, { id: 48, exeTarget: 1, useChance: 1 }],
  ]);
  const long = (id: number) => ({ buffType: 1, id, level: 1, leftMs: 600_000, totalMs: 600_000 });
  /** A Ringmaster with these heal and buff slots, its partner at `at` with no buffs, both in a party or not. */
  function rm(heals: number[], buffs: number[], at: Vec3 = [3, 0, 0], inParty = true): SupportInput {
    const s = defaultSettings().support;
    s.heals = heals;
    s.buffs = buffs;
    return {
      self: { objectId: ME, hp: 1000, maxHp: 1000, pos: [0, 0, 0], buffs: [], inParty },
      partner: { objectId: PAL, hp: 1000, maxHp: 1000, pos: at, dead: false, buffs: [], inParty },
      settings: s,
      ready: () => true,
      resurrectSkill: null,
      buffSkillId: (i) => ROWS.get(i)?.id,
      reach: (i): SkillReach => skillReach(ROWS.get(i)),
    };
  }

  it('skillReach: Geburah 10 m (not the caster), Heal Rain 8 m and Circle Healing 16 m (the caster too); Heal on the target; Prevention on oneself', () => {
    expect(skillReach({ id: 150, exeTarget: 13, useChance: 1 })).toEqual({ kind: 'party', range: 10, self: false });
    expect(skillReach({ id: 144, exeTarget: 13, useChance: 1 })).toEqual({ kind: 'party', range: 8, self: true });
    expect(skillReach({ id: 51, exeTarget: 13, useChance: 1 })).toEqual({ kind: 'party', range: 16, self: true });
    expect(skillReach({ id: 316, exeTarget: 20, useChance: 1 })).toEqual({ kind: 'party', range: 8, self: true }); // Blessing
    expect(skillReach({ id: 999, exeTarget: 13, useChance: 1 })).toEqual({ kind: 'party', range: 8, self: false });
    expect(skillReach({ id: 44, exeTarget: 9, useChance: 4 })).toEqual({ kind: 'target' });
    expect(skillReach({ id: 48, exeTarget: 1, useChance: 1 })).toEqual({ kind: 'self' });
    expect(skillReach(undefined)).toEqual({ kind: 'target' });
  });

  it('owner: Geburah Tiphreth with the partner out of the party is never cast (it reaches no one), and is named for the line', () => {
    const i = rm([], [GEB], [3, 0, 0], false);
    expect(pickSupportAction(i)).toEqual({ kind: 'none' });
    expect(partyOnlySlots(i)).toEqual([GEB]);
    i.partner!.pos = [12, 0, 0];
    expect(pickSupportAction(i)).toEqual({ kind: 'follow', targetId: PAL }); // the follow as ever
    expect(partyOnlySlots(rm([], [GEB]))).toEqual([]);
    expect(partyOnlySlots(rm([H], [PROTECT], [3, 0, 0], false))).toEqual([]);
  });

  it('owner: Geburah Tiphreth out of its 10 m (less the margin, height in) → walk closer, no cast; inside → cast', () => {
    const edge = 10 - PARTY_MARGIN;
    expect(pickSupportAction(rm([], [GEB], [edge + 0.1, 0, 0]))).toEqual({ kind: 'follow', targetId: PAL });
    expect(pickSupportAction(rm([], [GEB], [30, 0, 0]))).toEqual({ kind: 'follow', targetId: PAL });
    expect(pickSupportAction(rm([], [GEB], [3, 9, 0]))).toEqual({ kind: 'follow', targetId: PAL }); // on a ledge 9 m up
    expect(pickSupportAction(rm([], [GEB], [edge - 0.1, 0, 0]))).toEqual({ kind: 'cast', skillIndex: GEB, targetId: PAL, why: 'buff' });
  });

  it('a party buff out of reach does not hold back a buff on the target (that cast walks up by itself)', () => {
    expect(pickSupportAction(rm([], [GEB, PROTECT], [30, 0, 0]))).toEqual({ kind: 'cast', skillIndex: PROTECT, targetId: PAL, why: 'buff' });
  });

  it('owner: not again while its buff is on: Geburah Tiphreth\'s 20 s buff is due in its last 5 s only', () => {
    const i = rm([], [GEB]);
    i.partner!.buffs = [{ buffType: 1, id: 150, level: 10, leftMs: 6_000, totalMs: 20_000 }];
    expect(pickSupportAction(i)).toEqual({ kind: 'none' });
    i.partner!.buffs = [{ buffType: 1, id: 150, level: 10, leftMs: 4_000, totalMs: 20_000 }];
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: GEB, targetId: PAL, why: 'buff' });
  });

  it('buffDue: missing; under 10 s of a long buff; under a quarter of one shorter than 40 s; an endless one never', () => {
    const b = (leftMs: number, totalMs: number) => ({ buffType: 1, id: 1, level: 1, leftMs, totalMs });
    expect(buffDue(undefined)).toBe(true);
    expect(buffDue(b(9_000, 600_000))).toBe(true);
    expect(buffDue(b(11_000, 600_000))).toBe(false);
    expect(buffDue(b(6_000, 20_000))).toBe(false);
    expect(buffDue(b(4_000, 20_000))).toBe(true);
    expect(buffDue(b(5_000, 5_000))).toBe(false); // a 5 s buff just cast: not again at once
    expect(buffDue(b(0, 0))).toBe(false);
  });

  it('owner (RM not healing): Heal Rain heals the partner in the party within 8 m less the margin; farther → walk closer', () => {
    const i = rm([RAIN], [], [3, 0, 0]);
    i.partner!.hp = 500;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: RAIN, targetId: PAL, why: 'heal' });
    i.partner!.pos = [8 - PARTY_MARGIN + 0.1, 0, 0];
    expect(pickSupportAction(i)).toEqual({ kind: 'follow', targetId: PAL });
    i.partner!.pos = [3, 0, 0];
    i.partner!.inParty = false;
    i.self.inParty = false;
    expect(pickSupportAction(i)).toEqual({ kind: 'none' }); // out of the party it cannot heal them
  });

  it('a heal on the target (Heal) takes over where Heal Rain cannot reach', () => {
    const i = rm([RAIN, H], [], [3, 0, 0], false);
    i.partner!.hp = 500;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: H, targetId: PAL, why: 'heal' });
    const far = rm([RAIN, H], [], [12, 0, 0]);
    far.partner!.hp = 500;
    expect(pickSupportAction(far)).toEqual({ kind: 'cast', skillIndex: H, targetId: PAL, why: 'heal' });
  });

  it('Heal Rain heals oneself in a party only; Heal always', () => {
    const i = rm([RAIN], [], [3, 0, 0], false);
    i.self.hp = 300;
    expect(pickSupportAction(i).kind).not.toBe('cast');
    i.self.inParty = true;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: RAIN, targetId: ME, why: 'heal' });
    const heal = rm([H], [], [3, 0, 0], false);
    heal.self.hp = 300;
    expect(pickSupportAction(heal)).toEqual({ kind: 'cast', skillIndex: H, targetId: ME, why: 'heal' });
  });

  it('owner: healing before buffing: someone hurt and their heal waiting (MP, timer, range) → no buff, even a due one', () => {
    const i = rm([H], [PROTECT]);
    i.partner!.hp = 500;
    const waiting: SupportInput = { ...i, ready: (s) => s !== H, usable: () => true };
    expect(healWaiting(waiting)).toBe(true);
    expect(pickSupportAction(waiting)).toEqual({ kind: 'none' });
    const hurtMe = rm([H], [PROTECT]);
    hurtMe.self.hp = 300;
    expect(healWaiting({ ...hurtMe, ready: (s) => s !== H, usable: () => true })).toBe(true);
    // a party heal out of its range: walk closer, no buff
    const far = rm([RAIN], [PROTECT], [12, 0, 0]);
    far.partner!.hp = 500;
    expect(healWaiting(far)).toBe(true);
    expect(pickSupportAction(far)).toEqual({ kind: 'follow', targetId: PAL });
    // nobody hurt, or no heal that could reach them learned (or one skipped for the run) → the buffs go on
    waiting.partner = { ...waiting.partner!, hp: 1000 };
    expect(pickSupportAction(waiting)).toEqual({ kind: 'cast', skillIndex: PROTECT, targetId: PAL, why: 'buff' });
    const unlearned: SupportInput = { ...i, ready: (s) => s !== H, usable: (s) => s !== H };
    expect(healWaiting(unlearned)).toBe(false);
    expect(pickSupportAction(unlearned)).toEqual({ kind: 'cast', skillIndex: PROTECT, targetId: PAL, why: 'buff' });
    const outOfParty = rm([RAIN], [PROTECT], [3, 0, 0], false);
    outOfParty.partner!.hp = 500;
    expect(healWaiting(outOfParty)).toBe(false);
  });

  it('a skill on oneself in the partner buffs (Prevention) is kept up on oneself, not cast for the partner for ever', () => {
    const i = rm([], [PREVENT]);
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: PREVENT, targetId: ME, why: 'buff' });
    i.self.buffs = [long(48)];
    expect(pickSupportAction(i)).toEqual({ kind: 'none' });
  });

  // 2026-12-03 (autoplay-support-16): the NPC buffer's event Quick Step, Haste, Heap Up and Accuracy (317-320, Buff Pang's)
  // are other buff ids; the World refuses the Assist's own over them (`__NPC_BUFF`, `CMover::DoUseSkill`), with a line
  // to the partner only, so the bot cast it again every 3 s for as long as the event buff lasted
  it('an event Heap Up / Haste on the partner (Buff Pang\'s) counts as on: its slot is passed over, the next goes', () => {
    const HEAP = 11, HASTE = 12;
    const ids = new Map([[HEAP, 49], [HASTE, 20], [PROTECT, 146]]);
    const i: SupportInput = { ...rm([], [HEAP, HASTE, PROTECT]), buffSkillId: (s) => ids.get(s) };
    i.partner!.buffs = [long(319), long(318)];
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: PROTECT, targetId: PAL, why: 'buff' });
    i.partner!.buffs = [long(319)];
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: HASTE, targetId: PAL, why: 'buff' });
  });

  it('a buff the World took and that has not shown yet (`landing`) is not cast again: the next slot goes', () => {
    const i = rm([], [PROTECT, GEB]);
    expect(pickSupportAction({ ...i, landing: (s) => s === PROTECT })).toEqual({ kind: 'cast', skillIndex: GEB, targetId: PAL, why: 'buff' });
    expect(pickSupportAction({ ...i, landing: () => true })).toEqual({ kind: 'none' });
  });

  it('an Assist\'s list (Heal, buffs on the target) and a partner far away work as before', () => {
    const i = rm([H], [PROTECT], [3, 0, 0], false);
    i.partner!.buffs = [long(146)];
    expect(pickSupportAction(i)).toEqual({ kind: 'none' });
    i.partner!.hp = 690;
    expect(pickSupportAction(i)).toEqual({ kind: 'cast', skillIndex: H, targetId: PAL, why: 'heal' });
    i.partner!.hp = 1000;
    i.partner!.pos = [FOLLOW_FAR + 1, 0, 0];
    expect(pickSupportAction(i)).toEqual({ kind: 'follow', targetId: PAL });
  });
});

describe('supportBlocked: fields and dungeons (owner 2026-11-17), not PvP', () => {
  it('Madrigal, an instance dungeon and a secret room allow it; the Arena, siege, 1:1 guild war and a duel do not', () => {
    for (const id of [1, 121, 151, 200, 211]) expect(supportBlocked(id, false), `world ${id}`).toBe(false);
    for (const id of [208, 202, 241]) expect(supportBlocked(id, false), `world ${id}`).toBe(true);
    expect(supportBlocked(1, true)).toBe(true);
  });
});
