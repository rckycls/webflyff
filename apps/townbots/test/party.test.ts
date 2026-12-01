import { describe, expect, it } from 'vitest';
import { PartyBook, PartyMembers, PublicParty, acceptsInvite, pickPartner, supportSkills } from '../src/party';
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
      remove: (id) => sent.push(`remove ${id}`),
      whisper: (name) => sent.push(`whisper ${name}`),
    }, () => 0, () => t, { ownPlayerId: () => own, ownName: () => 'Lead', isBot: (name) => name === 'Mate' || name === 'Mate2' });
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

  it('a player who joined from the Finder gets a whisper and is taken out 3-6 s later; bots stay', () => {
    const { p, sent, at } = setup();
    p.onMessage(member(8, 'Mate', [7, 8]));
    p.onMessage({ type: 'partyPublic', isPublic: true } as never);
    p.onMessage(member(30, 'Stranger', [7, 8, 30]));
    p.onMessage(member(9, 'Mate2', [7, 8, 30, 9]));
    at(2_999); p.step();
    expect(sent).toEqual([]);
    at(3_000); p.step();
    expect(sent).toEqual(['whisper Stranger', 'remove 30']);
    at(10_000); p.step();
    expect(sent).toHaveLength(2);
  });

  it('a joiner who left on their own is let be; a bot that does not lead does nothing', () => {
    const { p, sent, at } = setup();
    p.onMessage(member(30, 'Stranger', [7, 30]));
    p.onMessage(member(30, 'Stranger', [7, 8]));
    p.onMessage({ type: 'partyPublic', isPublic: true } as never);
    at(10_000); p.step();
    expect(sent).toEqual([]);
    const other = setup(8);
    other.p.onMessage(member(30, 'Stranger', [7, 8, 30]));
    other.at(10_000); other.p.step();
    expect(other.sent).toEqual([]);
  });

  it('out of the party (or a new session) it forgets it all', () => {
    const { p, sent, at } = setup();
    p.onMessage(member(30, 'Stranger', [7, 30]));
    p.onMessage({ type: 'partyMember', playerId: 7, leaderName: '', memberName: '', party: null } as never);
    at(10_000); p.step();
    expect(sent).toEqual([]);
    p.onMessage(member(8, 'Mate', [7, 8]));
    p.reset();
    p.step();
    expect(sent).toEqual([]);
  });
});
