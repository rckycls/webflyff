// 2026-11-15 (Guild Siege, B3): the rules of Frankie's and Donaris's windows (guildCombat/guildCombatRules.ts).
import { describe, expect, it } from 'vitest';
import {
  BID_MAX, GcTid, SIEGE, bidRefusal, defenderRefusal, joinRefusal, lineupAddRefusal, lineupBand, lineupFinishRefusal, ownRank, parseBid, penyaNotice,
  perinsText, statusRankRed,
} from '../src/world/guildCombat/guildCombatRules';

/** More Perins in the bag than any bid takes. */
const RICH = 2_147_483_647;

describe('bidRefusal (WndGuildCombat1to1.cpp:670-718)', () => {
  it('a guild that has bid must bid more than it has', () => {
    expect(bidRefusal(10, 10, 1, RICH)).toBe(GcTid.MORE_CURRENT_REQUEST);
    expect(bidRefusal(8, 10, 1, RICH)).toBe(GcTid.MORE_CURRENT_REQUEST);
    expect(bidRefusal(11, 10, 1, RICH)).toBeNull();
  });

  it('a first bid must reach the minimum', () => {
    expect(bidRefusal(4, 0, 5, RICH)).toBe(GcTid.LIMIT_MIN);
    expect(bidRefusal(5, 0, 5, RICH)).toBeNull();
    expect(bidRefusal(0, 0, 5, RICH)).toBe(GcTid.LIMIT_MIN);
  });

  // 2026-12-28 (owner): a bid is a count of Perins, 1 at least, with no limit but the bag's Perins
  it('the minimum is 1 Perin', () => {
    expect(SIEGE.minBid).toBe(1);
    expect(bidRefusal(0, 0, SIEGE.minBid, RICH)).toBe(GcTid.LIMIT_MIN);
    expect(bidRefusal(1, 0, SIEGE.minBid, 1)).toBeNull();
  });

  it('there is no bid limit: 22 or 5,000 Perins pass when the bag holds them; only a number the server cannot read is refused', () => {
    expect(BID_MAX).toBe(2_147_483_647);
    expect(bidRefusal(22, 0, 1, RICH)).toBeNull();
    expect(bidRefusal(22, 20, 1, 2)).toBeNull();
    expect(bidRefusal(5_000, 0, 1, 5_000)).toBeNull();
    expect(bidRefusal(5_000, 0, 1, 4_999)).toBe(GcTid.REQUEST_NOTPENYA);
    expect(bidRefusal(5_000_000_000, 0, 1, RICH)).toBe(GcTid.REQUEST_NOTPENYA);
  });

  it('a bid that needs more Perins than the bag holds is refused', () => {
    expect(bidRefusal(3, 0, 1, 2)).toBe(GcTid.REQUEST_NOTPENYA);
    expect(bidRefusal(3, 0, 1, 3)).toBeNull();
    expect(bidRefusal(1, 0, 1, 0)).toBe(GcTid.REQUEST_NOTPENYA);
  });

  it('raising a bid needs only the difference in Perins', () => {
    expect(bidRefusal(10, 7, 1, 3)).toBeNull();
    expect(bidRefusal(10, 7, 1, 2)).toBe(GcTid.REQUEST_NOTPENYA);
    expect(bidRefusal(21, 20, 1, 1)).toBeNull();
    expect(bidRefusal(21, 20, 1, 0)).toBe(GcTid.REQUEST_NOTPENYA);
  });
});

describe('perinsText (2026-12-28, the bid as the windows write it)', () => {
  it('says Perin for one and Perins for the rest', () => {
    expect(perinsText(1)).toBe('1 Perin');
    expect(perinsText(3)).toBe('3 Perins');
    expect(perinsText(21)).toBe('21 Perins');
    expect(perinsText(0)).toBe('0 Perins');
  });
});

describe('parseBid (the offer\'s field)', () => {
  it('reads every digit, the commas and other marks skipped; none is 0', () => {
    expect(parseBid('1,000,000')).toBe(1_000_000);
    expect(parseBid('100000000')).toBe(100_000_000);
    expect(parseBid(' 5 000 ')).toBe(5000);
    expect(parseBid('5,000,000,000')).toBe(5_000_000_000);
    expect(parseBid('')).toBe(0);
    expect(parseBid('abc')).toBe(0);
  });
});

describe('statusRankRed (WndField.cpp:16562-16575, the 12 of the owner)', () => {
  it('is red only past the 12th place', () => {
    expect(statusRankRed(12)).toBe(false);
    expect(statusRankRed(13)).toBe(true);
    expect(statusRankRed(1)).toBe(false);
  });
});

describe('joinRefusal (WndField.cpp:17031-17065)', () => {
  it('a vagrant cannot join', () => {
    expect(joinRefusal(true)).toBe(GcTid.NOTENTER_VAGRANT);
    expect(joinRefusal(false)).toBeNull();
  });
});

describe('ownRank (DPClient.cpp:6904-6910)', () => {
  it('is the 1-based place by the name without case, 0 with none', () => {
    expect(ownRank(['Alpha', 'Bravo', 'Charlie'], 'bravo')).toBe(2);
    expect(ownRank(['Alpha'], 'Zulu')).toBe(0);
    expect(ownRank(['Alpha'], '')).toBe(0);
  });
});

describe('penyaNotice (DPClient.cpp:7106-7187)', () => {
  it('the guild master\'s results', () => {
    expect(penyaNotice('guild', 0, 5000, 0)).toEqual({ tid: GcTid.JACKPOT, penya: 5000n });
    expect(penyaNotice('guild', 1, 700, 0)).toEqual({ tid: GcTid.JACKPOT_CANCEL, penya: 700n });
    expect(penyaNotice('guild', 2, 0, 0)).toEqual({ tid: GcTid.WINNER_NOT_GUILD, penya: null });
  });

  it('result 3 is the overflow: LIMIT2 past an int, LIMIT1 when the own penya could not hold it', () => {
    expect(penyaNotice('guild', 3, 3_000_000_000n, 0)).toEqual({ tid: GcTid.JACKPOT_LIMIT2, penya: null });
    expect(penyaNotice('guild', 3, 1_000_000_000, 1_500_000_000)).toEqual({ tid: GcTid.JACKPOT_LIMIT1, penya: null });
    expect(penyaNotice('guild', 3, 10, 10)).toBeNull();
  });

  it('the best player\'s results', () => {
    expect(penyaNotice('player', 0, 9, 0)).toEqual({ tid: GcTid.MVP_PENYA, penya: 9n });
    expect(penyaNotice('player', 1, 0, 0)).toEqual({ tid: GcTid.NOT_MVP, penya: null });
    expect(penyaNotice('player', 2, 3_000_000_000n, 0)).toEqual({ tid: GcTid.JACKPOT_LIMIT2, penya: null });
  });
});

describe('the line-up window (WndField.cpp:16153-16369; B4)', () => {
  const lv40 = { playerId: 7, level: 40 };

  it('refuses at the server limit, not Neuz off-by-one', () => {
    const nine = [1, 2, 3, 4, 5, 6, 8, 9, 10];
    expect(lineupAddRefusal(lv40, nine.slice(0, 8), 10)).toBeNull();
    expect(lineupAddRefusal(lv40, nine, 10)).toBeNull();
    expect(lineupAddRefusal(lv40, [...nine, 11], 10)).toBe(GcTid.SELECTION_MAX);
  });

  it('refuses level 29, a non-member and one already listed', () => {
    expect(lineupAddRefusal({ playerId: 7, level: 29 }, [], 10)).toBe(GcTid.LIMIT_LEVEL_NOTICE);
    expect(lineupAddRefusal({ playerId: 7, level: 30 }, [], 10)).toBeNull();
    expect(lineupAddRefusal(null, [], 10)).toBe(GcTid.NOT_GUILD_MEMBER);
    expect(lineupAddRefusal(lv40, [3, 7], 10)).toBe(GcTid.ALREADY_ENTRY);
  });

  it('Complete: defender first, then an empty list, then a master or kingpin', () => {
    expect(lineupFinishRefusal([1, 2], 0, [1])).toBe(GcTid.NOT_ASSIGN_DEFENDER);
    expect(lineupFinishRefusal([], 5, [1])).toBe(GcTid.HAVENOT_PLAYER);
    expect(lineupFinishRefusal([2, 3], 3, [1])).toBe(GcTid.HAVENOT_MASTER);
    expect(lineupFinishRefusal([2, 1], 2, [1])).toBeNull();
  });

  it('the guild master cannot defend when more than one entrant is listed', () => {
    expect(defenderRefusal(1, 1, 2)).toBe(GcTid.MASTER_NOT_ASSIGN_DEFENDER);
    expect(defenderRefusal(1, 1, 1)).toBeNull();
    expect(defenderRefusal(2, 1, 5)).toBeNull();
  });

  it('the first SIEGE.maxWarPlayers rows are drawn blue, the rest red', () => {
    const bands = Array.from({ length: 8 }, (_, i) => lineupBand(i, SIEGE.maxWarPlayers));
    expect(bands).toEqual(['blue', 'blue', 'blue', 'blue', 'blue', 'red', 'red', 'red']);
  });
});
