// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  BossStatsFeed, WorldBossStatsWindow, bossGiftText, bossNoticeText, formatDamage, formatPercent, isBossDataLine, parseBossCue, parseBossGift,
  parseBossHead, parseBossNotice, parseBossRows, parseBossStats, timeLeftText,
} from '../src/world/hud/worldBossStats';

const ten = Array.from({ length: 10 }, (_, i) => `P${i + 1},${1000 - i},${10 + i};`).join('');
const FULL = `!WBS|World Boss|45000000000|50000000000|4200|91|14|1200000|55000|10|${ten}`;

describe('parseBossStats', () => {
  it('reads a whole update in one line', () => {
    const s = parseBossStats(FULL)!;
    expect(s.boss).toBe('World Boss');
    expect(s.hpNow).toBe(45_000_000_000);
    expect(s.hpMax).toBe(50_000_000_000);
    expect(s.secondsLeft).toBe(4200);
    expect(s.barsLeft).toBe(91);
    expect(s.myRank).toBe(14);
    expect(s.myDamage).toBe(1_200_000);
    expect(s.myDps).toBe(55_000);
    expect(s.rows).toHaveLength(10);
    expect(s.rows[0]).toEqual({ name: 'P1', damage: 1000, dps: 10 });
  });
  it('gives null for garbage, a wrong count, a negative number or a bad row', () => {
    expect(parseBossStats('hello')).toBeNull();
    expect(parseBossStats(FULL.replace('|10|P1', '|9|P1'))).toBeNull(); // more rows than n
    expect(parseBossStats(FULL.replace('|10|P1', '|11|P1'))).toBeNull(); // n above 10
    expect(parseBossStats(FULL.replace('|91|', '|-1|'))).toBeNull();
    expect(parseBossStats(FULL.replace('P2,999,11;', 'P2,999;'))).toBeNull();
    expect(parseBossStats(FULL.replace('P2,999,11;', ',999,11;'))).toBeNull();
    expect(parseBossStats('!WBS|World Boss|1|0|1|1|0|0|0|0|')).toBeNull(); // no max HP
  });
  it('is not a whole update while rows are still to come', () => {
    const half = '!WBS|B|10|20|30|40|0|0|0|3|A,1,1;';
    expect(parseBossStats(half)).toBeNull();
    expect(parseBossHead(half)!.count).toBe(3);
    expect(parseBossRows('!WBT|B,2,2;C,3,3;')).toEqual([{ name: 'B', damage: 2, dps: 2 }, { name: 'C', damage: 3, dps: 3 }]);
    expect(parseBossRows('!WBT|B,2;')).toBeNull();
    expect(parseBossRows('!WBS|x')).toBeNull();
  });
  it('an empty update has no rows', () => {
    expect(parseBossStats('!WBS|B|1|2|3|4|0|0|0|0|')!.rows).toEqual([]);
  });
});

describe('BossStatsFeed', () => {
  it('puts a split update together and starts again with the next header', () => {
    const feed = new BossStatsFeed();
    expect(feed.push('!WBS|B|10|20|30|40|0|0|0|3|A,1,1;')).toBeNull();
    expect(feed.push('!WBT|B,2,2;')).toBeNull();
    const done = feed.push('!WBT|C,3,3;')!;
    expect(done.rows.map((r) => r.name)).toEqual(['A', 'B', 'C']);
    expect(feed.push('!WBT|D,4,4;')).toBeNull(); // no header: dropped
  });
  it('drops rows that are too many and a lost header', () => {
    const feed = new BossStatsFeed();
    expect(feed.push('!WBT|B,2,2;')).toBeNull();
    expect(feed.push('!WBS|B|10|20|30|40|0|0|0|1|A,1,1;')!.rows).toHaveLength(1);
    expect(feed.push('!WBS|B|10|20|30|40|0|0|0|2|A,1,1;')).toBeNull();
    expect(feed.push('!WBT|B,2,2;C,3,3;')).toBeNull();
  });
});

describe('formatting', () => {
  it('words the damage as the World does', () => {
    expect([0, 999, 215_300, 215_000, 33_840_000, 1_250_000_000, 999_960, 50_000_000_000].map(formatDamage))
      .toEqual(['0', '999', '215.3k', '215k', '33.84M', '1.25B', '1M', '50B']);
  });
  it('words percents and times', () => {
    expect(formatPercent(8, 100)).toBe('8.0%');
    expect(formatPercent(4, 1000)).toBe('0.4%');
    expect(formatPercent(30, 100)).toBe('30%');
    expect(formatPercent(5, 0)).toBe('0%');
    expect(timeLeftText(5400)).toBe('1:30:00');
    expect(timeLeftText(754)).toBe('12:34');
    expect(timeLeftText(-5)).toBe('0:00');
  });
});

describe('gifts and notices', () => {
  it('reads the gift lines of each reason', () => {
    for (const reason of ['gift', 'lasthit', 'top5', 'top10', 'everyone']) {
      expect(parseBossGift(`!WBG|3|20885|1|0|${reason}`)).toMatchObject({ tier: 'mythical', itemId: 20885, count: 1, upgrade: 0, reason });
    }
    expect(parseBossGift('!WBG|5|1|1|0|gift')).toBeNull();
    expect(parseBossGift('!WBG|1|1|0|0|gift')).toBeNull();
    expect(parseBossGift('!WBG|1|1|1|0|other')).toBeNull();
    expect(parseBossGift('!WBG|1|1|1|0')).toBeNull();
  });
  it('words the player\'s gift and prize lines', () => {
    expect(bossGiftText(parseBossGift('!WBG|4|1|1|0|gift')!, 'Black Sword')).toBe('You received Black Sword from World Boss!');
    expect(bossGiftText(parseBossGift('!WBG|4|1|1|7|lasthit')!, 'Black Sword')).toBe('World Boss reward (Last Hit): Black Sword +7 - sent by mail');
    expect(bossGiftText(parseBossGift('!WBG|1|1|5|0|everyone')!, 'Diamond')).toBe('World Boss reward (Participation): Diamond x5 - sent by mail');
  });
  it('reads and words the highlighted notice', () => {
    const legendary = parseBossNotice('!WBD|4|Ann|20885|1|0')!;
    expect(bossNoticeText(legendary, 'Black Sword')).toBe('\u2605 LEGENDARY \u2605 Ann received Black Sword from the World Boss!');
    expect(bossNoticeText(parseBossNotice('!WBD|3|Bo|5|2|9')!, 'Ring')).toBe('\u25C6 MYTHICAL \u25C6 Bo received Ring +9 x2 from the World Boss!');
    expect(parseBossNotice('!WBD|2|Bo|5|2|9')).toBeNull();
    expect(parseBossNotice('!WBD|4||5|2|9')).toBeNull();
  });
  it('keeps the data lines out of the chat', () => {
    expect(isBossDataLine(FULL)).toBe(true);
    expect(isBossDataLine('!WBT|A,1,1;')).toBe(true);
    expect(isBossDataLine('!WBG|1|1|1|0|gift')).toBe(true);
    expect(isBossDataLine('!WBD|4|A|1|1|0')).toBe(false); // a system notice, not a text
    expect(isBossDataLine('Quick Sell done')).toBe(false);
  });
});

const ART = { url: (key: string) => key, sheets: null };

describe('WorldBossStatsWindow', () => {
  it('is a V15 window that cannot be closed, only collapsed, and stays collapsed', () => {
    const win = new WorldBossStatsWindow(ART);
    document.body.append(win.element);
    win.update(parseBossStats(FULL)!);
    expect(win.element.classList.contains('hud-window')).toBe(true);
    const fold = win.element.querySelector<HTMLButtonElement>('.hud-wb-fold')!;
    expect(win.element.querySelectorAll('.hud-window-close')).toHaveLength(1);
    const tall = parseFloat(win.element.style.height);
    fold.click();
    expect(win.isShown).toBe(true);
    expect(win.element.hasAttribute('data-collapsed')).toBe(true);
    expect(win.element.style.height).toBe('64px');
    win.update(parseBossStats(FULL)!);
    expect(win.element.style.height).toBe('64px');
    fold.click();
    expect(win.element.hasAttribute('data-collapsed')).toBe(false);
    expect(parseFloat(win.element.style.height)).toBe(tall);
    win.dispose();
  });

  it('shows ten rows and the own line when the player is not among them', () => {
    const win = new WorldBossStatsWindow(ART, () => 'P3');
    expect(win.isShown).toBe(false);
    win.update(parseBossStats(FULL)!);
    expect(win.isShown).toBe(true);
    expect(win.element.querySelectorAll('.hud-wb-row')).toHaveLength(10);
    expect(win.element.querySelector('.hud-wb-title')!.textContent).toBe('World Boss \u00D791');
    expect(win.element.querySelector('.hud-wb-time')!.textContent).toBe('1:10:00');
    expect(win.element.querySelector('.hud-wb-row.is-me .hud-wb-name')!.textContent).toBe('P3');
    expect(win.element.querySelector('.hud-wb-mine')!.textContent).toContain('#14');
    expect(win.element.querySelector('.hud-wb-gauge-text')!.textContent).toBe('45B / 50B');
    win.hide();
    expect(win.isShown).toBe(false);
  });
  it('has no own line for a player in the ten', () => {
    const win = new WorldBossStatsWindow(ART);
    win.update(parseBossStats(FULL.replace('|14|1200000|', '|4|1200000|'))!);
    expect(win.element.querySelector('.hud-wb-mine')).toBeNull();
    win.dispose();
  });
});

describe('the skill cue line', () => {
  it('names the object that used a skill, and is a data line (never chat)', () => {
    expect(parseBossCue('!WBK|1234567')).toBe(1234567);
    expect(isBossDataLine('!WBK|1234567')).toBe(true);
  });
  it('refuses anything else', () => {
    for (const bad of ['!WBK|', '!WBK|abc', '!WBK|-5', '!WBK|12345678901', '!WBS|5', 'hello']) expect(parseBossCue(bad)).toBeNull();
  });
});
