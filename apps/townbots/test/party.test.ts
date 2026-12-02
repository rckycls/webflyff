import { describe, expect, it } from 'vitest';
import { MODE_SKILLS, PartyBook, PartyMembers, PartySkills, PublicParty, acceptsInvite, pickPartner, supportSkills } from '../src/party';
import type { Spot } from '../src/settings';

const SPOT: Spot = { id: 'north', center: [100, 0, 100], radius: 15, kinds: [20], minLevel: 1, maxLevel: 99, route: 'north', max: 3 };

describe('PartyBook', () => {
  const bots = [{ account: 'a' }, { account: 'b', party: 'p1' }, { account: 'c', party: 'p1' }, { account: 'd', party: 'p1' }, { account: 'e', party: 'p2' }];

  it('the first of a party in the roster leads; the others are its mates', () => {
    const book = new PartyBook(bots);
    expect(book.leader('p1')).toBe('b');
    expect(book.mates('c')).toEqual(['b', 'd']);
    expect(book.size('p1')).toBe(3);
    expect(book.leader('none')).toBeUndefined();
    expect(book.mates('a')).toEqual([]);
  });

  it('a party hunts one field: the first member out picks it, the others get the same; the last one back frees it', () => {
    const book = new PartyBook(bots);
    let takes = 0;
    const freed: string[] = [];
    const take = () => { takes++; return SPOT; };
    expect(book.spotFor('p1', 'b', take)?.id).toBe('north');
    expect(book.spotFor('p1', 'c', () => undefined)?.id).toBe('north');
    expect(takes).toBe(1);
    book.release('b', (p) => freed.push(p));
    expect(freed).toEqual([]);
    book.release('c', (p) => freed.push(p));
    expect(freed).toEqual(['p1']);
    expect(book.spotFor('p1', 'd', () => undefined)).toBeUndefined();
  });
});

describe('PartyMembers', () => {
  it('follows PARTYMEMBER: the members by player id, the leader first; none once out of the party', () => {
    const m = new PartyMembers();
    expect(m.ids).toEqual([]);
    m.onMessage({ type: 'partyMember', playerId: 7, leaderName: 'L', memberName: 'M', party: { members: [{ playerId: 7, removed: false }, { playerId: 8, removed: false }, { playerId: 9, removed: true }] } } as never);
    expect(m.ids).toEqual([7, 8]);
    expect(m.has(8)).toBe(true);
    m.onMessage({ type: 'partyMember', playerId: 7, leaderName: '', memberName: '', party: null } as never);
    expect(m.ids).toEqual([]);
    m.onMessage({ type: 'chat' } as never);
    expect(m.ids).toEqual([]);
  });
});

describe('acceptsInvite', () => {
  it("takes an invite only from its own party's leader, by the leader's name as the game shows it now", () => {
    expect(acceptsInvite('Kaiser', 'kaiser')).toBe(true);
    expect(acceptsInvite('Stranger', 'Kaiser')).toBe(false);
    expect(acceptsInvite('Kaiser', undefined)).toBe(false);
  });
});

describe('pickPartner (a support in its party)', () => {
  const member = (playerId: number, hp: number, extra: object = {}) => ({ playerId, objectId: playerId + 100, hp, maxHp: 100, pos: [0, 0, 0] as [number, number, number], dead: false, buffs: [] as Array<{ buffType: number; id: number; leftMs: number; totalMs: number; level: number }>, ...extra });

  it('a dead member first (to raise), then the lowest under the heal line', () => {
    expect(pickPartner([member(1, 90), member(2, 0, { dead: true }), member(3, 20)], 70, [], 1)?.playerId).toBe(2);
    expect(pickPartner([member(1, 60), member(3, 20)], 70, [], 1)?.playerId).toBe(3);
  });

  it('everyone well: a member missing one of its buffs (or with it ending), else the leader', () => {
    const buffed = [{ buffType: 1, id: 50, level: 1, leftMs: 60_000, totalMs: 600_000 }];
    expect(pickPartner([member(1, 90, { buffs: buffed }), member(3, 95)], 70, [50], 1)?.playerId).toBe(3);
    expect(pickPartner([member(1, 90, { buffs: buffed }), member(3, 95, { buffs: buffed })], 70, [50], 1)?.playerId).toBe(1);
    const ending = [{ buffType: 1, id: 50, level: 1, leftMs: 5_000, totalMs: 600_000 }];
    expect(pickPartner([member(1, 90, { buffs: buffed }), member(3, 95, { buffs: ending })], 70, [50], 1)?.playerId).toBe(3);
    expect(pickPartner([member(3, 95)], 70, [], 1)?.playerId).toBe(3);
    expect(pickPartner([], 70, [], 1)).toBeNull();
  });
});

describe('supportSkills: lasting buffs for the weapon in hand (2026-11-24 review)', () => {
  it('leaves out buffs under a minute and those for another weapon', () => {
    const data = new Map([
      [44, { exeTarget: 9, evildoing: 1, linkKind: 4, levels: [{ skillTime: -1 }] }],
      [113, { exeTarget: 2, evildoing: 1, linkKind: -1, levels: [{ skillTime: 9_000 }] }],
      [49, { exeTarget: 9, evildoing: 1, linkKind: 4, levels: [{ skillTime: 300_000 }] }],
      [20, { exeTarget: 9, evildoing: 1, linkKind: 5, levels: [{ skillTime: 500_000 }] }],
    ]);
    const slots = [44, 113, 49, 20].map((skill) => ({ skill, level: 1 }));
    expect(supportSkills(slots, data, { weapon: 4, shield: false })).toEqual({ heals: [0], resurrect: null, buffs: [2] });
  });
});

describe('supportSkills', () => {
  it('heals with Heal, raises with Resurrection, and buffs others with its harmless skills cast on another', () => {
    const data = new Map([
      [44, { exeTarget: 2, evildoing: 1 }], [45, { exeTarget: 2, evildoing: 1 }], [49, { exeTarget: 9, evildoing: 1 }],
      [53, { exeTarget: 2, evildoing: 1 }], [60, { exeTarget: 17, evildoing: -1 }], [70, { exeTarget: 1, evildoing: 1 }], [71, { exeTarget: 8, evildoing: 0 }],
    ]);
    const slots = [{ skill: 44, level: 3 }, { skill: 45, level: 1 }, { skill: 49, level: 2 }, { skill: 53, level: 0 }, { skill: 60, level: 5 }, { skill: 70, level: 1 }, { skill: 71, level: 1 }];
    expect(supportSkills(slots, data)).toEqual({ heals: [0], resurrect: 1, buffs: [2, 6] });
    expect(supportSkills([{ skill: 60, level: 1 }], data)).toEqual({ heals: [], resurrect: null, buffs: [] });
  });
});

describe('PublicParty (2026-12-02: the bots\' parties public in the Party Finder)', () => {
  const member = (playerId: number, memberName: string, ids: number[]) =>
    ({ type: 'partyMember', playerId, leaderName: 'Lead', memberName, party: { members: ids.map((id) => ({ playerId: id, removed: false })) } }) as never;

  function setup(own = 7) {
    let t = 0;
    const sent: string[] = [];
    const p = new PublicParty({
      setPublic: (on) => sent.push(`public ${on}`),
      joined: (name) => sent.push(`joined ${name}`),
    }, () => t, { ownPlayerId: () => own, ownName: () => 'Lead', isBot: (name) => name === 'Mate' || name === 'Mate2' });
    return { p, sent, at: (ms: number) => { t = ms; } };
  }

  it('as the leader it ticks Public once the party is there, and again a minute later while the World says it is not', () => {
    const { p, sent, at } = setup();
    p.step();
    expect(sent).toEqual([]);
    p.onMessage(member(8, 'Mate', [7, 8]));
    p.step();
    expect(sent).toEqual(['public true']);
    p.onMessage({ type: 'partyPublic', isPublic: false } as never);
    at(59_999); p.step();
    expect(sent).toEqual(['public true']);
    at(60_000); p.step();
    expect(sent).toEqual(['public true', 'public true']);
    p.onMessage({ type: 'partyPublic', isPublic: true } as never);
    at(999_999); p.step();
    expect(sent).toHaveLength(2);
  });

  it('owner 2026-12-02: a player who joined from the Finder is kept (noted once, never whispered or taken out); bots too', () => {
    const { p, sent, at } = setup();
    p.onMessage(member(8, 'Mate', [7, 8]));
    p.onMessage({ type: 'partyPublic', isPublic: true } as never);
    p.onMessage(member(30, 'Stranger', [7, 8, 30]));
    p.onMessage(member(9, 'Mate2', [7, 8, 30, 9]));
    p.onMessage(member(9, 'Mate2', [7, 8, 30, 9]));
    expect(sent).toEqual(['joined Stranger']);
    at(10_000); p.step();
    at(60_000); p.step();
    expect(sent).toEqual(['joined Stranger']);
  });

  it('a joiner who left and came back is noted again; a bot that does not lead does nothing', () => {
    const { p, sent, at } = setup();
    p.onMessage(member(30, 'Stranger', [7, 30]));
    p.onMessage(member(30, 'Stranger', [7, 8]));
    p.onMessage({ type: 'partyPublic', isPublic: true } as never);
    at(10_000); p.step();
    expect(sent).toEqual(['joined Stranger']);
    p.onMessage(member(30, 'Stranger', [7, 8, 30]));
    expect(sent).toEqual(['joined Stranger', 'joined Stranger']);
    const other = setup(8);
    other.p.onMessage(member(30, 'Stranger', [7, 8, 30]));
    other.at(10_000); other.p.step();
    expect(other.sent).toEqual([]);
  });

  it('out of the party (or a new session) it forgets it all', () => {
    const { p, sent, at } = setup();
    p.onMessage(member(30, 'Stranger', [7, 30]));
    expect(sent).toEqual(['joined Stranger']);
    p.onMessage({ type: 'partyMember', playerId: 7, leaderName: '', memberName: '', party: null } as never);
    at(10_000); p.step();
    expect(sent).toEqual(['joined Stranger']);
    p.onMessage(member(8, 'Mate', [7, 8]));
    p.reset();
    p.step();
    expect(sent).toEqual(['joined Stranger']);
  });
});

describe('PartySkills (2026-12-02: bot parties high level, using party skills)', () => {
  const block = (kind: number, level: number, point: number, ids = [7, 8], modeTime = [0, 0, 0, 0, 0]) =>
    ({ type: 'partyMember', playerId: 8, leaderName: 'Lead', memberName: 'Mate', party: { kind, level, point, modeTime, members: ids.map((id) => ({ playerId: id, removed: false })) } }) as never;

  function setup(own = 7, name: string | null = 'WildCards') {
    let t = 0;
    const sent: string[] = [];
    const logged: string[] = [];
    const s = new PartySkills({
      changeTroup: (n) => sent.push(`troup ${n}`),
      useSkill: (skill) => sent.push(`skill ${skill}`),
    }, name ?? undefined, () => 0, () => t, () => own, (line) => logged.push(line));
    return { s, sent, logged, at: (ms: number) => { t = ms; } };
  }

  it('the four mode skills with the level and points propTroupeSkill.txt gives them', () => {
    expect(MODE_SKILLS.map((m) => [m.skill, m.mode, m.level, m.cost])).toEqual([[5, 0, 20, 1], [6, 1, 25, 5], [7, 2, 30, 2], [8, 3, 40, 8]]);
  });

  it('as the leader of a plain party it asks for an advanced party with its name from level 10, again a minute later', () => {
    const { s, sent, at } = setup();
    s.onMessage(block(0, 9, 0));
    s.step(true, true);
    expect(sent).toEqual([]);
    s.onMessage({ type: 'partyExp', exp: 0, level: 41, point: 300 } as never);
    s.step(true, true);
    expect(sent).toEqual(['troup WildCards']);
    at(59_999); s.step(true, true);
    expect(sent).toHaveLength(1);
    at(60_000); s.step(true, true);
    expect(sent).toEqual(['troup WildCards', 'troup WildCards']);
    s.onMessage({ type: 'partyChangeTroup', name: 'WildCards' } as never);
    at(200_000); s.step(false, false);
    expect(sent).toHaveLength(2);
  });

  it('a name another player holds: it waits half an hour; no name, a member, or alone: nothing', () => {
    const { s, sent, logged, at } = setup();
    s.onMessage(block(0, 41, 300));
    s.step(true, true);
    s.onMessage({ type: 'errorParty', code: 204, skill: null } as never);
    expect(logged).toHaveLength(1);
    at(29 * 60_000); s.step(true, true);
    expect(sent).toHaveLength(1);
    at(30 * 60_000); s.step(true, true);
    expect(sent).toHaveLength(2);
    for (const other of [setup(7, null), setup(8)]) {
      other.s.onMessage(block(0, 41, 300));
      other.s.step(true, true);
      expect(other.sent).toEqual([]);
    }
    const alone = setup();
    alone.s.onMessage(block(1, 41, 300, [7]));
    alone.s.step(true, true);
    expect(alone.sent).toEqual([]);
  });

  it('an advanced party hunting: the skills its level and points allow, one at a time, Link Attack only while it fights', () => {
    const { s, sent, at } = setup();
    s.onMessage(block(1, 41, 300));
    s.step(false, false);
    expect(sent).toEqual([]);
    s.step(true, false);
    expect(sent).toEqual(['skill 6']);
    at(1_999); s.step(true, false);
    expect(sent).toHaveLength(1);
    at(2_000); s.step(true, false);
    at(4_000); s.step(true, false);
    expect(sent).toEqual(['skill 6', 'skill 7', 'skill 8']);
    at(6_000); s.step(true, true);
    expect(sent).toEqual(['skill 6', 'skill 7', 'skill 8', 'skill 5']);
    // every mode on now: nothing more
    for (const mode of [0, 1, 2, 3]) s.onMessage({ type: 'setPartyMode', mode, skillTime: 1, on: true, point: 280 } as never);
    at(60_000); s.step(true, true);
    expect(sent).toHaveLength(4);
    // Link Attack off: on again 5-40 s later (5 s with this random), while it fights
    s.onMessage({ type: 'setPartyMode', mode: 0, skillTime: 0, on: false, point: null } as never);
    at(64_999); s.step(true, true);
    expect(sent).toHaveLength(4);
    at(65_000); s.step(true, true);
    expect(sent.at(-1)).toBe('skill 5');
  });

  it('a low party level or few points hold the skills back; a refusal makes it wait a minute', () => {
    const low = setup();
    low.s.onMessage(block(1, 24, 300));
    low.s.step(true, true);
    expect(low.sent).toEqual(['skill 5']);
    const poor = setup();
    poor.s.onMessage(block(1, 41, 4));
    poor.s.step(true, false);
    expect(poor.sent).toEqual(['skill 7']);
    const refused = setup();
    refused.s.onMessage(block(1, 41, 300));
    refused.s.onMessage({ type: 'errorParty', code: 205, skill: null } as never);
    refused.at(59_999); refused.s.step(true, false);
    expect(refused.sent).toEqual([]);
    refused.at(60_000); refused.s.step(true, false);
    expect(refused.sent).toEqual(['skill 6']);
  });

  it('a mode already on at log-in is not asked again; out of the party it forgets it all', () => {
    const { s, sent } = setup();
    s.onMessage(block(1, 41, 300, [7, 8], [0, 1, 1, 1, 0]));
    s.step(true, false);
    expect(sent).toEqual([]);
    s.onMessage({ type: 'partyMember', playerId: 7, leaderName: '', memberName: '', party: null } as never);
    s.step(true, true);
    expect(sent).toEqual([]);
  });
});
