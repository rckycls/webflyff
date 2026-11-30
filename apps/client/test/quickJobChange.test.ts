// custom (owner 2026-11-20): the Quick Job Change window's rules (world/jobs/quickJobChange.ts), as the World's patch
// checks them (outer repo, WORLDSERVER/QuickJobChange.h) and V15's NPC scripts change jobs.

import { describe, expect, it } from 'vitest';
import {
  BAG_FULL_REASON, JOB_CHAINS, JOB_NAMES, dueTier, jobDescription, jobSlots, nextChangeLevel, notDueText, ownExpPercent,
  quickJobRefusal,
} from '../src/world/jobs/quickJobChange';

// 2026-11-30 (owner's video): the World's refusals the window shows (outer repo, CDPSrvr::OnQuickJobChange)
describe('quickJobRefusal', () => {
  const format = (textId: number, args: string | null): string => (textId === 2839 ? `You cannot use ${args ?? ''}`.trim() : '');
  it("takes the World's own lines, and no other server line", () => {
    expect(quickJobRefusal({ type: 'serverText', text: 'You cannot change job now.' }, format)).toBe('You cannot change job now.');
    expect(quickJobRefusal({ type: 'serverText', text: "You have already started another job's quests." }, format))
      .toBe("You have already started another job's quests.");
    expect(quickJobRefusal({ type: 'serverText', text: 'Your quest list is full.' }, format)).toBe('Your quest list is full.');
    expect(quickJobRefusal({ type: 'serverText', text: 'Welcome to OSFlyFF!' }, format)).toBeNull();
  });
  it("the bag line (TID_QUEST_NOINVENTORYSPACE 2528) in the window's words; a state (2839) as the chat says it", () => {
    expect(quickJobRefusal({ type: 'definedText', textId: 2528, args: null }, format)).toBe(BAG_FULL_REASON);
    expect(quickJobRefusal({ type: 'definedText', textId: 2839, args: 'while flying' }, format)).toBe('You cannot use while flying');
    expect(quickJobRefusal({ type: 'definedText', textId: 626, args: null }, format)).toBeNull();
  });
});

const none = (): boolean => false;
const jobs = (slots: { job: number | null }[]): (number | null)[] => slots.map((slot) => slot.job);
const open = (slots: { job: number | null; open: boolean }[]): (number | null)[] => slots.filter((s) => s.open).map((s) => s.job);

describe('dueTier: the V15 NPC scripts\' level rules', () => {
  it('a Vagrant at 15 is due its first job; at 14 not', () => {
    expect(dueTier(0, 15, 0)).toBe('first');
    expect(dueTier(0, 14, 9999)).toBeNull();
  });

  it('a first job at 60 is due its second job', () => {
    expect(dueTier(1, 60, 0)).toBe('second');
    expect(dueTier(4, 59, 9999)).toBeNull();
  });

  it('a second job at 120 with 99.99% is due its Master; at 99.98% not', () => {
    expect(dueTier(6, 120, 9999)).toBe('master');
    expect(dueTier(6, 120, 9998)).toBeNull();
  });

  it('a Master at 120 with 99.99% is due its Hero; a Hero is due nothing', () => {
    expect(dueTier(16, 120, 9999)).toBe('hero');
    expect(dueTier(24, 121, 9999)).toBeNull();
  });
});

describe('jobSlots: four slots, the open ones by the class lock', () => {
  it('a Vagrant sees Mercenary, Acrobat, Assist and Magician, all open', () => {
    const slots = jobSlots(0, 'first', none);
    expect(jobs(slots)).toEqual([1, 2, 3, 4]);
    expect(open(slots)).toEqual([1, 2, 3, 4]);
  });

  it('a Vagrant who started the Acrobat chain (QUEST_VOCACR_BFTRN 53) sees only Acrobat open', () => {
    expect(open(jobSlots(0, 'first', (q) => q === 53))).toEqual([2]);
  });

  it('a Mercenary sees Knight, Blade and two filler locks', () => {
    const slots = jobSlots(1, 'second', none);
    expect(jobs(slots)).toEqual([6, 7, null, null]);
    expect(open(slots)).toEqual([6, 7]);
  });

  it('an Assist whose Ringmaster chain ended (QUEST_HERORIN_TRN5 182) sees only Ringmaster open', () => {
    const slots = jobSlots(3, 'second', (q) => q === 182);
    expect(jobs(slots)).toEqual([10, 11, null, null]);
    expect(open(slots)).toEqual([10]);
  });

  it('a Mercenary who started Knight (163) and finished the Blade chain (172) sees only Blade open (no second gear set)', () => {
    const started = (q: number): boolean => q === 163 || (q >= 168 && q <= 172);
    expect(open(jobSlots(1, 'second', started, (q) => q === 172))).toEqual([7]);
    // with neither finished, both started chains stay open
    expect(open(jobSlots(1, 'second', started, none))).toEqual([6, 7]);
  });

  it('a Knight at 120 sees Knight Master, a Blade Master sees Blade Hero, each with three locks', () => {
    expect(jobs(jobSlots(6, 'master', none))).toEqual([16, null, null, null]);
    expect(open(jobSlots(6, 'master', none))).toEqual([16]);
    expect(jobs(jobSlots(17, 'hero', none))).toEqual([25, null, null, null]);
  });
});

describe('the names, the texts and the chains', () => {
  it('names every job a change can give', () => {
    expect(JOB_NAMES.get(1)).toBe('Mercenary');
    expect(JOB_NAMES.get(12)).toBe('Psykeeper');
    expect(JOB_NAMES.get(16)).toBe('Knight Master');
    expect(JOB_NAMES.get(31)).toBe('Elementor Hero');
    expect([...JOB_NAMES.keys()].length).toBe(4 + 8 + 8 + 8);
  });

  it('describes each job: the Mercenary\'s close combat, the Master\'s level 60, the Hero\'s level 121', () => {
    expect(jobDescription(1)).toContain('close combat');
    expect(jobDescription(16)).toContain('level 60');
    expect(jobDescription(16)).toContain('Knight Master');
    expect(jobDescription(24)).toContain('level 121');
    expect(jobDescription(24)).toContain('15 stat points'); // AddGPPoint( 15 ), mada_redrobegirl_8
    for (const job of JOB_NAMES.keys()) expect(jobDescription(job).length).toBeGreaterThan(40);
  });

  it('holds the chains of defineQuest.h (the last #define wins)', () => {
    expect(JOB_CHAINS.get(1)).toEqual([151, 152, 153, 154]);
    expect(JOB_CHAINS.get(2)).toEqual([53, 54, 55, 56]);
    expect(JOB_CHAINS.get(6)).toEqual([163, 164, 165, 166, 167]);
    expect(JOB_CHAINS.get(8)).toEqual([57, 58, 59, 60, 61]);
    expect(JOB_CHAINS.get(10)).toEqual([178, 179, 180, 181, 182]);
    expect(JOB_CHAINS.get(11)).toEqual([173, 174, 175, 176, 177]);
    expect(JOB_CHAINS.get(16)).toEqual([5022]);
    expect(JOB_CHAINS.get(24)).toEqual([5023]);
  });

  it('reads the own EXP % safely: 0 past the EXP table\'s top (a GM\'s level 250) instead of throwing', () => {
    const table = Array.from({ length: 122 }, (_, i) => ({ exp1: BigInt(1000 * (i + 1)), exp2: 0n, fxp: 0, pxp: 0n, limitExp: 0n }));
    expect(ownExpPercent(121_999n, 120, table as never)).toBe(9_999); // row 121 needs 122,000
    expect(ownExpPercent(5n, 250, table as never)).toBe(0);
  });

  it('gives the next change\'s level', () => {
    expect([0, 1, 6, 16, 24].map(nextChangeLevel)).toEqual([15, 60, 120, 120, null]);
  });
});

// owner 2026-11-28 ("review quick job change level and exp requirements"): the line while nothing is due names the change
// and where the player stands; the second job's change is at 60, the 120 at 99.99% EXP is the Master's and the Hero's
describe('notDueText: the next change, what it needs and where the player stands', () => {
  it('a Vagrant below 15: the 1st job change at 15', () => {
    expect(notDueText(0, 9, 4210)).toBe('Your 1st job change opens at level 15. You are level 9.');
  });

  it('a first job below 60: the 2nd job change at 60 (never 120)', () => {
    expect(notDueText(1, 42, 5000)).toBe('Your 2nd job change opens at level 60. You are level 42.');
    expect(notDueText(4, 59, 9999)).toBe('Your 2nd job change opens at level 60. You are level 59.');
  });

  it('a second job: the Master change at 120 with 99.99% EXP; at 120 the EXP it has', () => {
    expect(notDueText(6, 98, 1234)).toBe('Your Master change opens at level 120 with 99.99% EXP. You are level 98.');
    expect(notDueText(7, 120, 5421)).toBe('Your Master change opens at level 120 with 99.99% EXP. You are level 120 with 54.21% EXP.');
    expect(notDueText(13, 120, 9998)).toBe('Your Master change opens at level 120 with 99.99% EXP. You are level 120 with 99.98% EXP.');
  });

  it('a Master: the Hero change at 120 with 99.99% EXP; a Hero: none', () => {
    expect(notDueText(16, 60, 0)).toBe('Your Hero change opens at level 120 with 99.99% EXP. You are level 60.');
    expect(notDueText(23, 120, 0)).toBe('Your Hero change opens at level 120 with 99.99% EXP. You are level 120 with 0.00% EXP.');
    expect(notDueText(24, 121, 0)).toBe('There is no job change after Hero.');
    expect(notDueText(31, 129, 0)).toBe('There is no job change after Hero.');
  });

  it('agrees with dueTier: each line is for a player not due, at the level nextChangeLevel names', () => {
    for (const [job, level] of [[0, 14], [1, 59], [6, 119], [16, 119]] as const) {
      expect(dueTier(job, level, 9999)).toBeNull();
      expect(notDueText(job, level, 9999)).toContain(`opens at level ${nextChangeLevel(job)}`);
    }
  });
});
