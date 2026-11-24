import { describe, expect, it } from 'vitest';
import { gearToEquip, setupCommands, setupLinesFor } from '../src/setup';
import type { BotSpec } from '../src/settings';

const TITLES = ['Vagrant', 'Mercenary', 'Acrobat', 'Assist', 'Magician', 'Puppeteer', 'Knight', 'Blade'];
const title = (job: number): string => TITLES[job] ?? '';

function bot(group: BotSpec['group'], job: number, level: number): BotSpec {
  return { account: 'testbot01', password: 'pw', bankPin: '1234', name: 'Abcd', home: 'a', group, job, level, look: { sex: 0, hair: 0, face: 0 }, renameSoon: false, rename: true, support: false, shout: false };
}

describe('setupCommands', () => {
  it('sets a rookie\'s level as a Vagrant', () => {
    expect(setupCommands(bot('rookie', 0, 9), title, {})).toEqual(['/level Vagrant 9']);
  });

  it('sets a first job and its level in one line', () => {
    expect(setupCommands(bot('first', 1, 18), title, {})).toEqual(['/level Mercenary 18']);
  });

  it('sets a veteran\'s second job, then its skill lines', () => {
    expect(setupCommands(bot('veteran', 6, 65), title, { 6: ['/slv 1 1'] })).toEqual(['/level Knight 65', '/slv 1 1']);
  });

  it("sets a hero as its second job's title, the level and the hero step (2), then its skill lines", () => {
    expect(setupCommands(bot('hero', 24, 129), title, { 24: ['/slv 2 2'] })).toEqual(['/level Knight 129 2', '/slv 2 2']);
    expect(setupCommands(bot('hero', 25, 125), title, {})).toEqual(['/level Blade 125 2']);
  });

  it('never makes items by command', () => {
    for (const b of [bot('rookie', 0, 5), bot('first', 2, 20), bot('veteran', 7, 70)]) {
      expect(setupCommands(b, title, { 2: ['/ci 1'] }).some((line) => /createitem|\/ci\b/i.test(line))).toBe(false);
    }
  });

  it('refuses a job whose name the command cannot take', () => {
    expect(() => setupCommands(bot('first', 3, 18), () => 'Two Words', {})).toThrow(/job/);
  });

  it('gives every job the "*" skill lines after its own (2026-11-24: the bots learn their skills)', () => {
    expect(setupCommands(bot('first', 1, 18), title, { '*': ['/skilllevelAll'] })).toEqual(['/level Mercenary 18', '/skilllevelAll']);
    expect(setupCommands(bot('veteran', 6, 65), title, { 6: ['/slv 1 1'], '*': ['/skilllevelAll'] })).toEqual(['/level Knight 65', '/slv 1 1', '/skilllevelAll']);
  });
});

describe('setupLinesFor', () => {
  const LINES = { '*': ['/skilllevelAll'] };
  const own = (level: number, job: number, skills: number[]) => ({ level, job, skills: skills.map((lv, i) => ({ skill: 100 + i, level: lv })) });

  it('a bot not at its level and job gets every line', () => {
    expect(setupLinesFor(bot('first', 1, 18), own(1, 0, []), title, LINES)).toEqual(['/level Mercenary 18', '/skilllevelAll']);
  });

  it('a bot at its level and job with no skill learned gets the skill lines alone', () => {
    expect(setupLinesFor(bot('veteran', 6, 65), own(65, 6, [0, 0, 0]), title, LINES)).toEqual(['/skilllevelAll']);
  });

  it('a bot at its level and job with its skills learned, or with no skills at all, gets nothing', () => {
    expect(setupLinesFor(bot('veteran', 6, 65), own(65, 6, [0, 5, 0]), title, LINES)).toEqual([]);
    expect(setupLinesFor(bot('rookie', 0, 9), own(9, 0, []), title, LINES)).toEqual([]);
  });
});

describe('gearToEquip', () => {
  it('the listed gear in the bag that is not worn yet', () => {
    const bag = new Map([[1, { objectId: 1, itemId: 500, count: 1 }], [2, { objectId: 2, itemId: 501, count: 1 }], [3, { objectId: 3, itemId: 999, count: 1 }]]);
    expect(gearToEquip(bag as never, [2], [500, 501])).toEqual([1]);
  });
});
